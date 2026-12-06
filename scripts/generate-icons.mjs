/**
 * Zero-dependency PNG icon generator for LingoFlash.
 * Renders a crisp rounded-square indigo-to-cyan gradient badge with a stylized lightning/translation glyph.
 */
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const iconsDir = resolve(__dirname, '../public/icons');
mkdirSync(iconsDir, { recursive: true });

// Precompute CRC32 table
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Lightning bolt polygon in normalized [0..1] coordinates
const bolt = [
  [0.56, 0.16],
  [0.27, 0.54],
  [0.48, 0.54],
  [0.42, 0.84],
  [0.73, 0.45],
  [0.52, 0.45],
];

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = size * 0.22;
  const pad = size * 0.04;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 2x2 supersampling for crisp anti-aliasing
      let rAcc = 0, gAcc = 0, bAcc = 0, aAcc = 0;
      for (let sy = 0; sy < 2; sy++) {
        for (let sx = 0; sx < 2; sx++) {
          const px = x + (sx + 0.5) / 2;
          const py = y + (sy + 0.5) / 2;

          // Rounded rect SDF
          const cx = Math.max(pad + radius, Math.min(size - pad - radius, px));
          const cy = Math.max(pad + radius, Math.min(size - pad - radius, py));
          const dist = Math.hypot(px - cx, py - cy);

          if (dist <= radius) {
            const nx = px / size;
            const ny = py / size;

            if (pointInPolygon(nx, ny, bolt)) {
              // Crisp white lightning bolt
              rAcc += 255;
              gAcc += 255;
              bAcc += 255;
              aAcc += 255;
            } else {
              // Vibrant indigo (#4F46E5) -> cyan (#06B6D4) diagonal gradient
              const t = Math.min(1, Math.max(0, (nx + ny) * 0.55));
              rAcc += Math.round(79 + (6 - 79) * t);
              gAcc += Math.round(70 + (182 - 70) * t);
              bAcc += Math.round(229 + (212 - 229) * t);
              aAcc += 255;
            }
          }
        }
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(rAcc / 4);
      rgba[idx + 1] = Math.round(gAcc / 4);
      rgba[idx + 2] = Math.round(bAcc / 4);
      rgba[idx + 3] = Math.round(aAcc / 4);
    }
  }

  return encodePng(size, size, rgba);
}

for (const size of [16, 32, 48, 128]) {
  writeFileSync(resolve(iconsDir, `icon${size}.png`), renderIcon(size));
}

console.log('[LingoFlash] Generated icons: 16, 32, 48, 128px');
