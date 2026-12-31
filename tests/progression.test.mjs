import test from 'node:test';
import assert from 'node:assert/strict';
import { newProgression, progressionOf, xpToNext, gainXP, attributePoints, abilityPoints, availablePoints, allocatePoints, enemyXP } from '../src/shared/progression.ts';
import { newInventory, gearLoadout, shopOffers } from '../src/shared/inventory.ts';
import { collectLoot,newLootState } from '../src/shared/loot.ts';
import { newBattle,enemy } from '../src/shared/combat.ts';
import { createPlayer } from '../src/shared/simulation.ts';
test('level thresholds increase, first level-up awards both levels and cap is exact',()=>{
 let p=newProgression();assert.equal(attributePoints(p.level),0);assert.equal(abilityPoints(p.level),0);
 p=gainXP(p,xpToNext(1)+7);assert.equal(p.level,2);assert.equal(p.xp,7);assert.equal(availablePoints(p),10);assert.equal(abilityPoints(p.level),2);
 let required=0;for(let l=1;l<80;l++){required+=xpToNext(l);if(l>1)assert.ok(xpToNext(l)>xpToNext(l-1));}
 const cap=gainXP(newProgression(),required+1000);assert.equal(cap.level,80);assert.equal(cap.xp,0);assert.equal(attributePoints(80),400);assert.equal(abilityPoints(80),80);assert.deepEqual(gainXP(cap,100),cap);
 assert.throws(()=>gainXP(p,-1));assert.throws(()=>gainXP(p,1.5));
});
test('allocation is server-verifiable and free refund cannot create points',()=>{
 const p=gainXP(newProgression(),100);
 for(const v of [{str:11,dex:0,int:0},{str:-1,dex:0,int:0},{str:2.5,dex:0,int:0},{str:'2',dex:0,int:0},null,{}])assert.throws(()=>allocatePoints(p,v));
 const a=allocatePoints(p,{str:3,dex:2,int:5});assert.equal(availablePoints(a),0);assert.equal(availablePoints(p),10);
 assert.equal(availablePoints(allocatePoints(a,{str:0,dex:0,int:0})),10);
 const inv=newInventory('owner');inv.progression=a;assert.deepEqual(gearLoadout(inv,'warrior').stats,{str:13,dex:12,int:15});
 delete inv.progression;assert.deepEqual(progressionOf(inv),newProgression());assert.deepEqual(gearLoadout(inv,'warrior').stats,{str:10,dex:10,int:10});
});
test('XP rewards grow by tier, party and difficulty without client authority',()=>{
 assert.equal(enemyXP(1,false,false,1),8);assert.equal(enemyXP(1,true,false,1),24);assert.equal(enemyXP(1,false,true,1),70);
 assert.equal(enemyXP(1,false,true,4),91);assert.ok(enemyXP(5,false,false,1)>enemyXP(1,false,false,1));
});
test('XP and level-capped drops share personal eligibility and kill checkpoint',()=>{
 const b=newBattle();b.loot=newLootState();b.loot.levels={a:2,b:5};b.enemies=[enemy('boss','boss',500,500,1),enemy('enemy','swarmer',500,500,1),enemy('summon','swarmer',500,500,1,0,{parentId:'enemy'})];b.enemies.forEach(e=>e.hp=0);b.complete=true;
 const actors=[{id:'a',position:{...createPlayer(),x:500,y:500}},{id:'b',position:{...createPlayer(),x:5000,y:5000}}];
 const r=collectLoot(b,'room',actors);assert.equal(r.xp.a,85);assert.equal(r.xp.b,77);
 for(const d of r.state.drops){if(d.item.kind!=='gem')assert.equal(d.item.level,d.owner==='a'?2:5);}
 b.loot=r.state;assert.equal(collectLoot(b,'room',actors),null);b.loot=undefined;assert.equal(collectLoot(b,'room',actors),null);
});
test('new shop inventories begin at level one; existing offers remain stable until refresh',()=>{
 const inv=newInventory('owner');assert.ok(shopOffers('owner',inv,5).every(o=>o.item.kind==='gem'||o.item.level===1));
 inv.shopLevel=5;assert.ok(shopOffers('owner',inv,1).every(o=>o.item.kind==='gem'||o.item.level===5));
});
