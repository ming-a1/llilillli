/* ============================================================
   Lumina Chat · Markdown 渲染器（零依赖）
   支持：标题 / 粗斜体 / 删除线 / 行内代码 / 代码块（含高亮与复制按钮）
         链接 / 图片 / 列表（含嵌套）/ 引用 / 表格 / 分隔线 / 换行
   ============================================================ */
(function (root, factory) {
  var api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.LuminaMD = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /* ---------- 代码高亮 ---------- */
  var KEYWORDS = {
    generic: [
      "if", "else", "for", "while", "return", "function", "class", "new", "try",
      "catch", "finally", "throw", "switch", "case", "break", "continue", "default",
      "import", "export", "from", "as", "async", "await", "yield", "static", "this",
      "true", "false", "null", "undefined", "void", "typeof", "instanceof", "in", "of",
      "do", "delete", "extends", "super", "const", "let", "var"
    ],
    python: [
      "def", "class", "return", "if", "elif", "else", "for", "while", "import", "from",
      "as", "try", "except", "finally", "with", "lambda", "None", "True", "False",
      "and", "or", "not", "in", "is", "pass", "raise", "yield", "global", "nonlocal",
      "assert", "async", "await", "del", "match", "case"
    ],
    shell: [
      "if", "then", "else", "elif", "fi", "for", "do", "done", "while", "case", "esac",
      "function", "echo", "export", "local", "return", "exit", "cd", "sudo", "npm",
      "pnpm", "yarn", "node", "python", "pip", "git", "curl", "source", "set"
    ],
    sql: [
      "select", "from", "where", "insert", "into", "values", "update", "set", "delete",
      "join", "left", "right", "inner", "outer", "on", "group", "by", "order", "having",
      "limit", "offset", "create", "table", "drop", "alter", "index", "primary", "key",
      "foreign", "references", "not", "null", "and", "or", "as", "distinct", "union",
      "all", "count", "sum", "avg", "min", "max"
    ]
  };

  var LANG_ALIAS = {
    js: "generic", jsx: "generic", javascript: "generic", mjs: "generic", cjs: "generic",
    ts: "generic", tsx: "generic", typescript: "generic", java: "generic", c: "generic",
    cpp: "generic", "c++": "generic", csharp: "generic", cs: "generic", go: "generic",
    rust: "generic", php: "generic", swift: "generic", kotlin: "generic", dart: "generic",
    vue: "generic", html: "generic", css: "generic", scss: "generic", json: "generic",
    python: "python", py: "python", python3: "python",
    bash: "shell", sh: "shell", zsh: "shell", shell: "shell", powershell: "shell", ps1: "shell",
    yaml: "shell", yml: "shell", toml: "shell", ini: "shell", dockerfile: "shell", makefile: "shell",
    sql: "sql", mysql: "sql", postgres: "sql", postgresql: "sql", sqlite: "sql"
  };

  function keywordPattern(lang) {
    var family = LANG_ALIAS[lang] || "generic";
    var words = family === "generic" ? KEYWORDS.generic : KEYWORDS[family].concat(KEYWORDS.generic);
    return words.join("|");
  }

  function commentPattern(lang) {
    var family = LANG_ALIAS[lang] || "generic";
    var pats = ["\\/\\*[\\s\\S]*?\\*\\/", "\\/\\/[^\\n]*"];
    if (family === "python" || family === "shell") pats.push("#[^\\n]*");
    // 注意：这里必须是捕获组，与 highlight() 回调参数顺序对应
    return "(" + pats.join("|") + ")";
  }

  function highlight(code, lang) {
    if (!code) return "";
    var pattern = new RegExp(
      commentPattern(lang) +
        "|(\"(?:[^\"\\\\\\n]|\\\\.)*\"|'(?:[^'\\\\\\n]|\\\\.)*'|`(?:[^`\\\\]|\\\\.)*`)" +
        "|(\\b\\d+(?:\\.\\d+)?\\b)" +
        "|\\b(" + keywordPattern(lang) + ")\\b" +
        "|\\b([A-Za-z_$][\\w$]*)(?=\\s*\\()" +
        // 兜底：逐字符捕获。String.replace 不会碰未匹配文本，
        // 少了这个分支，未匹配的原文（如 <style>、<div>）会未经转义直接注入页面
        "|([\\s\\S])",
      "g"
    );
    return String(code).replace(pattern, function (match, comment, str, num, keyword, fn, ch) {
      if (comment !== undefined) return '<span class="tok-com">' + escapeHtml(match) + "</span>";
      if (str !== undefined) return '<span class="tok-str">' + escapeHtml(match) + "</span>";
      if (num !== undefined) return '<span class="tok-num">' + escapeHtml(match) + "</span>";
      if (keyword !== undefined) return '<span class="tok-key">' + escapeHtml(match) + "</span>";
      if (fn !== undefined) return '<span class="tok-fn">' + escapeHtml(match) + "</span>";
      return escapeHtml(ch !== undefined ? ch : match);
    });
  }

  /* ---------- URL 安全过滤（防 javascript:/data: 等点击型 XSS） ---------- */
  /* 不安全时返回空串：调用方不输出任何 src/href，避免 "#" / 空 URL 被解析成
     页面自身（file:// 下会触发 "Unsafe attempt to load URL" 报错） */
  function safeUrl(url) {
    var cleaned = String(url == null ? "" : url)
      .replace(/[\u0000-\u0020\u00a0\u2028\u2029\s]+/g, "")
      .toLowerCase();
    if (/^(javascript|vbscript|data):/.test(cleaned)) {
      if (/^data:image\//.test(cleaned)) return url; // data:image/* 对图片合法
      return "";
    }
    return url;
  }

  /* ---------- 行内格式 ---------- */
  function inline(text) {
    var codes = [];
    var out = String(text).replace(/`([^`\n]+)`/g, function (_, code) {
      codes.push('<code>' + escapeHtml(code) + "</code>");
      return "\u0000" + (codes.length - 1) + "\u0000";
    });

    out = escapeHtml(out);

    // 图片（先于链接处理）；不安全 URL 不输出 <img>，退回纯文本
    out = out.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, function (_, alt, url) {
      var safe = safeUrl(url);
      return safe
        ? '<img src="' + safe + '" alt="' + alt + '" loading="lazy" />'
        : "[图片: " + (alt || "已拦截") + "]";
    });
    // 链接；不安全 URL 不输出 <a>，退回纯文本
    out = out.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, function (_, label, url) {
      var safe = safeUrl(url);
      return safe
        ? '<a href="' + safe + '" target="_blank" rel="noopener noreferrer">' + label + "</a>"
        : label;
    });
    // 粗体 / 斜体 / 删除线
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/__([^_]+)__/g, "<strong>$1</strong>");
    out = out.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    out = out.replace(/(^|[\s(（])_([^_\n]+)_(?=[\s)）。,，.!?！？]|$)/g, "$1<em>$2</em>");
    out = out.replace(/~~([^~]+)~~/g, "<del>$1</del>");

    // 还原行内代码
    out = out.replace(/\u0000(\d+)\u0000/g, function (_, i) {
      return codes[Number(i)];
    });
    return out;
  }

  /* ---------- 代码块（默认折叠；HTML 可预览，mermaid 渲染图表） ---------- */
  function codeBlock(code, lang) {
    var label = lang || "text";
    var lines = String(code).split("\n").length;
    var escapedCode = escapeHtml(code).replace(/\n/g, "&#10;");
    var isHtml = /^(html|htm)$/i.test(label);
    var isMermaid = /^mermaid$/i.test(label);
    // mermaid：图表容器（由 app.js 渲染成 SVG），源码仍在折叠块里
    var host = isMermaid
      ? '<div class="mermaid-host" data-diagram="' + escapedCode + '"></div>'
      : "";
    return (
      host +
      '<details class="code-block">' +
      '<summary class="code-head">' +
      '<svg class="code-chev" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>' +
      '<span class="code-lang">' + escapeHtml(label) + "</span>" +
      '<span class="code-meta">' + lines + " 行</span>" +
      '<span class="code-actions">' +
      '<span class="code-toggle"><span class="when-closed">展开</span><span class="when-open">收起</span></span>' +
      (isHtml
        ? '<button class="code-copy code-preview" type="button" data-code="' + escapedCode + '">' +
          '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>' +
          "预览</button>"
        : "") +
      '<button class="code-copy code-download" type="button" data-lang="' + escapeHtml(label) + '" data-code="' + escapedCode + '">' +
      '<svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5M12 15V3"/></svg>' +
      "下载</button>" +
      '<button class="code-copy" type="button" data-code="' + escapedCode + '">' +
      '<svg viewBox="0 0 24 24"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>' +
      "复制</button></span></summary>" +
      "<pre><code>" + highlight(code, lang) + "</code></pre></details>"
    );
  }

  /* ---------- 表格 ---------- */
  function splitRow(line) {
    var s = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    return s.split("|").map(function (cell) { return cell.trim(); });
  }

  function isSeparatorRow(line) {
    var cells = splitRow(line);
    return cells.length > 0 && cells.every(function (c) { return /^:?-+:?$/.test(c); });
  }

  /* ---------- 块级解析 ---------- */
  function render(source) {
    var lines = String(source == null ? "" : source).replace(/\r\n?/g, "\n").split("\n");
    var out = [];
    var i = 0;

    function isBlockStart(line, nextLine) {
      return (
        /^```/.test(line) ||
        /^(#{1,6})\s+/.test(line) ||
        /^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line) ||
        /^\s*>\s?/.test(line) ||
        /^(\s*)([-*+]|\d+[.)])\s+/.test(line) ||
        (line.indexOf("|") !== -1 && nextLine && isSeparatorRow(nextLine))
      );
    }

    while (i < lines.length) {
      var line = lines[i];

      if (line.trim() === "") { i++; continue; }

      // 围栏代码块
      var fence = line.match(/^```([\w+#-]*)\s*$/);
      if (fence) {
        var lang = (fence[1] || "").toLowerCase();
        var buf = [];
        i++;
        while (i < lines.length && !/^```\s*$/.test(lines[i])) { buf.push(lines[i]); i++; }
        i++;
        out.push(codeBlock(buf.join("\n"), lang));
        continue;
      }

      // 标题
      var h = line.match(/^(#{1,6})\s+(.*)$/);
      if (h) {
        var level = h[1].length;
        out.push("<h" + level + ">" + inline(h[2].replace(/\s*#+\s*$/, "")) + "</h" + level + ">");
        i++;
        continue;
      }

      // 分隔线
      if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { out.push("<hr />"); i++; continue; }

      // 引用
      if (/^\s*>\s?/.test(line)) {
        var quote = [];
        while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
          quote.push(lines[i].replace(/^\s*>\s?/, ""));
          i++;
        }
        out.push("<blockquote>" + render(quote.join("\n")) + "</blockquote>");
        continue;
      }

      // 表格
      if (line.indexOf("|") !== -1 && i + 1 < lines.length && isSeparatorRow(lines[i + 1]) && splitRow(line).length > 1) {
        var header = splitRow(line);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf("|") !== -1 && lines[i].trim() !== "") {
          rows.push(splitRow(lines[i]));
          i++;
        }
        var html = '<div class="table-wrap"><table><thead><tr>';
        header.forEach(function (cell) { html += "<th>" + inline(cell) + "</th>"; });
        html += "</tr></thead><tbody>";
        rows.forEach(function (row) {
          html += "<tr>";
          header.forEach(function (_, idx) { html += "<td>" + inline(row[idx] || "") + "</td>"; });
          html += "</tr>";
        });
        out.push(html + "</tbody></table></div>");
        continue;
      }

      // 列表（含嵌套）
      var listStart = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
      if (listStart) {
        var parsed = parseList(lines, i, listStart[1].length);
        out.push(parsed.html);
        i = parsed.next;
        continue;
      }

      // 段落
      var para = [];
      while (i < lines.length && lines[i].trim() !== "" && !isBlockStart(lines[i], lines[i + 1])) {
        para.push(lines[i]);
        i++;
      }
      if (para.length) {
        out.push("<p>" + para.map(inline).join("<br />") + "</p>");
      } else {
        // 兜底：避免死循环
        out.push("<p>" + inline(lines[i]) + "</p>");
        i++;
      }
    }

    return out.join("\n");
  }

  function parseList(lines, start, indent) {
    var ordered = /^\s*\d+[.)]\s+/.test(lines[start]);
    var items = [];
    var i = start;

    while (i < lines.length) {
      var match = lines[i].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
      if (!match) {
        // 无序号的缩进续行 → 归入上一个条目
        if (items.length && /^\s{2,}\S/.test(lines[i]) && lines[i].trim() !== "") {
          items[items.length - 1] += "<br />" + inline(lines[i].trim());
          i++;
          continue;
        }
        break;
      }
      var lineIndent = match[1].length;
      if (lineIndent < indent) break;
      if (lineIndent > indent && items.length) {
        var nested = parseList(lines, i, lineIndent);
        items[items.length - 1] += nested.html;
        i = nested.next;
        continue;
      }
      items.push(inline(match[3]));
      i++;
    }

    var tag = ordered ? "ol" : "ul";
    var html = "<" + tag + ">" + items.map(function (item) { return "<li>" + item + "</li>"; }).join("") + "</" + tag + ">";
    return { html: html, next: i };
  }

  return {
    render: render,
    inline: inline,
    highlight: highlight,
    safeUrl: safeUrl,
    escapeHtml: escapeHtml
  };
});
