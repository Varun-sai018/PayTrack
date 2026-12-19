import { describe, expect, it } from "vitest";
import { decodeQrFromImageData, generateQrMatrix } from "./qr";

function renderMatrixToRgba(payload: string, scale = 4, quiet = 4) {
  const qr = generateQrMatrix(payload);
  const total = qr.size + quiet * 2;
  const dim = total * scale;
  const data = new Uint8ClampedArray(dim * dim * 4);
  data.fill(255); // opaque white background
  for (let r = 0; r < qr.size; r++) {
    const row = qr.modules[r];
    if (!row) continue;
    for (let c = 0; c < qr.size; c++) {
      if (!row[c]) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const y = (r + quiet) * scale + dy;
          const x = (c + quiet) * scale + dx;
          const idx = (y * dim + x) * 4;
          data[idx] = 17;
          data[idx + 1] = 19;
          data[idx + 2] = 24;
        }
      }
    }
  }
  return { data, width: dim, height: dim };
}

describe("QR matrix generator", () => {
  it("generates a valid Version 4+ QR matrix with finder, timing, and dark module for UPI payloads", () => {
    const payload = "upi://pay?pa=alice.sharma@paytrack&pn=Alice Sharma&am=250.00&cu=INR";
    const qr = generateQrMatrix(payload);

    expect(qr.version).toBeGreaterThanOrEqual(4);
    expect(qr.size).toBe(qr.version * 4 + 17);
    expect(qr.modules).toHaveLength(qr.size);

    // Top-left 7x7 finder pattern outer ring is dark, inner 5x5 ring is light, center 3x3 is dark
    expect(qr.modules[0]?.[0]).toBe(true);
    expect(qr.modules[6]?.[6]).toBe(true);
    expect(qr.modules[1]?.[1]).toBe(false);
    expect(qr.modules[3]?.[3]).toBe(true);

    // Bottom-left and top-right finders + mandatory dark module
    expect(qr.modules[qr.size - 1]?.[0]).toBe(true);
    expect(qr.modules[0]?.[qr.size - 1]).toBe(true);
    expect(qr.modules[qr.version * 4 + 9]?.[8]).toBe(true);

    // Timing pattern alternating bits along row 6
    expect(qr.modules[6]?.[8]).toBe(true);
    expect(qr.modules[6]?.[9]).toBe(false);
    expect(qr.modules[6]?.[10]).toBe(true);
  });

  it("supports longer dynamic PayTrack UPI payloads up to Version 10", () => {
    const longPayload =
      "upi://pay?pa=very.long.qa.customer.name@paytrack&pn=Very Long Customer Name For Testing&am=9999.99&cu=INR";
    const qr = generateQrMatrix(longPayload);
    expect(qr.version).toBeGreaterThan(4);
    expect(qr.version).toBeLessThanOrEqual(10);
  });

  it("round-trips a PayTrack UPI payload between generateQrMatrix and decodeQrFromImageData", () => {
    const payload = "upi://pay?pa=varun.sai@paytrack&pn=Varun Sai&am=499.00&cu=INR";
    const { data, width, height } = renderMatrixToRgba(payload);
    expect(decodeQrFromImageData(data, width, height)).toBe(payload);
  });
});
