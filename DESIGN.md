# DESIGN.md — System Design & Key Decisions

> **Project:** TaskFlow — Project & Task Management System
> Aptech Solutions Full-Stack Developer Assessment
> Author: Ritesh Patidar

---

## What This File Is

This document explains **why** we made the technical decisions we did — not just what we built. Each section answers a question an architect or senior engineer would ask when reviewing this codebase.

---

## 1. Caching Strategy

**Choice:** Cache-aside (lazy population) with Redis.

**How it works:**
```
READ request comes in
  → Check Redis for key
  → HIT: return cached data immediately (no DB hit)
  → MISS: query PostgreSQL → store result in Redis with TTL → return data

WRITE/DELETE (mutation) happens
  → Update PostgreSQL first
  → Delete the related Redis key(s)
  → Next read repopulates the cache fresh
```

**TTL values chosen deliberately:**
- Project list: **5 minutes** — lists don't change on every request
- Project detail: **2 minutes** — details change more frequently (task updates happen inside a project)

**Why TTL at all if we do explicit invalidation?**
TTL is a safety net. If a server crashes mid-mutation (after the DB write but before the cache delete), the stale data self-corrects within the TTL window. Explicit invalidation handles the happy path; TTL handles the crash path.

**What we chose NOT to do:**
- Write-through cache: too complex, risk of DB-cache divergence
- Read-through cache: harder to test and debug
- Caching task lists: task data changes very frequently (drag-and-drop), caching it would cause stale Kanban boards

**Known weakness:** Multiple backend instances all invalidate the same Redis keys — uncoordinated stampedes are possible.
**Production mitigation:** Probabilistic early expiration or a Redis lock (`SET NX PX`) before repopulation.

---

## 2. Async Job Queue — CSV Export

**Choice:** BullMQ backed by Redis.

**Why async, not synchronous?**
Generating a CSV for a project with thousands of tasks could take several seconds. A synchronous export would block the HTTP request, tie up the Node.js event loop, and time out for large projects. With BullMQ, the endpoint returns a `202 Accepted` with an export ID immediately — the work happens in a background worker.

**Flow:**
```
POST /api/projects/:id/export
  → Create Export record in DB (status: pending)
  → Add job to BullMQ queue
  → Return { exportId } immediately (202)
  ← Client polls GET /api/exports/:exportId every 3 seconds
  Worker picks up job:
  → Mark Export as 'processing'
  → Fetch project + all tasks + assignee names from DB
  → Write CSV file to ./exports/{exportId}.csv
  → Mark Export as 'completed' with filePath + completedAt
```

**Retry strategy:** `attempts: 3`, `backoff: exponential` (5s → 10s → 20s)
The exponential backoff avoids thundering-herd on a flaky database. If the DB recovers in 8 seconds, the second retry (at 10s) succeeds cleanly.

**Idempotency:** The worker is idempotent — if it fails at step 3, the retry re-fetches project data from scratch. No partial state to clean up.

**What we chose NOT to do:**
- In-memory job queue (Bull without Redis): data lost on server restart
- Direct S3 upload in the worker: out of scope, but the `filePath` column is already nullable/extendable

---

## 3. Authentication & Authorization Architecture

**Tokens:** Two-token JWT system (access + refresh).

| | Access Token | Refresh Token |
|---|---|---|
| Lifetime | 15 minutes | 7 days |
| Stored in | React memory (never localStorage) | PostgreSQL `refresh_tokens` table |
| Signed with | `JWT_ACCESS_SECRET` | `JWT_REFRESH_SECRET` (different!) |
| Purpose | Authenticate every API request | Obtain a new access token |
| Revocable? | No (short lifetime is the mitigation) | Yes — delete the DB row |

**Why two different JWT secrets?**
If both tokens shared one secret, a compromised access secret would let an attacker forge refresh tokens — permanent access. Separate secrets limit the blast radius.

**Why store refresh tokens in PostgreSQL, not Redis?**
Redis is faster, but if Redis is flushed (server restart, OOM eviction), all refresh tokens disappear — users get logged out unexpectedly. PostgreSQL provides durable storage with explicit `expires_at` validation. The DB-based approach also enables token rotation auditing.

A hybrid approach (Redis bloom filter for fast negative lookup + DB for positive verification) would be the production upgrade — but that's over-engineering for this scope.

**RBAC — why middleware, not controllers?**
```typescript
// ✅ Right: enforced at route definition — can't be skipped
router.delete('/:id', authenticate, requireProjectAccess(true), controller.delete);

// ❌ Wrong: access check inside controller — easy to forget
controller.delete = async (req, res) => {
  if (!req.user.isOwner) ...  // a new dev might add a route and forget this
};
```
Centralizing in middleware means:
- No controller can accidentally skip the check
- `req.membership` is pre-populated — no repeated DB queries
- New routes automatically opt-in by including the middleware

**Why 403 and not 404 for non-members?**
If non-members got 404, an attacker could enumerate project UUIDs: "404 = doesn't exist, 403 = exists but I'm not a member". Always returning 403 reveals nothing.

---

