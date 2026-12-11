#!/usr/bin/env node
// Works on both SQLite and Postgres. Uses Prisma Client, not raw SQL.
/* eslint-disable @typescript-eslint/no-require-imports -- this file is deliberately CommonJS so `node prisma/seed.js` runs with no tsx/ts-node build step. */
/**
 * Standalone demo seed — plain CommonJS, so it runs with `node prisma/seed.js`
 * and needs no tsx/ts-node download.
 *
 * It is a faithful copy of reseed() in src/lib/tola.ts: two jewellers, three
 * karigars, slips #211–#223 across every status, six UPI settlements and their
 * hash-linked ledger entries. Mumbai Gold Palace holds the story: three
 * karigars and nine varied slips. PINs are scrypt-hashed exactly like hashPin()
 * in src/lib/auth.ts, so the demo login cards keep working.
 *
 *   node prisma/seed.js           seed an empty database
 *   node prisma/seed.js --force   wipe the demo rows and seed again
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

/** Minimal .env loader: only fills keys that are not already set. */
function loadEnv() {
  if (process.env.DATABASE_URL) return;
  const file = path.join(__dirname, "..", ".env");
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!match) continue;
    const key = match[1];
    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

loadEnv();

const { PrismaClient } = require("@prisma/client");

const prisma = new PrismaClient();

// ---- domain helpers (mirrors src/lib/tola.ts) ------------------------------

const MAKING_CHARGE_PER_GRAM = 380; // demo rate, Rs per gram

const DEFAULT_WASTAGE_BENCHMARKS = [
  { keyword: "necklace", minPct: 2.2, maxPct: 4.6, avgPct: 3.4 },
  { keyword: "bangle", minPct: 2.8, maxPct: 4.8, avgPct: 3.7 },
  { keyword: "ring", minPct: 2.0, maxPct: 4.0, avgPct: 3.0 },
  { keyword: "anklet", minPct: 2.6, maxPct: 4.4, avgPct: 3.5 },
  { keyword: "jhumka", minPct: 3.0, maxPct: 5.2, avgPct: 4.0 },
];

const BENCHMARK_SOURCE = "Trade benchmark (demo assumption, editable)";

const round2 = (n) => Math.round(n * 100) / 100;

function purityFactor(purity) {
  const map = { "24K": 1.0, "22K": 0.916, "18K": 0.75, "14K": 0.585 };
  return map[purity] ?? 1.0;
}

function computeWastage(issued, piece, scrap, purity = "22K", refinerRecoveredGrams = 0) {
  const lost = issued - piece - scrap - refinerRecoveredGrams;
  const lostGrams = Math.round(lost * 100) / 100;
  const lostFineGrams = Math.round(lostGrams * purityFactor(purity) * 100) / 100;
  const pct = Math.round((lost / issued) * 10000) / 100;
  return { lostGrams, lostFineGrams, pct };
}

function makingCharges(weightGrams, ratePerGram = MAKING_CHARGE_PER_GRAM) {
  return Math.round((weightGrams * ratePerGram) / 10) * 10;
}

function fmtPct(n) {
  return `${Math.round(n * 100) / 100}%`;
}

function newPublicToken() {
  return crypto.randomBytes(16).toString("hex");
}

function lookupBenchmark(job, benchmarks) {
  const hay = (job ?? "").toLowerCase();
  for (const b of benchmarks) {
    if (hay.includes(b.keyword.toLowerCase())) {
      return {
        keyword: b.keyword,
        minPct: b.minPct,
        maxPct: b.maxPct,
        avgPct: b.avgPct,
        source: b.source ?? BENCHMARK_SOURCE,
      };
    }
  }
  return null;
}

function pairBand(values) {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const n = sorted.length;
  const q = (p) => {
    if (n === 1) return sorted[0];
    const idx = (n - 1) * p;
    const lo = Math.floor(idx);
    const hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  };
  const avg = sorted.reduce((a, b) => a + b, 0) / n;
  return {
    min: round2(sorted[0]),
    max: round2(sorted[n - 1]),
    avg: round2(avg),
    median: round2(q(0.5)),
    q1: round2(q(0.25)),
    q3: round2(q(0.75)),
    n,
  };
}

