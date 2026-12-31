import test from 'node:test';
import assert from 'node:assert/strict';
import { Action, FIXED_DT } from '../src/shared/protocol.ts';
import { createPlayer, combatPosition, stepPlayer, canOccupy } from '../src/shared/simulation.ts';
import { newBattle, BASE_ENEMIES, enemy, enemyStats, enemyBehavior, tierMultiplier, addCombatant, combatInput, advanceBattle, areaContains, telegraphStage, nextWaypoint, segmentClear } from '../src/shared/combat.ts';
import { DEFAULT_LOADOUT, validLoadout, normalizeLoadout, blockMask, shieldBlock, statDamage, cooldownFactor, dodgeCharges, dodgeRecharge, PARRY_WINDOW, abilities, abilityCooldown } from '../src/shared/combat-data.ts';
const frame=(actions=0,aimX=900,aimY=460,mx=0,my=0,sequence=1)=>({version:1,sequence,moveX:mx,moveY:my,aimX,aimY,actions});
const kit=(weapon='sword',kit='warrior',stats={str:10,dex:0,int:10})=>({mainHand:weapon,offHand:weapon==='sword'?'buckler':null,kit,stats});
function setup(loadout=kit()){
 const b=newBattle(),p=addCombatant(b,'player',loadout),a={id:'player',position:combatPosition(createPlayer(),loadout.stats.dex,blockMask(loadout))};return {b,p,a};
}
function tick(b,actors,ms){while(ms>0){const d=Math.min(25,ms);advanceBattle(b,actors,d);ms-=d;}}
function place(e,x,y){e.x=x;e.y=y;e.nextAt=999999;e.attack=null;}
function act(b,a,p,actions,aimX=900,aimY=460){const f=frame(actions,aimX,aimY),old=a.position;a.position=stepPlayer(old,f,FIXED_DT);combatInput(b,a,p,f,old);}
test('approved scaling, primary attack speed, cooldown and dodge caps',()=>{
 assert.equal(statDamage(20,'S',10),28);assert.equal(statDamage(20,'A',10),25);
 assert.equal(statDamage(0,'B',10),4);assert.equal(cooldownFactor(25),.85);assert.equal(cooldownFactor(50),.85);
 assert.equal(dodgeCharges(24),1);assert.equal(dodgeCharges(50),3);assert.equal(dodgeRecharge(50),3750);assert.equal(dodgeRecharge(100),3750);
 const l=kit();assert.ok(abilityCooldown(l,abilities(l)[0],0)<abilities(l)[0].cd);
});
test('melee applies damage only in cone and respects cooldown, rage and walls',()=>{
 const {b,p,a}=setup(),e=b.enemies[0],out=b.enemies[1];place(e,760,460);place(out,640,460);
 const hp=e.hp,hpOut=out.hp;act(b,a,p,Action.Primary);
 assert.equal(e.hp,hp-23);assert.equal(out.hp,hpOut);assert.ok(p.resource>0);const first=e.hp;
 act(b,a,p,Action.Primary);assert.equal(e.hp,first);
 tick(b,[a],500);act(b,a,p,Action.Primary);assert.ok(e.hp<first);
});
test('bow projectile and staff laser mechanically differ, weapon attacks do not cost ammo/mana',()=>{
 const one=setup(kit('bow','ranger'));const e=one.b.enemies[0];place(e,850,460);
 const hp=e.hp,ammo=one.p.resource;act(one.b,one.a,one.p,Action.Primary);assert.equal(e.hp,hp);assert.equal(one.p.resource,ammo);
 tick(one.b,[one.a],250);assert.ok(e.hp<hp);
 const two=setup(kit('staff','elemental'));place(two.b.enemies[0],850,460);const before=two.b.enemies[0].hp;
 act(two.b,two.a,two.p,Action.Secondary,850,460);assert.ok(two.b.enemies[0].hp<before);assert.equal(two.p.resource,two.p.maxResource);
});
test('telegraph grows then flashes twice with 200ms parry window and area shapes',()=>{
 const a={shape:'cone',x:0,y:0,angle:0,range:100,width:1,start:0,growEnd:600,hitAt:600+295+PARRY_WINDOW,damage:10,healing:false,parryable:true};
 assert.equal(telegraphStage(a,300).growth,.5);assert.ok(telegraphStage(a,620).flash);assert.ok(!telegraphStage(a,745).flash);
 assert.ok(telegraphStage(a,800).flash);assert.ok(telegraphStage(a,920).parry);
 assert.ok(areaContains(a,{x:85,y:0}));assert.ok(!areaContains(a,{x:-60,y:0}));
 assert.ok(areaContains({...a,shape:'circle'},{x:-60,y:0}));assert.ok(!areaContains({...a,shape:'line',width:15},{x:80,y:30}));
});
function strike(parry,parryable=true){
 const {b,p,a}=setup();const e=b.enemies[0];place(e,750,460);
 for(const other of b.enemies.slice(1))other.hp=0;
 e.attack={shape:'circle',x:700,y:460,angle:0,range:80,width:0,start:0,growEnd:100,hitAt:595,damage:30,healing:false,parryable};
 tick(b,[a],parry?450:200);
 act(b,a,p,Action.Secondary);const hp=p.hp;
 tick(b,[a],parry?150:400);
 return {b,p,a,e,hp};
}
test('well timed parry negates damage and staggers, early parry and unparryable attacks fail',()=>{
 const good=strike(true);assert.equal(good.p.hp,good.hp);assert.ok(good.e.stunUntil>good.b.time);assert.equal(good.e.stunUntil-good.b.time,950);assert.equal(good.b.events.filter(e=>e.kind==='parried').length,1);tick(good.b,[good.a],250);assert.equal(good.b.events.some(e=>e.kind==='parryFailed'),false);
 const early=strike(false);assert.ok(early.p.hp<early.hp);assert.equal(early.b.events.find(e=>e.kind==='parryFailed')?.parryFailure,'early');
 const unblockable=strike(true,false);assert.ok(unblockable.p.hp<unblockable.hp);tick(unblockable.b,[unblockable.a],100);assert.equal(unblockable.b.events.find(e=>e.kind==='parryFailed')?.parryFailure,'missed');
});
test('dodge movement is predicted from same input, spends charge, recharges, avoids damage',()=>{
 const {b,p,a}=setup();const before=a.position.x;
 const f=frame(Action.Dodge,900,460,1,0);const old=a.position;a.position=stepPlayer(old,f,FIXED_DT);combatInput(b,a,p,f,old);
 assert.equal(a.position.dodge.charges,0);assert.ok(a.position.x-before>9);assert.ok(p.dodgeUntil>b.time);
 for(let i=0;i<10;i++)a.position=stepPlayer(a.position,frame(),FIXED_DT);
 assert.ok(a.position.x-before>100);assert.ok(canOccupy(a.position.x,a.position.y));
 const e=b.enemies[0];place(e,850,460);e.attack={shape:'circle',x:a.position.x,y:a.position.y,angle:0,range:100,width:0,start:0,growEnd:0,hitAt:100,damage:40,healing:false,parryable:true};
 const hp=p.hp;tick(b,[a],110);assert.equal(p.hp,hp);
 for(let i=0;i<310;i++)a.position=stepPlayer(a.position,frame(),FIXED_DT);assert.equal(a.position.dodge.charges,1);
});
test('resource restrictions, ranger reload locks weapon attacks and refills, potion heals percentage',()=>{
 const {b,p,a}=setup(kit('bow','ranger'));p.resource=10;
 act(b,a,p,Action.Ability2);assert.equal(p.ready[3],0);
 act(b,a,p,Action.Reload);assert.ok(p.reloadUntil>b.time);
 act(b,a,p,Action.Primary);assert.equal(b.projectiles.length,0);
 for(const e of b.enemies)place(e,100,100);
 tick(b,[a],2000);assert.equal(p.resource,100);
 p.hp=50;act(b,a,p,Action.Potion);assert.equal(p.hp,95);assert.ok(p.potionAt>b.time);
 act(b,a,p,0);act(b,a,p,Action.Potion);assert.equal(p.hp,95);
});
test('death disables movement, checkpoint recovery and boss spawns after pack',()=>{
 const {b,p,a}=setup();p.hp=1;const e=b.enemies[0];place(e,740,460);e.attack={shape:'circle',x:700,y:460,angle:0,range:100,width:0,start:0,growEnd:0,hitAt:25,damage:100,healing:false,parryable:false};
 tick(b,[a],25);assert.equal(p.hp,0);assert.equal(a.position.downed,true);assert.equal(stepPlayer(a.position,frame(0,900,460,1,0),FIXED_DT).x,a.position.x);
 for(const x of b.enemies)x.hp=0;tick(b,[a],25);assert.ok(b.bossSpawned);const boss=b.enemies.at(-1);assert.equal(boss.kind,'boss');boss.hp=0;
 tick(b,[a],5000);assert.equal(p.hp,p.maxHp);assert.equal(a.position.downed,false);assert.equal(b.complete,true);
});
test('navigation chooses valid waypoint around obstacle and party life scaling fixed on entry',()=>{
 const start={x:600,y:192},end={x:810,y:192};assert.equal(segmentClear(start,end,17),false);
 const w=nextWaypoint(start,end,17);assert.ok(canOccupy(w.x,w.y,17));assert.ok(segmentClear(start,w,17));assert.notDeepEqual(w,start);
 assert.equal(newBattle(4).enemies[0].maxHp,Math.round(newBattle(1).enemies[0].maxHp*2.5));
});
test('ally revive requires continuous nearby interaction',()=>{
 const {b,p,a}=setup();const q=addCombatant(b,'ally',DEFAULT_LOADOUT),other={id:'ally',position:combatPosition({x:730,y:460,angle:0},10)};
 p.hp=0;p.deadAt=0;a.position.downed=true;q.interact=true;
 for(const e of b.enemies)place(e,100,100);
 for(let i=0;i<20;i++){act(b,other,q,Action.Interact);tick(b,[a,other],50);}assert.ok(p.revive>=1000);q.interact=false;tick(b,[a,other],50);assert.equal(p.revive,0);
 for(let i=0;i<34;i++){act(b,other,q,Action.Interact);tick(b,[a,other],50);}assert.equal(a.position.downed,false);assert.ok(p.hp>0);
});

