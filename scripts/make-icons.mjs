import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const name = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])), 0);
  return Buffer.concat([len, name, data, crc]);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function cubicBezier(t, p0, p1, p2, p3) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function renderIcon(size) {
  const bg = [0x12, 0x11, 0x10];
  const border = [0x2e, 0x2a, 0x26];
  const accent = [0xd9, 0x8a, 0x3c];
  const dot = [0xf3, 0xed, 0xe6];
  const base = [0x45, 0x3f, 0x39];

  // Sample curve polyline in 0..512 coords
  const pts = [[108, 352], [148, 352]];
  for (let i = 1; i <= 24; i++) {
    const t = i / 24;
    pts.push([
      cubicBezier(t, 148, 178, 192, 242),
      cubicBezier(t, 352, 352, 184, 184),
    ]);
  }
  for (let i = 1; i <= 24; i++) {
    const t = i / 24;
    pts.push([
      cubicBezier(t, 242, 292, 316, 404),
      cubicBezier(t, 184, 184, 320, 342),
    ]);
  }

  const scale = size / 512;
  const raw = Buffer.alloc(size * (1 + size * 4));

  for (let y = 0; y < size; y++) {
    const rowOff = y * (1 + size * 4);
    raw[rowOff] = 0; // filter none
    const sy = (y + 0.5) / scale;
    for (let x = 0; x < size; x++) {
      const sx = (x + 0.5) / scale;
      let r = bg[0], g = bg[1], b = bg[2];

      // Subtle inner frame
      const inFrame = sx > 32 && sx < 480 && sy > 32 && sy < 480;
      const inInner = sx > 36 && sx < 476 && sy > 36 && sy < 476;
      if (inFrame && !inInner) {
        r = border[0]; g = border[1]; b = border[2];
      }

      // Baseline
      if (distToSegment(sx, sy, 108, 388, 404, 388) < 5) {
        r = base[0]; g = base[1]; b = base[2];
      }

      // Curve stroke
      let minD = 9999;
      for (let i = 0; i < pts.length - 1; i++) {
        const d = distToSegment(sx, sy, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
        if (d < minD) minD = d;
      }
      if (minD <= 13) {
        r = accent[0]; g = accent[1]; b = accent[2];
      } else if (minD <= 14.5) {
        const a = 1 - (minD - 13) / 1.5;
        r = Math.round(r * (1 - a) + accent[0] * a);
        g = Math.round(g * (1 - a) + accent[1] * a);
        b = Math.round(b * (1 - a) + accent[2] * a);
      }

      // Peak dot
      const dd = Math.hypot(sx - 242, sy - 184);
      if (dd <= 22) {
        r = dot[0]; g = dot[1]; b = dot[2];
      } else if (dd <= 23.5) {
        const a = 1 - (dd - 22) / 1.5;
        r = Math.round(r * (1 - a) + dot[0] * a);
        g = Math.round(g * (1 - a) + dot[1] * a);
        b = Math.round(b * (1 - a) + dot[2] * a);
      }

      const px = rowOff + 1 + x * 4;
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

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public', { recursive: true });
writeFileSync('public/pwa-192x192.png', renderIcon(192));
writeFileSync('public/pwa-512x512.png', renderIcon(512));
writeFileSync('public/apple-touch-icon.png', renderIcon(180));
console.log('Generated PWA icons.');
