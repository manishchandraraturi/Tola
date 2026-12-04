<div align="center">

<img src="assets/hero.png" alt="Tola: gold accounts that both sides trust" width="100%"/>

# 🪙 Tola

### Gold accounts that both sides trust.
**Every gram. One record. Two signatures.**

A dual-signed digital ledger for gold job-work between **jewellers** and **karigars** (craftsmen).  
No more paper slips. No more *"I said 3%!" / "No, we said 4%!"*

![Next.js](https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?style=for-the-badge&logo=prisma&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS_4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Vitest](https://img.shields.io/badge/tests-371_passing-2ea44f?style=for-the-badge&logo=vitest&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-offline--first-F5A623?style=for-the-badge)
![i18n](https://img.shields.io/badge/EN_·_हिन्दी_·_ಕನ್ನಡ-8B5CF6?style=for-the-badge)

[**✨ Features**](#-features) · [**🚀 Quick start**](#-quick-start) · [**🛡️ Security**](#️-security--trust) · [**🧱 Stack**](#-tech-stack) · [**🗺️ Roadmap**](#️-roadmap)

</div>

---

## 😤 Why Tola exists

In India's gold trade, jewellers hand raw gold to karigars for job-work. Today that runs on **notebook slips, verbal wastage deals, phone-call deadlines and month-end squaring**. With no shared record, every doubt becomes a dispute. Karigars (the least powerful side) wait weeks for pay, and jewellers lose gold with no trail.

<img src="assets/problem.png" alt="The problem: gold leaves the counter on trust" width="100%"/>

> 🔨 Karigars hand-make about **55%** of India's manufactured gold jewellery, and only 15–20% of manufacturing units are organised *(World Gold Council)*. There are roughly **5 million** karigars *(trade estimate, Art of Jewellery, 2025)*.

<img src="assets/people.png" alt="Jeweller, karigar, customer, refiner" width="100%"/>

**Tola gives all four one simple, shared record.**

---

## ✨ Features

### 📝 One slip, signed by both

<img src="assets/solution.png" alt="Gold slip signed by jeweller and karigar" width="100%"/>

### 🔐 The one rule: *"Nothing changes without both taps."*

```mermaid
flowchart LR
    A["📝 ISSUE<br/>weigh, snap the scale,<br/>both confirm"] --> B["⚒️ WORK<br/>live gold balance,<br/>visible to both"]
    B --> C["📦 RETURN<br/>piece + scrap weighed,<br/>wastage worked out"]
    C --> D["💸 SETTLE<br/>both approve,<br/>UPI payout on a clock"]
```

<img src="assets/today-vs-tola.png" alt="Today versus with Tola" width="100%"/>

### 🤖 Four AI agents, one job: keep it fair

> **AI suggests. People approve. The AI never changes a number on its own.**

<img src="assets/agents.png" alt="Scribe, Watcher, Fair-wastage, Settler" width="100%"/>

| Agent | What it does |
|---|---|
| 🎙️ **Scribe** | Speak in Kannada / Hindi / English or snap the scale. Reads the weight and fills the slip. |
| 👁️ **Watcher** | Tracks due dates, puts wedding orders first, warns early, shares a customer status link. |
| ⚖️ **Fair-Wastage** | Compares each job with the pair's history and trade benchmarks using statistical anomaly detection. Flags outliers gently ("higher than usual"), **never accusingly**. |
| 💰 **Settler** | Builds both statements, starts the payment clock, generates the UPI deep link, waits for both approvals. |

### 🤝 Disputes, without the drama

- **Wastage counter-proposals.** Karigar disagrees? Counter-propose; the jeweller accepts or declines.
- **Dispute flag.** Either side can raise one. **Settlement is blocked** until resolved, and the accused party can't resolve it alone.
- **Payment clock.** Jeweller pays via UPI link/QR and enters the reference; the karigar confirms receipt with an OTP. *Paid on a clock, not on mood.*

### 🌐 Public links: no login, no leaks

| Link | For | Shows |
|---|---|---|
| `/status/[token]` 💍 | **Customer** | Order progress and ETA only. Strict whitelist: no weights, wastage or financials. |
| `/refiner/[token]` 🔥 | **Refiner** | Log recovered scrap gold (`ScrapLot`) with a clear trail of where it came from. |
| `/passport/[token]` 🪪 | **Karigar** (opt-in) | **Karigar Passport**: delivered jobs, on-time %, average wastage. Zero PII. A portable trust record. |

### 📱 Built for the real workshop

Low literacy, patchy signal, cheap phones, so:

- 🎤 Voice and photo entry instead of typing
- 📴 **Offline-first PWA**: actions queue in IndexedDB and sync when signal returns
- 🌏 Full **English / हिन्दी / ಕನ್ನಡ** (Noto Sans)
- ✏️ A hand-drawn **Sketch Notebook** design system that feels like the paper slip it replaces

<img src="assets/different.png" alt="Why Tola is different" width="100%"/>

---

## 🛡️ Security & trust

| | |
|---|---|
| ⛓️ **Tamper-evident ledger** | Append-only, SHA-256 hash-linked entries (`seq`, `prevHash`, `actor`, `proof`). Edit, reorder or delete a record and the chain breaks and is flagged instantly. |
| 🔑 **OTP signatures** | Issue, return approval and settlement need a 6-digit OTP: hash-only storage, 5-minute expiry, 3 attempts. |
| 🙈 **Strict data isolation** | PIN-based auth for jeweller and karigars. A karigar sees **only** their own slips, balances and ledger entries. |
| ✅ **Server-side validation** | Every API route validates strictly on the server. |
| 🔥 **Refiner trust** | A refiner's public link can log recovered scrap, but the lot starts `PENDING`. It only reduces wastage after the jeweller acknowledges it with an OTP, and it can never push the slip past the grams issued. |

A fuller account — including what each control does *not* protect — is in [`SECURITY.md`](./SECURITY.md).

---

## 💡 Who wins

<img src="assets/impact.png" alt="Impact for karigars, jewellers, customers, refiners" width="100%"/>

---

## 🧱 Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router) + React 19 |
| Language | TypeScript |
| UI | Tailwind CSS 4, shadcn/ui, custom Sketch Notebook design system |
| Database | Prisma ORM + **SQLite** (prototype). PostgreSQL is the production design |
| Testing | Vitest: **371 passing tests** across 24 files |
| Architecture | Full-stack Next.js, server-side API routes, offline-first PWA |

---

## 🚀 Quick start

**Requirements:** Node.js 20+ and npm.

```bash
# 1. Clone
git clone https://github.com/manishchandraraturi/tola.git
cd tola

# 2. Install (also runs `prisma generate`)
npm install

# 3. Configure the database
echo 'DATABASE_URL="file:./db/custom.db"' > .env

# 4. Create the SQLite database
npm run db:push

# 5. Run (demo mode: the OTP is shown, and the demo reset/tamper routes work)
NEXT_PUBLIC_DEMO=1 DEMO_RESET_ENABLED=1 npm run dev
```

Open **http://localhost:3000** 🎉 — demo PINs **1234** (jeweller), **1111 / 2222 / 3333** (karigars).

Optional: add `LYZR_API_KEY` plus any of `LYZR_AGENT_ID`, `LYZR_AGENT_ID_SCRIBE`,
`LYZR_AGENT_ID_WATCHER`, `LYZR_AGENT_ID_SETTLER` to `.env` to route that agent through Lyzr;
without them the same endpoint answers from OpenAI, then from the local rule.

### 🎭 Demo mode: `NEXT_PUBLIC_DEMO=1` + `DEMO_RESET_ENABLED=1`

Demo mode is the difference between a watchable staging build and a production one:

| Setting | What it opens |
|---|---|
| `NEXT_PUBLIC_DEMO=1` | The 6-digit OTP is shown on the card and kept in the DEMO SMS inbox, because no SMS is sent. Without it, OTP codes are masked in the message log. |
| `DEMO_RESET_ENABLED=1` | The destructive routes actually run: `POST /api/seed`, `POST /api/seed/scale`, `POST /api/ledger/demo-tamper` (`action: "tamper"` / `"repair"`), and the **RESET** button in the dashboard. With either flag unset they answer **403**. |

Both are needed, and neither is enough on its own. Every destructive route also requires a
**jeweller session** and a body of `{ "confirm": "RESET" }` — the word must be typed, never read from
the session, a header or the URL — and is limited to **3 resets per shop per hour**
(`src/lib/demo-gate.ts`). Tamper only touches an entry belonging to the caller's own shop; repair
renumbers the whole chain, which is why the ledger head hash on older receipts stops matching after
a reset. `NEXT_PUBLIC_DEMO` is a **public** variable (`NEXT_PUBLIC_*` is inlined at build time), so it
is a demo switch, not a secret. Leave both unset for a real deployment.

A 90-second walkthrough for judges is in [`DEMO_SCRIPT.md`](./DEMO_SCRIPT.md).

### 📜 Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the dev server on port 3000 |
| `npm run build` | Production build with strict type checking |
| `npm start` | Serve the production build |
| `npm test` | Run all 371 Vitest tests |
| `npm run test:watch` | Tests in watch mode |
| `npm run lint` | ESLint |
| `npm run check:routes` | Route sanity check |
| `npm run db:push` · `db:generate` · `db:migrate` · `db:reset` | Prisma database tasks |

Deploying to Vercel or Render, or moving to PostgreSQL? See [`DEPLOYMENT.md`](./DEPLOYMENT.md).

---

## ✅ Quality

- 🧪 **371 tests**: ledger integrity (tampering, reordering, deletion), auth privacy, cross-tenant isolation, OTP expiry/reuse, payment flows, refiner scrap acknowledgement, fair-wastage bands, AI cache/daily cap/prompt-injection defence, Lyzr agent coverage, i18n parity and offline signature gating
- 🧹 **0 lint errors · 0 TypeScript errors**
- 📦 **Production build verified**, Prisma client generated via `postinstall`

---

## 🗂️ Project structure

```
src/
├─ app/api/            # auth, slips, ledger, agents, otp, payments
├─ lib/                # tola.ts (ledger + math), auth.ts, otp.ts, i18n.ts
└─ components/tola/    # dashboard, karigar-view, sketch UI
prisma/schema.prisma   # data models
tests/                 # Vitest suites
assets/                # README images
```

---

## 🧭 Prototype vs Production

This prototype uses Next.js 16 + SQLite. The pitch deck proposes FastAPI + PostgreSQL for
production; the Lyzr half already runs here, for whichever agent ids are configured.

| | This repository (running now) | Pitch deck / production design |
|---|---|---|
| Web + API | **Next.js 16 App Router**, React 19, TypeScript | Python **FastAPI** services |
| Database | **Prisma + SQLite** (`db/custom.db`), one file | **PostgreSQL**, managed, with backups |
| Agents | In-process rules in `src/lib/agents.ts`; **Lyzr** for all four agents (one id each), OpenAI wording and a deterministic rule as fallbacks, via `src/lib/llm.ts` | **Lyzr**-hosted orchestration as the primary path (now built; production adds managed credentials and monitoring) |
| Messaging | `NotificationLog` demo outbox | WhatsApp Cloud API / SMS gateway |
| Payments | UPI **deep links** only; no money moves | PSP integration and settlement reconciliation |
| Auth | PIN + scrypt hash, signed cookie session | OIDC / phone OTP through a provider |

The running app is Next.js on SQLite; FastAPI and a hosted PostgreSQL are still the production
design (the repo carries a generated Postgres schema and `build:pg`, but no production deployment
has been performed). Lyzr is built, but only for the agents whose ids are configured. It is the
design plus real code, not a claim that every right-hand column item is running.

---

## 🧠 AI providers: Lyzr → OpenAI → rules

Every agent has a deterministic path, so the app works with no AI keys at all. A hosted model may
reword the verdict or the reminder; it never computes a number or changes a decision.

| Agent | Route | Lyzr agent id | What the model may write |
|---|---|---|---|
| ⚖️ Fair-Wastage | `GET /api/agents/fairwastage` | `LYZR_AGENT_ID` | A neutral rewrite of a verdict already computed by `fairVerdict` |
| 🎙️ Scribe | `POST /api/agents/scribe` | `LYZR_AGENT_ID_SCRIBE` | The slip fields it hears; the regex parse fills any gap |
| 👁️ Watcher | `GET /api/agents/watcher` | `LYZR_AGENT_ID_WATCHER` | One reminder sentence per alert; ranking and dates stay local |
| 💰 Settler | `POST /api/agents/settler` | `LYZR_AGENT_ID_SETTLER` | A 3-sentence summary of numbers the app already decided |

- **One id per agent, so each fails alone.** `LYZR_API_KEY` plus that agent's id enables Lyzr for it
  (8 s Fair-Wastage, 5 s Scribe and Watcher, 4 s Settler). With no id the route goes straight to the
  OpenAI seam; a bad key, a timeout or JSON that fails the schema drops to the next path; with no
  keys at all nothing leaves the machine. The cron (`GET /api/agents/watcher/run`) still drafts with
  OpenAI → rule; only the on-demand Watcher route asks Lyzr.
- **The response says which path ran.** Fair-Wastage and Settler return `source: lyzr | llm | cached |
  rule`, Watcher marks each alert `lyzr | llm | rule`, and Scribe returns `lyzr | llm | regex`.
- **No key → deterministic code.** `scribeParse` (regex + Kannada/Hindi digit maps), `watcherAlerts`
  (date rules and ranking), `fairVerdict` (pair history + trade benchmarks),
  `makingCharges`/`computeWastage` (the money).
- **Guardrail.** Fair-Wastage, Watcher and Settler discard any model sentence containing an
  accusatory word (`isAccusatory` in `src/lib/agents.ts`) and keep the template.
- **Prompt-injection defence.** Free text (job names, the Scribe transcript) reaches the model inside
  `<data>…</data>` with a rule to treat it as data, never instructions (`tests/ai-safety.test.ts`).
- **Cost controls.** `AI_DAILY_CAP` (default 200) counts today's `lyzr`/`openai` `AgentRun` rows and
  refuses further paid calls once reached; a 24-hour per-process cache keyed by shop + prompt serves
  a repeated answer for free (`llm:` and `lyzr:` namespaces, only successes cached).
- **Every attempt is recorded.** `AgentRun` rows (AI agents → **Agent Trace**) show agent, provider
  (`Lyzr`, `LLM` or `Rule`), latency, fallback flag and timestamp, scoped to the signed-in jeweller.
  Inputs are redacted and truncated to 200 characters, so no phone number is stored.
- **Configuration is optional:** `LYZR_API_KEY` + one or more `LYZR_AGENT_ID*` vars, and/or
  `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL` (default `gpt-4o-mini`). A bad key, a slow
  model or invalid JSON degrades to the next path; it never blocks a jeweller.

🎭 **Demo adapters.** WhatsApp/SMS, UPI payouts and voice/photo input are real interfaces running as
**DEMO** adapters, visibly labelled in the UI.

---

## 🚀 Deployment

Two build paths, same app:

| Command | Database | Use |
|---|---|---|
| `npm run build` | SQLite (`prisma/schema.prisma`) | A laptop, a demo box, one host with a disk |
| `npm run build:pg` | PostgreSQL (`prisma/schema.postgres.prisma`, a generated mirror) | Vercel / Neon, where there is no writable disk |

Environment variables, the one-time Neon seed, `node scripts/smoke.mjs` (five anonymous probes plus
the full two-session lifecycle), backup/restore and key rotation are in
[`DEPLOYMENT.md`](./DEPLOYMENT.md). `tests/schema-parity.test.ts` fails if the Postgres mirror drifts
from the SQLite schema.

---

## 🗺️ Roadmap

<img src="assets/business.png" alt="Business model and roadmap" width="100%"/>

| NOW | NEXT | THEN |
|---|---|---|
| Issue, return, settle with voice and photo | Refiner link and customer status link | Karigar Passport and partner credit |

---

<div align="center">

### Same trade. Same trust. **One record instead of two memories.**

🪙 **Every gram, one record, two signatures.** 🪙

Built by [@manishchandraraturi](https://github.com/manishchandraraturi)  
⭐ Star the repo if Tola made you smile.

</div>
