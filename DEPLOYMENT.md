# Deploying Tola

Tola is a Next.js 16 app (App Router) with Prisma and a hash-linked ledger. It
ships with two Prisma schemas:

| File | Provider | Used for |
| --- | --- | --- |
| `prisma/schema.prisma` | SQLite | Local development, tests, the demo laptop |
| `prisma/schema.postgres.prisma` | PostgreSQL | Vercel / Neon deployments |

The Postgres schema is **generated** from the SQLite one — never edit it by hand:

```bash
npm run db:schema:pg        # regenerate prisma/schema.postgres.prisma
npm run db:schema:pg:check  # fail if the committed mirror is stale (CI)
```

`tests/schema-parity.test.ts` fails if the two files differ in anything except
the `datasource` block, so models, fields and types cannot drift.

## Local dev (SQLite)

```bash
npm install        # postinstall runs prisma generate (SQLite client)
npm run db:migrate # create + apply migrations against DATABASE_URL
npm run seed       # demo workshop: 2 jewellers, 3 karigars, slips #211–#223
npm run dev        # http://localhost:3000
```

Demo PINs: jeweller `1234`, Ravi `1111`, Salma `2222`, Meena `3333`.
The app opens on **Mumbai Gold Palace**: three karigars and nine slips in
different states, all dated relative to today.

`scripts/smoke.mjs` **writes test slips** into the database it points at. It
refuses the local demo URL unless `SMOKE_ALLOW_LOCAL=1` is set. After a local
smoke run, restore the story with `npm run demo:reset`.

`DATABASE_URL` defaults to `file:./db/custom.db` in `.env` (copy `.env.example`).
`db/custom.db` is git-ignored; the database is never committed.

| Command | What it does |
| --- | --- |
| `npm run seed` | Seed an **empty** database. Refuses a populated one. |
| `npm run seed -- --force` | Wipe the demo rows and seed again. |
| `npm run demo:reset` | Same as `seed -- --force`: restore the demo story. |
| `npm run smoke:local` | Run the smoke test against localhost, then call `demo:reset`. |
| `npm run db:migrate` | Create + apply a migration after editing `schema.prisma`. |
| `npm run db:push` | Sync the schema without a migration file (dev only). |
| `npm run db:reset` | Drop the database and replay every migration. |
| `npm test` | 401 Vitest tests across 28 files, against throwaway SQLite files. |

## Vercel + Neon Postgres

Serverless hosts have no writable disk, so the app runs on Postgres there.

### 1. Create the database

1. Create a free project at <https://neon.tech>.
2. Copy **both** connection strings from the dashboard:
   - the **pooled** string (host contains `-pooler`) — what the app uses;
   - the **direct** string — what schema pushes and seeds use, because the
     pooler does not support every DDL statement.

### 2. Environment variables

