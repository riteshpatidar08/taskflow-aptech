import { Request, Response, NextFunction } from 'express';
import { ZodSchema, ZodError } from 'zod';

interface RequestParts {
  body?: ZodSchema;
  query?: ZodSchema;
  params?: ZodSchema;
}

/**
 * Zod validation middleware factory.
 * Pass schemas for any subset of body / query / params.
 * On failure, throws ZodError which the global errorHandler maps to 422.
 *
 * Usage:
 *   router.post('/', validate({ body: createUserSchema }), controller.create)
 */
export const validate =
  (schemas: RequestParts) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    try {
      if (schemas.body)   req.body  = schemas.body.parse(req.body);
      if (schemas.query)  req.query = schemas.query.parse(req.query) as typeof req.query;
      if (schemas.params) req.params = schemas.params.parse(req.params);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        next(err); // passed to global errorHandler → 422
      } else {
        next(err);
      }
    }
  };