## 4. Frontend State Architecture

**Two types of state, two tools:**

| State Type | Tool | Why |
|---|---|---|
| Server state (projects, tasks, exports) | TanStack Query | Handles fetching, caching, background sync, invalidation |
| Client state (auth user, tokens) | Zustand | Tiny, no boilerplate, only re-renders subscribers |

**Why not Redux?**
Redux would be over-engineering here. We have two slices of client state (user + token) and the rest is server state. TanStack Query handles server state better than Redux ever could — it knows about staleTime, background refetching, and optimistic updates natively.

**Optimistic updates on the Kanban board:**
Drag-and-drop must feel instant. We can't wait for the server round-trip.

```typescript
onMutate: async ({ id, status }) => {
  await qc.cancelQueries({ queryKey: ['tasks', projectId] });
  const previous = qc.getQueryData(['tasks', projectId]);
  // Update UI immediately
  qc.setQueryData(['tasks', projectId], (old) => ({
    ...old,
    data: old.data.map(t => t.id === id ? { ...t, status } : t),
  }));
  return { previous }; // save snapshot for rollback
},
onError: (_err, _vars, context) => {
  qc.setQueryData(['tasks', projectId], context?.previous); // rollback
  toast.error('Failed to update task');
},
onSettled: () => qc.invalidateQueries({ queryKey: ['tasks', projectId] }), // reconcile
```
If the server rejects the move, we rollback to the snapshot and show a toast. The server is always authoritative.

---

## 5. Token Security — Why Not localStorage?

Access tokens are stored in **React memory only** (`tokenStore.ts` — a plain module-level variable). On page refresh, the token is gone and the app silently re-fetches using the refresh token.

**localStorage is vulnerable to XSS.** Any injected script can read `localStorage.getItem('accessToken')`. Memory storage is only accessible to the JavaScript running in our own bundle.

The refresh token ideally lives in an `httpOnly` cookie (not readable by JS at all). For this project scope, it's sent in the request body.

---

## 6. API Response Envelope — Why a Consistent Shape?

Every endpoint returns one of:
```typescript
{ success: true,  data: T }                      // single item
{ success: true,  data: T[], pagination: {...} }  // list
{ success: false, error: { code, message } }      // error
```

**Why?**
- Frontend code does `if (response.data.success)` everywhere — one check, predictable
- Error codes (`VALIDATION_ERROR`, `CONFLICT`, `FORBIDDEN`) are machine-readable — the frontend can show different UIs per code
- New developers immediately understand the contract from one example response

---

## 7. TypeScript `strict: true` — Why Bother?

With strict mode off, this compiles fine:
```typescript
const user = await prisma.user.findFirst();
console.log(user.email); // 💥 user could be null — runtime crash
```

With strict mode on:
```typescript
const user = await prisma.user.findFirst();
console.log(user?.email); // forced to handle null — compiler error otherwise
```

Every `null` and `undefined` in the codebase is explicitly handled. This prevents an entire class of "Cannot read properties of null" crashes that are very hard to diagnose in production logs.

**Zod at the boundary:**
TypeScript only validates at compile time. HTTP request bodies arrive at runtime as raw `unknown`. Zod validates them at the boundary — after Zod, the rest of the app works with typed, safe data.

---

## 8. Database Design — Key Index Decisions

Indexes not created by Prisma automatically that we need:

```sql
-- These should be added in a migration for production scale:
CREATE INDEX idx_project_members_user_id ON project_members(user_id);
CREATE INDEX idx_tasks_project_id ON tasks(project_id);
CREATE INDEX idx_tasks_assigned_to ON tasks(assigned_to);
CREATE INDEX idx_tasks_project_status ON tasks(project_id, status);
```

**Why these specifically?**
- `project_members(user_id)` — every "get my projects" query filters by userId
- `tasks(project_id)` — every Kanban board load filters tasks by project
- `tasks(project_id, status)` — Kanban columns group by status within a project (composite index covers both)

Without these, PostgreSQL does a full table scan for every project load — fine at 100 rows, catastrophic at 100,000.

---

## 9. What I Would Do Differently at Scale (10k concurrent users)

**Bottleneck 1: PostgreSQL connection pool**
Prisma's default pool is ~10 connections. At 10k concurrent requests, this exhausts immediately.
Fix: PgBouncer in transaction-pooling mode in front of PostgreSQL.

**Bottleneck 2: Single-node Redis**
Redis is single-threaded. At high write throughput (many task updates), the cache and BullMQ queue compete for write capacity.
Fix: Redis Cluster with separate instances for cache vs queue.

**Bottleneck 3: CSV files on local disk**
`./exports/*.csv` works on one server. With horizontal scaling, a request to download the file might hit a different server.
Fix: Move CSV storage to S3 (or equivalent). The `filePath` column becomes an S3 URL.

**What stays the same:**
The architecture itself — async exports, cache-aside, JWT two-token — scales well. The bottlenecks are infrastructure, not design.

---

*Last updated: Phase 2 complete*
*Next: Phase 3 — API Layer (auth routes, project CRUD, task CRUD)*
