// 反馈接口：POST /api/feedback（multipart: text / page / image / website(蜜罐)）
// 转发到 QQ 官方机器人（图片走富媒体直传，不经过第三方图床）
// 同源校验：Origin 的 host 必须等于请求实际到达的 host（换域名无需改代码）
// 如需额外放行其它域名，可配置环境变量 FEEDBACK_EXTRA_ORIGINS（逗号分隔，可选）
function originAllowed(request, env) {
  const from = request.headers.get('Origin') || request.headers.get('Referer') || '';
  if (!from) return false;
  let fromHost, selfHost;
  try {
    fromHost = new URL(from).host.toLowerCase();
    selfHost = new URL(request.url).host.toLowerCase();
  } catch { return false; }
  if (fromHost === selfHost) return true;
  // Cloudflare Pages 生产域名与预览别名互认
  if (fromHost.endsWith('.pages.dev') && selfHost.endsWith('.pages.dev')) return true;
  const extra = String(env.FEEDBACK_EXTRA_ORIGINS || '')
    .split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
  if (extra.includes(fromHost)) return true;
  return false;
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

// ---------- QQ 官方机器人 ----------
async function qqToken(env) {
  const r = await fetch('https://bots.qq.com/app/getAppAccessToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ appId: env.QQ_APPID, clientSecret: env.QQ_SECRET }),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.access_token) throw new Error('QQ token 获取失败: ' + (j.message || JSON.stringify(j).slice(0, 120)));
  return j.access_token;
}

// Uint8Array → base64（分块拼接，避免超长字符串爆栈）
function toBase64(u8) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function sendQQ(env, text, imageBlob) {
  const token = await qqToken(env);
  const auth = { 'Authorization': 'QQBot ' + token, 'Content-Type': 'application/json' };
  const base = 'https://api.sgroup.qq.com';
  const seq = Date.now() % 100000;
  // 优先私聊（C2C），其次群
  const scope = env.QQ_USER_OPENID
    ? `users/${env.QQ_USER_OPENID}`
    : `groups/${env.QQ_GROUP_OPENID}`;

  // 图片：直接 base64 走 QQ 富媒体上传（无需外部图床）
  let media = null;
  if (imageBlob) {
    try {
      const b64 = toBase64(new Uint8Array(await imageBlob.arrayBuffer()));
      const up = await fetch(`${base}/v2/${scope}/files`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ file_type: 1, sld: 0, file_data: b64, srv_send_msg: false }),
      });
      const uj = await up.json().catch(() => ({}));
      if (uj.file_info) media = uj.file_info;
      else console.warn('QQ 图片上传失败：', JSON.stringify(uj).slice(0, 200));
    } catch (e) {
      console.warn('QQ 图片处理失败：', String(e));
    }
  }

  const body = media
    ? { content: text, msg_type: 7, msg_seq: seq, media: { file_info: media } }
    : { content: text, msg_type: 0, msg_seq: seq };
  const res = await fetch(`${base}/v2/${scope}/messages`, {
    method: 'POST',
    headers: auth,
    body: JSON.stringify(body),
  });
  const j = await res.json().catch(() => ({}));
  if (j.code) return { ok: false, error: 'QQ 发送失败：' + (j.message || j.code) };
  return { ok: true };
}

// 简易限速：同一 IP 60 秒内最多 5 次提交（基于边缘 Cache API）
async function rateLimited(request) {
  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const key = new Request('https://rate-limit.internal/' + encodeURIComponent(ip));
  const cache = caches.default;
  const hit = await cache.match(key);
  let n = 0;
  if (hit) n = parseInt(await hit.text(), 10) || 0;
  if (n >= 5) return true;
  await cache.put(key, new Response(String(n + 1), { headers: { 'Cache-Control': 'max-age=60' } }));
  return false;
}

// Turnstile 人机校验
// - TURNSTILE_SECRET：Cloudflare Turnstile 私钥（Pages 环境变量，勿入库），与前端 sitekey 同属一个 widget
// - 未配置时直接放行（跳过验证）；配置后 token 缺失或校验失败一律拒绝
async function verifyTurnstile(request, env, token) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  try {
    const fd = new FormData();
    fd.append('secret', env.TURNSTILE_SECRET);
    fd.append('response', token);
    const ip = request.headers.get('CF-Connecting-IP');
    if (ip) fd.append('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({}));
    return !!j.success;
  } catch (e) {
    return false;
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  // 反馈通道：QQ 官方机器人
  const useQQ = !!(env.QQ_APPID && env.QQ_SECRET && (env.QQ_GROUP_OPENID || env.QQ_USER_OPENID));
  if (!useQQ) return json({ ok: false, error: '反馈服务未配置' }, 503);

  if (!originAllowed(request, env)) return json({ ok: false, error: 'forbidden' }, 403);

  if (await rateLimited(request)) return json({ ok: false, error: '提交太频繁，请稍后再试' }, 429);

  let form;
  try { form = await request.formData(); } catch { return json({ ok: false, error: 'bad form' }, 400); }
  if (String(form.get('website') || '').trim()) return json({ ok: true });   // 蜜罐

  const tsToken = form.get('cf-turnstile-response');
  if (!(await verifyTurnstile(request, env, tsToken))) {
    return json({ ok: false, error: '人机验证未通过，请刷新后重试' }, 403);
  }

  const text = String(form.get('text') || '').trim().slice(0, 1000);
  const email = String(form.get('email') || '').trim().slice(0, 100);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return json({ ok: false, error: '邮箱格式不正确' }, 400);
  }
  const page = String(form.get('page') || '').trim().slice(0, 200);
  const image = form.get('image');
  if (!text && (!image || typeof image !== 'object' || !image.size)) return json({ ok: false, error: '内容为空' }, 400);
  if (image && typeof image === 'object' && image.size > 8 * 1024 * 1024) return json({ ok: false, error: '图片超过 8MB' }, 400);

  const hasImage = !!(image && typeof image === 'object' && image.size > 0);

  const lines = [
    '图片混淆 · 新反馈',
    '内容：' + (text || '（无文字）'),
    '时间：' + new Date().toISOString(),
  ];
  if (email) lines.push('邮箱：' + email);

  try {
    const r = await sendQQ(env, lines.join('\n'), hasImage ? image : null);
    return r.ok ? json({ ok: true }) : json({ ok: false, error: r.error }, 502);
  } catch (e) {
    return json({ ok: false, error: String(e && e.message || e) }, 502);
  }
}

export async function onRequestGet() {
  return json({ ok: false, error: 'method not allowed' }, 405);
}
