import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const BG = [6, 5, 5];
const GOLD = [230, 181, 102];
const POINTS = [[8, 25], [8, 7], [24, 25], [24, 7]];
const HALF_WIDTH = 1;

function png(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([length, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function segmentDistance(px, py, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function glyphDistance(u, v) {
  let best = Infinity;
  for (let i = 0; i < POINTS.length - 1; i++) {
    const [ax, ay] = POINTS[i];
    const [bx, by] = POINTS[i + 1];
    best = Math.min(best, segmentDistance(u, v, ax, ay, bx, by));
  }
  return best;
}

function render(size, { rounded, glyphScale }) {
  const rgba = Buffer.alloc(size * size * 4);
  const samples = 3;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let coverage = 0;
      let gold = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const u = ((x + (sx + 0.5) / samples) / size) * 32;
          const v = ((y + (sy + 0.5) / samples) / size) * 32;
          if (rounded) {
            const dx = Math.max(Math.abs(u - 16) - 9, 0);
            const dy = Math.max(Math.abs(v - 16) - 9, 0);
            if (Math.hypot(dx, dy) - 7 > 0) continue;
          }
          coverage++;
          const gu = (u - 16) / glyphScale + 16;
          const gv = (v - 16) / glyphScale + 16;
          if (glyphDistance(gu, gv) <= HALF_WIDTH) gold++;
        }
      }
      const total = samples * samples;
      const alpha = coverage / total;
      const mix = coverage ? gold / coverage : 0;
      const offset = (y * size + x) * 4;
      rgba[offset] = Math.round(BG[0] + (GOLD[0] - BG[0]) * mix);
      rgba[offset + 1] = Math.round(BG[1] + (GOLD[1] - BG[1]) * mix);
      rgba[offset + 2] = Math.round(BG[2] + (GOLD[2] - BG[2]) * mix);
      rgba[offset + 3] = Math.round(alpha * 255);
    }
  }
  return png(size, size, rgba);
}

const outDir = join(process.cwd(), 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const targets = [
  ['icon-192.png', 192, { rounded: true, glyphScale: 1 }],
  ['icon-512.png', 512, { rounded: true, glyphScale: 1 }],
  ['icon-maskable-512.png', 512, { rounded: false, glyphScale: 0.72 }],
  ['apple-touch-icon.png', 180, { rounded: false, glyphScale: 0.86 }],
];

for (const [name, size, options] of targets) {
  const file = join(outDir, name);
  writeFileSync(file, render(size, options));
  console.log(`${name} ${size}x${size}`);
}
