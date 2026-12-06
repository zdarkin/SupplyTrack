import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9_-]+\.(webp|jpe?g)$/;

export async function GET(
  _request: Request,
  context: { params: { filename: string } }
) {
  const filename = context.params.filename;
  if (!SAFE_FILENAME_REGEX.test(filename)) {
    return NextResponse.json({ error: "Invalid filename." }, { status: 400 });
  }

  const filePath = path.join(
    process.cwd(),
    "public",
    "uploads",
    "inventory",
    filename
  );

  try {
    const fileBuffer = await readFile(filePath);
    const contentType = filename.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
      },
    });
  } catch {
    return NextResponse.json({ error: "Image not found." }, { status: 404 });
  }
}
