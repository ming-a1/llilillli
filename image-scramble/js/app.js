// ==================== CORE BEGIN ====================
// 纯算法部分：不依赖 DOM，可单独抽出做单元测试

// ---------- 1. 字符串密钥 → 32 位种子（cyrb53 简化版，支持中文） ----------
function hash32(str) {
  let h1 = 0xdeadbeef ^ str.length, h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return h1 >>> 0;
}

// ---------- 2. 种子 → 伪随机流（mulberry32，快且够用） ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 3. 密钥 → 0~1 浮点（数字密钥直接用，其他走哈希；空 = 0.666） ----------
function keyFloat(key) {
  if (!key) return 0.666;
  const v = parseFloat(key);
  if (!isNaN(v) && v > 0 && v < 1) return v;
  return (hash32(key) % 1000000) / 1000000 || 0.666;
}

// ---------- 4. Fisher-Yates 洗牌：伪随机流 → 置换 ----------
function permFromRNG(n, rng) {
  const p = new Uint32Array(n);
  for (let i = 0; i < n; i++) p[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const t = p[i]; p[i] = p[j]; p[j] = t;
  }
  return p;
}
function inversePerm(p) {
  const inv = new Uint32Array(p.length);
  for (let i = 0; i < p.length; i++) inv[p[i]] = i;
  return inv;
}
// 无不动点的置换（derangement）：避免方块恰好留在原地形成显眼的未动条纹。
// 重抽仍走同一个随机流，结果只由密钥决定，加解密两侧一致。
function derangeFromRNG(n, rng) {
  let p = permFromRNG(n, rng);
  if (n < 2) return p;
  for (let guard = 0; guard < 10000 && p.some((v, i) => v === i); guard++) {
    p = permFromRNG(n, rng);
  }
  return p;
}

// ---------- 5. Gilbert 曲线（广义希尔伯特曲线，任意宽高都可走满） ----------
// 移植自经典开源实现 jakubcerveny/gilbert。
// 输出 path[c] = 第 c 步所在像素的一维下标（y*宽+x），保证是 0..N-1 的一个排列。
function gilbertPath(w, h) {
  const path = new Uint32Array(w * h);
  const ctr = { c: 0 };
  if (w >= h) gilbert2d(0, 0, w, 0, 0, h, path, w, ctr);
  else        gilbert2d(0, 0, 0, h, w, 0, path, w, ctr);
  return path;
}
function gilbert2d(x, y, ax, ay, bx, by, path, w, ctr) {
  // (x,y) 当前起点；a/b 两个向量张出待填充的平行四边形（这里恒为矩形）
  const gw = Math.abs(ax + ay), gh = Math.abs(bx + by);
  const dax = Math.sign(ax), day = Math.sign(ay);
  const dbx = Math.sign(bx), dby = Math.sign(by);
  if (gh === 1) {                       // 细横条：沿 a 方向逐格走
    for (let i = 0; i < gw; i++) { path[ctr.c++] = y * w + x; x += dax; y += day; }
    return;
  }
  if (gw === 1) {                       // 细竖条：沿 b 方向逐格走
    for (let i = 0; i < gh; i++) { path[ctr.c++] = y * w + x; x += dbx; y += dby; }
    return;
  }
  let ax2 = Math.floor(ax / 2), ay2 = Math.floor(ay / 2);
  let bx2 = Math.floor(bx / 2), by2 = Math.floor(by / 2);
  const w2 = Math.abs(ax2 + ay2), h2 = Math.abs(bx2 + by2);
  if (2 * gw > 3 * gh) {                // 横长：竖切两半
    if (w2 % 2 && gw > 2) { ax2 += dax; ay2 += day; }
    gilbert2d(x, y, ax2, ay2, bx, by, path, w, ctr);
    gilbert2d(x + ax2, y + ay2, ax - ax2, ay - ay2, bx, by, path, w, ctr);
  } else {                              // 竖长/方形：横切三段（U 形）
    if (h2 % 2 && gh > 2) { bx2 += dbx; by2 += dby; }
    gilbert2d(x, y, bx2, by2, ax2, ay2, path, w, ctr);
    gilbert2d(x + bx2, y + by2, ax, ay, bx - bx2, by - by2, path, w, ctr);
    gilbert2d(x + (ax - dax) + (bx2 - dbx), y + (ay - day) + (by2 - dby),
              -bx2, -by2, -(ax - ax2), -(ay - ay2), path, w, ctr);
  }
}

// ---------- 6. 模式一：曲线混淆（Gilbert + 循环偏移） ----------
function scrambleGilbert(src, w, h, key, enc) {
  const N = w * h;
  const path = gilbertPath(w, h);
  // 空密钥 → 黄金比例偏移（默认行为）
  // 非空密钥 → 偏移比例由密钥哈希决定
  const frac = key ? ((hash32('curve:' + key) % 1000000) / 1000000 || (Math.sqrt(5) - 1) / 2)
                   : (Math.sqrt(5) - 1) / 2;
  let m = Math.round(frac * N) % N;
  if (N > 1 && m === 0) m = 1;   // 极小图 + 极端密钥时偏移可能取整为 0，强制至少偏 1 位（不影响空密钥的默认行为）
  const out = new Uint8ClampedArray(src.length);
  for (let c = 0; c < N; c++) {
    const s = 4 * path[c], d = 4 * path[(c + m) % N];
    if (enc) { out[d] = src[s]; out[d + 1] = src[s + 1]; out[d + 2] = src[s + 2]; out[d + 3] = src[s + 3]; }
    else     { out[s] = src[d]; out[s + 1] = src[d + 1]; out[s + 2] = src[d + 2]; out[s + 3] = src[d + 3]; }
  }
  return out;
}

// ---------- 7. 模式二：行列混淆（Logistic 混沌映射，链式种子） ----------
// x' = r·x·(1−x)，r→4 时序列在 (0,1) 内混沌；把序列值的排名当作置换。
// 每行置换列、每列置换行；上一行/列的序列末值作为下一行/列的种子。
// 注意：初值极小（如 0.000001）时序列要迭代约 9 次才逃离近 0 区，
// 期间置换接近恒等——这是 Logistic 映射的固有行为，
// 这里保持原样，以维持数字密钥下置换结果的稳定。
function rankPermLogistic(x0, len) {
  const vals = new Float64Array(len);
  let x = x0;
  for (let i = 0; i < len; i++) { vals[i] = x; x = 3.9999999 * x * (1 - x); }
  const idx = new Uint32Array(len);
  for (let i = 0; i < len; i++) idx[i] = i;
  idx.sort((a, b) => vals[a] - vals[b] || a - b);   // 按值升序 → 置换
  return { perm: idx, last: vals[len - 1] };
}
function scramblePe2(src, w, h, key, enc) {
  const k0 = keyFloat(key);
  // gather：目标像素 = 源像素按置换取（加密）；scatter：按置换放回（解密）。
  // 两者使用同一置换，互为逆操作。
  function pass(s, axis, gather) {
    const out = new Uint8ClampedArray(s.length);
    let seed = k0;
    const outer = axis === 'row' ? h : w;   // 逐行 or 逐列
    const inner = axis === 'row' ? w : h;   // 行内置换列 or 列内置换行
    for (let o = 0; o < outer; o++) {
      const { perm, last } = rankPermLogistic(seed, inner);
      seed = last;                          // 链式：末值作为下一行/列的种子
      for (let i = 0; i < inner; i++) {
        const d = 4 * (axis === 'row' ? o * w + i : i * w + o);
        const t = 4 * (axis === 'row' ? o * w + perm[i] : perm[i] * w + o);
        if (gather) { out[d] = s[t]; out[d + 1] = s[t + 1]; out[d + 2] = s[t + 2]; out[d + 3] = s[t + 3]; }
        else        { out[t] = s[d]; out[t + 1] = s[d + 1]; out[t + 2] = s[d + 2]; out[t + 3] = s[d + 3]; }
      }
    }
    return out;
  }
  // 加密：先行内置换，再列内置换；解密：反序逆操作（先逆列，再逆行）
  if (enc) {
    const mid = pass(src, 'row', true);
    return pass(mid, 'col', true);
  }
  const mid = pass(src, 'col', false);
  return pass(mid, 'row', false);
}

