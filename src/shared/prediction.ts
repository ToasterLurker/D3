import { ARENA } from './arena.ts';
import type { ArenaGeometry } from './arena.ts';
import { FIXED_DT, isInputFrame } from './protocol.ts';
import type { InputFrame } from './protocol.ts';
import { stepPlayer } from './simulation.ts';
import type { PlayerState } from './simulation.ts';

export const MAX_INPUT_BATCH=8;
export const INPUT_SEND_MS=50;
const MAX_CREDIT=8;
const INITIAL_CREDIT=4;
export interface TickBudget { at:number; credit:number }
export function initialBudget(now:number):TickBudget{return {at:now,credit:INITIAL_CREDIT};}

/** Authoritative 60Hz tick allowance, replenished only by the server clock. */
export function applyInputBatch(position:PlayerState,frames:readonly InputFrame[],budget:TickBudget,now:number,onTick?:(next:PlayerState,frame:InputFrame,previous:PlayerState)=>void,arena:ArenaGeometry=ARENA){
  const elapsed=Math.max(0,now-budget.at);
  let credit=Math.min(MAX_CREDIT,budget.credit+elapsed/1000/FIXED_DT);
  let state=position,applied=0;
  for(const frame of frames){
    if(credit+1e-8<1)break;
    const previous=state;state=stepPlayer(state,frame,FIXED_DT,arena);onTick?.(state,frame,previous);credit=Math.max(0,credit-1);applied++;
  }
  return {state,applied,budget:{at:Math.max(now,budget.at),credit}};
}
export function isInputBatch(value:unknown,lastSequence:number):value is InputFrame[]{
  if(!Array.isArray(value)||value.length===0||value.length>MAX_INPUT_BATCH)return false;
  let previous=lastSequence;
  for(const frame of value){
    if(!isInputFrame(frame)||frame.sequence<=previous)return false;
    previous=frame.sequence;
  }
  return true;
}

/** Every locally simulated, unacknowledged movement tick is replayed in order. */
export class PredictionHistory {
  private pending:InputFrame[]=[];
  private acknowledged=-1;
  record(frame:InputFrame){
    this.pending.push(frame);
    // Limit memory during extreme connection stalls; older server acks may briefly correct.
    if(this.pending.length>180)this.pending.shift();
  }
  reconcile(authoritative:PlayerState,sequence:number,arena:ArenaGeometry=ARENA):PlayerState|null{
    if(sequence<=this.acknowledged)return null;
    this.acknowledged=sequence;
    this.pending=this.pending.filter(f=>f.sequence>sequence);
    return this.pending.reduce((state,frame)=>stepPlayer(state,frame,FIXED_DT,arena),{...authoritative});
  }
  clear(){this.pending=[];this.acknowledged=-1;}
}
/** Flush immediately for a start/stop or material direction change; ordinary motion is batched. */
export function directionChanged(before:InputFrame|null,after:InputFrame){
  const oldMoving=!!before&&Math.hypot(before.moveX,before.moveY)>0.01;
  const moving=Math.hypot(after.moveX,after.moveY)>0.01;
  return oldMoving!==moving||(moving&&!!before&&Math.hypot(before.moveX-after.moveX,before.moveY-after.moveY)>0.3);
}
