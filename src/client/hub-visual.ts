import type Phaser from 'phaser';
import { HUB_STATIONS } from '../shared/hub.ts';
import type { HubStation } from '../shared/hub.ts';
const line=(g:Phaser.GameObjects.Graphics,x:number,y:number,points:number[][],close=false)=>{
 g.beginPath();g.moveTo(x+points[0][0],y+points[0][1]);for(const [a,b] of points.slice(1))g.lineTo(x+a,y+b);if(close)g.closePath();g.strokePath();
};
const polygon=(g:Phaser.GameObjects.Graphics,x:number,y:number,points:number[][],color:number)=>{
 g.fillStyle(color,1);g.beginPath();g.moveTo(x+points[0][0],y+points[0][1]);for(const [a,b] of points.slice(1))g.lineTo(x+a,y+b);g.closePath();g.fillPath();g.strokePath();
};
export function drawWaystone(g:Phaser.GameObjects.Graphics,x:number,y:number){
 g.fillStyle(0x162823,.95).fillCircle(x,y,61);g.lineStyle(3,0x80b5a6,.85).strokeCircle(x,y,58);
 g.lineStyle(2,0x548b80,.95).strokeCircle(x,y,48);
 const pts=Array.from({length:6},(_,i)=>[Math.sin(i*Math.PI/3)*46,-Math.cos(i*Math.PI/3)*46]);
 line(g,x,y,[pts[0],pts[2],pts[4]],true);line(g,x,y,[pts[1],pts[3],pts[5]],true);
 for(let i=0;i<6;i++){const a=i*Math.PI/3;g.lineBetween(x+Math.sin(a)*52,y-Math.cos(a)*52,x+Math.sin(a)*58,y-Math.cos(a)*58);}
 g.fillStyle(0x92d9c3,.5).fillCircle(x,y,4);
}
export function drawHubStation(g:Phaser.GameObjects.Graphics,s:HubStation){
 const {x,y,color}=s;
 g.fillStyle(0x152024,.9).fillRoundedRect(x-43,y-37,86,74,10);
 g.lineStyle(2,color,.6).strokeRoundedRect(x-43,y-37,86,74,10);
 g.lineStyle(2.5,color,1);
 if(s.id==='stash'){
  g.fillStyle(0x675139,1).fillRoundedRect(x-30,y-22,60,44,8);g.strokeRoundedRect(x-30,y-22,60,44,8);
  g.lineBetween(x-29,y-3,x+29,y-3);g.lineBetween(x-21,y-19,x-21,y+20);g.lineBetween(x+21,y-19,x+21,y+20);
  g.fillStyle(0xcda567,1).fillRoundedRect(x-6,y-7,12,14,2);g.lineStyle(2,0x372b22,1).strokeRoundedRect(x-6,y-7,12,14,2);
  g.fillStyle(0x372b22,1).fillCircle(x,y-2,2);g.fillRect(x-1,y-1,2,4);
 }else if(s.id==='rift'){
  polygon(g,x,y,[[-13,23],[-9,-18],[0,-32],[9,-18],[13,23]],0x393451);
  polygon(g,x,y,[[-13,23],[13,23],[23,30],[-23,30]],0x4e4568);
  g.lineBetween(x-9,y-18,x+9,y-18);
  line(g,x,y,[[-4,-10],[4,-10],[0,-5],[-4,-10]]);line(g,x,y,[[-3,1],[3,1],[3,7],[-3,7]],true);line(g,x,y,[[-4,18],[0,11],[4,18]],true);
 }else if(s.id==='jeweler'){
  polygon(g,x,y,[[-31,-9],[-20,-24],[20,-24],[31,-9],[0,27]],0x24534f);
  line(g,x,y,[[-31,-9],[31,-9]]);line(g,x,y,[[-20,-24],[-13,-9],[0,27],[13,-9],[20,-24]]);line(g,x,y,[[-13,-9],[0,-24],[13,-9]]);
 }else if(s.id==='merchant'){
  polygon(g,x,y,[[-17,-27],[-8,-24],[0,-28],[8,-24],[17,-27],[19,-20],[6,-10],[-6,-10],[-19,-20]],0x615433);
  g.fillStyle(0x615433,1).fillEllipse(x,y+9,44,39);g.strokeEllipse(x,y+9,44,39);
  g.lineBetween(x-9,y-10,x+9,y-10);line(g,x,y,[[7,-1],[1,-4],[-6,-1],[-7,5],[7,11],[6,17],[-1,20],[-8,17]]);g.lineBetween(x,y-7,x,y+24);
 }else{
  polygon(g,x,y,[[-30,0],[30,0],[27,10],[10,12],[9,19],[18,28],[-18,28],[-9,19],[-10,12],[-20,10]],0x4c5055);
  polygon(g,x,y,[[-6,-9],[11,-26],[15,-22],[-2,-5]],0x846a4f);
  polygon(g,x,y,[[5,-28],[9,-34],[28,-21],[24,-15]],0x757e83);
 }
}
export function drawHubDecor(g:Phaser.GameObjects.Graphics){
 drawWaystone(g,700,460);for(const station of HUB_STATIONS)drawHubStation(g,station);
}