// ---------- 8. 模式三：方块混淆（32×32 方块洗牌，边缘残块不动） ----------
function scrambleBlock(src, w, h, key, enc, bs = 32) {
  const cols = Math.floor(w / bs), rows = Math.floor(h / bs);
  const out = new Uint8ClampedArray(src.length);
  out.set(src);                       // 贴边残缺块保持原样 → 任意尺寸严格可逆
  if (!cols || !rows) return out;
  const rng = mulberry32(hash32('block:' + (key || '0.666')));   // 空密钥 → 默认 0.666
  const cp = derangeFromRNG(cols, rng), rp = derangeFromRNG(rows, rng);
  const cw = enc ? cp : inversePerm(cp);
  const rw = enc ? rp : inversePerm(rp);
  const rowBytes = bs * 4;
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < cols; bx++) {
      const sx = cw[bx] * bs, sy = rw[by] * bs;   // 源块左上角像素
      for (let r = 0; r < bs; r++) {
        const d = 4 * ((by * bs + r) * w + bx * bs);
        const s = 4 * ((sy + r) * w + sx);
        out.set(src.subarray(s, s + rowBytes), d);
      }
    }
  }
  return out;
}

// ---------- 9. 模式四：全像素混淆（全局 Fisher-Yates 洗牌） ----------
function scramblePixel(src, w, h, key, enc) {
  const N = w * h;
  const rng = mulberry32(hash32('pixel:' + key));
  const perm = permFromRNG(N, rng);
  const p = enc ? perm : inversePerm(perm);
  const out = new Uint8ClampedArray(src.length);
  for (let i = 0; i < N; i++) {
    const s = 4 * p[i], d = 4 * i;
    out[d] = src[s]; out[d + 1] = src[s + 1]; out[d + 2] = src[s + 2]; out[d + 3] = src[s + 3];
  }
  return out;
}

// ---------- 10. 统一入口（含混淆等级） ----------
function scrambleOnce(mode, src, w, h, key, enc, bs) {
  switch (mode) {
    case 'gilbert': return scrambleGilbert(src, w, h, key, enc);
    case 'pe2':     return scramblePe2(src, w, h, key, enc);
    case 'block':   return scrambleBlock(src, w, h, key, enc, bs);
    case 'pixel':   return scramblePixel(src, w, h, key, enc);
    default: throw new Error('未知模式：' + mode);
  }
}

// 混淆等级：在所选模式之上叠加不同粒度的强化层（同模式重复多轮在数学上
// 等价于一轮，所以强化层必须是不同家族才有真实效果）：
//   等级2:+32方块  等级3:+16方块  等级4:+8方块  等级5:+全像素
// 第 1 层始终使用用户原始密钥（等级1 + 空密钥保持默认行为），
// 强化层使用密钥派生的独立密钥；解混淆按相反顺序逐层逆转。
const LEVEL_LAYERS = [
  [],
  [['block', 32]],
  [['block', 32], ['block', 16]],
  [['block', 32], ['block', 16], ['block', 8]],
  [['block', 32], ['block', 16], ['block', 8], ['pixel']],
];
function roundKey(key, n) { return key + '\u0000layer' + n; }
function scramble(mode, src, w, h, key, enc, level) {
  const lv = Math.min(5, Math.max(1, parseInt(level, 10) || 1));
  const layers = [{ mode, key }];
  LEVEL_LAYERS[lv - 1].forEach(([m, bs], i) => {
    layers.push({ mode: m, key: roundKey(key, i + 2), bs });
  });
  let d = src;
  if (enc) {
    for (const L of layers) d = scrambleOnce(L.mode, d, w, h, L.key, true, L.bs);
  } else {
    for (let i = layers.length - 1; i >= 0; i--) {
      const L = layers[i];
      d = scrambleOnce(L.mode, d, w, h, L.key, false, L.bs);
    }
  }
  return d;
}
// ==================== CORE END ====================

// ==================== UI 部分 ====================
const VERSION = '0.0.0-dev';   // 版本号（不含 v 前缀）：正式部署时由 deploy.mjs 自动注入部署时刻；本地直开显示 0.0.0-dev
document.getElementById('ver').textContent = 'v' + VERSION;
console.log('image-scramble v' + VERSION);

const MAX_PIXELS = 8e6, MAX_DIM = 4096;   // 超大图自动缩放保护
const MAX_FILE_MB = 20;                   // 单文件大小上限（MB）
const MAX_FILE_BYTES = MAX_FILE_MB * 1024 * 1024;
const fileEl = document.getElementById('file');
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const cvwrap = document.getElementById('cvwrap');
const sel = document.getElementById('sel');
const warnEl = document.getElementById('warn');
const batchGrid = document.getElementById('batchgrid');
const drop = document.getElementById('drop');
const hint = document.getElementById('hint');
const keyEl = document.getElementById('key');
const modeEl = document.getElementById('mode');
const statusEl = document.getElementById('status');
const filenameEl = document.getElementById('filename');
const btns = ['enc', 'dec', 're', 'save', 'batch', 'local', 'qr', 'clear'].map(id => document.getElementById(id));

let origData = null;   // 最初加载的原始像素
let curData = null;    // 当前显示的像素
let curW = 0, curH = 0;
let opsCount = 0;      // 当前图片已叠加的混淆层数（解混淆递减，还原/换图清零）
let lastEnc = null;    // 最近一次混淆的设置快照 {key, mode, level}，用于不一致预警

function status(msg) { statusEl.textContent = msg; }
function fmtSize(n) {
  if (!n) return '0 B';
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1048576).toFixed(2) + ' MB';
}
// 当前图片的显示信息：文件名 · 尺寸 · 当前输出体积（PNG 重新编码后的实际字节数）
let imgName = '';
let imgInfoW = 0, imgInfoH = 0;
let sizeToken = 0;
function renderFilename() {
  if (!imgName) return;
  filenameEl.textContent = imgName + ' · ' + imgInfoW + '×' + imgInfoH;
}
function refreshSize() {
  const token = ++sizeToken;
  setTimeout(() => {
    if (!curData || token !== sizeToken) return;
    cv.toBlob(b => {
      if (token !== sizeToken) return;
      filenameEl.textContent = imgName + ' · ' + imgInfoW + '×' + imgInfoH + (b ? ' · 当前 ' + fmtSize(b.size) : '');
    }, 'image/png');
  }, 60);
}
function busy(on) { btns.forEach(b => b.disabled = on); }

// 纯中文界面：tr() 保留为直通函数（历史调用点较多），始终返回中文，忽略英文参数
const tr = (zh, en) => zh;

function setImage(img, name, origSize) {
  let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const scale = Math.min(Math.sqrt(MAX_PIXELS / (w * h)), MAX_DIM / w, MAX_DIM / h, 1);
  if (scale < 1) {
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
    status(tr('图片较大，已自动缩放到 ' + w + '×' + h, 'Large image, scaled to ' + w + '×' + h));
  }
  cv.width = w; cv.height = h;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  origData = new Uint8ClampedArray(data.data);
  curData = new Uint8ClampedArray(origData);
  curW = w; curH = h;
  opsCount = 0; lastEnc = null;
  // 换图时保留仍然有效的选区（链接里的选区要在加载图片后继续生效），越界的丢弃
  selRects = selRects.filter(q => q.w >= 8 && q.h >= 8 && q.x + q.w <= w && q.y + q.h <= h);
  clearBatchGrid();
  cvwrap.style.display = 'block';
  hint.style.display = 'none';
  imgName = name || '图片';
  imgInfoW = w; imgInfoH = h;
  filenameEl.textContent = imgName + ' · ' + w + '×' + h + (origSize ? ' · 原文件 ' + fmtSize(origSize) : '');
  composeOutput();
  renderSel();
  updateWarn();
  if (scale >= 1) {
    status(localMode && selRects.length
      ? '已加载 ' + w + '×' + h + ' · 已套用 ' + selRects.length + ' 个选区 —— 若要还原，请上传【混淆后的图片】再点解混淆'
      : '已加载 ' + w + '×' + h + '（' + (w * h).toLocaleString() + ' 像素）· 尚未处理');
  }
}

