import { createServer } from 'node:http'
import { createApp, env } from './app.js'
import { prisma } from './config/database.js'
import {
  attachWebSocketServer,
  broadcastCommentaryToMatch,
  broadcastToMatch,
} from './websocket/index.js'
import { getOrCreateSimulator } from './simulator/matchSimulator.js'
import { getCommentaryProvider } from './modules/commentary/commentaryProvider.js'
import { getOrCreateProviderSync } from './modules/provider/syncService.js'

const app = createApp()
const server = createServer(app)

attachWebSocketServer(server)

server.listen(env.PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Krikbuzz Live API listening on http://localhost:${env.PORT}`)

  // Start the demo match simulator (process-wide singleton — never duplicated).
  getOrCreateSimulator({
    prisma,
    matchId: 'demo',
    broadcast: broadcastToMatch,
    commentaryProvider: getCommentaryProvider(),
    broadcastCommentary: broadcastCommentaryToMatch,
  }).start()

  // Provider sync (CricketData real matches) — disabled unless
  // CRICKETDATA_ENABLED=true with a configured API key. Writes only to the
  // isolated provider_* tables; never touches the demo pipeline.
  if (env.CRICKETDATA_ENABLED) {
    getOrCreateProviderSync().start()
  }
})
