import test from 'node:test';
import assert from 'node:assert/strict';
import { applyStatus, tickStatuses, stackCount, conduitRadius, damageFactor, attackFactor, movementFactor } from '../src/shared/status.ts';
import { newBattle, enemy, addCombatant, combatInput, advanceBattle } from '../src/shared/combat.ts';
import { createPlayer, combatPosition, stepPlayer } from '../src/shared/simulation.ts';
import { DEFAULT_LOADOUT, blockMask, validLoadout, abilities, abilityCooldown } from '../src/shared/combat-data.ts';
import { Action, FIXED_DT } from '../src/shared/protocol.ts';
function tick(b,a,ms){while(ms>0){const dt=Math.min(ms,25);advanceBattle(b,a,dt);ms-=dt;}}
function setup(l=DEFAULT_LOADOUT){
 const b=newBattle(),p=addCombatant(b,'p',l),a={id:'p',position:combatPosition(createPlayer(),l.stats.dex,blockMask(l))};
 b.enemies=[];return {b,p,a};
}
function act(b,a,p,actions,x=900,y=460,mx=0){
 const f={version:1,sequence:1,moveX:mx,moveY:0,aimX:x,aimY:y,actions},old=a.position;a.position=stepPlayer(old,f,FIXED_DT);combatInput(b,a,p,f,old);
}
function foe(b,id,x,y,traits={}){
 const e=enemy(id,'soldier',x,y,1,0,traits);e.hp=e.maxHp=500;e.nextAt=999999;b.enemies.push(e);return e;
}
test('bleed keeps independent duration, burn uses strongest, poison capped, chill and vulnerability refresh',()=>{
 const s={};applyStatus(s,'bleed',0,20,'a');applyStatus(s,'bleed',500,40,'b');
 let hits=[];tickStatuses(s,1000,(k,st)=>hits.push(st.damage));assert.deepEqual(hits,[4]);
 tickStatuses(s,1500,(k,st)=>hits.push(st.damage));assert.deepEqual(hits,[4,8]);
 assert.equal(stackCount(s,'bleed',3999),2);assert.equal(stackCount(s,'bleed',4000),1);
 applyStatus(s,'burn',0,40,'a');applyStatus(s,'burn',100,10,'b');assert.equal(s.burn[0].damage,12);
 applyStatus(s,'burn',200,50,'b');assert.equal(s.burn[0].damage,15);assert.equal(s.burn.length,1);
 for(let i=0;i<8;i++)applyStatus(s,'poison',i,20,'p');assert.equal(s.poison.length,5);
 applyStatus(s,'chill',0,20,'p');applyStatus(s,'chill',1000,20,'p');assert.equal(stackCount(s,'chill',3000),1);
 assert.equal(movementFactor(s,3000),.7);assert.equal(attackFactor(s,3000),.75);assert.equal(movementFactor(s,4000),1);
 applyStatus(s,'vulnerability',0,20,'p');applyStatus(s,'vulnerability',1000,20,'p');assert.equal(damageFactor(s,4000),1.2);assert.equal(damageFactor(s,5000),1);
});
test('weapon chance is explicit and configurable; elemental damage alone is not a proc',()=>{
 for(const chance of [0,1]){
  const l={...DEFAULT_LOADOUT,mainHand:'wand',offHand:null,mainElement:'frost',mainStatusChance:chance};assert.ok(validLoadout(l));
  const {b,p,a}=setup(l),e=foe(b,'e',780,460);
  act(b,a,p,Action.Primary);tick(b,[a],150);assert.equal(stackCount(e.statuses,'chill',b.time),chance);
 }
 assert.ok(!validLoadout({...DEFAULT_LOADOUT,mainStatusChance:1.1}));
});
test('conduit stacks extend radius; bolts do not recurse, duplicate or apply conduit to bounced targets',()=>{
 const l={...DEFAULT_LOADOUT,mainHand:'wand',offHand:null,mainElement:'lightning',mainStatusChance:0};
 const {b,p,a}=setup(l),origin=foe(b,'origin',780,460),near=foe(b,'near',780,530),far=foe(b,'far',780,570),out=foe(b,'out',780,690);
 origin.statuses={};near.statuses={};applyStatus(origin.statuses,'conduit',0,10,'p');applyStatus(near.statuses,'conduit',0,10,'p');
 // Pre-mark the target; a non-proccing lightning hit still chains.
 assert.equal(conduitRadius(origin.statuses,0),85);
 act(b,a,p,Action.Primary);tick(b,[a],150);
 assert.ok(near.hp<500);assert.equal(far.hp,500);assert.equal(out.hp,500);assert.equal(stackCount(near.statuses,'conduit',b.time),1);
 applyStatus(origin.statuses,'conduit',b.time,10,'p');assert.equal(conduitRadius(origin.statuses,b.time),120);
 tick(b,[a],500); // restore fixed positions after AI moves
 Object.assign(origin,{x:780,y:460});Object.assign(near,{x:780,y:530});Object.assign(far,{x:780,y:570});Object.assign(out,{x:780,y:690});
 const hp=far.hp;act(b,a,p,Action.Primary);tick(b,[a],150);assert.ok(far.hp<hp);assert.equal(stackCount(far.statuses,'conduit',b.time),0);
 assert.equal(stackCount(origin.statuses,'conduit',b.time),2);
});
test('frost slows player movement and attack cadence, parrying prevents a proc, blocking does not',()=>{
 const l={...DEFAULT_LOADOUT,offHand:'shield',stats:{str:10,dex:0,int:10}};
 const {b,p,a}=setup(l),e=foe(b,'e',740,460,{element:'frost'});
 act(b,a,p,Action.Secondary);
 e.attack={shape:'circle',x:700,y:460,angle:0,range:80,width:0,start:0,growEnd:0,hitAt:25,damage:20,healing:false,parryable:true,element:'frost',statusChance:1};
 const hp=p.hp;tick(b,[a],25);assert.equal(p.hp,hp-12);assert.equal(stackCount(p.statuses,'chill',b.time),1);assert.equal(a.position.moveFactor,.7);
 const before=a.position.x;act(b,a,p,0,900,460,1);assert.ok(Math.abs(a.position.x-before-245*.7/60)<1e-6);
 act(b,a,p,Action.Primary);assert.equal(p.ready[0]-b.time,Math.round(abilityCooldown(l,abilities(l)[0],0)/.75));
 const q=setup({...l,offHand:'buckler'}),attacker=foe(q.b,'e',740,460,{element:'frost'});
 attacker.attack={shape:'circle',x:700,y:460,angle:0,range:80,width:0,start:0,growEnd:0,hitAt:25,damage:20,healing:false,parryable:true,element:'frost',statusChance:1};
 act(q.b,q.a,q.p,Action.Secondary);tick(q.b,[q.a],25);assert.equal(stackCount(q.p.statuses,'chill',q.b.time),0);assert.equal(q.p.hp,q.p.maxHp);
});
test('periodic damage bypasses dodging and shielding',()=>{
 const {b,p,a}=setup({...DEFAULT_LOADOUT,offHand:'shield'});foe(b,'e',100,100);
 p.statuses={};applyStatus(p.statuses,'burn',0,20,'enemy');p.dodgeUntil=2000;
 const hp=p.hp;act(b,a,p,Action.Secondary);tick(b,[a],1000);assert.equal(p.hp,hp-6);
});
