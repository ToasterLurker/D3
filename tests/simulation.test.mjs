import test from 'node:test';
import assert from 'node:assert/strict';
import { ARENA } from '../src/shared/arena.ts';
import { createPlayer, stepPlayer, canOccupy } from '../src/shared/simulation.ts';
import { Action, FIXED_DT, PROTOCOL_VERSION, isInputFrame } from '../src/shared/protocol.ts';
const input = (patch={}) => ({version:PROTOCOL_VERSION,sequence:0,moveX:0,moveY:0,aimX:900,aimY:460,actions:0,...patch});
const run=(player,frame,ticks)=>{for(let i=0;i<ticks;i++)player=stepPlayer(player,frame,FIXED_DT);return player;};
test('spawn is inside walkable terrain',()=>{const p=createPlayer();assert.ok(canOccupy(p.x,p.y));});
test('movement is cardinal and fixed-step',()=>{const p=run(createPlayer(),input({moveY:1}),30);assert.equal(p.x,700);assert.ok(Math.abs(p.y-(460+ARENA.speed*.5))<1e-8);});
test('diagonal movement has same speed',()=>{const p=run(createPlayer(),input({moveX:1,moveY:1}),30);assert.ok(Math.abs(Math.hypot(p.x-700,p.y-460)-ARENA.speed*.5)<1e-8);});
test('can aim independently without moving',()=>{const p=stepPlayer(createPlayer(),input({aimX:700,aimY:600}),FIXED_DT);assert.equal(p.x,700);assert.equal(p.y,460);assert.ok(Math.abs(p.angle-Math.PI/2)<1e-8);});
test('wall blocks movement; player stays walkable',()=>{const p=run({x:72,y:100,angle:0},input({moveX:-1}),300);assert.equal(p.x,ARENA.wall+ARENA.radius);assert.ok(canOccupy(p.x,p.y));});
test('obstacles block movement',()=>{const p=run({x:375,y:330,angle:0},input({moveY:-1}),100);assert.ok(p.y>=292+ARENA.radius);assert.ok(p.y<330);assert.ok(canOccupy(p.x,p.y));});
test('simulation deterministic with identical inputs',()=>{const f=input({moveX:-1,moveY:1});assert.deepEqual(run(createPlayer(),f,60),run(createPlayer(),f,60));});
test('protocol accepts valid combinations and rejects invalid frames',()=>{
assert.ok(isInputFrame(input({actions:Action.Primary|Action.Dodge})));
for(const patch of [{version:2},{moveX:2},{moveY:NaN},{aimX:Infinity},{sequence:-1},{sequence:1.2},{actions:1024},{actions:2**32},{actions:-1}])assert.equal(isInputFrame(input(patch)),false);
assert.equal(isInputFrame(null),false);assert.equal(isInputFrame({}),false);
});
