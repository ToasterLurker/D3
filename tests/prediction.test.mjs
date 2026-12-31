import test from 'node:test';
import assert from 'node:assert/strict';
import { PredictionHistory, applyInputBatch, initialBudget, isInputBatch, directionChanged, MAX_INPUT_BATCH } from '../src/shared/prediction.ts';
import { createPlayer, stepPlayer, canOccupy } from '../src/shared/simulation.ts';
import { FIXED_DT } from '../src/shared/protocol.ts';
const frame=(sequence,moveX,moveY=0)=>({version:1,sequence,moveX,moveY,aimX:900,aimY:460,actions:0});

test('delayed acknowledgements never undo a predicted reversal when input ticks match',()=>{
 const history=new PredictionHistory();
 let state=createPlayer(),server=createPlayer(),budget=initialBudget(0),time=0;
 // Simulate a constant 200 ms RTT: ACKs arrive 12 simulation frames later.
 const acks=[];
 for(let tick=0;tick<90;tick++){
   const f=frame(tick,tick<18?1:tick<36?-1:tick<54?0:tick<72?1:-1);
   const next=stepPlayer(state,f,FIXED_DT);history.record(f);state=next;
   time+=1000/60;
   const result=applyInputBatch(server,[f],budget,time+100);
   server=result.state;budget=result.budget;
   acks.push({after:tick+12,sequence:tick,state:server});
   for(const ack of acks.filter(a=>a.after===tick)){
     const replay=history.reconcile(ack.state,ack.sequence);
     assert.ok(Math.hypot(replay.x-state.x,replay.y-state.y)<0.00001,'no correction during movement/stop/reversal');
     state=replay;
   }
   if(tick===18||tick===72)assert.ok(state.x<(acks[tick-1].state.x),'turn immediately');
 }
});
test('unsent and in-flight input ticks are replayed, acknowledged or stale ticks are discarded',()=>{
 const history=new PredictionHistory(),start=createPlayer(),a=frame(0,1),b=frame(1,-1),c=frame(2,0,1);
 for(const f of [a,b,c])history.record(f);
 const confirmed=stepPlayer(start,a,FIXED_DT);
 assert.deepEqual(history.reconcile(confirmed,0),stepPlayer(stepPlayer(confirmed,b,FIXED_DT),c,FIXED_DT));
 assert.equal(history.reconcile(start,0),null);
 history.clear();assert.deepEqual(history.reconcile(start,0),start);
});
test('server credit rejects excessive ticks and is limited to real elapsed time',()=>{
 let budget=initialBudget(0);let state=createPlayer(),applied=0;
 for(let i=0;i<180;i++){
  const r=applyInputBatch(state,Array.from({length:MAX_INPUT_BATCH},(_,j)=>frame(i*MAX_INPUT_BATCH+j,1)),budget,i*1000/180);
  budget=r.budget;state=r.state;applied+=r.applied;
 }
 assert.ok(applied<=64,'at most one second plus initial allowance');
 assert.ok(canOccupy(state.x,state.y));
 const afterIdle=applyInputBatch(createPlayer(),Array.from({length:8},(_,i)=>frame(i,1)),budget,1000000);
 assert.equal(afterIdle.applied,8);
});
test('batch validation rejects stale, duplicated, invalid and oversized inputs',()=>{
 assert.ok(isInputBatch([frame(1,1),frame(3,-1)],0));
 assert.equal(isInputBatch([frame(1,1),frame(1,-1)],0),false);
 assert.equal(isInputBatch([frame(0,1)],0),false);
 assert.equal(isInputBatch([frame(1,2)],0),false);
 assert.equal(isInputBatch(Array.from({length:9},(_,i)=>frame(i,1)),-1),false);
});
test('start, reversal, diagonal switch and release qualify for immediate send',()=>{
 assert.ok(directionChanged(null,frame(0,1)));
 assert.ok(directionChanged(frame(0,1),frame(1,-1)));
 assert.ok(directionChanged(frame(0,1),frame(1,1,1)));
 assert.ok(directionChanged(frame(0,1),frame(1,0)));
 assert.equal(directionChanged(frame(0,1),frame(1,1)),false);
});