test('shielded elite resists damage unless staggered, vampiric caster heals on hit',()=>{
 const {b,p,a}=setup();const brute=enemy('legacy-brute','brute',760,460,1,0,{defenses:{physical:0}}),caster=enemy('legacy-caster','caster',800,460,1);brute.modifier='shielded';b.enemies=[brute,caster];place(brute,760,460);const hp=brute.hp;
 act(b,a,p,Action.Primary);assert.equal(hp-brute.hp,17);
 brute.stunUntil=2000;tick(b,[a],500);const after=brute.hp;act(b,a,p,Action.Primary);assert.equal(after-brute.hp,23);
 place(caster,800,460);caster.hp=10;
 caster.attack={shape:'circle',x:700,y:460,angle:0,range:90,width:0,start:0,growEnd:0,hitAt:b.time+25,damage:20,healing:false,parryable:false};
 tick(b,[a],25);assert.ok(caster.hp>10);
});

 test('late parry reports a recent eligible hit only after the full window',()=>{
  const {b,p,a}=setup();const e=b.enemies[0];place(e,750,460);
  for(const other of b.enemies.slice(1))other.hp=0;
  e.attack={shape:'circle',x:700,y:460,angle:0,range:80,width:0,start:0,growEnd:0,hitAt:100,damage:30,healing:false,parryable:true};
  tick(b,[a],125);assert.ok(p.hp<p.maxHp);act(b,a,p,Action.Secondary);
  tick(b,[a],199);assert.equal(b.events.some(e=>e.kind==='parryFailed'),false);
  tick(b,[a],1);assert.equal(b.events.find(e=>e.kind==='parryFailed')?.parryFailure,'late');assert.equal(p.parryUntil,0);
  tick(b,[a],250);assert.equal(b.events.filter(e=>e.kind==='parryFailed').length,1);
 });
 test('parry at exact expiry succeeds without a red failure and empty parry is missed',()=>{
  const {b,p,a}=setup();const e=b.enemies[0];place(e,750,460);
  for(const other of b.enemies.slice(1))other.hp=0;
  e.attack={shape:'circle',x:700,y:460,angle:0,range:80,width:0,start:0,growEnd:0,hitAt:200,damage:30,healing:false,parryable:true};
  act(b,a,p,Action.Secondary);tick(b,[a],200);assert.equal(p.hp,p.maxHp);assert.ok(b.events.some(e=>e.kind==='parried'));assert.ok(!b.events.some(e=>e.kind==='parryFailed'));
  const empty=setup();for(const e of empty.b.enemies)place(e,100,100);
  act(empty.b,empty.a,empty.p,Action.Secondary);tick(empty.b,[empty.a],200);
  assert.equal(empty.b.events.find(e=>e.kind==='parryFailed')?.parryFailure,'missed');
 });

