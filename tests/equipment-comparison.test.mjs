import test from 'node:test';
import assert from 'node:assert/strict';
import { compareEquipment } from '../src/shared/equipment-comparison.ts';
import { generateItem } from '../src/shared/items.ts';
import { newInventory, addItem, equipItem, newGem, socketGem, gearLoadout } from '../src/shared/inventory.ts';
import { nearStation, nearestStation, HUB_STATIONS } from '../src/shared/hub.ts';
import { ARENA } from '../src/shared/arena.ts';
import { canOccupy } from '../src/shared/simulation.ts';
const item=(subtype,id,level=1)=>generateItem({subtype,id,level,seed:12,rarity:'common'});
test('comparison covers both hands, lost socket stats and does not mutate inventory',()=>{
 const inv=newInventory('compare'),gem=newGem('ruby','ruby',2),off=Object.values(inv.items).find(o=>o.location.slot==='offHand');
 addItem(inv,gem);socketGem(inv,off.item.id,gem.id,0);
 const candidate=item('greatsword','new',15),before=structuredClone(inv),[result]=compareEquipment(inv,candidate,'warrior');
 assert.equal(result.slot,'mainHand');assert.equal(result.replaced.length,2);assert.ok(result.changes.some(c=>c.label==='STR'&&c.delta===-4&&!c.better));assert.ok(result.abilities.some(a=>a.includes('Parry')&&a.includes('Whirlwind')));
 assert.deepEqual(inv,before);
 addItem(inv,candidate);equipItem(inv,candidate.id,'mainHand');assert.equal(gearLoadout(inv,'warrior').stats.str,10);
});
test('offhand comparison replaces a two-handed weapon, and jewelry compares both slots',()=>{
 const inv=newInventory('compare2'),staff=item('staff','staff');addItem(inv,staff);equipItem(inv,staff.id,'mainHand');
 const result=compareEquipment(inv,item('kite-shield','shield'),'warrior').find(c=>c.slot==='offHand');
 assert.deepEqual(result.replaced,['Staff']);assert.ok(result.changes.some(c=>c.label==='RMB block'&&c.better));assert.ok(result.changes.some(c=>c.label==='LMB damage / hit'&&!c.better));
 assert.deepEqual(compareEquipment(inv,item('ring','ring'),'warrior').map(c=>c.slot),['ring1','ring2']);
});
test('broken and equipped items cannot be compared as candidates; resistance and cooldown use derived values',()=>{
 const inv=newInventory('compare3'),candidate=item('helm','helmet',20),current=Object.values(inv.items).find(o=>o.location.slot==='helmet').item;
 assert.equal(compareEquipment(inv,current,'warrior').length,0);
 const [result]=compareEquipment(inv,candidate,'warrior');assert.ok(result.changes.some(c=>c.label==='Physical reduction'&&c.better));
 candidate.durability=0;assert.equal(compareEquipment(inv,candidate,'warrior').length,0);
});
test('hub stations have reachable interaction areas; stash is not usable from spawn',()=>{
 assert.equal(nearStation(ARENA.spawn,'stash'),false);
 for(const s of HUB_STATIONS){const p={x:s.x,y:s.y+(s.y>460?-101:101)};assert.ok(canOccupy(p.x,p.y,ARENA.radius,ARENA));assert.equal(nearestStation(p)?.id,s.id);}
 assert.equal(nearStation({x:374,y:379},'stash'),true);assert.equal(nearStation({x:374,y:380},'stash'),false);
});
