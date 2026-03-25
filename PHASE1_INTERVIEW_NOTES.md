# Phase 1 — Infrastructure Setup: Interview Notes

> **Project:** Full-Stack Project & Task Management System
> **Stack:** Node.js · Express · TypeScript · PostgreSQL · Redis · React 18 · TailwindCSS
> **Phase Goal:** Set up the complete project skeleton — folder structure, tooling, Docker, environment config — before writing any business logic.

---

## 🗂️ 1. Folder Structure — What & Why

We set up a **monorepo** with two separate apps inside `project-root/`:

```
project-root/
├── backend/      → Node.js + Express + TypeScript API
└── frontend/     → React 18 + Vite + TailwindCSS SPA
```

### Why a monorepo?
- One `git` repository for both apps → easier to keep backend types and frontend types in sync
- Shared `.env.example` and `docker-compose.yml` at the root
- Simple for a team: one clone, two `npm install` commands

### Backend folder breakdown

| Folder | Purpose |
|---|---|
| `src/config/` | DB client, Redis client, Zod env validation — all singletons |
| `src/middlewares/` | Auth, RBAC, rate limiting, error handler — cross-cutting concerns |
| `src/modules/` | Feature folders: `auth/`, `projects/`, `tasks/`, `exports/` — each has its own routes, controller, service, schema |
| `src/jobs/` | BullMQ queue definitions and export worker |
| `src/utils/` | Reusable helpers: JWT, cache, pagination, CSV, API response builders |
| `backend/tests/` | Integration tests (Jest + Supertest) — separate from src |
| `backend/exports/` | Runtime folder where generated CSV files land |
| `backend/prisma/` | Schema + auto-generated migration files |

> **Interview Tip:** This is the **Module Pattern** (feature-based folder structure). Each module owns its own routes → controller → service → schema chain. If you delete the `tasks` module, you remove one folder — nothing else breaks.

### Frontend folder breakdown

| Folder | Purpose |
|---|---|
| `src/types/` | All API response shapes in ONE file (`api.ts`) — single source of truth |
| `src/services/` | Axios instance with interceptors, in-memory token store |
| `src/hooks/` | All TanStack Query hooks — no raw `useQuery` in pages |
| `src/components/` | Reusable UI split by feature: `ui/`, `auth/`, `projects/`, `tasks/`, `kanban/`, `exports/` |
| `src/pages/` | Page-level components: Login, Register, Dashboard, ProjectDetail |
| `src/routes/` | AppRouter with protected route wrapper |
| `src/store/` | Zustand global state (auth only) |

---

## ⚙️ 2. Backend Tooling Setup

### TypeScript (`tsconfig.json`)
```json
"strict": true        // catches null/undefined bugs at compile time
"target": "ES2020"    // modern JS features: optional chaining, nullish coalescing
"module": "commonjs"  // Node.js compatible
"paths": { "@/*": ["src/*"] }  // import aliases instead of ../../../
```

> **Why `strict: true`?** It enables `strictNullChecks`, `noImplicitAny`, and more. Forces you to handle every `null` and `undefined` explicitly — prevents entire classes of runtime crashes.

### Key Backend Dependencies

| Package | What it does |
|---|---|
| `express` | HTTP server framework |
| `prisma` + `@prisma/client` | Type-safe ORM — generates a typed client from your schema |
| `ioredis` | Redis client for caching + BullMQ |
| `bullmq` | Job queue for async CSV export |
| `bcryptjs` | Password hashing with cost factor |
| `jsonwebtoken` | JWT sign/verify for auth |
| `zod` | Runtime schema validation for env vars AND request bodies |
| `express-rate-limit` | Protect auth routes from brute force |
| `helmet` | Sets security HTTP headers (CSP, HSTS, X-Frame) |
| `morgan` | HTTP request logging |
| `csv-writer` | Generates CSV files in the export worker |

### Key DevDependencies

| Package | What it does |
|---|---|
| `ts-node-dev` | Hot reload for TypeScript in dev (like nodemon for TS) |
| `jest` + `ts-jest` + `supertest` | Integration test runner |
| `typescript` | TypeScript compiler |

