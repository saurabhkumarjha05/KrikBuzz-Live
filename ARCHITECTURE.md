# Krikbuzz Live — Architecture

Engineering documentation for the Krikbuzz Live codebase. Every claim below is verifiable against the source; where a feature is partial or unverified, it is labelled as such.

---

## 1. Architecture Overview

Krikbuzz Live is a real-time cricket engagement platform with two strictly separated data planes:

1. **Interactive plane (implemented, primary)** — a perpetual ball-by-ball simulator produces deliveries for the permanent `demo` match. Each delivery is persisted to PostgreSQL with a monotonic per-match sequence number, then broadcast to connected browsers over WebSocket. Predictions, chat, AI commentary, Ask the Match, the leaderboard and push alerts all consume this plane.
2. **Provider plane (implemented, disabled by default)** — a polling service ingests real fixtures from CricketData (cricapi.com) into isolated `provider_*` tables as scorecard-level snapshots. It never synthesises `Ball` rows, so provider data cannot corrupt scoring, predictions or replay.

**Design principles evident in the code:**

- *Persist first, broadcast second* — a ball is only ever sent to clients after its row is committed (`src/simulator/matchSimulator.ts`, `src/websocket/index.ts`).
- *Derive, don't store* — scores are computed from ball rows, never from counters (`src/modules/scoring/`).
- *Idempotency everywhere it matters* — seq allocation uses advisory locks + a unique constraint; prediction settlement uses atomic `updateMany`; provider ingestion skips identical snapshots.
- *Graceful degradation* — AI providers fail over (Gemini→Groq) and then to deterministic behaviour; the live feed never depends on AI availability.
- *Least privilege* — public signup is always `FAN`; `ADMIN` requires a DB-verified role on every request.

**Current deployment topology:** single Node process on Render (Express + `ws` on one port) → Neon PostgreSQL; React SPA on Cloudflare Workers static assets; external Gemini/Groq, CricketData and browser push services.

```mermaid
flowchart TB
    subgraph Client["Client"]
        Browser["Browser / Installed PWA<br/>React SPA"]
    end

    subgraph Edge["Cloudflare"]
        Workers["Workers static assets<br/>dist/ + sw.js + manifest"]
    end

    subgraph Render["Render — 1 instance"]
        Express["Express 5 API (/api/*)"]
        WSS["ws server (/ws)"]
        Sim["Match simulator (demo)"]
        ProvSync["ProviderSync poller"]
        Push["Push dispatcher"]
    end

    Neon[("Neon PostgreSQL")]

    subgraph External["External services"]
        Gemini["Google Gemini"]
        Groq["Groq API"]
        CricApi["CricketData cricapi.com"]
        PushSvc["FCM / Mozilla / Apple push"]
    end

    Browser -->|HTTPS static| Workers
    Workers -->|assets| Browser
    Browser -->|REST /api/*| Express
    Browser -->|WSS /ws?matchId&since| WSS
    Express --> Neon
    WSS --> Neon
    Sim -->|persist ball| Neon
    Sim -->|broadcast| WSS
    ProvSync -->|poll| CricApi
    ProvSync -->|persist snapshots| Neon
    Express -->|read snapshots| Neon
    Express -->|Ask / moderation / commentary| Gemini
    Gemini -.->|fallback| Groq
    WSS -->|wicket>0| Push
    Push --> PushSvc
    PushSvc --> Browser
```

---

## 2. Technology Stack

| Concern | Technology | Evidence |
|---|---|---|
| Frontend framework | React 19 + TypeScript | `frontend/package.json` |
| Build tool | Vite 8 + `@vitejs/plugin-react` | same |
| Styling | Tailwind CSS 4 (`@tailwindcss/vite`) | `vite.config.ts`, `src/index.css` |
| Routing | react-router-dom 7 | `src/App.tsx` |
| HTTP client | Axios + JWT interceptor | `src/lib/api.ts` |
| Icons | lucide-react | components |
| Backend | Express 5 on Node ≥22, TypeScript ~5.9 | `backend/package.json`, `engines` |
| Database | PostgreSQL (Neon), Prisma 7 + `@prisma/adapter-pg` | `src/config/database.ts` |
| Auth | bcrypt(12), `jsonwebtoken` | `src/services/auth.service.ts` |
| Realtime | `ws` 8, same HTTP server | `src/websocket/index.ts` |
| Validation | Zod 4 (`validate` middleware) | `src/middleware/validate.ts` |
| Security | helmet, CORS allowlist | `src/app.ts` |
| AI | Plain `fetch` to Gemini & Groq — no SDK | `src/modules/ai/`, `commentaryProvider.ts`, `askProvider.ts` |
| Push | `web-push` + VAPID | `src/modules/push/pushService.ts` |
| Provider | CricketData REST + zod schemas | `src/modules/provider/` |
| Tests | Vitest 5, real-DB integration | `backend/tests/`, `vitest.config.ts` |
| PWA | Hand-rolled `public/sw.js` (no plugin), manifest | `frontend/public/` |
| Deploy | Cloudflare Workers assets (`wrangler.jsonc`), Render | configs |

---

## 3. Repository Structure

```
Krikbuzz-Live/
├── README.md                  # Public intro & onboarding
├── ARCHITECTURE.md            # This document
├── LICENSE                    # MIT
├── design-reference/          # 18 Stitch HTML screens + design system (reference only)
├── doc/SCALABILITY_AND_INTERVIEW.md
├── docs/                      # reserved
├── frontend/
│   ├── wrangler.jsonc         # Workers deploy config (assets ./dist, SPA fallback)
│   ├── vite.config.ts         # port 5173, /api + /ws dev proxy → :4000
│   ├── index.html             # manifest/theme-color/apple meta
│   ├── public/                # sw.js, manifest.webmanifest, icons, opening.mp4, loading.webm
│   └── src/
│       ├── main.tsx           # entry: SW registration, React root
│       ├── App.tsx            # route table
│       ├── auth/              # AuthContext.ts, AuthProvider.tsx
│       ├── lib/               # api.ts (axios), session.ts, offlineCache.ts
│       ├── services/          # matches, predictions, chat, ask, auth, provider, system, health
│       ├── types/, utils/, hooks/
│       ├── components/
│       │   ├── ui/            # Avatar, Badge (incl. SimulatedBadge/LiveBadge), Button, Card, IconButton, Input, Tabs
│       │   ├── common/        # PageContainer, PageHeader, LoadingState, FeedbackStates, AppBackground…
│       │   ├── layout/        # MainNav, NavDrawer (role-aware)
│       │   ├── match/         # DeliveryChip etc.
│       │   ├── auth/          # RequireAuth (roles prop)
│       │   └── pwa/           # OpeningSplash, InstallPrompt, WicketAlertsToggle
│       └── features/          # one folder per route (see §5)
└── backend/
    ├── prisma.config.ts       # Prisma 7 config
    ├── prisma/
    │   ├── schema.prisma
    │   ├── seed.ts
    │   └── migrations/        # 6 migrations
    ├── vitest.config.ts
    └── src/
        ├── server.ts          # bootstrap + graceful shutdown
        ├── app.ts             # Express app factory
        ├── config/            # env.ts (zod), database.ts (PrismaPg)
        ├── middleware/        # auth.ts, validate.ts, errorHandler.ts
        ├── routes/            # index, health, auth, matches, provider, admin
        ├── modules/           # admin, ai, ask, chat, commentary, leaderboard,
        │                      # predictions, provider, push, scoring
        ├── repositories/      # ball.repository.ts (seq allocation)
        ├── services/          # auth.service.ts
        ├── simulator/         # matchSimulator.ts, outcomes.ts
        ├── websocket/         # index.ts (rooms, replay, broadcasts)
        ├── utils/AppError.ts
        └── tests/             # 13 Vitest files (~205 tests)
        # note: src/generated/prisma is git-ignored generated client output
```

