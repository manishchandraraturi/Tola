import { NextResponse } from "next/server";
import { getActor } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  seedIfEmpty,
  ensureBenchmarks,
  watcherAlerts,
  disputeMetrics,
  disputeTrend,
  onTimeDelivery,
  approvalToPaid,
  buildUpiLink,
  newPublicToken,
  MAKING_CHARGE_PER_GRAM,
  KARIGAR_PLAN_CAP,
  PROPOSED_PLAN_RUPEES,
} from "@/lib/tola";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  // Every state read is authenticated; a karigar only ever sees their own work.
  const actor = await getActor(req);
  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await seedIfEmpty();
  // Demo trade benchmarks are editable rows; make sure they exist.
  await ensureBenchmarks();

  const karigarsAll = await db.karigar.findMany({ orderBy: { createdAt: "asc" } });
  const slipsAll = await db.slip.findMany({
    orderBy: { number: "desc" },
    include: {
      karigar: true,
      payment: true,
      photos: { orderBy: { createdAt: "desc" } },
    },
  });
  const isKarigar = actor.role === "karigar";
  // P5-04b: a jeweller only ever sees the slips their own shop issued. Karigars
  // keep seeing every slip issued to them, whichever jeweller it came from.
  const isJeweller = actor.role === "jeweller";
  const slips = isKarigar
    ? slipsAll.filter((s) => s.karigarId === actor.karigarId)
    : isJeweller
      ? slipsAll.filter((s) => s.jewellerId === actor.jewellerId)
      : slipsAll;
  // P10-03 (N3): a shop sees the karigars linked to it, plus anyone who already
  // holds one of its slips (legacy rows from before links existed). It no longer
  // sees every karigar in the database.
  const links = isJeweller
    ? await db.karigarLink.findMany({
        where: { jewellerId: actor.jewellerId },
        select: { karigarId: true },
      })
    : [];
  const linkedKarigarIds = new Set(links.map((l) => l.karigarId));
  const workingKarigarIds = new Set(slips.map((s) => s.karigarId));
  const karigars = isKarigar
    ? karigarsAll.filter((k) => k.id === actor.karigarId)
    : isJeweller
      ? karigarsAll.filter((k) => linkedKarigarIds.has(k.id) || workingKarigarIds.has(k.id))
      : karigarsAll;

  // Slips created before P8 have no customer link yet; backfill one so every
  // slip in the demo can be shared.
  for (const s of slips) {
    if (!s.publicToken) {
      const publicToken = newPublicToken();
      await db.slip.update({ where: { id: s.id }, data: { publicToken } });
      s.publicToken = publicToken;
    }
  }

  const ledgerAll = await db.ledgerEntry.findMany({
    orderBy: { createdAt: "desc" },
    include: { slip: { select: { number: true } } },
  });
  const visibleSlipIds = new Set(slips.map((s) => s.id));
  // Karigars see only entries on their own slips; a jeweller only their shop's.
  const ledger = isKarigar || isJeweller
    ? ledgerAll.filter((e) => e.slipId !== null && visibleSlipIds.has(e.slipId))
    : ledgerAll;

  // Recent outbound messages (watcher reminders, OTPs) for the Message Log.
  // P10-02b: rows are written under the author's actor string, which carries
  // the shop id for a jeweller, so each session reads only its own messages.
  const notificationsRaw = await db.notificationLog.findMany({
    where: { actor: actor.actorString },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  // P2-04: the DEMO SMS inbox keeps the plaintext code so a judge can finish the
  // flow on one screen. Outside demo mode the digits are masked before this log
  // leaves the server — a jeweller must never read a karigar's OTP from here.
  const demoMode = process.env.NEXT_PUBLIC_DEMO === "1";
  const notifications = demoMode
    ? notificationsRaw
    : notificationsRaw.map((n) => ({
        ...n,
        text: n.text.replace(/\b\d{6}\b/g, "***"),
      }));

  // Live gold balance with each karigar: gold on slips not yet returned.
  const balances = new Map<string, number>();
  const openByKarigar = new Map<string, number>();
  for (const s of slips) {
    if (s.status === "ISSUED" || s.status === "WORKING") {
      balances.set(s.karigarId, (balances.get(s.karigarId) ?? 0) + s.weightGrams);
    }
    if (s.status !== "SETTLED") {
      openByKarigar.set(s.karigarId, (openByKarigar.get(s.karigarId) ?? 0) + 1);
    }
  }

  const goldOut = [...balances.values()].reduce((a, b) => a + b, 0);
  const openSlips = slips.filter((s) => s.status !== "SETTLED").length;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueSoon = slips.filter((s) => {
    if (s.status === "SETTLED") return false;
    const due = new Date(s.dueDate);
    due.setHours(0, 0, 0, 0);
    const days = (due.getTime() - today.getTime()) / 86400000;
    return days <= 7;
  }).length;

  const settled = slips.filter((s) => s.status === "SETTLED");
  // Payment days are measured from the latest approval to the confirmed receipt
  // (or paidAt for legacy rows). "Paid on the clock" is approval → money received.
  const paidSlips = settled.filter((s) =>
    s.payment ? s.payment.status === "PAID" : !!s.paidAt
  );
  // P13 uses the same corrected clock: latest approval → confirmed receipt.
  const payMetric = approvalToPaid(slips);
  const avgPayDays = payMetric.avgDays;
  const paidTotal = paidSlips.reduce(
    (a, s) => a + (s.payment?.amount ?? s.makingCharges ?? 0),
    0
  );

  const nowMs = Date.now();
  const pendingPayments = settled.filter(
    (s) => s.payment && s.payment.status !== "PAID"
  ).length;
  const overduePayments = settled.filter(
    (s) => s.payment && s.payment.status !== "PAID" && s.payDueAt && new Date(s.payDueAt).getTime() < nowMs
  ).length;

  // Open disputes, counted from the database — settlement on these is blocked.
  const disputes = slips.filter((s) => s.disputed).length;

  // P4 dispute metrics from the structured event history: opened per month,
  // average days to resolve.
  const disputeEventsAll = await db.disputeEvent.findMany({
    select: { slipId: true, kind: true, createdAt: true },
  });
  const disputeEvents = isKarigar || isJeweller
    ? disputeEventsAll.filter((e) => visibleSlipIds.has(e.slipId))
    : disputeEventsAll;
  const dMetrics = disputeMetrics(disputeEvents);
  // P13 impact metrics: six month dispute trend and on-time returns.
  const trend = disputeTrend(disputeEvents);
  const delivery = onTimeDelivery(slips);

  // Fair-wastage v2: trade-wide benchmark ranges by job keyword.
  const benchmarks = await db.wastageBenchmark.findMany({ orderBy: { keyword: "asc" } });

  // P6-06: the Agent Trace. Only the jeweller sees how the agents answered;
  // a karigar's payload never carries the workshop's model history.
  // P9-02: and a jeweller only sees their own shop's runs, never another's.
  const agentRuns = isJeweller
    ? await db.agentRun.findMany({
        where: { jewellerId: actor.jewellerId },
        orderBy: { createdAt: "desc" },
        take: 20,
      })
    : [];

  // The shop header follows the session: each jeweller sees their own name.
  const jewellerRow = isJeweller
    ? await db.jeweller.findUnique({ where: { id: actor.jewellerId } })
    : await db.jeweller.findFirst({ orderBy: { name: "asc" } });

  return NextResponse.json({
    jeweller: {
      name: jewellerRow?.name ?? "Jeweller",
      city: jewellerRow?.city ?? "",
      rate: MAKING_CHARGE_PER_GRAM,
    },
    plan: { cap: KARIGAR_PLAN_CAP, proposedRupees: PROPOSED_PLAN_RUPEES, label: "proposed" },
    benchmarks: benchmarks.map((b) => ({
      keyword: b.keyword,
      minPct: b.minPct,
      maxPct: b.maxPct,
      avgPct: b.avgPct,
      source: b.source,
    })),
    // P1-08: an explicit projection, never a spread. The karigar row also holds
    // pinHash, pinSalt, failedAttempts, lockedUntil and passportToken; none of
    // those may leave the server. The passport link is handed out only by the
    // toggle endpoint, on the karigar's own consent.
    karigars: karigars.map((k) => ({
      id: k.id,
      name: k.name,
      phone: k.phone,
      city: k.city,
      speciality: k.speciality,
      upiId: k.upiId,
      passportEnabled: k.passportEnabled,
      goldBalance: Math.round((balances.get(k.id) ?? 0) * 100) / 100,
      openSlips: openByKarigar.get(k.id) ?? 0,
    })),
    slips: slips.map((s) => {
      // P10-04 (N5): the payee is the karigar's own UPI id or nothing. A
      // guessed `<phone>@upi` address points at an account that may not exist.
      const payeeVpa = s.karigar.upiId;
      const amount = s.payment?.amount ?? s.makingCharges ?? 0;
      // P1-07: the refiner link is the jeweller's to hand out. A karigar who
      // held it could log scrap recovery against their own slip, so the key is
      // omitted from their payload entirely rather than sent as null.
      const { refinerToken, ...slipFields } = s;
      return {
        ...slipFields,
        ...(isKarigar ? {} : { refinerToken }),
        karigarName: s.karigar.name,
        karigarPhone: s.karigar.phone,
        payment: s.payment
          ? {
              ...s.payment,
              upiLink: payeeVpa
                ? buildUpiLink({
                    payeeVpa,
                    payeeName: s.karigar.name,
                    amount,
                    note: `Tola Slip ${s.number}`,
                  })
                : null,
            }
          : null,
      };
    }).slice(0, 50),
    // P7-02: the payload is capped so a scale seed (or a busy month) cannot
    // crash the dashboard. A jeweller sees the 50 newest slips and the 100
    // newest ledger links; stats above are still computed over everything.
    ledger: ledger.slice(0, 100),
    notifications: isKarigar
      ? notifications.filter((n) => n.actor === actor.actorString)
      : notifications,
    stats: {
      goldOut: Math.round(goldOut * 100) / 100,
      openSlips,
      dueSoon,
      avgPayDays,
      paidTotal: Math.round(paidTotal),
      pendingPayments,
      overduePayments,
      disputes,
      disputesThisMonth: dMetrics.thisMonth,
      avgDisputeDays: dMetrics.avgDays,
      disputeHistory: dMetrics.byMonth,
      disputeTrend: trend,
      onTimeDeliveryPct: delivery.pct,
      onTimeCount: delivery.onTime,
      returnedCount: delivery.returned,
      paidSample: payMetric.paid,
      settledCount: settled.length,
    },
    agentRuns,
    alerts: watcherAlerts(
      slips.map((s) => ({
        number: s.number,
        job: s.job,
        isWedding: s.isWedding,
        dueDate: s.dueDate,
        status: s.status,
        karigarName: s.karigar.name,
      }))
    ),
  });
}
