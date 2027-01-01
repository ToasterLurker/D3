import { classBonus } from './class-skills.ts';
import type { LootState, LootDrop } from './loot.ts';
import { ARENA } from './arena.ts';
import type { ArenaGeometry } from './arena.ts';
import { generateRift, riftGeometry, seededRandom, RIFT_RULES } from './rift.ts';
import type { RiftDescriptor } from './rift.ts';
import { DEFAULT_RIFT_OPTIONS, RIFT_BALANCE, newRiftRun, updateRunClock } from './rift-run.ts';
import type { RiftOptions, RiftRun } from './rift-run.ts';
import { canOccupy, combatPosition, createPlayer } from './simulation.ts';
import type { PlayerState } from './simulation.ts';
import { Action } from './protocol.ts';
import type { InputFrame } from './protocol.ts';
import { abilities, abilityCooldown, abilityDamage, loadoutHealth, maxResource, POTION_COOLDOWN, POTION_FRACTION, PARRY_WINDOW, DODGE_TICKS, slotTriggered, normalizeLoadout, shieldBlock, blockMask } from './combat-data.ts';
import type { Loadout, Ability, Damage } from './combat-data.ts';
import { STATUS_FOR, STATUS_ELEMENT, activeStacks, stackCount, applyStatus, tickStatuses, movementFactor, attackFactor, damageFactor, conduitRadius, CONDUIT_DAMAGE } from './status.ts';
import type { StatusState } from './status.ts';
import { defenseFactor, statusImmune } from './defense.ts';
import type { Defenses } from './defense.ts';
import { ELITE_MODIFIERS, ELITE_RULES } from './elite-data.ts';
import type { EliteModifier } from './elite-data.ts';
import { CONTROL_RULES, pushAway } from './control.ts';
import type { ControlEffect, ControlKind, Body } from './control.ts';
export const BASE_ENEMIES=['swarmer','archer','soldier','brute'] as const;
export type BaseEnemy=typeof BASE_ENEMIES[number];
export type EnemyKind=BaseEnemy|'grunt'|'shooter'|'caster'|'support'|'boss';
export interface EnemyTraits {riftPower?:number;bossStyle?:'warden'|'sentinel';inner?:BaseEnemy;tier?:number;element?:Damage;elite?:boolean;statusChance?:number;defenses?:Defenses;modifier?:EliteModifier;parentId?:string;control?:ControlEffect}
export type Shape='cone'|'circle'|'line';
export interface Area {shape:Shape;x:number;y:number;angle:number;range:number;width:number}
export interface Telegraph extends Area {start:number;growEnd:number;hitAt:number;damage:number;healing:boolean;parryable:boolean;status?:'poison';element?:Damage;projectile?:boolean;statusChance?:number;statusOnly?:Damage;control?:ControlEffect}
export interface Enemy extends EnemyTraits {markedUntil?:number;markBonus?:number;suppressedUntil?:number;suppression?:number;engaged?:boolean;statuses?:StatusState;id:string;kind:EnemyKind;eliteNextAt?:number;barrierUntil?:number;frenzy?:number;lastEngaged?:number;phase?:{x:number;y:number;start:number;hitAt:number};x:number;y:number;hp:number;maxHp:number;radius:number;angle:number;nextAt:number;stunUntil:number;rootUntil?:number;staggerImmuneUntil?:number;slowUntil:number;poisonUntil:number;poisonNext:number;attack:Telegraph|null;waypoint?:{x:number;y:number};pathAt:number;turn:number}
export interface Channel {kind:'laser'|'whirlwind';slot:number;start:number;until:number;next:number}
export interface Volley {slot:number;remaining:number;next:number}
export interface Combatant {classGuardUntil?:number;classGuard?:number;classBuffUntil?:number;classBuff?:number;classMoveUntil?:number;classMove?:number;skillPosition?:{x:number;y:number};lastTarget?:string;hitCount?:number;hitTime?:number;deaths?:number;stunUntil?:number;rootUntil?:number;statuses?:StatusState;channel?:Channel;volley?:Volley;id:string;loadout:Loadout;hp:number;maxHp:number;resource:number;maxResource:number;ready:number[];parryUntil:number;blocking?:boolean;lastParryableHitAt?:number;guardUntil:number;dodgeUntil:number;potionAt:number;reloadUntil:number;lastCombat:number;poisonUntil:number;poisonNext:number;deadAt:number|null;interact:boolean;interactAt:number;revive:number;actions:number}
interface HitContext {classSkill?:boolean;ranged?:boolean;area?:boolean;trap?:boolean;execute?:boolean;noSpread?:boolean;noProc?:boolean;}
export interface Projectile {skillContext?:HitContext;id:number;x:number;y:number;angle:number;speed:number;remaining:number;damage:number;element:Damage;owner:string;radius:number;slow:boolean;poison:boolean;blastRadius?:number;hostile?:boolean;statusChance?:number;control?:ControlEffect}
export type EffectKind='control'|'summon'|'teleport'|'barrier'|'immune'|'chain'|'swing'|'shot'|'burst'|'line'|'guard'|'parry'|'parried'|'blocked'|'parryFailed'|'dodge'|'hit'|'heal'|'enemyHit'|'death'|'evade'|'reload'|'revive';
export interface CombatEvent {id:number;t:number;kind:EffectKind;x:number;y:number;angle?:number;range?:number;width?:number;shape?:Shape;element?:Damage;actor?:string;target?:string;amount?:number;slot?:number;sequence?:number;parryFailure?:'early'|'late'|'missed';targetX?:number;targetY?:number;controlKind?:ControlKind}
export interface EliteHazard extends Telegraph {sourceId:string}
export interface ClassZone {id:number;owner:string;x:number;y:number;radius:number;element:Damage;damage:number;chance:number;control?:ControlEffect;start:number;next:number;end:number;interval:number;trap:boolean;armedAt:number}
export interface Battle {classZones?:ClassZone[];loot?:LootState;rift?:RiftDescriptor;run?:RiftRun;hazards?:EliteHazard[];time:number;enemies:Enemy[];players:Record<string,Combatant>;projectiles:Projectile[];events:CombatEvent[];nextId:number;bossSpawned:boolean;complete:boolean;scale:number;seed:number}
export interface Actor {id:string;position:PlayerState}
export interface CombatView {classZones?:ClassZone[];loot?:LootDrop[];rift?:RiftDescriptor;run?:RiftRun;hazards?:EliteHazard[];type:'combat';room:string;time:number;enemies:Enemy[];players:Combatant[];projectiles:Projectile[];events:CombatEvent[];bossSpawned:boolean;complete:boolean}
const ENEMIES:Record<EnemyKind,{hp:number;radius:number;speed:number;range:number;damage:number;wait:number}>={
 swarmer:{hp:50,radius:13,speed:128,range:44,damage:9,wait:750},
 archer:{hp:60,radius:16,speed:82,range:260,damage:13,wait:1600},
 soldier:{hp:90,radius:19,speed:96,range:76,damage:18,wait:1150},
 grunt:{hp:65,radius:17,speed:103,range:68,damage:15,wait:1100},
 shooter:{hp:60,radius:16,speed:78,range:260,damage:13,wait:1600},
 brute:{hp:120,radius:25,speed:65,range:105,damage:27,wait:1800},
 caster:{hp:68,radius:19,speed:75,range:285,damage:13,wait:1900},
 support:{hp:76,radius:17,speed:72,range:180,damage:15,wait:3000},
 boss:{hp:340,radius:32,speed:78,range:150,damage:29,wait:1100}
};
export function tierMultiplier(tier=1){return 1+.5*(Math.max(1,Math.floor(tier))-1);}
export function enemyBehavior(e:Enemy):EnemyKind{return e.inner??e.kind;}
export function enemyStats(e:Enemy){
 const base=ENEMIES[e.kind],behavior=ENEMIES[enemyBehavior(e)];
 return {...base,damage:Math.round(base.damage*tierMultiplier(e.tier)*(e.riftPower??1)),range:behavior.range,wait:behavior.wait};
}
export function enemy(id:string,kind:EnemyKind,x:number,y:number,scale:number,time=0,traits:EnemyTraits={}):Enemy{
 const s=ENEMIES[kind];const tier=traits.tier??1;
 if(!Number.isInteger(tier)||tier<1)throw Error('Invalid enemy tier');
 if(traits.inner&&(traits.inner===kind||!(BASE_ENEMIES as readonly string[]).includes(kind)||!BASE_ENEMIES.includes(traits.inner)))throw Error('Invalid enemy shape combination');
 if(traits.modifier&&(!ELITE_MODIFIERS.includes(traits.modifier)||!(BASE_ENEMIES as readonly string[]).includes(kind)||traits.parentId))throw Error('Invalid elite modifier');
 const maxHp=Math.round(s.hp*scale*tierMultiplier(tier));
 return {id,kind,...traits,tier,...(traits.modifier?{elite:true,eliteNextAt:time+3000,barrierUntil:0,frenzy:0}:{}),defenses:{physical:kind==='soldier'?15:kind==='brute'?30:0,...traits.defenses},...(kind==='caster'?{modifier:'vampiric' as const}:{}),x,y,hp:maxHp,maxHp,radius:s.radius,angle:0,nextAt:time+650,stunUntil:0,slowUntil:0,poisonUntil:0,poisonNext:0,attack:null,pathAt:0,turn:0};
}
export function newBattle(partySize=1):Battle{
 const scale=1+.5*(Math.min(4,Math.max(1,partySize))-1);
 return {time:0,hazards:[],enemies:[enemy('swarmer-1','swarmer',530,360,scale),enemy('swarmer-2','swarmer',870,560,scale),enemy('swarmer-3','swarmer',520,565,scale,0,{modifier:'volatile'}),enemy('archer-1','archer',980,365,scale,0,{modifier:'vampiric',control:{kind:'root',chance:.20}}),enemy('ranged-swarmer','swarmer',1010,560,scale,0,{inner:'archer',tier:2,modifier:'frenzied'}),enemy('magic-archer','archer',920,475,scale,0,{element:'arcane',modifier:'shielded',statusChance:.25}),enemy('melee-archer','archer',610,580,scale,0,{inner:'swarmer',element:'fire',statusChance:.25,modifier:'phasewalker'}),enemy('soldier-1','soldier',580,300,scale,0,{modifier:'summoner',control:{kind:'stun',chance:.15}}),enemy('brute-1','brute',820,275,scale,0,{modifier:'mending',control:{kind:'knockback',chance:.35}}),enemy('ranged-brute','brute',1050,760,scale,0,{inner:'archer'}),enemy('slamming-soldier','soldier',820,660,scale,0,{inner:'brute',element:'frost',statusChance:.25,defenses:{frost:50},modifier:'frostbound'})],players:{},projectiles:[],events:[],nextId:1,bossSpawned:false,complete:false,scale,seed:1337};
}

