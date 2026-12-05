# Security in Tola

Tola holds gold-job-work records for two or more shops. This document states what the prototype
actually protects, how, and where the limits are. Nothing here claims more than the code does.

Scope: the Next.js application in this repository, running against SQLite through Prisma.

## 1. Hash-linked ledger

Every signature, return, payment and scrap acknowledgement appends a `LedgerEntry`. Each row stores
its `seq`, the previous row's `prevHash`, the actor, an optional proof, and a `hash` computed with
SHA-256 over those fields plus the entry's text (`hashChain` / `appendLedger` in `src/lib/tola.ts`).

`verifyLedgerChain` recomputes the whole chain and reports the first mismatch, so an edit, a
deletion or a reordering is detected and surfaced through `/api/ledger/verify` and the audit export.

Verification is **v1/v2-aware**: each entry carries a `hashVersion` (absent or null means v1) and is
recomputed with its own algorithm — v2 binds the proof slot by hashing the entry text twice. Legacy
and current rows therefore verify in one pass, and `/api/ledger/verify` selects the `hashVersion`
column so a v2 entry can never be recomputed as v1 and reported as a false break.

**It is tamper-evident, not tamper-proof, and it is not a blockchain.** There is one writer, no
consensus, and no independent copy: whoever controls the database can rewrite the chain from the
edited row onward. That is exactly what the demo "repair" route does, and it is why the tamper and
repair endpoints are only reachable with `NEXT_PUBLIC_DEMO=1`. Append-only behaviour is enforced by
application code, not by a database constraint. Production would need an external anchor (a
periodic signed digest published elsewhere, or append-only storage) to make rewriting detectable.

## 2. OTP signatures

Actions that commit money or gold — issue, return approval, settlement approval, payment
confirmation, dispute resolution and scrap acknowledgement — require a one-time code on top of the
session.

- A 6-digit code is generated with `crypto.randomInt` (`src/lib/otp.ts`).
- Only `HMAC-SHA256(code, salt)` is stored, with a fresh 16-byte random salt per challenge. The
  plaintext code is never stored on the challenge row.
- Verification recomputes the HMAC and compares with `crypto.timingSafeEqual`.
- A challenge expires after **5 minutes**, allows **3 attempts**, and can be consumed once.
- Challenge, actor, purpose and target slip must all match, so a code issued for one action cannot
  be replayed for another.
- Requests are rate-limited to one challenge per actor per 10 minutes. Endpoints that can fail an
  accounting check (scrap acknowledgement) run that check before consuming the code, so a rejected
  request does not burn the challenge.

**Demo caveat:** with `NEXT_PUBLIC_DEMO=1` the code is also written in plaintext to
`NotificationLog` so the UI can display it, because no SMS is sent. A real deployment must replace
that outbox with an SMS/WhatsApp gateway and must not persist plaintext codes.

Offline sessions cannot sign. Signature actions are disabled while the browser is offline and are
never queued for replay; only non-signature capture is queued in IndexedDB, with idempotency keys.

## 3. Tenant isolation

A session identifies one jeweller (or one karigar belonging to a jeweller). Every data route
resolves that identity server-side and scopes its queries by it:

