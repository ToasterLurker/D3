import { loadoutHealth, maxResource, resourceName } from '../shared/combat-data.ts';
import type { Kit, Loadout } from '../shared/combat-data.ts';
export const RESOURCE_COLORS:Record<Kit,{light:string;dark:string;glow:string}>={
 warrior:{light:'#eeab56',dark:'#a34424',glow:'#f2a057'},
 ranger:{light:'#d5db8d',dark:'#627939',glow:'#c6dc79'},
 elemental:{light:'#72c9f5',dark:'#275fa9',glow:'#71b8ff'},
 arcane:{light:'#cf9afd',dark:'#6835a6',glow:'#b689ff'}
};
export function poolRatio(value:number,max:number){return max>0&&Number.isFinite(value)&&Number.isFinite(max)?Math.max(0,Math.min(100,100*value/max)):0;}
export function hubPools(loadout:Loadout){const hp=loadoutHealth(loadout),resource=maxResource(loadout);return {hp,maxHp:hp,resource:loadout.kit==='warrior'?0:resource,maxResource:resource};}
export function updatePools(kit:Kit,hp:number,maxHp:number,resource:number,maxRes:number){
 const node=(id:string)=>document.getElementById(id)!;
 const update=(id:string,value:number,max:number,round:(n:number)=>number)=>{
  node(id+'-value').textContent=round(Math.max(0,value))+' / '+max;
  node(id+'-fill').style.height=poolRatio(value,max)+'%';
  const pool=node(id+'-pool');pool.setAttribute('aria-valuemax',String(max));pool.setAttribute('aria-valuenow',String(Math.max(0,Math.min(max,value))));
 };
 update('health',hp,maxHp,Math.ceil);update('resource',resource,maxRes,Math.floor);
 const label=resourceName(kit),colors=RESOURCE_COLORS[kit],pool=node('resource-pool');
 node('resource-label').textContent=label;pool.setAttribute('aria-label',label);
 pool.style.setProperty('--pool-light',colors.light);pool.style.setProperty('--pool-dark',colors.dark);pool.style.setProperty('--pool-glow',colors.glow);
 node('pool-dock').hidden=false;
}
