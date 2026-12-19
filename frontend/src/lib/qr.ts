/**
 * Standards-compliant ISO/IEC 18004 Byte-mode QR Code matrix generator (Versions 1-10, ECC Level M)
 * plus RGBA ImageData QR decoder powered by jsQR.
 */
import jsQR from "jsqr";

const jsQrFn: typeof jsQR =
  typeof jsQR === "function" ? jsQR : (jsQR as unknown as { default: typeof jsQR }).default;

export interface QrMatrix {
  version: number;
  size: number;
  modules: boolean[][];
}

type VersionSpec = {
  version: number;
  totalCodewords: number;
  ecPerBlock: number;
  g1Blocks: number;
  g1Data: number;
  g2Blocks: number;
  g2Data: number;
  alignment: number[];
};

// ISO/IEC 18004 Table 9 — ECC Level M (supports up to ~213 UTF-8 bytes)
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, totalCodewords: 26, ecPerBlock: 10, g1Blocks: 1, g1Data: 16, g2Blocks: 0, g2Data: 0, alignment: [] },
  { version: 2, totalCodewords: 44, ecPerBlock: 16, g1Blocks: 1, g1Data: 28, g2Blocks: 0, g2Data: 0, alignment: [6, 18] },
  { version: 3, totalCodewords: 70, ecPerBlock: 26, g1Blocks: 1, g1Data: 44, g2Blocks: 0, g2Data: 0, alignment: [6, 22] },
  { version: 4, totalCodewords: 100, ecPerBlock: 18, g1Blocks: 2, g1Data: 32, g2Blocks: 0, g2Data: 0, alignment: [6, 26] },
  { version: 5, totalCodewords: 134, ecPerBlock: 24, g1Blocks: 2, g1Data: 43, g2Blocks: 0, g2Data: 0, alignment: [6, 30] },
  { version: 6, totalCodewords: 172, ecPerBlock: 16, g1Blocks: 4, g1Data: 27, g2Blocks: 0, g2Data: 0, alignment: [6, 34] },
  { version: 7, totalCodewords: 196, ecPerBlock: 18, g1Blocks: 4, g1Data: 31, g2Blocks: 0, g2Data: 0, alignment: [6, 22, 38] },
  { version: 8, totalCodewords: 242, ecPerBlock: 22, g1Blocks: 2, g1Data: 38, g2Blocks: 2, g2Data: 39, alignment: [6, 24, 42] },
  { version: 9, totalCodewords: 292, ecPerBlock: 22, g1Blocks: 3, g1Data: 36, g2Blocks: 2, g2Data: 37, alignment: [6, 26, 46] },
  { version: 10, totalCodewords: 346, ecPerBlock: 26, g1Blocks: 4, g1Data: 43, g2Blocks: 1, g2Data: 44, alignment: [6, 28, 50] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_EXP[i + 255] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const factor = GF_EXP[i] ?? 1;
    for (let j = 0; j < poly.length; j++) {
      const p = poly[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ p;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(p, factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = (data[i] ?? 0) ^ (res[0] ?? 0);
    res.copyWithin(0, 1);
    res[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        res[j] = (res[j] ?? 0) ^ gfMul(gen[j + 1] ?? 0, factor);
      }
    }
  }
  return res;
}

function appendBits(bits: number[], value: number, count: number) {
  for (let i = count - 1; i >= 0; i--) {
    bits.push((value >>> i) & 1);
  }
}

function selectVersion(byteLength: number): VersionSpec {
  for (const spec of VERSION_SPECS) {
    const totalDataCws = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
    const countBits = spec.version >= 10 ? 16 : 8;
    const requiredBits = 4 + countBits + byteLength * 8;
    if (requiredBits <= totalDataCws * 8) {
      return spec;
    }
  }
  throw new Error("QR payload exceeds supported Version 10 capacity");
}

function buildCodewords(bytes: Uint8Array, spec: VersionSpec): number[] {
  const totalDataCws = spec.g1Blocks * spec.g1Data + spec.g2Blocks * spec.g2Data;
  const maxBits = totalDataCws * 8;
  const countBits = spec.version >= 10 ? 16 : 8;

  const bits: number[] = [];
  appendBits(bits, 0b0100, 4); // Byte mode
  appendBits(bits, bytes.length, countBits);
  for (const b of bytes) appendBits(bits, b, 8);

  const termBits = Math.min(4, maxBits - bits.length);
  for (let i = 0; i < termBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCws: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    let cw = 0;
    for (let j = 0; j < 8; j++) cw = (cw << 1) | (bits[i + j] ?? 0);
    dataCws.push(cw);
  }

  let padToggle = true;
  while (dataCws.length < totalDataCws) {
    dataCws.push(padToggle ? 0xec : 0x11);
    padToggle = !padToggle;
  }

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.g1Blocks; i++) {
    const blk = Uint8Array.from(dataCws.slice(offset, offset + spec.g1Data));
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEcc(blk, spec.ecPerBlock));
    offset += spec.g1Data;
  }
  for (let i = 0; i < spec.g2Blocks; i++) {
    const blk = Uint8Array.from(dataCws.slice(offset, offset + spec.g2Data));
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeEcc(blk, spec.ecPerBlock));
    offset += spec.g2Data;
  }

  const interleaved: number[] = [];
  const maxDataLen = Math.max(spec.g1Data, spec.g2Data);
  for (let col = 0; col < maxDataLen; col++) {
    for (const blk of dataBlocks) {
      if (col < blk.length) interleaved.push(blk[col] ?? 0);
    }
  }
  for (let col = 0; col < spec.ecPerBlock; col++) {
    for (const ec of ecBlocks) {
      interleaved.push(ec[col] ?? 0);
    }
  }
  return interleaved;
}