Set these in **Vercel → Project → Settings → Environment Variables**
(Production and Preview), and mirror them in `.env.example` placeholders only.

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Neon **pooled** connection string (`postgresql://…?sslmode=require`). |
| `DIRECT_URL` | recommended | Neon **direct** connection string. Stored for `prisma db push` / `migrate` and for future `directUrl` support; the current `datasource` blocks only read `DATABASE_URL`, so the app ignores it. |
| `AUTH_SECRET` | yes | Signs the session cookie (`src/lib/auth.ts`). Without it a dev fallback is used — unsafe on the public internet. |
| `CRON_SECRET` | yes | Vercel sends `Authorization: Bearer <CRON_SECRET>` to the daily Watcher cron. GET `/api/agents/watcher/run` returns 401 without it. |
| `NEXT_PUBLIC_DEMO` | recommended | `"1"` shows the demo OTP on the card (no SMS is sent). **Use `"0"` for a public deployment.** |
| `DEMO_RESET_ENABLED` | optional | The second key to the destructive routes (`/api/seed`, `/api/seed/scale`, `/api/ledger/demo-tamper`) and the dashboard RESET button. They also need `NEXT_PUBLIC_DEMO=1`, a jeweller session and a body of `{ "confirm": "RESET" }`, and are limited to three per shop per hour (`src/lib/demo-gate.ts`). **Leave unset for a public deployment.** |
| `DEMO_RATE_LIMIT_BYPASS` | optional | `"1"` skips the per-IP login rate limit (`src/lib/rate-limit.ts`) so repeated smoke runs and live demos cannot lock themselves out. The per-account lockout in `src/lib/auth.ts` still applies. The bypass is ignored unless `NEXT_PUBLIC_DEMO="1"` and `NODE_ENV` is not `production`. **Set to `0` on Vercel/production.** |
| `LYZR_API_KEY` | optional | Enables the Lyzr-hosted agents. Unset ⇒ OpenAI seam, then the rule. Shared by all four agents. |
| `LYZR_AGENT_ID` | optional | Lyzr agent id for **Fair-Wastage** (`GET /api/agents/fairwastage`). |
| `LYZR_AGENT_ID_SCRIBE` | optional | Lyzr agent id for **Scribe** (`POST /api/agents/scribe`). Unset ⇒ OpenAI, then the regex parser. |
| `LYZR_AGENT_ID_WATCHER` | optional | Lyzr agent id for the **on-demand Watcher** (`GET /api/agents/watcher`). The cron run is unaffected and stays OpenAI → rule. |
| `LYZR_AGENT_ID_SETTLER` | optional | Lyzr agent id for **Settler** (`POST /api/agents/settler`). Unset ⇒ OpenAI, then the template summary. |
| `AI_DAILY_CAP` | optional | Daily ceiling on paid model calls, default `200`. Counts today's `lyzr`/`openai` `AgentRun` rows; above it every agent keeps its deterministic answer and makes no call. A second guard: a 24-hour per-process answer cache keyed by shop + prompt. |
| `OPENAI_API_KEY` | optional | Wording for Scribe/Watcher/Settler, and Fair-Wastage's second seam. Never exposed to the browser. |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | optional | WhatsApp Cloud API; without them notifications are written to `DEMO_SMS`. |

`.env` is git-ignored. Never commit real values, and never paste them into a
terminal that records history.

### 3. Build command

In **Vercel → Settings → Build & Development Settings**, set the build command to:

```bash
npm run build:pg
```

That regenerates the Postgres schema mirror, generates a Postgres-flavoured
Prisma client, and runs `next build`. (Vercel installs with `npm install`,
whose `postinstall` generates the SQLite client — `build:pg` replaces it before
the build, so the deployed app speaks Postgres.) For a single host that has a
disk, `npm run build` is the SQLite build and needs no Postgres at all.

### 4. Prepare the database once

From a machine with the Neon strings (a laptop is fine — nothing is written to
the local SQLite file):

```bash
# 1. Postgres client + schema (db push is fine for the first deploy;
#    switch to `npm run db:migrate:pg` once you check in PG migrations)
DATABASE_URL="<neon-direct>" npm run db:generate:pg
DATABASE_URL="<neon-direct>" npx prisma db push --schema prisma/schema.postgres.prisma

# 2. Seed the demo story exactly once (refuses a populated database)
DATABASE_URL="<neon-direct>" node prisma/seed.js --force
```

The seed talks to the **generated client**, so `db:generate:pg` must run first.
After seeding, regenerate the SQLite client before local work again:

```bash
npx prisma generate    # back to SQLite for dev/tests
```

### Platform limits (Vercel Hobby + Neon free)

> **Warning.** On Vercel Hobby, cron runs max once per day. Free Neon DB pauses
> after 5 min inactivity — the first request may take ~5s.

### 5. Post-deploy smoke

Deploy from the Vercel dashboard (or `vercel --prod`), then:

```bash
SMOKE_BASE_URL="https://your-app.vercel.app" node scripts/smoke.mjs
```

The script prints a warning first: it **creates test slips** in the target
database. It refuses `http://localhost:3000` and `http://127.0.0.1:3000`
unless you set `SMOKE_ALLOW_LOCAL=1` (or run `npm run smoke:local`), so a demo
database cannot fill up with smoke rows by accident. Run
`npm run demo:reset` after a local run.

`scripts/smoke.mjs` does two things:

1. five anonymous probes — each must answer 401 or 403;
2. the full two-session lifecycle — jeweller login, karigar login, issue a slip,
   OTP confirm, record the return, OTP approve as each side, `GET
   /api/ledger/verify` and a signed statement.

It prints `✅ SMOKE PASSED` and exits 0, or lists the failing step and exits 1.
It needs a **demo-mode** server (`NEXT_PUBLIC_DEMO=1`) with the `DEMO_SMS`
channel, because the OTP code is read from the demo notification log.

