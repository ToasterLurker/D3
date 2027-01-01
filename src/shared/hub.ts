export const HUB_STATIONS=[
 {id:'rift',name:'Rift Obelisk',x:700,y:193,color:0xa497e5},
 {id:'stash',name:'Stash',x:374,y:254,color:0xe8b975},
 {id:'merchant',name:'Merchant',x:1026,y:254,color:0xe8cf83},
 {id:'jeweler',name:'Jeweler',x:1026,y:666,color:0x81ddd5},
 {id:'blacksmith',name:'Blacksmith',x:374,y:666,color:0xc5b7a8},
] as const;
export type HubStation=typeof HUB_STATIONS[number];
export const HUB_INTERACT_RADIUS=125;
export function nearStation(position:{x:number;y:number},id:HubStation['id']):boolean{
 const station=HUB_STATIONS.find(s=>s.id===id)!;
 return Math.hypot(position.x-station.x,position.y-station.y)<=HUB_INTERACT_RADIUS;
}
export function nearestStation(position:{x:number;y:number}):HubStation|undefined{
 return HUB_STATIONS.filter(s=>nearStation(position,s.id)).sort((a,b)=>Math.hypot(position.x-a.x,position.y-a.y)-Math.hypot(position.x-b.x,position.y-b.y))[0];
}