export function newRiftBattle(rift:RiftDescriptor,partySize=1,options:RiftOptions=DEFAULT_RIFT_OPTIONS,now=0):Battle{
 const b=newBattle(partySize),map=generateRift(rift),rand=seededRandom(rift.seed^0x517e12);
 b.rift=rift;b.seed=rift.seed;
 const rooms=map.chunks.filter(c=>c.id!==map.spawnChunk&&c.id!==map.bossChunk);
 // Terrain and encounter placement use independent random streams.
 const offsets=[{x:0,y:-78},{x:78,y:0},{x:0,y:78},{x:-78,y:0}];
 const elements:Damage[]=['arcane','fire','frost','lightning','poison'];
 const pick=<T>(list:readonly T[])=>list[Math.floor(rand()*list.length)];
 const roster:Enemy[]=[];
 for(const room of rooms){
  const count=RIFT_BALANCE.packMin+Math.floor(rand()*(RIFT_BALANCE.packMax-RIFT_BALANCE.packMin+1));
  for(let i=0;i<count;i++){
   const kind=pick(BASE_ENEMIES),traits:EnemyTraits={riftPower:1+(options.tier-1)*RIFT_BALANCE.tierDamage};
   if(rand()<RIFT_BALANCE.hybridChance)traits.inner=pick(BASE_ENEMIES.filter(k=>k!==kind));
   if(rand()<RIFT_BALANCE.elementChance){traits.element=pick(elements);traits.statusChance=.20;}
   if(rand()<RIFT_BALANCE.eliteChance)traits.modifier=pick(ELITE_MODIFIERS);
   if(rand()<RIFT_BALANCE.tierTwoChance)traits.tier=2;
   if(rand()<.10)traits.control={kind:pick(['stun','root','knockback'] as const),chance:.20};
   const o=offsets[(i+room.rotation)%offsets.length];
   roster.push(enemy('pack-'+room.id+'-'+i,kind,room.center.x+o.x,room.center.y+o.y,b.scale*(1+(options.tier-1)*RIFT_BALANCE.tierHealth),0,traits));
  }
 }
 b.enemies=roster;b.run=newRiftRun(options,roster.length,now);return b;
}
const terrain=(b:Battle)=>riftGeometry(b.rift);
const battleClear=(b:Battle,a:{x:number;y:number},c:{x:number;y:number},r=2)=>segmentClear(a,c,r,terrain(b));
const battleOccupy=(b:Battle,x:number,y:number,r:number)=>canOccupy(x,y,r,terrain(b));