function loadImageFile(file) {
  if (!file || !file.type.startsWith('image/')) { status(tr('请选择图片文件', 'Please choose an image file')); return; }
  if (file.size > MAX_FILE_BYTES) {
    status(tr('图片太大：' + (file.size / 1048576).toFixed(1) + ' MB，超过 ' + MAX_FILE_MB + ' MB 上限，请压缩或缩小后再试',
              'Too large: ' + (file.size / 1048576).toFixed(1) + ' MB (limit ' + MAX_FILE_MB + ' MB). Compress or downscale it.'));
    return;
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { setImage(img, file.name, file.size); URL.revokeObjectURL(url); };
  img.onerror = () => { status(tr('图片加载失败', 'Failed to load image')); URL.revokeObjectURL(url); };
  img.src = url;
}

// 渲染当前像素到画布
function composeOutput() {
  cv.width = curW;
  cv.height = curH;
  ctx.putImageData(new ImageData(curData, curW, curH), 0, 0);
}

// 自定义弹窗：替代原生 confirm，返回 Promise<boolean>（确定=true / 取消=false）
// Esc 取消，Enter 确定，点遮罩取消；正文一律走 textContent，避免密钥里的特殊字符被解析
function showModal({ title, body, content, wide, okText = tr('确定', 'OK'), cancelText = tr('取消', 'Cancel') }) {
  return new Promise(resolve => {
    const mask = document.createElement('div');
    mask.className = 'modal-mask';

    const box = document.createElement('div');
    box.className = wide ? 'modal wide' : 'modal';

    const h3 = document.createElement('h3');
    h3.textContent = title || '提示';

    const bodyEl = document.createElement('div');
    bodyEl.className = 'modal-body';
    for (const line of (body || '').split('\n')) {
      if (!line) continue;
      const p = document.createElement('p');
      p.textContent = line;
      bodyEl.appendChild(p);
    }
    if (content) bodyEl.appendChild(content);

    const actions = document.createElement('div');
    actions.className = 'modal-actions';
    let cancelBtn = null;
    if (cancelText !== null) {
      cancelBtn = document.createElement('button');
      cancelBtn.className = 'ghost';
      cancelBtn.textContent = cancelText;
      actions.append(cancelBtn);
    }
    const okBtn = document.createElement('button');
    okBtn.textContent = okText;
    actions.append(okBtn);

    box.append(h3, bodyEl, actions);
    mask.appendChild(box);
    document.body.appendChild(mask);
    okBtn.focus();

    const onKey = e => {
      if (e.key === 'Escape') { close(false); return; }
      // 输入框/文本域里的 Enter 是换行，不要当成"确定"
      const tag = (e.target && e.target.tagName) || '';
      if (e.key === 'Enter' && tag !== 'TEXTAREA' && tag !== 'INPUT') close(true);
    };
    function close(result) {
      document.removeEventListener('keydown', onKey);
      mask.remove();
      resolve(result);
    }
    document.addEventListener('keydown', onKey);
    if (cancelBtn) cancelBtn.onclick = () => close(false);
    okBtn.onclick = () => close(true);
    mask.onclick = e => { if (e.target === mask) close(false); };
  });
}

async function apply(enc) {
  // 批量队列优先：先选好图片，点混淆/解混淆才真正处理
  if (batchFiles.length) {
    const files = batchFiles.slice();
    batchFiles = [];
    return runBatch(files, enc);
  }
  // 已有批量结果：把结果图作为输入继续处理（可反复叠加 / 解混淆还原）
  if (batchResults.length) {
    const files = batchResults.map(r => new File([r.blob], r.name, { type: 'image/png' }));
    return runBatch(files, enc);
  }
  if (!curData) { status(tr('请先选择一张图片', 'Please choose an image first')); return; }
  const key = keyEl.value.trim();
  const mode = modeEl.value;
  const level = parseInt(document.getElementById('level').value, 10) || 1;
  if (!enc) {
    // 护栏一：对未混淆的原图点解混淆，效果同样是打乱（逆置换），先确认
    if (opsCount === 0 && !await showModal({
      title: tr('继续解混淆？', 'Decrypt anyway?'),
      body: tr('解混淆 = 按当前密钥/模式/等级执行一次逆置换。\n' +
              '· 若这是已混淆的图片且设置与混淆时一致 → 完整还原\n' +
              '· 若这是普通图片（或设置不匹配）→ 结果仍是一张乱码图',
              'Decrypt = apply the inverse permutation once with the current key/mode/level.\n' +
              '· A scrambled image with matching settings → fully restored\n' +
              '· A plain image (or mismatched settings) → stays looking like noise'),
      okText: tr('继续解混淆', 'Decrypt'),
    })) {
      return;
    }
    // 护栏二：设置与最近一次混淆不一致时预警
    if (lastEnc && (lastEnc.key !== key || lastEnc.mode !== mode || lastEnc.level !== level) &&
        !await showModal({
          title: tr('设置与上次混淆不一致', 'Settings differ from last scramble'),
          body: tr('无法还原，结果仍会是一张乱码图。\n' +
                  '当前：密钥=' + (key || '(空)') + ' · 模式=' + mode + ' · 等级=' + level + '\n' +
                  '上次：密钥=' + (lastEnc.key || '(空)') + ' · 模式=' + lastEnc.mode + ' · 等级=' + lastEnc.level,
                  'Cannot restore — the result will still look like noise.\n' +
                  'Now: key=' + (key || '(empty)') + ' · mode=' + mode + ' · level=' + level + '\n' +
                  'Last: key=' + (lastEnc.key || '(empty)') + ' · mode=' + lastEnc.mode + ' · level=' + lastEnc.level),
          okText: tr('仍然继续', 'Continue'),
        })) {
      return;
    }
  }
  status(tr('处理中…', 'Processing…'));
  busy(true);
  setTimeout(() => {                       // 先让“处理中”渲染出来再开始重计算
    const t0 = performance.now();
    try {
      if (localMode && selRects.length) {
        const order = enc ? selRects.slice() : selRects.slice().reverse();
        let d = curData;
        for (const q of order) d = scrambleRegion(d, curW, curH, q, key, mode, level, enc);
        curData = d;
      } else {
        curData = scramble(mode, curData, curW, curH, key, enc, level);
      }
      if (enc) { opsCount++; lastEnc = { key, mode, level }; }
      else if (opsCount > 0) opsCount--;
      composeOutput();
      renderSel();
      updateWarn();
      refreshSize();
      status(tr((enc ? '混淆' : '解混淆') + '完成 · 等级 ' + level + ' · 当前已混淆 ' + opsCount + ' 层 · ' + curW + '×' + curH + ' · ' + Math.round(performance.now() - t0) + ' ms',
                (enc ? 'Scrambled' : 'Decrypted') + ' · level ' + level + ' · ' + opsCount + ' layer(s) · ' + curW + '×' + curH + ' · ' + Math.round(performance.now() - t0) + ' ms'));
    } catch (e) {
      status(tr('出错：' + e.message, 'Error: ' + e.message));
    }
    busy(false);
  }, 30);
}

document.getElementById('enc').onclick = () => apply(true);
document.getElementById('dec').onclick = () => apply(false);
document.getElementById('re').onclick = () => {
  if (!origData) { status('请先选择一张图片'); return; }
  curData = new Uint8ClampedArray(origData);
  opsCount = 0; lastEnc = null;
  composeOutput();
  refreshSize();
  status(tr('已还原为最初加载的原图（未混淆）', 'Restored to the originally loaded image'));
};
document.getElementById('save').onclick = async () => {
  // 批量结果优先：单张直接下载，多张打包 ZIP
  if (batchResults.length === 1) {
    await downloadBlob(batchResults[0].blob, batchResults[0].name);
    status(tr('已下载：' + batchResults[0].name, 'Downloaded: ' + batchResults[0].name));
    return;
  }
  if (batchResults.length > 1) {
    const zip = buildZip(batchResults.map(r => ({ name: r.name, data: r.data })));
    await downloadBlob(zip, batchZipBase + '-x' + batchResults.length + '.zip');
    status(tr('已打包下载 ' + batchResults.length + ' 张（ZIP）', 'ZIP downloaded (' + batchResults.length + ' images)'));
    return;
  }
  if (!curData) { status(tr('还没有可保存的图片', 'No image to save yet')); return; }
  cv.toBlob(blob => {
    downloadBlob(blob, 'scramble-' + modeEl.value + '-' + Date.now() + '.png');
    status(tr('已保存 PNG（无损，保证可还原）', 'PNG saved (lossless, fully reversible)'));
  }, 'image/png');
};

// 算法说明：点标题旁的「!」弹出
document.getElementById('about').onclick = async () => {
  const tpl = document.getElementById('about-tpl');
  const box = document.createElement('div');
  box.className = 'about-body';
  if (tpl && tpl.content) {
    tpl.content.querySelectorAll('p').forEach(p => box.appendChild(p.cloneNode(true)));
  }
  await showModal({ title: '算法说明', body: '', content: box, wide: true, okText: '关闭', cancelText: null });
};

document.getElementById('pick').onclick = () => fileEl.click();

// 清空配置：密钥留空、模式/等级恢复默认，并清掉地址栏里的分享参数（避免刷新又填回来）
document.getElementById('clear').onclick = () => {
  keyEl.value = '';
  modeEl.value = 'gilbert';
  document.getElementById('level').value = '1';
  if (location.search) history.replaceState(null, '', location.pathname);
  clearBatchGrid();
  status(tr('已清空配置：密钥留空、模式与等级恢复默认（已加载的图片保留，需要移除请重新选择图片）', 'Config cleared: key empty, mode & level reset (image kept)'));
};

// 反馈：文字 + 截图 → Pages Function → 钉钉机器人
async function compressImage(file, maxSide = 1600, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth, h = img.naturalHeight;
      const scale = Math.min(1, maxSide / Math.max(w, h));
      if (scale < 1) { w = Math.round(w * scale); h = Math.round(h * scale); }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      c.getContext('2d').drawImage(img, 0, 0, w, h);
      c.toBlob(b => b ? resolve(b) : reject(new Error('compress failed')), 'image/jpeg', quality);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('load failed')); };
    img.src = url;
  });
}
// 屏幕截取：调用浏览器 Screen Capture API，抓取当前标签页/窗口的一帧
async function captureScreen() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
    throw new Error('当前浏览器不支持屏幕截取');
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { displaySurface: 'browser', frameRate: 30, width: { ideal: 1920 }, height: { ideal: 1080 } },
    audio: false,
    preferCurrentTab: true,   // Chrome：自动选当前标签页
  });
  try {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    await video.play();
    await new Promise(r => setTimeout(r, 300));   // 等首帧稳定
    const w = video.videoWidth || 1280, h = video.videoHeight || 720;
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(video, 0, 0, w, h);
    const blob = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
    if (!blob) throw new Error('截屏失败');
    return new File([blob], 'screenshot-' + Date.now() + '.jpg', { type: 'image/jpeg' });
  } finally {
    stream.getTracks().forEach(t => t.stop());
  }
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片加载失败')); };
    img.src = url;
  });
}

