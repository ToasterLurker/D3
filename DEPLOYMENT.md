# Phase 0 deployment

The project is a Phaser 3 + TypeScript client. No backend, credentials, or paid resources are needed for this phase. No Dispatch infrastructure is used.

## Local development

Use Node 22.16+.

```sh
npm ci
npm run dev
npm run build
npm run preview
```

`npm run build` performs the TypeScript check, fixed-step simulation/protocol tests and Vite production build; output is `dist/`. The tests explicitly enable TypeScript stripping for Node 22.16. An optional browser smoke test can be run against a started preview using Python Playwright (see tests/browser-smoke.py).

## Cloudflare Workers (personal account only)

- Worker: `d3`
- Repository: ToasterLurker/D3
- Production branch: main
- Dashboard build command: None (Wrangler runs the configured `npm run build`)
- Deploy command: `npx wrangler deploy` or `npm run deploy`
- Root directory: repository root
- Worker assets directory: `./dist`, configured in wrangler.toml
- Node: 22.16.0 or newer

Git integration builds the production branch and can create preview builds for development branches. The assets-only Worker serves the compiled Vite output, not the source tree. Wrangler's configuration enables its workers.dev route. Deployment history provides rollback to a previous successful deployment. Never add Cloudflare tokens, database secrets, or Dispatch credentials to source or browser code.

Phase 0 uses a deterministic local 60 Hz simulation. The versioned input contract and shared movement code are separated from Phaser so the future authority server can run them without the renderer. No persistent account or real multiplayer connection is claimed until Phase 1.
