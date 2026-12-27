// ADMIN-only local match management API.
// Every route requires a valid JWT AND a DB-verified ADMIN role — the
// frontend /admin page is telemetry-only and grants no backend privilege.

import { Router } from 'express'
import { z } from 'zod'
import { validate } from '../middleware/validate.js'
import { requireAuth, requireRole } from '../middleware/auth.js'
import {
  archiveAdminMatch,
  createAdminMatch,
  getAdminMatch,
  listAdminMatches,
  updateAdminMatch,
} from '../modules/admin/matchAdminService.js'

export const adminRouter = Router()

adminRouter.use(requireAuth, requireRole('ADMIN'))

const matchIdSchema = z.string().trim().min(1).max(64)

const createMatchSchema = z.object({
  // Optional caller-chosen slug; generated when omitted. "demo" is rejected
  // implicitly — it already exists, so creation returns 409 MATCH_ID_TAKEN.
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9][a-z0-9-]{0,62}$/, 'id must be a lowercase slug')
    .optional(),
  teamOne: z.string().trim().min(1).max(100),
  teamTwo: z.string().trim().min(1).max(100),
  venue: z.string().trim().min(1).max(200).nullish(),
  scheduledStart: z.coerce.date().nullish(),
  oversPerInnings: z.number().int().min(1).max(50).nullish(),
  // New matches may not be created directly as LIVE — a live match implies
  // an active delivery stream which only the simulator/provider produces.
  status: z.enum(['SCHEDULED', 'COMPLETED', 'ABANDONED']).optional(),
})

const updateMatchSchema = z
  .object({
    teamOne: z.string().trim().min(1).max(100).optional(),
    teamTwo: z.string().trim().min(1).max(100).optional(),
    venue: z.string().trim().min(1).max(200).nullish(),
    scheduledStart: z.coerce.date().nullish(),
    oversPerInnings: z.number().int().min(1).max(50).nullish(),
    // ARCHIVED is intentionally absent — archiving goes through the
    // dedicated lifecycle endpoint so its guards cannot be bypassed.
    status: z.enum(['SCHEDULED', 'LIVE', 'COMPLETED', 'ABANDONED']).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), {
    message: 'At least one field must be provided',
  })

function paramId(req: { params: Record<string, unknown> }): string {
  return matchIdSchema.parse(req.params.id)
}

// GET /api/admin/matches → { matches: [...] } — all local matches incl.
// archived, each with ballCount. Admin-only; never exposed publicly.
adminRouter.get('/matches', async (_req, res, next) => {
  try {
    res.json({ matches: await listAdminMatches() })
  } catch (err) {
    next(err)
  }
})

// GET /api/admin/matches/:id → { match, score } — detail + derived score.
adminRouter.get('/matches/:id', async (req, res, next) => {
  try {
    res.json(await getAdminMatch(paramId(req)))
  } catch (err) {
    next(err)
  }
})

// POST /api/admin/matches → 201 { match } — create a local match.
adminRouter.post(
  '/matches',
  validate({ body: createMatchSchema }),
  async (req, res, next) => {
    try {
      const { body } = res.locals.validated as { body: z.infer<typeof createMatchSchema> }
      res.status(201).json({ match: await createAdminMatch(body) })
    } catch (err) {
      next(err)
    }
  },
)

// PATCH /api/admin/matches/:id → { match } — update permitted metadata.
// The demo match is immutable (403 DEMO_MATCH_PROTECTED).
adminRouter.patch(
  '/matches/:id',
  validate({ body: updateMatchSchema }),
  async (req, res, next) => {
    try {
      const { body } = res.locals.validated as { body: z.infer<typeof updateMatchSchema> }
      res.json({ match: await updateAdminMatch(paramId(req), body) })
    } catch (err) {
      next(err)
    }
  },
)

// POST /api/admin/matches/:id/archive → { match } — soft-archive. Rejects
// LIVE matches (409) and is idempotent-guarded (409 if already archived).
adminRouter.post('/matches/:id/archive', async (req, res, next) => {
  try {
    res.json({ match: await archiveAdminMatch(paramId(req)) })
  } catch (err) {
    next(err)
  }
})
