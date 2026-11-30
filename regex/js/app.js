// 正则测试器：实时匹配高亮、分组、替换预览
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const patternEl = $('pattern'), textEl = $('text'), replaceEl = $('replace');
  const errEl = $('err'), statsEl = $('stats'), hlEl = $('highlight'), matchesEl = $('matches');
  const replacedEl = $('replaced'), countEl = $('matchCount');
  const flags = new Set(['g']);

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const esc = s => String(s).replace(/[&<>"]/g, c => ESC[c]);

  function compile() {
    const p = patternEl.value;
    if (!p) return { ok: true, re: null };
    try {
      return { ok: true, re: new RegExp(p, [...flags].join('')) };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }

  // 收集所有匹配（含零长度保护）
  function collect(re, text) {
    const out = [];
    if (!re.global) {
      const m = re.exec(text);
      if (m) out.push({ index: m.index, value: m[0], groups: m.slice(1), named: m.groups || null });
      return out;
    }
    re.lastIndex = 0;
    let m, guard = 0;
    while ((m = re.exec(text)) !== null) {
      out.push({ index: m.index, value: m[0], groups: m.slice(1), named: m.groups || null });
      if (m[0] === '') re.lastIndex++;
      if (++guard > 5000) break;
    }
    return out;
  }

  function renderHighlight(text, matches) {
    if (!matches.length) return esc(text);
    let html = '', pos = 0;
    for (const m of matches) {
      html += esc(text.slice(pos, m.index));
      html += '<mark>' + esc(m.value) + '</mark>';
      pos = m.index + m.value.length;
    }
    html += esc(text.slice(pos));
    return html;
  }

  function renderMatches(matches) {
    if (!matches.length) { matchesEl.innerHTML = ''; return; }
    matchesEl.innerHTML = matches.slice(0, 200).map((m, i) => {
      const groups = m.groups.map((g, gi) => `<span class="grp">$${gi + 1} <b>${g === undefined ? '—' : esc(g)}</b></span>`).join(' ');
      const named = m.named
        ? Object.entries(m.named).map(([k, v]) => `<span class="grp">${esc(k)}=<b>${v === undefined ? '—' : esc(v)}</b></span>`).join(' ')
        : '';
      return `<div class="match"><span class="idx">#${i + 1}@${m.index}</span>
        <span><span class="val">${m.value === '' ? '（空匹配）' : esc(m.value)}</span>
        ${groups ? '<br>' + groups : ''}${named ? '<br>' + named : ''}</span></div>`;
    }).join('') + (matches.length > 200 ? `<div class="match"><span class="idx">…</span><span class="val">仅显示前 200 条，共 ${matches.length} 条</span></div>` : '');
  }

  function run() {
    const text = textEl.value;
    const { ok, re, error } = compile();
    errEl.textContent = ok ? '' : ('正则错误：' + error);
    if (!ok || !re) {
      hlEl.innerHTML = esc(text);
      replacedEl.innerHTML = esc(text);
      matchesEl.innerHTML = '';
      countEl.textContent = '';
      statsEl.textContent = text ? `${text.length} 字符` : '等待输入';
      return;
    }
    const t0 = performance.now();
    const matches = collect(re, text);
    const dt = Math.max(0.1, performance.now() - t0);
    hlEl.innerHTML = renderHighlight(text, matches);
    renderMatches(matches);
    countEl.textContent = matches.length ? `· ${matches.length} 处` : '· 无匹配';
    statsEl.textContent = `${text.length} 字符 · ${matches.length} 处匹配 · ${dt.toFixed(2)} ms`;

    // 替换预览
    try {
      const rep = replaceEl.value;
      const result = rep ? text.replace(re, rep) : text;
      replacedEl.innerHTML = rep ? esc(result) : esc(text);
    } catch (e) {
      replacedEl.innerHTML = '<span class="grp">替换出错：' + esc(e.message) + '</span>';
    }
  }

  // 标志切换
  $('flags').addEventListener('click', e => {
    const btn = e.target.closest('button[data-flag]');
    if (!btn) return;
    const f = btn.dataset.flag;
    if (flags.has(f)) flags.delete(f); else flags.add(f);
    btn.classList.toggle('on', flags.has(f));
    run();
  });

  // 常用正则
  $('chips').addEventListener('click', e => {
    const btn = e.target.closest('button[data-re]');
    if (!btn) return;
    patternEl.value = btn.dataset.re;
    run();
    patternEl.focus();
  });

  // 替换
  $('btnReplace').onclick = run;
  $('btnCopyReplace').onclick = async () => {
    const txt = replacedEl.textContent;
    try { await navigator.clipboard.writeText(txt); $('btnCopyReplace').textContent = '已复制'; }
    catch (e) { $('btnCopyReplace').textContent = '复制失败'; }
    setTimeout(() => { $('btnCopyReplace').textContent = '复制'; }, 1200);
  };

  $('btnDlReplace').onclick = () => {
    const txt = replacedEl.textContent;
    if (!txt) return;
    const url = URL.createObjectURL(new Blob([txt], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = 'regex-replaced.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  let timer = 0;
  const debounce = () => { clearTimeout(timer); timer = setTimeout(run, 120); };
  patternEl.addEventListener('input', debounce);
  textEl.addEventListener('input', debounce);
  replaceEl.addEventListener('input', debounce);

  // 主题
  const themeBtn = $('theme');
  const applyTheme = t => {
    document.documentElement.dataset.theme = t;
    themeBtn.textContent = t === 'dark' ? '亮色' : '暗色';
    try { localStorage.setItem('regex-theme', t); } catch (e) { }
  };
  themeBtn.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  let th = 'light';
  try { th = localStorage.getItem('regex-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) { }
  applyTheme(th);

  // 示例
  textEl.value = '联系邮箱：alice@example.com、bob@test.cn\n电话 13812345678，日期 2026-11-30\n价格：￥199.00 与 ￥9.9';
  patternEl.value = '[\\w.+-]+@[\\w-]+\\.[\\w.]+';
  run();
})();
