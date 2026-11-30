// 验证 js/app.js 里 CORE 段的算法正确性：
//   1) Gilbert 曲线路径必须恰好覆盖每个像素一次（合法置换）
//   2) 四种模式 × 各种尺寸 × 各种密钥：混淆→解混淆 必须逐字节还原
//   3) 大图 + 随机像素压力测试
// 运行：node scripts/test-scramble.mjs
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const m = html.match(/\/\/ ==================== CORE BEGIN ====================([\s\S]*?)\/\/ ==================== CORE END ====================/);
if (!m) throw new Error('HTML 中未找到 CORE 代码段');
const core = new Function(
  m[1] +
  '; return { hash32, mulberry32, keyFloat, gilbertPath, scramble, scrambleGilbert, scramblePe2, scrambleBlock, scramblePixel };'
)();

let passed = 0;

// ---------- 1) Gilbert 路径合法性 ----------
const sizes = [
  [1, 1], [1, 7], [7, 1], [2, 2], [2, 3], [3, 2], [3, 5], [4, 4], [5, 5],
  [7, 3], [8, 8], [16, 16], [17, 9], [33, 17], [64, 64], [100, 37], [127, 129], [255, 254],
];
for (const [w, h] of sizes) {
  const p = core.gilbertPath(w, h);
  if (p.length !== w * h) throw new Error(`gilbertPath(${w}x${h}) 长度 ${p.length} != ${w * h}`);
  const seen = new Uint8Array(w * h);
  for (const v of p) {
    if (v >= w * h || seen[v]) throw new Error(`gilbertPath(${w}x${h}) 覆盖异常 @${v}`);
    seen[v] = 1;
  }
  passed++;
}
console.log(`✓ Gilbert 曲线路径合法（${sizes.length} 种尺寸，均恰好覆盖每个像素一次）`);

// ---------- 2) 往返一致性 ----------
function makePixels(n) {
  // 注意：不能用 Math.imul(i, C) & 255 这类低位字节——它只依赖 i mod 256，
  // 内容会周期性重复，干扰“打乱比例”统计。用 mulberry32 高位字节，分布均匀。
  const a = new Uint8ClampedArray(n);
  const rng = core.mulberry32(0x9e3779b9);
  for (let i = 0; i < n; i++) a[i] = Math.floor(rng() * 256);
  return a;
}
function roundTrip(mode, w, h, key) {
  const src = makePixels(w * h * 4);
  const enc = core.scramble(mode, src, w, h, key, true);
  const dec = core.scramble(mode, enc, w, h, key, false);
  for (let i = 0; i < src.length; i++) {
    if (dec[i] !== src[i]) {
      throw new Error(`${mode} ${w}x${h} key=${JSON.stringify(key)} 第 ${i} 字节未还原`);
    }
  }
  let diff = 0;
  for (let i = 0; i < src.length; i++) if (enc[i] !== src[i]) diff++;
  return diff / src.length;   // 被移动的字节比例
}
const keys = ['', '0.666', '0.5', 'abc', '中文密钥🔑', '12345', '0.000001'];
const rtSizes = [[1, 1], [2, 3], [32, 32], [33, 17], [64, 64], [100, 70], [127, 129]];
let minScramble = 1;
for (const mode of ['gilbert', 'pe2', 'block', 'pixel']) {
  for (const [w, h] of rtSizes) {
    for (const k of keys) {
      const ratio = roundTrip(mode, w, h, k);
      // 打乱比例断言的例外（只跳过比例断言，往返一致性仍然全量验证）：
      //   · N<2：无像素可动
      //   · 方块模式完整块不足 8 个：2×2 块有 25% 恒等概率，算法固有
      //   · pe2 + 病态小初值密钥（如 0.000001）：Logistic 序列约 9 次迭代才逃离近 0 区，
      //     小图前几行/列接近恒等（Logistic 固有行为）
      const noop = w * h < 2 ||
        (mode === 'block' && Math.floor(w / 32) * Math.floor(h / 32) < 8) ||
        (mode === 'pe2' && (w * h < 64 || k === '0.000001'));
      if (!noop && ratio < 0.5 && w * h >= 64) {
        throw new Error(`${mode} ${w}x${h} key=${JSON.stringify(k)} 打乱比例过低：${(ratio * 100).toFixed(1)}%`);
      }
      if (!noop && w * h >= 64) minScramble = Math.min(minScramble, ratio);
    }
  }
  passed++;
}
console.log(`✓ 往返一致性（4 模式 × ${rtSizes.length} 尺寸 × ${keys.length} 密钥，全部逐字节还原）`);
console.log(`  最小打乱比例：${(minScramble * 100).toFixed(1)}% 的字节被移动`);

