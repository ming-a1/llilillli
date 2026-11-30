# 正则测试器

实时正则表达式测试：高亮匹配、分组捕获、替换预览、常用正则速查。

- 生产：<https://regex.llilillli.cn/>
- 纯前端，无依赖；标志位 g / i / m / s / u / y 可切换

## 部署

```bash
node scripts/deploy.mjs
cd /tmp/regex-deploy && npx wrangler pages deploy . --project-name regex --branch main
```
