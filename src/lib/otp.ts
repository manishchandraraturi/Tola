// Tola — OTP challenge library for dual-signed tap confirmation
// Never stores plaintext codes; uses HMAC-SHA256 with per-challenge salt.
// Rate-limited per actor via DB query: max 1 challenge per 10 minutes.
// Expires in 5 minutes. On consume: atomic attempt counter, 3-attempt lockout.
// Uses Node crypto built-in only, no new npm dependencies.

import crypto from "crypto";
import { db } from "@/lib/db";

// ----- Public API interfaces (unchanged) -----

export interface CreateOtpChallengeInput {
  actor: string; // "jeweller" | "karigar:<id>"
  purpose:
    | "issue"
    | "confirm"
    | "return"
    | "approve"
    | "resolve-dispute"
    | "confirm-payment";
  targetId?: string; // slipId or "new"
}

export interface CreateOtpChallengeOutput {
  ok: true;
  challengeId: string;
  expiresAt: string;
}

export interface CreateOtpChallengeError {
  ok: false;
  error: string;
  status?: number;
}

export type CreateOtpChallengeResult =
  | CreateOtpChallengeOutput
  | CreateOtpChallengeError;

export interface ConsumeOtpChallengeInput {
  challengeId: string;
  code: string;
  actor: string;
  purpose:
    | "issue"
    | "confirm"
    | "return"
    | "approve"
    | "resolve-dispute"
    | "confirm-payment";
  targetId?: string;
}

export interface ConsumeOtpChallengeOutput {
  ok: true;
  proof: `otp:${string}`;
}

export interface ConsumeOtpChallengeError {
  ok: false;
  error: string;
}

export type ConsumeOtpChallengeResult =
  | ConsumeOtpChallengeOutput
  | ConsumeOtpChallengeError;

// ----- createOtpChallenge -----------------------------------------------------

// Generates a 6-digit code with crypto.randomInt, creates a per-challenge random salt,
// stores HMAC-SHA256(code, salt) as codeHash, and the salt itself. Expires in 5 min.
// Rate-limited per actor: max 1 challenge per 10 minutes (DB query).

