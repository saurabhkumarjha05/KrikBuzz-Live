# Krikbuzz Live

**Real-time cricket engagement platform** — a ball-by-ball live match centre with predictions, a fan leaderboard, moderated chat, AI commentary, and an "Ask the Match" assistant, wrapped in an installable Progressive Web App.

Krikbuzz Live runs on two deliberately separated data planes:

- **Interactive demo match** — a perpetual ball-by-ball simulator persists every simulated delivery to PostgreSQL and streams it to browsers over WebSocket. This powers live score, scorecard replay, predictions, chat, commentary and Ask the Match.
- **External real-match data** — an optional CricketData (cricapi.com) ingestion pipeline stores scorecard-level snapshots of real fixtures in isolated `provider_*` tables for display only. Provider data is **never** synthesised into ball-by-ball deliveries.

> Detailed engineering documentation lives in [ARCHITECTURE.md](./ARCHITECTURE.md). Scaling analysis and interview notes are in [doc/SCALABILITY_AND_INTERVIEW.md](./doc/SCALABILITY_AND_INTERVIEW.md).

## Live Demo

| | URL |
|---|---|
| Frontend (Cloudflare Workers) | https://krikbuzz-live.saurabhkumarjha011.workers.dev |
| Backend API (Render) | https://krikbuzz-live-api-ujzg.onrender.com |
| Health check | https://krikbuzz-live-api-ujzg.onrender.com/api/health |

