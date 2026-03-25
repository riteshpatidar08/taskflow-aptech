import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env';
import { errorHandler } from './middlewares/errorHandler';

const app = express();

// ── Security & Logging Middleware ──────────────────────────────────────────
app.use(helmet());
app.use(cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan(env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// ── Health Check ───────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// ── Routes (Phase 3) ──────────────────────────────────────────────────────
// app.use('/api/auth',     authRouter);
// app.use('/api/projects', authenticate, projectRouter);
// app.use('/api/tasks',    authenticate, taskRouter);
// app.use('/api/exports',  authenticate, exportRouter);

// ── Global Error Handler — MUST be last ──────────────────────────────────
app.use(errorHandler);

// ── Start Server ──────────────────────────────────────────────────────────
app.listen(env.PORT, () => {
  console.log(`🚀 Server running on http://localhost:${env.PORT}`);
  console.log(`   Environment: ${env.NODE_ENV}`);
});

export default app;
