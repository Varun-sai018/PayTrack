import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { Camera, CameraOff, RefreshCw, SwitchCamera, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { decodeQrFromImageData, decodeQrFromImageFile } from "@/lib/qr";
import { cn } from "@/lib/utils";

type QrCameraScannerProps = {
  active: boolean;
  onScan: (payload: string) => void;
  warning?: string;
  onSwitchToManual?: () => void;
};

function friendlyCameraError(err: unknown): string {
  const name = err instanceof Error ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was denied. Allow camera access in your browser, or upload a QR image / paste the link.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "No camera found on this device. Upload a QR image or paste the QR link instead.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Camera is currently in use by another application. Close it and retry, or upload a QR image.";
  }
  if (name === "OverconstrainedError") {
    return "Selected camera isn't available. Try flipping the camera or uploading a QR image.";
  }
  return "Couldn't start camera scanning. Upload a QR image or paste the QR link instead.";
}

export function QrCameraScanner({
  active,
  onScan,
  warning,
  onSwitchToManual,
}: QrCameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [status, setStatus] = useState<"starting" | "scanning" | "error">("starting");
  const [cameraError, setCameraError] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [decodingFile, setDecodingFile] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  useEffect(() => {
    if (!active || typeof window === "undefined") {
      stopStream();
      return;
    }

    if (!window.isSecureContext) {
      setStatus("error");
      setCameraError(
        "Live camera scanning requires HTTPS (or localhost). Upload a QR image or paste the link instead.",
      );
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus("error");
      setCameraError(
        "This browser does not support camera access. Upload a QR image or paste the link instead.",
      );
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let lastScanAt = 0;
    let lastPayload = "";
    let lastPayloadAt = 0;

    setStatus("starting");
    setCameraError("");

    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        video.srcObject = stream;
        await video.play().catch(() => undefined);

        if (cancelled) {
          stopStream();
          return;
        }

        setStatus("scanning");

        navigator.mediaDevices
          .enumerateDevices?.()
          .then((devices) => {
            if (!cancelled) {
              const cams = devices.filter((d) => d.kind === "videoinput");
              setHasMultipleCameras(cams.length > 1);
            }
          })
          .catch(() => undefined);

        const tick = (now: number) => {
          if (cancelled) return;
          if (now - lastScanAt >= 120) {
            lastScanAt = now;
            const el = videoRef.current;
            if (
              el &&
              el.readyState >= el.HAVE_ENOUGH_DATA &&
              el.videoWidth > 0 &&
              el.videoHeight > 0
            ) {
              const targetW = Math.min(640, el.videoWidth);
              const targetH = Math.max(1, Math.round((el.videoHeight / el.videoWidth) * targetW));
              const canvas = canvasRef.current ?? document.createElement("canvas");
              canvasRef.current = canvas;
              if (canvas.width !== targetW || canvas.height !== targetH) {
                canvas.width = targetW;
                canvas.height = targetH;
              }
              const ctx = canvas.getContext("2d", { willReadFrequently: true });
              if (ctx) {
                ctx.drawImage(el, 0, 0, targetW, targetH);
                const imgData = ctx.getImageData(0, 0, targetW, targetH);
                const decoded = decodeQrFromImageData(imgData.data, targetW, targetH);
                if (decoded && (decoded !== lastPayload || now - lastPayloadAt > 2500)) {
                  lastPayload = decoded;
                  lastPayloadAt = now;
                  onScanRef.current(decoded);
                }
              }
            }
          }
          rafId = window.requestAnimationFrame(tick);
        };

        rafId = window.requestAnimationFrame(tick);
      } catch (err) {
        if (!cancelled) {
          setStatus("error");
          setCameraError(friendlyCameraError(err));
        }
      }
    };

    void start();

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      stopStream();
    };
  }, [active, facingMode, retryToken, stopStream]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadError("");
    setDecodingFile(true);
    try {
      const payload = await decodeQrFromImageFile(file);
      onScanRef.current(payload);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Could not decode QR image");
    } finally {
      setDecodingFile(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-ink text-ink-foreground">
        {status === "error" ? (
          <div className="flex min-h-[210px] flex-col items-center justify-center gap-3 p-5 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-white/10">
              <CameraOff className="h-5 w-5 text-ink-muted" aria-hidden="true" />
            </div>
            <p className="max-w-xs text-xs leading-relaxed text-ink-muted">{cameraError}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setRetryToken((t) => t + 1)}
              >
                <RefreshCw className="h-3.5 w-3.5" /> Retry camera
              </Button>
              {onSwitchToManual && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="border-white/20 bg-transparent text-ink-foreground hover:bg-white/10 hover:text-ink-foreground"
                  onClick={onSwitchToManual}
                >
                  Paste link
                </Button>
              )}
            </div>
          </div>
        ) : (
          <div className="relative aspect-[4/3] w-full bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={cn("h-full w-full object-cover", facingMode === "user" && "scale-x-[-1]")}
            />

            {/* Viewfinder frame reticle */}
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-8">
              <div className="relative h-44 w-44 rounded-2xl shadow-[0_0_0_9999px_rgba(12,14,19,0.42)]">
                <span className="absolute -left-0.5 -top-0.5 h-6 w-6 rounded-tl-xl border-l-[3px] border-t-[3px] border-highlight" />
                <span className="absolute -right-0.5 -top-0.5 h-6 w-6 rounded-tr-xl border-r-[3px] border-t-[3px] border-highlight" />
                <span className="absolute -bottom-0.5 -left-0.5 h-6 w-6 rounded-bl-xl border-b-[3px] border-l-[3px] border-highlight" />
                <span className="absolute -bottom-0.5 -right-0.5 h-6 w-6 rounded-br-xl border-b-[3px] border-r-[3px] border-highlight" />
              </div>
            </div>

            <div className="absolute left-3 right-3 top-3 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/65 px-3 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
                <Camera className="h-3 w-3 text-highlight" aria-hidden="true" />
                {status === "starting" ? "Starting camera..." : "Point camera at a PayTrack QR"}
              </span>
              {hasMultipleCameras && (
                <button
                  type="button"
                  onClick={() =>
                    setFacingMode((m) => (m === "environment" ? "user" : "environment"))
                  }
                  aria-label="Flip camera"
                  className="inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur-xs transition hover:bg-black/80"
                >
                  <SwitchCamera className="h-3.5 w-3.5" aria-hidden="true" />
                  Flip
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {warning && (
        <p className="rounded-xl border border-warning/30 bg-warning/10 px-3 py-2 text-xs font-medium text-warning">
          {warning}
        </p>
      )}
      {uploadError && (
        <p className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive">
          {uploadError}
        </p>
      )}

      <div className="flex items-center gap-2">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.svg"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload QR code image"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="flex-1"
          loading={decodingFile}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload className="h-3.5 w-3.5" />
          Upload QR image
        </Button>
        {onSwitchToManual && (
          <Button type="button" variant="ghost" size="sm" onClick={onSwitchToManual}>
            Paste link instead
          </Button>
        )}
      </div>
    </div>
  );
}
