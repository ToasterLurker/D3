import { CLASS_NAMES, CLASS_TREES, SKILL_NODES, TIER_REQUIREMENTS, SANDBOX_SKILL_POINTS, emptyClassBuild, spentSkillPoints, branchPoints, tierAvailable, validateClassBuild, classAbilities } from '../shared/class-skills.ts';
import type { ClassBuild, SkillNode } from '../shared/class-skills.ts';
import { abilityPoints, progressionOf } from '../shared/progression.ts';
import type { Inventory } from '../shared/inventory.ts';
import type { Kit } from '../shared/combat-data.ts';

const el=(tag:string,text='',className='')=>{const node=document.createElement(tag);node.textContent=text;node.className=className;return node;};
const btn=(text:string,fn:()=>void,disabled=false)=>{const b=el('button',text) as HTMLButtonElement;b.type='button';b.onclick=fn;b.disabled=disabled;return b;};
const clone=(b:ClassBuild):ClassBuild=>({kit:b.kit,ranks:{...b.ranks},slots:[...b.slots]});
const signature=(b:ClassBuild)=>JSON.stringify([b.kit,Object.entries(b.ranks).sort(),b.slots]);
const nice=(name:string)=>name.replace(/([a-z])([A-Z])/g,'$1 $2').replace(':',' · ');
const formatBonus=(key:string,v:number)=>['armor','resistance','resourceKill','resourceCrit','resourceCast','poisonCap','trapCap'].includes(key)||key.startsWith('penetration:')?String(Math.round(v*100)/100):Math.round(v*100)+'%';
export class ClassPanel {
 private dialog=document.createElement('dialog');
 private inv:Inventory|null=null;private hub=true;private kit:Kit='warrior';
 private draft:ClassBuild|null=null;private branch='';private selected='';private pending=false;private message='';
 constructor(private send:(m:Record<string,unknown>)=>void){
  this.dialog.className='class-dialog';this.dialog.setAttribute('aria-label','Class skill tree');document.body.append(this.dialog);
  this.dialog.addEventListener('close',()=>{this.draft=null;this.pending=false;document.getElementById('game')?.focus({preventScroll:true});});
 }
 private saved(){return (this.inv?.mode==='sandbox'?this.inv?.sandboxClassBuild:this.inv?.classBuild)??emptyClassBuild(this.kit);}
 private budget(){return this.inv?.mode==='sandbox'?SANDBOX_SKILL_POINTS:abilityPoints(progressionOf(this.inv??{}).level);}
 update(inv:Inventory,hub:boolean,kit:Kit){
  const changed=this.inv?.mode!==inv.mode;this.inv=inv;this.hub=hub;this.kit=kit;
  if(this.pending&&this.draft&&signature(this.saved())===signature(this.draft)){this.pending=false;this.message='Build saved.';}
  if(this.dialog.open){if(changed||!this.draft){this.draft=clone(this.saved());this.branch='';this.selected='';this.pending=false;}this.render();}
 }
 location(hub:boolean,kit:Kit){this.hub=hub;this.kit=kit;if(this.dialog.open)this.render();}
 notice(message:string){if(this.dialog.open&&this.pending){this.pending=false;this.message=message;this.render();}}
 open(){if(!this.inv)return;this.draft=clone(this.saved());this.selected='';this.branch='';this.message='';this.pending=false;this.render();if(!this.dialog.open)this.dialog.showModal();}
 close(){if(this.dialog.open)this.dialog.close();}
 toggle(){if(this.dialog.open)this.close();else this.open();}
 private editRank(node:SkillNode,delta:number){
  if(!this.draft||!this.hub||this.pending)return;
  const next=clone(this.draft),rank=(next.ranks[node.id]??0)+delta;
  if(rank<0||rank>node.maxRank)return;
  if(rank)next.ranks[node.id]=rank;else{delete next.ranks[node.id];next.slots=next.slots.map(id=>id===node.id?null:id) as ClassBuild['slots'];}
  try{this.draft=validateClassBuild(next,this.budget());this.message='';}
  catch(e){this.message=e instanceof Error?e.message:'Invalid change.';}
  this.render();
 }
 private render(){
  const b=this.draft;if(!b||!this.inv)return;
  const branches=CLASS_TREES.filter(t=>t.kit===b.kit),br=branches.find(t=>t.id===this.branch)??branches[0];this.branch=br.id;
  const budget=this.budget(),spent=spentSkillPoints(b),editable=this.hub&&!this.pending;
  const head=el('header','','class-header');const title=el('div');title.append(el('h2','Skill tree'),el('small',this.inv.mode==='sandbox'?'Sandbox · '+budget+' test points':'Equipment · Level '+progressionOf(this.inv).level));head.append(title,btn('Close',()=>this.close()));
  const toolbar=el('div','','class-toolbar'),select=document.createElement('select');select.setAttribute('aria-label','Subclass');
  for(const [name,kits] of [['Mage',['arcane','elemental']],['Fighter',['warrior','ranger']]] as [string,Kit[]][]){const group=document.createElement('optgroup');group.label=name;for(const kit of kits){const o=document.createElement('option');o.value=kit;o.textContent=CLASS_NAMES[kit];group.append(o);}select.append(group);}
  select.value=b.kit;select.disabled=!editable;select.onchange=()=>{this.draft=emptyClassBuild(select.value as Kit);this.branch='';this.selected='';this.message='Subclass switch starts a new draft; apply to confirm.';this.render();};
  const points=el('strong',(budget-spent)+' / '+budget+' points available','class-points');
  const reset=btn('Refund all',()=>{this.draft=emptyClassBuild(b.kit);this.selected='';this.message='All points refunded in draft.';this.render();},!editable||spent===0);
  const apply=btn(this.pending?'Saving…':'Apply build',()=>{if(!this.draft)return;this.pending=true;this.message='';this.send({action:'classBuild',mode:this.inv!.mode,build:clone(this.draft)});this.render();window.setTimeout(()=>{if(this.pending&&this.dialog.open){this.pending=false;this.message='No save confirmation received. Try applying again.';this.render();}},5000);},!editable||signature(b)===signature(this.saved()));
  toolbar.append(select,points,reset,apply);
  const tabs=el('nav','','class-tabs');tabs.setAttribute('aria-label','Skill branches');
  for(const branch of branches){const tab=btn(branch.name+' · '+branchPoints(b,branch.id),()=>{this.branch=branch.id;this.selected='';this.message='';this.render();});tab.className=branch===br?'active':'';tabs.append(tab);}
  const slots=el('section','','class-slots');
  const unlocked=Object.keys(b.ranks).map(id=>SKILL_NODES[id]).filter(n=>n.kind==='active');
  b.slots.forEach((id,i)=>{const label=el('label');label.append(el('span','Slot '+(i+1)));const select=document.createElement('select');select.setAttribute('aria-label','Class ability slot '+(i+1));const none=document.createElement('option');none.value='';none.textContent='Unassigned';select.append(none);
   for(const n of unlocked){const o=document.createElement('option');o.value=n.id;o.textContent=n.name+' · R'+b.ranks[n.id];o.disabled=b.slots.some((v,j)=>v===n.id&&j!==i);select.append(o);}select.value=id??'';select.disabled=!editable;select.onchange=()=>{if(!this.draft)return;this.draft.slots[i]=select.value||null;this.render();};label.append(select);slots.append(label);});
  const layout=el('div','','class-layout'),tree=el('section','','class-tree');
  for(let tier=1;tier<=6;tier++){
   const group=el('div','','class-tier'),meta=el('div','','class-tier-label');meta.append(el('b','Tier '+tier),el('small',TIER_REQUIREMENTS[tier-1]+' earlier points'));group.append(meta);
   const list=el('div','','class-node-row');
   for(const n of br.nodes.filter(n=>n.tier===tier)){
    const rank=b.ranks[n.id]??0,available=tierAvailable(b,n),item=btn('',()=>{this.selected=n.id;this.message='';this.render();});
    item.className='class-node '+n.kind+(rank?' learned':'')+(available?' available':' locked')+(this.selected===n.id?' selected':'');
    item.append(el('span',n.kind==='active'?'◆':n.kind==='keystone'?'✦':'●','class-symbol'),el('strong',n.name),el('small',rank+' / '+n.maxRank+(available?'':' · Locked')));item.setAttribute('aria-label',n.name+', '+n.kind+', rank '+rank+' of '+n.maxRank);list.append(item);
   }
   group.append(list);tree.append(group);
  }
  const n=br.nodes.find(n=>n.id===this.selected)??br.nodes[0];this.selected=n.id;const rank=b.ranks[n.id]??0,detail=el('aside','','class-node-detail');
  detail.append(el('div',n.kind==='active'?'Active ability':n.kind==='keystone'?'Keystone':'Passive','class-kind'),el('h3',n.name),el('p',n.description),el('p','Rank '+rank+' / '+n.maxRank));
  if(n.bonus)for(const [key,value] of Object.entries(n.bonus)){detail.append(el('p',nice(key)+': '+formatBonus(key,value)+' per rank'+(rank?' · '+formatBonus(key,value*rank)+' current':'')));}
  if(n.ability){const tmp=clone(b);tmp.ranks[n.id]=Math.max(1,rank);tmp.slots=[n.id,null,null,null];const a=classAbilities(tmp)[0]!;detail.append(el('p',a.element+' · '+(a.cd/1000).toFixed(1)+'s cooldown · '+a.cost+' resource'),el('p',a.base>0?'Base damage '+a.base+' + attribute scaling':'Utility ability'));if(a.radius)detail.append(el('p','Radius '+a.radius));const fx=a.classEffect;if(fx){if(fx.duration)detail.append(el('p','Duration '+(fx.duration/1000).toFixed(1)+'s'));if(fx.heal)detail.append(el('p','Heal '+Math.round(fx.heal*100)+'% max health'));if(fx.guard)detail.append(el('p','Direct damage mitigation '+Math.round(fx.guard*100)+'%'));if(fx.boost)detail.append(el('p','Damage bonus '+Math.round(fx.boost*100)+'%'));if(fx.refill)detail.append(el('p','Restore '+fx.refill+' resource'));}}
  if(!tierAvailable(b,n))detail.append(el('p','Requires '+TIER_REQUIREMENTS[n.tier-1]+' points in earlier tiers and one point in the previous tier.','class-locked-text'));
  const actions=el('div','','class-actions');actions.append(btn('− Refund',()=>this.editRank(n,-1),!editable||!rank),btn('+ Learn / rank up',()=>this.editRank(n,1),!editable||rank>=n.maxRank||spent>=budget||!tierAvailable(b,n)));detail.append(actions);
  if(!this.hub)detail.append(el('p','Skill changes are available in the hub only.'));
  layout.append(tree,detail);
  this.dialog.replaceChildren(head,toolbar,slots,tabs,layout,el('p',this.message,'class-message'));
 }
}
