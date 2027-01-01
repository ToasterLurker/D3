// Isolated worker API/game-state verification; not a production playtest.
import assert from 'node:assert/strict';
import { Miniflare,convertV4MiniflareOptions } from 'miniflare';
import { CLASS_TREES, emptyClassBuild } from '../src/shared/class-skills.ts';
const scriptPath=process.env.D3_BUNDLE,base='http://127.0.0.1:8787';
if(!scriptPath)throw Error('Set D3_BUNDLE to the isolated worker bundle.');
const emu=new Miniflare(convertV4MiniflareOptions({modules:true,scriptPath,compatibilityDate:'2026-12-31',durableObjects:{WORLD:{className:'GameWorld',useSQLite:true}},durableObjectsPersist:false}));
await emu.ready;
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),clients=[];
async function until(fn,label){for(let i=0;i<120;i++){const val=fn();if(val)return val;await sleep(40);}throw Error('Timeout: '+label);}
async function connect(cookie){
 const res=await emu.dispatchFetch(base+'/api/session',{method:'POST',headers:{Origin:base,...(cookie?{Cookie:cookie}:{})}});assert.equal(res.status,200);
 const self=await res.json();cookie??=res.headers.get('set-cookie').split(';')[0];
 const response=await emu.dispatchFetch(base+'/api/socket',{headers:{Origin:base,Cookie:cookie,Upgrade:'websocket'}});assert.equal(response.status,101);
 const ws=response.webSocket,c={self,cookie,ws,world:null,inv:null,combat:null,notice:'',send(type,data){ws.send(JSON.stringify({type,...data}));}};
 ws.addEventListener('message',e=>{const m=JSON.parse(e.data.toString());if(m.type==='world')c.world=m;if(m.type==='inventory')c.inv=m.inventory;if(m.type==='combat')c.combat=m;if(m.type==='notice')c.notice=m.text;});ws.accept();clients.push(c);await until(()=>c.inv,'inventory');return c;
}
try{
 const c=await connect(),br=CLASS_TREES.find(b=>b.id==='control'&&b.kit==='arcane'),build=emptyClassBuild('arcane');
 build.ranks[br.nodes[0].id]=3;build.ranks[br.nodes[2].id]=1;build.slots[0]=br.nodes[2].id;
 c.send('inventory',{action:'classBuild',mode:'sandbox',build});await until(()=>c.inv?.sandboxClassBuild?.slots[0]===build.slots[0],'saved sandbox skill');
 assert.equal(c.inv.classBuild,undefined);
 await sleep(150);c.send('inventory',{action:'mode',mode:'equipment'});await until(()=>c.inv.mode==='equipment','gear mode');
 await sleep(150);c.send('inventory',{action:'classBuild',mode:'equipment',build});await until(()=>c.notice.includes('ability points'),'gear budget rejected');
 assert.equal(c.inv.classBuild,undefined);
 await sleep(150);c.send('inventory',{action:'classBuild',mode:'equipment',build:emptyClassBuild('ranger')});await until(()=>c.inv.classBuild?.kit==='ranger','gear subclass saved');
 await sleep(150);c.send('inventory',{action:'mode',mode:'sandbox'});await until(()=>c.inv.mode==='sandbox','sandbox restored');
 await sleep(150);c.send('open',{options:{mode:'standard',tier:1}});await until(()=>c.combat?.players.some(p=>p.id===c.self.id&&p.loadout.classBuild?.slots[0]===build.slots[0]),'server combat skill');
 assert.equal(c.combat.players.find(p=>p.id===c.self.id).loadout.kit,'arcane');
 await sleep(150);c.notice='';c.send('inventory',{action:'classBuild',mode:'sandbox',build:emptyClassBuild('warrior')});await until(()=>c.notice.includes('hub'),'rift edit rejected');
 c.ws.close();await sleep(150);const again=await connect(c.cookie);assert.equal(again.inv.sandboxClassBuild.slots[0],build.slots[0]);assert.equal(again.inv.classBuild.kit,'ranger');
 console.log('PASS: server skill build persistence, distinct budgets, subclass selection, authoritative combat loadout and hub-only allocation.');
}finally{for(const c of clients)try{c.ws.close();}catch{}await emu.dispose();}
