import test from 'node:test';
import assert from 'node:assert/strict';
import { newRiftBattle, addCombatant, advanceBattle, combatInput, checkRiftClock, canUseRiftPortal, scaleRiftParty, enemyStats, enemy } from '../src/shared/combat.ts';
import { generateRift, riftGeometry } from '../src/shared/rift.ts';
import { RIFT_BALANCE, initialUnlocks, unlockNext, canOpenRift, validRiftOptions } from '../src/shared/rift-run.ts';
import { canOccupy, combatPosition, createPlayer, stepPlayer } from '../src/shared/simulation.ts';
import { DEFAULT_LOADOUT } from '../src/shared/combat-data.ts';
import { Action, FIXED_DT } from '../src/shared/protocol.ts';
const desc=(seed,environment='crypt')=>({version:2,seed,environment});
function setup(options={mode:'standard',tier:1},environment='crypt'){
 const b=newRiftBattle(desc(42,environment),1,options,1000),map=generateRift(b.rift);
 const p=addCombatant(b,'p',DEFAULT_LOADOUT),a={id:'p',position:combatPosition(createPlayer(map),10)};
 return {b,p,a,map};
}
test('versioned environments vary geometry without altering legacy crypts; pack traits and counts vary independently',()=>{
 const shapes=new Set(),mods=new Set(),elements=new Set(),rosters=new Set();
 for(let seed=0;seed<80;seed++){
  const crypt=desc(seed),ruins=desc(seed,'ruins');
  const c=generateRift(crypt),r=generateRift(ruins);
  assert.deepEqual(c,generateRift({version:1,seed}));
  assert.ok(r.obstacles.length<c.obstacles.length);
  assert.notDeepEqual(riftGeometry(crypt),riftGeometry(ruins));
  const b=newRiftBattle(crypt),other=newRiftBattle(ruins);
  assert.deepEqual(b.enemies,other.enemies); // same independent pack RNG
  rosters.add(JSON.stringify(b.enemies.map(e=>[e.kind,e.inner,e.modifier,e.element])));
  for(const e of b.enemies){
   shapes.add(e.kind);if(e.modifier)mods.add(e.modifier);if(e.element)elements.add(e.element);
   assert.notEqual(e.kind,e.inner);assert.ok(canOccupy(e.x,e.y,e.radius,c));assert.ok(canOccupy(e.x,e.y,e.radius,r));
  }
 }
 assert.equal(shapes.size,4);assert.equal(mods.size,8);assert.equal(elements.size,5);assert.ok(rosters.size>70);
});
test('progress counts original enemies only; boss spawns at threshold and victory leaves optional enemies',()=>{
 const {b,p,a,map}=setup();
 const n=b.run.target;assert.ok(n<b.run.total);
 // Kill a summon first: it cannot advance rift progress.
 b.enemies.push({...enemy('summoned','swarmer',map.spawn.x+80,map.spawn.y,1,0,{parentId:b.enemies[0].id}),hp:0});
 for(let i=0;i<n-1;i++)b.enemies[i].hp=0;
 advanceBattle(b,[a],25);assert.equal(b.run.killed,n-1);assert.equal(b.bossSpawned,false);
 b.enemies[n-1].hp=0;advanceBattle(b,[a],25);assert.equal(b.run.killed,n);assert.equal(b.bossSpawned,true);
 assert.equal(b.enemies.filter(e=>e.kind==='boss').length,1);
 const boss=b.enemies.find(e=>e.kind==='boss');assert.equal(boss.bossStyle,'warden');
 assert.equal(b.complete,false);assert.ok(b.enemies.some(e=>e.kind!=='boss'&&e.hp>0));
 boss.hp=0;advanceBattle(b,[a],25);assert.ok(b.complete);assert.deepEqual(b.run.eligible,['p']);
 assert.ok(b.enemies.some(e=>e.kind!=='boss'&&e.hp>0));assert.equal(b.projectiles.length,0);
 assert.ok(!canUseRiftPortal(b,a.position));a.position.x=b.run.portal.x;a.position.y=b.run.portal.y;assert.ok(canUseRiftPortal(b,a.position));
 const hp=p.hp;advanceBattle(b,[a],200);assert.equal(p.hp,hp);
 const late=addCombatant(b,'late',DEFAULT_LOADOUT);advanceBattle(b,[a,{id:late.id,position:a.position}],25);assert.deepEqual(b.run.eligible,['p']);
});
test('ruins has a distinct boss with an unparryable targeted blast',()=>{
 const {b,a,map}=setup(undefined,'ruins');
 for(let i=0;i<b.run.target;i++)b.enemies[i].hp=0;advanceBattle(b,[a],25);
 const boss=b.enemies.find(e=>e.kind==='boss');assert.equal(boss.bossStyle,'sentinel');boss.nextAt=0;
 a.position.x=boss.x+90;a.position.y=boss.y;advanceBattle(b,[a],25);
 assert.equal(boss.attack.shape,'circle');assert.equal(boss.attack.x,a.position.x);assert.equal(boss.attack.parryable,false);
});
test('challenge timer is absolute through empty rooms, death costs time, timeout prevents clear',()=>{
 const {b,p,a,map}=setup({mode:'challenge',tier:1});
 assert.equal(b.run.deadline,1000+RIFT_BALANCE.challengeMs);
 checkRiftClock(b,2000,[a]);assert.equal(b.run.remainingMs,RIFT_BALANCE.challengeMs-1000);
 const e=b.enemies[0];e.x=a.position.x+40;e.y=a.position.y;e.engaged=true;p.hp=1;
 e.attack={shape:'circle',x:e.x,y:e.y,range:100,width:0,angle:0,start:b.time,growEnd:b.time,hitAt:b.time+25,damage:20,healing:false,parryable:false};
 advanceBattle(b,[a],25);assert.equal(p.hp,0);assert.equal(b.run.deadline,1000+RIFT_BALANCE.challengeMs-RIFT_BALANCE.deathPenaltyMs);
 checkRiftClock(b,b.run.deadline,[]);assert.ok(b.run.failed);assert.equal(b.run.remainingMs,0);assert.deepEqual(b.run.portal,map.spawn);
 for(const e of b.enemies)e.hp=0;advanceBattle(b,[a],25);assert.equal(b.complete,false);assert.equal(b.bossSpawned,false);assert.ok(p.hp>0);
 assert.ok(canUseRiftPortal(b,a.position));assert.deepEqual(b.run.eligible,[]);
});
test('standard and challenge unlock independently, cannot skip tiers, and stop at prototype ceiling',()=>{
 const u=initialUnlocks();assert.equal(canOpenRift({mode:'standard',tier:2},u),false);
 assert.ok(!validRiftOptions({mode:'standard',tier:0}));assert.ok(!validRiftOptions({mode:'bad',tier:1}));
 const v=unlockNext(u,{mode:'standard',tier:1});assert.deepEqual(v,{standard:2,challenge:1});
 assert.deepEqual(unlockNext(v,{mode:'standard',tier:1}),v);
 assert.deepEqual(unlockNext(v,{mode:'standard',tier:4}),v);
 assert.deepEqual(unlockNext(v,{mode:'challenge',tier:1}),{standard:2,challenge:2});
 assert.deepEqual(unlockNext({standard:5,challenge:1},{mode:'standard',tier:5}),{standard:5,challenge:1});
});
test('tier scales damage and HP independently of player count; changing party preserves health fraction',()=>{
 const lo=newRiftBattle(desc(18),1,{mode:'standard',tier:1}),hi=newRiftBattle(desc(18),1,{mode:'standard',tier:3});
 const e=hi.enemies[0];assert.ok(e.maxHp>lo.enemies[0].maxHp);assert.ok(enemyStats(e).damage>enemyStats(lo.enemies[0]).damage);
 e.hp=Math.round(e.maxHp*.45);const fraction=e.hp/e.maxHp;
 scaleRiftParty(hi,4);assert.equal(hi.scale,2.5);assert.ok(Math.abs(e.hp/e.maxHp-fraction)<.02);
 scaleRiftParty(hi,1);assert.equal(hi.scale,1);assert.ok(Math.abs(e.hp/e.maxHp-fraction)<.02);
});
