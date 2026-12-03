// P9-04: concurrency. Slip numbers and the hash chain have to stay correct when
// requests overlap, not just when they queue politely behind the UI. Also covers
// P9-03b: the OTP request route has to accept the acknowledge-scrap purpose.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  const tmp = process.env.TEMP ?? process.env.TMP ?? "/tmp";
  const file = `${tmp}/tola-concurrency-${process.pid}-${Date.now()}.db`.replace(/\\/g, "/");
  // P10-05 (N10): 20 simultaneous mutations used to lock the file and die as
  // P1008 Socket timeout. One connection plus WAL and a busy timeout (applied
  // in beforeAll) makes the writes queue instead of colliding.
  return { url: `file:${file}?connection_limit=1&socket_timeout=60` };
});

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: hoisted.url } } });
  return { db };
});

import { db } from "@/lib/db";
import { reseed, appendLedger, verifyLedgerChain } from "@/lib/tola";
import { signSession } from "@/lib/auth";
import { POST as createSlip } from "@/app/api/slips/route";
import { POST as requestOtp } from "@/app/api/otp/request/route";

const dbFile = hoisted.url.replace(/^file:/, "").split("?")[0];

const seeded = { jewellerId: "", karigarId: "", slipId: "" };
const jewellerCookie = () => `tola_session=${signSession({ role: "jeweller", jewellerId: seeded.jewellerId })}`;

/** One slip tap, with its own idempotency key: 20 independent mutations. */
function issueRequest(index: number) {
  return new NextRequest("http://localhost/api/slips", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: jewellerCookie(),
      "Idempotency-Key": `concurrency-slip-${index}-${process.pid}`,
    },
    body: JSON.stringify({
      karigarId: seeded.karigarId,
      weightGrams: 5 + index,
      purity: "22K",
      job: `Concurrency job ${index}`,
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString(),
      wastageAgreedPct: 3,
    }),
  });
}

beforeAll(async () => {
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"],
    { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: hoisted.url }, stdio: "pipe" }
  );

  // P10-05 (N10): WAL is stored in the database file, so this covers every
  // connection; busy_timeout covers the single connection this client uses.
  await db.$queryRawUnsafe(`PRAGMA journal_mode=WAL;`);
  await db.$queryRawUnsafe(`PRAGMA busy_timeout=10000;`);

  await reseed(db);

  seeded.jewellerId = (
    await db.jeweller.findFirstOrThrow({ where: { name: "Sri Lakshmi Jewellers" } })
  ).id;
  seeded.karigarId = (await db.karigar.findFirstOrThrow({ where: { name: "Ravi Kumar" } })).id;
  seeded.slipId = (await db.slip.findFirstOrThrow({ where: { number: 214 } })).id;
}, 120_000);

afterAll(async () => {
  await db.$disconnect();
  if (fs.existsSync(dbFile)) fs.rmSync(dbFile, { force: true });
});

describe("P9-04 concurrency", () => {
  it(
    "gives 20 overlapping slip taps distinct, contiguous numbers",
    async () => {
      const before = await db.slip.count();

      // allSettled, not all: a straggler must finish (or fail) here rather than
      // keep writing while the next test counts the ledger.
      const settled = await Promise.allSettled(
        Array.from({ length: 20 }, (_, index) => createSlip(issueRequest(index)))
      );
      expect(settled.every((result) => result.status === "fulfilled")).toBe(true);
      const responses = settled.map((result) =>
        result.status === "fulfilled" ? result.value : null
      );

      // P2002 is retried inside the route, so no tap may fall over. A dropped
      // connection here would surface as null and fail this line, not be swallowed.
      const statuses = responses.map((res) => res?.status ?? 0);
      const bodies = (await Promise.all(
        responses.map((res) => res!.json())
      )) as Array<{ slip?: { id: string; number: number }; error?: string }>;
      const refusals = bodies.filter((_, index) => statuses[index] !== 200);
      expect(statuses, JSON.stringify(refusals)).toEqual(
        Array.from({ length: 20 }, () => 200)
      );
      const numbers = bodies
        .map((body) => body.slip!.number)
        .sort((a, b) => a - b);

      expect(new Set(numbers).size).toBe(20);
      const first = numbers[0];
      expect(numbers).toEqual(Array.from({ length: 20 }, (_, index) => first + index));

      // Every tap really landed in the database, with its own row.
      expect(await db.slip.count()).toBe(before + 20);
      expect(new Set(bodies.map((body) => body.slip!.id)).size).toBe(20);
    },
    120_000
  );

  it(
    "keeps the ledger chain contiguous under 20 simultaneous appends",
    async () => {
      const before = await db.ledgerEntry.count();

      await Promise.all(
        Array.from({ length: 20 }, (_, index) =>
          appendLedger({ kind: "TEST", text: `Parallel ledger entry ${index}` })
        )
      );

      const entries = await db.ledgerEntry.findMany({ orderBy: { seq: "asc" } });
      expect(entries.length).toBe(before + 20);
      // Contiguous seqs, linked hashes, nothing reordered or lost.
      expect(verifyLedgerChain(entries)).toEqual({ ok: true, checked: before + 20 });
    },
    120_000
  );
});

describe("P9-03b acknowledge-scrap OTP purpose", () => {
  it("accepts an OTP request for acknowledge-scrap", async () => {
    const res = await requestOtp(
      new NextRequest("http://localhost/api/otp/request", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: jewellerCookie() },
        body: JSON.stringify({ purpose: "acknowledge-scrap", targetId: seeded.slipId }),
      })
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; challengeId: string };
    expect(body.ok).toBe(true);

    const challenge = await db.otpChallenge.findUniqueOrThrow({
      where: { id: body.challengeId },
    });
    expect(challenge.purpose).toBe("acknowledge-scrap");
    // P10-02b: the actor string carries the shop id.
    expect(challenge.actor.startsWith("jeweller:")).toBe(true);
    expect(challenge.targetId).toBe(seeded.slipId);
  });
});
