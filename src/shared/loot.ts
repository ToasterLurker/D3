import { enemyXP } from './progression.ts';
import type { Battle, Actor } from './combat.ts';
import { ITEM_SUBTYPES } from './item-data.ts';
import type { Rarity } from './item-data.ts';
import { generateItem, itemLevel } from './items.ts';
import { GEMS, hashSeed, newGem } from './inventory.ts';
import type { OwnedItem } from './inventory.ts';
import { seededRandom } from './rift.ts';
import { ELEMENTS, magical } from './combat-data.ts';
import type { Weapon } from './combat-data.ts';
export const LOOT_RULES={awardRadius:600,pickupRadius:85,normalChance:.35,eliteChance:.70,gemChance:.10,glassChance:.05};
export interface LootDrop {id:string;owner:string;x:number;y:number;item:OwnedItem}
export interface LootState {processed:string[];drops:LootDrop[];deaths:Record<string,number>;levels?:Record<string,number>}
export const newLootState=():LootState=>({processed:[],drops:[],deaths:{},levels:{}});
export function collectLoot(b:Battle,room:string,actors:Actor[]){
 if(!b.loot)return null;
 const state=structuredClone(b.loot),gold:Record<string,number>={},xp:Record<string,number>={},wear:Record<string,number>={};let changed=false;
 for(const p of Object.values(b.players)){
  const n=p.deaths??0,prev=state.deaths[p.id]??0;if(n>prev){wear[p.id]=n-prev;state.deaths[p.id]=n;changed=true;}
 }
 const seen=new Set(state.processed),tier=b.run?.tier??1;
 for(const e of b.enemies){
  if(e.hp>0||seen.has(e.id))continue;
  state.processed.push(e.id);changed=true;if(e.parentId||e.kind==='support'||b.run?.failed)continue;
  const boss=e.kind==='boss';
  const eligible=boss&&b.complete?(b.run?.eligible??actors.map(a=>a.id)):actors.filter(a=>Math.hypot(a.position.x-e.x,a.position.y-e.y)<=LOOT_RULES.awardRadius).map(a=>a.id);
  for(const owner of new Set(eligible)){
   xp[owner]=(xp[owner]??0)+enemyXP(tier,!!e.elite,boss,new Set(eligible).size);
   const prefix=room+':'+e.id+':'+owner,random=seededRandom(hashSeed(prefix));
   gold[owner]=(gold[owner]??0)+(boss?50:e.elite?12:5)*tier;
   const count=boss?2:random()<(e.elite?LOOT_RULES.eliteChance:LOOT_RULES.normalChance)?1:0;
   for(let i=0;i<count;i++){
    const id=prefix+':'+i,sub=ITEM_SUBTYPES[Math.floor(random()*ITEM_SUBTYPES.length)],r=random();
    const rarity:Rarity=r<.025?'epic':r<.15?'rare':r<.45||boss?'uncommon':'common';
    const item=generateItem({id,seed:hashSeed(id),subtype:sub.id,level:itemLevel(tier*5,state.levels?.[owner]??1),rarity,
      ...(rarity!=='common'&&random()<LOOT_RULES.glassChance?{modifier:'glass' as const}:{}),
      ...(magical(sub.kind as Weapon)?{element:random()<.5?'arcane':ELEMENTS[Math.floor(random()*ELEMENTS.length)]}:{})});
    state.drops.push({id,owner,x:e.x,y:e.y,item});
   }
   if(random()<LOOT_RULES.gemChance||boss){const id=prefix+':gem';state.drops.push({id,owner,x:e.x,y:e.y,item:newGem(id,GEMS[Math.floor(random()*GEMS.length)])});}
  }
 }
 return changed?{state,gold,xp,wear}:null;
}
