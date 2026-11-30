const $ = id => document.getElementById(id);
const fmt = n => (n >= 10000 ? (n / 10000).toFixed(1) + 'w' : n.toLocaleString());
let KEY = localStorage.getItem('stats-key') || '';
// 支持 ?key=xxx 直达（用后从地址栏抹掉，避免留在历史/Referer）
const urlKey = new URLSearchParams(location.search).get('key');
if (urlKey) {
  KEY = urlKey;
  try { history.replaceState(null, '', location.pathname); } catch (e) { }
}

async function load(key, range) {
  $('gate-msg').textContent = '加载中…';
  const q = (range === 'today' || range === 'yesterday') ? `day=${range}` : `days=${range}`;
  const r = await fetch(`/api/stats?key=${encodeURIComponent(key)}&${q}`);
  const j = await r.json().catch(() => ({ ok: false, error: '响应异常' }));
  if (!j.ok) {
    $('gate-msg').textContent = j.error === 'forbidden' ? '密钥不正确' : ('出错：' + (j.error || '未知'));
    return false;
  }
  localStorage.setItem('stats-key', key);
  render(j, range);
  return true;
}

function bars(el, rows, opts = {}) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  el.innerHTML = rows.map(([name, n]) => `
    <div class="barrow">
      <span class="name" title="${String(name)}">${String(name)}</span>
      <span class="barroe"><i style="width:${(n / max * 100).toFixed(1)}%;${opts.color ? 'background:' + opts.color : ''}"></i></span>
      <span class="n">${fmt(n)}</span>
    </div>`).join('');
}

// 每日访问图：SVG 绘制（竖柱，蓝=PV / 紫=访客），不依赖 flex 布局
function svgChart(data) {
  const max = Math.max(1, ...data.map(x => x.pv));
  const n = data.length;
  const colW = 46, gap = 16, h = 120, labelH = 18, barW = 14;
  const W = n * colW + (n - 1) * gap;
  const parts = data.map((x, i) => {
    const x0 = i * (colW + gap);
    const hp = Math.max(2, (x.pv / max) * h);
    const hv = Math.max(2, (x.visits / max) * h);
    return `<g><title>${x.date}：PV ${x.pv} · 访客 ${x.visits}</title>
      <rect x="${x0}" y="${h - hp}" width="${barW}" height="${hp}" fill="#2563eb"></rect>
      <rect x="${x0 + barW + 4}" y="${h - hv}" width="${barW}" height="${hv}" fill="#7c3aed"></rect>
      <text x="${x0 + colW / 2}" y="${h + 13}" text-anchor="middle" font-size="10" fill="#9ca3af">${x.date.slice(5)}</text>
    </g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${h + labelH}" width="100%" height="auto" role="img" aria-label="每日访问量">${parts}</svg>`;
}

// 今日小时图
function hourlyChart(rows, nowHour) {
  const max = Math.max(1, ...rows.map(x => x.pv));
  const n = rows.length || 1;
  const colW = 26, gap = 2, h = 80, labelH = 14, barW = 22;
  const W = n * (colW + gap);
  const parts = rows.map((x, i) => {
    const x0 = i * (colW + gap);
    const hp = Math.max(1, (x.pv / max) * h);
    const lbl = (i % 3 === 0 || i === n - 1) ? `<text x="${x0 + barW / 2}" y="${h + 11}" text-anchor="middle" font-size="9" fill="#9ca3af">${x.hour}</text>` : '';
    return `<g><title>${x.hour}:00 — PV ${x.pv} · 访客 ${x.visits}</title>
      <rect x="${x0}" y="${h - hp}" width="${barW}" height="${hp}" fill="#2563eb"></rect>${lbl}</g>`;
  }).join('');
  return `<svg viewBox="0 0 ${W} ${h + labelH}" width="100%" height="auto" role="img" aria-label="今日每小时访问">${parts}</svg>`;
}

function render(d, range) {
  $('gate').hidden = true;
  $('dash').hidden = false;
  const focus = range === 'today' ? 'today' : (range === 'yesterday' ? 'yesterday' : null);
  const focusData = focus === 'today'
    ? { pv: d.today.pv, visits: d.today.visits, hourly: d.hourly, prev: d.prevPv, label: '今日' }
    : focus === 'yesterday'
      ? { pv: d.yesterday.pv, visits: d.yesterday.visits, hourly: d.yesterday.hourly, prev: d.yesterday.prevPv, label: '昨日' }
      : null;
  const pv = d.daily.reduce((s, x) => s + x.pv, 0);
  const visits = d.daily.reduce((s, x) => s + x.visits, 0);
  $('cards').innerHTML = `
    <div class="stat"><div class="v">${fmt(pv)}</div><div class="k">页面浏览</div></div>
    <div class="stat"><div class="v">${fmt(visits)}</div><div class="k">独立访客</div></div>
    <div class="stat"><div class="v">${d.days} 天</div><div class="k">${d.from} ~ ${d.to}</div></div>`;

  // 概览：今日 / 昨日 / 区间
  const f = focusData;
  const t = f ? { pv: f.pv, visits: f.visits } : { pv: d.today.pv, visits: d.today.visits };
  const prev = f ? f.prev : d.prevPv;
  const label = f ? f.label : '今日';
  const delta = prev > 0 ? Math.round((t.pv - prev) / prev * 100) : null;
  const deltaTxt = delta === null ? '—' : (delta >= 0 ? '+' : '') + delta + '%';
  const deltaCls = delta === null ? '' : (delta >= 0 ? 'up' : 'down');
  $('today').innerHTML = `
    <div class="stat"><div class="v">${fmt(t.pv)}</div><div class="k">${label}浏览</div></div>
    <div class="stat"><div class="v">${fmt(t.visits)}</div><div class="k">${label}访客</div></div>
    <div class="stat"><div class="v ${deltaCls}">${deltaTxt}</div><div class="k">较前一日同时段</div></div>`;
  $('hourly').innerHTML = hourlyChart(f ? f.hourly : d.hourly, f && focus === 'yesterday' ? 23 : d.nowHour);
  $('hourly-title').textContent = f ? `${label}每小时` : '今日每小时';

  // 区间模式下才显示每日趋势
  $('daily-card').hidden = !!f;
  if (!f) $('daily').innerHTML = svgChart(d.daily);
  bars($('devices'), d.devices);
  bars($('browsers'), d.browsers.slice(0, 6));
  bars($('paths'), d.paths);
  bars($('countries'), d.countries);
  bars($('status'), d.status, { color: 'var(--amber)' });
}

$('go').onclick = async () => {
  const key = $('key').value.trim();
  if (!key) return;
  if (await load(key, $('days').value)) $('gate-msg').textContent = '';
};
$('key').addEventListener('keydown', e => { if (e.key === 'Enter') $('go').click(); });
$('days').onchange = () => { if (KEY) load(KEY, $('days').value); };

if (KEY) load(KEY, 7).then(ok => { if (!ok) localStorage.removeItem('stats-key'); });
