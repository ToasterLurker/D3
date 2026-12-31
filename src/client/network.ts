import { HUB, PALETTE } from '../shared/multiplayer.ts';
import type { WorldView, ServerMessage, Presence } from '../shared/multiplayer.ts';
import type { InputFrame } from '../shared/protocol.ts';
export class Network {
  world:WorldView|null=null;
  onWorld:(world:WorldView,previous:WorldView|null)=>void=()=>{};
  onPosition:(player:Presence,sequence:number)=>void=()=>{};
  onDisconnect:()=>void=()=>{};
  private ws:WebSocket|null=null;
  private retry=1000;
  private stopped=false;
  private lastSent=0;
  private signature='';
  private moving=false;
  private status(text:string,online=false){const e=document.getElementById('network-status')!;e.textContent=text;e.classList.toggle('online',online);}
  async connect(){
    this.status('Connecting…');
    try{
      const res=await fetch('/api/session',{method:'POST'});
      if(!res.ok)throw Error('Session unavailable');
      await res.json();
      const ws=new WebSocket((location.protocol==='https:'?'wss:':'ws:')+'//'+location.host+'/api/socket');
      this.ws=ws;
      ws.onopen=()=>{this.retry=1000;this.signature='';this.lastSent=0;this.moving=false;};
      ws.onmessage=e=>{
        let m:ServerMessage;try{m=JSON.parse(e.data);}catch{return;}
        if(m.type==='world'){
          const previous=this.world;this.world=m;this.status('Online',true);
          this.onWorld(m,previous);this.render();
        }else if(m.type==='position'){this.onPosition(m.player,m.sequence);}
        else if(m.type==='notice')this.notice(m.text);
      };
      ws.onclose=e=>{
        if(this.ws!==ws)return;
        this.world=null;this.onDisconnect();this.render();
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
  input(frame:InputFrame){
    if(!this.world||this.ws?.readyState!==WebSocket.OPEN)return;
    const now=performance.now(),moving=Math.hypot(frame.moveX,frame.moveY)>0.01;
    const signature=[Math.round(frame.moveX*100),Math.round(frame.moveY*100),Math.round(frame.aimX/12),Math.round(frame.aimY/12)].join(',');
    if(now-this.lastSent<67||(!moving&&!this.moving&&signature===this.signature))return;
    this.moving=moving;this.signature=signature;this.lastSent=now;
    this.command('input',{frame});
  }
  private notice(text:string){document.getElementById('world-notice')!.textContent=text;}
  render(){
    const root=document.getElementById('world-panel')!;
    root.replaceChildren();
    const el=(tag:string,text:string,cls?:string)=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
    const button=(text:string,action:()=>void)=>{const b=el('button',text) as HTMLButtonElement;b.type='button';b.onclick=action;return b;};
    const row=(label:string,b?:HTMLElement)=>{const r=el('div','','social-row');r.append(el('span',label));if(b)r.append(b);return r;};
    const w=this.world;
    if(!w){root.append(el('h2','Multiplayer'),el('p','Connect to the shared world. You can practice movement while offline.'),button('Reconnect',()=>{this.stopped=false;if(!this.ws||this.ws.readyState===WebSocket.CLOSED)void this.connect();}));return;}
    root.append(el('h2','Your character'));
    const form=document.createElement('form');form.className='profile-form';
    const name=document.createElement('input');name.value=w.self.name;name.maxLength=24;name.setAttribute('aria-label','Character name');
    const color=document.createElement('select');color.setAttribute('aria-label','Character color');
    PALETTE.forEach((v,i)=>{const o=document.createElement('option');o.value=v;o.textContent=['Mint','Gold','Blue','Violet','Rose','Lime'][i];color.append(o);});color.value=w.self.color;
    const save=button('Save',()=>{});save.type='submit';form.onsubmit=e=>{e.preventDefault();this.command('profile',{name:name.value,color:color.value});};
    form.append(name,color,save);root.append(form);
    const p=w.party;
    root.append(el('h2',p?'Party · '+p.members.length+'/4':'Party'));
    if(p){
      for(const member of p.people){
        const status=!member.online?'Offline':p.ready?p.ready[member.id]:member.room===HUB?'Hub':'Instance';
        root.append(row(member.name+(member.id===w.self.id?' (you)':'')+' · '+status));
      }
      if(p.ready){root.append(el('p','Ready check: join now or enter later.'));if(p.ready[w.self.id]==='pending')root.append(button('Ready',()=>this.command('ready',{yes:true})),button('Later',()=>this.command('ready',{yes:false})));root.append(button('Cancel check',()=>this.command('cancel')));}
      else if(p.active){
        root.append(el('p','Private instance is open.'));
        root.append(w.room===HUB?button('Enter instance',()=>this.command('enter')):button('Return to hub',()=>this.command('return')));
        if(p.closeVotes)root.append(el('p','Close votes: '+p.closeVotes.length+'/'+p.people.filter(x=>x.online).length));
        if(!p.closeVotes?.includes(w.self.id))root.append(button(p.closeVotes?'Agree to close':'Close instance',()=>this.command('close')));
        if(p.closeVotes)root.append(button('Cancel close',()=>this.command('cancelClose')));
      }else root.append(button('Open instance',()=>this.command('open')));
      root.append(button('Leave party',()=>this.command('leave')));
    }else root.append(button('Open solo instance',()=>this.command('open')));
    for(const invite of w.invites){const r=row(invite.from.name+' invited you',button('Join',()=>this.command('accept',{party:invite.party})));r.append(button('Pass',()=>this.command('decline',{party:invite.party})));root.append(r);}
    if(w.room===HUB){
      root.append(el('h2','Hub players · '+w.hub.length));
      for(const person of w.hub){if(person.id===w.self.id)continue;root.append(row(person.name,p?.members.includes(person.id)?el('small','Party'):button('Invite',()=>this.command('invite',{id:person.id}))));}
      if(w.hub.length===1)root.append(el('p','Waiting for other players.'));
    }
  }
}
