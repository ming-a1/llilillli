/* 冒烟测试：markdown / api 端点推导 / store */
const assert = require("assert");

const MD = require("./js/markdown.js");
const API = require("./js/api.js");
const Store = require("./js/store.js");

/* --- markdown --- */
const sample = [
  "# 标题",
  "",
  "这是 **加粗**、*斜体*、~~删除~~ 与 `inline_code`，以及 <script>alert(1)</script> 转义测试。",
  "",
  "- 列表一",
  "- 列表二",
  "  - 嵌套项",
  "",
  "1. 有序一",
  "2. 有序二",
  "",
  "> 引用内容",
  "",
  "| 列A | 列B |",
  "| --- | --- |",
  "| 1 | 2 |",
  "",
  "```js",
  "const x = 1; // 注释",
  "function hello() { return 'hi'; }",
  "```",
  "",
  "[链接](https://example.com)"
].join("\n");

const html = MD.render(sample);
const checks = [
  ["h1", /<h1>标题<\/h1>/],
  ["bold", /<strong>加粗<\/strong>/],
  ["italic", /<em>斜体<\/em>/],
  ["strike", /<del>删除<\/del>/],
  ["inline code", /<code>inline_code<\/code>/],
  ["xss escaped", /&lt;script&gt;/],
  ["ul", /<ul><li>列表一<\/li><li>列表二<ul><li>嵌套项<\/li><\/ul><\/li><\/ul>/],
  ["ol", /<ol><li>有序一<\/li><li>有序二<\/li><\/ol>/],
  ["quote", /<blockquote>/],
  ["table", /<table><thead><tr><th>列A<\/th><th>列B<\/th>/],
  ["code block", /<details class="code-block">/],
  ["code collapsed by default", /<details class="code-block">/],
  ["code line count", /<span class="code-meta">2 行<\/span>/],
  ["code toggle labels", /when-closed">展开/],
  ["code download btn", /code-copy code-download" type="button" data-lang="js"/],
  ["code copy btn", /class="code-copy" type="button" data-code=/],
  ["code lang", /<span class="code-lang">js<\/span>/],
  ["highlight comment", /<span class="tok-com">\/\/ 注释<\/span>/],
  ["highlight fn", /<span class="tok-fn">hello<\/span>/],
  ["link", /<a href="https:\/\/example\.com" target="_blank" rel="noopener noreferrer">链接<\/a>/]
];
let failed = 0;
checks.forEach(([name, re]) => {
  if (!re.test(html)) {
    failed++;
    console.log("FAIL:", name);
  } else {
    console.log("ok  :", name);
  }
});

/* --- XSS：链接协议过滤 --- */
assert.ok(!/href="javascript:/i.test(MD.render("[点我](javascript:alert(1))")), "javascript: 链接必须被拦截");
assert.ok(!/href="javascript:/i.test(MD.render("[点我](JaVaScRiPt:alert(1))")), "大小写变形必须被拦截");
assert.ok(!/href="data:/i.test(MD.render("[点我](data:text/html,<script>x</script>)")), "data: 链接必须被拦截");
assert.ok(/src="data:image\/png/.test(MD.render("![图](data:image/png;base64,AAA)")), "data:image 图片应放行");
assert.ok(/href="https:\/\/example\.com"/.test(MD.render("[正常](https://example.com)")), "正常链接不受影响");
assert.ok(!/src="#"/.test(MD.render("![x](javascript:alert(1))")), "被拦截图片不得输出 src=\"#\"（file:// 下会自加载页面并报错）");
assert.ok(!/src=""/.test(MD.render("![x](data:text/html,x)")), "被拦截图片不得输出空 src");
assert.ok(/\[图片:/.test(MD.render("![x](javascript:alert(1))")), "被拦截图片应退回纯文本");
assert.ok(!/<a\s/.test(MD.render("[点我](vbscript:msg)")), "vbscript: 链接应退回纯文本");
console.log("ok  : xss link filtering");

/* --- 回归：代码块里的 HTML 必须整体转义（曾导致网页代码注入当前页面） --- */
const dangerous = MD.render([
  "```html",
  '<html lang="zh-CN">',
  "<style>body{background:red !important}</style>",
  '<div class="particle">炸</div>',
  "<script>alert(1)</script>",
  "```"
].join("\n"));
assert.ok(dangerous.indexOf("<style") === -1, "代码块里的 <style> 不得作为真实元素输出");
assert.ok(dangerous.indexOf("<script") === -1, "代码块里的 <script> 不得作为真实元素输出");
assert.ok(dangerous.indexOf('<div class="particle">') === -1, "代码块里的标签必须转义为文本");
assert.ok(/class=&quot;particle&quot;/.test(dangerous), "转义后的代码内容仍应完整可见");
assert.ok(dangerous.indexOf("alert(1)") !== -1, "代码文本本身不得丢失");
console.log("ok  : code block html escaping (regression)");

/* --- api 端点推导 --- */
assert.deepStrictEqual(
  API.modelEndpoints("https://api.deepseek.com/v1"),
  ["https://api.deepseek.com/v1/models", "https://api.deepseek.com/models", "https://api.deepseek.com/v1/models"].filter((v, i, a) => a.indexOf(v) === i)
);
assert.deepStrictEqual(API.chatEndpoints("https://api.openai.com/v1"), ["https://api.openai.com/v1/chat/completions"]);
assert.deepStrictEqual(API.chatEndpoints("http://localhost:11434/v1/"), ["http://localhost:11434/v1/chat/completions"]);
assert.deepStrictEqual(
  API.modelEndpoints("https://example.com"),
  ["https://example.com/models", "https://example.com/v1/models"]
);
console.log("ok  : api endpoints");

/* --- store --- */
Store.load();
Store.state.providers.length = 0;
Store.state.conversations.length = 0;
const id = Store.upsertProvider({ name: "T", baseURL: "https://x.test/v1", apiKey: "k", models: [{ id: "m1" }] }).id;
assert.strictEqual(Store.allModels().length, 1);
assert.strictEqual(Store.allModels()[0].key, id + "::m1");
const conv = Store.createConversation({ providerId: id, modelId: "m1" });
assert.strictEqual(Store.activeConversation().id, conv.id);
assert.strictEqual(Store.findModel(id, "m1").modelId, "m1");
Store.removeProvider(id);
assert.strictEqual(Store.allModels().length, 0);
console.log("ok  : store");
/* --- 代码块增强：HTML 预览按钮 / Mermaid 图表容器 --- */
const htmlBlock = MD.render("```html\n<div>hi</div>\n```");
assert.ok(/code-copy code-preview/.test(htmlBlock), "HTML 代码块应带「预览」按钮");
const jsBlock = MD.render("```js\nconst a = 1;\n```");
assert.ok(!/code-preview/.test(jsBlock), "非 HTML 代码块不带预览按钮");
const mermaidBlock = MD.render("```mermaid\ngraph TD; A-->B;\n```");
assert.ok(/class="mermaid-host" data-diagram=/.test(mermaidBlock), "mermaid 代码块应产出图表容器");
assert.ok(!/class="mermaid-host"/.test(jsBlock), "普通代码块不产出图表容器");
console.log("ok  : code block enhancements (preview / mermaid)");

/* --- 多 Key 计数 --- */
assert.strictEqual(API.keyCount({ apiKey: "a", apiKeys: ["b", "c"] }), 3, "主 Key + 备用 Key 合并");
assert.strictEqual(API.keyCount({ apiKey: "a", apiKeys: ["a"] }), 1, "重复 Key 去重");
assert.strictEqual(API.keyCount({}), 0);
console.log("ok  : multi-key counting");

/* --- 备份恢复（replaceState）与锁定载荷识别 --- */
Store.replaceState({
  providers: [{ id: "p1", name: "B", baseURL: "https://b.test/v1", apiKey: "k", models: [{ id: "m" }] }],
  conversations: [],
  folders: [{ id: "f1", name: "工作" }],
  settings: { theme: "dark" }
});
assert.strictEqual(Store.state.providers.length, 1);
assert.strictEqual(Store.state.folders.length, 1);
assert.strictEqual(Store.state.settings.theme, "dark", "备份设置覆盖默认值");
assert.strictEqual(typeof Store.state.settings.prompts, "object", "缺失设置项用默认值补齐");
assert.strictEqual(Store.isLockedPayload(JSON.stringify(Store.state)), false, "明文状态不是锁定载荷");
assert.strictEqual(Store.isLockedPayload(JSON.stringify({ locked: true, data: "x", salt: "y", iv: "z" })), true, "锁定载荷可识别");
console.log("ok  : backup replaceState + lock payload detection");

console.log(failed ? `\n${failed} markdown check(s) FAILED` : "\nAll smoke tests passed");
process.exit(failed ? 1 : 0);
