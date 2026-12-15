# Tola — 90-second demo script

> **Authoritative version:** [`submission/DEMO_SCRIPT.md`](./submission/DEMO_SCRIPT.md) is the judged
> 3-minute walkthrough. This file is the short 90-second version kept for an in-repo demo; if the two
> disagree, the submission copy wins.

For judges. One laptop, one browser, one SQLite file. Every step below is a real screen in the
running app; nothing is pre-recorded.

**Before you start**

```bash
npm install
echo 'DATABASE_URL="file:./db/custom.db"' > .env
npm run db:push
NEXT_PUBLIC_DEMO=1 DEMO_RESET_ENABLED=1 npm run dev   # OTP visible; demo reset/tamper routes enabled
```

`NEXT_PUBLIC_DEMO=1` is the switch that makes the demo honest and watchable: the 6-digit OTP is
shown on the confirmation card and the DEMO SMS inbox keeps the plaintext code, because no SMS is
actually sent. `DEMO_RESET_ENABLED=1` is the second key to the destructive demo routes (seed, scale,
ledger tamper/repair, dashboard RESET); they also need a jeweller session, a body of
`{ "confirm": "RESET" }` and are limited to three per shop per hour. **Leave both unset in
production** — codes are then masked and those routes answer 403. No AI key is needed: the agents
run deterministic local adapters (see
[README → AI providers: Lyzr → OpenAI → rules](./README.md#-ai-providers-lyzr--openai--rules)), and a
configured Lyzr agent or `OPENAI_API_KEY` only rewords what those adapters decided.

Seed data is dated relative to today, so the Watcher always has real work: slip **#214** is a
wedding necklace due in 3 days, **#213** is working, **#215** came back a day ago, and **#211/#212**
are settled and paid.

---

## The 90 seconds

### 0:00 — Open the app (5s)

`http://localhost:3000` → the **login screen**. Two shop cards, both PIN **1234**:
_Sri Lakshmi Jewellers_ and _Mumbai Gold Palace_.

Say: *"Gold job-work runs on paper slips and memory. Tola is one record with two signatures."*

### 0:05 — Log in as the jeweller (10s)

Pick **Sri Lakshmi Jewellers**, PIN **1234**. The dashboard opens on **Overview**: gold out, open
slips, disputes, and the payment clock.

### 0:15 — Issue a slip (20s)

Go to **Issue gold**. Type (or press the Scribe's demo button):

> `Ravi Kumar: 25.4 grams 22K necklace set, wastage 3, due 12 Nov, wedding order`

The **Scribe** fills weight, purity, job, due date and the karigar from one sentence — the field a
jeweller would otherwise fat-finger. Press **Issue**. A new slip appears with the jeweller's tap
already stamped; it is **not** live until the karigar taps too.

Say: *"Nothing changes without both taps."*

### 0:35 — Log in as the karigar (15s)

Log out → **Ravi Kumar**, PIN **1111**. His phone view lists only his own slips. Open the new one:
press **Tap: it's me** → a 6-digit OTP appears (demo mode) → enter it. The gold is now in his
account, and the ledger has two signed entries.

### 0:50 — Return the piece (10s)

As the karigar (or back as the jeweller), on a **WORKING** slip enter the finished piece and the
scrap weights → **Record the return**. Wastage is computed from the weighed grams, and the
Fair-Wastage agent prints its plain-words verdict next to it. It uses plain, neutral words.

### 1:00 — Verify the chain, then tamper and repair (20s)

Back as the jeweller → **Ledger** tab. Point at the entries: each one carries the first 10
characters of its hash, and each is linked to the one before it.

The chain checks and the tamper/repair demo are API calls in this build (there are no buttons), so
keep a terminal beside the browser. The tamper route needs **both** demo flags, a jeweller session
and the typed confirmation; with either flag unset it answers 403.

```bash
# 1. clean chain
curl -s -b cookies.txt localhost:3000/api/ledger/verify
# → {"ok":true,"checked":N,...}

# 2. edit the newest entry straight in the database
curl -s -b cookies.txt -X POST localhost:3000/api/ledger/demo-tamper   -H 'Content-Type: application/json' -d '{"action":"tamper","confirm":"RESET"}'

# 3. verify again → red, and it names the first broken sequence number
curl -s -b cookies.txt localhost:3000/api/ledger/verify
# → {"ok":false,"checked":K,"brokenAtSeq":K+1}

# 4. recompute every hash in seq order
curl -s -b cookies.txt -X POST localhost:3000/api/ledger/demo-tamper   -H 'Content-Type: application/json' -d '{"action":"repair","confirm":"RESET"}'
curl -s -b cookies.txt localhost:3000/api/ledger/verify
# → {"ok":true,...}
```

(`cookies.txt` is just the browser session, e.g. `curl -c cookies.txt -X POST .../api/auth/login`.)

Say the honest part out loud:

> *"Anyone who owns the database can rewrite it consistently. This is tamper-evident, not
> tamper-proof — that is a production concern, and it is on the roadmap."*

### 1:20 — Show the Agent Trace (10s)

**AI agents** tab → the **Agent Trace** table. Each row is one real attempt: agent, provider
(**Lyzr**, **LLM** or **Rule**), latency in ms, whether it fell back, and the timestamp.

Say: *"With no API key, these rows say Rule — deterministic adapters. Configure a Lyzr agent id and
the same rows say Lyzr; an `OPENAI_API_KEY` alone gives LLM; the rule path stays underneath both.
The AI suggests; people approve. It never changes a number."*

---

## If something goes wrong

| Symptom | What to do |
|---|---|
| Dashboard is empty | `npm run db:push` then reload — the seed runs on first read. |
| Dates look stale | The seed is relative to today; restart the dev server after pulling. |
| Buttons for approve/pay are greyed out | The browser is offline. Signatures (OTP) need the internet — that is deliberate. |
| More data than you need | `POST /api/seed/scale` with `{"confirm":"RESET"}` adds 8 karigars and 40 slips (both demo flags and a jeweller session required); `/api/state` returns the 50 newest slips and 100 newest ledger links. |

## Numbers to quote (and their limits)

- **371 tests** across 24 files, 0 TypeScript errors, 0 lint errors, production build verified.
- Every claim marked *proposed* (Rs 499 plan, 10-karigar cap, pilot pricing) is a design
  assumption, not a field result. No survey is claimed.
