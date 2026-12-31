export const ELITE_MODIFIERS=['shielded','vampiric','volatile','summoner','mending','phasewalker','frostbound','frenzied'] as const;
export type EliteModifier=typeof ELITE_MODIFIERS[number];
export const ELITE_RULES={
 engagementRange:420,
 shielded:{interval:6000,duration:2400,reduction:.65},
 vampiric:{fraction:.40},
 volatile:{delay:900,radius:120,damageMultiplier:1.5},
 summoner:{interval:7000,count:2,cap:4},
 mending:{interval:8500,count:1,cap:2},
 phasewalker:{interval:8000,windup:600,distance:95},
 frostbound:{interval:7000,windup:800,radius:130},
 frenzied:{interval:3000,cap:5,ratePerStack:.10,reset:5000},
} as const;
