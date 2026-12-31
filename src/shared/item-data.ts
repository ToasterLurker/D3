import type { Attribute, Element, Grade, Weapon } from './combat-data.ts';
export const RARITIES=['common','uncommon','rare','epic','legendary'] as const;
export type Rarity=typeof RARITIES[number];
export const RARITY_AFFIXES:Record<Rarity,number>={common:0,uncommon:1,rare:2,epic:3,legendary:4};
export const GRADE_ORDER=['S','A','B','C','D','F'] as const;
export const GRADE_WEIGHTS=[.05,.30,.65] as const;
export type GradeRule={max: 'S'|'A'|'B'|'C'}|{fixed:Grade};
export type GradeRules=Partial<Record<Attribute,GradeRule>>;
export type ItemKind=Weapon|'helmet'|'armor'|'ring'|'amulet';
export type EquipSlot='mainHand'|'offHand'|'helmet'|'armor'|'ring1'|'ring2'|'amulet';
export interface LinearStat {start:number;perLevel:number}
export interface ItemSubtype {
 id:string;name:string;kind:ItemKind;size:readonly [number,number];
 damage?:LinearStat;armor?:LinearStat;block?:number;
 grades?:GradeRules;speedAttribute?:Attribute;
 sockets:number;cosmetics?:readonly string[];
}
const linear=(start:number,perLevel:number):LinearStat=>({start,perLevel});
// First-pass catalog. Subtypes share existing weapon-family abilities.
export const ITEM_SUBTYPES:readonly ItemSubtype[]=[
 {id:'longsword',name:'Longsword',kind:'sword',size:[1,3],damage:linear(18,1),grades:{str:{max:'S'},dex:{max:'C'}},speedAttribute:'str',sockets:2},
 {id:'scimitar',name:'Scimitar',kind:'sword',size:[1,3],damage:linear(16,.9),grades:{dex:{max:'S'},str:{max:'B'}},speedAttribute:'dex',sockets:2},
 {id:'greatsword',name:'Greatsword',kind:'greatsword',size:[2,3],damage:linear(31,1.4),grades:{str:{max:'S'},dex:{max:'C'}},speedAttribute:'str',sockets:3},
 {id:'shortbow',name:'Shortbow',kind:'bow',size:[2,3],damage:linear(16,.9),grades:{dex:{max:'S'},str:{max:'C'}},speedAttribute:'dex',sockets:3},
 {id:'hand-crossbow',name:'Hand Crossbow',kind:'crossbow',size:[1,2],damage:linear(17,.9),grades:{dex:{max:'S'}},speedAttribute:'dex',sockets:2},
 {id:'wand',name:'Wand',kind:'wand',size:[1,2],damage:linear(18,1),grades:{int:{max:'S'}},speedAttribute:'int',sockets:2},
 {id:'staff',name:'Staff',kind:'staff',size:[2,3],damage:linear(26,1.3),grades:{int:{max:'S'},str:{max:'C'}},speedAttribute:'int',sockets:3},
 {id:'buckler',name:'Buckler',kind:'buckler',size:[2,2],sockets:2},
 {id:'round-shield',name:'Round Shield',kind:'shield',size:[2,2],armor:linear(8,.45),block:.30,sockets:2},
 {id:'kite-shield',name:'Kite Shield',kind:'shield',size:[2,2],armor:linear(10,.5),block:.40,sockets:2},
 {id:'helm',name:'Helm',kind:'helmet',size:[2,2],armor:linear(10,.6),sockets:2},
 {id:'cuirass',name:'Cuirass',kind:'armor',size:[2,3],armor:linear(18,1),sockets:3},
 {id:'ring',name:'Ring',kind:'ring',size:[1,1],sockets:1,cosmetics:['Silver','Gold','Ruby','Emerald','Sapphire','Onyx']},
 {id:'amulet',name:'Amulet',kind:'amulet',size:[1,1],sockets:1,cosmetics:['Silver','Gold','Ruby','Emerald','Sapphire','Onyx']},
] as const;
export const ITEM_LEVEL_CAP=80;
export const ITEM_BLOCK_CAP=.90; // Prototype ceiling; never 100%.
export const ITEM_DURABILITY=100;
export const GLASS_FACTOR=1.5;
export const AFFIX_IDS=['str','dex','int','armor','fireResist','frostResist','lightningResist','poisonResist','arcaneResist','damage','statusChance'] as const;
export type AffixId=typeof AFFIX_IDS[number];
export interface AffixDefinition {name:string;low:LinearStat;high:LinearStat;unit:'flat'|'percent'}
const flat=(name:string,lo:number,hi:number,growth:number):AffixDefinition=>({name,low:linear(lo,growth),high:linear(hi,growth),unit:'flat'});
export const AFFIX_DEFINITIONS:Record<AffixId,AffixDefinition>={
 str:flat('Strength',1,3,.18),dex:flat('Dexterity',1,3,.18),int:flat('Intelligence',1,3,.18),
 armor:flat('Armor',3,8,.45),fireResist:flat('Fire resistance',3,8,.45),frostResist:flat('Frost resistance',3,8,.45),
 lightningResist:flat('Lightning resistance',3,8,.45),poisonResist:flat('Poison resistance',3,8,.45),arcaneResist:flat('Arcane resistance',3,8,.45),
 damage:flat('Weapon damage',1,4,.22),statusChance:{name:'Status chance',low:linear(.02,.0005),high:linear(.06,.001),unit:'percent'}
};
const attributes=['str','dex','int'] as const;
const defense=['armor','fireResist','frostResist','lightningResist','poisonResist','arcaneResist'] as const;
export const ACCESSORY_IMPLICITS:readonly AffixId[]=[...attributes,...defense];
export function affixPool(kind:ItemKind):readonly AffixId[]{
 if(kind==='helmet'||kind==='armor'||kind==='shield'||kind==='buckler')return [...defense,...attributes];
 if(kind==='ring'||kind==='amulet')return ACCESSORY_IMPLICITS;
 return [...attributes,'damage','statusChance'];
}
export const ATTRIBUTE_ORDER=['str','dex','int'] as const;
export type ItemAffix={id:AffixId;value:number};
export type ItemModifier='glass';
export interface ItemRoll {
 version:1;id:string;seed:number;subtype:string;kind:ItemKind;level:number;rarity:Rarity;name:string;
 size:readonly [number,number];baseDamage:number;armor:number;block:number;
 grades:Partial<Record<Attribute,Grade>>;speedAttribute?:Attribute;element?:Element;
 implicit?:ItemAffix;affixes:ItemAffix[];modifier?:ItemModifier;
 durability:number;maxDurability:number;sockets:(null|string)[];augmentSlots:(null|string)[];
 // null means the legendary-effect slot is reserved but effect content awaits its design pass.
 legendaryEffect?:string|null;
}