---

## 🐳 3. Docker Compose (`docker-compose.yml`)

We define **3 services** that work together:

```yaml
services:
  postgres:   # PostgreSQL 16 (Alpine for small image size)
  redis:      # Redis 7 (Alpine)
  backend:    # Our Node.js app — depends on both above
```

### Key Design Decisions in Docker Compose

**Health Checks:**
```yaml
healthcheck:
  test: ["CMD-SHELL", "pg_isready -U ${POSTGRES_USER}"]
```
The backend uses `depends_on: condition: service_healthy` — it will NOT start until Postgres and Redis pass their health checks. This prevents connection errors on startup.

**Volume Mounting for Hot Reload:**
```yaml
volumes:
  - ./backend/src:/app/src        # source code synced into container
  - ./backend/exports:/app/exports  # CSV files accessible on host
```

**Environment Variables from `.env`:**
- No hardcoded secrets in the compose file
- All credentials come from `.env` at runtime
- This follows the **12-Factor App** principle: config lives in the environment, not in code

> **Interview Tip:** "I used Docker Compose so any developer can run `docker compose up` and get a fully working Postgres + Redis + backend in one command, without installing anything locally."

---

## 🔐 4. Environment Variables (`.env.example`)

| Variable | Why it exists |
|---|---|
| `DATABASE_URL` | Prisma needs a full PostgreSQL connection string |
| `TEST_DATABASE_URL` | Separate DB for tests — prevents test data polluting dev DB |
| `REDIS_URL` | IORedis + BullMQ connection |
| `JWT_ACCESS_SECRET` | Signs short-lived (15m) access tokens |
| `JWT_REFRESH_SECRET` | Signs long-lived (7d) refresh tokens — **different secret!** |
| `FRONTEND_URL` | Used in CORS whitelist — only this origin can call the API |
| `EXPORTS_DIR` | Where the CSV worker writes files — configurable per environment |

> **Why two JWT secrets?** If an attacker steals the access secret, they cannot forge refresh tokens (and vice versa). Defense in depth.

> **Why `.env.example` not `.env`?** `.env` is gitignored — secrets never get committed. `.env.example` is committed and acts as documentation for every new developer joining the project.

---

## 🐋 5. `Dockerfile.dev` — Hot Reload Container

```dockerfile
FROM node:20-alpine        # Small, secure base image (~5MB vs ~900MB full Debian)
WORKDIR /app
COPY package*.json ./
RUN npm install            # Layer cached — only reinstalls when package.json changes
COPY . .
RUN npx prisma generate    # Generate the type-safe Prisma client at build time
EXPOSE 4000
CMD ["npm", "run", "dev"]  # ts-node-dev: restarts on .ts file change
```

> **Why Alpine?** Alpine Linux images are ~5MB vs ~900MB for full Debian. Smaller attack surface, faster pull times in CI/CD.

> **Why `prisma generate` at build time?** The Prisma client is generated code based on your schema. It must exist before `import { prisma }` works in any file.

---

## ⚛️ 6. Frontend Setup (Vite + React + TypeScript)

### Why Vite over Create React App?
- **10-100x faster** dev server startup (uses native ES modules — no bundling in dev)
- Hot Module Replacement (HMR) is near-instant
- Built-in TypeScript support

### `vite.config.ts` Key Features
```typescript
proxy: { '/api': { target: 'http://localhost:4000' } }
```
Frontend at `localhost:5173` calls `/api/...` → Vite proxies to backend at `localhost:4000`. **No CORS errors in development.**

### Key Frontend Dependencies

| Package | What it does |
|---|---|
| `@tanstack/react-query` | Server state management: fetching, caching, invalidation |
| `zustand` | Lightweight global client state (auth user + token) |
| `axios` | HTTP client with interceptor support |
| `@dnd-kit/core` + `sortable` | Accessible drag-and-drop for the Kanban board |
| `react-router-dom` | Client-side routing + protected routes |
| `react-hot-toast` | Toast notifications for success/error feedback |

