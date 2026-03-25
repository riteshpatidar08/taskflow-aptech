import rateLimit from 'express-rate-limit';
import { createError } from '../utils/apiResponse';

const makeLimiter = (max: number, windowMs: number) =>
  rateLimit({
    max,
    windowMs,
    standardHeaders: true,  // Return rate limit info in RateLimit-* headers
    legacyHeaders: false,    // Disable X-RateLimit-* headers
    handler: (_req, res) => {
      res
        .status(429)
        .json(createError('RATE_LIMITED', 'Too many requests. Please try again later.'));
    },
  });

// Auth route limiters — tighter windows to prevent brute force
export const loginLimiter    = makeLimiter(10,  15 * 60 * 1000); // 10 attempts / 15 min
export const registerLimiter = makeLimiter(5,   60 * 60 * 1000); // 5 attempts  / 1 hour
export const refreshLimiter  = makeLimiter(20,  15 * 60 * 1000); // 20 attempts / 15 min
