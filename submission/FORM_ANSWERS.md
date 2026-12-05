# HackCulture Submission — Form Answers

Every field below is copy-paste ready. Claims are limited to what the repository does; the honesty
notes in `SECURITY.md` and `SLIDE_TRACEABILITY.md` apply here too.

---

**Project Title**

`Tola: Agentic AI-Powered Dual-Signature Ledger for Gold Job-Work`

---

**Brief Explanation (200 words)**

Jewellers hand raw gold to karigars (goldsmiths) for job-work on paper slips and verbal wastage
deals. Nobody holds a shared record, so every disagreement becomes "I said 3%" against "we said 4%",
and the karigar — the weaker side — waits weeks to be paid. Tola replaces the slip with a
dual-signed digital ledger: gold is issued, worked, returned and settled on one record where nothing
changes without both taps. Every step writes an append-only, hash-linked entry with its actor, and
issue, return and settlement each need a 6-digit OTP, so a signature cannot be replayed or forged by
the other side. Four AI agents do the reading, never the deciding: Scribe turns a spoken
Kannada/Hindi/English sentence or a scale photo into a slip draft, Watcher ranks due and wedding
orders, Fair-Wastage compares a job with that pair's own history and trade benchmarks, and Settler
drafts the settlement summary. Lyzr hosts the agents, OpenAI is the fallback, and deterministic code
computes every number — the model may only reword. Wastage counter-proposals, disputes and an
OTP-confirmed UPI payment clock close the loop.

---

**Tech Stack**

`Next.js 16` (App Router, React 19, TypeScript) · `Prisma` ORM with `SQLite` for dev/demo and a
generated `PostgreSQL` mirror (`npm run build:pg`) for deployment · `Lyzr` agentic AI for the four
agents, with an OpenAI-compatible seam and a deterministic rule behind it · `Vitest` — 371 tests
across 24 files · Tailwind CSS 4 + a hand-drawn Sketch Notebook design system · offline-first PWA
(IndexedDB queue, signatures online-only).

---

**Scale / Business Model**

Free for karigars; **Rs 499/month per jeweller** (up to 10 karigars) — a **proposed** price, not a
measured one. There is no billing in the build: the plan cap only returns `409` from the add-karigar
route, and the landing page labels the price "proposed". The test count was 371 at the time of
submission; after P11-06b the full suite passes at 399 tests. 371 → 399 was the 7-test-fix effort. Scale assumption: India's gold job-work runs
on roughly 5 million karigars (trade estimate) and two-person workshops, so distribution is
jeweller-by-jeweller, with the karigar's app free because the jeweller pays.

---

**MSME Conversations**

`NA — no field survey conducted`

---

**Links / Assets**

- Repository: `https://github.com/manishchandraraturi/tola`
- Demo: run locally — `npm install`, `npm run db:push`, `NEXT_PUBLIC_DEMO=1 DEMO_RESET_ENABLED=1 npm run dev`
- Demo PINs: jeweller `1234`; karigars `1111`, `2222`, `3333`
- Docs: `README.md`, `SECURITY.md`, `DEPLOYMENT.md`, `SLIDE_TRACEABILITY.md`
- Walkthrough: `submission/DEMO_SCRIPT.md` · Q&A prep: `submission/JUDGE_QA.md`
