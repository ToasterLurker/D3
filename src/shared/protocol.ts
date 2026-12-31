/** Shared, transport-agnostic input contract. No client-only dependencies. */
export const PROTOCOL_VERSION = 1 as const;
export const TICK_HZ = 60;
export const FIXED_DT = 1 / TICK_HZ;
export const Action = {
  Primary: 1 << 0, Secondary: 1 << 1, Dodge: 1 << 2,
  Ability1: 1 << 3, Ability2: 1 << 4, Ability3: 1 << 5, Ability4: 1 << 6,
  Interact: 1 << 7, Potion: 1 << 8, Reload: 1 << 9,
} as const;
export const ACTION_MASK = Object.values(Action).reduce((mask, bit) => mask | bit, 0);

export interface InputFrame {
  version: typeof PROTOCOL_VERSION;
  sequence: number;
  moveX: number;
  moveY: number;
  aimX: number;
  aimY: number;
  actions: number;
}

/** Strict validation at the future network boundary. Never trust client messages. */
export function isInputFrame(value: unknown): value is InputFrame {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const p = value as Record<string, unknown>;
  const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  return p.version === PROTOCOL_VERSION &&
    finite(p.sequence) && Number.isSafeInteger(p.sequence) && p.sequence >= 0 &&
    finite(p.moveX) && Math.abs(p.moveX) <= 1 &&
    finite(p.moveY) && Math.abs(p.moveY) <= 1 &&
    finite(p.aimX) && Math.abs(p.aimX) <= 1_000_000 &&
    finite(p.aimY) && Math.abs(p.aimY) <= 1_000_000 &&
    finite(p.actions) && Number.isInteger(p.actions) && p.actions >= 0 && p.actions <= ACTION_MASK && (p.actions & ~ACTION_MASK) === 0;
}
