
export const CONTROL_KINDS=['stun','root','knockback'] as const;
export type ControlKind=typeof CONTROL_KINDS[number];
export interface ControlEffect {kind:ControlKind;chance:number}
export const CONTROL_RULES={stun:650,root:1500,knockback:75,parryStun:950,bossStaggerImmunity:2500} as const;
export interface Body {x:number;y:number;radius:number}
/** Linear swept displacement: no tunnelling through walls or blocking bodies. */
export function pushAway(target:Body,origin:{x:number;y:number},others:Body[],canOccupy:(x:number,y:number,r:number)=>boolean,fallbackAngle=0,distanceFactor=1){
 const dx=target.x-origin.x,dy=target.y-origin.y,angle=Math.hypot(dx,dy)>.001?Math.atan2(dy,dx):fallbackAngle;
 let x=target.x,y=target.y,remaining=CONTROL_RULES.knockback*distanceFactor;
 while(remaining>0){
  const d=Math.min(4,remaining),nx=x+Math.cos(angle)*d,ny=y+Math.sin(angle)*d;
  if(!canOccupy(nx,ny,target.radius)||others.some(o=>{
   const before=Math.hypot(x-o.x,y-o.y),after=Math.hypot(nx-o.x,ny-o.y);
   return after<target.radius+o.radius&&after<before-.001;
  }))break;
  x=nx;y=ny;remaining-=d;
 }
 return {x,y};
}
