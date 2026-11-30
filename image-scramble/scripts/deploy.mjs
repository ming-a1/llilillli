// 一键部署脚本：自动注入部署时刻版本号（UTC+8），准备 Pages 上传目录
// 用法：node scripts/deploy.mjs   然后 wrangler pages deploy /tmp/pages-deploy
// 目录结构：index.html / css/ / js/ / assets/ / vendor/ / functions/
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, rmSync, cpSync } from 'node:fs';

const ROOT = new URL('..', import.meta.url);       // 项目根目录
const OUT = '/tmp/pages-deploy';

const d = new Date(Date.now() + 8 * 3600e3);       // UTC+8
const p = n => String(n).padStart(2, '0');
const VER = `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}.${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;

// 版本号注入到 js/app.js
let app = readFileSync(new URL('js/app.js', ROOT), 'utf8');
if (!/const VERSION = '[^']*';/.test(app)) throw new Error('js/app.js 中未找到 VERSION 常量');
app = app.replace(/const VERSION = '[^']*';/, `const VERSION = '${VER}';`);

// 给静态资源加版本号查询串：每次部署 URL 变化，彻底避开 SW/CDN 旧缓存
let html = readFileSync(new URL('index.html', ROOT), 'utf8');
html = html
  .replace('href="/css/styles.css"', `href="/css/styles.css?v=${VER}"`)
  .replace('src="/js/app.js"', `src="/js/app.js?v=${VER}"`)
  .replace('src="/js/theme-init.js"', `src="/js/theme-init.js?v=${VER}"`)
  .replace('src="/vendor/qrcode.min.js"', `src="/vendor/qrcode.min.js?v=${VER}"`)
  .replace('href="/css/custom-select.css"', `href="/css/custom-select.css?v=${VER}"`)
  .replace('src="/js/custom-select.js"', `src="/js/custom-select.js?v=${VER}"`);

rmSync(OUT, { recursive: true, force: true });
['js', 'css', 'assets', 'vendor'].forEach(dir => mkdirSync(`${OUT}/${dir}`, { recursive: true }));

writeFileSync(`${OUT}/index.html`, html);
writeFileSync(`${OUT}/js/app.js`, app);
copyFileSync(new URL('js/theme-init.js', ROOT), `${OUT}/js/theme-init.js`);
copyFileSync(new URL('css/styles.css', ROOT), `${OUT}/css/styles.css`);
copyFileSync(new URL('css/custom-select.css', ROOT), `${OUT}/css/custom-select.css`);
copyFileSync(new URL('js/custom-select.js', ROOT), `${OUT}/js/custom-select.js`);
cpSync(new URL('vendor', ROOT), `${OUT}/vendor`, { recursive: true });
cpSync(new URL('assets', ROOT), `${OUT}/assets`, { recursive: true });
copyFileSync(new URL('manifest.json', ROOT), `${OUT}/manifest.json`);
copyFileSync(new URL('_headers', ROOT), `${OUT}/_headers`);
cpSync(new URL('functions', ROOT), `${OUT}/functions`, { recursive: true });

// Service Worker：注入与页面一致的版本号（用于缓存淘汰）
const swSrc = readFileSync(new URL('sw.js', ROOT), 'utf8').replaceAll('__VER__', VER);
writeFileSync(`${OUT}/sw.js`, swSrc);

console.log(`已准备部署目录 ${OUT}，注入版本: ${VER}`);
