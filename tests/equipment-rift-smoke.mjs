// Local/emulated end-to-end rift completion with ordinary merchant gear, private loot and reconnect.
// D3_BUNDLE=.wrangler/economy-worker.mjs node tests/rift-loop-smoke.mjs
import assert from 'node:assert/strict';
import { Miniflare,convertV4MiniflareOptions } from 'miniflare';
import { generateRift } from '../src/shared/rift.ts';
import { segmentClear,nextWaypoint } from '../src/shared/combat.ts';
import { canOccupy } from '../src/shared/simulation.ts';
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
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data.toString());if(m.type==='world'){if(c.world?.room!==m.room)c.pos=m.players.find(p=>p.id===c.id);c.world=m;}else if(m.type==='position'&&m.player.id===c.id)c.pos=m.player;else if(m.type==='combat')c.combat=m;else if(m.type==='inventory'){c.inventory=m.inventory;c.offers=m.offers;}else if(m.type==='notice')c.notice=m.text;});
 ws.accept();clients.push(c);await until(()=>c.world,'world');return c;
}
async function invite(A,B){await sleep(150);A.send('invite',{id:B.id});await until(()=>B.world.invites.length,'invite');B.send('accept',{party:B.world.invites[0].party});await until(()=>A.world.party?.members.includes(B.id),'accept');}
function direction(map,from,goal){
 const point=segmentClear(from,goal,17,map)?goal:nextWaypoint(from,goal,17,map);
 const dx=point.x-from.x,dy=point.y-from.y,n=Math.hypot(dx,dy);return n>1?{mx:dx/Math.max(n,12),my:dy/Math.max(n,12)}:{mx:0,my:0};
}
async function tick(c,goal,attack,move){
 const pos=c.pos,{mx,my}=move??{mx:0,my:0},f={version:1,moveX:mx,moveY:my,aimX:goal.x,aimY:goal.y,actions:attack};
 c.send('inputBatch',{room:c.world.room,frames:Array.from({length:3},()=>({...f,sequence:++c.seq}))});await sleep(53);
}

