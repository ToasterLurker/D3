import test from 'node:test';
import assert from 'node:assert/strict';
import { hubPools,poolRatio,RESOURCE_COLORS } from '../src/client/resource-hud.ts';
import { DEFAULT_LOADOUT,maxHealth,maxResource,KITS } from '../src/shared/combat-data.ts';
import { newInventory,gearLoadout } from '../src/shared/inventory.ts';
test('pool fill clamps invalid and out-of-range values',()=>{
 assert.equal(poolRatio(50,100),50);assert.equal(poolRatio(-2,100),0);assert.equal(poolRatio(200,100),100);assert.equal(poolRatio(0,0),0);assert.equal(poolRatio(NaN,100),0);
});
test('hub pools use the selected equipment or sandbox loadout and combat starting resource rules',()=>{
 for(const kit of KITS){
  const l={...DEFAULT_LOADOUT,kit,stats:{str:14,dex:25,int:31}},p=hubPools(l);
  assert.equal(p.hp,maxHealth(l.stats));assert.equal(p.maxHp,p.hp);assert.equal(p.maxResource,maxResource(l));assert.equal(p.resource,kit==='warrior'?0:p.maxResource);
  const gear=gearLoadout(newInventory('hud'),kit);assert.equal(hubPools(gear).maxHp,maxHealth(gear.stats));
  assert.ok(RESOURCE_COLORS[kit].light);
 }
 assert.equal(new Set(KITS.map(k=>RESOURCE_COLORS[k].light)).size,KITS.length);
});
