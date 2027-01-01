# Phase 3 deployment

Phaser 3 + TypeScript frontend, Cloudflare Worker API and a SQLite-backed Durable Object using hibernating WebSockets. No Dispatch infrastructure is used. The original personal Cloudflare Worker and Git integration remain in place.

## Local development

Node 22.19+.

```sh
npm ci
npm run build
npx wrangler dev --local --ip 127.0.0.1 --port 8787
node tests/multiplayer-smoke.mjs
```

Run the final command in another terminal. Build checks client/server TypeScript and simulation/party tests, then writes Vite assets to dist/. Static-only Vite preview does not serve the multiplayer API.

## Cloudflare Workers (personal account only)

- Worker: d3
- Repository: ToasterLurker/D3
- Production branch: main
- Dashboard build command: None (Wrangler runs the configured npm run build)
- Deploy command: npx wrangler deploy
- Node: 22.19.0 or newer
- Binding: WORLD (GameWorld SQLite Durable Object, initial v1 migration)
- Assets: ASSETS, ./dist; API paths are routed to the Worker.

Guest sessions use hashed random credentials and Secure HttpOnly SameSite cookies; guest names and colors are stored in the Durable Object. Identity is browser-local, not recoverable or cross-device. Same-origin API and socket requests are required. The prototype world supports 32 simultaneous connections, 5,000 total guest sessions, parties of up to four and logically isolated instances within one Durable Object. Future phases should shard instances and implement production identity, abuse controls, and storage lifecycle. Combat rooms advance on server-clock-bounded incoming input batches (including idle combat heartbeat); hubs remain idle when stationary. Encounter state is checkpointed periodically and on room transitions; combat pauses when no clients send inputs. Movement messages are event-driven, normally ~20/s per moving client, with immediate start/stop/direction changes and server-clock tick allowance; idle WebSockets can hibernate. No paid services are provisioned by this code. Watch account usage; limits depend on actual Cloudflare plan and traffic. Never add secrets or Dispatch credentials to source.

## Private player feedback review
`POST /api/feedback` validates same-origin, authenticated guest submissions and stores them in the existing Durable Object. `GET /api/feedback/review` requires a dedicated random bearer credential and returns up to 100 newest-first records plus an optional `nextCursor`; pass that value as the URL-encoded `before` parameter for the next page. Do not log or expose review credentials or republish raw player comments. The server-only SHA-256 verifier in `src/server/feedback-access.ts` can be rotated with a newly generated random 32-byte hex credential while retaining all feedback. The actual credential is kept outside the repository.
