# Overleaf Annotator（简体中文）

[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)
[![Overleaf CE](https://img.shields.io/badge/Overleaf%20CE-6.3.4-47A141.svg)](https://github.com/overleaf/overleaf)
[![Python CLI](https://img.shields.io/badge/CLI-Python%203.10%2B%20stdlib-3776AB.svg)](cli/ol_comments.py)

**面向自托管 Overleaf CE 的全能可视化批注系统 — 服务人类合著者与本地 AI Coding Agent 改稿闭环。**

**[English README](README.md)** · **[集成到现有 Overleaf CE 部署](docs/INTEGRATION.md)**

![Overleaf Annotator 悬浮批注抽屉](docs/assets/hero-drawer.png)

## 核心特性

- **四类批注锚点 + 参考图粘贴**：
  - **PDF 框选（`pdf_region`）**：非文字区直接左键拖拽画框（`B` 键可切换强制跨文字框选）；后端用 **`pypdfium2`**（Apache-2.0/BSD）自动以 **260 DPI** 重渲染无损 PNG 裁剪图 + **150 DPI 带红框整页 JPEG 上下文图**。
  - **PDF 划词（`pdf_text`）**：正常划选文字写批注，自动反查 SyncTeX `.tex` 文件与行号（失败平滑降级），不干扰双击跳转。
  - **图片文件框选（`image_file`）**：打开 `.png`/`.jpg`/`.webp` 直接拖拽画框，双存裁剪图与上下文图。
  - **`.tex` 源码选中（`tex_selection`）**：选中代码抓取文件名、起止行号与上下文；支持 **`Ctrl+V` 粘贴参考截图**。
- **双栏对照 PDF 版本对比（Side-by-Side PDF Version Diff）**：
  - **本地 `pdfjs-dist` 矢量渲染与可选文本**：清晰矢量双栏预览、同步滚动与文本自由划选，支持 **`Ctrl/Cmd + 滚轮` 顺滑缩放**并保持阅读锚点不跳动。
  - **单/双栏自动识别与自适应行号过滤**：自动区分单栏与双栏论文（兼顾 NeurIPS / ICLR / arXiv `article` 与 ACL / IEEE），基于正文包络自适应滤除审稿边栏行号与页眉/页脚/角落页码，避免误报与跨区乱序。
  - **图形/公式 Visual Hints & TeX Unified Diff**：除词级增删高亮外，自动标记图表与公式像素差异，并在右侧抽屉集成 Overleaf History **TeX 源码 Unified Diff**。
  - **Diff 页内直接批注**：支持在 `BASE` / `HEAD` 页面直接划词或智能拖框评论，配备**可拖动 + 图钉冻结的 Composer** 与 **`Ctrl+V` 参考截图粘贴**。
- **确定性逐页哈希与版本感知批注（Deterministic Page Hashing）**：以确定性逐页内容哈希（`ph1:`）替代易变 `buildId`，支持重编译后跨版本自动重定位（自动忽略 ACL / NeurIPS / ICLR 边栏行号），过期锚点以虚线框安全保留并支持一键 **`View in Diff`** 溯源。
- **盲审隔离模式（Isolation / Blind Review Mode）**：支持盲审视图隔离、仅作者可见的**私密草稿（Private Drafts）**，以及 CLI 全命令（`pull` / `list` / `resolve`）的 `--mine` 过滤。
- **内置免登录交互演示页（Built-in Interactive Demo）**：直接访问 **`/_annotator/demo`**（如 `https://overleaf.example.com/_annotator/demo`）即可免登录体验完整双栏 PDF Diff、图形差异、TeX Diff 与本地沙盒批注，零后端写库。
- **低摩擦审稿交互**：
  - **弹窗拖拽 + Pin 固定位置**：固定后连续框选/划词原地复用弹窗并保留未提交草稿，提交后停在原地进入轻量空态。
  - **轻量折叠追评（Replies）**：无回复时零占位，悬停卡片一键追评，自动参与 `ETag/304` 同步并导出到 `inbox.md`。
  - **嵌套框防冲突 + 一键清屏（👁）**：旧框内拖拽 `>= 6px` 自动穿透画新框、小框置顶、悬停聚焦、相邻角标错位；抽屉顶栏一键隐藏/显示画布选区框。
  - **悬浮抽屉 0 重排 & 中英双语（`EN/中`）**：不挤压 Overleaf 三栏；按页面/浏览器语言自动适配 `en`/`zh` 并支持一键切换；IME 防误提交、5 秒 `Undo`、重编译自动版本追踪与重定位。
  - **多人近实时自动同步（兼容 Cloudflare Tunnel）**：基于 `revision` + `ETag` / `If-None-Match`（兼容 `W/` 弱标签 `304`），页面可见时每 5 秒及切回窗口静默同步。
- **零 Webpack 重构 & 安全隔离**：2 行 Pug 模板原生 `nonce` 注入（0 CSP 报错）；网页端复用 Overleaf Cookie 鉴权，CLI 使用加盐哈希作用域 Token（无权一律 `401/403`）。Overleaf `readOnly` 只读协作者（及其生成的 Token）仅允许查看与导出（`GET`），写接口严格拦截并返回 `403 Read-only access`。

<table>
  <tr>
    <td><img src="docs/assets/composer-pinned.png" alt="拖拽与固定位置弹窗" /></td>
    <td><img src="docs/assets/nested-boxes.png" alt="嵌套框高亮与角标避让" /></td>
  </tr>
  <tr>
    <td align="center"><em>弹窗自由拖拽 + Pin 固定 + 裁剪预览与 Ctrl+V 参考图</em></td>
    <td align="center"><em>嵌套框拖拽穿透、小框置顶、悬停聚焦与角标错位</em></td>
  </tr>
</table>

## 快速部署（Docker Compose）

> 已有 Overleaf CE 6.x 实例？直接查看 **[docs/INTEGRATION.md](docs/INTEGRATION.md)**。

```bash
git clone https://github.com/Kalopers/overleaf-annotator.git
cd overleaf-annotator
cp .env.example .env
docker compose up -d --build
```

创建管理员账号（明文 `http://127.0.0.1` 调试时请保持 `.env` 中 `OVERLEAF_SECURE_COOKIE` 处于注释状态）：

```bash
docker compose exec overleaf /bin/bash -ce "cd /overleaf/services/web && node modules/server-ce-scripts/scripts/create-user --admin --email=you@example.com"
```

## 本地 CLI 与 AI 改稿闭环

[`cli/ol_comments.py`](cli/ol_comments.py) 仅依赖 **Python 3.10+ 标准库**（支持 Linux / macOS / Windows），可直接用 `pip` 或 `uv` 安装：

```bash
pip install ./cli
# 或直接从 GitHub 安装：uv tool install "git+https://github.com/Kalopers/overleaf-annotator.git#subdirectory=cli"
```

在 Overleaf 抽屉底部生成 CLI Token（或用 `--auth-file` 直接复用 `overleaf-sync` 的 `.olauth`），然后执行：

```bash
# 工作区绑定一次（--out 放在同步目录外，避免被上传回 Overleaf）
ol-comments init --url https://overleaf.example.com --token olc_xxxx --out ../ol-comments-inbox
# 或复用 .olauth（自动读取 server 与 cookies）
ol-comments init --auth-file ~/.olauth --out ../ol-comments-inbox

# 零参数拉取 inbox.md + 高清 crops/ + context/ + refs/（--copy 复制 AI 提示词；--mine 仅看本人批注）
ol-comments pull --copy

# 改完回写解决状态（打开的浏览器标签页数秒内自动同步更新）
ol-comments resolve c01 c02 --note "已按高清裁剪图调整 Figure 1 并同步"
```

- **免登录交互演示**：部署完成后可直接打开 `https://overleaf.example.com/_annotator/demo`，无需登录即可在浏览器本地沙盒体验 PDF Version Diff、Visual Hints、TeX Diff 与划词/拖框批注（不写入数据库）。

- **开箱即用 Agent Skill**：将 [`skills/overleaf-annotator/SKILL.md`](skills/overleaf-annotator/SKILL.md) 放入 Antigravity / Claude Code / Cursor 的 skills 目录，即可自动完成 `ols -r` → `ol-comments pull` → 读图改稿 → `ol-comments resolve` 全闭环。
- **解耦 `overleaf-sync` (`ols`) 插件协议**：`ols-comments` 原生读取 `OLS_SERVER_URL`、`OLS_PROJECT_ID`、`OLS_PROJECT_NAME`、`OLS_LOCAL_PATH`（默认输出至同步目录外）与 `OLS_AUTH_FILE`（支持 API Token 与 `.olauth` JSON），无需 `.ol-comments.json`。

## 致谢

- 本项目的核心交互灵感与审稿闭环理念（极简可视化 `File Comments` 卡片 + 本地 AI Coding Agent 改稿闭环）源自 **Google Antigravity (AGY)**。
- 基于开源的 [Overleaf Community Edition](https://github.com/overleaf/overleaf) 与 Apache-2.0 / BSD 许可的 [pypdfium2](https://github.com/pypdfium2-team/pypdfium2) 构建。

## 开源协议

MIT + NO CLAUDE License（`MITNC-1.0` / `LicenseRef-MITNC-1.0`）© 2026 Overleaf Annotator Contributors — 面向除 Anthropic, PBC 及其关联方以外的所有个人与组织按 MIT 宽松条款授权，详见 [LICENSE](LICENSE)。
