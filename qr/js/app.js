// 二维码工具：生成（多类型 / 样式 / 配色 / 嵌入文字）+ 识别解码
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
        { k: 'start', ph: '开始时间', picker: true },
        { k: 'end', ph: '结束时间', picker: true },
      ]
    },
  };

  // ---------------- 自定义日期时间选择器 ----------------
  const pad2 = n => String(n).padStart(2, '0');
  const fmtDT = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

  function parseDT(s) {
    const m = String(s || '').match(/(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})/);
    if (!m) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    return isNaN(d.getTime()) ? null : d;
  }

  let popEl = null;
  // 月末对齐：选到 2 月时不保留 31 号
  const clampDay = (y, m, d) => Math.min(d, new Date(y, m + 1, 0).getDate());

  function openDateTimePicker(input) {
    closePicker();
    const now = new Date();
    const sel = parseDT(input.value) || new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), 0);
    let viewY = sel.getFullYear(), viewM = sel.getMonth();
    let mode = 'days';                 // days | months | years

    const pop = document.createElement('div');
    pop.className = 'dt-pop';
    pop.innerHTML = `
      <div class="dt-head">
        <button type="button" data-nav="-1">‹</button>
        <span class="dt-title"></span>
        <button type="button" data-nav="1">›</button>
        <button type="button" class="dt-today" data-today>今天</button>
      </div>
      <div class="dt-week">${['日', '一', '二', '三', '四', '五', '六'].map(w => `<span>${w}</span>`).join('')}</div>
      <div class="dt-days"></div>
      <div class="dt-tlabel">小时</div>
      <div class="dt-hours"></div>
      <div class="dt-tlabel">分钟</div>
      <div class="dt-mins"></div>
      <div class="dt-foot">
        <button type="button" class="ghost" data-cancel>取消</button>
        <button type="button" class="primary" data-ok>确定</button>
      </div>`;

    const daysEl = pop.querySelector('.dt-days');
    const weekEl = pop.querySelector('.dt-week');
    const titleEl = pop.querySelector('.dt-title');

    function renderDays() {
      weekEl.hidden = false;
      daysEl.className = 'dt-days';
      const first = new Date(viewY, viewM, 1);
      const startWeek = first.getDay();
      const daysInMonth = new Date(viewY, viewM + 1, 0).getDate();
      const prevDays = new Date(viewY, viewM, 0).getDate();
      let html = '';
      for (let i = 0; i < startWeek; i++) html += `<span class="out">${prevDays - startWeek + 1 + i}</span>`;
      for (let d = 1; d <= daysInMonth; d++) {
        const on = d === sel.getDate() && viewM === sel.getMonth() && viewY === sel.getFullYear();
        html += `<button type="button" data-day="${d}" class="${on ? 'on' : ''}">${d}</button>`;
      }
      const total = startWeek + daysInMonth;
      const tail = (7 - total % 7) % 7;
      for (let i = 1; i <= tail; i++) html += `<span class="out">${i}</span>`;
      daysEl.innerHTML = html;
    }

    function renderMonths() {
      weekEl.hidden = true;
      daysEl.className = 'dt-days months';
      daysEl.innerHTML = Array.from({ length: 12 }, (_, m) => {
        const on = m === viewM && viewY === sel.getFullYear();
        return `<button type="button" data-month="${m}" class="${on ? 'on' : ''}">${m + 1} 月</button>`;
      }).join('');
    }

    function renderYears() {
      weekEl.hidden = true;
      daysEl.className = 'dt-days years';
      const startY = Math.floor(viewY / 12) * 12;
      daysEl.innerHTML = Array.from({ length: 12 }, (_, i) => {
        const y = startY + i;
        return `<button type="button" data-year="${y}" class="${y === viewY ? 'on' : ''}">${y}</button>`;
      }).join('');
    }

    function renderTitle() {
      if (mode === 'days') {
        titleEl.innerHTML = `<button type="button" data-open="years" title="选择年份">${viewY} 年</button><button type="button" data-open="months" title="选择月份">${viewM + 1} 月</button>`;
      } else if (mode === 'months') {
        titleEl.innerHTML = `<button type="button" data-open="years" title="选择年份">${viewY} 年</button>`;
      } else {
        const startY = Math.floor(viewY / 12) * 12;
        titleEl.innerHTML = `<span class="dt-range">${startY} – ${startY + 11} 年</span>`;
      }
    }

    function refresh() {
      renderTitle();
      if (mode === 'days') renderDays();
      else if (mode === 'months') renderMonths();
      else renderYears();
    }

    function renderTimes() {
      pop.querySelector('.dt-hours').innerHTML = Array.from({ length: 24 }, (_, h) =>
        `<button type="button" data-hour="${h}" class="${h === sel.getHours() ? 'on' : ''}">${pad2(h)}</button>`).join('');
      pop.querySelector('.dt-mins').innerHTML = Array.from({ length: 12 }, (_, i) => i * 5)
        .map(m => `<button type="button" data-min="${m}" class="${m === sel.getMinutes() ? 'on' : ''}">${pad2(m)}</button>`).join('');
    }

    pop.addEventListener('click', e => {
      // 阻止冒泡：内部点击（含重建 DOM 的标题按钮）不应触发"点击外部关闭"
      e.stopPropagation();

      // 展开年 / 月选择
      const open = e.target.closest('[data-open]');
      if (open) { mode = open.dataset.open; refresh(); return; }

      const nav = e.target.closest('[data-nav]');
      if (nav) {
        const dir = Number(nav.dataset.nav);
        if (mode === 'days') {
          viewM += dir;
          if (viewM < 0) { viewM = 11; viewY--; }
          if (viewM > 11) { viewM = 0; viewY++; }
        } else if (mode === 'months') {
          viewY += dir;
        } else {
          viewY += dir * 12;
        }
        refresh();
        return;
      }
      if (e.target.closest('[data-today]')) {
        const t = new Date();
        sel.setFullYear(t.getFullYear(), t.getMonth(), t.getDate());
        viewY = t.getFullYear(); viewM = t.getMonth();
        mode = 'days';
        refresh();
        return;
      }
      const day = e.target.closest('[data-day]');
      if (day) { sel.setFullYear(viewY, viewM, Number(day.dataset.day)); refresh(); return; }

      const mon = e.target.closest('[data-month]');
      if (mon) {
        viewM = Number(mon.dataset.month);
        sel.setFullYear(viewY, viewM, clampDay(viewY, viewM, sel.getDate()));
        mode = 'days';
        refresh();
        return;
      }

      const yr = e.target.closest('[data-year]');
      if (yr) {
        viewY = Number(yr.dataset.year);
        sel.setFullYear(viewY, sel.getMonth(), clampDay(viewY, sel.getMonth(), sel.getDate()));
        mode = 'months';
        refresh();
        return;
      }

      const hour = e.target.closest('[data-hour]');
      if (hour) { sel.setHours(Number(hour.dataset.hour)); renderTimes(); return; }
      const min = e.target.closest('[data-min]');
      if (min) { sel.setMinutes(Number(min.dataset.min)); renderTimes(); return; }
      if (e.target.closest('[data-ok]')) {
        const day = clampDay(viewY, viewM, sel.getDate());
        const out = new Date(viewY, viewM, day, sel.getHours(), sel.getMinutes());
        input.value = fmtDT(out);
        closePicker();
        render();
        return;
      }
      if (e.target.closest('[data-cancel]')) closePicker();
    });

    document.body.appendChild(pop);
    popEl = pop;
    refresh();
    renderTimes();

    // 定位到输入框下方（空间不足则上方）
    const r = input.getBoundingClientRect();
    const pw = pop.offsetWidth, ph = pop.offsetHeight;
    let left = r.left + window.scrollX;
    let top = r.bottom + window.scrollY + 6;
    if (r.bottom + ph + 12 > window.innerHeight) top = r.top + window.scrollY - ph - 6;
    left = Math.max(8, Math.min(left, window.scrollX + window.innerWidth - pw - 8));
    pop.style.left = left + 'px';
    pop.style.top = Math.max(8, top) + 'px';

    setTimeout(() => document.addEventListener('click', outside), 0);
    const onKey = ev => { if (ev.key === 'Escape') { ev.preventDefault(); closePicker(); } };
    document.addEventListener('keydown', onKey, true);
    pop._onKey = onKey;

    function outside(ev) {
      const t = ev.target;
      if (pop.contains(t)) return;
      if (t && t.closest && t.closest('.dt-pop')) return;
      if (t === input || (t.closest && t.closest('.dt-btn'))) return;
      if (t && t.isConnected === false) return;   // 已从 DOM 移除的内部元素
      closePicker();
    }
    pop._outside = outside;
  }

  function closePicker() {
    if (!popEl) return;
    document.removeEventListener('click', popEl._outside);
    if (popEl._onKey) document.removeEventListener('keydown', popEl._onKey, true);
    popEl.remove();
    popEl = null;
  }

  function buildFields() {
    const cfg = TYPES[state.type];
    $('fields').innerHTML = cfg.fields.map(f => {
      if (f.select) {
        return `<div class="seg mini-seg" data-seg="${f.k}">${f.select.map((o, i) =>
          `<button type="button" data-v="${o}" class="${i === 0 ? 'on' : ''}">${o === 'nopass' ? '无密码' : o}</button>`
        ).join('')}</div>`;
      }
      if (f.area) return `<textarea data-k="${f.k}" placeholder="${f.ph}" spellcheck="false"></textarea>`;
      if (f.picker) {
        return `<div class="dt-field">
          <input type="text" data-k="${f.k}" placeholder="${f.ph}" readonly inputmode="none">
          <button type="button" class="dt-btn" data-pick="${f.k}" aria-label="选择时间">选择</button>
        </div>`;
      }
      const t = f.type || 'text';
      return `<input type="${t}" data-k="${f.k}" placeholder="${f.ph}" spellcheck="false">`;
    }).join('');
    $('fields').querySelectorAll('input,textarea,select').forEach(el => {
      el.addEventListener('input', render);
      el.addEventListener('change', render);
    });
    $('fields').querySelectorAll('.dt-field').forEach(wrap => {
      const input = wrap.querySelector('input');
      wrap.querySelector('.dt-btn').addEventListener('click', () => openDateTimePicker(input));
      input.addEventListener('click', () => openDateTimePicker(input));
    });

    $('fields').querySelectorAll('[data-seg]').forEach(seg => {
      seg.addEventListener('click', e => {
        const b = e.target.closest('button[data-v]');
        if (!b) return;
        [...seg.children].forEach(x => x.classList.toggle('on', x === b));
        render();
      });
    });
  }

  function val(k) {
    const seg = $('fields').querySelector(`[data-seg="${k}"]`);
    if (seg) {
      const on = seg.querySelector('.on');
      return on ? on.dataset.v : '';
    }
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
        const dt = s => {
          if (!s) return '';
          const m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})(?:\s+|T)(\d{1,2}):(\d{2})?/);
          if (!m) return '';
          const p = n => String(n).padStart(2, '0');
          return `${m[1]}${p(+m[2])}${p(+m[3])}T${p(+m[4])}${p(+m[5] || 0)}00`;
        };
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

    // 模块
    for (let r = 0; r < n; r++) {
      for (let col = 0; col < n; col++) {
        if (!qr.isDark(r, col)) continue;
        if (isFinderModule(r, col, n)) continue;
        drawModule(c, (col + margin) * cell, (r + margin) * cell, cell, state.style);
      }
    }
    // 三个定位图案
    const off = margin * cell;
    drawFinder(c, off, off, cell, state.style);
    drawFinder(c, off + (n - 7) * cell, off, cell, state.style);
    drawFinder(c, off, off + (n - 7) * cell, cell, state.style);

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
  function syncSwatches() {
    $('fgSwatch').style.setProperty('--c', $('fg').value);
    $('bgSwatch').style.setProperty('--c', $('bg').value);
  }
  $('fg').oninput = () => { syncSwatches(); render(); };
  $('bg').oninput = () => { syncSwatches(); render(); };
  $('fg').onchange = syncSwatches;
  $('bg').onchange = syncSwatches;
  $('capSize').oninput = () => { $('capVal').textContent = $('capSize').value; render(); };
  $('caption').oninput = render;

  $('presets').addEventListener('click', e => {
    const b = e.target.closest('button[data-fg]');
    if (!b) return;
    $('fg').value = b.dataset.fg;
    $('bg').value = b.dataset.bg;
    syncSwatches();
    render();
  });

  $('btnReset').onclick = () => {
    $('fg').value = '#111827'; $('bg').value = '#ffffff'; syncSwatches();
    $('size').value = 512; $('sizeVal').textContent = '512 px';
    $('margin').value = 4; $('marginVal').textContent = '4';
    $('caption').value = ''; $('capSize').value = 20; $('capVal').textContent = '20';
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
    if (!canvas.width || canvas.width < 2) return;
    // 直接包一层当前画布（含旋转、Logo、文字），保证与预览一致
    const dataUrl = canvas.toDataURL('image/png');
    const w = canvas.width, h = canvas.height;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><image href="${dataUrl}" x="0" y="0" width="${w}" height="${h}"/></svg>`;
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
  syncSwatches();
  render();
})();
