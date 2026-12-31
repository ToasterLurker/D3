import { ARENA } from './arena.ts';
import type { Rect } from './arena.ts';
import type { InputFrame } from './protocol.ts';

export interface PlayerState {
  x: number;
  y: number;
  angle: number;
}
export function createPlayer(): PlayerState {
  return { ...ARENA.spawn, angle: 0 };
}
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
export function circleOverlapsRect(x: number, y: number, r: number, rect: Rect): boolean {
  const cx = clamp(x, rect.x, rect.x + rect.width);
  const cy = clamp(y, rect.y, rect.y + rect.height);
  return (x - cx) ** 2 + (y - cy) ** 2 < r ** 2;
}
export function canOccupy(x: number, y: number): boolean {
  const r = ARENA.radius;
  if (x < ARENA.wall + r || x > ARENA.width - ARENA.wall - r ||
    y < ARENA.wall + r || y > ARENA.height - ARENA.wall - r) return false;
  return !ARENA.obstacles.some(rect => circleOverlapsRect(x, y, r, rect));
}
/** Deterministic fixed-step movement, independently reusable on a server. */
export function stepPlayer(player: PlayerState, input: InputFrame, seconds: number): PlayerState {
  if (!Number.isFinite(seconds) || seconds <= 0) return { ...player };
  const dt = Math.min(seconds, 1 / 15);
  const axes = Math.max(1, Math.hypot(input.moveX, input.moveY));
  const dx = input.moveX / axes * ARENA.speed * dt;
  const dy = input.moveY / axes * ARENA.speed * dt;
  const left = ARENA.wall + ARENA.radius;
  const right = ARENA.width - left;
  const bottom = ARENA.height - left;
  let { x, y, angle } = player;
  // Small substeps prevent tunnelling. Axis separation allows wall sliding.
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 4));
  for (let i = 0; i < n; i++) {
    const nx = clamp(x + dx / n, left, right);
    if (canOccupy(nx, y)) x = nx;
    const ny = clamp(y + dy / n, left, bottom);
    if (canOccupy(x, ny)) y = ny;
  }
  if (Math.hypot(input.aimX - x, input.aimY - y) > 0.001) angle = Math.atan2(input.aimY - y, input.aimX - x);
  return { x, y, angle };
}
