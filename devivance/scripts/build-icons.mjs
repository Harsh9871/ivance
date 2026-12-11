import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ICONS_DIR = path.resolve(import.meta.dirname, "..", "icons");
fs.mkdirSync(ICONS_DIR, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const tag = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0);
  return Buffer.concat([len, tag, data, crcBuf]);
}

function renderPng(size) {
  const rowStride = 1 + size * 4;
  const raw = Buffer.alloc(rowStride * size);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const radius = size * 0.44;
  const corner = size * 0.22;

  for (let y = 0; y < size; y++) {
    const rowOff = y * rowStride;
    raw[rowOff] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const px = rowOff + 1 + x * 4;
      const dx = Math.max(0, Math.abs(x - cx) - (size / 2 - corner));
      const dy = Math.max(0, Math.abs(y - cy) - (size / 2 - corner));
      const inRoundedBox = dx * dx + dy * dy <= corner * corner;

      if (!inRoundedBox) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Base dark obsidian glass (#0a1020)
      let r = 10;
      let g = 16;
      let b = 32;

      const borderDist = Math.min(x, y, size - 1 - x, size - 1 - y);
      if (borderDist < Math.max(1, size * 0.07)) {
        r = 56;
        g = 189;
        b = 248;
      }

      // Stylized "pulse / node" diagonal waveform in sky cyan (#38bdf8) -> indigo (#6366f1)
      const nx = x / size;
      const ny = y / size;
      const waveY =
        nx < 0.28
          ? 0.54
          : nx < 0.42
            ? 0.54 - (nx - 0.28) * 1.9
            : nx < 0.58
              ? 0.27 + (nx - 0.42) * 3.1
              : nx < 0.72
                ? 0.77 - (nx - 0.58) * 1.7
                : 0.53;
      const stroke = Math.max(0.065, 1.4 / size);
      if (nx >= 0.16 && nx <= 0.84 && Math.abs(ny - waveY) <= stroke) {
        r = 56;
        g = 189;
        b = 248;
      }

      // Outer subtle glow ring
      const distC = Math.hypot(x - cx, y - cy);
      if (Math.abs(distC - radius * 0.85) < Math.max(0.8, size * 0.025) && borderDist > size * 0.12) {
        r = Math.min(255, r + 14);
        g = Math.min(255, g + 26);
        b = Math.min(255, b + 52);
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk("IHDR", ihdr),
    makeChunk("IDAT", compressed),
    makeChunk("IEND", Buffer.alloc(0)),
  ]);
}

for (const size of [16, 32, 48, 128]) {
  const outPath = path.join(ICONS_DIR, `icon${size}.png`);
  fs.writeFileSync(outPath, renderPng(size));
}

console.log("[Devivance] Generated PNG icons in", ICONS_DIR);
