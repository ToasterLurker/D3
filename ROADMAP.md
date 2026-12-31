# Project D3 — Development Roadmap & Game Design v0.1

Working repository name: D3. Final original game title is undecided.

## Product direction

Original browser-based top-down action RPG with geometric, .io-inspired art: simple shapes, readable silhouettes, vivid combat effects, visible weapons/armor/helmets, and unobtrusive UI. No campaign, quests, or story at launch. Tutorial, shared MMO-style hub, randomized private rifts, character builds, trading, and an extensible endgame. Use original assets, abilities, enemies and maps. Desktop keyboard/mouse first.

Multiplayer is a requirement, not a retrofit. Solo is a one-player session. Build a server-authoritative model before adding persistent loot or trading. Suggested architecture: Phaser/TypeScript client, Cloudflare-hosted client/API, real-time WebSocket room server (evaluate Durable Objects against a dedicated host when testing), and independent game database/auth (Supabase candidate). GitHub repository ToasterLurker/D3 and personal Cloudflare account only; do not use Dispatch credentials, resources, or infrastructure. Cloudflare linkage reported by owner; verify deployment in Phase 0. Do not claim free hosting at production scale before measuring usage.

## Development phases and exit criteria

### Phase 0 — Foundation & deployment
- Establish project structure, client renderer, shared simulation/protocol definitions, development and production deployment workflows; independent config and secrets.
- Create a geometric test arena, responsive canvas and input plumbing, status/version display for debugging.
- Deploy a minimal test build to the personal Cloudflare project; verify direct URL and repeatable builds.
- Establish tests, logging, versioning, and deployment rollback path.
**Exit:** Public test URL boots and local tests/build succeed. The repository is isolated from Dispatch; no production credentials in source.

### Phase 1 — Online world & party foundation
- Account identity/authentication, character records and temporary prototype avatars, authoritative session/hub room, movement, aim and collision synchronization.
- Multiple clients can see one another in shared hub; direct invitations, parties (1–4), one active private rift instance per party, any member may open it; ready check for starting players and late entry/rejoin supported.
- Separate hub and private instance state; reconnect/disconnect flows, session authorization and validation. Start with minimal invitations/chat and add full social UI in Phase 7.
**Exit:** Two to four separate browser clients can join a party, enter/leave the same instance, rejoin, and see synchronized movement. Invalid movement/session requests are rejected by server.

### Phase 2 — Combat sandbox
- WASD, independent mouse aim, LMB primary, RMB secondary, 1–4 class abilities, Space dodge, E interact, I inventory, Tab map, Q potion, R Ranger reload.
- Server-authoritative health, damage, ability cooldowns, attack speed, hit detection, resource pools, status effects, death and recovery.
- Build core enemy archetypes (melee, ranged, brute, caster, support), sample elite modifiers, one test boss, deterministic telegraphs, timed parry and dodge.
- Test attributes/scaling, weapon abilities, collision, AI navigation, hit timing; use temporary geometric sprites and debug panels.
**Exit:** Solo and party can fight a test encounter with consistent server results, responsive controls, readable telegraphs, and mechanically distinct melee/ranged/magic attacks.

### Phase 3 — Rift engine & procedural world
- v0.3.0 foundation: Phase 2 playtest accepted by owner. New instances use versioned per-room seeds and a connected 3×2 crypt layout with rotating corner obstacle templates, independent seeded placement of the existing enemy roster, safe entry and reserved boss chambers. Server and client share geometry; active legacy encounters keep their saved arena. Enemy aggro requires nearby line of sight or damage. First pass still requires clearing the full roster before the boss; progress thresholds, procedural pack composition, additional environments, challenge timer, tiers and portal are pending.
- v0.3.1: randomized 2–4-enemy packs per ordinary chamber, all ordered hybrid combinations, elemental/elite/tier/control variants; crypts and open ruins with the Obsidian Warden and Ruin Sentinel. Provisional shared 80% original-enemy kill threshold (summons excluded), optional enemies, physical return portal, independent Standard and Challenge unlocks, five-minute challenge clock with 15-second death penalty, tiers 1–5 (+25% HP/+15% damage per tier), membership HP scaling with health-fraction preservation, atomic unlocks for occupants at boss defeat and no late-entry rewards. High-tier key economy, loot, final balancing and larger maps remain deferred; legacy saved encounters function unchanged. Phase-end server-side automated full party clear, portal, tier persistence and late-entry denial verified; browser/subjective gameplay acceptance pending.
- Seeded modular terrain generation, compatible chunk edges and rotations, connectivity validation, collision and independent enemy placement; crypt tiles first, then open terrain chunks.
- Random environment from eligible pool on each rift. No routine room locks; boss arena/event/guarded treasure exceptions as designed; enemies may be grouped or bypassed.
- Standard untimed and Challenge timed rifts; shared kill-progress meter, boss, completion/return portal, tier unlocks, keys at high tier, party scaling, late joins.
- Add baseline enemy packs/elites and two bosses as prototype target. Implement tier and reward configuration rather than hard-code content.
**Exit:** Generate reproducible valid rifts across multiple seeds; complete a solo and party run, unlock next tier, handle timeout/death/reconnect correctly.

