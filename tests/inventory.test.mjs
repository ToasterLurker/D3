import test from 'node:test';
import assert from 'node:assert/strict';
import { newInventory,newGem,addItem,moveItem,canPlace,equipItem,equipped,unequipItem,arrange,purchaseTab,sell,salvage,repair,applyDeathWear,socketGem,unsocketGem,combineGems,shopOffers,buy,gearLoadout,hashSeed } from '../src/shared/inventory.ts';
import { generateItem,itemAbilityDamage } from '../src/shared/items.ts';
import { abilities,abilityDamage,validLoadout,shieldBlock } from '../src/shared/combat-data.ts';
import { newBattle,makeCombatant,enemy } from '../src/shared/combat.ts';
import { collectLoot,newLootState } from '../src/shared/loot.ts';
import { createPlayer } from '../src/shared/simulation.ts';
const make=(id,subtype='scimitar',extra={})=>generateItem({id,seed:hashSeed(id),subtype,level:5,rarity:'common',...extra});
test('grid and stash validate dimensions, collisions, ownership and duplicate IDs',()=>{
 const v=newInventory('a'),a=make('a'),b=make('b');addItem(v,a);addItem(v,b);
 assert.throws(()=>addItem(v,a));assert.throws(()=>moveItem(v,'not-owned','bag'));assert.equal(canPlace(v,b,'bag',0,0),false);
 assert.throws(()=>moveItem(v,'a','bag',9,5));assert.throws(()=>moveItem(v,'a','stash',0,0,1));v.gold=1000;purchaseTab(v);assert.equal(v.gold,750);moveItem(v,'a','stash',0,0,1);assert.equal(v.items.a.location.tab,1);assert.equal(arrange(v,'stash',1),true);
});
test('two handed swap and off hand replacement have no duplicate ownership',()=>{
 const v=newInventory('a'),g=make('g','greatsword'),s=make('s','kite-shield');addItem(v,g);addItem(v,s);
 equipItem(v,'g','mainHand');assert.equal(equipped(v,'mainHand').item.id,'g');assert.equal(equipped(v,'offHand'),undefined);
 equipItem(v,'s','offHand');assert.equal(equipped(v,'mainHand'),undefined);assert.equal(equipped(v,'offHand').item.id,'s');assert.equal(v.items.g.location.zone,'bag');
 assert.equal(abilities(gearLoadout(v,'warrior'))[0].kind,'none');assert.equal(shieldBlock(gearLoadout(v,'warrior')),.4);unequipItem(v,'s');
});
test('failed exchange with full bag is atomic',()=>{
 const v=newInventory('a');const g=make('g','greatsword');addItem(v,g);for(let i=0;i<54;i++)addItem(v,newGem('gem'+i,'ruby'));
 const before=structuredClone(v);assert.throws(()=>equipItem(v,'g','mainHand'));assert.deepEqual(v,before);
});
test('repair, glass destruction, socket recovery, and duplicate gem combines',()=>{
 const v=newInventory('a');const g=make('g','longsword',{rarity:'rare',modifier:'glass'});g.sockets=[null];addItem(v,g);addItem(v,newGem('ruby','ruby'));socketGem(v,'g','ruby',0);equipItem(v,'g','mainHand');
 assert.throws(()=>repair(v,'g'));applyDeathWear(v,3);assert.equal(v.items.g.item.durability,25);applyDeathWear(v);assert.equal(v.items.g,undefined);assert.equal(v.items.ruby.location.zone,'bag');assert.equal(equipped(v,'helmet').item.durability,60);
 repair(v,equipped(v,'helmet').item.id);assert.equal(equipped(v,'helmet').item.durability,100);
 addItem(v,newGem('r2','ruby'));addItem(v,newGem('r3','ruby'));assert.throws(()=>combineGems(v,['ruby','ruby','r2'],'new'));combineGems(v,['ruby','r2','r3'],'new');assert.equal(v.items.new.item.tier,2);
});
test('merchant goods are single-purchase, resale and salvage consume ownership',()=>{
 const v=newInventory('a');v.gold=10000;const offer=shopOffers('a',v,5)[0];buy(v,'a',5,offer.id);assert.throws(()=>buy(v,'a',5,offer.id));sell(v,offer.id);assert.throws(()=>sell(v,offer.id));assert.throws(()=>buy(v,'a',5,offer.id));
 addItem(v,make('salvage'));salvage(v,'salvage');assert.ok(v.materials>0);assert.equal(v.items.salvage,undefined);
});
test('gear damage and attributes are server-derived; client gear injection rejected',()=>{
 const v=newInventory('a'),wand=make('w','wand',{element:'frost'});wand.sockets=[null];addItem(v,wand);addItem(v,newGem('s','sapphire'));socketGem(v,'w','s',0);equipItem(v,'w','mainHand');const l=gearLoadout(v,'warrior');assert.equal(l.stats.int,12);assert.equal(abilities(l)[0].element,'frost');assert.equal(abilityDamage(abilities(l)[0],l),itemAbilityDamage(wand,0,l.stats));assert.equal(validLoadout(l),false);assert.equal(validLoadout(l,true),true);
 unequipItem(v,'w');unsocketGem(v,'w',0);assert.equal(v.items.s.location.zone,'bag');
});
test('loot is deterministic, private, local, excludes summons and never pays twice',()=>{
 const b=newBattle();b.loot=newLootState();b.enemies=[enemy('e','boss',500,500,1),enemy('n','swarmer',500,500,1),enemy('minion','swarmer',500,500,1,0,{parentId:'e'})];b.enemies.forEach(e=>e.hp=0);b.complete=true;
 const actors=[{id:'near',position:{...createPlayer(),x:500,y:500}},{id:'far',position:{...createPlayer(),x:5000,y:5000}}];
 const result=collectLoot(b,'rift-test',actors);assert.deepEqual(result,collectLoot(b,'rift-test',actors));assert.equal(result.gold.near,55);assert.equal(result.gold.far,50);assert.ok(result.state.drops.filter(d=>d.owner==='near').length>=3);assert.ok(result.state.drops.every(d=>!d.id.includes(':minion:')));assert.equal(new Set(result.state.drops.map(d=>d.id)).size,result.state.drops.length);
 b.loot=result.state;assert.equal(collectLoot(b,'rift-test',actors),null);b.loot=undefined;assert.equal(collectLoot(b,'rift-test',actors),null);
});
test('death wear is checkpointed independently of kills',()=>{const b=newBattle();b.loot=newLootState();b.players.a=makeCombatant('a',gearLoadout(newInventory('a'),'warrior'));b.players.a.deaths=2;const result=collectLoot(b,'test',[]);assert.equal(result.wear.a,2);b.loot=result.state;assert.equal(collectLoot(b,'test',[]),null);});

test('merchant always starts a cycle with melee, ranged, magic and defensive gear without replenishing bought offers',()=>{
 for(let i=0;i<200;i++){
  const owner='stock-'+i,v=newInventory(owner),offers=shopOffers(owner,v,5);assert.equal(new Set(offers.map(o=>o.id)).size,offers.length);
  for(const group of [['sword','greatsword'],['bow','crossbow'],['wand','staff'],['shield','buckler']]){
   const matching=offers.filter(o=>group.includes(o.item.kind));assert.ok(matching.length>0);
   for(const o of matching)v.bought.push(o.id);
   assert.equal(shopOffers(owner,v,5).filter(o=>group.includes(o.item.kind)).length,0);
  }
 }
});
