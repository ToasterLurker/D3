import { ARENA } from './arena.ts';
import type { Rect, ArenaGeometry } from './arena.ts';
import type { InputFrame } from './protocol.ts';
import { Action } from './protocol.ts';
import { DODGE_SPEED, DODGE_TICKS, dodgeCharges, dodgeRecharge } from './combat-data.ts';

export interface DodgeState {charges:number;max:number;recharge:number;rechargeTicks:number;ticks:number;dx:number;dy:number;pressed:boolean}
export interface PlayerState {
  x: number;
  y: number;
  angle: number;
  dodge?:DodgeState;
  downed?:boolean;
  blockMask?:number;
  blocking?:boolean;
  moveFactor?:number;
  stunned?:boolean;
  rooted?:boolean;
}
export function createPlayer(arena:ArenaGeometry=ARENA): PlayerState {
  return { ...arena.spawn, angle: 0 };
}
export function combatPosition(p:PlayerState,dex:number,blockMask=0,rechargeBonus=0):PlayerState{return {...p,downed:false,blockMask,blocking:false,moveFactor:1,stunned:false,rooted:false,dodge:{charges:dodgeCharges(dex),max:dodgeCharges(dex),recharge:0,rechargeTicks:Math.round(dodgeRecharge(dex)*Math.max(.4,1-rechargeBonus)*60/1000),ticks:0,dx:0,dy:0,pressed:false}};}
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export function circleOverlapsRect(x: number, y: number, r: number, rect: Rect): boolean {
  const cx = clamp(x, rect.x, rect.x + rect.width);
  const cy = clamp(y, rect.y, rect.y + rect.height);
  return (x - cx) ** 2 + (y - cy) ** 2 < r ** 2;
}
export function canOccupy(x: number, y: number, r = ARENA.radius as number,arena:ArenaGeometry=ARENA): boolean {
  if (x < arena.wall + r || x > arena.width - arena.wall - r ||
    y < arena.wall + r || y > arena.height - arena.wall - r) return false;
  return !arena.obstacles.some(rect => circleOverlapsRect(x, y, r, rect));
}
/** Deterministic fixed-step movement, independently reusable on a server. */
export function stepPlayer(player: PlayerState, input: InputFrame, seconds: number,arena:ArenaGeometry=ARENA): PlayerState {
  if (!Number.isFinite(seconds) || seconds <= 0) return { ...player };
  const dt = Math.min(seconds, 1 / 15);
  if(player.downed)return {...player,blocking:false};
  const axes = Math.max(1, Math.hypot(input.moveX, input.moveY));
  let vx=input.moveX/axes*ARENA.speed*(player.moveFactor??1),vy=input.moveY/axes*ARENA.speed*(player.moveFactor??1);
  const immobile=player.stunned||player.rooted;
  const blocking=!player.stunned&&!!((player.blockMask??0)&input.actions)&&!(player.dodge?.ticks);
  if(blocking){vx*=.5;vy*=.5;}
  const dodge=player.dodge?{...player.dodge}:undefined;
  if(dodge){
    if(dodge.charges<dodge.max){dodge.recharge++;if(dodge.recharge>=dodge.rechargeTicks){dodge.recharge=0;dodge.charges++;}}
    const pressed=!!(input.actions&Action.Dodge);
    if(!immobile&&!blocking&&pressed&&!dodge.pressed&&dodge.charges>0&&dodge.ticks===0){
      const d=Math.hypot(input.moveX,input.moveY),a=d>0.01?Math.atan2(input.moveY,input.moveX):Math.atan2(input.aimY-player.y,input.aimX-player.x);
      dodge.charges--;dodge.ticks=DODGE_TICKS;dodge.dx=Math.cos(a);dodge.dy=Math.sin(a);
    }
    dodge.pressed=pressed;
    if(immobile)dodge.ticks=0;
    if(dodge.ticks>0){vx=dodge.dx*DODGE_SPEED;vy=dodge.dy*DODGE_SPEED;dodge.ticks--;}
  }
  if(immobile){vx=0;vy=0;}
  const dx=vx*dt,dy=vy*dt;
  const left = arena.wall + ARENA.radius;
  const right = arena.width - left;
  const bottom = arena.height - left;
  let { x, y, angle } = player;
  // Small substeps prevent tunnelling. Axis separation allows wall sliding.
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4));
  for (let i = 0; i < n; i++) {
    const nx = clamp(x + dx / n, left, right);
    if (canOccupy(nx, y,ARENA.radius,arena)) x = nx;
    const ny = clamp(y + dy / n, left, bottom);
    if (canOccupy(x, ny,ARENA.radius,arena)) y = ny;
  }
  if (!player.stunned&&Math.hypot(input.aimX - x, input.aimY - y) > 0.001) angle = Math.atan2(input.aimY - y, input.aimX - x);
  return { ...player,x,y,angle,blocking,...(dodge?{dodge}:{}) };
}