// 懒加载 html2canvas（仅点「截屏」时加载 198KB 库，不影响首屏）
function loadHtml2Canvas() {
  if (window.html2canvas) return Promise.resolve(window.html2canvas);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = '/vendor/html2canvas.min.js';
    s.onload = () => resolve(window.html2canvas);
    s.onerror = () => reject(new Error('截图组件加载失败'));
    document.head.appendChild(s);
  });
}

// 页面内框选截图：静默渲染快照 → 直接在页面上拖拽框选（框外变暗）→ 松手裁剪为附件
async function pageSelectCapture() {
  const h2c = await loadHtml2Canvas();
  const masks = [...document.querySelectorAll('.modal-mask')];
  const fab = document.querySelector('.fb-fab');
  const hide = () => {
    masks.forEach(m => { m.style.visibility = 'hidden'; });
    if (fab) fab.style.visibility = 'hidden';
  };
  const show = () => {
    masks.forEach(m => { m.style.visibility = ''; });
    if (fab) fab.style.visibility = '';
  };

  // 1) 隐藏弹窗与浮钮后静默渲染快照（用户看不到这一步）
  hide();
  let canvas;
  try {
    canvas = await h2c(document.body, {
      backgroundColor: '#ffffff',
      scale: 1,
      logging: false,
      useCORS: true,
      width: window.innerWidth,
      height: window.innerHeight,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      scrollX: -window.scrollX,
      scrollY: -window.scrollY,
    });
  } finally {
    // 仍保持隐藏，进入框选阶段（页面上看不到原来的弹窗）
  }

  // 2) 透明遮罩 + 选框：直接在当前页面上框选
  return await new Promise(resolve => {
    const mask = document.createElement('div');
    mask.className = 'shot-mask';
    const box = document.createElement('div');
    box.className = 'shot-box';
    const hint = document.createElement('div');
    hint.className = 'shot-hint';
    hint.textContent = '拖拽框选要发送的区域（Esc 取消）';
    mask.append(box, hint);
    document.body.appendChild(mask);

    let drag = null;
    let settled = false;   // 防止 pointerup 后的 click 事件重复取消
    const finish = (x0, y0, w, h) => {
      if (settled) return;
      settled = true;
      const k = canvas.width / window.innerWidth;
      const sx = Math.max(0, Math.round(x0 * k));
      const sy = Math.max(0, Math.round(y0 * k));
      const sw = Math.max(1, Math.round(w * k));
      const sh = Math.max(1, Math.round(h * k));
      const c = document.createElement('canvas');
      c.width = sw; c.height = sh;
      c.getContext('2d').drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
      c.toBlob(b => {
        mask.remove();
        document.removeEventListener('keydown', onKey);
        show();
        resolve(b ? new File([b], 'screenshot-' + Date.now() + '.png', { type: 'image/png' }) : null);
      }, 'image/png');
    };
    const onKey = e => {
      if (e.key !== 'Escape' || settled) return;
      settled = true;
      mask.remove();
      document.removeEventListener('keydown', onKey);
      show();
      resolve(null);
    };
    document.addEventListener('keydown', onKey);

    mask.addEventListener('pointerdown', e => {
      e.preventDefault();
      drag = { x: e.clientX, y: e.clientY };
      try { mask.setPointerCapture(e.pointerId); } catch (err) { }
    });
    mask.addEventListener('pointermove', e => {
      if (!drag) return;
      const x0 = Math.min(drag.x, e.clientX), y0 = Math.min(drag.y, e.clientY);
      const x1 = Math.max(drag.x, e.clientX), y1 = Math.max(drag.y, e.clientY);
      box.style.left = x0 + 'px'; box.style.top = y0 + 'px';
      box.style.width = (x1 - x0) + 'px'; box.style.height = (y1 - y0) + 'px';
      box.style.display = 'block';
    });
    mask.addEventListener('pointerup', e => {
      if (!drag) return;
      const x0 = Math.min(drag.x, e.clientX), y0 = Math.min(drag.y, e.clientY);
      const w = Math.abs(e.clientX - drag.x), h = Math.abs(e.clientY - drag.y);
      drag = null;
      if (w < 8 || h < 8) { box.style.display = 'none'; return; }   // 框太小继续框
      finish(x0, y0, w, h);
    });
    mask.addEventListener('click', e => {
      if (settled) return;
      if (e.target === mask && !drag) {
        settled = true;
        mask.remove();
        document.removeEventListener('keydown', onKey);
        show();
        resolve(null);
      }
    });
  });
}

