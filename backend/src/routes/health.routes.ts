import { Router, type RequestHandler } from 'express'

export const healthRouter = Router()

const healthCheck: RequestHandler = (_req, res) => {
  res.json({ status: 'ok' })
}

healthRouter.get('/health', healthCheck)
