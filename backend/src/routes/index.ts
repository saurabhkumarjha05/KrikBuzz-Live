import { Router } from 'express'
import { healthRouter } from './health.routes.js'
import { matchesRouter } from './matches.routes.js'
import { authRouter } from './auth.routes.js'
import { providerRouter } from './provider.routes.js'

export const apiRouter = Router()

apiRouter.use(healthRouter)
apiRouter.use('/auth', authRouter)
apiRouter.use('/matches', matchesRouter)
apiRouter.use('/provider', providerRouter)
