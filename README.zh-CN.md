# Overleaf Annotator（简体中文）

[![在线交互演示](https://img.shields.io/badge/在线体验-PDF_版本对比_Demo-2563eb)](https://kalopers.github.io/overleaf-annotator/?lang=zh)
[![License: MITNC-1.0](https://img.shields.io/badge/License-MITNC--1.0-red.svg)](LICENSE)
[![Overleaf CE](https://img.shields.io/badge/Overleaf%20CE-6.3.4-47A141.svg)](https://github.com/overleaf/overleaf)
[![Python CLI](https://img.shields.io/badge/CLI-Python%203.10%2B%20stdlib-3776AB.svg)](cli/ol_comments.py)

**面向自托管 Overleaf CE 的可视化批注与左右对照 PDF Diff 工具 — 在论文图、字、源码上随手批注，直观比对任意两次编译的 PDF 改动，并一键把高清截图交给本地 AI Coding Agent 精准改稿。**

**[✨ 在线试玩 PDF Diff 交互演示](https://kalopers.github.io/overleaf-annotator/?lang=zh)** · **[English README](README.md)** · **[接入现有 Overleaf CE 部署](docs/INTEGRATION.md)**

![Overleaf Annotator 悬浮批注抽屉](docs/assets/hero-drawer.png)

---

## 左右对照 PDF & TeX 版本对比（Version Diff）

> **[✨ 点击直接打开在线交互 Demo →](https://kalopers.github.io/overleaf-annotator/?lang=zh)**
> 纯浏览器本地运行、免登录 —— 可直接试玩划词、在图上拖框批注、开关**图形差异（Visual Hints）**与 **TeX 源码 Diff**，以及 `Ctrl/Cmd + 滚轮` 缩放。

![左右对照 PDF 版本对比与图形差异](docs/assets/pdf-diff-zh-overview.png)

- **任意两个编译版本左右对照**：在清晰可选字的矢量 PDF 上直接标出红删绿增的词级改动，支持双栏同步滚动，以及 **`Ctrl/Cmd + 滚轮`** 顺滑缩放（放大缩小不跑页）。
- **单栏 / 双栏学术模板全适配**：自动识别 **NeurIPS / ICLR / ACL / IEEE / arXiv** 等单双栏排版，自动忽略变动中的审稿边栏行号与页码，只聚焦正文改动。
- **图表变化与 `.tex` 源码同屏核对**：开启 **图形差异** 自动框出插图、表格与公式的视觉变动；右侧一键切换 **TeX 源码 Diff**，边看成品 PDF 边核对底层 LaTeX 修改。
- **在 Diff 页面直接写批注**：可在旧版 / 新版 PDF 上直接划词或拖框评论，支持 `Ctrl+V` 贴参考图，并按版本清晰区分已解决与待处理批注。

![PDF 版本对比联动 Overleaf TeX 源码 Diff](docs/assets/pdf-diff-zh-tex.png)

---

## 在 Overleaf 内零摩擦可视化批注

- **图表与空白处直接拖框**：在 PDF 图表或空白区左键拖拽画框（按 `B` 键可强制跨文字框选），自动附带高清裁剪图 + 带红框整页上下文图，彻底告别“第 3 页右栏图里那条红线往左挪一点”。
- **PDF 划词自动定位 `.tex` 行号**：正常划选 PDF 文字写批注，自动通过 SyncTeX 反查对应的 `.tex` 文件和行号。
- **图片文件 & LaTeX 源码直标 + 贴图**：可在 `.png`/`.jpg` 图片上直接画框、选中 `.tex` 代码行批注，也支持 `Ctrl+V` 把参考截图粘进评论。
- **高频改稿顺手体验**：评论弹窗支持自由拖拽并 **Pin 固定位置**（连续划词不丢草稿），支持卡片内折叠追评、一键隐藏全部框线（`👁`）清爽阅读，以及 **`EN / 中文`** 实时切换。

<table>
  <tr>
    <td><img src="docs/assets/composer-pinned.png" alt="拖拽与固定位置弹窗" /></td>
    <td><img src="docs/assets/nested-boxes.png" alt="嵌套框高亮与角标避让" /></td>
  </tr>
  <tr>
    <td align="center"><em>弹窗自由拖拽 + Pin 固定 + 裁剪预览与 Ctrl+V 参考截图</em></td>
    <td align="center"><em>嵌套框不打架：拖拽穿透画新框、悬停聚焦与角标智能避让</em></td>
  </tr>
</table>

---

## 多人协作、盲审模式与版本溯源

- **重编译后批注不漂移、不丢失**：论文改完重新编译后，批注自动跟随文字重定位；若原文已被大幅重写，旧批注仍以虚线框安全保留，点 **`View in Diff`** 一键回看改动前后。
- **盲审隔离与私密草稿**：支持把批注设为仅自己可见的私密草稿，或在 CLI 中用 `--mine` 只拉取和处理本人的批注。
- **多人近实时同步 & 只读保护**：合著者新增批注或标记解决后，其余人的页面数秒内自动更新；Overleaf 只读协作者仅可查看与导出，无法误改数据。
- **悬浮抽屉零挤压**：独立悬浮层叠加在页面上，完全不挤压 Overleaf 原有的文件树、代码与 PDF 三栏空间。

---

## 一条命令交给 AI 改稿（CLI & Agent Skill）

[`cli/ol_comments.py`](cli/ol_comments.py) 仅依赖 **Python 3.10+ 标准库**（支持 Linux / macOS / Windows）：

```bash
pip install ./cli
# 或直接从 GitHub 安装：
uv tool install "git+https://github.com/Kalopers/overleaf-annotator.git#subdirectory=cli"
```

在 Overleaf 抽屉底部生成 CLI Token（或复用 `overleaf-sync` 的 `.olauth`），然后即可走完改稿闭环：

```bash
# 1. 工作区绑定一次（--out 建议放在 Overleaf 同步目录之外）
ol-comments init --url https://overleaf.example.com --token olc_xxxx --out ../ol-comments-inbox
# 或直接复用 .olauth：
ol-comments init --auth-file ~/.olauth --out ../ol-comments-inbox

# 2. 拉取 inbox.md + 高清 crops/ + context/ + refs/（--copy 复制给 AI 的提示词；--mine 仅看本人）
ol-comments pull --copy

# 3. 改完推送后一键标记已解决（浏览器标签页数秒内自动刷新）
ol-comments resolve c01 c02 --note "已按参考色板调整 Figure 1 并精简 Abstract"
```

- **开箱即用 Agent Skill**：将 [`skills/overleaf-annotator/SKILL.md`](skills/overleaf-annotator/SKILL.md) 放入 Antigravity / Claude Code / Cursor，即可自动完成 `ols -r` → `ol-comments pull` → 看图改稿 → `ol-comments resolve`。
- **原生联动 `overleaf-sync` (`ols`)**：`ols-comments` 自动读取 `OLS_*` 环境变量与 `.olauth`，无需维护额外配置文件。

---

## 快速部署（Docker Compose）

> 已有 Overleaf CE 6.x 实例？直接查看 **[docs/INTEGRATION.md](docs/INTEGRATION.md)**，无需重编前端、不改动现有数据即可挂载。

```bash
git clone https://github.com/Kalopers/overleaf-annotator.git
cd overleaf-annotator
cp .env.example .env
docker compose up -d --build
```

创建管理员账号（明文 `http://127.0.0.1` 调试时请保持 `.env` 中 `OVERLEAF_SECURE_COOKIE` 注释状态）：

```bash
docker compose exec overleaf /bin/bash -ce "cd /overleaf/services/web && node modules/server-ce-scripts/scripts/create-user --admin --email=you@example.com"
```

部署完成后，每个实例也内置了免登录沙盒入口 `/_annotator/demo`（如 `https://overleaf.example.com/_annotator/demo`）。

---

## 架构与技术细节

```mermaid
flowchart LR
  UI["Overleaf IDE + overlay.js / diff.html"] -- "Cookie /_annotator/*" --> Nginx["Overleaf Nginx (:80)"]
  Nginx -- "Proxy" --> Sidecar["FastAPI + SQLite + PyMuPDF / pypdfium2"]
  Sidecar -- "Auth & PDF fetch" --> Nginx
  CLI["ol-comments / ols-comments"] -- "Bearer Token / .olauth" --> Nginx
  CLI -- "inbox.md + crops/ + context/" --> Agent["AI Coding Agent"]
```

<details>
<summary><strong>展开查看底层实现与安全机制（渲染、Diff 引擎、同步与鉴权）</strong></summary>

- **矢量 PDF Diff 与高清裁剪**：Diff 页使用本地打包的 `pdfjs-dist` 进行 HiDPI `<canvas>` + 可选 `.textLayer` 渲染；PDF 框选批注在服务端通过 `pypdfium2` 自动升级为 **260 DPI 无损 PNG 裁剪图** + **150 DPI 红框整页 JPEG 上下文图**。
- **版式感知 Diff 引擎（`v2`）**：结合确定性逐页哈希（`ph1:`）跳过未改动页面、单/双栏自动识别、基于正文包络自适应滤除 ACL / NeurIPS / ICLR 审稿行号与页眉/页脚/角落页码、断词连字符合并、跨页词级对齐，以及遮罩文字后的 RGB 网格视觉差异检测。
- **零 Webpack 重构**：通过 2 行 Pug 模板原生 `nonce` 注入 Overleaf CE（完全兼容 `strict-dynamic` CSP）。
- **兼容 Cloudflare Tunnel 的轻量同步**：基于 `revision` + `ETag` / `If-None-Match`（兼容 `W/` 弱标签 `304`），切回标签页与前台可见时静默同步。
- **严格权限隔离**：网页端复用 Overleaf 同源 Cookie，CLI 使用加盐哈希作用域 Token（所有接口与资源无权均返回 `401/403`）；Overleaf `readOnly` 只读协作者仅允许 `GET`，写操作一律拦截返回 `403 Read-only access`。

</details>

## 致谢

- 本项目的可视化批注卡片与本地 AI Coding Agent 改稿闭环灵感源自 **Google Antigravity (AGY)**。
- 基于开源的 [Overleaf Community Edition](https://github.com/overleaf/overleaf)、[PDF.js](https://mozilla.github.io/pdf.js/) 与 [pypdfium2](https://github.com/pypdfium2-team/pypdfium2) 构建。

## 开源协议

MIT + NO CLAUDE License（`MITNC-1.0` / `LicenseRef-MITNC-1.0`）© 2026 Overleaf Annotator Contributors — 面向除 Anthropic, PBC 及其关联方以外的所有个人与组织按 MIT 宽松条款授权，详见 [LICENSE](LICENSE)。