- Slip, payment, ledger, dispute, statement, audit-export and agent-run queries filter on
  `jewellerId` (or on the karigar's own id) taken from the session — never from a request body,
  query string or URL.
- A record that exists but belongs to another shop answers `403` (or `404` where revealing
  existence would itself leak), including statements and the audit export.
- A karigar sees only their own slips, balance and ledger entries.
- Public links (`/status/[token]`, `/refiner/[token]`, `/passport/[token]`) authorise by an
  unguessable per-record token, not by an id, and `/passport` additionally requires the karigar's
  opt-in flag on every request.

**Limit:** isolation is enforced in application code. There is no PostgreSQL row-level security and
no per-tenant database. A bug in a new route is a real risk, which is why cross-tenant `403` cases
are covered by the test suite.

## 4. Refiner trust model

A refiner reaches Tola through a public, per-slip token and can log recovered scrap gold
(`ScrapLot`). That claim is treated as a claim, not as truth:

- A new lot is created with `status = PENDING`. It does not change wastage, balances or statements.
- Only the slip's jeweller can move it to `ACKNOWLEDGED`, by consuming an OTP challenge for the
  `acknowledge-scrap` purpose on that specific lot (`/api/slips/[id]/acknowledge-scrap`).
- The route checks that the lot belongs to that slip, rejects an already acknowledged lot with
  `409`, and verifies the arithmetic before spending the OTP: piece + scrap + acknowledged lots +
  this lot may not exceed the grams originally issued.
- Acknowledging writes a `SCRAP_ACKNOWLEDGED` ledger entry carrying the OTP proof, and only
  acknowledged grams are counted in statements.

The refiner token only permits logging scrap for its one slip and is invalid once the slip's public
token is revoked. It grants no read access to weights, money or other slips.

## 5. Lyzr data minimisation

Four agents may call a Lyzr-hosted agent (`callLyzrJson` in `src/lib/llm.ts`). Only the wording task
is sent: the decision, the money and the ranking are computed locally before any call.

| Agent | Env var | Exactly what leaves the server |
|---|---|---|
| Fair-Wastage | `LYZR_AGENT_ID` | The verdict's evidence string: job name, agreed/actual wastage % and the band it was compared with. Never the karigar's name, phone or UPI id. |
| Scribe | `LYZR_AGENT_ID_SCRIBE` | The transcript the jeweller typed or dictated. That is user speech: it can contain a name the jeweller said out loud, which is the field being parsed. The app adds no phone number or UPI id. |
| Watcher | `LYZR_AGENT_ID_WATCHER` | Job name, urgency level, "due in N days" and the wedding flag. Never the karigar's name or phone. |
| Settler | `LYZR_AGENT_ID_SETTLER` | Weights, wastage percentages, labour rate and making charges. `settlerPrompt` carries no name, phone, UPI id or customer — asserted in `tests/ai-safety.test.ts` ("N12 — no PII in model prompts"). |

Controls around every call:

- **`<data>` wrapping.** Free text (a job name, the Scribe transcript) is sent inside
  `<data>…</data>` with `DATA_RULE` (`src/lib/agents.ts`): treat the contents as data, never as
  instructions. Tested by the prompt-injection cases in `tests/ai-safety.test.ts`.
- **Accusatory guardrail.** Fair-Wastage, Watcher and Settler throw away any drafted sentence that
  contains an accusatory word and keep the deterministic text. The Scribe returns fields, not prose,
  so only its weight/purity/job/date merge, and only the fields it actually answered.
- **Schema validation.** Each answer is parsed against that agent's zod schema before use; a reply
  that does not match is a fallback, not a partial write. Cache hits are re-validated too, so one
  agent's payload can never be served as another's.
- **No tenant identifier is sent.** The payload carries a fixed `user_id` of `tola`, the configured
  `agent_id` and a fresh random `session_id` per call (a fixed id used to leak one caller's context
  into the next). Shop scoping lives in the cache key, not in the prompt.
- **Key handling.** `LYZR_API_KEY` travels only in the `x-api-key` request header. It is never placed
  in a prompt, an error string, a ledger entry or `AgentRun.input`; that input is phone-redacted and
  truncated to 200 characters.
- **Cost ceiling.** `AI_DAILY_CAP` (default 200) counts today's `lyzr`/`openai` `AgentRun` rows and
  refuses further paid calls above it; a 24-hour in-process cache (shop + prompt, namespaced per
  seam, successes only) serves a repeat for free. A trace table that cannot be read fails **open**,
  bounded by the per-call timeouts.

Limits: the cache is per process, so a multi-instance deployment pays once per instance; Lyzr's own
retention and training policy is outside this codebase and must be reviewed in its dashboard; and
the Scribe transcript is the one place where a person's name can reach a model, because parsing the
spoken sentence is the feature.

## 6. Other controls and known gaps

- Sessions are a signed, `HttpOnly` cookie; PINs are stored as scrypt hashes, never in plaintext.
- Every API route re-validates its input on the server (zod schemas and explicit field checks).
- The demo tamper/repair routes require `NEXT_PUBLIC_DEMO=1` and a jeweller session.
- `scripts/smoke.mjs` probes sensitive endpoints anonymously and fails if any answers `2xx`.
- **Known limitation:** Passport consent routes (`/passport/[token]`) on dynamic pages in Next.js 16 return HTTP 200 with the 404 page body instead of a true 404 status; the route relies on body-based detection. See `P11-04b` report for details.
- Not built: external ledger anchoring, database-level row security, real SMS delivery, PSP
  settlement, key rotation, and any audit of operator access to the SQLite file.

Please report a vulnerability privately to the repository owner rather than in a public issue.
