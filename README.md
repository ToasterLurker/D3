# D3

Original geometric, top-down browser ARPG. **Phase 2 — Combat sandbox** (v0.2.1).

## Run locally

Node 22.19+:

```sh
npm ci
npm run build
npx wrangler dev --local --ip 127.0.0.1 --port 8787
```

Open the printed URL. Use separate browser profiles/private windows for separate guests. WASD moves, mouse aims, LMB/RMB show local input feedback, and touch supports tap/drag movement. The shared hub supports direct invites, four-person parties, ready checks, one private instance per party, late joining, reconnection and returning to the hub. Movement predicts locally at 60 Hz and replays pending ticks on acknowledgement; movement changes are sent immediately with ordinary movement batched at 50 ms. Ping is shown after input. Guest identity uses a browser cookie; no email/password authentication or loot yet. In the hub, choose a temporary sword, bow, or staff and Warrior, Ranger, Elemental or Arcane kit; apply the kit and open an encounter. Attacks and enemy damage are server-authoritative. LMB/RMB use weapon abilities, 1–4 test skills, Space dodges, Q heals, R reloads Ranger ammo, E held nearby revives an ally. Clear the six enemies then defeat the Obsidian Warden. Parry shows a 200 ms forward arc; server-confirmed success pulses green and stuns the attacker for 950 ms, while expiration shatters red with Too Early, Too Late, or Missed feedback. Temporary kit stats are not progression or final skill trees.

```sh
npm test
node tests/multiplayer-smoke.mjs
```

- [Game design and roadmap](ROADMAP.md)
- [Deployment configuration](DEPLOYMENT.md)

This project runs separately from Dispatch.
