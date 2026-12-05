# Tola — 3-Minute Demo Script

Target: **3:00**, hard stop. One browser window, one terminal, seeded demo data. Say the number, not
the adjective: every beat below is a real route or a real ledger row.

## Before the clock starts

```bash
npm install
npm run db:push          # SQLite at file:./db/custom.db
NEXT_PUBLIC_DEMO=1 DEMO_RESET_ENABLED=1 npm run dev
```

- Open `http://localhost:3000`, log in as the jeweller with PIN **1234** (demo mode shows the PINs).
- Keep a second tab (or phone-sized window) logged in as karigar **Ravi** (PIN `1111`).
- No DevTools needed: the Ledger tab has **Verify Chain**, **DEMO: Tamper** and **DEMO: Repair**
  buttons. They only exist when the server runs with `NEXT_PUBLIC_DEMO=1`.

If the ledger was tampered with during rehearsal, reset first: Dashboard → **RESET** → type `RESET`.
That path needs both demo flags, a jeweller session and the typed word, and is limited to 3 per shop
per hour.

---

## 0:00–0:20 — Hook

**Say:** "In India's gold trade, a jeweller hands raw gold to a karigar on a paper slip and a verbal
wastage deal. Two memories, no shared record — so 'I said 3%' becomes a fight the karigar always
loses, weeks before payday. Tola is one record, two signatures, and four AI agents that read the work
but never touch the number."

**Show:** the dashboard **Overview** — gold with karigars, disputes this month, average days from
approval to paid. Point at the ledger strip: every entry has a hash.

## 0:20–0:50 — Issue a slip (jeweller)

1. **Issue gold** tab.
2. Type a sentence instead of filling the form: `Ravi 25.4 grams 22K necklace set, wastage 3, due in 5 days`.
3. Point at the parsed draft: weight, purity, job, due date, matched karigar — and the source tag.
   **Say:** "Scribe parsed it. With `LYZR_AGENT_ID_SCRIBE` set, Lyzr parses it; without it, OpenAI;
   with no keys, the local Kannada/Hindi regex does. Same slip either way."
4. OTP appears on the card (demo mode): enter it, **Issue**.

## 0:50–1:20 — Karigar confirms with OTP

Switch to the karigar window (Ravi, PIN `1111`).

1. The new slip is waiting: weight, purity, wastage agreed, due date.
2. **Confirm with OTP** — the code is shown only in demo mode; in production it arrives by SMS.
3. **Say:** "The jeweller's tap and the karigar's tap are two different HMAC-signed challenges, each
   5-minute, 3-attempt, bound to this purpose and this slip. Neither side can sign for the other."
4. Back on the jeweller tab: the slip is `WORKING` and the ledger has both entries.

## 1:20–1:50 — Return + wastage

1. **Gold slips** → the slip → **Record return**: piece `24.1 g`, scrap `0.54 g`.
2. Wastage is computed, not typed: point at the percentage against the agreed 3%.
3. **Say:** "This arithmetic is `computeWastage` and `makingCharges` — local code, tested. No model
   touches it."

## 1:50–2:20 — Both approve + signed receipt

1. Karigar window: **Approve** with OTP.
2. Jeweller window: **Approve** with OTP → the slip settles.
3. Open the statement / receipt: the amounts, the UPI link, and the signed receipt line.
4. **Say:** "Money moves only after both OTPs. The receipt is signed server-side, so the numbers on
   the paper match the numbers in the chain."

## 2:20–2:50 — Ledger: verify → tamper → verify (red) → repair

**Ledger** tab: show the append-only list and the demo note — *"In production, the head hash is
anchored outside the server."* Then, using the buttons under the list (no DevTools):

1. **Verify Chain** → green badge, *"Chain OK: N entries"*.
2. **DEMO: Tamper** → type `RESET` in the modal → the **Verify Chain** badge turns red and names the
   entry where the chain broke.
3. **DEMO: Repair** → type `RESET` again → the badge is green again.

The verify result refreshes by itself after each step, so there is nothing to paste into a console.

**Say:** "Tamper-EVIDENT, not tamper-proof. Whoever owns the database can rewrite the chain — this
repair button proves it. What makes it useful is that rewriting is visible, and production would
anchor the head hash somewhere we don't control."

## 2:50–3:00 — Agent Trace (proves Lyzr is live)

**AI agents** tab → **Agent Trace** table.

- Point at rows: agent, **provider** (`Lyzr` / `LLM` / `Rule`), latency, fallback flag, timestamp.
- **Say:** "Every attempt is recorded, scoped to this shop. Provider `Lyzr` means a hosted agent
  answered; `Rule` means it fell back and the numbers never moved. 399 tests cover the fallback chain
  and the guardrails (P11-06b added 2 new test suites + resolved 1 pre-existing failure)."

---

## Recovery lines if something fails

- **No network / no Lyzr credits:** "Watch the provider column — it says `Rule`. That is the designed
  behaviour: Lyzr → OpenAI → rules, and the slip still completes."
- **A route 403s:** check both demo flags are set on the running server, and that you are logged in
  as the jeweller (`DEMO_RESET_ENABLED` gates the destructive routes; a karigar gets 403).
- **Chain already red:** click **DEMO: Repair**, type `RESET`, then **Verify Chain** again.
