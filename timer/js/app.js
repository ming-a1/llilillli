// 毫秒秒表：performance.now() 计时，rAF 刷新，支持分段记次
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const el = { h: $('h'), m: $('m'), s: $('s'), ms: $('ms'), display: $('display') };
  const btn = { start: $('start'), lap: $('lap'), reset: $('reset') };

  let running = false;
  let elapsed = 0;        // 已累计毫秒
  let startedAt = 0;      // 本段开始时间（performance.now）
  let laps = [];          // 分段时间戳（累计值）
  let raf = 0;

  const pad = (n, w = 2) => String(n).padStart(w, '0');

  function fmt(ms) {
    const h = Math.floor(ms / 3600000);
    const m = Math.floor(ms / 60000) % 60;
    const s = Math.floor(ms / 1000) % 60;
    const msPart = Math.floor(ms % 1000);
    return { h, m, s, ms: msPart };
  }

  function paint() {
    const t = fmt(elapsed + (running ? performance.now() - startedAt : 0));
    el.h.textContent = pad(t.h);
    el.m.textContent = pad(t.m);
    el.s.textContent = pad(t.s);
    el.ms.textContent = pad(t.ms, 3);
  }

  function loop() {
    paint();
    if (running) raf = requestAnimationFrame(loop);
  }

  function start() {
    if (running) return;
    running = true;
    startedAt = performance.now();
    btn.start.textContent = '暂停';
    btn.start.classList.add('running');
    btn.reset.disabled = false;
    btn.lap.disabled = false;
    loop();
  }

  function pause() {
    if (!running) return;
    elapsed += performance.now() - startedAt;
    running = false;
    cancelAnimationFrame(raf);
    btn.start.textContent = '继续';
    btn.start.classList.remove('running');
    btn.lap.disabled = true;
    paint();
  }

  function toggle() { running ? pause() : start(); }

  function reset() {
    running = false;
    cancelAnimationFrame(raf);
    elapsed = 0;
    startedAt = 0;
    laps = [];
    btn.start.textContent = '开始';
    btn.start.classList.remove('running');
    btn.reset.disabled = true;
    btn.lap.disabled = true;
    $('laps').innerHTML = '';
    paint();
  }

  function now() { return elapsed + (running ? performance.now() - startedAt : 0); }

  function lap() {
    const t = now();
    if (t <= (laps.length ? laps[laps.length - 1] : 0)) return;
    laps.push(t);
    renderLaps();
  }

  function renderLaps() {
    const list = $('laps');
    const splits = laps.map((t, i) => t - (i ? laps[i - 1] : 0));
    let best = -1, worst = -1;
    if (splits.length > 1) {
      let bv = Infinity, wv = -Infinity;
      splits.forEach((v, i) => { if (v < bv) { bv = v; best = i; } if (v > wv) { wv = v; worst = i; } });
    }
    const f = ms => {
      const t = fmt(ms);
      return `${pad(t.h)}:${pad(t.m)}:${pad(t.s)}.${pad(t.ms, 3)}`;
    };
    list.innerHTML = splits.map((v, i) => {
      const cls = i === best ? 'best' : (i === worst ? 'worst' : '');
      return `<li class="${cls}"><span class="n">#${i + 1}</span><span class="lap">${f(v)}</span><span class="sum">${f(laps[i])}</span></li>`;
    }).reverse().join('');
  }

  btn.start.onclick = toggle;
  btn.lap.onclick = lap;
  btn.reset.onclick = reset;

  document.addEventListener('keydown', e => {
    if (e.repeat) return;
    const k = e.key.toLowerCase();
    if (e.code === 'Space' || k === ' ') { e.preventDefault(); toggle(); }
    else if (k === 'l') { if (running) { e.preventDefault(); lap(); } }
    else if (k === 'r') { e.preventDefault(); reset(); }
  });

  // 主题
  const themeBtn = $('theme');
  const applyTheme = t => {
    document.documentElement.dataset.theme = t;
    themeBtn.textContent = t === 'dark' ? '亮色' : '暗色';
    try { localStorage.setItem('timer-theme', t); } catch (e) { }
  };
  themeBtn.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  let th = 'light';
  try { th = localStorage.getItem('timer-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) { }
  applyTheme(th);

  paint();
})();
