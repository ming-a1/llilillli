# Markdown 编辑器

全语法 Markdown 在线编辑器：实时预览、自动保存（localStorage）、导入导出、打印成 PDF。

- 生产：<https://md.llilillli.cn/>
- 纯前端：markdown-it + 脚注 / 任务列表 / 定义列表插件（自托管于 `vendor/`）

## 支持的语法

标题、粗体/斜体/粗斜体、删除线、行内代码、代码块（含语言标注）、有序/无序/嵌套列表、
任务列表、引用（可嵌套）、表格（含对齐）、链接/自动链接、图片、分割线、定义列表、脚注、
内嵌 HTML、转义字符。

## 功能

- 单栏编辑：编辑 / 预览 两个视图切换（底部切换按钮或 Ctrl/⌘ + E），不再左右分栏
- 侧边目录（大纲）：预览时右侧浮出大纲，滚动自动高亮当前章节，点条目跳转；顶栏「目录」开关，1840 以下自动隐藏
- 文内目录块：任意位置单行写 `[TOC]` 或 `[^TOC]`，渲染成带头锚点的目录
- 实时预览（输入即更新，切换视图即可看效果）
- 自动保存到浏览器本地（400ms 防抖），刷新不丢
- 导入 `.md`（按钮或直接拖入窗口）
- 导出 `.md` / 独立 `.html` / 打印 PDF
- 工具栏插入、快捷键（Ctrl/⌘ + B / I / K / S）
- 深色主题、字数统计

## 部署

```bash
node scripts/deploy.mjs
cd /tmp/md-deploy && npx wrangler pages deploy . --project-name md --branch main
```

## 推送

```bash
GH_REPO=llilillli-md GITHUB_TOKEN=xxx node scripts/push.mjs
```
