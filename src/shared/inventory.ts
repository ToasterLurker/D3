import { withClassBuild } from './class-skills.ts';
import type { ClassBuild } from './class-skills.ts';
import { newProgression, progressionOf } from './progression.ts';
import type { Progression } from './progression.ts';
import { ITEM_SUBTYPES, RARITIES, RARITY_AFFIXES } from './item-data.ts';
import type { EquipSlot, ItemRoll, Rarity } from './item-data.ts';
import { allowedSlots, generateItem, itemActive, itemAttributes, itemBlock, itemStat, itemWeaponDamage, itemAbilityDamage, occupiesBothHands } from './items.ts';
import { ELEMENTS, magical } from './combat-data.ts';
import type { Attributes, Kit, Loadout, Weapon, GearHand } from './combat-data.ts';
import { seededRandom } from './rift.ts';
import type { Defenses } from './defense.ts';
export const INVENTORY_RULES={bagWidth:10,bagHeight:6,stashWidth:10,stashHeight:8,maxTabs:6,starterGold:100,tabBaseCost:250,normalDeathWear:10,glassDeathWear:25} as const;
export const SLOTS=['mainHand','offHand','helmet','armor','ring1','ring2','amulet'] as const;
export const GEMS=['ruby','emerald','sapphire'] as const;
export type GemKind=typeof GEMS[number];
export interface Gem {id:string;kind:'gem';gem:GemKind;tier:number;name:string;size:readonly [1,1]}
export type OwnedItem=ItemRoll|Gem;
export const isGem=(i:OwnedItem):i is Gem=>i.kind==='gem';
export type Location={zone:'bag'|'stash';x:number;y:number;tab?:number}|{zone:'equipped';slot:EquipSlot}|{zone:'socket';host:string;index:number}|{zone:'recovery'};
export interface Owned {item:OwnedItem;location:Location}
export interface Inventory {
 version:1;progression?:Progression;classBuild?:ClassBuild;sandboxClassBuild?:ClassBuild;mode:'sandbox'|'equipment';items:Record<string,Owned>;
 gold:number;materials:number;keys:number;tabs:number;shopCycle:number;shopLevel?:number;bought:string[];
}
export const hashSeed=(value:string)=>{let n=2166136261;for(const c of value)n=Math.imul(n^c.charCodeAt(0),16777619);return n>>>0;};
export const gemPower=(g:Gem)=>g.tier*2;
export const gemAttribute=(g:Gem)=>g.gem==='ruby'?'str':g.gem==='emerald'?'dex':'int';
export function newGem(id:string,gem:GemKind,tier=1):Gem {
 if(!GEMS.includes(gem)||!Number.isInteger(tier)||tier<1||tier>10)throw Error('Invalid gem');
 return {id,kind:'gem',gem,tier,name:gem[0].toUpperCase()+gem.slice(1)+' · Tier '+tier,size:[1,1]};
}
export function newInventory(owner:string):Inventory{
 const inv:Inventory={version:1,progression:newProgression(),mode:'sandbox',items:{},gold:INVENTORY_RULES.starterGold,materials:0,keys:0,tabs:1,shopCycle:0,shopLevel:1,bought:[]};
 for(const [subtype,slot] of [['longsword','mainHand'],['buckler','offHand'],['helm','helmet'],['cuirass','armor']] as const){
  const id='starter:'+owner+':'+subtype,item=generateItem({id,seed:hashSeed(id),subtype,level:1,rarity:'common'});
  inv.items[id]={item,location:{zone:'equipped',slot}};
 }
 return inv;
}
export function dimensions(zone:'bag'|'stash'):readonly [number,number]{return zone==='bag'?[INVENTORY_RULES.bagWidth,INVENTORY_RULES.bagHeight]:[INVENTORY_RULES.stashWidth,INVENTORY_RULES.stashHeight];}
const insideGrid=(l:Location,zone:'bag'|'stash',tab:number)=>l.zone===zone&&(zone==='bag'||l.tab===tab);
export function canPlace(inv:Inventory,item:OwnedItem,zone:'bag'|'stash',x:number,y:number,tab=0):boolean{
 const [w,h]=dimensions(zone),[iw,ih]=item.size;
 if(!Number.isInteger(x)||!Number.isInteger(y)||x<0||y<0||x+iw>w||y+ih>h||
  (zone==='stash'&&(!Number.isInteger(tab)||tab<0||tab>=inv.tabs)))return false;
 return !Object.values(inv.items).some(o=>{
  const l=o.location;if(o.item.id===item.id||!insideGrid(l,zone,tab)||!(l.zone==='bag'||l.zone==='stash'))return false;
  const [ow,oh]=o.item.size;return x<l.x+ow&&x+iw>l.x&&y<l.y+oh&&y+ih>l.y;
 });
}
export function firstFit(inv:Inventory,item:OwnedItem,zone:'bag'|'stash',tab=0):Location|undefined{
 const [w,h]=dimensions(zone);for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(canPlace(inv,item,zone,x,y,tab))return {zone,x,y,...(zone==='stash'?{tab}:{})};return undefined;
}
function bagPlace(inv:Inventory,o:Owned){const loc=firstFit(inv,o.item,'bag');if(!loc)throw Error('Inventory is full.');o.location=loc;}
export function addItem(inv:Inventory,item:OwnedItem){
 if(Object.hasOwn(inv.items,item.id))throw Error('Item already owned.');
 const loc=firstFit(inv,item,'bag');if(!loc)throw Error('Inventory is full.');inv.items[item.id]={item,location:loc};
}
export function owned(inv:Inventory,id:unknown):Owned{
 if(typeof id!=='string'||!Object.hasOwn(inv.items,id))throw Error('Item is not owned.');return inv.items[id];
}
export function equipped(inv:Inventory,slot:EquipSlot){return Object.values(inv.items).find(o=>o.location.zone==='equipped'&&o.location.slot===slot);}
export function moveItem(inv:Inventory,id:string,zone:'bag'|'stash',x?:number,y?:number,tab=0){
 const o=owned(inv,id);if(o.location.zone==='equipped'||o.location.zone==='socket')throw Error('Unequip or unsocket this item first.');
 if(x===undefined&&y===undefined){const loc=firstFit(inv,o.item,zone,tab);if(!loc)throw Error('No space in destination.');o.location=loc;}
 else {if(x===undefined||y===undefined||!canPlace(inv,o.item,zone,x,y,tab))throw Error('Item does not fit there.');o.location={zone,x,y,...(zone==='stash'?{tab}:{})};}
}
export function equipItem(inv:Inventory,id:string,slot:EquipSlot){
 const o=owned(inv,id);if(isGem(o.item)||!itemActive(o.item)||!allowedSlots(o.item).includes(slot)||o.location.zone!=='bag')throw Error('Cannot equip that item in this slot.');
 const conflicts=new Set<Owned>();const old=equipped(inv,slot);if(old)conflicts.add(old);
 if(slot==='mainHand'&&occupiesBothHands(o.item)){const off=equipped(inv,'offHand');if(off)conflicts.add(off);}
 if(slot==='offHand'){const main=equipped(inv,'mainHand');if(main&&!isGem(main.item)&&occupiesBothHands(main.item))conflicts.add(main);}
 // Preflight whole exchange on a temporary copy; no partial changes on full bags.
 const draft=structuredClone(inv);draft.items[id].location={zone:'equipped',slot};
 for(const c of conflicts)draft.items[c.item.id].location={zone:'recovery'};
 for(const c of conflicts)bagPlace(draft,draft.items[c.item.id]);
 inv.items=draft.items;
}
export function unequipItem(inv:Inventory,id:string){const o=owned(inv,id);if(o.location.zone!=='equipped')throw Error('Item is not equipped.');bagPlace(inv,o);}
export function arrange(inv:Inventory,zone:'bag'|'stash',tab=0){
 const draft=structuredClone(inv);const entries=Object.values(draft.items).filter(o=>insideGrid(o.location,zone,tab)).sort((a,b)=>b.item.size[0]*b.item.size[1]-a.item.size[0]*a.item.size[1]||a.item.id.localeCompare(b.item.id));
 for(const o of entries)o.location={zone:'recovery'};
 for(const o of entries){const loc=firstFit(draft,o.item,zone,tab);if(!loc)return false;o.location=loc;}
 inv.items=draft.items;return true;
}
export const tabCost=(inv:Inventory)=>INVENTORY_RULES.tabBaseCost*2**(inv.tabs-1);
export function purchaseTab(inv:Inventory){if(inv.tabs>=INVENTORY_RULES.maxTabs)throw Error('Maximum stash tabs reached.');const cost=tabCost(inv);spend(inv,cost);inv.tabs++;}
function spend(inv:Inventory,cost:number){if(!Number.isSafeInteger(cost)||cost<0||inv.gold<cost)throw Error('Not enough gold.');inv.gold-=cost;}
function bagItem(inv:Inventory,id:string){const o=owned(inv,id);if(o.location.zone!=='bag')throw Error('Move the item to your inventory first.');return o;}
export function itemValue(i:OwnedItem):number{
 if(isGem(i))return i.tier*8;
 return Math.max(1,Math.round((8+i.level*2)*(1+RARITY_AFFIXES[i.rarity]*.7)*(i.modifier==='glass'?1.2:1)*(i.durability/i.maxDurability*.8+.2)));
}
export function salvageValue(i:OwnedItem){return isGem(i)?i.tier:Math.max(1,Math.floor(i.level/5)+1+RARITY_AFFIXES[i.rarity]*2);}
function removable(i:OwnedItem){if(!isGem(i)&&i.sockets.some(Boolean))throw Error('Remove socketed gems first.');}
export function sell(inv:Inventory,id:string){const {item}=bagItem(inv,id);removable(item);inv.gold+=itemValue(item);delete inv.items[id];}
export function salvage(inv:Inventory,id:string){const {item}=bagItem(inv,id);removable(item);inv.materials+=salvageValue(item);delete inv.items[id];}
export function repairCost(i:ItemRoll){return Math.ceil((i.maxDurability-i.durability)*(1+i.level*.12));}
export function repair(inv:Inventory,id:string){const o=owned(inv,id);if(isGem(o.item)||o.item.modifier==='glass'||(o.location.zone!=='bag'&&o.location.zone!=='equipped'))throw Error('This item cannot be repaired here.');spend(inv,repairCost(o.item));o.item.durability=o.item.maxDurability;}
export function applyDeathWear(inv:Inventory,times=1){
 for(const o of Object.values(inv.items)){
  if(o.location.zone!=='equipped'||isGem(o.item))continue;
  const item=o.item;item.durability=Math.max(0,item.durability-times*(item.modifier==='glass'?INVENTORY_RULES.glassDeathWear:INVENTORY_RULES.normalDeathWear));
  if(item.durability===0&&item.modifier==='glass'){
   // Preserve socketed gems rather than silently deleting them along with the item.
   for(const id of item.sockets)if(id&&Object.hasOwn(inv.items,id)){const gem=inv.items[id];gem.location=firstFit(inv,gem.item,'bag')??{zone:'recovery'};}
   delete inv.items[item.id];
  }
 }
}
export function socketGem(inv:Inventory,host:string,gem:string,index:number){
 const h=owned(inv,host),g=bagItem(inv,gem);
 if(isGem(h.item)||!isGem(g.item)||!itemActive(h.item)||(h.location.zone!=='bag'&&h.location.zone!=='equipped')||!Number.isInteger(index)||index<0||index>=h.item.sockets.length||h.item.sockets[index])throw Error('Invalid socket.');
 h.item.sockets[index]=g.item.id;g.location={zone:'socket',host,index};
}
export function unsocketGem(inv:Inventory,host:string,index:number){
 const h=owned(inv,host);
 if(isGem(h.item)||(h.location.zone!=='bag'&&h.location.zone!=='equipped')||!Number.isInteger(index)||!h.item.sockets[index])throw Error('No gem in that socket.');
 const g=owned(inv,h.item.sockets[index]);if(!isGem(g.item)||g.location.zone!=='socket'||g.location.host!==host||g.location.index!==index)throw Error('Invalid socket ownership.');
 const loc=firstFit(inv,g.item,'bag');if(!loc)throw Error('Inventory is full.');
 spend(inv,5*g.item.tier);g.location=loc;h.item.sockets[index]=null;
}
export function combineGems(inv:Inventory,ids:string[],newId:string){
 if(ids.length!==3||new Set(ids).size!==3||Object.hasOwn(inv.items,newId))throw Error('Choose three different gems.');
 const items=ids.map(id=>bagItem(inv,id).item),first=items[0];
 if(!isGem(first)||first.tier>=10||!items.every(i=>isGem(i)&&i.gem===first.gem&&i.tier===first.tier))throw Error('Gems must match in type and tier.');
 const draft=structuredClone(inv);spend(draft,10*first.tier);for(const id of ids)delete draft.items[id];addItem(draft,newGem(newId,first.gem,first.tier+1));Object.assign(inv,draft);
}
export interface ShopOffer {id:string;item:OwnedItem;price:number}
export function shopOffers(owner:string,inv:Inventory,level:number):ShopOffer[]{
 const seed=hashSeed(owner+':shop:'+inv.shopCycle),rng=seededRandom(seed),out:ShopOffer[]=[];
 const list=ITEM_SUBTYPES.map(s=>s.id);level=inv.shopLevel??level;
 for(let i=0;i<5;i++){
  const id='shop:'+owner+':'+inv.shopCycle+':'+i,subtype=list[(i+Math.floor(rng()*list.length))%list.length],rarity=i===4?'uncommon':'common';
  const item=generateItem({id,seed:Math.floor(rng()*2**32),subtype,level,rarity});
  out.push({id,item,price:itemValue(item)*2});
 }
 // Add a stable fallback for missing combat playstyles without replacing already
 // advertised/purchased random offers in existing shop cycles.
 const groups=[['melee',['sword','greatsword']],['ranged',['bow','crossbow']],['magic',['wand','staff']],['defense',['shield','buckler']]] as const;
 for(const [group,kinds] of groups){
  const includes=(kind:string)=>(kinds as readonly string[]).includes(kind);
  if(out.some(o=>includes(o.item.kind)))continue;
  const id='shop:'+owner+':'+inv.shopCycle+':fallback:'+group,seed=hashSeed(id),rand=seededRandom(seed),eligible=ITEM_SUBTYPES.filter(s=>includes(s.kind));
  const item=generateItem({id,seed,subtype:eligible[Math.floor(rand()*eligible.length)].id,level,rarity:'common'});
  out.push({id,item,price:itemValue(item)*2});
 }
 for(let i=0;i<GEMS.length;i++){
  const id='shop:'+owner+':'+inv.shopCycle+':gem:'+i,item=newGem(id,GEMS[i]);
  out.push({id,item,price:20});
 }
 return out.filter(o=>!inv.bought.includes(o.id));
}
export function buy(inv:Inventory,owner:string,level:number,id:string){
 const offer=shopOffers(owner,inv,level).find(o=>o.id===id);if(!offer)throw Error('Offer is no longer available.');
 const draft=structuredClone(inv);spend(draft,offer.price);addItem(draft,offer.item);draft.bought.push(id);Object.assign(inv,draft);
}
export function refreshShop(inv:Inventory,level=inv.shopLevel??5){inv.shopCycle++;inv.shopLevel=level;inv.bought=[];}
export function gearLoadout(inv:Inventory,kit:Kit):Loadout{
 const a=progressionOf(inv).allocated;const stats:Attributes={str:10+a.str,dex:10+a.dex,int:10+a.int},defenses:Defenses={};
 for(const {item,location} of Object.values(inv.items)){
  if(location.zone!=='equipped'||isGem(item)||!itemActive(item))continue;
  const bonus=itemAttributes(item);for(const a of ['str','dex','int'] as const)stats[a]+=bonus[a];
  for(const id of item.sockets){const o=id?inv.items[id]:undefined;if(o&&isGem(o.item)&&o.location.zone==='socket'&&o.location.host===item.id)stats[gemAttribute(o.item)]+=gemPower(o.item);}
  for(const [type,affix] of [['physical','armor'],['fire','fireResist'],['frost','frostResist'],['lightning','lightningResist'],['poison','poisonResist'],['arcane','arcaneResist']] as const)defenses[type]=(defenses[type]??0)+itemStat(item,affix);
 }
 const hand=(slot:EquipSlot,index:0|1):GearHand|null=>{
  const o=equipped(inv,slot);if(!o||isGem(o.item)||!itemActive(o.item))return null;
  const i=o.item;return {weapon:i.kind as Weapon,damage:itemAbilityDamage(i,index,stats),speedAttribute:i.speedAttribute??'str',element:i.element??'physical',statusChance:Math.min(1,itemStat(i,'statusChance')),block:itemBlock(i)};
 };
 const main=hand('mainHand',0),mainItem=equipped(inv,'mainHand')?.item;
 const off=mainItem&&!isGem(mainItem)&&occupiesBothHands(mainItem)?hand('mainHand',1):hand('offHand',1);
 const visible=(slot:EquipSlot)=>{const o=equipped(inv,slot);return !!o&&!isGem(o.item)&&itemActive(o.item);};
 return withClassBuild({kit,stats,defenses,mainHand:main?.weapon??'sword',offHand:mainItem&&!isGem(mainItem)&&occupiesBothHands(mainItem)?null:(off?.weapon as Loadout['offHand']??null),gear:{hands:[main,off],helmet:visible('helmet'),armor:visible('armor'),amulet:visible('amulet')}},inv.classBuild);
}

export const sandboxLoadout=(inv:Inventory,l:Loadout)=>withClassBuild(l,inv.sandboxClassBuild);
