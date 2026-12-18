import { useMemo } from "react";
import { generateQrMatrix } from "@/lib/qr";
import { cn } from "@/lib/utils";

type QrCodeSvgProps = {
  value: string;
  size?: number;
  label?: string;
  className?: string;
};

/** Renders a crisp vector ISO 18004 QR Code SVG with a 4-module quiet zone. */
export function QrCodeSvg({ value, size = 200, label = "UPI QR code", className }: QrCodeSvgProps) {
  const path = useMemo(() => {
    const matrix = generateQrMatrix(value);
    const quiet = 4;
    const total = matrix.size + quiet * 2;
    const segments: string[] = [];
    for (let r = 0; r < matrix.size; r++) {
      const row = matrix.modules[r];
      if (!row) continue;
      for (let c = 0; c < matrix.size; c++) {
        if (row[c]) {
          segments.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
        }
      }
    }
    return { viewBox: `0 0 ${total} ${total}`, d: segments.join("") };
  }, [value]);

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={path.viewBox}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      className={cn("rounded-2xl bg-white p-2 shadow-xs ring-1 ring-border", className)}
    >
      <rect width="100%" height="100%" fill="#ffffff" />
      <path d={path.d} fill="#111318" />
    </svg>
  );
}
