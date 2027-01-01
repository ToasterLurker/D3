import { ClassPanel } from './class-ui.ts';
import { setupFeedback } from './feedback-ui.ts';
import { progressionOf, xpToNext, availablePoints } from '../shared/progression.ts';
import type { Progression } from '../shared/progression.ts';
import { updatePools, hubPools } from './resource-hud.ts';
import { gearLoadout, sandboxLoadout } from '../shared/inventory.ts';
import type { Inventory } from '../shared/inventory.ts';
import { audio } from './audio.ts';
import { InventoryPanel } from './inventory-ui.ts';
import { closeItemPreview, openItemPreview } from './item-preview.ts';
import { initialUnlocks, RIFT_MODES } from '../shared/rift-run.ts';
import type { RiftMode } from '../shared/rift-run.ts';
import { CONTROL_KINDS } from '../shared/control.ts';
import { DEFENSE_TYPES, SANDBOX_MAX_DEFENSE, defenseReduction, statusImmune } from '../shared/defense.ts';
import type { Defenses } from '../shared/defense.ts';
import { HUB, PALETTE } from '../shared/multiplayer.ts';
import type { WorldView, ServerMessage, Presence } from '../shared/multiplayer.ts';
import { DEFAULT_LOADOUT, WEAPONS, KITS, ONE_HANDED, twoHanded, abilities, shieldBlock, ELEMENTS, magical } from '../shared/combat-data.ts';
import type { Loadout } from '../shared/combat-data.ts';
import type { CombatView } from '../shared/combat.ts';
import type { InputFrame } from '../shared/protocol.ts';
import { directionChanged, INPUT_SEND_MS, MAX_INPUT_BATCH } from '../shared/prediction.ts';
export class Network {
  world:WorldView|null=null;
  private previousGold:number|null=null;
  private progression:Progression|null=null;
  private previousItems=new Set<string>();
  private inventory:Inventory|null=null;
  private menu:'party'|'settings'='party';
  private noticeTimer:ReturnType<typeof setTimeout>|undefined;
  private menuDialog=document.getElementById('world-menu') as HTMLDialogElement;
  constructor(){
    document.getElementById('nav-inventory')!.addEventListener('click',()=>{audio.ui('click');this.closeMenu();this.classPanel.close();this.inventoryPanel.toggle();});
    document.getElementById('nav-skills')!.addEventListener('click',()=>{audio.ui('click');this.closeMenu();this.inventoryPanel.close();this.classPanel.toggle();});
    document.getElementById('nav-party')!.addEventListener('click',()=>this.openMenu('party'));
    document.getElementById('nav-settings')!.addEventListener('click',()=>this.openMenu('settings'));
    document.getElementById('menu-close')!.addEventListener('click',()=>this.closeMenu());
    this.menuDialog.addEventListener('close',()=>document.getElementById('game')!.focus({preventScroll:true}));
    setupFeedback();
    this.refreshHubPools();
  }
  openMenu(menu:'party'|'settings'){
    audio.ui('click');this.inventoryPanel.close();this.classPanel.close();this.menu=menu;this.applyMenu();
    if(!this.menuDialog.open)this.menuDialog.showModal();
  }
  closeMenu(){if(this.menuDialog.open)this.menuDialog.close();}
  private applyMenu(){
    const settings=this.menu==='settings';
    document.getElementById('menu-title')!.textContent=settings?'Settings':'Party & rifts';
    document.getElementById('party-panel')!.hidden=settings;
    document.getElementById('settings-panel')!.hidden=!settings;
    document.getElementById('settings-extras')!.hidden=!settings;
    document.getElementById('feedback-panel')!.hidden=!settings;
  }
  private refreshHubPools(){
    if(this.world&&this.world.room!==HUB)return;
    const sandbox=this.world?.loadout??DEFAULT_LOADOUT,loadout=this.inventory?.mode==='equipment'?gearLoadout(this.inventory,sandbox.kit):this.inventory?sandboxLoadout(this.inventory,sandbox):sandbox;
    const p=hubPools(loadout);updatePools(loadout.kit,p.hp,p.maxHp,p.resource,p.maxResource);
  }
  classPanel=new ClassPanel(m=>this.command('inventory',m));
  inventoryPanel=new InventoryPanel(m=>this.command('inventory',m));
  onWorld:(world:WorldView,previous:WorldView|null)=>void=()=>{};
  onPosition:(player:Presence,sequence:number)=>void=()=>{};
  onDisconnect:()=>void=()=>{};
  onCombat:(view:CombatView)=>void=()=>{};
  private ws:WebSocket|null=null;
  private retry=1000;
  private stopped=false;
  private lastSent=0;
  private lastFrame:InputFrame|null=null;
  private lastAim='';
  private unsent:InputFrame[]=[];
  private sentAt=new Map<number,number>();
  private rtt:number|null=null;
  private resetInput(){
    this.lastFrame=null;this.lastAim='';this.lastSent=0;this.unsent=[];this.sentAt.clear();this.rtt=null;
    document.getElementById('latency')!.textContent='—';
  }
  private status(text:string,online=false){const e=document.getElementById('network-status')!;e.textContent=text;e.classList.toggle('online',online);}
  async connect(){
    this.status('Connecting…');
    try{
      const res=await fetch('/api/session',{method:'POST'});
      if(!res.ok)throw Error('Session unavailable');
      await res.json();
      const ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/api/socket');
      this.ws=ws;
      ws.onopen=()=>{this.retry=1000;this.resetInput();};
      ws.onmessage=e=>{
        let m:ServerMessage;try{m=JSON.parse(e.data);}catch{return;}
        if(m.type==='world'){
          const previous=this.world;this.world=m;if(!previous||previous.room!==m.room)this.resetInput();this.status('Online',true);
          this.onWorld(m,previous);if(previous&&previous.room!==m.room){this.closeMenu();this.inventoryPanel.close();this.classPanel.close();}this.refreshHubPools();this.inventoryPanel.location(m.room===HUB,m.loadout?.kit??DEFAULT_LOADOUT.kit);this.classPanel.location(m.room===HUB,m.loadout?.kit??DEFAULT_LOADOUT.kit);this.render();
        }else if(m.type==='position'){
          if(m.room&&m.room!==this.world?.room)return;
          if(m.player.id===this.world?.self.id){
            const sent=this.sentAt.get(m.sequence);
            if(sent!==undefined){
              const sample=performance.now()-sent;
              this.rtt=this.rtt===null?sample:this.rtt*0.75+sample*0.25;
              document.getElementById('latency')!.textContent=Math.round(this.rtt)+' ms';
            }
            for(const seq of this.sentAt.keys())if(seq<=m.sequence)this.sentAt.delete(seq);
          }
          this.onPosition(m.player,m.sequence);
        }
        else if(m.type==='combat'&&m.room===this.world?.room)this.onCombat(m);
        else if(m.type==='inventory'){this.inventory=m.inventory;this.refreshHubPools();const p=progressionOf(m.inventory);if(this.progression&&p.level>this.progression.level){this.levelUp(p.level);audio.ui('level');}this.progression=p;this.updateProgress();const items=Object.keys(m.inventory.items);if(this.previousGold!==null){if(items.some(id=>!this.previousItems.has(id)))audio.ui('pickup');else if(m.inventory.gold>this.previousGold)audio.ui('gold');}this.previousGold=m.inventory.gold;this.previousItems=new Set(items);this.inventoryPanel.update(m.inventory,m.offers,this.world?.room===HUB,this.world?.loadout?.kit??DEFAULT_LOADOUT.kit);this.classPanel.update(m.inventory,this.world?.room===HUB,this.world?.loadout?.kit??DEFAULT_LOADOUT.kit);}
        else if(m.type==='notice'){this.notice(m.text);this.inventoryPanel.notice(m.text);this.classPanel.notice(m.text);}
      };
      ws.onclose=e=>{
        if(this.ws!==ws)return;
        this.world=null;this.inventory=null;this.progression=null;this.refreshHubPools();document.getElementById('hud-progress')!.hidden=true;this.previousGold=null;this.previousItems.clear();this.inventoryPanel.close();this.classPanel.close();this.resetInput();this.onDisconnect();this.render();
        if(e.code===4001){this.stopped=true;this.status('Session moved');this.notice('This guest is open in another tab. Click Reconnect to take over.');}
        else{this.status('Reconnecting…');this.schedule();}
      };
      ws.onerror=()=>ws.close();
    }catch{this.status('Offline practice');this.schedule();}
  }
  private schedule(){if(this.stopped)return;setTimeout(()=>{if(!this.stopped&&(!this.ws||this.ws.readyState===WebSocket.CLOSED))void this.connect();},this.retry);this.retry=Math.min(10000,this.retry*2);}
  command(type:string,data:Record<string,unknown>={}){
    if(this.ws?.readyState===WebSocket.OPEN)this.ws.send(JSON.stringify({type,...data}));
  }
  input(frame:InputFrame):boolean{
    if(!this.world||this.ws?.readyState!==WebSocket.OPEN)return false;
    const moving=Math.hypot(frame.moveX,frame.moveY)>0.01;
    const battle=this.world.room!==HUB;
    const changed=directionChanged(this.lastFrame,frame)||(battle&&this.lastFrame?.actions!==frame.actions);
    const aim=[Math.round(frame.aimX/12),Math.round(frame.aimY/12)].join(',');
    this.lastFrame=frame;
    if(!battle&&!moving&&!changed&&aim===this.lastAim){this.flushIfDue();return false;}
    this.lastAim=aim;
    this.unsent.push(frame);
    if(changed||this.unsent.length>=MAX_INPUT_BATCH)this.flush();
    else this.flushIfDue();
    return true;
  }
  flushIfDue(){
    if(this.unsent.length&&performance.now()-this.lastSent>=INPUT_SEND_MS)this.flush();
  }
  private flush(){
    if(!this.world||this.ws?.readyState!==WebSocket.OPEN||!this.unsent.length)return;
    const frames=this.unsent.splice(0,MAX_INPUT_BATCH);
    this.lastSent=performance.now();
    this.sentAt.set(frames[frames.length-1].sequence,this.lastSent);
    if(this.sentAt.size>180)this.sentAt.delete(this.sentAt.keys().next().value!);
    this.command('inputBatch',{room:this.world.room,frames});
  }
  private updateProgress(){const hud=document.getElementById('hud-progress')!,p0=this.progression;if(p0){hud.hidden=false;document.getElementById('hud-level')!.textContent='Level '+p0.level;const bar=document.getElementById('hud-xp') as HTMLProgressElement;bar.max=xpToNext(p0.level)||1;bar.value=xpToNext(p0.level)?p0.xp:1;}const root=document.getElementById('character-progress');if(!root||!this.progression)return;const p=this.progression,next=xpToNext(p.level);root.replaceChildren();const line=document.createElement('div');line.textContent='Level '+p.level+' · '+(next?p.xp+' / '+next+' XP':'Max level')+(availablePoints(p)>0?' · '+availablePoints(p)+' points available':'');const bar=document.createElement('progress');bar.max=next||1;bar.value=next?p.xp:1;bar.setAttribute('aria-label','Experience progress');root.append(line,bar);}
  private levelUp(level:number){document.getElementById('level-up-toast')?.remove();const e=document.createElement('div');e.id='level-up-toast';e.setAttribute('role','status');e.textContent='LEVEL UP · '+level;document.body.append(e);setTimeout(()=>e.remove(),4200);}
  private notice(text:string){const toast=document.getElementById('world-notice')!;toast.textContent=text;document.getElementById('menu-notice')!.textContent=text;clearTimeout(this.noticeTimer);this.noticeTimer=setTimeout(()=>{toast.textContent='';},6500);}
  render(){
    const container=document.getElementById('world-panel')!;
    const settings=document.createElement('section'),party=document.createElement('section');settings.id='settings-panel';party.id='party-panel';container.replaceChildren(party,settings);let root=settings;
    this.applyMenu();
    const el=(tag:string,text:string,cls?:string)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
    const button=(text:string,action:()=>void)=>{const b=el('button',text) as HTMLButtonElement;b.type='button';b.onclick=action;return b;};
    const row=(label:string,b?:HTMLElement)=>{const r=el('div','','social-row');r.append(el('span',label));if(b)r.append(b);return r;};
    const w=this.world;
    if(w?.room!==HUB)closeItemPreview();
    document.getElementById('party-alert')!.hidden=!(w?.invites.length||w?.party?.ready?.[w.self.id]==='pending');
    if(!w){settings.append(audio.panel());party.append(el('p','Connect to the shared world.'),button('Reconnect',()=>{this.stopped=false;if(!this.ws||this.ws.readyState===WebSocket.CLOSED)void this.connect();}));return;}
    const progress=el('div','','character-progress');progress.id='character-progress';root.append(el('h2','Your character'),progress,audio.panel());this.updateProgress();
    const form=document.createElement('form');form.className='profile-form';
    const name=document.createElement('input');name.value=w.self.name;name.maxLength=24;name.setAttribute('aria-label','Character name');
    const color=document.createElement('select');color.setAttribute('aria-label','Character color');
    PALETTE.forEach((v,i)=>{const o=document.createElement('option');o.value=v;o.textContent=['Mint','Gold','Blue','Violet','Rose','Lime'][i];color.append(o);});color.value=w.self.color;
    const save=button('Save',()=>{});save.type='submit';form.onsubmit=e=>{e.preventDefault();this.command('profile',{name:name.value,color:color.value});};
    form.append(name,color,save);root.append(form);
    if(w.room===HUB){
      const testKit=document.createElement('details');testKit.className='menu-details';testKit.append(el('summary','Combat test kit (developer)'));root.append(testKit);
      const kitForm=document.createElement('form');kitForm.className='profile-form kit-form';
      const l=w.loadout??DEFAULT_LOADOUT;
      const field=(title:string,values:string[],value:string)=>{
        const label=el('label',title);const select=document.createElement('select');
        select.setAttribute('aria-label',title);for(const item of values){const o=document.createElement('option');o.value=item;o.textContent=item==='none'?'Empty':item==='greatsword'?'Two-handed sword':item==='sword'?'One-handed sword':item[0].toUpperCase()+item.slice(1);select.append(o);}select.value=value;label.append(select);return {label,select};
      };
      const main=field('Main hand',WEAPONS,l.mainHand),off=field('Off hand',[...ONE_HANDED,'none'],l.offHand??'none'),kit=field('Playstyle (without a saved skill build)',KITS,l.kit);
      const mainElement=field('Main element',ELEMENTS,l.mainElement??'arcane'),offElement=field('Off element',ELEMENTS,l.offElement??'arcane');
      const chance=(title:string,value:number)=>{const label=el('label',title),input=document.createElement('input');input.type='number';input.min='0';input.max='100';input.step='1';input.value=String(Math.round(value*100));input.setAttribute('aria-label',title);label.append(input);return {label,input};};
      const mainChance=chance('Main status %',l.mainStatusChance??0),offChance=chance('Off status %',l.offStatusChance??0);
      const mainControl=field('Main control (test)',['none',...CONTROL_KINDS],l.mainControl??'none'),offControl=field('Off control (test)',['none',...CONTROL_KINDS],l.offControl??'none');
      const choices=el('div','','kit-choice');choices.append(main.label,off.label,mainElement.label,offElement.label,mainChance.label,offChance.label,mainControl.label,offControl.label);kitForm.append(choices,kit.label);
      const details=el('p','');kitForm.append(details);
      const selected=():Loadout=>({mainHand:main.select.value as Loadout['mainHand'],offHand:off.select.value==='none'?null:off.select.value as Loadout['offHand'],kit:kit.select.value as Loadout['kit'],stats:l.stats,mainElement:mainElement.select.value as Loadout['mainElement'],offElement:offElement.select.value as Loadout['offElement'],mainStatusChance:Number(mainChance.input.value)/100,offStatusChance:Number(offChance.input.value)/100,mainControl:mainControl.select.value==='none'?undefined:mainControl.select.value as Loadout['mainControl'],offControl:offControl.select.value==='none'?undefined:offControl.select.value as Loadout['offControl']});
      const refresh=()=>{
        const locked=twoHanded(main.select.value as Loadout['mainHand']);if(locked)off.select.value='none';off.select.disabled=locked;
        mainElement.label.hidden=!magical(main.select.value as Loadout['mainHand']);offElement.label.hidden=locked||!magical(off.select.value as Loadout['offHand']);
        mainChance.label.hidden=['shield','buckler'].includes(main.select.value);offChance.label.hidden=locked||['none','shield','buckler'].includes(off.select.value);
        mainControl.label.hidden=mainChance.label.hidden;offControl.label.hidden=offChance.label.hidden;
        const loadout=selected(),[left,right]=abilities(loadout);
        details.textContent='LMB: '+left.name+(magical(loadout.mainHand)?' ('+left.element+')':'')+' · RMB: '+right.name+(magical(locked?loadout.mainHand:loadout.offHand)?' ('+right.element+')':'')+(locked?' (two-handed)':'')+(shieldBlock(loadout)?' · '+Math.round(shieldBlock(loadout)*100)+'% block':'');
      };main.select.onchange=refresh;off.select.onchange=refresh;kit.select.onchange=refresh;mainElement.select.onchange=refresh;offElement.select.onchange=refresh;refresh();
      const stats=el('div','','stats-fields'),inputs={} as Record<'str'|'dex'|'int',HTMLInputElement>;
      for(const key of ['str','dex','int'] as const){const label=el('label',key.toUpperCase()),input=document.createElement('input');input.type='number';input.min='0';input.max='50';input.step='1';input.value=String(l.stats[key]);input.setAttribute('aria-label',key.toUpperCase());inputs[key]=input;label.append(input);stats.append(label);}
      const defensesPanel=document.createElement('details');defensesPanel.className='defense-settings';defensesPanel.append(el('summary','Defense ratings'));
      const defenseGrid=el('div','','kit-choice'),defenseInputs={} as Record<keyof Defenses,HTMLInputElement>;
      for(const type of DEFENSE_TYPES){
        const label=el('label',type==='physical'?'Armor':type[0].toUpperCase()+type.slice(1)+' resistance'),input=document.createElement('input'),preview=el('small','');
        input.type='number';input.min='0';input.max=String(SANDBOX_MAX_DEFENSE);input.step='any';input.value=String(l.defenses?.[type]??0);input.setAttribute('aria-label',label.textContent!);
        const update=()=>{const d={[type]:Math.max(0,Number(input.value)||0)};preview.textContent=(defenseReduction(d,type)*100).toFixed(2)+'% reduction'+(statusImmune(d,type)?' · Immune':'');};
        input.oninput=update;update();defenseInputs[type]=input;label.append(input,preview);defenseGrid.append(label);
      }
      defensesPanel.append(defenseGrid);
      const saveKit=button('Apply kit',()=>{});saveKit.type='submit';
      kitForm.append(stats,defensesPanel,saveKit);kitForm.onsubmit=e=>{e.preventDefault();const defenses:Defenses={};for(const type of DEFENSE_TYPES)defenses[type]=Number(defenseInputs[type].value);const loadout:Loadout={...selected(),defenses,stats:{str:Number(inputs.str.value),dex:Number(inputs.dex.value),int:Number(inputs.int.value)}};this.command('loadout',{loadout});};
      testKit.append(kitForm,el('p','Temporary stats and weapon abilities; class skills are not equipped.'),button('Item generation preview',()=>openItemPreview(l.stats)));
    }
    const riftPicker=(title:string)=>{
      const form=document.createElement('form');form.className='profile-form kit-form rift-picker';
      const mode=document.createElement('select'),tier=document.createElement('select'),modeLabel=el('label','Rift type'),tierLabel=el('label','Tier');
      mode.setAttribute('aria-label','Rift type');tier.setAttribute('aria-label','Rift tier');
      for(const value of RIFT_MODES){const o=document.createElement('option');o.value=value;o.textContent=value==='standard'?'Standard':'Challenge';mode.append(o);}
      const unlocks=w.unlocks??initialUnlocks();
      const refresh=()=>{tier.replaceChildren();for(let i=1;i<=unlocks[mode.value as RiftMode];i++){const o=document.createElement('option');o.value=String(i);o.textContent='Tier '+i;tier.append(o);}};
      mode.onchange=refresh;refresh();modeLabel.append(mode);tierLabel.append(tier);
      const fields=el('div','','kit-choice');fields.append(modeLabel,tierLabel);
      const open=button(title,()=>{});open.type='submit';form.append(fields,open);
      form.onsubmit=e=>{e.preventDefault();this.command('open',{options:{mode:mode.value,tier:Number(tier.value)}});};
      return form;
    };
    root=party;const p=w.party;
    root.append(el('h2',p?'Party · '+p.members.length+'/4':'Party'));
    if(p){
      for(const member of p.people){
        const status=!member.online?'Offline':p.ready?p.ready[member.id]:member.room===HUB?'Hub':'Instance';
        root.append(row(member.name+(member.id===w.self.id?' (you)':'')+' · '+status));
      }
      if(p.ready){root.append(el('p',(p.riftOptions?.mode==='challenge'?'Challenge':'Standard')+' · Tier '+(p.riftOptions?.tier??1)+' · '+(p.gearRun?'Equipment':'Sandbox')+' · Ready check'));if(p.ready[w.self.id]==='pending')root.append(button('Ready',()=>this.command('ready',{yes:true})),button('Later',()=>this.command('ready',{yes:false})));root.append(button('Cancel check',()=>this.command('cancel')));}
      else if(p.active){
        root.append(el('p',(p.riftOptions?.mode==='challenge'?'Challenge':'Standard')+' · Tier '+(p.riftOptions?.tier??1)+' · '+(p.gearRun?'Equipment':'Sandbox')+' · Rift open'));
        root.append(w.room===HUB?button('Enter instance',()=>this.command('enter')):button('Return to hub',()=>this.command('return')));
        if(p.closeVotes)root.append(el('p','Close votes: '+p.closeVotes.length+'/'+p.people.filter(x=>x.online).length));
        if(!p.closeVotes?.includes(w.self.id))root.append(button(p.closeVotes?'Agree to close':'Close instance',()=>this.command('close')));
        if(p.closeVotes)root.append(button('Cancel close',()=>this.command('cancelClose')));
      }else root.append(riftPicker('Open rift'));
      root.append(button('Leave party',()=>this.command('leave')));
    }else root.append(riftPicker('Open solo rift'));
    for(const invite of w.invites){const r=row(invite.from.name+' invited you',button('Join',()=>this.command('accept',{party:invite.party})));r.append(button('Pass',()=>this.command('decline',{party:invite.party})));root.append(r);}
    if(w.room===HUB){
      root.append(el('h2','Hub players · '+w.hub.length));
      for(const person of w.hub){if(person.id===w.self.id)continue;root.append(row(person.name,p?.members.includes(person.id)?el('small','Party'):button('Invite',()=>this.command('invite',{id:person.id}))));}
      if(w.hub.length===1)root.append(el('p','Waiting for other players.'));
    }
  }
}
