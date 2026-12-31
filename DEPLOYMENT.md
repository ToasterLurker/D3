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

`npm run build` performs the TypeScript check, fixed-step simulation/protocol tests and Vite production build; output is `dist/`. `npm run test` is the Node test runner. An optional browser smoke test can be run against a started preview using Python Playwright (see tests/browser-smoke.py).

## Cloudflare Pages (personal account only)

- Repository: ToasterLurker/D3
- Production branch: main
- Framework preset: Vite (or None / custom)
- Build command: `npm run build`
- Build output directory: `dist`
- Root directory: repository root
- Node: 22.16.0 or newer (set `NODE_VERSION` if necessary)

Git integration builds the production branch and can build previews for development branches. Cloudflare Pages deployment history provides rollback to a previous successful deployment. Never add Cloudflare tokens, database secrets, or Dispatch credentials to source or browser code.

Phase 0 uses a deterministic local 60 Hz simulation. The versioned input contract and shared movement code are separated from Phaser so the future authority server can run them without the renderer. No persistent account or real multiplayer connection is claimed until Phase 1.
