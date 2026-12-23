import { Router } from 'express'
import { z } from 'zod'
import { login, signup } from '../services/auth.service.js'
import { validate } from '../middleware/validate.js'

export const authRouter = Router()

const credentialsSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(8).max(128),
})

const signupSchema = credentialsSchema.extend({
  name: z.string().trim().min(1).max(100),
})

// POST /api/auth/signup → 201 { token, user }
authRouter.post('/signup', validate({ body: signupSchema }), async (req, res, next) => {
  try {
    const { body } = res.locals.validated as { body: z.infer<typeof signupSchema> }
    const result = await signup(body)
    res.status(201).json(result)
  } catch (err) {
    next(err)
  }
})

// POST /api/auth/login → 200 { token, user }
authRouter.post('/login', validate({ body: credentialsSchema }), async (req, res, next) => {
  try {
    const { body } = res.locals.validated as { body: z.infer<typeof credentialsSchema> }
    const result = await login(body)
    res.status(200).json(result)
  } catch (err) {
    next(err)
  }
})
