import { validateClassBuild, SANDBOX_SKILL_POINTS, classBonus } from '../shared/class-skills.ts';
import { normalizeFeedback, nextFeedbackRate } from '../shared/feedback.ts';
import type { FeedbackRecord, FeedbackRate } from '../shared/feedback.ts';
import { canReviewFeedback } from './feedback-access.ts';
import { progressionOf, gainXP, allocatePoints, abilityPoints } from '../shared/progression.ts';
import { newInventory, gearLoadout, sandboxLoadout, addItem, moveItem, equipItem, unequipItem, arrange, purchaseTab, sell, salvage, repair, applyDeathWear, socketGem, unsocketGem, combineGems, shopOffers, buy, refreshShop, SLOTS } from '../shared/inventory.ts';
import type { Inventory } from '../shared/inventory.ts';
import { newLootState, collectLoot, LOOT_RULES } from '../shared/loot.ts';
import { segmentClear } from '../shared/combat.ts';
import { loadoutHealth, maxResource } from '../shared/combat-data.ts';
import { DEFAULT_RIFT_OPTIONS, initialUnlocks, validRiftOptions, canOpenRift, unlockNext } from '../shared/rift-run.ts';
import type { RiftUnlocks } from '../shared/rift-run.ts';
import { nearStation } from '../shared/hub.ts';
import { ARENA } from '../shared/arena.ts';
import { roomRift, riftGeometry } from '../shared/rift.ts';
import { canOccupy } from '../shared/simulation.ts';
import { DurableObject } from 'cloudflare:workers';
import { PartyBook, HUB, PALETTE, moveAuthoritative } from '../shared/multiplayer.ts';
import type { Profile, Presence, PartyData, WorldView } from '../shared/multiplayer.ts';
import { createPlayer, combatPosition } from '../shared/simulation.ts';
import type { PlayerState } from '../shared/simulation.ts';
import { isInputFrame } from '../shared/protocol.ts';
import type { InputFrame } from '../shared/protocol.ts';
import { applyInputBatch, initialBudget, isInputBatch } from '../shared/prediction.ts';
import type { TickBudget } from '../shared/prediction.ts';
import { DEFAULT_LOADOUT, validLoadout, normalizeLoadout, blockMask } from '../shared/combat-data.ts';
import type { Loadout } from '../shared/combat-data.ts';
import { movementFactor } from '../shared/status.ts';
import { newRiftBattle, addCombatant, advanceBattle, combatInput, combatView, checkRiftClock, canUseRiftPortal, scaleRiftParty } from '../shared/combat.ts';
import type { Battle } from '../shared/combat.ts';
interface Env { WORLD:DurableObjectNamespace<GameWorld>; ASSETS:Fetcher }
interface Connection { profile:Profile; room:string; position:PlayerState; seq:number; lastAt:number; previous:InputFrame|null; commandAt:number; loadout?:Loadout; mode?:'legacy'|'batch'; budget?:TickBudget; packets?:{at:number;credit:number}; ws:WebSocket }
type Attachment=Omit<Connection,'ws'>;
const json=(value:unknown,status=200,headers:Record<string,string>={})=>Response.json(value,{status,headers:{'Cache-Control':'no-store',...headers}});
const BUILD_VERSION='0.5.6';
const FEEDBACK_PREFIX='feedback:entry:';
const FEEDBACK_BODY_LIMIT=16384;
async function readFeedbackBody(req:Request):Promise<unknown>{
  if(!req.body||Number(req.headers.get('Content-Length'))>FEEDBACK_BODY_LIMIT)return null;
  const reader=req.body.getReader(),chunks:Uint8Array[]=[];let total=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;if(total>FEEDBACK_BODY_LIMIT){void reader.cancel();return null;}chunks.push(value);
    }
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    return JSON.parse(new TextDecoder().decode(bytes));
  }catch{return null;}finally{reader.releaseLock();}
}
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
async function hash(t:string){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t))),b=>b.toString(16).padStart(2,'0')).join('');}
export default {
  async fetch(req:Request,env:Env):Promise<Response>{
    const url=new URL(req.url);
    if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(req);
    if(url.pathname==='/api/health'&&req.method==='GET')return json({ok:true,phase:5,version:BUILD_VERSION});
    if(url.pathname==='/api/feedback/review'&&req.method==='GET'){
      if(!await canReviewFeedback(req.headers.get('Authorization')))return json({error:'Review access required'},401);
      return env.WORLD.get(env.WORLD.idFromName('phase-one-world')).fetch(req);
    }
    if(url.pathname==='/api/feedback'&&req.method==='POST'){
      if(req.headers.get('Origin')!==url.origin)return json({error:'Origin rejected'},403);
      if(!req.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return json({error:'JSON required'},415);
      const data=normalizeFeedback(await readFeedbackBody(req));
      if(!data)return json({error:'Choose a category and enter a comment of up to 2,000 characters.'},400);
      const clean=new Request(req.url,{method:'POST',headers:{'Content-Type':'application/json','Cookie':req.headers.get('Cookie')??''},body:JSON.stringify(data)});
      return env.WORLD.get(env.WORLD.idFromName('phase-one-world')).fetch(clean);
    }
    if(!((url.pathname==='/api/session'&&req.method==='POST')||(url.pathname==='/api/socket'&&req.method==='GET'&&req.headers.get('Upgrade')?.toLowerCase()==='websocket')))return json({error:'Not found'},404);
    if(req.headers.get('Origin')!==url.origin)return json({error:'Origin rejected'},403);
    return env.WORLD.get(env.WORLD.idFromName('phase-one-world')).fetch(req);
  }
} satisfies ExportedHandler<Env>;
export class GameWorld extends DurableObject<Env>{
  private book=new PartyBook();
  private connected=new Map<string,Connection>();
  private profiles=new Map<string,Profile>();
  private battles=new Map<string,{battle:Battle;lastAt:number;sentAt:number;savedAt:number}>();
  // Serialize socket commands, lifecycle callbacks and connection setup so a stale in-memory
  // battle cannot overwrite a committed pickup/death reward.
  private queue:Promise<unknown>=Promise.resolve();
  private serial<T>(fn:()=>Promise<T>):Promise<T>{const result=this.queue.then(fn,fn);this.queue=result.catch(()=>{});return result;}
  private sessionRate=new Map<string,{count:number;until:number}>();
  constructor(ctx:DurableObjectState,env:Env){
    super(ctx,env);
    ctx.blockConcurrencyWhile(async()=>{
      this.book=new PartyBook(await ctx.storage.get<PartyData>('parties'));
      for(const ws of ctx.getWebSockets()){
        const a=ws.deserializeAttachment() as Attachment|null;
        if(a){const c={...a,loadout:normalizeLoadout(a.loadout),ws};this.connected.set(a.profile.id,c);this.profiles.set(a.profile.id,a.profile);}
      }
      for(const c of this.connected.values())if(c.room!==HUB)await this.ensureBattle(c);
    });
  }
  private async getBattle(room:string,create=false){
    let entry=this.battles.get(room);
    if(!entry){
      const stored=await this.ctx.storage.get<Battle>('battle:'+room);
      if(!stored&&!create)return null;
      const now=Date.now(),party=this.book.data.parties.find(p=>p.active===room);
      entry={battle:stored??newRiftBattle(roomRift(room),party?.members.length??1,party?.riftOptions??DEFAULT_RIFT_OPTIONS,now),lastAt:now,sentAt:0,savedAt:now};
      if(!stored&&party?.gearRun)entry.battle.loot=newLootState();
      this.battles.set(room,entry);
      if(!stored)await this.ctx.storage.put('battle:'+room,entry.battle);
    }
    checkRiftClock(entry.battle,Date.now(),this.occupants(room).map(c=>({id:c.profile.id,position:c.position})));
    return entry;
  }
  private async ensureBattle(c:Connection,fresh=false){
    const entry=(await this.getBattle(c.room,true))!;
    const map=riftGeometry(entry.battle.rift);
    if(fresh||!canOccupy(c.position.x,c.position.y,ARENA.radius,map))c.position=createPlayer(map);
    const inv=await this.inventory(c.profile.id),old=entry.battle.players[c.profile.id],base=c.loadout??DEFAULT_LOADOUT;
    if(entry.battle.loot)(entry.battle.loot.levels??={})[c.profile.id]=progressionOf(inv).level;
    const l=entry.battle.loot?gearLoadout(old?{...inv,classBuild:old.loadout.classBuild}:inv,old?.loadout.kit??base.kit):old?.loadout??sandboxLoadout(inv,base);
    const p=addCombatant(entry.battle,c.profile.id,l);
    p.loadout=l;p.maxHp=loadoutHealth(l);p.hp=Math.min(p.hp,p.maxHp);p.maxResource=maxResource(l);p.resource=Math.min(p.resource,p.maxResource);
    if(!c.position.dodge)c.position=combatPosition(c.position,p.loadout.stats.dex,blockMask(p.loadout),classBonus(p.loadout,'dodgeCooldown'));
    c.position.blockMask=blockMask(p.loadout);c.position.blocking=false;p.blocking=false;c.position.moveFactor=movementFactor(p.statuses,entry.battle.time)*(1+classBonus(p.loadout,'move'));
    c.position.stunned=(p.stunUntil??0)>entry.battle.time;c.position.rooted=(p.rootUntil??0)>entry.battle.time;
    c.position.downed=p.hp<=0;p.interact=false;p.actions=0;p.channel=undefined;p.volley=undefined;p.guardUntil=0;
    this.attach(c);
    return entry;
  }
  private async unlocks(id:string):Promise<RiftUnlocks>{return await this.ctx.storage.get<RiftUnlocks>('rift-unlocks:'+id)??initialUnlocks();}
  private async inventory(id:string){const k='inventory:'+id,existing=await this.ctx.storage.get<Inventory>(k);if(existing)return {...existing,progression:progressionOf(existing)};const inv=newInventory(id);await this.ctx.storage.put(k,inv);return inv;}
  private shopLevel(u:RiftUnlocks,inv:Inventory){return Math.min(progressionOf(inv).level,5*Math.max(u.standard,u.challenge));}
  private async sendInventory(c:Connection){const inv=await this.inventory(c.profile.id);this.send(c,{type:'inventory',inventory:inv,offers:shopOffers(c.profile.id,inv,this.shopLevel(await this.unlocks(c.profile.id),inv))});}
  private async syncLoot(room:string){
    const entry=this.battles.get(room);if(!entry?.battle.loot)return;
    const b=entry.battle,event=collectLoot(b,room,this.occupants(room).map(c=>({id:c.profile.id,position:c.position})));if(!event)return;
    const ids=new Set([...Object.keys(event.gold),...Object.keys(event.xp),...Object.keys(event.wear)]);
    const updates=await this.ctx.storage.transaction(async txn=>{
      const result:Record<string,Inventory>={};
      for(const id of ids){const key='inventory:'+id,inv=await txn.get<Inventory>(key)??newInventory(id);inv.gold+=event.gold[id]??0;inv.progression=gainXP(progressionOf(inv),event.xp[id]??0);(event.state.levels??={})[id]=inv.progression.level;if(event.wear[id])applyDeathWear(inv,event.wear[id]);await txn.put(key,inv);result[id]=inv;}
      const players={...b.players};for(const id of Object.keys(event.wear)){const p=b.players[id];if(p){const l=gearLoadout({...result[id],classBuild:p.loadout.classBuild},p.loadout.kit),maxHp=loadoutHealth(l),maxRes=maxResource(l);players[id]={...p,loadout:l,maxHp,hp:Math.min(p.hp,maxHp),maxResource:maxRes,resource:Math.min(p.resource,maxRes)};}}
      await txn.put('battle:'+room,{...b,players,loot:event.state});return result;
    });
    b.loot=event.state;entry.savedAt=Date.now();
    for(const id of ids){const c=this.connected.get(id),p=b.players[id];if(event.wear[id]&&p){p.loadout=gearLoadout({...updates[id],classBuild:p.loadout.classBuild},p.loadout.kit);p.maxHp=loadoutHealth(p.loadout);p.hp=Math.min(p.hp,p.maxHp);p.maxResource=maxResource(p.loadout);p.resource=Math.min(p.resource,p.maxResource);if(c)c.position.blockMask=blockMask(p.loadout);}
      if(c)await this.sendInventory(c);
    }
  }
  private async inventoryCommand(c:Connection,m:Record<string,unknown>){
    const id=c.profile.id,key='inventory:'+id,action=m.action,hub=c.room===HUB;
    if(!hub&&!(action==='move'&&m.zone==='bag'||action==='arrange'&&m.zone==='bag'))throw Error('Manage equipment and vendors in the hub.');
    const unlocks=await this.unlocks(id);
    await this.ctx.storage.transaction(async txn=>{
      const inv=await txn.get<Inventory>(key)??newInventory(id);
      const item=typeof m.id==='string'?m.id:'',zone=m.zone==='stash'?'stash':'bag',tab=typeof m.tab==='number'?m.tab:0;
      if((action==='tab'||(action==='arrange'&&zone==='stash')||(action==='move'&&(zone==='stash'||inv.items[item]?.location.zone==='stash')))&&(!hub||!nearStation(c.position,'stash')))throw Error('Move closer to the stash chest.');
      if(!hub&&item&&inv.items[item]?.location.zone!=='bag')throw Error('Only bag items can be moved in a rift.');
      switch(action){
        case 'classBuild':{
          if(m.mode!==inv.mode)throw Error('Build mode changed; reopen the skill tree.');
          const build=validateClassBuild(m.build,inv.mode==='sandbox'?SANDBOX_SKILL_POINTS:abilityPoints(progressionOf(inv).level));
          if(inv.mode==='sandbox')inv.sandboxClassBuild=build;else inv.classBuild=build;
          break;
        }
        case 'allocate':inv.progression=allocatePoints(progressionOf(inv),m.allocated);break;
        case 'mode':if(m.mode!=='sandbox'&&m.mode!=='equipment')throw Error('Invalid mode.');inv.mode=m.mode;break;
        case 'move':moveItem(inv,item,zone,typeof m.x==='number'?m.x:undefined,typeof m.y==='number'?m.y:undefined,tab);break;
        case 'equip':if(!SLOTS.includes(m.slot as typeof SLOTS[number]))throw Error('Invalid slot.');equipItem(inv,item,m.slot as typeof SLOTS[number]);break;
        case 'unequip':unequipItem(inv,item);break;
        case 'arrange':arrange(inv,zone,tab);break;
        case 'tab':purchaseTab(inv);break;
        case 'sell':sell(inv,item);break;case 'salvage':salvage(inv,item);break;case 'repair':repair(inv,item);break;
        case 'buy':buy(inv,id,this.shopLevel(unlocks,inv),item);break;
        case 'socket':if(typeof m.gem!=='string'||typeof m.index!=='number')throw Error('Invalid socket.');socketGem(inv,item,m.gem,m.index);break;
        case 'unsocket':if(typeof m.index!=='number')throw Error('Invalid socket.');unsocketGem(inv,item,m.index);break;
        case 'combine':if(!Array.isArray(m.ids)||m.ids.some(x=>typeof x!=='string'))throw Error('Invalid gems.');combineGems(inv,m.ids,'gem:'+crypto.randomUUID());break;
        default:throw Error('Unknown inventory command.');
      }
      await txn.put(key,inv);
    });await this.sendInventory(c);
  }
  private async pickup(c:Connection,id:unknown){
    if(typeof id!=='string')throw Error('Invalid drop.');
    await this.syncLoot(c.room);const entry=this.battles.get(c.room),b=entry?.battle;
    const drop=b?.loot?.drops.find(d=>d.id===id&&d.owner===c.profile.id);
    if(!entry||!b?.loot||!drop||!(b.players[c.profile.id]?.hp>0)||Math.hypot(c.position.x-drop.x,c.position.y-drop.y)>LOOT_RULES.pickupRadius||!segmentClear(c.position,drop,2,riftGeometry(b.rift)))throw Error('Move closer to your loot.');
    const state={...b.loot,drops:b.loot.drops.filter(d=>d.id!==id)},key='inventory:'+c.profile.id;
    await this.ctx.storage.transaction(async txn=>{const inv=await txn.get<Inventory>(key)??newInventory(c.profile.id);addItem(inv,drop.item);await txn.put(key,inv);await txn.put('battle:'+c.room,{...b,loot:state});});
    b.loot=state;entry.savedAt=Date.now();await this.sendInventory(c);this.sendBattle(c.room,Date.now(),true);
  }
  private async settleRift(room:string){
    await this.syncLoot(room);
    const entry=this.battles.get(room),b=entry?.battle,run=b?.run;
    if(!entry||!b||!run||run.settled||(!b.complete&&!run.failed))return;
    // Freeze the eligible list at boss defeat; unlock records and completion checkpoint are atomic.
    await this.ctx.storage.transaction(async txn=>{
      if(b.complete)for(const id of run.eligible??[]){
        const key='rift-unlocks:'+id,u=await txn.get<RiftUnlocks>(key)??initialUnlocks();
        await txn.put(key,unlockNext(u,run));
        if(b.loot){const k='inventory:'+id,inv=await txn.get<Inventory>(k)??newInventory(id);refreshShop(inv,this.shopLevel(unlockNext(u,run),inv));await txn.put(k,inv);}
      }
      await txn.put('battle:'+room,{...b,run:{...run,settled:true}});
    });
    run.settled=true;entry.savedAt=Date.now();if(b.loot)for(const id of run.eligible??[]){const c=this.connected.get(id);if(c)await this.sendInventory(c);}
  }
  private async rescaleParty(room:string|undefined|null,size:number){
    if(!room||size===0)return;
    const entry=await this.getBattle(room);if(!entry)return;
    scaleRiftParty(entry.battle,size);await this.saveBattle(room,true);
  }
  private occupants(room:string){return [...this.connected.values()].filter(c=>c.room===room);}
  private advanceRoom(room:string,now:number){
    const entry=this.battles.get(room);
    if(!entry)return null;
    const members=this.occupants(room);
    const actors=members.map(c=>({id:c.profile.id,position:c.position}));
    checkRiftClock(entry.battle,now,actors);
    if(members.length)advanceBattle(entry.battle,actors,now-entry.lastAt);
    checkRiftClock(entry.battle,now,actors);
    entry.lastAt=now;
    return entry;
  }
  private sendBattle(room:string,now:number,force=false){
    const entry=this.battles.get(room);
    if(!entry||(!force&&now-entry.sentAt<48))return;
    entry.sentAt=now;
    const members=this.occupants(room),view=combatView(entry.battle,room,new Set(members.map(c=>c.profile.id)));
    for(const c of members)this.send(c,{...view,loot:entry.battle.loot?.drops.filter(d=>d.owner===c.profile.id)});
  }
  private async saveBattle(room:string,force=false){
    const entry=this.battles.get(room);
    if(!entry||(!force&&Date.now()-entry.savedAt<12000))return;
    entry.savedAt=Date.now();
    if(!this.book.data.parties.some(p=>p.active===room)&&!this.occupants(room).length){
      this.battles.delete(room);await this.ctx.storage.delete('battle:'+room);return;
    }
    await this.ctx.storage.put('battle:'+room,entry.battle);
    if(!this.occupants(room).length)this.battles.delete(room);
  }
  private async cleanupBattles(){
    const active=new Set(this.book.data.parties.map(p=>p.active).filter(Boolean));
    for(const room of this.battles.keys())if(!active.has(room)){this.battles.delete(room);await this.ctx.storage.delete('battle:'+room);}
  }
  private async authenticate(req:Request){
    const t=req.headers.get('Cookie')?.match(/(?:^|;\s*)d3_guest=([a-f0-9]{64})(?:;|$)/)?.[1];
    if(!t)return null;
    const id=await this.ctx.storage.get<string>('token:'+await hash(t));
    if(!id)return null;
    return await this.ctx.storage.get<Profile>('profile:'+id)??null;
  }
  fetch(req:Request):Promise<Response>{return this.serial(()=>this.handleFetch(req));}
  private async handleFetch(req:Request):Promise<Response>{
    const path=new URL(req.url).pathname;
    if(path==='/api/feedback/review'){
      const before=new URL(req.url).searchParams.get('before');
      if(before&&!/^feedback:entry:\d{13}:[a-f0-9-]{36}$/.test(before))return json({error:'Invalid cursor'},400);
      const records=await this.ctx.storage.list<FeedbackRecord>({prefix:FEEDBACK_PREFIX,reverse:true,limit:101,...(before?{end:before}:{})});
      const entries=[...records.entries()],page=entries.slice(0,100);
      return json({comments:page.map(([,record])=>record),nextCursor:entries.length>100?page.at(-1)![0]:null});
    }
    let profile=await this.authenticate(req);
    if(path==='/api/session'){
      if(profile)return json(profile);
      const now=Date.now(),ip=req.headers.get('CF-Connecting-IP')??'local';
      for(const [k,v] of this.sessionRate)if(v.until<now)this.sessionRate.delete(k);
      const rate=this.sessionRate.get(ip)??{count:0,until:now+60000};
      if(rate.count>=8)return json({error:'Too many new sessions; try again in a minute.'},429);
      rate.count++;this.sessionRate.set(ip,rate);
      const count=await this.ctx.storage.get<number>('guestCount')??0;
      if(count>=5000)return json({error:'Prototype guest capacity reached.'},503);
      const t=token(),id=crypto.randomUUID();
      profile={id,name:'Adventurer '+id.slice(0,4),color:PALETTE[count%PALETTE.length]};
      const key='token:'+await hash(t);
      await this.ctx.storage.transaction(async txn=>{
        const total=await txn.get<number>('guestCount')??0;
        if(total>=5000)throw Error('Guest capacity');
        await txn.put({[key]:id,['profile:'+id]:profile,guestCount:total+1});
      });
      return json(profile,200,{'Set-Cookie':'d3_guest='+t+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=31536000'});
    }
    if(!profile)return json({error:'Session required'},401);
    if(path==='/api/feedback'){
      const data=normalizeFeedback(await req.json());if(!data)return json({error:'Invalid feedback'},400);
      const now=Date.now(),id=crypto.randomUUID(),rateKey='feedback:rate:'+profile.id;
      const room=this.connected.get(profile.id)?.room;
      const record:FeedbackRecord={...data,id,submittedAt:new Date(now).toISOString(),player:profile.name,version:BUILD_VERSION,location:!room?'offline':room===HUB?'hub':'rift'};
      const accepted=await this.ctx.storage.transaction(async txn=>{
        const next=nextFeedbackRate(await txn.get<FeedbackRate>(rateKey),now);
        if(!next)return false;
        await txn.put({[rateKey]:next,[FEEDBACK_PREFIX+String(now).padStart(13,'0')+':'+id]:record});return true;
      });
      return accepted?json({ok:true,id},201):json({error:'Please wait 30 seconds between submissions (maximum 10 per day).'},429);
    }
    if(!this.connected.has(profile.id)&&this.connected.size>=32)return json({error:'World is full'},503);
    const previous=this.connected.get(profile.id);
    const saved=previous?{room:previous.room,position:previous.position}:await this.ctx.storage.get<{room:string;position:PlayerState}>('location:'+profile.id);
    const active=this.book.party(profile.id)?.active;
    const room=saved?.room===active&&active?active:HUB;
    const position=saved?.room===room?saved.position:createPlayer();
    const loadout=normalizeLoadout(previous?.loadout??await this.ctx.storage.get<unknown>('loadout:'+profile.id));
    const pair=new WebSocketPair(),[client,server]=Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const c:Connection={profile,room,position,seq:-1,lastAt:Date.now(),previous:null,commandAt:0,loadout,ws:server};
    this.connected.set(profile.id,c);this.profiles.set(profile.id,profile);this.attach(c);
    if(room!==HUB){await this.ensureBattle(c);await this.settleRift(room);}
    if(previous)previous.ws.close(4001,'Session opened in another tab');
    await this.broadcast();
    return new Response(null,{status:101,webSocket:client});
  }
  private attach(c:Connection){const {ws,...data}=c;ws.serializeAttachment(data);}
  private send(c:Connection,message:unknown){try{c.ws.send(JSON.stringify(message));}catch{/* closed socket will be cleaned up by lifecycle handler */}}
  private presence(c:Connection):Presence{return {...c.profile,...c.position};}
  private online(){return new Set(this.connected.keys());}
  private async profile(id:string){return this.profiles.get(id)??await this.ctx.storage.get<Profile>('profile:'+id)??{id,name:'Adventurer',color:PALETTE[0]};}
  private async broadcast(){
    const all=[...this.connected.values()];
    for(const c of all){
      const p=this.book.party(c.profile.id);
      const party=p?{...p,people:await Promise.all(p.members.map(async id=>({...await this.profile(id),online:this.connected.has(id),room:this.connected.get(id)?.room??'offline'})))}:null;
      const invites=await Promise.all(this.book.data.invites.filter(i=>i.to===c.profile.id&&i.expires>Date.now()).map(async i=>({party:i.party,from:await this.profile(i.from)})));
      const message:WorldView={type:'world',unlocks:await this.unlocks(c.profile.id),rift:this.battles.get(c.room)?.battle.rift,loadout:c.loadout??DEFAULT_LOADOUT,self:c.profile,room:c.room,players:all.filter(a=>a.room===c.room).map(a=>this.presence(a)),hub:c.room===HUB?all.filter(a=>a.room===HUB).map(a=>a.profile):[],party,invites};
      this.send(c,message);await this.sendInventory(c);
    }
    for(const room of new Set(all.map(c=>c.room)))if(room!==HUB)this.sendBattle(room,Date.now(),true);
  }
  private async transfer(id:string,room:string){
    const c=this.connected.get(id);
    const previousRoom=c?.room;
    if(previousRoom&&previousRoom!==HUB){this.advanceRoom(previousRoom,Date.now());await this.settleRift(previousRoom);}
    let position=createPlayer();
    if(c){c.room=room;c.position=position;c.previous=null;c.lastAt=Date.now();if(room!==HUB)await this.ensureBattle(c,true);position=c.position;this.attach(c);}
    await this.ctx.storage.put('location:'+id,{room,position});
    if(previousRoom&&previousRoom!==HUB){
      const old=this.battles.get(previousRoom)?.battle;
      if(old?.run&&(old.complete||old.run.failed)&&!this.occupants(previousRoom).length){
        const party=this.book.data.parties.find(p=>p.active===previousRoom);if(party){party.active=null;party.closeVotes=null;}
      }
      await this.saveBattle(previousRoom,true);
    }
  }
  private async finishReady(){
    for(const p of this.book.data.parties){
      const room='rift:'+crypto.randomUUID();
      const ids=this.book.finishReady(p,room);
      for(const id of ids)if(this.connected.has(id))await this.transfer(id,room);
    }
  }
  webSocketMessage(ws:WebSocket,raw:string|ArrayBuffer){return this.serial(()=>this.handleMessage(ws,raw));}
  private async handleMessage(ws:WebSocket,raw:string|ArrayBuffer){
    const a=ws.deserializeAttachment() as Attachment|null;
    if(!a)return;
    const c=this.connected.get(a.profile.id);
    if(!c||c.ws!==ws)return;
    if(typeof raw!=='string'||raw.length>4096){ws.close(1009,'Invalid message');return;}
    let m:Record<string,unknown>;
    try{m=JSON.parse(raw);if(!m||typeof m!=='object'||Array.isArray(m))return;}catch{return;}
    if(m.type==='inputBatch'){
      if(c.mode==='legacy'||m.room!==c.room||!isInputBatch(m.frames,c.seq))return;
      const now=Date.now();
      // Permit immediate direction changes, but cap abusive message rates.
      const packet=c.packets??{at:now,credit:12};
      const packetCredit=Math.min(12,packet.credit+Math.max(0,now-packet.at)*0.065);
      if(packetCredit<1){ws.close(1008,'Input rate exceeded');return;}
      c.packets={at:now,credit:packetCredit-1};
      c.mode='batch';
      const entry=c.room!==HUB?this.advanceRoom(c.room,now):null;
      const combatant=entry?.battle.players[c.profile.id];
      const result=applyInputBatch(c.position,m.frames,c.budget??initialBudget(now),now,entry&&combatant?(position,frame,previous)=>combatInput(entry.battle,{id:c.profile.id,position},combatant,frame,previous,[{id:c.profile.id,position},...this.occupants(c.room).filter(other=>other!==c).map(other=>({id:other.profile.id,position:other.position}))]):undefined,riftGeometry(entry?.battle.rift));
      c.position=result.state;c.budget=result.budget;
      // Acknowledge every received tick, including ticks denied by the server speed budget.
      c.seq=m.frames[m.frames.length-1].sequence;c.lastAt=now;this.attach(c);
      for(const other of this.connected.values())if(other.room===c.room)this.send(other,{type:'position',player:this.presence(c),sequence:c.seq,room:c.room});
      if(entry){await this.settleRift(c.room);this.sendBattle(c.room,now);await this.saveBattle(c.room);}
      return;
    }
    if(m.type==='input'){
      // Retain compatibility for clients loaded before the movement update.
      if(c.mode==='batch')return;
      if(!isInputFrame(m.frame)||m.frame.sequence<=c.seq)return;
      const now=Date.now();
      if(now-c.lastAt<35)return;
      c.mode='legacy';
      if(c.room!==HUB)this.advanceRoom(c.room,now);
      c.position=moveAuthoritative(c.position,{...m.frame,actions:0,moveX:c.previous?.moveX??0,moveY:c.previous?.moveY??0},now-c.lastAt,riftGeometry(this.battles.get(c.room)?.battle.rift));
      c.seq=m.frame.sequence;c.lastAt=now;c.previous=m.frame;this.attach(c);
      for(const other of this.connected.values())if(other.room===c.room)this.send(other,{type:'position',player:this.presence(c),sequence:c.seq,room:c.room});
      if(c.room!==HUB){await this.settleRift(c.room);this.sendBattle(c.room,now);await this.saveBattle(c.room);}
      return;
    }
    const now=Date.now();if(now-c.commandAt<120)return;c.commandAt=now;this.attach(c);
    const id=c.profile.id;
    try{
      switch(m.type){
        case 'inventory':await this.inventoryCommand(c,m);return;
        case 'pickup':await this.pickup(c,m.id);return;
        case 'loadout':{
          if(c.room!==HUB||!validLoadout(m.loadout))throw Error('Choose a valid test kit in the hub.');
          c.loadout=m.loadout;this.attach(c);await this.ctx.storage.put('loadout:'+id,c.loadout);break;
        }
        case 'profile':{
          if(typeof m.name!=='string'||! /^[\p{L}\p{N} _-]{2,24}$/u.test(m.name.trim())||typeof m.color!=='string'||!PALETTE.includes(m.color))throw Error('Use 2–24 letters, numbers, spaces, underscores or hyphens.');
          c.profile={...c.profile,name:m.name.trim(),color:m.color};this.profiles.set(id,c.profile);this.attach(c);
          await this.ctx.storage.put('profile:'+id,c.profile);break;
        }
        case 'invite':{
          if(typeof m.id!=='string'||c.room!==HUB||this.connected.get(m.id)?.room!==HUB)throw Error('Player is not available in the hub.');
          this.book.invite(id,m.id,now,crypto.randomUUID());break;
        }
        case 'accept':if(typeof m.party!=='string'||c.room!==HUB)throw Error('Invalid invite.');else {this.book.accept(id,m.party,now);const party=this.book.party(id);await this.rescaleParty(party?.active,party?.members.length??0);}break;
        case 'decline':if(typeof m.party==='string')this.book.decline(id,m.party);else throw Error('Invalid invite.');break;
        case 'leave':{
          const party=this.book.party(id),room=party?.active;
          this.book.leave(id);await this.transfer(id,HUB);await this.rescaleParty(room,party?.members.length??0);
          if(room&&party?.members.length===0){this.battles.delete(room);await this.ctx.storage.delete('battle:'+room);}break;
        }
        case 'open':{
          if(c.room!==HUB)throw Error('Open rifts from the hub.');
          const options=m.options??DEFAULT_RIFT_OPTIONS;if(!validRiftOptions(options)||!canOpenRift(options,await this.unlocks(id)))throw Error('That rift tier is locked.');
          const inv=await this.inventory(id);this.book.open(id,this.online(),options);this.book.party(id)!.gearRun=inv.mode==='equipment';break;
        }
        case 'ready':if(typeof m.yes!=='boolean')throw Error('Invalid response.');else this.book.respond(id,m.yes);break;
        case 'cancel':this.book.cancel(id);break;
        case 'enter':{
          if(c.room!==HUB)throw Error('Already in an instance.');const room=this.book.canEnter(id),entry=await this.getBattle(room);
          if(entry?.battle.run&&(entry.battle.complete||entry.battle.run.failed)){await this.settleRift(room);if(!this.occupants(room).length){const p=this.book.party(id);if(p){p.active=null;p.closeVotes=null;}await this.saveBattle(room,true);await this.ctx.storage.put('parties',this.book.data);await this.broadcast();}throw Error('That rift has ended.');}
          await this.transfer(id,room);break;
        }
        case 'portal':{
          const entry=this.advanceRoom(c.room,now);if(!entry||!canUseRiftPortal(entry.battle,c.position))throw Error('Move closer to the return portal.');
          await this.transfer(id,HUB);break;
        }
        case 'return':if(c.room!==HUB)await this.transfer(id,HUB);break;
        case 'close':{
          const room=this.book.party(id)?.active,members=this.book.close(id,this.online());
          for(const member of members)await this.transfer(member,HUB);
          if(room&&members.length){this.battles.delete(room);await this.ctx.storage.delete('battle:'+room);}break;
        }
        case 'cancelClose':this.book.cancelClose(id);break;
        default:throw Error('Unknown command.');
      }
      await this.finishReady();
      await this.cleanupBattles();
      await this.ctx.storage.put('parties',this.book.data);
      await this.broadcast();
    }catch(e){this.send(c,{type:'notice',text:e instanceof Error?e.message:'Request failed.'});}
  }
  webSocketClose(ws:WebSocket){return this.serial(()=>this.handleClose(ws));}
  private async handleClose(ws:WebSocket){
    const a=ws.deserializeAttachment() as Attachment|null;
    if(!a||this.connected.get(a.profile.id)?.ws!==ws)return;
    const c=this.connected.get(a.profile.id)!;if(c.room!==HUB){this.advanceRoom(c.room,Date.now());await this.settleRift(c.room);}this.connected.delete(a.profile.id);
    if(c.room!==HUB)await this.saveBattle(c.room,true);
    await this.ctx.storage.put('location:'+a.profile.id,{room:c.room,position:c.position});
    this.book.disconnect(a.profile.id);await this.finishReady();
    await this.ctx.storage.put('parties',this.book.data);await this.broadcast();
  }
  async webSocketError(ws:WebSocket){await this.webSocketClose(ws);}
}