### Phase 4 — Items, inventory & economy foundation
- Equipment generation, level/rarity/stat scaling, randomized affixes, socket and augment slots, special Glass modifier, durability, item pickup and comparison.
- Variable-size grid inventory, persistent account-wide grid stash, wallet ledger (gold/currencies/materials/keys), physical gems, safe item ownership, merchant buy/sell/salvage/repair.
- Deterministic item IDs and atomic inventory/wallet transactions; prevent duplication during concurrent pickup, transfer, reconnect or sell/salvage.
**Exit:** A player completes a rift, receives personal loot, manages and equips it, repairs/sells/salvages it, logs out and back in without losing or duplicating inventory.

### Phase 5 — Builds, classes & character progression
- Base Fighter/Mage; class creation with name/color; no subclass at creation; first ability point chooses Warrior/Ranger or Elemental/Arcane.
- Data-driven subclass trees, hub-only free allocation/refund, class ability slots, ability augments, resource differences, attributes, Ascension.
- Attribute gems, upgrade/unsocket, weapon augment gems and compatibility; starter equipment, tutorial progression and unlocks.
- Begin with a small balanced set of abilities per subclass; expand content only after core play feels good.
**Exit:** Four subclass playstyles work; a player can progress, reallocate in hub, change subclass, customize weapons/gems and save builds. Tutorial is playable from fresh account.

### Phase 6 — Endgame, modifiers & rare encounters
- Levels through 80, Ascension progression, item-level cap, meaningful tier scaling/experience and rewards beyond max level.
- Rift modifiers, achievement-based unlocks, positive/negative reward impacts and incompatibilities; safeguard against redundant difficulty stacking.
- High-tier key gating; rare Glass repair merchant with shared stash, special repair currency and gold gem sales.
- Expand bosses, terrain, effects and loot affixes; balance data via configurable tables.
**Exit:** Repeatable rift loop works from early levels to endgame in accelerated test mode; achievements unlock modifiers; Glass repair/destruction and reward calculations tested.

### Phase 7 — Social hub, trading & party loot
- Public/hub chat, party chat, private messages, friends, invitations, block/mute; keep hub scalable via instances/channels if needed.
- Direct player trades, optional item share (Need/Greed/Pass), party auction (vendor sell price starting bid), atomic item/currency transfers and eligibility.
- Full party UI, ready checks, late joins, reconnect, abandonment approval and party scaling. No public party finder at launch.
- Abuse prevention, trade logs/rate limits, moderation basics; no public auction house, guilds or PvP yet.
**Exit:** Multiple users can play and safely exchange gear and gold without item duplication, unauthorized access, or requiring text negotiation.

### Phase 8 — Alpha & polish
- Balance all tiers, loot rates, ability/attribute math, cooldowns, evasion, attack speed, parry/reload, multiplayer difficulty, key economy, repairs and stash purchases.
- Performance/load testing (client FPS, network, instance/hub capacity, database and hosting costs), disconnect/recovery, security review, accessibility and controls.
- Expand original geometric art/audio feedback and tutorial clarity; test real deployment; record known issues and deployment rollback.
**Exit:** Stable playable alpha for invited testers with persistent accounts, solo/co-op rifts, trading and reliable progression. Measure hosting cost before scaling.

## Approved design reference

