import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { put } from "@vercel/blob";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth/server";

const MAX_UPLOAD_BYTES = 150 * 1024; // 150 KB hard cap for ~100 KB compressed images

function detectImageType(buffer: Buffer): "webp" | "jpg" | null {
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "webp";
  }

  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return "jpg";
  }

  return null;
}

export async function POST(request: Request) {
  const auth = await requireRole(["CSR Custodian"]);
  if (auth.errorResponse) {
    return auth.errorResponse;
  }

  try {
    const formData = await request.formData();
    const fileEntry = formData.get("file");

    if (!(fileEntry instanceof File)) {
      return NextResponse.json(
        { error: "Select an apparatus photo to upload." },
        { status: 400 }
      );
    }

    if (fileEntry.size === 0 || fileEntry.size > MAX_UPLOAD_BYTES) {
      return NextResponse.json(
        {
          error:
            "The photo is empty or too large. Please choose a different image.",
        },
        { status: 400 }
      );
    }

    if (
      fileEntry.type !== "image/webp" &&
      fileEntry.type !== "image/jpeg"
    ) {
      return NextResponse.json(
        {
          error:
            "Please upload a standard image file (JPG, PNG, or WebP).",
        },
        { status: 400 }
      );
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const detectedExt = detectImageType(buffer);

    if (!detectedExt) {
      return NextResponse.json(
        {
          error:
            "This file does not appear to be a valid image. Please select another photo.",
        },
        { status: 400 }
      );
    }

    const filename = `${randomUUID()}.${detectedExt}`;
    const blobPathname = `inventory/${filename}`;
    const mimeType = detectedExt === "webp" ? "image/webp" : "image/jpeg";

    if (process.env.BLOB_READ_WRITE_TOKEN) {
      try {
        const blob = await put(blobPathname, buffer, {
          access: "public",
          contentType: mimeType,
        });

        return NextResponse.json(
          {
            image_url: blob.url,
            sizeBytes: buffer.length,
            mimeType,
            storage: "vercel-blob",
          },
          { status: 201 }
        );
      } catch (publicErr) {
        const message =
          publicErr instanceof Error ? publicErr.message : String(publicErr);
        if (!message.toLowerCase().includes("private")) {
          throw publicErr;
        }

        await put(blobPathname, buffer, {
          access: "private",
          contentType: mimeType,
        });

        return NextResponse.json(
          {
            image_url: `/api/inventory-images/${blobPathname}`,
            sizeBytes: buffer.length,
            mimeType,
            storage: "vercel-blob-private",
          },
          { status: 201 }
        );
      }
    }

    if (process.env.VERCEL) {
      return NextResponse.json(
        {
          error:
            "Photo storage is not configured on this server yet. Connect a Vercel Blob store to enable uploads.",
        },
        { status: 503 }
      );
    }

    const uploadDir = path.join(
      process.cwd(),
      "public",
      "uploads",
      "inventory"
    );
    await mkdir(uploadDir, { recursive: true });
    await writeFile(path.join(uploadDir, filename), buffer);

    return NextResponse.json(
      {
        image_url: `/api/uploads/inventory/${filename}`,
        sizeBytes: buffer.length,
        mimeType,
        storage: "local",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Inventory image upload error:", error);
    return NextResponse.json(
      { error: "Unable to save inventory image right now." },
      { status: 500 }
    );
  }
}
