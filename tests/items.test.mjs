import test from 'node:test';
import assert from 'node:assert/strict';
import { ITEM_SUBTYPES, RARITIES, RARITY_AFFIXES, affixPool, ACCESSORY_IMPLICITS, ITEM_BLOCK_CAP } from '../src/shared/item-data.ts';
import { generateItem, validItemRequest, itemLevel, gradeRange, rollGrade, affixBounds, itemStat, itemBlock, itemWeaponDamage, itemAbilityDamage, itemPrimaryCooldown, itemAttributes, allowedSlots, occupiesBothHands } from '../src/shared/items.ts';
import { WEAPON_ABILITIES, GRADE } from '../src/shared/combat-data.ts';
import { seededRandom } from '../src/shared/rift.ts';
const req=(extra={})=>({id:'test-item',seed:17,subtype:'scimitar',level:10,rarity:'common',...extra});

test('item generation is deterministic, preserves identity, and validates input',()=>{
 const a=generateItem(req()),b=generateItem(req());
 assert.deepEqual(a,b);assert.equal(a.id,'test-item');assert.equal(a.version,1);
 assert.notEqual(generateItem(req({id:'other'})).id,a.id);
 for(const x of [{subtype:'bad'},{level:0},{level:81},{level:4.2},{seed:-1},{seed:2**32},{rarity:'fake'},{id:''},{element:'fire'},{modifier:'glass'},{legendaryEffect:'x'}]){
  assert.equal(validItemRequest(req(x)),false);assert.throws(()=>generateItem(req(x)));
 }
 assert.equal(itemLevel(80,14),14);assert.equal(itemLevel(100,123),80);assert.equal(itemLevel(7,28),7);assert.throws(()=>itemLevel(0,50));
});
test('same subtype and item level have identical base stats independent of grades or rarity',()=>{
 const byLevel=new Map();
 for(let i=0;i<60;i++)for(const rarity of RARITIES){
  const a=generateItem(req({seed:i,rarity,level:10})),b=generateItem(req({seed:i,rarity,level:20}));
  assert.equal(a.baseDamage,24);assert.ok(b.baseDamage>a.baseDamage);
  assert.equal(a.armor,b.armor);assert.equal(a.grades.int,undefined);
  if(rarity==='common')byLevel.set(i,a.grades);
  else assert.deepEqual(a.grades,byLevel.get(i));
 }
 assert.ok(new Set([...byLevel.values()].map(x=>JSON.stringify(x))).size>3);
});
test('inclusive three-grade ranges use 65/30/5 weighting, fixed grade exceptions supported',()=>{
 assert.deepEqual(gradeRange({max:'S'}),['S','A','B']);
 assert.deepEqual(gradeRange({max:'A'}),['A','B','C']);
 assert.deepEqual(gradeRange({max:'B'}),['B','C','D']);
 assert.deepEqual(gradeRange({max:'C'}),['C','D','F']);
 assert.equal(rollGrade({max:'S'},0),'S');
 assert.equal(rollGrade({max:'S'},.049999),'S');
 assert.equal(rollGrade({max:'S'},.05),'A');
 assert.equal(rollGrade({max:'S'},.349999),'A');
 assert.equal(rollGrade({max:'S'},.35),'B');
 assert.equal(rollGrade({max:'S'},.999999),'B');
 assert.equal(rollGrade({fixed:'D'},.01),'D');assert.equal(rollGrade({fixed:'D'},.99),'D');
 const counts={S:0,A:0,B:0},rng=seededRandom(99),n=20000;
 for(let i=0;i<n;i++)counts[rollGrade({max:'S'},rng())]++;
 assert.ok(Math.abs(counts.S/n-.05)<.01);assert.ok(Math.abs(counts.A/n-.30)<.02);assert.ok(Math.abs(counts.B/n-.65)<.02);
});
test('all rarity/subtype combinations have the exact affix count with no repeated affix and correct bounds',()=>{
 for(const s of ITEM_SUBTYPES)for(const rarity of RARITIES)for(const level of [1,40,80]){
  const a=generateItem(req({subtype:s.id,rarity,level,seed:level*723}));
  assert.equal(a.affixes.length,RARITY_AFFIXES[rarity]);
  assert.equal(new Set(a.affixes.map(x=>x.id)).size,a.affixes.length);
  for(const x of a.affixes){assert.ok(affixPool(s.kind).includes(x.id));const [lo,hi]=affixBounds(x.id,level);assert.ok(x.value>=lo&&x.value<=hi);}
  assert.equal(a.sockets.length<=s.sockets,true);assert.equal(a.sockets.every(x=>x===null),true);
  assert.equal(a.durability,100);assert.equal(a.maxDurability,100);assert.deepEqual(a.size,s.size);
  assert.equal(rarity==='legendary'?a.legendaryEffect===null:a.legendaryEffect===undefined,true);
  if(s.kind==='ring'||s.kind==='amulet')assert.ok(a.implicit&&ACCESSORY_IMPLICITS.includes(a.implicit.id));
  else assert.equal(a.implicit,undefined);
 }
});
test('accessory inherent properties and appearance are independent of rarity; implicit and affix may overlap',()=>{
 const styles=new Map(),stats=new Set();let overlap=false;
 for(let seed=0;seed<200;seed++){
  const common=generateItem(req({subtype:'ring',seed})),legendary=generateItem(req({subtype:'ring',seed,rarity:'legendary'}));
  assert.deepEqual(common.implicit,legendary.implicit);assert.equal(common.name,legendary.name);
  assert.equal(common.affixes.length,0);stats.add(common.implicit.id);
  if(!styles.has(common.name))styles.set(common.name,new Set());
  styles.get(common.name).add(common.implicit.id);
  if(legendary.affixes.some(a=>a.id===legendary.implicit.id))overlap=true;
 }
 assert.ok(styles.size>=5);assert.ok(stats.size>=7);assert.ok([...styles.values()].every(x=>x.size>1));assert.ok(overlap);
});
test('multi-attribute damage sums rounded independent bonuses then applies family damage multiplier',()=>{
 const a=generateItem(req({level:10}));a.grades={dex:'B',str:'C'};a.baseDamage=20;
 const stats={dex:40,str:20,int:0};
 assert.equal(itemWeaponDamage(a,stats),38);
 assert.equal(itemWeaponDamage(a,{dex:41,str:21,int:0}),40);
 assert.equal(itemAbilityDamage(a,0,stats),38);
 assert.equal(itemAbilityDamage(a,1,stats),Math.round(38*WEAPON_ABILITIES.sword[1].base/WEAPON_ABILITIES.sword[0].base));
 assert.ok(itemPrimaryCooldown(a,{dex:40,str:0,int:0})<itemPrimaryCooldown(a,{dex:0,str:40,int:0}));
 a.affixes=[{id:'damage',value:5}];assert.equal(itemWeaponDamage(a,stats),43);
 a.durability=0;assert.equal(itemWeaponDamage(a,stats),0);assert.equal(itemAbilityDamage(a,0,stats),0);
});
test('magic element, Glass stat amplification, shield caps and equipment slots are explicit',()=>{
 const plain=generateItem(req({subtype:'wand'})),fire=generateItem(req({subtype:'wand',element:'fire'}));
 assert.equal(plain.element,'arcane');assert.equal(fire.element,'fire');assert.deepEqual(plain.grades,fire.grades);
 const normal=generateItem(req({subtype:'kite-shield',rarity:'rare'})),glass=generateItem(req({subtype:'kite-shield',rarity:'rare',modifier:'glass'}));
 assert.equal(normal.block,.40);assert.equal(glass.block,.40);assert.deepEqual(glass.affixes,normal.affixes);
 assert.equal(itemStat(glass,'armor'),Math.round(itemStat(normal,'armor')*1.5));assert.ok(Math.abs(itemBlock(glass)-.60)<1e-9);
 glass.block=.95;assert.equal(itemBlock(glass),ITEM_BLOCK_CAP);glass.durability=0;assert.equal(itemBlock(glass),0);assert.deepEqual(itemAttributes(glass),{str:0,dex:0,int:0});
 assert.deepEqual(allowedSlots(normal),['mainHand','offHand']);assert.equal(occupiesBothHands(normal),false);
 const staff=generateItem(req({subtype:'staff'}));assert.deepEqual(allowedSlots(staff),['mainHand']);assert.ok(occupiesBothHands(staff));
 assert.deepEqual(allowedSlots(generateItem(req({subtype:'ring'}))),['ring1','ring2']);
});