// ---------- 2.5) 混淆等级：多层叠加往返一致 ----------
{
  const lvSizes = [[64, 64], [100, 70]];
  for (const mode of ['gilbert', 'pe2', 'block', 'pixel']) {
    for (let lv = 1; lv <= 5; lv++) {
      for (const [w, h] of lvSizes) {
        const src = makePixels(w * h * 4);
        const enc = core.scramble(mode, src, w, h, '等级密钥', true, lv);
        const dec = core.scramble(mode, enc, w, h, '等级密钥', false, lv);
        for (let i = 0; i < src.length; i++) {
          if (dec[i] !== src[i]) {
            throw new Error(`等级 ${lv} ${mode} ${w}x${h} 第 ${i} 字节未还原`);
          }
        }
        let diff = 0;
        for (let i = 0; i < src.length; i++) if (enc[i] !== src[i]) diff++;
        if (lv === 5 && diff / src.length < 0.5) {
          throw new Error(`等级5 ${mode} ${w}x${h} 打乱比例过低：${(diff / src.length * 100).toFixed(1)}%`);
        }
      }
    }
  }
  passed++;
  console.log('✓ 混淆等级 1~5 多层叠加往返一致（4 模式 × 2 尺寸）');
}

// ---------- 2.7) 等级1 + 空密钥曲线模式不受等级机制影响 ----------
{
  const w = 8, h = 8, N = w * h;
  const src = makePixels(N * 4);
  const a = core.scramble('gilbert', src, w, h, '', true, 1);
  const b = core.scrambleGilbert(src, w, h, '', true);
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) throw new Error('等级1 与单模式结果不一致（兼容性被破坏）');
  }
  passed++;
  console.log('✓ 等级1 与单模式直接调用结果一致（默认行为保持）');
}

// ---------- 3) 大图压力测试 ----------
{
  const w = 800, h = 600;
  const src = makePixels(w * h * 4);
  for (const mode of ['gilbert', 'pe2', 'block', 'pixel']) {
    const t0 = process.hrtime.bigint();
    const enc = core.scramble(mode, src, w, h, '测试密钥', true);
    const dec = core.scramble(mode, enc, w, h, '测试密钥', false);
    for (let i = 0; i < src.length; i++) {
      if (dec[i] !== src[i]) throw new Error(`${mode} 大图往返失败 @${i}`);
    }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    console.log(`  ${mode.padEnd(8)} 800×600 混淆+解混淆 ${ms.toFixed(0)} ms`);
    passed++;
  }
}

// ---------- 4) 空密钥曲线模式 = 黄金比例偏移公式 ----------
{
  const w = 8, h = 8, N = w * h;
  const path = core.gilbertPath(w, h);
  const expectedM = Math.round(((Math.sqrt(5) - 1) / 2) * N) % N;
  const src = makePixels(N * 4);
  const enc = core.scrambleGilbert(src, w, h, '', true);
  // 手工按黄金比例公式重算一遍对比
  const ref = new Uint8ClampedArray(src.length);
  for (let c = 0; c < N; c++) {
    const s = 4 * path[c], d = 4 * path[(c + expectedM) % N];
    ref[d] = src[s]; ref[d + 1] = src[s + 1]; ref[d + 2] = src[s + 2]; ref[d + 3] = src[s + 3];
  }
  for (let i = 0; i < ref.length; i++) {
    if (enc[i] !== ref[i]) throw new Error('空密钥曲线模式与黄金比例公式不一致');
  }
  passed++;
  console.log(`✓ 空密钥曲线模式符合黄金比例偏移公式（m=${expectedM}）`);
}

console.log(`\n✅ 全部通过（${passed} 项检查）`);
