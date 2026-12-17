<p align="center">
  <img src="public/icon.png" alt="FarmPlan logo" width="140" height="140" />
</p>

# FarmPlan 2.0 – Frontend

Web app for planning agroforestry farms: map fields, plan treelines and browse the plant catalog.

React 19 · TypeScript (strict) · Vite 8 · Tailwind CSS v4 · Zustand · react-i18next · Leaflet + Geoman

## Quick Start

Requires Node.js 20.19+ or 22.12+ (Vite 8).

```bash
npm install
npm run dev          # http://localhost:3000, /api is proxied to http://localhost:8000
```

| Script             | Purpose                                                        |
| ------------------ | -------------------------------------------------------------- |
| `npm run dev`      | Dev server with HMR                                            |
| `npm run build`    | Typecheck and production build to `dist/`                      |
| `npm run preview`  | Serve the production build locally                             |
| `npm run check`    | Prettier, oxlint, typecheck and Vitest – run before you commit |
| `npm run test`     | Unit and component tests (Vitest, jsdom)                       |
| `npm run test:e2e` | Playwright (once: `npx playwright install chromium`)           |
| `npm run format`   | Format all files with Prettier                                 |

## Status

The app talks to the FarmPlan backend gateway (`/api/v1`). Sign-in, guest sessions, account management,
farms, fields, and farm boundaries are stored on the server, and the plant catalog is read from the published backend catalog; see [ADR 0007](docs/decisions/0007-session-and-server-data-sync.md).
Planting plans and parts of the overview still use demo data, marked as **demo data** in the UI.

The app is being migrated from the previous FarmPlan V2 prototype in small steps.
Already available:

- App shell with sidebar, top bar, global search, light/dark/system theme and German/English
- Login, registration, guest access, account page; navigation follows the modules enabled for the account
- Overview dashboard: key figures, field inventory, soil lookup and yield chart
- Undo for destructive actions, confirm dialog, toasts, error boundary
- Plant catalog from the backend: search in the top bar (names, synonyms, typos), family, growth habit, stratum,
  and hardiness zone filters, keyset paging, list and grid view, plant profile by property category, hardiness zone legend
- Farm list, farm creation and farm details with map editor (draw fields and farm boundary, GeoJSON import/export) and treeline preview
- Settings with backup and restore

For local development, start the backend Compose stack; `npm run dev` proxies `/api` to it.

Coming next: end-to-end tests with Playwright.

## Project Structure

| Path                    | Contents                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `src/pages`             | One file per route                                                                                 |
| `src/components/ui`     | Building blocks: `Card`, `Button`/`buttonClass`, form fields, `Badge`                              |
| `src/components/shared` | App frame: Sidebar, TopBar, PageHeader, ErrorBoundary, dialog, toasts                              |
| `src/components/*`      | Feature components, grouped by page (e.g. `overview`)                                              |
| `src/config`            | Navigation entries                                                                                 |
| `src/lib`               | Pure logic: geometry, agronomy, formatting, URL state                                              |
| `src/store`             | `useFarmStore`, `useSessionStore`, `farmSync` (server writes), `useUiStore` (toasts, dialog, menu) |
| `src/types`             | Domain types; geometries are GeoJSON                                                               |
| `src/i18n`              | Translations; `en.ts` is type-checked against `de.ts`                                              |
| `src/data/mockData.ts`  | Demo data for parts not yet on the server                                                          |
| `src/test`              | Vitest setup and test helpers                                                                      |

Imports use the `@farm/*` alias for `src/*`.

## Configuration

| Variable            | Default | Purpose                 |
| ------------------- | ------- | ----------------------- |
| `VITE_API_BASE_URL` | `/api`  | Base URL of the backend |

Vite reads it at build time, so set it in `.env` or the build environment.

## Docker

The image builds the app and serves `dist/` with nginx, including the fallback to `index.html` for client-side routes.

```bash
docker build -t farmplan-frontend --build-arg VITE_API_BASE_URL=https://api.example.com .
docker run -p 8080:80 farmplan-frontend   # http://localhost:8080
```

## Conventions

- **Colors** only via the design tokens in `src/index.css` (`bg-surface`, `text-ink-soft`, `text-brand-fg` …),
  no hex values or raw palettes like `slate-600`. Dark mode only overrides the variables under `.dark`;
  `src/styles/contrast.test.ts` checks every token pair against WCAG AA in both themes.
- **Text** only via `t('…')`. Add new keys to `de.ts` first; TypeScript then requires them in `en.ts`.
- **Coordinates**: Leaflet uses `[lat, lng]`, storage uses GeoJSON `[lng, lat]` – convert only through `src/lib/geo.ts`.
- **URL state** via `useSearchParam`; use `useUpdateSearchParams` to change several parameters at once.
- **Store schema changed?** Bump `STORE_VERSION` in `src/store/migrations.ts` and add a migration.
- **Headings**: `h1` comes from `PageHeader`, card titles are `h2`.

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) for branches, checks, and AI attribution, and [docs/](docs/README.md) for architecture, roadmap, decisions, and legacy parity. AI agents start with [AGENTS.md](AGENTS.md).

## License

[AGPL-3.0](LICENSE)
