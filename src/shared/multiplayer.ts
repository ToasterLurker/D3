import type { Inventory, ShopOffer } from './inventory.ts';
import { DEFAULT_RIFT_OPTIONS } from './rift-run.ts';
import type { RiftOptions, RiftUnlocks } from './rift-run.ts';
import { ARENA } from './arena.ts';
import type { ArenaGeometry } from './arena.ts';
import type { RiftDescriptor } from './rift.ts';
import type { Loadout } from './combat-data.ts';
import type { CombatView } from './combat.ts';
import type { PlayerState } from './simulation.ts';
import { stepPlayer } from './simulation.ts';
import type { InputFrame } from './protocol.ts';
export const PALETTE = ['#63bda6','#e6b86d','#87a8ed','#c998e9','#ec8790','#92cb74'];
export interface Profile { id:string; name:string; color:string }
export interface Presence extends Profile, PlayerState {}
export interface Party {gearRun?:boolean; riftOptions?:RiftOptions; id:string; members:string[]; active:string|null; ready:Record<string,'pending'|'yes'|'later'>|null; closeVotes:string[]|null }
export interface Invite { from:string; to:string; party:string; expires:number }
export interface PartyData { parties:Party[]; invites:Invite[] }
export interface PartyView extends Party { people:(Profile & {online:boolean; room:string})[] }
export interface WorldView { type:'world'; unlocks?:RiftUnlocks; rift?:RiftDescriptor; loadout?:Loadout; self:Profile; room:string; players:Presence[]; hub:Profile[]; party:PartyView|null; invites:{party:string; from:Profile}[] }
export interface InventoryView {type:'inventory'; inventory:Inventory; offers:ShopOffer[]}
export type ServerMessage = InventoryView | WorldView | CombatView | {type:'position'; player:Presence; sequence:number; room?:string} | {type:'notice';text:string};
export const HUB='hub';
export function moveAuthoritative(state:PlayerState,input:InputFrame,elapsedMs:number,arena:ArenaGeometry=ARENA) {
  let remaining=Math.min(150,Math.max(0,elapsedMs))/1000;
  let result=state;
  while(remaining>0.00001){const dt=Math.min(remaining,1/60);result=stepPlayer(result,input,dt,arena);remaining-=dt;}
  return result;
}
export class PartyBook {
  data:PartyData;
  constructor(data:PartyData={parties:[],invites:[]}){this.data=data;}
  party(id:string){return this.data.parties.find(p=>p.members.includes(id));}
  private require(id:string){const p=this.party(id);if(!p)throw Error('You are not in a party.');return p;}
  private prune(now:number){this.data.invites=this.data.invites.filter(i=>i.expires>now);}
  invite(from:string,to:string,now:number,newId:string){
    this.prune(now);
    if(from===to||this.party(to))throw Error('That player is already in a party.');
    let p=this.party(from);
    if(!p){p={id:newId,members:[from],active:null,ready:null,closeVotes:null};this.data.parties.push(p);}
    if(p.members.length>=4)throw Error('Party is full.');
    if(p.ready)throw Error('Finish the ready check first.');
    this.data.invites=this.data.invites.filter(i=>!(i.party===p.id&&i.to===to));
    this.data.invites.push({from,to,party:p.id,expires:now+120000});
  }
  accept(id:string,party:string,now:number){
    this.prune(now);
    if(this.party(id))throw Error('Leave your current party first.');
    const i=this.data.invites.find(i=>i.to===id&&i.party===party);
    const p=this.data.parties.find(p=>p.id===party);
    if(!i||!p||!p.members.includes(i.from))throw Error('Invite has expired.');
    if(p.members.length>=4||p.ready||p.closeVotes)throw Error('Party cannot accept members right now.');
    p.members.push(id);this.data.invites=this.data.invites.filter(i=>i.to!==id);
  }
  decline(id:string,party:string){this.data.invites=this.data.invites.filter(i=>!(i.to===id&&i.party===party));}
  leave(id:string){
    const p=this.require(id);p.members=p.members.filter(m=>m!==id);
    if(p.ready)delete p.ready[id];
    p.closeVotes=null;
    this.data.invites=this.data.invites.filter(i=>i.from!==id&&i.to!==id);
    if(!p.members.length){this.data.parties=this.data.parties.filter(x=>x!==p);this.data.invites=this.data.invites.filter(i=>i.party!==p.id);}
  }
  open(id:string,online:Set<string>,options:RiftOptions=DEFAULT_RIFT_OPTIONS){
    let p=this.party(id);
    if(!p){p={id:crypto.randomUUID(),members:[id],active:null,ready:null,closeVotes:null};this.data.parties.push(p);}
    if(p.active||p.ready)throw Error('Your party already has an instance or ready check.');
    p.riftOptions={...options};p.ready=Object.fromEntries(p.members.map(m=>[m,m===id?'yes':online.has(m)?'pending':'later']));
  }
  respond(id:string,yes:boolean){const p=this.require(id);if(!p.ready)throw Error('No ready check.');p.ready[id]=yes?'yes':'later';}
  cancel(id:string){const p=this.require(id);p.ready=null;}
  finishReady(p:Party,room:string){
    if(!p.ready||Object.values(p.ready).includes('pending'))return [];
    const entrants=p.members.filter(m=>p.ready?.[m]==='yes');
    p.ready=null;if(entrants.length)p.active=room;
    return entrants;
  }
  disconnect(id:string){const p=this.party(id);if(p?.ready?.[id]==='pending')p.ready[id]='later';if(p?.closeVotes)p.closeVotes=null;}
  canEnter(id:string){const p=this.party(id);if(!p?.active)throw Error('No active party instance.');return p.active;}
  close(id:string,online:Set<string>){
    const p=this.require(id);if(!p.active)throw Error('No active instance.');
    p.closeVotes=[...new Set([...(p.closeVotes??[]),id])];
    if(p.members.every(m=>!online.has(m)||p.closeVotes!.includes(m))){
      p.active=null;p.closeVotes=null;return [...p.members];
    }
    return [];
  }
  cancelClose(id:string){this.require(id).closeVotes=null;}
}
