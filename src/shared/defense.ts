import type { Damage } from './combat-data.ts';
export type Defenses=Partial<Record<Damage,number>>;
export const DEFENSE_TYPES:Damage[]=['physical','fire','frost','lightning','poison','arcane'];
export const DEFENSE_CURVE=100;
export const ELEMENT_IMMUNITY_THRESHOLD=.30;
// The limit is only for editable sandbox inputs, not an eventual item/stat cap.
export const SANDBOX_MAX_DEFENSE=10000;
export function validDefenses(value:unknown):value is Defenses{
 if(!value||typeof value!=='object'||Array.isArray(value))return false;
 return Object.entries(value).every(([key,n])=>DEFENSE_TYPES.includes(key as Damage)&&typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=SANDBOX_MAX_DEFENSE);
}
export function rating(d:Defenses|undefined,type:Damage){return Math.max(0,d?.[type]??0);}
export function defenseReduction(d:Defenses|undefined,type:Damage){const n=rating(d,type);return n/(n+DEFENSE_CURVE);}
export function defenseFactor(d:Defenses|undefined,type:Damage){return DEFENSE_CURVE/(DEFENSE_CURVE+rating(d,type));}
export function statusImmune(d:Defenses|undefined,type:Damage){return type!=='physical'&&defenseReduction(d,type)>ELEMENT_IMMUNITY_THRESHOLD;}
