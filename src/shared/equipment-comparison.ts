import { gearLoadout, equipped, isGem } from './inventory.ts';
import type { Inventory, OwnedItem } from './inventory.ts';
import { allowedSlots, occupiesBothHands, itemActive } from './items.ts';
import { abilities, abilityCooldown, loadoutHealth, maxResource, dodgeCharges, dodgeRecharge } from './combat-data.ts';
import type { Kit, Loadout } from './combat-data.ts';
import { DEFENSE_TYPES, defenseReduction, statusImmune } from './defense.ts';
import type { EquipSlot } from './item-data.ts';

export interface ComparisonStat {label:string;value:number;unit?:string;lowerBetter?:boolean}
export function equipmentStats(l:Loadout):ComparisonStat[]{
 const stats:ComparisonStat[]=[
  {label:'STR',value:l.stats.str},{label:'DEX',value:l.stats.dex},{label:'INT',value:l.stats.int},
  {label:'Max health',value:loadoutHealth(l)},{label:'Max resource',value:maxResource(l)},
  {label:'Dodge charges',value:dodgeCharges(l.stats.dex)},{label:'Dodge recharge',value:dodgeRecharge(l.stats.dex)/1000,unit:'s',lowerBetter:true},
 ];
 for(const type of DEFENSE_TYPES){
  stats.push({label:type==='physical'?'Armor':type[0].toUpperCase()+type.slice(1)+' resistance',value:l.defenses?.[type]??0});
  stats.push({label:type==='physical'?'Physical reduction':type[0].toUpperCase()+type.slice(1)+' reduction',value:defenseReduction(l.defenses,type)*100,unit:'%'});
  if(type!=='physical')stats.push({label:type[0].toUpperCase()+type.slice(1)+' status immunity',value:Number(statusImmune(l.defenses,type))});
 }
 const skills=abilities(l);
 for(const n of [0,1] as const){
  const key=n===0?'LMB':'RMB',a=skills[n],h=l.gear?.hands[n];
  stats.push({label:key+' damage / hit',value:a.finalDamage??0},{label:key+' block',value:(h?.block??0)*100,unit:'%'},{label:key+' status chance',value:(a.statusChance??0)*100,unit:'%'});
  // Cooldown of an unused/held input is not a meaningful numeric comparison.
  if(a.cd>0)stats.push({label:key+' cooldown',value:abilityCooldown(l,a,n)/1000,unit:'s',lowerBetter:true});
 }
 return stats;
}
export function compareEquipment(inv:Inventory,item:OwnedItem,kit:Kit){
 if(isGem(item)||!itemActive(item)||inv.items[item.id]?.location.zone==='equipped')return [];
 const current=gearLoadout(inv,kit),before=equipmentStats(current),oldSkills=abilities(current);
 return allowedSlots(item).map(slot=>{
  const draft=structuredClone(inv),conflicts=new Set<EquipSlot>([slot]);
  if(slot==='mainHand'&&occupiesBothHands(item))conflicts.add('offHand');
  const main=equipped(inv,'mainHand');
  if(slot==='offHand'&&main&&!isGem(main.item)&&occupiesBothHands(main.item))conflicts.add('mainHand');
  const replaced:string[]=[];
  for(const s of conflicts){const old=equipped(draft,s);if(old){replaced.push(old.item.name);old.location={zone:'recovery'};}}
  draft.items[item.id]={item:structuredClone(item),location:{zone:'equipped',slot}};
  const next=gearLoadout(draft,kit),after=equipmentStats(next),skills=abilities(next);
  const changes=after.flatMap(stat=>{const old=before.find(s=>s.label===stat.label);if(!old)return [];
   const delta=Math.round((stat.value-old.value)*100)/100;if(!delta)return [];
   return [{...stat,old:old.value,delta,better:stat.lowerBetter?delta<0:delta>0}];
  });
  return {slot,replaced,changes,abilities:skills.slice(0,2).map((a,n)=>a.name===oldSkills[n].name&&a.element===oldSkills[n].element?'':(n===0?'LMB':'RMB')+': '+oldSkills[n].name+' → '+a.name+(a.element!==oldSkills[n].element?' ('+a.element+')':'')).filter(Boolean)};
 });
}
