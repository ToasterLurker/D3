import type { Damage } from './combat-data.ts';

export type StatusKind='bleed'|'burn'|'chill'|'conduit'|'poison'|'vulnerability';
export interface StatusStack {until:number;next:number;damage:number;owner:string;moveSlow?:number;attackSlow?:number;radiusBonus?:number}
export type StatusState=Partial<Record<StatusKind,StatusStack[]>>;
export const STATUS_FOR:Record<Damage,StatusKind>={physical:'bleed',fire:'burn',frost:'chill',lightning:'conduit',poison:'poison',arcane:'vulnerability'};
export const STATUS_ELEMENT:Record<StatusKind,Damage>={bleed:'physical',burn:'fire',chill:'frost',conduit:'lightning',poison:'poison',vulnerability:'arcane'};
export const STATUS_RULES={
 bleed:{duration:4000,fraction:.20,cap:Infinity},burn:{duration:4000,fraction:.30,cap:1},
 chill:{duration:3000,fraction:0,cap:1},conduit:{duration:5000,fraction:0,cap:5},
 poison:{duration:5000,fraction:.12,cap:5},vulnerability:{duration:4000,fraction:0,cap:1},
} as const;
export const STATUS_KINDS=Object.keys(STATUS_RULES) as StatusKind[];
export const CHILL_MOVE=.7,CHILL_ATTACK=.75,VULNERABILITY=1.2,CONDUIT_BASE_RADIUS=85,CONDUIT_RADIUS_PER_STACK=35,CONDUIT_DAMAGE=.5;
export const activeStacks=(s:StatusState|undefined,k:StatusKind,now:number)=>(s?.[k]??[]).filter(v=>v.until>now);
export const stackCount=(s:StatusState|undefined,k:StatusKind,now:number)=>activeStacks(s,k,now).length;
export const movementFactor=(s:StatusState|undefined,now:number)=>activeStacks(s,'chill',now).length?Math.max(.25,CHILL_MOVE-(activeStacks(s,'chill',now)[0].moveSlow??0)):1;
export const attackFactor=(s:StatusState|undefined,now:number)=>activeStacks(s,'chill',now).length?Math.max(.25,CHILL_ATTACK-(activeStacks(s,'chill',now)[0].attackSlow??0)):1;
export const damageFactor=(s:StatusState|undefined,now:number)=>stackCount(s,'vulnerability',now)?VULNERABILITY:1;
export function conduitRadius(s:StatusState|undefined,now:number){
 const count=stackCount(s,'conduit',now);return count?(CONDUIT_BASE_RADIUS+CONDUIT_RADIUS_PER_STACK*(count-1))*(1+Math.max(...activeStacks(s,'conduit',now).map(st=>st.radiusBonus??0))):0;
}
/** One proc per successful direct hit, not per damage type automatically. */
export function applyStatus(s:StatusState,kind:StatusKind,now:number,damage:number,owner:string,tuning:{duration?:number;dot?:number;cap?:number;moveSlow?:number;attackSlow?:number;radiusBonus?:number}={}){
 const rule=STATUS_RULES[kind],current=activeStacks(s,kind,now);
 const stack:StatusStack={until:now+Math.round(rule.duration*(1+(tuning.duration??0))),next:now+1000,damage:rule.fraction?Math.max(1,Math.round(damage*rule.fraction*(1+(tuning.dot??0)))):0,owner,...(tuning.moveSlow?{moveSlow:tuning.moveSlow}:{}),...(tuning.attackSlow?{attackSlow:tuning.attackSlow}:{}),...(tuning.radiusBonus?{radiusBonus:tuning.radiusBonus}:{})};
 if(kind==='burn'){
  const old=current[0];
  if(old&&old.damage>stack.damage)return;
  if(old&&old.damage===stack.damage)stack.next=old.next;
  s[kind]=[stack];return;
 }
 if(rule.cap===1){s[kind]=[stack];return;}
 if(current.length>=rule.cap+(tuning.cap??0)){
  // Refresh the earliest-expiring stack without delaying its next tick.
  current.sort((a,b)=>a.until-b.until);
  if(kind==='poison')stack.next=current[0].next;
  current.shift();
 }
 s[kind]=[...current,stack];
}
/** Tick each independent stack at 1s, including its final tick at expiry. */
export function tickStatuses(s:StatusState|undefined,now:number,hit:(kind:StatusKind,stack:StatusStack)=>void){
 if(!s)return;
 for(const k of STATUS_KINDS){
  const stacks=s[k];if(!stacks)continue;
  for(const st of stacks)if(st.damage>0)while(st.next<=now&&st.next<=st.until){hit(k,st);st.next+=1000;}
  s[k]=stacks.filter(st=>st.until>now);
 }
}
