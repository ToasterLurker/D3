import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTROL_RULES, pushAway } from '../src/shared/control.ts';
import { DEFAULT_LOADOUT, blockMask, validLoadout } from '../src/shared/combat-data.ts';
import { newBattle, enemy, addCombatant, combatInput, advanceBattle } from '../src/shared/combat.ts';
import { createPlayer, combatPosition, stepPlayer, canOccupy } from '../src/shared/simulation.ts';
import { ARENA } from '../src/shared/arena.ts';
import { Action, FIXED_DT } from '../src/shared/protocol.ts';
function setup(l={},kind='swarmer',traits={}){
 const loadout={...DEFAULT_LOADOUT,offHand:'buckler',stats:{str:10,dex:0,int:10},...l};
 const b=newBattle(),p=addCombatant(b,'p',loadout),a={id:'p',position:combatPosition(createPlayer(),loadout.stats.dex,blockMask(loadout))};
 const e=enemy('e',kind,740,460,1,0,traits);e.hp=e.maxHp=10000;e.nextAt=999999;b.enemies=[e];return {b,p,a,e};
}
function tick(b,a,ms){while(ms>0){const dt=Math.min(ms,25);advanceBattle(b,[a],dt);ms-=dt;}}
function act(b,a,p,actions,mx=0,my=0){
 const f={version:1,sequence:1,moveX:mx,moveY:my,aimX:900,aimY:460,actions},old=a.position;
 a.position=stepPlayer(old,f,FIXED_DT);combatInput(b,a,p,f,old);
}
function incoming(b,a,e,kind,parryable=true){
 e.attack={shape:'circle',x:a.position.x,y:a.position.y,angle:0,range:80,width:0,start:b.time,growEnd:b.time,hitAt:b.time+25,damage:10,healing:false,parryable,control:kind?{kind,chance:1}:undefined};
 tick(b,a,25);
}
test('knockback is swept against walls and bodies',()=>{
 const r=ARENA.radius;
 const wall=pushAway({x:ARENA.wall+r+10,y:460,radius:r},{x:200,y:460},[],canOccupy);
 assert.ok(wall.x>=ARENA.wall+r);assert.ok(wall.x<ARENA.wall+r+10);
 const body=pushAway({x:100,y:460,radius:10},{x:60,y:460},[{x:140,y:460,radius:10}],canOccupy);
 assert.ok(body.x<=120&&body.x>100);
 assert.equal(pushAway({x:100,y:460,radius:10},{x:60,y:460},[],canOccupy).x,175);
});
test('weapon control validation and enemies including elites respond to landed control',()=>{
 assert.ok(!validLoadout({...DEFAULT_LOADOUT,mainControl:'bad'}));
 for(const kind of ['stun','root','knockback']){
  const {b,p,a,e}=setup({mainControl:kind},'soldier',{modifier:'vampiric'});
  e.attack={shape:'circle',x:e.x,y:e.y,angle:0,range:90,width:0,start:0,growEnd:300,hitAt:800,damage:10,healing:false,parryable:true};
  const x=e.x;act(b,a,p,Action.Primary);
  assert.ok(e.hp<e.maxHp);assert.ok(b.events.some(v=>v.kind==='control'&&v.controlKind===kind));
  if(kind==='stun'){assert.equal(e.stunUntil,CONTROL_RULES.stun);assert.equal(e.attack,null);}
  if(kind==='root'){assert.equal(e.rootUntil,CONTROL_RULES.root);assert.ok(e.attack);tick(b,a,100);assert.equal(e.x,x);}
  if(kind==='knockback'){assert.equal(e.x,x+CONTROL_RULES.knockback);assert.equal(e.attack,null);}
 }
});
test('boss ignores conventional control but takes damage',()=>{
 for(const kind of ['stun','root','knockback']){
  const {b,p,a,e}=setup({mainControl:kind},'boss');const x=e.x;act(b,a,p,Action.Primary);
  assert.ok(e.hp<e.maxHp);assert.equal(e.stunUntil,0);assert.ok(!e.rootUntil);assert.equal(e.x,x);
  assert.ok(b.events.some(v=>v.kind==='immune'&&v.controlKind===kind));
 }
});
test('stun interrupts player laser, movement, dodge, attack and potion until expiry',()=>{
 const {b,p,a,e}=setup({mainHand:'staff',offHand:null},'soldier');
 act(b,a,p,Action.Secondary);assert.ok(p.channel);
 incoming(b,a,e,'stun');assert.equal(p.channel,undefined);assert.equal(a.position.stunned,true);
 const x=a.position.x,hp=p.hp,charges=a.position.dodge.charges;
 act(b,a,p,Action.Primary|Action.Dodge|Action.Potion,1);
 assert.equal(a.position.x,x);assert.equal(a.position.dodge.charges,charges);assert.equal(p.ready[0],0);assert.equal(p.hp,hp);
 tick(b,a,CONTROL_RULES.stun);assert.equal(a.position.stunned,false);
 act(b,a,p,0);act(b,a,p,Action.Primary,1);assert.ok(a.position.x>x);assert.ok(p.ready[0]>b.time);
});
test('root locks movement and dodge but not attacks; knockback moves the player',()=>{
 const {b,p,a,e}=setup();
 incoming(b,a,e,'root');const x=a.position.x,charges=a.position.dodge.charges;
 act(b,a,p,Action.Dodge|Action.Primary,1);assert.equal(a.position.x,x);assert.equal(a.position.dodge.charges,charges);assert.ok(p.ready[0]>b.time);
 tick(b,a,CONTROL_RULES.root);assert.equal(a.position.rooted,false);
 e.x=x+80;e.y=a.position.y;incoming(b,a,e,'knockback');assert.equal(a.position.x,x-CONTROL_RULES.knockback);
});
test('boss parry succeeds during stagger immunity without extending the stun',()=>{
 const {b,p,a,e}=setup({},'boss');const hp=p.hp;
 const parry=()=>{act(b,a,p,0);p.ready[1]=0;act(b,a,p,Action.Secondary);incoming(b,a,e,'stun');e.nextAt=999999;assert.equal(p.hp,hp);assert.equal(a.position.stunned,false);assert.ok(b.events.some(v=>v.kind==='parried'));};
 parry();const first=e.stunUntil;assert.equal(first-b.time,CONTROL_RULES.parryStun);
 tick(b,a,CONTROL_RULES.parryStun);parry();assert.equal(e.stunUntil,first);assert.ok(b.events.some(v=>v.kind==='immune'&&v.controlKind==='stun'));
 tick(b,a,e.staggerImmuneUntil-b.time);parry();assert.equal(e.stunUntil-b.time,CONTROL_RULES.parryStun);
});
