// 密钥生成器：WebCrypto 本地生成 RSA / ECDSA / Ed25519，导出 PEM + OpenSSH
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const msgEl = $('msg');
  const result = $('result');
  let algo = 'rsa2048';
  let last = null;   // { privPem, pubPem, ssh, fp, jwk }

  const b64 = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const b64urlToBytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), c => c.charCodeAt(0));
  const pem = (bytes, label) => {
    const s = b64(bytes).replace(/(.{64})/g, '$1\n').trimEnd();
    return `-----BEGIN ${label}-----\n${s}\n-----END ${label}-----`;
  };

  // SSH 二进制编码
  const str = s => {
    const b = new TextEncoder().encode(s);
    const out = new Uint8Array(4 + b.length);
    new DataView(out.buffer).setUint32(0, b.length);
    out.set(b, 4);
    return out;
  };
  const mpint = bytes => {
    let i = 0;
    while (i < bytes.length - 1 && bytes[i] === 0) i++;
    let body = bytes.slice(i);
    if (body[0] & 0x80) {
      const nb = new Uint8Array(body.length + 1);
      nb.set(body, 1);
      body = nb;
    }
    const out = new Uint8Array(4 + body.length);
    new DataView(out.buffer).setUint32(0, body.length);
    out.set(body, 4);
    return out;
  };
  const concat = arrs => {
    const len = arrs.reduce((n, a) => n + a.length, 0);
    const out = new Uint8Array(len);
    let off = 0;
    for (const a of arrs) { out.set(a, off); off += a.length; }
    return out;
  };

  async function sshPublicKey(algoKey, publicKey) {
    const jwk = await crypto.subtle.exportKey('jwk', publicKey);
    if (algoKey.startsWith('rsa')) {
      return concat([str('ssh-rsa'), mpint(b64urlToBytes(jwk.e)), mpint(b64urlToBytes(jwk.n))]);
    }
    if (algoKey.startsWith('p')) {
      const curveName = { p256: 'nistp256', p384: 'nistp384', p521: 'nistp521' }[algoKey];
      const x = b64urlToBytes(jwk.x), y = b64urlToBytes(jwk.y);
      const q = new Uint8Array(1 + x.length + y.length);
      q[0] = 4; q.set(x, 1); q.set(y, 1 + x.length);
      return concat([str('ecdsa-sha2-' + curveName), str(curveName), str(q)]);
    }
    // ed25519
    return concat([str('ssh-ed25519'), str(b64urlToBytes(jwk.x))]);
  }

  async function sha256Fp(blob) {
    const d = await crypto.subtle.digest('SHA-256', blob);
    return 'SHA256:' + b64(d).replace(/=+$/, '');
  }

  function genConfig(k) {
    switch (k) {
      case 'rsa2048': return { params: { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, usages: ['sign', 'verify'], label: 'RSA 2048' };
      case 'rsa4096': return { params: { name: 'RSASSA-PKCS1-v1_5', modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, usages: ['sign', 'verify'], label: 'RSA 4096' };
      case 'p256': return { params: { name: 'ECDSA', namedCurve: 'P-256' }, usages: ['sign', 'verify'], label: 'ECDSA P-256' };
      case 'p384': return { params: { name: 'ECDSA', namedCurve: 'P-384' }, usages: ['sign', 'verify'], label: 'ECDSA P-384' };
      case 'p521': return { params: { name: 'ECDSA', namedCurve: 'P-521' }, usages: ['sign', 'verify'], label: 'ECDSA P-521' };
      case 'ed25519': return { params: { name: 'Ed25519' }, usages: ['sign', 'verify'], label: 'Ed25519' };
    }
  }

  async function generate() {
    const cfg = genConfig(algo);
    msgEl.className = 'msg';
    msgEl.textContent = `正在生成 ${cfg.label} …（RSA 4096 可能需要几秒）`;
    $('btnGen').disabled = true;
    try {
      const pair = await crypto.subtle.generateKey(cfg.params, true, cfg.usages);
      const [privBuf, pubBuf] = await Promise.all([
        crypto.subtle.exportKey('pkcs8', pair.privateKey),
        crypto.subtle.exportKey('spki', pair.publicKey),
      ]);
      const sshBlob = await sshPublicKey(algo, pair.publicKey);
      const fp = await sha256Fp(sshBlob);
      const jwk = await crypto.subtle.exportKey('jwk', pair.publicKey);
      delete jwk.key_ops; delete jwk.ext;

      last = {
        privPem: pem(privBuf, 'PRIVATE KEY'),
        pubPem: pem(pubBuf, 'PUBLIC KEY'),
        ssh: `${algo.startsWith('rsa') ? 'ssh-rsa' : algo.startsWith('p') ? 'ecdsa-sha2-nistp' + algo.slice(1) : 'ssh-ed25519'} ${b64(sshBlob)}`,
        fp,
        jwk: JSON.stringify(jwk, null, 2),
      };
      $('outSsh').textContent = last.ssh;
      $('outFp').textContent = last.fp;
      $('outPub').textContent = last.pubPem;
      $('outPriv').textContent = last.privPem;
      $('outJwk').textContent = last.jwk;
      result.hidden = false;
      msgEl.textContent = `已生成 ${cfg.label} 密钥对，请立即保存私钥。`;
      result.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) {
      msgEl.className = 'msg';
      msgEl.textContent = '生成失败：' + (e.message || e) + (algo === 'ed25519' ? '（当前浏览器可能不支持 Ed25519）' : '');
    } finally {
      $('btnGen').disabled = false;
    }
  }

  // 算法切换
  $('algos').addEventListener('click', e => {
    const b = e.target.closest('button[data-algo]');
    if (!b) return;
    algo = b.dataset.algo;
    [...$('algos').children].forEach(x => x.classList.toggle('on', x === b));
  });

  $('btnGen').onclick = generate;

  // 复制 / 下载
  result.addEventListener('click', async e => {
    const copy = e.target.closest('[data-copy]');
    const dl = e.target.closest('[data-dl]');
    if (!last) return;
    if (copy) {
      const map = { ssh: last.ssh, fp: last.fp, pub: last.pubPem, priv: last.privPem, jwk: last.jwk };
      try {
        await navigator.clipboard.writeText(map[copy.dataset.copy]);
        copy.textContent = '已复制';
      } catch (err) { copy.textContent = '复制失败'; }
      setTimeout(() => { copy.textContent = '复制'; }, 1200);
    }
    if (dl) {
      const isPriv = dl.dataset.dl === 'priv';
      const content = isPriv ? last.privPem : last.pubPem;
      const name = isPriv ? 'id_private.pem' : 'id_public.pem';
      const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
      const a = document.createElement('a');
      a.href = url; a.download = name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);
    }
  });

  // 主题
  const themeBtn = $('theme');
  const applyTheme = t => {
    document.documentElement.dataset.theme = t;
    themeBtn.textContent = t === 'dark' ? '亮色' : '暗色';
    try { localStorage.setItem('keys-theme', t); } catch (e) { }
  };
  themeBtn.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  let th = 'light';
  try { th = localStorage.getItem('keys-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) { }
  applyTheme(th);
})();