---

## 🎨 7. TailwindCSS Design Tokens (`tailwind.config.js`)

### Why TailwindCSS?
- Utility-first: no inventing CSS class names, no context switching between files
- Design tokens defined once → used everywhere
- PurgeCSS built-in: final bundle only includes classes actually used (small file size)

### Custom Color Tokens

```javascript
colors: {
  brand: { DEFAULT: '#6366f1', hover: '#4f46e5' }, // Indigo — primary CTA color
  priority: {
    low: '#22c55e',     // Green
    medium: '#f59e0b',  // Amber
    high: '#ef4444',    // Red
  },
  status: {
    todo: '#94a3b8',         // Slate gray
    in_progress: '#3b82f6',  // Blue
    done: '#22c55e',         // Green
  },
}
```

> **Why define these as tokens?** Every badge, button, and kanban column uses these tokens. If you change "brand" from indigo to violet, you change ONE line — every component updates automatically.

### Global Component Classes (`src/index.css`)
We defined reusable CSS classes using `@layer components`:
- `.btn-primary`, `.btn-secondary`, `.btn-danger`
- `.card`, `.card-hover`
- `.input`, `.label`
- `.badge-priority-low/medium/high`
- `.badge-status-todo/in_progress/done`

---

## 🧪 8. `.gitignore` — What We Excluded

| Pattern | Why |
|---|---|
| `node_modules/` | Never commit — 400MB+, installed fresh via `npm install` |
| `dist/` | Build output — regenerated each deploy |
| `.env` | Secrets — never commit credentials to version control |
| `backend/exports/*.csv` | Runtime-generated files — not source code |
| `*.tsbuildinfo` | TypeScript incremental build cache |

---

## 💬 Expected Interview Questions & Answers

**Q: Why did you use Docker Compose instead of running Postgres locally?**
> "Reproducibility. Every developer, CI server, and staging environment gets identical Postgres + Redis versions. No 'works on my machine' problems. The health checks ensure the app doesn't start before the DB is ready."

**Q: What is `ts-node-dev` and why use it?**
> "It's a TypeScript-aware file watcher that restarts the Node server on any `.ts` file change, without a separate compile step. It's like `nodemon` but for TypeScript. In production we compile with `tsc` and run with plain `node`."

**Q: Why a separate `TEST_DATABASE_URL`?**
> "Our test suite truncates all tables before each test for isolation. If we ran that against the dev database, you'd lose your local data every time you ran tests. A separate `taskmanager_test` database keeps test runs completely safe."

**Q: What is the `exports/` folder for?**
> "It's where BullMQ workers write CSV files asynchronously. When a user requests a task export, the API immediately returns an export ID (HTTP 202 Accepted). The worker picks up the job in the background, writes the CSV to `exports/{id}.csv`, and marks status 'completed'. The user polls for status and downloads when ready."

**Q: Why TypeScript with strict mode?**
> "TypeScript catches type errors at compile time before code ships. Strict mode adds `strictNullChecks` — every potential `null` or `undefined` must be handled explicitly. In a system with Auth, RBAC, and async queues, this prevents an entire class of runtime bugs that are very hard to diagnose in production."

**Q: What is the Vite proxy and why do you need it?**
> "In development the frontend runs on port 5173 and the backend on port 4000 — different origins, which the browser blocks as CORS violations. The Vite dev server proxies all `/api/*` requests to `localhost:4000`, making them appear same-origin to the browser. In production, Nginx does this same job."

**Q: Why have a `src/types/api.ts` single file for all API types?**
> "When a backend developer changes an API response shape, TypeScript immediately breaks every frontend file that uses the old type — you see exactly what needs updating. If types were scattered across 20 component files, the impact of a backend change would be invisible until runtime."

---

## 📝 One-Line Summary for the Interview

> *"Phase 1 is pure infrastructure — no business logic. The goal is that any developer clones the repo, runs `npm install` in both folders and `docker compose up`, and has a fully working local development environment with Postgres, Redis, and hot-reloading TypeScript in under 5 minutes."*
