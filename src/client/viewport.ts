// Preserve the normal gameplay view where possible, but never reveal beyond
// the terrain on wide, tall, or very large displays.
export function coverZoom(width: number, height: number, terrain: { width: number; height: number }): number {
  const preferred = Math.max(0.63, Math.min(1.22, Math.min(width / 1000, height / 720)));
  return Math.max(preferred, (width + 1) / terrain.width, (height + 1) / terrain.height);
}
