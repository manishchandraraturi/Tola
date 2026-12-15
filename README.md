<div align="center">

# Tola

### Gold accounts that both sides trust

**One shared record for gold job-work. Nothing changes unless both the jeweller and the karigar agree.**

Tech4Bharat 2026 | GAVS Hackathon | Problem 2.2, Jeweltech

</div>

![Tola](assets/readme/01-cover.png)

---

## Overview

In India, jewellers give gold to karigars (artisan goldsmiths) to make jewellery. Today that work is tracked on paper slips and by word of mouth. Wastage is agreed verbally, deadlines are chased by phone and accounts are settled at month end. With no shared record, every doubt becomes a dispute, and the karigar, who has the least power, waits weeks to be paid.

Tola replaces that with one digital record that both sides must agree to. Every important step needs a code from the other party, checked on the server. Every change is written to a tamper-evident ledger. Four assistants help with data entry, deadlines, fair-loss checks and settlement, but they only suggest. People decide, and every number comes from code.

**Who it is for.** Jewellers and karigars who have a smartphone and an internet connection. Tola is built to be easy for people who do not type much: voice entry, scale photos, picture-based screens and three languages. A karigar can also use a phone shared with his jeweller or a helper.

---

## The problem

![The problem](assets/readme/02-problem.png)

- Karigars hand-make about 55 percent of India's manufactured gold jewellery, and only 15 to 20 percent of manufacturing units are organised (World Gold Council).
- There are roughly 5 million karigars (trade estimate, Art of Jewellery, 2025).
- Tax tribunal orders (ITAT) show jewellers tracking gold issued to karigars in spreadsheets and vouchers, and a wastage claim questioned because no day-to-day loss records existed.

## Not digital paper

![Not digital paper](assets/readme/03-not-just-digital.png)

A digital notebook still lets one person edit the numbers. Tola changes who holds the power:

| Paper, WhatsApp, Excel | Tola |
|---|---|
| Anyone can change it later | Nothing changes unless both sides confirm with a code |
| The karigar has no proof | The karigar has his own account on his phone |
| Loss is argued at month end | Loss is checked on the day the piece returns |
| Payment happens when someone remembers | A 24-hour payment clock and a UPI link |
| Wedding dates are forgotten | Wedding orders come first, with early warnings |

---

## How it works

![Two-sided workflow](assets/readme/04-two-sided-workflow.png)

| Step | Jeweller | Karigar |
|---|---|---|
| 1. Give gold | Creates the slip by typing, speaking or photographing the scale | Receives it and confirms with a code |
| 2. Piece comes back | Weighs the piece and any scrap | Sees the wastage at once |
| 3. Not right? | Answers a counter-offer or dispute | Can ask for another percentage or raise a problem. Payment waits |
| 4. Both agree | Approves with a code | Approves with a code |
| 5. Pay on a clock | Gets the bill, a UPI link and a QR code, due in 24 hours | Sees that money is due |
| 6. Locked in | Anyone can press Check record | Confirms the money received with a code |

---

## The four assistants

![Four assistants](assets/readme/05-four-helpers.png)

| Assistant | What it does | Outcome |
|---|---|---|
| Scribe | Reads spoken or typed text, or a scale photo, and fills the slip for review | No typing, fewer mistakes |
| Watcher | Watches due dates, puts wedding orders first, warns the jeweller, karigar and customer | Early warnings for wedding orders |
| Fair-wastage | Compares the loss with the agreed percentage and past jobs, and explains it in plain words | Aims for fewer disputes |
| Settler | Checks the numbers, makes the bill, starts the 24-hour clock and prepares the UPI link | Payment tracked on a 24-hour clock |

Ground rules: AI suggests, both people decide, and every number comes from code. The AI can reword a verdict or a reminder; it never computes a figure or changes a decision. Every run is logged in the Agent Trace.

---

## Features

