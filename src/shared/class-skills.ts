import type { Ability, Damage, Kit, Loadout } from './combat-data.ts';
import type { ControlKind } from './control.ts';

// Draft tree v1. All ranks, costs, durations and effects are data-driven and provisional.
export const CLASS_KITS=['arcane','elemental','warrior','ranger'] as const;
export const CLASS_NAMES:Record<Kit,string>={arcane:'Arcane Mage',elemental:'Elemental Mage',warrior:'Warrior',ranger:'Ranger'};
export const TIER_REQUIREMENTS=[0,3,6,12,18,24] as const;
export const SANDBOX_SKILL_POINTS=80;
export type ClassBonus=Record<string,number>;
export interface ClassBuild {kit:Kit;ranks:Record<string,number>;slots:[string|null,string|null,string|null,string|null]}
export interface ClassEffect {
 mode:'buff'|'restore'|'zone'|'trap'|'dash'|'mark'|'execute'|'pull';
 duration?:number; radius?:number; heal?:number; guard?:number; boost?:number; move?:number; refill?:number; interval?:number; target?:'self'|'party'|'cursor'; delay?:number;
}
export interface ClassAbility extends Ability {classEffect?:ClassEffect;classBranch?:string}
export interface SkillNode {id:string;kit:Kit;branch:string;tier:number;name:string;kind:'passive'|'active'|'keystone';maxRank:number;bonus?:ClassBonus;ability?:ClassAbility;description:string}
export interface SkillBranch {id:string;kit:Kit;name:string;nodes:SkillNode[]}
type Entry={name:string;bonus?:ClassBonus;ability?:ClassAbility;description?:string};
const passive=(name:string,key:string,value:number,description?:string):Entry=>({name,bonus:{[key]:value},description});
const multi=(name:string,bonus:ClassBonus,description?:string):Entry=>({name,bonus,description});
const attack=(name:string,element:Damage,kind:Ability['kind'],base:number,cd:number,cost:number,range:number,more:Partial<ClassAbility>={},description?:string):Entry=>({name,description,ability:{name,element,kind,base,grade:'A',stat:element==='physical'?'str':'int',cd,cost,range,...more}});
const ranger=(name:string,kind:Ability['kind'],base:number,cd:number,cost:number,range:number,more:Partial<ClassAbility>={},description?:string)=>attack(name,'physical',kind,base,cd,cost,range,{stat:'dex',...more},description);
const control=(kind:ControlKind)=>({kind,chance:1});
const utility=(name:string,element:Damage,cd:number,cost:number,fx:ClassEffect,description:string)=>attack(name,element,'guard',0,cd,cost,0,{classEffect:fx},description);
const zone=(name:string,element:Damage,base:number,cd:number,cost:number,radius:number,life:number,more:Partial<ClassAbility>={},description?:string)=>attack(name,element,'burst',base,cd,cost,360,{radius,statusChance:.65,classEffect:{mode:'zone',duration:life,interval:700},...more},description);
const trap=(name:string,base:number,cd:number,cost:number,radius:number,kind?:ControlKind)=>ranger(name,'burst',base,cd,cost,320,{radius,control:kind?control(kind):undefined,classEffect:{mode:'trap',duration:12000,delay:500}},'Place a trap at the cursor; triggers when an enemy enters.');
const branches:SkillBranch[]=[];
const branch=(kit:Kit,id:string,name:string,rows:Entry[][])=>{
 const nodes=rows.flatMap((row,i)=>row.map((entry,j):SkillNode=>({id:kit+':'+id+':'+(i+1)+':'+(j+1),kit,branch:id,tier:i+1,name:entry.name,kind:i===5?'keystone':entry.ability?'active':'passive',maxRank:i===5?1:3,bonus:entry.bonus,ability:entry.ability?{...entry.ability,classBranch:id}:undefined,description:entry.description??(entry.ability?'Improves damage, effect strength and cooldown with rank.':'Improves the indicated combat stat per rank.')})));
 branches.push({kit,id,name,nodes});
};
const p=passive,m=multi,a=attack,u=utility,z=zone,r=ranger;
branch('arcane','control','Crowd Control',[
 [p('Control duration','controlDuration',.12),p('Control radius','controlRadius',.07)],
 [a('Gravity Well','arcane','burst',16,6500,20,340,{radius:95,control:control('root'),classEffect:{mode:'pull'}},'Pull enemies toward the cursor and root them.'),p('Slowed enemy damage','controlledDamage',.06)],
 [a('Repulsion','arcane','sweep',18,5500,16,125,{halfAngle:Math.PI,control:control('knockback')},'Push nearby enemies away.'),p('Control cooldown','cd:control',.05)],
 [p('Root duration','rootDuration',.15),p('Control efficiency','cost:control',.07)],
 [a('Stasis Field','arcane','burst',20,11000,32,360,{radius:130,control:control('stun')},'Stun enemies at the cursor.'),p('Controlled enemy vulnerability','controlledDamage',.07)],
 [p('Master of Control','controlReset',.12,'Successful class crowd control reduces other class control cooldowns.')]
]);
branch('arcane','support','Support',[
 [p('Shield strength','shieldStrength',.10),p('Buff duration','buffDuration',.10)],
 [u('Arcane Barrier','arcane',8500,24,{mode:'buff',guard:.35,duration:4000,radius:170,target:'party'},'Protect nearby party members.'),p('Ally protection','supportRadius',.08)],
 [u('Empower','arcane',10000,25,{mode:'buff',boost:.20,duration:5000,radius:180,target:'party'},'Increase nearby allies’ damage.'),p('Damage mitigation','mitigation',.025)],
 [p('Shared shielding','shieldStrength',.08),p('Recovery','healing',.08)],
 [u('Sanctuary','arcane',15000,38,{mode:'buff',guard:.22,heal:.22,duration:6000,radius:200,target:'party'},'Heal and protect nearby allies.'),p('Support cooldown','cd:support',.05)],
 [m('Arcane Guardian',{shieldStrength:.25,supportRadius:.15},'Stronger shields and a larger support radius.')]
]);
branch('arcane','mana','Mana',[
 [p('Maximum mana','resource',.10),p('Mana regeneration','regen',.12)],
 [u('Mana Surge','arcane',10000,0,{mode:'restore',refill:35},'Restore mana instantly.'),p('Reduced mana cost','cost',.04)],
 [a('Mana Siphon','arcane','line',22,7000,10,300,{radius:20,refill:20},'Piercing attack that restores mana.'),p('Mana on kill','resourceKill',3)],
 [p('Mana efficiency','cost',.035),p('Regeneration during combat','regen',.10)],
 [u('Overcharge','arcane',13000,15,{mode:'buff',boost:.28,refill:40,duration:5000},'Restore mana and temporarily boost damage.'),p('Mana recovery on cast','resourceCast',2)],
 [m('Arcane Reservoir',{resource:.25,regen:.25},'Increase maximum mana and regeneration.')]
]);
branch('arcane','damage','Damage',[
 [p('Arcane damage','damage:arcane',.05),p('Critical chance','crit',.025)],
 [a('Arcane Nova','arcane','sweep',40,5300,20,120,{halfAngle:Math.PI,statusChance:.55},'Damage enemies around you.'),p('Cooldown reduction','cooldown',.025)],
 [a('Arcane Barrage','arcane','rapid',16,6600,24,480,{speed:760,count:5,interval:115,statusChance:.3},'Fire five arcane projectiles.'),p('Critical damage','critDamage',.10)],
 [p('Area damage','areaDamage',.07),p('Damage against vulnerable enemies','vulnerableDamage',.08)],
 [z('Arcane Storm','arcane',15,14000,38,125,4200,{},'Repeated arcane damage in a target area.'),p('Spell amplification','classDamage',.06)],
 [m('Spell Overload',{classDamage:.22,cost:-.08},'Boost class damage at a higher resource cost.')]
]);
branch('elemental','fire','Fire',[
 [p('Fire damage','damage:fire',.05),p('Burn chance','chance:fire',.08)],
 [a('Fireball','fire','explosive',35,4800,18,460,{speed:430,radius:75,statusChance:.85},'Explosive burning projectile.'),p('Burn damage','dot:fire',.10)],
 [z('Flame Wall','fire',12,8000,25,95,4200,{},'Persistent burning zone.'),p('Burn duration','duration:fire',.12)],
 [p('Burning enemy vulnerability','statusDamage:fire',.06),p('Fire resistance penetration','penetration:fire',5)],
 [a('Meteor','fire','burst',78,15000,40,380,{radius:145,statusChance:1},'Heavy fiery impact at the cursor.'),p('Burning enemy explosions','burnExplosion',.14)],
 [p('Inferno','burnSpread',1,'Burning enemies spread Burn when they die.')]
]);
branch('elemental','frost','Frost',[
 [p('Frost damage','damage:frost',.05),p('Chill chance','chance:frost',.08)],
 [a('Frost Nova','frost','sweep',25,5200,20,135,{halfAngle:Math.PI,statusChance:1},'Chill all nearby enemies.'),p('Movement slowing','chillMove',.04)],
 [u('Ice Armor','frost',9000,24,{mode:'buff',guard:.45,duration:5000},'Raise a protective ice shell.'),p('Attack speed slowing','chillAttack',.04)],
 [p('Chill duration','duration:frost',.12),p('Frost resistance penetration','penetration:frost',5)],
 [z('Blizzard','frost',14,13000,36,140,4900,{statusChance:.95},'Persistent area of slowing frost.'),p('Damage against chilled targets','statusDamage:frost',.07)],
 [m('Absolute Zero',{chillMove:.15,chillAttack:.15,'duration:frost':.25},'Stronger and longer Chill.')]
]);
branch('elemental','lightning','Lightning',[
 [p('Lightning damage','damage:lightning',.05),p('Conduit chance','chance:lightning',.08)],
 [a('Lightning Bolt','lightning','line',35,4800,18,460,{radius:18,statusChance:1},'Piercing bolt that applies Conduit.'),p('Conduit radius','conduitRadius',.10)],
 [z('Static Field','lightning',10,8000,24,105,4200,{statusChance:.8},'A static zone repeatedly applies Conduit.'),p('Bounce damage','bounceDamage',.10)],
 [p('Conduit duration','duration:lightning',.12),p('Lightning resistance penetration','penetration:lightning',5)],
 [z('Thunderstorm','lightning',19,14000,38,135,4200,{statusChance:1},'Repeated lightning strikes in an area.'),p('Conduit application','chance:lightning',.075)],
 [m('Living Storm',{conduitRadius:.35,bounceDamage:.25},'Conduit bounces reach farther and deal greater damage.')]
]);
branch('elemental','poison','Poison',[
 [p('Poison damage','damage:poison',.05),p('Poison chance','chance:poison',.08)],
 [a('Toxic Bolt','poison','shot',29,4800,18,470,{speed:610,statusChance:1},'Projectile that applies Poison.'),p('Poison duration','duration:poison',.12)],
 [z('Poison Cloud','poison',8,8000,24,110,4900,{statusChance:1},'Persistent poison cloud.'),p('Poison damage over time','dot:poison',.12)],
 [p('Maximum poison stacks','poisonCap',1),p('Poison resistance penetration','penetration:poison',5)],
 [z('Pestilence','poison',13,14000,38,145,5600,{statusChance:1},'Large spreading poison field.'),p('Poison spreading','poisonSpread',.20)],
 [m('Plaguebringer',{poisonCap:2,poisonSpread:.5},'More poison stacks and a chance to spread Poison on kill.')]
]);
branch('warrior','offense','Offense',[
 [p('Physical damage','damage:physical',.05),p('Attack speed','attackSpeed',.05)],
 [a('Power Strike','physical','sweep',45,4800,20,105,{halfAngle:.85},'Heavy frontal strike.'),p('Critical chance','crit',.025)],
 [a('Execution','physical','sweep',55,7500,28,100,{halfAngle:.65,classEffect:{mode:'execute'}},'Heavy strike deals bonus damage against wounded enemies.'),p('Critical damage','critDamage',.10)],
 [p('Damage against wounded enemies','woundedDamage',.08),p('Armor penetration','penetration:physical',5)],
 [a('Cleave','physical','sweep',65,11000,35,145,{halfAngle:1.6},'Wide crushing slash.'),p('Sustained damage','sustained',.045)],
 [m('Relentless Assault',{sustained:.20,attackSpeed:.12},'Gain extra sustained damage and attack speed.')]
]);
branch('warrior','defense','Defense',[
 [p('Maximum health','health',.08),p('Armor','armor',8)],
 [u('Fortify','physical',8500,20,{mode:'buff',guard:.40,duration:4500},'Temporarily mitigate incoming direct attacks.'),p('Block efficiency','block',.035)],
 [u('Defiant Stand','physical',10500,25,{mode:'buff',guard:.50,heal:.12,duration:5000},'Recover health and resist incoming attacks.'),p('Elemental resistance','resistance',5)],
 [p('Parry recovery','parryCooldown',.08),p('Healing received','healing',.08)],
 [u('Last Stand','physical',15000,40,{mode:'buff',guard:.65,heal:.25,duration:6000},'Powerful emergency protection.'),p('Low-health damage reduction','lowHpMitigation',.07)],
 [m('Unbreakable',{health:.20,lowHpMitigation:.20},'More health and greater mitigation at low health.')]
]);
branch('warrior','rage','Rage',[
 [p('Maximum rage','resource',.10),p('Rage generation','rageGain',.12)],
 [u('Battle Cry','physical',9000,0,{mode:'restore',refill:30},'Generate rage immediately.'),p('Rage on kill','resourceKill',4)],
 [u('Bloodlust','physical',10000,20,{mode:'buff',boost:.25,heal:.12,duration:5000},'Boost damage and recover health.'),p('Reduced rage cost','cost',.04)],
 [p('Rage from damage received','rageHurt',.15),p('Reduced rage decay','rageDecay',.12)],
 [u('Berserk','physical',14500,35,{mode:'buff',boost:.45,move:.12,duration:6000},'Temporarily increase damage and movement speed.'),p('High-rage damage','highResourceDamage',.09)],
 [p('Endless Fury','lowHpRage',.70,'Rage generation increases as health decreases.')]
]);
branch('warrior','control','Battlefield Control',[
 [p('Control duration','controlDuration',.12),p('Movement speed','move',.035)],
 [a('Charge','physical','sweep',33,6000,18,95,{halfAngle:1.05,control:control('knockback'),classEffect:{mode:'dash'}},'Dash toward the cursor and knock back enemies.'),p('Knockback strength','knockback',.10)],
 [a('Ground Slam','physical','sweep',38,7500,25,125,{halfAngle:Math.PI,control:control('stun')},'Stun surrounding enemies.'),p('Control radius','controlRadius',.07)],
 [p('Damage against controlled enemies','controlledDamage',.06),p('Control cooldown','cd:control',.05)],
 [a('War Cry','physical','sweep',22,11000,32,160,{halfAngle:Math.PI,control:control('root'),classEffect:{mode:'mark',duration:4000,guard:.2}},'Root and weaken nearby enemies.'),p('Enemy damage suppression','enemySuppress',.06)],
 [m('Battlefield Commander',{controlDuration:.25,enemySuppress:.18},'Longer control; controlled enemies deal less damage.')]
]);
branch('ranger','precision','Precision',[
 [p('Critical chance','crit',.025),p('Ranged damage','rangedDamage',.05)],
 [r('Mark Target','burst',12,5500,12,400,{radius:65,classEffect:{mode:'mark',duration:6500,boost:.18}},'Mark enemies at the cursor for increased incoming damage.'),p('Critical damage','critDamage',.10)],
 [r('Piercing Shot','line',50,7000,22,530,{radius:12},'Precise piercing line attack.'),p('Armor penetration','penetration:physical',5)],
 [p('Long-distance damage','longDamage',.08),p('Marked enemy vulnerability','markedDamage',.08)],
 [r('Deadeye','shot',85,13000,32,650,{speed:1000},'High-damage long range shot.'),p('Critical cooldown recovery','critReset',.035)],
 [p('Perfect Precision','precision',.10,'Consecutive hits on the same enemy increase critical chance.')]
]);
branch('ranger','rapid','Rapid Fire',[
 [p('Attack speed','attackSpeed',.05),p('Movement speed','move',.035)],
 [r('Quick Shot','rapid',16,4600,15,520,{speed:800,count:4,interval:90},'Quick sequence of four bolts.'),p('Attack recovery','cooldown',.025)],
 [r('Evasive Shot','shot',30,6500,18,500,{speed:820,classEffect:{mode:'dash',target:'self'}},'Dash away from the aimed direction while firing.'),p('Dodge recovery','dodgeCooldown',.07)],
 [p('Consecutive hit damage','sustained',.045),p('Attack speed during combat','attackSpeed',.04)],
 [z('Arrow Rain','physical',16,12000,34,145,4200,{stat:'dex',statusChance:0},'Repeated arrows fall in the target area.'),p('Sustained attack bonuses','sustained',.055)],
 [m('Unrelenting Volley',{attackSpeed:.20,sustained:.20},'Faster attacks and sustained damage.')]
]);
branch('ranger','traps','Traps',[
 [p('Trap damage','trapDamage',.085),p('Trap radius','trapRadius',.07)],
 [trap('Snare Trap',20,6000,15,85,'root'),p('Trap duration','trapDuration',.15)],
 [trap('Explosive Trap',60,8500,25,95),p('Maximum deployed traps','trapCap',1)],
 [p('Trap cooldown','cd:traps',.05),p('Trapped enemy vulnerability','controlledDamage',.07)],
 [trap('Ambush Mine',45,12000,32,120,'stun'),p('Trap chain reactions','trapChain',.10)],
 [p('Master Trapper','trapChain',.50,'Triggered traps can trigger nearby armed traps.')]
]);
branch('ranger','ammo','Ammunition',[
 [p('Maximum ammunition','resource',.10),p('Reload speed','reloadSpeed',.10)],
 [u('Quick Reload','physical',9000,0,{mode:'restore',refill:100},'Refill ammunition instantly.'),p('Ammunition efficiency','cost',.04)],
 [u('Special Ammunition','physical',10500,20,{mode:'buff',boost:.32,duration:5000},'Temporarily increase attack damage.'),p('Ammo recovery on kill','resourceKill',4)],
 [p('Ammo recovery on critical hit','resourceCrit',3),p('Full-pool bonuses','highResourceDamage',.08)],
 [u('Supply Cache','physical',15000,0,{mode:'restore',refill:65,heal:.10},'Restore ammunition and a little health.'),p('Empty-pool bonuses','lowResourceDamage',.07)],
 [m('Endless Arsenal',{resource:.25,cost:.15},'Increase maximum ammunition and reduce costs.')]
]);
export const CLASS_TREES=branches;
export const SKILL_NODES=Object.fromEntries(branches.flatMap(b=>b.nodes.map(n=>[n.id,n]))) as Record<string,SkillNode>;
export const emptyClassBuild=(kit:Kit):ClassBuild=>({kit,ranks:{},slots:[null,null,null,null]});
export const spentSkillPoints=(b:ClassBuild)=>Object.values(b.ranks).reduce((a,r)=>a+r,0);
export function branchPoints(b:ClassBuild,branch:string,before=7){return Object.entries(b.ranks).reduce((sum,[id,rank])=>{const n=SKILL_NODES[id];return sum+(n?.branch===branch&&n.tier<before?rank:0);},0);}
export function tierAvailable(b:ClassBuild,n:SkillNode){
 return n.kit===b.kit&&branchPoints(b,n.branch,n.tier)>=TIER_REQUIREMENTS[n.tier-1]&&(n.tier===1||Object.keys(b.ranks).some(id=>{const prev=SKILL_NODES[id];return prev?.branch===n.branch&&prev.tier===n.tier-1&&b.ranks[id]>0;}));
}
export function validateClassBuild(value:unknown,budget:number):ClassBuild{
 if(!value||typeof value!=='object')throw Error('Invalid skill build.');
 const b=value as ClassBuild;
 if(!CLASS_KITS.includes(b.kit)||!b.ranks||typeof b.ranks!=='object'||Array.isArray(b.ranks)||!Array.isArray(b.slots)||b.slots.length!==4)throw Error('Invalid skill build.');
 const ranks:Record<string,number>={};
 for(const [id,rank] of Object.entries(b.ranks)){
  const n=Object.hasOwn(SKILL_NODES,id)?SKILL_NODES[id]:undefined;
  if(!n||n.kit!==b.kit||!Number.isInteger(rank)||rank<1||rank>n.maxRank)throw Error('Invalid skill rank.');
  ranks[id]=rank;
 }
 const out={kit:b.kit,ranks,slots:[...b.slots] as ClassBuild['slots']};
 if(spentSkillPoints(out)>budget)throw Error('Not enough ability points.');
 for(const id of Object.keys(ranks))if(!tierAvailable(out,SKILL_NODES[id]))throw Error('A skill prerequisite is missing.');
 const ids=new Set<string>();
 for(const id of out.slots){if(id===null)continue;if(typeof id!=='string'||!ranks[id]||SKILL_NODES[id].kind!=='active'||ids.has(id))throw Error('Equip four distinct unlocked active abilities.');ids.add(id);}
 return out;
}
export function classBonuses(b?:ClassBuild):ClassBonus{
 const result:ClassBonus={};if(!b)return result;
 for(const [id,rank] of Object.entries(b.ranks))for(const [key,v] of Object.entries(SKILL_NODES[id]?.bonus??{}))result[key]=(result[key]??0)+v*rank;
 return result;
}
export function classBonus(l:Loadout,key:string){return l.classBonuses?.[key]??0;}
export function classAbilities(b?:ClassBuild):Array<ClassAbility|undefined>{
 if(!b)return [undefined,undefined,undefined,undefined];
 const bonus=classBonuses(b);
 return b.slots.map(id=>{
  const n=id?SKILL_NODES[id]:undefined,rank=id?b.ranks[id]:0;if(!n?.ability||!rank)return undefined;
  const a=n.ability,scale=1+.20*(rank-1),fx=a.classEffect;
  return {...a,name:n.name,base:Math.round(a.base*scale),cd:Math.round(a.cd*(1-.06*(rank-1))),cost:Math.max(0,Math.round(a.cost*(1-Math.min(.65,(bonus.cost??0)+(bonus['cost:'+n.branch]??0))))),radius:a.radius?Math.round(a.radius*(1+(bonus.area??0)+(a.control?bonus.controlRadius??0:0)+(fx?.mode==='trap'?bonus.trapRadius??0:0))):undefined,range:a.kind==='sweep'?Math.round(a.range*(1+(bonus.area??0)+(a.control?bonus.controlRadius??0:0))):a.range,refill:a.refill?Math.round(a.refill*scale):undefined,classEffect:fx?{...fx,heal:fx.heal?fx.heal*scale:undefined,guard:fx.guard?Math.min(.85,fx.guard*scale):undefined,boost:fx.boost?fx.boost*scale:undefined,refill:fx.refill?Math.round(fx.refill*scale):undefined,duration:fx.duration?Math.round(fx.duration*(1+.12*(rank-1))):undefined}:undefined};
 });
}
export function withClassBuild(loadout:Loadout,build?:ClassBuild):Loadout{
 if(!build)return loadout;
 const bonus=classBonuses(build),defenses={...loadout.defenses};
 defenses.physical=Math.min(10000,(defenses.physical??0)+(bonus.armor??0));
 for(const k of ['fire','frost','lightning','poison','arcane'] as const)defenses[k]=Math.min(10000,(defenses[k]??0)+(bonus.resistance??0));
 return {...loadout,kit:build.kit,classBuild:build,classBonuses:bonus,defenses};
}
