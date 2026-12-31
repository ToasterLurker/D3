import { ARENA } from './arena.ts';
import type { ArenaGeometry, Rect } from './arena.ts';
/** Versioned deterministic terrain. A seed identifies the same map on every client. */
export type RiftEnvironment='crypt'|'ruins';
export interface RiftDescriptor {version:1|2;seed:number;environment?:RiftEnvironment}
export const environmentName=(d?:RiftDescriptor)=>d?.environment==='ruins'?'Open Ruins':'Crypt';
export interface RiftChunk {id:number;col:number;row:number;center:{x:number;y:number};variant:number;rotation:number;doors:number[]}
export interface RiftGeometry extends ArenaGeometry {
  chunks:RiftChunk[]; boss:{x:number;y:number}; spawnChunk:number; bossChunk:number;
}
export const RIFT_RULES={cols:3,rows:2,size:520,partition:28,door:184,engageRadius:470} as const;
export function roomRift(room:string):RiftDescriptor {
 let seed=2166136261;for(let i=0;i<room.length;i++)seed=Math.imul(seed^room.charCodeAt(i),16777619);
 return {version:2,seed:seed>>>0,environment:(seed>>>0)%2?'crypt':'ruins'};
}
export function seededRandom(seed:number){
 let s=seed>>>0;
 return ()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};
}
export function generateRift(desc:RiftDescriptor):RiftGeometry {
 const {cols,rows,size,partition,door}=RIFT_RULES,rand=seededRandom(desc.seed);
 const chunks:RiftChunk[]=Array.from({length:cols*rows},(_,id)=>({id,col:id%cols,row:Math.floor(id/cols),center:{x:(id%cols+.5)*size,y:(Math.floor(id/cols)+.5)*size},variant:Math.floor(rand()*3),rotation:Math.floor(rand()*4),doors:[]}));
 const edges:{a:number;b:number;roll:number}[]=[];
 for(const c of chunks){if(c.col+1<cols)edges.push({a:c.id,b:c.id+1,roll:rand()});if(c.row+1<rows)edges.push({a:c.id,b:c.id+cols,roll:rand()});}
 const groups=chunks.map(c=>c.id);
 for(const e of edges.slice().sort((a,b)=>a.roll-b.roll)){
  const ga=groups[e.a],gb=groups[e.b];
  if(ga===gb&&rand()>=.28)continue;
  for(let i=0;i<groups.length;i++)if(groups[i]===gb)groups[i]=ga;
  chunks[e.a].doors.push(e.b);chunks[e.b].doors.push(e.a);
 }
 const corners=chunks.filter(c=>(c.col===0||c.col===cols-1)&&(c.row===0||c.row===rows-1));
 const start=corners[Math.floor(rand()*corners.length)];const boss=chunks[(rows-1-start.row)*cols+(cols-1-start.col)];
 const obstacles:Rect[]=[];
 const openTerrain=desc.version===2&&desc.environment==='ruins';
 if(openTerrain){for(const c of chunks)c.doors=[];for(const e of edges){chunks[e.a].doors.push(e.b);chunks[e.b].doors.push(e.a);}}
 for(const edge of openTerrain?[]:edges){
  const c=chunks[edge.a],vertical=edge.b===edge.a+1,open=c.doors.includes(edge.b);
  const x=vertical?(c.col+1)*size:c.col*size,y=vertical?c.row*size:(c.row+1)*size;
  const add=(offset:number,length:number)=>obstacles.push(vertical?{x:x-partition/2,y:y+offset,width:partition,height:length}:{x:x+offset,y:y-partition/2,width:length,height:partition});
  if(open){const side=(size-door)/2;add(0,side);add(side+door,side);}else add(0,size);
 }
 // Rotatable interior pieces only occupy corner quadrants: keep every center and
 // cardinal door approach clear, even for the largest current enemy.
 const patterns=openTerrain?[[[145,145,100,56],[-145,-145,64,88]],[[145,145,76,76],[-145,145,110,48]],[[145,145,56,110],[-145,-145,100,50],[-145,145,48,48]]]:[[[145,145,64,64],[-145,-145,64,64]],[[145,145,90,48],[-145,145,48,90],[-145,-145,64,64]],[[145,145,56,96],[-145,-145,56,96],[145,-145,56,56]]];
 for(const c of chunks){
  if(c.id===start.id||c.id===boss.id)continue;
  for(const piece of patterns[c.variant]){
   let [x,y,w,h]=piece;
   for(let i=0;i<c.rotation;i++){[x,y]=[-y,x];[w,h]=[h,w];}
   obstacles.push({x:c.center.x+x-w/2,y:c.center.y+y-h/2,width:w,height:h});
  }
 }
 return {width:cols*size,height:rows*size,wall:ARENA.wall,spawn:start.center,boss:boss.center,spawnChunk:start.id,bossChunk:boss.id,chunks,obstacles};
}
const cache=new Map<string,RiftGeometry>();
export function riftGeometry(desc?:RiftDescriptor):ArenaGeometry {
 if(!desc||(desc.version!==1&&desc.version!==2))return ARENA;
 const key=desc.version+':'+desc.seed+':'+(desc.environment??'crypt');
 let map=cache.get(key);
 if(!map){map=generateRift(desc);if(cache.size>=32)cache.delete(cache.keys().next().value!);cache.set(key,map);}
 return map;
}
