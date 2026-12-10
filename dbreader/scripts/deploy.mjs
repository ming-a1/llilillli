// 部署 DB Reader：node scripts/deploy.mjs 然后 wrangler pages deploy /tmp/db-deploy
import { readFileSync, writeFileSync, rmSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = fileURLToPath(new URL('..', import.meta.url)).trim();
const OUT = '/tmp/db-deploy';
const d = new Date(Date.now() + 8 * 3600e3);
const p = n => String(n).padStart(2, '0');
const VER = `${d.getUTCFullYear()}.${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}.${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
const SKIP = new Set(['node_modules', '.git', '.wrangler', 'scripts', 'README.md', '.gitignore']);
function copy(dir, out) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const s = join(dir, name), t = join(out, name);
    if (statSync(s).isDirectory()) { mkdirSync(t, { recursive: true }); copy(s, t); }
    else if (/\.(html|css|js)$/.test(name)) {
      let c = readFileSync(s, 'utf8');
      if (name.endsWith('.html')) c = c.replace(/(href|src)="([^"?]+\.(?:css|js))"/g, `$1="$2?v=${VER}"`);
      writeFileSync(t, c);
    } else writeFileSync(t, readFileSync(s));
  }
}
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
copy(ROOT, OUT);
console.log(`已准备 ${OUT}，版本 ${VER}`);
