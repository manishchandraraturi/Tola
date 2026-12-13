import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  const tmp = process.env.TEMP ?? process.env.TMP ?? "/tmp";
  const file = `${tmp}/tola-demo-switch-${process.pid}-${Date.now()}.db`.replace(/\\/g, "/");
  return { url: `file:${file}` };
});

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: hoisted.url } } });
  return { db };
});

import { db } from "@/lib/db";
import { reseed } from "@/lib/tola";
import { COOKIE_NAME, signSession, verifySession } from "@/lib/auth";
import { POST as demoSwitch } from "@/app/api/auth/demo-switch/route";
import { POST as confirmSlip } from "@/app/api/slips/[id]/confirm/route";

function req(
  body: unknown,
  cookies: Record<string, string> = {}
): NextRequest {
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  return new NextRequest("http://localhost/api/auth/demo-switch", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(cookieHeader ? { cookie: cookieHeader } : {}),
    },
    body: JSON.stringify(body),
  });
}

describe("P14-01 /api/auth/demo-switch", () => {
  let jewellerId = "";
  let linkedKarigarId = "";
  let unlinkedKarigarId = "";
  let slipId = "";

  beforeAll(async () => {
    const dbPath = hoisted.url.replace(/^file:/, "");
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
    execFileSync(
      process.platform === "win32" ? "npx.cmd" : "npx",
      ["prisma", "db", "push", "--skip-generate", "--accept-data-loss"],
      {
        env: { ...process.env, DATABASE_URL: hoisted.url },
        stdio: "ignore",
        shell: process.platform === "win32",
      }
    );
    await reseed();
    const jeweller = await db.jeweller.findFirstOrThrow();
    jewellerId = jeweller.id;
    const link = await db.karigarLink.findFirstOrThrow({
      where: { jewellerId },
    });
    linkedKarigarId = link.karigarId;
    const unlinked = await db.karigar.create({
      data: {
        name: "Unlinked Karigar",
        phone: "+91 99999 00001",
        speciality: "Rings",
        city: "Mysuru",
      },
    });
    unlinkedKarigarId = unlinked.id;
    const slip = await db.slip.findFirstOrThrow({
      where: { jewellerId, karigarId: linkedKarigarId },
    });
    slipId = slip.id;
  }, 60_000);

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await db.$disconnect();
    const dbPath = hoisted.url.replace(/^file:/, "");
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
  });

  it("returns 404 when NEXT_PUBLIC_DEMO is unset", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "");
    const token = signSession({ role: "jeweller", jewellerId });
    const res = await demoSwitch(
      req({ action: "to-karigar", karigarId: linkedKarigarId }, { [COOKIE_NAME]: token })
    );
    expect(res.status).toBe(404);
  });

  it("returns 401 without a session", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    const res = await demoSwitch(req({ action: "to-karigar", karigarId: linkedKarigarId }));
    expect(res.status).toBe(401);
  });

  it("returns 403 when a karigar calls to-karigar", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    const token = signSession({ role: "karigar", karigarId: linkedKarigarId });
    const res = await demoSwitch(
      req({ action: "to-karigar", karigarId: linkedKarigarId }, { [COOKIE_NAME]: token })
    );
    expect(res.status).toBe(403);
  });

  it("returns 403 when jeweller requests an unlinked karigar", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    const token = signSession({ role: "jeweller", jewellerId });
    const res = await demoSwitch(
      req({ action: "to-karigar", karigarId: unlinkedKarigarId }, { [COOKIE_NAME]: token })
    );
    expect(res.status).toBe(403);
  });

  it("switches jeweller to linked karigar and back with valid return cookie", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    const jToken = signSession({ role: "jeweller", jewellerId });
    const res = await demoSwitch(
      req({ action: "to-karigar", karigarId: linkedKarigarId }, { [COOKIE_NAME]: jToken })
    );
    expect(res.status).toBe(200);

    const sessionCookie = res.cookies.get(COOKIE_NAME)?.value ?? "";
    const returnCookie = res.cookies.get("tola_demo_return")?.value ?? "";
    expect(verifySession(sessionCookie)).toMatchObject({
      role: "karigar",
      karigarId: linkedKarigarId,
    });
    expect(verifySession(returnCookie)).toMatchObject({
      role: "jeweller",
      jewellerId,
    });

    const backRes = await demoSwitch(
      req(
        { action: "back" },
        { [COOKIE_NAME]: sessionCookie, tola_demo_return: returnCookie }
      )
    );
    expect(backRes.status).toBe(200);
    const restoredCookie = backRes.cookies.get(COOKIE_NAME)?.value ?? "";
    expect(verifySession(restoredCookie)).toMatchObject({
      role: "jeweller",
      jewellerId,
    });
    expect(backRes.cookies.get("tola_demo_return")?.value).toBe("");
  });

  it("returns 403 on back without or with a forged return cookie", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    const kToken = signSession({ role: "karigar", karigarId: linkedKarigarId });

    const missing = await demoSwitch(req({ action: "back" }, { [COOKIE_NAME]: kToken }));
    expect(missing.status).toBe(403);

    const forged = await demoSwitch(
      req({ action: "back" }, { [COOKIE_NAME]: kToken, tola_demo_return: "forged.token" })
    );
    expect(forged.status).toBe(403);
  });

  it("keeps existing confirm route returning 403 to a jeweller session", async () => {
    const jToken = signSession({ role: "jeweller", jewellerId });
    const confirmReq = new NextRequest(`http://localhost/api/slips/${slipId}/confirm`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: `${COOKIE_NAME}=${jToken}`,
      },
      body: JSON.stringify({}),
    });
    const res = await confirmSlip(confirmReq, { params: Promise.resolve({ id: slipId }) });
    expect(res.status).toBe(403);
  });
});