**Two-sided signing**
- Issue, karigar confirmation, return approval, settlement and payment receipt each need a 6-digit code from the right person.
- Codes are stored only as hashes, expire after 5 minutes, work once and allow 3 attempts.

**Fairness for the karigar**
- Counter-offer on wastage: the jeweller accepts or declines.
- Dispute flag: either side can raise one, settlement is blocked and the history is kept.
- Karigar Passport: delivered jobs, on-time percentage and average wastage. It is opt-in, revocable and shows no phone number or amounts.

**Payment**
- 24-hour payment clock, UPI link and QR code.
- The karigar confirms receipt with a code. If he has no UPI id saved, Tola asks for one and never guesses an address.

**Proof**
- Append-only ledger with SHA-256 hash-linked entries.
- Check record shows where a break happens. Settled slips carry an HMAC-signed receipt.
- Printable statements and CSV export.

**Trade details**
- Purity and fine weight, an agreed labour rate on each slip, and scrap reconciliation.
- Refiner link: recovered scrap stays pending until the jeweller acknowledges it with a code, and one lot cannot exceed 5 percent of the gold issued.
- Customer status link with no login, showing progress only.
- Several shops can share a karigar. Each shop sees only its own data.

**Easy to use**
- Picture-based job steps, a wastage meter and large touch targets.
- Voice entry in English, Hindi and Kannada, and scale-photo reading.
- English, Hindi and Kannada across the main screens.
- Installable web app. Drafts queue offline and sync later; signing needs a connection by design.
- Play demo guided tour in demo mode.

---

## Why people switch

![Why jewellers pay and karigars join](assets/readme/06-why-join.png)

## Impact and scale

![Impact and scale](assets/readme/07-impact-and-scale.png)

The revenue figure on the slide is an example, not a forecast: 1 percent of 5 million karigars is about 5,000 jewellers at 10 karigars each, which is about Rs 3 crore a year at the proposed Rs 499 a month.

---

## Security and trust

| Area | What Tola does |
|---|---|
| Server-side signing | The server checks the code, the signing party and slip ownership. The screen alone cannot approve anything |
| Ledger | Append-only, SHA-256 hash-linked. Editing, deleting or reordering an entry breaks the chain |
| Data isolation | Each shop sees only its own slips and karigars. A karigar sees only his own account |
| Login | PIN login with lockout after repeated failures, signed expiring sessions |
| Public links | Customer, refiner and Passport links use separate random tokens and show only whitelisted fields |
| AI safety | User text reaches the model inside data tags, the answer is validated, accusatory wording is rejected, a daily cap limits calls |
| Route coverage | A test discovers every API route and fails if one is left unclassified |

What it does not protect: whoever runs the database could rebuild the whole chain, so the ledger is tamper-evident, not tamper-proof. Publishing the latest ledger hash outside the server is on the roadmap. See [SECURITY.md](SECURITY.md) for the full account.

---

## Quick start

Requirements: Node.js 20 or later and npm.

```bash
git clone https://github.com/manishchandraraturi/Tola.git
cd Tola
npm install
```

Create a `.env` file in the project root:

```bash
DATABASE_URL="file:./db/custom.db"
AUTH_SECRET="any-long-random-string"
NEXT_PUBLIC_DEMO=1
DEMO_RESET_ENABLED=1
```

Create the database, load the demo data and start:

```bash
npm run db:push
npm run seed
npm run dev
```

Open http://localhost:3000.

**Demo logins:** jeweller PIN `1234`. Karigars: Ravi `1111`, Salma `2222`, Meena `3333`.

For a clean, fast run, build first: `npm run build` then `npm start`. To reset the demo data at any time: `npm run demo:reset`.

### Demo mode

| Setting | What it does |
|---|---|
| `NEXT_PUBLIC_DEMO=1` | Shows the 6-digit code on screen (no SMS is sent), the demo banner, the Play demo tour and the Karigar's phone switch. It is public and fixed at build time. Leave it unset for a real deployment |
| `DEMO_RESET_ENABLED=1` | Allows the reset and tamper demo tools. They also need a jeweller session and the typed word RESET |