test('parry checks scheduled impact time even when the simulation tick lands after expiry',()=>{
 const {b,p,a}=setup();const e=b.enemies[0];place(e,750,460);
 for(const other of b.enemies.slice(1))other.hp=0;
 e.attack={shape:'circle',x:700,y:460,angle:0,range:80,width:0,start:0,growEnd:0,hitAt:204,damage:30,healing:false,parryable:true};
 tick(b,[a],5);act(b,a,p,Action.Secondary);tick(b,[a],175);tick(b,[a],30);
 assert.equal(p.hp,p.maxHp);assert.ok(b.events.some(e=>e.kind==='parried'));assert.ok(!b.events.some(e=>e.kind==='parryFailed'));
});

test('equipment determines mouse abilities and rejects two-handed combinations',()=>{
 const l={...kit(),mainHand:'buckler',offHand:'wand',kit:'arcane'};
 assert.ok(validLoadout(l));assert.deepEqual(abilities(l).slice(0,2).map(a=>a.kind),['parry','burst']);
 assert.equal(abilities({...l,mainHand:'sword',offHand:'sword'})[1].name,'Circular slash');
 assert.equal(abilities({...l,mainHand:'shield',offHand:'sword'})[0].kind,'block');
 assert.equal(abilities({...l,mainHand:'bow',offHand:null})[1].name,'Fan shot');
 assert.equal(validLoadout({...l,mainHand:'bow',offHand:'shield'}),false);
 assert.equal(validLoadout({...l,offHand:'staff'}),false);
 assert.equal(normalizeLoadout({weapon:'sword',kit:'warrior',stats:l.stats}).offHand,'sword');
 assert.ok(!abilities(kit()).slice(2).some(a=>a.kind==='parry'));
});
test('shield hold is indefinite, halves movement, prevents other actions and blocks both attack types',()=>{
 const l={...kit(),offHand:'shield'}, {b,p,a}=setup(l);
 for(const e of b.enemies)place(e,100,100);
 const hp=p.hp;p.hp-=40;p.resource=100;
 const before={...a.position};
 const f=frame(Action.Secondary|Action.Primary|Action.Ability2|Action.Dodge|Action.Potion|Action.Interact,900,460,1,0);
 a.position=stepPlayer(before,f,FIXED_DT);combatInput(b,a,p,f,before);
 const walk=stepPlayer(before,frame(0,900,460,1,0),FIXED_DT);
 assert.ok(Math.abs((a.position.x-before.x)*2-(walk.x-before.x))<1e-8);
 assert.equal(a.position.blocking,true);assert.equal(p.interact,false);assert.equal(p.potionAt,0);
 assert.equal(p.ready[0],0);assert.equal(p.ready[3],0);assert.equal(a.position.dodge.charges,before.dodge.charges);
 assert.equal(p.hp,hp-40);
 tick(b,[a],8000);assert.equal(a.position.blocking,true);
 const e=b.enemies[0];place(e,a.position.x+50,a.position.y);
 function hit(parryable,status){e.attack={shape:'circle',x:a.position.x,y:a.position.y,angle:0,range:100,width:0,start:b.time,growEnd:b.time,hitAt:b.time+25,damage:30,healing:false,parryable,status};tick(b,[a],25);}
 const starting=p.hp;hit(true);assert.equal(starting-p.hp,Math.round(30*(1-shieldBlock(l))));assert.equal(e.stunUntil,0);
 const after=p.hp;hit(false);assert.equal(after-p.hp,18);
 const poisoned=p.hp;hit(false,'poison');assert.equal(poisoned-p.hp,30);assert.ok(p.poisonUntil>b.time);
 const beforeDot=p.hp;tick(b,[a],600);assert.equal(beforeDot-p.hp,3);
 act(b,a,p,0);assert.equal(a.position.blocking,false);assert.equal(p.blocking,false);
});
test('main hand shield blocks; no parry on warrior skill key; unparryable growth continues to impact without flashes',()=>{
 const l={...kit(),mainHand:'shield',offHand:'sword'}, {b,p,a}=setup(l);
 act(b,a,p,Action.Primary|Action.Secondary);assert.equal(p.blocking,true);assert.equal(p.ready[1],0);
 act(b,a,p,0);act(b,a,p,Action.Ability1);assert.equal(p.parryUntil,0);
 const t={shape:'line',x:0,y:0,angle:0,range:100,width:10,start:0,growEnd:600,hitAt:1100,damage:10,healing:false,parryable:false};
 assert.equal(telegraphStage(t,550).growth,.5);assert.equal(telegraphStage(t,900).flash,false);assert.equal(telegraphStage(t,900).parry,false);assert.equal(telegraphStage(t,1100).growth,1);
});

