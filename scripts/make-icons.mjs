// Draws the app icon (a mic on the shop's yellow) as PNGs: node scripts/make-icons.mjs
// No dependencies: shapes are distance functions, anti-aliased by 4×4 supersampling.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const BG = [0xf2, 0xb2, 0x33], FG = [0x1b, 0x16, 0x08];

// in units where the icon is 0..1; the mic stays inside the maskable safe zone (centre 60%)
const capsule = (x, y, cx, y1, y2, r) => Math.hypot(x - cx, y - Math.min(Math.max(y, y1), y2)) - r;
function ink(x, y) {
  const body = capsule(x, y, 0.5, 0.3, 0.47, 0.085);                       // mic head
  const ring = Math.abs(Math.hypot(x - 0.5, y - 0.47) - 0.155) - 0.025;     // U-shaped holder…
  const holder = y < 0.47 ? 1 : ring;                                       // …lower half only
  const stem = Math.max(Math.abs(x - 0.5) - 0.025, Math.abs(y - 0.68) - 0.055);
  const base = capsule(y, x, 0.735, 0.41, 0.59, 0.025);                      // horizontal foot
  return Math.min(body, holder, stem, base) <= 0;
}

function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size), N = 4;
  for (let py = 0; py < size; py++) {
    raw[py * (size * 3 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      let hit = 0;
      for (let sy = 0; sy < N; sy++) for (let sx = 0; sx < N; sx++) hit += ink((px + (sx + 0.5) / N) / size, (py + (sy + 0.5) / N) / size);
      const a = hit / (N * N), o = py * (size * 3 + 1) + 1 + px * 3;
      for (let c = 0; c < 3; c++) raw[o + c] = Math.round(BG[c] * (1 - a) + FG[c] * a);
    }
  }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = b => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (~c) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

mkdirSync("public/icons", { recursive: true });
for (const s of [192, 512]) writeFileSync(`public/icons/icon-${s}.png`, png(s));
console.log("wrote public/icons/icon-192.png, icon-512.png");
