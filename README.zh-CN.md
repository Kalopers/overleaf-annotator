# Overleaf Annotator（简体中文）

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Overleaf CE](https://img.shields.io/badge/Overleaf%20CE-6.3.4-47A141.svg)](https://github.com/overleaf/overleaf)
[![Python CLI](https://img.shields.io/badge/CLI-Python%203.10%2B%20stdlib-3776AB.svg)](cli/ol_comments.py)

**面向自托管 Overleaf CE 的全能可视化批注系统 — 1:1 面向论文精修与本地 AI Coding Agent 闭环。**

支持在 Overleaf 内直接进行 **PDF 框选（自动 260 DPI 高清重渲染）+ PDF 划词（含 SyncTeX 反查）+ 图片文件框选 + `.tex` 源码选中 + `Ctrl+V` 参考截图粘贴**，并配套跨平台零依赖本地 CLI（`ol-comments` / `ols-comments`），一键把批注与高清裁剪图/红框上下文图拉取到本地供 AI 读图修改并回写已解决状态。

**[English README](README.md)** · **[集成到现有 Overleaf CE 部署](docs/INTEGRATION.md)**

![Overleaf Annotator 悬浮批注抽屉](docs/assets/hero-drawer.png)

---

## 核心特性

1. **四种统一批注锚点 + 参考图粘贴**
   - **PDF 框选（`pdf_region`）**：默认普通模式下在非文字区域（图表/插图/空白边距）直接鼠标左键拖拽即可自动画框；顶部「框选批注」按钮（快捷键 `B`）支持强制跨文字起手框选并持久记忆。后端采用 Apache-2.0/BSD 协议的 **`pypdfium2`** 自动以 **260 DPI** 重渲染无损 PNG 局部特写图（低缩放 65%–75% 依然锐利清晰），并生成 **150 DPI 带红框的整页 JPEG 上下文图** 供 AI 精确定位。
   - **PDF 划词（`pdf_text`）**：像普通阅读器一样划选文字自动浮现 `+ Comment`，不干扰双击 SyncTeX；自动通过 Overleaf SyncTeX 反查 `.tex` 文件与行号（失败时平滑降级为页码 + 摘录）。
   - **图片文件框选（`image_file`）**：打开 `.png/.jpg/.jpeg/.webp` 文件后无需切换模式，直接左键拖拽画框并双存 `crop.png` + `context.jpg`。
   - **`.tex` 源码选中（`tex_selection`）**：在 CodeMirror 6 编辑器中选中代码行，自动抓取文件路径、起止行号与上下文。
   - **参考图粘贴（`Ctrl+V`）**：在评论框直接粘贴参考截图，前端自动缩放至长边 `<= 1600px` JPEG 瞬时上传。
2. **极低摩擦的交互打磨**
   - **批注弹窗自由拖拽 + 冻结位置（Pin）**：按住标题栏可拖拽至视口任意位置；点击图钉按钮开启会话级固定位置（`sessionStorage`），后续连续框选/划词在原地无缝更新预览与元数据并保留未提交草稿，提交后停留在原地进入轻量空态方便连续审稿。
   - **重叠 / 嵌套框防冲突**：在已有旧框内拖拽位移 `>= 6px` 自动穿透起手画新框，短点（`< 6px`）才选中旧框；小框按面积反比自动置顶；悬停或选中某条时高亮置顶并淡化其余框；角标距离 `< 24px` 时自动错位到不同角落避免互压。
   - **悬浮覆层抽屉（0 重排）**：默认收起为右下角角标，点开为悬浮抽屉，不挤压 Overleaf 三栏布局。
   - **乐观更新 + 严苛 IME 兼容 + 重编译防错位**：点击提交瞬时响应（含 1280×1707 参考图实测中位耗时约 60ms）；完整校验 `!e.isComposing` 防止中文输入法误提交；删除支持 5 秒 `Undo` 撤回；重编译检测构建指纹变化后自动隐藏旧版画布框并标记“较早编译版本”。
3. **多人近实时自动同步（兼容 Cloudflare Tunnel）**
   - 后端维护项目级自增 `revision`，为评论列表返回 `ETag` 并支持 `If-None-Match`（兼容代理弱化后的 `W/` 标签）命中返回 `304 Not Modified`。
   - 前端仅在标签页可见时每 5 秒静默轮询，切回窗口（`focus` / `visibilitychange`）立即同步，且在画框/拖拽/行内编辑期间自动跳过不打断操作；协作者新增评论或本地 CLI `resolve` 后网页端自动无感更新。
4. **零摩擦本地 CLI 与 `overleaf-sync` (`ols`) 解耦插件协议**
   - 仅依赖 Python 3.10+ 标准库，支持 Linux / macOS / Windows（提供 `ol-comments` / `ols-comments` 及 `.bat` 包装脚本）。
   - 支持完全独立运行（`.ol-comments.json` + 自动识别 `.olsync-state.json`），同时原生支持 `OLS_PROJECT_ID`、`OLS_PROJECT_NAME`、`OLS_SERVER_URL`、`OLS_AUTH_FILE`（支持 API Token 与 Overleaf Cookie 两种认证）、`OLS_LOCAL_PATH` 环境变量，自动将拉取目录放到同步目录之外，避免被 `ols` 误上传回 Overleaf。

<table>
  <tr>
    <td><img src="docs/assets/composer-pinned.png" alt="拖拽与固定位置弹窗" /></td>
    <td><img src="docs/assets/nested-boxes.png" alt="嵌套框高亮与角标避让" /></td>
  </tr>
  <tr>
    <td align="center"><em>弹窗自由拖拽 + Pin 固定位置 + 裁剪预览与 Ctrl+V 参考图</em></td>
    <td align="center"><em>嵌套框拖拽穿透、小框置顶、悬停聚焦与角标自动错位</em></td>
  </tr>
</table>

---

## 3 分钟自托管部署

> 如果你已经有运行中的 Overleaf CE 6.x 实例，请直接参考 **[现有部署集成指南](docs/INTEGRATION.md)**。

```bash
git clone https://github.com/Kalopers/overleaf-annotator.git
cd overleaf-annotator
cp .env.example .env
# 按需修改 .env 中的 OVERLEAF_PORT / OVERLEAF_SITE_URL
docker compose up -d --build
```

检查健康状态：

```bash
curl -s http://127.0.0.1:8080/_annotator/api/health
# {"status":"ok"}
```

创建首个 Overleaf 管理员账号：

```bash
docker compose exec overleaf /bin/bash -ce "cd /overleaf/services/web && node modules/server-ce-scripts/scripts/create-user --admin --email=you@example.com"
```

> **HTTP 本地测试提示**：仅在 `http://127.0.0.1` 调试时请保持 `.env` 中 `OVERLEAF_SECURE_COOKIE` 处于注释状态（Overleaf 会把任意非空字符串包括 `false` 当作开启 Secure Cookie，导致明文 HTTP 登录报 CSRF 错误）；挂在 HTTPS 反代后请取消注释启用。

---

## 本地 CLI 与 AI Coding Agent 闭环

1. 在 Overleaf 项目的 **Comments** 抽屉底部点击 **「CLI Token 设置」** 生成个人 Token（后端仅存加盐哈希，可随时吊销）。
2. 在本地论文工作区绑定一次（注意 `--out` 放在同步目录外）：

```bash
ol-comments init --url https://overleaf.example.com --token olc_xxxxxxxx --out ../ol-comments-inbox
```

3. 后续在工作区零参数执行：

```bash
ol-comments pull
ol-comments list --status open
ol-comments resolve c01 c02 --note "已按高清裁剪图调整 Figure 1 字体并同步"
```

拉取产物（`inbox.md`、`inbox.json`、`crops/`、`context/`、`refs/`）直接包含本地正斜杠绝对路径，可直接交给本地 AI Coding Agent（如 Antigravity / Claude Code / Codex / Cursor）读图定位、改写 `.tex` / 绘图代码并自动回写已解决状态。

---

## 安全模型与开源协议

- **网页端零额外登录**：同源 `/_annotator/api/*` 透传 Overleaf Session Cookie，由 Sidecar 向内网 Overleaf 实时校验当前用户与项目访问权限（短 TTL 缓存），无权一律返回 `401/403`（含所有图片资源接口）。
- **CSP `strict-dynamic` 合规**：通过 2 行 Pug 模板补丁携带 Overleaf 原生 `nonce=scriptNonce` 注入静态脚本，无需重编译 Webpack，0 CSP 报错。
- **纯净 MIT 许可**：无任何 AGPL 传染依赖（PDF 渲染使用 Apache-2.0/BSD 许可的 `pypdfium2`），详见 [LICENSE](LICENSE)。
