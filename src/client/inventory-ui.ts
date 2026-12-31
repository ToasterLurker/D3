import { progressionOf, xpToNext, attributePoints, abilityPoints, availablePoints } from '../shared/progression.ts';
import { dimensions, equipped, equipItem, addItem, isGem, itemValue, salvageValue, repairCost, tabCost, SLOTS, gemPower, gemAttribute, gearLoadout, INVENTORY_RULES } from '../shared/inventory.ts';
import type { Inventory, ShopOffer, Owned, OwnedItem } from '../shared/inventory.ts';
import { itemStat, itemBlock, allowedSlots, itemWeaponDamage } from '../shared/items.ts';
import { AFFIX_DEFINITIONS } from '../shared/item-data.ts';
import { abilities } from '../shared/combat-data.ts';
import type { Kit } from '../shared/combat-data.ts';
const el=(tag:string,text='',className='')=>{const x=document.createElement(tag);x.textContent=text;x.className=className;return x;};
const button=(text:string,fn:()=>void)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b;};
const slotName={mainHand:'Main hand',offHand:'Off hand',helmet:'Helmet',armor:'Body',ring1:'Ring I',ring2:'Ring II',amulet:'Necklace'};
const rarity=(i:OwnedItem)=>isGem(i)?'gem':i.rarity;
export class InventoryPanel {
 private dialog=document.createElement('dialog');
 private selected='';private selectedOffer='';private tab=0;private pane:'stash'|'shop'='stash';
 private progressionOpen=false;private data:Inventory|null=null;private offers:ShopOffer[]=[];private hub=true;private kit:Kit='warrior';private message='';
 constructor(private command:(m:Record<string,unknown>)=>void){
  this.dialog.className='inventory-dialog';document.body.append(this.dialog);
 }
 update(data:Inventory,offers:ShopOffer[],hub:boolean,kit:Kit){this.data=data;this.offers=offers;this.hub=hub;this.kit=kit;this.message='';if(this.dialog.open)this.render();}
 location(hub:boolean,kit:Kit){this.hub=hub;this.kit=kit;if(this.dialog.open)this.render();}
 notice(message:string){this.message=message;if(this.dialog.open)this.render();}
 close(){this.dialog.close();}
 toggle(){if(this.dialog.open)this.close();else if(this.data){this.render();this.dialog.showModal();}}
 private send(action:string,data:Record<string,unknown>={}){this.command({action,...data});}
 private render(){
  const inv=this.data;if(!inv)return;
  this.tab=Math.min(this.tab,inv.tabs-1);const selected=inv.items[this.selected];if(!selected)this.selected='';
  const pick=(id:string)=>{this.selectedOffer='';this.selected=this.selected===id?'':id;this.render();};
  const head=el('div','','inventory-header');head.append(el('h2','Equipment & inventory'),button('Close',()=>this.close()));
  const wallet=el('div',inv.gold+' gold   ·   '+inv.materials+' materials   ·   '+inv.keys+' keys','inventory-wallet');
  const progression=this.progressionPanel(inv);
  const layout=el('div','','inventory-layout'),left=el('section'),middle=el('section'),right=el('section');
  const mode=el('div','','inventory-mode');mode.append(el('strong','Next rift: '+(inv.mode==='equipment'?'Equipment':'Sandbox')));
  if(this.hub)mode.append(button(inv.mode==='equipment'?'Use sandbox':'Use equipment',()=>this.send('mode',{mode:inv.mode==='equipment'?'sandbox':'equipment'})));
  mode.append(el('small',this.hub?'Equipment rifts earn personal loot. The opener chooses the party mode.':'Equipment and vendors are managed in the hub.'));
  const stats=gearLoadout(inv,this.kit),skills=abilities(stats);left.append(el('h3','Equipped'),el('p',`STR ${stats.stats.str} · DEX ${stats.stats.dex} · INT ${stats.stats.int}`),el('p',skills[0].name+' / '+skills[1].name));
  for(const slot of SLOTS){const o=equipped(inv,slot),b=button(slotName[slot]+': '+(o?.item.name??'Empty'),()=>o?pick(o.item.id):selected&&this.hub&&this.send('equip',{id:selected.item.id,slot}));b.className='gear-slot '+(o?rarity(o.item):'')+(o?.item.id===this.selected?' selected':'');left.append(b);}
  const grid=(zone:'bag'|'stash')=>{
   const [w,h]=dimensions(zone),g=el('div','','inventory-grid');g.style.gridTemplateColumns='repeat('+w+',minmax(0,1fr))';g.style.gridTemplateRows='repeat('+h+',1fr)';
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){const b=button('',()=>{if(selected&&(selected.location.zone==='bag'||selected.location.zone==='stash'||selected.location.zone==='recovery'))this.send('move',{id:selected.item.id,zone,x,y,tab:this.tab});});b.className='inventory-cell';b.style.gridColumn=String(x+1);b.style.gridRow=String(y+1);b.setAttribute('aria-label',zone+' '+(x+1)+', '+(y+1));g.append(b);}
   for(const o of Object.values(inv.items)){const l=o.location;if(l.zone!==zone||(zone==='stash'&&l.tab!==this.tab))continue;
    const b=button(o.item.name,()=>pick(o.item.id));b.title=o.item.name;b.className='inventory-tile '+rarity(o.item)+(this.selected===o.item.id?' selected':'');b.style.gridColumn=(l.x+1)+' / span '+o.item.size[0];b.style.gridRow=(l.y+1)+' / span '+o.item.size[1];g.append(b);}
   return g;
  };
  middle.append(el('h3','Bag'),grid('bag'),button('Arrange bag',()=>this.send('arrange',{zone:'bag'})));
  if(this.hub){const tabs=el('div','','inventory-tabs');tabs.append(button('Stash',()=>{this.pane='stash';this.render();}),button('Merchant / Jeweler',()=>{this.pane='shop';this.render();}));right.append(tabs);
   if(this.pane==='stash'){const t=el('div','','inventory-tabs');for(let i=0;i<inv.tabs;i++)t.append(button(''+(i+1),()=>{this.tab=i;this.render();}));if(inv.tabs<INVENTORY_RULES.maxTabs)t.append(button('+ '+tabCost(inv)+'g',()=>this.send('tab')));right.append(t,grid('stash'),button('Arrange stash',()=>this.send('arrange',{zone:'stash',tab:this.tab})));}
   else {for(const o of this.offers){const row=el('div','','inventory-offer '+rarity(o.item));row.append(el('span',o.item.name+(isGem(o.item)?'':' · Lv '+o.item.level)),button('Inspect · '+o.price+'g',()=>{this.selected='';this.selectedOffer=o.id;this.render();}));right.append(row);}}
  }
  const detail=el('section','','inventory-detail');const offer=this.hub&&this.pane==='shop'?this.offers.find(o=>o.id===this.selectedOffer):undefined;
  if(selected)this.details(detail,inv,selected,stats.stats);
  else if(offer){this.details(detail,inv,{item:offer.item,location:{zone:'recovery'}},stats.stats,true);detail.append(button('Buy · '+offer.price+'g',()=>this.send('buy',{id:offer.id})));}
  else detail.append(el('p','Select an item to inspect, equip, move, or manage.'));
  for(const o of Object.values(inv.items).filter(o=>o.location.zone==='recovery')){detail.append(button('Recover '+o.item.name,()=>this.send('move',{id:o.item.id,zone:'bag'})));}
  layout.append(left,middle,right);this.dialog.replaceChildren(head,wallet,progression,mode,layout,detail,el('p',this.message,'inventory-message'));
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
  row.append(refund,apply,available);recalc();root.append(row,el('small',this.hub?'Set your allocated points and apply. Free reallocation in the hub. Ability points are reserved for the skill trees.':'Earn XP in equipment rifts; allocate points in the hub.'));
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
  if(!isGem(i)&&(l.zone==='bag'||preview)){
   for(const slot of allowedSlots(i)){
    const old=equipped(inv,slot),draft=structuredClone(inv);
    try{if(preview)addItem(draft,i);equipItem(draft,id,slot);const next=gearLoadout(draft,this.kit),current=gearLoadout(inv,this.kit);
      const diff=(n:number)=>n>=0?'+'+n:String(n);
      root.append(el('p',slotName[slot]+' vs '+(old?.item.name??'empty')+' · STR '+diff(next.stats.str-current.stats.str)+' / DEX '+diff(next.stats.dex-current.stats.dex)+' / INT '+diff(next.stats.int-current.stats.int)+' · LMB '+diff((abilities(next)[0].finalDamage??0)-(abilities(current)[0].finalDamage??0))+' dmg · RMB '+diff((abilities(next)[1].finalDamage??0)-(abilities(current)[1].finalDamage??0))+' dmg · Armor '+diff((next.defenses?.physical??0)-(current.defenses?.physical??0))));}
    catch{root.append(el('p',slotName[slot]+': make bag space or repair the item to equip.'));}
   }
  }
  if(!this.hub||preview)return;
  const actions=el('div','','inventory-tabs');
  if(l.zone==='bag'){actions.append(button('To stash',()=>this.send('move',{id,zone:'stash',tab:this.tab})),button('Sell · '+itemValue(i)+'g',()=>this.send('sell',{id})),button('Salvage · '+salvageValue(i),()=>this.send('salvage',{id})));
   if(!isGem(i))for(const slot of allowedSlots(i))actions.append(button('Equip '+slotName[slot],()=>this.send('equip',{id,slot})));
   else {const matching=Object.values(inv.items).filter(x=>x.location.zone==='bag'&&isGem(x.item)&&x.item.gem===i.gem&&x.item.tier===i.tier);if(matching.length>=3&&i.tier<10)actions.append(button('Combine 3 · '+i.tier*10+'g',()=>this.send('combine',{ids:[id,...matching.filter(x=>x.item.id!==id).slice(0,2).map(x=>x.item.id)]})));}
  }else if(l.zone==='stash'||l.zone==='recovery')actions.append(button('To bag',()=>this.send('move',{id,zone:'bag'})));
  else if(l.zone==='equipped')actions.append(button('Unequip',()=>this.send('unequip',{id})));
  if(!isGem(i)&&i.modifier!=='glass'&&i.durability<i.maxDurability&&(l.zone==='bag'||l.zone==='equipped'))actions.append(button('Repair · '+repairCost(i)+'g',()=>this.send('repair',{id})));
  root.append(actions);
 }
}
