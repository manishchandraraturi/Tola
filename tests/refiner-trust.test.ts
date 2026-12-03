// P9-03: refiner trust. The refiner link is public, so its claims are evidence
// only after the jeweller acknowledges them with an OTP. These run the real
// refiner, return and acknowledge handlers against a throwaway SQLite database.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  const tmp = process.env.TEMP ?? process.env.TMP ?? "/tmp";
  const file = `${tmp}/tola-refiner-${process.pid}-${Date.now()}.db`.replace(/\\/g, "/");
  return { url: `file:${file}` };
});

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: hoisted.url } } });
  return { db };
});

import { db } from "@/lib/db";
import { reseed, computeWastage } from "@/lib/tola";
import { signSession } from "@/lib/auth";
import { createOtpChallenge } from "@/lib/otp";
import { POST as refinerClaim } from "@/app/api/refiner/route";
import { POST as returnSlip } from "@/app/api/slips/[id]/return/route";
import { POST as acknowledgeScrap } from "@/app/api/slips/[id]/acknowledge-scrap/route";

const dbFile = hoisted.url.replace(/^file:/, "");

// lib/otp.ts keeps its purpose union closed for this task; the new purpose is
// stored as a plain string, so it is narrowed once here.
const SCRAP_PURPOSE = "acknowledge-scrap" as Parameters<typeof createOtpChallenge>[0]["purpose"];

const seeded = {
  sriLakshmiId: "",
  mumbaiGoldId: "",
  /** #213: WORKING, 18.75 g, Sri Lakshmi — the slip the refiner claims against. */
  workingSlipId: "",
  workingRefinerToken: "",
  /** #214: ISSUED, 25.4 g — used for the duplicate-window test. */
  issuedSlipId: "",
  issuedRefinerToken: "",
};

const routeParams = (id: string) => ({ params: Promise.resolve({ id }) });
const asJeweller = (jewellerId: string) =>
  `tola_session=${signSession({ role: "jeweller", jewellerId })}`;

/** Public refiner link: the token is the whole authorisation. */
function refinerPost(token: string, recoveredG: number) {
  return new NextRequest("http://localhost/api/refiner", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token, recoveredG }),
  });
}

function jewellerCall(path: string, cookie: string, body: Record<string, unknown>) {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify(body),
  });
}

beforeAll(async () => {
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"],
    { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: hoisted.url }, stdio: "pipe" }
  );

  await reseed(db);

  seeded.sriLakshmiId = (
    await db.jeweller.findFirstOrThrow({ where: { name: "Sri Lakshmi Jewellers" } })
  ).id;
  seeded.mumbaiGoldId = (
    await db.jeweller.findFirstOrThrow({ where: { name: "Mumbai Gold Palace" } })
  ).id;

  const working = await db.slip.findFirstOrThrow({ where: { number: 213 } });
  seeded.workingSlipId = working.id;
  seeded.workingRefinerToken = working.refinerToken ?? "";

  const issued = await db.slip.findFirstOrThrow({ where: { number: 214 } });
  seeded.issuedSlipId = issued.id;
  seeded.issuedRefinerToken = issued.refinerToken ?? "";
}, 120_000);

afterAll(async () => {
  await db.$disconnect();
  if (fs.existsSync(dbFile)) fs.rmSync(dbFile, { force: true });
});

