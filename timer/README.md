# 毫秒计时器

毫秒级秒表：开始 / 暂停 / 继续 / 记次 / 重置，纯浏览器运行。

- 生产：<https://timer.llilillli.cn/>
- 计时用 `performance.now()`，显示由 `requestAnimationFrame` 驱动（约 60fps）
- 键盘：空格 开始/暂停 · L 记次 · R 重置
- 分段列表自动标记最快（绿）/ 最慢（红）
- 深浅色主题，移动端适配

## 部署

```bash
node scripts/deploy.mjs
cd /tmp/timer-deploy && npx wrangler pages deploy . --project-name timer --branch main
```

## 推送

```bash
GH_REPO=llilillli-timer GITHUB_TOKEN=xxx node scripts/push.mjs
```
