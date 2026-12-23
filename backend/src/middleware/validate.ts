import type { RequestHandler } from 'express'
import { ZodError, type ZodType } from 'zod'
import { AppError } from '../utils/AppError.js'

interface ValidateOptions {
  body?: ZodType
  query?: ZodType
  params?: ZodType
}

/**
 * Validates request body/query/params against Zod schemas.
 * Parsed values are exposed on `res.locals.validated` (Express 5's req.query
 * is a getter-only property and cannot be reassigned).
 */
export function validate(schemas: ValidateOptions): RequestHandler {
  return (req, res, next) => {
    try {
      const validated: Record<string, unknown> = {}
      if (schemas.body) {
        req.body = schemas.body.parse(req.body)
        validated.body = req.body
      }
      if (schemas.query) validated.query = schemas.query.parse(req.query)
      if (schemas.params) validated.params = schemas.params.parse(req.params)
      res.locals.validated = validated
      next()
    } catch (err) {
      if (err instanceof ZodError) {
        const message = err.issues
          .map((i) => `${i.path.join('.') || 'body'}: ${i.message}`)
          .join('; ')
        next(new AppError(400, 'VALIDATION_ERROR', message))
      } else {
        next(err)
      }
    }
  }
}
