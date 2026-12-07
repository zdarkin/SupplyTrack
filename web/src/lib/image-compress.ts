export interface CompressedImageResult {
  file: File;
  blob: Blob;
  originalBytes: number;
  compressedBytes: number;
  width: number;
  height: number;
  mimeType: "image/webp" | "image/jpeg";
  previewUrl: string;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: "image/webp" | "image/jpeg",
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function loadImageSource(
  file: File
): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        width: bitmap.width,
        height: bitmap.height,
        draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () =>
      reject(
        new Error(
          "Could not open the selected photo. Please try another image."
        )
      );
    el.src = objectUrl;
  });

  return {
    width: img.naturalWidth || img.width,
    height: img.naturalHeight || img.height,
    draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
    cleanup: () => URL.revokeObjectURL(objectUrl),
  };
}

export async function compressInventoryImage(
  file: File,
  options?: { maxBytes?: number; maxDimension?: number }
): Promise<CompressedImageResult> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Select a valid image file (PNG, JPEG, or WebP).");
  }

  const maxBytes = options?.maxBytes ?? 100 * 1024; // ~100 KB target
  const initialMaxDim = options?.maxDimension ?? 1024;

  const source = await loadImageSource(file);

  try {
    const dimensionSteps = [initialMaxDim, 720, 512, 384].filter(
      (dim, idx, arr) => arr.indexOf(dim) === idx
    );
    const qualitySteps = [0.82, 0.72, 0.62, 0.52, 0.42, 0.34];

    let bestBlob: Blob | null = null;
    let bestWidth = source.width;
    let bestHeight = source.height;
    let bestMime: "image/webp" | "image/jpeg" = "image/webp";

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error(
        "Your browser could not process this photo. Please try another image or browser."
      );
    }

    for (const maxDim of dimensionSteps) {
      const scale = Math.min(
        1,
        maxDim / Math.max(source.width, source.height, 1)
      );
      const targetWidth = Math.max(1, Math.round(source.width * scale));
      const targetHeight = Math.max(1, Math.round(source.height * scale));

      canvas.width = targetWidth;
      canvas.height = targetHeight;

      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      source.draw(ctx, targetWidth, targetHeight);

      for (const mimeCandidate of ["image/webp", "image/jpeg"] as const) {
        let supported = true;

        for (const quality of qualitySteps) {
          const blob = await canvasToBlob(canvas, mimeCandidate, quality);
          if (!blob) {
            supported = false;
            break;
          }
          // Safari/legacy fallback check: toBlob returns image/png if mime unsupported
          if (blob.type !== mimeCandidate) {
            supported = false;
            break;
          }

          if (!bestBlob || blob.size < bestBlob.size) {
            bestBlob = blob;
            bestWidth = targetWidth;
            bestHeight = targetHeight;
            bestMime = mimeCandidate;
          }

          if (blob.size <= maxBytes) {
            const ext = mimeCandidate === "image/webp" ? "webp" : "jpg";
            const baseName = file.name.replace(/\.[^.]+$/, "") || "apparatus";
            const compressedFile = new File([blob], `${baseName}.${ext}`, {
              type: mimeCandidate,
            });
            return {
              file: compressedFile,
              blob,
              originalBytes: file.size,
              compressedBytes: blob.size,
              width: targetWidth,
              height: targetHeight,
              mimeType: mimeCandidate,
              previewUrl: URL.createObjectURL(blob),
            };
          }
        }

        if (supported) {
          // Prefer WebP across smaller dimensions before falling back to JPEG
          break;
        }
      }
    }

    if (!bestBlob) {
      throw new Error(
        "Unable to prepare this photo for upload. Please try a different image."
      );
    }

    const ext = bestMime === "image/webp" ? "webp" : "jpg";
    const baseName = file.name.replace(/\.[^.]+$/, "") || "apparatus";
    const compressedFile = new File([bestBlob], `${baseName}.${ext}`, {
      type: bestMime,
    });

    return {
      file: compressedFile,
      blob: bestBlob,
      originalBytes: file.size,
      compressedBytes: bestBlob.size,
      width: bestWidth,
      height: bestHeight,
      mimeType: bestMime,
      previewUrl: URL.createObjectURL(bestBlob),
    };
  } finally {
    source.cleanup();
  }
}
