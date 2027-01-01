import { LOOT_RULES } from '../shared/loot.ts';
import { RIFT_BALANCE } from '../shared/rift-run.ts';
import Phaser from 'phaser';
import './style.css';
import { coverZoom } from './viewport.ts';
import { Network } from './network.ts';
import { CombatVisual } from './combat-visual.ts';
import { DEFAULT_LOADOUT } from '../shared/combat-data.ts';
import type { Presence } from '../shared/multiplayer.ts';
const net=new Network();
import { HUB_STATIONS, nearestStation, nearStation } from '../shared/hub.ts';
import type { HubStation } from '../shared/hub.ts';
import { drawHubDecor } from './hub-visual.ts';
import { ARENA } from '../shared/arena.ts';
import type { ArenaGeometry } from '../shared/arena.ts';
import { riftGeometry, RIFT_RULES, environmentName } from '../shared/rift.ts';
import type { RiftGeometry } from '../shared/rift.ts';
import { Action, FIXED_DT, PROTOCOL_VERSION } from '../shared/protocol.ts';
import type { InputFrame } from '../shared/protocol.ts';
import { createPlayer, stepPlayer, canOccupy } from '../shared/simulation.ts';
import type { PlayerState } from '../shared/simulation.ts';
import { PredictionHistory } from '../shared/prediction.ts';

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error('Missing UI: ' + id);
  return el as T;
};
const BUILD_VERSION = '0.5.6';
$('version').textContent = 'v' + BUILD_VERSION;
$('protocol').textContent = 'v' + PROTOCOL_VERSION;

type Feedback = { time: number; angle: number; color: number; x: number; y: number; secondary: boolean };
class ArenaScene extends Phaser.Scene {
  private state: PlayerState = createPlayer();
  private avatar!: Phaser.GameObjects.Graphics;
  private effects!: Phaser.GameObjects.Graphics;
  private debugArt!: Phaser.GameObjects.Graphics;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private seq = 0;
  private acc = 0;
  private aim: { x: number; y: number } = { x: ARENA.spawn.x + 200, y: ARENA.spawn.y };
  private touchTarget: { x: number; y: number } | null = null;
  private pointerInside = false;
  private feedback: Feedback[] = [];
  private lastInput = 'READY';
  private lastFeedbackAt = 0;
  private debug = false;
  private uiTime = 0;
  private others = new Map<string,{target:Presence;current:PlayerState;name:Phaser.GameObjects.Text}>();
  private remoteArt!:Phaser.GameObjects.Graphics;
  private prediction=new PredictionHistory();
  private visualOffset={x:0,y:0};
  private combat!:CombatVisual;
  private terrain:ArenaGeometry=ARENA;
  private floor!:Phaser.GameObjects.Graphics;
  private actionPulse=0;
  private touchActions=0;
  private portalPressed=false;
  private hubLabels:Phaser.GameObjects.Text[]=[];

