import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set("tola_session", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  res.cookies.set("tola_demo_return", "", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 0 });
  return res;
}