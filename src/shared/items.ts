import { GRADE, ELEMENTS, magical, twoHanded, WEAPON_ABILITIES, primaryFactor } from './combat-data.ts';
import type { Attribute, Attributes, Element, Grade, Weapon } from './combat-data.ts';
import { seededRandom } from './rift.ts';
import {
  ITEM_SUBTYPES, ITEM_LEVEL_CAP, ITEM_BLOCK_CAP, ITEM_DURABILITY, GLASS_FACTOR, RARITIES, RARITY_AFFIXES,
  GRADE_ORDER, GRADE_WEIGHTS, ATTRIBUTE_ORDER, ACCESSORY_IMPLICITS, affixPool, AFFIX_DEFINITIONS,
} from './item-data.ts';
import type { ItemRoll, ItemAffix, AffixId, Rarity, GradeRule, LinearStat, ItemSubtype, ItemModifier, EquipSlot } from './item-data.ts';
export interface ItemRequest {
 id:string;seed:number;subtype:string;level:number;rarity:Rarity;element?:Element;modifier?:ItemModifier;legendaryEffect?:string;
}
const subtypeIndex=new Map(ITEM_SUBTYPES.map(s=>[s.id,s]));
export const itemSubtype=(id:string)=>subtypeIndex.get(id);
export const itemLevel=(monsterLevel:number,playerLevel:number)=>{
 if(![monsterLevel,playerLevel].every(n=>Number.isInteger(n)&&n>=1))throw Error('Invalid character or monster level');
 return Math.min(ITEM_LEVEL_CAP,monsterLevel,playerLevel);
};
const linear=(s:LinearStat|undefined,level:number)=>s?s.start+(level-1)*s.perLevel:0;
export function gradeRange(rule:GradeRule):readonly Grade[]{
 if('fixed' in rule)return [rule.fixed];
 return GRADE_ORDER.slice(GRADE_ORDER.indexOf(rule.max),GRADE_ORDER.indexOf(rule.max)+3);
}
export function rollGrade(rule:GradeRule,random:number):Grade{
 if(!Number.isFinite(random)||random<0||random>=1)throw Error('Invalid random value');
 const grades=gradeRange(rule);
 return grades.length===1?grades[0]:grades[random<GRADE_WEIGHTS[0]?0:random<GRADE_WEIGHTS[0]+GRADE_WEIGHTS[1]?1:2];
}
const pick=<T>(list:readonly T[],random:()=>number)=>list[Math.floor(random()*list.length)];
const stream=(seed:number,salt:number)=>seededRandom((seed^salt)>>>0);
const roundValue=(id:AffixId,value:number)=>AFFIX_DEFINITIONS[id].unit==='percent'?Math.round(value*10000)/10000:Math.round(value);
export function affixBounds(id:AffixId,level:number):[number,number]{
 const d=AFFIX_DEFINITIONS[id];return [roundValue(id,linear(d.low,level)),roundValue(id,linear(d.high,level))];
}
function rollAffix(id:AffixId,level:number,rng:()=>number):ItemAffix{
 const [low,high]=affixBounds(id,level);
 const value=AFFIX_DEFINITIONS[id].unit==='flat'?low+Math.floor(rng()*(high-low+1)):roundValue(id,low+rng()*(high-low));
 return {id,value};
}
export function validItemRequest(r:unknown):r is ItemRequest{
 if(!r||typeof r!=='object')return false;const v=r as ItemRequest;
 const s=itemSubtype(v.subtype);
 return !!s&&typeof v.id==='string'&&v.id.length>0&&v.id.length<=128&&Number.isInteger(v.seed)&&v.seed>=0&&v.seed<=0xffffffff&&
 Number.isInteger(v.level)&&v.level>=1&&v.level<=ITEM_LEVEL_CAP&&RARITIES.includes(v.rarity)&&
 (v.element===undefined||(magical(s.kind as Weapon)&&ELEMENTS.includes(v.element)))&&
 (v.modifier===undefined||(v.modifier==='glass'&&v.rarity!=='common'))&&
 (v.legendaryEffect===undefined||(v.rarity==='legendary'&&typeof v.legendaryEffect==='string'&&v.legendaryEffect.length>0&&v.legendaryEffect.length<=128));
}
/** Deterministic item construction from a trusted seed and issuer-assigned ID.
 * No ownership, loot award or currency mutation occurs in this pure function. */
