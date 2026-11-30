// 生成演示图：原图 → 曲线混淆 → 解混淆还原（node scripts/make-demo.mjs）
// 自带极简 PNG 编码器（8-bit RGBA + deflate），无第三方依赖。
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const m = html.match(/\/\/ ==================== CORE BEGIN ====================([\s\S]*?)\/\/ ==================== CORE END ====================/);
const core = new Function(m[1] + '; return { scramble };')();

// ---- PNG 编码 ----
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
    raw[y * (w * 4 + 1)] = 0;   // filter: none
    for (let x = 0; x < w * 4; x++) raw[y * (w * 4 + 1) + 1 + x] = rgba[y * w * 4 + x];
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- 画一张有辨识度的测试图：渐变天空 + 太阳 + 山 + 房子 ----
const W = 256, H = 172;
const img = new Uint8ClampedArray(W * H * 4);
function px(x, y, r, g, b) {
  const i = 4 * (y * W + x);
  img[i] = r; img[i + 1] = g; img[i + 2] = b; img[i + 3] = 255;
}
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    // 天空渐变
    let r = 40 + y * 0.5, g = 120 + y * 0.35, b = 220 - y * 0.25;
    // 太阳
    const dx = x - 196, dy = y - 44;
    if (dx * dx + dy * dy < 26 * 26) { r = 255; g = 196; b = 60; }
    // 远山
    if (y > 108 - Math.abs((x % 128) - 64) * 0.55) { r = 70; g = 92; b = 74; }
    // 近山
    if (y > 128 - Math.abs((x % 90) - 45) * 0.8) { r = 44; g = 66; b = 50; }
    // 地面
    if (y > 138) { r = 92; g = 70; b = 52; }
    // 房子
    if (x > 36 && x < 92 && y > 92 && y < 138) { r = 210; g = 180; b = 140; }
    if (x > 30 && x < 98 && y > 74 && y <= 92 && Math.abs(x - 64) <= (y - 74) * 1.9) { r = 170; g = 60; b = 50; }
    if (x > 56 && x < 72 && y > 108 && y < 138) { r = 90; g = 56; b = 36; }   // 门
    if (x > 104 && x < 124 && y > 104 && y < 124) { r = 240; g = 240; b = 240; } // 窗
    px(x, y, r | 0, g | 0, b | 0);
  }
}

const OUT = new URL('../assets/', import.meta.url);
writeFileSync(new URL('demo-1-original.png', OUT), encodePNG(W, H, img));

// ---- 混淆（曲线模式 + 密钥 demo123）----
const KEY = 'demo123';
const enc = core.scramble('gilbert', img, W, H, KEY, true);
writeFileSync(new URL('demo-2-scrambled.png', OUT), encodePNG(W, H, enc));

// ---- 解混淆还原并校验 ----
const dec = core.scramble('gilbert', enc, W, H, KEY, false);
for (let i = 0; i < img.length; i++) {
  if (dec[i] !== img[i]) throw new Error('演示图还原失败 @' + i);
}
writeFileSync(new URL('demo-3-restored.png', OUT), encodePNG(W, H, dec));
console.log('✓ demo-1-original.png / demo-2-scrambled.png / demo-3-restored.png 生成完毕，还原逐字节一致');
