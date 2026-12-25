"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import jsQR from "jsqr";
import {
  Camera,
  CameraOff,
  Loader2,
  QrCode,
  Search,
  Upload,
} from "lucide-react";
import { parseBorrowerQrPayload } from "@/lib/qr-protocol";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function formatScannedLabel(raw: string): {
  display: string;
  inputValue: string;
} {
  const parsed = parseBorrowerQrPayload(raw);
  if (parsed.kind === "user") {
    return {
      display:
        parsed.phase === "return"
          ? `${parsed.idNumber} · Return QR`
          : parsed.idNumber,
      inputValue: parsed.idNumber,
    };
  }
  if (parsed.kind === "reservation_code") {
    const resCode = `#RES-${String(parsed.reservationId).padStart(4, "0")}`;
    return { display: resCode, inputValue: resCode };
  }
  if (parsed.kind === "invalid_qr") {
    return { display: "Unverified QR pass", inputValue: parsed.raw };
  }
  return { display: parsed.query, inputValue: parsed.query };
}

interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue?: string }>>;
}

interface QrScannerPanelProps {
  onLookup: (rawValue: string) => void;
  searching: boolean;
  initialQuery?: string;
}

export function QrScannerPanel({
  onLookup,
  searching,
  initialQuery = "",
}: QrScannerPanelProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [manualQuery, setManualQuery] = useState(initialQuery);
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const handleDecodedValue = useCallback(
    (decoded: string) => {
      const cleaned = decoded.trim();
      if (!cleaned) return;
      const formatted = formatScannedLabel(cleaned);
      setLastScannedCode(formatted.display);
      setManualQuery(formatted.inputValue);
      stopCamera();
      onLookup(cleaned);
    },
    [onLookup, stopCamera]
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setCameraError(
        "Webcam access is unavailable in this browser. Upload a QR screenshot or enter the borrower ID below."
      );
      return;
    }

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
      } catch (envErr) {
        if (
          envErr instanceof Error &&
          (envErr.name === "OverconstrainedError" ||
            envErr.name === "NotFoundError" ||
            envErr.name === "ConstraintNotSatisfiedError")
        ) {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        } else {
          throw envErr;
        }
      }
      streamRef.current = stream;
      setCameraActive(true);

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }

      const BarcodeDetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts: {
            formats: string[];
          }) => BarcodeDetectorLike;
        }
      ).BarcodeDetector;

      const detector = BarcodeDetectorCtor
        ? new BarcodeDetectorCtor({ formats: ["qr_code"] })
        : null;

      let lastCheckMs = 0;
      const scanFrame = async (timestamp: number) => {
        if (!streamRef.current || !videoRef.current) return;

        if (timestamp - lastCheckMs >= 200) {
          lastCheckMs = timestamp;
          const v = videoRef.current;
          if (v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            try {
              if (detector) {
                const hits = await detector.detect(v);
                const firstHit = hits.find((h) => h.rawValue)?.rawValue;
                if (firstHit) {
                  handleDecodedValue(firstHit);
                  return;
                }
              }

              const canvas = canvasRef.current;
              if (canvas) {
                canvas.width = v.videoWidth;
                canvas.height = v.videoHeight;
                const ctx = canvas.getContext("2d", {
                  willReadFrequently: true,
                });
                if (ctx) {
                  ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
                  const imageData = ctx.getImageData(
                    0,
                    0,
                    canvas.width,
                    canvas.height
                  );
                  const qrResult = jsQR(
                    imageData.data,
                    imageData.width,
                    imageData.height,
                    { inversionAttempts: "dontInvert" }
                  );
                  if (qrResult?.data) {
                    handleDecodedValue(qrResult.data);
                    return;
                  }
                }
              }
            } catch {
              // Ignore single-frame decode exceptions and continue scanning
            }
          }
        }

        rafRef.current = window.requestAnimationFrame((ts) => {
          void scanFrame(ts);
        });
      };

      rafRef.current = window.requestAnimationFrame((ts) => {
        void scanFrame(ts);
      });
    } catch (error) {
      stopCamera();
      const message =
        error instanceof Error && error.name === "NotAllowedError"
          ? "Camera permission was denied. Allow webcam access or use QR image upload / manual ID lookup."
          : "No active webcam detected. Use QR image upload or manual Student/Faculty ID lookup.";
      setCameraError(message);
    }
  }, [handleDecodedValue, stopCamera]);

  async function handleQrImageUpload(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setCameraError(null);

    try {
      const bitmap = await createImageBitmap(file);
      const canvas = canvasRef.current ?? document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) {
        setCameraError("Unable to read uploaded QR image.");
        return;
      }
      ctx.drawImage(bitmap, 0, 0);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: "attemptBoth",
      });
      bitmap.close();

      if (!decoded?.data) {
        setCameraError(
          "No valid QR code found in the uploaded image. Try a clearer screenshot or enter the ID manually."
        );
        return;
      }

      handleDecodedValue(decoded.data);
    } catch {
      setCameraError("Could not read the selected image. Try a clearer screenshot.");
    }
  }

  function handleManualSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!manualQuery.trim()) return;
    onLookup(manualQuery.trim());
  }

  return (
    <div className="space-y-3">
      {/* Webcam Viewport */}
      <div className="overflow-hidden rounded-xl border border-[#CBD5E1] bg-[#18181B]">
        <div className="relative flex aspect-video w-full items-center justify-center bg-[#18181B]">
          <video
            ref={videoRef}
            muted
            playsInline
            aria-label="Live webcam scanner preview for borrower QR pass"
            className={`h-full w-full object-cover ${
              cameraActive ? "block" : "hidden"
            }`}
          />
          {!cameraActive ? (
            <div className="flex flex-col items-center px-4 py-6 text-center text-[#E4E4E7]">
              <QrCode
                className="h-9 w-9 text-[#8EC5EA]"
                aria-hidden="true"
              />
              <p className="mt-2 text-xs font-semibold text-white">
                Borrower QR Webcam Ready
              </p>
              <p className="mt-0.5 max-w-xs text-[11px] text-[#CBD5E1]">
                Scan a Nursing Student or Clinical Instructor&rsquo;s on-screen
                QR pass. Equipment items do not use QR stickers.
              </p>
            </div>
          ) : (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-6 rounded-xl border-2 border-[#8EC5EA]/80 shadow-[0_0_0_9999px_rgba(24,24,27,0.3)]"
            />
          )}
        </div>
        <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#27272A] bg-[#27272A] px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            {cameraActive ? (
              <Button
                type="button"
                size="sm"
                onClick={stopCamera}
                className="h-8 bg-[#991B1B] text-xs font-semibold text-white hover:bg-[#7F1D1D]"
              >
                <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stop</span>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={() => void startCamera()}
                className="h-8 bg-[#0070A8] text-xs font-semibold text-white hover:bg-[#005C8A]"
              >
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Scan QR</span>
              </Button>
            )}

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleQrImageUpload(e)}
              className="hidden"
              aria-label="Upload borrower QR screenshot"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              className="h-8 border-[#52525B] bg-[#18181B] text-xs font-medium text-[#E0F2FE] hover:bg-[#3F3F46] hover:text-white"
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload</span>
            </Button>
          </div>

          {lastScannedCode ? (
            <span className="truncate font-mono text-[11px] text-[#8EC5EA]">
              Scanned: {lastScannedCode}
            </span>
          ) : null}
        </div>
      </div>

      {cameraError ? (
        <p
          role="status"
          className="rounded-lg border border-amber-200 bg-[#FEF3C7] px-3 py-2 text-xs text-[#92400E]"
        >
          {cameraError}
        </p>
      ) : null}

      {/* Manual ID / QR Code Fallback */}
      <search>
        <form onSubmit={handleManualSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <label htmlFor="counter-borrower-lookup" className="sr-only">
              Look up borrower by ID number, QR code, reservation code, or name
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#52525B]"
              aria-hidden="true"
            />
            <Input
              id="counter-borrower-lookup"
              name="q"
              type="search"
              enterKeyHint="search"
              value={manualQuery}
              onChange={(e) => setManualQuery(e.target.value)}
              placeholder="Enter Student/Faculty ID (e.g., BSN-25-0201), #RES-, or name..."
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              className="h-10 border-[#CBD5E1] bg-white pl-9 text-sm text-[#18181B]"
            />
          </div>
          <Button
            type="submit"
            disabled={searching || !manualQuery.trim()}
            aria-label={searching ? "Searching" : "Find"}
            className="h-10 bg-[#0070A8] px-4 text-xs font-semibold text-white hover:bg-[#005C8A]"
          >
            {searching ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              "Find"
            )}
          </Button>
        </form>
      </search>
    </div>
  );
}