try{
 let A,offer;
 for(let i=0;i<6;i++){A=await makeClient();await until(()=>A.inventory,'inventory');offer=A.offers.find(o=>['wand','crossbow','bow','staff'].includes(o.item.kind)&&o.price<=A.inventory.gold);if(offer)break;A.ws.close();}
 assert.ok(offer,'ranged merchant offer');console.log('Purchased',offer.item.name,offer.price);
 A.send('inventory',{action:'buy',id:offer.id});await until(()=>A.inventory.items[offer.id],'buy weapon');await sleep(150);A.send('inventory',{action:'equip',id:offer.id,slot:'mainHand'});await until(()=>A.inventory.items[offer.id].location.zone==='equipped','equip weapon');await sleep(150);
 A.send('inventory',{action:'mode',mode:'equipment'});await until(()=>A.inventory.mode==='equipment','mode');await sleep(150);
 A.send('open',{options:{mode:'standard',tier:1}});await until(()=>A.combat?.run&&A.combat.loot,'combat');
 const map=generateRift(A.world.rift),started=Date.now();let lastProgress=-1,lastReport=Date.now(),lastPickup=0,picked=[],lastAction=0;
 const startGold=A.inventory.gold;assert.equal(A.inventory.progression.level,1);
 while(!A.combat.complete&&Date.now()-started<160000){
  const v=A.combat,pos=A.pos,p=v.players.find(p=>p.id===A.id);if(v.run.killed!==lastProgress){lastProgress=v.run.killed;console.log('Progress:',lastProgress,'/',v.run.target,'HP',p.hp,'deaths',p.deaths??0,'gold',A.inventory.gold);}
  const drop=v.loot.find(d=>Math.hypot(d.x-pos.x,d.y-pos.y)<75&&segmentClear(pos,d,2,map));
  if(drop&&Date.now()-lastPickup>200){A.send('pickup',{id:drop.id});lastPickup=Date.now();picked.push(drop.id);}
  const list=v.bossSpawned?v.enemies.filter(e=>e.kind==='boss'):v.enemies.filter(e=>!e.parentId);
  const target=list.sort((x,y)=>Math.hypot(x.x-pos.x,x.y-pos.y)-Math.hypot(y.x-pos.x,y.y-pos.y))[0];
  if(!target){await tick(A,pos,0);continue;}
  const distance=Math.hypot(target.x-pos.x,target.y-pos.y),visible=segmentClear(pos,target,8,map);
  let movement=visible&&distance<420?undefined:direction(map,pos,target);
  if(visible&&distance<220){
   const n=Math.max(1,distance),a=Math.atan2(pos.y-target.y,pos.x-target.x);
   for(const off of [0,0.7,-0.7,1.4,-1.4]){const dx=Math.cos(a+off),dy=Math.sin(a+off);if(canOccupy(pos.x+dx*65,pos.y+dy*65,17,map)){movement={mx:dx,my:dy};break;}}
  }
  let action=visible&&distance<460?Action.Primary:0;if(p.hp<p.maxHp*.65&&p.potionAt<=v.time&&!(lastAction&Action.Potion))action|=Action.Potion;
  if(visible&&distance<170&&!(lastAction&Action.Dodge)&&pos.dodge?.charges>0)action|=Action.Dodge;
  if(Date.now()-lastReport>8000){console.log('Route',Math.round(pos.x),Math.round(pos.y),'to',Math.round(target.x),Math.round(target.y),'enemyHP',target.hp,'playerHP',p.hp,'visible',visible);lastReport=Date.now();}
  await tick(A,target,action,movement);lastAction=action;
 }
 assert.ok(A.combat.complete,'boss defeated');console.log('Boss defeated',Math.round((Date.now()-started)/1000),'s');
 const bossDrop=A.combat.loot.find(d=>d.id.includes(':boss:'));assert.ok(bossDrop,'boss loot');
 while(Math.hypot(bossDrop.x-A.pos.x,bossDrop.y-A.pos.y)>65&&Date.now()-started<180000)await tick(A,bossDrop,0,direction(map,A.pos,bossDrop));
 A.send('pickup',{id:bossDrop.id});await until(()=>A.inventory.items[bossDrop.id],'real boss loot pickup');assert.ok(A.inventory.gold>startGold);await sleep(150);
 A.send('pickup',{id:bossDrop.id});await until(()=>A.notice.includes('closer'),'duplicate pickup denied');await sleep(150);
 A.send('portal');await until(()=>A.world.room==='hub','portal');assert.equal(A.world.unlocks.standard,2);
 assert.ok(A.inventory.progression.level>=2,'earned XP through actual kills');const progress=structuredClone(A.inventory.progression);
 await sleep(150);A.send('inventory',{action:'allocate',allocated:{str:999,dex:0,int:0}});await until(()=>A.notice.includes('attribute points'),'forged points rejected');
 await sleep(150);A.send('inventory',{action:'allocate',allocated:{str:5,dex:3,int:2}});await until(()=>A.inventory.progression.allocated.str===5,'allocate points');
 A.ws.close();await sleep(180);const A2=await connect(A.profile,A.cookie);await until(()=>A2.inventory,'reconnect inventory');assert.ok(A2.inventory.items[bossDrop.id]);assert.equal(A2.inventory.gold,A.inventory.gold);assert.equal(A2.inventory.shopCycle,1);assert.equal(A2.inventory.progression.level,progress.level);assert.equal(A2.inventory.progression.xp,progress.xp);assert.deepEqual(A2.inventory.progression.allocated,{str:5,dex:3,int:2});
 console.log('PASS: full normal-gear solo rift, boss loot pickup, duplicate rejection, persistent gold, shop refresh, item ownership, XP, allocation and persistence.');
}finally{for(const c of clients){try{c.ws.close();}catch{}}await emulator.dispose();}
