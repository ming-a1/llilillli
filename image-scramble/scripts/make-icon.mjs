// 生成站点图标 PNG（node make-icon.mjs）
// 图案：32×32 视野，深蓝底 + 蓝/紫/绿三块 + 橙色错位三角（几何打乱意象）
// 输出：icon-180.png（apple-touch-icon）、icon-32.png（favicon 兜底）
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// ---- PNG 编码（与 make-demo.mjs 相同的最小实现）----
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function encodePNG(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    for (let x = 0; x < w * 4; x++) raw[y * (w * 4 + 1) + 1 + x] = rgba[y * w * 4 + x];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- 图案定义（viewBox 32×32）----
const BG = [15, 23, 42];        // #0f172a 深蓝
const BLUE = [37, 99, 235];     // #2563eb
const PURPLE = [124, 58, 237];  // #7c3aed
const GREEN = [16, 185, 129];   // #10b981
const AMBER = [245, 158, 11];   // #f59e0b
const BLOCKS = [
  { x: 2, y: 2, w: 13, h: 13, c: BLUE },
  { x: 17, y: 2, w: 13, h: 13, c: PURPLE },
  { x: 2, y: 17, w: 13, h: 13, c: GREEN },
];
const inTriangle = (x, y) => x >= 17 && y >= 17 && x + y >= 47;  // (17,30)(30,17)(30,30)

function drawIcon(size) {
  const s = size / 32;
  const rgba = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (px + 0.5) / s, y = (py + 0.5) / s;   // 像素中心映射回 viewBox 坐标
      let c = BG;
      if (inTriangle(x, y)) c = AMBER;
      else for (const b of BLOCKS) {
        if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) { c = b.c; break; }
      }
      const i = 4 * (py * size + px);
      rgba[i] = c[0]; rgba[i + 1] = c[1]; rgba[i + 2] = c[2]; rgba[i + 3] = 255;
    }
  }
  return encodePNG(size, size, rgba);
}

const OUT = new URL('../assets/', import.meta.url);
writeFileSync(new URL('icon-180.png', OUT), drawIcon(180));
writeFileSync(new URL('icon-32.png', OUT), drawIcon(32));
writeFileSync(new URL('icon-192.png', OUT), drawIcon(192));
writeFileSync(new URL('icon-512.png', OUT), drawIcon(512));
console.log('✓ icon-180/32/192/512.png 生成完毕');
