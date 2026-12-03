// Integration tests for the hash-linked ledger.
// They run against a throwaway SQLite database created with `prisma db push`,
// so the real reseed/appendLedger/verify code paths are exercised end to end.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { appendLedger, hashChain, reseed, verifyLedgerChain, signReceipt, verifyReceipt } from "@/lib/tola";

let dir = "";
let client: PrismaClient;

function chain() {
  return client.ledgerEntry.findMany({ orderBy: { seq: "asc" } });
}

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "tola-ledger-"));
  const url = `file:${path.join(dir, "ledger.db").replace(/\\/g, "/")}`;
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"],
    { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" }
  );
  client = new PrismaClient({ datasources: { db: { url } } });
}, 120_000);

afterAll(async () => {
  await client?.$disconnect();
  if (dir) fs.rmSync(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  await reseed(client);
});

describe("ledger chain integrity", () => {
  it("a clean seed verifies OK", async () => {
    const entries = await chain();
    expect(entries.length).toBeGreaterThan(1);
    const result = verifyLedgerChain(entries);
    expect(result.ok).toBe(true);
    expect(result.checked).toBe(entries.length);
  });

  it("changing any entry's text breaks the chain at that seq", async () => {
    const entries = await chain();
    const target = entries[Math.floor(entries.length / 2)];
    await client.ledgerEntry.update({
      where: { seq: target.seq },
      data: { text: `${target.text} (edited)` },
    });
    const result = verifyLedgerChain(await chain());
    expect(result.ok).toBe(false);
    expect(result.brokenAtSeq).toBe(target.seq);
  });

  it("deleting a middle entry breaks the chain", async () => {
    const entries = await chain();
    const middle = entries[Math.floor(entries.length / 2)];
    await client.ledgerEntry.delete({ where: { seq: middle.seq } });
    const result = verifyLedgerChain(await chain());
    expect(result.ok).toBe(false);
    expect(result.checked).toBeLessThan(middle.seq);
  });

  it("reordering two entries breaks the chain", async () => {
    const entries = await chain();
    const a = entries[2];
    const b = entries[3];
    await client.$transaction([
      client.ledgerEntry.update({ where: { seq: a.seq }, data: { seq: -1 } }),
      client.ledgerEntry.update({ where: { seq: b.seq }, data: { seq: a.seq } }),
      client.ledgerEntry.update({ where: { seq: -1 }, data: { seq: b.seq } }),
    ]);
    const result = verifyLedgerChain(await chain());
    expect(result.ok).toBe(false);
    expect(result.brokenAtSeq).toBe(a.seq);
  });

  it("changing the actor on an entry breaks the chain too", async () => {
    const entries = await chain();
    const target = entries[4];
    await client.ledgerEntry.update({
      where: { seq: target.seq },
      data: { actor: "system" },
    });
    expect(verifyLedgerChain(await chain()).brokenAtSeq).toBe(target.seq);
  });

  it("entries appended after a reseed still verify", async () => {
    const before = verifyLedgerChain(await chain());
    await appendLedger(
      { kind: "NOTE", text: "A fresh note written after the reseed.", actor: "jeweller" },
      client
    );
    const after = verifyLedgerChain(await chain());
    expect(after.ok).toBe(true);
    expect(after.checked).toBe(before.checked + 1);
  });
});

// Test: mixed v1/v2 chain verification.
it("verifyLedgerChain handles mixed v1 and v2 entries", async () => {
  // Append a v2 entry using appendLedger (sets hashVersion: 2, includes proof).
  await appendLedger({
    kind: "NOTE",
    text: "V2 test entry with proof",
    actor: "jeweller",
  }, client);

  const entries = await chain();
  // All seeded entries are v1 (pipe-format hashes, no proof).
  // verifyLedgerChain should handle both v1 and v2 entries transparently.
  const result = verifyLedgerChain(entries);
  expect(result.ok).toBe(true);
  expect(result.checked).toBe(entries.length);
});

// P3-01 (b): the queue serialises 20 concurrent appends into one contiguous chain.
describe("P3-01 (b) in-process queue", () => {
  it("serializes 20 simultaneous appends into one contiguous chain", async () => {
    const before = await chain();

    const written = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        appendLedger({
          kind: "NOTE",
          text: `Parallel note ${i + 1} written at the same instant.`,
          actor: "jeweller",
        }, client)
      )
    );

    expect(written).toHaveLength(20);

    const after = await chain();
    expect(after.length).toBe(before.length + 20);
    // No gaps and no duplicates: seq is exactly 1..n, in order.
    expect(after.map((e) => e.seq)).toEqual(after.map((_, i) => i + 1));
    expect(new Set(written.map((e) => e.seq)).size).toBe(20);

    const verify = verifyLedgerChain(after);
    expect(verify.ok).toBe(true);
    expect(verify.checked).toBe(after.length);
  });
});

// P3-03: test signReceipt and verifyReceipt, then assert tampering breaks verification.
it("signReceipt and verifyReceipt, tampering breaks verification", () => {
  const secret = process.env.AUTH_SECRET ?? "tola-dev-secret-change-me";

  // Sign a receipt payload.
  const payload = { slipNumber: 211, headSeq: 5, headHash: "abc123", issuedAt: new Date().toISOString() };
  const signature = signReceipt(payload, secret);
  expect(typeof signature).toBe("string");
  expect(signature.length).toBe(64); // SHA-256 hex.

  // Verify the same signature.
  expect(verifyReceipt(payload, signature, secret)).toBe(true);

  // Tamper with one field and verify fails.
  const tampered = { ...payload, headHash: "zzzzzzzz" };
  expect(verifyReceipt(tampered, signature, secret)).toBe(false);
});