/** Evidence-based fair-wastage verdict — same branches as fairVerdictReport(). */
function fairVerdictReport(input) {
  const agreed = round2(input.agreed);
  const actual = round2(input.actual);
  const history = (input.history ?? []).filter((v) => Number.isFinite(v));
  const benchmark = input.benchmarks ? lookupBenchmark(input.job ?? "", input.benchmarks) : null;
  const pair = history.length ? pairBand(history) : null;
  const hasPair = history.length >= 4;
  const diff = round2(actual - agreed);

  if (!hasPair && !benchmark) {
    const note = " There is not enough settled history yet and no trade benchmark for this job.";
    const relation =
      Math.abs(diff) <= 0.05
        ? `Wastage ${fmtPct(actual)} matches the agreed ${fmtPct(agreed)}.`
        : diff < 0
          ? `Wastage ${fmtPct(actual)} is ${fmtPct(agreed - actual)} below the agreed ${fmtPct(agreed)} — more metal came back than expected.`
          : `Wastage ${fmtPct(actual)} is ${fmtPct(actual - agreed)} above the agreed ${fmtPct(agreed)}.`;
    return {
      level: "no-history",
      evidence: `Actual ${fmtPct(actual)} vs agreed ${fmtPct(agreed)}.${note}`,
      text: `${relation}${note}`,
      benchmark: null,
      pair: null,
      used: "none",
    };
  }

  const used = hasPair ? "pair" : "benchmark";
  let lo;
  let hi;
  let label;
  if (hasPair && pair) {
    lo = pair.q1;
    hi = pair.q3;
    label = `his usual range of ${fmtPct(lo)}–${fmtPct(hi)} across ${pair.n} settled jobs`;
  } else if (benchmark) {
    lo = benchmark.minPct;
    hi = benchmark.maxPct;
    label = `the trade benchmark of ${fmtPct(lo)}–${fmtPct(hi)} for ${benchmark.keyword} jobs (${benchmark.source})`;
  } else {
    lo = agreed;
    hi = agreed;
    label = `the agreed ${fmtPct(agreed)}`;
  }
  const notEnough = hasPair ? "" : " Not enough history yet, so this uses the trade benchmark.";

  if (actual < agreed - 1.0) {
    return {
      level: "light",
      evidence: `Actual ${fmtPct(actual)} is ${fmtPct(agreed - actual)} below the agreed ${fmtPct(agreed)}. Compared with ${label}.${notEnough}`,
      text: `Wastage ${fmtPct(actual)} is below the agreed ${fmtPct(agreed)} — more metal came back than expected. Compared with ${label}.${notEnough}`,
      benchmark,
      pair,
      used,
    };
  }

  if (actual > agreed + 1.0) {
    if (actual > hi + 0.5) {
      return {
        level: "odd",
        evidence: `Actual ${fmtPct(actual)} is ${fmtPct(actual - agreed)} above the agreed ${fmtPct(agreed)} and above ${label}.`,
        text: `Wastage ${fmtPct(actual)} is above the agreed ${fmtPct(agreed)} and above ${label}. Worth a word before approving — not an accusation.${notEnough}`,
        benchmark,
        pair,
        used,
      };
    }
    return {
      level: "heavy",
      evidence: `Actual ${fmtPct(actual)} is ${fmtPct(actual - agreed)} above the agreed ${fmtPct(agreed)} but inside ${label}.`,
      text: `Wastage ${fmtPct(actual)} is ${fmtPct(actual - agreed)} above the agreed ${fmtPct(agreed)}, but inside ${label}. A little heavy, not unusual.${notEnough}`,
      benchmark,
      pair,
      used,
    };
  }

  return {
    level: "ok",
    evidence: `Actual ${fmtPct(actual)} is within 1 pt of the agreed ${fmtPct(agreed)} and compared with ${label}.${notEnough}`,
    text: `Wastage ${fmtPct(actual)} sits close to the agreed ${fmtPct(agreed)} and compared with ${label}. Nothing odd.${notEnough}`,
    benchmark,
    pair,
    used,
  };
}

function fairVerdict(input) {
  return fairVerdictReport(input);
}

/** v2 hash: proof is the same string as text, exactly as appendLedger() hashes it. */
function hashChain(seq, prevHash, kind, actor, slipId, createdAt, text) {
  const payload = JSON.stringify([
    seq,
    prevHash,
    kind,
    actor,
    slipId ?? "",
    createdAt.toISOString(),
    text,
    text,
  ]);
  return crypto.createHash("sha256").update(payload).digest("hex");
}