### Optional AI keys

The app works with no AI keys. Each assistant has a deterministic rule path. To route an assistant through a hosted agent, add these to `.env`:

| Variable | Assistant |
|---|---|
| `LYZR_API_KEY` | Enables Lyzr |
| `LYZR_AGENT_ID` | Fair-wastage |
| `LYZR_AGENT_ID_SCRIBE` | Scribe |
| `LYZR_AGENT_ID_WATCHER` | Watcher |
| `LYZR_AGENT_ID_SETTLER` | Settler |
| `OPENAI_API_KEY` | Optional second path and scale-photo reading |
| `AI_DAILY_CAP` | Daily limit on paid AI calls (default 200) |

Order of use: Lyzr, then OpenAI, then the built-in rules. The Agent Trace shows which path ran.

### Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3000 |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Run all automated tests |
| `npm run lint` | ESLint |
| `npm run check:routes` | Route sanity check |
| `npm run db:push` / `db:migrate` / `db:generate` | Database tasks |
| `npm run seed` | Load demo data into an empty database |
| `npm run demo:reset` | Wipe and reload the demo data |
| `npm run build:pg` | Production build against PostgreSQL |

---

## Quality

- More than 400 automated tests cover the ledger (tampering, reordering, deletion), authentication and privacy, cross-shop isolation, code expiry and reuse, payments, refiner scrap, fair-wastage bands, AI cache, cap and prompt-injection defence, translation parity and offline signature gating.
- TypeScript and ESLint report no errors.

## Tech stack

| Layer | Choice |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript |
| Interface | Tailwind CSS 4, shadcn/ui, a hand-drawn Sketch Notebook style |
| Data | Prisma with SQLite for the prototype. A PostgreSQL schema is generated for production |
| AI | Lyzr agents, an OpenAI-compatible fallback and deterministic rules |
| Validation and tests | Zod, Vitest, ESLint |

## Project structure

```
src/app/api/        auth, slips, ledger, agents, otp, payments, refiner
src/lib/            tola.ts (ledger and maths), auth.ts, otp.ts, i18n.ts, llm.ts, agents.ts
src/components/tola dashboard, karigar view, give-gold flow, job stepper, Sketch UI
prisma/             schema, migrations, seed script
tests/              Vitest suites
assets/readme/      README images
```

---

## Status today and what comes next

![Status and next steps](assets/readme/08-status-and-next.png)

**Working now.** Two-sided signing, counter-offer, dispute, the 24-hour payment clock, the ledger check and signed receipts, the four assistants, the customer and refiner links, the Karigar Passport, English, Hindi and Kannada, and offline drafts.

**Simulated in the demo.** SMS and WhatsApp delivery (messages appear in an in-app outbox), the UPI payout itself (Tola builds the link and records the reference but does not move money), the sample data and the wastage benchmark ranges.

**Not built yet.** A public production deployment on PostgreSQL, WhatsApp Business delivery, staff and helper logins, more languages, publishing the ledger hash outside the server, loan partners for the Passport, and a pilot with real jewellers and karigars. No field survey is claimed.

## Documents

[SECURITY.md](SECURITY.md) | [DEPLOYMENT.md](DEPLOYMENT.md) | [DEMO_SCRIPT.md](DEMO_SCRIPT.md) | [SLIDE_TRACEABILITY.md](SLIDE_TRACEABILITY.md)

## Sources

World Gold Council (jewellery market structure, India); ITAT orders (Sanghi Jewellers; SCG Exports and Sumatichand Gouti Jewellers); West Bengal Authority for Advance Ruling (Aabhushan Jewellers); Art of Jewellery, October 2025 (karigar estimate); IndiaMART and G2 listings of existing jeweller software.

---

<div align="center">

Every gram, one record, two signatures.

</div>
