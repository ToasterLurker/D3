# D3

Original geometric, top-down browser ARPG. **Phase 1 — Multiplayer foundation** (v0.1.1).

## Run locally

Node 22.19+:

```sh
npm ci
npm run build
npx wrangler dev --local --ip 127.0.0.1 --port 8787
```

Open the printed URL. Use separate browser profiles/private windows for separate guests. WASD moves, mouse aims, LMB/RMB show local input feedback, and touch supports tap/drag movement. The shared hub supports direct invites, four-person parties, ready checks, one private instance per party, late joining, reconnection and returning to the hub. Movement predicts locally at 60 Hz and replays pending ticks on acknowledgement; movement changes are sent immediately with ordinary movement batched at 50 ms. Ping is shown after input. Guest identity uses a browser cookie; no email/password authentication, combat, or loot yet.

```sh
npm test
node tests/multiplayer-smoke.mjs
```

- [Game design and roadmap](ROADMAP.md)
- [Deployment configuration](DEPLOYMENT.md)

This project runs separately from Dispatch.
