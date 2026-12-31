import test from 'node:test';
import assert from 'node:assert/strict';
import { ARENA } from '../src/shared/arena.ts';
import { generateRift, roomRift, riftGeometry, RIFT_RULES } from '../src/shared/rift.ts';
import { canOccupy, createPlayer, combatPosition, stepPlayer } from '../src/shared/simulation.ts';
import { applyInputBatch, initialBudget, PredictionHistory } from '../src/shared/prediction.ts';
import { newRiftBattle, enemy, addCombatant, advanceBattle, segmentClear, nextWaypoint, beamRange, combatInput } from '../src/shared/combat.ts';
import { DEFAULT_LOADOUT, blockMask } from '../src/shared/combat-data.ts';
import { Action, FIXED_DT } from '../src/shared/protocol.ts';

const descriptor=seed=>({version:1,seed});
test('seeded crypts are reproducible, distinct, and fully connected with boss-sized clearance',()=>{
 const layouts=new Set();
 for(let seed=0;seed<80;seed++){
  const d=descriptor(seed),map=generateRift(d);
  assert.deepEqual(map,generateRift(d));layouts.add(JSON.stringify(map.obstacles));
  assert.equal(map.chunks.length,6);assert.notEqual(map.spawnChunk,map.bossChunk);
  const seen=new Set([map.spawnChunk]),queue=[map.spawnChunk];
  for(const i of queue){
   const c=map.chunks[i];assert.ok(canOccupy(c.center.x,c.center.y,32,map));
   for(const j of c.doors){
    assert.ok(map.chunks[j].doors.includes(i));
    assert.ok(segmentClear(c.center,map.chunks[j].center,32,map),'door approach fit');
    if(!seen.has(j)){seen.add(j);queue.push(j);}
   }
  }
  assert.equal(seen.size,6);
  for(const c of map.chunks)for(const n of map.chunks){
   if(Math.abs(c.col-n.col)+Math.abs(c.row-n.row)!==1)continue;
   assert.equal(segmentClear(c.center,n.center,17,map),c.doors.includes(n.id));
  }
 }
 assert.ok(layouts.size>30);
 assert.deepEqual(roomRift('party-one'),roomRift('party-one'));
 assert.notDeepEqual(roomRift('party-one'),roomRift('party-two'));
 assert.equal(riftGeometry(),ARENA);
});
test('movement and replay share walls and leave other room geometry unchanged',()=>{
 let map,closed;
 for(let seed=0;!closed&&seed<100;seed++){
  map=generateRift(descriptor(seed));
  for(const c of map.chunks)for(const n of map.chunks)if(n.col===c.col+1&&n.row===c.row&&!c.doors.includes(n.id))closed=[c,n];
 }
 assert.ok(closed);
 const [left,right]=closed,border=right.col*RIFT_RULES.size;
 const start={x:border-RIFT_RULES.partition/2-ARENA.radius-3,y:left.center.y,angle:0};
 const frames=Array.from({length:5},(_,sequence)=>({version:1,sequence,moveX:1,moveY:0,aimX:1000,aimY:start.y,actions:0}));
 const result=applyInputBatch(start,frames,initialBudget(0),100,undefined,map);
 let predicted=start;for(const f of frames)predicted=stepPlayer(predicted,f,FIXED_DT,map);
 assert.deepEqual(result.state,predicted);assert.ok(predicted.x<=border-RIFT_RULES.partition/2-ARENA.radius);
 const history=new PredictionHistory();for(const f of frames)history.record(f);
 assert.deepEqual(history.reconcile(start,-0,map),frames.slice(1).reduce((s,f)=>stepPlayer(s,f,FIXED_DT,map),start));
 assert.ok(!segmentClear(left.center,right.center,2,map));
 assert.ok(beamRange(start.x,start.y,0,500,map)<25);
 assert.ok(canOccupy(start.x,start.y,ARENA.radius,map));
 assert.deepEqual(createPlayer(),{...ARENA.spawn,angle:0});
});
test('rift enemy placement avoids walls, spawn and boss room; encounter and checkpoint use rift terrain',()=>{
 for(let seed=0;seed<25;seed++){
  const d=descriptor(seed),map=generateRift(d),b=newRiftBattle(d,2);
  assert.deepEqual(b,newRiftBattle(d,2));
  assert.ok(b.enemies.length>=8&&b.enemies.length<=16);
  for(const e of b.enemies){
   assert.ok(canOccupy(e.x,e.y,e.radius,map));
   const chunk=Math.floor(e.y/RIFT_RULES.size)*RIFT_RULES.cols+Math.floor(e.x/RIFT_RULES.size);
   assert.notEqual(chunk,map.spawnChunk);assert.notEqual(chunk,map.bossChunk);
  }
  const p=addCombatant(b,'p',DEFAULT_LOADOUT),a={id:'p',position:combatPosition(createPlayer(map),10,blockMask(DEFAULT_LOADOUT))};
  const hp=p.hp;
  for(let i=0;i<10;i++)advanceBattle(b,[a],100);
  assert.equal(p.hp,hp);
  for(const e of b.enemies)e.hp=0;
  advanceBattle(b,[a],25);
  const boss=b.enemies.at(-1);assert.equal(boss.kind,'boss');
  assert.equal(Math.floor(boss.y/RIFT_RULES.size)*RIFT_RULES.cols+Math.floor(boss.x/RIFT_RULES.size),map.bossChunk);
  assert.ok(canOccupy(boss.x,boss.y,boss.radius,map));
  boss.hp=0;p.hp=0;p.deadAt=b.time-5000;a.position.x=boss.x;a.position.y=boss.y;a.position.downed=true;
  advanceBattle(b,[a],25);
  assert.ok(b.complete);assert.equal(a.position.x,map.spawn.x);assert.equal(a.position.y,map.spawn.y);
 }
});
test('navigation routes between disconnected adjacent chunks through connected doorways',()=>{
 let map,pair;
 for(let seed=0;!pair&&seed<100;seed++){
  map=generateRift(descriptor(seed));
  for(const c of map.chunks)for(const n of map.chunks)if(n.col===c.col+1&&n.row===c.row&&!c.doors.includes(n.id))pair=[c,n];
 }
 assert.ok(pair);
 let pos=pair[0].center;const target=pair[1].center;
 for(let i=0;i<600;i++){
  if(segmentClear(pos,target,32,map)){pos=target;break;}
  const next=nextWaypoint(pos,target,32,map);
  assert.ok(segmentClear(pos,next,32,map));
  if(Math.hypot(pos.x-next.x,pos.y-next.y)<.01)break;
  const dist=Math.hypot(next.x-pos.x,next.y-pos.y),step=Math.min(8,dist);pos={x:pos.x+(next.x-pos.x)*step/dist,y:pos.y+(next.y-pos.y)*step/dist};
 }
 assert.deepEqual(pos,target);
});
test('procedural partitions block player melee, projectiles, and enemy blast damage',()=>{
 const d=descriptor(0),map=generateRift(d),b=newRiftBattle(d);
 // A door partition is solid off the corridor center, whether the door is open or closed.
 const x=RIFT_RULES.size,y=110;
 const p=addCombatant(b,'p',{...DEFAULT_LOADOUT,stats:{str:10,dex:0,int:10}}),a={id:'p',position:combatPosition({x:x-32,y,angle:0},0)};
 const e=enemy('test','swarmer',x+35,y,1);e.hp=e.maxHp=500;e.nextAt=999999;b.enemies=[e];
 assert.ok(canOccupy(a.position.x,y,ARENA.radius,map));assert.ok(canOccupy(e.x,y,e.radius,map));assert.ok(!segmentClear(a.position,e,2,map));
 const f={version:1,sequence:1,moveX:0,moveY:0,aimX:e.x,aimY:y,actions:Action.Primary};
 const old=a.position;a.position=stepPlayer(old,f,FIXED_DT,map);combatInput(b,a,p,f,old);
 assert.equal(e.hp,500);
 e.engaged=true;e.attack={shape:'circle',x:e.x,y:e.y,range:150,width:0,angle:0,start:0,growEnd:0,hitAt:25,damage:50,healing:false,parryable:false};
 const hp=p.hp;advanceBattle(b,[a],25);assert.equal(p.hp,hp);
 // Manually put a projectile on a collision course with the partition.
 b.projectiles.push({id:999,x:x-26,y,angle:0,speed:600,remaining:200,damage:50,element:'physical',owner:'p',radius:4,slow:false,poison:false});
 advanceBattle(b,[a],100);assert.equal(b.projectiles.length,0);assert.equal(e.hp,500);
});
