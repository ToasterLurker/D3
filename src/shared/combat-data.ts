import { classAbilities, classBonus } from './class-skills.ts';
import type { ClassBuild, ClassBonus, ClassEffect } from './class-skills.ts';
import { Action } from './protocol.ts';
import { validDefenses } from './defense.ts';
import type { Defenses } from './defense.ts';
import { CONTROL_KINDS } from './control.ts';
import type { ControlEffect, ControlKind } from './control.ts';
export type Attribute='str'|'dex'|'int';
export type Grade='S'|'A'|'B'|'C'|'D'|'F';
export type Damage='physical'|'fire'|'frost'|'lightning'|'poison'|'arcane';
export type Weapon='sword'|'greatsword'|'bow'|'crossbow'|'staff'|'wand'|'buckler'|'shield';
export type Element=Exclude<Damage,'physical'>;
export const ELEMENTS:Element[]=['arcane','fire','frost','lightning','poison'];
export const magical=(weapon:Weapon|null)=>weapon==='wand'||weapon==='staff';
export type OneHanded=Exclude<Weapon,'bow'|'staff'|'greatsword'>;
export type Kit='warrior'|'ranger'|'elemental'|'arcane';
export interface Attributes {str:number;dex:number;int:number}
export interface GearHand {weapon:Weapon;damage:number;speedAttribute:Attribute;element:Damage;statusChance:number;block:number}
export interface Loadout {classBuild?:ClassBuild;classBonuses?:ClassBonus;gear?:{hands:[GearHand|null,GearHand|null];helmet?:boolean;armor?:boolean;amulet?:boolean};mainHand:Weapon;offHand:OneHanded|null;kit:Kit;stats:Attributes;mainElement?:Element;offElement?:Element;mainStatusChance?:number;offStatusChance?:number;defenses?:Defenses;mainControl?:ControlKind;offControl?:ControlKind}
export const DEFAULT_LOADOUT:Loadout={mainHand:'sword',offHand:'sword',kit:'warrior',stats:{str:10,dex:10,int:10}};
export const ONE_HANDED:OneHanded[]=['sword','wand','crossbow','buckler','shield'];
export const WEAPONS:Weapon[]=[...ONE_HANDED,'greatsword','bow','staff'];
export const twoHanded=(weapon:Weapon)=>weapon==='bow'||weapon==='staff'||weapon==='greatsword';
export const blockMask=(l:Loadout)=>l.gear?((l.gear.hands[0]?.weapon==='shield'?Action.Primary:0)|(l.gear.hands[1]?.weapon==='shield'?Action.Secondary:0)):(l.mainHand==='shield'?Action.Primary:0)|(l.offHand==='shield'?Action.Secondary:0);
// Sandbox item stat; future item instances will supply their own percentage.
export const SHIELD_BLOCK=.40;
export const shieldBlock=(l:Loadout)=>blockMask(l)?Math.min(.99,(l.gear?Math.max(...l.gear.hands.map(h=>h?.weapon==='shield'?h.block:0)):SHIELD_BLOCK)+classBonus(l,'block')):0;
export const KITS:Kit[]=['warrior','ranger','elemental','arcane'];
export const GRADE:Record<Grade,number>={S:.75,A:.50,B:.35,C:.20,D:.15,F:.10};
export function validLoadout(value:unknown,allowGear=false):value is Loadout{
  if(!value||typeof value!=='object')return false;
  const v=value as Loadout;
  if(!allowGear&&(v.classBuild!==undefined||v.classBonuses!==undefined))return false;
  if(v.gear!==undefined&&(!allowGear||!v.gear||!Array.isArray(v.gear.hands)||v.gear.hands.length!==2||!v.gear.hands.every(h=>h===null||(!!h&&WEAPONS.includes(h.weapon)&&Number.isFinite(h.damage)&&h.damage>=0&&['str','dex','int'].includes(h.speedAttribute)&&['physical',...ELEMENTS].includes(h.element)&&h.statusChance>=0&&h.statusChance<=1&&h.block>=0&&h.block<1))))return false;
  return WEAPONS.includes(v.mainHand)&&(twoHanded(v.mainHand)?v.offHand===null:v.offHand===null||ONE_HANDED.includes(v.offHand))&&(v.mainElement===undefined||ELEMENTS.includes(v.mainElement))&&(v.offElement===undefined||ELEMENTS.includes(v.offElement))&&[v.mainStatusChance,v.offStatusChance].every(n=>n===undefined||(Number.isFinite(n)&&n>=0&&n<=1))&&(v.defenses===undefined||validDefenses(v.defenses))&&[v.mainControl,v.offControl].every(k=>k===undefined||CONTROL_KINDS.includes(k))&&KITS.includes(v.kit)&&!!v.stats&&(['str','dex','int'] as const).every(k=>Number.isInteger(v.stats[k])&&v.stats[k]>=0&&v.stats[k]<=(v.gear?10000:50));
}
// Preserve existing guests and checkpointed loadouts from v0.2.1.
export function normalizeLoadout(value:unknown):Loadout{
 if(validLoadout(value,true))return value;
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
export const loadoutHealth=(l:Loadout)=>Math.round(maxHealth(l.stats)*(1+classBonus(l,'health')));
export const maxResource=(l:Loadout)=>Math.round((l.kit==='warrior'||l.kit==='ranger'?100:60+4*l.stats.int)*(1+classBonus(l,'resource')));
export const resourceName=(k:Kit)=>k==='warrior'?'Rage':k==='ranger'?'Ammunition':'Mana';
export const dodgeCharges=(dex:number)=>1+Math.floor(dex/25);
export const dodgeRecharge=(dex:number)=>Math.round(5000*(1-Math.min(.25,dex*.005)));
export const DODGE_TICKS=11;
export const DODGE_SPEED=620;
export const PARRY_WINDOW=200;
export const POTION_COOLDOWN=30000;
export const POTION_FRACTION=.30;
export type AttackKind='sweep'|'shot'|'burst'|'line'|'parry'|'guard'|'reloadShot'|'block'|'none'|'explosive'|'laser'|'whirlwind'|'rapid';
export interface Ability {classEffect?:ClassEffect;classBranch?:string;finalDamage?:number;name:string;kind:AttackKind;base:number;grade:Grade;stat:Attribute;element:Damage;cd:number;cost:number;range:number;radius?:number;halfAngle?:number;count?:number;speed?:number;slow?:boolean;poison?:boolean;refill?:number;duration?:number;interval?:number;statusChance?:number;control?:ControlEffect}
const spec=(name:string,kind:AttackKind,base:number,stat:Attribute,element:Damage,cd:number,cost:number,range:number,more:Partial<Ability>={}):Ability=>({name,kind,base,grade:'A',stat,element,cd,cost,range,...more});
const parry=spec('Parry','parry',0,'str','physical',2200,0,0);
const block=spec('Block','block',0,'str','physical',0,0,0);
const none=spec('Unassigned','none',0,'str','physical',0,0,0);
export const WEAPON_ABILITIES:Record<Weapon,[Ability,Ability]>={
 buckler:[parry,parry],
 shield:[block,block],
 wand:[spec('Projectile','shot',18,'int','arcane',520,0,490,{speed:510}),spec('AoE blast','burst',32,'int','arcane',3200,0,300,{radius:85})],
 sword:[spec('Slash','sweep',18,'str','physical',440,0,82,{halfAngle:1.05}),spec('Circular slash','sweep',32,'str','physical',2600,0,112,{halfAngle:Math.PI})],
 greatsword:[spec('Wide slash','sweep',31,'str','physical',680,0,122,{halfAngle:1.4}),spec('Whirlwind','whirlwind',8,'str','physical',9500,0,105,{duration:5000,interval:500})],
 crossbow:[spec('Single bolt','shot',17,'dex','physical',470,0,510,{speed:780}),spec('Rapid shot','rapid',11,'dex','physical',3000,0,510,{speed:780,count:5,interval:120})],
 bow:[spec('Arrow','shot',16,'dex','physical',430,0,550,{speed:750}),spec('Fan shot','shot',17,'dex','physical',2800,0,495,{count:3,speed:680})],
 staff:[spec('Exploding projectile','explosive',26,'int','arcane',760,0,480,{speed:280,radius:78}),spec('Laser','laser',8,'int','arcane',7500,0,460,{radius:15,duration:3000,interval:250})],
};
// Unassigned slots are inert until an owned class ability is equipped.
export const KIT_ABILITIES:Record<Kit,[Ability,Ability,Ability,Ability]>={
 warrior:[none,none,none,none],ranger:[none,none,none,none],elemental:[none,none,none,none],arcane:[none,none,none,none],
};
export const SLOT_ACTIONS=[Action.Primary,Action.Secondary,Action.Ability1,Action.Ability2,Action.Ability3,Action.Ability4];
export const SLOT_KEYS=['LMB','RMB','1','2','3','4'];
export function abilities(l:Loadout){
 const equipped=classAbilities(l.classBuild).map(a=>a??none);
 if(l.gear){const hands=l.gear.hands.map((h,i)=>h?{...WEAPON_ABILITIES[h.weapon][i],stat:h.speedAttribute,element:h.element,finalDamage:h.damage,statusChance:h.statusChance}:none);return [...hands,...equipped];}
 const main=WEAPON_ABILITIES[l.mainHand];
 const element=(weapon:Weapon|null,a:Ability,e?:Element,chance?:number,control?:ControlKind)=>({...a,element:magical(weapon)?e??'arcane':a.element,statusChance:chance??a.statusChance??0,control:control&&a.base>0?{kind:control,chance:1}:a.control});
 return [element(l.mainHand,main[0],l.mainElement,l.mainStatusChance,l.mainControl),twoHanded(l.mainHand)?element(l.mainHand,main[1],l.mainElement,l.mainStatusChance,l.mainControl):l.offHand?element(l.offHand,WEAPON_ABILITIES[l.offHand][1],l.offElement,l.offStatusChance,l.offControl):none,...equipped];
}
export function abilityDamage(a:Ability,stats:Attributes){return a.finalDamage??statDamage(a.base,a.grade,stats[a.stat]);}
export function slotTriggered(a:Ability,slot:number,actions:number,pressed:number){
 return a.kind!=='block'&&a.kind!=='none'&&!!((slot===0&&a.kind!=='parry'?actions:pressed)&SLOT_ACTIONS[slot]);
}
export function abilityCooldown(l:Loadout,a:Ability,slot:number){return Math.round(a.cd*(slot===0?primaryFactor(l.stats[a.stat]):cooldownFactor(l.stats.int))*Math.max(.25,1-classBonus(l,'cooldown')-(a.classBranch?classBonus(l,'cd:'+a.classBranch):0)-(a.kind==='parry'?classBonus(l,'parryCooldown'):0))/(slot===0&&a.kind!=='parry'?1+classBonus(l,'attackSpeed'):1));}
