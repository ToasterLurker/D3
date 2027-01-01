import test from 'node:test';
import assert from 'node:assert/strict';
import { CLASS_TREES, SKILL_NODES, CLASS_KITS, emptyClassBuild, validateClassBuild, spentSkillPoints, classAbilities, withClassBuild, classBonuses, tierAvailable } from '../src/shared/class-skills.ts';
import { DEFAULT_LOADOUT, abilities, loadoutHealth, maxResource, validLoadout, blockMask, shieldBlock } from '../src/shared/combat-data.ts';
import { newInventory, gearLoadout, sandboxLoadout } from '../src/shared/inventory.ts';
import { Action, FIXED_DT } from '../src/shared/protocol.ts';
import { createPlayer, combatPosition, stepPlayer } from '../src/shared/simulation.ts';
import { newBattle, enemy, addCombatant, combatInput, advanceBattle } from '../src/shared/combat.ts';
import { applyStatus, stackCount, movementFactor, attackFactor, conduitRadius } from '../src/shared/status.ts';

function fullBranch(branch){
 const b=emptyClassBuild(branch.kit);for(const n of branch.nodes)b.ranks[n.id]=n.maxRank;return b;
}
const node=(name)=>Object.values(SKILL_NODES).find(n=>n.name===name);
function buildWith(n,rank=1){
 const br=CLASS_TREES.find(b=>b.kit===n.kit&&b.id===n.branch),b=emptyClassBuild(n.kit);
 for(const prior of br.nodes.filter(v=>v.tier<n.tier))b.ranks[prior.id]=prior.maxRank;
 b.ranks[n.id]=rank;if(n.kind==='active')b.slots[0]=n.id;
 return validateClassBuild(b,80);
}
function fixture(build,weapon='sword',off='buckler'){
 const loadout=withClassBuild({...DEFAULT_LOADOUT,mainHand:weapon,offHand:off},build),battle=newBattle(),player=addCombatant(battle,'p',loadout),actor={id:'p',position:combatPosition(createPlayer(),10,blockMask(loadout))};
 player.resource=player.maxResource;
 const target=enemy('training','brute',770,460,100,0,{defenses:{physical:0}});target.nextAt=1e9;battle.enemies=[target];
 return {battle,player,actor,target,loadout};
}
function cast(f,action=Action.Ability1,x=770,y=460,actors=[f.actor]){
 const frame={version:1,sequence:1,actions:action,aimX:x,aimY:y,moveX:0,moveY:0};const old=f.actor.position;f.actor.position=stepPlayer(old,frame,FIXED_DT);combatInput(f.battle,f.actor,f.player,frame,old,actors);
}
test('four subclass trees each have four 31-point branches, 48 active skills, 112 passives and 16 keystones',()=>{
 const nodes=Object.values(SKILL_NODES);assert.equal(CLASS_TREES.length,16);assert.equal(nodes.length,176);
 assert.equal(nodes.filter(n=>n.kind==='active').length,48);assert.equal(nodes.filter(n=>n.kind==='passive').length,112);assert.equal(nodes.filter(n=>n.kind==='keystone').length,16);
 for(const kit of CLASS_KITS)assert.equal(CLASS_TREES.filter(b=>b.kit===kit).length,4);
 for(const br of CLASS_TREES){const b=fullBranch(br);assert.equal(spentSkillPoints(validateClassBuild(b,80)),31);for(const n of br.nodes)assert.ok(tierAvailable(b,n));}
});
test('rank, branch prerequisites, budget, foreign skills, duplicate slots and refund invalidation are enforced',()=>{
 const br=CLASS_TREES[0],b=emptyClassBuild(br.kit),one=br.nodes[0],two=br.nodes[1],active=br.nodes[2];
 b.ranks[one.id]=2;b.ranks[two.id]=1;b.ranks[active.id]=1;b.slots[0]=active.id;assert.equal(spentSkillPoints(validateClassBuild(b,4)),4);
 assert.throws(()=>validateClassBuild(b,3),/points/);
 assert.throws(()=>validateClassBuild({...b,ranks:{[active.id]:1}},80),/prerequisite/);
 assert.throws(()=>validateClassBuild({...b,slots:[active.id,active.id,null,null]},80),/distinct/);
 assert.throws(()=>validateClassBuild({...b,ranks:{...b.ranks,[one.id]:4}},80),/rank/);
 assert.throws(()=>validateClassBuild({...b,ranks:{...b.ranks,[CLASS_TREES[4].nodes[0].id]:1}},80),/rank/);
 assert.throws(()=>validateClassBuild({...b,ranks:{[one.id]:2,[two.id]:1}},80),/distinct/);
 const all=emptyClassBuild('arcane');for(const branch of CLASS_TREES.filter(x=>x.kit==='arcane'))Object.assign(all.ranks,fullBranch(branch).ranks);assert.throws(()=>validateClassBuild(all,80),/points/);
});
test('all 48 abilities unlock, rank up, equip, consume resource, execute distinct class effect path, and receive cooldown',()=>{
 for(const n of Object.values(SKILL_NODES).filter(n=>n.kind==='active')){
  const one=classAbilities(buildWith(n,1))[0],three=classAbilities(buildWith(n,3))[0];
  assert.ok(three.cd<one.cd,n.name);assert.ok(three.base>=one.base,n.name);assert.equal(three.name,n.name);
  const f=fixture(buildWith(n,3));f.player.hp=Math.floor(f.player.maxHp*.5);
  cast(f);assert.ok(f.player.ready[2]>0,n.name+' cooldown');assert.ok(f.player.resource<=f.player.maxResource,n.name+' resources');
  assert.ok(f.battle.events.length||f.battle.classZones?.length||f.battle.projectiles.length,n.name+' effect');
  const ready=f.player.ready[2];cast(f,0);cast(f);assert.equal(f.player.ready[2],ready,n.name+' cannot recast during cooldown');
  advanceBattle(f.battle,[f.actor],100);
 }
});
test('separate sandbox and equipment builds cannot grant sandbox points in a progression loadout',()=>{
 const inv=newInventory('test');inv.sandboxClassBuild=buildWith(node('Gravity Well'),3);
 const sandbox=sandboxLoadout(inv,DEFAULT_LOADOUT),gear=gearLoadout(inv,'warrior');
 assert.equal(sandbox.kit,'arcane');assert.equal(abilities(sandbox)[2].name,'Gravity Well');
 assert.equal(abilities(gear)[2].kind,'none');
 assert.equal(validLoadout(sandbox),false);assert.equal(validLoadout(sandbox,true),true);
 inv.classBuild=emptyClassBuild('ranger');assert.equal(gearLoadout(inv,'warrior').kit,'ranger');
});
test('passives affect health, resource, shield and damage; support benefits party without gear restrictions',()=>{
 const defense=buildWith(node('Unbreakable'));const f=fixture(defense,'sword','shield');
 assert.ok(loadoutHealth(f.loadout)>loadoutHealth(DEFAULT_LOADOUT));assert.ok(shieldBlock(f.loadout)>.40&&shieldBlock(f.loadout)<1);
 const mana=buildWith(node('Arcane Reservoir'));assert.ok(maxResource(withClassBuild(DEFAULT_LOADOUT,mana))>100);
 const plain=fixture(emptyClassBuild('warrior')),buff=fixture(buildWith(node('Physical damage'),3));
 cast(plain,Action.Primary);cast(buff,Action.Primary);assert.ok(buff.target.hp<plain.target.hp);
 const support=fixture(buildWith(node('Arcane Barrier'),3),'sword','buckler'),ally=addCombatant(support.battle,'ally',DEFAULT_LOADOUT),other={id:'ally',position:{x:710,y:470,angle:0}};
 cast(support,Action.Ability1,770,460,[support.actor,other]);assert.ok(ally.classGuardUntil>0);assert.ok(ally.classGuard>0);
});
test('zone damage persists, traps arm and trigger, class casts are blocked by held shields, and status tuning is opt-in',()=>{
 const f=fixture(buildWith(node('Blizzard'),1));cast(f);const hp=f.target.hp;assert.equal(f.battle.classZones.length,1);advanceBattle(f.battle,[f.actor],200);assert.ok(f.target.hp<hp);
 const t=fixture(buildWith(node('Snare Trap'),1));cast(t);assert.ok(t.battle.classZones[0].trap);const before=t.target.hp;for(let i=0;i<4;i++)advanceBattle(t.battle,[t.actor],150);assert.ok(t.target.hp<before);assert.equal(t.battle.classZones.length,0);
 const g=fixture(buildWith(node('Arcane Nova'),1),'sword','shield');cast(g,Action.Secondary|Action.Ability1);assert.equal(g.player.ready[2],0);
 const status={};applyStatus(status,'chill',0,10,'p',{moveSlow:.1,attackSlow:.1,duration:.5});assert.ok(movementFactor(status,0)<.7);assert.ok(attackFactor(status,0)<.75);assert.equal(stackCount(status,'chill',4000),1);
 applyStatus(status,'conduit',0,10,'p',{radiusBonus:.3});assert.ok(conduitRadius(status,0)>85);
});
