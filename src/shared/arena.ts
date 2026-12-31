export interface Rect { x: number; y: number; width: number; height: number }
export const ARENA = {
  width: 1400,
  height: 920,
  wall: 28,
  spawn: { x: 700, y: 460 },
  radius: 17,
  speed: 245,
  obstacles: [
    { x: 285, y: 216, width: 178, height: 76 },
    { x: 937, y: 216, width: 178, height: 76 },
    { x: 285, y: 628, width: 178, height: 76 },
    { x: 937, y: 628, width: 178, height: 76 },
    { x: 185, y: 408, width: 96, height: 104 },
    { x: 1119, y: 408, width: 96, height: 104 },
    { x: 647, y: 156, width: 106, height: 74 },
    { x: 647, y: 690, width: 106, height: 74 },
  ] as readonly Rect[],
} as const;

export interface ArenaGeometry {
  width:number; height:number; wall:number; spawn:{x:number;y:number};
  obstacles:readonly Rect[];
}
