import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { corsOrigins, env } from './config/env.js'
import { apiRouter } from './routes/index.js'
import { errorHandler, notFound } from './middleware/errorHandler.js'

export function createApp() {
  const app = express()

  // Behind Render's (or any) reverse proxy, trust exactly one hop so
  // req.ip reflects the real client IP for per-IP rate limits.
  app.set('trust proxy', 1)

  app.use(helmet())
  app.use(
    cors({
      origin: corsOrigins,
      credentials: true,
    }),
  )
  app.use(express.json({ limit: '1mb' }))

  app.get('/', (_req, res) => {
    res.json({ name: 'Krikbuzz Live API', version: '0.1.0' })
  })

  app.use('/api', apiRouter)

  app.use(notFound)
  app.use(errorHandler)

  return app
}

export { env }
