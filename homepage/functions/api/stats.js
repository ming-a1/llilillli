// 访问统计接口：/api/stats?key=xxx&days=7
// 环境变量（Pages 密钥）：CF_API_TOKEN / CF_ACCOUNT_ID / CF_ZONE_ID / STATS_KEY
const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

async function gql(env, query) {
  const r = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors).slice(0, 300));
  return j.data.viewer;
}

export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  if (!env.STATS_KEY || u.searchParams.get('key') !== env.STATS_KEY) {
    return json({ ok: false, error: 'forbidden' }, 403);
  }
  const dbg = u.searchParams.get('debug');
  if (dbg) {
    const out = { hasToken: !!env.CF_API_TOKEN, steps: [] };
    const t0 = Date.now();
    const step = async (name, fn) => {
      const t = Date.now();
      try { const v = await fn(); out.steps.push(`${name}: ok ${Date.now() - t}ms ${JSON.stringify(v).slice(0, 80)}`); }
      catch (e) { out.steps.push(`${name}: ERR ${Date.now() - t}ms ${String(e && e.message || e).slice(0, 150)}`); }
    };
    const A = env.CF_ACCOUNT_ID, Z = env.CF_ZONE_ID;
    const to = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - 6 * 86400e3).toISOString().slice(0, 10);
    if (dbg === '1') await step('daily', () => gql(env, `{ viewer { accounts(filter:{accountTag:"${A}"}) { rumPageloadEventsAdaptiveGroups(limit:5, filter:{date_geq:"${from}", date_leq:"${to}"}) { count } } } }`));
    if (dbg === '2') await step('paths', () => gql(env, `{ viewer { zones(filter:{zoneTag:"${Z}"}) { httpRequestsAdaptiveGroups(limit:5, filter:{datetime_geq:"${from}T00:00:00Z"}, orderBy:[count_DESC]) { count dimensions { clientRequestPath } } } } }`));
    if (dbg === '3') await step('full', async () => (await gql(env, `{ viewer { zones(filter:{zoneTag:"${Z}"}) { httpRequestsAdaptiveGroups(limit:1) { count } } } }`)).zones);
    out.total = Date.now() - t0;
    return json(out);
  }
  const days = Math.min(90, Math.max(1, parseInt(u.searchParams.get('days') || '7', 10)));
  const iso = d => d.toISOString().slice(0, 10);
  const from = iso(new Date(Date.now() - (days - 1) * 86400e3));
  const to = iso(new Date());
  const fromTs = new Date(Date.now() - days * 86400e3).toISOString().slice(0, 19) + 'Z';
  const toTs = new Date().toISOString().slice(0, 19) + 'Z';
  const A = env.CF_ACCOUNT_ID, Z = env.CF_ZONE_ID;

  try {
    const dailyD = await gql(env, `{ viewer { accounts(filter:{accountTag:"${A}"}) { rumPageloadEventsAdaptiveGroups(limit:200, filter:{date_geq:"${from}", date_leq:"${to}"}) { count sum { visits } dimensions { date deviceType userAgentBrowser } } } } }`);
    const rows = dailyD.accounts[0].rumPageloadEventsAdaptiveGroups || [];
    const daily = new Map(), devices = new Map(), browsers = new Map();
    for (const r of rows) {
      const d = r.dimensions.date;
      const cur = daily.get(d) || { pv: 0, visits: 0 };
      cur.pv += r.count; cur.visits += r.sum.visits; daily.set(d, cur);
      const dv = r.dimensions.deviceType; if (dv) devices.set(dv, (devices.get(dv) || 0) + r.count);
      const br = r.dimensions.userAgentBrowser; if (br) browsers.set(br, (browsers.get(br) || 0) + r.count);
    }
    const dim = async (field, n = 10) => {
      const d = await gql(env, `{ viewer { zones(filter:{zoneTag:"${Z}"}) { httpRequestsAdaptiveGroups(limit:${n}, filter:{datetime_geq:"${fromTs}", datetime_leq:"${toTs}"}, orderBy:[count_DESC]) { count dimensions { ${field} } } } } }`);
      return (d.zones[0].httpRequestsAdaptiveGroups || []).map(r => [r.dimensions[field], r.count]);
    };
    const [paths, countries, status] = await Promise.all([
      dim('clientRequestPath', 10), dim('clientCountryName', 8), dim('edgeResponseStatus', 8),
    ]);
    const sortMap = m => [...m].map(([k, v]) => [k, v]).sort((a, b) => b[1] - a[1]);

    // 今日 / 昨天（按 UTC+8 折算）：小时维度
    const TZ = Number(env.STATS_TZ_OFFSET || 8);
    const toLocal = isoStr => {
      const t = new Date(isoStr);
      t.setUTCHours(t.getUTCHours() + TZ);
      return t.toISOString();
    };
    const nowLocalIso = toLocal(new Date().toISOString());
    const todayLocal = nowLocalIso.slice(0, 10);
    const nowHour = Number(nowLocalIso.slice(11, 13));
    const shiftDate = (dk, n) => new Date(new Date(dk + 'T00:00:00Z').getTime() - n * 86400e3).toISOString().slice(0, 10);
    const y1 = shiftDate(todayLocal, 1);
    const y2 = shiftDate(todayLocal, 2);

    const hourlyD = await gql(env, `{ viewer { accounts(filter:{accountTag:"${A}"}) { rumPageloadEventsAdaptiveGroups(limit:300, filter:{date_geq:"${iso(new Date(Date.now() - 3 * 86400e3))}", date_leq:"${to}"}) { count sum { visits } dimensions { datetimeHour } } } } }`);
    const hourRows = hourlyD.accounts[0].rumPageloadEventsAdaptiveGroups || [];
    const buckets = new Map();   // 本地日期 -> Map(小时 -> {pv, visits})
    for (const r of hourRows) {
      const l = toLocal(r.dimensions.datetimeHour);
      const dk = l.slice(0, 10), hk = Number(l.slice(11, 13));
      if (!buckets.has(dk)) buckets.set(dk, new Map());
      const day = buckets.get(dk);
      const cur = day.get(hk) || { pv: 0, visits: 0 };
      cur.pv += r.count; cur.visits += r.sum.visits;
      day.set(hk, cur);
    }
    const dayRange = (dk, upto) => {
      const m = buckets.get(dk) || new Map();
      const out = [];
      let pv = 0, visits = 0;
      for (let h = 0; h <= upto; h++) {
        const v = m.get(h) || { pv: 0, visits: 0 };
        out.push({ hour: h, pv: v.pv, visits: v.visits });
        pv += v.pv; visits += v.visits;
      }
      return { hourly: out, pv, visits };
    };
    const todayR = dayRange(todayLocal, nowHour);
    const yestR = dayRange(y1, 23);
    const yestSame = dayRange(y1, nowHour);
    const day2Same = dayRange(y2, nowHour);

    return json({
      today: { pv: todayR.pv, visits: todayR.visits },
      hourly: todayR.hourly,
      prevPv: yestSame.pv,
      yesterday: {
        date: y1,
        pv: yestR.pv,
        visits: yestR.visits,
        hourly: yestR.hourly,
        prevPv: day2Same.pv,
      },
      nowHour, tz: TZ, todayDate: todayLocal,
      ok: true, days, from, to,
      daily: [...daily].sort((a, b) => a[0].localeCompare(b[0])).map(([date, v]) => ({ date, ...v })),
      devices: sortMap(devices), browsers: sortMap(browsers),
      paths, countries, status,
    });
  } catch (e) {
    return json({ ok: false, error: String(e.message || e) }, 502);
  }
}
