// JSON 工具箱：格式化 / 压缩 / 校验 / 排序键 / 路径取值 / 转义
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const inputEl = $('input'), outEl = $('output'), msgEl = $('msg'), statsEl = $('stats');
  let indent = '2';

  const bytes = s => new Blob([s]).size;
  const fmtBytes = n => n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' KB';
  const setMsg = (t, cls) => { msgEl.textContent = t; msgEl.className = 'msg ' + (cls || ''); };

  function indentStr() { return indent === 'tab' ? '\t' : Number(indent); }

  function parse() {
    try {
      const v = JSON.parse(inputEl.value);
      return { ok: true, value: v };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  function out(text) {
    outEl.value = text;
    $('outCnt').textContent = fmtBytes(bytes(text));
  }

  // 统计：键数 / 深度
  function analyze(v) {
    let keys = 0, depth = 0;
    const walk = (x, d) => {
      depth = Math.max(depth, d);
      if (Array.isArray(x)) x.forEach(i => walk(i, d + 1));
      else if (x && typeof x === 'object') {
        for (const k of Object.keys(x)) { keys++; walk(x[k], d + 1); }
      }
    };
    walk(v, 1);
    return { keys, depth };
  }

  function refreshStats() {
    const text = inputEl.value;
    $('inCnt').textContent = fmtBytes(bytes(text));
    const p = parse();
    if (!p.ok) { statsEl.textContent = text ? '无法解析' : ''; return; }
    const s = analyze(p.value);
    statsEl.textContent = `${s.keys} 个键 · 深度 ${s.depth} · 输入 ${fmtBytes(bytes(text))}`;
    setMsg('JSON 有效 ✓', 'ok');
  }

  function sortKeys(v) {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') {
      const o = {};
      Object.keys(v).sort().forEach(k => { o[k] = sortKeys(v[k]); });
      return o;
    }
    return v;
  }

  function action(fn) {
    const p = parse();
    if (!p.ok) { setMsg('解析失败：' + p.error, ''); return; }
    try { fn(p.value); } catch (e) { setMsg('处理失败：' + e.message, ''); }
  }

  $('indent').addEventListener('click', e => {
    const b = e.target.closest('button[data-indent]');
    if (!b) return;
    indent = b.dataset.indent;
    [...$('indent').children].forEach(x => x.classList.toggle('on', x === b));
    action(v => { out(JSON.stringify(v, null, indentStr())); setMsg('已格式化', 'ok'); });
  });

  $('btnFormat').onclick = () => action(v => { out(JSON.stringify(v, null, indentStr())); setMsg('已格式化', 'ok'); });
  $('btnMinify').onclick = () => action(v => { out(JSON.stringify(v)); setMsg('已压缩', 'ok'); });
  $('btnSort').onclick = () => action(v => { out(JSON.stringify(sortKeys(v), null, indentStr())); setMsg('键已排序', 'ok'); });
  $('btnValidate').onclick = () => {
    const p = parse();
    if (p.ok) { const s = analyze(p.value); setMsg(`有效 ✓ ${s.keys} 个键，深度 ${s.depth}`, 'ok'); }
    else setMsg('无效：' + p.error, '');
  };

  $('btnEscape').onclick = () => {
    const t = inputEl.value;
    if (!t) return;
    out(JSON.stringify(t));
    setMsg('已转义为 JSON 字符串', 'ok');
  };
  $('btnUnescape').onclick = () => {
    try {
      const v = JSON.parse(inputEl.value);
      if (typeof v !== 'string') { setMsg('输入不是字符串字面量', ''); return; }
      out(v);
      setMsg('已反转义', 'ok');
    } catch (e) { setMsg('反转义失败：' + e.message, ''); }
  };

  // 路径取值：$.a.b / a.b[0] / $["a-b"].c
  function getPath(root, path) {
    let p = path.trim();
    if (p.startsWith('$')) p = p.slice(1);
    const tokens = [];
    const re = /\.?([^.[\]]+)|\[(\d+)\]|\["([^"]*)"\]|\['([^']*)'\]/g;
    let m;
    while ((m = re.exec(p)) !== null) {
      if (m[1] !== undefined) tokens.push(m[1]);
      else if (m[2] !== undefined) tokens.push(Number(m[2]));
      else if (m[3] !== undefined) tokens.push(m[3]);
      else if (m[4] !== undefined) tokens.push(m[4]);
    }
    let cur = root;
    for (const t of tokens) {
      if (cur === null || cur === undefined) return { ok: false, error: '路径中断于 ' + t };
      cur = cur[t];
    }
    return tokens.length ? { ok: true, value: cur } : { ok: false, error: '空路径' };
  }

  $('btnPath').onclick = () => {
    const p = parse();
    if (!p.ok) { setMsg('先修复 JSON 语法', ''); return; }
    const path = $('path').value;
    const r = getPath(p.value, path);
    if (!r.ok) { setMsg('取值失败：' + r.error, ''); return; }
    out(JSON.stringify(r.value, null, indentStr()));
    setMsg('路径取值成功', 'ok');
  };

  $('btnCopy').onclick = async () => {
    try { await navigator.clipboard.writeText(outEl.value); $('btnCopy').textContent = '已复制'; }
    catch (e) { $('btnCopy').textContent = '复制失败'; }
    setTimeout(() => { $('btnCopy').textContent = '复制输出'; }, 1200);
  };

  $('btnDlOut').onclick = () => {
    const txt = outEl.value;
    if (!txt) { setMsg('输出为空', ''); return; }
    const url = URL.createObjectURL(new Blob([txt], { type: 'application/json;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'output.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  $('btnClear').onclick = () => { inputEl.value = ''; outEl.value = ''; $('path').value = ''; setMsg('已清空'); statsEl.textContent = ''; $('inCnt').textContent = '0 字节'; $('outCnt').textContent = '0 字节'; };

  $('btnSample').onclick = () => {
    inputEl.value = JSON.stringify({
      site: 'llilillli.cn',
      tools: [{ name: 'json', ok: true, tags: ['format', 'minify'] }, { name: 'regex', ok: true }],
      meta: { version: 1.0, author: '南宫', updated: '2026-11-30' },
    }, null, 2);
    refreshStats();
  };

  let t = 0;
  inputEl.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(refreshStats, 200);
  });

  // 主题
  const themeBtn = $('theme');
  const applyTheme = x => {
    document.documentElement.dataset.theme = x;
    themeBtn.textContent = x === 'dark' ? '亮色' : '暗色';
    try { localStorage.setItem('json-theme', x); } catch (e) { }
  };
  themeBtn.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  let th = 'light';
  try { th = localStorage.getItem('json-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) { }
  applyTheme(th);

  $('btnSample').click();
})();
