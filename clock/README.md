# 时钟

全屏大字时钟：时间 + 公历/农历日期，居中显示。

- 生产：<https://clock.llilillli.cn/>
- 功能：12/24 小时切换、秒显隐、深/浅色主题、全屏（F）
- 快捷键：F 全屏 · S 切换秒 · H 切换 12/24 · T 主题
- 农历数据覆盖 1900–2100，纯本地计算

## 部署

```bash
node scripts/deploy.mjs
cd /tmp/clock-deploy && npx wrangler pages deploy . --project-name clock --branch main
```
