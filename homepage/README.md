# llilillli.cn 主页

根域名 `llilillli.cn` / `www.llilillli.cn` 的导航主页，列出各小工具入口。

- 生产：<https://llilillli.cn/>
- 部署：Cloudflare Pages 项目 `home`（自定义域 apex + www）
- 依赖：无（纯静态 HTML + CSS，跟随系统深浅色）

## 部署

```bash
node scripts/deploy.mjs
cd /tmp/home-deploy && npx wrangler pages deploy . --project-name home --branch main
```

## 推送

```bash
GH_REPO=llilillli-home GITHUB_TOKEN=xxx node scripts/push.mjs
```

## 访问统计页

- 地址：<https://llilillli.cn/stats>（页面 `noindex`，需访问密钥）
- 数据源：Pages Function `functions/api/stats.js` → Cloudflare GraphQL（RUM + Zone 流量）
- 环境变量（Pages 密钥）：`CF_API_TOKEN`、`CF_ACCOUNT_ID`、`CF_ZONE_ID`、`STATS_KEY`
- 接口：`GET /api/stats?key=<STATS_KEY>&days=7`（错误密钥返回 403）

换密钥：

```bash
printf '%s' "新密钥" | npx wrangler pages secret put STATS_KEY --project-name home
```

## 增删工具

编辑 `index.html` 的 `<section class="tools">`：复制一个 `<a class="tool">` 块，改标题、描述与链接即可。