The backend runs on the Render free tier and may take a few seconds to respond after a period of inactivity (cold start). Optional integrations (CricketData provider sync, Gemini/Groq AI, web push) are feature-flagged — see [Known Limitations](#15-known-limitations).

## Key Features

- **Authentication** — email/password signup & login (bcrypt-12, JWT). Public signup always creates a `FAN` account; `ADMIN` accounts are created only via the seed script.
- **Live match centre** — ball-by-ball score, scorecard, player strip, AI commentary panel, connection status.
- **Ordered realtime delivery** — every ball is persisted first (monotonic `seq`), then broadcast over WebSocket; reconnecting clients replay missed deliveries with no gaps or duplicates.
- **Predictions** — lock a runs-bucket prediction (`0–5`, `6–10`, `11+`) before an over starts; one prediction per user per over; settled automatically (10 pts exact, 3 pts adjacent).
- **Leaderboard** — settled-points ranking with a top-3 podium and compact scrollable list.
- **Fan chat** — realtime, AI-moderated (with a deterministic safety fallback), 5 messages / 10 s per user, HTTP 422 on rejection.
- **Ask the Match** — grounded answers from persisted match data (score, overs, last balls, player stats, leaderboard); refuses unsupported questions and predictions; degrades gracefully when AI providers are unavailable.
- **AI commentary** — one short grounded line per ball, generated asynchronously after broadcast (never blocks the live feed).
- **Real match discovery** — optional CricketData sync lists real fixtures with scorecard-level data (`/api/provider/matches`). *Disabled by default (`CRICKETDATA_ENABLED=false`).*
- **Admin** — monitoring dashboard (health, matches, live delivery stream) plus an ADMIN-only match-management API (create / update / archive local matches; the demo match is immutable). *The management UI is not yet implemented — API only.*
- **PWA** — installable (manifest + service worker), offline scorecard fallback with stale-data indicator, install prompt with iOS instructions.
- **Wicket push notifications** — Web Push (VAPID) alerts for genuine persisted wickets; permission requested only on explicit user action. *Implementation complete and unit-tested; live end-to-end delivery on a real device is not yet verified.*
- **Voice Ask** — browser Speech Recognition fills the Ask input (editable before submit); Speech Synthesis reads answers aloud. *Requires a supporting browser (Chrome/Edge/Android, partial Safari); audio never leaves the device.*
- **Responsive UI** — mobile-first layouts, loading/empty/error/offline states throughout.

## Screenshots

Screenshots were captured during development but are not committed to this repository. The `design-reference/` directory contains the original Stitch design screens (desktop + mobile) used as the visual source of truth.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router 7, Axios, lucide-react |
| Backend | Node.js ≥22, Express 5, TypeScript |
| Database | PostgreSQL (Neon serverless) |
| ORM | Prisma 7 (`@prisma/client` + `@prisma/adapter-pg`) |
| Authentication | bcrypt, JSON Web Tokens (access token only — no refresh flow implemented) |
| Realtime | `ws` WebSockets on the same HTTP server |
| Validation | Zod |
| AI | Google Gemini (primary) + Groq (fallback) via plain fetch — no SDK |
| External cricket data | CricketData (cricapi.com) REST API |
| Push | Web Push protocol + VAPID (`web-push`) |
| PWA | Hand-rolled service worker (`public/sw.js`), web app manifest |
| Testing | Vitest (backend integration tests against a real database) |
| Deployment | Cloudflare Workers (frontend static assets) · Render (backend) · Neon (database) |

## High-Level Architecture

```mermaid
flowchart LR
    subgraph Browser["Browser / Installed PWA"]
        UI["React SPA<br/>(REST + WebSocket)"]
    end

    subgraph CF["Cloudflare Workers"]
        STATIC["Static assets<br/>index.html, JS/CSS, sw.js"]
    end

    subgraph Render["Render — single Node instance"]
        API["Express API<br/>/api/*"]
        WS["WebSocket /ws<br/>(in-memory rooms)"]
        SIM["Ball simulator<br/>(demo match)"]
        SYNC["Provider sync poller<br/>(optional)"]
    end

    DB[("Neon PostgreSQL<br/>Prisma")]

    EXT["CricketData API"]
    AI["Gemini / Groq"]
    PUSH["Browser Push Services"]

    Browser -->|HTTPS| CF
    CF -->|serves| Browser
    UI -->|REST + WSS| API
    API --- WS
    API --> DB
    SIM --> DB
    SIM -->|broadcast| WS
    SYNC -->|polls| EXT
    SYNC --> DB
    API -->|commentary / Ask / moderation| AI
    WS -->|wicket event| PUSH
```

The simulator and provider pipelines write to **separate tables** — provider snapshots never enter the interactive `Match`/`Ball` model. For the full design (replay protocol, settlement, moderation chain, PWA caches, scaling path) see **[ARCHITECTURE.md](./ARCHITECTURE.md)**.

## Repository Structure

```
Krikbuzz-Live/
├── README.md                  # This file — project intro & onboarding
├── ARCHITECTURE.md            # Detailed engineering documentation
├── LICENSE                    # MIT
├── design-reference/          # Original Stitch screens + design system (read-only reference)
├── doc/
│   └── SCALABILITY_AND_INTERVIEW.md
├── docs/                      # Reserved for additional docs
├── frontend/                  # React + Vite + Tailwind PWA
│   ├── public/                # manifest, sw.js, icons, opening.mp4, loading.webm
│   └── src/
│       ├── features/          # auth, dashboard, live-match, predictions,
│       │                      # leaderboard, fan-chat, ask-match, profile, admin
│       ├── components/        # ui/, common/, layout/, pwa/, auth/, match/
│       ├── services/          # typed API clients (matches, chat, ask, …)
│       ├── lib/               # axios instance, session, offline cache
│       └── auth/              # AuthProvider + context
└── backend/                   # Express + Prisma API
    ├── prisma/
    │   ├── schema.prisma      # data model (10 models, 6 enums)
    │   ├── seed.ts            # demo match + optional ADMIN account
    │   └── migrations/        # versioned SQL migrations
    └── src/
        ├── server.ts          # bootstrap: HTTP + WS + simulator + provider sync
        ├── app.ts             # Express middleware chain
        ├── routes/            # health, auth, matches, provider, admin
        ├── modules/           # scoring, predictions, chat, ask, commentary,
        │                      # provider, push, admin, ai
        ├── simulator/         # ball-by-ball delivery generator
        ├── websocket/         # /ws rooms + replay/buffer protocol
        └── tests/             # Vitest integration suite (~205 tests)
```

## Prerequisites

- **Node.js ≥ 22** (backend declares `engines: node >=22.0.0`; Vite 8 frontend)
- **npm**
- **Git**
- A **PostgreSQL-compatible database** — the project is developed against [Neon](https://neon.tech) serverless Postgres; any PostgreSQL 14+ works for local development
- A modern browser (Chrome/Edge recommended; voice features need Speech API support)

## Local Development Setup

### Backend

```powershell
cd backend
npm install
copy .env.example .env   # then fill in real values — never commit .env
npx prisma generate
npx prisma migrate dev   # apply migrations to your database
npm run db:seed          # creates the demo match (+ admin if configured)
npm run dev              # http://localhost:4000 (tsx watch, hot reload)
```

Production-style run:

```powershell
npm run build     # tsc → dist/
npm start         # node dist/server.js
```

Health check: `GET http://localhost:4000/api/health` → `{ "status": "ok" }`
WebSocket: `ws://localhost:4000/ws?matchId=demo&since=0`

### Frontend

```powershell
cd frontend
npm install
copy .env.example .env   # set VITE_API_URL (dev default proxies /api → :4000)
npm run dev              # http://localhost:5173
```

The Vite dev server proxies `/api` and `/ws` to `http://localhost:4000` (`vite.config.ts`), so `VITE_API_URL` can stay unset in development. For a remote backend, set `VITE_API_URL=https://<backend-host>` (the `/api` suffix is added automatically) and optionally `VITE_WS_URL`.

Other scripts: `npm run build` (typecheck + production build), `npm run preview`, `npm run lint` (oxlint).

## Environment Variables

Full tables with purposes are in [ARCHITECTURE.md §22](./ARCHITECTURE.md#22-environment-variables). Quick reference — **names only, values live in `.env` files which are git-ignored**:

### Frontend (`frontend/.env`)

| Variable | Purpose | Required |
|---|---|---|
| `VITE_API_URL` | Backend API base URL (bare origin or `…/api`) | Optional in dev (proxy), **required for remote backend** |
| `VITE_WS_URL` | Optional explicit WebSocket URL override | Optional |

### Backend (`backend/.env`)

| Variable | Purpose | Required |
|---|---|---|
| `DATABASE_URL` | PostgreSQL connection string (Neon pooled URL) | **Yes** |
| `DIRECT_URL` | Direct (non-pooled) connection for migrations | Recommended |
| `JWT_SECRET` | Access-token signing secret (min 32 chars) | **Yes** |
| `JWT_EXPIRES_IN` | Access-token TTL (default `15m`) | Optional |
| `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN` | Declared but **unused** — no refresh-token flow is implemented | Optional |
| `CORS_ORIGIN` | Comma-separated allowed origins | Optional |
| `PORT` | API port (default `4000`) | Optional |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Primary AI provider (commentary, Ask, moderation) | Optional |
| `GROQ_API_KEY`, `GROQ_MODEL` | Fallback AI provider | Optional |
| `CRICKETDATA_API_KEY`, `CRICKETDATA_ENABLED`, `CRICKETDATA_BASE_URL`, `CRICKETDATA_*_INTERVAL_MS`, `CRICKETDATA_MAX_SCORECARDS_PER_CYCLE`, `CRICKETDATA_DAILY_BUDGET`, `CRICKETDATA_TIMEOUT_MS`, `CRICKETDATA_CACHE_TTL_MS`, `CRICKETDATA_MAX_RETRIES` | External match-data ingestion (disabled unless enabled + key set) | Optional |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push (all three needed to enable) | Optional |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seed-script admin account | Optional |

## Admin Setup

1. Public signup (`/login`) always creates `FAN` accounts — there is no self-service way to become admin.
2. To create an admin, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `backend/.env`, then run `npm run db:seed`. The script upserts the admin (bcrypt-hashed) — re-running it resets the password.
3. Sign in at `/login`; the **Admin Dashboard** (`/admin`) appears for `ADMIN` users and shows live platform telemetry.
4. Admin-only match-management APIs (`/api/admin/matches*`) enforce `requireAuth` + DB-verified `ADMIN` role server-side. Their management **UI is not yet implemented** — the dashboard is currently read-only monitoring.

## API Overview

All routes live under `/api`. Full details (request/response shapes, error codes) are in [ARCHITECTURE.md §9](./ARCHITECTURE.md#9-rest-api-reference).

| Group | Endpoints | Auth / Role |
|---|---|---|
| Health | `GET /health` | Public |
| Auth | `POST /auth/signup`, `POST /auth/login` | Public |
| Matches & deliveries | `GET /matches`, `GET /matches/:id/{summary,balls,balls/tail,commentary,chat,leaderboard}`, `POST /matches/:id/ask` | Public (chat POST & predictions POST need auth) |
| Predictions | `POST /matches/:id/predictions` | JWT + `FAN` |
| Chat | `POST /matches/:id/chat` (5 msg/10 s, 422 on moderation reject) | JWT + `FAN` |
| Provider matches | `GET /provider/matches`, `GET /provider/matches/:providerId` | Public (persisted snapshots) |
| Push | `GET /push/vapid-key`, `POST/DELETE /push/subscribe` | Public key endpoint; subscribe needs JWT |
| Admin | `GET/POST /admin/matches`, `GET/PATCH /admin/matches/:id`, `POST /admin/matches/:id/archive` | JWT + `ADMIN` |

WebSocket: `GET /ws?matchId=<id>&since=<seq>` — see [ARCHITECTURE.md §10](./ARCHITECTURE.md#10-websocket-architecture).

## Testing and Quality Checks

```powershell
cd backend
npm test          # vitest run — integration tests against the real database
npm run typecheck # tsc --noEmit
npm run lint      # oxlint src
npm run build     # compile to dist/

cd ..\frontend
npx tsc -b        # typecheck
npm run lint      # oxlint
npm run build     # production build
```

**Latest verified results (honest):** backend suite **203/205** in the latest parallel run — the 2 failures were shared-Neon-database flakes (a mid-archive visibility race and a transaction-start timeout) that **pass when run independently**. There is **no frontend unit-test suite and no end-to-end or 50-client load test**.

## Deployment

| Component | Platform | Notes |
|---|---|---|
| Frontend | Cloudflare Workers (static assets) | `frontend/wrangler.jsonc`, SPA fallback via `not_found_handling` |
| Backend | Render (Node) | Build runs `prisma migrate deploy`; health `/api/health`; **free-tier cold starts** |
| Database | Neon PostgreSQL | Serverless Postgres; pooled `DATABASE_URL` + `DIRECT_URL` for migrations |

Production wiring: set `VITE_API_URL` to the Render origin at frontend build time; the WebSocket URL is derived automatically (`wss://<api-origin>/ws`) unless `VITE_WS_URL` overrides it. Required backend env on Render: `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `CORS_ORIGIN`, plus `VAPID_*` for push and `ADMIN_*` if seeding admin remotely. See [ARCHITECTURE.md §23](./ARCHITECTURE.md#23-deployment-architecture).

## Known Limitations

- CricketData integration is **disabled by default** and only provides scorecard-level data — never ball-by-ball deliveries.
- WebSocket fan-out uses **in-memory rooms on a single backend instance**; horizontal scaling requires a shared event bus (see the scalability doc).
- Admin match-management **APIs exist but have no UI**; profile-update APIs are not implemented.
- Push notifications are implemented and unit-tested but **not verified end-to-end** on a real device.
- No 50-client load test or formal accessibility audit.
- AI features depend on Gemini/Groq quotas; deterministic fallbacks keep core features working when providers are unavailable.

## Documentation and License

- [ARCHITECTURE.md](./ARCHITECTURE.md) — full system design
- [doc/SCALABILITY_AND_INTERVIEW.md](./doc/SCALABILITY_AND_INTERVIEW.md) — scaling design + interview Q&A
- [LICENSE](./LICENSE) — MIT
