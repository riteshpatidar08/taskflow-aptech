import { z } from 'zod';

const envSchema = z.object({
  DATABASE_URL:           z.string().url(),
  REDIS_URL:              z.string().url(),
  JWT_ACCESS_SECRET:      z.string().min(32),
  JWT_REFRESH_SECRET:     z.string().min(32),
  JWT_ACCESS_EXPIRES_IN:  z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  PORT:                   z.coerce.number().default(4000),
  NODE_ENV:               z.enum(['development', 'production', 'test']).default('development'),
  EXPORTS_DIR:            z.string().default('./exports'),
  FRONTEND_URL:           z.string().url().default('http://localhost:5173'),
});

// Throws ZodError at startup if any required var is missing or invalid
export const env = envSchema.parse(process.env);