let ledgerQueue = Promise.resolve();

/** Append one hash-linked ledger entry, serialised like the app does. */
function appendLedger(kind, text, slipId, at, client) {
  const dbClient = client || prisma;
  const now = at ?? new Date();
  const actorValue = "jeweller";

  const result = ledgerQueue.then(() =>
    dbClient.$transaction(async (tx) => {
      const lastEntry = await tx.ledgerEntry.findFirst({
        orderBy: { seq: "desc" },
        select: { seq: true, hash: true },
      });
      const seq = (lastEntry?.seq ?? 0) + 1;
      const prevHash = lastEntry?.hash ?? "GENESIS";
      const hash = hashChain(seq, prevHash, kind, actorValue, slipId ?? null, now, text);
      return tx.ledgerEntry.create({
        data: {
          kind,
          text,
          hash,
          seq,
          prevHash,
          actor: actorValue,
          proof: null,
          hashVersion: 2,
          slipId: slipId ?? null,
          createdAt: now,
        },
      });
    })
  );
  ledgerQueue = result.catch(() => {});
  return result;
}

async function ensureBenchmarks(client) {
  for (const b of DEFAULT_WASTAGE_BENCHMARKS) {
    await client.wastageBenchmark.upsert({
      where: { keyword: b.keyword },
      update: {},
      create: { ...b, source: BENCHMARK_SOURCE },
    });
  }
}

// ---- seed -----------------------------------------------------------------

/** Clear the demo rows in FK-safe order. Keeps benchmarks' edited values. */
async function clearDemoData(client) {
  await client.payment.deleteMany({});
  await client.ledgerEntry.deleteMany({});
  await client.disputeEvent.deleteMany({});
  await client.slip.deleteMany({});
  await client.karigarLink.deleteMany({});
  await client.karigar.deleteMany({});
  await client.jeweller.deleteMany({});
  await client.otpChallenge.deleteMany({});
  await client.notificationLog.deleteMany({});
  await client.alertLog.deleteMany({});
  await client.idempotencyKey.deleteMany({});
}

