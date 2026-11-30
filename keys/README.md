# 密钥生成器

浏览器本地生成密钥对（WebCrypto），导出 PEM / OpenSSH 公钥 / JWK / 指纹。

- 生产：<https://keys.llilillli.cn/>
- 算法：RSA 2048/4096、ECDSA P-256/P-384/P-521、Ed25519（视浏览器支持）
- 私钥只在本地生成，不上传；刷新即丢失

## 部署

```bash
node scripts/deploy.mjs
cd /tmp/keys-deploy && npx wrangler pages deploy . --project-name keys --branch main
```
