# D3

Original geometric, top-down browser ARPG. **Phase 2 — Combat sandbox** (v0.2.9).

## Run locally

Node 22.19+:

```sh
npm ci
npm run build
npx wrangler dev --local --ip 127.0.0.1 --port 8787
```

Open the printed URL. Use separate browser profiles/private windows for separate guests. WASD moves, mouse aims, LMB/RMB show local input feedback, and touch supports tap/drag movement. The shared hub supports direct invites, four-person parties, ready checks, one private instance per party, late joining, reconnection and returning to the hub. Movement predicts locally at 60 Hz and replays pending ticks on acknowledgement; movement changes are sent immediately with ordinary movement batched at 50 ms. Ping is shown after input. Guest identity uses a browser cookie; no email/password authentication or loot yet. In the hub, choose main-hand and off-hand equipment and a Warrior, Ranger, Elemental or Arcane kit; apply the kit and open an encounter. Attacks and enemy damage are server-authoritative. LMB/RMB use weapon abilities, Space dodges, Q heals, R reloads Ranger ammo, E held nearby revives an ally. Clear the modular enemy test pack then defeat the Obsidian Warden. New rooms test circles (swarmers), triangles (archers), squares (soldiers), pentagons (brutes), ordered hybrids, elemental stars, tier outlines and elite glows; legacy rooms retain their saved enemies. Soldiers slash in a directional cone; brutes perform a slower circular slam. All four base shapes support ordered two-shape combinations. All eight provisional elite modifiers are represented in the test pack: Shielded (periodic barrier), Vampiric (heals on damage), Volatile (telegraphed death explosion), Summoner (capped Swarmer summons), Mending (capped healer minions), Phasewalker (warned teleport), Frostbound (unparryable Chill pulse), Frenzied (ramping attack speed). Summons disappear when their parent dies; they cannot have their own elite modifier. See shared/elite-data.ts for numerical tuning. Advanced enemies and standalone healers remain deferred. One-handed sword, wand and crossbow have hand-specific attacks. Greatsword, bow and staff occupy both slots; either hand can carry a buckler (parry) or shield (hold to block). Shields mitigate 40% of direct attack damage (temporary item stat), including unparryable attacks, but not status attacks or damage; movement is halved and other actions are disabled while held. Unparryable attack telegraphs grow solid dark red without parry flashes. Parry shows a 200 ms forward arc; server-confirmed success pulses green and stuns the attacker for 950 ms, while expiration shatters red with Too Early, Too Late, or Missed feedback. Wand/staff element is selected per item (Arcane default). Greatsword whirlwind lasts five seconds, allows movement and cancels on dodge. Staff laser freely aims for three seconds, pierces enemies and cancels on movement or dodge. Both lock other actions and retain cooldown when canceled. Staff primary explodes on impact/range; crossbow secondary fires five sequential bolts. Status effects are explicit procs: set Main/Off status chance in the hub (0% by default). Bleed stacks independently, Burn retains strongest, Chill slows movement and attacks, Conduit expands lightning bounce radius per stack, Poison stacks, and Vulnerability amplifies damage. Prototype proc durations, damage, caps, and radius are in shared/status.ts. Conduit bounces hit each nearby target once at reduced damage, do not proc or recurse, and preserve stacks. Armor and each of five elemental resistances reduce matching direct and periodic damage by rating/(rating+100). Shield mitigation multiplies with defense; strictly above 30% elemental reduction grants immunity to that element’s status (not damage or Bleed). Configure rates in the test kit Defense ratings panel. Soldiers/Brutes have provisional armor 15/30 and one frost Soldier demonstrates status immunity. Crowd control: Stun (650 ms) interrupts actions and movement; Root (1.5 s) prevents movement and dodging while permitting other actions; Knockback (75 units maximum) respects walls and blocking bodies and interrupts displaced enemy attacks. Bosses are immune to ordinary Stun, Root and Knockback, but successful parries still stagger for 950 ms, followed by 2.5 seconds of stagger immunity; parries during immunity still negate damage. Other elemental statuses follow resistance rules. Optional Main/Off control selectors in the hub test kit apply control to landed weapon hits at 100% chance; selected sample enemies also have provisional control procs. Class slots are disabled pending skill-tree design; prototype damage, cooldowns, and tick intervals remain tunable.

```sh
npm test
node tests/multiplayer-smoke.mjs
```

- [Game design and roadmap](ROADMAP.md)
- [Deployment configuration](DEPLOYMENT.md)

This project runs separately from Dispatch.
