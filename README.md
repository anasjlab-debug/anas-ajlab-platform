# Anas Ajlab Literary Platform — منصة أنس أجلاب الأدبية

An Arabic-first (RTL), completely free literary platform: serialized novels with scheduled installments, poetry,
a distraction-free reader, a readers' circle, and a private Author Studio. No ads, no paywalls, no payments.

**Stack:** Next.js 16 (App Router) · React 19 · TypeScript (strict) · Tailwind 4 · Supabase (Auth, Postgres + RLS, Storage).

## Quick start
```bash
npm ci
cp .env.example .env.local      # fill in your Supabase values
npm run dev
```
Use Node.js 26 (`.nvmrc`) and npm 11.21.3 (`packageManager`); Vercel supports Node.js 26 for builds and functions.
Database setup, first administrator and deployment: **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**.

## Scripts
| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js |
| `npm test` | Unit tests (validation, text, redirects, rate limit, time zones) |
| `npm run typecheck` / `npx eslint src` | Types and lint |
| `npm run test:db` | Applies the migrations to a throw-away local PostgreSQL and runs 98 security/behaviour checks (Linux, needs PostgreSQL + root) |
| `npm run test:db:wsl` | Runs the same Linux-only database suite from PowerShell through WSL; drops and recreates only `aj_test` |
| `scripts/smoke-env.ps1` / `scripts/smoke-stop.ps1` | Starts/stops the production smoke environment from Windows PowerShell (build first) |

## Documents
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — design, data model, routes, decisions
- [docs/SECURITY.md](docs/SECURITY.md) — threat model and controls
- [docs/TESTING.md](docs/TESTING.md) — what was verified, how, and what was **not**
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — step-by-step launch, free-tier limits
- [docs/IMPLEMENTATION_LOG.md](docs/IMPLEMENTATION_LOG.md) — progress and decision log

## Content ownership
The platform ships with **no literary content and no demo data**. Everything readers see is written by the author in the Studio.
Fonts (Amiri, Noto Naskh Arabic, IBM Plex Sans Arabic, Markazi Text) are self-hosted under the SIL Open Font License.