export function scaleRiftParty(b:Battle,size:number){
 if(!b.run||b.complete||b.run.failed)return;
 const next=1+.5*(Math.min(4,Math.max(1,size))-1);if(next===b.scale)return;
 for(const e of b.enemies){if(e.hp<=0)continue;const fraction=e.hp/e.maxHp;
  e.maxHp=Math.max(1,Math.round(ENEMIES[e.kind].hp*next*tierMultiplier(e.tier)*(1+(b.run.tier-1)*RIFT_BALANCE.tierHealth)));
  e.hp=Math.max(1,Math.min(e.maxHp,Math.round(e.maxHp*fraction)));
 }
 b.scale=next;
}
export function makeCombatant(id:string,loadout:Loadout):Combatant{
 const hp=loadoutHealth(loadout),max=maxResource(loadout);
 return {id,loadout,hp,maxHp:hp,resource:loadout.kit==='warrior'?0:max,maxResource:max,ready:[0,0,0,0,0,0],parryUntil:0,guardUntil:0,dodgeUntil:0,potionAt:0,reloadUntil:0,lastCombat:0,poisonUntil:0,poisonNext:0,deadAt:null,interact:false,interactAt:0,revive:0,actions:0};
}
export function addCombatant(b:Battle,id:string,loadout:Loadout){const p=b.players[id]??(b.players[id]=makeCombatant(id,normalizeLoadout(loadout)));p.loadout=normalizeLoadout(p.loadout);return p;}
function emit(b:Battle,e:Omit<CombatEvent,'id'|'t'>){b.events.push({...e,id:b.nextId++,t:b.time});if(b.events.length>100)b.events.shift();}
const distance=(a:{x:number;y:number},b:{x:number;y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const diffAngle=(a:number,b:number)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
export function areaContains(a:Area,p:{x:number;y:number},radius=0){
 const dx=p.x-a.x,dy=p.y-a.y,d=Math.hypot(dx,dy);
 if(a.shape==='circle')return d<=a.range+radius;
 if(a.shape==='cone')return d<=a.range+radius&&(d<=radius||Math.abs(diffAngle(Math.atan2(dy,dx),a.angle))<=a.width+Math.asin(Math.min(1,radius/d)));
 const along=dx*Math.cos(a.angle)+dy*Math.sin(a.angle),cross=-dx*Math.sin(a.angle)+dy*Math.cos(a.angle);
 return along>=-radius&&along<=a.range+radius&&Math.abs(cross)<=a.width+radius;
}
export function segmentClear(a:{x:number;y:number},b:{x:number;y:number},radius=2,arena:ArenaGeometry=ARENA){
 const n=Math.max(1,Math.ceil(distance(a,b)/10));for(let i=1;i<=n;i++)if(!canOccupy(a.x+(b.x-a.x)*i/n,a.y+(b.y-a.y)*i/n,radius,arena))return false;return true;
}
// Static grid route fallback; recomputed only when a direct path is blocked.
export function nextWaypoint(from:{x:number;y:number},to:{x:number;y:number},radius:number,arena:ArenaGeometry=ARENA){
 const size=44,cols=Math.floor(arena.width/size),rows=Math.floor(arena.height/size);
 const pos=(i:number)=>({x:(i%cols+.5)*size,y:(Math.floor(i/cols)+.5)*size});
 const nearest=(p:{x:number;y:number})=>{
  let best=-1,dist=Infinity;const cx=Math.floor(p.x/size),cy=Math.floor(p.y/size);
  for(let y=Math.max(0,cy-2);y<=Math.min(rows-1,cy+2);y++)for(let x=Math.max(0,cx-2);x<=Math.min(cols-1,cx+2);x++){
   const i=y*cols+x,t=pos(i),d=distance(p,t);
   if(d<dist&&canOccupy(t.x,t.y,radius,arena)&&segmentClear(p,t,radius,arena)){best=i;dist=d;}
  }return best;
 };
 const start=nearest(from),target=nearest(to);if(start<0||target<0)return from;
 if(start===target)return pos(start);
 const queue=[start],seen=new Map<number,number>([[start,-1]]);
 for(let h=0;h<queue.length;h++){
  const i=queue[h];if(i===target)break;
  const x=i%cols,y=Math.floor(i/cols);
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
   const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=cols||ny>=rows)continue;
   const j=ny*cols+nx,p=pos(j);if(seen.has(j)||!canOccupy(p.x,p.y,radius,arena)||!segmentClear(pos(i),p,radius,arena))continue;
   seen.set(j,i);queue.push(j);
  }
 }
 if(!seen.has(target))return from;
 let step=target;while(seen.get(step)!==start)step=seen.get(step)!;
 return segmentClear(from,pos(step),radius,arena)?pos(step):pos(start);
}
function moveEnemy(b:Battle,e:Enemy,target:{x:number;y:number},dt:number,retreat=false){
 if((e.rootUntil??0)>b.time)return;
 let goal=target;
 if(!retreat&&!battleClear(b,e,target,e.radius)){
  if(b.time>=e.pathAt||!e.waypoint||distance(e,e.waypoint)<8){e.waypoint=nextWaypoint(e,target,e.radius,terrain(b));e.pathAt=b.time+420;}
  goal=e.waypoint??e;
 }
 const a=Math.atan2(goal.y-e.y,goal.x-e.x)+(retreat?Math.PI:0),speed=enemyStats(e).speed*Math.min(e.slowUntil>b.time?.47:1,movementFactor(e.statuses,b.time)),step=Math.min(speed*dt/1000,retreat?Infinity:distance(e,goal));
 for(const off of [0,.6,-.6,1.2,-1.2,1.8,-1.8]){
  const x=e.x+Math.cos(a+off)*step,y=e.y+Math.sin(a+off)*step;
  if(battleOccupy(b,x,y,e.radius)&&!b.enemies.some(o=>o!==e&&o.hp>0&&Math.hypot(x-o.x,y-o.y)<(o.radius+e.radius)*.70)){e.x=x;e.y=y;return;}
 }
}
const bonus=(p:Combatant|undefined,key:string)=>p?classBonus(p.loadout,key):0;
const controlled=(e:Enemy,now:number)=>e.stunUntil>now||(e.rootUntil??0)>now||stackCount(e.statuses,'chill',now)>0||e.slowUntil>now;
const resourceAdd=(p:Combatant,n:number)=>{p.resource=Math.min(p.maxResource,Math.max(0,p.resource+n));};
const rageGain=(p:Combatant,n:number,hurt=false)=>resourceAdd(p,n*(1+bonus(p,'rageGain')+(hurt?bonus(p,'rageHurt'):0)+bonus(p,'lowHpRage')*(1-p.hp/p.maxHp)));
const reloadTime=(p:Combatant)=>Math.round(2000*Math.max(.35,1-bonus(p,'reloadSpeed')));
const playerMoveFactor=(p:Combatant,now:number)=>movementFactor(p.statuses,now)*(1+bonus(p,'move')+((p.classMoveUntil??0)>now?p.classMove??0:0));
function statusTuning(p:Combatant|undefined,element:Damage){
 return {duration:bonus(p,'duration:'+element),dot:bonus(p,'dot:'+element),cap:element==='poison'?bonus(p,'poisonCap'):0,moveSlow:element==='frost'?bonus(p,'chillMove'):0,attackSlow:element==='frost'?bonus(p,'chillAttack'):0,radiusBonus:element==='lightning'?bonus(p,'conduitRadius'):0};
}
function hurtEnemy(b:Battle,e:Enemy,n:number,owner:string,element:Damage,slow=false,poison=false,chance=0,dot=false,context:HitContext={}){
 if(e.hp<=0)return false;
 e.engaged=true;
 const p=b.players[owner],low=e.hp<=e.maxHp*.35;
 let amount=n;
 if(p&&!dot){
  if(b.time-(p.hitTime??-10000)>2500){p.hitCount=0;p.lastTarget=undefined;}
  p.hitCount=p.lastTarget===e.id?Math.min(5,(p.hitCount??0)+1):1;p.lastTarget=e.id;p.hitTime=b.time;
  const marked=(e.markedUntil??0)>b.time;
  let extra=bonus(p,'damage:'+element)+(context.classSkill?bonus(p,'classDamage'):0)+(context.ranged?bonus(p,'rangedDamage'):0)+(context.area?bonus(p,'areaDamage'):0)+(context.trap?bonus(p,'trapDamage'):0)
   +(controlled(e,b.time)?bonus(p,'controlledDamage'):0)+(stackCount(e.statuses,'vulnerability',b.time)?bonus(p,'vulnerableDamage'):0)+(low?bonus(p,'woundedDamage')+(context.execute ? .65 : 0):0)
   +bonus(p,'sustained')*(p.hitCount??0)/5+(p.resource>=p.maxResource*.75?bonus(p,'highResourceDamage'):0)+(p.resource<=p.maxResource*.25?bonus(p,'lowResourceDamage'):0)
   +(marked?bonus(p,'markedDamage'):0)+(p.skillPosition&&distance(p.skillPosition,e)>250?bonus(p,'longDamage'):0);
  for(const type of ['fire','frost','lightning','poison','arcane','physical'] as const)if(stackCount(e.statuses,STATUS_FOR[type],b.time))extra+=bonus(p,'statusDamage:'+type);
  amount*=1+extra+((p.classBuffUntil??0)>b.time?p.classBuff??0:0);
  const critChance=bonus(p,'crit')+bonus(p,'precision')*Math.max(0,(p.hitCount??1)-1);
  if(critChance>0&&random(b)<Math.min(.75,critChance)){amount*=1.5+bonus(p,'critDamage');resourceAdd(p,bonus(p,'resourceCrit'));if(bonus(p,'critReset'))for(let i=2;i<6;i++)p.ready[i]=Math.max(b.time,p.ready[i]-Math.round((p.ready[i]-b.time)*bonus(p,'critReset')));}
 }
 const armor=Math.max(0,(e.defenses?.[element]??0)-bonus(p,'penetration:'+element));
 const defense=100/(100+armor),mark=(e.markedUntil??0)>b.time?1+(e.markBonus??0):1;
 const damage=Math.min(e.hp,Math.max(1,Math.round(amount*defense*damageFactor(e.statuses,b.time)*eliteShieldFactor(e,b.time,dot)*mark)));e.hp-=damage;
 if(slow&&!statusImmune(e.defenses,'frost'))e.slowUntil=b.time+2300;
 if(poison&&!statusImmune(e.defenses,'poison')){e.poisonUntil=b.time+2700;e.poisonNext=b.time+600;}
 const proc=dot||context.noProc?0:Math.min(1,chance+bonus(p,'chance:'+element));
 if(e.hp>0&&proc>0&&random(b)<proc){if(statusImmune(e.defenses,element))emit(b,{kind:'immune',x:e.x,y:e.y,target:e.id,element});else applyStatus(e.statuses??={},STATUS_FOR[element],b.time,amount,owner,statusTuning(p,element));}
 emit(b,{kind:'hit',x:e.x,y:e.y,amount:damage,target:e.id,actor:owner,element});
 if(p){p.lastCombat=b.time;if(!dot&&p.loadout.kit==='warrior')rageGain(p,7);}
 if(e.hp===0){
  const burn=activeStacks(e.statuses,'burn',b.time)[0],poisons=activeStacks(e.statuses,'poison',b.time);
  enemyDeath(b,e);if(p){resourceAdd(p,bonus(p,'resourceKill'));
   if(!context.noSpread&&(burn||poisons.length))for(const near of b.enemies.filter(v=>v.hp>0&&distance(v,e)<=110&&battleClear(b,e,v))){
    if(burn&&bonus(p,'burnSpread')&&!statusImmune(near.defenses,'fire'))applyStatus(near.statuses??={}, 'burn',b.time,burn.damage/.30,owner,statusTuning(p,'fire'));
    if(burn&&bonus(p,'burnExplosion'))hurtEnemy(b,near,burn.damage*bonus(p,'burnExplosion'),owner,'fire',false,false,0,false,{noSpread:true,noProc:true,area:true});
    if(poisons.length&&near.hp>0&&bonus(p,'poisonSpread')>0&&random(b)<Math.min(1,bonus(p,'poisonSpread'))&&!statusImmune(near.defenses,'poison'))applyStatus(near.statuses??={},'poison',b.time,poisons[0].damage/.12,owner,statusTuning(p,'poison'));
   }
  }
 }
 return true;
}
function random(b:Battle){b.seed=(Math.imul(b.seed,1664525)+1013904223)>>>0;return b.seed/4294967296;}
function eliteShieldFactor(e:Enemy,now:number,dot:boolean){
 if(dot||e.modifier!=='shielded'||e.stunUntil>now)return 1;
 if(e.eliteNextAt===undefined)return .75; // migrated legacy modifier
 return (e.barrierUntil??0)>now?1-ELITE_RULES.shielded.reduction:1;
}
function enemyAttackFactor(e:Enemy,now:number){
 return attackFactor(e.statuses,now)*(e.modifier==='frenzied'?1+(e.frenzy??0)*ELITE_RULES.frenzied.ratePerStack:1);
}
function enemyDeath(b:Battle,e:Enemy){
 e.attack=null;e.phase=undefined;e.statuses=undefined;
 if(e.modifier==='volatile'){
  const r=ELITE_RULES.volatile;
  (b.hazards??=[]).push({sourceId:e.id,shape:'circle',x:e.x,y:e.y,angle:0,range:r.radius,width:0,start:b.time,growEnd:b.time+r.delay,hitAt:b.time+r.delay,damage:Math.round(enemyStats(e).damage*r.damageMultiplier),healing:false,parryable:false,element:'fire'});
 }
 for(const minion of b.enemies)if(minion.parentId===e.id&&minion.hp>0){minion.hp=0;minion.attack=null;minion.statuses=undefined;emit(b,{kind:'death',x:minion.x,y:minion.y,target:minion.id});}
 emit(b,{kind:'death',x:e.x,y:e.y,target:e.id});
}
function freeSpot(b:Battle,center:{x:number;y:number},radius:number,offset:number,actors:Actor[],ignore?:string){
 for(let ring=0;ring<3;ring++)for(let i=0;i<12;i++){
  const angle=i*Math.PI/6,dist=offset+ring*24,x=center.x+Math.cos(angle)*dist,y=center.y+Math.sin(angle)*dist;
  if(!battleOccupy(b,x,y,radius)||b.enemies.some(o=>o.id!==ignore&&o.hp>0&&distance(o,{x,y})<o.radius+radius+5)||actors.some(a=>b.players[a.id]?.hp>0&&distance(a.position,{x,y})<ARENA.radius+radius+8))continue;
  return {x,y};
 }
 return null;
}
function summonMinions(b:Battle,e:Enemy,actors:Actor[],kind:'swarmer'|'support',count:number,cap:number){
 const living=b.enemies.filter(o=>o.parentId===e.id&&o.hp>0).length;
 for(let i=0;i<Math.min(count,cap-living);i++){
  const pos=freeSpot(b,e,ENEMIES[kind].radius,e.radius+ENEMIES[kind].radius+8,actors);if(!pos)break;
  const minion=enemy('minion-'+b.nextId++,kind,pos.x,pos.y,b.scale*(1+((b.run?.tier??1)-1)*RIFT_BALANCE.tierHealth),b.time,{parentId:e.id,tier:e.tier??1,riftPower:e.riftPower});
  b.enemies.push(minion);emit(b,{kind:'summon',x:pos.x,y:pos.y,actor:e.id,target:minion.id,element:kind==='support'?'frost':'arcane'});
 }
}
// Returns true when a modifier is occupying the enemy's normal action.
function eliteTick(b:Battle,e:Enemy,target:Actor|undefined,actors:Actor[]){
 if(!e.modifier||e.eliteNextAt===undefined)return false;
 const engaged=!!target&&distance(e,target.position)<=ELITE_RULES.engagementRange;
 if(e.modifier==='frenzied'){
  if(engaged){e.lastEngaged=b.time;if(b.time>=e.eliteNextAt){e.frenzy=Math.min(ELITE_RULES.frenzied.cap,(e.frenzy??0)+1);e.eliteNextAt=b.time+ELITE_RULES.frenzied.interval;}}
  else if(b.time-(e.lastEngaged??0)>=ELITE_RULES.frenzied.reset){e.frenzy=0;e.eliteNextAt=b.time+ELITE_RULES.frenzied.interval;}
  return false;
 }
 if(e.phase){
  if((e.rootUntil??0)>b.time){e.phase=undefined;return false;}
  if(b.time<e.phase.hitAt)return true;
  const phase=e.phase;e.phase=undefined;const pos=freeSpot(b,{x:phase.x,y:phase.y},e.radius,0,actors,e.id);
  if(pos){emit(b,{kind:'teleport',x:e.x,y:e.y,targetX:pos.x,targetY:pos.y,actor:e.id,element:'arcane'});e.x=pos.x;e.y=pos.y;e.waypoint=undefined;e.pathAt=0;e.nextAt=Math.max(e.nextAt,b.time+500);}
  return true;
 }
 if(!engaged||b.time<e.eliteNextAt)return false;
 if(e.modifier==='shielded'){
  e.barrierUntil=b.time+ELITE_RULES.shielded.duration;e.eliteNextAt=b.time+ELITE_RULES.shielded.interval;
  emit(b,{kind:'barrier',x:e.x,y:e.y,actor:e.id});return false;
 }
 if(e.attack)return false; // do not interrupt a normal telegraph
 switch(e.modifier){
 case 'summoner':{const r=ELITE_RULES.summoner;summonMinions(b,e,actors,'swarmer',r.count,r.cap);e.eliteNextAt=b.time+r.interval;return true;}
 case 'mending':{const r=ELITE_RULES.mending;summonMinions(b,e,actors,'support',r.count,r.cap);e.eliteNextAt=b.time+r.interval;return true;}
 case 'phasewalker':{if((e.rootUntil??0)>b.time)return false;const r=ELITE_RULES.phasewalker;const pos=freeSpot(b,target!.position,e.radius,r.distance,actors,e.id);e.eliteNextAt=b.time+r.interval;if(pos){e.phase={...pos,start:b.time,hitAt:b.time+r.windup};return true;}break;}
 case 'frostbound':{const r=ELITE_RULES.frostbound;e.eliteNextAt=b.time+r.interval;e.attack={shape:'circle',x:e.x,y:e.y,angle:0,range:r.radius,width:0,start:b.time,growEnd:b.time+r.windup,hitAt:b.time+r.windup,damage:0,healing:false,parryable:false,element:'frost',statusOnly:'frost'};return true;}
 }
 return false;
}
function enemyControl(b:Battle,e:Enemy,kind:ControlKind,origin:{x:number;y:number},parry=false,actors:Actor[]=[],owner?:Combatant){
 if(e.hp<=0)return false;
 if(e.kind==='boss'&&(!parry||kind!=='stun'||(e.staggerImmuneUntil??0)>b.time)){
  emit(b,{kind:'immune',x:e.x,y:e.y,target:e.id,controlKind:kind});return false;
 }
 if(kind==='stun'){
  const duration=parry?CONTROL_RULES.parryStun:Math.round(CONTROL_RULES.stun*(1+bonus(owner,'controlDuration')));
  e.stunUntil=Math.max(e.stunUntil,b.time+duration);e.attack=null;e.phase=undefined;
  if(e.kind==='boss')e.staggerImmuneUntil=e.stunUntil+CONTROL_RULES.bossStaggerImmunity;
 }else if(kind==='root'){e.rootUntil=Math.max(e.rootUntil??0,b.time+Math.round(CONTROL_RULES.root*(1+bonus(owner,'controlDuration')+bonus(owner,'rootDuration'))));e.phase=undefined;}
 else{
  const bodies:Body[]=b.enemies.filter(o=>o!==e&&o.hp>0);
  for(const a of actors)if(b.players[a.id]?.hp>0)bodies.push({...a.position,radius:ARENA.radius});
  const pos=pushAway(e,origin,bodies,(x,y,r)=>battleOccupy(b,x,y,r),e.angle,1+bonus(owner,'knockback'));
  if(pos.x!==e.x||pos.y!==e.y){e.x=pos.x;e.y=pos.y;e.attack=null;e.phase=undefined;e.waypoint=undefined;e.pathAt=0;}
 }
 // Successful parry already has its own feedback.
 if(!parry)emit(b,{kind:'control',x:e.x,y:e.y,target:e.id,controlKind:kind});
 return true;
}
function syncPlayerControl(b:Battle,a:Actor,p:Combatant){
 a.position.stunned=(p.stunUntil??0)>b.time;a.position.rooted=(p.rootUntil??0)>b.time;
 if(a.position.stunned){a.position.blocking=false;p.blocking=false;p.interact=false;}
 if((a.position.stunned||a.position.rooted)&&a.position.dodge)a.position.dodge.ticks=0;
}
function playerControl(b:Battle,a:Actor,p:Combatant,kind:ControlKind,origin:{x:number;y:number},actors:Actor[]){
 if(p.hp<=0)return;
 if(kind==='stun'){
  p.stunUntil=Math.max(p.stunUntil??0,b.time+CONTROL_RULES.stun);p.channel=undefined;p.volley=undefined;p.reloadUntil=0;p.parryUntil=0;p.interact=false;p.dodgeUntil=0;
 }else if(kind==='root'){p.rootUntil=Math.max(p.rootUntil??0,b.time+CONTROL_RULES.root);}
 else{
  const bodies:Body[]=b.enemies.filter(e=>e.hp>0);
  for(const other of actors)if(other.id!==a.id&&b.players[other.id]?.hp>0)bodies.push({...other.position,radius:ARENA.radius});
  const pos=pushAway({...a.position,radius:ARENA.radius},origin,bodies,(x,y,r)=>battleOccupy(b,x,y,r),a.position.angle);
  if(pos.x!==a.position.x||pos.y!==a.position.y){Object.assign(a.position,pos);if(p.channel?.kind==='laser')p.channel=undefined;p.interact=false;}
 }
 syncPlayerControl(b,a,p);emit(b,{kind:'control',x:a.position.x,y:a.position.y,target:a.id,controlKind:kind});
}
function healPlayer(b:Battle,a:Actor,p:Combatant,amount:number){
 const n=Math.min(p.maxHp-p.hp,Math.round(amount*(1+bonus(p,'healing'))));if(n<=0)return;p.hp+=n;emit(b,{kind:'heal',x:a.position.x,y:a.position.y,amount:n,target:a.id});
}
function hurtPlayer(b:Battle,a:Actor,p:Combatant,n:number,attacker?:Enemy,parryable=false,status?:'poison',impactAt=b.time,element:Damage=status?'poison':attacker?.element??'physical',chance=0,dot=false){
 if(p.hp<=0)return false;
 const loc={x:a.position.x,y:a.position.y};
 if(!dot&&p.dodgeUntil>b.time){emit(b,{kind:'evade',...loc,target:a.id});return false;}
 if(!dot&&!a.position.blocking&&parryable&&p.parryUntil>=impactAt&&p.parryUntil>0&&impactAt>=p.parryUntil-PARRY_WINDOW){
  p.parryUntil=0;if(attacker)enemyControl(b,attacker,'stun',a.position,true);
  emit(b,{kind:'parried',...loc,angle:a.position.angle,actor:a.id,target:attacker?.id});return false;
 }
 if(!dot&&attacker&&random(b)<Math.min(.18,p.loadout.stats.dex*.003)){emit(b,{kind:'evade',...loc,target:a.id});return false;}
 // The shield mitigates attack damage, not status attacks or periodic status damage.
 const block=!dot&&a.position.blocking&&attacker&&!status?Math.max(0,Math.min(.99,shieldBlock(p.loadout))):0;
 const afterDefense=n*defenseFactor(p.loadout.defenses,element)*damageFactor(p.statuses,b.time)*(1-Math.min(.65,bonus(p,'mitigation')+(p.hp<=p.maxHp*.35?bonus(p,'lowHpMitigation'):0)))*(attacker&&(attacker.suppressedUntil??0)>b.time?1-Math.min(.65,attacker.suppression??0):1);
 const guard=!dot?Math.max(p.guardUntil>b.time?.5:0,(p.classGuardUntil??0)>b.time?p.classGuard??0:0):0;
 const mitigated=Math.max(1,Math.round(afterDefense*(block?1-block:1-guard)));
 const damage=Math.min(p.hp,mitigated);
 if(block>0)emit(b,{kind:'blocked',...loc,actor:a.id,target:attacker?.id,amount:Math.max(0,Math.round(afterDefense)-mitigated)});
 if(parryable&&attacker)p.lastParryableHitAt=impactAt;
 p.hp-=damage;if(!dot&&attacker?.modifier==='vampiric'&&attacker.hp>0){const amount=Math.min(attacker.maxHp-attacker.hp,Math.ceil(damage*ELITE_RULES.vampiric.fraction));if(amount>0){attacker.hp+=amount;emit(b,{kind:'heal',x:attacker.x,y:attacker.y,amount,target:attacker.id});}}p.lastCombat=b.time;p.revive=0;if(p.interact)for(const other of Object.values(b.players))if(other.hp<=0)other.revive=0;p.interact=false;
 if(!dot&&p.loadout.kit==='warrior')rageGain(p,10,true);
 if(status&&!statusImmune(p.loadout.defenses,'poison')){p.poisonUntil=b.time+3000;p.poisonNext=b.time+600;}
 if(p.hp>0&&chance>0&&random(b)<chance){if(statusImmune(p.loadout.defenses,element))emit(b,{kind:'immune',...loc,target:a.id,element});else {applyStatus(p.statuses??={},STATUS_FOR[element],b.time,n,attacker?.id??'');a.position.moveFactor=playerMoveFactor(p,b.time);}}
 emit(b,{kind:'hit',...loc,amount:damage,target:a.id,element});
 if(p.hp===0){p.classGuardUntil=0;p.classBuffUntil=0;p.classMoveUntil=0;p.deaths=(p.deaths??0)+1;if(b.run?.deadline!==undefined){b.run.deadline-=RIFT_BALANCE.deathPenaltyMs;b.run.remainingMs=Math.max(0,(b.run.remainingMs??0)-RIFT_BALANCE.deathPenaltyMs);}p.stunUntil=0;p.rootUntil=0;a.position.stunned=false;a.position.rooted=false;p.statuses=undefined;a.position.moveFactor=1;p.channel=undefined;p.volley=undefined;p.deadAt=b.time;p.revive=0;p.blocking=false;a.position.blocking=false;a.position.downed=true;if(a.position.dodge)a.position.dodge.ticks=0;emit(b,{kind:'death',...loc,target:a.id});}
 return true;
}
// Reserve all direct targets before chaining so area attacks never double-hit them.
function enemyHits(b:Battle,targets:Enemy[],damage:number,owner:string,element:Damage,chance=0,slow=false,poison=false,control?:ControlEffect,source?:{x:number;y:number},actors:Actor[]=[],context:HitContext={}){
 let resetControl=false;const player=b.players[owner],visited=new Set(targets.map(e=>e.id));
 const origins:{e:Enemy;radius:number}[]=[];
 for(const e of targets){
  const previous=statusImmune(e.defenses,'lightning')?0:conduitRadius(e.statuses,b.time);
  if(hurtEnemy(b,e,damage,owner,element,slow,poison,chance,false,context)){
   if(control&&e.hp>0&&random(b)<control.chance&&enemyControl(b,e,control.kind,source??e,false,actors,player)){
    if(player&&bonus(player,'enemySuppress')){e.suppressedUntil=b.time+3000;e.suppression=bonus(player,'enemySuppress');}
    if(player&&context.classSkill&&bonus(player,'controlReset'))resetControl=true;
   }
   if(element==='lightning'){const radius=Math.max(previous,statusImmune(e.defenses,'lightning')?0:conduitRadius(e.statuses,b.time));if(radius)origins.push({e,radius});}
  }
 }
 if(resetControl&&player)for(let i=2;i<6;i++)if(abilities(player.loadout)[i].control)player.ready[i]=Math.max(b.time,player.ready[i]-Math.round((player.ready[i]-b.time)*bonus(player,'controlReset')));
 for(const {e,radius} of origins)for(const next of b.enemies){
  if(next.hp<=0||visited.has(next.id)||distance(e,next)>radius||!battleClear(b,e,next))continue;
  visited.add(next.id);
  emit(b,{kind:'chain',x:e.x,y:e.y,targetX:next.x,targetY:next.y,element:'lightning',actor:owner,target:next.id});
  hurtEnemy(b,next,damage*CONDUIT_DAMAGE*(1+bonus(player,'bounceDamage')),owner,'lightning',false,false,0,false,{...context,noProc:true});
 }
}
function playerHits(b:Battle,targets:Actor[],actors:Actor[],damage:number,attacker:Enemy|undefined,element:Damage,chance=0,parryable=false,status?:'poison',impactAt=b.time,control?:ControlEffect,source?:{x:number;y:number}){
 const visited=new Set(targets.map(a=>a.id));
 const origins:{a:Actor;radius:number}[]=[];
 for(const a of targets){const p=b.players[a.id];if(!p)continue;const previous=statusImmune(p.loadout.defenses,'lightning')?0:conduitRadius(p.statuses,b.time);
  if(hurtPlayer(b,a,p,damage,attacker,parryable,status,impactAt,element,chance)){
   if(control&&p.hp>0&&random(b)<control.chance)playerControl(b,a,p,control.kind,source&&distance(source,a.position)>.001?source:attacker??a.position,actors);
   if(element==='lightning'){const radius=Math.max(previous,statusImmune(p.loadout.defenses,'lightning')?0:conduitRadius(p.statuses,b.time));if(radius)origins.push({a,radius});}
  }
 }
 for(const {a,radius} of origins)for(const next of actors){
  if(!b.players[next.id]?.hp||visited.has(next.id)||distance(a.position,next.position)>radius||!battleClear(b,a.position,next.position))continue;
  visited.add(next.id);
  emit(b,{kind:'chain',x:a.position.x,y:a.position.y,targetX:next.position.x,targetY:next.position.y,element:'lightning',actor:attacker?.id,target:next.id});
  hurtPlayer(b,next,b.players[next.id],damage*CONDUIT_DAMAGE,attacker,false,undefined,b.time,'lightning');
 }
}
export function telegraphStage(a:Telegraph,time:number):{growth:number;flash:boolean;parry:boolean}{
 if(!a.parryable||a.healing)return {growth:Math.max(0,Math.min(1,(time-a.start)/Math.max(1,a.hitAt-a.start))),flash:false,parry:false};
 if(time<a.growEnd)return {growth:Math.max(0,Math.min(1,(time-a.start)/(a.growEnd-a.start))),flash:false,parry:false};
 const t=time-a.growEnd;
 return {growth:1,flash:(t>=0&&t<105)||(t>=190&&t<295),parry:t>=295&&time<a.hitAt};
}
function windup(b:Battle,e:Enemy,target:Actor|null,ally?:Enemy):Telegraph{
 const s=enemyStats(e),behavior=enemyBehavior(e);let projectile=false;let shape:Shape='cone',x=e.x,y=e.y,range=s.range+15,width=1,angle=e.angle,healing=false,parryable=true,status:Telegraph['status'];
 if(target){angle=Math.atan2(target.position.y-e.y,target.position.x-e.x);}
 switch(behavior){
  case 'swarmer':range=s.range+8;width=.7;break;
  case 'soldier':range=s.range+12;width=1.05;break;
  case 'archer':shape='line';range=360;width=8;parryable=false;projectile=true;break;
  case 'shooter':shape='line';range=310;width=15;parryable=false;break;
  case 'brute':shape='circle';range=117;width=0;break;
  case 'caster':shape='circle';x=target!.position.x;y=target!.position.y;range=76;width=0;parryable=false;status='poison';break;
  case 'support':shape='circle';x=ally?.x??e.x;y=ally?.y??e.y;range=94;width=0;healing=true;parryable=false;break;
  case 'boss':e.turn++;if(e.bossStyle==='sentinel'){if(e.turn%3===1){shape='circle';x=target!.position.x;y=target!.position.y;range=90;width=0;parryable=false;}else if(e.turn%3===2){shape='cone';range=220;width=1.45;}else{shape='circle';range=180;width=0;}}else if(e.turn%3===1){shape='circle';range=160;width=0;}else if(e.turn%3===2){shape='cone';range=190;width=1.05;}else{shape='line';range=340;width=31;parryable=false;}break;
 }
 const growEnd=b.time+Math.round((behavior==='swarmer'?200:behavior==='archer'?500:behavior==='soldier'?400:behavior==='brute'?680:e.kind==='boss'?800:550)/enemyAttackFactor(e,b.time));
 return {shape,x,y,angle,range,width,start:b.time,growEnd,hitAt:projectile?growEnd:growEnd+295+PARRY_WINDOW,damage:s.damage,healing,parryable,status,element:e.element??(status?'poison':'physical'),projectile,statusChance:e.statusChance,control:e.control};
}
function triggerEnemy(b:Battle,e:Enemy,a:Telegraph,actors:Actor[]){
 if(a.statusOnly){
  emit(b,{kind:'enemyHit',x:a.x,y:a.y,angle:a.angle,range:a.range,width:a.width,shape:a.shape,element:a.statusOnly});
  for(const actor of actors){const p=b.players[actor.id];if(!p||p.hp<=0||!areaContains(a,actor.position,ARENA.radius)||!battleClear(b,e,actor.position))continue;
   if(p.dodgeUntil>b.time){emit(b,{kind:'evade',x:actor.position.x,y:actor.position.y,target:actor.id});continue;}
   if(statusImmune(p.loadout.defenses,a.statusOnly)){emit(b,{kind:'immune',x:actor.position.x,y:actor.position.y,target:actor.id,element:a.statusOnly});continue;}
   applyStatus(p.statuses??={},STATUS_FOR[a.statusOnly],b.time,0,e.id);actor.position.moveFactor=playerMoveFactor(p,b.time);
  }
  return;
 }
 if(a.projectile){
  if(b.projectiles.length<180){
   const distance=e.radius+5;
   const x=e.x+Math.cos(a.angle)*distance,y=e.y+Math.sin(a.angle)*distance;
   if(battleOccupy(b,x,y,4))b.projectiles.push({id:b.nextId++,x,y,angle:a.angle,speed:420,remaining:a.range-distance,damage:a.damage,element:a.element??'physical',owner:e.id,radius:4,slow:false,poison:false,hostile:true,statusChance:a.statusChance,control:a.control});
  }
  emit(b,{kind:'shot',x:e.x,y:e.y,angle:a.angle,element:a.element??'physical',actor:e.id});
  return;
 }
 emit(b,{kind:'enemyHit',x:a.x,y:a.y,angle:a.angle,range:a.range,width:a.width,shape:a.shape,element:a.healing?'frost':a.element??(a.status?'poison':'fire')});
 if(a.healing){for(const ally of b.enemies)if(ally.hp>0&&areaContains(a,ally,ally.radius)&&(!b.rift||battleClear(b,a,ally))){const n=Math.min(ally.maxHp-ally.hp,Math.round(19*b.scale));if(n>0){ally.hp+=n;emit(b,{kind:'heal',x:ally.x,y:ally.y,amount:n,target:ally.id});}}}
 else playerHits(b,actors.filter(actor=>b.players[actor.id]?.hp>0&&areaContains(a,actor.position,ARENA.radius)&&((a.shape==='circle'&&!b.rift)||battleClear(b,a.shape==='circle'?a:e,actor.position))),actors,a.damage,e,a.element??(a.status?'poison':'physical'),a.statusChance,a.parryable,a.status,a.hitAt,a.control,a);
}
function restore(b:Battle,a:Actor,p:Combatant,checkpoint:boolean){
 p.stunUntil=0;p.rootUntil=0;p.statuses=undefined;p.channel=undefined;p.volley=undefined;p.classGuardUntil=0;p.classBuffUntil=0;p.classMoveUntil=0;p.hp=Math.round(p.maxHp*(checkpoint?1:.55));p.deadAt=null;p.parryUntil=0;p.blocking=false;p.lastParryableHitAt=undefined;p.poisonUntil=0;p.revive=0;p.interact=false;
 const next=combatPosition(checkpoint?createPlayer(terrain(b)):a.position,p.loadout.stats.dex,blockMask(p.loadout),bonus(p,'dodgeCooldown'));Object.assign(a.position,next);
 emit(b,{kind:'revive',x:a.position.x,y:a.position.y,target:a.id});
}
function clearImmune(s:StatusState|undefined,defenses:Defenses|undefined){
 if(s)for(const k of Object.keys(s) as (keyof StatusState)[])if(statusImmune(defenses,STATUS_ELEMENT[k]))delete s[k];
}
function updateRoom(b:Battle,actors:Actor[],dt:number){
 b.time+=dt;
 if(b.run&&(b.complete||b.run.failed)){b.classZones=[];for(const a of actors){const p=b.players[a.id];if(p?.hp===0)restore(b,a,p,true);if(p){p.statuses=undefined;p.stunUntil=0;p.rootUntil=0;syncPlayerControl(b,a,p);a.position.moveFactor=1;}}b.events=b.events.filter(e=>b.time-e.t<1100);return;}
 const alive=actors.filter(a=>b.players[a.id]?.hp>0);
 for(const a of actors){
  const p=b.players[a.id];if(!p)continue;
  p.skillPosition={x:a.position.x,y:a.position.y};
  if(p.hp<=0){
   const helper=alive.some(other=>other.id!==a.id&&b.players[other.id].interact&&b.time-b.players[other.id].interactAt<=180&&distance(other.position,a.position)<=72);
   p.revive=helper?p.revive+dt:0;
   if(p.revive>=1700)restore(b,a,p,false);
   else if(p.deadAt!==null&&b.time-p.deadAt>=5000)restore(b,a,p,true);
   continue;
  }
  syncPlayerControl(b,a,p);
  clearImmune(p.statuses,p.loadout.defenses);if(statusImmune(p.loadout.defenses,'poison'))p.poisonUntil=0;
  if(p.poisonUntil>b.time&&p.poisonNext<=b.time){p.poisonNext=b.time+600;hurtPlayer(b,a,p,3,undefined,false,undefined,b.time,'poison',0,true);}
  tickStatuses(p.statuses,b.time,(k,st)=>hurtPlayer(b,a,p,st.damage,undefined,false,undefined,b.time,STATUS_ELEMENT[k],0,true));
  a.position.moveFactor=playerMoveFactor(p,b.time);
  if(p.hp<=0)continue;
  if(p.channel){
   const c=p.channel,ability=abilities(p.loadout)[c.slot];
   while(c.next<=b.time&&c.next<c.until){channelHit(b,a,p,ability,actors);c.next+=Math.round((ability.interval??250)/attackFactor(p.statuses,b.time));}
   if(b.time>=c.until)p.channel=undefined;
  }
  if(p.volley){
   const v=p.volley,ability=abilities(p.loadout)[v.slot];
   if(a.position.blocking||p.channel)p.volley=undefined;
   else {while(v.remaining>0&&v.next<=b.time){fireProjectile(b,a,p,ability,a.position.angle);v.remaining--;v.next+=Math.round((ability.interval??120)/attackFactor(p.statuses,b.time));}if(!v.remaining)p.volley=undefined;}
  }
  const out=b.time-p.lastCombat>=5000&&!b.enemies.some(e=>e.hp>0&&distance(e,a.position)<235&&!b.complete);
  if(p.loadout.kit==='warrior'){if(out)p.resource=Math.max(0,p.resource-dt*.012*Math.max(.1,1-bonus(p,'rageDecay')));}
  else if(p.loadout.kit==='ranger'){if(p.reloadUntil&&b.time>=p.reloadUntil){p.resource=p.maxResource;p.reloadUntil=0;}if(out&&!p.reloadUntil)p.resource=p.maxResource;}
  else resourceAdd(p,dt*.009*(1+bonus(p,'regen')));
 }
 if(b.classZones?.length){
  const eligible=b.classZones.filter(z=>b.players[z.owner]?.hp>0&&actors.some(a=>a.id===z.owner)&&z.end>b.time&&z.armedAt<=b.time&&z.next<=b.time);
  const targetsFor=(zone:ClassZone)=>b.enemies.filter(e=>e.hp>0&&distance(e,zone)<=zone.radius+e.radius&&battleClear(b,zone,e));
  const pending=eligible.filter(z=>!z.trap||targetsFor(z).length>0),triggered=new Set(pending.map(z=>z.id));
  for(const zone of pending){
   const owner=b.players[zone.owner];if(!owner||owner.hp<=0)continue;
   if(zone.trap){zone.end=b.time;for(const other of eligible)if(other.trap&&other.owner===zone.owner&&!triggered.has(other.id)&&distance(zone,other)<=zone.radius+other.radius&&bonus(owner,'trapChain')>0&&random(b)<Math.min(1,bonus(owner,'trapChain'))){triggered.add(other.id);pending.push(other);}}
   else zone.next=b.time+zone.interval;
   enemyHits(b,targetsFor(zone),zone.damage,zone.owner,zone.element,zone.chance,false,false,zone.control,zone,actors,{classSkill:true,ranged:true,area:true,trap:zone.trap});
   emit(b,{kind:'burst',x:zone.x,y:zone.y,range:zone.radius,shape:'circle',element:zone.element,actor:zone.owner});
  }
  b.classZones=b.classZones.filter(z=>z.end>b.time&&b.players[z.owner]?.hp>0&&actors.some(a=>a.id===z.owner));
 }
 for(const e of [...b.enemies]){
  if(e.hp<=0)continue;
  if(e.parentId&&!b.enemies.some(parent=>parent.id===e.parentId&&parent.hp>0)){e.hp=0;e.attack=null;continue;}
  clearImmune(e.statuses,e.defenses);if(statusImmune(e.defenses,'poison'))e.poisonUntil=0;if(statusImmune(e.defenses,'frost'))e.slowUntil=0;
  if(e.poisonUntil>b.time&&e.poisonNext<=b.time){e.poisonNext=b.time+600;hurtEnemy(b,e,5,'','poison',false,false,0,true);}
  tickStatuses(e.statuses,b.time,(k,st)=>hurtEnemy(b,e,st.damage,st.owner,STATUS_ELEMENT[k],false,false,0,true));if(e.hp<=0)continue;
  if(e.stunUntil>b.time){e.attack=null;e.phase=undefined;continue;}
  const targets=alive.filter(a=>b.players[a.id].hp>0).sort((x,y)=>distance(e,x.position)-distance(e,y.position));
  const target=targets[0];if(b.rift&&!e.engaged){if(!target||distance(e,target.position)>RIFT_RULES.engageRadius||!battleClear(b,e,target.position))continue;e.engaged=true;}if(eliteTick(b,e,target,actors))continue;
  if(e.attack){
   if(b.time>=e.attack.hitAt){const a=e.attack;e.attack=null;e.nextAt=b.time+Math.round(enemyStats(e).wait/enemyAttackFactor(e,b.time));triggerEnemy(b,e,a,actors);}
   continue;
  }
  if(!target)continue;
  const d=distance(e,target.position),s=enemyStats(e),behavior=enemyBehavior(e);e.angle=Math.atan2(target.position.y-e.y,target.position.x-e.x);
  if(e.kind==='support'){
   const ally=b.enemies.filter(o=>o.hp>0&&o.hp<o.maxHp&&o!==e).sort((x,y)=>(x.id===e.parentId?-1:y.id===e.parentId?1:distance(e,x)-distance(e,y)))[0];
   if(ally&&distance(e,ally)<s.range&&(!b.rift||battleClear(b,e,ally))&&b.time>=e.nextAt){e.attack=windup(b,e,null,ally);continue;}
   if(ally&&(distance(e,ally)>=s.range||(b.rift&&!battleClear(b,e,ally)))){moveEnemy(b,e,ally,dt);continue;}
   if(e.parentId){const parent=b.enemies.find(o=>o.id===e.parentId);if(d<100)moveEnemy(b,e,target.position,dt,true);else if(parent&&distance(e,parent)>120)moveEnemy(b,e,parent,dt);continue;}
   if(!ally&&d<=78&&b.time>=e.nextAt){e.attack=windup(b,e,target);e.attack.healing=false;e.attack.shape='cone';e.attack.range=85;e.attack.parryable=true;}
   else if(!ally&&d>72)moveEnemy(b,e,target.position,dt);else if(ally&&d<115)moveEnemy(b,e,target.position,dt,true);
   continue;
  }
  if(d<=s.range&&b.time>=e.nextAt&&(e.kind==='caster'||battleClear(b,e,target.position))){e.attack=windup(b,e,target);continue;}
  if((behavior==='archer'||behavior==='shooter'||behavior==='caster')&&d<135)moveEnemy(b,e,target.position,dt,true);
  else if(d>s.range*.85)moveEnemy(b,e,target.position,dt);
 }
 // Resolve expired windows after enemy strikes, so an impact at the exact deadline can still parry.
 for(const actor of actors){
  const p=b.players[actor.id];if(!p||!p.parryUntil||p.parryUntil>b.time)continue;
  const started=p.parryUntil-PARRY_WINDOW;
  const upcoming=b.enemies.some(e=>e.hp>0&&e.attack&&e.attack.parryable&&!e.attack.healing&&e.attack.hitAt>p.parryUntil&&areaContains(e.attack,actor.position,ARENA.radius)&&((e.attack.shape==='circle'&&!b.rift)||battleClear(b,e.attack.shape==='circle'?e.attack:e,actor.position)));
  const recent=p.lastParryableHitAt;
  const late=recent!==undefined&&recent<=started&&started-recent<=350;
  const earlyHit=recent!==undefined&&recent>p.parryUntil&&recent<=b.time;
  p.parryUntil=0;
  emit(b,{kind:'parryFailed',x:actor.position.x,y:actor.position.y,angle:actor.position.angle,actor:actor.id,parryFailure:late?'late':upcoming||earlyHit?'early':'missed'});
 }
 for(const p of b.projectiles){
  let remaining=Math.min(p.remaining,p.speed*dt/1000);
  while(remaining>0&&p.remaining>0){
   const step=Math.min(8,remaining);remaining-=step;p.remaining-=step;
   p.x+=Math.cos(p.angle)*step;p.y+=Math.sin(p.angle)*step;
   if(!battleOccupy(b,p.x,p.y,p.radius)){p.x-=Math.cos(p.angle)*step;p.y-=Math.sin(p.angle)*step;p.remaining=0;break;}
   if(p.hostile){
    const target=actors.find(a=>b.players[a.id]?.hp>0&&distance(a.position,p)<=ARENA.radius+p.radius);
    if(target){playerHits(b,[target],actors,p.damage,b.enemies.find(e=>e.id===p.owner),p.element,p.statusChance,false,undefined,b.time,p.control,{x:target.position.x-Math.cos(p.angle)*100,y:target.position.y-Math.sin(p.angle)*100});p.remaining=0;break;}
    continue;
   }
   const target=b.enemies.find(e=>e.hp>0&&distance(e,p)<=e.radius+p.radius);
   if(target){if(!p.blastRadius)enemyHits(b,[target],p.damage,p.owner,p.element,p.statusChance,p.slow,p.poison,p.control,{x:target.x-Math.cos(p.angle)*100,y:target.y-Math.sin(p.angle)*100},actors,p.skillContext);p.remaining=0;break;}
  }
  if(p.remaining<=0&&p.blastRadius){
   const area:Area={shape:'circle',x:p.x,y:p.y,angle:0,range:p.blastRadius,width:0};
   emit(b,{kind:'burst',...area,element:p.element,actor:p.owner});
   enemyHits(b,b.enemies.filter(e=>e.hp>0&&areaContains(area,e,e.radius)&&battleClear(b,p,e)),p.damage,p.owner,p.element,p.statusChance,false,false,p.control,p,actors,p.skillContext);
  }
 }
 b.projectiles=b.projectiles.filter(p=>p.remaining>0);
 for(const hazard of b.hazards??[])if(hazard.hitAt<=b.time){const source=b.enemies.find(e=>e.id===hazard.sourceId);if(source)triggerEnemy(b,source,hazard,actors);}
 b.hazards=(b.hazards??[]).filter(h=>h.hitAt>b.time);
 b.enemies=b.enemies.filter(e=>!e.parentId||e.hp>0);
 if(b.run){
  const run=b.run;if(run.deadline!==undefined&&run.remainingMs===0){checkRiftClock(b,run.deadline,actors);return;}run.killed=b.enemies.filter(e=>e.kind!=='boss'&&!e.parentId&&e.hp<=0).length;
  if(!b.bossSpawned&&run.killed>=run.target){
   const map=generateRift(b.rift!),pos=map.boss;const spot=freeSpot(b,pos,ENEMIES.boss.radius,80,actors)??pos;
   const bossStyle=b.rift?.environment==='ruins'?'sentinel':'warden';
   b.bossSpawned=true;b.enemies.push(enemy('boss','boss',spot.x,spot.y,b.scale*(1+(run.tier-1)*RIFT_BALANCE.tierHealth),b.time+800,{bossStyle,riftPower:1+(run.tier-1)*RIFT_BALANCE.tierDamage}));
  }else if(b.bossSpawned){
   const boss=b.enemies.find(e=>e.kind==='boss');
   if(boss&&boss.hp<=0){b.complete=true;run.portal={x:boss.x,y:boss.y};run.eligible=actors.map(a=>a.id);stopRiftCombat(b,actors);}
  }
 }else if(!b.enemies.some(e=>e.hp>0)&&!b.hazards.length){
  if(!b.bossSpawned){b.bossSpawned=true;const map=b.rift?generateRift(b.rift):undefined;const pos=map?.boss??{x:980,y:460};const spot=map?freeSpot(b,pos,ENEMIES.boss.radius,80,actors)??pos:pos;b.enemies.push(enemy('boss','boss',spot.x,spot.y,b.scale,b.time+800));}
  else b.complete=true;
 }
 b.events=b.events.filter(e=>b.time-e.t<1100);
}
function stopRiftCombat(b:Battle,actors:Actor[]){
 b.projectiles=[];b.hazards=[];
 for(const e of b.enemies){e.attack=null;e.phase=undefined;}
 for(const p of Object.values(b.players)){p.channel=undefined;p.volley=undefined;p.parryUntil=0;p.statuses=undefined;p.poisonUntil=0;p.stunUntil=0;p.rootUntil=0;p.blocking=false;p.interact=false;}
 for(const a of actors){const p=b.players[a.id];if(!p)continue;if(p.hp<=0)restore(b,a,p,true);a.position.blocking=false;a.position.moveFactor=1;syncPlayerControl(b,a,p);}
}
export function checkRiftClock(b:Battle,now:number,actors:Actor[]=[]){
 if(!b.run)return;
 const wasFailed=b.run.failed;updateRunClock(b.run,now,b.complete,terrain(b).spawn);
 if(!wasFailed&&b.run.failed)stopRiftCombat(b,actors);
}
export function canUseRiftPortal(b:Battle,pos:{x:number;y:number}){
 return !!b.run?.portal&&(b.complete||!!b.run.failed)&&distance(b.run.portal,pos)<=RIFT_BALANCE.portalRadius&&battleClear(b,b.run.portal,pos);
}
export function advanceBattle(b:Battle,actors:Actor[],elapsedMs:number){
 let time=Math.min(200,Math.max(0,elapsedMs));
 while(time>0){const dt=Math.min(time,25);time-=dt;updateRoom(b,actors,dt);}
}
export function beamRange(x:number,y:number,angle:number,range:number,arena:ArenaGeometry=ARENA){
 for(let d=8;d<=range;d+=8)if(!canOccupy(x+Math.cos(angle)*d,y+Math.sin(angle)*d,2,arena))return d-8;
 return range;
}
function fireProjectile(b:Battle,actor:Actor,p:Combatant,a:Ability,angle:number){
 if(b.projectiles.filter(p=>!p.hostile).length>=100)return;
 const {x,y}=actor.position;
 if(b.rift&&!battleClear(b,actor.position,{x:x+Math.cos(angle)*21,y:y+Math.sin(angle)*21},4))return;
 b.projectiles.push({id:b.nextId++,x:x+Math.cos(angle)*21,y:y+Math.sin(angle)*21,angle,speed:a.speed??600,remaining:a.range,damage:abilityDamage(a,p.loadout.stats),element:a.element,owner:p.id,radius:a.kind==='explosive'?10:a.element==='physical'?4:8,slow:!!a.slow,poison:!!a.poison,blastRadius:a.kind==='explosive'?a.radius:undefined,statusChance:a.statusChance,control:a.control,skillContext:{classSkill:!!a.classBranch,ranged:true,area:a.kind==='explosive'}});
}
function channelHit(b:Battle,actor:Actor,p:Combatant,a:Ability,actors:Actor[]){
 const {x,y,angle}=actor.position,laser=a.kind==='laser',area:Area={shape:laser?'line':'circle',x,y,angle,range:laser?beamRange(x,y,angle,a.range,terrain(b)):a.range,width:a.radius??0};
 const damage=abilityDamage(a,p.loadout.stats);
 enemyHits(b,b.enemies.filter(e=>e.hp>0&&areaContains(area,e,e.radius)&&battleClear(b,actor.position,e)),damage,p.id,a.element,a.statusChance,false,false,a.control,actor.position,actors,{classSkill:!!a.classBranch,ranged:a.kind==='laser',area:true});
 p.lastCombat=b.time;
}
function attack(b:Battle,actor:Actor,p:Combatant,a:Ability,slot:number,frame:InputFrame,actors:Actor[]){
 if(a.kind==='block'||a.kind==='none'||(a.kind==='parry'&&p.parryUntil>b.time))return false;
 if(p.ready[slot]>b.time||p.resource<a.cost||p.reloadUntil>b.time||p.channel)return false;
 if((a.kind==='laser'||a.kind==='whirlwind')&&(actor.position.dodge?.ticks||frame.actions&Action.Dodge||(a.kind==='laser'&&(frame.moveX||frame.moveY))))return false;
 p.ready[slot]=b.time+Math.round(abilityCooldown(p.loadout,a,slot)/(a.kind==='parry'?1:attackFactor(p.statuses,b.time)));p.resource-=a.cost;p.interact=false;
 if(slot<2&&p.loadout.kit==='warrior')rageGain(p,3);
 if(slot>=2)resourceAdd(p,bonus(p,'resourceCast'));
 if(a.refill)p.resource=Math.min(p.maxResource,p.resource+a.refill);
 if(a.classEffect?.mode==='dash'&&!actor.position.rooted){const angle=actor.position.angle+(a.classEffect.target==='self'?Math.PI:0);for(let i=0;i<24;i++){const nx=actor.position.x+Math.cos(angle)*4,ny=actor.position.y+Math.sin(angle)*4;if(!battleOccupy(b,nx,ny,ARENA.radius)||b.enemies.some(e=>e.hp>0&&distance(e,{x:nx,y:ny})<e.radius+ARENA.radius))break;actor.position.x=nx;actor.position.y=ny;}}
 const {x,y,angle}=actor.position,damage=abilityDamage(a,p.loadout.stats);
 const event={actor:actor.id,x,y,angle,range:a.range,width:a.halfAngle??a.radius??0,element:a.element,slot,sequence:frame.sequence};
 if(a.kind==='parry'){for(let i=0;i<2;i++)if(abilities(p.loadout)[i].kind==='parry')p.ready[i]=Math.max(p.ready[i],p.ready[slot]);p.parryUntil=b.time+PARRY_WINDOW;emit(b,{...event,kind:'parry'});return true;}
 if(a.classEffect&&(a.classEffect.mode==='buff'||a.classEffect.mode==='restore')){
  const f=a.classEffect,targets=f.target==='party'?actors.filter(other=>b.players[other.id]?.hp>0&&distance(actor.position,other.position)<=(f.radius??150)*(1+bonus(p,'supportRadius'))&&battleClear(b,actor.position,other.position)):[actor];
  for(const other of targets){const target=b.players[other.id];if(!target||target.hp<=0)continue;
   const until=b.time+Math.round((f.duration??0)*(1+bonus(p,'buffDuration')));
   if(f.guard){const strength=Math.min(.85,f.guard*(1+bonus(p,'shieldStrength')));if((target.classGuardUntil??0)<=b.time||strength>=(target.classGuard??0)){target.classGuard=strength;target.classGuardUntil=until;}}
   if(f.boost&&((target.classBuffUntil??0)<=b.time||f.boost>=(target.classBuff??0))){target.classBuff=f.boost;target.classBuffUntil=until;}
   if(f.move){target.classMove=f.move;target.classMoveUntil=until;}
   if(f.heal)healPlayer(b,other,target,target.maxHp*f.heal);
   if(f.refill)resourceAdd(target,f.refill);
   emit(b,{...event,x:other.position.x,y:other.position.y,kind:'guard',target:other.id});
  }
  p.lastCombat=b.time;return true;
 }
 if(a.kind==='guard'){p.guardUntil=b.time+3000;emit(b,{...event,kind:'guard'});return true;}
 p.lastCombat=b.time;
 if(a.kind==='laser'||a.kind==='whirlwind'){
  p.volley=undefined;p.channel={kind:a.kind,slot,start:b.time,until:b.time+(a.duration??3000),next:b.time+Math.round((a.interval??250)/attackFactor(p.statuses,b.time))};
  channelHit(b,actor,p,a,actors);return true;
 }
 if(a.kind==='rapid'){
  fireProjectile(b,actor,p,a,angle);
  p.volley={slot,remaining:(a.count??5)-1,next:b.time+Math.round((a.interval??120)/attackFactor(p.statuses,b.time))};
  emit(b,{...event,kind:'shot'});return true;
 }
 if(a.kind==='shot'||a.kind==='reloadShot'||a.kind==='explosive'){
  const count=a.count??1;
  for(let i=0;i<count;i++)fireProjectile(b,actor,p,a,angle+(i-(count-1)/2)*.22);
  emit(b,{...event,kind:'shot'});return true;
 }
 let area:Area={shape:a.kind==='sweep'?'cone':a.kind==='line'?'line':'circle',x,y,angle,range:a.range,width:a.halfAngle??a.radius??0};
 if(a.kind==='burst'){const d=Math.min(a.range,Math.hypot(frame.aimX-x,frame.aimY-y));area={...area,x:x+Math.cos(angle)*d,y:y+Math.sin(angle)*d,range:a.radius??65};}
 const f=a.classEffect;
 if(f?.mode==='zone'||f?.mode==='trap'){
  if(!battleClear(b,actor.position,area)||!battleOccupy(b,area.x,area.y,2))return true;
  const zones=b.classZones??=([]),isTrap=f.mode==='trap',owned=zones.filter(z=>z.owner===p.id&&z.trap===isTrap);
  const cap=isTrap?3+bonus(p,'trapCap'):5;
  if(owned.length>=cap)zones.splice(zones.indexOf(owned[0]),1);
  zones.push({id:b.nextId++,owner:p.id,x:area.x,y:area.y,radius:area.range,element:a.element,damage,chance:a.statusChance??0,control:a.control,start:b.time,next:b.time,armedAt:b.time+(f.delay??0),end:b.time+Math.round((f.duration??3000)*(isTrap?1+bonus(p,'trapDuration'):1)),interval:f.interval??700,trap:isTrap});
  emit(b,{...event,...area,kind:'burst'});return true;
 }
 const targets=b.enemies.filter(e=>e.hp>0&&areaContains(area,e,e.radius)&&(a.kind==='burst'?((!b.rift&&!a.classBranch)||(battleClear(b,actor.position,area)&&battleClear(b,area,e))):battleClear(b,actor.position,e)));
 if(f?.mode==='mark')for(const e of targets){if(f.boost){e.markedUntil=b.time+(f.duration??5000);e.markBonus=f.boost;}if(f.guard){e.suppressedUntil=b.time+(f.duration??4000);e.suppression=f.guard+bonus(p,'enemySuppress');}}
 if(f?.mode==='pull')for(const e of targets){if(e.kind==='boss')continue;const dx=e.x-area.x,dy=e.y-area.y;const d=Math.hypot(dx,dy);if(d<5)continue;const origin={x:e.x+dx,y:e.y+dy},bodies:Body[]=b.enemies.filter(v=>v!==e&&v.hp>0);for(const other of actors)if(b.players[other.id]?.hp>0)bodies.push({...other.position,radius:ARENA.radius});const loc=pushAway(e,origin,bodies,(x,y,r)=>battleOccupy(b,x,y,r),e.angle,Math.min(1,d/75));Object.assign(e,loc);}
  emit(b,{...event,...area,kind:a.kind==='sweep'?'swing':a.kind==='line'?'line':'burst'});
 enemyHits(b,targets,damage,actor.id,a.element,a.statusChance,!!a.slow,!!a.poison,a.control,a.kind==='burst'?area:actor.position,actors,{classSkill:!!a.classBranch,ranged:a.kind==='line'||a.kind==='burst',area:true,execute:f?.mode==='execute'});
 return true;
}
/** Only called after the movement tick passes the server's real-time allowance. */
export function combatInput(b:Battle,actor:Actor,p:Combatant,frame:InputFrame,previous:PlayerState,actors:Actor[]=[actor]){
 if(p.hp<=0||(b.run&&(b.complete||b.run.failed))){p.blocking=false;p.actions=frame.actions;return;}
 p.skillPosition={x:actor.position.x,y:actor.position.y};
 syncPlayerControl(b,actor,p);if(actor.position.stunned){p.actions=frame.actions;return;}
 if(actor.position.dodge?.ticks===DODGE_TICKS-1&&previous.dodge?.ticks===0){
  p.dodgeUntil=b.time+185;emit(b,{kind:'dodge',x:actor.position.x,y:actor.position.y,angle:Math.atan2(actor.position.dodge.dy,actor.position.dodge.dx),actor:actor.id});
 }
 const pressed=frame.actions&~p.actions;p.actions=frame.actions;
 p.blocking=!!actor.position.blocking;
 if(p.channel){
  if((pressed&Action.Dodge)||actor.position.dodge?.ticks||(p.channel.kind==='laser'&&(frame.moveX||frame.moveY)))p.channel=undefined;
  // Cancellation ticks cannot also use an attack, potion, reload or interaction.
  p.interact=false;return;
 }
 if(p.blocking){
  p.volley=undefined;
  p.interact=false;p.reloadUntil=0;
  if(p.parryUntil>0){p.parryUntil=0;emit(b,{kind:'parryFailed',x:actor.position.x,y:actor.position.y,angle:actor.position.angle,actor:actor.id,parryFailure:'missed'});}
  return;
 }
 p.interact=!!(frame.actions&Action.Interact)&&!(frame.moveX||frame.moveY);if(p.interact)p.interactAt=b.time;
 if((pressed&Action.Potion)&&p.potionAt<=b.time&&p.hp<p.maxHp){p.potionAt=b.time+POTION_COOLDOWN;healPlayer(b,actor,p,p.maxHp*POTION_FRACTION);}
 if((pressed&Action.Reload)&&p.loadout.kit==='ranger'&&!p.reloadUntil&&p.resource<p.maxResource){p.reloadUntil=b.time+reloadTime(p);emit(b,{kind:'reload',x:actor.position.x,y:actor.position.y,actor:actor.id});}
 const slots=abilities(p.loadout);
 for(const i of [1,2,3,4,5,0])if(slotTriggered(slots[i],i,frame.actions,pressed)){if(attack(b,actor,p,slots[i],i,frame,actors))break;}
 if(p.loadout.kit==='ranger'&&p.resource<=0&&!p.reloadUntil){p.reloadUntil=b.time+reloadTime(p);emit(b,{kind:'reload',x:actor.position.x,y:actor.position.y,actor:actor.id});}
}
export function combatView(b:Battle,room:string,ids:Set<string>):CombatView{
 return {type:'combat',room,rift:b.rift,run:b.run,time:b.time,hazards:b.hazards??[],classZones:b.classZones??[],enemies:b.enemies.filter(e=>e.hp>0),players:Object.values(b.players).filter(p=>ids.has(p.id)),projectiles:b.projectiles,events:b.events,bossSpawned:b.bossSpawned,complete:b.complete};
}
