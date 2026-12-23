// Provider (CricketData) read endpoints. These serve persisted snapshots
// only — they never call the provider synchronously, so they remain fast
// and available during provider outages (last-good + stale flag).

import { Router } from 'express'
import { getProviderMatch, listProviderMatches } from '../modules/provider/providerService.js'
import { AppError } from '../utils/AppError.js'

export const providerRouter = Router()

// GET /api/provider/matches → { matches: [...] } — normalized real matches
// with scorecard-level innings data and freshness metadata.
providerRouter.get('/matches', async (_req, res, next) => {
  try {
    const matches = await listProviderMatches()
    res.json({ matches })
  } catch (err) {
    next(err)
  }
})

// GET /api/provider/matches/:providerId → single match detail.
providerRouter.get('/matches/:providerId', async (req, res, next) => {
  try {
    const match = await getProviderMatch(req.params.providerId as string)
    if (!match) {
      throw new AppError(404, 'PROVIDER_MATCH_NOT_FOUND', 'Provider match not found')
    }
    res.json({ match })
  } catch (err) {
    next(err)
  }
})