// 框选截屏（兜底：走浏览器共享 API）
async function captureSelect() {
  const file = await captureScreen();
  const img = await loadImageFromFile(file);
  return await new Promise(resolve => {
    const wrap = document.createElement('div');
    wrap.className = 'shot-wrap';
    const imgEl = document.createElement('img');
    imgEl.src = URL.createObjectURL(file);
    imgEl.className = 'shot-img';
    imgEl.alt = '';
    const box = document.createElement('div');
    box.className = 'shot-box';
    const tip = document.createElement('div');
    tip.className = 'shot-tip';
    tip.textContent = '在截图上拖拽框选要发送的区域（不框选则默认整张）';
    wrap.append(imgEl, box, tip);

    let sel = null;   // 原图坐标
    let drag = null;
    const pos = e => {
      const r = imgEl.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(r.width, e.clientX - r.left)),
        y: Math.max(0, Math.min(r.height, e.clientY - r.top)),
        rw: r.width, rh: r.height,
      };
    };
    const paint = (a, b) => {
      const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
      const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
      box.style.left = x0 + 'px'; box.style.top = y0 + 'px';
      box.style.width = (x1 - x0) + 'px'; box.style.height = (y1 - y0) + 'px';
      box.style.display = 'block';
    };
    wrap.addEventListener('pointerdown', e => {
      e.preventDefault();
      drag = pos(e);
      try { wrap.setPointerCapture(e.pointerId); } catch (err) { }
    });
    wrap.addEventListener('pointermove', e => { if (drag) paint(drag, pos(e)); });
    wrap.addEventListener('pointerup', e => {
      if (!drag) return;
      const end = pos(e);
      const r = imgEl.getBoundingClientRect();
      const x0 = Math.min(drag.x, end.x), y0 = Math.min(drag.y, end.y);
      const w = Math.abs(end.x - drag.x), h = Math.abs(end.y - drag.y);
      drag = null;
      if (w < 8 || h < 8) { sel = null; box.style.display = 'none'; return; }
      const kx = img.naturalWidth / r.width, ky = img.naturalHeight / r.height;
      sel = { x: Math.round(x0 * kx), y: Math.round(y0 * ky), w: Math.round(w * kx), h: Math.round(h * ky) };
    });

    showModal({ title: '框选截图区域', body: '', content: wrap, okText: '使用选中区域', cancelText: '取消' })
      .then(ok => {
        if (!ok) { resolve(null); return; }
        if (!sel) { resolve(file); return; }   // 默认整张
        const c = document.createElement('canvas');
        c.width = sel.w; c.height = sel.h;
        c.getContext('2d').drawImage(img, sel.x, sel.y, sel.w, sel.h, 0, 0, sel.w, sel.h);
        c.toBlob(b => resolve(b ? new File([b], 'screenshot-' + Date.now() + '.jpg', { type: 'image/jpeg' }) : file), 'image/jpeg', 0.9);
      });
  });
}

document.getElementById('fb').onclick = async () => {
  const box = document.createElement('div');
  box.className = 'fb-box';
  const ta = document.createElement('textarea');
  ta.placeholder = '遇到的问题或建议（可选附 1 张截图）';
  ta.maxLength = 1000;
  // 自定义文件选择控件：隐藏原生 input，自绘按钮 + 文件名，支持拖拽
  const filePick = document.createElement('input');
  filePick.type = 'file';
  filePick.accept = 'image/*';
  filePick.className = 'fb-file';
  const fileRow = document.createElement('label');
  fileRow.className = 'fb-file-row';
  const fileBtn = document.createElement('span');
  fileBtn.className = 'fb-file-btn';
  fileBtn.textContent = '选择截图';
  const fileName = document.createElement('span');
  fileName.className = 'fb-file-name';
  fileName.textContent = '未选择（也可拖拽图片到此）';
  const thumb = document.createElement('img');
  thumb.className = 'fb-file-thumb';
  thumb.alt = '';
  let thumbUrl = '';
  fileRow.append(filePick, fileBtn, thumb, fileName);

  // 截屏按钮（浏览器支持时显示）
  const fileOps = document.createElement('div');
  fileOps.className = 'fb-file-ops';
  fileOps.appendChild(fileRow);
  const canCapture = !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  if (canCapture) {
    const capBtn = document.createElement('button');
    capBtn.type = 'button';
    capBtn.className = 'ghost mini';
    capBtn.textContent = '截屏';
    capBtn.onclick = async e => {
      e.preventDefault();
      e.stopPropagation();
      capBtn.disabled = true;
      capBtn.textContent = '截屏中…';
      try {
        let shot = null;
        try {
          shot = await pageSelectCapture();
        } catch (e) {
          console.warn('页面截屏失败：', e);
          status('截屏失败：' + (e.message || e) + '（可用「选择截图」手动选图）');
        }
        if (shot) {
          pickedFile = shot;
          showPicked();
          status('已截取区域 ' + Math.round(shot.size / 1024) + ' KB，点「提交」发送');
        } else {
          status('没有截取到区域');
        }
      } catch (err) {
        status('截屏失败：' + (err && (err.message || err.name) || '未知错误'));
      } finally {
        capBtn.disabled = false;
        capBtn.textContent = '截屏';
      }
    };
    fileOps.appendChild(capBtn);
  }

  let pickedFile = null;
  const showPicked = () => {
    fileName.textContent = pickedFile ? pickedFile.name : '未选择（也可拖拽图片到此）';
    fileName.title = pickedFile ? pickedFile.name : '';
    if (thumbUrl) { URL.revokeObjectURL(thumbUrl); thumbUrl = ''; }
    if (pickedFile) {
      thumbUrl = URL.createObjectURL(pickedFile);
      thumb.src = thumbUrl;
      thumb.style.display = 'block';
    } else {
      thumb.removeAttribute('src');
      thumb.style.display = 'none';
    }
  };
  filePick.onchange = () => { pickedFile = filePick.files[0] || null; showPicked(); };
  fileRow.addEventListener('dragover', e => { e.preventDefault(); fileRow.classList.add('drag'); });
  fileRow.addEventListener('dragleave', () => fileRow.classList.remove('drag'));
  fileRow.addEventListener('drop', e => {
    e.preventDefault();
    fileRow.classList.remove('drag');
    const f = e.dataTransfer.files && e.dataTransfer.files[0];
    if (f && f.type.startsWith('image/')) { pickedFile = f; showPicked(); }
  });

  const email = document.createElement('input');
  email.type = 'email';
  email.className = 'fb-email';
  email.placeholder = '邮箱（可选，方便回复你）';
  email.maxLength = 100;
  email.autocomplete = 'email';

  const note = document.createElement('div');
  note.className = 'fb-note';
  note.textContent = '截图可手动选择或点「截屏」自动抓取当前标签页，只会随反馈发送给接收端。';

  // Turnstile 人机验证（未配置 sitekey 时自动跳过）
  const siteKey = (document.querySelector('meta[name="turnstile-sitekey"]') || {}).content || '';
  const tsBox = document.createElement('div');
  tsBox.className = 'fb-ts';
  let tsToken = '';
  const hp = document.createElement('input');
  hp.type = 'text';
  hp.name = 'website';
  hp.className = 'fb-hp';
  hp.tabIndex = -1;
  hp.autocomplete = 'off';
  box.append(ta, email, fileOps, tsBox, note, hp);

  const modalPromise = showModal({ title: '反馈', body: '', content: box, okText: '提交', cancelText: '取消' });

  // 「提交」按钮状态：文本框非空 + 人机验证通过（如已配置）才可点击
  const okBtn = document.querySelector('.modal-actions button:last-child');
  const updateOk = () => {
    if (!okBtn) return;
    const hasText = ta.value.trim().length > 0;
    const captchaOk = !siteKey || !!tsToken;
    okBtn.disabled = !(hasText && captchaOk);
  };
  ta.addEventListener('input', updateOk);
  updateOk();

  if (siteKey) {
    let widgetId = null;
    let retried = 0;
    const tryRender = () => {
      if (!window.turnstile) { setTimeout(tryRender, 200); return; }
      try {
        widgetId = window.turnstile.render(tsBox, {
          sitekey: siteKey,
          theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
          callback: t => { tsToken = t; updateOk(); },
          'expired-callback': () => { tsToken = ''; updateOk(); },
          'error-callback': () => {
            tsToken = '';
            updateOk();
            // 校验组件报错时自动重置重试（最多 3 次），并提示用户
            if (retried < 3 && widgetId !== null) {
              retried++;
              setTimeout(() => { try { window.turnstile.reset(widgetId); } catch (e) { } }, 800);
              status('人机验证加载失败，正在重试（' + retried + '/3）…');
            } else {
              status('人机验证不可用，请刷新页面后重试');
            }
          },
        });
      } catch (e) {
        updateOk();
      }
    };
    tryRender();
  }
  const ok = await modalPromise;
  if (!ok) return;
  const text = ta.value.trim();
  const f = pickedFile;
  if (!text) { status('请先填写反馈内容'); return; }
  if (siteKey && !tsToken) { status('请先完成人机验证再提交'); return; }
  const mail = email.value.trim();
  if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) { status('邮箱格式看起来不对，请检查或留空'); return; }
  status('提交反馈中…');
  try {
    const fd = new FormData();
    fd.append('website', hp.value);
    fd.append('text', text);
    if (mail) fd.append('email', mail);
    if (tsToken) fd.append('cf-turnstile-response', tsToken);
    if (f) fd.append('image', await compressImage(f), 'feedback.jpg');
    const r = await fetch('/api/feedback', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    if (j.ok) status('感谢反馈，已收到！');
    else status('提交失败：' + (j.error || ('HTTP ' + r.status)));
  } catch (e) {
    status('提交失败：网络错误');
  }
};

