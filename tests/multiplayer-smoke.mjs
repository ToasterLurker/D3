// Run against a local Wrangler dev server: node tests/multiplayer-smoke.mjs
import assert from 'node:assert/strict';
import { generateRift } from '../src/shared/rift.ts';
import { segmentClear } from '../src/shared/combat.ts';
import WebSocket from 'ws'; // Wrangler's bundled dev-only client.
const base=process.env.D3_URL??'http://127.0.0.1:8787';
let emulator=null;
if(process.env.D3_BUNDLE){
 const {Miniflare,convertV4MiniflareOptions}=await import('miniflare');
 emulator=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath:process.env.D3_BUNDLE,compatibilityDate:'2026-12-31',durableObjects:{WORLD:{className:'GameWorld',useSQLite:true}},durableObjectsPersist:false}));
 await emulator.ready;
}
const request=(url,opts)=>emulator?emulator.dispatchFetch(url,opts):fetch(url,opts);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function session(cookie){
 const r=await request(base+'/api/session',{method:'POST',headers:{Origin:base,...(cookie?{Cookie:cookie}:{})}});
 assert.equal(r.status,200);return {profile:await r.json(),cookie:cookie??r.headers.get('set-cookie').split(';')[0]};
}
async function player(s){
 let ws;
 if(emulator){
   const r=await request(base+'/api/socket',{headers:{Upgrade:'websocket',Origin:base,Cookie:s.cookie}});
   assert.equal(r.status,101);ws=r.webSocket;
 }else ws=new WebSocket(base.replace(/^http/,'ws')+'/api/socket',{headers:{Origin:base,Cookie:s.cookie}});
 let world=null,positions=[],notice='',combat=null;
 const onMessage=raw=>{const m=JSON.parse(raw.toString());if(m.type==='world')world=m;else if(m.type==='position')positions.push(m);else if(m.type==='combat')combat=m;else notice=m.text;};
 if(emulator){ws.addEventListener('message',e=>onMessage(e.data));ws.accept();}
 else{ws.on('message',onMessage);await new Promise((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject);});}
 return {ws,id:s.profile.id,get world(){return world;},get positions(){return positions;},get combat(){return combat;},get notice(){return notice;},send(type,data={}){ws.send(JSON.stringify({type,...data}));}};
}
async function until(fn,label){for(let i=0;i<100;i++){const v=fn();if(v)return v;await sleep(50);}throw Error('Timed out: '+label);}
const clients=[];
try{
 const a=await session(),b=await session(),c=await session();
 assert.equal((await session(a.cookie)).profile.id,a.profile.id);
 const bad=await request(base+'/api/session',{method:'POST',headers:{Origin:'https://wrong.example'}});assert.equal(bad.status,403);
 const A=await player(a),B=await player(b),C=await player(c);clients.push(A,B,C);
 await until(()=>A.world?.players.length===3,'shared hub');
 A.send('loadout',{loadout:{mainHand:'staff',offHand:null,kit:'elemental',stats:{str:10,dex:10,int:25}}});
 await until(()=>A.world.loadout?.mainHand==='staff','save sandbox loadout');await sleep(150);
 A.send('invite',{id:B.id});await until(()=>B.world?.invites.length,'invite');
 B.send('accept',{party:B.world.invites[0].party});await until(()=>A.world.party?.members.length===2,'accept');
 await sleep(150);B.send('open',{options:{mode:'challenge',tier:2}});await until(()=>B.notice.includes('locked'),'locked tier rejected');
 await sleep(150);B.send('open',{options:{mode:'challenge',tier:1}});await until(()=>A.world?.party?.ready?.[A.id]==='pending','non-leader opens');
 A.send('ready',{yes:false});await until(()=>B.world?.room.startsWith('rift:'),'ready check');
 assert.equal(A.world.room,'hub');const room=B.world.room;
 assert.equal(B.world.players.length,1);assert.equal(B.combat.run.mode,'challenge');assert.equal(B.combat.run.tier,1);
 const map=generateRift(B.world.rift),spawn=map.spawn;assert.equal(B.world.players[0].x,spawn.x);
 await sleep(150);A.send('enter');await until(()=>A.world?.room===room&&B.world?.players.length===2,'late join');
 assert.deepEqual(A.world.rift,B.world.rift);assert.equal(C.world.room,'hub');assert.equal(C.world.players.length,1);
 const frame={version:1,sequence:1,moveX:1,moveY:0,aimX:spawn.x+200,aimY:spawn.y,actions:0};
 A.send('inputBatch',{room,frames:[frame,{...frame,sequence:2}]});
 const forward=await until(()=>B.positions.find(x=>x.player.id===A.id&&x.sequence===2),'authoritative batch movement');
 assert.ok(forward.player.x>spawn.x);
 // Reversal must be applied on the new tick immediately, not one packet later.
 A.send('inputBatch',{room,frames:[{...frame,sequence:3,moveX:-1}]});
 const reversed=await until(()=>B.positions.find(x=>x.player.id===A.id&&x.sequence===3),'immediate reversal');
 assert.ok(reversed.player.x<forward.player.x);
 A.send('inputBatch',{room:'wrong-room',frames:[{...frame,sequence:4}]});
 await sleep(100);assert.ok(!B.positions.some(x=>x.player.id===A.id&&x.sequence===4));
 A.send('inputBatch',{room,frames:[{...frame,sequence:4,moveX:0}]});
 const stopped=await until(()=>B.positions.find(x=>x.player.id===A.id&&x.sequence===4),'stop acknowledgement');
 assert.equal(stopped.player.x,reversed.player.x);
 // Legacy clients still work during deployment; movement modes cannot be mixed.
 A.send('input',{frame:{...frame,sequence:5}});
 B.send('input',{frame});await sleep(100);B.send('input',{frame:{...frame,sequence:2}});
 await until(()=>A.positions.some(x=>x.player.id===B.id&&x.player.x>spawn.x),'legacy-client movement');
 assert.ok(!B.positions.some(x=>x.player.id===A.id&&x.sequence===5));
 assert.equal(C.positions.length,0);
 // Move along a connected doorway until a pack becomes visible and in laser range.
 const neighbor=map.chunks[map.chunks[map.spawnChunk].doors[0]].center;
 let seq=5,target=null;
 for(let i=0;i<55;i++){
   const self=B.positions.filter(x=>x.player.id===A.id).at(-1)?.player??A.world.players.find(x=>x.id===A.id);
   target=A.combat.enemies.find(e=>Math.hypot(e.x-self.x,e.y-self.y)<435&&segmentClear(self,e,2,map));
   if(target)break;
   const dx=neighbor.x-self.x,dy=neighbor.y-self.y,len=Math.hypot(dx,dy);
   const frames=Array.from({length:3},()=>({...frame,sequence:++seq,moveX:dx/len,moveY:dy/len,aimX:neighbor.x,aimY:neighbor.y}));
   A.send('inputBatch',{room,frames});await sleep(65);
 }
 assert.ok(target,'visible target in procedural rift');
 const targetId=target.id,hp=target.hp;
 await sleep(150);A.send('inputBatch',{room,frames:[{...frame,sequence:++seq,moveX:0,aimX:target.x,aimY:target.y,actions:2}]});
 await until(()=>A.combat?.events.some(e=>e.kind==='hit'&&e.actor===A.id),'combat hit');
 await until(()=>B.combat?.events.some(e=>e.kind==='hit'&&e.actor===A.id),'party damage synchronization');
 assert.ok((A.combat.enemies.find(e=>e.id===targetId)?.hp??0)<hp);
 assert.equal(A.combat.enemies.find(e=>e.id===targetId)?.hp,B.combat.enemies.find(e=>e.id===targetId)?.hp);
 assert.equal(C.combat,null);
 A.ws.close();await until(()=>B.world?.party?.people.some(x=>x.id===A.id&&!x.online),'disconnect');
 const A2=await player(a);clients.push(A2);await until(()=>A2.world?.room===room,'rejoin instance');
 await until(()=>A2.combat?.players.length===2,'combat reconnect');
 assert.ok((A2.combat.enemies.find(e=>e.id===targetId)?.hp??0)<hp);
 await sleep(150);A2.send('return');await until(()=>A2.world?.room==='hub','return');
 await sleep(150);A2.send('enter');await until(()=>A2.world?.room===room,'reenter');
 await sleep(150);A2.send('close');await until(()=>B.world?.party?.closeVotes?.includes(A.id),'close vote');
 B.send('close');await until(()=>A2.world?.room==='hub'&&B.world?.room==='hub'&&!B.world.party.active,'close consensus');
 console.log('PASS: procedural map + challenge selection, locked tier rejection, guest persistence, origin check, shared hub, direct invites, non-leader ready check, isolation, immediate movement reversal/stop, shared combat damage, isolated encounters, legacy compatibility, reconnect, late entry, and close vote.');
}finally{for(const p of clients){try{p.ws.close();}catch{}}if(emulator)await emulator.dispose();}
