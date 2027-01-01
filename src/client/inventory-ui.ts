import { inventoryShortcut } from '../shared/inventory-shortcuts.ts';
import { progressionOf, xpToNext, attributePoints, abilityPoints, availablePoints } from '../shared/progression.ts';
import { dimensions, equipped, isGem, itemValue, salvageValue, repairCost, tabCost, SLOTS, gemPower, gemAttribute, gearLoadout, INVENTORY_RULES } from '../shared/inventory.ts';
import type { Inventory, ShopOffer, Owned, OwnedItem } from '../shared/inventory.ts';
import { compareEquipment, equipmentStats } from '../shared/equipment-comparison.ts';
import { itemActive, occupiesBothHands, itemStat, itemBlock, allowedSlots, itemWeaponDamage } from '../shared/items.ts';
import { AFFIX_DEFINITIONS } from '../shared/item-data.ts';
import { abilities } from '../shared/combat-data.ts';
import type { Kit } from '../shared/combat-data.ts';
const el=(tag:string,text='',className='')=>{const x=document.createElement(tag);x.textContent=text;x.className=className;return x;};
const button=(text:string,fn:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b;};
const slotName={mainHand:'Main hand',offHand:'Off hand',helmet:'Helmet',armor:'Body',ring1:'Ring I',ring2:'Ring II',amulet:'Necklace'};
const rarity=(i:OwnedItem)=>isGem(i)?'gem':i.rarity;
export class InventoryPanel {
 private dialog=document.createElement('dialog');
 private selected='';private selectedOffer='';private tab=0;private pane:'equipment'|'stash'|'shop'='equipment';private stashNearby=false;private tip:HTMLElement|null=null;
 private pendingCommands:{data:Record<string,unknown>;source?:'bag'|'stash'}[]=[];private commandTimer:ReturnType<typeof setTimeout>|undefined;private lastCommand=-Infinity;
 private progressionOpen=false;private data:Inventory|null=null;private offers:ShopOffer[]=[];private hub=true;private kit:Kit='warrior';private message='';
 constructor(private command:(m:Record<string,unknown>)=>void){
  this.dialog.className='inventory-dialog';document.body.append(this.dialog);this.dialog.addEventListener('close',()=>{this.hideTip();this.pane='equipment';});
 }
 update(data:Inventory,offers:ShopOffer[],hub:boolean,kit:Kit){this.data=data;this.offers=offers;this.hub=hub;this.kit=kit;this.message='';if(this.dialog.open)this.render();}
 location(hub:boolean,kit:Kit){this.hub=hub;this.kit=kit;if(!hub){this.stashNearby=false;this.pane='equipment';}if(this.dialog.open)this.render();}
 setStashNearby(near:boolean){if(this.stashNearby===near)return;this.stashNearby=near;if(!near&&this.pane==='stash'){this.pane='equipment';if(this.dialog.open)this.render();}}
 open(pane:'equipment'|'stash'|'shop'='equipment'){if(!this.data||pane!=='equipment'&&!this.hub||pane==='stash'&&!this.stashNearby)return;this.pane=pane;this.selected='';this.selectedOffer='';this.render();if(!this.dialog.open)this.dialog.showModal();}
 notice(message:string){this.message=message;if(this.dialog.open)this.render();}
 close(){this.hideTip();this.dialog.close();}
 toggle(){if(this.dialog.open)this.close();else this.open();}
 private send(action:string,data:Record<string,unknown>={}){
  this.pendingCommands.push({data:{action,...data}});this.flushCommands();
 }
 private quickItem(zone:'bag'|'stash',id:string){
  const data=inventoryShortcut(this.pane,zone,id,this.tab,this.hub,this.stashNearby);if(!data)return false;
  if(!this.pendingCommands.some(c=>c.source===zone&&c.data.id===id))this.pendingCommands.push({data,source:zone});
  this.flushCommands();return true;
 }
 private flushCommands(){
  if(this.commandTimer!==undefined||!this.pendingCommands.length)return;
  // The server allows one non-input command per 120ms; queue rapid clicks instead of dropping them.
  const wait=Math.max(0,160-(performance.now()-this.lastCommand));
  if(wait>0){this.commandTimer=setTimeout(()=>{this.commandTimer=undefined;this.flushCommands();},wait);return;}
  const next=this.pendingCommands.shift()!;
  if(!next.source||this.data?.items[String(next.data.id)]?.location.zone===next.source){this.lastCommand=performance.now();this.command(next.data);}
  this.flushCommands();
 }
 private render(){
  this.hideTip();const inv=this.data;if(!inv)return;
  if(this.pane==='stash'&&(!this.hub||!this.stashNearby))this.pane='equipment';
  this.tab=Math.min(this.tab,inv.tabs-1);const selectedItem=inv.items[this.selected];const selected=selectedItem?.location.zone==='stash'&&this.pane!=='stash'?undefined:selectedItem;if(!selected)this.selected='';
  const pick=(id:string)=>{this.selectedOffer='';this.selected=this.selected===id?'':id;this.render();};
  const head=el('div','','inventory-header');head.append(el('h2',this.pane==='stash'?'Stash chest':this.pane==='shop'?'Merchant / Jeweler':'Equipment & inventory'),button('Close',()=>this.close()));
  const wallet=el('div',inv.gold+' gold   ·   '+inv.materials+' materials   ·   '+inv.keys+' keys','inventory-wallet');
  const progression=this.progressionPanel(inv);
  const layout=el('div','','inventory-layout'),left=el('section'),middle=el('section'),right=el('section');
  const mode=el('div','','inventory-mode');mode.append(el('strong','Next rift: '+(inv.mode==='equipment'?'Equipment':'Sandbox')));
  if(this.hub)mode.append(button(inv.mode==='equipment'?'Use sandbox':'Use equipment',()=>this.send('mode',{mode:inv.mode==='equipment'?'sandbox':'equipment'})));
  mode.append(el('small',this.hub?'Equipment rifts earn personal loot. The opener chooses the party mode.':'Equipment and vendors are managed in the hub.'));
  const stats=gearLoadout(inv,this.kit),skills=abilities(stats);
  left.append(el('h3','Character stats'),el('small','Equipment build · '+(inv.mode==='equipment'?'active next rift':'sandbox selected')),el('p',skills[0].name+' / '+skills[1].name));
  const sheet=el('div','','gear-stats');
  for(const v of equipmentStats(stats).filter(v=>['STR','DEX','INT','Max health','Max resource','Armor','Physical reduction','Dodge charges','LMB damage / hit','RMB damage / hit','LMB block','RMB block'].includes(v.label))){const row=el('div');row.append(el('span',v.label),el('strong',this.format(v.value,v.unit)));sheet.append(row);}
  left.append(sheet);
  if(this.hub){const tabs=el('div','','inventory-tabs');if(this.pane!=='equipment')tabs.append(button('Equipment',()=>this.open('equipment')));if(this.stashNearby&&this.pane!=='stash')tabs.append(button('Stash chest',()=>this.open('stash')));if(this.pane!=='shop')tabs.append(button('Merchant / Jeweler',()=>this.open('shop')));left.append(tabs);}
  const gear=()=>{
   const root=el('div','','gear-paperdoll');
   const main=equipped(inv,'mainHand')?.item;
   for(const slot of ['helmet','amulet','mainHand','armor','offHand','ring1','ring2'] as const){
    const actual=equipped(inv,slot),locked=slot==='offHand'&&main&&!isGem(main)&&occupiesBothHands(main);
    const o=locked?equipped(inv,'mainHand'):actual;
    const b=button('',()=>o?pick(o.item.id):selected&&this.hub&&!isGem(selected.item)&&selected.location.zone==='bag'&&allowedSlots(selected.item).includes(slot)&&this.send('equip',{id:selected.item.id,slot}));
    b.className='gear-slot gear-'+slot+' '+(o?rarity(o.item):'')+(o?.item.id===this.selected?' selected':'')+(locked?' gear-ghost':'');
    const icons={helmet:'⌂',armor:'⬟',amulet:'◇',ring:'○',sword:'⚔',greatsword:'⚔',wand:'✦',staff:'✧',crossbow:'↣',bow:'➶',shield:'⛨',buckler:'◈',gem:'◆'};
    const empty={helmet:'⌂',amulet:'◇',mainHand:'⚔',armor:'⬟',offHand:'⛨',ring1:'○',ring2:'○'};
    b.append(el('span',slotName[slot],'gear-slot-label'),el('span',o?icons[o.item.kind]:empty[slot],'gear-slot-icon'),el('strong',o?.item.name??'Empty'));
    if(locked){b.append(el('small','Two-handed','gear-lock-label'));b.setAttribute('aria-label','Off hand occupied by '+main!.name);}
    else if(o&&!isGem(o.item)&&!itemActive(o.item))b.append(el('small','Broken','stat-down'));
    if(o)this.inspectOnHover(b,inv,o.item);
    root.append(b);
   }
   return root;
  };
  const grid=(zone:'bag'|'stash')=>{
   const [w,h]=dimensions(zone),g=el('div','','inventory-grid');g.style.gridTemplateColumns='repeat('+w+',minmax(0,1fr))';g.style.gridTemplateRows='repeat('+h+',1fr)';
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){const b=button('',()=>{if(selected&&(selected.location.zone==='bag'||selected.location.zone==='stash'||selected.location.zone==='recovery'))this.send('move',{id:selected.item.id,zone,x,y,tab:this.tab});});b.className='inventory-cell';b.style.gridColumn=String(x+1);b.style.gridRow=String(y+1);b.setAttribute('aria-label',zone+' '+(x+1)+', '+(y+1));g.append(b);}
   for(const o of Object.values(inv.items)){const l=o.location;if(l.zone!==zone||(zone==='stash'&&l.tab!==this.tab))continue;
    const b=button(o.item.name,()=>pick(o.item.id));
    b.onclick=e=>{if(e.shiftKey&&this.quickItem(zone,o.item.id)){e.preventDefault();this.hideTip();return;}pick(o.item.id);};
    this.inspectOnHover(b,inv,o.item);b.className='inventory-tile '+rarity(o.item)+(this.selected===o.item.id?' selected':'');b.style.gridColumn=(l.x+1)+' / span '+o.item.size[0];b.style.gridRow=(l.y+1)+' / span '+o.item.size[1];g.append(b);}
   return g;
  };
  middle.append(el('h3','Bag'),grid('bag'),button('Arrange bag',()=>this.send('arrange',{zone:'bag'})));
  if(this.pane==='stash')middle.append(el('small','Shift-click to move to the active stash tab; shift-click a stashed item to retrieve it.'));
  if(this.pane==='shop')middle.append(el('small','Shift-click a bag item to sell it immediately.'));
  if(this.pane==='stash'){
   right.append(el('h3','Stash'));
   const t=el('div','','inventory-tabs');for(let i=0;i<inv.tabs;i++){const b=button(''+(i+1),()=>{this.tab=i;this.render();});b.setAttribute('aria-pressed',String(i===this.tab));t.append(b);}if(inv.tabs<INVENTORY_RULES.maxTabs)t.append(button('+ '+tabCost(inv)+'g',()=>this.send('tab')));right.append(t,grid('stash'),button('Arrange stash',()=>this.send('arrange',{zone:'stash',tab:this.tab})));
  }else if(this.pane==='shop'){
   right.append(el('h3','Shop offers'));for(const o of this.offers){const row=el('div','','inventory-offer '+rarity(o.item));const b=button('Inspect · '+o.price+'g',()=>{this.selected='';this.selectedOffer=o.id;this.render();});this.inspectOnHover(b,inv,o.item);row.append(el('span',o.item.name+(isGem(o.item)?'':' · Lv '+o.item.level)),b);right.append(row);}
  }else {right.append(el('h3','Equipped'),gear(),el('small','Hover an item to compare. Select to manage.'));}
  const detail=el('section','','inventory-detail');const offer=this.hub&&this.pane==='shop'?this.offers.find(o=>o.id===this.selectedOffer):undefined;
  if(selected)this.details(detail,inv,selected,stats.stats);
  else if(offer){this.details(detail,inv,{item:offer.item,location:{zone:'recovery'}},stats.stats,true);detail.append(button('Buy · '+offer.price+'g',()=>this.send('buy',{id:offer.id})));}
  else detail.append(el('p','Select an item to inspect, equip, move, or manage.'));
  for(const o of Object.values(inv.items).filter(o=>o.location.zone==='recovery')){detail.append(button('Recover '+o.item.name,()=>this.send('move',{id:o.item.id,zone:'bag'})));}
  layout.append(left,middle,right);this.dialog.replaceChildren(head,wallet,progression,mode,layout,detail,el('p',this.message,'inventory-message'));
 }
 private format(n:number,unit=''){return String(Math.round(n*100)/100)+unit;}
 private hideTip(){this.tip?.remove();this.tip=null;}
 private inspectOnHover(target:HTMLElement,inv:Inventory,item:OwnedItem){
  const show=()=>{
   this.hideTip();const tip=el('aside','','item-hover-tip');tip.setAttribute('role','tooltip');
   tip.append(el('h3',item.name,rarity(item)));
   if(isGem(item))tip.append(el('p','+'+gemPower(item)+' '+gemAttribute(item).toUpperCase()+' · Socketable gem'));
   else{tip.append(el('p','Level '+item.level+' · '+item.rarity+' · Durability '+item.durability+'/'+item.maxDurability));if(item.element)tip.append(el('p','Element: '+item.element));this.appendComparison(tip,inv,item);}
   this.dialog.append(tip);this.tip=tip;
   const rect=target.getBoundingClientRect(),size=tip.getBoundingClientRect(),x=rect.right+10+size.width<=innerWidth-8?rect.right+10:Math.max(8,rect.left-size.width-10);
   tip.style.left=Math.min(x,innerWidth-size.width-8)+'px';tip.style.top=Math.max(8,Math.min(rect.top,innerHeight-size.height-8))+'px';
  };
  target.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')show();});
  target.addEventListener('pointerleave',()=>this.hideTip());
  target.addEventListener('focus',show);target.addEventListener('blur',()=>this.hideTip());
 }
 private appendComparison(root:HTMLElement,inv:Inventory,item:OwnedItem){
  if(isGem(item))return;
  if(!itemActive(item)){root.append(el('p','Broken — repair before equipping.','stat-down'));return;}
  const comparisons=compareEquipment(inv,item,this.kit);if(!comparisons.length)return;
  const grid=el('div','','comparison-columns');
  for(const c of comparisons){
   const column=el('div','','comparison-card');column.append(el('h4',slotName[c.slot]),el('small','Replaces: '+(c.replaced.join(' + ')||'Empty')));
   for(const change of c.changes){const row=el('div','','comparison-row');row.append(el('span',change.label),el('strong',(change.delta>0?'+':'')+this.format(change.delta,change.unit),change.better?'stat-up':'stat-down'));column.append(row);}
   for(const ability of c.abilities)column.append(el('p',ability,'comparison-ability'));
   if(!c.changes.length&&!c.abilities.length)column.append(el('p','No combat stat change.'));
   grid.append(column);
  }
  root.append(grid);
 }
 private progressionPanel(inv:Inventory){
  const p=progressionOf(inv),next=xpToNext(p.level),root=document.createElement('details');root.className='progression-panel';root.open=this.progressionOpen;root.ontoggle=()=>{this.progressionOpen=root.open;};
  root.append(el('summary','Level '+p.level+' · '+(next?p.xp+' / '+next+' XP':'Max level')+' · '+availablePoints(p)+' attribute points · '+abilityPoints(p.level)+' ability points'));
  const bar=document.createElement('progress');bar.max=next||1;bar.value=next?p.xp:1;bar.setAttribute('aria-label','Level progress');root.append(bar);
  const row=el('div','','progression-fields'),inputs={} as Record<'str'|'dex'|'int',HTMLInputElement>;
  const available=el('span','');const apply=button('Apply attributes',()=>this.send('allocate',{allocated:{str:Number(inputs.str.value),dex:Number(inputs.dex.value),int:Number(inputs.int.value)}}));
  const recalc=()=>{const values=Object.values(inputs).map(i=>Number(i.value)),valid=values.every(v=>Number.isInteger(v)&&v>=0),remaining=attributePoints(p.level)-values.reduce((a,b)=>a+b,0);available.textContent=valid?'Unspent: '+remaining:'Enter whole, nonnegative values.';apply.disabled=!this.hub||!valid||remaining<0;};
  for(const a of ['str','dex','int'] as const){const lab=el('label',a.toUpperCase());const input=document.createElement('input');input.type='number';input.min='0';input.max=String(attributePoints(p.level));input.step='1';input.value=String(p.allocated[a]);input.disabled=!this.hub;input.setAttribute('aria-label',a.toUpperCase()+' allocated points');input.oninput=recalc;inputs[a]=input;lab.append(input);row.append(lab);}
  const refund=button('Refund all',()=>{for(const input of Object.values(inputs))input.value='0';recalc();});refund.disabled=!this.hub;
  row.append(refund,apply,available);recalc();root.append(row,el('small',this.hub?'Set your allocated points and apply. Free reallocation in the hub. Spend ability points in Skills.':'Earn XP in equipment rifts; allocate points in the hub.'));
  return root;
 }
 private details(root:HTMLElement,inv:Inventory,o:Owned,stats:ReturnType<typeof gearLoadout>['stats'],preview=false){
  const i=o.item,l=o.location,id=i.id;root.append(el('h3',i.name,rarity(i)));
  if(isGem(i)){root.append(el('p','+'+gemPower(i)+' '+gemAttribute(i).toUpperCase()));}
  else {
   root.append(el('p',i.rarity+' · Level '+i.level+' · Durability '+i.durability+'/'+i.maxDurability+(i.element?' · '+i.element:'')));
   if(i.baseDamage)root.append(el('p','Base damage '+i.baseDamage+' · Scaled '+itemWeaponDamage(i,stats)+' · '+Object.entries(i.grades).map(([a,g])=>a.toUpperCase()+' '+g).join(' / ')));
   if(i.armor)root.append(el('p','Armor '+itemStat(i,'armor')));if(i.block)root.append(el('p','Block '+Math.round(itemBlock(i)*100)+'%'));
   for(const a of [i.implicit,...i.affixes])if(a){const def=AFFIX_DEFINITIONS[a.id];root.append(el('p',def.name+' +'+(def.unit==='percent'?(a.value*100).toFixed(1)+'%':a.value)+(i.modifier==='glass'?' (Glass ×1.5)':'')));}
   i.sockets.forEach((gem,index)=>{const row=el('div','','inventory-offer');row.append(el('span','Socket '+(index+1)+': '+(gem?inv.items[gem]?.item.name??'Gem':'Empty')));
    if(!preview&&this.hub&&(l.zone==='bag'||l.zone==='equipped')){if(gem)row.append(button('Remove · '+(inv.items[gem]&&isGem(inv.items[gem].item)?5*(inv.items[gem].item as import('../shared/inventory.ts').Gem).tier:0)+'g',()=>this.send('unsocket',{id,index})));
     else {const gems=Object.values(inv.items).filter(x=>x.location.zone==='bag'&&isGem(x.item));const select=document.createElement('select');for(const g of gems){const opt=document.createElement('option');opt.value=g.item.id;opt.textContent=g.item.name;select.append(opt);}if(gems.length)row.append(select,button('Socket',()=>this.send('socket',{id,index,gem:select.value})));}}
    root.append(row);});
  }
  if(!isGem(i)&&(l.zone==='bag'||l.zone==='stash'||preview)){
   this.appendComparison(root,inv,i);
  }
  if(!this.hub||preview)return;
  const actions=el('div','','inventory-tabs');
  if(l.zone==='bag'){if(this.pane==='stash'&&this.stashNearby)actions.append(button('To stash',()=>this.send('move',{id,zone:'stash',tab:this.tab})));actions.append(button('Sell · '+itemValue(i)+'g',()=>this.send('sell',{id})),button('Salvage · '+salvageValue(i),()=>this.send('salvage',{id})));
   if(!isGem(i))for(const slot of allowedSlots(i))actions.append(button('Equip '+slotName[slot],()=>this.send('equip',{id,slot})));
   else {const matching=Object.values(inv.items).filter(x=>x.location.zone==='bag'&&isGem(x.item)&&x.item.gem===i.gem&&x.item.tier===i.tier);if(matching.length>=3&&i.tier<10)actions.append(button('Combine 3 · '+i.tier*10+'g',()=>this.send('combine',{ids:[id,...matching.filter(x=>x.item.id!==id).slice(0,2).map(x=>x.item.id)]})));}
  }else if((l.zone==='stash'&&this.pane==='stash'&&this.stashNearby)||l.zone==='recovery')actions.append(button('To bag',()=>this.send('move',{id,zone:'bag'})));
  else if(l.zone==='equipped')actions.append(button('Unequip',()=>this.send('unequip',{id})));
  if(!isGem(i)&&i.modifier!=='glass'&&i.durability<i.maxDurability&&(l.zone==='bag'||l.zone==='equipped'))actions.append(button('Repair · '+repairCost(i)+'g',()=>this.send('repair',{id})));
  root.append(actions);
 }
}
