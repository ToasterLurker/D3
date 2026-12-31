import type { Attributes } from './combat-data.ts';
export const PROGRESSION_RULES={maxLevel:80,baseXP:100,linearXP:20,quadraticXP:3,normalXP:8,eliteXP:24,bossXP:70,tierExponent:1.35,partyBonus:.10} as const;
export interface Progression {version:1;level:number;xp:number;allocated:Attributes}
export const newProgression=():Progression=>({version:1,level:1,xp:0,allocated:{str:0,dex:0,int:0}});
export const progressionOf=(value:{progression?:Progression})=>value.progression??newProgression();
export function xpToNext(level:number):number{
 if(!Number.isInteger(level)||level<1||level>PROGRESSION_RULES.maxLevel)throw Error('Invalid level.');
 if(level===PROGRESSION_RULES.maxLevel)return 0;
 const n=level-1;return PROGRESSION_RULES.baseXP+PROGRESSION_RULES.linearXP*n+PROGRESSION_RULES.quadraticXP*n*n;
}
export const attributePoints=(level:number)=>level===1?0:5*level;
export const abilityPoints=(level:number)=>level===1?0:level;
export const spentPoints=(p:Progression)=>p.allocated.str+p.allocated.dex+p.allocated.int;
export const availablePoints=(p:Progression)=>attributePoints(p.level)-spentPoints(p);
export function gainXP(p:Progression,amount:number):Progression{
 if(!Number.isSafeInteger(amount)||amount<0)throw Error('Invalid XP award.');
 let level=p.level,xp=p.xp+amount;
 while(level<PROGRESSION_RULES.maxLevel&&xp>=xpToNext(level)){xp-=xpToNext(level);level++;}
 return {...p,level,xp:level===PROGRESSION_RULES.maxLevel?0:xp};
}
export function allocatePoints(p:Progression,value:unknown):Progression{
 if(!value||typeof value!=='object')throw Error('Invalid attribute allocation.');
 const a=value as Attributes,keys=['str','dex','int'] as const;
 if(!keys.every(k=>Number.isSafeInteger(a[k])&&a[k]>=0)||keys.reduce((sum,k)=>sum+a[k],0)>attributePoints(p.level))throw Error('Not enough attribute points or invalid allocation.');
 return {...p,allocated:{str:a.str,dex:a.dex,int:a.int}};
}
export function enemyXP(tier:number,elite:boolean,boss:boolean,participants:number):number{
 const base=boss?PROGRESSION_RULES.bossXP:elite?PROGRESSION_RULES.eliteXP:PROGRESSION_RULES.normalXP;
 return Math.round(base*Math.max(1,tier)**PROGRESSION_RULES.tierExponent*(1+PROGRESSION_RULES.partyBonus*(Math.min(4,Math.max(1,participants))-1)));
}
