# Lumina Chat ✦

一个**零构建、纯前端**的多供应商 AI 聚合聊天站：自定义 Base URL + API Key，自动拉取模型列表（弹窗勾选要添加的模型），支持流式聊天、Markdown / 代码高亮、多会话管理、多主题切换。

![tech](https://img.shields.io/badge/tech-HTML%2FCSS%2FJS%20零构建-7c5cff) ![api](https://img.shields.io/badge/API-OpenAI%20兼容-26c6ff) ![storage](https://img.shields.io/badge/storage-localStorage-aaaaaa)

## ✨ 功能

| 模块 | 说明 |
| --- | --- |
| 供应商管理 | 任意 OpenAI 兼容接口：DeepSeek / OpenAI / Moonshot / 智谱 / 硅基流动 / 本地 Ollama… |
| 自动获取模型 | 填好 Base URL + API Key 点「获取模型」，自动探测 `/models` 与 `/v1/models` |
| 模型选择 | DSH 风格两级菜单：「模型 ›」进入单选列表，支持搜索；模型名旁带 **视/推/工** 能力徽标（可点击修正，按模型记忆） |
| 多 Key 与故障转移 | 每个供应商可配多个 API Key（401/429 自动轮换）+ 备用供应商（全部 Key 失败自动切换重试） |
| 流式聊天 | SSE 流式输出、打字光标、中途停止；回答可**多版本分支**（‹ 1/3 › 切换），用户消息可**编辑重发** |
| 思考过程 | 推理模型 `reasoning_content` 实时展示：生成中自动展开、答完收起，可手动折叠 |
| 推理等级 | Codex 风格连续滑条（模型菜单内）：关闭/极简/低/中/高/最高 → `reasoning_effort` 参数；高档位渐变星尘特效，按模型记忆档位 |
| Markdown 增强 | 语法高亮代码块（**默认折叠**、复制、**按语言下载**、HTML 一键**沙箱预览**）、**LaTeX 公式**、**Mermaid 图表** |
| 图片消息 | 拖拽 / 粘贴 / 📎 添加图片（自动压缩），按 OpenAI vision 格式发送，无「视」模型自动提示 |
| 语音 | 语音输入（Web Speech 实时听写）+ 回答朗读（speechSynthesis） |
| 会话管理 | 多会话、搜索、重命名、删除、**置顶 / 文件夹 / 归档**、导出 Markdown、**分享为图片** |
| 助手 / 我 | 双身份名称与头像自定义（上传裁方压缩 / 图片 URL），支持仅对当前对话生效 |
| Prompt 模板 | 输入框 `/` 唤起（↑↓ 选择），内置 6 模板，设置里可增删 |
| Token 用量条 | 估算上下文用量（≈ CJK 1字/token、其余 4字符/token），70%/90% 变色预警，窗口大小可调 |
| 通知 | 页面在后台时生成完成弹系统通知 + 提示音 |
| 主题 | 明暗（深/浅/跟随系统）× 配色（**黑白 DSH 风格（默认）** / 极光紫 / 深海蓝 / 翡翠绿 / 琥珀橙 / 樱粉）双维度 |
| 阅读体验 | 正文字号（小/标准/大）、消息密度（紧凑/标准/宽松）、快捷键面板（`?`） |
| 数据 | **JSON 全量备份/恢复** + **WebDAV 同步**；**应用锁**（AES-GCM + PBKDF2 加密本地数据） |
| PWA | 可安装到桌面、Service Worker 离线可用（http(s) 下） |
| 移动端 | 响应式布局：侧栏抽屉、底部弹层、触屏操作常显、刘海屏安全区、防 iOS 输入缩放 |
| 隐私 | API Key 与对话只存浏览器 localStorage，不经过任何服务器 |

## 🚀 使用

无需安装依赖、无需构建：

**方式一（推荐）**：起一个静态服务器

```powershell
# 在 lumina-chat 目录下
python -m http.server 8080
# 然后浏览器打开 http://localhost:8080
```

**方式二**：直接双击 `index.html` 用浏览器打开（纯静态，file:// 即可运行）。

### 三步开始

1. **添加供应商** —— 侧边栏左下角「供应商」→「添加供应商」，填名称、Base URL、API Key。
2. **获取模型** —— 点「获取模型」，弹窗中勾选需要的模型（可搜索、全选），回到表单点「保存供应商」。
3. **开始聊天** —— 右上角选择模型，输入消息，Enter 发送（Shift+Enter 换行）。

### 常见 Base URL 示例

| 供应商 | Base URL |
| --- | --- |
| DeepSeek | `https://api.deepseek.com/v1` |
| OpenAI | `https://api.openai.com/v1` |
| Moonshot | `https://api.moonshot.cn/v1` |
| 智谱 GLM | `https://open.bigmodel.cn/api/paas/v4` |
| 硅基流动 | `https://api.siliconflow.cn/v1` |
| 本地 Ollama | `http://localhost:11434/v1` |

> Base URL 带不带 `/v1` 都可以，客户端会自动尝试 `/models` 与 `/v1/models`（聊天同理）。

## 📁 结构

```
lumina-chat/
├── index.html              # 页面骨架（布局、全部弹窗）
├── css/style.css           # 主题（设计 token + 组件样式，双维度主题）
├── js/
│   ├── markdown.js         # 零依赖 Markdown 渲染（LaTeX/Mermaid 钩子、代码块折叠）
│   ├── store.js            # localStorage 状态层（备份恢复、AES-GCM 应用锁）
│   ├── api.js              # OpenAI 兼容客户端（模型探测 / SSE / 多 Key 轮换）
│   └── app.js              # 界面逻辑（聊天/语音/分享图片/PWA 等）
├── assets/
│   ├── manifest.webmanifest # PWA 清单
│   ├── icon.svg             # 应用图标（矢量）
│   ├── make-icons.html      # 图标生成器（打开下载 icon-192/512.png 放同目录）
│   ├── icon-192.png         # PWA 安装图标（运行生成器得到）
│   └── icon-512.png         # 同上
├── sw.js                   # Service Worker（离线缓存；必须留根目录——作用域限制）
└── test/smoke.js           # 冒烟测试（node test/smoke.js）
```

## 🎨 设计参考

界面主题借鉴了 GitHub 上几个优秀的开源项目的设计语言（仅设计思路，代码全部原创手写）：

- [LobeHub Design System](https://github.com/CLOUDDOMEALPINEAPEX/lobehub/blob/canary/DESIGN.dark.md) —— 暗色主题的语义化 token 体系：纯黑画布 `#000` → 容器 `#0d0d0d` → 抬高层 `#1a1a1a`，灰阶文本 `#fff / #aaa / #6f6f6f`，半透明白色描边与填充，间距 4/8/12/16/20/24/32、圆角 4/6/8/12。
- [celestia-ui](https://github.com/jasl/celestia-ui) —— 紫 / 青渐变 + 玻璃拟态（glassmorphism）的氛围感。
- [ChatGPT-Next-Web](https://github.com/ChatGPT-Next-Web/ChatGPT-Next-Web)、[ai-chat-ui](https://github.com/thakurcoderz/ai-chat-ui) —— 侧栏会话列表 + 居中对话流的布局与交互范式。
- [dsh-codex-effort-slider](https://github.com/Microqian2th/dsh-codex-effort-slider) —— 推理等级滑条的视觉与交互规格：蓝 `#4d93f8` → 紫罗兰 `#9333ea` → 深紫 `#4c1d95` 的"通电"填充、能量层（星云+扫光）、22 颗确定性星尘（黄金比相位/乱序高度/±8% 时长差）、旋钮直径=轨道高、拖动跨档即时切换。

## ⚠️ 已知限制

- 浏览器直连接口，要求服务商支持 CORS（上表主流服务商都支持）。若某服务商禁止跨域，可用反向代理中转。
- API Key 保存在 localStorage，仅适合个人本机使用；请勿部署到公网共享。建议开启**应用锁**（设置 → 应用锁）。
- **WebDAV 同步**需要服务端允许 CORS；被拦截时请改用本地 JSON 备份。
- **语音输入**依赖浏览器 Web Speech（推荐 Chrome/Edge，且需 localhost/https，`file://` 下麦克风会被拒绝）。
- **PWA 安装三步**：① 打开 `assets/make-icons.html`，下载 `icon-192.png` 与 `icon-512.png` 存到 `assets/`（我无法直接写二进制文件，图标需这样生成一次）；② `python -m http.server 8080` 后用 **`http://localhost:8080`** 访问（`file://` 双击打开永远没有安装提示，浏览器安全限制）；③ 页面右下方出现「安装」横幅，点安装即可（Chrome 也可能显示在地址栏右侧）。LaTeX / Mermaid / 二维码走 CDN，离线时优雅降级。
- **应用锁**忘记口令无法找回（本地 AES-GCM 加密），启用前请先导出备份。

## 🧪 测试

```powershell
node test/smoke.js
```

覆盖：Markdown 渲染（XSS 转义、代码高亮、折叠块、HTML 预览按钮、Mermaid 容器、表格/列表/嵌套）、API 端点推导与多 Key 计数、Store 状态层（含备份恢复）。
