// 全语法 Markdown 编辑器：实时预览 / 自动保存 / 导入导出
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const src = $('src');
  const out = $('out');
  const LS_KEY = 'md-editor-doc-v1';
  const LS_THEME = 'md-editor-theme';

  // ---------- 解析器 ----------
  const md = window.markdownit({
    html: true,          // 允许内嵌 HTML
    linkify: true,       // 自动识别链接
    typographer: false,  // 保持原样（中文排版友好）
    breaks: false,       // 按标准 Markdown，单个换行不断行
  })
    .use(window.markdownitFootnote)
    .use(window.markdownitTaskLists, { enabled: true, label: true })
    .use(window.markdownitDeflist);

  // ---------- 目录：[TOC] / [^TOC]（独占一行） ----------
  const TOC_MARKS = new Set(['[TOC]', '[toc]', '[^TOC]', '[^toc]', '[TOC ]']);

  function tocText(inline) {
    if (!inline) return '';
    const kids = inline.children || [];
    const plain = kids.filter(c => c.type === 'text' || c.type === 'code_inline').map(c => c.content).join('');
    return (plain || inline.content || '').trim();
  }

  function buildToc(headings) {
    if (!headings.length) {
      return '<nav class="md-toc"><p class="md-toc-title">目录</p><p class="md-toc-empty">（文内还没有标题）</p></nav>';
    }
    const items = headings.map(h => {
      const lv = Math.min(Math.max(h.level, 1), 6);
      return `<li class="lv${lv}"><a href="#${h.id}">${md.utils.escapeHtml(h.text || '（无标题）')}</a></li>`;
    }).join('');
    return `<nav class="md-toc"><p class="md-toc-title">目录</p><ul>${items}</ul></nav>`;
  }

  // 1) 把独占一行的 [TOC] / [^TOC] 变成块级 token
  md.block.ruler.before('paragraph', 'toc_block', (state, startLine, endLine, silent) => {
    const pos = state.bMarks[startLine] + state.tShift[startLine];
    const max = state.eMarks[startLine];
    if (state.sCount[startLine] - state.blkIndent >= 4) return false;
    if (!TOC_MARKS.has(state.src.slice(pos, max).trim())) return false;
    if (silent) return true;
    const token = state.push('toc', '', 0);
    token.map = [startLine, startLine + 1];
    state.line = startLine + 1;
    return true;
  });

  // 2) 给每个标题一个稳定 id（h-1、h-2…）
  md.core.ruler.after('inline', 'toc_heading_ids', state => {
    let n = 0;
    for (const t of state.tokens) {
      if (t.type === 'heading_open') { n += 1; t.attrSet('id', 'h-' + n); }
    }
  });

  // 3) 汇总标题，填进 toc token
  md.core.ruler.after('toc_heading_ids', 'toc_build', state => {
    const headings = [];
    state.tokens.forEach((t, i) => {
      if (t.type !== 'heading_open') return;
      headings.push({ level: Number(t.tag.slice(1)), id: t.attrGet('id'), text: tocText(state.tokens[i + 1]) });
    });
    if (!state.tokens.some(t => t.type === 'toc')) return;
    const html = buildToc(headings);
    for (const t of state.tokens) if (t.type === 'toc') t.meta = { html };
  });

  md.renderer.rules.toc = (tokens, idx) => (tokens[idx].meta && tokens[idx].meta.html) || '';

  // ---------- 渲染 ----------
  let renderTimer = 0;
  function render() {
    clearTimeout(renderTimer);
    renderTimer = setTimeout(() => {
      out.innerHTML = md.render(src.value);
      updateStats();
      fixTaskInputs();
      buildRail();
      syncActive();
    }, 80);
  }

  // 任务列表：让勾选框可点，并同步回源文本
  function fixTaskInputs() {
    out.querySelectorAll('li.task-list-item input[type=checkbox]').forEach(box => {
      box.addEventListener('change', () => { /* 只读展示，避免误改源文本 */ });
    });
  }

  // ---------- 状态与字数 ----------
  function countChars(text) {
    const cjk = (text.match(/[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
    const words = (text.replace(/[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af]/g, ' ').match(/[A-Za-z0-9_'-]+/g) || []).length;
    return cjk + words;
  }
  function updateStats() {
    const text = src.value;
    const chars = text.length;
    const words = countChars(text);
    const lines = text ? text.split('\n').length : 0;
    $('stats').textContent = `${words} 字 · ${chars} 字符 · ${lines} 行`;
  }

  // ---------- 自动保存 ----------
  let saveTimer = 0;
  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(LS_KEY, JSON.stringify({ text: src.value, at: Date.now() }));
        markSaved(new Date());
      } catch (e) {
        $('saved').textContent = '保存失败（存储已满）';
      }
    }, 400);
  }
  function markSaved(d) {
    const p = n => String(n).padStart(2, '0');
    $('saved').textContent = `已保存 ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  }

  // ---------- 工具栏插入 ----------
  const wrap = (before, after, placeholder) => {
    const start = src.selectionStart, end = src.selectionEnd;
    const sel = src.value.slice(start, end) || placeholder || '';
    const text = before + sel + after;
    src.setRangeText(text, start, end, 'end');
    const caret = start + before.length + sel.length;
    if (!src.value.slice(start, end)) src.setSelectionRange(start + before.length, start + before.length + sel.length);
    else src.setSelectionRange(caret, caret);
    src.focus();
    onInput();
  };
  const linePrefix = prefix => {
    const start = src.selectionStart, end = src.selectionEnd;
    const val = src.value;
    const lineStart = val.lastIndexOf('\n', start - 1) + 1;
    const lineEnd = val.indexOf('\n', end) === -1 ? val.length : val.indexOf('\n', end);
    const block = val.slice(lineStart, lineEnd);
    const lines = block.split('\n').map(l => (l.trim() ? prefix + l : l));
    src.setRangeText(lines.join('\n'), lineStart, lineEnd, 'end');
    src.focus();
    onInput();
  };
  const insertBlock = (text, caretOffset) => {
    const start = src.selectionStart;
    const val = src.value;
    const needNL = start > 0 && val[start - 1] !== '\n';
    const payload = (needNL ? '\n' : '') + text;
    src.setRangeText(payload, start, src.selectionEnd, 'end');
    const pos = start + (needNL ? 1 : 0) + (caretOffset ?? payload.length);
    src.setSelectionRange(pos, pos);
    src.focus();
    onInput();
  };

  const INS = {
    h1: () => linePrefix('# '),
    h2: () => linePrefix('## '),
    h3: () => linePrefix('### '),
    bold: () => wrap('**', '**', '粗体'),
    italic: () => wrap('*', '*', '斜体'),
    strike: () => wrap('~~', '~~', '删除线'),
    code: () => wrap('`', '`', 'code'),
    ul: () => linePrefix('- '),
    ol: () => linePrefix('1. '),
    task: () => linePrefix('- [ ] '),
    quote: () => linePrefix('> '),
    codeblock: () => insertBlock('```js\n// 代码\n```\n'),
    table: () => insertBlock('| 列 1 | 列 2 | 列 3 |\n| --- | :---: | ---: |\n| 内容 | 内容 | 内容 |\n'),
    link: () => wrap('[', '](https://example.com)', '链接文字'),
    image: () => wrap('![', '](https://example.com/img.png)', '图片描述'),
    hr: () => insertBlock('---\n'),
    footnote: () => wrap('[^', ']', '1') + '\n\n[^1]: 脚注内容\n',
    deflist: () => insertBlock('术语\n: 定义内容\n'),
    toc: () => insertBlock('[TOC]\n'),
  };

  $('toolbar').addEventListener('click', e => {
    const btn = e.target.closest('button[data-ins]');
    if (!btn) return;
    const fn = INS[btn.dataset.ins];
    if (fn) fn();
  });

  // ---------- 快捷键 ----------
  src.addEventListener('keydown', e => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); INS.bold(); }
    else if (mod && e.key.toLowerCase() === 'i') { e.preventDefault(); INS.italic(); }
    else if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); INS.link(); }
    else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); exportMd(); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      const start = src.selectionStart;
      src.setRangeText('  ', start, src.selectionEnd, 'end');
      onInput();
    }
  });

  // ---------- 输入 ----------
  function onInput() { render(); persist(); }
  src.addEventListener('input', onInput);

  // ---------- 导入 ----------
  const fileEl = $('file');
  $('btn-import').onclick = () => fileEl.click();
  fileEl.onchange = async () => {
    const f = fileEl.files && fileEl.files[0];
    if (!f) return;
    await loadFile(f);
    fileEl.value = '';
  };
  async function loadFile(f) {
    const text = await f.text();
    if (src.value.trim() && !(await uiConfirm({ title: '导入文件', message: `导入「${f.name}」将覆盖当前内容，继续？`, okText: '导入' }))) return;
    src.value = text;
    onInput();
    $('saved').textContent = `已导入 ${f.name}`;
  }
  // 拖放导入
  let dragDepth = 0;
  window.addEventListener('dragenter', e => { e.preventDefault(); if (++dragDepth === 1) document.body.classList.add('dragging'); });
  window.addEventListener('dragleave', e => { e.preventDefault(); if (--dragDepth <= 0) { dragDepth = 0; document.body.classList.remove('dragging'); } });
  window.addEventListener('dragover', e => e.preventDefault());
  window.addEventListener('drop', async e => {
    e.preventDefault(); dragDepth = 0; document.body.classList.remove('dragging');
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) await loadFile(f);
  });

  // ---------- 导出 ----------
  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  function baseName() {
    const firstLine = (src.value.split('\n').find(l => l.trim()) || 'untitled').replace(/^#+\s*/, '').trim();
    return (firstLine.slice(0, 30).replace(/[\\/:*?"<>|]/g, '') || 'untitled');
  }
  function exportMd() {
    download(new Blob([src.value], { type: 'text/markdown;charset=utf-8' }), baseName() + '.md');
  }
  function exportHtml() {
    const body = md.render(src.value);
    const css = document.getElementById('export-css') ? '' : EXPORT_CSS;
    const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${baseName()}</title>
<style>${css}</style></head>
<body><article class="markdown-body">${body}</article></body></html>`;
    download(new Blob([html], { type: 'text/html;charset=utf-8' }), baseName() + '.html');
  }
  $('btn-md').onclick = exportMd;
  $('btn-html').onclick = exportHtml;
  $('btn-print').onclick = () => window.print();

  // ---------- 清空 ----------
  $('btn-sample').onclick = async () => {
    if (src.value.trim() && !(await uiConfirm({ title: '载入示例', message: '用语法示例替换当前内容？', okText: '替换' }))) return;
    src.value = WELCOME;
    onInput();
  };

  $('btn-clear').onclick = async () => {
    if (!src.value.trim()) return;
    if (!(await uiConfirm({ title: '清空文档', message: '清空当前文档？此操作不可撤销。', okText: '清空', danger: true }))) return;
    src.value = '';
    onInput();
  };

  // ---------- 主题 ----------
  const themeBtn = $('btn-theme');
  function applyTheme(t) {
    document.documentElement.dataset.theme = t;
    themeBtn.textContent = t === 'dark' ? '亮色' : '暗色';
    try { localStorage.setItem(LS_THEME, t); } catch (e) { }
  }
  themeBtn.onclick = () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');

  // ---------- 编辑 / 预览 切换（单栏，不分栏） ----------
  const LS_MODE = 'md-editor-mode';
  const splitEl = $('split');
  const swButtons = Array.from(document.querySelectorAll('.pane-switch button'));
  function setMode(mode, opts) {
    const o = opts || {};
    const m = mode === 'preview' ? 'preview' : 'edit';
    splitEl.dataset.pane = m;
    document.body.classList.toggle('mode-preview', m === 'preview');
    swButtons.forEach(b => b.classList.toggle('on', b.dataset.go === m));
    if (o.save !== false) { try { localStorage.setItem(LS_MODE, m); } catch (e) { } }
    if (m === 'preview') {
      render();
      outScroll.scrollTop = 0;
      buildRail();
      syncActive();
    } else if (o.focus) {
      src.focus();
    }
  }
  function toggleMode() {
    setMode(splitEl.dataset.pane === 'edit' ? 'preview' : 'edit', { focus: true });
  }
  swButtons.forEach(b => {
    b.onclick = () => setMode(b.dataset.go, { focus: true });
  });
  // Ctrl/⌘ + E 切换视图（预览态也能用，所以挂在 window 上）
  window.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'e') {
      e.preventDefault();
      toggleMode();
    }
  });

  // ---------- 侧边目录（大纲） ----------
  const outScroll = $('outScroll');
  const tocList = $('tocList');
  const tocBtn = $('btn-toc');
  const LS_TOC = 'md-editor-toc';
  const esc = t => md.utils.escapeHtml(t);

  function buildRail() {
    const heads = Array.from(out.querySelectorAll('h1,h2,h3,h4,h5,h6'));
    if (!heads.length) {
      tocList.innerHTML = '<li class="toc-rail-empty">（暂无标题）</li>';
      return;
    }
    tocList.innerHTML = heads.map(h => {
      const lv = Math.min(Math.max(Number(h.tagName.slice(1)), 1), 6);
      const text = (h.textContent || '').replace(/\s+/g, ' ').trim() || '（无标题）';
      return `<li class="lv${lv}"><a href="#${h.id}" data-h="${h.id}" title="${esc(text)}">${esc(text)}</a></li>`;
    }).join('');
  }

  // 滚动时高亮当前章节
  function syncActive() {
    const links = tocList.querySelectorAll('a[data-h]');
    if (!links.length) return;
    const baseTop = outScroll.getBoundingClientRect().top;
    let current = links[0];
    links.forEach(a => {
      const h = document.getElementById(a.dataset.h);
      if (h && h.getBoundingClientRect().top - baseTop <= 96) current = a;
    });
    links.forEach(a => a.classList.toggle('on', a === current));
  }

  let railTick = 0;
  outScroll.addEventListener('scroll', () => {
    if (railTick) return;
    railTick = requestAnimationFrame(() => { railTick = 0; syncActive(); });
  }, { passive: true });

  function setToc(open, opts) {
    const o = opts || {};
    document.body.classList.toggle('toc-open', !!open);
    tocBtn.classList.toggle('on', !!open);
    if (o.save !== false) { try { localStorage.setItem(LS_TOC, open ? '1' : '0'); } catch (e) { } }
    if (open) {
      if (splitEl.dataset.pane !== 'preview') setMode('preview');
      buildRail();
      syncActive();
    }
  }

  tocBtn.onclick = () => setToc(!document.body.classList.contains('toc-open'));

  // 首次：宽屏默认打开，之后记住选择
  (() => {
    let pref = null;
    try { pref = localStorage.getItem(LS_TOC); } catch (e) { }
    const wide = matchMedia('(min-width: 1241px)').matches;
    const open = pref === null ? wide : pref === '1';
    document.body.classList.toggle('toc-open', open);
    tocBtn.classList.toggle('on', open);
    if (pref === null) { try { localStorage.setItem(LS_TOC, open ? '1' : '0'); } catch (e) { } }
  })();

  // ---------- 导出 HTML 用的样式 ----------
  const EXPORT_CSS = `:root{--text:#111827;--sub:#6b7280;--border:#e5e7eb;--border-2:#d1d5db;--blue:#2563eb;--code-bg:#f3f4f6;--quote-bg:#f8fafc}
body{margin:0;padding:40px 20px;background:#fff;color:var(--text);font:14px/1.75 "Inter","PingFang SC","Microsoft YaHei",system-ui,sans-serif}
.markdown-body{max-width:820px;margin:0 auto}
h1,h2,h3,h4,h5,h6{margin:1.4em 0 .6em;line-height:1.3}
h1{font-size:1.9em;border-bottom:1px solid var(--border);padding-bottom:.3em}
h2{font-size:1.5em;border-bottom:1px solid var(--border);padding-bottom:.25em}
h3{font-size:1.25em}h4{font-size:1.05em}h5,h6{font-size:.95em;color:var(--sub)}
p{margin:.9em 0}a{color:var(--blue);text-decoration:none}
code{background:var(--code-bg);padding:.15em .4em;font-family:ui-monospace,Consolas,monospace;font-size:.88em}
pre{background:var(--code-bg);padding:14px 16px;overflow-x:auto;border-left:3px solid var(--blue)}
pre code{background:none;padding:0}
blockquote{margin:1em 0;padding:.6em 1em;border-left:3px solid var(--blue);background:var(--quote-bg);color:var(--sub)}
ul,ol{padding-left:1.6em}li{margin:.3em 0}
table{border-collapse:collapse;margin:1em 0;width:100%}
th,td{border:1px solid var(--border-2);padding:6px 12px}
th{background:var(--code-bg)}
hr{border:0;border-top:1px solid var(--border-2);margin:2em 0}
img{max-width:100%;height:auto}
dl{margin:1em 0}dt{font-weight:600;margin-top:.8em}dd{margin:.2em 0 .4em 1.4em;color:var(--sub)}
.footnotes{margin-top:3em;border-top:1px solid var(--border);padding-top:.8em;font-size:.88em;color:var(--sub)}
ul.contains-task-list{list-style:none;padding-left:.2em}
.task-list-item{display:flex;gap:.5em;align-items:baseline}
.md-toc{margin:1.2em 0 1.8em;padding:14px 18px 16px;border:1px solid var(--border);border-left:3px solid var(--blue);background:color-mix(in srgb,var(--code-bg) 45%,transparent)}
.md-toc-title{margin:0 0 .55em;font-size:.82em;font-weight:600;letter-spacing:.08em;color:var(--sub)}
.md-toc ul{list-style:none;margin:0;padding:0}
.md-toc li{margin:3px 0;font-size:.94em}
.md-toc li.lv2{padding-left:1.15em}.md-toc li.lv3{padding-left:2.3em}.md-toc li.lv4{padding-left:3.45em}.md-toc li.lv5{padding-left:4.6em}.md-toc li.lv6{padding-left:5.75em}
.md-toc a{color:var(--text);text-decoration:none}.md-toc a:hover{color:var(--blue);text-decoration:underline}`;

  // ---------- 初始化 ----------
  const WELCOME = `# Markdown 编辑器

支持 **完整语法**、实时预览、自动保存（本地）、导入导出。

[TOC]

## 文本格式

**粗体**、*斜体*、***粗斜体***、~~删除线~~、\`行内代码\`，以及转义：\\*不是斜体\\*

## 列表

- 无序列表
- 嵌套
  - 二级
    - 三级

1. 有序列表
2. 第二项

- [x] 已完成任务
- [ ] 未完成任务

## 引用

> 引用可以嵌套
> > 二级引用

## 代码

\`\`\`js
function hello(name) {
  console.log('你好，' + name);
}
\`\`\`

## 表格

| 语法 | 说明 | 对齐 |
| --- | :---: | ---: |
| \`**加粗**\` | 粗体 | 左 |
| \`*斜体*\` | 斜体 | 中 |
| \`~~删除~~\` | 删除线 | 右 |

## 链接与图片

[链接文字](https://example.com) · 自动链接 <https://llilillli.cn>

![图片描述](https://llilillli.cn/assets/icon-192.png)

## 分割线

---

## 定义列表

术语一
: 这是定义内容，可以换行。

术语二
: 另一条定义。

## 脚注

这里有脚注引用[^1]，还有第二个[^note]。

[^1]: 这是第一个脚注的内容。
[^note]: 带名字的脚注。

## 目录

在任意位置单独占一行写 \`[TOC]\`（或 \`[^TOC]\`），会自动生成本文目录，点条目即可跳转。

---

> 提示：Ctrl/⌘ + S 导出 .md，Ctrl/⌘ + B 加粗，Ctrl/⌘ + I 斜体，Ctrl/⌘ + K 插入链接。`;

  function boot() {
    let savedDoc = null;
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) savedDoc = JSON.parse(raw);
    } catch (e) { }

    // 有存档就用存档（哪怕为空）；只有从未保存过才展示示例
    const hasSaved = savedDoc && typeof savedDoc.text === 'string';
    src.value = hasSaved ? savedDoc.text : WELCOME;

    let theme = 'light';
    try { theme = localStorage.getItem(LS_THEME) || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) { }
    applyTheme(theme);

    let mode = 'edit';
    try { mode = localStorage.getItem(LS_MODE) === 'preview' ? 'preview' : 'edit'; } catch (e) { }
    setMode(mode, { save: false });
    render();
    updateStats();
    if (savedDoc && savedDoc.at) markSaved(new Date(savedDoc.at));
  }

  boot();
})();
