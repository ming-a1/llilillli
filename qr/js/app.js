// 二维码生成：文本 → QR（可调容错/尺寸/颜色），导出 PNG / SVG
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('qr');
  const ctx = canvas.getContext('2d');
  const msgEl = $('msg'), statsEl = $('stats');

  // 中文支持
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];

  let ecl = 'M';
  let current = null;   // { qr, n, dim, cell }

  function hexToRgb(h) {
    const m = h.replace('#', '');
    return [parseInt(m.slice(0, 2), 16), parseInt(m.slice(2, 4), 16), parseInt(m.slice(4, 6), 16)];
  }

  function render() {
    const text = $('text').value;
    if (!text.trim()) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.width = canvas.height = 1;
      statsEl.textContent = '';
      msgEl.textContent = '';
      current = null;
      return;
    }
    let qr;
    try {
      qr = qrcode(0, ecl);           // 0 = 自动选择版本
      qr.addData(text);
      qr.make();
    } catch (e) {
      msgEl.textContent = '内容过长：' + (e.message || e) + '（试试降低容错级别）';
      statsEl.textContent = '';
      return;
    }
    msgEl.textContent = '';

    const n = qr.getModuleCount();
    const margin = 4;                 // 静区（模块数）
    const target = Number($('size').value);
    const cell = Math.max(1, Math.floor(target / (n + margin * 2)));
    const dim = cell * (n + margin * 2);

    canvas.width = dim;
    canvas.height = dim;
    const fg = $('fg').value, bg = $('bg').value;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, dim, dim);
    ctx.fillStyle = fg;
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + margin) * cell, (r + margin) * cell, cell, cell);
      }
    }

    current = { qr, n, cell, dim, margin };
    statsEl.textContent = `版本 ${((n - 17) / 4)} · ${n}×${n} 模块 · 输出 ${dim}×${dim}px · 容错 ${ecl}`;
  }

  // ---------- 参数交互 ----------
  $('ecl').addEventListener('click', e => {
    const b = e.target.closest('button[data-ecl]');
    if (!b) return;
    ecl = b.dataset.ecl;
    [...$('ecl').children].forEach(x => x.classList.toggle('on', x === b));
    render();
  });

  $('size').addEventListener('input', () => {
    $('sizeVal').textContent = $('size').value + ' px';
    render();
  });

  $('fg').addEventListener('input', render);
  $('bg').addEventListener('input', render);

  $('presets').addEventListener('click', e => {
    const b = e.target.closest('button[data-fg]');
    if (!b) return;
    $('fg').value = b.dataset.fg;
    $('bg').value = b.dataset.bg;
    render();
  });

  let t = 0;
  $('text').addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(render, 150);
  });

  // ---------- 导出 ----------
  $('btnPng').onclick = () => {
    if (!current) return;
    canvas.toBlob(b => {
      if (!b) return;
      download(b, 'qr-code.png');
    }, 'image/png');
  };

  $('btnSvg').onclick = () => {
    if (!current) return;
    const { qr, n, cell, dim, margin } = current;
    const fg = $('fg').value, bg = $('bg').value;
    let path = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qr.isDark(r, c)) path += `M${(c + margin) * cell},${(r + margin) * cell}h${cell}v${cell}h-${cell}z`;
      }
    }
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + dim + '" height="' + dim + '" viewBox="0 0 ' + dim + ' ' + dim + '">' +
      '<rect width="100%" height="100%" fill="' + bg + '"/>' +
      '<path d="' + path + '" fill="' + fg + '"/></svg>';
    download(new Blob([svg], { type: 'image/svg+xml' }), 'qr-code.svg');
  };

  $('btnCopy').onclick = async () => {
    if (!current) return;
    try {
      const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      $('btnCopy').textContent = '已复制';
    } catch (e) {
      $('btnCopy').textContent = '复制失败';
    }
    setTimeout(() => { $('btnCopy').textContent = '复制图片'; }, 1400);
  };

  $('btnClear').onclick = () => {
    $('text').value = '';
    render();
    $('text').focus();
  };

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  // ---------- 主题 ----------
  const themeBtn = $('theme');
  const applyTheme = x => {
    document.documentElement.dataset.theme = x;
    themeBtn.textContent = x === 'dark' ? '亮色' : '暗色';
    try { localStorage.setItem('qr-theme', x); } catch (e) { }
  };
  themeBtn.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  let th = 'light';
  try { th = localStorage.getItem('qr-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) { }
  applyTheme(th);

  render();
})();
