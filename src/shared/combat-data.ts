import { Action } from './protocol.ts';
export type Attribute='str'|'dex'|'int';
export type Grade='S'|'A'|'B'|'C'|'D'|'F';
export type Damage='physical'|'fire'|'frost'|'lightning'|'poison'|'arcane';
export type Weapon='sword'|'bow'|'staff'|'wand'|'buckler'|'shield';
export type OneHanded=Exclude<Weapon,'bow'|'staff'>;
export type Kit='warrior'|'ranger'|'elemental'|'arcane';
export interface Attributes {str:number;dex:number;int:number}
export interface Loadout {mainHand:Weapon;offHand:OneHanded|null;kit:Kit;stats:Attributes}
export const DEFAULT_LOADOUT:Loadout={mainHand:'sword',offHand:'sword',kit:'warrior',stats:{str:10,dex:10,int:10}};
export const ONE_HANDED:OneHanded[]=['sword','wand','buckler','shield'];
export const WEAPONS:Weapon[]=[...ONE_HANDED,'bow','staff'];
export const twoHanded=(weapon:Weapon)=>weapon==='bow'||weapon==='staff';
export const blockMask=(l:Loadout)=>(l.mainHand==='shield'?Action.Primary:0)|(l.offHand==='shield'?Action.Secondary:0);
// Sandbox item stat; future item instances will supply their own percentage.
export const SHIELD_BLOCK=.40;
export const shieldBlock=(l:Loadout)=>blockMask(l)?SHIELD_BLOCK:0;
export const KITS:Kit[]=['warrior','ranger','elemental','arcane'];
export const GRADE:Record<Grade,number>={S:.75,A:.50,B:.35,C:.20,D:.15,F:.10};
export function validLoadout(value:unknown):value is Loadout{
  if(!value||typeof value!=='object')return false;
  const v=value as Loadout;
  return WEAPONS.includes(v.mainHand)&&(twoHanded(v.mainHand)?v.offHand===null:v.offHand===null||ONE_HANDED.includes(v.offHand))&&KITS.includes(v.kit)&&!!v.stats&&(['str','dex','int'] as const).every(k=>Number.isInteger(v.stats[k])&&v.stats[k]>=0&&v.stats[k]<=50);
}
// Preserve existing guests and checkpointed loadouts from v0.2.1.
export function normalizeLoadout(value:unknown):Loadout{
 if(validLoadout(value))return value;
 if(value&&typeof value==='object'&&'weapon' in value){
  const old=value as {weapon:Weapon;kit:Kit;stats:Attributes};
  const candidate={mainHand:old.weapon,offHand:old.weapon==='sword'?'sword':null,kit:old.kit,stats:old.stats};
  if(validLoadout(candidate))return candidate;
 }
 return DEFAULT_LOADOUT;
}
export const statDamage=(base:number,grade:Grade,stat:number)=>base+Math.ceil(GRADE[grade]*stat);
export const cooldownFactor=(int:number)=>1-Math.min(.15,int*.006);
export const primaryFactor=(stat:number)=>1/(1+Math.min(.30,stat*.009));
export const maxHealth=(s:Attributes)=>100+5*s.str;
export const maxResource=(l:Loadout)=>l.kit==='warrior'||l.kit==='ranger'?100:60+4*l.stats.int;
export const resourceName=(k:Kit)=>k==='warrior'?'Rage':k==='ranger'?'Ammunition':'Mana';
export const dodgeCharges=(dex:number)=>1+Math.floor(dex/25);
export const dodgeRecharge=(dex:number)=>Math.round(5000*(1-Math.min(.25,dex*.005)));
export const DODGE_TICKS=11;
export const DODGE_SPEED=620;
export const PARRY_WINDOW=200;
export const POTION_COOLDOWN=30000;
export const POTION_FRACTION=.30;
export type AttackKind='sweep'|'shot'|'burst'|'line'|'parry'|'guard'|'reloadShot'|'block'|'none';
export interface Ability {name:string;kind:AttackKind;base:number;grade:Grade;stat:Attribute;element:Damage;cd:number;cost:number;range:number;radius?:number;halfAngle?:number;count?:number;speed?:number;slow?:boolean;poison?:boolean;refill?:number}
const spec=(name:string,kind:AttackKind,base:number,stat:Attribute,element:Damage,cd:number,cost:number,range:number,more:Partial<Ability>={}):Ability=>({name,kind,base,grade:'A',stat,element,cd,cost,range,...more});
const parry=spec('Parry','parry',0,'str','physical',2200,0,0);
const block=spec('Block','block',0,'str','physical',0,0,0);
const none=spec('Unassigned','none',0,'str','physical',0,0,0);
export const WEAPON_ABILITIES:Record<Weapon,[Ability,Ability]>={
 buckler:[parry,parry],
 shield:[block,block],
 wand:[spec('Arcane bolt','shot',18,'int','arcane',520,0,490,{speed:510}),spec('Fire burst','burst',32,'int','fire',3200,0,300,{radius:85})],
 sword:[spec('Slash','sweep',18,'str','physical',440,0,82,{halfAngle:1.05}),spec('Whirl','sweep',32,'str','physical',2600,0,112,{halfAngle:Math.PI})],
 bow:[spec('Arrow','shot',16,'dex','physical',430,0,550,{speed:750}),spec('Fan shot','shot',17,'dex','physical',2800,0,495,{count:3,speed:680})],
 staff:[spec('Arcane bolt','shot',18,'int','arcane',520,0,490,{speed:510}),spec('Fire burst','burst',32,'int','fire',3200,0,300,{radius:85})],
};
export const KIT_ABILITIES:Record<Kit,[Ability,Ability,Ability,Ability]>={
 warrior:[none,spec('Cleave','sweep',35,'str','physical',3500,20,125,{halfAngle:1.25}),spec('Shockwave','line',43,'str','physical',5400,30,245,{radius:34}),spec('Fortify','guard',0,'str','physical',8500,15,0)],
 ranger:[spec('Supply shot','reloadShot',18,'dex','physical',3400,0,480,{speed:700,refill:30}),spec('Piercing line','line',38,'dex','physical',3400,25,430,{radius:19}),spec('Scatter','shot',15,'dex','physical',4200,30,390,{count:5,speed:650}),spec('Toxic volley','burst',29,'dex','poison',6200,40,290,{radius:95,poison:true})],
 elemental:[spec('Flame burst','burst',35,'int','fire',2400,17,270,{radius:72}),spec('Frost ring','burst',25,'int','frost',4500,22,0,{radius:130,slow:true}),spec('Lightning','line',40,'int','lightning',4100,26,390,{radius:24}),spec('Firestorm','burst',55,'int','fire',7400,35,300,{radius:115})],
 arcane:[spec('Twin bolts','shot',22,'int','arcane',2200,14,470,{count:2,speed:630}),spec('Arcane pulse','burst',32,'int','arcane',3700,20,0,{radius:110}),spec('Barrier','guard',0,'int','arcane',6500,25,0),spec('Rupture','line',48,'int','arcane',5600,32,350,{radius:38})],
};
export const SLOT_ACTIONS=[Action.Primary,Action.Secondary,Action.Ability1,Action.Ability2,Action.Ability3,Action.Ability4];
export const SLOT_KEYS=['LMB','RMB','1','2','3','4'];
export function abilities(l:Loadout){
 const main=WEAPON_ABILITIES[l.mainHand];
 return [main[0],twoHanded(l.mainHand)?main[1]:l.offHand?WEAPON_ABILITIES[l.offHand][1]:none,...KIT_ABILITIES[l.kit]];
}
export function slotTriggered(a:Ability,slot:number,actions:number,pressed:number){
 return a.kind!=='block'&&a.kind!=='none'&&!!((slot===0&&a.kind!=='parry'?actions:pressed)&SLOT_ACTIONS[slot]);
}
export function abilityCooldown(l:Loadout,a:Ability,slot:number){return Math.round(a.cd*(slot===0?primaryFactor(l.stats[a.stat]):cooldownFactor(l.stats.int)));}