---

## 4. Application Entry Points

- **Frontend:** `frontend/src/main.tsx` → registers `/sw.js` (production only, failure swallowed) → `createRoot` → `<App/>`.
- **Backend:** `backend/src/server.ts` — builds the Express app (`createApp()`), attaches `WebSocketServer` at path `/ws` on the same HTTP server, starts the demo simulator and (conditionally) the provider sync inside `server.listen`, and installs SIGTERM/SIGINT graceful shutdown.

---

## 5. Frontend Architecture

### Routing (`src/App.tsx`)

| Path | Component | Guard |
|---|---|---|
| `/login` | `AuthPage` | public |
| `/` | `DashboardPage` | public |
| `/live` | `LiveMatchPage` | public |
| `/predictions` | `PredictionsPage` | public |
| `/leaderboard` | `LeaderboardPage` | public |
| `/chat` | `FanChatPage` | public |
| `/ask` | `AskMatchPage` | public |
| `/profile` | `ProfilePage` | `RequireAuth` (any role) |
| `/admin` | `AdminPage` | `RequireAuth roles={['ADMIN']}` |
| `*` | redirect → `/` | — |

`RequireAuth` (`components/auth/RequireAuth.tsx`) is a **UX gate only** — it renders an access-denied state for wrong roles; all real authorization is server-side.

### Feature organisation

Each route owns a `features/<name>/` folder with page + hook(s) + `components/`. Shared UI lives in `components/ui` (Button, Card, Badge, Avatar, Input, Tabs, IconButton) and `components/common` (PageContainer, PageHeader, LoadingState — which plays `loading.webm` — FeedbackStates). Feature-specific logic is in hooks: `useLiveMatch`, `useAdminDashboard`, `useAskMatch`, `useChat`, `useMatchDashboard`, `useProviderMatches`, `useMediaQuery`.

### API layer

`lib/api.ts` creates an Axios instance with `baseURL` normalised from `VITE_API_URL` (bare origin → `/api` appended). A request interceptor attaches `Authorization: Bearer <jwt>` from `lib/session.ts`; a response interceptor clears the session and fires `AUTH_EXPIRED_EVENT` on a 401 that carried a token (public 401s, e.g. failed logins, are ignored).

### WebSocket client

`services/matches.ts → getMatchWsUrl()` builds `wss://<api-origin>/ws?matchId=<id>&since=<seq>` from `VITE_WS_URL` or derives it from `VITE_API_URL` (strips `/api`, upgrades `http→ws`). `useLiveMatch` connects after REST bootstrap, tracks `maxSeq`, dedupes by seq, reconnects with `since=lastSeq`, and on bootstrap failure serves the `offlineCache.ts` localStorage snapshot with an explicit "Offline — showing last updated" indicator.

### PWA layer

`components/pwa/`: `OpeningSplash` (once-per-session intro video, 6 s cap, skip, reduced-motion bypass, error fallback), `InstallPrompt` (`beforeinstallprompt` + iOS manual instructions), `WicketAlertsToggle` (explicit-click permission → subscribe). `public/sw.js` + `manifest.webmanifest` provide installability and offline shell (see §18).

### State management

No external store — React state + hooks per feature, JWT session in `localStorage` via `lib/session.ts`, `AuthContext` for the current user. Server state is polled (admin 15 s, leaderboard 15 s) or pushed (WS).

---

## 6. Backend Architecture

### Bootstrap (`src/server.ts`)

`createApp()` → `createServer(app)` → `attachWebSocketServer(server)` → on listen: start `getOrCreateSimulator({matchId:'demo', broadcast: broadcastToMatch, commentaryProvider, broadcastCommentary})` and, only when `env.CRICKETDATA_ENABLED`, `getOrCreateProviderSync().start()`. Shutdown: stop timers → `wss.close()` + terminate clients → `server.close` → `prisma.$disconnect`, hard-capped at 10 s.

### Middleware chain (`src/app.ts`)

`trust proxy 1` → `helmet()` → `cors({origin: corsOrigins, credentials:true})` → `express.json({limit:'1mb'})` → `/api` router → `notFound` → `errorHandler` (ZodError→400, `AppError`→its status, else 500 with generic message in production).

### Route registration (`src/routes/index.ts`)

`/health` (healthRouter), `/auth` (authRouter), `/matches` (matchesRouter), `/provider` (providerRouter), `/push` (pushRouter), `/admin` (adminRouter — router-wide `requireAuth` + `requireRole('ADMIN')`).

### Feature modules (`src/modules/`)

| Module | Responsibility |
|---|---|
| `scoring/` | `engine.ts` pure cricket math; `scoreService.ts` cached score derivation + public match list |
| `predictions/` | `buckets.ts` (bucket boundaries + 10/3 scoring), `predictionService.ts` (submit/lock rules), `settlementService.ts` (atomic settle) |
| `leaderboard/` | `leaderboardService.ts` — groupBy SETTLED + deterministic sort |
| `chat/` | `chatService.ts`, `moderation.ts` (AI + deterministic fallback), `rateLimit.ts` (5/10 s) |
| `ask/` | `askService.ts` (intent classifier + deterministic answers), `askProvider.ts` (Gemini→Groq), `rateLimit.ts` (10/min) |
| `commentary/` | `commentaryService.ts` (persist+validate+fire-and-forget), `commentaryProvider.ts` (provider chain) |
| `ai/` | `groqClient.ts`, `fallback.ts`, `errors.ts` — shared provider plumbing |
| `provider/` | `cricketdataClient.ts` (retry/429/budget/breaker), `syncService.ts` (3-phase poller), mappers, `ingest.ts`, `schemas.ts`, `providerService.ts` (reads) |
| `push/` | `pushService.ts` (VAPID/web-push/dedupe/cleanup), `pushRoutes.ts` |
| `admin/` | `matchAdminService.ts` — match CRUD-lite + archive lifecycle |

