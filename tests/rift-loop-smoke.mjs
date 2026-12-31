// Local/emulated end-to-end rift completion with the sandbox's strongest test kit.
// D3_BUNDLE=.wrangler/rift-loop-worker.mjs node tests/rift-loop-smoke.mjs
import assert from 'node:assert/strict';
import { Miniflare,convertV4MiniflareOptions } from 'miniflare';
import { generateRift } from '../src/shared/rift.ts';
import { segmentClear,nextWaypoint } from '../src/shared/combat.ts';
import { Action } from '../src/shared/protocol.ts';
const base='http://127.0.0.1:8787',scriptPath=process.env.D3_BUNDLE;
if(!scriptPath)throw Error('Set D3_BUNDLE to the local bundled worker.');
const emulator=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath,compatibilityDate:'2026-12-31',durableObjects:{WORLD:{className:'GameWorld',useSQLite:true}},durableObjectsPersist:false}));
await emulator.ready;
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),clients=[];
async function until(fn,label){for(let i=0;i<150;i++){const result=fn();if(result)return result;await sleep(40);}throw Error('Timed out: '+label);}
async function makeClient(){
 const res=await emulator.dispatchFetch(base+'/api/session',{method:'POST',headers:{Origin:base}});assert.equal(res.status,200);
 const profile=await res.json(),cookie=res.headers.get('set-cookie').split(';')[0];return connect(profile,cookie);
}
async function connect(profile,cookie){
 const res=await emulator.dispatchFetch(base+'/api/socket',{headers:{Origin:base,Cookie:cookie,Upgrade:'websocket'}});assert.equal(res.status,101);
 const ws=res.webSocket,c={id:profile.id,profile,cookie,ws,world:null,combat:null,pos:null,notice:'',seq:0,send(type,data={}){ws.send(JSON.stringify({type,...data}));}};
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data.toString());if(m.type==='world'){if(c.world?.room!==m.room)c.pos=m.players.find(p=>p.id===c.id);c.world=m;}else if(m.type==='position'&&m.player.id===c.id)c.pos=m.player;else if(m.type==='combat')c.combat=m;else if(m.type==='notice')c.notice=m.text;});
 ws.accept();clients.push(c);await until(()=>c.world,'world');return c;
}
async function invite(A,B){await sleep(150);A.send('invite',{id:B.id});await until(()=>B.world.invites.length,'invite');B.send('accept',{party:B.world.invites[0].party});await until(()=>A.world.party?.members.includes(B.id),'accept');}
function direction(map,from,goal){
 const point=segmentClear(from,goal,17,map)?goal:nextWaypoint(from,goal,17,map);
 const dx=point.x-from.x,dy=point.y-from.y,n=Math.hypot(dx,dy);return n>1?{mx:dx/Math.max(n,12),my:dy/Math.max(n,12)}:{mx:0,my:0};
}
async function tick(c,goal,attack,move){
 const pos=c.pos,{mx,my}=move??{mx:0,my:0},f={version:1,moveX:mx,moveY:my,aimX:goal.x,aimY:goal.y,actions:attack?Action.Primary:0};
 c.send('inputBatch',{room:c.world.room,frames:Array.from({length:3},()=>({...f,sequence:++c.seq}))});await sleep(53);
}
try{
 const A=await makeClient(),B=await makeClient(),C=await makeClient();
 A.send('loadout',{loadout:{mainHand:'wand',offHand:'shield',kit:'elemental',stats:{str:50,dex:50,int:50},mainControl:'stun',defenses:{physical:10000,fire:10000,frost:10000,lightning:10000,arcane:10000,poison:10000}}});
 await until(()=>A.world.loadout?.mainHand==='wand','kit');await invite(A,B);await invite(A,C);
 await sleep(150);A.send('open',{options:{mode:'standard',tier:1}});
 await until(()=>B.world.party?.ready,'ready');B.send('ready',{yes:true});C.send('ready',{yes:false});
 await until(()=>A.world.room.startsWith('rift:')&&B.world.room===A.world.room,'party entry');await until(()=>A.combat?.run,'combat');
 const room=A.world.room,map=generateRift(A.world.rift),started=Date.now();let lastProgress=-1,lastReport=Date.now();
 while(!A.combat.complete&&Date.now()-started<100000){
  const v=A.combat,pos=A.pos;if(v.run.killed!==lastProgress){lastProgress=v.run.killed;console.log('Progress:',lastProgress,'/',v.run.target,'boss',v.bossSpawned);}
  const candidates=v.bossSpawned?v.enemies.filter(e=>e.kind==='boss'):v.enemies.filter(e=>!e.parentId);
  const target=candidates.sort((x,y)=>Math.hypot(x.x-pos.x,x.y-pos.y)-Math.hypot(y.x-pos.x,y.y-pos.y))[0];
  if(!target){await tick(A,pos,false);continue;}
  const distance=Math.hypot(target.x-pos.x,target.y-pos.y),visible=segmentClear(pos,target,8,map);
  if(Date.now()-lastReport>8000){console.log('Route',Math.round(pos.x),Math.round(pos.y),'to',Math.round(target.x),Math.round(target.y),'hp',target.hp,'visible',visible);lastReport=Date.now();}
  await tick(A,target,visible&&distance<455,visible&&distance<300?undefined:direction(map,pos,target));
 }
 assert.ok(A.combat.complete,'boss defeated');await until(()=>B.combat?.complete,'party victory');
 console.log('Boss defeated in',Math.round((Date.now()-started)/1000),'s');
 C.send('enter');await until(()=>C.notice.includes('ended'),'late entry denied');assert.equal(C.world.unlocks.standard,1);
 const portal=A.combat.run.portal;
 while(Math.hypot(portal.x-A.pos.x,portal.y-A.pos.y)>65&&Date.now()-started<110000)await tick(A,portal,false,direction(map,A.pos,portal));
 A.send('portal');await until(()=>A.world.room==='hub','portal return');assert.equal(A.world.unlocks.standard,2);assert.equal(A.world.unlocks.challenge,1);
 await sleep(150);B.send('return');await until(()=>B.world.room==='hub'&&!B.world.party.active,'last party member returns');assert.equal(B.world.unlocks.standard,2);
 assert.equal(C.world.unlocks.standard,1);
 A.ws.close();await sleep(150);const A2=await connect(A.profile,A.cookie);assert.equal(A2.world.unlocks.standard,2);
 console.log('PASS: full party rift, optional enemies, actual boss combat, physical return portal, atomic independent unlocks, persistence and no retroactive reward.');
}finally{for(const c of clients){try{c.ws.close();}catch{}}await emulator.dispose();}