export async function createOtpChallenge(
  input: CreateOtpChallengeInput,
  client?: typeof db
): Promise<CreateOtpChallengeResult> {
  const dbClient = client || db;
  const actor = input.actor;

  // Rate limit: one live challenge per (actor, purpose, target) in a 10-minute
  // window. P10-06d: scoping by purpose lets the same person confirm a slip and
  // then approve it without waiting ten minutes, while an identical request is
  // still refused. Scoping by target keeps one slip's limit off another's.
  const recent = await dbClient.otpChallenge.findFirst({
    where: {
      actor,
      purpose: input.purpose,
      ...(input.targetId ? { targetId: input.targetId } : {}),
      createdAt: {
        gt: new Date(Date.now() - 10 * 60 * 1000),
      },
    },
    select: { id: true },
  });
  if (recent) {
    return {
      ok: false,
      error: "Too many OTP requests. Wait at least 10 minutes.",
      status: 429,
    };
  }

  // Generate a cryptographically secure 6-digit code
  const code = crypto.randomInt(100000, 999999).toString();

  // Generate a random per-challenge salt
  const salt = crypto.randomBytes(16).toString("hex");

  // Derive the code hash using HMAC-SHA256 with the per-challenge salt
  const codeHash = crypto
    .createHmac("sha256", salt)
    .update(code)
    .digest("hex");

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000); // 5 minutes

  // Write OtpChallenge row with salt and HMAC hash
  await dbClient.otpChallenge.create({
    data: {
      actor,
      purpose: input.purpose,
      targetId: input.targetId,
      codeHash,
      salt,
      attempts: 0,
      expiresAt,
    },
  });

  // Write NotificationLog entry so the user can see the OTP code (DEMO_SMS channel)
  const recipient = actor.includes("karigar")
    ? `karigar:${actor.split(":")[1] || "unknown"}`
    : actor;
  await dbClient.notificationLog.create({
    data: {
      channel: "DEMO_SMS",
      recipient,
      actor,
      text: `Tola OTP ${code} for ${input.purpose} (valid 5 min). Do not share.`,
      isDemo: true,
    },
  });

  const challenge = await dbClient.otpChallenge.findFirst({
    where: { actor, purpose: input.purpose, targetId: input.targetId },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  if (!challenge) return { ok: false, error: "Failed to create OTP challenge." };
  const challengeId = challenge.id;

  return {
    ok: true,
    challengeId,
    expiresAt: expiresAt.toISOString(),
  };
}

// ----- consumeOtpChallenge ----------------------------------------------------

// Verifies the code using HMAC-SHA256 with the stored per-challenge salt and
// timingSafeEqual. Increments attempts atomically. Locks out after 3 failures.
// Expired challenges fail. Reused challenge IDs fail.

export async function consumeOtpChallenge(
  input: ConsumeOtpChallengeInput,
  client?: typeof db
): Promise<ConsumeOtpChallengeResult> {
  const dbClient = client || db;
  const challenge = await dbClient.otpChallenge.findUnique({
    where: { id: input.challengeId },
  });

  if (!challenge) {
    return { ok: false, error: "Invalid or expired OTP challenge." };
  }

  // Check actor match
  if (challenge.actor !== input.actor) {
    // Atomic increment: only update if attempts < 3 and not expired
    await dbClient.otpChallenge.updateMany({
      where: {
        id: input.challengeId,
        attempts: { lt: 3 },
        expiresAt: { gt: new Date() },
      },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false, error: "OTP challenge does not match this actor." };
  }

  // Check purpose match
  if (challenge.purpose !== input.purpose) {
    await dbClient.otpChallenge.updateMany({
      where: {
        id: input.challengeId,
        attempts: { lt: 3 },
        expiresAt: { gt: new Date() },
      },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false, error: "OTP challenge purpose does not match." };
  }

  // Check targetId match (if provided)
  if (input.targetId && challenge.targetId !== input.targetId) {
    await dbClient.otpChallenge.updateMany({
      where: {
        id: input.challengeId,
        attempts: { lt: 3 },
        expiresAt: { gt: new Date() },
      },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false, error: "OTP challenge target does not match." };
  }

  // Check consumed
  if (challenge.consumedAt !== null) {
    return { ok: false, error: "OTP challenge already consumed." };
  }

  // Check expiry
  const now = new Date();
  if (now >= challenge.expiresAt) {
    return { ok: false, error: "OTP challenge expired." };
  }

  // Check attempts < 3 (via the stored value)
  if (challenge.attempts >= 3) {
    return { ok: false, error: "OTP challenge locked out: 3 or more failed attempts." };
  }

  // Verify code using HMAC-SHA256 with per-challenge salt and timingSafeEqual
  const salt = challenge.salt;
  const storedHash = challenge.codeHash;
  const inputHash = crypto
    .createHmac("sha256", salt)
    .update(input.code)
    .digest("hex");

  const ok = crypto.timingSafeEqual(
    Buffer.from(storedHash, "hex"),
    Buffer.from(inputHash, "hex")
  );

  if (!ok) {
    // Atomic increment on wrong code
    await dbClient.otpChallenge.updateMany({
      where: {
        id: input.challengeId,
        attempts: { lt: 3 },
        expiresAt: { gt: new Date() },
      },
      data: { attempts: { increment: 1 } },
    });
    return { ok: false, error: "Wrong OTP code." };
  }

  // Success: mark consumed and return proof
  await dbClient.otpChallenge.update({
    where: { id: input.challengeId },
    data: { consumedAt: now },
  });

  return {
    ok: true,
    proof: `otp:${challenge.id}`,
  };
}