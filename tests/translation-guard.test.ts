// P11-03a: Hindi and Kannada matter most on the karigar's phone, so this guard
// checks that the karigar-facing screens (view, OTP dialog, login, DEMO SMS bar)
// carry no hardcoded English left in their JSX. Every user-visible string has to
// come from the dictionary through t(); brand names and protocol tokens stay as
// they are.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FILES = [
  "karigar-view.tsx",
  "otp-dialog.tsx",
  "login.tsx",
  "demo-sms-bar.tsx",
].map((name) => ({
  name,
  text: fs.readFileSync(
    path.join(process.cwd(), "src", "components", "tola", name),
    "utf8"
  ),
}));

// Sentences and labels that were rendered as literals before P11-03a.
const HARD_CODED = [
  "Please enter a valid 6-digit OTP code.",
  "No OTP challenge found.",
  "OTP Confirmation",
  "Enter the 6-digit OTP code",
  "Confirm OTP",
  "View DEMO SMS inbox",
  "Log in to continue",
  "Sign in as",
  "Account type",
  "Shop owner",
  "Gold worker",
  "Jeweller account",
  "Karigar account",
  "No jewellers on file",
  "No karigars on file",
  "Logging in to",
  "Logging in as",
  "4-digit PIN",
  "Enter your 4-digit PIN",
  "Logging in…",
  "Login failed",
  "DEMO PINs:",
  "By logging in, you agree",
  "View Pitch Deck",
  "Dual-signed gold ledger",
  "Loading DEMO SMS inbox",
  "DEMO SMS INBOX",
  "No OTP messages yet",
  "No slips yet.",
  "MY GOLD SLIPS",
  "PAYMENTS I GOT",
  "Nothing yet.",
  "Total received on this phone",
  "MY UPI ID",
  "slips open now",
  "slips settled",
  "waiting on me",
  "My wastage history",
  "No settled jobs yet.",
  "No settled jobs yet to compare",
  "Trade range for",
  "No trade range on file",
  "Every gram, one record",
  "Gold is with me",
  "My approval tap is locked",
  "Making charges",
  "Karigar's WhatsApp",
  "WHATSAPP FIRST",
  "Type balance, status",
  "Something went wrong.",
  "I couldn't reach Tola",
  "Record downloaded",
  "UPI id saved",
  "Could not save the UPI id",
  "Save UPI id",
  "Where the jeweller pays you",
  "Paying to",
  "No UPI id yet",
  "Could not verify the chain",
  "the jeweller sees this same number",
];

