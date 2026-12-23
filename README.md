# Krikbuzz Live

Real-time cricket broadcast analytics platform — live match centre, predictions, leaderboard, fan chat, Ask the Match AI, and admin dashboard. Built with React, TypeScript, Vite, Tailwind CSS, Node.js, Express, Prisma and PostgreSQL.

## Repository layout

```
Krikbuzz-Live/
├── frontend/          # React + Vite + TypeScript + Tailwind CSS
├── backend/           # Express + TypeScript + Prisma + PostgreSQL
├── design-reference/  # Original Stitch HTML screens + design system docs (read-only source of truth)
├── docs/              # Project documentation
└── .gitignore
```

> `design-reference/` contains the 18 original Stitch screens (9 desktop + 9 mobile)
> and `krikbuzz_live_design_system.md`. Do not modify or delete these files.

## Prerequisites

- Node.js 20+ and npm
- PostgreSQL (for backend database features — not required for the health check)

## Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

Other scripts:

```bash
npm run build      # production build (tsc + vite build)
npm run preview    # preview production build
npm run lint       # oxlint
```

Configuration: copy `frontend/.env.example` to `frontend/.env` and adjust `VITE_API_URL`.
In development, `/api` requests are proxied to `http://localhost:4000` (see `vite.config.ts`).

## Backend

```bash
cd backend
npm install
cp .env.example .env   # fill in real values — never commit .env
npm run dev            # http://localhost:4000 (tsx watch)
```

Other scripts:

```bash
npm run build          # compile TypeScript to dist/
npm start              # run compiled server
npm run typecheck      # tsc --noEmit
npm run prisma:generate
npm run prisma:validate
```

Health check: `GET http://localhost:4000/api/health` → `{ "status": "ok" }`

WebSocket endpoint: `ws://localhost:4000/ws` (attached to the same HTTP server).

### Database

PostgreSQL is not required for scaffolding/health checks. Once installed:

```bash
cd backend
npx prisma migrate dev   # create schema + generate client
npx prisma generate
```

## Security notes

- All secrets live in `.env` files, which are git-ignored. `.env.example` files contain placeholders only.
- JWT secrets, database credentials and API keys must never be committed.
- `node_modules/` and build output are git-ignored.