describe("P9-03 refiner trust", () => {
  // The five tests share one workshop on purpose: a claim is made, the slip is
  // returned, and the same claim is then acknowledged. They run in order.
  it("keeps a refiner claim PENDING, and out of the wastage", async () => {
    const res = await refinerClaim(refinerPost(seeded.workingRefinerToken, 0.2));
    expect(res.status).toBe(200);
    const { lot } = (await res.json()) as { lot: { id: string; status: string } };
    expect(lot.status).toBe("PENDING");

    const row = await db.scrapLot.findUniqueOrThrow({ where: { id: lot.id } });
    expect(row.status).toBe("PENDING");
    expect(row.acknowledgedAt).toBeNull();
    expect(row.acknowledgedProof).toBeNull();

    // Return the slip: 18.75 g issued, piece 18.2 g + scrap 0.1 g → 0.45 g lost.
    // The pending 0.2 g claim must not shrink that loss.
    const ret = await returnSlip(
      jewellerCall(
        `/api/slips/${seeded.workingSlipId}/return`,
        asJeweller(seeded.sriLakshmiId),
        { pieceWeightGrams: 18.2, scrapWeightGrams: 0.1 }
      ),
      routeParams(seeded.workingSlipId)
    );
    expect(ret.status).toBe(200);
    const body = (await ret.json()) as {
      wastage: { lostGrams: number; pct: number };
      refinerRecoveredGrams: number;
    };
    expect(body.refinerRecoveredGrams).toBe(0);
    expect(body.wastage.lostGrams).toBe(0.45);
    expect(body.wastage.pct).toBe(2.4);

    const slip = await db.slip.findUniqueOrThrow({ where: { id: seeded.workingSlipId } });
    expect(slip.status).toBe("RETURNED");
    expect(slip.wastageActualPct).toBe(2.4);
  });

  it("reduces the wastage only once the jeweller acknowledges the lot with an OTP", async () => {
    const pending = await db.scrapLot.findFirstOrThrow({
      where: { slipId: seeded.workingSlipId, status: "PENDING" },
    });

    // P10-04b: challenges are minted for `jeweller:<id>`; the route consumes
    // the session's actor string, so the challenge has to carry it too.
    const jewellerActor = `jeweller:${seeded.sriLakshmiId}`;
    const challenge = await createOtpChallenge({
      actor: jewellerActor,
      purpose: SCRAP_PURPOSE,
      targetId: seeded.workingSlipId,
    });
    expect(challenge.ok).toBe(true);
    if (!challenge.ok) return;

    // The demo SMS inbox is how the code reaches the jeweller's handset.
    const note = await db.notificationLog.findFirstOrThrow({
      where: { actor: jewellerActor, channel: "DEMO_SMS" },
      orderBy: { createdAt: "desc" },
    });
    const code = /Tola OTP (\d{6})/.exec(note.text)?.[1];
    expect(code).toBeTruthy();

    const res = await acknowledgeScrap(
      jewellerCall(
        `/api/slips/${seeded.workingSlipId}/acknowledge-scrap`,
        asJeweller(seeded.sriLakshmiId),
        { lotId: pending.id, challengeId: challenge.challengeId, code }
      ),
      routeParams(seeded.workingSlipId)
    );
    expect(res.status).toBe(200);

    const acked = await db.scrapLot.findUniqueOrThrow({ where: { id: pending.id } });
    expect(acked.status).toBe("ACKNOWLEDGED");
    expect(acked.acknowledgedAt).toBeTruthy();
    expect(acked.acknowledgedProof).toMatch(/^otp:/);

    // Acknowledged lots are the only ones the wastage calculation may deduct.
    const recovered = await db.scrapLot.aggregate({
      where: { slipId: seeded.workingSlipId, status: "ACKNOWLEDGED" },
      _sum: { recoveredG: true },
    });
    expect(recovered._sum.recoveredG).toBe(0.2);

    const slip = await db.slip.findUniqueOrThrow({ where: { id: seeded.workingSlipId } });
    const reduced = computeWastage(
      slip.weightGrams,
      slip.pieceWeightGrams ?? 0,
      slip.scrapWeightGrams ?? 0,
      slip.purity,
      recovered._sum.recoveredG ?? 0
    );
    expect(reduced.lostGrams).toBe(0.25);
    expect(reduced.pct).toBe(1.33);

    const entry = await db.ledgerEntry.findFirst({
      where: { slipId: seeded.workingSlipId, kind: "SCRAP_ACKNOWLEDGED" },
      orderBy: { seq: "desc" },
    });
    expect(entry).toBeTruthy();
    expect(entry?.actor).toBe("jeweller");
    expect(entry?.proof).toBe(acked.acknowledgedProof);
    expect(entry?.text).toContain("Acknowledged 0.2 g recovered by refiner");
  });

  it("refuses a lot that would take the slip past the gold issued", async () => {
    // piece 18.2 + scrap 0.1 + acknowledged 0.2 = 18.5 g of 18.75 g, so only
    // 0.25 g is left. 0.3 g is inside the 5% per-lot cap (0.9375 g) but past
    // the slip, which is exactly the check under test.
    const before = await db.scrapLot.count({ where: { slipId: seeded.workingSlipId } });

    const res = await refinerClaim(refinerPost(seeded.workingRefinerToken, 0.3));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toContain("past the 18.75 g issued");

    expect(await db.scrapLot.count({ where: { slipId: seeded.workingSlipId } })).toBe(before);
  });

  it("rejects the same lot sent twice inside a minute", async () => {
    const first = await refinerClaim(refinerPost(seeded.issuedRefinerToken, 0.5));
    expect(first.status).toBe(200);

    const second = await refinerClaim(refinerPost(seeded.issuedRefinerToken, 0.5));
    expect(second.status).toBe(400);
    const body = (await second.json()) as { error?: string };
    expect(body.error).toMatch(/just submitted/i);

    expect(await db.scrapLot.count({ where: { slipId: seeded.issuedSlipId } })).toBe(1);
  });

  it("refuses another jeweller acknowledging the lot (403)", async () => {
    const lot = await db.scrapLot.create({
      data: { slipId: seeded.workingSlipId, recoveredG: 0.05, refinerProof: "refiner-link" },
    });

    const res = await acknowledgeScrap(
      jewellerCall(
        `/api/slips/${seeded.workingSlipId}/acknowledge-scrap`,
        asJeweller(seeded.mumbaiGoldId),
        { lotId: lot.id, challengeId: "not-a-challenge", code: "000000" }
      ),
      routeParams(seeded.workingSlipId)
    );
    expect(res.status).toBe(403);
    expect((await res.json()) as { error?: string }).toMatchObject({ error: "Forbidden" });

    const after = await db.scrapLot.findUniqueOrThrow({ where: { id: lot.id } });
    expect(after.status).toBe("PENDING");
    expect(after.acknowledgedAt).toBeNull();
  });
});
