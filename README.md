# Julian Maggio — Personal Website & API

Welcome to my personal corner of the internet. This repository powers my personal site and API, structured with a Next.js-like minimal daily surface (`src/app`, `src/api`, `src/styles`, `site.config.ts`) and framework internals tucked cleanly into `core/` so it can also be extracted as a reusable Bun + ElysiaJS + Vite + React baseplate.

---

> [!NOTE]
> **Open Source & Free to Use**
> You are welcome to fork this repository, borrow code, adapt the design, or use it as a foundation for your own site.

---

## Overview

| Layer                | Technology                           | Role                                                                                                                                                                              |
| :------------------- | :----------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Runtime**          | Bun                                  | Package management, dev orchestration, testing, and production runtime                                                                                                            |
| **Frontend**         | Vite 8, React 19, TypeScript 6, SCSS | Client SPA with no-flash `light`/`dark`/`system` CSS custom property theming                                                                                                      |
| **Frontend Routing** | React Router + `import.meta.glob`    | Next.js App Router conventions (`layout.tsx`, `page.tsx`, `[slug]`, `(group)`, `error.tsx`, `not-found.tsx`), `<ScrollRestoration />`, dynamic `meta`, and auto-typed `<AppLink>` |
| **Backend API**      | ElysiaJS (`src/api/`)                | Runtime-agnostic Web-Standard API with structured logging (`x-request-id`), pluggable rate limiting, and explicit route modules                                                   |
| **API Client**       | Eden Treaty (`@core/client/api`)     | End-to-end type-safe API client                                                                                                                                                   |
| **API Docs**         | Scalar (`@elysia/openapi`)           | Env-gated interactive OpenAPI docs (`/api/docs`)                                                                                                                                  |
| **Lint & Format**    | `oxlint` & `oxfmt`                   | Fast Oxc-based TypeScript, React, and SCSS linting & formatting                                                                                                                   |
| **Deployment**       | Vercel or Standalone Bun             | Thin Vercel adapter in `api/index.ts`, or full-stack `bun run build && bun run start` serving `dist/` + `/api/*`                                                                  |

---

## Local Development

```bash
git clone https://github.com/julianmaggio/personal-website.git
cd personal-website
cp .env.example .env
bun install
bun dev
```

`bun dev` runs a unified Bun launcher (`core/scripts/dev.ts`) that syncs `PORT` from `.env` straight into Vite's `API_URL` proxy target automatically.

### Local URLs

- **Client UI:** `http://localhost:5173` (`/`, `/music`, `/notes`, `/notes/styleguide`)
- **API Base:** `http://localhost:3000/api`
- **Health Check:** `http://localhost:3000/api/health`
- **Interactive Docs:** `http://localhost:3000/api/docs`

### Scripts

- `bun dev` — Start Elysia API and Vite frontend together with synced port proxy
- `bun run start` — Start full-stack production server (serves `dist/` + `/api/*` on `PORT`)
- `bun run build` — Run TypeScript project checks (`tsc -b`), generate `routes.gen.d.ts`, `dist/sitemap.xml`, and Vite production bundle
- `bun run typecheck` — Type-check app, server, node, and test projects
- `bun run lint` — Run `oxlint`
- `bun run format` / `bun run format:check` — Format or check formatting with `oxfmt`
- `bun test` — Run API, static server, and router test suites
- `bun run check` — Run `typecheck`, `lint`, `format:check`, and `test`

---

## Repository Architecture

Daily work lives in **`src/`** and **`site.config.ts`**; framework plumbing lives out of sight in **`core/`**:

```text
.
├── src/
│   ├── app/                  # File-based frontend routes (Next.js App Router style)
│   │   ├── layout.tsx        # Root layout ({ children }) — no main.tsx needed
│   │   ├── page.tsx          # /
│   │   ├── music/            # /music (Spotify live listening log)
│   │   ├── notes/            # /notes & /notes/[slug] (MDX notes + /notes/styleguide)
│   │   ├── error.tsx         # Route error boundary
│   │   └── not-found.tsx     # 404 fallback
│   ├── content/notes/        # MDX notes compiled at build time
│   ├── api/                  # Backend API routes
│   │   ├── index.ts          # Explicit route mounting
│   │   └── routes/           # health.ts, welcome.ts, music.ts, og.ts
│   └── styles/               # Modular SCSS (_tokens, _reset, _prose, _music, _notes, _print)
├── site.config.ts            # Brand, SEO, defaultTheme, and API metadata
├── public/                   # favicon.svg, robots.txt
├── tests/                    # Bun API, static server & router test suites
├── api/index.ts              # 1-line Vercel serverless adapter
└── core/                     # Internal framework plumbing (rarely touched)
    ├── client/               # entry, router, RootRuntimeShell, AppLink, theme, env, Eden client
    ├── scripts/              # Unified Bun dev launcher
    ├── server/               # Elysia app, static full-stack wrapper, env, logger, rate-limit, plugins
    ├── tsconfig/             # app, server, node, test tsconfigs
    └── vite/                 # Vite config, HTML metadata/theme script, routes codegen, sitemap
```

---

## License

This project is open-source software licensed under the **[MIT License](LICENSE)**.
