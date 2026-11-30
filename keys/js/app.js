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
      $('btnZip').disabled = false;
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
      const kind = dl.dataset.dl;
      const map = {
        priv: { content: last.privPem, name: 'id_private.pem', type: 'text/plain' },
        pub: { content: last.pubPem, name: 'id_public.pem', type: 'text/plain' },
        ssh: { content: last.ssh + '\n', name: 'id_public.openssh.pub', type: 'text/plain' },
        fp: { content: last.fp + '\n', name: 'fingerprint.txt', type: 'text/plain' },
        jwk: { content: last.jwk, name: 'public.jwk.json', type: 'application/json' },
      }[kind];
      if (map) download(new Blob([map.content], { type: map.type }), map.name);
    }
  });

  // ---------- 下载 / 打包 ----------
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  const crc32 = u8 => {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < u8.length; i++) c = CRC_TABLE[(c ^ u8[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  };
  function buildZip(entries) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    for (const e of entries) {
      const name = enc.encode(e.name);
      const data = e.data;
      const crc = crc32(data), size = data.length;
      const lh = new Uint8Array(30 + name.length);
      const v = new DataView(lh.buffer);
      v.setUint32(0, 0x04034B50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true);
      v.setUint16(8, 0, true); v.setUint16(10, 0, true); v.setUint16(12, 0x0021, true);
      v.setUint32(14, crc, true); v.setUint32(18, size, true); v.setUint32(22, size, true);
      v.setUint16(26, name.length, true); v.setUint16(28, 0, true);
      lh.set(name, 30);
      parts.push(lh, data);
      const cd = new Uint8Array(46 + name.length);
      const w = new DataView(cd.buffer);
      w.setUint32(0, 0x02014B50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true);
      w.setUint16(8, 0x0800, true); w.setUint16(10, 0, true); w.setUint16(12, 0, true); w.setUint16(14, 0x0021, true);
      w.setUint32(16, crc, true); w.setUint32(20, size, true); w.setUint32(24, size, true);
      w.setUint16(28, name.length, true); w.setUint32(42, offset, true);
      cd.set(name, 46);
      central.push(cd);
      offset += lh.length + size;
    }
    const cdSize = central.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    const d = new DataView(eocd.buffer);
    d.setUint32(0, 0x06054B50, true);
    d.setUint16(8, entries.length, true); d.setUint16(10, entries.length, true);
    d.setUint32(12, cdSize, true); d.setUint32(16, offset, true);
    return new Blob([...parts, ...central, eocd], { type: 'application/zip' });
  }

  $('btnZip').onclick = () => {
    if (!last) return;
    const enc = new TextEncoder();
    const zip = buildZip([
      { name: 'id_private.pem', data: enc.encode(last.privPem) },
      { name: 'id_public.pem', data: enc.encode(last.pubPem) },
      { name: 'id_public.openssh.pub', data: enc.encode(last.ssh + '\n') },
      { name: 'fingerprint.txt', data: enc.encode(last.fp + '\n') },
      { name: 'public.jwk.json', data: enc.encode(last.jwk) },
    ]);
    download(zip, 'keys-' + algo + '.zip');
  };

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