test('all eight weapons and per-hand elemental attributes are validated',()=>{
 const l={...kit(),mainHand:'wand',offHand:'wand',mainElement:'fire',offElement:'frost'};
 assert.ok(validLoadout(l));assert.deepEqual(abilities(l).slice(0,2).map(a=>a.element),['fire','frost']);
 assert.deepEqual(abilities({...l,mainHand:'staff',offHand:null}).slice(0,2).map(a=>a.element),['fire','fire']);
 assert.equal(abilities(kit('staff'))[0].element,'arcane');assert.ok(!validLoadout({...l,mainElement:'unknown'}));
 assert.ok(!validLoadout({...l,mainHand:'greatsword'}));assert.ok(validLoadout({...l,mainHand:'greatsword',offHand:null}));
 assert.ok(validLoadout({...l,mainHand:'crossbow',offHand:'shield'}));
 for(const k of ['warrior','ranger','elemental','arcane'])assert.ok(abilities({...l,kit:k}).slice(2).every(a=>a.kind==='none'));
});
test('laser freely aims, pierces, locks actions, cancels with movement and retains cooldown',()=>{
 const {b,p,a}=setup({...kit('staff','elemental'),mainElement:'lightning'});
 for(const e of b.enemies)place(e,100,100);
 const [front,far,side]=b.enemies;
 place(front,760,460);place(far,820,460);place(side,700,530);
 for(const e of [front,far,side])e.hp=e.maxHp=500;
 act(b,a,p,Action.Secondary);assert.equal(p.channel.kind,'laser');assert.equal(p.channel.until,3000);
 assert.ok(front.hp<500&&far.hp<500);assert.equal(side.hp,500);
 const ready=p.ready[1];p.hp=50;
 act(b,a,p,Action.Primary|Action.Potion|Action.Interact,700,600);
 const hp=side.hp;tick(b,[a],250);assert.ok(side.hp<hp);
 assert.equal(p.potionAt,0);assert.equal(p.interact,false);assert.equal(b.projectiles.length,0);
 const old=a.position,f=frame(0,700,600,1,0);a.position=stepPlayer(old,f,FIXED_DT);combatInput(b,a,p,f,old);
 assert.equal(p.channel,undefined);assert.ok(a.position.x>old.x);assert.equal(p.ready[1],ready);
 act(b,a,p,Action.Secondary);assert.equal(p.channel,undefined);
});
test('whirlwind moves, ticks full five seconds unless dodge cancels, and cannot use potion',()=>{
 const {b,p,a}=setup(kit('greatsword'));for(const e of b.enemies)place(e,100,100);
 const e=b.enemies[0];place(e,760,460);e.hp=e.maxHp=500;
 act(b,a,p,Action.Secondary);assert.equal(p.channel.kind,'whirlwind');assert.equal(p.channel.until,5000);
 const before=e.hp,old=a.position,f=frame(Action.Potion,900,460,1,0);p.hp=50;
 a.position=stepPlayer(old,f,FIXED_DT);combatInput(b,a,p,f,old);assert.ok(a.position.x>old.x);assert.equal(p.potionAt,0);
 tick(b,[a],500);assert.ok(e.hp<before);assert.ok(p.channel);
 act(b,a,p,Action.Dodge);assert.equal(p.channel,undefined);assert.ok(a.position.dodge.ticks>0);
 const full=setup(kit('greatsword'));for(const e of full.b.enemies)place(e,100,100);
 act(full.b,full.a,full.p,Action.Secondary);tick(full.b,[full.a],4999);assert.ok(full.p.channel);tick(full.b,[full.a],1);assert.equal(full.p.channel,undefined);
});
test('staff explosive projectile travels slowly and detonates on impact for area damage without slow status',()=>{
 const {b,p,a}=setup({...kit('staff'),mainElement:'frost'});
 for(const e of b.enemies)place(e,100,100);
 const [e,other]=b.enemies;place(e,810,460);place(other,810,505);
 e.hp=e.maxHp=500;other.hp=other.maxHp=500;
 act(b,a,p,Action.Primary);assert.equal(b.projectiles[0].speed,280);assert.equal(e.hp,500);
 tick(b,[a],350);assert.ok(e.hp<500&&other.hp<500);assert.equal(e.slowUntil,0);assert.ok(b.events.some(e=>e.kind==='burst'&&e.element==='frost'));
});
test('crossbow fires five successive bolts, not a simultaneous spread',()=>{
 const {b,p,a}=setup({...kit('crossbow'),mainHand:'buckler',offHand:'crossbow'});
 for(const e of b.enemies)place(e,100,100);
 act(b,a,p,Action.Secondary);assert.equal(b.projectiles.length,1);
 for(let i=2;i<=5;i++){tick(b,[a],120);assert.equal(b.projectiles.length,i);}
 assert.equal(p.volley,undefined);assert.ok(b.projectiles.every(p=>p.angle===0));
});
test('dual bucklers have shared cooldown and dual shields do not stack',()=>{
 const {b,p,a}=setup({...kit(),mainHand:'buckler',offHand:'buckler'});
 act(b,a,p,Action.Primary);assert.equal(p.ready[0],p.ready[1]);tick(b,[a],250);
 act(b,a,p,Action.Secondary);assert.equal(p.parryUntil,0);
 assert.equal(shieldBlock({...kit(),mainHand:'shield',offHand:'shield'}),.4);
});

