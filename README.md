# llilillli.cn

llilillli.cn 的全部站点与工具，单仓库管理（monorepo）。

| 目录 | 站点 | 说明 |
|---|---|---|
| `homepage/` | <https://llilillli.cn/> | 根域名主页 + 访问统计 `/stats` |
| `md/` | <https://md.llilillli.cn/> | 全语法 Markdown 编辑器 |
| `timer/` | <https://timer.llilillli.cn/> | 毫秒计时器 |
| `dbreader/` | <https://db.llilillli.cn/> | SQLite 数据库查看器 |
| `image-scramble/` | <https://scramble.llilillli.cn/> | 图片混淆工具 |

所有站点均为 Cloudflare Pages 静态部署，各自独立项目、独立子域名。

## 部署

每个目录下有独立的 `scripts/deploy.mjs`：

```bash
node homepage/scripts/deploy.mjs
cd /tmp/home-deploy && npx wrangler pages deploy . --project-name home --branch main
```

| 目录 | Pages 项目名 |
|---|---|
| homepage | `home` |
| md | `md` |
| timer | `timer` |
| dbreader | `dbreader` |
| image-scramble | `image-scramble` |

## 推送

```bash
GH_REPO=llilillli GITHUB_TOKEN=xxx node scripts/push.mjs
```
