// P12 tests: 100% key parity across English, Hindi and Kannada, plus the
// English fallback that keeps the UI readable if a translation is ever missing.
import { describe, expect, it } from "vitest";
import {
  LANGUAGE_OPTIONS,
  LANGUAGES,
  dictionaries,
  dictionaryKeys,
  isLanguage,
  translate,
  translateFrom,
  type TranslationKey,
} from "@/lib/i18n";

describe("dictionary parity", () => {
  it("has exactly the same keys in en, hi and kn", () => {
    const english = Object.keys(dictionaries.en).sort();

    expect(english.length).toBeGreaterThan(40);
    for (const language of LANGUAGES) {
      expect(Object.keys(dictionaries[language]).sort()).toEqual(english);
    }
  });

  it("has zero empty or placeholder translations", () => {
    for (const language of LANGUAGES) {
      for (const key of dictionaryKeys) {
        const value = dictionaries[language][key];
        expect(value.trim().length, `${language} · ${key}`).toBeGreaterThan(0);
        expect(value).not.toMatch(/TODO|FIXME|\?\?\?/);
      }
    }
  });

  it("actually translates the core terms instead of copying English", () => {
    for (const key of [
      "nav.overview",
      "nav.slips",
      "nav.issue",
      "common.jeweller",
      "common.karigar",
      "common.issue",
      "common.return",
      "common.settle",
      "common.approved",
      "common.pending",
      "common.dueDate",
      "common.weight",
      "common.purity",
      "common.wastage",
      "common.wedding",
      "karigar.balance",
    ] as TranslationKey[]) {
      expect(dictionaries.hi[key], `hi · ${key}`).not.toBe(dictionaries.en[key]);
      expect(dictionaries.kn[key], `kn · ${key}`).not.toBe(dictionaries.en[key]);
    }
  });

  it("keeps proper names and the brand stable", () => {
    expect(dictionaries.hi["app.name"]).toBe("Tola");
    expect(dictionaries.kn["app.name"]).toBe("Tola");
  });
});

describe("language selection", () => {
  it("offers the three switcher labels requested on the slide", () => {
    expect(LANGUAGE_OPTIONS.map((option) => option.short)).toEqual(["EN", "हिंदी", "ಕನ್ನಡ"]);
    expect(LANGUAGE_OPTIONS.map((option) => option.id)).toEqual(["en", "hi", "kn"]);
  });

  it("only accepts known language codes", () => {
    expect(isLanguage("en")).toBe(true);
    expect(isLanguage("hi")).toBe(true);
    expect(isLanguage("kn")).toBe(true);
    expect(isLanguage("ta")).toBe(false);
    expect(isLanguage(null)).toBe(false);
  });
});

describe("translate", () => {
  it("returns the chosen language", () => {
    expect(translate("en", "common.issue")).toBe("Issue");
    expect(translate("hi", "common.issue")).toBe("जारी करें");
    expect(translate("kn", "common.issue")).toBe("ನೀಡಿ");
  });

  it("interpolates counts in every language", () => {
    expect(translate("en", "offline.title", { count: 3 })).toBe(
      "Offline: 3 actions waiting to sync"
    );
    expect(translate("hi", "common.daysLeft", { days: 5 })).toContain("5");
    expect(translate("kn", "common.daysLeft", { days: 5 })).toContain("5");
  });

  it("falls back to English when a translation is missing", () => {
    const missing = translateFrom({}, dictionaries.en, "common.issue");
    expect(missing).toBe(dictionaries.en["common.issue"]);

    const empty = translateFrom({ "common.issue": "" }, dictionaries.en, "common.issue");
    expect(empty).toBe(dictionaries.en["common.issue"]);
  });

  it("falls back to the key itself when even English is missing", () => {
    const unknown = "not.a.real.key" as TranslationKey;
    expect(translateFrom({}, {}, unknown)).toBe("not.a.real.key");
    expect(translate("hi", unknown)).toBe("not.a.real.key");
  });
});

describe("plain words on user screens (P13-01)", () => {
  it("keeps banned jargon out of English copy outside Proof and Helpers logs", () => {
    const banned = ["\\bhash\\b", "\\bledger\\b", "\\bchain\\b", "\\bpayload\\b", "append-only", "the deck", "the plan", "\\bOTP\\b", "\\bDEMO\\b", "\\bagent\\b"];
    const exempt = (key: string) =>
      key.startsWith("ledger.") ||
      key.startsWith("trace.") ||
      key.startsWith("agents.") ||
      key.startsWith("goldie.");
    for (const [key, value] of Object.entries(dictionaries.en)) {
      if (exempt(key)) continue;
      for (const word of banned) {
        expect(value, `${key} contains ${word}`).not.toMatch(new RegExp(word, "i"));
      }
    }
  });
});

// P9-09: the OTP, passport, agent-trace and offline-gate copy named in the audit.
describe("feature copy from P9", () => {
  const FEATURE_KEYS: TranslationKey[] = [
    "action.approve",
    "action.confirm",
    "action.pay",
    "action.logout",
    "dash.karigarCount",
    "offline.signature_disabled",
    "payment.saveRef",
    "otp.sent",
    "otp.sentHint",
    "otp.demoCode",
    "otp.enter",
    "otp.rejected",
    "otp.sendFailed",
    "otp.challengeFailed",
    "otp.confirmReceipt",
    "otp.received",
    "passport.share",
    "passport.turnOff",
    "passport.public",
    "passport.privacy",
    "passport.downloadRecord",
    "passport.off",
    "passport.offHint",
    "passport.copied",
    "passport.copiedHint",
    "passport.on",
    "passport.onHint",
    "passport.failed",
    "trace.title",
    "trace.subtitle",
    "trace.empty",
    "trace.runs",
    "trace.runOne",
    "trace.agent",
    "trace.provider",
    "trace.latency",
    "trace.fallback",
    "trace.saw",
    "trace.when",
    "trace.modelUsed",
    "trace.ruleUsed",
  ];

  it("defines every new key in all three dictionaries", () => {
    for (const key of FEATURE_KEYS) {
      for (const language of LANGUAGES) {
        expect(dictionaries[language][key], `${language} · ${key}`).toBeTruthy();
      }
    }
  });

  it("translates the signature gate instead of pasting the English sentence", () => {
    const english = dictionaries.en["offline.signature_disabled"];
    expect(english).toBe("Internet required for signatures.");
    expect(dictionaries.hi["offline.signature_disabled"]).not.toBe(english);
    expect(dictionaries.kn["offline.signature_disabled"]).not.toBe(english);
  });

  it("interpolates the agent-trace run count in every language", () => {
    expect(translate("en", "trace.runs", { count: 4 })).toBe("4 runs");
    expect(translate("hi", "trace.runs", { count: 4 })).toContain("4");
    expect(translate("kn", "trace.runs", { count: 4 })).toContain("4");
  });
});