test('swarmer and archer ordered combinations retain base stats and use inner attack behavior',()=>{
 const swarmer=enemy('s','swarmer',700,400,1),archer=enemy('a','archer',700,400,1);
 const ranged=enemy('r','swarmer',700,400,1,0,{inner:'archer'}),melee=enemy('m','archer',700,400,1,0,{inner:'swarmer'});
 assert.equal(ranged.maxHp,swarmer.maxHp);assert.equal(enemyStats(ranged).speed,enemyStats(swarmer).speed);assert.equal(enemyStats(ranged).range,enemyStats(archer).range);
 assert.equal(melee.maxHp,archer.maxHp);assert.equal(enemyBehavior(melee),'swarmer');
 assert.throws(()=>enemy('advanced','swarmer',700,400,1,0,{inner:'swarmer'}));
 assert.deepEqual([1,2,3,4].map(tierMultiplier),[1,1.5,2,2.5]);
 const t=enemy('tier','swarmer',700,400,2.5,0,{tier:3,element:'fire',elite:true});
 assert.equal(t.maxHp,swarmer.maxHp*5);assert.equal(enemyStats(t).damage,enemyStats(swarmer).damage*2);assert.equal(t.element,'fire');
 const pack=newBattle();assert.ok(pack.enemies.every(e=>BASE_ENEMIES.includes(e.kind)));assert.ok(pack.enemies.some(e=>e.elite));
});
test('archer projectile is delayed, dodgable/blockable and carries elemental damage without status',()=>{
 const {b,p,a}=setup({...kit(),offHand:'shield'});
 const archer=enemy('archer','archer',900,460,1,0,{tier:2,element:'poison'});
 b.enemies=[archer];archer.nextAt=0;
 tick(b,[a],25);assert.equal(archer.attack.projectile,true);assert.equal(archer.attack.parryable,false);
 const hp=p.hp;tick(b,[a],500);assert.equal(p.hp,hp);assert.ok(b.projectiles.some(q=>q.hostile));
 archer.nextAt=999999;
 act(b,a,p,Action.Secondary);tick(b,[a],450);
 assert.equal(p.hp,hp-Math.round(enemyStats(archer).damage*.6));assert.equal(p.poisonUntil,0);assert.ok(b.events.some(e=>e.kind==='hit'&&e.element==='poison'&&e.target==='player'));
});
test('archer projectile misses if target steps away after release',()=>{
 const {b,p,a}=setup();const archer=enemy('archer','archer',900,460,1);b.enemies=[archer];archer.nextAt=0;
 tick(b,[a],525);assert.ok(b.projectiles.some(q=>q.hostile));archer.nextAt=999999;
 a.position.y+=90;const hp=p.hp;tick(b,[a],900);assert.equal(p.hp,hp);
});
test('magical swarmer stays melee and parryable without applying an automatic status',()=>{
 const {b,p,a}=setup();const e=enemy('magic','swarmer',740,460,1,0,{element:'frost'});b.enemies=[e];e.nextAt=0;
 tick(b,[a],25);assert.equal(e.attack.parryable,true);assert.equal(e.attack.shape,'cone');assert.equal(e.attack.element,'frost');
 tick(b,[a],550);act(b,a,p,Action.Secondary);const hp=p.hp;tick(b,[a],150);assert.equal(p.hp,hp);assert.ok(e.stunUntil>b.time);
});