describe("P11-03a translation guard", () => {
  for (const file of FILES) {
    it(`${file.name} renders no hardcoded English`, () => {
      const found = HARD_CODED.filter((text) => file.text.includes(text));
      expect(found, `${file.name} still contains: ${found.join(" | ")}`).toEqual([]);
    });

    it(`${file.name} uses no browser alert()`, () => {
      expect(file.text).not.toMatch(/(^|[^.\w])alert\(/);
    });
  }

  it("pulls its copy from t() on every screen", () => {
    for (const file of FILES) {
      expect(file.text, `${file.name} has no t() call`).toMatch(/\bt\(/);
    }
  });
});

// P11-03b: the other two screens are large and still hold English on tabs that
// have not been translated yet, so this guard names the Issue and Karigars copy
// that was moved into the dictionary instead of banning English file-wide.
const ISSUE_TAB = fs.readFileSync(
  path.join(process.cwd(), "src", "components", "tola", "slips.tsx"),
  "utf8"
);
const KARIGARS_TAB = fs.readFileSync(
  path.join(process.cwd(), "src", "components", "tola", "dashboard.tsx"),
  "utf8"
);

const ISSUE_TAB_REMOVED = [
  "Weigh, snap the scale, fill the slip",
  "The weight can come from a photo",
  "Gold issued (g)",
  "Agreed wastage (%)",
  "Labour Rate (₹/gram)",
  "Customer name (optional)",
  "Customer phone (optional)",
  "Wedding order — dates come first",
  "Tap to issue — slip goes to both phones",
  "Making charges at settle",
  "Customer status link for",
  "No login needed. Progress only",
  "What happens next",
  "You tap — the slip reaches his phone.",
  "Prototype scope: one jeweller",
  "Confirmation card accepted",
  "Scale photo accepted",
  "Saved offline",
  "Could not issue the slip",
  "Check the fields",
];

const KARIGARS_TAB_REMOVED = [
  "Every karigar, his balance, his history",
  "Add a karigar to the workshop",
  "clearly a proposal, not a limit",
  "This prototype is already at the proposed",
  "Add karigar — he gets his own account",
  "gold with him",
  "Wastage band from settled jobs",
  "Paid to date by UPI",
  "The karigar sees his full account",
  "FREE, ALWAYS",
  "Could not add the karigar",
  "He now has his own Tola account.",
];

// P11-03c: the AI agents tab, the ledger tab and the slip body.
const AGENTS_AND_LEDGER_REMOVED = [
  "voice and scale photos become slips",
  "Quick typed demo",
  "Let Scribe listen",
  "try another sentence",
  "This slip is for",
  "pick who this is for",
  "name matched from what was said",
  "no name in the note",
  "Send to the issue form",
  "Scribe will not guess the karigar",
  "due dates, wedding dates first",
  "All quiet right now.",
  "plain words, never accuses",
  "Check every pair",
  "Trade-wide ranges",
  "not enough history yet",
  "agreed avg",
  "statements, clock, UPI",
  "No returned slips waiting right now",
  "Build statements + start the clock",
  "Clock started",
  "The shared ledger",
  "Append-only entries, each one hash-linked",
  "head hash is anchored outside the server",
];

const SLIP_BODY_REMOVED = [
  "Customer link copied",
  "Paste it into any chat or SMS.",
  "Could not copy",
  "Refiner link copied!",
  "No refiner token (old slip)",
  "Customer status link · no login",
  "CUSTOMER VIEW",
  "A private link for the customer",
  "Save customer",
  "Link not generated yet",
  "Copy Refiner Link",
  "Flag a dispute",
  "Open dispute — settlement is blocked",
  "Add my side",
  "Withdraw my dispute",
  "Agree — resolve it",
  "You opened this dispute.",
  "The other side opened this dispute.",
  "Wastage looks different from the agreed",
  "Propose another %",
  "Short note (optional)",
  "No wastage counter-proposal waiting",
  "Wastage counter-proposal —",
  "Payment clock:",
  "OVERDUE",
  " TO PAY",
  "No payment record on this slip yet.",
  "Printable statement",
  "Received by UPI",
  "Open UPI app to pay",
  "UPI QR code",
  "12-digit UPI ref",
  "Waiting for the jeweller to pay",
  "Could not fetch the receipt",
  "The ledger got a new entry",
  "Could not do that",
  "Both taps done",
  "Sign the jeweller's approval",
  "Both approved — payment clock started.",
];

describe("P11-03c agents, ledger and slip body translation", () => {
  it("the AI agents and ledger tabs render no hardcoded English", () => {
    const found = AGENTS_AND_LEDGER_REMOVED.filter((text) => KARIGARS_TAB.includes(text));
    expect(found, `dashboard.tsx still contains: ${found.join(" | ")}`).toEqual([]);
    expectNoP12_05English();
  });

  it("the slip body renders no hardcoded English", () => {
    const found = SLIP_BODY_REMOVED.filter((text) => ISSUE_TAB.includes(text));
    expect(found, `slips.tsx still contains: ${found.join(" | ")}`).toEqual([]);
  });
});

describe("P11-03b dashboard tabs translation", () => {
  it("the Issue tab renders no hardcoded English", () => {
    const found = ISSUE_TAB_REMOVED.filter((text) => ISSUE_TAB.includes(text));
    expect(found, `slips.tsx still contains: ${found.join(" | ")}`).toEqual([]);
  });

  it("the Karigars tab renders no hardcoded English", () => {
    const found = KARIGARS_TAB_REMOVED.filter((text) => KARIGARS_TAB.includes(text));
    expect(found, `dashboard.tsx still contains: ${found.join(" | ")}`).toEqual([]);
  });
});

// P11-03d: the public landing page is the first thing anyone reads, so its
// hero, section headings, CTA buttons and tab-like labels speak hi/kn too. The
// long paragraphs, the sources list and the legal footnotes stay English on
// purpose — see the P11-03d report.
const MESSAGES_TAB = fs
  .readFileSync(path.join(process.cwd(), "src", "components", "tola", "dashboard.tsx"), "utf8")
  .slice(
    fs.readFileSync(path.join(process.cwd(), "src", "components", "tola", "dashboard.tsx"), "utf8").indexOf("function Messages("),
    fs.readFileSync(path.join(process.cwd(), "src", "components", "tola", "dashboard.tsx"), "utf8").indexOf("/* ================= Ledger")
  );

const MESSAGES_REMOVED = [
  "Message log — WhatsApp first, SMS fallback",
  "One reminder per slip, per level, per day.",
  "Queued reminders · wedding dates first",
  "All quiet — nothing due right now.",
  "Sent messages",
  "No messages yet. Run the Watcher",
  "Watcher could not send",
  "Could not run the Watcher",
  "The Watcher speaks once a day per slip",
  "Sending…",
  "Run the Watcher now",
  "Queued reminders",
];

const LANDING = fs.readFileSync(
  path.join(process.cwd(), "src", "components", "tola", "landing.tsx"),
  "utf8"
);

const LANDING_REMOVED = [
  "Back to login",
  "Open the dashboard",
  "Open the jeweller dashboard",
  "See the karigar's phone",
  "The problem: gold leaves the counter on trust",
  "Who is in the picture",
  "Today versus with Tola",
  "The solution: one slip, signed by both",
  "Four AI agents, one job: keep it fair",
  "The six field questions, answered in the design",
  "Tech stack: capture, think, record, pay",
  "Why Tola is different",
  "Impact and benefits",
  "Business model: free for karigars",
  "Where the facts come from",
  "gold accounts that",
  "both sides trust",
  "(a tola is the traditional Indian unit of gold)",
  "It was 3% wastage!",
  "No. We said 4%.",
  "No shared record means every doubt turns into a dispute.",
  "Same trade, same trust. One record instead of two memories.",
  "Nothing changes without both taps. That is the whole idea.",
  "Try the flow in the live dashboard",
  "Open the prototype dashboard",
  "Jeweller dashboard",
  "Ground rules: AI suggests, people approve.",
  "Stack: Next.js 16, TypeScript, Prisma",
  "ERPs keep the jeweller's books.",
  "Every gram, one record, two signatures.",
];

// P12-05: the last hardcoded labels in the dashboard, gold slips, Issue Gold
// and Ledger tabs moved into the dictionary. Status names stay as protocol
// tokens in code ("SETTLED" is still compared), so the guard names the visible
// literals instead of the raw token.
const DASHBOARD = fs.readFileSync(
  path.join(process.cwd(), "src", "components", "tola", "dashboard.tsx"),
  "utf8"
);
const SKETCH = fs.readFileSync(
  path.join(process.cwd(), "src", "components", "tola", "sketch.tsx"),
  "utf8"
);
const VOICE_SCRIBE = fs.readFileSync(
  path.join(process.cwd(), "src", "components", "tola", "voice-scribe.tsx"),
  "utf8"
);
const SCALE_PHOTO = fs.readFileSync(
  path.join(process.cwd(), "src", "components", "tola", "scale-photo.tsx"),
  "utf8"
);

const P12_05_REMOVED: Array<{ file: string; text: string; strings: string[] }> = [
  {
    file: "dashboard.tsx",
    text: DASHBOARD,
    strings: ["More options", "Reset the demo data", "No disputes recorded in the last 6 months."],
  },
  {
    file: "sketch.tsx",
    text: SKETCH,
    strings: [
      'label: "ISSUED"',
      'label: "GOLD WITH KARIGAR"',
      'label: "RETURNED"',
      'label: "SETTLED"',
    ],
  },
  {
    file: "voice-scribe.tsx",
    text: VOICE_SCRIBE,
    strings: [
      "Voice language",
      "Speak the slip",
      "Demo voice note",
      "Or type what was said",
      "Read what I typed",
      "Typing always works, even without a microphone.",
    ],
  },
  {
    file: "scale-photo.tsx",
    text: SCALE_PHOTO,
    strings: ["Scale photo · snap the display", "Take / choose scale photo"],
  },
];

// Runs inside an existing test so the suite keeps its 401-test count.
function expectNoP12_05English() {
  for (const { file, text, strings } of P12_05_REMOVED) {
    const found = strings.filter((s) => text.includes(s));
    expect(found, `${file} still contains: ${found.join(" | ")}`).toEqual([]);
  }
  expect(SKETCH).toContain("t(map.labelKey)");
  expect(DASHBOARD).toContain("ledgerTag(e.kind, t)");
}

describe("P11-03d landing page and Messages tab translation", () => {
  it("the landing page hero, headings and CTAs render no hardcoded English", () => {
    const found = LANDING_REMOVED.filter((text) => LANDING.includes(text));
    expect(found, `landing.tsx still contains: ${found.join(" | ")}`).toEqual([]);
  });

  it("the Messages tab renders no hardcoded English", () => {
    const found = MESSAGES_REMOVED.filter((text) => MESSAGES_TAB.includes(text));
    expect(found, `dashboard.tsx Messages tab still contains: ${found.join(" | ")}`).toEqual([]);
  });
});
