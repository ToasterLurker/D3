import { ELEMENTS, WEAPON_ABILITIES, magical } from '../shared/combat-data.ts';
import type { Attributes, Element, Weapon } from '../shared/combat-data.ts';
import { ITEM_SUBTYPES, RARITIES, ITEM_LEVEL_CAP, AFFIX_DEFINITIONS } from '../shared/item-data.ts';
import type { ItemRoll, ItemAffix, Rarity } from '../shared/item-data.ts';
import { generateItem, itemSubtype, itemStat, itemBlock, itemAttributes, itemWeaponDamage, itemAbilityDamage, itemPrimaryCooldown } from '../shared/items.ts';

const el=<K extends keyof HTMLElementTagNameMap>(tag:K,text='',className='')=>{
 const node=document.createElement(tag);node.textContent=text;if(className)node.className=className;return node;
};
const titleCase=(s:string)=>s[0].toUpperCase()+s.slice(1);
const prop=(label:string,value:string)=>{const node=el('div','','item-property');node.append(el('span',label),el('strong',value));return node;};
const affixText=(a:ItemAffix)=>{const def=AFFIX_DEFINITIONS[a.id];return '+'+(def.unit==='percent'?(a.value*100).toFixed(1).replace(/\.0$/,'')+'%':a.value)+' '+def.name;};
function card(item:ItemRoll,attributes:Attributes){
 const node=el('article','','item-roll-card '+item.rarity);
 node.append(el('h3',item.name),el('p',titleCase(item.rarity)+' · Item level '+item.level,'item-roll-meta'));
 if(item.baseDamage){
  const own=itemAttributes(item),stats={str:attributes.str+own.str,dex:attributes.dex+own.dex,int:attributes.int+own.int};
  node.append(prop('Base damage',String(item.baseDamage)),prop('Total weapon damage',String(itemWeaponDamage(item,stats))));
  const grades=el('div','','item-grade-row');
  for(const a of ['str','dex','int'] as const){
   const rank=item.grades[a]??'—';const cell=el('div','','item-grade');cell.append(el('span',a.toUpperCase()),el('strong',rank,rank==='S'?'top-grade':''));grades.append(cell);
  }
  node.append(grades,prop('Attack speed attribute',item.speedAttribute?.toUpperCase()??'—'));
  if(item.element)node.append(prop('Element',titleCase(item.element)));
  const family=WEAPON_ABILITIES[item.kind as Weapon];
  node.append(prop(family[0].name+' (per hit)',String(itemAbilityDamage(item,0,stats))),prop(family[1].name+' (per hit)',String(itemAbilityDamage(item,1,stats))),prop('Primary cooldown',(itemPrimaryCooldown(item,stats)/1000).toFixed(2)+'s'));
 }
 if(item.armor)node.append(prop('Base armor',String(item.armor)),prop('Total armor',String(itemStat(item,'armor'))));
 if(item.block)node.append(prop('Block',Math.round(itemBlock(item)*100)+'%'));
 if(item.kind==='buckler')node.append(prop('Ability','Parry'));
 const rolls=el('div','','item-roll-properties');
 if(item.implicit){rolls.append(el('h4','Inherent property'),el('p',affixText(item.implicit),'item-implicit'));}
 rolls.append(el('h4',item.affixes.length+' randomized affix'+(item.affixes.length===1?'':'es')));
 if(!item.affixes.length)rolls.append(el('p','None','item-muted'));
 else for(const a of item.affixes)rolls.append(el('p',affixText(a)));
 if(item.modifier==='glass')rolls.append(el('p','Glass · +50% numerical item stats','item-glass'),el('small','Shown affix rolls are before Glass amplification.','item-muted'));
 if(item.rarity==='legendary')rolls.append(el('p','Unique effect reserved · design pending','item-legendary'));
 node.append(rolls);
 node.append(prop('Durability',item.durability+'/'+item.maxDurability),prop('Inventory footprint',item.size.join(' × ')),prop('Attribute sockets',String(item.sockets.length)));
 if(item.augmentSlots.length)node.append(prop('Ability augment slots',String(item.augmentSlots.length)));
 return node;
}
let active:HTMLDialogElement|null=null;
export function closeItemPreview(){active?.close();}
export function openItemPreview(attributes:Attributes){
 if(active?.open){active.focus();return;}
 const dialog=el('dialog','','item-preview-dialog');active=dialog;
 const heading=el('div','','item-preview-heading');const title=el('h2','Item generation preview');title.id='item-preview-title';dialog.setAttribute('aria-labelledby',title.id);
 const close=el('button','Close');close.type='button';close.onclick=()=>dialog.close();heading.append(title,close);
 dialog.append(heading,el('p','Roll two examples of the same subtype, level and rarity. Preview items are not owned or equipped.','item-preview-note'));
 const controls=el('form','','item-preview-controls');
 const select=(label:string)=>{const wrap=el('label',label),field=el('select');field.setAttribute('aria-label',label);wrap.append(field);controls.append(wrap);return {wrap,field};};
 const subtype=select('Subtype');
 const groups:Record<string,HTMLOptGroupElement>={};
 for(const s of ITEM_SUBTYPES){
  const groupName=s.kind==='helmet'||s.kind==='armor'||s.kind==='ring'||s.kind==='amulet'?'Armor and accessories':'Hand equipment';
  let group=groups[groupName];if(!group){group=el('optgroup');group.label=groupName;groups[groupName]=group;subtype.field.append(group);}
  const option=el('option',s.name);option.value=s.id;group.append(option);
 }
 subtype.field.value='scimitar';
 const levelLabel=el('label','Item level'),level=el('input');level.type='number';level.min='1';level.max=String(ITEM_LEVEL_CAP);level.step='1';level.value='10';level.setAttribute('aria-label','Item level');levelLabel.append(level);controls.append(levelLabel);
 const rarity=select('Rarity');for(const r of RARITIES){const o=el('option',titleCase(r));o.value=r;rarity.field.append(o);}
 const element=select('Element');for(const v of ELEMENTS){const o=el('option',titleCase(v));o.value=v;element.field.append(o);}
 const glassLabel=el('label','','item-glass-check'),glass=el('input');glass.type='checkbox';glass.setAttribute('aria-label','Glass modifier');glassLabel.append(glass,el('span','Glass modifier'));controls.append(glassLabel);
 const roll=el('button','Roll pair','item-roll-button');roll.type='submit';controls.append(roll);
 const result=el('div','','item-preview-results');result.setAttribute('aria-live','polite');
 const hint=el('p','Damage uses your saved sandbox attributes plus each item’s attribute bonuses.','item-preview-note');
 dialog.append(controls,hint,result);
 const refresh=()=>{
  const s=itemSubtype(subtype.field.value)!;
  element.wrap.hidden=!magical(s.kind as Weapon);glass.disabled=rarity.field.value==='common';if(glass.disabled)glass.checked=false;
 };
 const generate=()=>{
  refresh();const n=Number(level.value);if(!Number.isInteger(n)||n<1||n>ITEM_LEVEL_CAP){level.reportValidity();return;}
  const ids=crypto.getRandomValues(new Uint32Array(2));result.replaceChildren();
  for(let i=0;i<2;i++){
   const item=generateItem({id:'preview-'+i+'-'+ids[i],seed:ids[i],subtype:subtype.field.value,level:n,rarity:rarity.field.value as Rarity,
    element:element.wrap.hidden?undefined:element.field.value as Element,modifier:glass.checked?'glass':undefined});
   result.append(card(item,attributes));
  }
 };
 controls.onsubmit=e=>{e.preventDefault();generate();};
 subtype.field.onchange=generate;rarity.field.onchange=generate;element.field.onchange=generate;glass.onchange=generate;level.onchange=generate;
 dialog.addEventListener('close',()=>{dialog.remove();if(active===dialog)active=null;});
 document.body.append(dialog);generate();dialog.showModal();
}
