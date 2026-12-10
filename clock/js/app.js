// 时钟：大字时间 + 公历/农历日期（农历数据覆盖 1900–2100）
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const timeEl = $('time'), dateEl = $('date'), weekEl = $('week');

  // ---------- 农历 ----------
  const lunarInfo = [0x04bd8,0x04ae0,0x0a570,0x054d5,0x0d260,0x0d950,0x16554,0x056a0,0x09ad0,0x055d2,
0x04ae0,0x0a5b6,0x0a4d0,0x0d250,0x1d255,0x0b540,0x0d6a0,0x0ada2,0x095b0,0x14977,
0x04970,0x0a4b0,0x0b4b5,0x06a50,0x06d40,0x1ab54,0x02b60,0x09570,0x052f2,0x04970,
0x06566,0x0d4a0,0x0ea50,0x16a95,0x05ad0,0x02b60,0x186e3,0x092e0,0x1c8d7,0x0c950,
0x0d4a0,0x1d8a6,0x0b550,0x056a0,0x1a5b4,0x025d0,0x092d0,0x0d2b2,0x0a950,0x0b557,
0x06ca0,0x0b550,0x15355,0x04da0,0x0a5b0,0x14573,0x052b0,0x0a9a8,0x0e950,0x06aa0,
0x0aea6,0x0ab50,0x04b60,0x0aae4,0x0a570,0x05260,0x0f263,0x0d950,0x05b57,0x056a0,
0x096d0,0x04dd5,0x04ad0,0x0a4d0,0x0d4d4,0x0d250,0x0d558,0x0b540,0x0b5a0,0x195a6,
0x095b0,0x049b0,0x0a974,0x0a4b0,0x0b27a,0x06a50,0x06d40,0x0af46,0x0ab60,0x09570,
0x04af5,0x04970,0x064b0,0x074a3,0x0ea50,0x06b58,0x055c0,0x0ab60,0x096d5,0x092e0,
0x0c960,0x0d954,0x0d4a0,0x0da50,0x07552,0x056a0,0x0abb7,0x025d0,0x092d0,0x0cab5,
0x0a950,0x0b4a0,0x0baa4,0x0ad50,0x055d9,0x04ba0,0x0a5b0,0x15176,0x052b0,0x0a930,
0x07954,0x06aa0,0x0ad50,0x05b52,0x04b60,0x0a6e6,0x0a4e0,0x0d260,0x0ea65,0x0d530,
0x05aa0,0x076a3,0x096d0,0x04afb,0x04ad0,0x0a4d0,0x1d0b6,0x0d250,0x0d520,0x0dd45,
0x0b5a0,0x056d0,0x055b2,0x049b0,0x0a577,0x0a4b0,0x0aa50,0x1b255,0x06d20,0x0ada0,
0x14b63,0x09370,0x049f8,0x04970,0x064b0,0x168a6,0x0ea50,0x06b20,0x1a6c4,0x0aae0,
0x0a2e0,0x0d2e3,0x0c960,0x0d557,0x0d4a0,0x0da50,0x05d55,0x056a0,0x0a6d0,0x055d4,
0x052d0,0x0a9b8,0x0a950,0x0b4a0,0x0b6a6,0x0ad50,0x055a0,0x0aba4,0x0a5b0,0x052b0,
0x0b273,0x06930,0x07337,0x06aa0,0x0ad50,0x14b55,0x04b60,0x0a570,0x054e4,0x0d160,
0x0e968,0x0d520,0x0daa0,0x16aa6,0x056d0,0x04ae0,0x0a9d4,0x0a2d0,0x0d150,0x0f252,0x0d520];

  const leapMonth = y => lunarInfo[y - 1900] & 0xf;
  const leapDays = y => (leapMonth(y) ? ((lunarInfo[y - 1900] & 0x10000) ? 30 : 29) : 0);
  const monthDays = (y, m) => ((lunarInfo[y - 1900] & (0x10000 >> m)) ? 30 : 29);
  const lYearDays = y => {
    let sum = 348;
    for (let i = 0x8000; i > 0x8; i >>= 1) sum += (lunarInfo[y - 1900] & i) ? 1 : 0;
    return sum + leapDays(y);
  };

  function solar2lunar(y, m, d) {
    let offset = Math.floor((Date.UTC(y, m - 1, d) - Date.UTC(1900, 0, 31)) / 86400000);
    let temp = 0, i;
    for (i = 1900; i < 2101 && offset > 0; i++) { temp = lYearDays(i); offset -= temp; }
    if (offset < 0) { offset += temp; i--; }
    const lYear = i;
    const leap = leapMonth(lYear);
    let isLeap = false, i2;
    for (i2 = 1; i2 < 13 && offset > 0; i2++) {
      if (leap > 0 && i2 === leap + 1 && !isLeap) { --i2; isLeap = true; temp = leapDays(lYear); }
      else temp = monthDays(lYear, i2);
      if (isLeap && i2 === leap + 1) isLeap = false;
      offset -= temp;
    }
    if (offset === 0 && leap > 0 && i2 === leap + 1) {
      if (isLeap) isLeap = false; else { isLeap = true; --i2; }
    }
    if (offset < 0) { offset += temp; --i2; }
    return { lYear, lMonth: i2, isLeap, lDay: offset + 1 };
  }

  const M_NAMES = ['正', '二', '三', '四', '五', '六', '七', '八', '九', '十', '冬', '腊'];
  const D_NAMES = ['初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'];
  const lunarText = d => {
    const l = solar2lunar(d.getFullYear(), d.getMonth() + 1, d.getDate());
    return `${l.isLeap ? '闰' : ''}${M_NAMES[l.lMonth - 1]}月${D_NAMES[l.lDay - 1]}`;
  };

  // ---------- 显示 ----------
  const pad = n => String(n).padStart(2, '0');
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  const prefs = {
    hour12: false,
    seconds: true,
  };
  try {
    Object.assign(prefs, JSON.parse(localStorage.getItem('clock-prefs') || '{}'));
  } catch (e) { }
  const savePrefs = () => {
    try { localStorage.setItem('clock-prefs', JSON.stringify(prefs)); } catch (e) { }
  };

  let lastDateKey = '';
  function paint(now) {
    let h = now.getHours();
    const m = now.getMinutes(), s = now.getSeconds();
    let meridiem = '';
    if (prefs.hour12) {
      meridiem = h < 12 ? 'AM' : 'PM';
      h = h % 12 || 12;
    }
    const hh = prefs.hour12 ? String(h) : pad(h);
    timeEl.innerHTML = prefs.seconds
      ? `${hh}:${pad(m)}:<span>${pad(s)}</span>` + (meridiem ? `<span class="meridiem">${meridiem}</span>` : '')
      : `${hh}:${pad(m)}` + (meridiem ? `<span class="meridiem">${meridiem}</span>` : '');

    const key = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}`;
    if (key !== lastDateKey) {
      lastDateKey = key;
      dateEl.textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日 ${lunarText(now)}`;
      weekEl.textContent = '星期' + WEEK[now.getDay()];
    }
  }

  // 对齐到整秒，避免漂移
  let timer = 0;
  function tick() {
    paint(new Date());
    const now = Date.now();
    timer = setTimeout(tick, 1000 - (now % 1000) + 8);
  }

  // ---------- 按钮 ----------
  const btnHour = $('btnHour'), btnSec = $('btnSec'), btnTheme = $('btnTheme'), btnFull = $('btnFull');

  function syncButtons() {
    btnHour.textContent = prefs.hour12 ? '12 时' : '24 时';
    btnSec.classList.toggle('on', prefs.seconds);
    btnSec.textContent = prefs.seconds ? '秒' : '无秒';
  }

  btnHour.onclick = () => { prefs.hour12 = !prefs.hour12; savePrefs(); syncButtons(); paint(new Date()); };
  btnSec.onclick = () => { prefs.seconds = !prefs.seconds; savePrefs(); syncButtons(); paint(new Date()); };

  // 主题：默认跟随系统（与主站一致），手动切换后记住
  const sysDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
  const effective = () => document.documentElement.dataset.theme || (sysDark() ? 'dark' : 'light');
  const applyTheme = t => {
    if (t) document.documentElement.dataset.theme = t;
    else document.documentElement.removeAttribute('data-theme');
    const cur = effective();
    btnTheme.textContent = cur === 'dark' ? '亮色' : '暗色';
    document.querySelector('meta[name="theme-color"]')
      .setAttribute('content', cur === 'dark' ? '#0d1017' : '#f6f7fa');
  };
  btnTheme.onclick = () => {
    const next = effective() === 'dark' ? 'light' : 'dark';
    try { localStorage.setItem('clock-theme', next); } catch (e) { }
    applyTheme(next);
  };

  let th = null;
  try { th = localStorage.getItem('clock-theme'); } catch (e) { }
  applyTheme(th);   // 没存过则留空 → 跟随系统
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme(null));

  btnFull.onclick = toggleFullscreen;
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen || (() => { })).call(document.documentElement).catch(() => { });
    } else {
      (document.exitFullscreen || document.webkitExitFullscreen || (() => { })).call(document).catch(() => { });
    }
  }
  document.addEventListener('fullscreenchange', () => {
    document.body.classList.toggle('fullscreen', !!document.fullscreenElement);
    btnFull.textContent = document.fullscreenElement ? '退出' : '全屏';
  });

  document.addEventListener('keydown', e => {
    if (calMask) return;   // 日历打开时屏蔽全局快捷键
    if (e.key === 'f' || e.key === 'F') toggleFullscreen();
    else if (e.key === 's' || e.key === 'S') btnSec.onclick();
    else if (e.key === 'h' || e.key === 'H') btnHour.onclick();
    else if (e.key === 't' || e.key === 'T') btnTheme.onclick();
  });



  // ---------- 24 节气（天文算法：太阳视黄经）----------
  const RAD = Math.PI / 180;
  const TERMS = ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨', '立夏', '小满', '芒种', '夏至',
    '小暑', '大暑', '立秋', '处暑', '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];
  const sTermInfo = [0, 21208, 42467, 63836, 85337, 107014, 128867, 150921, 173149, 195551, 218072, 240693,
    263343, 285989, 308563, 331033, 353350, 375494, 397447, 419210, 440795, 462224, 483532, 504758];

  function sunLon(jd) {
    const T = (jd - 2451545.0) / 36525;
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const M = 357.52911 + 35999.05029 * T - 0.0001537 * T * T;
    const C = (1.914602 - 0.004817 * T - 0.000014 * T * T) * Math.sin(M * RAD)
      + (0.019993 - 0.000101 * T) * Math.sin(2 * M * RAD)
      + 0.000289 * Math.sin(3 * M * RAD);
    const omega = 125.04 - 1934.136 * T;
    const lam = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * RAD);
    return ((lam % 360) + 360) % 360;
  }

  // 某年某节气对应的北京时间日期
  function solarTermDate(y, n) {
    const target = (285 + 15 * n) % 360;
    const approx = new Date(Date.UTC(1900, 0, 6, 2, 5) + 31556925974.7 * (y - 1900) + sTermInfo[n] * 60000);
    const mid = approx.getTime() / 86400000 + 2440587.5;
    let lo = mid - 4, hi = mid + 4;
    const diff = jd => {
      let d = sunLon(jd) - target;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      return d;
    };
    for (let i = 0; i < 50; i++) {
      const m = (lo + hi) / 2;
      if (diff(lo) * diff(m) <= 0) hi = m; else lo = m;
    }
    const d = new Date(((lo + hi) / 2 - 2440587.5) * 86400000 + 8 * 3600000);
    return { m: d.getUTCMonth() + 1, d: d.getUTCDate() };
  }

  // 缓存：年份 → { 'M-D': 节气名 }
  const termCache = new Map();
  function termMapOf(y) {
    if (termCache.has(y)) return termCache.get(y);
    const map = {};
    for (let n = 0; n < 24; n++) {
      const t = solarTermDate(y, n);
      map[`${t.m}-${t.d}`] = TERMS[n];
    }
    termCache.set(y, map);
    return map;
  }

  // ---------- 节日 ----------
  // 公历固定节日
  const SOLAR_FEST = {
    '1-1': '元旦', '2-14': '情人节', '3-8': '妇女节', '3-12': '植树节', '4-1': '愚人节',
    '5-1': '劳动节', '5-4': '青年节', '5-12': '护士节', '6-1': '儿童节', '7-1': '建党节',
    '8-1': '建军节', '9-10': '教师节', '10-1': '国庆节', '10-31': '万圣夜',
    '11-11': '双十一', '12-4': '宪法日', '12-24': '平安夜', '12-25': '圣诞节',
  };
  // 农历固定节日
  const LUNAR_FEST = {
    '1-1': '春节', '1-15': '元宵', '2-2': '龙抬头', '5-5': '端午', '7-7': '七夕',
    '7-15': '中元', '8-15': '中秋', '9-9': '重阳', '12-8': '腊八', '12-23': '小年',
  };
  // 法定节假日（标记「休」）
  const isStatutory = (m, d, l, termName) => {
    if (m === 1 && d === 1) return true;                       // 元旦
    if (m === 10 && d <= 3) return true;                       // 国庆
    if (m === 5 && d === 1) return true;                       // 劳动节
    if (termName === '清明') return true;
    if (!l) return false;
    if (l.lMonth === 1 && l.lDay >= 1 && l.lDay <= 3) return true;   // 春节
    if (l.lMonth === 5 && l.lDay === 5) return true;                 // 端午
    if (l.lMonth === 8 && l.lDay === 15) return true;                // 中秋
    return false;
  };

  // 单日信息：标签 + 类型 + 是否休假
  function dayInfo(date) {
    const y = date.getFullYear(), m = date.getMonth() + 1, d = date.getDate();
    const l = solar2lunar(y, m, d);
    const terms = termMapOf(y);
    const termName = terms[`${m}-${d}`] || '';
    const lKey = `${l.lMonth}-${l.lDay}`;

    // 除夕：次日为正月初一
    const next = new Date(y, m - 1, d + 1);
    const nl = solar2lunar(next.getFullYear(), next.getMonth() + 1, next.getDate());
    const isChuxi = !l.isLeap && nl.lMonth === 1 && nl.lDay === 1;

    let label = '', type = '';
    if (isChuxi) { label = '除夕'; type = 'fest'; }
    else if (!l.isLeap && LUNAR_FEST[lKey]) { label = LUNAR_FEST[lKey]; type = 'fest'; }
    else if (SOLAR_FEST[`${m}-${d}`]) { label = SOLAR_FEST[`${m}-${d}`]; type = 'fest'; }
    else if (termName) { label = termName; type = 'term'; }
    else label = l.lDay === 1 ? `${M_NAMES[l.lMonth - 1]}月` : D_NAMES[l.lDay - 1];

    const off = isStatutory(m, d, l, termName);
    return { label, type, off, lunar: l };
  }

  // ---------- 日历弹窗 ----------
  const p2 = n => String(n).padStart(2, '0');
  const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const lunarDayShort = d => {
    const l = solar2lunar(d.getFullYear(), d.getMonth() + 1, d.getDate());
    return l.lDay === 1 ? `${M_NAMES[l.lMonth - 1]}月${l.isLeap ? '' : ''}` : D_NAMES[l.lDay - 1];
  };
  const fullDateText = d => {
    const l = solar2lunar(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const lunar = `${l.isLeap ? '闰' : ''}${M_NAMES[l.lMonth - 1]}月${D_NAMES[l.lDay - 1]}`;
    return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · 星期${WEEK[d.getDay()]} · 农历${lunar}`;
  };

  // 绘制的箭头图标（替代 « ‹ › » 文本）
  const iconArrow = (dir, double) => {
    const w = double ? 16 : 14;
    const p = dir === 'left'
      ? (double ? 'M13 6l-6 6 6 6M19 6l-6 6 6 6' : 'M15 6l-6 6 6 6')
      : (double ? 'M11 6l6 6-6 6M5 6l6 6-6 6' : 'M9 6l6 6-6 6');
    return `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor"
      stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
  };

  let calMask = null, calPop = null;
  let calView = null, calSel = null;

  function openCalendar() {
    if (calMask) { closeCalendar(); return; }
    const now = new Date();
    calView = { y: now.getFullYear(), m: now.getMonth() };
    calSel = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    calMask = document.createElement('div');
    calMask.className = 'cal-mask';
    calPop = document.createElement('div');
    calPop.className = 'cal-pop';
    calPop.innerHTML = `
      <div class="cal-head">
        <button type="button" data-nav="-12" title="上一年" aria-label="上一年">${iconArrow('left', true)}</button>
        <button type="button" data-nav="-1" title="上一月" aria-label="上一月">${iconArrow('left', false)}</button>
        <span class="cal-title"></span>
        <button type="button" data-nav="1" title="下一月" aria-label="下一月">${iconArrow('right', false)}</button>
        <button type="button" data-nav="12" title="下一年" aria-label="下一年">${iconArrow('right', true)}</button>
        <button type="button" class="cal-today-btn" data-today>今天</button>
      </div>
      <div class="cal-week">${['日', '一', '二', '三', '四', '五', '六'].map(w => `<span>${w}</span>`).join('')}</div>
      <div class="cal-days"></div>
      <div class="cal-foot"></div>`;
    calMask.appendChild(calPop);
    document.body.appendChild(calMask);

    calMask.addEventListener('click', onCalClick);
    document.addEventListener('keydown', onCalKey, true);
    renderCalendar();
  }

  function closeCalendar() {
    if (!calMask) return;
    calMask.remove();
    calMask = null; calPop = null;
    document.removeEventListener('keydown', onCalKey, true);
  }

  function renderCalendar() {
    const { y, m } = calView;
    calPop.querySelector('.cal-title').textContent = `${y} 年 ${m + 1} 月`;

    const first = new Date(y, m, 1);
    const startWeek = first.getDay();
    const daysInMonth = new Date(y, m + 1, 0).getDate();
    const prevDays = new Date(y, m, 0).getDate();
    const today = new Date();

    let html = '';
    const totalCells = 42;
    for (let i = 0; i < totalCells; i++) {
      const offset = i - startWeek;
      let d, out = false;
      if (offset < 0) { d = new Date(y, m - 1, prevDays + offset + 1); out = true; }
      else if (offset >= daysInMonth) { d = new Date(y, m + 1, offset - daysInMonth + 1); out = true; }
      else d = new Date(y, m, offset + 1);

      const cls = ['cal-day'];
      if (out) cls.push('out');
      if (sameDay(d, today)) cls.push('today');
      if (sameDay(d, calSel)) cls.push('sel');
      if (d.getDay() === 0 || d.getDay() === 6) cls.push('weekend');
      const info = dayInfo(d);
      if (info.type === 'fest') cls.push('fest');
      if (info.type === 'term') cls.push('term');
      if (info.off) cls.push('off');
      html += `<button type="button" class="${cls.join(' ')}" data-date="${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}" data-out="${out ? 1 : 0}" title="${info.label}">
        ${info.off ? '<i class="off-badge">休</i>' : ''}
        <span class="d">${d.getDate()}</span><span class="l">${info.label}</span>
      </button>`;
    }
    calPop.querySelector('.cal-days').innerHTML = html;
    calPop.querySelector('.cal-foot').textContent = fullDateText(calSel);
  }

  function onCalClick(e) {
    if (e.target === calMask) { closeCalendar(); return; }
    const nav = e.target.closest('[data-nav]');
    if (nav) {
      calView.m += Number(nav.dataset.nav);
      while (calView.m > 11) { calView.m -= 12; calView.y++; }
      while (calView.m < 0) { calView.m += 12; calView.y--; }
      renderCalendar();
      return;
    }
    if (e.target.closest('[data-today]')) {
      const t = new Date();
      calView = { y: t.getFullYear(), m: t.getMonth() };
      calSel = new Date(t.getFullYear(), t.getMonth(), t.getDate());
      renderCalendar();
      return;
    }
    const day = e.target.closest('[data-date]');
    if (day) {
      const [yy, mm, dd] = day.dataset.date.split('-').map(Number);
      calSel = new Date(yy, mm - 1, dd);
      if (day.dataset.out === '1') { calView = { y: yy, m: mm - 1 }; }
      renderCalendar();
    }
  }

  function onCalKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); closeCalendar(); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      calView.m += e.key === 'ArrowLeft' ? -1 : 1;
      if (calView.m > 11) { calView.m = 0; calView.y++; }
      if (calView.m < 0) { calView.m = 11; calView.y--; }
      renderCalendar();
    }
  }

  // 点击日期打开日历
  dateEl.tabIndex = 0;
  dateEl.setAttribute('role', 'button');
  dateEl.title = '点击查看完整日历';
  dateEl.addEventListener('click', openCalendar);
  dateEl.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openCalendar(); }
  });

  // 鼠标/触摸活动时显示控制器
  let hideTimer = 0;
  const showControls = () => {
    const c = $('controls');
    c.classList.add('show');
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => c.classList.remove('show'), 3000);
  };
  ['mousemove', 'touchstart', 'keydown'].forEach(ev => document.addEventListener(ev, showControls, { passive: true }));

  syncButtons();
  tick();
})();
