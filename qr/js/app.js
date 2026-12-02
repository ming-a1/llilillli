// 二维码工具：生成（多类型 / 样式 / 配色 / logo / 文字）+ 识别解码
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('qr');
  const ctx = canvas.getContext('2d');
  qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];

  const state = {
    type: 'text',
    style: 'square',
    ecl: 'M',
    rot: 0,
    logo: null,        // Image
    logoSize: 22,      // 百分比
  };

  // ---------------- 内容类型 ----------------
  const TYPES = {
    text: { label: '文本', fields: [{ k: 'text', ph: '任意文本，可换行', area: true }] },
    url: { label: '网址', fields: [{ k: 'url', ph: 'https://llilillli.cn', type: 'url' }] },
    wifi: {
      label: 'WiFi', fields: [
        { k: 'ssid', ph: 'WiFi 名称（SSID）' },
        { k: 'pass', ph: '密码（开放网络可留空）' },
        { k: 'enc', ph: '加密方式', select: ['WPA', 'WEP', 'nopass'] },
      ]
    },
    tel: { label: '电话', fields: [{ k: 'tel', ph: '电话号码，如 13812345678', type: 'tel' }] },
    sms: {
      label: '短信', fields: [
        { k: 'tel', ph: '接收号码', type: 'tel' },
        { k: 'body', ph: '短信内容', area: true },
      ]
    },
    mail: {
      label: '邮件', fields: [
        { k: 'to', ph: '收件人邮箱', type: 'email' },
        { k: 'subject', ph: '主题（可选）' },
        { k: 'body', ph: '正文（可选）', area: true },
      ]
    },
    vcard: {
      label: '名片', fields: [
        { k: 'name', ph: '姓名' },
        { k: 'org', ph: '公司 / 组织（可选）' },
        { k: 'title', ph: '职位（可选）' },
        { k: 'tel', ph: '电话（可选）', type: 'tel' },
        { k: 'email', ph: '邮箱（可选）', type: 'email' },
        { k: 'url', ph: '网址（可选）', type: 'url' },
      ]
    },
    event: {
      label: '日程', fields: [
        { k: 'title', ph: '日程标题' },
        { k: 'loc', ph: '地点（可选）' },
        { k: 'start', ph: '开始时间', datetime: true },
        { k: 'end', ph: '结束时间', datetime: true },
      ]
    },
  };

  function buildFields() {
    const cfg = TYPES[state.type];
    $('fields').innerHTML = cfg.fields.map(f => {
      if (f.select) {
        return `<select data-k="${f.k}">${f.select.map(o => `<option value="${o}">${o === 'nopass' ? '无密码' : o}</option>`).join('')}</select>`;
      }
      if (f.area) return `<textarea data-k="${f.k}" placeholder="${f.ph}" spellcheck="false"></textarea>`;
      if (f.datetime) return `<input type="datetime-local" data-k="${f.k}">`;
      const t = f.type || 'text';
      return `<input type="${t}" data-k="${f.k}" placeholder="${f.ph}" spellcheck="false">`;
    }).join('');
    $('fields').querySelectorAll('input,textarea,select').forEach(el => {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });
  }

  function val(k) {
    const el = $('fields').querySelector(`[data-k="${k}"]`);
    return el ? el.value.trim() : '';
  }

  // 生成二维码内容
  function payload() {
    switch (state.type) {
      case 'text': return val('text');
      case 'url': {
        let u = val('url');
        if (!u) return '';
        return /^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u;
      }
      case 'wifi': {
        const s = val('ssid');
        if (!s) return '';
        const enc = val('enc') || 'WPA';
        const p = val('pass');
        const esc = x => x.replace(/([\\;,:"])/g, '\\$1');
        return `WIFI:T:${enc};S:${esc(s)};${enc !== 'nopass' && p ? `P:${esc(p)};` : ''};`;
      }
      case 'tel': return val('tel') ? 'tel:' + val('tel') : '';
      case 'sms': {
        const t = val('tel');
        return t ? `SMSTO:${t}:${val('body')}` : '';
      }
      case 'mail': {
        const to = val('to');
        if (!to) return '';
        const q = [];
        if (val('subject')) q.push('subject=' + encodeURIComponent(val('subject')));
        if (val('body')) q.push('body=' + encodeURIComponent(val('body')));
        return 'mailto:' + to + (q.length ? '?' + q.join('&') : '');
      }
      case 'vcard': {
        const name = val('name');
        if (!name) return '';
        const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + name, 'N:' + name + ';;;;'];
        if (val('org')) lines.push('ORG:' + val('org'));
        if (val('title')) lines.push('TITLE:' + val('title'));
        if (val('tel')) lines.push('TEL;TYPE=CELL:' + val('tel'));
        if (val('email')) lines.push('EMAIL:' + val('email'));
        if (val('url')) lines.push('URL:' + val('url'));
        lines.push('END:VCARD');
        return lines.join('\n');
      }
      case 'event': {
        const title = val('title');
        if (!title) return '';
        const dt = s => s ? s.replace(/[-:]/g, '').replace('T', 'T') + '00' : '';
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'SUMMARY:' + title];
        if (val('loc')) lines.push('LOCATION:' + val('loc'));
        if (dt(val('start'))) lines.push('DTSTART:' + dt(val('start')));
        if (dt(val('end'))) lines.push('DTEND:' + dt(val('end')));
        lines.push('END:VEVENT', 'END:VCALENDAR');
        return lines.join('\n');
      }
    }
    return '';
  }

  // ---------------- 绘制 ----------------
  function roundRect(c, x, y, w, h, r) {
    if (r <= 0) { c.rect(x, y, w, h); return; }
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  function drawModule(c, x, y, size, style) {
    if (style === 'square') {
      c.fillRect(x, y, size, size);
      return;
    }
    if (style === 'round') {
      c.beginPath();
      roundRect(c, x, y, size, size, size * 0.32);
      c.fill();
      return;
    }
    // liquid：大圆角 + 与相邻模块搭接，形成流动感
    c.beginPath();
    roundRect(c, x - size * 0.06, y - size * 0.06, size * 1.12, size * 1.12, size * 0.5);
    c.fill();
  }

  // 定位图案（三个角）单独绘制，风格与主体一致
  function drawFinder(c, x, y, cell, style) {
    const outer = cell * 7, inner = cell * 3;
    const R = style === 'square' ? 0 : cell * (style === 'liquid' ? 1.6 : 1.2);
    c.beginPath();
    roundRect(c, x, y, outer, outer, R);
    c.fill();
    // 挖空中间（用背景色画外框内圈）
    c.fillStyle = state._bg;
    c.beginPath();
    roundRect(c, x + cell, y + cell, outer - cell * 2, outer - cell * 2, Math.max(0, R - cell * 0.6));
    c.fill();
    c.fillStyle = state._fg;
    c.beginPath();
    roundRect(c, x + cell * 2, y + cell * 2, inner, inner, R * 0.5);
    c.fill();
  }

  function isFinderModule(r, c, n) {
    return (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  }

  function render() {
    const text = payload();
    const msg = $('msg');
    if (!text) {
      canvas.width = canvas.height = 1;
      $('stats').textContent = '';
      msg.textContent = '';
      return;
    }
    let qr;
    try {
      qr = qrcode(0, state.ecl);
      qr.addData(text);
      qr.make();
    } catch (e) {
      msg.textContent = '内容过长：' + (e.message || e) + '（可降低容错级别）';
      return;
    }
    msg.textContent = '';

    const n = qr.getModuleCount();
    const margin = Number($('margin').value);
    const target = Number($('size').value);
    const cell = Math.max(2, Math.floor(target / (n + margin * 2)));
    const qrDim = cell * (n + margin * 2);

    const fg = $('fg').value, bg = $('bg').value;
    state._fg = fg; state._bg = bg;

    // 画布尺寸（含嵌入文字）
    const cap = $('caption').value.trim();
    const capSize = Number($('capSize').value);
    const capH = cap ? Math.round(capSize * 1.8) : 0;
    const W = qrDim, H = qrDim + capH;

    const stage = document.createElement('canvas');
    stage.width = W; stage.height = H;
    const c = stage.getContext('2d');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    c.fillStyle = fg;

    // Logo 区：计算"挖空"范围（logo 尺寸 + 2 个模块留白）
    let hole = null, logoBox = null;
    if (state.logo) {
      const pct = state.logoSize / 100;
      const maxSide = qrDim * pct;
      const ratio = Math.min(maxSide / state.logo.width, maxSide / state.logo.height);
      const lw = state.logo.width * ratio, lh = state.logo.height * ratio;
      const lx = (W - lw) / 2, ly = (qrDim - lh) / 2;
      // 留白跟随 Logo 尺寸：约为 Logo 的 5%，且不超过半个模块
      const pad = Math.min(cell * 0.5, Math.min(lw, lh) * 0.05);
      hole = {
        x: lx - pad, y: ly - pad,
        w: lw + pad * 2, h: lh + pad * 2,
        r: Math.min(lw, lh) * 0.10,
      };
      logoBox = { x: lx, y: ly, w: lw, h: lh };
    }

    // 模块（Logo 覆盖区域的模块直接不画，形成干净空洞）
    const insideHole = (x, y) => hole
      && x >= hole.x && x <= hole.x + hole.w
      && y >= hole.y && y <= hole.y + hole.h;

    for (let r = 0; r < n; r++) {
      for (let col = 0; col < n; col++) {
        if (!qr.isDark(r, col)) continue;
        if (isFinderModule(r, col, n)) continue;
        const mx = (col + margin) * cell, my = (r + margin) * cell;
        if (insideHole(mx, my)) continue;
        drawModule(c, mx, my, cell, state.style);
      }
    }
    // 三个定位图案
    const off = margin * cell;
    drawFinder(c, off, off, cell, state.style);
    drawFinder(c, off + (n - 7) * cell, off, cell, state.style);
    drawFinder(c, off, off + (n - 7) * cell, cell, state.style);

    // Logo：先补齐圆角留白（覆盖边缘残留），再贴上图片
    if (state.logo && hole && logoBox) {
      c.save();
      c.fillStyle = bg;
      c.beginPath();
      roundRect(c, hole.x, hole.y, hole.w, hole.h, hole.r);
      c.fill();
      c.drawImage(state.logo, logoBox.x, logoBox.y, logoBox.w, logoBox.h);
      c.restore();
    }

    // 嵌入文字
    if (cap) {
      c.fillStyle = fg;
      c.font = `${capSize}px "Inter", "PingFang SC", system-ui, sans-serif`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      let txt = cap;
      // 超宽则截断
      const maxW = W - cell * 2;
      while (c.measureText(txt).width > maxW && txt.length > 1) txt = txt.slice(0, -1);
      if (txt !== cap) txt = txt.slice(0, -1) + '…';
      c.fillText(txt, W / 2, qrDim + capH / 2);
    }

    // 旋转输出
    const rot = state.rot;
    if (rot === 0) {
      canvas.width = W; canvas.height = H;
      ctx.drawImage(stage, 0, 0);
    } else {
      canvas.width = H; canvas.height = W;
      ctx.save();
      if (rot === 90) { ctx.translate(H, 0); ctx.rotate(Math.PI / 2); }
      if (rot === 180) { ctx.translate(H, W); ctx.rotate(Math.PI); }
      if (rot === 270) { ctx.translate(0, W); ctx.rotate(-Math.PI / 2); }
      ctx.drawImage(stage, 0, 0);
      ctx.restore();
    }
    state._stage = stage;
    $('stats').textContent = `版本 ${((n - 17) / 4)} · ${n}×${n} 模块 · 输出 ${canvas.width}×${canvas.height}px · 容错 ${state.ecl}`;
  }

  // ---------------- 交互 ----------------
  $('tabs').addEventListener('click', e => {
    const b = e.target.closest('button[data-tab]');
    if (!b) return;
    [...$('tabs').children].forEach(x => x.classList.toggle('on', x === b));
    const tab = b.dataset.tab;
    document.querySelectorAll('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== tab; });
  });

  $('types').addEventListener('click', e => {
    const b = e.target.closest('button[data-type]');
    if (!b) return;
    state.type = b.dataset.type;
    [...$('types').children].forEach(x => x.classList.toggle('on', x === b));
    buildFields();
    render();
  });

  $('style').addEventListener('click', e => {
    const b = e.target.closest('button[data-style]');
    if (!b) return;
    state.style = b.dataset.style;
    [...$('style').children].forEach(x => x.classList.toggle('on', x === b));
    render();
  });

  $('ecl').addEventListener('click', e => {
    const b = e.target.closest('button[data-ecl]');
    if (!b) return;
    state.ecl = b.dataset.ecl;
    [...$('ecl').children].forEach(x => x.classList.toggle('on', x === b));
    render();
  });

  $('rotate').addEventListener('click', e => {
    const b = e.target.closest('button[data-rot]');
    if (!b) return;
    state.rot = Number(b.dataset.rot);
    [...$('rotate').children].forEach(x => x.classList.toggle('on', x === b));
    render();
  });

  $('size').oninput = () => { $('sizeVal').textContent = $('size').value + ' px'; render(); };
  $('margin').oninput = () => { $('marginVal').textContent = $('margin').value; render(); };
  $('fg').oninput = render;
  $('bg').oninput = render;
  $('capSize').oninput = () => { $('capVal').textContent = $('capSize').value; render(); };
  $('caption').oninput = render;

  $('presets').addEventListener('click', e => {
    const b = e.target.closest('button[data-fg]');
    if (!b) return;
    $('fg').value = b.dataset.fg;
    $('bg').value = b.dataset.bg;
    render();
  });

  // Logo
  $('logoFile').onchange = () => {
    const f = $('logoFile').files && $('logoFile').files[0];
    if (!f) return;
    const img = new Image();
    img.onload = () => {
      state.logo = img;
      $('logoName').textContent = f.name.slice(0, 18);
      render();
    };
    img.src = URL.createObjectURL(f);
  };
  $('logoClear').onclick = () => {
    state.logo = null;
    $('logoFile').value = '';
    $('logoName').textContent = '上传图片';
    render();
  };
  $('logoSize').oninput = () => { state.logoSize = Number($('logoSize').value); $('logoVal').textContent = state.logoSize + '%'; render(); };

  $('btnReset').onclick = () => {
    $('fg').value = '#111827'; $('bg').value = '#ffffff';
    $('size').value = 512; $('sizeVal').textContent = '512 px';
    $('margin').value = 4; $('marginVal').textContent = '4';
    $('caption').value = ''; $('capSize').value = 20; $('capVal').textContent = '20';
    state.logo = null; $('logoFile').value = ''; $('logoName').textContent = '上传图片';
    state.style = 'square'; [...$('style').children].forEach((x, i) => x.classList.toggle('on', i === 0));
    state.rot = 0; [...$('rotate').children].forEach((x, i) => x.classList.toggle('on', i === 0));
    render();
  };

  // ---------------- 导出 ----------------
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  $('btnPng').onclick = () => {
    if (!canvas.width || canvas.width < 2) return;
    canvas.toBlob(b => b && download(b, 'qrcode.png'), 'image/png');
  };
  $('btnSvg').onclick = () => {
    const stage = state._stage;
    if (!stage) return;
    const dataUrl = stage.toDataURL('image/png');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${stage.width}" height="${stage.height}" viewBox="0 0 ${stage.width} ${stage.height}"><image href="${dataUrl}" x="0" y="0" width="${stage.width}" height="${stage.height}"/></svg>`;
    download(new Blob([svg], { type: 'image/svg+xml' }), 'qrcode.svg');
  };
  $('btnCopy').onclick = async () => {
    if (!canvas.width || canvas.width < 2) return;
    try {
      const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      $('btnCopy').textContent = '已复制';
    } catch (e) { $('btnCopy').textContent = '复制失败'; }
    setTimeout(() => { $('btnCopy').textContent = '复制图片'; }, 1400);
  };

  // ---------------- 识别 ----------------
  function decodeImage(img) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const c = cv.getContext('2d');
    c.drawImage(img, 0, 0, w, h);
    const data = c.getImageData(0, 0, w, h);
    const r = jsQR(data.data, w, h);
    return r;
  }

  function handleDecodeFile(f) {
    if (!f) return;
    const msg = $('decodeMsg');
    msg.textContent = '识别中…';
    const img = new Image();
    img.onload = () => {
      try {
        const r = decodeImage(img);
        if (!r || !r.data) {
          $('decodeResult').hidden = true;
          msg.textContent = '没有识别到二维码，试试更清晰、更完整的图片';
          return;
        }
        msg.textContent = '';
        $('decodeResult').hidden = false;
        $('outResult').textContent = r.data;
        $('decodeStats').textContent = `内容 ${r.data.length} 字符 · 图片 ${img.naturalWidth}×${img.naturalHeight}`;
      } catch (e) {
        msg.textContent = '识别失败：' + (e.message || e);
      }
    };
    img.onerror = () => { msg.textContent = '图片加载失败'; };
    img.src = URL.createObjectURL(f);
  }

  const drop = $('drop');
  drop.onclick = () => $('decodeFile').click();
  $('decodeFile').onchange = () => { handleDecodeFile($('decodeFile').files[0]); $('decodeFile').value = ''; };
  ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('hot'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('hot'); }));
  drop.addEventListener('drop', e => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleDecodeFile(f);
  });
  $('btnCopyResult').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('outResult').textContent);
      $('btnCopyResult').textContent = '已复制';
    } catch (e) { $('btnCopyResult').textContent = '复制失败'; }
    setTimeout(() => { $('btnCopyResult').textContent = '复制'; }, 1400);
  };

  // ---------------- 主题 ----------------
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

  buildFields();
  $('fields').querySelectorAll('input,textarea')[0].value = 'https://llilillli.cn';
  render();
})();