async function reseed(client = prisma) {
  const dbClient = client;
  await clearDemoData(dbClient);
  await ensureBenchmarks(dbClient);

  // Demo PINs, stored only as scrypt hashes — same shape as hashPin().
  const pin = (plain) => {
    const salt = crypto.randomBytes(16).toString("hex");
    return {
      pinHash: crypto.scryptSync(plain, salt, 32).toString("hex"),
      pinSalt: salt,
    };
  };

  const sriLakshmi = await dbClient.jeweller.create({
    data: { name: "Sri Lakshmi Jewellers", city: "Bengaluru", ...pin("1234") },
  });
  const mumbaiGold = await dbClient.jeweller.create({
    data: { name: "Mumbai Gold Palace", city: "Mumbai", ...pin("1234") },
  });

  // Dates are relative to today so the demo never goes stale.
  const day = (offsetDays, h = 10, min = 0) => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offsetDays);
    d.setHours(h, min, 0, 0);
    return d;
  };

  const ravi = await dbClient.karigar.create({
    data: {
      name: "Ravi Kumar",
      phone: "+91 98450 11223",
      speciality: "Chains & necklaces",
      city: "Bengaluru",
      upiId: "ravi.kumar@upi",
      passportToken: crypto.randomUUID(),
      passportEnabled: true,
      ...pin("1111"),
    },
  });
  const salma = await dbClient.karigar.create({
    data: {
      name: "Salma Begum",
      phone: "+91 99001 44557",
      speciality: "Bangles",
      city: "Bengaluru",
      upiId: "salma.begum@upi",
      passportToken: crypto.randomUUID(),
      passportEnabled: true,
      ...pin("2222"),
    },
  });
  const meena = await dbClient.karigar.create({
    data: {
      name: "Meena Naik",
      phone: "+91 97402 88391",
      speciality: "Jhumkas & rings, from home",
      city: "Tumakuru",
      upiId: "meena.naik@upi",
      passportToken: crypto.randomUUID(),
      passportEnabled: true,
      ...pin("3333"),
    },
  });

  // P10-03 (N3): the demo roster is a set of shop links, not one global list.
  await dbClient.karigarLink.createMany({
    data: [
      { jewellerId: sriLakshmi.id, karigarId: ravi.id },
      { jewellerId: sriLakshmi.id, karigarId: salma.id },
      { jewellerId: sriLakshmi.id, karigarId: meena.id },
      { jewellerId: mumbaiGold.id, karigarId: ravi.id },
      { jewellerId: mumbaiGold.id, karigarId: salma.id },
      { jewellerId: mumbaiGold.id, karigarId: meena.id },
    ],
  });

  const s211 = await dbClient.slip.create({
    data: {
      number: 211,
      jewellerId: sriLakshmi.id,
      karigarId: salma.id,
      weightGrams: 12.2,
      purity: "22K",
      job: "Bangle set (2)",
      dueDate: day(-8),
      wastageAgreedPct: 3.5,
      status: "SETTLED",
      pieceWeightGrams: 11.62,
      scrapWeightGrams: 0.14,
      wastageActualPct: computeWastage(12.2, 11.62, 0.14, "22K").pct,
      jewellerApproved: true,
      karigarApproved: true,
      jewellerApprovedAt: day(-9, 14),
      karigarApprovedAt: day(-9, 15),
      settledAt: day(-9, 15),
      payDueAt: day(-8, 15),
      makingCharges: makingCharges(12.2),
      paidAt: day(-8, 15),
      customerName: "Ananya Rao",
      customerPhone: "+91 90080 22114",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-21),
    },
  });
  const s212 = await dbClient.slip.create({
    data: {
      number: 212,
      jewellerId: sriLakshmi.id,
      karigarId: meena.id,
      weightGrams: 8.6,
      purity: "22K",
      job: "Jhumkas (1 pair)",
      dueDate: day(-5),
      wastageAgreedPct: 4,
      status: "SETTLED",
      pieceWeightGrams: 8.14,
      scrapWeightGrams: 0.12,
      wastageActualPct: computeWastage(8.6, 8.14, 0.12, "22K").pct,
      jewellerApproved: true,
      karigarApproved: true,
      jewellerApprovedAt: day(-7, 16),
      karigarApprovedAt: day(-7, 16, 30),
      settledAt: day(-7, 16, 30),
      payDueAt: day(-6, 16, 30),
      makingCharges: makingCharges(8.6),
      paidAt: day(-5, 17),
      customerName: "Kavya Shetty",
      customerPhone: "+91 90080 44207",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-17),
    },
  });
  const s213 = await dbClient.slip.create({
    data: {
      number: 213,
      jewellerId: sriLakshmi.id,
      karigarId: salma.id,
      weightGrams: 18.75,
      purity: "22K",
      job: "Bangle set (2)",
      dueDate: day(8),
      wastageAgreedPct: 3,
      status: "WORKING",
      makingCharges: makingCharges(18.75),
      customerName: "Deepa Menon",
      customerPhone: "+91 90080 55732",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-7),
    },
  });
  const s214 = await dbClient.slip.create({
    data: {
      number: 214,
      jewellerId: sriLakshmi.id,
      karigarId: ravi.id,
      weightGrams: 25.4,
      purity: "22K",
      job: "Necklace set",
      isWedding: true,
      dueDate: day(3),
      wastageAgreedPct: 3,
      status: "ISSUED",
      makingCharges: makingCharges(25.4),
      customerName: "Priya & Arjun",
      customerPhone: "+91 90080 66845",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(0, 9),
    },
  });
  // d) Back from Meena and waiting for both approvals: 3.5% against 3% agreed.
  const s215 = await dbClient.slip.create({
    data: {
      number: 215,
      jewellerId: mumbaiGold.id,
      karigarId: meena.id,
      weightGrams: 14.0,
      purity: "18K",
      job: "Ring set (2)",
      dueDate: day(-2),
      wastageAgreedPct: 3,
      status: "RETURNED",
      pieceWeightGrams: 13.36,
      scrapWeightGrams: 0.15,
      wastageActualPct: computeWastage(14.0, 13.36, 0.15, "18K").pct,
      makingCharges: makingCharges(14.0),
      customerName: "Lakshmi Iyer",
      customerPhone: "+91 90080 77903",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-9),
    },
  });

  // a) A wedding order with Ravi, due in three days.
  const s216 = await dbClient.slip.create({
    data: {
      number: 216,
      jewellerId: mumbaiGold.id,
      karigarId: ravi.id,
      weightGrams: 25.4,
      purity: "22K",
      job: "Necklace set",
      isWedding: true,
      dueDate: day(3),
      wastageAgreedPct: 3,
      status: "ISSUED",
      makingCharges: makingCharges(25.4),
      customerName: "Priya & Arjun",
      customerPhone: "+91 90080 66845",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(0, 9),
    },
  });

  // b) With Salma, due tomorrow.
  const s217 = await dbClient.slip.create({
    data: {
      number: 217,
      jewellerId: mumbaiGold.id,
      karigarId: salma.id,
      weightGrams: 16.4,
      purity: "22K",
      job: "Bangle set (2)",
      dueDate: day(1),
      wastageAgreedPct: 3.5,
      status: "WORKING",
      makingCharges: makingCharges(16.4),
      customerName: "Shalini Rao",
      customerPhone: "+91 90080 88120",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-5),
    },
  });

  // c) With Meena, due in six days.
  const s218 = await dbClient.slip.create({
    data: {
      number: 218,
      jewellerId: mumbaiGold.id,
      karigarId: meena.id,
      weightGrams: 9.2,
      purity: "22K",
      job: "Jhumka pair",
      dueDate: day(6),
      wastageAgreedPct: 3.5,
      status: "WORKING",
      makingCharges: makingCharges(9.2),
      customerName: "Ayesha Khan",
      customerPhone: "+91 90080 99331",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-3),
    },
  });

  // e) Ravi asked for 3.5% wastage; the counter-offer waits for an answer.
  const s219 = await dbClient.slip.create({
    data: {
      number: 219,
      jewellerId: mumbaiGold.id,
      karigarId: ravi.id,
      weightGrams: 10.4,
      purity: "22K",
      job: "Chain 22K",
      dueDate: day(9),
      wastageAgreedPct: 3,
      status: "ISSUED",
      wastageProposedPct: 3.5,
      wastageProposalStatus: "PENDING",
      wastageProposalNote: "Solder joints are fine work. 3.5 is fair.",
      wastageProposedAt: day(-1, 17),
      makingCharges: makingCharges(10.4),
      customerName: "Vikram Desai",
      customerPhone: "+91 90080 11247",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-4),
    },
  });

  // f) Settled, with the UPI link ready and the karigar's confirm still open.
  const s220 = await dbClient.slip.create({
    data: {
      number: 220,
      jewellerId: mumbaiGold.id,
      karigarId: ravi.id,
      weightGrams: 19.6,
      purity: "22K",
      job: "Necklace set",
      dueDate: day(-1),
      wastageAgreedPct: 3,
      status: "SETTLED",
      pieceWeightGrams: 19.0,
      scrapWeightGrams: 0.15,
      wastageActualPct: computeWastage(19.6, 19.0, 0.15, "22K").pct,
      jewellerApproved: true,
      karigarApproved: true,
      jewellerApprovedAt: day(0, 10, 30),
      karigarApprovedAt: day(0, 10, 45),
      settledAt: day(0, 10, 45),
      payDueAt: day(2, 10, 45),
      makingCharges: makingCharges(19.6),
      customerName: "Rohit & Sneha",
      customerPhone: "+91 90080 22358",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-12),
    },
  });

  // g) Three settled and paid earlier weeks, so the charts have history.
  const s221 = await dbClient.slip.create({
    data: {
      number: 221,
      jewellerId: mumbaiGold.id,
      karigarId: ravi.id,
      weightGrams: 9.8,
      purity: "22K",
      job: "Chain 22K",
      dueDate: day(-16),
      wastageAgreedPct: 3,
      status: "SETTLED",
      pieceWeightGrams: 9.48,
      scrapWeightGrams: 0.1,
      wastageActualPct: computeWastage(9.8, 9.48, 0.1, "22K").pct,
      jewellerApproved: true,
      karigarApproved: true,
      jewellerApprovedAt: day(-17, 14),
      karigarApprovedAt: day(-17, 15),
      settledAt: day(-17, 15),
      payDueAt: day(-16, 15),
      makingCharges: makingCharges(9.8),
      paidAt: day(-15, 16),
      customerName: "Mohan Prasad",
      customerPhone: "+91 90080 33469",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-19),
    },
  });
  const s222 = await dbClient.slip.create({
    data: {
      number: 222,
      jewellerId: mumbaiGold.id,
      karigarId: salma.id,
      weightGrams: 11.6,
      purity: "22K",
      job: "Bangle set (2)",
      dueDate: day(-9),
      wastageAgreedPct: 3,
      status: "SETTLED",
      pieceWeightGrams: 11.2,
      scrapWeightGrams: 0.1,
      wastageActualPct: computeWastage(11.6, 11.2, 0.1, "22K").pct,
      jewellerApproved: true,
      karigarApproved: true,
      jewellerApprovedAt: day(-10, 14),
      karigarApprovedAt: day(-10, 15),
      settledAt: day(-10, 15),
      payDueAt: day(-9, 15),
      makingCharges: makingCharges(11.6),
      paidAt: day(-8, 11),
      customerName: "Gita Nair",
      customerPhone: "+91 90080 44570",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-12),
    },
  });
  const s223 = await dbClient.slip.create({
    data: {
      number: 223,
      jewellerId: mumbaiGold.id,
      karigarId: meena.id,
      weightGrams: 8.2,
      purity: "22K",
      job: "Jhumka pair",
      dueDate: day(-23),
      wastageAgreedPct: 3,
      status: "SETTLED",
      pieceWeightGrams: 7.92,
      scrapWeightGrams: 0.1,
      wastageActualPct: computeWastage(8.2, 7.92, 0.1, "22K").pct,
      jewellerApproved: true,
      karigarApproved: true,
      jewellerApprovedAt: day(-24, 14),
      karigarApprovedAt: day(-24, 15),
      settledAt: day(-24, 15),
      payDueAt: day(-23, 15),
      makingCharges: makingCharges(8.2),
      paidAt: day(-22, 17),
      customerName: "Sneha Kulkarni",
      customerPhone: "+91 90080 55681",
      publicToken: newPublicToken(),
      refinerToken: crypto.randomUUID(),
      createdAt: day(-26),
    },
  });

  // Already-paid demo payments: both had a UPI reference and a confirmed receipt.
  await dbClient.payment.create({
    data: {
      slipId: s211.id,
      amount: makingCharges(12.2),
      method: "UPI",
      status: "PAID",
      upiRef: "410023456789",
      paidConfirmedAt: day(-8, 15),
      createdAt: day(-9, 15, 5),
    },
  });
  await dbClient.payment.create({
    data: {
      slipId: s212.id,
      amount: makingCharges(8.6),
      method: "UPI",
      status: "PAID",
      upiRef: "410098765432",
      paidConfirmedAt: day(-5, 17),
      createdAt: day(-7, 16, 35),
    },
  });
  // Mumbai Gold: one payment waits for the karigar, three are paid.
  await dbClient.payment.create({
    data: {
      slipId: s220.id,
      amount: makingCharges(19.6),
      method: "UPI",
      status: "PENDING_CONFIRMATION",
      upiRef: "410055667788",
      createdAt: day(0, 11),
    },
  });
  await dbClient.payment.create({
    data: {
      slipId: s221.id,
      amount: makingCharges(9.8),
      method: "UPI",
      status: "PAID",
      upiRef: "410023456781",
      paidConfirmedAt: day(-15, 16),
      createdAt: day(-17, 15, 5),
    },
  });
  await dbClient.payment.create({
    data: {
      slipId: s222.id,
      amount: makingCharges(11.6),
      method: "UPI",
      status: "PAID",
      upiRef: "410023456782",
      paidConfirmedAt: day(-8, 11),
      createdAt: day(-10, 15, 5),
    },
  });
  await dbClient.payment.create({
    data: {
      slipId: s223.id,
      amount: makingCharges(8.2),
      method: "UPI",
      status: "PAID",
      upiRef: "410023456783",
      paidConfirmedAt: day(-22, 17),
      createdAt: day(-24, 15, 5),
    },
  });

  // Slip #215 came back before this build, so compute its verdict the way the
  // return route does and store it for the Fair-wastage console.
  const meenaHistory = await dbClient.slip.findMany({
    where: { karigarId: meena.id, status: "SETTLED", wastageActualPct: { not: null } },
    select: { wastageActualPct: true },
  });
  const meenaVals = meenaHistory.map((h) => h.wastageActualPct);
  const benchmarks215 = await dbClient.wastageBenchmark.findMany();
  const verdict215 = fairVerdict({
    job: s215.job,
    agreed: s215.wastageAgreedPct,
    actual: s215.wastageActualPct,
    history: meenaVals,
    benchmarks: benchmarks215,
  });
  await dbClient.slip.update({ where: { id: s215.id }, data: { fairFlag: verdict215.text } });

  await appendLedger("ISSUE", "Slip #211 issued — 12.20 g, 22K, bangle set, to Salma Begum. Agreed wastage 3.5%.", s211.id, day(-21), dbClient);
  await appendLedger("TAP", "Both taps done: Salma confirmed the slip on her phone. Gold 12.20 g now shows in her account.", s211.id, day(-21, 10, 30), dbClient);
  await appendLedger("ISSUE", "Slip #212 issued — 8.60 g, 22K, jhumkas, to Meena Naik. Agreed wastage 4%.", s212.id, day(-17), dbClient);
  await appendLedger("TAP", "Both taps done: Meena confirmed slip #212. Gold 8.60 g now shows in her account.", s212.id, day(-17, 12, 10), dbClient);
  await appendLedger("RETURN", "Slip #212 returned — piece 8.14 g + scrap 0.12 g. Wastage worked out at 3.95%, agreed was 4%.", s212.id, day(-5, 11, 0), dbClient);
  await appendLedger("SETTLE", "Slip #212 settled — both approved. ₹3,270 making charges paid by UPI.", s212.id, day(-5, 17, 0), dbClient);
  await appendLedger("ISSUE", "Slip #213 issued — 18.75 g, 22K, bangle set, to Salma Begum. Agreed wastage 3%.", s213.id, day(-7), dbClient);
  await appendLedger("TAP", "Both taps done: Salma confirmed slip #213. Gold 18.75 g now shows in her account.", s213.id, day(-7, 10, 45), dbClient);
  await appendLedger("ISSUE", "Slip #214 issued — 25.40 g, 22K, necklace set, to Ravi Kumar. Wedding order, due in 3 days. Agreed wastage 3%.", s214.id, day(0, 9), dbClient);

  await appendLedger("ISSUE", "Slip #215 issued — 14.00 g, 18K, ring set, to Meena Naik. Agreed wastage 3%.", s215.id, day(-9), dbClient);
  await appendLedger("TAP", "Both taps done: Meena confirmed slip #215. Gold 14.00 g now shows in her account.", s215.id, day(-9, 13, 20), dbClient);
  await appendLedger("RETURN", "Slip #215 returned — piece 13.36 g + scrap 0.15 g. Wastage worked out at 3.5%, agreed was 3%.", s215.id, day(-1, 16, 40), dbClient);
  await appendLedger("FLAG", `Fair-wastage on slip #215: ${verdict215.text}`, s215.id, day(-1, 16, 41), dbClient);

  await appendLedger("ISSUE", "Slip #216 issued — 25.40 g, 22K, necklace set, to Ravi Kumar. Wedding order, due in 3 days. Agreed wastage 3%.", s216.id, day(0, 9), dbClient);

  await appendLedger("ISSUE", "Slip #217 issued — 16.40 g, 22K, bangle set, to Salma Begum. Agreed wastage 3.5%.", s217.id, day(-5), dbClient);
  await appendLedger("TAP", "Both taps done: Salma confirmed slip #217. Gold 16.40 g now shows in her account.", s217.id, day(-5, 10, 30), dbClient);

  await appendLedger("ISSUE", "Slip #218 issued — 9.20 g, 22K, jhumka pair, to Meena Naik. Agreed wastage 3.5%.", s218.id, day(-3), dbClient);
  await appendLedger("TAP", "Both taps done: Meena confirmed slip #218. Gold 9.20 g now shows in her account.", s218.id, day(-3, 11, 0), dbClient);

  await appendLedger("ISSUE", "Slip #219 issued — 10.40 g, 22K, chain, to Ravi Kumar. Agreed wastage 3%.", s219.id, day(-4), dbClient);
  await appendLedger("NOTE", "Ravi asked for 3.5% wastage on slip #219. Your answer is pending.", s219.id, day(-1, 17, 0), dbClient);

  await appendLedger("ISSUE", "Slip #220 issued — 19.60 g, 22K, necklace set, to Ravi Kumar. Agreed wastage 3%.", s220.id, day(-12), dbClient);
  await appendLedger("TAP", "Both taps done: Ravi confirmed slip #220. Gold 19.60 g now shows in his account.", s220.id, day(-12, 11, 30), dbClient);
  await appendLedger("RETURN", "Slip #220 returned — piece 19.00 g + scrap 0.15 g. Wastage worked out at 2.3%, agreed was 3%.", s220.id, day(0, 10, 20), dbClient);
  await appendLedger("SETTLE", "Slip #220 settled — both approved. Payment clock started: Rs 7,450 due in 2 days.", s220.id, day(0, 10, 45), dbClient);
  await appendLedger("PAY", "UPI reference 410055667788 recorded for slip #220. Waiting for Ravi to confirm the money arrived.", s220.id, day(0, 11, 0), dbClient);

  await appendLedger("ISSUE", "Slip #221 issued — 9.80 g, 22K, chain, to Ravi Kumar. Agreed wastage 3%.", s221.id, day(-19), dbClient);
  await appendLedger("TAP", "Both taps done: Ravi confirmed slip #221. Gold 9.80 g now shows in his account.", s221.id, day(-19, 11, 0), dbClient);
  await appendLedger("RETURN", "Slip #221 returned — piece 9.48 g + scrap 0.10 g. Wastage worked out at 2.24%, agreed was 3%.", s221.id, day(-17, 13, 0), dbClient);
  await appendLedger("SETTLE", "Slip #221 settled — both approved on time. Rs 3,720 due on time.", s221.id, day(-17, 15), dbClient);
  await appendLedger("PAY", "Slip #221 paid — Ravi confirmed the UPI receipt on time.", s221.id, day(-15, 16), dbClient);

  await appendLedger("ISSUE", "Slip #222 issued — 11.60 g, 22K, bangle set, to Salma Begum. Agreed wastage 3%.", s222.id, day(-12), dbClient);
  await appendLedger("TAP", "Both taps done: Salma confirmed slip #222. Gold 11.60 g now shows in her account.", s222.id, day(-12, 11, 30), dbClient);
  await appendLedger("RETURN", "Slip #222 returned — piece 11.20 g + scrap 0.10 g. Wastage worked out at 2.59%, agreed was 3%.", s222.id, day(-10, 13, 0), dbClient);
  await appendLedger("SETTLE", "Slip #222 settled — both approved on time. Rs 4,410 due on time.", s222.id, day(-10, 15), dbClient);
  await appendLedger("PAY", "Slip #222 paid — Salma confirmed the UPI receipt on time.", s222.id, day(-8, 11), dbClient);

  await appendLedger("ISSUE", "Slip #223 issued — 8.20 g, 22K, jhumka pair, to Meena Naik. Agreed wastage 3%.", s223.id, day(-26), dbClient);
  await appendLedger("TAP", "Both taps done: Meena confirmed slip #223. Gold 8.20 g now shows in her account.", s223.id, day(-26, 11, 0), dbClient);
  await appendLedger("RETURN", "Slip #223 returned — piece 7.92 g + scrap 0.10 g. Wastage worked out at 2.2%, agreed was 3%.", s223.id, day(-24, 13, 0), dbClient);
  await appendLedger("SETTLE", "Slip #223 settled — both approved on time. Rs 3,120 due on time.", s223.id, day(-24, 15), dbClient);
  await appendLedger("PAY", "Slip #223 paid — Meena confirmed the UPI receipt on time.", s223.id, day(-22, 17), dbClient);

  const ledger = await dbClient.ledgerEntry.count();
  return { jewellers: 2, karigars: 3, slips: 13, payments: 6, ledger };
}

async function main() {
  const force = process.argv.includes("--force");
  const existing = await prisma.slip.count();

  if (existing > 0 && !force) {
    console.error("ERROR: Database is not empty. Use --force to overwrite.");
    await prisma.$disconnect();
    process.exit(1);
  }

  if (existing > 0) {
    console.log(`Clearing ${existing} existing slip(s) before seeding (--force).`);
  }

  const counts = await reseed(prisma);
  console.log(
    `Seeded ${counts.jewellers} jewellers, ${counts.karigars} karigars, ` +
      `${counts.slips} slips, ${counts.payments} payments and ${counts.ledger} ledger entries.`
  );
  console.log("Demo PINs — jeweller 1234 · Ravi 1111 · Salma 2222 · Meena 3333");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