### Classes and inputs
- Base classes locked: Mage (Elemental/Arcane) and Fighter (Warrior/Ranger). No subclass at creation; first ability point picks branch. Refund all points and switch in hub. No equipment class restrictions.
- LMB/RMB weapon abilities (no resource cost); primary attack speed scales with weapon-designated STR/DEX/INT, secondary INT-based cooldown. Slots 1–4 from class tree, use subclass resource and INT-based cooldown. Six combat abilities support behavior-changing augments. Space dodge, Q universal potion, R reload for Ranger, E interact, I inventory, Tab map.
- Potion heals percentage of maximum HP; initial suggested values 30% HP / 30 s cooldown. Universal, no consumable item; disabled by No Healing. Health pickups and combat/out-of-combat regen values provisional. Teammate revives after uninterrupted interaction; death penalties still apply.
- Mage Mana; Warrior Rage starts empty, builds from combat and drains out of combat; Ranger Ammunition abstract pool starts full, no passive combat regen. Refill after time outside combat, manual reload imposes temporary global ability lockout while existing cooldowns tick, or specific abilities/passives/augments refill. Dodging may partially refill via passive. Initial test values 100 ammo, 5 s out-of-combat refill delay, 2 s reload; provisional. Movement/dodge available during reload; weapon attacks/class skills locked. New Fighter has no class resource until choosing subclass.

