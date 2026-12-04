# Slide Traceability — Tola (Slides 2–12)

This document maps every claim in the pitch deck to what actually exists in this repository, and
says plainly where the prototype differs from the production design. Slide titles are the deck's
narrative sections as reflected in `src/components/tola/landing.tsx`; if the deck wording changes,
only this table needs updating.

**Status legend**

| Status | Meaning |
| --- | --- |
| `[Built]` | Real code path in this repo, exercised by the app and/or tests. |
| `[Demo Adapter]` | Simulated, rule-based or seeded stand-in, visibly labelled DEMO in the UI. Not the production integration. |
| `[Roadmap]` | Not built. Described as future work only. |

## Slides 2–12

| Slide # | Promise / Feature | Implementation File(s) / Route | Status | Honesty Note |
| --- | --- | --- | --- | --- |
| 2 | Gold leaves the counter on trust: no shared record of weight, wastage or returns | `src/components/tola/landing.tsx` (Problem), `prisma/schema.prisma` (`Slip`, `LedgerEntry`), `src/lib/tola.ts` (`computeWastage`) | `[Built]` | This is problem framing, not a measured survey. The only hard numbers are the trade/ITAT sources on Slide 12. |
| 3 | Four parties in the picture: jeweller, karigar, customer, family/refiner | `landing.tsx` (Personas), `Karigar`, `Slip.customerName` / `Slip.publicToken`, `src/app/status/[token]/page.tsx` | `[Built]` | The customer status link is real and tokenised. "Family" is narrative only; there is no separate family role or login. |
| 4 | Today versus Tola: books against memory, versus one shared signed record | `landing.tsx` (TodayVsTola), dashboard tabs, append-only ledger | `[Built]` | Competitor price ranges (Rs 6,000–60,000) are listed prices from the Slide 12 sources, not quotes obtained for this project. |
| 5 | One slip, signed by both sides at every step | `/api/slips/[id]/confirm`, `/approve`, `/return`, `/wastage-proposal`, `/api/otp/request`, `/api/payments/[id]/pay`, `/api/payments/[id]/confirm`; `dashboard.tsx`, `slips.tsx`, `karigar-view.tsx` | `[Built]` | Every tap writes a hash-linked ledger entry with actor and timestamp. OTP challenges are real; the SMS carrying the code is a demo message log. Signatures are **online-only** — offline, the approve/confirm/pay buttons are disabled ("Internet required for signatures") and are never queued. |
| 6 | Four AI agents: Scribe, Watcher, Fair-wastage, Settler | `/api/agents/scribe`, `/api/agents/watcher`, `/api/agents/watcher/run`, `/api/agents/fairwastage`, `/api/agents/settler`; prompts and guardrails in `src/lib/agents.ts`; Lyzr and OpenAI seams in `src/lib/llm.ts` | `[Built]` | Each agent has a deterministic path (parsers, date rules, statistical bands, money math). All four agents try their own **Lyzr**-hosted agent first when `LYZR_API_KEY` and that agent's id are set — `LYZR_AGENT_ID` (Fair-Wastage), `LYZR_AGENT_ID_SCRIBE`, `LYZR_AGENT_ID_WATCHER`, `LYZR_AGENT_ID_SETTLER` — then the OpenAI seam, then the rule; the reply carries `source: lyzr \| llm \| rule` and the wording passes an accusatory-word guardrail. Each answer is validated against that agent's schema and re-checked by the accusatory guardrail. The Watcher's on-demand route asks Lyzr; its cron (`/api/agents/watcher/run`) still drafts with OpenAI then the rule. No keys means no network call at all. |
| 7 | Append-only, hash-linked ledger; tampering shows; both parties confirm with OTP | `src/lib/tola.ts` (`appendLedger`, `hashChain`, `verifyLedgerChain`), `LedgerEntry`, `/api/ledger/verify`, `/api/ledger/demo-tamper`, `/audit/export`, `tests/ledger-chain.test.ts` | `[Built]` | The chain detects edits, deletions and reordering (tests cover tamper, delete, reorder, actor change). It is tamper-evident, not tamper-proof: whoever owns the database can rewrite the whole chain — which is exactly what the demo "repair" button does. Tamper/repair exist as **API routes** (demo mode only), not as buttons. |
| 8 | Tech stack: capture, think, record, pay | This repo: Next.js 16, TypeScript, Prisma + SQLite, Vitest, Lyzr/OpenAI. Production design: Python/FastAPI, hosted PostgreSQL. | `[Demo Adapter]` | The running build is Next.js/SQLite; Lyzr now hosts all four agents when their ids are configured. FastAPI is still the proposal, and PostgreSQL exists only as a generated schema mirror plus `build:pg` — no production deployment has been performed from this repo. |
| 9 | Business model: free for karigars, Rs 499/month per jeweller (up to 10 karigars) | `landing.tsx` (Pricing), `PROPOSED_PLAN_RUPEES` / `KARIGAR_PLAN_CAP` in `src/lib/tola.ts`, `/api/state` (`plan`), `/api/karigars` | `[Demo Adapter]` | Rs 499 and the 10-karigar cap are **proposed assumptions**, labelled "proposed" in the UI. There is no billing, subscription or payment collection; the cap only returns a 409 from the add-karigar route. |
| 10 | Impact measured live: disputes per month, days from approval to paid, on-time delivery, gold with karigars | `src/lib/tola.ts` (`disputeTrend`, `approvalToPaid`, `onTimeDelivery`, `disputeMetrics`), `/api/state` stats, dashboard Overview, `/audit/export`, `tests/impact-audit.test.ts` | `[Built]` | Metrics are computed live from the seeded ledger, not from field data. Average pay uses the latest-approval → confirmed-receipt clock; on-time % only counts returns that carry a date. Seed dates are relative to today (P7-02), so these numbers never go stale. |
| 11 | Impact and benefits: karigar work record, refiner trail, customer wedding-piece status | `landing.tsx` (Impact), `/status/[token]` + `/api/status/[token]`, `/refiner/[token]` + `/api/refiner`, `/passport/[token]`, scrap fields on `Slip`, `/statement/[slipId]`, `/statement/karigar/[karigarId]`, `/audit/export` | `[Built]` | Customer status, scrap logging, printable statements, the refiner link and the opt-in Karigar Passport are real and tokenised. Refiner lots start PENDING and only count once the jeweller acknowledges them with an OTP; the passport shows delivered jobs and on-time %, never weights or money. Partner credit is still roadmap. |
| 12 | Sources and honesty line | `landing.tsx` (Sources) | `[Built]` | The required line is present: "Items marked \"proposed\" (price, pilot) are our design assumptions. No field survey is claimed." |
| — | **Staff / helper roles** (several staff logins under one shop, each with its own signature) | Not built. One PIN per shop; every person at the counter shares it. Skipped as P9-10. | `[Roadmap]` | Deliberately out of scope for the prototype, and named here so nobody assumes per-staff attribution. Every ledger entry records the shop's jeweller actor, not which person tapped. |
| — | **Deployment** | `DEPLOYMENT.md`, `scripts/smoke.mjs`, `prisma/schema.postgres.prisma`, `vercel.json`, `src/app/api/health` | `[Built]` | Vercel + Neon Postgres steps, the SQLite-on-a-volume fallback, backup/restore and key rotation are documented, and `node scripts/smoke.mjs` walks the full two-session lifecycle against a running server. No production deployment has been performed from this repo, so the hosted steps are documented and smoke-tested locally, not exercised on Vercel. |

