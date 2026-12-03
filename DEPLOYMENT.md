# Deploying Tola

Tola is a Next.js 16 app (App Router) with Prisma. Build and run:

```bash
npm install          # runs "postinstall": prisma generate
npm run build        # next build (also type-checks)
npm run start        # next start
```

`npm run start` serves the production build on http://localhost:3000.

## Database

`prisma/schema.prisma` currently uses SQLite for local development:

```prisma
datasource db {
  provider = "sqlite"
  url      = env("DATABASE_URL")
}
```

**For Vercel deployment, change the provider to `postgresql` and update `DATABASE_URL`.**

A serverless host has no writable disk, so a `file:` database will not work there:

1. Provision a Postgres database and set `DATABASE_URL` to its connection string.
2. Change the datasource block to:
   ```prisma
   datasource db {
     provider = "postgresql"
     url      = env("DATABASE_URL")
   }
   ```
3. Run `npx prisma generate`, then `npx prisma migrate deploy` to apply the
   checked-in baseline in `prisma/migrations/` to that database.
4. Seed the demo story once with `npm run seed` (or `POST /api/seed`), or create
   the jeweller pin in `/api/auth/login` flow as the app expects.

### Schema changes and seeding

The schema has a checked-in baseline in `prisma/migrations/`, so a fresh clone
never needs `db push`:

| Command | What it does |
| --- | --- |
| `npm run seed` | Seed the demo on an **empty** database. Refuses a populated one. |
| `npm run seed -- --force` | Wipe the demo rows and seed again. |
| `npm run db:migrate` | Create + apply a migration after editing `schema.prisma`. |
| `npm run db:push` | Sync the schema without a migration file (dev only, no data-loss flag). |
| `npm run db:reset` | Drop the database and replay every migration. |

`prisma/seed.js` is plain CommonJS and talks to Prisma directly, so it runs with
`node prisma/seed.js` — no `tsx`/`ts-node` download required. It duplicates
`reseed()` from `src/lib/tola.ts` (two jewellers, three karigars, slips
#211–#215, the paid UPI settlements, the hash-linked ledger entries and the
wastage benchmarks) and scrypt-hashes the demo PINs exactly like `hashPin()`.

## Database Backup and Restore

The local database is one SQLite file, `db/custom.db` (the path in
`DATABASE_URL`). A backup is a file copy taken while the app is stopped.

### Backup

```bash
# stop `npm run dev` / `npm start` first, so no WAL file is mid-write
cp db/custom.db "db/custom.db.backup-$(date +%F)"
```

If the server is still running, copy the sidecar files too — `custom.db-wal` and
`custom.db-shm` hold committed pages that have not been checkpointed yet:

```bash
cp db/custom.db db/custom.db-wal db/custom.db-shm /path/to/backup/
```

Keep the copy outside the repo (or in an ignored folder): `db/*.db` is not
versioned, and a database file should never be committed.

### Restore

```bash
# stop the app first
cp /path/to/backup/custom.db db/custom.db
# drop stale sidecars so SQLite does not replay an old transaction
rm -f db/custom.db-wal db/custom.db-shm db/custom.db-journal
```

Then check it worked without a database browser:

```bash
node prisma/seed.js
```

A restored database prints `ERROR: Database is not empty. Use --force to
overwrite.` and exits 1 — that is the success signal. If it instead seeds the
demo, the copy was empty or missing and the restore did not take. If
`prisma/schema.prisma` changed since the backup, replay migrations with
`npm run db:reset` after restoring, or apply the missing ones with
`npx prisma migrate deploy`.

## Environment variables

Set these in the hosting dashboard (see `.env.example`):

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | Prisma connection string |
| `AUTH_SECRET` | yes in production | Signs the session cookie in `src/lib/auth.ts`. Without it a dev fallback is used, which is unsafe on the public internet. |
| `NEXT_PUBLIC_DEMO` | recommended | `"1"` shows demo affordances (demo login hint, ledger tamper button). Use `"0"` for a real deployment. |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | no | WhatsApp Cloud API; falls back to `DEMO_SMS` logging. |
| `OPENAI_API_KEY` | no | Enables the Scribe voice/photo routes. |

`.env` is git-ignored and must never be committed. `.env.example` holds placeholders only.

## Public pages

These need no login and are safe to share:

- `/status/[token]` — customer progress view (whitelisted fields only)
- `/passport/[token]` — karigar passport (no phone numbers, jeweller names or rupee amounts)
- `/refiner/[token]` — refiner logged-recovery entry
- `/statement/[slipId]`, `/statement/karigar/[karigarId]` — printable statements
