// Runs against an isolated bundled worker, no production accounts or loot touched.
import assert from 'node:assert/strict';
import { Miniflare,convertV4MiniflareOptions } from 'miniflare';
const base='http://127.0.0.1:8787',scriptPath=process.env.D3_BUNDLE;
if(!scriptPath)throw Error('Set D3_BUNDLE to the bundled worker.');
const emulator=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath,compatibilityDate:'2026-12-31',durableObjects:{WORLD:{className:'GameWorld',useSQLite:true}},durableObjectsPersist:false}));
await emulator.ready;
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),clients=[];
async function until(fn,label){for(let i=0;i<130;i++){const r=fn();if(r)return r;await sleep(40);}throw Error('Timed out: '+label);}
async function connect(cookie){
 const res=await emulator.dispatchFetch(base+'/api/session',{method:'POST',headers:{Origin:base,...(cookie?{Cookie:cookie}:{})}});assert.equal(res.status,200);
 const profile=await res.json();cookie??=res.headers.get('set-cookie').split(';')[0];
 const socket=await emulator.dispatchFetch(base+'/api/socket',{headers:{Origin:base,Cookie:cookie,Upgrade:'websocket'}});assert.equal(socket.status,101);
 const ws=socket.webSocket,c={profile,cookie,ws,world:null,combat:null,inventory:null,offers:[],notice:'',send(type,data={}){ws.send(JSON.stringify({type,...data}));}};
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data.toString());if(m.type==='inventory'){c.inventory=m.inventory;c.offers=m.offers;}else if(m.type==='world')c.world=m;else if(m.type==='combat')c.combat=m;else if(m.type==='notice')c.notice=m.text;});ws.accept();clients.push(c);await until(()=>c.inventory,'inventory');return c;
}
try{
 const a=await connect(),b=await connect();assert.equal(a.inventory.gold,100);assert.equal(b.inventory.gold,100);
 const offer=a.offers.find(o=>o.price<100&&o.item.kind==='gem');assert.ok(offer);
 a.send('inventory',{action:'buy',id:offer.id});await until(()=>a.inventory.items[offer.id],'buy');assert.equal(a.inventory.gold,100-offer.price);assert.equal(b.inventory.items[offer.id],undefined);
 await sleep(150);a.send('inventory',{action:'buy',id:offer.id});await until(()=>a.notice.includes('no longer'),'duplicate rejected');
 await sleep(150);a.send('inventory',{action:'move',id:offer.id,zone:'stash',x:0,y:0,tab:0});await until(()=>a.inventory.items[offer.id].location.zone==='stash','stash');
 await sleep(150);b.send('inventory',{action:'move',id:offer.id,zone:'bag'});await until(()=>b.notice.includes('not owned'),'other owner rejected');
 await sleep(150);a.send('inventory',{action:'mode',mode:'equipment'});await until(()=>a.inventory.mode==='equipment','equipment mode');
 await sleep(150);a.send('open',{options:{mode:'standard',tier:1}});await until(()=>a.combat?.loot&&a.combat?.players[0]?.loadout.gear,'gear combat');
 assert.equal(a.combat.players[0].loadout.gear.hands[1].weapon,'buckler');assert.equal(a.combat.loot.length,0);
 await sleep(150);a.send('pickup',{id:'fake'});await until(()=>a.notice.includes('closer'),'fake drop rejected');
 await sleep(150);a.send('inventory',{action:'sell',id:offer.id});await until(()=>a.notice.includes('hub'),'rift vendor rejected');
 await sleep(150);a.send('return');await until(()=>a.world.room==='hub','hub');
 a.ws.close();await sleep(180);const a2=await connect(a.cookie);assert.equal(a2.inventory.mode,'equipment');assert.equal(a2.inventory.items[offer.id].location.zone,'stash');assert.equal(a2.inventory.gold,100-offer.price);
 console.log('PASS: private purchases, duplicate rejection, stash, persisted gear mode, authoritative equipment combat, forged pickup rejection and hub-only economy.');
}finally{for(const c of clients)try{c.ws.close();}catch{}await emulator.dispose();}