### Attributes and leveling
- STR health/melee damage and applicable attack speed; DEX ranged damage/evasion and applicable attack speed/dodge; INT mana/magic/elemental damage, applicable attack speed and all combat cooldowns. Each damage component uses its specified attribute scaling; grade may differ per weapon or class ability. No class restrictions.
- Flat bonus = ceil(attribute * coefficient), per damage component: S=.75, A=.50, B=.35, C=.20, D=.15, F=.10; absent = 0. Do not use percentage-of-base-damage model.
- INT cooldown reduction .6% per point up to 15% at INT 25; items/skill tree can go further. Global cap (75% suggested) and attack speed/evasion caps are balance proposals, not locked.
- Dodge charges = 1 + floor(DEX/25); uncapped for prototype, recharge sequentially, DEX cooldown reduction min(25%, .5% * DEX), reaches cap at 50 DEX; base recharge 5 s proposed. Gear/skills may improve it.
- Levels 1–80, initial allocation deferred: at level 2 grant 10 attribute and 2 ability points including level 1; thereafter +5/+1 each level; level 80 total 400/80 (plus separate starting stats if chosen).
- Ascension: account-wide, unlimited, +1 attribute point/level, no ability points. XP earned only by level-80 characters; shared Ascension points available immediately on new characters, allocated independently.
- Item level min(content tier's monster level, receiving player level, 80); never includes Ascension. High tiers reward XP, quantity/rarity, currency/materials, achievements and rare encounter chance rather than item levels beyond 80.

### Damage and enemy combat
- Physical, fire, frost, lightning, poison, arcane damage; mixed types allowed. Armor mitigates physical and corresponding elemental resistances mitigate each nonphysical damage type, including matching periodic status damage. Reduction = rating/(rating+100) (constant provisional); block multiplies with remaining damage rather than adding reduction. Strictly above 30% elemental reduction grants immunity to its associated status, but not damage; armor does not grant Bleed immunity. Below or exactly at the threshold, resistances do not change proc chance/duration. Status immunity is shown with Immune feedback; test-kit defense ratings are adjustable. Soldier/Brute armor examples are provisional. Evasion avoids hits; block reduces damage. Critical chance/damage, attack speed, penetration, life steal, explicit status effect chance. Elemental damage does not automatically inflict its associated status. Explicit status chance determines application on a direct hit. Physical Bleed stacks independently; Fire Burn retains the strongest application; Frost Chill slows movement and attack speed and refreshes; Lightning Conduit stacks increase the bounce radius of lightning hits on afflicted targets, with reduced bounce damage, no repeated targets, no bounce procs or recursive chains, persistent stacks; Poison stacks up to a configurable cap; Arcane Vulnerability increases damage received and refreshes. Players and enemies share these rules. Parrying prevents status application; blocking reduces direct damage but does not prevent status application or mitigate periodic damage. Sandbox per-weapon status chance is adjustable (0 default); all numerical status values are provisional. Formulas still to balance.
- Modular enemies: circle = Swarmer (small, numerous, quick melee); triangle = Archer (single ranged projectile); square = Soldier (tougher, frontal slash); pentagon = Brute (high HP/damage, circular slam). Outer shape supplies physical stats, optional inner shape supplies attack/behavior. Ordered combinations are distinct; at most two different shapes for now. Any enemy may have an elemental damage attribute (star), without automatic status effects. Standard tiers add 50% base strength per tier (linear; sandbox applies to HP/damage); outlines indicate tier. Elites glow and carry one modifier, independent of tier, element and ordered shapes. Approved modifiers: Shielded (periodic protective barrier), Vampiric (heal on dealt damage), Volatile (unparryable delayed death explosion), Summoner (capped Swarmer minions), Mending (capped healing minions), Phasewalker (warned safe teleport), Frostbound (unparryable Chill pulse), Frenzied (ramping attack speed). Minions vanish on parent death and cannot be elite; standalone healers remain deferred. Modifier numerical values, activation range, caps and timing are configurable prototype settings. Advanced same-shape stacking is deferred. No dedicated healing enemy for now. Distinct original bosses have exclusive shapes and telegraphed patterns. Modular sandbox includes all four base types and permits all 12 ordered two-shape combinations; selected combinations appear in the test pack. Soldier has medium movement, health and attack cadence with a directional cone; Brute has slower movement and windup, higher HP/damage and a circular slam. Both melee attacks are parryable. Ordinary Brutes have no intrinsic elite modifier. Boss unchanged. Legacy enemies remain for saved encounters.
- Telegraphed area (cone/circle/line): dotted outline grows to full size, then two solid flashes, damage effect afterward; direction/position locked before final flashes, readable timing.
- Parry is a buckler ability in either hand, independent of class. The 200 ms window displays a forward arc; success negates the hit and associated statuses, pulses green, displays Success and briefly stuns the attacker. Failed attempts shatter/pulse red with Too Early, Too Late, or Missed feedback. Explicitly unparryable attacks (including the test boss line) grow as solid dark red telegraphs up to impact, without flashes or a parry window. Persistent hazards are not parryable.
- Shields block direct attack damage (including unparryable attacks) by their item block percentage, never 100%; status attacks and periodic status damage bypass blocking. Hold indefinitely, move at half speed, and perform no other actions while blocking. The sandbox shield uses a provisional 40% block stat.

- Crowd control: Stun interrupts movement/actions and ongoing casts; Root prevents movement/dodge but allows other actions; Knockback pushes targets while respecting walls and bodies. Standard and elite enemies are susceptible. Bosses ignore standard Stun, Root and Knockback; successful parries negate the hit even during stagger immunity. Provisional sandbox tuning: 650 ms Stun, 1.5 s Root, 75-unit knockback, 950 ms parry stagger followed by 2.5 s boss stagger immunity. Elemental effects (including Chill) remain governed by resistance. Optional sandbox equipment control effects and sample enemy procs permit testing without class skills.

### Equipment, storage & goods
- Slots: helmet, armor, amulet, ring 1, ring 2, main hand, off-hand; main hand determines LMB and off-hand determines RMB. Two-handed weapons (e.g. bow/staff) occupy both hands and determine both abilities; cannot mix with off-hand equipment. One-handed sword: slash / circular slash. Two-handed sword: wider cone slash / five-second whirlwind (movement allowed, dodge cancels). Wand: basic elemental projectile / cursor-targeted AoE blast. Staff: slow-travel explosive elemental projectile / three-second freely aimable piercing laser. Crossbow: single bolt / five sequential bolts toward the cursor. Bow: single arrow / three-arrow fan. Wand/staff have a per-item elemental attribute, Arcane default, applied to both abilities. Channeling blocks all other actions; movement or dodge cancels (whirlwind allows movement); early cancellation retains cooldown. Dual bucklers share a cooldown and dual shields do not stack block. Class skill slots remain unassigned during weapon/enemy testing until class trees are designed. Buckler = parry and shield = block in either slot; no class restriction. Rings invisible on avatar, amulet subtle, weapon/helmet/armor visibly affect geometric character.
- Rarity independent of item level: common (0 affixes), uncommon (1), rare (2), epic (3), legendary (4 plus unique effect). Rarity alone does not guarantee upgrade. Base stats, grades, randomized affixes, legendary effects, special modifiers, variable-size grid footprint, sockets, augment slots where applicable.
- Durability 100, death damages equipped items (10 initial normal loss); no wear from normal combat. At zero, normal item inactive (no damage/stats/abilities) until repaired. Repair cost scales with level and missing durability.
- Glass special modifier available from uncommon upward, independent of rarity/affix count; +50% numerical stat bonuses, higher death wear (25 proposed), destroyed permanently at zero. No normal repairs. Rare high-level rift NPC can repair before destruction using a special resource/currency and has access to shared stash; sells gems for gold. At earlier discussion Glass armor specifically; latest decision expanded eligibility to any eligible uncommon+ equipment, to validate when implementing. No resurrection of destroyed gear.
- Variable-size inventory/grid stash; physical gear/gems; wallet unlimited and separate for currencies/materials/keys. Suggested dimensions: one-handed 1x2/1x3, two-handed 2x3, helmet/shield 2x2, armor 2x3, accessories/gems 1x1. Initial grid capacity/stack limits to test. Shared stash tabs cost progressively more gold; sort/arrange and manual positioning.
- Randomized attribute socket counts independent of rarity. Provisional maxima: 1H 2, 2H 3, helmet 2, armor 3, shield 2, amulet/ring 1. Ruby STR, Emerald DEX, Sapphire INT regardless of slot, 3 identical gems combine for next tier (gold), removal preserves gem for gold. Other gem types deferred.
- Weapon augment slots separate from attribute sockets; one per primary/secondary initially, may drop preinstalled, physical augment gems extracted/replaced at Jeweler, behavior-specific compatibility. Class augments from tree.
- Blacksmith buys/sells/repairs/salvages; salvage destroys item and yields materials based on rarity/level. Jeweler combines/removes gems/augments; stash keeper sells tabs; rift keeper configures entries. Merchant inventory refreshes after rift; possible legendary offers. Gold auto-pickup, equipment manually picked up. Advanced crafting deferred.

### Rifts and party rules
- Environment random; terrain chunks stitch together independent of enemy encounters, crypt and open maps; connected maps, seed, obstacles, spawn points, special NPC/treasure/event locations. Rooms unlocked by default; guarded treasure/events and boss arena may lock locally if appropriate. Skip enemies or kite packs; no fixed encounter per chunk.
- Standard untimed, Challenge timed, tier 1 default; clear tier N unlocks N+1. Fixed monster levels by tier. Lower tiers free; high tiers require keys (threshold/drop rate TBD); one key paid by opening player. Party shares progress; boss triggered at progress threshold; return hub on completion. Standard/challenge independent tier tracking proposed; verify during implementation.
- Modifiers unlocked by account achievements, selected prior to entry, no mid-run change. Hard examples: all elites, boss rush, 1 HP, no healing, frenzy; easy examples: half enemy HP, boss replaced by elite pack, extra revival, slow mobs. Reward bonuses/penalties affect loot rarity/quantity, not item level. Incompatible/redundant combos disallowed or no extra reward. Values and achievement thresholds configurable and provisional.
- Standard respawn at checkpoint; Challenge respawn with time penalty, timeout fails challenge; no permanent character death, no normal item/XP loss; item durability applies. Voluntary limited life/rift-only death modifier possible.
- Shared MMO hub, private rifts 1–4, party can open only one at a time, any member may open/configure/pay, ready check, late join/rejoin, return hub while active, no retroactive rewards. Party approval for abandonment. Health scale preserves current fraction if membership changes; guard against join/leave exploits. Starting scaling: enemy HP 100/150/200/250%, damage unchanged, XP bonus 0/10/20/30% for 1/2/3/4; per-player loot, reward eligibility server-side.
- Individual loot; optional party share (Need > Greed > Pass; highest roll in winning priority) or auction to party. Auction starts at NPC vendor purchase price for that item (vendor sell-to-NPC value); highest bidder wins with gold directly to owner, no bids returns item, active auction locks item, atomic transaction. Direct trading equipment/gems/gold/materials/keys, special currencies policy TBD. No binding initially.
- Shared hub chat, party chat, private messages, friends, direct invites, player trade, block/mute. No public party finder now; guilds, public market, PvP deferred.

### Character/account
- Create name, base class, avatar color only. Account-wide wallet, stash, Ascension, achievements/modifiers, friends. Character-specific inventory/gear, XP/level, allocations and abilities, class/subclass.
- Tutorial teaches controls, attacks/telegraphs/dodge, loot/equipment, first level up granting 10 attribute + 2 ability points and subclass choice, class ability usage, tutorial boss, hub/rift entry. Can skip after account completion.

## Open/balance decisions
- Final game name; auth/provider/server architecture details and cost budget after load test; exact starting stats/skills/weapon list, tier formula and key cutoffs/drop rates; item power formula/affix tables/vendor prices/loot probabilities; damage mitigation and resource formulas, attack speed/evasion/global cooldown caps, exact parry and dodge/reload timing; stash sizes and all currency costs; timed failure/reward details; party join/leave scaling anti-abuse and trade special currency policy. Proposed values above are first-pass tunables, not immutable promises.

## Working rules
- Implement one phase at a time with a playable build and explicit acceptance tests before expanding scope.
- Preserve simulation/data interfaces and server authority from day one. No real money monetization or Dispatch usage implied.
- Keep balance constants in data/config, not spread through logic. Use migrations for persistent schema, versioned protocol, transactional inventory/wallet updates.
- Do not add unapproved major features; log assumptions, blockers and pending decisions. Avoid feature abundance until the combat and networking are proven.
- Phase 0 begins next. This roadmap is design documentation only, not a playable app.
