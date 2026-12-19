import { NextResponse } from "next/server";
import { MAX_IMAGE_BYTES, prepareImage } from "@/lib/images/prepare";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACCEPTED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

type ImageFormField = FormDataEntryValue | null;

function isFile(value: ImageFormField): value is File {
  return typeof File !== "undefined" && value instanceof File;
}

function response(message: string, code: string, status: number) {
  return NextResponse.json({ ok: false, code, message }, { status });
}

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return response("The upload could not be read. Please choose the images again.", "INVALID_FORM", 400);
  }

  const person = form.get("personPhoto");
  const garment = form.get("garmentPhoto");
  const consent = form.get("consent") === "true";
  const volumeShift = Number(form.get("volumeShift"));
  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim();

  if (!isFile(person) || !isFile(garment)) {
    return response("Add both a person photo and a garment photo.", "MISSING_IMAGE", 400);
  }
  if (!consent) {
    return response("Confirm adult status and permission before any photo is processed.", "CONSENT_REQUIRED", 400);
  }
  if (![2, 3, 4].includes(volumeShift)) {
    return response("Choose a simulated volume adjustment between 2% and 4%.", "INVALID_VOLUME_SHIFT", 400);
  }
  if (!idempotencyKey || idempotencyKey.length > 160) {
    return response("The request could not be identified safely. Please try again.", "INVALID_IDEMPOTENCY_KEY", 400);
  }

  for (const file of [person, garment]) {
    if (!ACCEPTED_TYPES.has(file.type)) {
      return response("Use a JPEG, PNG, WebP or AVIF image.", "UNSUPPORTED_IMAGE_TYPE", 415);
    }
    if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
      return response("Each image must be smaller than 2 MB after browser compression.", "IMAGE_SIZE_LIMIT", 413);
    }
  }

  try {
    const [personPrepared, garmentPrepared] = await Promise.all([
      prepareImage(Buffer.from(await person.arrayBuffer())),
      prepareImage(Buffer.from(await garment.arrayBuffer())),
    ]);

    // Intentionally do not forward images or spend credits until the provider
    // adapter is verified against Clothsy's official API documentation.
    if (!process.env.CLOTHSY_API_KEY) {
      return response(
        "Both photos passed local image checks. Clothsy is not connected yet, so no photo has been sent and no credit has been used.",
        "CLOTHSY_KEY_MISSING",
        503,
      );
    }

    return NextResponse.json(
      {
        ok: false,
        code: "CLOTHSY_ADAPTER_PENDING",
        message:
          "The server has a Clothsy key, but the verified provider adapter is not complete. No photos were sent and no credit was used.",
        prepared: {
          person: { width: personPrepared.width, height: personPrepared.height, format: personPrepared.format },
          garment: { width: garmentPrepared.width, height: garmentPrepared.height, format: garmentPrepared.format },
        },
      },
      { status: 501 },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "An image could not be decoded.";
    return response(message, "IMAGE_PREPARATION_FAILED", 422);
  }
}
