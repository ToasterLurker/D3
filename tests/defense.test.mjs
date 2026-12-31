import test from 'node:test';
import assert from 'node:assert/strict';
import { defenseReduction, defenseFactor, statusImmune, validDefenses } from '../src/shared/defense.ts';
import { newBattle, enemy, addCombatant, combatInput, advanceBattle } from '../src/shared/combat.ts';
import { createPlayer, combatPosition, stepPlayer } from '../src/shared/simulation.ts';
import { DEFAULT_LOADOUT, blockMask, validLoadout } from '../src/shared/combat-data.ts';
import { applyStatus, stackCount } from '../src/shared/status.ts';
import { Action, FIXED_DT } from '../src/shared/protocol.ts';
const loadout=(defenses={})=>({...DEFAULT_LOADOUT,stats:{str:10,dex:0,int:10},offHand:'shield',defenses});
function setup(l=loadout()){
 const b=newBattle(),p=addCombatant(b,'p',l),a={id:'p',position:combatPosition(createPlayer(),l.stats.dex,blockMask(l))};
 const e=enemy('e','swarmer',740,460,1);e.hp=e.maxHp=500;e.nextAt=999999;b.enemies=[e];return {b,p,a,e};
}
function tick(b,a,ms){while(ms>0){const dt=Math.min(ms,25);advanceBattle(b,[a],dt);ms-=dt;}}
function act(b,a,p,actions){
 const f={version:1,sequence:1,moveX:0,moveY:0,aimX:900,aimY:460,actions},old=a.position;a.position=stepPlayer(old,f,FIXED_DT);combatInput(b,a,p,f,old);
}
function incoming(b,a,e,element,damage=100,chance=0,status){
 e.attack={shape:'circle',x:a.position.x,y:a.position.y,angle:0,range:80,width:0,start:b.time,growEnd:b.time,hitAt:b.time+25,damage,healing:false,parryable:true,element,statusChance:chance,status};tick(b,a,25);
}
test('defense uses diminishing returns, validates ratings, and immunity is strictly above 30% for elemental types',()=>{
 assert.equal(defenseReduction({physical:100},'physical'),.5);
 assert.equal(defenseReduction({fire:300},'fire'),.75);
 assert.equal(defenseFactor({fire:100},'frost'),1);
 assert.ok(defenseFactor({fire:10000},'fire')>0);
 assert.equal(statusImmune({fire:42},'fire'),false);
 assert.equal(statusImmune({fire:43},'fire'),true);
 assert.equal(statusImmune({fire:300/7},'fire'),false);
 assert.equal(statusImmune({physical:1000},'physical'),false);
 assert.ok(validDefenses({fire:50,physical:0}));assert.ok(!validDefenses({frost:-1}));assert.ok(!validDefenses({fake:2}));assert.ok(!validLoadout({...DEFAULT_LOADOUT,defenses:{fire:Infinity}}));
});
test('armor and block multiply, with blocked event counting shield reduction only',()=>{
 const {b,p,a,e}=setup(loadout({physical:100,fire:25}));
 act(b,a,p,Action.Secondary);const hp=p.hp;
 incoming(b,a,e,'physical');assert.equal(p.hp,hp-30);assert.equal(b.events.find(e=>e.kind==='blocked').amount,20);
 const before=p.hp;incoming(b,a,e,'fire',50);assert.equal(p.hp,before-24);
});
test('element-specific immunity stops proc, not damage; physical bleed remains possible',()=>{
 for(const [type,status] of [['fire','burn'],['frost','chill'],['lightning','conduit'],['poison','poison'],['arcane','vulnerability']]){
  const {b,p,a,e}=setup(loadout({[type]:50}));const hp=p.hp;
  incoming(b,a,e,type,30,1);
  assert.equal(p.hp,hp-20);assert.equal(stackCount(p.statuses,status,b.time),0);assert.ok(b.events.some(v=>v.kind==='immune'));
 }
 const low=setup(loadout({fire:42}));incoming(low.b,low.a,low.e,'fire',20,1);assert.equal(stackCount(low.p.statuses,'burn',low.b.time),1);
 const physical=setup(loadout({physical:100}));incoming(physical.b,physical.a,physical.e,'physical',20,1);assert.equal(stackCount(physical.p.statuses,'bleed',physical.b.time),1);
});
test('resistance mitigates periodic damage, unaffected by shielding and dodge',()=>{
 const {b,p,a,e}=setup(loadout({fire:25,physical:100}));e.x=1100;e.y=700;
 p.statuses={};applyStatus(p.statuses,'burn',0,100,'e');applyStatus(p.statuses,'bleed',0,100,'e');
 act(b,a,p,Action.Secondary);p.dodgeUntil=2000;const hp=p.hp;tick(b,a,1000);assert.equal(p.hp,hp-24-10);
});
test('enemies use matching armor/resistance and elemental immunity too',()=>{
 const {b,p,a,e}=setup({...loadout(),mainHand:'wand',mainElement:'frost',mainStatusChance:1,offHand:null});
 e.defenses={frost:100,physical:100};e.x=780;
 const hp=e.hp;act(b,a,p,Action.Primary);tick(b,a,150);
 assert.equal(e.hp,hp-12);assert.equal(stackCount(e.statuses,'chill',b.time),0);assert.ok(b.events.some(v=>v.kind==='immune'&&v.target===e.id));
});
test('status immunity removes stale effects, including legacy poison',()=>{
 const {b,p,a,e}=setup(loadout({poison:50,frost:50}));e.x=1100;e.y=700;
 p.statuses={};applyStatus(p.statuses,'poison',0,100,'e');applyStatus(p.statuses,'chill',0,100,'e');p.poisonUntil=3000;p.poisonNext=25;
 const hp=p.hp;tick(b,a,1000);assert.equal(p.hp,hp);assert.equal(p.poisonUntil,0);assert.equal(a.position.moveFactor,1);
});