export function generateItem(r:ItemRequest):ItemRoll {
 if(!validItemRequest(r))throw Error('Invalid item generation request');
 const s=itemSubtype(r.subtype)!,gradeRng=stream(r.seed,0x12e30a),affixRng=stream(r.seed,0xef927a),implicitRng=stream(r.seed,0xcda572),socketRng=stream(r.seed,0x739241),cosmeticRng=stream(r.seed,0xbad8d5);
 const grades:ItemRoll['grades']={};
 for(const a of ATTRIBUTE_ORDER){const rule=s.grades?.[a];if(rule)grades[a]=rollGrade(rule,gradeRng());}
 const pool=[...affixPool(s.kind)],affixes:ItemAffix[]=[];
 for(let i=0;i<RARITY_AFFIXES[r.rarity];i++){
  const [id]=pool.splice(Math.floor(affixRng()*pool.length),1);
  affixes.push(rollAffix(id,r.level,affixRng));
 }
 const implicit=s.kind==='ring'||s.kind==='amulet'?rollAffix(pick(ACCESSORY_IMPLICITS,implicitRng),r.level,implicitRng):undefined;
 // Cosmetic choices are an independent stream and never change rolled stats.
 const cosmetic=s.cosmetics?pick(s.cosmetics,cosmeticRng):undefined;
 const socketCount=Math.floor(socketRng()*(s.sockets+1));
 const weapon=s.kind in WEAPON_ABILITIES;
 return {version:1,id:r.id,seed:r.seed,subtype:s.id,kind:s.kind,level:r.level,rarity:r.rarity,
  name:(r.modifier==='glass'?'Glass ':'')+(cosmetic?cosmetic+' ':'')+s.name,size:[...s.size],
  baseDamage:Math.round(linear(s.damage,r.level)),armor:Math.round(linear(s.armor,r.level)),block:s.block??0,
  grades,speedAttribute:s.speedAttribute,element:weapon&&magical(s.kind as Weapon)?r.element??'arcane':undefined,
  implicit,affixes,modifier:r.modifier,durability:ITEM_DURABILITY,maxDurability:ITEM_DURABILITY,
  sockets:Array.from({length:socketCount},()=>null),augmentSlots:Array.from({length:weapon?2:0},()=>null),
  ...(r.rarity==='legendary'?{legendaryEffect:r.legendaryEffect??null}:{})};
}
export function itemActive(item:ItemRoll){return item.durability>0;}
export function itemStat(item:ItemRoll,id:AffixId):number {
 if(!itemActive(item))return 0;
 const base=id==='damage'?item.baseDamage:id==='armor'?item.armor:0;
 const roll=(item.implicit?.id===id?item.implicit.value:0)+item.affixes.filter(a=>a.id===id).reduce((sum,a)=>sum+a.value,0);
 return roundValue(id,(base+roll)*(item.modifier==='glass'?GLASS_FACTOR:1));
}
export const itemBlock=(item:ItemRoll)=>itemActive(item)?Math.min(ITEM_BLOCK_CAP,item.block*(item.modifier==='glass'?GLASS_FACTOR:1)):0;
export function itemAttributes(item:ItemRoll):Attributes{return {str:itemStat(item,'str'),dex:itemStat(item,'dex'),int:itemStat(item,'int')};}
export function itemWeaponDamage(item:ItemRoll,attributes:Attributes):number {
 if(item.baseDamage<=0||!itemActive(item))return 0;
 return itemStat(item,'damage')+ATTRIBUTE_ORDER.reduce((sum,a)=>{
  const grade=item.grades[a];return sum+(grade?Math.ceil(Math.max(0,attributes[a])*GRADE[grade]):0);
 },0);
}
/** Relative ability power uses the current family baseline; applied once to total weapon damage.
 * For projectile fans, volleys and channels damage is per projectile/tick. */
export function itemAbilityDamage(item:ItemRoll,slot:0|1,attributes:Attributes):number{
 if(!(item.kind in WEAPON_ABILITIES))return 0;
 const family=WEAPON_ABILITIES[item.kind as Weapon],base=family[0].base;
 return base>0?Math.round(itemWeaponDamage(item,attributes)*family[slot].base/base):0;
}
export function itemPrimaryCooldown(item:ItemRoll,attributes:Attributes):number{
 if(!itemActive(item)||!(item.kind in WEAPON_ABILITIES))return 0;
 const a=WEAPON_ABILITIES[item.kind as Weapon][0];
 return Math.round(a.cd*(item.speedAttribute?primaryFactor(attributes[item.speedAttribute]):1));
}
export function allowedSlots(item:ItemRoll):readonly EquipSlot[]{
 switch(item.kind){
  case 'helmet':return ['helmet'];case 'armor':return ['armor'];case 'ring':return ['ring1','ring2'];case 'amulet':return ['amulet'];
  default:return twoHanded(item.kind)?['mainHand']:['mainHand','offHand'];
 }
}
export function occupiesBothHands(item:ItemRoll){return (item.kind in WEAPON_ABILITIES)&&twoHanded(item.kind as Weapon);}
