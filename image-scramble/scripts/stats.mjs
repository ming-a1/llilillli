// 访问统计报告：Cloudflare Web Analytics (RUM) + Zone HTTP 流量
// 用法：CLOUDFLARE_TOKEN=xxx CLOUDFLARE_ACCOUNT_ID=xxx CLOUDFLARE_ZONE_ID=xxx node scripts/stats.mjs [天数]
const TOKEN = process.env.CLOUDFLARE_TOKEN || process.env.CLOUDFLARE_API_TOKEN;
const ACCOUNT = process.env.CLOUDFLARE_ACCOUNT_ID;
const ZONE = process.env.CLOUDFLARE_ZONE_ID;
const DAYS = Number(process.argv[2] || 7);

if (!TOKEN || !ACCOUNT || !ZONE) {
  console.error('需要环境变量：CLOUDFLARE_TOKEN / CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_ZONE_ID');
  process.exit(1);
}

const API = 'https://api.cloudflare.com/client/v4/graphql';
const iso = d => d.toISOString().slice(0, 10);
const today = new Date();
const from = iso(new Date(today.getTime() - (DAYS - 1) * 86400e3));
const to = iso(today);
const fromTs = new Date(Date.now() - DAYS * 86400e3).toISOString().slice(0, 19) + 'Z';
const toTs = new Date().toISOString().slice(0, 19) + 'Z';

async function gql(query) {
  const r = await fetch(API, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 200));
  return j.data.viewer;
}

const rum = async (extra) => {
  const d = await gql(`{ viewer { accounts(filter:{accountTag:"${ACCOUNT}"}) { rumPageloadEventsAdaptiveGroups(${extra}) { count sum { visits } dimensions { date requestPath deviceType userAgentBrowser } } } } }`);
  return d.accounts[0].rumPageloadEventsAdaptiveGroups || [];
};
const httpDim = async (dim, extra, n = 8) => {
  const d = await gql(`{ viewer { zones(filter:{zoneTag:"${ZONE}"}) { httpRequestsAdaptiveGroups(${extra}, limit:${n}, orderBy:[count_DESC]) { count dimensions { ${dim} } } } } }`);
  return (d.zones[0].httpRequestsAdaptiveGroups || []).map(r => [r.dimensions[dim], r.count]);
};

const dayFilter = `filter:{date_geq:"${from}", date_leq:"${to}"}`;
const tsFilter = `filter:{datetime_geq:"${fromTs}", datetime_leq:"${toTs}"}`;

console.log(`\n=== 访问统计（最近 ${DAYS} 天：${from} ~ ${to}）===\n`);

// 1) 每日 PV / 访客（RUM）
const daily = await rum(`${dayFilter}, limit:100`);
const byDate = new Map();
for (const r of daily) {
  const k = r.dimensions.date;
  const v = byDate.get(k) || { pv: 0, visits: 0 };
  v.pv += r.count; v.visits += r.sum.visits;
  byDate.set(k, v);
}
console.log('日期        PV    访客');
let totalPv = 0, totalVisits = 0;
for (const [d, v] of [...byDate].sort()) {
  console.log(`${d}  ${String(v.pv).padStart(4)}  ${String(v.visits).padStart(5)}`);
  totalPv += v.pv; totalVisits += v.visits;
}
console.log(`合计        ${String(totalPv).padStart(4)}  ${String(totalVisits).padStart(5)}\n`);

// 2) 设备 / 浏览器（RUM）
const devices = new Map(), browsers = new Map();
for (const r of daily) {
  const dv = r.dimensions.deviceType;
  const br = r.dimensions.userAgentBrowser;
  if (dv) devices.set(dv, (devices.get(dv) || 0) + r.count);
  if (br) browsers.set(br, (browsers.get(br) || 0) + r.count);
}
const top = (m, n = 5) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
console.log('设备：', top(devices).map(([k, v]) => `${k} ${v}`).join(' · '));
console.log('浏览器：', top(browsers, 6).map(([k, v]) => `${k} ${v}`).join(' · '), '\n');

// 3) 热门页面（HTTP 层，含所有资源请求）
console.log('热门路径（HTTP）：');
for (const [path, n] of await httpDim('clientRequestPath', tsFilter, 10)) {
  console.log(`  ${String(n).padStart(5)}  ${path}`);
}

// 4) 地区（HTTP 层）
console.log('\n地区：', (await httpDim('clientCountryName', tsFilter, 6)).map(([k, v]) => `${k} ${v}`).join(' · '));

// 5) 状态码分布
console.log('状态码：', (await httpDim('edgeResponseStatus', tsFilter, 6)).map(([k, v]) => `${k}×${v}`).join(' · '), '\n');