## Supporting evidence shown on stage (not slides 2–12)

| Promise | Where it lives | Status | Honesty note |
| --- | --- | --- | --- |
| Proof that the AI is actually running | `AgentRun` model, `src/lib/agent-log.ts`, `POST`/`GET` agent routes, `/api/state` (`agentRuns`), dashboard **Agents → Agent Trace** | `[Built]` | One row per attempt: agent, provider (`Lyzr`/`LLM`/`Rule`), latency, fallback, timestamp. Inputs are redacted (phones) and truncated to 200 chars. Rows are scoped to the signed-in jeweller (P9-02). |
| The demo survives scale | `seedScale()` in `src/lib/tola.ts`, `POST /api/seed/scale`, `/api/state` caps (50 slips, 100 ledger links) | `[Built]` | Adds 8 karigars and 40 slips; idempotent; attaches to the alphabetically first shop, not the logged-in one. No UI button — API only. |
| Offline-first capture | `src/lib/offline.ts` (IndexedDB queue, idempotency keys), `offline-banner.tsx` | `[Built]` | Only non-signature writes queue. OTP signatures are online-only; 400/401/403 answers are never queued and are dropped on replay. |
| Lyzr-hosted agent orchestration | `callLyzrJson` / `callLyzrAgent` in `src/lib/llm.ts`; `/api/agents/fairwastage`, `/api/agents/scribe`, `/api/agents/watcher`, `/api/agents/settler`; provider `lyzr` in **Agent Trace** | `[Built]` | Optional: needs `LYZR_API_KEY` plus one id per agent (`LYZR_AGENT_ID`, `LYZR_AGENT_ID_SCRIBE`, `LYZR_AGENT_ID_WATCHER`, `LYZR_AGENT_ID_SETTLER`), so one missing id disables only that agent. Timeouts 8/5/5/4 s; any error, an unvalidated reply or an accusatory sentence falls back to OpenAI and then the deterministic rule, and the response says which path ran. The cron Watcher run (`/api/agents/watcher/run`) is still OpenAI → rule. |
| Refiner link and Karigar Passport | `/refiner/[token]` + `/api/refiner`, `/api/slips/[id]/acknowledge-scrap`, `/passport/[token]`, `/api/karigar/passport/toggle` | `[Built]` | Refiner: per-slip token, lot starts `PENDING` and counts only after the jeweller's OTP acknowledgement, capped at the grams issued. Passport: opt-in consent token, revoked by turning it off, shows delivered jobs / on-time % / average wastage only, no PII, weights or money. Partner credit is not built. |

## Honesty boundaries that apply across slides

- **Money**: no payment is executed. UPI links are generated (`buildUpiLink`) but never dispatched;
  payments are marked PAID only after an OTP.
- **Messaging**: WhatsApp chat is an in-app demo endpoint; SMS/WhatsApp notifications are written to
  `NotificationLog` with `channel = DEMO_SMS`.
- **Voice/photo**: transcription and scale-photo readings are parsed locally (or by the model when a
  key is present); the photo's SHA-256 is stored, the image is not.
- **AI**: hosting is optional and limited to wording. Each of the four agents may call Lyzr, then
  OpenAI; the verdict, the ranking and every number are computed locally. Two shops, three demo karigars and a 40-slip scale
  seed live in one SQLite file; backups are not built.
- **Tenancy**: every data route scopes by the session's `jewellerId` (P5-04b, P9-01/P9-02),
  including `AgentRun`. Isolation is application-level — there is no database row-level security.

## Proof

```bash
npx tsc --noEmit     # 0
npm run lint         # 0 errors
npm test             # 24 files / 371 tests
AUTH_SECRET=build-verification-only-secret npm run build   # succeeds
node scripts/smoke.mjs   # 5/5 anonymous probes + full two-session lifecycle → ✅ SMOKE PASSED
```