// 随机密钥：crypto.getRandomValues 生成 20 位随机串（剔除 0O1lI 等易混淆字符）
document.getElementById('randkey').onclick = () => {
  const cs = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789-_';
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += cs[b % cs.length];
  keyEl.value = s;
  status(tr('已生成随机密钥并填入——混淆后请自行保存好，密钥丢失将无法还原', 'Random key generated — save it! Without it the image cannot be restored.'));
};

// 生成分享链接（密钥 + 模式 + 等级）
function buildShareUrl() {
  const key = keyEl.value.trim();
  const level = document.getElementById('level').value;
  const params = [];
  if (key) params.push('key=' + encodeURIComponent(key));
  params.push('mode=' + encodeURIComponent(modeEl.value));
  params.push('level=' + encodeURIComponent(level));
  if (localMode && selRects.length) params.push('r=' + selRects.map(q => q.x + ',' + q.y + ',' + q.w + ',' + q.h).join(';'));
  return location.origin + location.pathname + '?' + params.join('&');
}

// 复制分享链接到剪贴板
document.getElementById('copylink').onclick = async () => {
  const url = buildShareUrl();
  if (!url) return;
  try {
    await navigator.clipboard.writeText(url);
    const hasKey = !!keyEl.value.trim();
    status((localMode && selRects.length)
      ? tr('已复制分享链接（' + (hasKey ? '含密钥、模式、等级和选区坐标' : '未含密钥，仅含模式、等级和选区坐标') + '）——局部选区图必须用此链接分享，否则对方无法还原；链接里含密钥，别发到公开场合',
           'Share link copied (' + (hasKey ? 'key, mode, level, region' : 'mode, level, region — no key') + '). A region-scrambled image MUST be shared with this link, or it cannot be restored. Keep it private.')
      : tr('已复制分享链接（' + (hasKey ? '含密钥、模式和等级' : '未含密钥，仅含模式和等级') + '）——对方打开自动填入；链接里含密钥，别发到公开场合',
           'Share link copied (' + (hasKey ? 'key, mode, level' : 'mode, level — no key') + '). Opening it fills them in — keep it private.'));
  } catch {
    const ta = document.createElement('textarea');   // 剪贴板 API 不可用时的兜底
    ta.value = url;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    status(tr('已复制分享链接', 'Share link copied'));
  }
};

// 二维码：把分享链接画成 QR（纯本地生成，不上传任何服务）
function drawQR(canvas, text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  const quiet = 4;
  const scale = Math.max(2, Math.floor(220 / (n + quiet * 2)));
  const size = (n + quiet * 2) * scale;
  canvas.width = size;
  canvas.height = size;
  const c = canvas.getContext('2d');
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, size, size);
  c.fillStyle = '#000000';
  for (let r = 0; r < n; r++) {
    for (let col = 0; col < n; col++) {
      if (qr.isDark(r, col)) c.fillRect((col + quiet) * scale, (r + quiet) * scale, scale, scale);
    }
  }
}
document.getElementById('qr').onclick = async () => {
  const url = buildShareUrl();
  if (!url) return;
  const box = document.createElement('div');
  box.className = 'qr-box';
  const cvq = document.createElement('canvas');
  cvq.id = 'qrcv';
  drawQR(cvq, url);
  const tx = document.createElement('div');
  tx.className = 'qr-url';
  tx.textContent = url;
  box.append(cvq, tx);
  await showModal({
    title: tr('扫码打开（密钥/模式/等级自动填入）', 'Scan to open (key/mode/level auto-filled)'),
    body: tr('手机扫码后参数会自动填好，直接传图解混淆即可。链接含密钥，别公开分发。' +
             ((localMode && selRects.length) ? '\n注意：本图是局部选区混淆（' + selRects.length + ' 个区域），对方必须经由该链接打开，否则无法还原。' : ''),
             'Scan with your phone — settings are filled in automatically. Keep the link private.' +
             ((localMode && selRects.length) ? '\nNote: this image is region-scrambled (' + selRects.length + ' area(s)); it can only be restored when opened via this link.' : '')),
    content: box,
    okText: tr('完成', 'Done'),
    cancelText: null,
  });
};

// 主题切换（记忆在 localStorage，默认跟随系统）
const themeBtn = document.getElementById('theme');
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  themeBtn.textContent = t === 'dark' ? tr('亮色', 'Light') : tr('暗色', 'Dark');
  // 同步 PWA 标题栏/状态栏颜色，避免深色主题下出现亮色标题栏
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', t === 'dark' ? '#0f1115' : '#ffffff');
  try { localStorage.setItem('theme', t); } catch (e) { }
}
applyTheme(document.documentElement.dataset.theme || 'light');
themeBtn.onclick = () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
};


// 对比：按住按钮查看原图，松开恢复
const peekBtn = document.getElementById('peek');
function peekShow(on) {
  if (!origData) { if (on) status(tr('还没有加载图片', 'No image loaded yet')); return; }
  if (on) ctx.putImageData(new ImageData(new Uint8ClampedArray(origData), curW, curH), 0, 0);
  else composeOutput();
}
peekBtn.addEventListener('pointerdown', e => { e.preventDefault(); peekShow(true); });
peekBtn.addEventListener('pointerup', () => peekShow(false));
peekBtn.addEventListener('pointerleave', () => peekShow(false));
peekBtn.addEventListener('pointercancel', () => peekShow(false));

// ---- 局部选区（支持多个）：在图上拖拽框选，只对这些区域做置换 ----
let localMode = false;
let selRects = [];        // 图片坐标系 {x,y,w,h} 数组，按添加顺序保存
let dragStart = null;

