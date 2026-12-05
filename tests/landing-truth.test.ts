// P11-02: the landing page is the public pitch, so every claim on it has to be
// true of this repository. These guards keep the old Python/FastAPI/Bhashini
// stack line and the single-shop scope from creeping back in. P11-03d moves the
// landing copy into i18n; this test moves with it.
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const LANDING = path.join(process.cwd(), "src", "components", "tola", "landing.tsx");
const content = fs.readFileSync(LANDING, "utf8");

describe("P11-02 landing page truth", () => {
  it("does not claim a backend stack that is not in this repo", () => {
    expect(content).not.toMatch(/FastAPI/);
    expect(content).not.toMatch(/Bhashini/);
    expect(content).not.toMatch(/Python,/);
  });

  it("does not claim the WhatsApp Business API or Whisper, which are not built", () => {
    expect(content).not.toMatch(/WhatsApp Business API/);
    expect(content).not.toMatch(/Whisper/);
  });

  it("does not describe the prototype as one jeweller with three karigars", () => {
    expect(content).not.toMatch(/one jeweller and three karigars/);
  });

  it("is stored with LF line endings", () => {
    expect(content).not.toMatch(/\r/);
  });
});
