# DB Reader · SQLite 数据库查看器

浏览器本地查看 SQLite 数据库（`.db` / `.sqlite` / `.sqlite3` 等），数据不离开本机。

- 生产：<https://db.llilillli.cn/>
- 纯静态：sql.js（SQLite 编译为 WASM）已内嵌在 `js/engine-data.js`（base64），无需联网加载
- 支持拖放打开、表结构/数据浏览、SQL 查询等能力由站点自身实现

## 部署

```bash
node scripts/deploy.mjs
cd /tmp/db-deploy && npx wrangler pages deploy . --project-name dbreader --branch main
```

## 推送

```bash
GH_REPO=llilillli-db GITHUB_TOKEN=xxx node scripts/push.mjs
```
