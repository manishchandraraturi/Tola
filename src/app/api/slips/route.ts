import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireJeweller } from "@/lib/auth";
import { appendLedger, makingCharges, newPublicToken } from "@/lib/tola";
import { normaliseSlipPhoto } from "@/lib/scale-photo";
import { CreateSlipSchema } from "@/lib/validators";
import {
  IDEMPOTENCY_HEADER,
  beginIdempotency,
  releaseIdempotency,
  saveIdempotencyResponse,
} from "@/app/api/idempotency";

export const dynamic = "force-dynamic";

/** P9-04: how many times a slip-number collision is retried before giving up. */
const SLIP_NUMBER_ATTEMPTS = 5;
/** Minimum wait before retry 2, 3, 4 and 5 — jittered by up to 250 ms more. */
const SLIP_NUMBER_BACKOFF_MS = [0, 100, 400, 800];

/**
 * Prisma P2002 on `Slip.number` — the loser of a race for the next number.
 * Prisma does not always report the field list for SQLite, and `number` is the
 * only unique this insert can collide on in practice, so an untargeted P2002 is
 * treated as a number collision too.
 */
function isSlipNumberConflict(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const err = error as { code?: string; meta?: { target?: unknown } };
  if (err.code !== "P2002") return false;
  const raw = err.meta?.target;
  const target = Array.isArray(raw) ? raw.join(",") : String(raw ?? "");
  return target === "" || target.toLowerCase().includes("number");
}

// Issue gold: jeweller fills the slip and taps. The karigar's tap is still pending.
// A retry after an offline sync carries the same Idempotency-Key, so it replays
// the first response instead of issuing a second slip.
export async function POST(req: NextRequest) {
  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;

  // Validate the body before anything is written, including the idempotency claim.
  const body = await req.json().catch(() => null);
  const parsed = CreateSlipSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.format() },
      { status: 400 }
    );
  }

  const idem = await beginIdempotency(req);

  if (idem.state === "replay") {
    return NextResponse.json(idem.body, {
      status: idem.status,
      headers: {
        [IDEMPOTENCY_HEADER]: idem.key,
        "Idempotency-Replayed": "true",
        "Cache-Control": "no-store",
      },
    });
  }

  if (idem.state === "in_progress") {
    return NextResponse.json(
      { error: "This action is still processing. Try again in a moment." },
      {
        status: 409,
        headers: { [IDEMPOTENCY_HEADER]: idem.key, "Retry-After": "1" },
      }
    );
  }

  const idempotencyKey = idem.key;

  async function reply(status: number, payload: unknown) {
    await saveIdempotencyResponse(idempotencyKey, status, payload);
    return NextResponse.json(payload, {
      status,
      headers: idempotencyKey ? { [IDEMPOTENCY_HEADER]: idempotencyKey } : undefined,
    });
  }

  try {
    const karigarId = String(body.karigarId ?? "");
    const weightGrams = Number(body.weightGrams);
    // P5-01: the agreed labour rate rides on the slip; the validator defaults it to 380.
    const labourRatePerGram = parsed.data.labourRatePerGram ?? 380;
    const purity = String(body.purity ?? "22K");
    const job = String(body.job ?? "").trim();
    const isWedding = Boolean(body.isWedding);
    const wastageAgreedPct = Number(body.wastageAgreedPct);
    const dueDate = new Date(body.dueDate);
    const customerName = String(body.customerName ?? "").trim().slice(0, 80) || null;
    const customerPhone = String(body.customerPhone ?? "").trim().slice(0, 24) || null;
    const requestedSource = String(body.source ?? "typed");
    const photo = body.photo ? normaliseSlipPhoto(body.photo) : null;
    if (body.photo && !photo) {
      return reply(400, {
        error: "The scale photo record is not valid. Read the photo again.",
      });
    }
    const source = photo
      ? "photo"
      : ["voice", "typed", "photo"].includes(requestedSource)
        ? requestedSource
        : "typed";

    if (
      !karigarId ||
      !weightGrams ||
      weightGrams <= 0 ||
      !job ||
      !isFinite(wastageAgreedPct) ||
      isNaN(dueDate.getTime())
    ) {
      return reply(400, {
        error: "Fill every field: karigar, weight, job, due date, wastage.",
      });
    }

    const karigar = await db.karigar.findUnique({ where: { id: karigarId } });
    if (!karigar) return reply(404, { error: "Karigar not found." });

    // P9-04: `number` is max + 1, which two overlapping taps can read at the
    // same instant. The unique index on `number` decides the winner; the loser
    // re-reads the head and tries again, so correctness no longer depends on the
    // in-process ledger queue or on luck.
    let slip: Awaited<ReturnType<typeof db.slip.create>> | null = null;

    for (let attempt = 1; attempt <= SLIP_NUMBER_ATTEMPTS; attempt += 1) {
      const last = await db.slip.findFirst({
        orderBy: { number: "desc" },
        select: { number: true },
      });
      const number = (last?.number ?? 210) + 1;

      try {
        slip = await db.slip.create({
          data: {
            number,
            // P5-04b: the slip belongs to the shop that issued it.
            jewellerId: actor.jewellerId ?? null,
            karigarId,
            weightGrams: Math.round(weightGrams * 100) / 100,
            purity,
            job,
            isWedding,
            dueDate,
            wastageAgreedPct: Math.round(wastageAgreedPct * 100) / 100,
            status: "ISSUED",
            source,
            photos: photo ? { create: { ...photo, actor: "jeweller" } } : undefined,
            labourRatePerGram,
            makingCharges: makingCharges(weightGrams, labourRatePerGram),
            customerName,
            customerPhone,
            publicToken: newPublicToken(),
            // P1-06b: the refiner link gets its own token, so the customer's
            // status link can never be used to log scrap recovery.
            refinerToken: randomUUID(),
          },
        });
        break;
      } catch (error) {
        if (!isSlipNumberConflict(error)) throw error;
        if (attempt === SLIP_NUMBER_ATTEMPTS) {
          // Out of retries: free the idempotency key so the client can retry.
          await releaseIdempotency(idempotencyKey);
          return NextResponse.json(
            { error: "Could not allocate a slip number. Please try again." },
            { status: 500 }
          );
        }
        // Back off, with jitter, through widening windows. Two taps that retry
        // in lockstep collide again, and 20 simultaneous taps would otherwise
        // burn all five attempts fighting over the same number. A plain
        // two-way race resolves on the first retry (~0-250 ms); the later
        // windows only matter in a burst, where they let the field drain.
        const backoffMs = SLIP_NUMBER_BACKOFF_MS[attempt - 1] + Math.floor(Math.random() * 250);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }
    }

    if (!slip) {
      await releaseIdempotency(idempotencyKey);
      return NextResponse.json(
        { error: "Could not allocate a slip number. Please try again." },
        { status: 500 }
      );
    }

    await appendLedger(
      "ISSUE",
      `Slip #${slip.number} issued — ${slip.weightGrams.toFixed(2)} g, ${purity}, ${job}, to ${karigar.name}. Agreed wastage ${slip.wastageAgreedPct}%. Jeweller tapped.`,
      slip.id
    );

    return reply(200, { slip });
  } catch (error) {
    // Do not leave a claimed key behind if the handler failed.
    await releaseIdempotency(idempotencyKey);
    throw error;
  }
}
