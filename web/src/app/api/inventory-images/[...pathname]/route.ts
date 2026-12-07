import { NextRequest, NextResponse } from "next/server";
import { get } from "@vercel/blob";
import { requireRole } from "@/lib/auth/server";

export const runtime = "nodejs";

const SAFE_PATH_REGEX = /^inventory\/[a-zA-Z0-9_-]+\.(webp|jpe?g)$/;

/**
 * Serves equipment reference photos stored in a private Vercel Blob store
 * to authenticated SupplyTrack users (Students, Clinical Instructors, CSR Staff).
 */
export async function GET(
  _req: NextRequest,
  context: { params: { pathname?: string[] } }
): Promise<Response> {
  const auth = await requireRole([
    "CSR Custodian",
    "Clinical Instructor",
    "Nursing Student",
  ]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  const segments = context.params?.pathname ?? [];
  const pathname = segments.join("/");
  if (!SAFE_PATH_REGEX.test(pathname)) {
    return NextResponse.json(
      { error: "Invalid image path." },
      { status: 400 }
    );
  }

  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    return NextResponse.json(
      { error: "Image storage is not configured." },
      { status: 404 }
    );
  }

  try {
    const result = await get(pathname, { access: "private" });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return NextResponse.json({ error: "Image not found." }, { status: 404 });
    }

    return new NextResponse(result.stream, {
      status: 200,
      headers: {
        "Content-Type": result.blob.contentType || "image/webp",
        "Cache-Control": "private, max-age=86400",
      },
    });
  } catch (error) {
    console.error("Private Blob read error:", error);
    return NextResponse.json(
      { error: "Unable to load equipment image right now." },
      { status: 500 }
    );
  }
}