class BitGrid {
  readonly size: number;
  readonly data: Uint8Array;

  constructor(size: number, source?: Uint8Array) {
    this.size = size;
    this.data = source ? new Uint8Array(source) : new Uint8Array(size * size);
  }

  get(r: number, c: number): boolean {
    return (this.data[r * this.size + c] ?? 0) === 1;
  }

  set(r: number, c: number, dark: boolean): void {
    if (r >= 0 && r < this.size && c >= 0 && c < this.size) {
      this.data[r * this.size + c] = dark ? 1 : 0;
    }
  }

  clone(): BitGrid {
    return new BitGrid(this.size, this.data);
  }

  toBooleanMatrix(): boolean[][] {
    const rows: boolean[][] = [];
    for (let r = 0; r < this.size; r++) {
      const row: boolean[] = [];
      for (let c = 0; c < this.size; c++) {
        row.push(this.get(r, c));
      }
      rows.push(row);
    }
    return rows;
  }
}

function createFunctionGrid(spec: VersionSpec): { grid: BitGrid; fnMask: BitGrid } {
  const size = spec.version * 4 + 17;
  const grid = new BitGrid(size);
  const fnMask = new BitGrid(size);

  const setFn = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      grid.set(r, c, dark);
      fnMask.set(r, c, true);
    }
  };

  const drawFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = top + r;
        const cc = left + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          inOuter &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFn(rr, cc, dark);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    setFn(6, i, dark);
    setFn(i, 6, dark);
  }

  // Alignment patterns
  const pos = spec.alignment;
  for (const r of pos) {
    for (const c of pos) {
      if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 8) || (r >= size - 8 && c <= 8)) {
        continue;
      }
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFn(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Reserve format info cells & dark module
  for (let i = 0; i < 9; i++) {
    if (!fnMask.get(8, i)) setFn(8, i, false);
    if (!fnMask.get(i, 8)) setFn(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    setFn(8, size - 1 - i, false);
    setFn(size - 1 - i, 8, false);
  }
  setFn(spec.version * 4 + 9, 8, true);

  // Version information for versions >= 7 (18-bit BCH(18,6) generator 0x1F25)
  if (spec.version >= 7) {
    let rem = spec.version;
    for (let i = 0; i < 12; i++) {
      rem = (rem << 1) ^ (((rem >>> 11) & 1) * 0x1f25);
    }
    const verBits = (spec.version << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = ((verBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFn(a, b, bit);
      setFn(b, a, bit);
    }
  }

  return { grid, fnMask };
}

function drawFormatBits(grid: BitGrid, maskIdx: number) {
  const size = grid.size;
  // ECC Level M indicator = 0b00
  const data = (0b00 << 3) | maskIdx;
  let rem = data;
  for (let i = 0; i < 10; i++) {
    rem = (rem << 1) ^ (((rem >>> 9) & 1) * 0x537);
  }
  const bits = ((data << 10) | rem) ^ 0x5412;

  for (let i = 0; i < 15; i++) {
    const bit = ((bits >>> i) & 1) === 1;
    if (i < 6) grid.set(i, 8, bit);
    else if (i < 8) grid.set(i + 1, 8, bit);
    else grid.set(size - 15 + i, 8, bit);

    if (i < 8) grid.set(8, size - 1 - i, bit);
    else if (i < 9) grid.set(8, 15 - i, bit);
    else grid.set(8, 14 - i, bit);
  }
}

function maskPredicate(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function penaltyScore(grid: BitGrid): number {
  const size = grid.size;
  let score = 0;

  for (let r = 0; r < size; r++) {
    let runRow = 1;
    let runCol = 1;
    for (let c = 1; c < size; c++) {
      if (grid.get(r, c) === grid.get(r, c - 1)) {
        runRow++;
      } else {
        if (runRow >= 5) score += 3 + (runRow - 5);
        runRow = 1;
      }
      if (grid.get(c, r) === grid.get(c - 1, r)) {
        runCol++;
      } else {
        if (runCol >= 5) score += 3 + (runCol - 5);
        runCol = 1;
      }
    }
    if (runRow >= 5) score += 3 + (runRow - 5);
    if (runCol >= 5) score += 3 + (runCol - 5);
  }

  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const m = grid.get(r, c);
      if (m === grid.get(r, c + 1) && m === grid.get(r + 1, c) && m === grid.get(r + 1, c + 1)) {
        score += 3;
      }
    }
  }

  let dark = 0;
  for (let i = 0; i < grid.data.length; i++) {
    if (grid.data[i] === 1) dark++;
  }
  const pct = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(pct - 50) / 5) * 10;

  return score;
}

export function generateQrMatrix(value: string): QrMatrix {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(value);
  const spec = selectVersion(bytes.length);
  const codewords = buildCodewords(bytes, spec);
  const { grid: baseGrid, fnMask } = createFunctionGrid(spec);
  const size = spec.version * 4 + 17;

  let bitIndex = 0;
  const totalBits = codewords.length * 8;
  let upward = true;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (let colOffset = 0; colOffset < 2; colOffset++) {
        const c = right - colOffset;
        if (!fnMask.get(r, c)) {
          let dark = false;
          if (bitIndex < totalBits) {
            const cw = codewords[bitIndex >>> 3] ?? 0;
            dark = ((cw >>> (7 - (bitIndex & 7))) & 1) === 1;
            bitIndex++;
          }
          baseGrid.set(r, c, dark);
        }
      }
    }
    upward = !upward;
  }

  let bestGrid = baseGrid;
  let bestScore = Infinity;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = baseGrid.clone();
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!fnMask.get(r, c) && maskPredicate(mask, r, c)) {
          candidate.set(r, c, !candidate.get(r, c));
        }
      }
    }
    drawFormatBits(candidate, mask);
    const s = penaltyScore(candidate);
    if (s < bestScore) {
      bestScore = s;
      bestGrid = candidate;
    }
  }

  return { version: spec.version, size, modules: bestGrid.toBooleanMatrix() };
}

/** Decodes a QR payload from an RGBA pixel buffer (supports light and inverted dark-mode QRs). */
export function decodeQrFromImageData(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) return null;
  const result = jsQrFn(data, width, height, { inversionAttempts: "attemptBoth" });
  const text = result?.data?.trim();
  return text ? text : null;
}

/** Decodes a QR code from a user-selected image file (PNG, JPG, WebP, or downloaded PayTrack SVG). */
export async function decodeQrFromImageFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error("Could not load the selected image"));
      image.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width || 320;
    const natH = img.naturalHeight || img.height || 320;
    const maxDim = Math.max(natW, natH);
    const scale = maxDim < 400 ? Math.min(4, 480 / maxDim) : maxDim > 1024 ? 1024 / maxDim : 1;
    const width = Math.max(1, Math.round(natW * scale));
    const height = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Canvas image decoding is unavailable in this browser");

    // Paint white behind SVGs/transparent PNGs before drawing so dark modules keep clean contrast.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const imageData = ctx.getImageData(0, 0, width, height);
    const decoded = decodeQrFromImageData(imageData.data, width, height);
    if (!decoded) {
      throw new Error("No QR code detected in that image. Try a clearer crop or paste the QR link.");
    }
    return decoded;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
