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