test('all four base enemy types freely combine in ordered pairs without duplicates or advanced variants',()=>{
 for(const outer of BASE_ENEMIES)for(const inner of BASE_ENEMIES){
  const base=enemy('base',outer,700,400,1),behavior=enemy('behavior',inner,700,400,1);
  if(outer===inner){assert.throws(()=>enemy('same',outer,700,400,1,0,{inner}));continue;}
  const hybrid=enemy('hybrid',outer,700,400,1,0,{inner,tier:2,element:'fire'});
  assert.equal(hybrid.maxHp,Math.round(base.maxHp*1.5));assert.equal(enemyBehavior(hybrid),inner);
  assert.equal(enemyStats(hybrid).speed,enemyStats(base).speed);
  assert.equal(enemyStats(hybrid).range,enemyStats(behavior).range);
  assert.equal(enemyStats(hybrid).wait,enemyStats(behavior).wait);
  assert.equal(hybrid.modifier,undefined);
 }
});
test('soldier cone is directional, brute slam surrounds the attacker, and hybrid inherits slam timing',()=>{
 const attacks=[];
 for(const [kind,traits] of [['soldier',{}],['brute',{}],['soldier',{inner:'brute'}]]){
  const {b,p,a}=setup();const e=enemy('test',kind,735,460,1,0,traits);b.enemies=[e];e.nextAt=0;
  tick(b,[a],25);assert.ok(e.attack.parryable);attacks.push(e.attack);
  const hp=p.hp;a.position.x=770; // behind the enemy's locked aim
  tick(b,[a],e.attack.hitAt-b.time);
  assert.equal(p.hp,kind==='soldier'&&!traits.inner?hp:hp-enemyStats(e).damage);
 }
 assert.equal(attacks[0].shape,'cone');assert.equal(attacks[1].shape,'circle');assert.ok(attacks[1].hitAt>attacks[0].hitAt);
 assert.equal(attacks[1].hitAt,attacks[2].hitAt);assert.equal(attacks[1].range,attacks[2].range);
 assert.ok(enemyStats(enemy('b','brute',0,0,1)).damage>enemyStats(enemy('s','soldier',0,0,1)).damage);
});
