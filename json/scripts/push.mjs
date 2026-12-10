// 通过 GitHub Git Data API 推送（适用于 github.com git 协议被网络拦截的环境）
// 用法：GITHUB_TOKEN=xxx node scripts/push.mjs
// 特性：增量推送——只把与远端不同的文件写入新提交
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const TOKEN = process.env.GITHUB_TOKEN;
const OWNER = process.env.GH_OWNER || 'ming-a1';
const REPO = process.env.GH_REPO || 'image-scramble';
if (!TOKEN) { console.error('缺少 GITHUB_TOKEN 环境变量'); process.exit(1); }
const BASE = `https://api.github.com/repos/${OWNER}/${REPO}`;
const ROOT = fileURLToPath(new URL('..', import.meta.url));

async function api(method, path, payload) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'dsh-push',
    },
    body: payload === undefined ? undefined : JSON.stringify(payload),
  });
  const text = await res.text();
  let data = {};
  try { data = JSON.parse(text); } catch { }
  if (!res.ok) throw new Error(`${method} ${path} -> HTTP ${res.status}: ${text.slice(0, 200)}`);
  return data;
}

// 本地文件清单（排除 .git / node_modules）
function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === '.git' || name === 'node_modules' || name === '.wrangler') continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}
const localFiles = walk(ROOT.trim())
  .map(full => ({ path: relative(ROOT.trim(), full).replaceAll('\\', '/'), full }))
  .sort((a, b) => a.path.localeCompare(b.path));

// git blob sha：sha1("blob <size>\0" + content)
function blobSha(buf) {
  return createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');
}

// 远端当前状态（空仓库时用 README 自动初始化）
let parentSha = null;
let baseTreeSha = null;
let remoteMap = new Map();
try {
  const ref = await api('GET', '/git/ref/heads/main');
  parentSha = ref.object.sha;
  const remoteCommit = await api('GET', `/git/commits/${parentSha}`);
  baseTreeSha = remoteCommit.tree.sha;
  const remoteTree = await api('GET', `/git/trees/${baseTreeSha}?recursive=1`);
  remoteMap = new Map(remoteTree.tree.filter(t => t.type === 'blob').map(t => [t.path, t.sha]));
} catch (e) {
  console.log('远端为空，初始化首次提交…');
  const readme = readFileSync(join(ROOT.trim(), 'README.md'));
  const init = await api('PUT', '/contents/README.md', {
    message: 'init: README', content: readme.toString('base64'), branch: 'main',
  });
  parentSha = init.commit.sha;
  const rc = await api('GET', `/git/commits/${parentSha}`);
  baseTreeSha = rc.tree.sha;
  remoteMap = new Map([['README.md', init.content.sha]]);
}

// 计算有变化的文件
const entries = [];
let changed = 0, added = 0;
for (const f of localFiles) {
  const buf = readFileSync(f.full);
  const sha = blobSha(buf);
  if (remoteMap.get(f.path) === sha) continue;
  const blob = await api('POST', '/git/blobs', {
    content: buf.toString('base64'), encoding: 'base64',
  });
  entries.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  remoteMap.has(f.path) ? changed++ : added++;
}

// 删除远端已不存在的文件
const deleted = [...remoteMap.keys()].filter(p => !localFiles.some(f => f.path === p));

if (!entries.length && !deleted.length) {
  console.log('✓ 已是最新，无需推送');
  process.exit(0);
}

// 远端已删除的文件：tree 中用 sha=null 标记删除
const removals = deleted.map(path => ({ path, mode: '100644', type: 'blob', sha: null }));
const tree = await api('POST', '/git/trees', { base_tree: baseTreeSha, tree: [...entries, ...removals] });
const commit = await api('POST', '/git/commits', {
  message: `update: ${new Date().toISOString()}\n\n改动 ${changed} 个、新增 ${added} 个${deleted.length ? `、删除 ${deleted.length} 个` : ''}`,
  tree: tree.sha,
  parents: [parentSha],
});
await api('PATCH', '/git/refs/heads/main', { sha: commit.sha, force: true });
console.log(`✓ 推送完成 commit=${commit.sha}（改动 ${changed}、新增 ${added}、删除 ${deleted.length}）`);