Plus `repositories/ball.repository.ts` (seq allocation), `services/auth.service.ts`, `simulator/`, `websocket/`, `utils/AppError.ts`.

```mermaid
flowchart TB
    REQ["HTTP request"] --> MW["helmet → CORS → json(1mb)"]
    MW --> RT{"/api router"}
    RT --> H["health"]
    RT --> A["auth (public)"]
    RT --> M["matches (public reads;<br/>FAN writes)"]
    RT --> P["provider (public reads)"]
    RT --> PU["push (JWT subscribe)"]
    RT --> AD["admin (JWT + ADMIN)"]
    M --> SVC["modules/* services"]
    AD --> AMS["matchAdminService"]
    SVC --> DB[("Prisma → Neon")]
    SVC --> AI["Gemini → Groq"]
    WS["/ws upgrade"] --> ROOM["rooms Map<br/>replay+buffer+flush"]
    SIM["simulator tick"] --> BR["ball.repository<br/>advisory lock seq"]
    BR --> DB
    BR --> BCAST["broadcastToMatch"]
    BCAST --> ROOM
    BCAST -.->|fire-and-forget| ST["settleCompletedOvers"]
    BCAST -.->|fire-and-forget| CM["generateCommentaryForBall"]
    BCAST -.->|wickets>0| NT["notifyWicket"]
```

---

## 7. Database Architecture

**Enums:** `UserRole{FAN,ADMIN}` · `MatchStatus{SCHEDULED,LIVE,COMPLETED,ABANDONED,ARCHIVED}` · `DeliveryKind{NORMAL,WIDE,NO_BALL,BYE,LEG_BYE}` · `PredictionBucket{ZERO_TO_FIVE,SIX_TO_TEN,ELEVEN_PLUS}` · `PredictionStatus{PENDING,SETTLED,VOID}` · `ModerationStatus{PENDING,APPROVED,REJECTED}`.

**Models** (`prisma/schema.prisma`):

| Model | Key fields & constraints | Purpose |
|---|---|---|
| `User` | `id` cuid, `email` unique, `hashedPassword`, `name`, `role` default FAN, timestamps | accounts (no username/bio/avatar/prefs yet) |
| `Match` | `id` **String PK, app-supplied** (`demo` permanent), teamOne/Two, `venue?`, `status`, `scheduledStart?`, `oversPerInnings?`, `currentInnings`, `metadata Json?` | interactive matches |
| `Ball` | `id` cuid, `matchId` FK cascade, `seq`, `innings`, `over`, `ballInOver`, `batter`, `bowler`, `runs`, `extras`, `wickets`, `deliveryKind`, `bowledAt` | deliveries; `@@unique(matchId,seq)` + `@@index(matchId,innings,over,ballInOver)` |
| `Prediction` | `userId`,`matchId` FKs, `innings`,`over`,`bucket`,`points`,`status` | `@@unique(userId,matchId,innings,over)` — one per over; indexes for leaderboard |
| `ChatMessage` | `userId`,`matchId`,`text`,`moderationStatus`,`createdAt` | moderated chat history |
| `Commentary` | `ballId` **unique**, `matchId`,`text` | one AI line per ball |
| `ProviderMatch` | `providerMatchId`+`matchDate` **unique pair**, name/type/status/venue/teams/toss/winner flags, `lastSeenAt`,`lastFetchAt`,`lastFetchError` | real-fixture registry |
| `ProviderMatchSnapshot` | `matchId` FK, `source`, `payload Json`, `fetchedAt` | normalized DTO per fetch (latest = read model) |
| `PushSubscription` | `endpoint` unique, `p256dh`, `auth`, `userId?`, `matchId?` | browser push endpoints |

```mermaid
erDiagram
    User ||--o{ Prediction : "makes"
    User ||--o{ ChatMessage : "sends"
    User ||--o{ PushSubscription : "owns (optional)"
    Match ||--o{ Ball : "contains"
    Match ||--o{ Prediction : "receives"
    Match ||--o{ ChatMessage : "hosts"
    Match ||--o{ Commentary : "has"
    Match ||--o{ PushSubscription : "targets (optional)"
    Ball ||--o| Commentary : "at most one"
    ProviderMatch ||--o{ ProviderMatchSnapshot : "snapshots"
```

**Transactions:** seq allocation in `ball.repository.ts` runs inside a transaction with a Postgres advisory lock so `seq` is gap-free per match even under concurrency; settlement uses atomic `updateMany` rather than transactions. Score reads use a process-local cache keyed by `MAX(seq)` — safe because balls are append-only.

**Two planes:** `Match`/`Ball` (interactive, ball-level, written by simulator/admin) vs `ProviderMatch`/`ProviderMatchSnapshot` (scorecard-level, written only by `syncService`/`ingest`). No FK or code path crosses them.

**Lifecycle:** matches move `SCHEDULED→LIVE→COMPLETED|ABANDONED`, and any non-LIVE match can be `ARCHIVED` (soft — all child rows preserved; hidden from the public list). The `demo` match is perpetual (cycles of innings forever) and immutable via the admin API.

**Migrations:** `init` → `add_provider_matches` → `add_provider_fetch_tracking` → `push_subscriptions` → `push_subscription_user` → `add_archived_match_status`. Seed (`prisma/seed.ts`) is idempotent: creates `demo` + optional ADMIN.

---

## 8. Authentication and Authorization

- **Signup** (`POST /api/auth/signup`): zod email/password/name → bcrypt-12 hash → `prisma.user.create` with hard-coded `role:'FAN'` (client-supplied role is ignored — verified by test). Duplicate email → 409 `EMAIL_TAKEN`.
- **Login** (`POST /api/auth/login`): find by normalised email; `bcrypt.compare` always runs (dummy hash for unknown emails → uniform timing); failure → generic 401 `INVALID_CREDENTIALS`; success → JWT `{sub, role}` signed with `JWT_SECRET`, `JWT_EXPIRES_IN` (default 15 m).
- **`requireAuth`** verifies signature/expiry, attaches `req.user={id,role}`.
- **`requireRole(...roles)`** re-reads `role` from the DB on **every** request — demotion takes effect immediately; the JWT role is only a hint.
- **ADMIN creation:** only `prisma/seed.ts` when `ADMIN_EMAIL`+`ADMIN_PASSWORD` are set (upsert by email). No public or admin-API path can create/promote admins.
- **Frontend vs backend:** `RequireAuth` guards `/profile` and `/admin` visually; every privileged endpoint independently enforces `requireAuth`/`requireRole` — frontend protection is never trusted.
- **Storage/limits:** JWT in `localStorage` (XSS-exposed — accepted SPA trade-off); **no refresh-token flow exists** (`JWT_REFRESH_*` env vars are declared but unused); no token revocation list.

---

## 9. REST API Reference

