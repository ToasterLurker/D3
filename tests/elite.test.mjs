import test from 'node:test';
import assert from 'node:assert/strict';
import { ELITE_MODIFIERS, ELITE_RULES } from '../src/shared/elite-data.ts';
import { newBattle, enemy, combatView, addCombatant, combatInput, advanceBattle, BASE_ENEMIES } from '../src/shared/combat.ts';
import { createPlayer, combatPosition, stepPlayer, canOccupy } from '../src/shared/simulation.ts';
import { DEFAULT_LOADOUT, blockMask } from '../src/shared/combat-data.ts';
import { stackCount } from '../src/shared/status.ts';
import { Action, FIXED_DT } from '../src/shared/protocol.ts';
function setup(modifier,l={}){
 const loadout={...DEFAULT_LOADOUT,stats:{str:10,dex:0,int:10},...l};
 const b=newBattle(),p=addCombatant(b,'p',loadout),a={id:'p',position:combatPosition(createPlayer(),loadout.stats.dex,blockMask(loadout))};
 const e=enemy('elite','swarmer',740,460,1,0,{modifier});e.hp=e.maxHp=500;e.nextAt=999999;e.eliteNextAt=0;b.enemies=[e];return {b,p,a,e};
}
function tick(b,a,ms){while(ms>0){let d=Math.min(25,ms);advanceBattle(b,[a],d);ms-=d;}}
function act(b,a,p,actions){
 const f={version:1,sequence:1,moveX:0,moveY:0,aimX:900,aimY:460,actions},old=a.position;a.position=stepPlayer(old,f,FIXED_DT);combatInput(b,a,p,f,old);
}
test('all eight elites exist in the sandbox and any base or hybrid can equip one',()=>{
 assert.deepEqual(new Set(newBattle().enemies.map(e=>e.modifier).filter(Boolean)),new Set(ELITE_MODIFIERS));
 for(const kind of BASE_ENEMIES)for(const modifier of ELITE_MODIFIERS){
  const e=enemy('e',kind,700,400,1,0,{modifier,tier:2,element:'fire'});assert.equal(e.modifier,modifier);assert.equal(e.elite,true);
 }
 assert.throws(()=>enemy('e','boss',700,400,1,0,{modifier:'shielded'}));
 assert.throws(()=>enemy('e','swarmer',700,400,1,0,{modifier:'bad'}));
});
test('shielded has a temporary barrier, expiration restores full damage',()=>{
 const {b,p,a,e}=setup('shielded');tick(b,a,25);
 assert.equal(e.barrierUntil,b.time+ELITE_RULES.shielded.duration);
 const hp=e.hp;act(b,a,p,Action.Primary);assert.equal(hp-e.hp,8);
 tick(b,a,ELITE_RULES.shielded.duration);e.x=740;e.y=460;const before=e.hp;act(b,a,p,Action.Primary);assert.equal(before-e.hp,23);
});
test('vampiric heals from actual landed damage, not a dodged attack',()=>{
 const {b,p,a,e}=setup('vampiric');e.hp=100;
 const strike=()=>{e.attack={shape:'circle',x:700,y:460,angle:0,range:80,width:0,start:b.time,growEnd:b.time,hitAt:b.time+25,damage:20,healing:false,parryable:false,element:'physical'};tick(b,a,25);};
 strike();assert.equal(e.hp,108);p.dodgeUntil=b.time+200;strike();assert.equal(e.hp,108);
});
test('volatile death produces a delayed visible unparryable hazard even after enemy disappears',()=>{
 const {b,p,a,e}=setup('volatile');e.hp=1;act(b,a,p,Action.Primary);
 assert.equal(e.hp,0);assert.equal(combatView(b,'room',new Set(['p'])).hazards.length,1);assert.equal(b.hazards[0].parryable,false);
 const hp=p.hp;tick(b,a,ELITE_RULES.volatile.delay-25);assert.equal(p.hp,hp);assert.equal(b.bossSpawned,false);
 tick(b,a,25);assert.equal(p.hp,hp-14);assert.equal(b.hazards.length,0);assert.equal(b.bossSpawned,true);
});
test('summoner spawns capped non-elite minions and they disappear when parent dies',()=>{
 const {b,p,a,e}=setup('summoner');
 for(let i=0;i<4;i++){e.eliteNextAt=b.time;tick(b,a,25);}
 const children=b.enemies.filter(o=>o.parentId===e.id);assert.equal(children.length,4);assert.ok(children.every(o=>o.kind==='swarmer'&&!o.modifier&&canOccupy(o.x,o.y,o.radius)));
 e.hp=1;act(b,a,p,Action.Primary);assert.equal(e.hp,0);assert.ok(children.every(o=>o.hp===0));
});
test('mending spawns a healing minion which heals its parent and is capped',()=>{
 const {b,p,a,e}=setup('mending');e.hp=100;tick(b,a,25);
 let child=b.enemies.find(o=>o.parentId===e.id);assert.equal(child.kind,'support');child.nextAt=b.time;
 tick(b,a,25);assert.ok(child.attack?.healing);
 tick(b,a,1100);assert.ok(e.hp>100);
 for(let i=0;i<3;i++){e.eliteNextAt=b.time;tick(b,a,25);}
 assert.equal(b.enemies.filter(o=>o.parentId===e.id&&o.hp>0).length,2);
});
test('phasewalker telegraphs and then teleports to a valid, non-overlapping spot',()=>{
 const {b,p,a,e}=setup('phasewalker');e.x=1000;tick(b,a,25);assert.ok(e.phase);assert.equal(e.x,1000);
 const phase=e.phase;tick(b,a,ELITE_RULES.phasewalker.windup-25);assert.equal(e.x,1000);
 tick(b,a,25);assert.equal(e.phase,undefined);assert.ok(canOccupy(e.x,e.y,e.radius));assert.ok(Math.hypot(e.x-a.position.x,e.y-a.position.y)>30);assert.ok(Math.hypot(e.x-phase.x,e.y-phase.y)<50);assert.ok(b.events.some(v=>v.kind==='teleport'));
});
test('frostbound pulse is a telegraphed status only; shield does not stop it, frost immunity does',()=>{
 for(const immune of [false,true]){
  const {b,p,a,e}=setup('frostbound',{offHand:'shield',defenses:{frost:immune?50:0}});act(b,a,p,Action.Secondary);tick(b,a,25);
  assert.equal(e.attack.statusOnly,'frost');assert.equal(e.attack.parryable,false);
  const hp=p.hp;tick(b,a,ELITE_RULES.frostbound.windup);assert.equal(p.hp,hp);assert.equal(stackCount(p.statuses,'chill',b.time),immune?0:1);
 }
});
test('frenzied ramps attack cadence to its cap without shortening parry window',()=>{
 const {b,p,a,e}=setup('frenzied');tick(b,a,25);assert.equal(e.frenzy,1);
 for(let i=0;i<10;i++){e.eliteNextAt=b.time;tick(b,a,25);}
 assert.equal(e.frenzy,ELITE_RULES.frenzied.cap);e.nextAt=b.time;e.x=740;e.y=460;tick(b,a,25);
 assert.ok(e.attack);assert.ok(e.attack.growEnd-e.attack.start<200);assert.equal(e.attack.hitAt-e.attack.growEnd,495);
});
