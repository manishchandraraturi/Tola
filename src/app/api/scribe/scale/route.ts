import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import {
  MAX_SCALE_IMAGE_BYTES,
  parseVisionScaleJson,
  sanitizeScaleFilename,
  scalePhotoHash,
  type ScaleReading,
} from "@/lib/scale-photo";

export const dynamic = "force-dynamic";

// Scale photo → weight. P6-02: no demo readings and no invented weights. If the
// vision model is not configured the request fails loudly, and if the model
// cannot read the display the jeweller is told to type the weight himself.
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const VISION_PROMPT =
  'Read the weight shown on this jewellery scale. Reply with ONLY JSON: {"weightGrams": number, "confidence": number between 0 and 1, "raw": "the text you saw"}. Use grams. If the display is unreadable, return {"weightGrams": 0, "confidence": 0, "raw": ""}.';

function unreadable() {
  return NextResponse.json(
    { error: "Could not read the scale. Please type the weight." },
    { status: 422 }
  );
}

export async function POST(req: NextRequest) {
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;

  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    return NextResponse.json(
      { error: "Vision API not configured. Please enter weight manually." },
      { status: 400 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const rawFilename = String(body.filename ?? "");
  const filename = sanitizeScaleFilename(rawFilename);
  const trimmedBase64 = String(body.imageBase64 ?? "").replace(/^data:[^;]+;base64,/, "");

  if (!trimmedBase64) {
    return NextResponse.json(
      { error: "Upload a photo of the scale display, or type the weight." },
      { status: 400 }
    );
  }

  if (trimmedBase64.length > Math.ceil((MAX_SCALE_IMAGE_BYTES * 4) / 3) + 128) {
    return NextResponse.json(
      { error: "That photo is too large. Use a photo under 6 MB." },
      { status: 413 }
    );
  }

  const bytes = Buffer.from(trimmedBase64, "base64");
  if (!bytes.length) {
    return NextResponse.json({ error: "The photo was empty." }, { status: 400 });
  }
  if (bytes.length > MAX_SCALE_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "That photo is too large. Use a photo under 6 MB." },
      { status: 413 }
    );
  }

  const mimeType = String(body.mimeType ?? "image/jpeg").toLowerCase();
  if (!ALLOWED_IMAGE_TYPES.includes(mimeType)) {
    return NextResponse.json(
      { error: "Use a JPEG, PNG or WebP photo of the scale display." },
      { status: 415 }
    );
  }

  const sha256 = scalePhotoHash(bytes);
  const baseUrl = (process.env.OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");

  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: process.env.OPENAI_VISION_MODEL ?? process.env.OPENAI_MODEL ?? "gpt-4o-mini",
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: VISION_PROMPT },
              {
                type: "image_url",
                image_url: { url: `data:${mimeType};base64,${trimmedBase64}` },
              },
            ],
          },
        ],
      }),
      // Multimodal payloads do not fit callLlm's text-only shape, so this route
      // keeps its own fetch — with its own hard abort.
      signal: AbortSignal.timeout(20_000),
    });

    if (!res.ok) return unreadable();
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const reading: ScaleReading | null = parseVisionScaleJson(
      String(data.choices?.[0]?.message?.content ?? "")
    );
    if (!reading) return unreadable();

    return NextResponse.json({
      reading,
      sha256,
      filename,
      provider: "vision",
      isDemo: false,
    });
  } catch {
    return unreadable();
  }
}
