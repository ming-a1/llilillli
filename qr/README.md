# 二维码生成

在线生成二维码：文本 / 网址，可调容错级别、尺寸、前景/背景色，导出 PNG 或 SVG。

- 生产：<https://qr.llilillli.cn/>
- 纯前端生成（qrcode-generator，自托管），内容不上传
- 支持中文（UTF-8）、5 组配色预设、一键复制图片

## 部署

```bash
node scripts/deploy.mjs
cd /tmp/qr-deploy && npx wrangler pages deploy . --project-name qr --branch main
```