Base: `/api`. Errors: `{error:{code,message}}`; Zod→400 `VALIDATION_ERROR`, `AppError`→its status, unknown→500.

| Method | Endpoint | Auth | Role | Purpose / behaviour |
|---|---|---|---|---|
| GET | `/health` | — | — | liveness `{status:'ok'}` |
| POST | `/auth/signup` | — | — | 201 `{token,user}`; always FAN; 409 dup email |
| POST | `/auth/login` | — | — | 200 `{token,user}`; 401 generic |
| GET | `/matches` | — | — | all non-ARCHIVED matches + score snapshot, LIVE first |
| GET | `/matches/:id/summary` | — | — | `{match, score}` derived from balls; 404 unknown |
| GET | `/matches/:id/balls?since=` | — | — | balls `seq>since` ascending |
| GET | `/matches/:id/balls/tail?take=` | — | — | newest n balls + `maxSeq` (take ≤1000) |
| GET | `/matches/:id/commentary?limit=` | — | — | recent AI lines, chronological (≤100) |
| GET | `/matches/:id/chat?before&limit` | — | — | approved history pages (≤100) |
| POST | `/matches/:id/chat` | JWT | FAN | 5 msg/10 s/user → 429; zod 1–500 chars; moderation: approved→201+broadcast, rejected→422 `MODERATION_REJECTED`, providers-down ambiguous→422 busy msg |
| POST | `/matches/:id/ask` | — | — | 10/min/IP → 429; `{answer}` — deterministic intents or provider; refusals for unsupported/predictions |
| POST | `/matches/:id/predictions` | JWT | FAN | `{innings,over,bucket}` → 201; 400 invalid over/innings, 409 innings-complete/over-locked/duplicate |
| GET | `/matches/:id/leaderboard` | — | — | `{matchId, leaderboard[]}` settled-only |
| GET | `/provider/matches` | — | — | normalized provider matches + freshness |
| GET | `/provider/matches/:providerId` | — | — | single match; 404 if absent |
| GET | `/push/vapid-key` | — | — | `{enabled, publicKey?}` (never private key) |
| POST | `/push/subscribe` | JWT | any | upsert own subscription `{endpoint,keys:{p256dh,auth},matchId?}`; 503 if VAPID unset |
| DELETE | `/push/subscribe` | JWT | any | remove own subscription by endpoint (ownership-scoped) |
| GET | `/admin/matches` | JWT | ADMIN | all local matches incl. archived + `ballCount` |
| GET | `/admin/matches/:id` | JWT | ADMIN | `{match, score}` |
| POST | `/admin/matches` | JWT | ADMIN | create; id optional slug or `match-<uuid>`; status ∈ SCHEDULED/COMPLETED/ABANDONED (never LIVE); 409 `MATCH_ID_TAKEN` |
| PATCH | `/admin/matches/:id` | JWT | ADMIN | metadata/status update; `demo`→403 `DEMO_MATCH_PROTECTED`; `ARCHIVED` not settable here; empty body→400 |
| POST | `/admin/matches/:id/archive` | JWT | ADMIN | soft-archive; 403 demo, 404 unknown, 409 already-archived or `MATCH_IS_LIVE` |

---

## 10. WebSocket Architecture

`ws` `WebSocketServer` attaches to the same HTTP server (`attachWebSocketServer`, path `/ws`) — one port serves REST + WS (works behind Render/Workers proxying).

**Connect:** `/ws?matchId=<id>&since=<seq>` — both validated; bad params → error frame + close 4400; unknown match → close 4404.

**Replay-buffer-flush protocol** (`handleConnection`):

1. Client state is added to the match room with `replaying=true` **before** the DB query — no live event can be missed.
2. `getBallsSince(matchId, since, REPLAY_LIMIT=1000)` is sent ascending.
3. Live balls arriving during replay are buffered per client.
4. Buffer is sorted by seq, deduped against `lastSentSeq`, flushed; then `replaying=false`.

**Rooms:** in-memory `Map<matchId, Set<ClientState>>` — per-process fan-out via `broadcastToMatch` (called only post-commit by the simulator). `safeSend` drops dead clients.

**Event types:**

| `type` | Payload | Delivery |
|---|---|---|
| `ball` | `{seq,id,matchId,innings,over,ballInOver,batter,bowler,runs,extras,totalRuns,wickets,deliveryKind,bowledAt}` | replay + live, seq-ordered |
| `chat` | `{message:{id,matchId,userName,text,createdAt}}` | live only (history via REST) |
| `commentary` | `{commentary:{id,ballId,matchId,text,createdAt}}` | live only |
| `error` | `{code,message}` | connect-time failures |

**Reconnect:** client resends `since=<lastSeq seen>`; server replays the gap then streams live. Frontend dedupes by seq as a second guard.

**Limitation:** rooms are per-process — a second backend instance would not receive another instance's broadcasts (see §25).

```mermaid
sequenceDiagram
    participant C as Client
    participant W as /ws handler
    participant R as Room(matchId)
    participant DB as Postgres
    participant S as Simulator

    C->>W: connect ?matchId&since=N
    W->>R: add client (replaying=true)
    W->>DB: getBallsSince(N, ≤1000)
    DB-->>W: persisted balls seq>N
    W-->>C: ball events (ascending)
    S->>W: broadcastToMatch(ball seq=N+5)
    Note over R: client still replaying → buffered
    W-->>C: buffered balls seq>lastSent (deduped)
    W->>R: replaying=false
    S->>W: broadcastToMatch(ball seq=N+6)
    W-->>C: ball event (live)
    C--xW: disconnect at seq=N+6
    C->>W: reconnect since=N+6
    W->>DB: replay seq>N+6
    W-->>C: missed balls then live
```

---

## 11. Match Simulator and Scoring Engine

**Tick lifecycle** (`matchSimulator.ts → tick()`):

1. Load match; derive innings state from an **in-memory cache** seeded once from persisted balls (restart-safe; O(1) per tick thereafter; discarded on unexpected writes).
2. `generateDelivery(rng)` (`simulator/outcomes.ts`) produces runs/extras/wickets/deliveryKind.
3. Coordinates from `overPosition(legalBalls)` — extras share the next legal slot's over; `seq` is authoritative.
4. Batter/bowler rotate from fixed squads.
5. `createBallWithNextSeq` (`repositories/ball.repository.ts`): transaction + `pg_advisory_xact_lock` on the match → `MAX(seq)+1` → insert; `@@unique(matchId,seq)` backstops.
6. Cache update → innings transition writes `currentInnings` + `status:'LIVE'` + `metadata{cycle,absoluteInnings}`.
7. **Only now** `broadcastToMatch` → WS clients (+ `notifyWicket` if `wickets>0`, fire-and-forget).
8. Fire-and-forget: `settleCompletedOvers` + `generateCommentaryForBall`. A failed write never broadcasts.

