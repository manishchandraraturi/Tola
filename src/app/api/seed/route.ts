import { NextResponse } from "next/server";
import { reseed } from "@/lib/tola";
import { requireJeweller } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (process.env.NEXT_PUBLIC_DEMO !== "1")
    return NextResponse.json({ error: "Demo mode disabled" }, { status: 403 });
  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;
  await reseed();
  return NextResponse.json({ ok: true });
}
