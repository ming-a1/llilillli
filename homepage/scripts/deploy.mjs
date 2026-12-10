// 部署主页：node scripts/deploy.mjs 再 wrangler pages deploy /tmp/home-deploy
import { readFileSync, writeFileSync, rmSync, mkdirSync, readdirSync, statSync, cpSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = '/tmp/home-deploy';
const d = new Date(Date.now() + 8 * 3600e3);
const p = n => String(n).padStart(2, '0');
const VER = `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}.${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;

const SKIP = new Set(['node_modules', '.git', '.wrangler', 'scripts', 'README.md', '.gitignore']);
function copy(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const src = join(dir, name), dst = join(out, name);
    if (statSync(src).isDirectory()) { mkdirSync(dst, { recursive: true }); copy(src, dst); }
    else if (/\.(html|css|js)$/.test(name)) {
      let c = readFileSync(src, 'utf8');
      c = c.replace(/(href|src)="([^"?]+\.(?:css|js))"/g, `$1="$2?v=${VER}"`);
      writeFileSync(dst, c);
    } else writeFileSync(dst, readFileSync(src));
  }
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
copy(ROOT.trim(), OUT);
console.log(`已准备 ${OUT}，版本 ${VER}`);
