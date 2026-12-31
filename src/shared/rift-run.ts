export const RIFT_MODES=['standard','challenge'] as const;
export type RiftMode=typeof RIFT_MODES[number];
export interface RiftOptions {mode:RiftMode;tier:number}
export type RiftUnlocks=Record<RiftMode,number>;
export const RIFT_BALANCE={
 maxTier:5,progressFraction:.8,challengeMs:300000,deathPenaltyMs:15000,
 tierHealth:.25,tierDamage:.15,portalRadius:90,packMin:2,packMax:4,
 hybridChance:.28,elementChance:.30,eliteChance:.16,tierTwoChance:.12,
} as const;
export const DEFAULT_RIFT_OPTIONS:RiftOptions={mode:'standard',tier:1};
export const initialUnlocks=():RiftUnlocks=>({standard:1,challenge:1});
export function validRiftOptions(v:unknown):v is RiftOptions{
 if(!v||typeof v!=='object')return false;const o=v as RiftOptions;
 return RIFT_MODES.includes(o.mode)&&Number.isInteger(o.tier)&&o.tier>=1&&o.tier<=RIFT_BALANCE.maxTier;
}
export function canOpenRift(o:RiftOptions,u:RiftUnlocks){return validRiftOptions(o)&&o.tier<=u[o.mode];}
export function unlockNext(u:RiftUnlocks,o:RiftOptions):RiftUnlocks{
 if(!canOpenRift(o,u))return u;
 return {...u,[o.mode]:Math.max(u[o.mode],Math.min(RIFT_BALANCE.maxTier,o.tier+1))};
}
export interface RiftRun extends RiftOptions{
 total:number;target:number;killed:number;deadline?:number;remainingMs?:number;
 failed?:boolean;portal?:{x:number;y:number};eligible?:string[];settled?:boolean;
}
export function newRiftRun(o:RiftOptions,total:number,now:number):RiftRun{
 if(!validRiftOptions(o))throw Error('Invalid rift options');
 return {...o,total,target:Math.max(1,Math.ceil(total*RIFT_BALANCE.progressFraction)),killed:0,
   ...(o.mode==='challenge'?{deadline:now+RIFT_BALANCE.challengeMs,remainingMs:RIFT_BALANCE.challengeMs}:{})};
}
export function updateRunClock(run:RiftRun,now:number,complete:boolean,spawn:{x:number;y:number}){
 if(complete||run.failed||run.deadline===undefined)return;
 run.remainingMs=Math.max(0,run.deadline-now);
 if(run.remainingMs===0){run.failed=true;run.portal={...spawn};run.eligible=[];}
}