  constructor() { super('arena'); }
  create() {
    this.cameras.main.setBackgroundColor('#141b20');
    this.cameras.main.setBounds(0, 0, ARENA.width, ARENA.height);
    this.drawArena();
    this.avatar = this.add.graphics().setDepth(3);
    this.remoteArt = this.add.graphics().setDepth(2);
    this.effects = this.add.graphics().setDepth(4);
    this.debugArt = this.add.graphics().setDepth(5);
    this.combat=new CombatVisual(this);
    $('rift-portal').addEventListener('click',()=>net.command('portal'));
    const keyboard = this.input.keyboard!;
    this.keys = keyboard.addKeys('W,A,S,D,UP,DOWN,LEFT,RIGHT,SPACE,Q,R,E',false) as Record<string, Phaser.Input.Keyboard.Key>;
    const actionKeys:Record<string,number>={Space:Action.Dodge,KeyQ:Action.Potion,KeyR:Action.Reload,KeyE:Action.Interact,Digit1:Action.Ability1,Digit2:Action.Ability2,Digit3:Action.Ability3,Digit4:Action.Ability4};
    window.addEventListener('keydown',e=>{
      if(e.code==='KeyI'&&!e.repeat&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName??'')){e.preventDefault();net.closeMenu();net.classPanel.close();net.inventoryPanel.toggle();return;}
      if(e.code==='KeyK'&&!e.repeat&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName??'')){e.preventDefault();net.closeMenu();net.inventoryPanel.close();net.classPanel.toggle();return;}
      if(document.querySelector('dialog[open]')||['INPUT','SELECT','TEXTAREA','BUTTON'].includes(document.activeElement?.tagName??'')||!actionKeys[e.code])return;
      if(net.world?.room!=='hub'||e.code==='KeyE'){e.preventDefault();if(!e.repeat)this.actionPulse|=actionKeys[e.code];}
    });
    for(const button of document.querySelectorAll<HTMLButtonElement>('#combat-controls button[data-action]')){
      const action=Number(button.dataset.action);
      button.addEventListener('pointerdown',e=>{e.preventDefault();this.actionPulse|=action;this.touchActions|=action;button.setPointerCapture(e.pointerId);});
      const release=()=>{this.touchActions&=~action;};
      button.addEventListener('pointerup',release);button.addEventListener('pointercancel',release);button.addEventListener('lostpointercapture',release);
    }
    const canvas = this.game.canvas;
    canvas.setAttribute('aria-label', 'Top-down geometric test arena');
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      this.pointerInside = true;
      if (p.wasTouch && p.isDown) this.touchTarget = this.worldPoint(p);
    });
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      $('game').focus({preventScroll:true});
      this.pointerInside = true;
      if (p.wasTouch) {
        this.touchTarget = this.worldPoint(p);
        this.aim = this.touchTarget;
        return;
      }
      if (p.button !== 0 && p.button !== 2) return;
      const secondary = p.button === 2;
      this.actionPulse|=secondary?Action.Secondary:Action.Primary;
      const position = this.worldPoint(p);
      this.aim = position;
      const angle = Math.atan2(position.y-this.state.y, position.x-this.state.x);
      if(net.world?.room==='hub'||!net.world)this.feedback.push({time:this.time.now,angle,color:secondary?0xdaa66c:0x7be3c3,x:this.state.x,y:this.state.y,secondary});
      if (this.feedback.length>12) this.feedback.shift();
      this.lastInput = secondary ? 'SECONDARY' : 'PRIMARY';
      this.lastFeedbackAt = this.time.now;
    });
    this.input.on('gameout', () => { this.pointerInside = false; });
    this.game.events.on(Phaser.Core.Events.BLUR, () => {
      keyboard.resetKeys();this.actionPulse=0;this.touchActions=0;
      this.touchTarget = null;
      this.pointerInside = false;
    });
    this.scale.on(Phaser.Scale.Events.RESIZE, this.resizeView, this);
    const parent = $('game');
    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, parent.clientWidth), h = Math.max(1, parent.clientHeight);
      if (w !== this.scale.gameSize.width || h !== this.scale.gameSize.height) this.scale.resize(w, h);
    });
    resizeObserver.observe(parent);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      resizeObserver.disconnect();
      this.scale.off(Phaser.Scale.Events.RESIZE, this.resizeView, this);
    });
    this.resizeView();
    $('reset').addEventListener('click', () => {
      if(net.world)return;
      this.state = createPlayer();
      this.aim = {x:this.state.x+200,y:this.state.y};
      this.touchTarget = null;
      this.feedback = [];
      this.lastInput = 'READY';
      this.lastFeedbackAt = 0;
      this.cameras.main.centerOn(this.state.x,this.state.y);
      $('game').focus({preventScroll:true});
    });
    $('debug-toggle').addEventListener('click', () => {
      this.debug = !this.debug;
      $('debug-toggle').setAttribute('aria-pressed', String(this.debug));$('debug-overlay').hidden=!this.debug;
    });
    net.onWorld=(w,previous)=>{
      const own=w.players.find(p=>p.id===w.self.id);
      if(own&&(!previous||previous.room!==w.room)){this.terrain=riftGeometry(w.rift);this.drawArena();this.cameras.main.setBounds(0,0,this.terrain.width,this.terrain.height);this.state={x:own.x,y:own.y,angle:own.angle,dodge:own.dodge,downed:own.downed,blockMask:own.blockMask,blocking:own.blocking,moveFactor:own.moveFactor,stunned:own.stunned,rooted:own.rooted};this.combat.clear();this.actionPulse=0;this.touchActions=0;this.touchTarget=null;this.prediction.clear();this.visualOffset={x:0,y:0};this.feedback=[];this.resizeView();}
      const ids=new Set(w.players.filter(p=>p.id!==w.self.id).map(p=>p.id));
      for(const [id,r] of this.others)if(!ids.has(id)){r.name.destroy();this.others.delete(id);}
      for(const p of w.players)if(p.id!==w.self.id)this.updateRemote(p);
      $('world-title').textContent=w.room==='hub'?'Shared hub':w.rift?environmentName(w.rift)+' Rift':'Combat arena';
      $('room-label').textContent=w.room==='hub'?'SHARED HUB':w.rift?(environmentName(w.rift)+' RIFT').toUpperCase():'COMBAT ARENA';
      $<HTMLButtonElement>('reset').hidden=true;
    };
    net.onPosition=(p,sequence)=>{
      if(p.id===net.world?.self.id){
        const corrected=this.prediction.reconcile(p,sequence,this.terrain);
        if(!corrected)return;
        // The replayed state is immediately authoritative for collision, while
        // minor visual corrections fade independently of player input.
        const dx=this.state.x+this.visualOffset.x-corrected.x;
        const dy=this.state.y+this.visualOffset.y-corrected.y;
        this.visualOffset=Math.hypot(dx,dy)<=40?{x:dx,y:dy}:{x:0,y:0};
        this.state={x:corrected.x,y:corrected.y,angle:corrected.stunned?corrected.angle:this.state.angle,dodge:corrected.dodge,downed:corrected.downed,blockMask:corrected.blockMask,blocking:corrected.blocking,moveFactor:corrected.moveFactor,stunned:corrected.stunned,rooted:corrected.rooted};
      }
      else this.updateRemote(p);
    };
    net.onCombat=(v)=>{if(net.world){this.combat.receive(v,net.world.self.id);const own=v.players.find(p=>p.id===net.world?.self.id);if(own){this.state.downed=own.hp<=0;this.state.stunned=(own.stunUntil??0)>v.time;this.state.rooted=(own.rootUntil??0)>v.time;}}};
    net.onDisconnect=()=>{this.terrain=ARENA;this.drawArena();this.cameras.main.setBounds(0,0,ARENA.width,ARENA.height);this.state=createPlayer();this.combat.clear();this.state.dodge=undefined;this.state.downed=false;this.state.blockMask=0;this.state.blocking=false;this.state.moveFactor=1;this.state.stunned=false;this.state.rooted=false;
      for(const r of this.others.values())r.name.destroy();this.others.clear();this.prediction.clear();this.visualOffset={x:0,y:0};this.resizeView();
      $('world-title').textContent='Offline practice';$('room-label').textContent='OFFLINE';
      $<HTMLButtonElement>('reset').hidden=false;
    };
    void net.connect();
    this.renderPlayer();
    $('loading').hidden = true;
  }
  private resizeView() {
    // Fill the viewport with world geometry, never the empty space outside the map.
    const w = this.scale.gameSize.width;
    const h = this.scale.gameSize.height;
    const zoom = coverZoom(w, h, this.terrain);
    this.cameras.main.setZoom(zoom);
    this.cameras.main.centerOn(this.state.x, this.state.y);
  }
  private worldPoint(p: Phaser.Input.Pointer) {
    const point = this.cameras.main.getWorldPoint(p.x,p.y);
    return {x:point.x,y:point.y};
  }
  private drawArena() {
    for(const label of this.hubLabels)label.destroy();this.hubLabels=[];
    const arena=this.terrain,ruins=net.world?.rift?.environment==='ruins'&&arena!==ARENA;
    const g=this.floor??(this.floor=this.add.graphics().setDepth(0));g.clear();
    g.fillStyle(ruins?0x29352f:0x202a30,1).fillRect(0,0,arena.width,arena.height);
    g.lineStyle(1,ruins?0x3c4b3d:0x334047,0.65);
    for(let x=0;x<=arena.width;x+=40) g.lineBetween(x,0,x,arena.height);
    for(let y=0;y<=arena.height;y+=40) g.lineBetween(0,y,arena.width,y);
    // Outer physical boundary.
    g.fillStyle(0x11191d,1);
    g.fillRect(0,0,arena.width,arena.wall);
    g.fillRect(0,arena.height-arena.wall,arena.width,arena.wall);
    g.fillRect(0,0,arena.wall,arena.height);
    g.fillRect(arena.width-arena.wall,0,arena.wall,arena.height);
    g.lineStyle(2,0x53635e,1).strokeRect(arena.wall,arena.wall,arena.width-2*arena.wall,arena.height-2*arena.wall);
    if(arena!==ARENA){
      const map=arena as RiftGeometry,size=RIFT_RULES.size;
      // Deliberately subdued geometric crypt styling; paths and walls are readable.
      for(const c of map.chunks){
        const {x,y}=c.center;
        g.fillStyle(c.id===map.spawnChunk?0x435e56:c.id===map.bossChunk?0x694c52:0x3a4349,.11).fillRect(c.col*size+28,c.row*size+28,size-56,size-56);
        g.lineStyle(1,0x65716d,ruins?.07:.24).strokeRect(c.col*size+49,c.row*size+49,size-98,size-98);
        if(c.id===map.spawnChunk||c.id===map.bossChunk){
          const color=c.id===map.spawnChunk?0x6ea58d:0x977071;
          g.lineStyle(2,color,.65).strokeCircle(x,y,80);g.lineStyle(1,color,.35).strokeCircle(x,y,61);
          for(let i=0;i<8;i++){const a=i*Math.PI/4;g.lineBetween(x+Math.cos(a)*84,y+Math.sin(a)*84,x+Math.cos(a)*98,y+Math.sin(a)*98);}
        }
      }
      for(const o of map.obstacles){
        g.fillStyle(0x10171b,.45).fillRect(o.x+4,o.y+5,o.width,o.height);
        g.fillStyle(ruins?0x57584b:0x354049,1).fillRect(o.x,o.y,o.width,o.height);
        g.lineStyle(2,0x65716f,.85).strokeRect(o.x,o.y,o.width,o.height);
        if(o.width>35&&o.height>35)g.lineStyle(1,0x4d5e60,.6).strokeRect(o.x+6,o.y+6,o.width-12,o.height-12);
      }
      return;
    }
    // Central training circle and subtle directional floor markers.
    g.lineStyle(2,0x48665e,0.68).strokeCircle(700,460,122);
    g.lineStyle(1,0x46625b,0.5).strokeCircle(700,460,100);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      g.lineStyle(i%3===0?3:1,0x6c8a80,0.65);
      g.lineBetween(700+Math.cos(a)*124,460+Math.sin(a)*124,700+Math.cos(a)*(i%3===0?138:130),460+Math.sin(a)*(i%3===0?138:130));
    }
    g.lineStyle(1,0x56746b,0.42);
    g.lineBetween(550,460,615,460);g.lineBetween(785,460,850,460);g.lineBetween(700,310,700,375);g.lineBetween(700,545,700,610);
    for(const o of arena.obstacles){
      g.fillStyle(0x10171b,0.45).fillRoundedRect(o.x+5,o.y+8,o.width,o.height,5);
      g.fillStyle(0x35434a,1).fillRect(o.x,o.y,o.width,o.height);
      g.lineStyle(2,0x60716f,1).strokeRect(o.x,o.y,o.width,o.height);
      g.lineStyle(1,0x4d5e60,0.6).strokeRect(o.x+6,o.y+6,o.width-12,o.height-12);
      g.fillStyle(0x899992,0.7).fillRect(o.x+8,o.y+8,13,3);
    }
    for(const b of [{x:490,y:350},{x:910,y:350},{x:490,y:570},{x:910,y:570}]){
      g.lineStyle(1,0x72847e,0.7).strokeCircle(b.x,b.y,15);
      g.lineStyle(1,0x72847e,0.5).lineBetween(b.x-21,b.y,b.x+21,b.y);
      g.lineBetween(b.x,b.y-21,b.x,b.y+21);
    }
    if(net.world?.room==='hub'){
      drawHubDecor(g);
      for(const station of HUB_STATIONS)this.hubLabels.push(this.add.text(station.x,station.y+44,station.name,{fontSize:'13px',fontStyle:'bold',color:'#'+station.color.toString(16).padStart(6,'0'),backgroundColor:'#142026dd',padding:{x:7,y:4}}).setOrigin(.5,0).setDepth(1));
      this.hubLabels.push(this.add.text(700,532,'Waystone',{fontSize:'13px',color:'#a4dfcc',backgroundColor:'#142026dd',padding:{x:7,y:4}}).setOrigin(.5,0).setDepth(1));
    }
  }
  private interactStation(station:HubStation){
    if(net.world?.room!=='hub'||!nearStation(this.state,station.id))return;
    this.touchTarget=null;net.flushIfDue();
    if(station.id==='stash'){net.inventoryPanel.setStashNearby(true);net.inventoryPanel.open('stash');}
    else if(station.id==='merchant'||station.id==='jeweler')net.inventoryPanel.open('shop');
    else if(station.id==='blacksmith')net.inventoryPanel.open('equipment');
    else net.openMenu('party');
  }
  private frame(): InputFrame {
    const editing=!!document.querySelector('dialog[open]')||['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName??'');
    const down = (...names: string[]) => !editing&&names.some(k=>this.keys[k]?.isDown);
    let mx=Number(down('D','RIGHT'))-Number(down('A','LEFT'));
    let my=Number(down('S','DOWN'))-Number(down('W','UP'));
    if(mx || my || editing) this.touchTarget=null;
    if(editing){this.touchActions=0;this.actionPulse=0;}
    if(this.touchTarget){
      const dx=this.touchTarget.x-this.state.x,dy=this.touchTarget.y-this.state.y;
      const d=Math.hypot(dx,dy);
      if(d<ARENA.radius/2){this.touchTarget=null;}
      else {mx=dx/d;my=dy/d;this.aim={...this.touchTarget};}
    }
    if(this.pointerInside && !this.input.activePointer.wasTouch) this.aim=this.worldPoint(this.input.activePointer);
    const p=this.input.activePointer;
    const inBattle=!!net.world&&net.world.room!=='hub';
    let actions=0;
    if(inBattle&&!editing){
      actions=this.actionPulse|this.touchActions;
      if(!p.wasTouch&&this.pointerInside)actions|=(p.leftButtonDown()?Action.Primary:0)|(p.rightButtonDown()?Action.Secondary:0);
      
      if(down('SPACE'))actions|=Action.Dodge;if(down('Q'))actions|=Action.Potion;if(down('R'))actions|=Action.Reload;if(down('E'))actions|=Action.Interact;
    }
    const inHub=net.world?.room==='hub',station=inHub?nearestStation(this.state):undefined;
    net.inventoryPanel.setStashNearby(!!inHub&&nearStation(this.state,'stash'));
    const interact=!!(actions&Action.Interact)||!!(inHub&&!editing&&(down('E')||this.actionPulse&Action.Interact));
    const hubButton=$<HTMLButtonElement>('hub-interact');hubButton.hidden=!station;
    if(station){const caption='Use '+station.name+' · E';if(hubButton.textContent!==caption)hubButton.textContent=caption;hubButton.onclick=()=>this.interactStation(station);if(interact&&!this.portalPressed)this.interactStation(station);}
    const portal=this.combat.view?.run?.portal;
    const loot=(this.combat.view?.loot??[]).filter(d=>Math.hypot(d.x-this.state.x,d.y-this.state.y)<=LOOT_RULES.pickupRadius).sort((a,b)=>Math.hypot(a.x-this.state.x,a.y-this.state.y)-Math.hypot(b.x-this.state.x,b.y-this.state.y))[0];
    const pickup=$('loot-pickup') as HTMLButtonElement;pickup.hidden=!loot||!!this.state.downed;pickup.textContent=loot?'Pick up '+loot.item.name+' · E':'';pickup.onclick=()=>{if(loot)net.command('pickup',{id:loot.id});};
    if(loot&&interact&&!this.portalPressed&&!this.state.downed)net.command('pickup',{id:loot.id});
    if(!loot&&portal&&interact&&!this.portalPressed&&Math.hypot(portal.x-this.state.x,portal.y-this.state.y)<=RIFT_BALANCE.portalRadius-12){net.flushIfDue();net.command('portal');}
    this.portalPressed=interact;
    this.actionPulse=0;
    return {version:PROTOCOL_VERSION,sequence:this.seq++,moveX:mx,moveY:my,aimX:this.aim.x,aimY:this.aim.y,actions};
  }
  update(time:number,delta:number) {
    this.acc += Math.min(delta/1000,0.1);
    let frame: InputFrame | null=null;
    while(this.acc>=FIXED_DT){
      frame=this.frame();
      this.state=stepPlayer(this.state,frame,FIXED_DT,this.terrain);
      this.combat.predict(frame,this.state);
      if(net.input(frame))this.prediction.record(frame);
      this.acc-=FIXED_DT;
    }
    net.flushIfDue();
    const decay=Math.exp(-delta/45);
    this.visualOffset.x*=decay;this.visualOffset.y*=decay;
    if(!canOccupy(this.state.x+this.visualOffset.x,this.state.y+this.visualOffset.y,ARENA.radius,this.terrain))this.visualOffset={x:0,y:0};
    this.cameras.main.centerOn(this.state.x+this.visualOffset.x,this.state.y+this.visualOffset.y);
    this.renderPlayer();
    this.renderRemote(delta);
    this.combat.render(delta,this.state);
    this.renderEffects(time);
    this.debugArt.clear();
    if(this.debug){
      this.debugArt.lineStyle(1,0xf1c46a,0.9).strokeCircle(this.state.x,this.state.y,ARENA.radius);
      this.debugArt.lineStyle(1,0xf1c46a,0.6).lineBetween(this.state.x,this.state.y,this.aim.x,this.aim.y);
      this.terrain.obstacles.forEach(r=>this.debugArt.strokeRect(r.x,r.y,r.width,r.height));
    }
    if(time-this.uiTime>90){
      this.uiTime=time;
      $('fps').textContent=Math.round(this.game.loop.actualFps)+' FPS';
      $('coordinate').textContent='X '+Math.round(this.state.x)+' · Y '+Math.round(this.state.y);
      $('facing').textContent=Math.round((this.state.angle*180/Math.PI+360)%360)+'°';
      $('movement-status').textContent=frame&&Math.hypot(frame.moveX,frame.moveY)>0.01?'Moving':'Idle';
      $('input-status').textContent=time-this.lastFeedbackAt<500?this.lastInput:'READY';
    }
  }
  private updateRemote(p:Presence){
    const existing=this.others.get(p.id);
    if(existing){existing.target=p;existing.name.setText(p.name);return;}
    const name=this.add.text(p.x,p.y-33,p.name,{fontSize:'11px',color:'#ecf2f0',backgroundColor:'#172024bb',padding:{x:3,y:2}}).setOrigin(0.5).setDepth(6);
    this.others.set(p.id,{target:p,current:{x:p.x,y:p.y,angle:p.angle},name});
  }
  private renderRemote(delta:number){
    const g=this.remoteArt.clear(),alpha=1-Math.exp(-delta/40);
    for(const r of this.others.values()){
      const p=r.current,t=r.target;
      p.x+=(t.x-p.x)*alpha;p.y+=(t.y-p.y)*alpha;p.angle=t.angle;
      g.fillStyle(0x0a1014,0.36).fillCircle(p.x+3,p.y+5,ARENA.radius+6);
      g.fillStyle(parseInt(t.color.slice(1),16),1).fillCircle(p.x,p.y,ARENA.radius);
      g.lineStyle(2,0xc7e2db,0.9).strokeCircle(p.x,p.y,ARENA.radius);
      this.combat.drawWeapon(g,t.id,p.x,p.y,p.angle);
      this.combat.drawPlayerStatus(g,t.id,p.x,p.y,!!t.dodge?.ticks,p.angle,!!t.blocking);
      r.name.setPosition(p.x,p.y-33);
    }
  }
  private renderPlayer(){
    const {angle}=this.state;
    const x=this.state.x+this.visualOffset.x,y=this.state.y+this.visualOffset.y;
    const g=this.avatar.clear();
    g.fillStyle(0x0a1014,0.36).fillCircle(x+3,y+5,ARENA.radius+6);
    g.lineStyle(2,0x70d1ad,0.27).strokeCircle(x,y,ARENA.radius+6);
    g.fillStyle(net.world?parseInt(net.world.self.color.slice(1),16):0x63bda6,1).fillCircle(x,y,ARENA.radius);
    g.lineStyle(2,0xc7f5e6,1).strokeCircle(x,y,ARENA.radius);
    const f={x:Math.cos(angle),y:Math.sin(angle)},s={x:-f.y,y:f.x};
    this.combat.drawWeapon(g,net.world?.self.id??'',x,y,angle,net.world?.loadout??DEFAULT_LOADOUT);
    this.combat.drawPlayerStatus(g,net.world?.self.id??'',x,y,!!this.state.dodge?.ticks,angle,!!this.state.blocking);
    g.fillStyle(0x203730,1).fillPoints([
      {x:x+f.x*10,y:y+f.y*10},{x:x-f.x*3+s.x*5,y:y-f.y*3+s.y*5},{x:x-f.x*3-s.x*5,y:y-f.y*3-s.y*5}
    ],true);
  }
  private renderEffects(time:number){
    const g=this.effects.clear();
    this.feedback=this.feedback.filter(p=>time-p.time<420);
    for(const p of this.feedback){
      const v=(time-p.time)/420;
      const r=(p.secondary?32:22)+v*(p.secondary?94:48);
      g.lineStyle(p.secondary?3:5,p.color,0.85*(1-v));
      g.beginPath();
      g.arc(p.x,p.y,r,p.angle-(p.secondary?0.7:0.42),p.angle+(p.secondary?0.7:0.42));
      g.strokePath();
      g.lineStyle(1,p.color,0.5*(1-v)).strokeCircle(p.x,p.y,18+v*22);
    }
    if(this.touchTarget){
      g.lineStyle(2,0x8ed9bf,0.72).strokeCircle(this.touchTarget.x,this.touchTarget.y,10);
      g.lineStyle(1,0x8ed9bf,0.35).strokeCircle(this.touchTarget.x,this.touchTarget.y,18);
    }else if(this.pointerInside&&!this.input.activePointer.wasTouch){
      const a=this.aim;
      g.lineStyle(1,0x9cdfc5,0.9).strokeCircle(a.x,a.y,7);
      g.lineBetween(a.x-12,a.y,a.x-5,a.y);g.lineBetween(a.x+5,a.y,a.x+12,a.y);
      g.lineBetween(a.x,a.y-12,a.x,a.y-5);g.lineBetween(a.x,a.y+5,a.x,a.y+12);
    }
  }
}

try {
  const parent = $('game');
  new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor:'#141b20',
    width:Math.max(1,parent.clientWidth),
    height:Math.max(1,parent.clientHeight),
    scale:{mode:Phaser.Scale.RESIZE,autoCenter:Phaser.Scale.NO_CENTER},
    render:{antialias:true,roundPixels:false},
    input:{keyboard:true,mouse:{preventDefaultWheel:false},touch:true},
    scene:ArenaScene,
    audio:{noAudio:true},
    banner:false,
  });
} catch (error) {
  $('loading').textContent='Unable to start the arena. Try refreshing or using a WebGL-capable browser.';
  console.error(error);
}
