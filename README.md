<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0b1f3a,100:14532d&height=180&section=header&text=KRIKBUZZ%20LIVE&fontSize=42&fontColor=ffffff&fontAlignY=38&desc=Real--time%20Cricket%20Engagement%20Platform&descSize=16&descAlignY=62&descColor=c7f9cc" alt="Krikbuzz Live banner" width="100%"/>

<img src="https://readme-typing-svg.demolab.com?font=Fira%20Code&weight=600&size=22&duration=3000&pause=1000&color=22c55e&center=true&vCenter=true&width=640&lines=Ball-by-ball+live+cricket;Predictions+%26+leaderboard;AI+commentary+%26+Ask+the+Match;Installable+PWA+with+offline+scorecard" alt="Krikbuzz Live feature ticker"/>

<br/>

**A real-time cricket platform** — perpetual ball-by-ball simulation, ordered WebSocket delivery, predictions, moderated fan chat, grounded AI features, and an optional real-fixture data pipeline. Two deliberately separated data planes power it: an interactive simulator and scorecard-level provider snapshots.

<br/>

[![Live Frontend](https://img.shields.io/badge/Live%20Frontend-Workers-00add8?style=for-the-badge&logo=cloudflare&logoColor=white)](https://krikbuzz-live.saurabhkumarjha011.workers.dev)
[![Backend API](https://img.shields.io/badge/Backend-Render-46e3b7?style=for-the-badge&logo=render&logoColor=white)](https://krikbuzz-live-api-ujzg.onrender.com)
[![Health](https://img.shields.io/badge/Health-%2Fapi%2Fhealth-success?style=for-the-badge)](https://krikbuzz-live-api-ujzg.onrender.com/api/health)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge)](./LICENSE)
[![PWA](https://img.shields.io/badge/PWA-installable-5b21b6?style=for-the-badge&logo=pwa&logoColor=white)](./ARCHITECTURE.md)

</div>

---

## 📡 Live Demo & Docs

| | Link |
|---|---|
| 🚀 Frontend (Cloudflare Workers) | https://krikbuzz-live.saurabhkumarjha011.workers.dev |
| ⚙️ Backend API (Render) | https://krikbuzz-live-api-ujzg.onrender.com |
| ❤️ Health check | https://krikbuzz-live-api-ujzg.onrender.com/api/health |
| 📖 Architecture deep-dive | [ARCHITECTURE.md](./ARCHITECTURE.md) |
| 📈 Scalability & interview notes | [doc/SCALABILITY_AND_INTERVIEW.md](./doc/SCALABILITY_AND_INTERVIEW.md) |
| 🐙 Repository | [github.com/saurabhkumarjha05/KrikBuzz-Live](https://github.com/saurabhkumarjha05/KrikBuzz-Live) |

> Backend runs on the Render **free tier** — expect a few seconds of cold-start latency after idle periods.

---

## 🏗️ Two Planes, One Platform

Krikbuzz Live deliberately keeps its two data sources **fully isolated**:

```mermaid
flowchart LR
    subgraph Interactive["⚡ Interactive plane (always on)"]
        SIM["Ball simulator<br/>perpetual 'demo' match"]
        DB1[("PostgreSQL<br/>Match / Ball")]
        WS["WebSocket fan-out"]
        SIM -->|persist every delivery| DB1
        DB1 -->|ordered replay + live| WS
    end

    subgraph Provider["🛰️ Provider plane (optional)"]
        SYNC["CricketData sync poller"]
        DB2[("PostgreSQL<br/>provider_* snapshots")]
        UI["Scorecard-level<br/>match cards"]
        SYNC -->|poll| API["cricapi.com"]
        SYNC --> DB2
        DB2 --> UI
    end

    style Interactive fill:#0e2a1b,stroke:#22c55e,stroke-width:2px,color:#e8f5e9
    style Provider fill:#1a2332,stroke:#38bdf8,stroke-width:2px,color:#e0f2fe
```

> **Guarantee:** external provider data is **never** converted into simulated ball-by-ball deliveries — it can only appear as scorecard-level match information.

---

## ✨ Feature Showcase

### 🏏 Live Cricket
| Feature | Detail |
|---|---|
| 🏟️ Live match centre | Ball-by-ball score, scorecard, player strip, match info |
| 📡 Ordered WebSocket delivery | Persist-first broadcast; reconnect replays missed balls with no gaps or duplicates |
| 🎬 Ball-by-ball replay | `since=<seq>` catch-up, bounded history, seq dedupe on client |
| 🔌 Connection states | Live/offline badges, automatic reconnect, graceful degradation |

### 👥 Fan Engagement
| Feature | Detail |
|---|---|
| 🎯 Over predictions | Lock `0–5` / `6–10` / `11+` runs bucket before an over starts — one per user per over |
| 🏆 Leaderboard | Settled-points ranking: top-3 podium + compact scrollable list (10 pts exact, 3 pts adjacent) |
| 💬 Moderated fan chat | Realtime, AI moderation + deterministic fallback, 5 msgs/10 s, HTTP 422 on reject |

### 🤖 AI Experience
| Feature | Detail |
|---|---|
| 🎙️ AI commentary | One grounded line per ball, generated asynchronously — never blocks the live feed |
| 🧠 Ask the Match | Deterministic answers for live facts; grounded AI for open questions; refuses unsupported topics & predictions |
| 🎤 Voice Ask | Browser speech recognition → editable text → same Ask API; speech synthesis read-aloud |

### 🧩 Platform
| Feature | Detail |
|---|---|
| 📱 Installable PWA | Manifest, service worker, install prompt (with iOS instructions) |
| 📴 Offline scorecard | Last-good snapshot in localStorage with explicit "showing last updated" indicator |
| 🔔 Wicket push alerts | Web Push (VAPID) on genuine persisted wickets — *unit-tested; live device delivery not yet verified end-to-end* |
| 🔐 Auth & roles | FAN/ADMIN with DB-verified roles; admin monitoring dashboard + match-management API (*UI not yet implemented*) |

---

## 🛠️ Technology Stack

<p align="center">
  <img src="https://skillicons.dev/icons?i=react,ts,vite,tailwind,nodejs,postgresql,prisma,javascript&theme=dark" alt="Core technologies: React, TypeScript, Vite, Tailwind, Node.js, PostgreSQL, Prisma" width="520"/>
</p>

| Category | Technologies |
|---|---|
| **Frontend** | React 19 · TypeScript · Vite 8 · Tailwind CSS 4 · React Router 7 · Axios · lucide-react |
| **Backend** | Node.js ≥22 · Express 5 · TypeScript · `ws` WebSockets |
| **Database** | PostgreSQL (Neon serverless) · Prisma 7 (`@prisma/adapter-pg`) |
| **Authentication** | JWT · bcrypt(12) — access token only, *no refresh flow implemented* |
| **Validation** | Zod 4 |
| **AI** | Google Gemini (primary) · Groq (fallback) — plain fetch, no SDK |
| **External data** | CricketData (cricapi.com) — *disabled by default* |
| **PWA & Push** | Hand-rolled service worker · Web App Manifest · Web Push + VAPID |
| **Testing** | Vitest 5 (real-DB integration suite) · oxlint |
| **Deployment** | Cloudflare Workers (frontend) · Render (backend) · Neon (DB) |

---

## 🧭 Architecture

```mermaid
flowchart TB
    subgraph Client["Browser / Installed PWA"]
        UI["React SPA"]
        SW["Service worker<br/>shell + asset caches"]
        OFF["Offline scorecard<br/>(localStorage)"]
    end

    subgraph CF["Cloudflare Workers"]
        STATIC["Static assets (dist/)"]
    end

    subgraph Render["Render — single Node instance"]
        API["Express API /api/*"]
        WSS["WebSocket /ws"]
        SIM["Ball simulator (demo)"]
        SETTLE["Prediction settlement"]
        COM["AI commentary (async)"]
        MOD["Chat moderation"]
        ASK["Ask the Match"]
        PUSH["Wicket push dispatcher"]
        SYNC["ProviderSync poller (optional)"]
    end

    DB[("Neon PostgreSQL<br/>Prisma")]

    subgraph Ext["External services"]
        GEMINI["Google Gemini"]
        GROQ["Groq API"]
        CRIC["CricketData API"]
        PUSHV["Browser push services"]
    end

    UI -->|REST + WSS| API
    UI --> SW
    SW --> OFF
    CF -->|serves| UI
    API --> DB
    WSS --> DB
    SIM -->|persist ball (advisory-lock seq)| DB
    SIM -->|broadcast committed ball| WSS
    SIM -.->|fire-and-forget| SETTLE
    SIM -.->|fire-and-forget| COM
    COM -->|Gemini → Groq| GEMINI
    GEMINI -.->|fallback| GROQ
    MOD --> GEMINI
    ASK --> GEMINI
    MOD --> DB
    SETTLE --> DB
    WSS -->|wickets > 0| PUSH
    PUSH --> PUSHV
    PUSHV --> UI
    SYNC -->|poll, budgeted| CRIC
    SYNC --> DB
    API -->|read snapshots| DB
```

Full details — replay protocol, settlement state machine, moderation chain, provider phases, PWA cache table, scaling path — in **[ARCHITECTURE.md](./ARCHITECTURE.md)**.

---

## 📁 Repository Structure

```
Krikbuzz-Live/
├── README.md                  # ← you are here
├── ARCHITECTURE.md            # deep engineering documentation
├── LICENSE                    # MIT
├── design-reference/          # original Stitch screens + design system
├── doc/SCALABILITY_AND_INTERVIEW.md
├── frontend/                  # React + Vite + Tailwind PWA
│   ├── public/                # manifest, sw.js, icons, opening.mp4, loading.webm
│   └── src/features/          # auth · dashboard · live-match · predictions
│                              # leaderboard · fan-chat · ask-match · profile · admin
└── backend/                   # Express + Prisma API
    ├── prisma/                # schema.prisma · seed.ts · 6 migrations
    └── src/                   # routes · modules · simulator · websocket · tests
```

---

## 🚀 Quick Start

### Prerequisites

- **Node.js ≥ 22** & npm · **Git** · a **PostgreSQL** database (developed on [Neon](https://neon.tech)) · modern browser

### Backend

```powershell
cd backend
npm install
copy .env.example .env      # fill in real values — never commit .env
npx prisma generate
npx prisma migrate dev      # apply migrations
npm run db:seed             # demo match (+ admin if ADMIN_* configured)
npm run dev                 # http://localhost:4000
```

```powershell
npm run build   # tsc → dist/        npm start   # production run
npm run typecheck             npm run lint    # oxlint
npm test                      # vitest — real-DB integration suite
```

### Frontend

```powershell
cd frontend
npm install
copy .env.example .env       # VITE_API_URL for remote backend (dev uses /api + /ws proxy)
npm run dev                  # http://localhost:5173
npm run build                # tsc -b + vite build → dist/
npm run lint                 # oxlint        npm run preview
```

---

## 🔐 Environment Variables

Names only — values live in git-ignored `.env` files. Full table: [ARCHITECTURE.md §22](./ARCHITECTURE.md#22-environment-variables).

**Frontend** — `VITE_API_URL` (API base; optional in dev via proxy) · `VITE_WS_URL` (optional WS override)

**Backend** — required: `DATABASE_URL`, `JWT_SECRET` · recommended: `DIRECT_URL` · optional: `PORT`, `JWT_EXPIRES_IN`, `CORS_ORIGIN`, `GEMINI_API_KEY`/`GEMINI_MODEL`, `GROQ_API_KEY`/`GROQ_MODEL`, `CRICKETDATA_*` (9 vars, feature off by default), `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` (push trio), `ADMIN_EMAIL`/`ADMIN_PASSWORD` (seed). Declared-but-unused: `JWT_REFRESH_*`, `WS_PORT` — *no refresh-token flow exists*.

---

## 👑 Admin Setup

Public signup always creates `FAN` accounts. To create an admin:

```powershell
cd backend
# set ADMIN_EMAIL + ADMIN_PASSWORD in .env, then:
npm run db:seed
```

Sign in at `/login` → `/admin` shows the monitoring dashboard (health, matches, live delivery stream). Admin match-management APIs (`/api/admin/matches*`) are server-enforced — **their management UI is not yet implemented**.

---

## 🔌 API Overview

Base `/api` — full reference in [ARCHITECTURE.md §9](./ARCHITECTURE.md#9-rest-api-reference).

| Group | Endpoints | Access |
|---|---|---|
| Health | `GET /health` | public |
| Auth | `POST /auth/signup` · `POST /auth/login` | public |
| Matches | `GET /matches` · `GET /matches/:id/{summary,balls,balls/tail,commentary,chat,leaderboard}` · `POST /matches/:id/ask` | public reads |
| Predictions | `POST /matches/:id/predictions` | JWT + FAN |
| Chat | `POST /matches/:id/chat` (5/10 s, 422 on reject) | JWT + FAN |
| Provider | `GET /provider/matches` · `GET /provider/matches/:id` | public |
| Push | `GET /push/vapid-key` · `POST/DELETE /push/subscribe` | public key / JWT |
| Admin | `GET/POST /admin/matches` · `GET/PATCH /admin/matches/:id` · `POST /admin/matches/:id/archive` | JWT + ADMIN |

WebSocket: `GET /ws?matchId=<id>&since=<seq>` — [ARCHITECTURE.md §10](./ARCHITECTURE.md#10-websocket-architecture)

---

## 🧪 Testing & Deployment

**Latest verified results (honest):** backend **203/205** tests in the latest parallel run — 2 shared-Neon flakes that **pass in isolation**. No frontend unit tests, no e2e suite, no 50-client load test.

| Component | Platform | Notes |
|---|---|---|
| Frontend | Cloudflare Workers | `wrangler.jsonc`, SPA fallback |
| Backend | Render | `prisma migrate deploy` in build; free-tier cold starts |
| Database | Neon PostgreSQL | pooled `DATABASE_URL` + `DIRECT_URL` |

---

## ⚠️ Known Limitations

- CricketData sync is **disabled by default** and provides **scorecard-level data only** — never synthetic ball-by-ball deliveries.
- WebSocket fan-out is **in-memory, single-instance** — no Redis/ horizontal scaling yet.
- Admin match-management **API exists, UI does not**; profile-update APIs absent.
- Push notifications implemented + unit-tested but **live device delivery unverified**.
- JWT access token only — **no refresh flow**; 15 min TTL.
- No 50-client load test or formal accessibility audit; AI quality depends on provider quotas.

---

## 📚 Documentation & License

- [ARCHITECTURE.md](./ARCHITECTURE.md) — full system design, API & schema reference
- [doc/SCALABILITY_AND_INTERVIEW.md](./doc/SCALABILITY_AND_INTERVIEW.md) — scaling design + Q&A
- [LICENSE](./LICENSE) — MIT © 2026 Saurabh Kumar Jha
- `design-reference/` — original Stitch screens used as the visual source of truth

<div align="center">
  <sub>Built for the AccioJob hackathon — engineered for realtime honesty: persisted first, broadcast second, degraded gracefully.</sub>
</div>
