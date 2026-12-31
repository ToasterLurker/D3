import { audio } from './audio.ts';
import { RIFT_BALANCE } from '../shared/rift-run.ts';
import { riftGeometry, environmentName } from '../shared/rift.ts';
import Phaser from 'phaser';
import { Action } from '../shared/protocol.ts';
import type { InputFrame } from '../shared/protocol.ts';
import type { PlayerState } from '../shared/simulation.ts';
import { abilities, abilityCooldown, SLOT_KEYS, slotTriggered, shieldBlock, twoHanded, resourceName, DEFAULT_LOADOUT, PARRY_WINDOW } from '../shared/combat-data.ts';
import type { Loadout, Damage, Weapon } from '../shared/combat-data.ts';
import { telegraphStage, beamRange } from '../shared/combat.ts';
import type { CombatView, CombatEvent, Area, Enemy, Combatant } from '../shared/combat.ts';
import { STATUS_KINDS, STATUS_ELEMENT, stackCount, attackFactor } from '../shared/status.ts';
import type { StatusState } from '../shared/status.ts';

const color:Record<Damage,number>={physical:0xf3e7cb,fire:0xf89b4e,frost:0x85daff,lightning:0xf5d96d,poison:0xa9df67,arcane:0xc496fa};
function statusLabel(statuses:StatusState|undefined,time:number){return STATUS_KINDS.flatMap(k=>{const n=stackCount(statuses,k,time);return n?[k[0].toUpperCase()+k.slice(1)+(n>1?' ×'+n:'')]:[];}).join(' · ');}
const enemyColor={swarmer:0xd95c61,archer:0xe6a558,soldier:0xcb7460,grunt:0xd95c61,shooter:0xe6a558,brute:0xd16c48,caster:0xb680e5,support:0x8ec774,boss:0xe1a74d};
const enemyName={swarmer:'Swarmer',archer:'Archer',soldier:'Soldier',grunt:'Grunt',shooter:'Shooter',brute:'Brute',caster:'Caster',support:'Mender',boss:'Obsidian Warden'};
type Point={x:number;y:number};
type Fx={event:CombatEvent;born:number};
const hud=(id:string)=>document.getElementById(id)!;
function points(a:Area,growth=1):Point[]{
 const r=a.range*growth;
 if(a.shape==='line'){const w=a.width*growth,c=Math.cos(a.angle),s=Math.sin(a.angle);return [{x:a.x-s*w,y:a.y+c*w},{x:a.x+c*r-s*w,y:a.y+s*r+c*w},{x:a.x+c*r+s*w,y:a.y+s*r-c*w},{x:a.x+s*w,y:a.y-c*w}];}
 const n=a.shape==='circle'?48:Math.max(12,Math.ceil(a.width*18)),start=a.shape==='circle'?0:a.angle-a.width,spread=a.shape==='circle'?Math.PI*2:2*a.width;
 const result:Point[]=a.shape==='cone'?[{x:a.x,y:a.y}]:[];
 for(let i=0;i<=n;i++){const theta=start+spread*i/n;result.push({x:a.x+Math.cos(theta)*r,y:a.y+Math.sin(theta)*r});}return result;
}
function dashed(g:Phaser.GameObjects.Graphics,ps:Point[]){
 for(let i=0;i<ps.length;i++){
  const a=ps[i],b=ps[(i+1)%ps.length],d=Math.hypot(b.x-a.x,b.y-a.y);
  for(let j=0;j<d;j+=13){const t=j/d,u=Math.min(d,j+6)/d;g.lineBetween(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t,a.x+(b.x-a.x)*u,a.y+(b.y-a.y)*u);}
 }
}
function polygon(x:number,y:number,r:number,n:number,angle=0){return Array.from({length:n},(_,i)=>({x:x+Math.cos(angle+i*Math.PI*2/n)*r,y:y+Math.sin(angle+i*Math.PI*2/n)*r}));}
function enemyLabel(e:Enemy){if(e.kind==='boss'&&e.bossStyle==='sentinel')return 'Ruin Sentinel';if(e.parentId)return e.kind==='support'?'Mending minion':'Summoned Swarmer';return (e.inner==='archer'?'Ranged '+enemyName[e.kind]:e.inner==='swarmer'?'Swarming '+enemyName[e.kind]:e.inner==='soldier'?'Slashing '+enemyName[e.kind]:e.inner==='brute'?'Slamming '+enemyName[e.kind]:enemyName[e.kind])+(e.element&&e.element!=='physical'?' · '+e.element:'')+(e.tier&&e.tier>1?' · T'+e.tier:'')+(e.modifier?' · '+e.modifier[0].toUpperCase()+e.modifier.slice(1):e.elite?' · Elite':'')+((e.frenzy??0)>0?' ×'+e.frenzy:'');}
function enemyShape(g:Phaser.GameObjects.Graphics,kind:Enemy['kind'],x:number,y:number,r:number,angle:number,fill:number|null,stroke:number,width=2,alpha=1){
 const n=kind==='swarmer'?0:kind==='archer'||kind==='grunt'?3:kind==='soldier'||kind==='shooter'||kind==='support'?4:kind==='brute'?5:kind==='caster'?6:8;
 if(n===0){if(fill!==null)g.fillStyle(fill,1).fillCircle(x,y,r);g.lineStyle(width,stroke,alpha).strokeCircle(x,y,r);}
 else{const ps=polygon(x,y,r,n,angle);if(fill!==null)g.fillStyle(fill,1).fillPoints(ps,true);g.lineStyle(width,stroke,alpha).strokePoints(ps,true);}
}
function bar(g:Phaser.GameObjects.Graphics,x:number,y:number,width:number,ratio:number,fill:number){g.fillStyle(0x171419,.9).fillRoundedRect(x-width/2,y,width,5,2);if(ratio>0)g.fillStyle(fill,1).fillRoundedRect(x-width/2,y,Math.max(1,width*Math.min(1,ratio)),5,2);}
export class CombatVisual{
 view:CombatView|null=null;
 private received=0;
 private seen=0;
 private fx:Fx[]=[];
 private poses=new Map<string,Fx>();
 private parries=new Map<string,Fx>();
 private enemies=new Map<string,{x:number;y:number;label:Phaser.GameObjects.Text}>();
 private floaters:{obj:Phaser.GameObjects.Text;y:number;start:number}[]=[];
 private predictedReady:number[]=[0,0,0,0,0,0];
 private predictedActions=0;
 private predictedKeys=new Map<number,number>();
 private telegraphs:Phaser.GameObjects.Graphics;
 private art:Phaser.GameObjects.Graphics;
 private effects:Phaser.GameObjects.Graphics;
 private self='';
 private lastHud=0;
 constructor(private scene:Phaser.Scene){
  this.telegraphs=scene.add.graphics().setDepth(1);
  this.art=scene.add.graphics().setDepth(2.5);
  this.effects=scene.add.graphics().setDepth(4.5);
 }
 clear(){
  this.view=null;this.seen=0;this.fx=[];this.poses.clear();this.parries.clear();this.predictedReady=[0,0,0,0,0,0];this.predictedActions=0;this.predictedKeys.clear();
  for(const e of this.enemies.values())e.label.destroy();this.enemies.clear();
  for(const f of this.floaters)f.obj.destroy();this.floaters=[];
  this.telegraphs.clear();this.art.clear();this.effects.clear();hud('combat-hud').hidden=true;hud('combat-objective').hidden=true;hud('rift-portal').hidden=true;
 }
 get player(){return this.view?.players.find(p=>p.id===this.self);}
 get time(){return this.view?this.view.time+Math.min(130,performance.now()-this.received)+Math.min(65,(parseInt(hud('latency').textContent??'0')||0)/2):0;}
 receive(v:CombatView,self:string){
  this.view=v;this.self=self;this.received=performance.now();
  const current=new Set(v.enemies.map(e=>e.id));
  for(const [id,e] of this.enemies)if(!current.has(id)){e.label.destroy();this.enemies.delete(id);}
  for(const e of v.enemies)if(!this.enemies.has(e.id)){
   const label=this.scene.add.text(e.x,e.y-e.radius-22,enemyLabel(e),{fontSize:e.kind==='boss'?'13px':'10px',color:'#f4d8c5',backgroundColor:'#17191cbb',padding:{x:3,y:1}}).setOrigin(.5).setDepth(6);
   this.enemies.set(e.id,{x:e.x,y:e.y,label});
  }
  for(const event of v.events)if(event.id>this.seen){
   this.seen=Math.max(this.seen,event.id);if(v.time-event.t<450)audio.event(event,self);
   if(event.kind==='teleport'&&event.actor&&event.targetX!==undefined&&event.targetY!==undefined){const enemy=this.enemies.get(event.actor);if(enemy){enemy.x=event.targetX;enemy.y=event.targetY;}}
   if(event.kind==='parry'&&event.actor){
    const current=this.parries.get(event.actor);
    if(event.actor===self&&current?.event.kind==='parry'&&current.event.id===-1&&current.event.sequence===event.sequence){
     current.event=event;this.predictedKeys.delete(event.sequence!);continue;
    }
    this.addFx(event);continue;
   }
   if(event.actor===self&&event.sequence!==undefined&&event.slot!==undefined){const predicted=this.poses.get(self);if(this.predictedKeys.has(event.sequence)||(predicted&&predicted.event.slot===event.slot&&performance.now()-predicted.born<280)){this.predictedKeys.delete(event.sequence);continue;}}
   this.addFx(event);
  }
  for(const [seq,t] of this.predictedKeys)if(performance.now()-t>1400)this.predictedKeys.delete(seq);
  hud('combat-hud').hidden=false;hud('combat-objective').hidden=false;
 }
 private addFx(event:CombatEvent){
  const born=performance.now(),fx={event,born};this.fx.push(fx);if(this.fx.length>90)this.fx.shift();
  if(event.actor&&['parry','parried','parryFailed'].includes(event.kind))this.parries.set(event.actor,fx);
  if(event.actor&&['swing','shot','burst','line','guard','parry'].includes(event.kind)&&event.slot!==undefined)this.poses.set(event.actor,fx);
  if(['hit','heal','evade','parried','parryFailed','blocked','immune','revive','control'].includes(event.kind)){
   const text=event.kind==='hit'?String(event.amount??0):event.kind==='heal'?'+'+event.amount:event.kind==='control'?(event.controlKind==='stun'?'STUNNED':event.controlKind==='root'?'ROOTED':'KNOCKBACK'):event.kind==='immune'?'IMMUNE':event.kind==='blocked'?'BLOCK':event.kind==='parried'?'SUCCESS':event.kind==='parryFailed'?(event.parryFailure==='early'?'TOO EARLY':event.parryFailure==='late'?'TOO LATE':'MISSED'):event.kind==='evade'?'EVADE':'REVIVED';
   const tint=event.kind==='heal'||event.kind==='revive'?'#9ceca6':event.kind==='parried'?'#61f29b':event.kind==='parryFailed'?'#ff656d':event.kind==='immune'||event.kind==='control'?'#f5d98f':event.kind==='blocked'?'#8bcaff':event.kind==='evade'?'#a8e0f9':event.target===this.self?'#ff8d91':'#fff0d1';
   const y=event.y-(event.kind==='blocked'||event.kind==='immune'||event.kind==='control'?49:30);
   const obj=this.scene.add.text(event.x,y,text,{fontSize:'17px',fontStyle:'bold',color:tint,stroke:'#15191d',strokeThickness:3}).setOrigin(.5).setDepth(7);
   this.floaters.push({obj,y,start:born});if(this.floaters.length>50)this.floaters.shift()?.obj.destroy();
  }
 }
 predict(f:InputFrame,state:PlayerState){
  const p=this.player;if(!p||p.hp<=0||this.view?.run&&(this.view.complete||this.view.run.failed)){this.predictedActions=f.actions;return;}
  const pressed=f.actions&~this.predictedActions;this.predictedActions=f.actions;
  if(state.stunned||(p.stunUntil??0)>this.time||state.blocking||p.reloadUntil>this.time||p.channel)return;
  const slots=abilities(p.loadout),now=performance.now();
  for(const i of [1,2,3,4,5,0]){
   const a=slots[i];
   if(a.kind==='block'||a.kind==='none'||a.kind==='laser'||a.kind==='whirlwind'||!slotTriggered(a,i,f.actions,pressed))continue;
   if(this.predictedReady[i]>now||p.ready[i]>this.time+70||p.resource<a.cost)continue;
   this.predictedReady[i]=now+Math.round(abilityCooldown(p.loadout,a,i)/(a.kind==='parry'?1:attackFactor(p.statuses,this.time)));this.predictedKeys.set(f.sequence,now);
   const angle=state.angle,kind=a.kind==='sweep'?'swing':a.kind==='shot'||a.kind==='reloadShot'||a.kind==='explosive'||a.kind==='rapid'?'shot':a.kind;
   let x=state.x,y=state.y,range=a.range;
   if(kind==='burst'){const d=Math.min(a.range,Math.hypot(f.aimX-x,f.aimY-y));x+=Math.cos(angle)*d;y+=Math.sin(angle)*d;range=a.radius??65;}
   this.addFx({id:-1,t:this.time,kind,x,y,angle,range,width:a.halfAngle??a.radius??0,element:a.element,actor:this.self,slot:i,sequence:f.sequence,shape:kind==='swing'?'cone':kind==='line'?'line':kind==='burst'?'circle':undefined});
   break;
  }
 }
 drawWeapon(g:Phaser.GameObjects.Graphics,id:string,x:number,y:number,angle:number,loadout:Loadout=DEFAULT_LOADOUT){
  const equipped=this.view?.players.find(p=>p.id===id)?.loadout??loadout;
  if(equipped.gear?.armor)g.lineStyle(4,0x84949b,.95).strokeCircle(x,y,13);
  if(equipped.gear?.helmet)g.fillStyle(0xb3c5cb,.95).fillPoints(polygon(x+Math.cos(angle)*6,y+Math.sin(angle)*6,8,5,angle),true);
  if(equipped.gear?.amulet)g.fillStyle(0xf0cc7b,.95).fillCircle(x-Math.cos(angle)*9,y-Math.sin(angle)*9,2);
  const pose=this.poses.get(id),v=pose?Math.min(1,(performance.now()-pose.born)/260):1;
  const draw=(weapon:Weapon,hand:number)=>{
  let a=angle,extension=0;
  if(pose&&v<1&&(twoHanded(equipped.mainHand)||pose.event.slot===hand)){const e=pose.event;if(e.kind==='swing'){const w=e.width&&e.width>=Math.PI?Math.PI:1.4;a=(e.angle??angle)-w+v*2*w;extension=Math.sin(v*Math.PI)*6;}else extension=Math.sin(v*Math.PI)*-8;}
  const c=Math.cos(a),s=Math.sin(a),side={x:-s,y:c},bx=x+c*(14+extension)+side.x*(hand===0?12:-12),by=y+s*(14+extension)+side.y*(hand===0?12:-12);
  if(weapon==='sword'||weapon==='greatsword'){
   const length=weapon==='greatsword'?46:29;
   g.fillStyle(0x3f4e4b,1).fillCircle(bx,by,4);g.lineStyle(5,0xe8e9d5,1).lineBetween(bx,by,bx+c*length,by+s*length);
   g.lineStyle(3,0xb99d66,1).lineBetween(bx+side.x*7,by+side.y*7,bx-side.x*7,by-side.y*7);
   g.fillStyle(0xf8f9e9,1).fillPoints([{x:bx+c*(length+2),y:by+s*(length+2)},{x:bx+c*(length-4)+side.x*3,y:by+s*(length-4)+side.y*3},{x:bx+c*(length-4)-side.x*3,y:by+s*(length-4)-side.y*3}],true);
  }else if(weapon==='crossbow'){
   g.lineStyle(5,0xb49d83,1).lineBetween(bx-c*5,by-s*5,bx+c*23,by+s*23);g.lineStyle(3,0xdcb477,1).lineBetween(bx+c*13+side.x*12,by+s*13+side.y*12,bx+c*13-side.x*12,by+s*13-side.y*12);g.lineStyle(2,0xf5e5b8,1).lineBetween(bx,by,bx+c*24,by+s*24);
  }else if(weapon==='bow'){
   const px=x+c*(27+extension),py=y+s*(27+extension),ends=[{x:px-c*9+side.x*16,y:py-s*9+side.y*16},{x:px+c*7,y:py+s*7},{x:px-c*9-side.x*16,y:py-s*9-side.y*16}];
   g.lineStyle(4,0xdcb477,1).strokePoints(ends);g.lineStyle(1,0xe8e4cc,1).lineBetween(ends[0].x,ends[0].y,ends[2].x,ends[2].y);
   g.lineStyle(2,0xf5e5b8,1).lineBetween(px-c*17,py-s*17,px+c*14,py+s*14);
  }else if(weapon==='shield'||weapon==='buckler'){
   const r=weapon==='shield'?12:8;
   g.fillStyle(0x455c69,1).fillPoints(polygon(bx,by,r,weapon==='shield'?6:8,a),true);
   g.lineStyle(2,0xd0dbe0,1).strokePoints(polygon(bx,by,r,weapon==='shield'?6:8,a),true);
   g.fillStyle(0xa6bac3,1).fillCircle(bx,by,3);
  }else{
   const length=weapon==='wand'?14:27;
   g.lineStyle(5,0xb49d83,1).lineBetween(bx-c*5,by-s*5,bx+c*(length-4),by+s*(length-4));
   const tint=color[equipped.gear?.hands[hand]?.element??(hand===0?equipped.mainElement:equipped.offElement)??'arcane'];
   g.fillStyle(tint,.25).fillCircle(bx+c*length,by+s*length,12+Math.sin(v*Math.PI)*6);
   g.fillStyle(tint,1).fillPoints(polygon(bx+c*length,by+s*length,8,4,a),true);
  }
  };if(!equipped.gear||equipped.gear.hands[0])draw(equipped.mainHand,0);if(equipped.offHand)draw(equipped.offHand,1);
 }
 drawPlayerStatus(g:Phaser.GameObjects.Graphics,id:string,x:number,y:number,dodge=false,angle=0,blocking=false){
  const p=this.view?.players.find(a=>a.id===id);if(!p)return;
  bar(g,x,y-29,39,p.hp/p.maxHp,0x78c98a);
  if(p.channel&&p.channel.until>this.time){
   const a=abilities(p.loadout)[p.channel.slot],tint=color[a.element];
   if(p.channel.kind==='laser'){
    const length=beamRange(x,y,angle,a.range,riftGeometry(this.view?.rift)),ex=x+Math.cos(angle)*length,ey=y+Math.sin(angle)*length;
    g.lineStyle((a.radius??15)*2,tint,.32).lineBetween(x,y,ex,ey);g.lineStyle(10,tint,.95).lineBetween(x,y,ex,ey);g.lineStyle(3,0xffffff,.95).lineBetween(x,y,ex,ey);g.fillStyle(tint,.75).fillCircle(ex,ey,9);
   }else{
    const spin=(this.time-p.channel.start)*.012;
    g.lineStyle(3,tint,.35).strokeCircle(x,y,a.range);
    for(let i=0;i<2;i++){g.lineStyle(9,tint,.85);g.beginPath();g.arc(x,y,a.range,spin+i*Math.PI,spin+i*Math.PI+1.8);g.strokePath();}
   }
  }
  if(p.guardUntil>this.time){g.lineStyle(3,0x9bbdfc,.85).strokeCircle(x,y,24);}
  if(blocking){
   g.fillStyle(0x77b1d8,.10).fillCircle(x,y,25);
   g.lineStyle(3,0x85c3e6,.95).strokeCircle(x,y,27);
  }
  const parry=this.parries.get(id);
  if(parry){
   const age=performance.now()-parry.born,kind=parry.event.kind;
   const arc=(r:number,width:number,tint:number,alpha:number,half=1.12)=>{
    g.lineStyle(width,tint,alpha);g.beginPath();g.arc(x,y,r,angle-half,angle+half);g.strokePath();
   };
   if(kind==='parry'&&!blocking&&p.hp>0&&(id===this.self?age<PARRY_WINDOW:p.parryUntil>this.time)){
    arc(31,10,0x8ed8ff,.28);arc(31,4,0xe9f7ff,1);arc(35,1.5,0xb1e6ff,.85);
   }else if(kind==='parried'&&age<480){
    const t=age/480;arc(31+24*t,7*(1-t)+1,0x52f28b,1-t);arc(31+39*t,2,0xbaffce,(1-t)*.8);
   }else if(kind==='parryFailed'&&age<430){
    const t=age/430;if(t<.3)arc(31+10*t,6,0xff475c,1-t/.3);
    for(let i=0;i<11;i++){
     const a=angle-1.12+i*2.24/10+(i%2?1:-1)*t*.25,r=31+t*(18+i%3*9);
     const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;
     g.fillStyle(0xff5b67,1-t).fillPoints(polygon(px,py,4*(1-t)+1,3,a+t*3),true);
    }
   }
  }
  if((p.stunUntil??0)>this.time)g.lineStyle(3,0xffeb88,.95).strokeCircle(x,y,28);
  if((p.rootUntil??0)>this.time)g.lineStyle(3,0x9ab875,.95).strokeCircle(x,y,24);
  if(p.poisonUntil>this.time||stackCount(p.statuses,'poison',this.time)){g.lineStyle(2,0xa0d16d,.9).strokeCircle(x,y,21);}
  for(const [i,k] of STATUS_KINDS.entries())if(stackCount(p.statuses,k,this.time)){g.fillStyle(color[STATUS_ELEMENT[k]],1).fillCircle(x-15+i*6,y+25,2.8);}
  if(dodge||p.dodgeUntil>this.time){g.lineStyle(2,0x8cdcf6,.75).strokeCircle(x,y,25);}
  if(p.hp<=0){g.lineStyle(4,0xff797d,1).lineBetween(x-13,y-13,x+13,y+13);g.lineBetween(x+13,y-13,x-13,y+13);}
 }
 render(delta:number,state:PlayerState){
  const g=this.art.clear(),tg=this.telegraphs.clear(),eg=this.effects.clear(),v=this.view;if(!v)return;
  const now=performance.now(),time=this.time;
  const lootColors={common:0xd9e4dd,uncommon:0x8bd691,rare:0x86b9ff,epic:0xc9a6ff,legendary:0xffbc71};
  const piles=new Map<string,number>();
  for(const d of v.loot??[]){const k=d.x+':'+d.y,i=piles.get(k)??0;piles.set(k,i+1);const x=d.x+Math.cos(i*2.4)*Math.min(18,i*9),y=d.y+Math.sin(i*2.4)*Math.min(18,i*9),t=d.item.kind==='gem'?0xf5d98f:lootColors[d.item.rarity];g.fillStyle(t,.12).fillCircle(x,y,17);g.lineStyle(2,t,.95).strokeCircle(x,y,9);g.fillStyle(t,.92).fillPoints(polygon(x,y,6,4,Math.PI/4),true);g.lineStyle(1,t,.7).lineBetween(x,y-10,x,y-27);}

  if(v.run?.portal){const {x,y}=v.run.portal,r=30+Math.sin(now/220)*4;g.fillStyle(0x72d8ac,.15).fillCircle(x,y,r+16);g.lineStyle(4,0x8ce1b9,.95).strokeCircle(x,y,r);g.lineStyle(2,0xd3ffe7,.65).strokeCircle(x,y,r-10);for(let j=0;j<6;j++){const a=now/480+j*Math.PI/3;g.fillStyle(0xb2f6d3,.9).fillCircle(x+Math.cos(a)*r,y+Math.sin(a)*r,3);}}
  for(const a of v.hazards??[]){const ps=points(a,telegraphStage(a,time).growth);tg.fillStyle(0x781c26,.68).fillPoints(ps,true);tg.lineStyle(3,0xe54d59,.95).strokePoints(ps,true);}
  for(const e of v.enemies){
   const p=this.enemies.get(e.id);if(!p)continue;
   const amount=1-Math.exp(-delta/50);p.x+=(e.x-p.x)*amount;p.y+=(e.y-p.y)*amount;
   if(e.attack){const a=e.attack,s=telegraphStage(a,time),ps=points(a,s.growth),t=a.healing?0x91d68f:a.parryable&&s.parry?0xffd18b:0xff6d5e;
    if(!a.parryable&&!a.healing){tg.fillStyle(0x781c26,.62).fillPoints(ps,true);tg.lineStyle(3,0xe54d59,.95).strokePoints(ps,true);}
    else if(s.flash){tg.fillStyle(t,.32).fillPoints(ps,true);tg.lineStyle(3,t,.98).strokePoints(ps,true);}
    else {tg.fillStyle(t,.075).fillPoints(ps,true);tg.lineStyle(2,t,s.parry?.95:.85);dashed(tg,ps);}
   }
   const tint=this.fx.some(f=>f.event.kind==='hit'&&f.event.target===e.id&&now-f.born<110)?0xfff6dd:enemyColor[e.kind];
   const elite=e.elite||!!e.modifier,edge=e.element&&e.element!=='physical'?color[e.element]:0xf5dfca;
   g.fillStyle(0x080c0e,.45).fillCircle(p.x+4,p.y+5,e.radius+4);
   if(elite){for(let i=0;i<3;i++)enemyShape(g,e.kind,p.x,p.y,e.radius+5+i*2,e.angle,null,0xffd36e,4,.20-i*.05);}
   if((e.barrierUntil??0)>time&&e.stunUntil<=time){g.fillStyle(0x80bdf7,.14).fillCircle(p.x,p.y,e.radius+12);g.lineStyle(4,0x8dcfff,.95).strokeCircle(p.x,p.y,e.radius+12);}
   if(e.phase){const t=Math.max(0,Math.min(1,(time-e.phase.start)/(e.phase.hitAt-e.phase.start)));tg.fillStyle(0xa178ed,.15).fillCircle(e.phase.x,e.phase.y,e.radius+10);tg.lineStyle(3,0xc9a1ff,.85).strokeCircle(e.phase.x,e.phase.y,(e.radius+10)*t);g.lineStyle(3,0xd9baff,.9).strokeCircle(p.x,p.y,e.radius+8);}
   if(e.kind==='boss')g.lineStyle(2,0xe5ba6b,.8).strokeCircle(p.x,p.y,e.radius+6);
   // Tier rings are outlines, not additional filled shapes.
   for(let i=1;i<Math.min(6,e.tier??1);i++)enemyShape(g,e.kind,p.x,p.y,e.radius+i*4,e.angle,null,edge,1.7,.9);
   if(e.bossStyle==='sentinel'){const ps=polygon(p.x,p.y,e.radius,7,e.angle);g.fillStyle(0x9c7552,1).fillPoints(ps,true);g.lineStyle(3,0xffdca2,.95).strokePoints(ps,true);}else enemyShape(g,e.kind,p.x,p.y,e.radius,e.angle,tint,edge);
   if(e.inner)enemyShape(g,e.inner,p.x,p.y,e.radius*.67,e.angle,0x29262e,0xffead4,1.7);
   if(e.element&&e.element!=='physical'){
    const star=Array.from({length:10},(_,i)=>{const theta=-Math.PI/2+i*Math.PI/5,r=i%2?2.7:6;return {x:p.x+Math.cos(theta)*r,y:p.y+Math.sin(theta)*r};});
    g.fillStyle(color[e.element],1).fillPoints(star,true);
   }else if(!e.inner){
    const c=Math.cos(e.angle),sn=Math.sin(e.angle);
    g.fillStyle(0x26252b,1).fillPoints([{x:p.x+c*6,y:p.y+sn*6},{x:p.x-c*4-sn*3,y:p.y-sn*4+c*3},{x:p.x-c*4+sn*3,y:p.y-sn*4-c*3}],true);
   }
   if(e.kind==='support'){g.lineStyle(3,0xe3ffd5,1).lineBetween(p.x-7,p.y,p.x+7,p.y);g.lineBetween(p.x,p.y-7,p.x,p.y+7);}
   if(e.stunUntil>time){
    g.lineStyle(2,0xfff3af,.9).strokeCircle(p.x,p.y,e.radius+9);
    for(let i=0;i<3;i++){const a=now/180+i*Math.PI*2/3;g.fillStyle(0xffeb88,1).fillPoints(polygon(p.x+Math.cos(a)*(e.radius+11),p.y+Math.sin(a)*(e.radius+11),4,4,a),true);}
   }
   if(e.slowUntil>time)g.lineStyle(2,0x8fdcff,.9).strokeCircle(p.x,p.y,e.radius+3);
   if((e.rootUntil??0)>time)g.lineStyle(3,0x9ab875,.95).strokeCircle(p.x,p.y,e.radius+5);
   const statuses=[statusLabel(e.statuses,time),(e.rootUntil??0)>time?'Rooted':'',e.stunUntil>time?'Stunned':(e.staggerImmuneUntil??0)>time?'Stagger immune':''].filter(Boolean).join(' · ');p.label.setText(enemyLabel(e)+(statuses?'\n'+statuses:''));p.label.setPosition(p.x,p.y-e.radius-26-(statuses?5:0));bar(g,p.x,p.y-e.radius-12,e.kind==='boss'?85:42,e.hp/e.maxHp,0xe87472);
  }
  for(const p of v.projectiles){
   const dt=Math.min(90,now-this.received)/1000,x=p.x+Math.cos(p.angle)*p.speed*dt,y=p.y+Math.sin(p.angle)*p.speed*dt,t=color[p.element];
   g.lineStyle(p.element==='physical'?3:6,t,.75).lineBetween(x-Math.cos(p.angle)*21,y-Math.sin(p.angle)*21,x,y);
   g.fillStyle(t,1).fillCircle(x,y,p.radius);if(p.hostile)g.lineStyle(2,0xff625d,.95).strokeCircle(x,y,p.radius+2);if(p.element!=='physical')g.fillStyle(t,.18).fillCircle(x,y,p.radius+7);
  }
  this.fx=this.fx.filter(f=>now-f.born<650);
  for(const {event:e,born} of this.fx){
   const progress=(now-born)/650,t=e.element?color[e.element]:0xe1e6cf,alpha=1-progress;
   if(e.kind==='chain'&&e.targetX!==undefined&&e.targetY!==undefined){
    const dx=e.targetX-e.x,dy=e.targetY-e.y,dist=Math.hypot(dx,dy)||1;g.lineStyle(1,t,alpha);const path=[{x:e.x,y:e.y}];for(let i=1;i<6;i++){const f=i/6,offset=(i%2?1:-1)*7;path.push({x:e.x+dx*f-dy/dist*offset,y:e.y+dy*f+dx/dist*offset});}path.push({x:e.targetX,y:e.targetY});eg.lineStyle(7,0xe8c84f,alpha*.35).strokePoints(path);eg.lineStyle(2,0xfff4b1,alpha).strokePoints(path);
   }else if(e.kind==='teleport'&&e.targetX!==undefined&&e.targetY!==undefined){eg.lineStyle(3,0xc9a1ff,alpha).strokeCircle(e.x,e.y,15+progress*22);eg.strokeCircle(e.targetX,e.targetY,15+progress*22);
   }else if(e.kind==='summon'||e.kind==='barrier'){eg.lineStyle(3,e.kind==='barrier'?0x8dcfff:0xb6a1f5,alpha).strokeCircle(e.x,e.y,12+progress*30);
   }else if(e.kind==='swing'){
    const a=e.angle??0,w=e.width??1,r=e.range??82;
    eg.lineStyle(10,t,alpha*.75);eg.beginPath();eg.arc(e.x,e.y,r*(.65+progress*.35),a-w,a+w);eg.strokePath();
    eg.lineStyle(2,0xffffff,alpha*.9);eg.beginPath();eg.arc(e.x,e.y,r*(.66+progress*.35),a-w,a+w);eg.strokePath();
   }else if(e.kind==='burst'||e.kind==='line'||e.kind==='enemyHit'){
    const area:Area={shape:e.shape??'circle',x:e.x,y:e.y,angle:e.angle??0,range:e.range??60,width:e.width??0};
    const ps=points(area,1);eg.fillStyle(t,alpha*.23).fillPoints(ps,true);eg.lineStyle(3,t,alpha).strokePoints(ps,true);
    if(area.shape==='circle')eg.lineStyle(3,t,alpha*.65).strokeCircle(e.x,e.y,area.range*progress);
   }else if(e.kind==='shot'){
    const angle=e.angle??0;eg.lineStyle(4,t,alpha).lineBetween(e.x+Math.cos(angle)*28,e.y+Math.sin(angle)*28,e.x+Math.cos(angle)*(45+progress*30),e.y+Math.sin(angle)*(45+progress*30));
   }else if(e.kind==='death'){eg.lineStyle(3,0xeeb2a0,alpha).strokeCircle(e.x,e.y,15+progress*30);}
   else if(e.kind==='guard'||e.kind==='revive'){eg.lineStyle(3,0x9ddae8,alpha).strokeCircle(e.x,e.y,22+progress*27);}
  }
  this.floaters=this.floaters.filter(f=>{const p=(now-f.start)/800;if(p>=1){f.obj.destroy();return false;}f.obj.setY(f.y-p*42).setAlpha(1-p);return true;});
  for(const [id,f] of this.parries)if(now-f.born>650)this.parries.delete(id);
  for(const [id,f] of this.poses)if(now-f.born>400)this.poses.delete(id);
  if(now-this.lastHud>=75){this.lastHud=now;this.updateHud(state);}
 }
 private updateHud(state:PlayerState){
  const p=this.player,v=this.view;if(!p||!v)return;
  const t=this.time,slots=abilities(p.loadout);
  hud('health-value').textContent=Math.ceil(p.hp)+' / '+p.maxHp;
  hud('health-fill').style.width=100*p.hp/p.maxHp+'%';
  hud('resource-label').textContent=resourceName(p.loadout.kit);
  hud('resource-value').textContent=Math.floor(p.resource)+' / '+p.maxResource;
  hud('resource-fill').style.width=100*p.resource/p.maxResource+'%';
  hud('resource-fill').style.background=p.loadout.kit==='warrior'?'#dc8163':p.loadout.kit==='ranger'?'#e0b568':'#78a6eb';
  const run=v.run,terminal=v.complete||!!run?.failed;
  const progress=run?Math.min(100,Math.floor(100*run.killed/run.target)):0;
  const remaining=run?.remainingMs===undefined?undefined:Math.max(0,Math.ceil(run.remainingMs/1000));
  const timer=remaining===undefined?'':` · ${Math.floor(remaining/60)}:${String(remaining%60).padStart(2,'0')}`;
  const title=run?`${run.mode==='challenge'?'Challenge':'Standard'} T${run.tier}${timer}`:environmentName(v.rift);
  const boss=v.enemies.find(e=>e.kind==='boss');
  hud('rift-objective').textContent=v.complete?'RIFT CLEARED · Return portal open':run?.failed?'TIME EXPIRED · Return to hub':v.bossSpawned?`${title} · ${boss?.bossStyle==='sentinel'?'Ruin Sentinel':'Obsidian Warden'}`:run?`${title} · ${progress}%`:`${v.rift?'CRYPT RIFT':'TEST ENCOUNTER'} · ${v.enemies.filter(e=>!e.parentId).length} remaining`;
  hud('rift-progress').hidden=!run||terminal||v.bossSpawned;hud('rift-progress-fill').style.width=progress+'%';
  const portal=run?.portal;hud('rift-portal').hidden=!portal||Math.hypot(portal.x-state.x,portal.y-state.y)>RIFT_BALANCE.portalRadius-12;

  for(let i=0;i<2;i++){
   const button=hud('skill-'+i),a=slots[i],left=Math.max(0,p.ready[i]-t);
   button.querySelector('.skill-name')!.textContent=a.name;button.querySelector('.skill-state')!.textContent=a.kind==='none'?'—':p.channel?.slot===i?'Channeling':a.kind==='block'?(state.blocking?'Blocking':Math.round(shieldBlock(p.loadout)*100)+'% · Hold'):left>0?(left/1000).toFixed(1)+'s':a.cost?String(a.cost):'Ready';
   button.classList.toggle('unready',a.kind==='none'||(a.kind!=='block'&&(state.blocking||!!p.channel||left>0||p.resource<a.cost||p.reloadUntil>t))||p.hp<=0||state.stunned||terminal);
   button.style.setProperty('--skill-accent','#'+color[a.element].toString(16).padStart(6,'0'));
   button.title=SLOT_KEYS[i]+' · '+a.name+(a.cost?' · '+a.cost+' '+resourceName(p.loadout.kit):'');
  }
  const dodge=state.dodge;
  hud('dodge-state').textContent=state.stunned||state.rooted?'Locked':dodge?dodge.charges+'/'+dodge.max+(dodge.charges<dodge.max?' · '+((dodge.rechargeTicks-dodge.recharge)/60).toFixed(1)+'s':''):'—';
  hud('potion-state').textContent=p.potionAt>t?((p.potionAt-t)/1000).toFixed(1)+'s':'Ready';
  hud('reload-button').hidden=p.loadout.kit!=='ranger';hud('reload-state').textContent=p.reloadUntil>t?((p.reloadUntil-t)/1000).toFixed(1)+'s':'Reload';
  hud('combat-status').textContent=p.hp<=0?'Downed · respawn '+Math.max(0,(5000-(t-(p.deadAt??t)))/1000).toFixed(1)+'s'+(p.revive>0?' · being revived':''):state.stunned?'Stunned · actions locked':state.rooted?'Rooted · movement locked':state.blocking?'Blocking · 50% movement':p.channel?.kind==='laser'?'Laser · move or dodge to cancel':p.channel?.kind==='whirlwind'?'Whirlwind · dodge to cancel':p.reloadUntil>t?'Reloading · abilities locked':p.poisonUntil>t?'Poisoned':v.complete?'Practice complete':p.guardUntil>t?'Guarded':'';
  const statuses=statusLabel(p.statuses,t);if(statuses)hud('combat-status').textContent=[hud('combat-status').textContent,statuses].filter(Boolean).join(' · ');
 }
}
