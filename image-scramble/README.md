# 图片混淆（Image Scramble）

按密钥把图片像素**重新排列**（不加密、不改像素值），密钥一致即可完美还原。纯前端运行，图片不上传服务器。

- 生产：<https://scramble.llilillli.cn/> · 备用：<https://image-scramble.pages.dev/>
- 部署：Cloudflare Pages（免费额度），单文件静态站点 + 一个反馈 Function

## 功能

| 功能 | 说明 |
|---|---|
| 四种模式 | 曲线（Gilbert 曲线偏移）、行列（Logistic 混沌）、方块（32×32 洗牌）、全像素（全局洗牌） |
| 等级 1~5 | 在所选模式上叠加不同粒度强化层（+32 方块 / +16 / +8 / 全像素），解密逆序还原 |
| 密钥 | 任意字符串；「随机」生成 20 位随机密钥 |
| 分享链接 / 二维码 | `?key=&mode=&level=[&r=]`，打开自动填入；二维码扫码同样生效 |
| 局部选区 | 拖拽框选多个区域，只处理选区；坐标写入链接 `r=x,y,w,h;...` |
| 批量处理 | 多选 → 缩略图预览 → 混淆/解混淆 → 单张直下、多张打包 ZIP |
| 对比 / 主题 / 移动端 | 按住看原图、深浅色切换、响应式布局、防 iOS 输入缩放 |
| 离线 PWA | 可添加到桌面，Service Worker 缓存，断网可用 |
| 访问统计 | Cloudflare Web Analytics（无 Cookie，beacon 引入 `index.html`） |
| 反馈 | 右下角浮动按钮，文字 + 截图（可选框选截屏），推送到 QQ 机器人 |

> 不是加密：像素值不变，算法公开，安全性取决于密钥强度，勿用于高敏感数据。

## 目录

```
image-scramble/
├── index.html / _headers / manifest.json / sw.js   ← Pages 要求放根目录
├── css/styles.css             样式（CSS 变量 + 深色主题）
├── js/app.js                  交互逻辑 + 算法 CORE
├── js/theme-init.js           首屏主题初始化（防闪烁）
├── vendor/                    qrcode.min.js（MIT）、html2canvas.min.js（懒加载）
├── assets/                    icon-*.png、demo-*.png
├── functions/api/feedback.js  反馈接口 → QQ 机器人
├── scripts/                   deploy / push / test-scramble / make-icon / make-demo
└── README.md
```

## 本地预览

```bash
python3 -m http.server 8080    # 打开 http://127.0.0.1:8080/
```

反馈接口依赖 Pages Functions，本地 404，其余功能正常。

## 部署

```bash
node scripts/deploy.mjs                                    # 注入版本号，准备 /tmp/pages-deploy
cd /tmp/pages-deploy && npx wrangler pages deploy . --project-name image-scramble --branch main
```

- 版本号 `YYYY.MM.DD.HHmm`（UTC+8）注入 `js/app.js`，页脚显示；资源 URL 带 `?v=`，规避缓存；
- 缓存策略见 `_headers`：HTML 每次校验、带版本号资源永久缓存、`sw.js` 不缓存；
- 源码推送到 GitHub（走 API，适用于 github.com 被网络拦截的环境）：
  ```bash
  GITHUB_TOKEN=xxx node scripts/push.mjs   # 增量推送，只提交有变化的文件
  ```

## 环境变量（Pages 密钥）

| 变量 | 必需 | 说明 |
|---|---|---|
| `QQ_APPID` / `QQ_SECRET` | 是 | QQ 开放平台机器人凭据 |
| `QQ_USER_OPENID` | 是 | 接收反馈的私聊 openid（C2C 事件里的 `author.user_openid`） |
| `TURNSTILE_SECRET` | 否 | Turnstile **私钥**，仅服务端使用：`verifyTurnstile()` 用它向 Cloudflare 校验前端 token。必须与 `index.html` 里 `meta[name=turnstile-sitekey]` 的 Site Key 属于**同一个 widget**；不配置则跳过人机验证（等于关掉该防护） |
| `FEEDBACK_EXTRA_ORIGINS` | 否 | 额外放行的来源域名，逗号分隔（默认只允许同源） |

缺 QQ 三项时 `/api/feedback` 返回 503。

```bash
printf '%s' "$QQ_APPID" | npx wrangler pages secret put QQ_APPID --project-name image-scramble
```

## 反馈链路

```
右下角「反馈」→ 文字 + 可选邮箱 + 截图（可选框选截屏，前端压到 1600px）
  → Pages Function：同源校验（自动适配当前域名）→ IP 限速（60s/5 次）→ 蜜罐 → Turnstile → 大小限制
  → QQ 富媒体上传（base64）→ 机器人私聊消息（图片 msg_type=7 / 纯文字 0）
```

三层防护：

1. **WAF 速率限制**（边缘）：`/api/feedback` 10 秒 5 次 → 拦截 10 秒；
2. **函数内限速**：同 IP 60 秒 5 次 → 429；
3. **Turnstile 人机验证**：提交前必须通过，服务端复核 token。

注意：QQ 主动消息有配额，量大会限流。

## 换域名清单

1. 新域名 CNAME → `image-scramble.pages.dev`（或让 Pages 自动建）；
2. Pages 项目 → 自定义域：添加新域名、移除旧的；
3. Turnstile widget（`0x4AAAAAAGQwqTrK4YnSeaG_`）→ 允许域名加新域名；
4. 新 zone 重建 WAF 限速规则（表达式按路径，可原样复用）。

代码无需改动：反馈接口用同源校验，域名换了自动适配。

## 算法

| 模式 | 核心 |
|---|---|
| `gilbert` | Gilbert 曲线走满全图 → 一维序列 → 循环偏移（空密钥按黄金比例） |
| `pe2` | Logistic `x'=3.9999999·x·(1−x)` 排名作置换，逐行换列 + 逐列换行 |
| `block` | 32×32 方块 Fisher-Yates 洗牌（无不动点约束），边缘残块不动 |
| `pixel` | 全图 Fisher-Yates 全局洗牌 |

## 测试

```bash
node scripts/test-scramble.mjs
```

## 访问统计

```bash
CLOUDFLARE_TOKEN=xxx CLOUDFLARE_ACCOUNT_ID=xxx CLOUDFLARE_ZONE_ID=xxx node scripts/stats.mjs 7
```

输出：每日 PV/访客（Web Analytics）、设备/浏览器、热门路径、地区、状态码（Zone 流量）。
需要令牌拥有 `Account Analytics:Read`（读 RUM）与 Zone 分析权限。

29 项：Gilbert 路径合法性、4 模式 × 尺寸 × 密钥往返、等级 1~5、多选区、性能基准。

## 限制

- 纯位置置换，**对 JPEG / 聊天软件有损转码极度敏感**，分享务必用原始 PNG；
- 分享链接含密钥，勿公开发布；
- 局部选区混淆的图片必须用带 `r=` 的链接分享，否则对方无法还原。
