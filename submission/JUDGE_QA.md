# Judge Q&A — honest answers

Short answers you can say out loud, each backed by a file or a test. Where the honest answer is
"no", it says no.

---

**1. Is the ledger really tamper-proof?**

No — it is **tamper-evident**. Every entry stores `seq`, `prevHash`, the actor and a SHA-256 `hash`
over the row; `verifyLedgerChain` recomputes the chain and reports the first break, so an edit, a
deletion or a reorder shows up immediately. But there is one writer and no independent copy:
whoever controls the database can rewrite the chain from the edited row onward — that is exactly
what the demo **repair** route does. Append-only is application code, not a database constraint.
Production needs an external anchor. See `SECURITY.md` §1.

**2. What do the AI agents actually decide?**

Nothing. They write sentences; deterministic code decides. `fairVerdict` computes the wastage band,
`makingCharges`/`computeWastage` compute the money, `watcherAlerts` ranks due dates, `scribeParse`
fills any field the model missed. Fair-Wastage, Watcher and Settler discard any drafted sentence
containing an accusatory word. Every attempt is an `AgentRun` row with its provider, so you can see
when the rule answered instead of the model.

**3. Who did you talk to in the field?**

`NA — no field survey conducted.` The brief requires that answer, and the pitch's price is labelled
"proposed" for the same reason.

**4. What happens if Lyzr credits run out or the agent is down?**

Three tiers, per agent: **Lyzr → OpenAI → deterministic rule**. A missing id, a timeout (8 s
Fair-Wastage, 5 s Scribe/Watcher, 4 s Settler), a non-2xx, or JSON that fails the schema all drop to
the next tier. `AI_DAILY_CAP` (default 200 paid calls a day) stops spending before the credits do,
and a 24-hour per-process cache serves a repeat answer for free. With no keys at all, nothing leaves
the machine.

**5. Is this a demo or a real product?**

Both, clearly separated. `NEXT_PUBLIC_DEMO=1` shows the OTP on the card because no SMS is sent;
without it codes are masked. The destructive routes (`/api/seed`, `/api/seed/scale`,
`/api/ledger/demo-tamper`) and the RESET button additionally need `DEMO_RESET_ENABLED=1`, a jeweller
session, a typed `RESET` and are limited to 3 per shop per hour. WhatsApp/SMS, UPI payouts and
voice/photo input are real interfaces running as demo adapters, labelled in the UI.

**6. SQLite or Postgres?**

SQLite (`db/custom.db`) for development, tests and the demo laptop. Postgres for hosting, via a
**generated** schema mirror (`prisma/schema.postgres.prisma`) and `npm run build:pg`;
`tests/schema-parity.test.ts` fails if the mirror drifts. No production deployment has been
performed from this repo, so the Vercel/Neon path is documented and smoke-tested locally.

**7. Where are staff/helper roles?**

Not built. One login per shop, so the jeweller PIN is shared by everyone at the counter, and ledger
entries record the shop, not the person. It was deliberately skipped (P9-10) and is listed as the
single `[Roadmap]` row in `SLIDE_TRACEABILITY.md`.

**8. How many tests?**

**371 across 24 files** (`npm test`), plus `npx tsc --noEmit` and `npm run lint` at zero, and
`node scripts/smoke.mjs` for five anonymous 401/403 probes plus the full two-session lifecycle. The
suite covers chain tamper/delete/reorder, OTP expiry/reuse, cross-tenant 403s, payment flows, AI
cache/cap/prompt-injection, and the Lyzr fallback chain.

**9. What anchors the chain head?**

Today, a server-signed receipt only (`signReceipt`/`verifyReceipt`); the receipts a jeweller and
karigar hold are the outside copy. There is no scheduled external anchor, so a full rewrite plus
re-hash is detectable only against an old receipt. Periodic anchoring to something we do not control
is explicitly a roadmap item — the Ledger tab says so on screen.

**10. How secure is the OTP?**

A 6-digit code from `crypto.randomInt`, stored only as `HMAC-SHA256(code, per-challenge 16-byte
salt)` and compared with `timingSafeEqual`. Five-minute expiry, three attempts, single use. The
challenge is bound to the **actor, purpose and target slip**, so a code minted for one action cannot
be replayed for another; issuing is limited to one challenge per actor per 10 minutes. Demo caveat:
the plaintext code is written to `NotificationLog` so the UI can show it, which must not survive into
production.

**11. How do you stop one shop seeing another's data?**

Every data route resolves `jewellerId` (or the karigar's own id) from the **signed session** — never
from a body, query string or URL — and scopes its query by it; a record that exists but belongs
elsewhere answers 403 (or 404 where existence itself leaks). Public links authorise by an unguessable
per-record token. `tests/tenant-isolation.test.ts` covers the cross-shop cases. Limit: enforcement is
application-level; there is no row-level security in SQLite.

**12. Does any personal data reach the LLM?**

No phone numbers, UPI ids or customer names. The Settler prompt contains only weights, percentages
and amounts, asserted by the "N12 — no PII in model prompts" test. Fair-Wastage and Watcher send a
job name and numbers, never the karigar's name. Free text is wrapped in `<data>…</data>` with a rule
to treat it as data, never instructions. One honest exception: the **Scribe transcript** is the
jeweller's own sentence, so it can contain a name he said out loud — parsing that sentence is the
feature. `AgentRun.input` is phone-redacted and truncated to 200 characters.

---

## Two the brief implies but does not list

**13. What is the business model, and is it real?**

Free for karigars, **Rs 499/month per jeweller** (10-karigar cap) — a **proposed** price, labelled
"proposed" in the UI. There is no billing: the cap only returns `409` from the add-karigar route. It
is a hypothesis to test, not a measured number.

**14. What in the demo is not real?**

Money: UPI deep links are generated but never dispatched, and a payment is marked PAID only after an
OTP. Messaging: SMS/WhatsApp land in `NotificationLog` with channel `DEMO_SMS`. Voice/photo: parsed
locally or by the model; the image's SHA-256 is stored, never the image. Environment: two seeded
shops, three demo karigars and one SQLite file.