function renderSel() {
  sel.innerHTML = '';
  if (!curData || !selRects.length) { sel.style.display = 'none'; return; }
  const r = cv.getBoundingClientRect();
  if (!r.width) { sel.style.display = 'none'; return; }
  const sx = r.width / curW, sy = r.height / curH;
  for (const q of selRects) {
    const box = document.createElement('div');
    box.className = 'selbox';
    box.style.left = (q.x * sx) + 'px';
    box.style.top = (q.y * sy) + 'px';
    box.style.width = (q.w * sx) + 'px';
    box.style.height = (q.h * sy) + 'px';
    sel.appendChild(box);
  }
  sel.style.display = 'block';
}
function clearSel() {
  selRects = [];
  sel.innerHTML = '';
  sel.style.display = 'none';
  updateWarn();
}
function evToImg(e) {
  const r = cv.getBoundingClientRect();
  const sx = curW / r.width, sy = curH / r.height;
  return {
    x: Math.max(0, Math.min(curW, (e.clientX - r.left) * sx)),
    y: Math.max(0, Math.min(curH, (e.clientY - r.top) * sy)),
  };
}
function paintDragBox(a, b) {
  sel.style.display = 'block';
  let box = sel.querySelector('.selbox.drag');
  if (!box) {
    box = document.createElement('div');
    box.className = 'selbox drag';
    sel.appendChild(box);
  }
  const r = cv.getBoundingClientRect();
  const sx = r.width / curW, sy = r.height / curH;
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y);
  const x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  box.style.left = (x0 * sx) + 'px';
  box.style.top = (y0 * sy) + 'px';
  box.style.width = ((x1 - x0) * sx) + 'px';
  box.style.height = ((y1 - y0) * sy) + 'px';
}
cvwrap.addEventListener('pointerdown', e => {
  if (!localMode || !curData) return;
  e.preventDefault();
  dragStart = evToImg(e);
  try { cvwrap.setPointerCapture(e.pointerId); } catch (err) { }
});
cvwrap.addEventListener('pointermove', e => {
  if (!dragStart) return;
  paintDragBox(dragStart, evToImg(e));
});
cvwrap.addEventListener('pointerup', e => {
  if (!dragStart) return;
  finishDrag(dragStart, e);
});
// 移动端兜底：拖拽选区期间阻止页面滚动/回弹（Safari 对 touch-action 支持不完整）
cvwrap.addEventListener('touchmove', e => {
  if (localMode && dragStart) e.preventDefault();
}, { passive: false });
// 长按不弹系统菜单，避免打断框选
cvwrap.addEventListener('contextmenu', e => {
  if (localMode) e.preventDefault();
});
function finishDrag(a, e) {
  const end = evToImg(e);
  dragStart = null;
  const pv = sel.querySelector('.selbox.drag');
  if (pv) pv.remove();
  const x0 = Math.round(Math.min(a.x, end.x)), y0 = Math.round(Math.min(a.y, end.y));
  const w = Math.round(Math.abs(end.x - a.x)), h = Math.round(Math.abs(end.y - a.y));
  if (w < 8 || h < 8) {
    // 小位移视为点选：命中已有框就删除它
    const hit = selRects.findIndex(q => end.x >= q.x && end.x <= q.x + q.w && end.y >= q.y && end.y <= q.y + q.h);
    if (hit >= 0) {
      selRects.splice(hit, 1);
      renderSel();
      updateWarn();
      status(tr('已删除第 ' + (hit + 1) + ' 个选区（剩 ' + selRects.length + ' 个）', 'Removed region #' + (hit + 1) + ' (' + selRects.length + ' left)'));
    } else {
      status(tr('选区太小，已忽略（至少 8×8 像素）', 'Selection too small (min 8×8 px)'));
    }
    return;
  }
  selRects.push({ x: x0, y: y0, w, h });
  renderSel();
  updateWarn();
  status(tr('已框选 ' + selRects.length + ' 个区域（点选已有框可删除）——混淆/解混淆只作用于这些区域',
            'Selected ' + selRects.length + ' region(s) — click a box to remove it. Scramble/decrypt applies to them only'));
}
// 局部选区醒目提醒：分享必须带选区坐标的链接
function updateWarn() {
  const on = localMode && selRects.length > 0;
  warnEl.hidden = !on;
  if (!on) { warnEl.textContent = ''; return; }
  warnEl.textContent = tr(
    '⚠ 局部选区（' + selRects.length + ' 个区域）已启用：只有这些区域内的像素被打乱。分享时务必用「复制」生成链接（自动带上全部选区坐标），对方打开链接再解混淆才能还原；只发图片或手动输入密钥都解不回来。',
    '⚠ Region mode is on (' + selRects.length + ' area' + (selRects.length > 1 ? 's' : '') + '): only these areas are scrambled. Share via the “Copy” link (it carries every region); the recipient must open that link, otherwise it cannot be restored.'
  );
}
document.getElementById('local').onclick = () => {
  localMode = !localMode;
  document.getElementById('local').classList.toggle('active', localMode);
  cvwrap.classList.toggle('selecting', localMode);
  if (!localMode) clearSel();
  updateWarn();
  status(tr(localMode ? '局部模式：拖拽可框选多个区域，点选已有框可删除' : '已退出局部模式，作用于整图',
            localMode ? 'Region mode: drag to add regions, click a box to remove it' : 'Region mode off — whole image'));
};

// 区域置换：裁出选区 → 用同一套算法打乱/还原 → 贴回（坐标先夹紧到图内，越界直接跳过）
function scrambleRegion(data, w, h, r, key, mode, level, enc) {
  const x0 = Math.max(0, Math.min(w - 1, Math.round(r.x)));
  const y0 = Math.max(0, Math.min(h - 1, Math.round(r.y)));
  const rw = Math.max(0, Math.min(r.w, w - x0));
  const rh = Math.max(0, Math.min(r.h, h - y0));
  if (rw < 8 || rh < 8) return data;
  const sub = new Uint8ClampedArray(rw * rh * 4);
  for (let y = 0; y < rh; y++) {
    const src = 4 * ((y0 + y) * w + x0);
    sub.set(data.subarray(src, src + rw * 4), 4 * y * rw);
  }
  const outSub = scramble(mode, sub, rw, rh, key, enc, level);
  const out = new Uint8ClampedArray(data.length);
  out.set(data);
  for (let y = 0; y < rh; y++) {
    out.set(outSub.subarray(4 * y * rw, 4 * (y + 1) * rw), 4 * ((y0 + y) * w + x0));
  }
  return out;
}

// ---- 批量处理：多选图片 → 逐个混淆 → 打包 ZIP 下载（存储方式，不二次压缩）----
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32Bytes(u8) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function buildZip(entries) {
  const enc = new TextEncoder();
  const parts = [];
  const central = [];
  let offset = 0;
  const DOS_TIME = 0, DOS_DATE = 0x0021;      // 时间戳固定为 1980-01-01
  for (const e of entries) {
    const name = enc.encode(e.name);
    const data = e.data;
    const crc = crc32Bytes(data);
    const size = data.length;
    const lh = new Uint8Array(30 + name.length);
    const v = new DataView(lh.buffer);
    v.setUint32(0, 0x04034B50, true);
    v.setUint16(4, 20, true);
    v.setUint16(6, 0x0800, true);              // UTF-8 文件名
    v.setUint16(8, 0, true);                   // 存储（不压缩）
    v.setUint16(10, DOS_TIME, true);
    v.setUint16(12, DOS_DATE, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, size, true);
    v.setUint32(22, size, true);
    v.setUint16(26, name.length, true);
    v.setUint16(28, 0, true);
    lh.set(name, 30);
    parts.push(lh, data);

    const cd = new Uint8Array(46 + name.length);
    const w = new DataView(cd.buffer);
    w.setUint32(0, 0x02014B50, true);
    w.setUint16(4, 20, true);
    w.setUint16(6, 20, true);
    w.setUint16(8, 0x0800, true);
    w.setUint16(10, 0, true);
    w.setUint16(12, DOS_TIME, true);
    w.setUint16(14, DOS_DATE, true);
    w.setUint32(16, crc, true);
    w.setUint32(20, size, true);
    w.setUint32(24, size, true);
    w.setUint16(28, name.length, true);
    w.setUint32(42, offset, true);
    cd.set(name, 46);
    central.push(cd);
    offset += lh.length + size;
  }
  const cdSize = central.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const d = new DataView(eocd.buffer);
  d.setUint32(0, 0x06054B50, true);
  d.setUint16(8, entries.length, true);
  d.setUint16(10, entries.length, true);
  d.setUint32(12, cdSize, true);
  d.setUint32(16, offset, true);
  return new Blob([...parts, ...central, eocd], { type: 'application/zip' });
}
function loadToImageData(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
      const scale = Math.min(Math.sqrt(MAX_PIXELS / (w * h)), MAX_DIM / w, MAX_DIM / h, 1);
      if (scale < 1) { w = Math.max(1, Math.round(w * scale)); h = Math.max(1, Math.round(h * scale)); }
      const c2 = document.createElement('canvas');
      c2.width = w; c2.height = h;
      const g = c2.getContext('2d');
      g.drawImage(img, 0, 0, w, h);
      resolve(g.getImageData(0, 0, w, h));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('图片加载失败')); };
    img.src = url;
  });
}
// 批量缩略图网格：点缩略图在弹窗中预览
let batchFiles = [];
let batchResults = [];
let batchUrls = [];
let batchZipBase = 'batch';

