import { createServer } from 'node:http'
import type { WebSocketServer } from 'ws'
import { createApp, env } from './app.js'
import { prisma } from './config/database.js'
import {
  attachWebSocketServer,
  broadcastCommentaryToMatch,
  broadcastToMatch,
} from './websocket/index.js'
import {
  getOrCreateSimulator,
  type MatchSimulator,
} from './simulator/matchSimulator.js'
import { getCommentaryProvider } from './modules/commentary/commentaryProvider.js'
import {
  getOrCreateProviderSync,
  type ProviderSync,
} from './modules/provider/syncService.js'

const app = createApp()
const server = createServer(app)

const wss: WebSocketServer = attachWebSocketServer(server)

let simulator: MatchSimulator | undefined
let providerSync: ProviderSync | undefined
let shuttingDown = false

const SHUTDOWN_TIMEOUT_MS = 10_000

// Graceful shutdown for platform restarts (Render sends SIGTERM).
// Idempotent; hard-capped so a stuck connection can't hang the process.
function shutdown(signal: string): void {
  if (shuttingDown) return
  shuttingDown = true
  // eslint-disable-next-line no-console
  console.log(`Received ${signal} — shutting down`)

  const forceExit = setTimeout(() => {
    // eslint-disable-next-line no-console
    console.error('Graceful shutdown timed out — forcing exit')
    process.exit(1)
  }, SHUTDOWN_TIMEOUT_MS)
  forceExit.unref()

  // Stop timers first so no new work is scheduled or broadcast.
  simulator?.stop()
  providerSync?.stop()

  // Stop accepting WS upgrades and drop existing clients so wss/server
  // close callbacks can complete.
  wss.close()
  for (const client of wss.clients) client.terminate()

  server.close(() => {
    void prisma
      .$disconnect()
      .catch(() => {})
      .finally(() => {
        clearTimeout(forceExit)
        process.exit(0)
      })
  })
  // Drop idle keep-alive connections so server.close() isn't delayed.
  server.closeIdleConnections()
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))

server.listen(env.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Krikbuzz Live API listening on http://localhost:${env.PORT}`)

  // Start the demo match simulator (process-wide singleton — never duplicated).
  simulator = getOrCreateSimulator({
    prisma,
    matchId: 'demo',
    broadcast: broadcastToMatch,
    commentaryProvider: getCommentaryProvider(),
    broadcastCommentary: broadcastCommentaryToMatch,
  })
  simulator.start()

  // Provider sync (CricketData real matches) — disabled unless
  // CRICKETDATA_ENABLED=true with a configured API key. Writes only to the
  // isolated provider_* tables; never touches the demo pipeline.
  if (env.CRICKETDATA_ENABLED) {
    providerSync = getOrCreateProviderSync()
    providerSync.start()
  }
})
