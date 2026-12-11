// Disegna le icone dell'app (PNG + SVG) senza librerie: `npm run icons`.
// Sacchetto della spesa bianco con una spunta, su sfondo rosa -> viola -> azzurro.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { deflateSync } from 'node:zlib';

const out = resolve(import.meta.dirname, '..', 'icons');
mkdirSync(out, { recursive: true });

// ---- PNG minimo
const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- forme (coordinate su una tela da 512)
const STOPS = [[0, [255, 95, 162]], [0.5, [138, 92, 255]], [1, [35, 186, 233]]];
function gradient(u, v) {
  const t = Math.min(1, Math.max(0, (u + v) / 1024));
  const i = t < 0.5 ? 0 : 1;
  const [t0, c0] = STOPS[i];
  const [t1, c1] = STOPS[i + 1];
  const k = (t - t0) / (t1 - t0);
  const c = c0.map((x, j) => x + (c1[j] - x) * k);
  const h = Math.max(0, 1 - Math.hypot(u - 100, v - 75) / 310) * 0.35; // luce in alto a sinistra
  return c.map((x) => x + (255 - x) * h);
}
const roundRect = (u, v, x0, y0, x1, y1, r) => {
  const qx = Math.abs(u - (x0 + x1) / 2) - ((x1 - x0) / 2 - r);
  const qy = Math.abs(v - (y0 + y1) / 2) - ((y1 - y0) / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
const segment = (u, v, ax, ay, bx, by) => {
  const px = u - ax, py = v - ay, dx = bx - ax, dy = by - ay;
  const h = Math.min(1, Math.max(0, (px * dx + py * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - dx * h, py - dy * h);
};
// corpo a trapezio arrotondato: poligono interno + raggio (come una linea spessa)
const BODY = [[180.6, 234], [331.4, 234], [346.2, 376], [165.8, 376]];
const BODY_R = 34;
function polyDist(u, v, pts) {
  let inside = true;
  let d = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    d = Math.min(d, segment(u, v, ax, ay, bx, by));
    if ((bx - ax) * (v - ay) - (by - ay) * (u - ax) < 0) inside = false;
  }
  return inside ? -d : d;
}
const inBag = (u, v) => {
  if (polyDist(u, v, BODY) <= BODY_R) return true;
  return v <= 214 && Math.abs(Math.hypot(u - 256, v - 214) - 54) <= 9; // manico
};
const inCheck = (u, v) => Math.min(segment(u, v, 200, 304, 240, 344), segment(u, v, 240, 344, 316, 262)) <= 14;

function draw(size, { corner, scale }) {
  const px = Buffer.alloc(size * size * 4);
  const SS = 4;
  const k = 512 / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const u = (x + (sx + 0.5) / SS) * k;
          const v = (y + (sy + 0.5) / SS) * k;
          if (corner && roundRect(u, v, 0, 0, 512, 512, corner) > 0) continue;
          let c = gradient(u, v);
          // il disegno, ridotto verso il centro per le icone "maskable"
          const cu = 256 + (u - 256) / scale;
          const cv = 256 + (v - 256) / scale;
          if (inCheck(cu, cv)) c = [112, 72, 232];
          else if (inBag(cu, cv)) c = c.map((ch) => ch + (255 - ch) * 0.96);
          r += c[0]; g += c[1]; b += c[2]; a += 1;
        }
      }
      const i = (y * size + x) * 4;
      if (a) {
        px[i] = Math.round(r / a);
        px[i + 1] = Math.round(g / a);
        px[i + 2] = Math.round(b / a);
      }
      px[i + 3] = Math.round((a / (SS * SS)) * 255);
    }
  }
  return png(size, px);
}

const jobs = [
  ['icon-192.png', 192, { corner: 112, scale: 1 }],
  ['icon-512.png', 512, { corner: 112, scale: 1 }],
  ['maskable-512.png', 512, { corner: 0, scale: 0.8 }],
  ['apple-touch-icon.png', 180, { corner: 0, scale: 0.92 }],
];
for (const [name, size, opt] of jobs) {
  writeFileSync(join(out, name), draw(size, opt));
  console.log('ok', name);
}

writeFileSync(
  join(out, 'icon.svg'),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#ff5fa2"/><stop offset=".5" stop-color="#8a5cff"/><stop offset="1" stop-color="#23bae9"/>
    </linearGradient>
    <radialGradient id="h" cx="100" cy="75" r="310" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="512" height="512" rx="112" fill="url(#g)"/>
  <rect width="512" height="512" rx="112" fill="url(#h)"/>
  <g opacity=".96">
    <path d="M202 214a54 54 0 0 1 108 0" fill="none" stroke="#fff" stroke-width="18"/>
    <path d="M180.6 234H331.4L346.2 376H165.8Z" fill="#fff" stroke="#fff" stroke-width="68" stroke-linejoin="round"/>
  </g>
  <path d="M200 304l40 40 76-82" fill="none" stroke="#7048e8" stroke-width="28" stroke-linecap="round" stroke-linejoin="round"/>
</svg>
`,
);
console.log('ok icon.svg');
