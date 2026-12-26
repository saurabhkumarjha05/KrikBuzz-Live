# Krikbuzz Live — Scalability & Interview Notes

Honest assessment of what exists today versus what 100k concurrent users would require.

## A. Implemented today

- Single Express + Prisma backend (Render free tier), PostgreSQL on Neon (free tier).
- One WebSocket server (`ws`) attached to the same HTTP server; per-match rooms,
  bounded replay (`since`), seq dedupe, reconnect backoff.
- Simulator persists ~1 ball / 3s for the demo match; provider (CricketData)
  ingestion disabled by default.
- In-memory per-process caches: match score cache, simulator innings state.
- AI: Gemini primary → Groq fallback; deterministic fallbacks for chat
  moderation and Ask greetings/analysis degradation.
- PWA: manifest, hand-rolled service worker (network-first navigations,
  cache-first hashed assets, `/api` never cached), offline scorecard snapshot
  in `localStorage`, install prompt, Web Push wicket alerts (VAPID).
- Rate limits: chat 5/10s per user, Ask 10/min per IP.

## B. Automated test coverage

178 backend tests (vitest): scoring engine, simulator, WS replay/dedupe,
predictions + settlement, chat moderation incl. deterministic fallback,
Ask intents + provider degradation, provider offline mapping, auth.
Frontend: lint + production build only — no component tests.

## C. Requires production load testing (not done)

- WS fan-out throughput, REST poll rates under real concurrency, Neon
  connection/compute limits, Render instance memory under load.

## D. Required for ~100k concurrent users

```mermaid
flowchart LR
  U[Clients/PWA] --> CF[Cloudflare CDN + Pages/Workers]
  CF --> LB[Load Balancer]
  LB --> API1[API instance 1]
  LB --> API2[API instance N]
  API1 & API2 --> PG[(PostgreSQL primary + replicas)]
  API1 & API2 --> RD[(Redis: pub/sub, cache, rate limits)]
  API1 & API2 --> Q[[Queue: AI commentary, push]]
  Q --> W1[AI worker pool]
  Q --> P1[Push worker pool]
  SIM[Match simulator x1] --> PG
  SIM --> RD
```

- **Horizontal API scaling** behind LB; sticky sessions unnecessary if WS
  fan-out moves to Redis Pub/Sub (each instance publishes ball events,
  all instances broadcast to their local sockets).
- **Redis**: cross-instance WS events, score/leaderboard caching, shared
  rate-limit counters, push subscription cache.
- **Postgres**: PgBouncer/RDS proxy, read replicas for score reads,
  partitioning `balls` by match/date; current single Neon free tier is the
  first wall (~100 compute-hours/month).
- **WS**: `ws` is fine to ~10k conns/instance; beyond that use uWebSockets
  or dedicated WS tier; backpressure via per-client send buffers + drop policy.
- **Background workers**: AI commentary, settlement, push delivery as queued
  jobs (BullMQ/SQS) so API latency never depends on provider latency.
- **Push**: queue-based fan-out; current implementation sends inline
  fire-and-forget per subscription — fine at demo scale, needs a worker at scale.
- **Observability**: Prometheus metrics (WS conns, ball lag, AI latency,
  DB pool), structured logs, tracing, alerting; k6/artillery load tests.
- **AI quotas**: provider rate limits are the binding constraint — cache
  commentary, batch, circuit-breaker (already partially present via fallback).

## Interview answers

1. **Missed balls on reconnect:** client sends `since=<lastSeq>`; server
   replays persisted balls `seq > since` (bounded) then switches to live.
   Client dedupes by seq membership.
2. **AI can't invent stats:** Ask answers deterministic intents from DB
   math; open-ended questions get a bounded JSON context and a system prompt
   requiring refusal when facts are absent; output is length/shape validated.
3. **Breaks first at 100k:** Neon compute hours + single Node process WS
   fan-out and event loop; then DB connection count.
4. **WS across instances:** Redis Pub/Sub — simulator/API publishes ball
   events; every instance subscribes and broadcasts to its local rooms.
   Dedupe by seq keeps replays idempotent.
5. **Offline score but no live balls:** cached scorecard is a static
   snapshot for readability; live balls require the WS/REST connection —
   the service worker deliberately never caches `/api` to avoid stale data.
6. **Duplicate wicket notifications:** ball is persisted once → one
   broadcast → in-process dedupe Set keyed `matchId:seq` + `tag` on the
   notification collapses repeats per endpoint; stale endpoints (404/410)
   are deleted.
