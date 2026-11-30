# JSON 工具箱

格式化（2/4 空格/Tab）、压缩、校验、键排序、路径取值（`$.a.b[0]`）、转义/反转义。

- 生产：<https://json.llilillli.cn/>
- 纯前端，数据不上传

## 部署

```bash
node scripts/deploy.mjs
cd /tmp/json-deploy && npx wrangler pages deploy . --project-name json --branch main
```