`vercel.json` schedules the Watcher once a day at 06:00 UTC
(`0 6 * * *`) via `GET /api/agents/watcher/run`. Vercel signs that call with
`CRON_SECRET`; without `CRON_SECRET` set every cron call gets 401.

## Railway / Fly fallback (SQLite on a volume)

If Postgres is unavailable, run the same build on a host with a persistent disk.
SQLite is a single-writer database: run **one** instance, never a autoscaled
fleet.

```bash
# build
npm install && npm run build
# start
DATABASE_URL="file:/data/tola.db" npm run start
```

- Attach a volume and mount it at `/data`; `DATABASE_URL` must point inside it.
- First boot only: `DATABASE_URL="file:/data/tola.db" npx prisma db push` then
  `DATABASE_URL="file:/data/tola.db" node prisma/seed.js`.
- Railway: set `DATABASE_URL` as a service variable and mount the volume at the
  same path. Fly: `fly volumes create tola_data --size 1` and mount it in
  `fly.toml` at `/data`.
- The app enables WAL and a 10 s busy timeout on its Prisma client
  (`src/lib/db.ts`), which keeps concurrent writes from failing with
  `SQLITE_BUSY`, but it does not make SQLite suitable for multiple instances.
- Cron: use the platform scheduler (`railway cron` / Fly Machines) to call
  `GET /api/agents/watcher/run` with the bearer secret, since `vercel.json`
  only applies to Vercel.

## Backup and restore

### SQLite (`db/custom.db`)

A backup is a file copy taken while the app is stopped.

```bash
# stop `npm run dev` / `npm start` first
cp db/custom.db "db/custom.db.backup-$(date +%F)"
```

If the server is still running, copy the sidecars too — `custom.db-wal` and
`custom.db-shm` hold committed pages that have not been checkpointed:

```bash
cp db/custom.db db/custom.db-wal db/custom.db-shm /path/to/backup/
```

Keep the copy outside the repo (`db/*.db` is not versioned).

Restore:

```bash
# 1. stop the app
# 2. replace the file
cp /path/to/backup/custom.db db/custom.db
# 3. drop stale sidecars so SQLite does not replay an old transaction
rm -f db/custom.db-wal db/custom.db-shm db/custom.db-journal
```

Check the copy without a database browser:

```bash
node prisma/seed.js
```

A restored database prints `ERROR: Database is not empty. Use --force to
overwrite.` and exits 1 — that is the success signal. If it seeds the demo
instead, the copy was empty or missing and the restore did not take. If the
schema changed since the backup, apply migrations with
`npx prisma migrate deploy`, or replay them with `npm run db:reset`.

### Postgres (Neon)

Use Neon's point-in-time restore / branch feature, or:

```bash
pg_dump "$DIRECT_URL" --no-owner --format=custom > tola-$(date +%F).dump
pg_restore --clean --no-owner --dbname "$DIRECT_URL" tola-2026-01-01.dump
```

The ledger is append-only by convention, not by database constraint: a restore
rolls back appended entries, so tell both parties after one.

## After the hackathon: rotate every key

Anything typed into a demo laptop or a shared dashboard should be considered
burned. Rotate, in this order, and redeploy after each change:

1. **`LYZR_API_KEY`** — revoke it in the Lyzr dashboard, create a new one, update
   the Vercel env var. If it was never set, nothing to do.
2. **`AUTH_SECRET`** — generate a new value
   (`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`).
   Every existing session cookie becomes invalid, which is the point.
3. **`CRON_SECRET`** — generate a new value, update Vercel; the daily Watcher
   cron picks it up on the next run. Until then it gets 401s (safe, not silent
   data loss).
4. Also rotate `WHATSAPP_TOKEN` and `OPENAI_API_KEY` if either was ever set, and
   the Neon database password (Neon → Roles → reset password).

Then verify: `SMOKE_BASE_URL=https://your-app.vercel.app node scripts/smoke.mjs`,
and confirm `/api/health` returns `{ "ok": true, "db": "up" }`.

## Public pages

These need no login and are safe to share:

- `/status/[token]` — customer progress view (whitelisted fields only)
- `/passport/[token]` — karigar passport (no phone numbers, jeweller names or rupee amounts)
- `/refiner/[token]` — refiner logged-recovery entry
- `/statement/[slipId]`, `/statement/karigar/[karigarId]` — printable statements
- `/api/health` — liveness probe (`{ ok, db, time }`, 503 when the DB is down)
