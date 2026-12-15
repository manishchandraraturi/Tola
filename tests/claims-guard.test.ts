import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dictionaries } from "@/lib/i18n";

const BANNED_PHRASES = [
  "no late",
  "cannot be cheated",
  "never late",
  "nothing can change",
  "never accuses",
  "guarantee",
  "100%",
  "zero disputes",
  "instantly",
  "no more",
  "eliminate",
  "foolproof",
  "cannot be",
  "no arguments",
];

const KEPT_ON_PURPOSE = [
  "Free for karigars, always",
  "Typing always works",
];

function stripKept(text: string): string {
  let out = text;
  for (const kept of KEPT_ON_PURPOSE) {
    out = out.split(kept).join("");
  }
  return out;
}

describe("P16-03 claims guard", () => {
  it("contains zero banned absolute phrases in dictionaries.en", () => {
    const violations: string[] = [];
    for (const [key, value] of Object.entries(dictionaries.en)) {
      const cleaned = stripKept(value).toLowerCase();
      for (const phrase of BANNED_PHRASES) {
        if (cleaned.includes(phrase)) {
          violations.push(`${key}: "${phrase}"`);
        }
      }
    }
    expect(violations).toEqual([]);
  });

  it("contains zero banned absolute phrases in landing.tsx", () => {
    const landingPath = path.join(process.cwd(), "src", "components", "tola", "landing.tsx");
    const source = stripKept(fs.readFileSync(landingPath, "utf8")).toLowerCase();
    const hits = BANNED_PHRASES.filter((phrase) => source.includes(phrase));
    expect(hits).toEqual([]);
  });
});