// 通用下载
// 下载：iOS 走系统分享面板（可存到"文件"/相册），其他平台用 a[download]
async function downloadBlob(blob, name) {
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) ||
                (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && navigator.canShare) {
    try {
      const file = new File([blob], name, { type: blob.type || 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return;   // 用户取消分享
      // 分享失败则继续走常规下载
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);   // iOS 需要对已挂载元素触发点击
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function previewImage(url, name) {
  const box = document.createElement('div');
  box.className = 'preview-box';
  const img = document.createElement('img');
  img.className = 'preview-img';
  img.src = url;
  img.alt = name || '';
  const cap = document.createElement('div');
  cap.className = 'preview-name';
  cap.textContent = name || '';
  box.append(img, cap);
  showModal({
    title: tr('查看图片', 'Image preview'),
    body: '',
    content: box,
    wide: true,
    okText: tr('关闭', 'Close'),
    cancelText: null,
  });
}
function setBatchGrid(items) {
  batchUrls.forEach(u => URL.revokeObjectURL(u));
  batchUrls = [];
  batchGrid.innerHTML = '';
  items.forEach(it => {
    batchUrls.push(it.url);
    const img = document.createElement('img');
    img.src = it.url;
    img.alt = it.name;
    img.title = it.name + (it.size ? ' · ' + fmtSize(it.size) : '') + ' ' + tr('（点击查看）', '(click to view)');
    img.onclick = () => previewImage(it.url, it.name);
    batchGrid.appendChild(img);
  });
  batchGrid.classList.remove('n1', 'n2', 'n3', 'n4');
  if (items.length >= 1 && items.length <= 4) batchGrid.classList.add('n' + items.length);
  batchGrid.classList.add('show');
  if (items.length) hint.style.display = 'none';
}
function clearBatchGrid() {
  batchFiles = [];
  batchResults = [];
  batchUrls.forEach(u => URL.revokeObjectURL(u));
  batchUrls = [];
  batchGrid.innerHTML = '';
  batchGrid.classList.remove('show');
  if (!curData) hint.style.display = '';
}

async function runBatch(files, enc) {
  const key = keyEl.value.trim();
  const mode = modeEl.value;
  const level = parseInt(document.getElementById('level').value, 10) || 1;
  const list = [...files].slice(0, 20);
  const entries = [];
  const t0 = performance.now();
  busy(true);
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    status(tr('批量处理中 ' + (i + 1) + '/' + list.length + '：' + f.name, 'Batch ' + (i + 1) + '/' + list.length + ': ' + f.name));
    if (f.size > MAX_FILE_BYTES) { console.warn('跳过超限文件', f.name); continue; }
    try {
      const id = await loadToImageData(f);
      const out = scramble(mode, id.data, id.width, id.height, key, enc, level);
      const c2 = document.createElement('canvas');
      c2.width = id.width; c2.height = id.height;
      c2.getContext('2d').putImageData(new ImageData(out, id.width, id.height), 0, 0);
      const blob = await new Promise(res => c2.toBlob(res, 'image/png'));
      if (!blob) continue;
      const buf = new Uint8Array(await blob.arrayBuffer());
      const base = (f.name || 'image').replace(/\.[^.]+$/, '');
      entries.push({ name: (enc ? 'scramble-' : 'decrypt-') + mode + '-' + base + '.png', data: buf, blob });
    } catch (err) {
      console.warn('批量处理失败', f.name, err);
    }
    await new Promise(r => setTimeout(r, 0));
  }
  busy(false);
  if (!entries.length) { status(tr('批量完成：没有可导出的图片', 'Batch done: nothing to export')); return; }
  batchResults = entries.map(e => ({ name: e.name, blob: e.blob, data: e.data }));
  batchZipBase = (enc ? 'scramble-' : 'decrypt-') + mode;
  setBatchGrid(entries.map(e => ({ url: URL.createObjectURL(e.blob), name: e.name, size: e.blob ? e.blob.size : 0 })));
  status(tr('批量处理完成：' + entries.length + '/' + list.length + ' 张 · ' + Math.round(performance.now() - t0) + ' ms · 合计 ' + fmtSize(entries.reduce((a, e) => a + (e.blob ? e.blob.size : 0), 0)) + ' · 点「下载」保存（1 张直接下载，多张自动打包 ZIP），点缩略图可查看',
            'Batch done: ' + entries.length + '/' + list.length + ' · ' + Math.round(performance.now() - t0) + ' ms · click Download PNG to save (single file, or ZIP when multiple) — click a thumbnail to preview'));
}
document.getElementById('batch').onclick = () => document.getElementById('batchfile').click();
document.getElementById('batchfile').onchange = () => {
  const files = [...document.getElementById('batchfile').files];
  document.getElementById('batchfile').value = '';
  if (!files.length) return;
  batchFiles = files.slice(0, 20);
  setBatchGrid(batchFiles.map(f => ({ url: URL.createObjectURL(f), name: f.name, size: f.size })));
  status(tr('已选择 ' + batchFiles.length + ' 张图片——点「混淆」或「解混淆」开始批量处理（点缩略图可查看原图）',
            'Selected ' + batchFiles.length + ' image(s) — click Scramble or Decrypt to process (click a thumbnail to preview)'));
};

// 注册 Service Worker：支持离线打开/安装到桌面（仅 HTTPS 环境生效）
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => { });
}

applyTheme(document.documentElement.dataset.theme || 'light');

// 从链接参数自动填入密钥、模式和等级（?key=...&mode=...&level=...）
{
  const MODES = ['gilbert', 'pe2', 'block', 'pixel'];
  const q = new URLSearchParams(location.search);
  const k = q.get('key');
  const mv = q.get('mode');
  const lv = parseInt(q.get('level'), 10);
  if (k || mv || lv) {
    if (k) keyEl.value = k;
    if (MODES.includes(mv)) modeEl.value = mv;
    if (lv >= 1 && lv <= 5) document.getElementById('level').value = String(lv);
    const rp = q.get('r');
    if (rp) {
      const rects = rp.split(';')
        .map(str => str.split(',').map(Number))
        .filter(p => p.length === 4 && p.every(Number.isFinite) && p[2] >= 8 && p[3] >= 8);
      if (rects.length) {
        selRects = rects.map(p => ({ x: p[0], y: p[1], w: p[2], h: p[3] }));
        localMode = true;
        document.getElementById('local').classList.add('active');
        cvwrap.classList.add('selecting');
      }
    }
    const parts = [];
    if (k) parts.push(tr('密钥', 'key'));
    if (MODES.includes(mv)) parts.push(tr('模式', 'mode'));
    if (lv >= 1 && lv <= 5) parts.push(tr('等级 ' + lv, 'level ' + lv));
    if (!parts.length) parts.push(tr('参数', 'settings'));
    status(tr('已从链接自动填入' + parts.join('、') + '——选好图片即可解混淆', 'Filled from link: ' + parts.join(', ') + ' — pick an image and decrypt'));
  }
}
drop.onclick = e => { if (e.target === drop || e.target === hint) fileEl.click(); };
fileEl.onchange = () => { if (fileEl.files.length) loadImageFile(fileEl.files[0]); fileEl.value = ''; };

drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
drop.addEventListener('drop', e => {
  e.preventDefault();
  drop.classList.remove('drag');
  if (e.dataTransfer.files.length) loadImageFile(e.dataTransfer.files[0]);
});
document.addEventListener('paste', e => {
  for (const item of e.clipboardData.items) {
    if (item.type.startsWith('image/')) { loadImageFile(item.getAsFile()); break; }
  }
});
