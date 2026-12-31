// Original, short non-musical combat and UI effects; no downloads or music.
import type { CombatEvent } from '../shared/combat.ts';
type Category='master'|'combat'|'ui'|'ambience'|'music';
const defaults={master:.55,combat:.7,ui:.55,ambience:.35,music:.35};
const categories=Object.keys(defaults) as Category[];
export class GameAudio{
 private ctx:AudioContext|null=null;private master:GainNode|null=null;
 private settings={...defaults};private recent=new Map<string,number>();
 constructor(){try{const saved=JSON.parse(localStorage.getItem('d3-audio')??'{}');for(const c of categories)if(Number.isFinite(saved[c]))this.settings[c]=Math.min(1,Math.max(0,saved[c]));}catch{}
  const start=()=>{try{if(!this.ctx){this.ctx=new AudioContext();this.master=this.ctx.createGain();this.master.gain.value=this.settings.master;this.master.connect(this.ctx.destination);}if(this.ctx.state==='suspended')void this.ctx.resume().catch(()=>{});}catch{}};
  document.addEventListener('pointerdown',start);document.addEventListener('keydown',start);
 }
 private available(key:string,cat:Category){if(!this.ctx||this.ctx.state!=='running'||!this.master||!this.settings[cat]||!this.settings.master)return false;const now=this.ctx.currentTime;if(now-(this.recent.get(key)??-9)<.055)return false;this.recent.set(key,now);return true;}
 private tone(f:number,to:number,d:number,vol:number,cat:Category,type:OscillatorType='sine',delay=0){const c=this.ctx!,t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(Math.max(25,to),t+d);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0001,vol*this.settings[cat]),t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g);g.connect(this.master!);o.start(t);o.stop(t+d+.01);}
 private noise(d:number,vol:number,frequency:number,cat:Category){const c=this.ctx!,n=c.createBuffer(1,Math.ceil(c.sampleRate*d),c.sampleRate),samples=n.getChannelData(0);for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*(1-i/samples.length)**2;const s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();s.buffer=n;f.type='lowpass';f.frequency.value=frequency;g.gain.value=vol*this.settings[cat];s.connect(f);f.connect(g);g.connect(this.master!);s.start();}
 event(e:CombatEvent,self:string){
  if(e.actor!==self&&e.target!==self)return;
  const cat='combat' as const;if(!this.available(e.kind,cat))return;
  switch(e.kind){
   case 'parried':this.tone(750,1220,.12,.17,cat,'triangle');this.tone(1400,1800,.12,.09,cat,'sine',.045);break;
   case 'parryFailed':this.tone(180,65,.19,.14,cat,'triangle');break;
   case 'parry':this.noise(.12,.08,2400,cat);break;
   case 'blocked':this.noise(.17,.17,1100,cat);this.tone(170,78,.14,.13,cat,'triangle');break;
   case 'swing':this.noise(.15,.12,1850,cat);break;
   case 'shot':this.tone(640,140,.09,.10,cat,'triangle');this.noise(.08,.08,2800,cat);break;
   case 'hit':case 'enemyHit':this.noise(.09,.12,850,cat);this.tone(110,60,.09,.10,cat);break;
   case 'burst':case 'line':this.noise(.24,.14,1400,cat);this.tone(220,560,.17,.10,cat,'triangle');break;
   case 'dodge':this.noise(.13,.13,3500,cat);break;
   case 'heal':case 'revive':this.tone(370,740,.20,.10,cat);break;
   case 'death':this.tone(160,45,.38,.17,cat,'triangle');break;
  }
 }
 ui(kind:'pickup'|'gold'|'click'|'level'){if(!this.available(kind,'ui'))return;if(kind==='level'){this.tone(420,1300,.28,.12,'ui','triangle');this.noise(.15,.055,3200,'ui');}else if(kind==='pickup')this.tone(420,830,.15,.13,'ui','triangle');else if(kind==='gold')this.tone(1100,1600,.08,.07,'ui');else this.tone(310,210,.055,.07,'ui');}
 panel(){const root=document.createElement('details');root.className='defense-settings';const title=document.createElement('summary');title.textContent='Audio settings';root.append(title);for(const cat of categories){const label=document.createElement('label'),slider=document.createElement('input');label.textContent=cat[0].toUpperCase()+cat.slice(1)+' ';slider.type='range';slider.min='0';slider.max='100';slider.value=String(Math.round(this.settings[cat]*100));slider.setAttribute('aria-label',cat+' volume');slider.oninput=()=>{this.settings[cat]=Number(slider.value)/100;if(this.master&&cat==='master')this.master.gain.value=this.settings.master;try{localStorage.setItem('d3-audio',JSON.stringify(this.settings));}catch{}};label.append(slider);root.append(label);}return root;}
}
export const audio=new GameAudio();