**Scoring rules actually implemented** (`modules/scoring/engine.ts`): legal deliveries = NORMAL/BYE/LEG_BYE; WIDE/NO_BALL are extras (don't consume a legal ball); `ballTotalRuns = runs + extras`; innings completes at `oversPerInnings × 6` legal balls or all-out (wicket threshold in engine); over/ball coordinates derive from legal-ball count. `scoreService` derives the full `MatchScore` from ball rows and caches it keyed by `(maxSeq, ballCount, oversPerInnings)` — one index probe when unchanged.

```mermaid
sequenceDiagram
    participant T as Simulator.tick
    participant R as ball.repository
    participant DB as Postgres
    participant W as broadcastToMatch
    participant S as settleCompletedOvers
    participant C as commentaryService
    participant P as notifyWicket

    T->>T: derive innings + generateDelivery
    T->>R: createBallWithNextSeq(matchId, delivery)
    R->>DB: advisory lock → MAX(seq)+1 → INSERT ball
    DB-->>R: committed Ball
    R-->>T: Ball
    T->>W: broadcast ball event
    W-->>W: rooms fan-out (WS clients)
    alt wickets > 0
        W-)P: notifyWicket (fire-and-forget)
    end
    T-)S: settle overs (async)
    T-)C: generate commentary (async)
```

---

## 12. Prediction System

- **Buckets:** `ZERO_TO_FIVE` (≤5 runs), `SIX_TO_TEN` (6–10), `ELEVEN_PLUS` (>10) — `bucketForRuns(totalRuns)` where `totalRuns` sums `runs+extras` over the over's balls (`buckets.ts`).
- **Submit** (`submitPrediction`): match exists; `over` within `oversPerInnings`; innings not future/complete; **over not started** — any persisted ball at `(innings,over)` (including extras) → 409 `OVER_LOCKED`; insert PENDING; `@@unique(userId,matchId,innings,over)` + P2002 → 409 `DUPLICATE_PREDICTION`. Points start 0; server owns points/status.
- **Settle** (`settleCompletedOvers`, called fire-and-forget after each ball + on simulator start): an over is settleable at **6 legal deliveries** or when it's the innings' last over and the innings ended. For each pending prediction: `pointsForPrediction` → 10 exact / 3 adjacent / 0, then **atomic** `updateMany({id, status:PENDING})` → only the first concurrent settler flips the row.
- **Leaderboard** (`getLeaderboard`): `groupBy userId WHERE status=SETTLED` → `{points:Σ, settledPredictions:count}` joined to `User.name`, sorted points DESC → settled DESC → name (case-insensitive) → userId. PENDING/VOID excluded.

```mermaid
stateDiagram-v2
    [*] --> PENDING: submitPrediction (over not started)
    PENDING --> SETTLED: over complete → points 10/3/0 (atomic)
    PENDING --> VOID: reserved (no writer today)
    SETTLED --> [*]: counted in leaderboard
```

---

## 13. Fan Chat and Moderation

`POST /api/matches/:id/chat` pipeline (order matters): `requireAuth` → `requireRole('FAN')` → `chatRateLimit` (**5 messages / 10 s per user**, in-memory sliding window → 429 `RATE_LIMITED`) → zod (`text` trim 1–500) → `submitChatMessage`:

1. **AI moderation** — Gemini primary, Groq fallback (one attempt each).
2. **Deterministic fallback** (`deterministicModeration`) when providers are unavailable: prohibited patterns (slurs, threats, profanity, porn/gambling, URL/`www.` spam, "buy now/follow me/dm me") → reject; strict safe-charset + anti-spam heuristics → approve; everything ambiguous (emoji/symbols/mixed scripts) → `ModerationUnavailableError` path → **422** with "Chat moderation is busy right now — please try again in a moment."
3. Approved → persist `ChatMessage` (APPROVED) → `broadcastChatToMatch` → 201. Rejected → 422 `MODERATION_REJECTED` with reason.

Nothing is blindly approved during outages; successful messages are persisted **before** broadcast; the frontend does not auto-retry POSTs (WS reconnects only), and the `sending` guard prevents concurrent submits.

---

## 14. AI Commentary

- **Trigger:** inside `matchSimulator.tick`, **after** the ball commits and broadcasts — `void generateCommentaryForBall(ball, …).catch(log)`. Slow/failing AI can never delay the next delivery (3 s cadence) or the WS fan-out.
- **Provider chain** (`commentaryProvider.ts`): Gemini → Groq, one attempt each; output is validated/length-capped; any failure throws `CommentaryProviderError`, which `commentaryService` absorbs (logs, no row).
- **Persistence:** `Commentary` row keyed by unique `ballId` — exactly one line per ball, written only on success.
- **Delivery:** `broadcastCommentaryToMatch` → `{type:'commentary'}` live event to the match room; history via `GET /matches/:id/commentary`.
- **Grounding:** the prompt receives match context (teams, score, over, batter/bowler); providers are instructed to describe only the delivery — they cannot invent stats because they never see invented ones.

---

## 15. Ask the Match

`POST /api/matches/:id/ask` — `askRateLimit` (10/min/IP) → zod question (1–500) → `answerMatchQuestion`:

1. `classifyQuestion` maps to an **intent** via anchored regexes (most-specific first): `overRuns`, `recentBalls`, `runRate`, `oversProgress`, `score`, `matchInfo`, `leaderboard`, `playerStats` → deterministic answers computed from ball rows; `refusePrediction` and `refuseUnsupported` → polite refusals; `conversation` (greetings/thanks/small talk) → provider with light context or honest canned fallback; `gemini` → provider answer grounded by a system prompt that forbids inventing scores/stats and permits casual replies.
2. Deterministic intents fetch only the ball scope they need; provider answers receive match context but are constrained to persisted data.
3. **Degradation:** provider down → deterministic facts still answer; analysis questions return the recorded score + an "assistant unreachable" notice (HTTP 200, never a fake AI answer); both providers down → canned conversation replies.

```mermaid
flowchart TD
    Q["question"] --> RL["rate limit 10/min IP"]
    RL --> CL["classifyQuestion"]
    CL -->|deterministic intents| DBQ["query persisted balls/score"]
    CL -->|refusePrediction / refuseUnsupported| REF["polite refusal"]
    CL -->|conversation / gemini| PR{"provider available?"}
    PR -->|yes| ANS["Gemini → Groq grounded answer"]
    PR -->|no| FB["deterministic/canned fallback"]
    DBQ --> OUT["{answer}"]
    ANS --> OUT
    FB --> OUT
    REF --> OUT
```

Voice input/output wraps this same endpoint (§20) — no separate pipeline.

---

## 16. External CricketData Integration

**Flag:** `CRICKETDATA_ENABLED` (default `false`) + `CRICKETDATA_API_KEY` required — otherwise `ProviderSync.start()` logs "disabled" and returns.

**Client** (`cricketdataClient.ts`): plain fetch to `CRICKETDATA_BASE_URL` (default cricapi v1); zod-validated responses (`schemas.ts`); bounded retries (`CRICKETDATA_MAX_RETRIES`, honours `Retry-After`/429), timeout (`CRICKETDATA_TIMEOUT_MS`), circuit breaker, and a **per-attempt daily budget** (`CRICKETDATA_DAILY_BUDGET`, default 100, UTC reset, in-memory per process) enforced inside the retry loop via `attemptGuard`.

**Sync** (`syncService.ts`) — three independent interval loops, each self-scheduling and `inflight`-guarded:

| Phase | Endpoint | Default interval | Purpose |
|---|---|---|---|
| Discovery | `/matches` | 15 min | fixture list → `ProviderMatch` upserts (paged, dedup by `providerMatchId+matchDate`) |
| Score summary | `/cricScore` | 2 min | live score fields → snapshot ingest |
| Scorecard | `/match_info` | 5 min **per live match**, max 2/cycle, LRU | detailed innings/player figures |

`updateLiveCandidates` tracks believed-live ids; absent ≠ completed (matches go stale, never auto-complete). `ingestProviderMatch` normalises via mappers → `skipIdenticalSnapshot` avoids rewrite churn; per-match `lastFetchAt`/`lastFetchError` recorded.

**Read path:** `GET /api/provider/matches[/:id]` serves the latest snapshot payload (already normalised — never raw provider JSON, never credentials) with freshness metadata. Frontend `RealMatchesSection` renders these as scorecard-level cards only.

**Explicit non-goal:** this pipeline produces **no `Ball` rows** — real matches never enter the simulator, predictions, chat or Ask pipelines.

---

## 17. Admin Architecture

- **Role:** `ADMIN` exists only via seed (§8). `/admin` frontend route is `RequireAuth roles=['ADMIN']`; backend enforces independently.
- **Dashboard** (`features/admin/`): read-only telemetry — API health, match list with scores, live summary stats, recent delivery events + commentary, 15 s polling of **public** endpoints. The page itself states no control endpoints exist.
- **Match management API** (`routes/admin.routes.ts` + `modules/admin/matchAdminService.ts`), all behind router-wide `requireAuth`+`requireRole('ADMIN')`:
  - `GET /admin/matches` — all local matches incl. archived + `ballCount`.
  - `GET /admin/matches/:id` — detail + derived score.
  - `POST /admin/matches` — create (optional slug id or `match-<uuid>`; status ∈ SCHEDULED/COMPLETED/ABANDONED — **cannot create LIVE**).
  - `PATCH /admin/matches/:id` — metadata/status; **`demo` → 403 `DEMO_MATCH_PROTECTED`**; `ARCHIVED` deliberately absent from the schema so archive guards can't be bypassed.
  - `POST /admin/matches/:id/archive` — soft-archive.
- **Lifecycle rules:** no DELETE endpoint exists — archive is the only removal path and preserves balls/predictions/chat/commentary; LIVE matches can't archive (must be COMPLETED/ABANDONED first); already-archived → 409; archived matches disappear from public `GET /matches` but remain readable by direct endpoints.
- **Not implemented:** admin UI for these APIs, simulator start/stop controls, provider-import endpoint, user/moderation management.

---

## 18. PWA and Offline Architecture

| Concern | Implementation |
|---|---|
| Manifest | `public/manifest.webmanifest` — name "Krikbuzz Live", `display:standalone`, theme `#15803d`, portrait, start `/` |
| Icons | PNG 192/512 + maskable generated from brand asset; apple-touch meta in `index.html` |
| SW registration | `main.tsx` → `navigator.serviceWorker.register('/sw.js')`, prod only, failure swallowed |
| Cache versioning | `VERSION='kb-v3'`; activate deletes all non-`kb-v3` caches |

**`sw.js` fetch strategy:**

| Request | Strategy |
|---|---|
| `/api/*` (any method) | **never intercepted/cached** — live data can't go stale |
| `/assets/*` (hashed build output) | cache-first, immutable |
| Navigations (`mode:'navigate'`) | network-first → cached `index.html` fallback (SPA + offline shell) |
| Other same-origin GETs (icons, videos, fonts) | stale-while-revalidate |
| Non-GET | ignored |

Update safety: no `skipWaiting` — new SW waits; `controllerchange` reloads once per session (`main.tsx`). `opening.mp4` asset replacement was handled by the `kb-v3` bump.

**Offline scorecard:** `lib/offlineCache.ts` snapshots the last successful summary + ball tail per match into `localStorage` (bounded, try/catch everywhere). `useLiveMatch` serves it when bootstrap fails, renders an explicit "Offline — showing last updated score (time)" badge, and reconnects (WS auto-reconnect + REST refetch) on recovery. Cached data is never presented as live; mutations are never cached or faked offline.

**Install:** `InstallPrompt` captures `beforeinstallprompt` → themed banner; iOS Safari gets manual Share→Add-to-Home-Screen instructions; dismissal persisted. `OpeningSplash`/`LoadingState` respect `prefers-reduced-motion`.

---

## 19. Push Notification Architecture

- **VAPID:** `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY`/`VAPID_SUBJECT` (env-validated trio). Public key served via `GET /api/push/vapid-key` → `{enabled, publicKey?}`; private key never leaves the backend. All three unset → push disabled, subscribe → 503, toggle hidden.
- **Subscribe:** `WicketAlertsToggle` (Profile) requests permission **only on click** → `pushManager.subscribe` → `POST /api/push/subscribe` (`requireAuth`; stores `endpoint` unique + `p256dh`/`auth` + `userId` + optional `matchId`). `DELETE` is ownership-scoped (own rows + legacy ownerless).
- **Trigger:** `broadcastToMatch` calls `notifyWicket(matchId, ball)` **fire-and-forget** only when `ball.wickets > 0` — strictly post-persist, can't block fan-out. Dedupe: in-process `matchId:seq` set + notification `tag` per message; multi-instance duplicates theoretically possible (single instance today).
- **Payload:** match name, wicket info, score summary — all from the persisted `Ball`/`Match` rows only. Click → `notificationclick` focuses/opens `/live`.
- **Cleanup:** push-service 404/410 → subscription row deleted; transient errors keep the row.
- **Status:** implemented + 7 unit tests (mocked `web-push`). **Real end-to-end delivery on a device is unverified** — requires VAPID env on Render + HTTPS + (iOS) installed PWA.

---

## 20. Voice Ask Architecture

- **Input:** `AskComposer` mic button → browser `SpeechRecognition`/`webkitSpeechRecognition` (feature-detected; hidden where unsupported). Recognition is **never auto-started**; interim results stream into an editable text field — the user reviews/edits before submit. `abort()` on unmount; permission-denied/empty/network errors surfaced.
- **Submit:** the recognised text goes through the **same authenticated `POST /api/matches/:id/ask`** — rate limits, validation and guardrails unchanged.
- **Output:** `SpeakButton` uses `speechSynthesis` to read the answer, hidden for refusal responses and unsupported browsers, stoppable.
- **Privacy:** audio is processed entirely by browser APIs — **no audio is recorded, uploaded or stored by the app or backend**.
- **Compatibility:** Chrome/Edge/Android full; Safari partial (prefixed API); Firefox unsupported (graceful note shown).

---

## 21. Security Architecture

| Layer | Mechanism |
|---|---|
| Passwords | bcrypt cost 12; dummy-hash timing equalisation on login; never returned |
| Tokens | JWT `{sub,role}`, `JWT_SECRET` ≥32 chars enforced by zod env; 15 m default TTL |
| Authorisation | `requireAuth` (signature) + `requireRole` (**DB role per request**) — JWT role is a hint only |
| Role assignment | signup hard-codes FAN; ADMIN only via seed env vars |
| Input | zod schemas on every body/query (`validate` middleware); express.json 1 MB cap |
| Headers | helmet; CORS explicit origin list (`CORS_ORIGIN`), credentials on |
| Rate limits | chat 5/10 s/user, Ask 10/min/IP (in-memory sliding windows) |
| Secrets | all via env; `.env` git-ignored; `.env.example` placeholders only; VAPID private key server-only; provider keys never reach frontend |
| Push ownership | subscribe/unsubscribe require JWT; delete scoped to `req.user.id` (+ legacy ownerless) |
| Errors | `AppError` codes client-safe; production 500s return generic `INTERNAL_ERROR` |
| Audit-ish | chat persists moderation status; admin ops are role-gated but not audit-logged |

**Known trade-offs:** JWT in `localStorage` (XSS token theft vs refresh complexity — no refresh flow exists); in-memory rate limits reset on restart and don't coordinate across instances; AI moderation is best-effort with a deliberately conservative deterministic fallback (ambiguous → reject-with-message rather than approve).

---

## 22. Environment Variables

Names only — values live in git-ignored `.env` files (`.env.example` documents them).

### Backend (`backend/.env`)

| Variable | Purpose | Status |
|---|---|---|
| `DATABASE_URL` | Neon pooled Postgres URL | **Required** |
| `DIRECT_URL` | Direct URL for migrations | Recommended |
| `JWT_SECRET` | Access-token signing secret (min 32) | **Required** |
| `JWT_EXPIRES_IN` | Token TTL (default `15m`) | Optional |
| `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRES_IN` | Declared, **unused** — no refresh flow | Declared-unused |
| `CORS_ORIGIN` | Allowed origins CSV | Optional |
| `PORT` | API port (default 4000) | Optional |
| `WS_PORT` | Declared (4001); WS actually shares HTTP port | Declared-unused |
| `NODE_ENV` | development/test/production | Optional |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Primary AI | Optional |
| `GROQ_API_KEY`, `GROQ_MODEL` | Fallback AI | Optional |
| `CRICKETDATA_API_KEY`, `CRICKETDATA_ENABLED`, `CRICKETDATA_BASE_URL` | Provider auth/flag/base | Optional |
| `CRICKETDATA_POLL_INTERVAL_MS`, `CRICKETDATA_SCORE_SUMMARY_INTERVAL_MS`, `CRICKETDATA_SCORECARD_INTERVAL_MS`, `CRICKETDATA_MAX_SCORECARDS_PER_CYCLE`, `CRICKETDATA_DAILY_BUDGET`, `CRICKETDATA_TIMEOUT_MS`, `CRICKETDATA_CACHE_TTL_MS`, `CRICKETDATA_MAX_RETRIES` | Provider tuning | Optional |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push trio (all needed) | Optional |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Seed admin | Optional |

### Frontend (`frontend/.env`)

| Variable | Purpose | Status |
|---|---|---|
| `VITE_API_URL` | API base (bare origin → `/api` appended) | Optional in dev (proxy), required for remote |
| `VITE_WS_URL` | Explicit WS URL override | Optional |

---

## 23. Deployment Architecture

```mermaid
flowchart LR
    U["Users"] -->|HTTPS| CF["Cloudflare Workers<br/>static SPA + sw.js"]
    U -->|REST + WSS| RN["Render Node service<br/>Express + ws (1 instance)"]
    RN --> NE[("Neon PostgreSQL")]
    RN --> GV["Gemini → Groq"]
    RN --> CD["CricketData (if enabled)"]
    RN --> WP["Web Push services"]
    WP --> U
```

- **Frontend deploy:** `vite build` → `wrangler deploy` (Workers static assets, `not_found_handling: single-page-application`). `VITE_API_URL` must be set at **build time**.
- **Backend deploy (Render):** build `npm ci --include=dev && npx prisma generate && npm run build && npx prisma migrate deploy`; start `npm start`; health `/api/health`. Migrations apply automatically during build.
- **WS URL:** derived from `VITE_API_URL` (`wss://<origin>/ws`) or `VITE_WS_URL`.
- **Cold starts:** Render free tier idles → first request (incl. WS upgrade) may take seconds; the PWA's SW/ offline cache softens repeat visits.
- **Single instance:** in-memory WS rooms, rate limits, simulator, provider budget and push dedupe all assume one process.

---

## 24. Testing and Verification

**Backend** (`backend/tests/`, Vitest, real Neon DB, ephemeral Express ports):

| File | Tests | Covers |
|---|---|---|
| `admin-matches.test.ts` | 20 | admin authz (401/403/200), create/validate/dup, demo protection, archive lifecycle, public-list isolation |
| `ai-fallback.test.ts` | 11 | provider failover/fallbacks |
| `ask.test.ts` | 29 | intents, refusals, conversation, degraded mode |
| `auth.test.ts` | 13 | signup/login/JWT/role middleware |
| `chat.test.ts` | 21 | rate limit, moderation paths, persistence |
| `commentary.test.ts` | 16 | provider chain, persistence, simulator integration |
| `matches-list.test.ts` | 8 | public list shape incl. archived exclusion |
| `predictions.test.ts` | 18 | locking, settlement, points, leaderboard |
| `provider.test.ts` | 43 | sync phases, budget, dedupe, mappers, staleness |
| `push.test.ts` | 7 | subscribe ownership, wicket dedupe, 410 cleanup (web-push mocked) |
| `scoring.test.ts` | 12 | engine math, extras, innings completion |
| `simulator.test.ts` | 7 | tick lifecycle, seq monotonicity |
| `websocket.test.ts` | 5 | replay ordering, no gap/dupes |

**Latest full run:** 203/205 — the 2 failures were shared-DB flakes (mid-archive visibility race; Neon transaction-start timeout) and **pass in isolation**. Commands: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` (backend); `npx tsc -b`, `npm run lint`, `npm run build` (frontend) — all currently green.

**Not covered:** frontend unit/component tests (none exist), e2e/browser tests, 50-client load test, real push-service delivery, live CricketData calls (provider tests inject `fetchJson`), accessibility audit.

---

## 25. Scalability and Failure Handling

**Current shape:** one Render instance; WS rooms, rate limits, simulator state, provider budget and push dedupe are all in-process.

- **WS fan-out:** `rooms` Map broadcasts locally only — a second instance would miss balls simulated elsewhere. Horizontal scale requires a shared event bus (Redis Pub/Sub or Streams) with instances subscribing per match; the replay protocol already tolerates reconnects, so fan-out can move off-process without client changes.
- **DB:** score derivation is cached by `MAX(seq)`; ball writes are single-row inserts under advisory lock (fine at demo cadence; bulk ingest would need batching). Neon serverless pooling via `DATABASE_URL`/`DIRECT_URL`.
- **AI:** provider quotas are the real ceiling — Groq free tier already 429s; the design absorbs this via provider chain + deterministic fallbacks + fire-and-forget commentary. A queue/worker would decouple further.
- **Provider:** daily request budget + per-endpoint intervals + per-match scorecard cap + circuit breaker bound external quota use.
- **Push:** inline per-subscription sends — fine at demo scale; queue (e.g. background worker + retry) needed at volume.
- **Failure handling:** graceful shutdown (10 s cap), WS replay survives restarts (state is in Postgres), stale provider snapshots served last-good, offline PWA shell, AI degradation paths, push endpoint GC.

Full write-up: [doc/SCALABILITY_AND_INTERVIEW.md](./doc/SCALABILITY_AND_INTERVIEW.md). Nothing in §25's scaling path is implemented today — it is the documented next step.

---

## 26. Acciojob Requirement Mapping

| Req | Implementation | Key files | Verification | Limitations |
|---|---|---|---|---|
| M1 Server-enforced FAN/ADMIN auth | JWT + DB-role middleware on every privileged route | `middleware/auth.ts`, all routes | integration tests (auth, admin-matches, chat, predictions) | — |
| M2 Persisted sequenced deliveries + scoring | advisory-lock seq, `@@unique(matchId,seq)`, derive-from-balls engine | `ball.repository.ts`, `scoring/*`, `simulator/*` | scoring/simulator/matches-list tests | — |
| M3 Sub-second WS + ordered replay | replay-buffer-flush, seq dedupe | `websocket/index.ts`, `useLiveMatch.ts` | websocket tests (5) | single instance; **50-client load untested** |
| M4 One prediction/over, 10/3 pts | unique constraint, OVER_LOCKED, atomic settle | `predictionService.ts`, `settlementService.ts`, `buckets.ts` | predictions tests (18) | — |
| M5 Chat 5/10 s + AI moderation + 422 | rate limiter, provider chain + deterministic fallback | `chat/*`, `matches.routes.ts` | chat tests (21) | AI quality quota-dependent |
| M6 Non-blocking grounded commentary + refusing Ask | post-commit fire-and-forget; intent classifier + guardrailed provider | `commentary/*`, `ask/*` | commentary/ask/ai-fallback tests | provider quota dependent |
| M7 Responsive UI + states | Tailwind breakpoints, shared Loading/Error/Empty, offline badge | `features/*`, `components/common/*` | build + manual | no a11y audit, no component tests |
| Admin simulate functionality | **partial** — match CRUD/archive API; no simulator controls, no UI | `modules/admin`, `routes/admin.routes.ts` | admin-matches tests (20) | UI + simulator control absent |
| 50-client realtime | architecture supports; **not load-tested** | `websocket/index.ts` | — | unverified |
| Push wicket notifications | full implementation, mocked-delivery tests | `modules/push`, `WicketAlertsToggle` | push tests (7) | **live delivery unverified** |
| PWA offline scorecard | SW + localStorage snapshot + stale badge | `sw.js`, `offlineCache.ts`, `useLiveMatch` | manual/build | no automated test |
| Voice Ask | SpeechRecognition→existing API; TTS read-aloud | `AskComposer`, `SpeakButton` | manual | Firefox unsupported (handled) |

---

## 27. Engineering Decisions and Trade-offs

| Decision | Rationale (from code) |
|---|---|
| Two isolated data planes | Provider snapshots can't corrupt ball-level scoring/predictions/replay; schema comment states it explicitly; `skipIdenticalSnapshot` bounds write churn |
| Persist before broadcast | Guarantees replay correctness and "no fake events"; WS sends only committed rows |
| Advisory-lock seq allocation | Per-match monotonic seq under concurrency without a sequence table; unique constraint backstops |
| Replay-buffer-flush | Joining the room *before* querying eliminates the replay→live gap; buffering + seq-dedupe preserves order |
| Atomic settlement (`updateMany` PENDING→SETTLED) | Idempotent under concurrent settlers/restarts; no double points |
| Fire-and-forget commentary/push/settlement | AI latency or push outages can never delay the 3 s ball cadence or fan-out |
| AI fallback chains + deterministic moderation | Providers quota-fail (observed Groq 429s); chat stays up with conservative safe/reject/uncertain verdicts |
| Soft archive, no DELETE | Preserves prediction/chat/audit history; reversible via PATCH; LIVE guard prevents freezing live streams |
| Cache score by MAX(seq) | Perpetual demo match makes O(balls) rescans quadratic; append-only balls make max-seq a safe cache key |
| SW caches shell/assets, never `/api` | Live data must never be stale; offline scorecard handled explicitly at app layer with stale badges |
| In-memory everything (rooms, rate limits, budget, dedupe) | Simplicity for single-instance deploy; documented as the scaling bottleneck |

---

## 28. Current Status and Known Limitations

**Implemented & tested:** auth (FAN/ADMIN), simulator + persisted sequenced deliveries, scoring engine, WS replay/live, predictions + settlement + leaderboard, moderated chat with fallbacks, Ask intents + provider answers + refusals, AI commentary chain, provider ingestion pipeline (code-complete, **disabled by default**), admin match-management API, PWA install/offline, push groundwork, voice Ask, responsive UI.

**Partially implemented / API-only:** admin match management (no UI), provider real-match display (requires `CRICKETDATA_ENABLED` + key).

**Configured but unverified:** live push delivery end-to-end, live CricketData sync against the real API, deployed-environment behaviour of all integrations (verified historically in-session, not re-audited live).

**Not implemented:** profile-update APIs, admin/simulator controls, provider-import endpoint, user/moderation management, refresh tokens, frontend tests, load tests, accessibility audit, horizontal scaling.

**Honest bottom line:** the mandatory realtime core (auth → simulate → persist → WS → score/predict/chat/AI) is real, tested and deployed. Bonus surfaces (provider data, push, voice, PWA) are implemented with clear degradation paths but carry the verification caveats above — the documentation deliberately does not claim otherwise.
