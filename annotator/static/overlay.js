(() => {
  'use strict';

  if (window.__overleafAnnotatorLoaded) return;
  window.__overleafAnnotatorLoaded = true;

  const API_BASE = '/_annotator/api';
  const BOX_MODE_STORAGE_KEY = 'ola:boxMode:v1';
  const COMPOSER_PIN_STORAGE_KEY = 'ola:composerPin:v1';
  const LANG_STORAGE_KEY = 'ola:lang:v1';
  const HIDE_OVERLAYS_STORAGE_KEY = 'ola:hideOverlays:v1';
  const ISOLATION_STORAGE_PREFIX = 'ola:isolation:v1:';
  const REF_MAX_SIDE = 1600;
  const SMART_DRAG_THRESHOLD_PX = 8;
  const PIN_DRAG_PASSTHROUGH_PX = 6;
  const TAG_COLLISION_DIST_PX = 24;

  // ---------------------------------------------------------------------------
  // Lightweight i18n (en / zh auto-detect + manual toggle)
  // ---------------------------------------------------------------------------
  const I18N = {
    en: {
      justNow: 'just now',
      minsAgo: '{n}m ago',
      hrsAgo: '{n}h ago',
      undo: 'Undo',
      commentBtn: 'Comment',
      composerPinnedTitle: 'Composer Pinned',
      composerPdfRegion: 'PDF Box · Page {page}',
      composerPdfText: 'PDF Text · Page {page}',
      composerImageFile: 'Image Box · {file}',
      composerTexSel: 'Source · {file} L{range}',
      composerNewTitle: 'New Comment',
      maxRefsToast: 'Up to 10 reference images per comment',
      removeRefTitle: 'Remove reference image',
      composerPlaceholder: 'Write a review comment… (Ctrl+V to paste reference screenshot)',
      composerIdlePlaceholder: 'Draw a box or select text to start another (you can draft text first)…',
      addCommentBtn: 'Add Comment',
      addedPrefix: 'Added {id}',
      idleSuffix: ' · Draw a box or select text to add another',
      commentWord: 'comment',
      needSelectionToast: 'Draw a box or select text before submitting (draft preserved)',
      savingAuthor: 'Saving…',
      addedToast: 'Added comment {id}',
      saveFailed: 'Save failed: {msg}',
      pinTitleOn: 'Position pinned (click to unpin and follow selection)',
      pinTitleOff: 'Pin popover position (keep future comments anchored here)',
      unpinnedToast: 'Unpinned composer — following selection',
      pinnedToast: 'Composer position pinned',
      dragHeaderTitle: 'Drag to move composer',
      closeEscTitle: 'Close (Esc)',
      addRefTitle: 'Attach reference screenshot (or Ctrl+V)',
      composerHint: 'Enter to submit · Ctrl+V image',
      cancel: 'Cancel',
      save: 'Save',
      send: 'Reply',
      boxBannerText: 'Forced box mode · Drag anywhere (including over text) · Esc to exit',
      exit: 'Exit',
      boxBtnTitle: 'Forced box mode (draw over text, shortcut B; in normal mode drag directly on figures/margins)',
      boxBtnLabel: 'Box Select',
      noCanvasToast: 'Canvas not rendered yet, please try again',
      captureFailed: 'Region capture failed: {msg}',
      imageDragHint: 'Drag to box-annotate',
      cropLabel: 'Crop',
      contextLabel: 'Context',
      imagePreviewTitle: 'Image Preview',
      launcherTitle: 'Open Comments Drawer',
      refreshTitle: 'Refresh comments',
      hideOverlaysTitle: 'Hide canvas boxes',
      showOverlaysTitle: 'Show canvas boxes',
      overlaysHiddenToast: 'Canvas boxes hidden',
      overlaysShownToast: 'Canvas boxes shown',
      langSwitchTitle: 'Switch language (EN / 中文)',
      langToggleLabel: '中',
      readOnlyBadge: 'Read-only',
      backToList: '← Back to comments',
      cliTokenMgmt: 'CLI Tokens',
      scopeAll: 'All',
      scopeCurrent: 'Current View',
      groupPdfPage: 'PDF · Page {page}',
      groupImage: 'Image · {file}',
      groupSource: 'Source · {file}',
      updatedToast: 'Updated {id}',
      updateFailed: 'Update failed: {msg}',
      staleBuild: 'Outdated',
      relocatedBuild: 'Relocated',
      viewInDiffBtn: 'View in Diff',
      outdatedHiddenToast: '{id} belongs to an older PDF version (page changed — hidden on new canvas)',
      editTitle: 'Edit',
      replyTitle: 'Reply',
      resolveTitle: 'Mark resolved',
      reopenTitle: 'Reopen',
      resolvedToast: 'Resolved {id}',
      reopenedToast: 'Reopened {id}',
      actionFailed: 'Action failed: {msg}',
      deleteTitle: 'Delete',
      deletedToast: 'Deleted {id}',
      restoredToast: 'Restored {id}',
      undoFailed: 'Undo failed: {msg}',
      deleteFailed: 'Delete failed: {msg}',
      clickCropTitle: 'Click to view full crop & context',
      pdfPageShort: 'PDF Page {page}',
      clickRefTitle: 'Click to view reference image',
      refPreviewTitle: 'Reference #{n}',
      resolutionPrefix: 'Resolution note: {note}',
      replyPlaceholder: 'Write a reply… (Enter to send)',
      replyAddedToast: 'Reply added to {id}',
      replyDeletedToast: 'Reply deleted',
      replyDeleteTitle: 'Delete reply',
      repliesCountOne: '1 reply',
      repliesCountMany: '{n} replies',
      emptyOpen: 'No open comments yet.',
      emptyResolved: 'No resolved comments yet.',
      emptyHint: 'Drag on PDF figures/margins to box-annotate, select PDF text to comment, press B for forced box mode, or annotate images & .tex lines directly.',
      loadTokensFailed: 'Failed to load tokens: {msg}',
      tokenNamePlaceholder: 'Token label',
      tokenScopeAll: 'All accessible projects (recommended)',
      tokenScopeCurrent: 'Current project only ({name})',
      generateTokenBtn: 'Generate CLI Token',
      tokenCreatedToast: 'CLI Token created — copy it now',
      createFailed: 'Creation failed: {msg}',
      createTokenHeading: 'Create Personal CLI Token',
      createTokenDesc: 'Only a salted hash is stored server-side. The full token is shown once and can be revoked anytime.',
      newTokenHeading: 'New Token (shown once)',
      initCmdLabel: 'Quick init command:',
      copyInitCmd: 'Copy init command',
      copiedInitCmd: 'Copied ol-comments init command',
      copyTokenOnly: 'Copy token only',
      copiedToken: 'Copied token',
      activeTokensHeading: 'Active Tokens ({n})',
      noTokensYet: 'No CLI tokens created yet.',
      tokenProjectCount: '{prefix} · {n} project(s)',
      revokeBtn: 'Revoke',
      revokedToast: 'Revoked token: {name}',
      revokeFailed: 'Revoke failed: {msg}',
      copiedClipboard: 'Copied to clipboard',
      copiedAiPrompt: 'Copied AI prompt to clipboard',
      copyAiPromptBtn: 'Copy AI Prompt',
      downloadZipBtn: 'Download ZIP',
      cliTokenSettingsBtn: 'CLI Token',
      resolveAllBtn: 'Resolve All',
      noOpenToResolve: 'No open comments to resolve',
      batchResolvedToast: 'Marked {n} comment(s) resolved',
      aiPromptLine1: 'Please run `{pullCmd}` to fetch the {n} open comment(s) for Overleaf project "{name}" (including inbox.md and crops/context/refs images).',
      aiPromptLine2: 'Inspect inbox.md together with every crop and context image, update the local LaTeX source/figures accordingly, and then run `{resolveCmd}` to mark them resolved.',
      aiPromptResolveNote: 'Updated and synced',
      aiPromptOverview: '\nCurrent open comments:\n',
      isolationToggleOnTitle: 'Isolation mode ON (click to exit blind review)',
      isolationToggleOffTitle: 'Isolation mode: view only your own comments; new comments default to private drafts',
      isolationUnavailableTitle: 'Unable to identify current user — isolation mode unavailable',
      isolationLauncherTag: 'Blind',
      isolationBannerText: 'Isolation mode · Own comments only, new default private',
      isolationPublishAllBtn: 'Publish all ({n})',
      isolationExitBtn: 'Exit',
      isolationEnteredToast: 'Isolation mode enabled — showing only your comments',
      isolationExitedToast: 'Exited isolation mode — showing all comments',
      isolationExitPrompt: 'You have {n} private comment(s) from this session. Publish all to collaborators?',
      isolationPublishAndExitBtn: 'Publish all & exit',
      isolationKeepPrivateExitBtn: 'Keep private & exit',
      privateBadge: 'Private',
      publishSingleTitle: 'Publish to collaborators',
      publishedSingleToast: 'Published {id} to collaborators',
      publishedBatchToast: 'Published {n} private comment(s) to collaborators',
      composerVisPrivate: 'Private draft',
      composerVisPublic: 'Public',
      composerVisToggleTitle: 'Click to switch visibility for this comment (Private draft / Public)',
      privateBarText: 'You have {n} private comment(s) visible only to you',
      emptyOpenIsolated: 'No open comments from you in isolation mode yet.',
      emptyResolvedIsolated: 'No resolved comments from you in isolation mode yet.',
      diffBtnTitle: 'Side-by-side PDF version diff & comment history (opens new tab)',
    },
    zh: {
      justNow: '刚刚',
      minsAgo: '{n} 分钟前',
      hrsAgo: '{n} 小时前',
      undo: 'Undo 撤销',
      commentBtn: '批注',
      composerPinnedTitle: '批注弹窗已固定',
      composerPdfRegion: 'PDF 框选 · 第 {page} 页',
      composerPdfText: 'PDF 划词 · 第 {page} 页',
      composerImageFile: '图片框选 · {file}',
      composerTexSel: '源码 · {file} L{range}',
      composerNewTitle: '新增批注',
      maxRefsToast: '单条批注最多粘贴 10 张参考图',
      removeRefTitle: '移除参考图',
      composerPlaceholder: '写下批注修改意见…（支持 Ctrl+V 粘贴参考截图）',
      composerIdlePlaceholder: '继续在 PDF/图片框选或划词即可新建（可先输入草稿）…',
      addCommentBtn: '添加批注',
      addedPrefix: '已添加 {id}',
      idleSuffix: ' · 继续框选或划词可新建',
      commentWord: '批注',
      needSelectionToast: '请先框选区域或划词再提交（草稿会保留）',
      savingAuthor: '正在保存…',
      addedToast: '已添加批注 {id}',
      saveFailed: '保存失败：{msg}',
      pinTitleOn: '已固定弹窗位置（点击取消固定，恢复跟随选区）',
      pinTitleOff: '固定弹窗位置（后续新建批注均在此处打开）',
      unpinnedToast: '已取消固定位置，恢复跟随选区',
      pinnedToast: '已固定批注弹窗位置',
      dragHeaderTitle: '按住拖拽移动弹窗位置',
      closeEscTitle: '关闭 (Esc)',
      addRefTitle: '添加参考截图 (或直接 Ctrl+V)',
      composerHint: 'Enter 提交 · Ctrl+V 贴图',
      cancel: '取消',
      save: '保存',
      send: '回复',
      boxBannerText: '强制框选模式 · 任意位置拖拽画框（可跨文字）· 按 Esc 退出',
      exit: '退出',
      boxBtnTitle: '强制框选模式（可跨文字起手框选，快捷键 B；普通模式下在图片/空白区直接拖拽即可画框）',
      boxBtnLabel: '框选批注',
      noCanvasToast: '未检测到已渲染画布，请稍候重试',
      captureFailed: '截取区域失败：{msg}',
      imageDragHint: '直接拖拽画框添加批注',
      cropLabel: '局部特写 (Crop)',
      contextLabel: '定位上下文 (Context)',
      imagePreviewTitle: '图片预览',
      launcherTitle: '打开 Comments 批注抽屉',
      refreshTitle: '刷新批注',
      hideOverlaysTitle: '隐藏画布上的选区框',
      showOverlaysTitle: '显示画布上的选区框',
      overlaysHiddenToast: '已隐藏画布选区框',
      overlaysShownToast: '已显示画布选区框',
      langSwitchTitle: '切换界面语言 (EN / 中文)',
      langToggleLabel: 'EN',
      readOnlyBadge: '只读',
      backToList: '← 返回批注列表',
      cliTokenMgmt: 'CLI Token 管理',
      scopeAll: '全部',
      scopeCurrent: '当前视图',
      groupPdfPage: 'PDF · 第 {page} 页',
      groupImage: '图片 · {file}',
      groupSource: '源码 · {file}',
      updatedToast: '已更新 {id}',
      updateFailed: '更新失败：{msg}',
      staleBuild: '旧版本',
      relocatedBuild: '旧版重定位',
      viewInDiffBtn: '在 Diff 查看旧版',
      outdatedHiddenToast: '{id} 属于旧版本（该页已改动，不在新版画布画错位框）',
      editTitle: '编辑',
      replyTitle: '追评回复',
      resolveTitle: '标为已解决',
      reopenTitle: '重新打开',
      resolvedToast: '已解决 {id}',
      reopenedToast: '已重新打开 {id}',
      actionFailed: '操作失败：{msg}',
      deleteTitle: '删除',
      deletedToast: '已删除 {id}',
      restoredToast: '已撤销删除 {id}',
      undoFailed: '撤销失败：{msg}',
      deleteFailed: '删除失败：{msg}',
      clickCropTitle: '点击查看大图与定位上下文',
      pdfPageShort: 'PDF 第 {page} 页',
      clickRefTitle: '点击查看参考图',
      refPreviewTitle: '参考截图 #{n}',
      resolutionPrefix: '已解决备注：{note}',
      replyPlaceholder: '输入追评内容…（Enter 发送）',
      replyAddedToast: '已回复 {id}',
      replyDeletedToast: '已删除回复',
      replyDeleteTitle: '删除回复',
      repliesCountOne: '1 条追评',
      repliesCountMany: '{n} 条追评',
      emptyOpen: '当前没有未解决的批注。',
      emptyResolved: '暂无已解决的历史批注。',
      emptyHint: 'PDF 图片/空白区可直接拖拽画框，文字上直接划词，跨文字框选可点「框选批注」(或按 B)；图片文件直接画框，.tex 源码直接选中。',
      loadTokensFailed: '加载 Token 失败：{msg}',
      tokenNamePlaceholder: 'Token 备注名称',
      tokenScopeAll: '我可访问的全部项目（推荐）',
      tokenScopeCurrent: '仅当前项目（{name}）',
      generateTokenBtn: '一键生成 CLI Token',
      tokenCreatedToast: 'CLI Token 已生成，请立即复制保存',
      createFailed: '生成失败：{msg}',
      createTokenHeading: '生成个人 CLI Token',
      createTokenDesc: '后端仅保存加盐哈希；生成后仅完整展示一次，可随时吊销。',
      newTokenHeading: '新 Token（仅显示一次）',
      initCmdLabel: '一键初始化命令：',
      copyInitCmd: '复制初始化命令',
      copiedInitCmd: '已复制 ol-comments init 命令',
      copyTokenOnly: '仅复制 Token',
      copiedToken: '已复制 Token',
      activeTokensHeading: '已生效 Token ({n})',
      noTokensYet: '尚未创建 CLI Token。',
      tokenProjectCount: '{prefix} · {n} 项目',
      revokeBtn: '吊销',
      revokedToast: '已吊销 Token：{name}',
      revokeFailed: '吊销失败：{msg}',
      copiedClipboard: '已复制到剪贴板',
      copiedAiPrompt: '已复制给 AI 的处理指令',
      copyAiPromptBtn: '复制给 AI 指令',
      downloadZipBtn: '下载批注包 (.zip)',
      cliTokenSettingsBtn: 'CLI Token 设置',
      resolveAllBtn: '全部标为已解决',
      noOpenToResolve: '当前没有未解决批注',
      batchResolvedToast: '已将 {n} 条批注标为已解决',
      aiPromptLine1: '请运行 `{pullCmd}` 拉取 Overleaf 项目「{name}」当前 {n} 条未解决批注（包含 inbox.md 以及 crops / context / refs 图片）。',
      aiPromptLine2: '请先通读 inbox.md 并查看对应的局部裁剪图与定位上下文图，按批注修改本地 LaTeX 源码/图片并确认无误后，再运行 `{resolveCmd}` 回写状态。',
      aiPromptResolveNote: '已修改并同步',
      aiPromptOverview: '\n当前批注概览：\n',
      isolationToggleOnTitle: '已开启隔离模式（点击退出独立审阅）',
      isolationToggleOffTitle: '隔离模式：仅看自己，新建默认私密草稿',
      isolationUnavailableTitle: '无法识别当前登录用户，暂不可开启隔离模式',
      isolationLauncherTag: '隔离',
      isolationBannerText: '隔离模式中 · 仅看自己，新建默认私密',
      isolationPublishAllBtn: '公开全部 ({n})',
      isolationExitBtn: '退出',
      isolationEnteredToast: '已开启隔离模式 · 仅显示我的批注',
      isolationExitedToast: '已退出隔离模式 · 恢复协作视图',
      isolationExitPrompt: '本次隔离期间有 {n} 条仅自己可见的批注，是否全部公开给协作者？',
      isolationPublishAndExitBtn: '全部公开并退出',
      isolationKeepPrivateExitBtn: '保持私密，仅退出隔离',
      privateBadge: '仅自己可见',
      publishSingleTitle: '公开给协作者',
      publishedSingleToast: '已公开批注 {id}',
      publishedBatchToast: '已公开 {n} 条私密批注',
      composerVisPrivate: '私密草稿',
      composerVisPublic: '公开',
      composerVisToggleTitle: '点击切换本条批注可见性（私密草稿 / 公开）',
      privateBarText: '你有 {n} 条仅自己可见的私密批注',
      emptyOpenIsolated: '隔离模式中，你还没有待处理批注。',
      emptyResolvedIsolated: '隔离模式中，你还没有已解决批注。',
      diffBtnTitle: '打开 PDF 双栏版本对比与历史批注（新标签页）',
    },
  };

  function detectInitialLang() {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'zh') return saved;
    } catch (_) {}
    const docLang = (document.documentElement.getAttribute('lang') || '').trim().toLowerCase();
    const navLang = (navigator.language || '').trim().toLowerCase();
    // Prefer Overleaf page lang if explicitly zh, else check navigator.language
    if (docLang.startsWith('zh') || navLang.startsWith('zh')) return 'zh';
    return 'en';
  }

  function loadPersistedOverlaysHidden() {
    try {
      return window.localStorage.getItem(HIDE_OVERLAYS_STORAGE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function savePersistedOverlaysHidden(hidden) {
    try {
      window.localStorage.setItem(HIDE_OVERLAYS_STORAGE_KEY, hidden ? '1' : '0');
    } catch (_) {}
  }

  function loadPersistedIsolationMode(pid) {
    try {
      return window.localStorage.getItem(`${ISOLATION_STORAGE_PREFIX}${pid}`) === '1';
    } catch (_) {
      return false;
    }
  }

  function savePersistedIsolationMode(pid, enabled) {
    try {
      window.localStorage.setItem(`${ISOLATION_STORAGE_PREFIX}${pid}`, enabled ? '1' : '0');
    } catch (_) {}
  }

  function t(key, vars) {
    const dict = I18N[state.lang] || I18N.en;
    let str = dict[key] !== undefined ? dict[key] : (I18N.en[key] || key);
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll(`{${k}}`, String(v));
      }
    }
    return str;
  }

  // ---------------------------------------------------------------------------
  // Project Detection & Network Observer (Build Fingerprint + SyncTeX Metadata)
  // ---------------------------------------------------------------------------
  function detectProjectId() {
    const meta = document.querySelector('meta[name="ol-project_id"]');
    if (meta && meta.content && /^[0-9a-f]{24}$/i.test(meta.content.trim())) {
      return meta.content.trim().toLowerCase();
    }
    const m = window.location.pathname.match(/\/project\/([0-9a-f]{24})/i);
    return m ? m[1].toLowerCase() : null;
  }

  function detectProjectName() {
    const meta = document.querySelector('meta[name="ol-projectName"]');
    if (meta && meta.content && meta.content.trim()) {
      return meta.content.trim();
    }
    return (document.title || '').replace(/\s*[-–—]\s*Overleaf.*$/i, '').trim() || 'Overleaf Project';
  }

  function loadPersistedBoxMode() {
    try {
      return window.localStorage.getItem(BOX_MODE_STORAGE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  function savePersistedBoxMode(enabled) {
    try {
      window.localStorage.setItem(BOX_MODE_STORAGE_KEY, enabled ? '1' : '0');
    } catch (_) {}
  }

  function loadComposerPinState() {
    try {
      const raw = window.sessionStorage.getItem(COMPOSER_PIN_STORAGE_KEY);
      if (!raw) return { pinned: false, left: null, top: null };
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        parsed.pinned === true &&
        typeof parsed.left === 'number' &&
        Number.isFinite(parsed.left) &&
        typeof parsed.top === 'number' &&
        Number.isFinite(parsed.top)
      ) {
        return { pinned: true, left: parsed.left, top: parsed.top };
      }
    } catch (_) {}
    return { pinned: false, left: null, top: null };
  }

  function saveComposerPinState(pinState) {
    try {
      if (pinState && pinState.pinned && typeof pinState.left === 'number' && typeof pinState.top === 'number') {
        window.sessionStorage.setItem(
          COMPOSER_PIN_STORAGE_KEY,
          JSON.stringify({
            pinned: true,
            left: Math.round(pinState.left),
            top: Math.round(pinState.top),
          })
        );
      } else {
        window.sessionStorage.removeItem(COMPOSER_PIN_STORAGE_KEY);
      }
    } catch (_) {}
  }

  const projectId = detectProjectId();
  if (!projectId) return;

  const state = {
    projectId,
    projectName: detectProjectName(),
    lang: detectInitialLang(),
    overlaysHidden: loadPersistedOverlaysHidden(),
    isolationMode: loadPersistedIsolationMode(projectId),
    exitModalOpen: false,
    currentUser: null,
    accessLevel: 'owner',
    canWrite: true,
    comments: [],
    counts: { open_count: 0, resolved_count: 0, total_count: 0, my_private_count: 0 },
    entities: [],
    boxMode: loadPersistedBoxMode(),
    drawerOpen: false,
    tokenPanelOpen: false,
    filterStatus: 'open', // 'open' | 'resolved'
    filterScope: 'all', // 'all' | 'current'
    currentBuildFingerprint: null,
    currentContentHash: null,
    currentPageHashes: {},
    currentPageHashesLoaded: false,
    currentPageHashesBuildId: null,
    pdfHashesPending: false,
    pdfPrefetchPromise: null,
    relocatedMap: new Map(), // commentId -> { page, bbox, pageHash }
    compileMeta: {
      buildId: null,
      editorId: null,
      clsiServerId: null,
      pdfUrl: null,
    },
    prefetchedBuilds: new Set(),
    activeImageEl: null,
    activeImagePath: null,
    draft: null, // { kind: 'pdf'|'image', pageEl?, page?, filePath?, imageEl?, bbox, boxEl, containerEl }
    composer: null,
    composerPin: loadComposerPinState(),
    tokens: [],
    lastCreatedToken: null,
    flashingCommentId: null,
    spotlightCommentId: null,
    isDrawingBox: false,
    isDraggingComposer: false,
    isInlineEditing: false,
    activeReplyCommentId: null,
    replyExpandOverrides: new Map(), // commentId -> boolean (true=expanded, false=collapsed)
    commentsEtag: null,
    commentsRevision: 0,
    syncInFlight: false,
    lastSyncOrMutationAt: 0,
    dblClickTimestamp: 0,
    pdfSelectionTimer: null,
    pendingUploads: new Set(),
  };

  if (state.overlaysHidden) {
    document.documentElement.classList.add('ola-overlays-hidden');
  }

  function getBuildFingerprintForPage(page) {
    const pKey = page ? String(page) : null;
    if (pKey && state.currentPageHashes && state.currentPageHashes[pKey]) {
      return state.currentPageHashes[pKey];
    }
    return state.compileMeta.buildId || state.currentBuildFingerprint || null;
  }

  function schedulePdfPrefetch() {
    const { buildId, pdfUrl } = state.compileMeta;
    if (!pdfUrl) return;
    const key = buildId || pdfUrl;
    if (state.prefetchedBuilds.has(key)) return;
    state.prefetchedBuilds.add(key);

    // Warm PDF cache (260 DPI HD crops) AND compute deterministic per-page content hashes
    const reqBuildId = buildId || null;
    state.pdfHashesPending = true;
    const p = fetch(`${API_BASE}/projects/${projectId}/prefetch-pdf`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ pdf_url: pdfUrl, build_fingerprint: reqBuildId }),
    })
      .then((res) => (res && res.ok ? res.json() : null))
      .then((data) => {
        // Ignore out-of-order response if a newer compile buildId has already arrived
        if (reqBuildId && state.compileMeta.buildId && state.compileMeta.buildId !== reqBuildId) {
          return null;
        }
        state.pdfHashesPending = false;
        if (!data || !data.cached || !data.page_hashes || !Object.keys(data.page_hashes).length) {
          state.prefetchedBuilds.delete(key);
          renderAllPdfPageLayers();
          return null;
        }
        const prevDocHash = state.currentContentHash;
        const prevHashesJson = JSON.stringify(state.currentPageHashes);
        state.currentContentHash = data.content_hash || null;
        state.currentPageHashes = { ...data.page_hashes };
        state.currentPageHashesLoaded = true;
        state.currentPageHashesBuildId = data.build_id || reqBuildId;
        if (state.currentContentHash) {
          state.currentBuildFingerprint = state.currentContentHash;
        }
        const nextHashesJson = JSON.stringify(state.currentPageHashes);
        if (prevDocHash !== state.currentContentHash || prevHashesJson !== nextHashesJson) {
          state.relocatedMap.clear();
        }
        renderAllPdfPageLayers();
        if (state.drawerOpen && !state.tokenPanelOpen) renderDrawerBody();
        return data;
      })
      .catch(() => {
        state.prefetchedBuilds.delete(key);
        if (!reqBuildId || !state.compileMeta.buildId || state.compileMeta.buildId === reqBuildId) {
          state.pdfHashesPending = false;
          renderAllPdfPageLayers();
        }
        return null;
      });
    state.pdfPrefetchPromise = p;
  }

  const MAIN_OUTPUT_PDF_PATH_RE = /^\/(?:download\/)?project\/[^/]+\/(?:build\/([^/]+)\/)?output\/output\.pdf$/i;

  function isMainOutputPdfUrl(urlStr) {
    if (!urlStr || typeof urlStr !== 'string') return false;
    try {
      const u = new URL(urlStr, window.location.origin);
      return MAIN_OUTPUT_PDF_PATH_RE.test(u.pathname);
    } catch (_) {
      return false;
    }
  }

  function selectMainOutputPdf(outputFiles) {
    if (!Array.isArray(outputFiles)) return null;
    const byPath = outputFiles.find((f) => f && f.path === 'output.pdf');
    if (byPath) return byPath;
    return (
      outputFiles.find((f) => f && typeof f.url === 'string' && isMainOutputPdfUrl(f.url)) || null
    );
  }

  function updateCompileMeta(partial) {
    if (!partial || typeof partial !== 'object') return;
    let buildChanged = false;
    let pdfReady = false;
    const prevBuildId = state.compileMeta.buildId;
    const safePartial = { ...partial };
    if (safePartial.pdfUrl && !isMainOutputPdfUrl(safePartial.pdfUrl)) {
      delete safePartial.pdfUrl;
    }
    for (const k of ['buildId', 'editorId', 'clsiServerId', 'pdfUrl']) {
      if (safePartial[k] && state.compileMeta[k] !== safePartial[k]) {
        state.compileMeta[k] = safePartial[k];
        if (k === 'pdfUrl' || k === 'buildId') pdfReady = true;
      }
    }
    if (safePartial.buildId && safePartial.buildId !== prevBuildId) {
      if (prevBuildId) {
        // New recompile detected: invalidate previous build's page hashes until prefetch completes
        state.currentPageHashes = {};
        state.currentPageHashesLoaded = false;
        state.currentContentHash = null;
        state.relocatedMap.clear();
      }
      if (!state.currentPageHashesLoaded && state.currentBuildFingerprint !== safePartial.buildId) {
        state.currentBuildFingerprint = safePartial.buildId;
      }
      buildChanged = true;
    }
    if (pdfReady && (safePartial.pdfUrl || !prevBuildId)) {
      schedulePdfPrefetch();
    }
    if (buildChanged) {
      renderAllPdfPageLayers();
      if (state.drawerOpen && !state.tokenPanelOpen) renderDrawerBody();
    }
  }

  function parseBuildFromUrl(urlStr, fallbackBuildId) {
    if (!urlStr || typeof urlStr !== 'string') return;
    try {
      const u = new URL(urlStr, window.location.origin);
      const m = u.pathname.match(MAIN_OUTPUT_PDF_PATH_RE);
      if (!m) return;
      const seg = m[1] || null;
      const clsi = u.searchParams.get('clsiserverid');
      const qEditorId = u.searchParams.get('editorId');
      const partial = { pdfUrl: u.pathname + u.search };
      if (clsi) partial.clsiServerId = clsi;
      if (qEditorId) partial.editorId = qEditorId;
      if (seg) {
        const uuidMatch = seg.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-(.+)$/i);
        if (uuidMatch) {
          partial.editorId = uuidMatch[1];
          partial.buildId = uuidMatch[2];
        } else {
          partial.buildId = seg;
        }
      } else if (fallbackBuildId) {
        partial.buildId = String(fallbackBuildId);
      }
      updateCompileMeta(partial);
    } catch (_) {
      // ignore invalid URL
    }
  }

  // Non-intrusive fetch observer to capture compile buildId, editorId, clsiServerId
  if (typeof window.fetch === 'function') {
    const origFetch = window.fetch.bind(window);
    window.fetch = function wrappedFetch(input, init) {
      const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
      if (urlStr.includes(`/project/${projectId}/compile`) && init && typeof init.body === 'string') {
        try {
          const reqBody = JSON.parse(init.body);
          if (reqBody && reqBody.editorId) {
            updateCompileMeta({ editorId: String(reqBody.editorId) });
          }
        } catch (_) {}
      }
      if (urlStr.includes('output.pdf') && isMainOutputPdfUrl(urlStr)) {
        parseBuildFromUrl(urlStr);
      }
      const p = origFetch(input, init);
      if (urlStr.includes(`/project/${projectId}/compile`)) {
        p.then((res) => {
          if (!res || !res.ok) return;
          return res.clone().json().then((data) => {
            if (!data || typeof data !== 'object') return;
            const partial = {};
            if (data.clsiServerId) partial.clsiServerId = String(data.clsiServerId);
            const pdfOut = selectMainOutputPdf(data.outputFiles);
            if (pdfOut) {
              if (pdfOut.url && isMainOutputPdfUrl(pdfOut.url)) {
                parseBuildFromUrl(pdfOut.url, pdfOut.build ? String(pdfOut.build) : null);
              } else if (pdfOut.build && !pdfOut.url) {
                partial.buildId = String(pdfOut.build);
              }
            }
            if (Object.keys(partial).length) {
              updateCompileMeta(partial);
            }
          }).catch(() => {});
        }).catch(() => {});
      }
      return p;
    };
  }

  function scanExistingBuildFingerprint() {
    // 1) Download PDF button link (authoritative current main output.pdf)
    const dlLinks = document.querySelectorAll('a.pdf-toolbar-btn[href*="output.pdf"], a[download][href*="output.pdf"]');
    for (const dlLink of dlLinks) {
      const href = dlLink.getAttribute('href');
      if (href && isMainOutputPdfUrl(href)) {
        parseBuildFromUrl(href);
        return;
      }
    }
    // 2) Performance resource entries fallback (only if download link not yet mounted)
    if (!state.currentBuildFingerprint && performance && typeof performance.getEntriesByType === 'function') {
      const entries = performance.getEntriesByType('resource');
      for (let i = entries.length - 1; i >= 0; i--) {
        const name = entries[i] && entries[i].name;
        if (name && name.includes('output.pdf') && isMainOutputPdfUrl(name)) {
          parseBuildFromUrl(name);
          break;
        }
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Small DOM / SVG Helpers (CSP-safe: zero inline handlers)
  // ---------------------------------------------------------------------------
  const SVG_NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'className') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
        else if (k === 'dataset' && typeof v === 'object') Object.assign(node.dataset, v);
        else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          node.setAttribute(k, String(v));
        }
      }
    }
    for (const child of children) {
      if (child === undefined || child === null || child === false) continue;
      if (typeof child === 'string' || typeof child === 'number') {
        node.appendChild(document.createTextNode(String(child)));
      } else {
        node.appendChild(child);
      }
    }
    return node;
  }

  function svgIcon(paths, viewBox = '0 0 24 24') {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', viewBox);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    svg.setAttribute('aria-hidden', 'true');
    for (const d of paths) {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('d', d);
      svg.appendChild(p);
    }
    return svg;
  }

  const ICONS = {
    box: () => svgIcon(['M4 8V6a2 2 0 0 1 2-2h2', 'M16 4h2a2 2 0 0 1 2 2v2', 'M20 16v2a2 2 0 0 1-2 2h-2', 'M8 20H6a2 2 0 0 1-2-2v-2', 'M9 9h6v6H9z']),
    comment: () => svgIcon(['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z']),
    plus: () => svgIcon(['M12 5v14', 'M5 12h14']),
    close: () => svgIcon(['M18 6L6 18', 'M6 6l12 12']),
    check: () => svgIcon(['M20 6L9 17l-5-5']),
    reopen: () => svgIcon(['M3 12a9 9 0 1 0 3-6.7L3 8', 'M3 3v5h5']),
    edit: () => svgIcon(['M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7', 'M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z']),
    trash: () => svgIcon(['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6', 'M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2']),
    refresh: () => svgIcon(['M23 4v6h-6', 'M1 20v-6h6', 'M3.51 9a9 9 0 0 1 14.85-3.36L23 10', 'M1 14l4.64 4.36A9 9 0 0 0 20.49 15']),
    image: () => svgIcon(['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M21 15l-5-5L5 21']),
    key: () => svgIcon(['M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4']),
    copy: () => svgIcon(['M9 9h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V11a2 2 0 0 1 2-2z', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1']),
    download: () => svgIcon(['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3']),
    pin: () => svgIcon(['M12 17v5', 'M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z']),
    eye: () => svgIcon(['M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z']),
    eyeOff: () => svgIcon(['M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94', 'M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19', 'M14.12 14.12a3 3 0 1 1-4.24-4.24', 'M1 1l22 22']),
    reply: () => svgIcon(['M9 17l-5-5 5-5', 'M20 18v-2a4 4 0 0 0-4-4H4']),
    shield: () => svgIcon(['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z']),
    globe: () => svgIcon(['M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z', 'M2 12h20', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z']),
    diff: () => svgIcon(['M3 4h7v16H3z', 'M14 4h7v16h-7z', 'M5.5 9h2', 'M16.5 9h2', 'M17.5 8v2', 'M5.5 14h2', 'M16.5 14h2']),
  };

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function formatRelTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (diffSec < 60) return t('justNow');
    if (diffSec < 3600) return t('minsAgo', { n: Math.floor(diffSec / 60) });
    if (diffSec < 86400) return t('hrsAgo', { n: Math.floor(diffSec / 3600) });
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function isEditableTarget(target) {
    if (!target || !(target instanceof Element)) return false;
    return Boolean(
      target.closest('input, textarea, select, [contenteditable="true"], .cm-editor, .cm-content')
    );
  }

  function scheduleIdle(fn, fallbackMs = 60) {
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(fn, { timeout: 250 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(fn, fallbackMs);
    return () => window.clearTimeout(id);
  }

  // ---------------------------------------------------------------------------
  // Isolation / Visibility Helpers & Local State Sync
  // ---------------------------------------------------------------------------
  function isOwnComment(c) {
    if (!c) return false;
    if (c._optimistic) return true;
    const uid = state.currentUser && state.currentUser.id;
    return Boolean(uid && c.author && c.author.id && String(c.author.id) === String(uid));
  }

  function getVisibleComments() {
    if (!state.isolationMode) return state.comments;
    if (!state.currentUser || !state.currentUser.id) return [];
    return state.comments.filter(isOwnComment);
  }

  function getMyPrivateComments() {
    return state.comments.filter((c) => isOwnComment(c) && c.visibility === 'private');
  }

  function getVisibleReplies(c) {
    const raw = Array.isArray(c && c.replies) ? c.replies : [];
    if (!state.isolationMode) return raw;
    const uid = state.currentUser && state.currentUser.id;
    if (!uid) return [];
    return raw.filter((rep) => Boolean(rep && rep.author && rep.author.id && String(rep.author.id) === String(uid)));
  }

  function recomputeCounts() {
    const visible = getVisibleComments();
    let open = 0;
    let resolved = 0;
    for (const c of visible) {
      if (c.status === 'resolved') resolved += 1;
      else open += 1;
    }
    state.counts = {
      open_count: open,
      resolved_count: resolved,
      total_count: visible.length,
      my_private_count: getMyPrivateComments().length,
    };
  }

  function syncLocalViews() {
    recomputeCounts();
    updateLauncherBadge();
    renderAllPdfPageLayers();
    renderImageOverlayBoxes();
    renderIsolationControls();
    if (state.drawerOpen && !state.tokenPanelOpen) {
      renderIsolationBanner();
      renderDrawerFilters();
      renderDrawerBody();
    }
  }

  function upsertLocalComment(comment, replaceId = null) {
    if (!comment) return;
    state.lastSyncOrMutationAt = Date.now();
    if (!comment._optimistic) state.commentsEtag = null;
    if (replaceId) {
      const idx = state.comments.findIndex((c) => c.id === replaceId);
      if (idx >= 0) {
        state.comments[idx] = comment;
        syncLocalViews();
        return;
      }
    }
    const idx = state.comments.findIndex((c) => c.id === comment.id);
    if (idx >= 0) state.comments[idx] = comment;
    else state.comments.push(comment);
    syncLocalViews();
  }

  function removeLocalComment(commentId) {
    const idx = state.comments.findIndex((c) => c.id === commentId);
    if (idx >= 0) {
      if (!state.comments[idx]._optimistic) state.commentsEtag = null;
      state.comments.splice(idx, 1);
      syncLocalViews();
    }
  }

  // ---------------------------------------------------------------------------
  // API Client
  // ---------------------------------------------------------------------------
  async function apiJson(path, options = {}) {
    const res = await fetch(`${API_BASE}${path}`, {
      credentials: 'same-origin',
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options.headers || {}),
      },
    });
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const body = await res.json();
        if (body && body.detail) detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail);
      } catch (_) {}
      throw new Error(detail);
    }
    return res.json();
  }

  async function refreshComments(options = {}) {
    const silent = Boolean(options && options.silent);
    if (silent) {
      if (
        state.syncInFlight ||
        document.visibilityState !== 'visible' ||
        state.isDrawingBox ||
        state.isDraggingComposer ||
        state.isInlineEditing ||
        state.pendingUploads.size > 0
      ) {
        return 'skipped';
      }
    }

    state.syncInFlight = true;
    try {
      const headers = { Accept: 'application/json' };
      if (silent && state.commentsEtag) {
        headers['If-None-Match'] = state.commentsEtag;
      }
      const res = await fetch(`${API_BASE}/projects/${projectId}/comments?status=all`, {
        credentials: 'same-origin',
        cache: 'no-store',
        headers,
      });

      if (res.status === 304) {
        return 'not_modified';
      }
      if (!res.ok) {
        if (res.status !== 401 && !silent) {
          console.warn('[overleaf-annotator] refreshComments HTTP', res.status);
        }
        return 'error';
      }

      const nextEtag = res.headers.get('etag');
      const data = await res.json();

      // Never disrupt an in-progress edit/drag/upload that started while fetch was in flight
      if (
        silent &&
        (state.isDrawingBox ||
          state.isDraggingComposer ||
          state.isInlineEditing ||
          state.pendingUploads.size > 0)
      ) {
        return 'deferred';
      }

      if (nextEtag) state.commentsEtag = nextEtag;
      if (typeof data.revision === 'number') state.commentsRevision = data.revision;
      if (data.current_user && data.current_user.id) {
        state.currentUser = data.current_user;
      }
      if (typeof data.access_level === 'string') state.accessLevel = data.access_level;
      if (typeof data.can_write === 'boolean') {
        state.canWrite = data.can_write;
        updateReadOnlyUI();
      }
      state.comments = data.comments || [];
      syncLocalViews();
      return 'updated';
    } catch (err) {
      if (!silent) {
        console.warn('[overleaf-annotator] refreshComments error:', err);
      }
      return 'error';
    } finally {
      state.syncInFlight = false;
      state.lastSyncOrMutationAt = Date.now();
    }
  }

  async function refreshEntities() {
    try {
      const res = await fetch(`/project/${projectId}/entities`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data && Array.isArray(data.entities)) {
        state.entities = data.entities.map((e) => ({
          path: String(e.path || '').replace(/^\/+/, ''),
          type: e.type,
        }));
      }
    } catch (_) {}
  }

  // ---------------------------------------------------------------------------
  // File Tree Path Resolution
  // ---------------------------------------------------------------------------
  function getSelectedTreePath() {
    const selectedLi = document.querySelector('.file-tree li[role="treeitem"][aria-selected="true"]');
    if (!selectedLi) return null;

    const parts = [];
    let cur = selectedLi;
    while (cur) {
      if (cur.matches && cur.matches('li[role="treeitem"]')) {
        const label =
          cur.getAttribute('aria-label') ||
          cur.querySelector(':scope > .entity .item-name span')?.textContent?.trim();
        if (label) parts.unshift(label.trim());
      }
      const parentUl = cur.parentElement && cur.parentElement.closest('ul.file-tree-folder-list, ul[role="group"]');
      if (!parentUl) break;
      let prev = parentUl.previousElementSibling;
      while (prev && !(prev.matches && prev.matches('li[role="treeitem"]'))) {
        prev = prev.previousElementSibling;
      }
      if (prev) {
        cur = prev;
        continue;
      }
      const parentLi = parentUl.parentElement && parentUl.parentElement.closest('li[role="treeitem"]');
      if (parentLi && parentLi !== cur) {
        cur = parentLi;
        continue;
      }
      break;
    }

    const joined = parts.join('/').replace(/^\/+/, '');
    return joined || null;
  }

  function resolveFilePath(fallbackName, expectedType) {
    const treePath = getSelectedTreePath();
    if (treePath && state.entities.length > 0) {
      const exactTree = state.entities.find((e) => e.path === treePath);
      if (exactTree) return exactTree.path;
    }
    if (treePath && (!fallbackName || treePath === fallbackName || treePath.endsWith(`/${fallbackName}`))) {
      if (!treePath.includes('/') && state.entities.length > 0) {
        const subMatches = state.entities.filter(
          (e) => (!expectedType || e.type === expectedType) && (e.path === treePath || e.path.endsWith(`/${treePath}`))
        );
        if (subMatches.length === 1) return subMatches[0].path;
      }
      return treePath;
    }
    if (fallbackName && state.entities.length > 0) {
      const clean = fallbackName.replace(/^\/+/, '');
      const exact = state.entities.find((e) => e.path === clean);
      if (exact) return exact.path;
      const byBase = state.entities.filter(
        (e) => (!expectedType || e.type === expectedType) && (e.path === clean || e.path.endsWith(`/${clean}`))
      );
      if (byBase.length === 1) return byBase[0].path;
      if (byBase.length > 1 && treePath) {
        const matchTree = byBase.find((e) => e.path.endsWith(treePath));
        if (matchTree) return matchTree.path;
      }
      if (byBase.length > 0) return byBase[0].path;
    }
    return treePath || fallbackName || 'main.tex';
  }

  // ---------------------------------------------------------------------------
  // Fast Canvas Capture (Instant ObjectURL Crop + Deferred JPEG Context + Ref Resize)
  // ---------------------------------------------------------------------------
  function canvasToBlob(canvas, mime = 'image/png', quality, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`Timed out encoding ${mime}`));
      }, timeoutMs);
      try {
        canvas.toBlob(
          (blob) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (blob) resolve(blob);
            else reject(new Error(`Failed to encode ${mime}`));
          },
          mime,
          quality
        );
      } catch (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  }

  async function captureCropBlobOnly(sourceEl, bbox) {
    const isCanvas = sourceEl instanceof HTMLCanvasElement;
    const natW = isCanvas ? sourceEl.width : sourceEl.naturalWidth;
    const natH = isCanvas ? sourceEl.height : sourceEl.naturalHeight;
    if (!natW || !natH) {
      throw new Error('Source image/canvas is not rendered yet');
    }

    const sx = clamp(Math.round(bbox.x * natW), 0, natW - 1);
    const sy = clamp(Math.round(bbox.y * natH), 0, natH - 1);
    const sw = clamp(Math.round(bbox.w * natW), 1, natW - sx);
    const sh = clamp(Math.round(bbox.h * natH), 1, natH - sy);

    const cropCanvas = document.createElement('canvas');
    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const cropCtx = cropCanvas.getContext('2d');
    cropCtx.fillStyle = '#ffffff';
    cropCtx.fillRect(0, 0, sw, sh);
    cropCtx.drawImage(sourceEl, sx, sy, sw, sh, 0, 0, sw, sh);
    return canvasToBlob(cropCanvas, 'image/png');
  }

  async function captureContextBlobOnly(sourceEl, bbox) {
    const isCanvas = sourceEl instanceof HTMLCanvasElement;
    const natW = isCanvas ? sourceEl.width : sourceEl.naturalWidth;
    const natH = isCanvas ? sourceEl.height : sourceEl.naturalHeight;
    if (!natW || !natH) return null;

    const maxCtxWidth = 1400;
    const scale = natW > maxCtxWidth ? maxCtxWidth / natW : 1;
    const ctxW = Math.max(1, Math.round(natW * scale));
    const ctxH = Math.max(1, Math.round(natH * scale));
    const ctxCanvas = document.createElement('canvas');
    ctxCanvas.width = ctxW;
    ctxCanvas.height = ctxH;
    const ctx2d = ctxCanvas.getContext('2d');
    ctx2d.fillStyle = '#ffffff';
    ctx2d.fillRect(0, 0, ctxW, ctxH);
    ctx2d.drawImage(sourceEl, 0, 0, ctxW, ctxH);

    const rx = bbox.x * ctxW;
    const ry = bbox.y * ctxH;
    const rw = bbox.w * ctxW;
    const rh = bbox.h * ctxH;
    const lw = Math.max(3, Math.round(ctxW * 0.004));

    ctx2d.fillStyle = 'rgba(239, 68, 68, 0.10)';
    ctx2d.fillRect(rx, ry, rw, rh);
    ctx2d.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx2d.lineWidth = lw + 2;
    ctx2d.strokeRect(rx, ry, rw, rh);
    ctx2d.strokeStyle = '#ef4444';
    ctx2d.lineWidth = lw;
    ctx2d.strokeRect(rx, ry, rw, rh);

    // JPEG q=0.88 is ~10x faster and ~10x smaller than PNG for full-page context
    return canvasToBlob(ctxCanvas, 'image/jpeg', 0.88);
  }

  async function compressRefImage(blob) {
    // Resize pasted/uploaded large reference photos to longest side <= 1600px and encode JPEG q=0.88
    try {
      let bitmap = null;
      let width = 0;
      let height = 0;

      if (typeof createImageBitmap === 'function') {
        bitmap = await createImageBitmap(blob);
        width = bitmap.width;
        height = bitmap.height;
      } else {
        const tmpUrl = URL.createObjectURL(blob);
        try {
          bitmap = await new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = tmpUrl;
          });
          width = bitmap.naturalWidth;
          height = bitmap.naturalHeight;
        } finally {
          URL.revokeObjectURL(tmpUrl);
        }
      }

      const maxSide = Math.max(width, height);
      // Fast-path: already small JPEG/WebP within 1600px
      if (
        maxSide <= REF_MAX_SIDE &&
        blob.size <= 300 * 1024 &&
        (blob.type === 'image/jpeg' || blob.type === 'image/webp')
      ) {
        if (bitmap && typeof bitmap.close === 'function') bitmap.close();
        return { blob, ext: blob.type === 'image/webp' ? 'webp' : 'jpg' };
      }

      const scale = maxSide > REF_MAX_SIDE ? REF_MAX_SIDE / maxSide : 1;
      const outW = Math.max(1, Math.round(width * scale));
      const outH = Math.max(1, Math.round(height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(bitmap, 0, 0, outW, outH);
      if (bitmap && typeof bitmap.close === 'function') bitmap.close();

      const compressed = await canvasToBlob(canvas, 'image/jpeg', 0.88);
      return { blob: compressed, ext: 'jpg' };
    } catch (_) {
      return { blob, ext: 'png' };
    }
  }

  function extractNearbyPdfText(pageEl, bbox) {
    const textLayer = pageEl && pageEl.querySelector('.textLayer');
    if (!textLayer) return '';
    const pageRect = pageEl.getBoundingClientRect();
    if (!pageRect.width || !pageRect.height) return '';

    const pad = 0.04;
    const x1 = pageRect.left + (bbox.x - pad) * pageRect.width;
    const y1 = pageRect.top + (bbox.y - pad) * pageRect.height;
    const x2 = pageRect.left + (bbox.x + bbox.w + pad) * pageRect.width;
    const y2 = pageRect.top + (bbox.y + bbox.h + pad) * pageRect.height;

    const spans = textLayer.querySelectorAll('span');
    const collected = [];
    for (const sp of spans) {
      const txt = (sp.textContent || '').trim();
      if (!txt) continue;
      const r = sp.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right >= x1 && r.left <= x2 && r.bottom >= y1 && r.top <= y2) {
        collected.push(txt);
      }
      if (collected.length >= 60) break;
    }
    return collected.join(' ').slice(0, 600);
  }

  // ---------------------------------------------------------------------------
  // SyncTeX PDF -> Source Lookup (graceful fallback when unavailable)
  // ---------------------------------------------------------------------------
  async function lookupSyncTeX(pageEl, pageNumber, bbox) {
    scanExistingBuildFingerprint();
    const { buildId, editorId, clsiServerId } = state.compileMeta;
    if (!buildId || !editorId || !pageEl || !bbox) return null;

    const pageRect = pageEl.getBoundingClientRect();
    if (!pageRect.width || !pageRect.height) return null;

    const cs = getComputedStyle(pageEl);
    const totalScale = parseFloat(cs.getPropertyValue('--total-scale-factor')) || 0;
    const baseScale = parseFloat(cs.getPropertyValue('--scale-factor')) || 0;
    const scaleFactor = totalScale || baseScale || 1.333333;

    let pageWidthPt = pageRect.width / scaleFactor;
    let pageHeightPt = pageRect.height / scaleFactor;
    if (pageWidthPt > 720) {
      pageWidthPt *= 72 / 96;
      pageHeightPt *= 72 / 96;
    }

    const h = ((bbox.x + bbox.w * 0.5) * pageWidthPt).toFixed(2);
    const v = ((bbox.y + bbox.h * 0.5) * pageHeightPt).toFixed(2);

    const params = new URLSearchParams({
      page: String(pageNumber),
      h,
      v,
      editorId,
      buildId,
    });
    if (clsiServerId) params.set('clsiserverid', clsiServerId);

    try {
      const res = await fetch(`/project/${projectId}/sync/pdf?${params.toString()}`, {
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data && Array.isArray(data.code) && data.code.length > 0) {
        const hit = data.code[0];
        if (hit && hit.file) {
          return {
            file: String(hit.file).replace(/^\.\//, ''),
            line: hit.line ? Number(hit.line) : null,
          };
        }
      }
    } catch (_) {}
    return null;
  }

  // ---------------------------------------------------------------------------
  // Root Portal & Toasts
  // ---------------------------------------------------------------------------
  const rootEl = el('div', { id: 'ola-root' });
  document.body.appendChild(rootEl);

  const toastWrap = el('div', { className: 'ola-toast-wrap' });
  rootEl.appendChild(toastWrap);

  function showToast(message, options = {}) {
    const duration = options.duration || 3200;
    const toast = el('div', { className: 'ola-toast' }, el('span', { text: message }));
    let timerId = null;

    const dismiss = () => {
      if (timerId) clearTimeout(timerId);
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    };

    if (options.undoAction) {
      const undoBtn = el('button', {
        type: 'button',
        className: 'ola-toast-undo',
        text: t('undo'),
        onClick: async () => {
          dismiss();
          await options.undoAction();
        },
      });
      toast.appendChild(undoBtn);
    }

    if (options.action && options.action.label && typeof options.action.onClick === 'function') {
      const actBtn = el('button', {
        type: 'button',
        className: 'ola-toast-undo',
        text: options.action.label,
        onClick: async () => {
          dismiss();
          await options.action.onClick();
        },
      });
      toast.appendChild(actBtn);
    }

    toastWrap.appendChild(toast);
    timerId = setTimeout(dismiss, duration);
    return dismiss;
  }

  // ---------------------------------------------------------------------------
  // Floating "+ Comment" Pill (for PDF text & TeX source selection)
  // ---------------------------------------------------------------------------
  let floatPillEl = null;

  function hideFloatPill() {
    if (floatPillEl && floatPillEl.parentNode) {
      floatPillEl.parentNode.removeChild(floatPillEl);
    }
    floatPillEl = null;
  }

  function showFloatPill(rect, onClick) {
    hideFloatPill();
    const top = clamp(rect.top - 36, 8, window.innerHeight - 44);
    const left = clamp(rect.right - 20, 12, window.innerWidth - 130);
    floatPillEl = el(
      'button',
      {
        type: 'button',
        className: 'ola-float-pill',
        dataset: { testid: 'ola-float-comment-btn' },
        style: { top: `${top}px`, left: `${left}px` },
        onMouseDown: (e) => {
          e.preventDefault();
          e.stopPropagation();
        },
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          hideFloatPill();
          onClick();
        },
      },
      ICONS.plus(),
      el('span', { text: t('commentBtn') })
    );
    rootEl.appendChild(floatPillEl);
  }

  // ---------------------------------------------------------------------------
  // Draft Selection Box (with micro-adjust move + 4-corner resize)
  // ---------------------------------------------------------------------------
  function clearDraft() {
    if (state.draft && state.draft.boxEl && state.draft.boxEl.parentNode) {
      state.draft.boxEl.parentNode.removeChild(state.draft.boxEl);
    }
    state.draft = null;
  }

  function applyBoxStyles(boxEl, bbox) {
    boxEl.style.left = `${bbox.x * 100}%`;
    boxEl.style.top = `${bbox.y * 100}%`;
    boxEl.style.width = `${bbox.w * 100}%`;
    boxEl.style.height = `${bbox.h * 100}%`;
  }

  function attachDraftHandles(draftObj, onAdjusted) {
    const { boxEl, containerEl } = draftObj;
    const dirs = ['nw', 'ne', 'sw', 'se'];
    for (const dir of dirs) {
      const h = el('div', { className: 'ola-draft-handle', dataset: { dir } });
      h.addEventListener('mousedown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        const rect = containerEl.getBoundingClientRect();
        const startX = e.clientX;
        const startY = e.clientY;
        const orig = { ...draftObj.bbox };

        const onMove = (ev) => {
          const dx = (ev.clientX - startX) / rect.width;
          const dy = (ev.clientY - startY) / rect.height;
          let x1 = orig.x;
          let y1 = orig.y;
          let x2 = orig.x + orig.w;
          let y2 = orig.y + orig.h;
          if (dir.includes('w')) x1 = clamp(orig.x + dx, 0, x2 - 0.015);
          if (dir.includes('e')) x2 = clamp(orig.x + orig.w + dx, x1 + 0.015, 1);
          if (dir.includes('n')) y1 = clamp(orig.y + dy, 0, y2 - 0.015);
          if (dir.includes('s')) y2 = clamp(orig.y + orig.h + dy, y1 + 0.015, 1);
          draftObj.bbox = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
          applyBoxStyles(boxEl, draftObj.bbox);
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
          if (onAdjusted) onAdjusted(draftObj);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
      boxEl.appendChild(h);
    }

    boxEl.addEventListener('mousedown', (e) => {
      if (e.target !== boxEl) return;
      e.preventDefault();
      e.stopPropagation();
      const rect = containerEl.getBoundingClientRect();
      const startX = e.clientX;
      const startY = e.clientY;
      const orig = { ...draftObj.bbox };

      const onMove = (ev) => {
        const dx = (ev.clientX - startX) / rect.width;
        const dy = (ev.clientY - startY) / rect.height;
        draftObj.bbox = {
          x: clamp(orig.x + dx, 0, 1 - orig.w),
          y: clamp(orig.y + dy, 0, 1 - orig.h),
          w: orig.w,
          h: orig.h,
        };
        applyBoxStyles(boxEl, draftObj.bbox);
      };
      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        if (onAdjusted) onAdjusted(draftObj);
      };
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });
  }

  // ---------------------------------------------------------------------------
  // Comment Composer Popover (Instant ObjectURL, Deferred Context, Ref Resize, Optimistic UI)
  // ---------------------------------------------------------------------------
  function closeComposer(preserveUrls = false) {
    if (state.composer) {
      if (state.composer.cancelIdleContext) state.composer.cancelIdleContext();
      if (state.composer.el && state.composer.el.parentNode) {
        state.composer.el.parentNode.removeChild(state.composer.el);
      }
      if (!preserveUrls && state.composer.objectUrls) {
        for (const u of state.composer.objectUrls) URL.revokeObjectURL(u);
      }
    }
    state.composer = null;
    clearDraft();
  }

  const COMPOSER_SAFE_MARGIN = 12;

  function clampComposerPosition(popoverEl, rawLeft, rawTop) {
    const pw = popoverEl.offsetWidth || 344;
    const ph = popoverEl.offsetHeight || 280;
    const maxLeft = Math.max(COMPOSER_SAFE_MARGIN, window.innerWidth - pw - COMPOSER_SAFE_MARGIN);
    const maxTop = Math.max(COMPOSER_SAFE_MARGIN, window.innerHeight - ph - COMPOSER_SAFE_MARGIN);
    return {
      left: clamp(Math.round(rawLeft), COMPOSER_SAFE_MARGIN, maxLeft),
      top: clamp(Math.round(rawTop), COMPOSER_SAFE_MARGIN, maxTop),
    };
  }

  function applyComposerPosition(popoverEl, rawLeft, rawTop) {
    const pos = clampComposerPosition(popoverEl, rawLeft, rawTop);
    popoverEl.style.left = `${pos.left}px`;
    popoverEl.style.top = `${pos.top}px`;
    return pos;
  }

  function clampActiveComposerToViewport() {
    if (!state.composer || !state.composer.el || !state.composer.el.isConnected) return;
    const popoverEl = state.composer.el;
    const curLeft = parseFloat(popoverEl.style.left);
    const curTop = parseFloat(popoverEl.style.top);
    const baseLeft = Number.isFinite(curLeft) ? curLeft : popoverEl.getBoundingClientRect().left;
    const baseTop = Number.isFinite(curTop) ? curTop : popoverEl.getBoundingClientRect().top;
    // If pinned, try to keep as close to stored pin coordinates as the new viewport allows
    const targetLeft =
      state.composerPin.pinned && typeof state.composerPin.left === 'number'
        ? state.composerPin.left
        : baseLeft;
    const targetTop =
      state.composerPin.pinned && typeof state.composerPin.top === 'number'
        ? state.composerPin.top
        : baseTop;
    applyComposerPosition(popoverEl, targetLeft, targetTop);
  }

  function positionPopover(popoverEl, anchorRect) {
    if (
      state.composerPin.pinned &&
      typeof state.composerPin.left === 'number' &&
      typeof state.composerPin.top === 'number'
    ) {
      applyComposerPosition(popoverEl, state.composerPin.left, state.composerPin.top);
      return;
    }

    const pw = popoverEl.offsetWidth || 344;
    const ph = popoverEl.offsetHeight || 280;
    let left = anchorRect.right + COMPOSER_SAFE_MARGIN;
    if (left + pw > window.innerWidth - COMPOSER_SAFE_MARGIN) {
      left = anchorRect.left - pw - COMPOSER_SAFE_MARGIN;
    }
    if (left < COMPOSER_SAFE_MARGIN) {
      left = anchorRect.left;
    }
    let top = anchorRect.top;
    if (top + ph > window.innerHeight - COMPOSER_SAFE_MARGIN) {
      top = window.innerHeight - ph - COMPOSER_SAFE_MARGIN;
    }
    applyComposerPosition(popoverEl, left, top);
  }

  function formatComposerTitle(spec) {
    if (!spec) return t('composerPinnedTitle');
    switch (spec.targetType) {
      case 'pdf_region':
        return t('composerPdfRegion', { page: spec.page });
      case 'pdf_text':
        return t('composerPdfText', { page: spec.page });
      case 'image_file':
        return t('composerImageFile', { file: spec.filePath });
      case 'tex_selection':
        return t('composerTexSel', {
          file: spec.filePath,
          range: `${spec.startLine}${spec.endLine && spec.endLine !== spec.startLine ? `-L${spec.endLine}` : ''}`,
        });
      default:
        return t('composerNewTitle');
    }
  }

  function openComposer(spec) {
    // Seamless in-place update when Composer is already open & pinned (zero DOM teardown/flicker!)
    if (
      state.composer &&
      state.composer.el &&
      state.composer.el.isConnected &&
      state.composerPin.pinned &&
      typeof state.composer.setSpec === 'function'
    ) {
      state.composer.setSpec(spec);
      return;
    }

    closeComposer(false);

    let currentSpec = spec;
    let isIdle = false;
    let specVersion = 0;
    const refItems = []; // { previewUrl, readyPromise: Promise<{blob, ext}> }
    const objectUrls = [];
    let isComposing = false;
    let submitting = false;
    let synctexResult = null;
    let latestCropBlob = null;
    let latestCropUrl = null;
    let pendingCropPromise = null;
    let contextPromise = null;
    let cancelIdleContext = null;
    let cropPreviewImg = null;
    let idleStrongEl = null;

    function scheduleDeferredContext(sourceEl, bbox) {
      if (cancelIdleContext) cancelIdleContext();
      contextPromise = null;
      if (!sourceEl || !bbox) return;
      cancelIdleContext = scheduleIdle(() => {
        cancelIdleContext = null;
        if (!contextPromise) {
          contextPromise = captureContextBlobOnly(sourceEl, bbox).catch(() => null);
        }
      }, 60);
    }

    const titleTextEl = el('span', { text: formatComposerTitle(spec) });
    const synctexChip = el('span', { className: 'ola-chip ola-chip-blue', style: { display: 'none' } });
    const previewWrap = el('div', { className: 'ola-composer-preview' });
    const refStrip = el('div', { className: 'ola-ref-strip' });

    function addRefBlob(rawBlob) {
      if (!rawBlob || !rawBlob.type.startsWith('image/')) return;
      if (refItems.length >= 10) {
        showToast(t('maxRefsToast'));
        return;
      }
      const previewUrl = URL.createObjectURL(rawBlob);
      objectUrls.push(previewUrl);
      const readyPromise = compressRefImage(rawBlob);
      const item = { previewUrl, readyPromise };
      refItems.push(item);
      renderRefStrip();
    }

    function renderRefStrip() {
      refStrip.textContent = '';
      for (const item of refItems) {
        const thumb = el(
          'div',
          { className: 'ola-ref-thumb' },
          el('img', { src: item.previewUrl, alt: 'reference' }),
          el('button', {
            type: 'button',
            className: 'ola-ref-remove',
            title: t('removeRefTitle'),
            text: '×',
            onClick: () => {
              const idx = refItems.indexOf(item);
              if (idx >= 0) refItems.splice(idx, 1);
              renderRefStrip();
            },
          })
        );
        refStrip.appendChild(thumb);
      }
      clampActiveComposerToViewport();
    }

    const textarea = el('textarea', {
      className: 'ola-textarea',
      placeholder: t('composerPlaceholder'),
      dataset: { testid: 'ola-composer-textarea' },
    });

    textarea.addEventListener('compositionstart', () => {
      isComposing = true;
    });
    textarea.addEventListener('compositionend', () => {
      setTimeout(() => {
        isComposing = false;
      }, 20);
    });

    const handlePaste = (e) => {
      const cd = e.clipboardData;
      if (!cd || !cd.items) return;
      let handled = false;
      for (const item of cd.items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            addRefBlob(blob);
            handled = true;
          }
        }
      }
      if (handled) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const fileInput = el('input', {
      type: 'file',
      accept: 'image/*',
      multiple: true,
      style: { display: 'none' },
      onChange: (e) => {
        const files = e.target.files || [];
        for (const f of files) addRefBlob(f);
        fileInput.value = '';
      },
    });

    const submitBtn = el('button', {
      type: 'button',
      className: 'ola-btn ola-btn-primary',
      text: t('addCommentBtn'),
      dataset: { testid: 'ola-composer-submit' },
    });

    let draftVisibility = state.isolationMode ? 'private' : 'public';
    const visPillBtn = el('button', {
      type: 'button',
      className: `ola-composer-vis-pill${draftVisibility === 'private' ? ' ola-vis-private' : ''}`,
      dataset: { testid: 'ola-composer-vis-toggle' },
      title: t('composerVisToggleTitle'),
      text: draftVisibility === 'private' ? t('composerVisPrivate') : t('composerVisPublic'),
      style: { display: state.isolationMode ? 'inline-flex' : 'none' },
      onClick: () => {
        draftVisibility = draftVisibility === 'private' ? 'public' : 'private';
        updateVisPillUI();
      },
    });

    function updateVisPillUI() {
      const isPriv = draftVisibility === 'private';
      visPillBtn.classList.toggle('ola-vis-private', isPriv);
      visPillBtn.textContent = isPriv ? t('composerVisPrivate') : t('composerVisPublic');
      visPillBtn.title = t('composerVisToggleTitle');
      visPillBtn.style.display = state.isolationMode || isPriv ? 'inline-flex' : 'none';
    }

    function applySpecInPlace(nextSpec, isInitial = false) {
      specVersion += 1;
      const myVersion = specVersion;
      if (cancelIdleContext) {
        cancelIdleContext();
        cancelIdleContext = null;
      }

      // If switching from box to text/source selection, remove stale canvas draft box
      if (nextSpec.targetType === 'pdf_text' || nextSpec.targetType === 'tex_selection') {
        clearDraft();
      }

      currentSpec = nextSpec;
      isIdle = false;
      submitting = false;
      draftVisibility = state.isolationMode ? 'private' : 'public';
      updateVisPillUI();
      synctexResult = null;
      pendingCropPromise = null;
      contextPromise = null;
      latestCropBlob = nextSpec.cropBlob || null;
      latestCropUrl = null;
      cropPreviewImg = null;
      idleStrongEl = null;

      titleTextEl.textContent = formatComposerTitle(nextSpec);
      synctexChip.textContent = '';
      synctexChip.style.display = 'none';
      previewWrap.textContent = '';

      if (nextSpec.targetType === 'pdf_region' || nextSpec.targetType === 'image_file') {
        if (latestCropBlob) {
          latestCropUrl = URL.createObjectURL(latestCropBlob);
          objectUrls.push(latestCropUrl);
        }
        cropPreviewImg = el('img', {
          alt: 'crop preview',
          onLoad: () => clampActiveComposerToViewport(),
        });
        if (latestCropUrl) cropPreviewImg.src = latestCropUrl;
        previewWrap.appendChild(el('div', { className: 'ola-composer-crop-wrap' }, cropPreviewImg));
        scheduleDeferredContext(nextSpec.sourceEl, nextSpec.bbox);
      } else if (nextSpec.quote) {
        const qClass =
          nextSpec.targetType === 'tex_selection'
            ? 'ola-composer-quote ola-code'
            : 'ola-composer-quote';
        previewWrap.appendChild(el('div', { className: qClass, text: nextSpec.quote.slice(0, 600) }));
      }

      submitBtn.disabled = false;
      submitBtn.textContent = t('addCommentBtn');
      textarea.placeholder = t('composerPlaceholder');

      if (nextSpec.synctexPromise) {
        nextSpec.synctexPromise.then((hit) => {
          if (myVersion !== specVersion || !hit || !state.composer || state.composer.el !== popoverEl) {
            return;
          }
          synctexResult = hit;
          synctexChip.textContent = `${hit.file}${hit.line ? `:L${hit.line}` : ''}`;
          synctexChip.style.display = 'inline-flex';
        });
      }

      if (!isInitial) {
        clampActiveComposerToViewport();
        setTimeout(() => textarea.focus(), 10);
      }
    }

    let lastIdleLabel = '';

    function enterIdleState(initialLabel = t('commentWord')) {
      specVersion += 1;
      if (cancelIdleContext) {
        cancelIdleContext();
        cancelIdleContext = null;
      }
      clearDraft();
      currentSpec = null;
      isIdle = true;
      submitting = false;
      synctexResult = null;
      latestCropBlob = null;
      latestCropUrl = null;
      pendingCropPromise = null;
      contextPromise = null;
      cropPreviewImg = null;
      lastIdleLabel = initialLabel;

      // Reset draft text & refs for next comment
      textarea.value = '';
      refItems.length = 0;
      renderRefStrip();

      titleTextEl.textContent = t('composerPinnedTitle');
      synctexChip.textContent = '';
      synctexChip.style.display = 'none';

      idleStrongEl = el('strong', { text: t('addedPrefix', { id: initialLabel }) });
      previewWrap.textContent = '';
      previewWrap.appendChild(
        el(
          'div',
          { className: 'ola-composer-idle', dataset: { testid: 'ola-composer-idle' } },
          idleStrongEl,
          t('idleSuffix')
        )
      );

      submitBtn.disabled = true;
      submitBtn.textContent = t('addCommentBtn');
      textarea.placeholder = t('composerIdlePlaceholder');
      clampActiveComposerToViewport();
    }

    async function doSubmit() {
      if (submitting) return;
      if (isIdle || !currentSpec) {
        showToast(t('needSelectionToast'));
        return;
      }
      const text = textarea.value.trim();
      if (!text) {
        textarea.focus();
        return;
      }
      submitting = true;

      const submitSpec = currentSpec;
      const submitSynctex = synctexResult;
      const submitCropBlob = latestCropBlob;
      const submitCropUrl = latestCropUrl;
      const submitPendingCrop = pendingCropPromise;
      const submitCancelIdleCtx = cancelIdleContext;
      const submitContextPromise = contextPromise;
      cancelIdleContext = null;

      scanExistingBuildFingerprint();
      const activeBbox = state.draft ? { ...state.draft.bbox } : submitSpec.bbox;
      const nearbyText =
        submitSpec.targetType === 'pdf_region' && submitSpec.pageEl && activeBbox
          ? extractNearbyPdfText(submitSpec.pageEl, activeBbox)
          : submitSpec.nearbyText || null;

      const snapshotRefs = [...refItems];
      const stayPinnedOpen = Boolean(state.composerPin.pinned);
      const retainedUrls = stayPinnedOpen
        ? [submitCropUrl, ...snapshotRefs.map((r) => r.previewUrl)].filter(Boolean)
        : [...objectUrls];
      const submitVisibility = draftVisibility === 'private' ? 'private' : 'public';
      const optimisticId = `opt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      const optimisticComment = {
        id: optimisticId,
        short_id: '…',
        project_id: projectId,
        target_type: submitSpec.targetType,
        page: submitSpec.page || null,
        build_fingerprint:
          submitSpec.targetType === 'pdf_region' || submitSpec.targetType === 'pdf_text'
            ? getBuildFingerprintForPage(submitSpec.page)
            : null,
        file_path: submitSpec.filePath || null,
        start_line: submitSpec.startLine || null,
        end_line: submitSpec.endLine || submitSpec.startLine || null,
        bbox: activeBbox || null,
        highlight_rects: submitSpec.highlightRects || null,
        quote: submitSpec.quote || null,
        context_before: submitSpec.contextBefore || null,
        context_after: submitSpec.contextAfter || null,
        nearby_text: nearbyText,
        synctex_file: submitSynctex ? submitSynctex.file : null,
        synctex_line: submitSynctex ? submitSynctex.line : null,
        crop_url: submitCropUrl,
        context_url: null,
        ref_images: snapshotRefs.map((r) => ({ filename: 'pending', url: r.previewUrl })),
        comment: text,
        author: {
          id: (state.currentUser && state.currentUser.id) || '',
          name: t('savingAuthor'),
          email: (state.currentUser && state.currentUser.email) || '',
        },
        visibility: submitVisibility,
        status: 'open',
        resolution_note: '',
        replies: [],
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        _optimistic: true,
      };

      // Optimistic transition: pinned stays open in lightweight idle state; unpinned closes immediately!
      if (stayPinnedOpen) {
        enterIdleState(t('commentWord'));
      } else {
        closeComposer(true);
      }
      try {
        upsertLocalComment(optimisticComment);
      } catch (uiErr) {
        console.warn('[overleaf-annotator] optimistic UI sync failed:', uiErr);
      }

      const idleVersionAtSubmit = specVersion;

      const uploadTask = (async () => {
        try {
          if (submitPendingCrop) {
            try {
              await submitPendingCrop;
            } catch (_) {}
          }

          let finalCropBlob = submitCropBlob;
          let finalContextBlob = null;

          if (
            (submitSpec.targetType === 'pdf_region' || submitSpec.targetType === 'image_file') &&
            submitSpec.sourceEl &&
            activeBbox
          ) {
            if (!finalCropBlob) {
              finalCropBlob = await captureCropBlobOnly(submitSpec.sourceEl, activeBbox);
            }
            if (submitCancelIdleCtx) submitCancelIdleCtx();
            const ctxP =
              submitContextPromise ||
              captureContextBlobOnly(submitSpec.sourceEl, activeBbox).catch(() => null);
            finalContextBlob = await ctxP;
          }

          const compressedRefs = await Promise.all(snapshotRefs.map((r) => r.readyPromise));

          const payload = {
            target_type: submitSpec.targetType,
            comment: text,
            project_name: state.projectName,
            visibility: submitVisibility,
            page: submitSpec.page || null,
            build_fingerprint:
              submitSpec.targetType === 'pdf_region' || submitSpec.targetType === 'pdf_text'
                ? getBuildFingerprintForPage(submitSpec.page)
                : null,
            pdf_url:
              submitSpec.targetType === 'pdf_region' || submitSpec.targetType === 'pdf_text'
                ? state.compileMeta.pdfUrl
                : null,
            file_path: submitSpec.filePath || null,
            start_line: submitSpec.startLine || null,
            end_line: submitSpec.endLine || null,
            bbox: activeBbox || null,
            highlight_rects: submitSpec.highlightRects || null,
            quote: submitSpec.quote || null,
            context_before: submitSpec.contextBefore || null,
            context_after: submitSpec.contextAfter || null,
            nearby_text: nearbyText,
            synctex_file: submitSynctex ? submitSynctex.file : null,
            synctex_line: submitSynctex ? submitSynctex.line : null,
          };

          const fd = new FormData();
          fd.append('payload', JSON.stringify(payload));
          if (finalCropBlob) fd.append('crop_image', finalCropBlob, 'crop.png');
          if (finalContextBlob) fd.append('context_image', finalContextBlob, 'context.jpg');
          compressedRefs.forEach((cr, idx) => {
            if (cr && cr.blob) {
              fd.append('ref_images', cr.blob, `ref_${idx + 1}.${cr.ext || 'jpg'}`);
            }
          });

          const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
          const fetchTimer = ctrl ? setTimeout(() => ctrl.abort(), 30000) : null;
          let res;
          try {
            res = await fetch(`${API_BASE}/projects/${projectId}/comments`, {
              method: 'POST',
              credentials: 'same-origin',
              body: fd,
              ...(ctrl ? { signal: ctrl.signal } : {}),
            });
          } finally {
            if (fetchTimer) clearTimeout(fetchTimer);
          }
          if (!res.ok) {
            let detail = `HTTP ${res.status}`;
            try {
              const errJson = await res.json();
              if (errJson.detail) detail = String(errJson.detail);
            } catch (_) {}
            throw new Error(detail);
          }
          const data = await res.json();
          if (data && data.comment) {
            upsertLocalComment(data.comment, optimisticId);
            if (
              stayPinnedOpen &&
              isIdle &&
              specVersion === idleVersionAtSubmit &&
              idleStrongEl &&
              idleStrongEl.isConnected
            ) {
              lastIdleLabel = data.comment.short_id;
              idleStrongEl.textContent = t('addedPrefix', { id: data.comment.short_id });
            }
            showToast(t('addedToast', { id: data.comment.short_id }));
          } else {
            removeLocalComment(optimisticId);
          }
        } catch (err) {
          removeLocalComment(optimisticId);
          showToast(t('saveFailed', { msg: err.message }), { duration: 4500 });
        } finally {
          setTimeout(() => {
            for (const u of retainedUrls) URL.revokeObjectURL(u);
          }, 1500);
        }
      })();

      state.pendingUploads.add(uploadTask);
      uploadTask.finally(() => state.pendingUploads.delete(uploadTask));
    }

    submitBtn.addEventListener('click', doSubmit);

    textarea.addEventListener('keydown', (e) => {
      if (e.isComposing || isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeComposer(false);
        return;
      }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
        e.preventDefault();
        doSubmit();
      }
    });

    const pinBtn = el(
      'button',
      {
        type: 'button',
        className: `ola-icon-btn${state.composerPin.pinned ? ' ola-pinned' : ''}`,
        dataset: { testid: 'ola-composer-pin' },
        'aria-pressed': String(state.composerPin.pinned),
        title: state.composerPin.pinned ? t('pinTitleOn') : t('pinTitleOff'),
        onClick: (e) => {
          e.stopPropagation();
          if (state.composerPin.pinned) {
            state.composerPin = { pinned: false, left: null, top: null };
            saveComposerPinState(state.composerPin);
            updatePinButtonUI();
            showToast(t('unpinnedToast'));
            if (isIdle) {
              closeComposer(false);
            }
          } else {
            const rect = popoverEl.getBoundingClientRect();
            const pos = clampComposerPosition(popoverEl, rect.left, rect.top);
            state.composerPin = { pinned: true, left: pos.left, top: pos.top };
            saveComposerPinState(state.composerPin);
            updatePinButtonUI();
            showToast(t('pinnedToast'));
          }
        },
      },
      ICONS.pin()
    );

    function updatePinButtonUI() {
      const pinned = Boolean(state.composerPin.pinned);
      pinBtn.classList.toggle('ola-pinned', pinned);
      pinBtn.setAttribute('aria-pressed', String(pinned));
      pinBtn.title = pinned ? t('pinTitleOn') : t('pinTitleOff');
    }

    const composerCloseBtn = el(
      'button',
      {
        type: 'button',
        className: 'ola-icon-btn',
        dataset: { testid: 'ola-composer-close' },
        title: t('closeEscTitle'),
        onClick: () => closeComposer(false),
      },
      ICONS.close()
    );

    const composerHeaderEl = el(
      'div',
      {
        className: 'ola-composer-header',
        dataset: { testid: 'ola-composer-header' },
        title: t('dragHeaderTitle'),
      },
      el(
        'div',
        { className: 'ola-composer-title' },
        titleTextEl,
        synctexChip
      ),
      el(
        'div',
        { className: 'ola-btn-row', style: { gap: '4px', flexShrink: '0' } },
        pinBtn,
        composerCloseBtn
      )
    );

    composerHeaderEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (e.target && e.target instanceof Element && e.target.closest('button, a, input, select')) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const origRect = popoverEl.getBoundingClientRect();
      let lastPos = { left: origRect.left, top: origRect.top };

      popoverEl.classList.add('ola-dragging');
      composerHeaderEl.classList.add('ola-dragging');
      state.isDraggingComposer = true;

      const onMove = (ev) => {
        ev.preventDefault();
        lastPos = applyComposerPosition(
          popoverEl,
          origRect.left + (ev.clientX - startX),
          origRect.top + (ev.clientY - startY)
        );
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        state.isDraggingComposer = false;
        popoverEl.classList.remove('ola-dragging');
        composerHeaderEl.classList.remove('ola-dragging');
        if (state.composerPin.pinned) {
          state.composerPin = { pinned: true, left: lastPos.left, top: lastPos.top };
          saveComposerPinState(state.composerPin);
        }
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    });

    const addRefBtn = el(
      'button',
      {
        type: 'button',
        className: 'ola-icon-btn',
        title: t('addRefTitle'),
        onClick: () => fileInput.click(),
      },
      ICONS.image()
    );
    const composerHintEl = el('span', { className: 'ola-composer-hint', text: t('composerHint') });
    const composerCancelBtn = el('button', {
      type: 'button',
      className: 'ola-btn',
      text: t('cancel'),
      onClick: () => closeComposer(false),
    });

    const popoverEl = el(
      'div',
      {
        className: 'ola-composer',
        dataset: { testid: 'ola-composer' },
        onPaste: handlePaste,
      },
      composerHeaderEl,
      previewWrap,
      el('div', { className: 'ola-composer-body' }, textarea, refStrip, fileInput),
      el(
        'div',
        { className: 'ola-composer-footer' },
        el('div', { className: 'ola-btn-row' }, addRefBtn, visPillBtn, composerHintEl),
        el('div', { className: 'ola-btn-row' }, composerCancelBtn, submitBtn)
      )
    );

    applySpecInPlace(spec, true);
    rootEl.appendChild(popoverEl);
    positionPopover(popoverEl, spec.anchorRect);

    state.composer = {
      el: popoverEl,
      objectUrls,
      get isIdle() {
        return isIdle;
      },
      setSpec: (nextSpec) => applySpecInPlace(nextSpec, false),
      syncIsolationVisibility: () => {
        draftVisibility = state.isolationMode ? 'private' : 'public';
        updateVisPillUI();
      },
      refreshLanguage: () => {
        titleTextEl.textContent = formatComposerTitle(currentSpec);
        composerHeaderEl.title = t('dragHeaderTitle');
        composerCloseBtn.title = t('closeEscTitle');
        updatePinButtonUI();
        updateVisPillUI();
        addRefBtn.title = t('addRefTitle');
        composerHintEl.textContent = t('composerHint');
        composerCancelBtn.textContent = t('cancel');
        submitBtn.textContent = t('addCommentBtn');
        textarea.placeholder = isIdle ? t('composerIdlePlaceholder') : t('composerPlaceholder');
        if (isIdle && idleStrongEl && previewWrap.firstChild) {
          idleStrongEl.textContent = t('addedPrefix', { id: lastIdleLabel || t('commentWord') });
          previewWrap.textContent = '';
          previewWrap.appendChild(
            el(
              'div',
              { className: 'ola-composer-idle', dataset: { testid: 'ola-composer-idle' } },
              idleStrongEl,
              t('idleSuffix')
            )
          );
        }
        renderRefStrip();
      },
      cancelIdleContext: () => {
        if (cancelIdleContext) cancelIdleContext();
      },
      updatePreview: (sourceEl, newBbox) => {
        if (currentSpec) currentSpec.bbox = newBbox;
        scheduleDeferredContext(sourceEl, newBbox);
        pendingCropPromise = captureCropBlobOnly(sourceEl, newBbox)
          .then((blob) => {
            latestCropBlob = blob;
            const nextUrl = URL.createObjectURL(blob);
            objectUrls.push(nextUrl);
            latestCropUrl = nextUrl;
            if (cropPreviewImg) cropPreviewImg.src = nextUrl;
          })
          .catch(() => {});
        return pendingCropPromise;
      },
    };

    setTimeout(() => textarea.focus(), 10);
  }

  // ---------------------------------------------------------------------------
  // PDF Box Mode Banner & Toolbar Button (localStorage persisted)
  // ---------------------------------------------------------------------------
  let boxBannerEl = null;

  function updateBoxBannerPosition() {
    if (!state.boxMode) {
      if (boxBannerEl && boxBannerEl.parentNode) boxBannerEl.parentNode.removeChild(boxBannerEl);
      boxBannerEl = null;
      return;
    }
    const viewer = document.querySelector('.pdf-viewer, .pdfjs-viewer-outer');
    if (!viewer) return;
    const rect = viewer.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    if (!boxBannerEl) {
      boxBannerEl = el(
        'div',
        { className: 'ola-box-banner', dataset: { testid: 'ola-box-banner' } },
        el('span', { text: t('boxBannerText') }),
        el('button', {
          type: 'button',
          className: 'ola-box-banner-exit',
          text: t('exit'),
          onClick: () => setBoxMode(false),
        })
      );
      rootEl.appendChild(boxBannerEl);
    }
    boxBannerEl.style.left = `${rect.left}px`;
    boxBannerEl.style.top = `${rect.top}px`;
    boxBannerEl.style.width = `${rect.width}px`;
  }

  function setBoxMode(enabled) {
    state.boxMode = Boolean(enabled);
    savePersistedBoxMode(state.boxMode);
    const pdfPane = document.querySelector('.pdf-viewer, .pdfjs-viewer-outer');
    if (pdfPane) {
      pdfPane.classList.toggle('ola-pdf-box-mode', state.boxMode);
    }
    const btn = document.getElementById('ola-pdf-box-btn');
    if (btn) {
      btn.classList.toggle('ola-active', state.boxMode);
      btn.setAttribute('aria-pressed', String(state.boxMode));
    }
    if (!state.boxMode) {
      clearDraft();
    } else {
      hideFloatPill();
    }
    updateBoxBannerPosition();
  }

  function ensurePdfToolbarButton() {
    const existing = document.getElementById('ola-pdf-box-btn');
    if (existing && existing.isConnected) {
      existing.classList.toggle('ola-active', state.boxMode);
      existing.setAttribute('aria-pressed', String(state.boxMode));
      return;
    }
    const container =
      document.querySelector('.toolbar-pdf-hybrid .toolbar-pdf-left') ||
      document.querySelector('.toolbar-pdf-hybrid') ||
      document.querySelector('.toolbar-pdf');
    if (!container) return;

    const btn = el(
      'button',
      {
        id: 'ola-pdf-box-btn',
        type: 'button',
        className: `ola-pdf-box-btn${state.boxMode ? ' ola-active' : ''}`,
        title: t('boxBtnTitle'),
        'aria-pressed': String(state.boxMode),
        dataset: { testid: 'ola-pdf-box-btn' },
        onClick: (e) => {
          e.preventDefault();
          e.stopPropagation();
          setBoxMode(!state.boxMode);
        },
      },
      ICONS.box(),
      el('span', { text: t('boxBtnLabel') })
    );
    container.appendChild(btn);
  }

  // ---------------------------------------------------------------------------
  // PDF Page Layers, Smart Non-Text Drag-to-Box, and Forced Box Mode
  // ---------------------------------------------------------------------------
  function openDiffPage(commentId = null) {
    const qs = new URLSearchParams({ project: projectId });
    if (commentId) qs.set('comment', commentId);
    window.open(`/_annotator/static/diff.html?${qs.toString()}`, '_blank', 'noopener');
  }

  function isStalePdfComment(comment) {
    if (!comment.build_fingerprint) return false;
    if (comment.build_fingerprint.startsWith('ph1:')) {
      if (!state.currentPageHashesLoaded) return false;
      const pKey = String(comment.page || 1);
      const curHash = state.currentPageHashes[pKey];
      return !curHash || curHash !== comment.build_fingerprint;
    }
    if (comment.build_fingerprint.startsWith('ch1:')) {
      if (!state.currentContentHash) return false;
      return comment.build_fingerprint !== state.currentContentHash;
    }
    const curBuildId = state.compileMeta.buildId || state.currentBuildFingerprint;
    if (!curBuildId) return false;
    return comment.build_fingerprint !== curBuildId;
  }

  // ---------------------------------------------------------------------------
  // Exact Text-Layer Relocation for Stale pdf_text Comments
  // ---------------------------------------------------------------------------
  const RELOC_CHAR_MAP = {
    '\ufb00': 'ff',
    '\ufb01': 'fi',
    '\ufb02': 'fl',
    '\ufb03': 'ffi',
    '\ufb04': 'ffl',
    '\u2018': "'",
    '\u2019': "'",
    '\u201c': '"',
    '\u201d': '"',
    '\u00a0': ' ',
    '\u00ad': '',
    '\u200b': '',
  };

  function _normalizeRelocString(raw, dehyphen = false) {
    if (!raw) return '';
    let s = '';
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      s += Object.prototype.hasOwnProperty.call(RELOC_CHAR_MAP, ch) ? RELOC_CHAR_MAP[ch] : ch;
    }
    if (dehyphen) {
      // Join line-broken hyphenated words (including ACL 3-digit line numbers before newline)
      s = s.replace(/([A-Za-z])-\s*(?:\d{1,4}\s*)?(?:\r?\n|\s+)(?=[a-z])/g, '$1');
      // Strip embedded ACL 3-digit margin line numbers glued to line breaks or adjacent words
      s = s.replace(/\s*\d{3}\s*\r?\n/g, ' ');
      s = s.replace(/(^|[\s,.;:—–-])\d{3}(?=[A-Za-z])/g, '$1 ');
      s = s.replace(/([,.;:—–-])\d{3}(?=$|\s)/g, '$1');
    }
    return s.replace(/\s+/g, ' ').trim();
  }

  function collectPageTextEntries(pageEl) {
    const textLayer = pageEl && pageEl.querySelector('.textLayer');
    if (!textLayer) return null;
    const pageRect = pageEl.getBoundingClientRect();
    if (!pageRect.width || !pageRect.height) return null;

    const entries = [];
    const walker = document.createTreeWalker(textLayer, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const raw = node.nodeValue || '';
      if (!raw) continue;
      const parent = node.parentElement;
      if (!parent) continue;
      const r = parent.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;

      const trimmed = raw.trim();
      const nx0 = (r.left - pageRect.left) / pageRect.width;
      const ny0 = (r.top - pageRect.top) / pageRect.height;
      const nx1 = (r.right - pageRect.left) / pageRect.width;
      const ny1 = (r.bottom - pageRect.top) / pageRect.height;
      const isPureNum = Boolean(trimmed && /^\d{1,4}$/.test(trimmed));
      entries.push({ node, parent, raw, trimmed, r, nx0, ny0, nx1, ny1, isPureNum });
    }

    // Estimate non-numeric body text horizontal envelope to filter ACL & NeurIPS/ICLR review line numbers
    let bodyX0 = Infinity;
    let bodyX1 = -Infinity;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (!e.trimmed || e.isPureNum) continue;
      if (e.ny1 >= 0.055 && e.ny0 <= 0.91 && e.nx1 >= 0.05 && e.nx0 <= 0.95) {
        if (e.nx0 < bodyX0) bodyX0 = e.nx0;
        if (e.nx1 > bodyX1) bodyX1 = e.nx1;
      }
    }
    if (!Number.isFinite(bodyX0) || !Number.isFinite(bodyX1)) {
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!e.trimmed || e.isPureNum) continue;
        if (e.nx0 < bodyX0) bodyX0 = e.nx0;
        if (e.nx1 > bodyX1) bodyX1 = e.nx1;
      }
    }
    const hasBodyBounds = Number.isFinite(bodyX0) && Number.isFinite(bodyX1) && bodyX1 > bodyX0;

    const skipIdx = new Set();
    const markAlignedMarginColumn = (candIndices) => {
      if (candIndices.length < 4) return;
      for (const key of ['nx1', 'nx0']) {
        const vals = candIndices
          .map((idx) => [entries[idx][key], idx])
          .sort((a, b) => a[0] - b[0]);
        let right = 0;
        for (let left = 0; left < vals.length; left++) {
          const anchor = vals[left][0];
          while (right < vals.length && vals[right][0] - anchor <= 0.025) right++;
          if (right - left >= 4) {
            const yMids = [];
            for (let k = left; k < right; k++) {
              const e = entries[vals[k][1]];
              yMids.push((e.ny0 + e.ny1) * 0.5);
            }
            yMids.sort((a, b) => a - b);
            let distinctRows = 1;
            let lastY = yMids[0];
            for (let k = 1; k < yMids.length; k++) {
              if (yMids[k] - lastY >= 0.006) {
                distinctRows++;
                lastY = yMids[k];
              }
            }
            if (distinctRows >= 4) {
              for (let k = left; k < right; k++) skipIdx.add(vals[k][1]);
            }
          }
        }
      }
    };

    if (hasBodyBounds) {
      const leftCands = [];
      const rightCands = [];
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (!e.isPureNum) continue;
        if (e.nx1 < bodyX0 - 0.008 && e.nx1 < 0.24) leftCands.push(i);
        else if (e.nx0 > bodyX1 + 0.008 && e.nx0 > 0.76) rightCands.push(i);
      }
      markAlignedMarginColumn(leftCands);
      markAlignedMarginColumn(rightCands);
    }

    // Narrow outer-margin safety fallback for short pages (< 4 lines)
    for (let i = 0; i < entries.length; i++) {
      if (skipIdx.has(i)) continue;
      const e = entries[i];
      if (!e.isPureNum) continue;
      const outsideLeft = !hasBodyBounds || e.nx1 < bodyX0 - 0.004;
      const outsideRight = !hasBodyBounds || e.nx0 > bodyX1 + 0.004;
      if (/^\d{3}$/.test(e.trimmed) && ((e.nx1 < 0.095 && outsideLeft) || (e.nx0 > 0.905 && outsideRight))) {
        skipIdx.add(i);
      } else if ((e.nx1 < 0.082 && outsideLeft) || (e.nx0 > 0.918 && outsideRight)) {
        skipIdx.add(i);
      }
    }

    return { textLayer, pageRect, entries, skipIdx };
  }

  function markPageMarginLineNumbers(pageEl) {
    const textLayer = pageEl && pageEl.querySelector('.textLayer');
    if (!textLayer) return;
    const textLen = (textLayer.textContent || '').length;
    if (textLen === 0) return;
    const rect = pageEl.getBoundingClientRect();
    const sig = `${textLen}:${Math.round(rect.width)}`;
    if (textLayer.dataset.olaLinenoSig === sig) return;

    // Clear previous display:none tags before re-measuring (e.g. after zoom/relayout)
    textLayer.querySelectorAll('.ola-margin-lineno').forEach((elNode) => {
      elNode.classList.remove('ola-margin-lineno');
    });
    const info = collectPageTextEntries(pageEl);
    if (!info || info.entries.length === 0) return;
    textLayer.dataset.olaLinenoSig = sig;

    const skipParents = new Set();
    for (const idx of info.skipIdx) {
      const parent = info.entries[idx].parent;
      if (
        parent &&
        parent !== textLayer &&
        parent.tagName === 'SPAN' &&
        /^\d{1,4}$/.test((parent.textContent || '').trim())
      ) {
        skipParents.add(parent);
      }
    }
    textLayer.querySelectorAll('.ola-margin-lineno').forEach((elNode) => {
      if (!skipParents.has(elNode)) elNode.classList.remove('ola-margin-lineno');
    });
    skipParents.forEach((elNode) => {
      elNode.classList.add('ola-margin-lineno');
    });
  }

  function _buildPageTextStream(pageEl, dehyphen = false) {
    const info = collectPageTextEntries(pageEl);
    if (!info) return null;
    const { entries, skipIdx, pageRect } = info;

    const chars = [];
    const map = [];
    let prevRect = null;

    for (let idx = 0; idx < entries.length; idx++) {
      if (skipIdx.has(idx)) continue;
      const { node: textNode, raw, trimmed, r } = entries[idx];

      const newLine =
        prevRect &&
        Math.abs(r.top - prevRect.top) > Math.max(4, Math.min(r.height, prevRect.height) * 0.5);
      const horizGap =
        prevRect &&
        !newLine &&
        r.left - prevRect.right > Math.max(1.5, Math.min(r.height, prevRect.height) * 0.12);

      if (
        dehyphen &&
        newLine &&
        chars.length >= 2 &&
        chars[chars.length - 1] === '-' &&
        /[A-Za-z]/.test(chars[chars.length - 2]) &&
        /^[a-z]/.test(trimmed)
      ) {
        chars.pop();
        map.pop();
      } else if ((newLine || horizGap) && chars.length > 0 && chars[chars.length - 1] !== ' ') {
        chars.push(' ');
        map.push(null);
      }

      for (let i = 0; i < raw.length; i++) {
        const ch = raw[i];
        const expanded = Object.prototype.hasOwnProperty.call(RELOC_CHAR_MAP, ch)
          ? RELOC_CHAR_MAP[ch]
          : ch;
        for (let k = 0; k < expanded.length; k++) {
          const ec = expanded[k];
          if (/\s/.test(ec)) {
            if (chars.length > 0 && chars[chars.length - 1] !== ' ') {
              chars.push(' ');
              map.push({ node: textNode, offset: i, srcLen: 1 });
            }
          } else {
            chars.push(ec);
            map.push({ node: textNode, offset: i, srcLen: 1 });
          }
        }
      }
      prevRect = r;
    }

    while (chars.length > 0 && chars[chars.length - 1] === ' ') {
      chars.pop();
      map.pop();
    }
    return { text: chars.join(''), map, pageRect };
  }

  function _scoreRelocContext(pageText, idx, quoteLen, normBefore, normAfter) {
    let score = 0;
    if (normBefore) {
      const bWant = normBefore.replace(/\s+/g, '');
      const bGot = pageText.slice(Math.max(0, idx - 80), idx).replace(/\s+/g, '');
      const maxLen = Math.min(40, bWant.length, bGot.length);
      let matched = 0;
      while (
        matched < maxLen &&
        bWant[bWant.length - 1 - matched] === bGot[bGot.length - 1 - matched]
      ) {
        matched += 1;
      }
      score += matched;
    }
    if (normAfter) {
      const aWant = normAfter.replace(/\s+/g, '');
      const aGot = pageText.slice(idx + quoteLen, idx + quoteLen + 80).replace(/\s+/g, '');
      const maxLen = Math.min(40, aWant.length, aGot.length);
      let matched = 0;
      while (matched < maxLen && aWant[matched] === aGot[matched]) {
        matched += 1;
      }
      score += matched;
    }
    return score;
  }

  function _matchInTextStream(stream, normQuote, normBefore, normAfter) {
    if (!stream || !stream.text || !normQuote || normQuote.length < 3) return null;
    if (normQuote.length < 6 && !normBefore && !normAfter) return null;

    const hits = [];
    let pos = 0;
    while (pos <= stream.text.length - normQuote.length) {
      const found = stream.text.indexOf(normQuote, pos);
      if (found < 0) break;
      hits.push(found);
      pos = found + 1;
      if (hits.length > 16) return null;
    }
    if (hits.length === 0) return null;

    if (hits.length === 1) {
      const idx = hits[0];
      if (normQuote.length < 12 && (normBefore || normAfter)) {
        const sc = _scoreRelocContext(stream.text, idx, normQuote.length, normBefore, normAfter);
        if (sc < 4) return null;
      }
      return { start: idx, end: idx + normQuote.length };
    }

    // Multiple occurrences on the page: require unambiguous context_before / context_after disambiguation
    if (!normBefore && !normAfter) return null;
    const scored = hits
      .map((idx) => ({
        idx,
        score: _scoreRelocContext(stream.text, idx, normQuote.length, normBefore, normAfter),
      }))
      .sort((a, b) => b.score - a.score);

    if (scored[0].score < 8 || scored[0].score - scored[1].score < 4) {
      return null;
    }
    return { start: scored[0].idx, end: scored[0].idx + normQuote.length };
  }

  function _rangeToNormalizedBbox(stream, match, origBbox) {
    let s = match.start;
    let e = match.end - 1;
    while (s <= e && !stream.map[s]) s += 1;
    while (e >= s && !stream.map[e]) e -= 1;
    if (s > e) return null;

    const startRef = stream.map[s];
    const endRef = stream.map[e];
    if (!startRef || !endRef || !startRef.node.isConnected || !endRef.node.isConnected) return null;

    try {
      const range = document.createRange();
      range.setStart(startRef.node, Math.min(startRef.offset, startRef.node.nodeValue.length));
      range.setEnd(
        endRef.node,
        Math.min(endRef.offset + (endRef.srcLen || 1), endRef.node.nodeValue.length)
      );
      const pr = stream.pageRect;
      const clientRects = Array.from(range.getClientRects()).filter(
        (r) =>
          r.width > 1 &&
          r.height > 1 &&
          r.right >= pr.left - 10 &&
          r.left <= pr.right + 10 &&
          r.bottom >= pr.top - 10 &&
          r.top <= pr.bottom + 10
      );
      if (clientRects.length === 0) return null;

      let minL = Infinity;
      let minT = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      const highlightRects = [];
      for (const r of clientRects) {
        minL = Math.min(minL, r.left);
        minT = Math.min(minT, r.top);
        maxR = Math.max(maxR, r.right);
        maxB = Math.max(maxB, r.bottom);
        highlightRects.push({
          x: clamp((r.left - pr.left) / pr.width, 0, 1),
          y: clamp((r.top - pr.top) / pr.height, 0, 1),
          w: clamp(r.width / pr.width, 0.001, 1),
          h: clamp(r.height / pr.height, 0.001, 1),
        });
      }

      const bbox = {
        x: clamp((minL - pr.left) / pr.width, 0, 1),
        y: clamp((minT - pr.top) / pr.height, 0, 1),
        w: clamp((maxR - minL) / pr.width, 0.002, 1),
        h: clamp((maxB - minT) / pr.height, 0.002, 1),
      };

      const maxAllowedH = Math.max(0.35, ((origBbox && origBbox.h) || 0) * 2.5);
      if (bbox.w <= 0.002 || bbox.h <= 0.002 || bbox.w > 0.98 || bbox.h > maxAllowedH) {
        return null;
      }
      return { bbox, highlightRects };
    } catch (_) {
      return null;
    }
  }

  function relocateStalePdfText(pageEl, comment) {
    if (!pageEl || !comment || comment.target_type !== 'pdf_text' || !comment.quote) return null;

    // Pass 1: exact whitespace-normalized match
    const exactStream = _buildPageTextStream(pageEl, false);
    if (!exactStream || !exactStream.text) return null;

    const exactQuote = _normalizeRelocString(comment.quote, false);
    const exactBefore = _normalizeRelocString(comment.context_before || '', false);
    const exactAfter = _normalizeRelocString(comment.context_after || '', false);
    const exactHit = _matchInTextStream(exactStream, exactQuote, exactBefore, exactAfter);
    if (exactHit) {
      return _rangeToNormalizedBbox(exactStream, exactHit, comment.bbox);
    }

    // Pass 2: de-hyphenated & margin-line-number-cleaned match (handles column reflow)
    const cleanQuote = _normalizeRelocString(comment.quote, true);
    if (!cleanQuote || cleanQuote === exactQuote) {
      // Even if quote itself didn't change, the target page might have newly hyphenated it
      const dehyStream = _buildPageTextStream(pageEl, true);
      if (!dehyStream || dehyStream.text === exactStream.text) return null;
      const dehyBefore = _normalizeRelocString(comment.context_before || '', true);
      const dehyAfter = _normalizeRelocString(comment.context_after || '', true);
      const dehyHit = _matchInTextStream(dehyStream, cleanQuote, dehyBefore, dehyAfter);
      return dehyHit ? _rangeToNormalizedBbox(dehyStream, dehyHit, comment.bbox) : null;
    }

    const dehyStream = _buildPageTextStream(pageEl, true);
    if (!dehyStream || !dehyStream.text) return null;
    const dehyBefore = _normalizeRelocString(comment.context_before || '', true);
    const dehyAfter = _normalizeRelocString(comment.context_after || '', true);
    const dehyHit = _matchInTextStream(dehyStream, cleanQuote, dehyBefore, dehyAfter);
    return dehyHit ? _rangeToNormalizedBbox(dehyStream, dehyHit, comment.bbox) : null;
  }

  function isPointOnPdfText(clientX, clientY, target, pageEl) {
    // Direct hit on a non-empty .textLayer span
    if (target && target instanceof Element) {
      const directSpan = target.closest('.textLayer span');
      if (directSpan && (directSpan.textContent || '').trim().length > 0) {
        const r = directSpan.getBoundingClientRect();
        if (
          r.width > 0 &&
          r.height > 0 &&
          clientX >= r.left - 2 &&
          clientX <= r.right + 2 &&
          clientY >= r.top - 2 &&
          clientY <= r.bottom + 2
        ) {
          return true;
        }
      }
    }

    // Check elementsFromPoint in case a transparent wrapper sat above span
    if (typeof document.elementsFromPoint === 'function') {
      const hits = document.elementsFromPoint(clientX, clientY);
      for (const h of hits) {
        if (h.matches && h.matches('.textLayer span') && (h.textContent || '').trim().length > 0) {
          const r = h.getBoundingClientRect();
          if (
            r.width > 0 &&
            r.height > 0 &&
            clientX >= r.left - 2 &&
            clientX <= r.right + 2 &&
            clientY >= r.top - 2 &&
            clientY <= r.bottom + 2
          ) {
            return true;
          }
        }
      }
    }

    // Also inspect nearby spans inside this page's .textLayer within 2px tolerance
    const textLayer = pageEl && pageEl.querySelector('.textLayer');
    if (textLayer) {
      const spans = textLayer.querySelectorAll('span');
      for (const sp of spans) {
        if ((sp.textContent || '').trim().length === 0) continue;
        const r = sp.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (
          clientX >= r.left - 2 &&
          clientX <= r.right + 2 &&
          clientY >= r.top - 2 &&
          clientY <= r.bottom + 2
        ) {
          return true;
        }
      }
    }
    return false;
  }

  function bindPdfPageLayer(pageEl) {
    const pageNum = parseInt(pageEl.getAttribute('data-page-number') || '0', 10);
    if (!pageNum) return null;

    let layer = pageEl.querySelector(':scope > .ola-page-layer');
    if (!layer) {
      layer = el('div', { className: 'ola-page-layer', dataset: { page: String(pageNum) } });
      layer.addEventListener('mousedown', (e) => {
        if (!state.boxMode || e.button !== 0) return;
        if (e.target.closest('.ola-box-pin, .ola-draft-box')) return;
        e.preventDefault();
        e.stopPropagation();
        startBoxDraw(
          { clientX: e.clientX, clientY: e.clientY },
          { clientX: e.clientX, clientY: e.clientY },
          { kind: 'pdf', containerEl: layer, pageEl, page: pageNum }
        );
      });
      pageEl.appendChild(layer);
    }
    return layer;
  }

  // Smart intent routing in normal mode: drag on non-text PDF areas -> auto box draw!
  document.addEventListener('mousedown', (e) => {
    if (state.boxMode) return;
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!e.target || !(e.target instanceof Element)) return;
    if (e.target.closest('#ola-root, .ola-box-pin, .ola-draft-box')) return;
    if (e.target.closest('.annotationLayer a, .annotationLayer button, .annotationLayer input')) return;

    const pageEl = e.target.closest('.pdfViewer .page[data-page-number]');
    if (!pageEl) return;

    // Text spans keep 100% native text selection + dblclick SyncTeX!
    if (isPointOnPdfText(e.clientX, e.clientY, e.target, pageEl)) return;

    const pageNum = parseInt(pageEl.getAttribute('data-page-number') || '0', 10);
    if (!pageNum) return;
    const layer = bindPdfPageLayer(pageEl);
    if (!layer) return;

    const downX = e.clientX;
    const downY = e.clientY;
    let promoted = false;

    const cleanupPending = () => {
      window.removeEventListener('mousemove', onPendingMove);
      window.removeEventListener('mouseup', onPendingUp);
    };

    const onPendingMove = (ev) => {
      if (promoted) return;
      const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (dist < SMART_DRAG_THRESHOLD_PX) return;

      promoted = true;
      cleanupPending();
      ev.preventDefault();
      try {
        window.getSelection()?.removeAllRanges();
      } catch (_) {}
      hideFloatPill();

      const pdfPane = document.querySelector('.pdf-viewer, .pdfjs-viewer-outer');
      if (pdfPane) pdfPane.classList.add('ola-smart-drawing');

      startBoxDraw(
        { clientX: downX, clientY: downY },
        { clientX: ev.clientX, clientY: ev.clientY },
        {
          kind: 'pdf',
          containerEl: layer,
          pageEl,
          page: pageNum,
          onDone: () => {
            if (pdfPane) pdfPane.classList.remove('ola-smart-drawing');
          },
        }
      );
    };

    const onPendingUp = () => {
      cleanupPending();
    };

    window.addEventListener('mousemove', onPendingMove);
    window.addEventListener('mouseup', onPendingUp);
  });

  // ---------------------------------------------------------------------------
  // Spotlight Highlighting, Tag Collision Avoidance (< 24px), & Pin Passthrough
  // ---------------------------------------------------------------------------
  function applySpotlightClasses() {
    const activeId = state.spotlightCommentId || state.flashingCommentId || null;
    const containers = [
      ...document.querySelectorAll('.pdfViewer .page > .ola-page-layer'),
      imageOverlayEl,
    ];
    for (const container of containers) {
      if (!container) continue;
      let hasMatchingPin = false;
      const pins = container.querySelectorAll(':scope > .ola-box-pin');
      for (const pin of pins) {
        const isTarget = Boolean(activeId && pin.dataset.commentId === activeId);
        pin.classList.toggle('ola-spotlight', isTarget);
        if (isTarget) hasMatchingPin = true;
      }
      container.classList.toggle('ola-has-spotlight', hasMatchingPin);
    }
  }

  function setSpotlight(commentId) {
    if (state.spotlightCommentId === commentId) return;
    state.spotlightCommentId = commentId || null;
    applySpotlightClasses();
  }

  function layoutContainerTags(containerEl) {
    if (!containerEl || !containerEl.isConnected) return;
    const cRect = containerEl.getBoundingClientRect();
    if (!cRect.width || !cRect.height) return;

    const pins = Array.from(containerEl.querySelectorAll(':scope > .ola-box-pin'));
    if (pins.length === 0) return;

    // Deterministic order: top-to-bottom, left-to-right, then shortId
    const entries = pins
      .map((pin) => {
        const tag = pin.querySelector(':scope > .ola-box-tag');
        if (!tag) return null;
        const x = parseFloat(pin.style.left) / 100 || 0;
        const y = parseFloat(pin.style.top) / 100 || 0;
        const w = parseFloat(pin.style.width) / 100 || 0;
        const h = parseFloat(pin.style.height) / 100 || 0;
        const label = tag.textContent || '';
        const tagW = Math.max(26, tag.offsetWidth || label.length * 7 + 12);
        return {
          pin,
          tag,
          shortId: label,
          leftPx: x * cRect.width,
          topPx: y * cRect.height,
          rightPx: (x + w) * cRect.width,
          bottomPx: (y + h) * cRect.height,
          tagW,
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.topPx - b.topPx || a.leftPx - b.leftPx || a.shortId.localeCompare(b.shortId));

    const placed = []; // { cx, cy, left, top, w, h }
    const tagH = 18;

    function collides(left, top, w) {
      const cx = left + w / 2;
      const cy = top + tagH / 2;
      for (const p of placed) {
        // Check corner anchor distance (< 24px) AND actual tag rectangle overlap
        if (Math.hypot(left - p.left, top - p.top) < TAG_COLLISION_DIST_PX) return true;
        if (Math.hypot(cx - p.cx, cy - p.cy) < TAG_COLLISION_DIST_PX) return true;
        if (Math.abs(cx - p.cx) < (w + p.w) / 2 + 2 && Math.abs(cy - p.cy) < tagH + 2) return true;
      }
      return false;
    }

    for (const item of entries) {
      const candidates = [
        { pos: 'tl', left: item.leftPx - 2, top: item.topPx - 19, shiftX: null },
        { pos: 'tr', left: item.rightPx + 2 - item.tagW, top: item.topPx - 19, shiftX: null },
        { pos: 'bl', left: item.leftPx - 2, top: item.bottomPx + 1, shiftX: null },
        { pos: 'br', left: item.rightPx + 2 - item.tagW, top: item.bottomPx + 1, shiftX: null },
      ];

      let chosen = candidates.find((cand) => !collides(cand.left, cand.top, item.tagW));

      // If all 4 corners collide (e.g. 5+ identical overlapping boxes), stagger horizontally along top edge
      if (!chosen) {
        let step = 1;
        while (step <= 12) {
          const offset = step * (item.tagW + 4);
          const candLeft = item.leftPx - 2 + offset;
          const candTop = item.topPx - 19;
          if (!collides(candLeft, candTop, item.tagW)) {
            chosen = { pos: 'tl', left: candLeft, top: candTop, shiftX: -2 + offset };
            break;
          }
          step += 1;
        }
      }
      if (!chosen) chosen = candidates[0];

      item.tag.className = `ola-box-tag ola-tag-${chosen.pos}`;
      item.tag.dataset.tagPos = chosen.shiftX !== null ? 'tl-stack' : chosen.pos;
      if (chosen.shiftX !== null) {
        item.tag.style.left = `${chosen.shiftX}px`;
      } else {
        item.tag.style.left = '';
      }

      placed.push({
        left: chosen.left,
        top: chosen.top,
        cx: chosen.left + item.tagW / 2,
        cy: chosen.top + tagH / 2,
        w: item.tagW,
        h: tagH,
      });
    }
  }

  function layoutAllVisibleTags() {
    document.querySelectorAll('.pdfViewer .page > .ola-page-layer').forEach((layer) => {
      layoutContainerTags(layer);
    });
    if (imageOverlayEl.style.display !== 'none') {
      layoutContainerTags(imageOverlayEl);
    }
  }

  function normalizeTextHighlightRects(rawRects) {
    if (!Array.isArray(rawRects) || rawRects.length === 0) return [];
    let rects = rawRects
      .filter(
        (r) =>
          r &&
          typeof r.x === 'number' &&
          Number.isFinite(r.x) &&
          typeof r.y === 'number' &&
          Number.isFinite(r.y) &&
          typeof r.w === 'number' &&
          Number.isFinite(r.w) &&
          typeof r.h === 'number' &&
          Number.isFinite(r.h) &&
          r.w > 0 &&
          r.h > 0
      )
      .map((r) => ({ x: r.x, y: r.y, w: r.w, h: r.h }));
    if (rects.length <= 1) return rects;

    // Fixed-point merge of adjacent/overlapping fragments on the same horizontal text line
    // (smoothly merges PDF.js math/subscript spans while staying strictly below column gutters)
    let changed = true;
    while (changed && rects.length > 1) {
      changed = false;
      rects.sort((a, b) => a.y - b.y || a.x - b.x);
      const next = [];
      for (const r of rects) {
        let placed = false;
        for (let i = next.length - 1; i >= 0; i -= 1) {
          const m = next[i];
          if (r.y - (m.y + m.h) > 0.02) continue;
          const overlapY = Math.min(r.y + r.h, m.y + m.h) - Math.max(r.y, m.y);
          const minH = Math.min(r.h, m.h);
          if (overlapY < 0.45 * minH) continue;
          const gapX = Math.max(r.x - (m.x + m.w), m.x - (r.x + r.w));
          if (gapX <= 0.020) {
            const x0 = Math.min(m.x, r.x);
            const y0 = Math.min(m.y, r.y);
            const x1 = Math.max(m.x + m.w, r.x + r.w);
            const y1 = Math.max(m.y + m.h, r.y + r.h);
            m.x = x0;
            m.y = y0;
            m.w = x1 - x0;
            m.h = y1 - y0;
            placed = true;
            changed = true;
            break;
          }
        }
        if (!placed) next.push(r);
      }
      rects = next;
    }
    return rects.sort((a, b) => a.y - b.y || a.x - b.x);
  }

  function buildBoxPinElement(c, containerEl, zIndex, makeDrawCtx, opts = {}) {
    const relocated = Boolean(opts && opts.relocated);
    const isTextSegment = Boolean(opts && opts.isTextSegment);
    const showTag = !opts || opts.showTag !== false;
    const renderBbox = (opts && opts.bbox) || c.bbox;
    const stale =
      !relocated &&
      (c.target_type === 'pdf_region' || c.target_type === 'pdf_text') &&
      isStalePdfComment(c);
    const activeId = state.spotlightCommentId || state.flashingCommentId;
    const isSpot = Boolean(activeId && activeId === c.id);

    const isPrivate = c.visibility === 'private';

    const tagEl = showTag
      ? el('div', {
          className: 'ola-box-tag ola-tag-tl',
          dataset: { tagPos: 'tl' },
          text: c.short_id,
        })
      : null;

    const badgeNote = relocated ? ` (${t('relocatedBuild')})` : stale ? ` (${t('staleBuild')})` : '';

    const pin = el(
      'div',
      {
        className: `ola-box-pin${c.target_type === 'pdf_text' ? ' ola-box-text' : ''}${isTextSegment ? ' ola-box-text-seg' : ''}${isPrivate ? ' ola-box-private' : ''}${relocated ? ' ola-box-relocated' : ''}${stale ? ' ola-box-stale' : ''}${isSpot ? ' ola-spotlight' : ''}${state.flashingCommentId === c.id ? ' ola-flash' : ''}`,
        dataset: {
          commentId: c.id,
          shortId: c.short_id,
          visibility: c.visibility || 'public',
          stale: stale ? '1' : '0',
          relocated: relocated ? '1' : '0',
          textSeg: isTextSegment ? '1' : '0',
        },
        title: `[${c.short_id}]${badgeNote} ${c.comment}`,
        style: { zIndex: String(zIndex) },
      },
      tagEl
    );
    applyBoxStyles(pin, renderBbox);

    pin.addEventListener('mouseenter', () => {
      if (!state.isDrawingBox) setSpotlight(c.id);
    });
    pin.addEventListener('mouseleave', () => {
      if (state.spotlightCommentId === c.id) setSpotlight(null);
    });

    // Click (< 6px) selects old box & opens drawer; Drag (>= 6px) passes straight through to draw a new box!
    pin.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();

      const downX = e.clientX;
      const downY = e.clientY;
      let promoted = false;

      const cleanup = () => {
        window.removeEventListener('mousemove', onPinMove);
        window.removeEventListener('mouseup', onPinUp);
      };

      const onPinMove = (ev) => {
        if (promoted) return;
        const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
        if (dist < PIN_DRAG_PASSTHROUGH_PX) return;

        promoted = true;
        cleanup();
        ev.preventDefault();
        setSpotlight(null);
        try {
          window.getSelection()?.removeAllRanges();
        } catch (_) {}
        hideFloatPill();

        const drawCtx = makeDrawCtx();
        if (!drawCtx) return;
        startBoxDraw(
          { clientX: downX, clientY: downY },
          { clientX: ev.clientX, clientY: ev.clientY },
          drawCtx
        );
      };

      const onPinUp = () => {
        cleanup();
        if (!promoted) {
          setSpotlight(c.id);
          openDrawer(c.id);
        }
      };

      window.addEventListener('mousemove', onPinMove);
      window.addEventListener('mouseup', onPinUp);
    });

    return pin;
  }

  function renderPdfPageLayer(pageEl) {
    const layer = bindPdfPageLayer(pageEl);
    if (!layer) return;
    const pageNum = parseInt(pageEl.getAttribute('data-page-number') || '0', 10);
    const pKey = String(pageNum);
    const curPageHash = (state.currentPageHashes && state.currentPageHashes[pKey]) || '';

    // Defer rendering PDF pins briefly while prefetch-pdf computes the new build's page hashes
    // so outdated coordinates never flash misaligned on a newly compiled PDF.
    if (state.pdfHashesPending) {
      if (layer.dataset.renderSig !== 'pending') {
        layer.dataset.renderSig = 'pending';
        const activeDraftEl = state.draft && state.draft.containerEl === layer ? state.draft.boxEl : null;
        layer.textContent = '';
        if (activeDraftEl) layer.appendChild(activeDraftEl);
      }
      return;
    }

    const candidates = getVisibleComments().filter((c) => {
      if (c.status !== 'open') return false;
      if (c.target_type !== 'pdf_region' && c.target_type !== 'pdf_text') return false;
      if (c.page !== pageNum) return false;
      return Boolean(c.bbox || (c.target_type === 'pdf_text' && c.quote));
    });

    const textLayer = pageEl.querySelector('.textLayer');
    const textLen = textLayer ? (textLayer.textContent || '').length : 0;
    if (textLen > 0) markPageMarginLineNumbers(pageEl);

    // Resolve which comments are valid on this page:
    // - Fresh (exact page hash / current build match): draw at original coordinates
    // - Stale pdf_text: attempt exact unique relocation in current page textLayer; draw only if matched
    // - Stale pdf_region or unrelocatable pdf_text: NEVER draw misaligned boxes on new PDF canvas
    const itemsToRender = [];
    let relocChanged = false;

    for (const c of candidates) {
      const stale = isStalePdfComment(c);
      if (!stale) {
        if (state.relocatedMap.delete(c.id)) relocChanged = true;
        const hlRects =
          c.target_type === 'pdf_text' ? normalizeTextHighlightRects(c.highlight_rects) : [];
        const fallbackBbox = c.bbox || (hlRects.length ? hlRects[0] : null);
        if (fallbackBbox) {
          itemsToRender.push({
            comment: c,
            bbox: fallbackBbox,
            highlightRects: hlRects,
            relocated: false,
          });
        }
        continue;
      }

      if (c.target_type === 'pdf_text' && c.quote && textLen > 0) {
        let reloc = null;
        try {
          reloc = relocateStalePdfText(pageEl, c);
        } catch (err) {
          console.warn('[overleaf-annotator] relocateStalePdfText error:', err);
        }
        if (reloc && reloc.bbox) {
          const hlRects = normalizeTextHighlightRects(reloc.highlightRects);
          const prev = state.relocatedMap.get(c.id);
          if (
            !prev ||
            prev.page !== pageNum ||
            prev.pageHash !== curPageHash ||
            Math.abs(prev.bbox.x - reloc.bbox.x) > 0.001 ||
            Math.abs(prev.bbox.y - reloc.bbox.y) > 0.001
          ) {
            state.relocatedMap.set(c.id, {
              page: pageNum,
              bbox: reloc.bbox,
              highlightRects: hlRects,
              pageHash: curPageHash,
            });
            relocChanged = true;
          }
          itemsToRender.push({
            comment: c,
            bbox: reloc.bbox,
            highlightRects: hlRects,
            relocated: true,
          });
          continue;
        }
      }

      // Stale pdf_region or unrelocatable pdf_text: keep in sidebar drawer only, never draw skewed box
      if (c.target_type !== 'pdf_text' || textLen > 0) {
        if (state.relocatedMap.delete(c.id)) relocChanged = true;
      }
    }

    // Keep relocated pins beneath fresh pins, and within each tier sort by inverse area
    // so smaller nested boxes always stay clickable on top!
    const calcItemArea = (item) => {
      if (item.highlightRects && item.highlightRects.length > 0) {
        return item.highlightRects.reduce((sum, r) => sum + r.w * r.h, 0);
      }
      return (item.bbox.w || 0) * (item.bbox.h || 0);
    };
    itemsToRender.sort((a, b) => {
      const tierA = a.relocated ? 0 : 1;
      const tierB = b.relocated ? 0 : 1;
      if (tierA !== tierB) return tierA - tierB;
      return calcItemArea(b) - calcItemArea(a) || String(a.comment.short_id).localeCompare(String(b.comment.short_id));
    });

    const sig =
      `iso:${state.isolationMode ? 1 : 0}|h:${curPageHash}|hl:${state.currentPageHashesLoaded ? 1 : 0}|b:${state.compileMeta.buildId || ''}|tl:${textLen}|` +
      itemsToRender
        .map((item) => {
          const segSig =
            item.highlightRects && item.highlightRects.length > 0
              ? `s${item.highlightRects.length}:${item.highlightRects[0].x.toFixed(3)},${item.highlightRects[0].y.toFixed(3)}`
              : 's0';
          return `${item.comment.id}:${item.comment.short_id}:${item.comment.visibility || 'public'}:r${item.relocated ? 1 : 0}:${segSig}:${item.bbox.x.toFixed(3)},${item.bbox.y.toFixed(3)},${item.bbox.w.toFixed(3)},${item.bbox.h.toFixed(3)}:${state.flashingCommentId === item.comment.id ? 1 : 0}`;
        })
        .join('|');
    if (layer.dataset.renderSig === sig) {
      applySpotlightClasses();
      return;
    }
    layer.dataset.renderSig = sig;

    const activeDraftEl = state.draft && state.draft.containerEl === layer ? state.draft.boxEl : null;
    layer.textContent = '';
    if (activeDraftEl) layer.appendChild(activeDraftEl);

    const makePdfDrawCtx = () => {
      const pdfPane = document.querySelector('.pdf-viewer, .pdfjs-viewer-outer');
      if (pdfPane) pdfPane.classList.add('ola-smart-drawing');
      return {
        kind: 'pdf',
        containerEl: layer,
        pageEl,
        page: pageNum,
        onDone: () => {
          if (pdfPane) pdfPane.classList.remove('ola-smart-drawing');
        },
      };
    };

    itemsToRender.forEach((item, idx) => {
      if (item.comment.target_type === 'pdf_text' && item.highlightRects && item.highlightRects.length > 0) {
        // Render tight per-line highlight segments (no enclosing union bbox covering unhighlighted words)
        item.highlightRects.forEach((segRect, segIdx) => {
          const pin = buildBoxPinElement(item.comment, layer, 10 + idx, makePdfDrawCtx, {
            bbox: segRect,
            relocated: item.relocated,
            isTextSegment: true,
            showTag: segIdx === 0,
          });
          layer.appendChild(pin);
        });
      } else {
        const pin = buildBoxPinElement(item.comment, layer, 10 + idx, makePdfDrawCtx, {
          bbox: item.bbox,
          relocated: item.relocated,
        });
        layer.appendChild(pin);
      }
    });

    layoutContainerTags(layer);
    applySpotlightClasses();

    if (relocChanged && state.drawerOpen && !state.tokenPanelOpen) {
      renderDrawerBody();
    }
  }

  function renderAllPdfPageLayers() {
    const pages = document.querySelectorAll('.pdfViewer .page[data-page-number]');
    pages.forEach((p) => {
      try {
        renderPdfPageLayer(p);
      } catch (err) {
        console.warn('[overleaf-annotator] renderPdfPageLayer error:', err);
      }
    });
    const pdfPane = document.querySelector('.pdf-viewer, .pdfjs-viewer-outer');
    if (pdfPane) {
      pdfPane.classList.toggle('ola-pdf-box-mode', state.boxMode);
    }
  }

  function startBoxDraw(startPt, curPt, ctx) {
    // Keep Composer DOM intact if already open & pinned (zero flicker!)
    if (!(state.composer && state.composerPin.pinned)) {
      closeComposer(false);
    }
    clearDraft();
    hideFloatPill();

    const rect = ctx.containerEl.getBoundingClientRect();
    if (!rect.width || !rect.height) {
      if (ctx.onDone) ctx.onDone();
      return;
    }

    state.isDrawingBox = true;
    ctx.containerEl.classList.add('ola-drawing-active');

    const startX = clamp((startPt.clientX - rect.left) / rect.width, 0, 1);
    const startY = clamp((startPt.clientY - rect.top) / rect.height, 0, 1);

    const boxEl = el('div', { className: 'ola-draft-box' });
    ctx.containerEl.appendChild(boxEl);

    function computeBbox(clientX, clientY) {
      const curX = clamp((clientX - rect.left) / rect.width, 0, 1);
      const curY = clamp((clientY - rect.top) / rect.height, 0, 1);
      return {
        x: Math.min(startX, curX),
        y: Math.min(startY, curY),
        w: Math.max(0.002, Math.abs(curX - startX)),
        h: Math.max(0.002, Math.abs(curY - startY)),
      };
    }

    let bbox = computeBbox(curPt.clientX, curPt.clientY);
    applyBoxStyles(boxEl, bbox);

    const onMove = (ev) => {
      bbox = computeBbox(ev.clientX, ev.clientY);
      applyBoxStyles(boxEl, bbox);
    };

    const onUp = async () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      state.isDrawingBox = false;
      ctx.containerEl.classList.remove('ola-drawing-active');
      if (ctx.onDone) ctx.onDone();

      const pxW = bbox.w * rect.width;
      const pxH = bbox.h * rect.height;
      if (pxW < 8 || pxH < 8) {
        if (boxEl.parentNode) boxEl.parentNode.removeChild(boxEl);
        return;
      }

      const sourceEl =
        ctx.kind === 'pdf'
          ? ctx.pageEl.querySelector('canvas')
          : ctx.imageEl;

      if (!sourceEl) {
        if (boxEl.parentNode) boxEl.parentNode.removeChild(boxEl);
        showToast(t('noCanvasToast'));
        return;
      }

      const draftObj = { ...ctx, bbox, boxEl };
      state.draft = draftObj;
      attachDraftHandles(draftObj, (updatedDraft) => {
        if (state.composer && state.composer.updatePreview) {
          state.composer.updatePreview(sourceEl, updatedDraft.bbox);
        }
      });

      try {
        const cropBlob = await captureCropBlobOnly(sourceEl, bbox);
        const boxRect = boxEl.getBoundingClientRect();
        openComposer({
          targetType: ctx.kind === 'pdf' ? 'pdf_region' : 'image_file',
          anchorRect: boxRect,
          page: ctx.page || null,
          pageEl: ctx.pageEl || null,
          filePath: ctx.filePath || null,
          bbox,
          sourceEl,
          cropBlob,
        });
      } catch (err) {
        clearDraft();
        showToast(t('captureFailed', { msg: err.message }));
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  // ---------------------------------------------------------------------------
  // PDF Normal Mode Text Selection (non-intrusive with dblclick SyncTeX)
  // ---------------------------------------------------------------------------
  document.addEventListener(
    'dblclick',
    (e) => {
      if (e.target && e.target.closest && e.target.closest('.pdfViewer')) {
        state.dblClickTimestamp = Date.now();
        if (state.pdfSelectionTimer) {
          clearTimeout(state.pdfSelectionTimer);
          state.pdfSelectionTimer = null;
        }
        hideFloatPill();
      }
    },
    true
  );

  function handlePdfTextSelection(e) {
    const pinnedOpen = Boolean(state.composer && state.composerPin.pinned);
    if (state.boxMode || state.isDrawingBox) return;
    if (!pinnedOpen && (state.draft || state.composer)) return;
    if (e.detail >= 2) return;
    if (Date.now() - state.dblClickTimestamp < 400) return;

    if (state.pdfSelectionTimer) clearTimeout(state.pdfSelectionTimer);
    state.pdfSelectionTimer = setTimeout(() => {
      state.pdfSelectionTimer = null;
      const isPinnedNow = Boolean(state.composer && state.composerPin.pinned);
      if (state.boxMode || state.isDrawingBox || Date.now() - state.dblClickTimestamp < 400) return;
      if (!isPinnedNow && (state.draft || state.composer)) return;

      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) return;
      const quote = sel.toString().trim();
      if (!quote || quote.length < 1) return;

      const range = sel.getRangeAt(0);
      const commonNode =
        range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;
      if (!commonNode) return;

      const textLayer = commonNode.closest('.textLayer');
      if (!textLayer) return;
      const pageEl = textLayer.closest('.page[data-page-number]');
      if (!pageEl) return;

      const pageNum = parseInt(pageEl.getAttribute('data-page-number') || '0', 10);
      if (!pageNum) return;

      const pageRect = pageEl.getBoundingClientRect();
      if (!pageRect.width || !pageRect.height) return;

      markPageMarginLineNumbers(pageEl);
      const pageInfo = collectPageTextEntries(pageEl);

      let cleanQuote = '';
      let contextBefore = '';
      let contextAfter = '';
      let minL = Infinity;
      let minT = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      let highlightRects = [];

      if (pageInfo && pageInfo.entries.length > 0) {
        const { entries, skipIdx } = pageInfo;
        const streamParts = [];
        const selectedParts = [];
        let streamLen = 0;
        let selStart = -1;
        let selEnd = -1;
        let prevRect = null;

        for (let i = 0; i < entries.length; i++) {
          if (skipIdx.has(i)) continue;
          const { node, parent, raw, r } = entries[i];
          if (parent && parent.classList && parent.classList.contains('ola-margin-lineno')) continue;

          const newLine =
            prevRect &&
            Math.abs(r.top - prevRect.top) > Math.max(4, Math.min(r.height, prevRect.height) * 0.5);
          const horizGap =
            prevRect &&
            !newLine &&
            r.left - prevRect.right > Math.max(1.5, Math.min(r.height, prevRect.height) * 0.12);

          if ((newLine || horizGap) && streamLen > 0) {
            streamParts.push(' ');
            streamLen += 1;
          }
          const collapsed = raw.replace(/\s+/g, ' ');
          const nodeStart = streamLen;
          streamParts.push(collapsed);
          streamLen += collapsed.length;

          let intersects = false;
          try {
            intersects = range.intersectsNode(node);
            if (
              intersects &&
              node !== range.startContainer &&
              node !== range.endContainer &&
              (range.comparePoint(node, raw.length) < 0 || range.comparePoint(node, 0) > 0)
            ) {
              intersects = false;
            }
          } catch (_) {
            intersects = false;
          }

          if (intersects) {
            const subStart = node === range.startContainer ? clamp(range.startOffset, 0, raw.length) : 0;
            const subEnd = node === range.endContainer ? clamp(range.endOffset, 0, raw.length) : raw.length;
            if (subEnd > subStart) {
              const piece = raw.slice(subStart, subEnd);
              if (piece.trim().length > 0) {
                if (selectedParts.length > 0 && (newLine || horizGap)) {
                  selectedParts.push(' ');
                }
                selectedParts.push(piece);
                const approxPrefix = raw.slice(0, subStart).replace(/\s+/g, ' ').length;
                const approxLen = piece.replace(/\s+/g, ' ').length;
                if (selStart < 0) selStart = nodeStart + approxPrefix;
                selEnd = nodeStart + approxPrefix + approxLen;

                try {
                  const subRange = document.createRange();
                  subRange.setStart(node, subStart);
                  subRange.setEnd(node, subEnd);
                  for (const cr of Array.from(subRange.getClientRects())) {
                    if (cr.width <= 1 || cr.height <= 1) continue;
                    minL = Math.min(minL, cr.left);
                    minT = Math.min(minT, cr.top);
                    maxR = Math.max(maxR, cr.right);
                    maxB = Math.max(maxB, cr.bottom);
                    highlightRects.push({
                      x: clamp((cr.left - pageRect.left) / pageRect.width, 0, 1),
                      y: clamp((cr.top - pageRect.top) / pageRect.height, 0, 1),
                      w: clamp(cr.width / pageRect.width, 0.001, 1),
                      h: clamp(cr.height / pageRect.height, 0.001, 1),
                    });
                  }
                } catch (_) {}
              }
            }
          }
          prevRect = r;
        }

        cleanQuote = selectedParts.join('').replace(/\s+/g, ' ').trim();
        const fullCleanText = streamParts.join('').replace(/\s+/g, ' ').trim();
        if (cleanQuote && selStart >= 0 && selEnd >= selStart) {
          const joinedRaw = streamParts.join('');
          contextBefore = joinedRaw.slice(Math.max(0, selStart - 80), selStart).replace(/\s+/g, ' ').trim();
          contextAfter = joinedRaw.slice(selEnd, selEnd + 80).replace(/\s+/g, ' ').trim();
        } else if (cleanQuote) {
          const idx = fullCleanText.indexOf(cleanQuote);
          contextBefore = idx > 0 ? fullCleanText.slice(Math.max(0, idx - 80), idx).trim() : '';
          contextAfter =
            idx >= 0 ? fullCleanText.slice(idx + cleanQuote.length, idx + cleanQuote.length + 80).trim() : '';
        }
      }

      if (!cleanQuote || highlightRects.length === 0) {
        const clientRects = Array.from(range.getClientRects()).filter(
          (r) => r.width > 1 && r.height > 1
        );
        if (clientRects.length === 0) return;
        cleanQuote = quote.replace(/\s+/g, ' ').trim();
        highlightRects = [];
        minL = Infinity;
        minT = Infinity;
        maxR = -Infinity;
        maxB = -Infinity;
        for (const r of clientRects) {
          minL = Math.min(minL, r.left);
          minT = Math.min(minT, r.top);
          maxR = Math.max(maxR, r.right);
          maxB = Math.max(maxB, r.bottom);
          highlightRects.push({
            x: clamp((r.left - pageRect.left) / pageRect.width, 0, 1),
            y: clamp((r.top - pageRect.top) / pageRect.height, 0, 1),
            w: clamp(r.width / pageRect.width, 0.001, 1),
            h: clamp(r.height / pageRect.height, 0.001, 1),
          });
        }
        const fullText = (textLayer.textContent || '').replace(/\s+/g, ' ');
        const idx = fullText.indexOf(cleanQuote);
        contextBefore = idx > 0 ? fullText.slice(Math.max(0, idx - 80), idx).trim() : '';
        contextAfter =
          idx >= 0 ? fullText.slice(idx + cleanQuote.length, idx + cleanQuote.length + 80).trim() : '';
      }

      highlightRects = normalizeTextHighlightRects(highlightRects);
      const bbox = {
        x: clamp((minL - pageRect.left) / pageRect.width, 0, 1),
        y: clamp((minT - pageRect.top) / pageRect.height, 0, 1),
        w: clamp((maxR - minL) / pageRect.width, 0.002, 1),
        h: clamp((maxB - minT) / pageRect.height, 0.002, 1),
      };
      const anchorRect = { left: minL, top: minT, right: maxR, bottom: maxB };
      const openPdfTextComposer = () => {
        const synctexPromise = lookupSyncTeX(pageEl, pageNum, bbox);
        openComposer({
          targetType: 'pdf_text',
          anchorRect,
          page: pageNum,
          pageEl,
          bbox,
          highlightRects,
          quote: cleanQuote,
          contextBefore,
          contextAfter,
          synctexPromise,
        });
      };

      // If Composer is already open & pinned, update in-place directly on mouseup!
      if (state.composer && state.composerPin.pinned) {
        hideFloatPill();
        openPdfTextComposer();
      } else {
        showFloatPill(anchorRect, openPdfTextComposer);
      }
    }, 140);
  }

  // ---------------------------------------------------------------------------
  // Image File Preview Direct Box Overlay (React-DOM-Safe Fixed Portal)
  // ---------------------------------------------------------------------------
  const imageHintEl = el('div', { className: 'ola-image-hint', text: t('imageDragHint') });
  const imageOverlayEl = el(
    'div',
    {
      className: 'ola-image-overlay',
      dataset: { testid: 'ola-image-overlay' },
      style: { display: 'none' },
    },
    imageHintEl
  );
  rootEl.appendChild(imageOverlayEl);

  imageOverlayEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    if (e.target.closest('.ola-box-pin, .ola-draft-box')) return;
    if (!state.activeImageEl || !state.activeImageEl.complete || !state.activeImageEl.naturalWidth) return;
    e.preventDefault();
    e.stopPropagation();
    const filePath = resolveFilePath(state.activeImageEl.getAttribute('alt') || '', 'file');
    state.activeImagePath = filePath;
    startBoxDraw(
      { clientX: e.clientX, clientY: e.clientY },
      { clientX: e.clientX, clientY: e.clientY },
      { kind: 'image', containerEl: imageOverlayEl, imageEl: state.activeImageEl, filePath }
    );
  });

  function renderImageOverlayBoxes() {
    const activeDraftEl =
      state.draft && state.draft.containerEl === imageOverlayEl ? state.draft.boxEl : null;

    imageOverlayEl.querySelectorAll('.ola-box-pin').forEach((n) => n.remove());
    if (activeDraftEl && !activeDraftEl.isConnected) {
      imageOverlayEl.appendChild(activeDraftEl);
    }

    if (!state.activeImageEl || !state.activeImagePath) return;

    const matching = getVisibleComments()
      .filter(
        (c) =>
          c.status === 'open' &&
          c.target_type === 'image_file' &&
          c.bbox &&
          c.file_path === state.activeImagePath
      )
      .sort((a, b) => {
        const areaA = (a.bbox.w || 0) * (a.bbox.h || 0);
        const areaB = (b.bbox.w || 0) * (b.bbox.h || 0);
        return areaB - areaA || String(a.short_id).localeCompare(String(b.short_id));
      });

    const makeImgDrawCtx = () => {
      if (!state.activeImageEl || !state.activeImageEl.complete || !state.activeImageEl.naturalWidth) {
        return null;
      }
      const filePath = resolveFilePath(state.activeImageEl.getAttribute('alt') || '', 'file');
      state.activeImagePath = filePath;
      return {
        kind: 'image',
        containerEl: imageOverlayEl,
        imageEl: state.activeImageEl,
        filePath,
      };
    };

    matching.forEach((c, idx) => {
      const pin = buildBoxPinElement(c, imageOverlayEl, 10 + idx, makeImgDrawCtx);
      imageOverlayEl.appendChild(pin);
    });

    layoutContainerTags(imageOverlayEl);
    applySpotlightClasses();
  }

  function syncImageOverlay() {
    const img = document.querySelector('.file-view img[src*="/blob/"]');
    if (!img || !img.complete || !img.naturalWidth) {
      state.activeImageEl = null;
      state.activeImagePath = null;
      imageOverlayEl.style.display = 'none';
      return;
    }

    const r = img.getBoundingClientRect();
    const fv = img.closest('.file-view');
    const fvRect = fv ? fv.getBoundingClientRect() : r;

    if (r.width < 20 || r.height < 20 || r.bottom <= fvRect.top || r.top >= fvRect.bottom) {
      imageOverlayEl.style.display = 'none';
      return;
    }

    const resolvedPath = resolveFilePath(img.getAttribute('alt') || '', 'file');
    const pathChanged = state.activeImagePath !== resolvedPath || state.activeImageEl !== img;
    state.activeImageEl = img;
    state.activeImagePath = resolvedPath;

    imageOverlayEl.style.display = 'block';
    imageOverlayEl.style.left = `${r.left}px`;
    imageOverlayEl.style.top = `${r.top}px`;
    imageOverlayEl.style.width = `${r.width}px`;
    imageOverlayEl.style.height = `${r.height}px`;

    if (pathChanged) {
      renderImageOverlayBoxes();
      if (state.drawerOpen && state.filterScope === 'current' && !state.tokenPanelOpen) {
        renderDrawerBody();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // .tex Source Selection (CodeMirror 6 state primary + DOM fallback)
  // ---------------------------------------------------------------------------
  function findCodeMirrorView(editorEl) {
    if (!editorEl) return null;
    const content = editorEl.querySelector('.cm-content');
    const candidates = [content, editorEl, editorEl.querySelector('.cm-scroller')];
    for (const node of candidates) {
      if (!node) continue;
      if (node.cmView && node.cmView.view && node.cmView.view.state) {
        return node.cmView.view;
      }
      if (node.cmTile && node.cmTile.view && node.cmTile.view.state) {
        return node.cmTile.view;
      }
    }
    return null;
  }

  function extractTexSelection(cmEditor) {
    const filePath = resolveFilePath(null, 'doc');
    const view = findCodeMirrorView(cmEditor);

    if (view && view.state) {
      const sel = view.state.selection.main;
      if (sel.empty) return null;
      const doc = view.state.doc;
      const quote = doc.sliceString(sel.from, sel.to);
      if (!quote.trim()) return null;

      const startLineObj = doc.lineAt(sel.from);
      const endLineObj = doc.lineAt(sel.to);
      const startLine = startLineObj.number;
      const endLine = endLineObj.number;

      const beforeLines = [];
      for (let ln = Math.max(1, startLine - 2); ln < startLine; ln++) {
        beforeLines.push(doc.line(ln).text);
      }
      const afterLines = [];
      for (let ln = endLine + 1; ln <= Math.min(doc.lines, endLine + 2); ln++) {
        afterLines.push(doc.line(ln).text);
      }

      const coords = view.coordsAtPos(sel.to) || view.coordsAtPos(sel.from);
      const anchorRect = coords
        ? { left: coords.left, top: coords.top, right: coords.right, bottom: coords.bottom }
        : cmEditor.getBoundingClientRect();

      return {
        filePath,
        startLine,
        endLine,
        quote,
        contextBefore: beforeLines.join('\n'),
        contextAfter: afterLines.join('\n'),
        anchorRect,
      };
    }

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
    const quote = sel.toString();
    if (!quote.trim()) return null;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();

    const startLineEl =
      (range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement)?.closest('.cm-line');
    const endLineEl =
      (range.endContainer.nodeType === 1 ? range.endContainer : range.endContainer.parentElement)?.closest('.cm-line');

    let startLine = 1;
    let endLine = 1;
    const gutterEls = Array.from(cmEditor.querySelectorAll('.cm-lineNumbers .cm-gutterElement'))
      .map((g) => ({ num: parseInt(g.textContent.trim(), 10), top: g.getBoundingClientRect().top }))
      .filter((g) => !Number.isNaN(g.num));

    function nearestLineNum(lineDom) {
      if (!lineDom || gutterEls.length === 0) return 1;
      const lt = lineDom.getBoundingClientRect().top;
      let best = gutterEls[0];
      let bestDist = Math.abs(lt - best.top);
      for (const g of gutterEls) {
        const d = Math.abs(lt - g.top);
        if (d < bestDist) {
          best = g;
          bestDist = d;
        }
      }
      return best.num;
    }

    if (startLineEl) startLine = nearestLineNum(startLineEl);
    if (endLineEl) endLine = nearestLineNum(endLineEl);
    if (endLine < startLine) [startLine, endLine] = [endLine, startLine];

    const contextBefore = startLineEl && startLineEl.previousElementSibling
      ? startLineEl.previousElementSibling.textContent || ''
      : '';
    const contextAfter = endLineEl && endLineEl.nextElementSibling
      ? endLineEl.nextElementSibling.textContent || ''
      : '';

    return {
      filePath,
      startLine,
      endLine,
      quote,
      contextBefore,
      contextAfter,
      anchorRect: rect,
    };
  }

  function handleTexSelection(cmEditor) {
    setTimeout(() => {
      if (state.isDrawingBox) return;
      const info = extractTexSelection(cmEditor);
      if (!info) return;
      const openTexComposer = () => {
        openComposer({
          targetType: 'tex_selection',
          anchorRect: info.anchorRect,
          filePath: info.filePath,
          startLine: info.startLine,
          endLine: info.endLine,
          quote: info.quote,
          contextBefore: info.contextBefore,
          contextAfter: info.contextAfter,
        });
      };

      if (state.composer && state.composerPin.pinned) {
        hideFloatPill();
        openTexComposer();
      } else {
        showFloatPill(info.anchorRect, openTexComposer);
      }
    }, 30);
  }

  // Global mouseup handler routing PDF text & TeX source selections
  document.addEventListener('mouseup', (e) => {
    if (!e.target || !(e.target instanceof Element)) return;
    if (e.target.closest('#ola-root')) return;

    const sel = window.getSelection();
    const selNode =
      sel && sel.rangeCount
        ? (sel.getRangeAt(0).commonAncestorContainer.nodeType === Node.ELEMENT_NODE
            ? sel.getRangeAt(0).commonAncestorContainer
            : sel.getRangeAt(0).commonAncestorContainer.parentElement)
        : null;

    if (
      e.target.closest('.pdfViewer') ||
      (selNode && selNode.closest && selNode.closest('.pdfViewer .textLayer'))
    ) {
      handlePdfTextSelection(e);
      return;
    }

    const cmEditor =
      e.target.closest('.cm-editor') ||
      (selNode && selNode.closest && selNode.closest('.cm-editor'));
    if (cmEditor) {
      handleTexSelection(cmEditor);
      return;
    }

    setTimeout(() => {
      const s = window.getSelection();
      if (!s || s.isCollapsed) hideFloatPill();
    }, 20);
  });

  // ---------------------------------------------------------------------------
  // Lightbox (Crop / Context / Ref Image Viewer)
  // ---------------------------------------------------------------------------
  let lightboxEl = null;

  function closeLightbox() {
    if (lightboxEl && lightboxEl.parentNode) lightboxEl.parentNode.removeChild(lightboxEl);
    lightboxEl = null;
  }

  function openLightbox(options) {
    closeLightbox();
    let currentMode = options.contextUrl && options.initialUrl === options.contextUrl ? 'context' : 'crop';
    const imgEl = el('img', { src: options.initialUrl, alt: options.title || 'preview' });

    const toggleWrap = el('div', { className: 'ola-seg' });
    if (options.cropUrl && options.contextUrl) {
      const cropBtn = el('button', {
        type: 'button',
        className: `ola-seg-btn${currentMode === 'crop' ? ' ola-active' : ''}`,
        text: t('cropLabel'),
      });
      const ctxBtn = el('button', {
        type: 'button',
        className: `ola-seg-btn${currentMode === 'context' ? ' ola-active' : ''}`,
        text: t('contextLabel'),
      });
      cropBtn.addEventListener('click', () => {
        currentMode = 'crop';
        imgEl.src = options.cropUrl;
        cropBtn.classList.add('ola-active');
        ctxBtn.classList.remove('ola-active');
      });
      ctxBtn.addEventListener('click', () => {
        currentMode = 'context';
        imgEl.src = options.contextUrl;
        ctxBtn.classList.add('ola-active');
        cropBtn.classList.remove('ola-active');
      });
      toggleWrap.appendChild(cropBtn);
      toggleWrap.appendChild(ctxBtn);
    }

    const diffBarBtn = options.diffCommentId
      ? el(
          'button',
          {
            type: 'button',
            className: 'ola-btn',
            dataset: { testid: 'ola-lightbox-diff-btn' },
            onClick: () => openDiffPage(options.diffCommentId),
          },
          ICONS.diff(),
          el('span', { text: t('viewInDiffBtn') })
        )
      : null;

    lightboxEl = el(
      'div',
      {
        className: 'ola-lightbox',
        onClick: (e) => {
          if (e.target === lightboxEl) closeLightbox();
        },
      },
      el(
        'div',
        { className: 'ola-lightbox-card' },
        el(
          'div',
          { className: 'ola-lightbox-bar' },
          el('strong', { text: options.title || t('imagePreviewTitle') }),
          el(
            'div',
            { className: 'ola-btn-row' },
            options.cropUrl && options.contextUrl ? toggleWrap : null,
            diffBarBtn,
            el(
              'button',
              { type: 'button', className: 'ola-icon-btn', onClick: closeLightbox },
              ICONS.close()
            )
          )
        ),
        el('div', { className: 'ola-lightbox-img-wrap' }, imgEl)
      )
    );
    rootEl.appendChild(lightboxEl);
  }

  // ---------------------------------------------------------------------------
  // Card Navigation & Highlight Pulse
  // ---------------------------------------------------------------------------
  function clickFileTreeItem(targetPath) {
    if (!targetPath) return false;
    const base = targetPath.split('/').pop();
    const items = document.querySelectorAll('.file-tree li[role="treeitem"]');
    for (const li of items) {
      const label = (li.getAttribute('aria-label') || '').trim();
      if (label === base) {
        const btn = li.querySelector('.file-tree-entity-button, .entity-name');
        if (btn) {
          btn.click();
          return true;
        }
      }
    }
    return false;
  }

  function flashCommentTarget(comment) {
    if (comment.target_type === 'pdf_region' || comment.target_type === 'pdf_text') {
      const stale = isStalePdfComment(comment);
      const relocated = stale && state.relocatedMap.has(comment.id);

      if (stale && !relocated) {
        // Outdated pdf_region (or any stale comment with saved crop/context screenshot):
        // Show its original saved screenshot in Lightbox with a direct link to Diff!
        if (comment.crop_url || comment.context_url) {
          openLightbox({
            title: `[${comment.short_id}] ${t('pdfPageShort', { page: comment.page })} · ${t('staleBuild')}`,
            initialUrl: comment.crop_url || comment.context_url,
            cropUrl: comment.crop_url,
            contextUrl: comment.context_url,
            diffCommentId: comment.id,
          });
          return;
        }

        // Stale pdf_text without screenshot: scroll to page; if textLayer wasn't rendered yet,
        // give PDF.js a moment to render & try relocation, else guide user to Diff.
        const pageEl = document.querySelector(`.pdfViewer .page[data-page-number="${comment.page}"]`);
        if (pageEl) {
          pageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          renderPdfPageLayer(pageEl);
        }
        const checkAfterScroll = () => {
          if (pageEl) renderPdfPageLayer(pageEl);
          if (state.relocatedMap.has(comment.id)) {
            state.flashingCommentId = comment.id;
            applySpotlightClasses();
            setTimeout(() => {
              if (state.flashingCommentId === comment.id) {
                state.flashingCommentId = null;
                renderAllPdfPageLayers();
                applySpotlightClasses();
              }
            }, 3000);
          } else {
            showToast(t('outdatedHiddenToast', { id: comment.short_id }), {
              duration: 5000,
              action: {
                label: t('viewInDiffBtn'),
                onClick: () => openDiffPage(comment.id),
              },
            });
          }
        };
        const tl = pageEl && pageEl.querySelector('.textLayer');
        if (tl && (tl.textContent || '').trim().length > 0) {
          checkAfterScroll();
        } else {
          setTimeout(checkAfterScroll, 350);
        }
        return;
      }

      state.flashingCommentId = comment.id;
      applySpotlightClasses();
      const pageEl = document.querySelector(`.pdfViewer .page[data-page-number="${comment.page}"]`);
      if (pageEl) {
        pageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        renderPdfPageLayer(pageEl);
      }
    } else if (comment.target_type === 'image_file') {
      state.flashingCommentId = comment.id;
      applySpotlightClasses();
      if (state.activeImagePath !== comment.file_path) {
        clickFileTreeItem(comment.file_path);
      }
      setTimeout(() => {
        syncImageOverlay();
        renderImageOverlayBoxes();
      }, 250);
    } else if (comment.target_type === 'tex_selection') {
      state.flashingCommentId = comment.id;
      applySpotlightClasses();
      const curPath = resolveFilePath(null, 'doc');
      if (comment.file_path && curPath !== comment.file_path) {
        clickFileTreeItem(comment.file_path);
      }
      setTimeout(() => {
        const cmEditor = document.querySelector('.cm-editor');
        const view = findCodeMirrorView(cmEditor);
        if (view && view.state && comment.start_line) {
          const ln = clamp(comment.start_line, 1, view.state.doc.lines);
          const lineObj = view.state.doc.line(ln);
          view.dispatch({
            selection: { anchor: lineObj.from },
            scrollIntoView: true,
          });
          view.focus();
        }
      }, 200);
    }

    setTimeout(() => {
      if (state.flashingCommentId === comment.id) {
        state.flashingCommentId = null;
        renderAllPdfPageLayers();
        renderImageOverlayBoxes();
        applySpotlightClasses();
      }
    }, 3000);
  }

  // ---------------------------------------------------------------------------
  // Floating Launcher Badge & Overlay Drawer (1:1 AGY Minimalist Visual)
  // ---------------------------------------------------------------------------
  const launcherCountEl = el('span', { className: 'ola-launcher-count', text: '0' });
  const launcherIsoTagEl = el('span', {
    className: 'ola-launcher-iso-pill',
    dataset: { testid: 'ola-launcher-iso-tag' },
    text: t('isolationLauncherTag'),
    style: { display: state.isolationMode ? 'inline-flex' : 'none' },
  });
  const launcherBtn = el(
    'button',
    {
      type: 'button',
      className: `ola-launcher${state.isolationMode ? ' ola-isolated' : ''}`,
      title: t('launcherTitle'),
      dataset: { testid: 'ola-launcher' },
      onClick: () => {
        if (state.drawerOpen) closeDrawer();
        else openDrawer();
      },
    },
    ICONS.comment(),
    el('span', { text: 'Comments' }),
    launcherIsoTagEl,
    launcherCountEl
  );
  rootEl.appendChild(launcherBtn);

  function updateLauncherBadge() {
    const n = state.counts.open_count || 0;
    launcherCountEl.textContent = String(n);
    launcherCountEl.classList.toggle('ola-has-open', n > 0);
    drawerOpenCountEl.textContent = String(n);
    launcherBtn.classList.toggle('ola-isolated', Boolean(state.isolationMode));
    launcherIsoTagEl.textContent = t('isolationLauncherTag');
    launcherIsoTagEl.style.display = state.isolationMode ? 'inline-flex' : 'none';
  }

  const drawerBackdrop = el('div', {
    className: 'ola-drawer-backdrop',
    onClick: () => closeDrawer(),
  });
  const drawerOpenCountEl = el('span', { className: 'ola-chip ola-chip-blue', text: '0' });
  const drawerReadOnlyEl = el('span', {
    className: 'ola-chip ola-chip-warn',
    dataset: { testid: 'ola-readonly-badge' },
    text: t('readOnlyBadge'),
    style: { display: 'none' },
  });
  const drawerIsolationBannerEl = el('div', { className: 'ola-isolation-slot' });
  const drawerFiltersEl = el('div', { className: 'ola-drawer-filters' });
  const drawerBodyEl = el('div', { className: 'ola-drawer-body' });
  const drawerFooterEl = el('div', { className: 'ola-drawer-footer' });

  const diffOpenBtn = el(
    'button',
    {
      type: 'button',
      className: 'ola-icon-btn',
      dataset: { testid: 'ola-diff-open-btn' },
      title: t('diffBtnTitle'),
      onClick: () => openDiffPage(),
    },
    ICONS.diff()
  );

  const isolationToggleBtn = el(
    'button',
    {
      type: 'button',
      className: `ola-icon-btn${state.isolationMode ? ' ola-iso-active' : ''}`,
      dataset: { testid: 'ola-isolation-toggle' },
      'aria-pressed': String(state.isolationMode),
      onClick: () => {
        if (!state.currentUser || !state.currentUser.id) return;
        if (state.isolationMode) {
          requestExitIsolation();
        } else {
          setIsolationMode(true, { notify: true });
        }
      },
    },
    ICONS.shield()
  );

  function renderIsolationControls() {
    const hasUser = Boolean(state.currentUser && state.currentUser.id);
    isolationToggleBtn.disabled = !hasUser;
    isolationToggleBtn.classList.toggle('ola-iso-active', Boolean(state.isolationMode));
    isolationToggleBtn.setAttribute('aria-pressed', String(Boolean(state.isolationMode)));
    if (!hasUser) {
      isolationToggleBtn.title = t('isolationUnavailableTitle');
    } else {
      isolationToggleBtn.title = state.isolationMode
        ? t('isolationToggleOnTitle')
        : t('isolationToggleOffTitle');
    }
    updateLauncherBadge();
  }

  async function publishAllPrivateComments() {
    const res = await apiJson(`/projects/${projectId}/comments/publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ all_mine: true }),
    });
    for (const updated of res.comments || []) {
      upsertLocalComment(updated);
    }
    return res;
  }

  function setIsolationMode(enabled, options = {}) {
    const next = Boolean(enabled);
    if (next && (!state.currentUser || !state.currentUser.id)) {
      showToast(t('isolationUnavailableTitle'));
      return false;
    }
    state.isolationMode = next;
    state.exitModalOpen = false;
    savePersistedIsolationMode(projectId, next);
    if (state.composer && typeof state.composer.syncIsolationVisibility === 'function') {
      state.composer.syncIsolationVisibility();
    }
    syncLocalViews();
    if (state.drawerOpen) {
      renderDrawer();
    }
    if (options.notify) {
      showToast(next ? t('isolationEnteredToast') : t('isolationExitedToast'));
    }
    if (!next) {
      // Refresh immediately when exiting isolation to ensure latest collaborator updates are shown
      refreshComments({ silent: true });
    }
    return true;
  }

  function requestExitIsolation() {
    if (!state.isolationMode) return;
    const privs = getMyPrivateComments();
    if (privs.length === 0) {
      setIsolationMode(false, { notify: true });
      return;
    }
    state.exitModalOpen = true;
    if (!state.drawerOpen) {
      openDrawer();
    } else {
      renderIsolationBanner();
    }
  }

  function renderIsolationBanner() {
    drawerIsolationBannerEl.textContent = '';
    if (state.tokenPanelOpen) return;

    const myPrivs = getMyPrivateComments();

    if (state.isolationMode) {
      const actions = [];
      if (myPrivs.length > 0 && state.canWrite) {
        actions.push(
          el('button', {
            type: 'button',
            className: 'ola-banner-btn ola-banner-btn-primary',
            dataset: { testid: 'ola-banner-publish-all' },
            text: t('isolationPublishAllBtn', { n: myPrivs.length }),
            onClick: async () => {
              try {
                const res = await publishAllPrivateComments();
                showToast(t('publishedBatchToast', { n: res.published_count }));
              } catch (err) {
                showToast(t('actionFailed', { msg: err.message }));
              }
            },
          })
        );
      }
      actions.push(
        el('button', {
          type: 'button',
          className: 'ola-banner-btn',
          dataset: { testid: 'ola-isolation-exit-btn' },
          text: t('isolationExitBtn'),
          onClick: () => requestExitIsolation(),
        })
      );

      drawerIsolationBannerEl.appendChild(
        el(
          'div',
          {
            className: 'ola-isolation-banner',
            dataset: { testid: 'ola-isolation-banner' },
          },
          el(
            'div',
            { className: 'ola-isolation-banner-text' },
            ICONS.shield(),
            el('span', { text: t('isolationBannerText') })
          ),
          el('div', { className: 'ola-isolation-banner-actions' }, ...actions)
        )
      );

      if (state.exitModalOpen && myPrivs.length > 0) {
        const pubExitBtn = el('button', {
          type: 'button',
          className: 'ola-btn ola-btn-primary',
          dataset: { testid: 'ola-publish-and-exit-btn' },
          text: t('isolationPublishAndExitBtn'),
          onClick: async () => {
            pubExitBtn.disabled = true;
            try {
              const res = await publishAllPrivateComments();
              setIsolationMode(false, { notify: false });
              showToast(t('publishedBatchToast', { n: res.published_count }));
            } catch (err) {
              pubExitBtn.disabled = false;
              showToast(t('actionFailed', { msg: err.message }));
            }
          },
        });
        const keepExitBtn = el('button', {
          type: 'button',
          className: 'ola-btn',
          dataset: { testid: 'ola-keep-private-exit-btn' },
          text: t('isolationKeepPrivateExitBtn'),
          onClick: () => setIsolationMode(false, { notify: true }),
        });
        const cancelBtn = el('button', {
          type: 'button',
          className: 'ola-btn',
          dataset: { testid: 'ola-exit-isolation-cancel' },
          text: t('cancel'),
          onClick: () => {
            state.exitModalOpen = false;
            renderIsolationBanner();
          },
        });

        drawerIsolationBannerEl.appendChild(
          el(
            'div',
            {
              className: 'ola-exit-modal-wrap',
              dataset: { testid: 'ola-isolation-exit-modal' },
            },
            el(
              'div',
              { className: 'ola-exit-modal-card' },
              el('div', {
                className: 'ola-exit-modal-msg',
                text: t('isolationExitPrompt', { n: myPrivs.length }),
              }),
              el(
                'div',
                { className: 'ola-exit-modal-actions' },
                cancelBtn,
                keepExitBtn,
                pubExitBtn
              )
            )
          )
        );
      }
    } else if (myPrivs.length > 0 && state.canWrite) {
      drawerIsolationBannerEl.appendChild(
        el(
          'div',
          {
            className: 'ola-private-bar',
            dataset: { testid: 'ola-private-bar' },
          },
          el('span', { text: t('privateBarText', { n: myPrivs.length }) }),
          el('button', {
            type: 'button',
            className: 'ola-banner-btn ola-banner-btn-primary',
            dataset: { testid: 'ola-private-bar-publish-all' },
            text: t('isolationPublishAllBtn', { n: myPrivs.length }),
            onClick: async () => {
              try {
                const res = await publishAllPrivateComments();
                showToast(t('publishedBatchToast', { n: res.published_count }));
              } catch (err) {
                showToast(t('actionFailed', { msg: err.message }));
              }
            },
          })
        )
      );
    }
  }

  renderIsolationControls();

  const overlayToggleBtn = el('button', {
    type: 'button',
    className: `ola-icon-btn${state.overlaysHidden ? ' ola-eye-off' : ''}`,
    dataset: { testid: 'ola-overlay-toggle' },
    'aria-pressed': String(state.overlaysHidden),
    title: state.overlaysHidden ? t('showOverlaysTitle') : t('hideOverlaysTitle'),
    onClick: () => setOverlaysHidden(!state.overlaysHidden, { notify: true }),
  });

  function renderOverlayToggleBtn() {
    overlayToggleBtn.textContent = '';
    overlayToggleBtn.appendChild(state.overlaysHidden ? ICONS.eyeOff() : ICONS.eye());
    overlayToggleBtn.classList.toggle('ola-eye-off', state.overlaysHidden);
    overlayToggleBtn.setAttribute('aria-pressed', String(state.overlaysHidden));
    overlayToggleBtn.title = state.overlaysHidden ? t('showOverlaysTitle') : t('hideOverlaysTitle');
  }
  renderOverlayToggleBtn();

  function setOverlaysHidden(hidden, options = {}) {
    state.overlaysHidden = Boolean(hidden);
    savePersistedOverlaysHidden(state.overlaysHidden);
    document.documentElement.classList.toggle('ola-overlays-hidden', state.overlaysHidden);
    renderOverlayToggleBtn();
    if (options.notify) {
      showToast(state.overlaysHidden ? t('overlaysHiddenToast') : t('overlaysShownToast'));
    }
  }

  const langToggleBtn = el('button', {
    type: 'button',
    className: 'ola-lang-btn',
    dataset: { testid: 'ola-lang-toggle' },
    title: t('langSwitchTitle'),
    text: t('langToggleLabel'),
    onClick: () => setLang(state.lang === 'zh' ? 'en' : 'zh'),
  });

  const drawerRefreshBtn = el(
    'button',
    {
      type: 'button',
      className: 'ola-icon-btn',
      dataset: { testid: 'ola-refresh-btn' },
      title: t('refreshTitle'),
      onClick: () => refreshComments(),
    },
    ICONS.refresh()
  );

  const drawerCloseBtn = el(
    'button',
    {
      type: 'button',
      className: 'ola-icon-btn',
      dataset: { testid: 'ola-drawer-close' },
      title: t('closeEscTitle'),
      onClick: () => closeDrawer(),
    },
    ICONS.close()
  );

  function updateReadOnlyUI() {
    drawerReadOnlyEl.textContent = t('readOnlyBadge');
    drawerReadOnlyEl.style.display = state.canWrite ? 'none' : 'inline-flex';
    if (state.drawerOpen) renderDrawer();
  }

  function setLang(nextLang) {
    const clean = nextLang === 'zh' ? 'zh' : 'en';
    state.lang = clean;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, clean);
    } catch (_) {}

    launcherBtn.title = t('launcherTitle');
    langToggleBtn.textContent = t('langToggleLabel');
    langToggleBtn.title = t('langSwitchTitle');
    drawerRefreshBtn.title = t('refreshTitle');
    drawerCloseBtn.title = t('closeEscTitle');
    diffOpenBtn.title = t('diffBtnTitle');
    drawerReadOnlyEl.textContent = t('readOnlyBadge');
    renderIsolationControls();
    renderOverlayToggleBtn();
    imageHintEl.textContent = t('imageDragHint');

    const pdfBtn = document.getElementById('ola-pdf-box-btn');
    if (pdfBtn) {
      pdfBtn.title = t('boxBtnTitle');
      const sp = pdfBtn.querySelector('span');
      if (sp) sp.textContent = t('boxBtnLabel');
    }
    if (boxBannerEl) {
      const sp = boxBannerEl.querySelector('span');
      const ex = boxBannerEl.querySelector('.ola-box-banner-exit');
      if (sp) sp.textContent = t('boxBannerText');
      if (ex) ex.textContent = t('exit');
    }
    if (state.composer && typeof state.composer.refreshLanguage === 'function') {
      state.composer.refreshLanguage();
    }
    if (state.drawerOpen) {
      renderDrawer();
    }
  }

  const drawerEl = el(
    'aside',
    {
      className: 'ola-drawer',
      'aria-label': 'Comments Drawer',
      dataset: { testid: 'ola-drawer' },
    },
    el(
      'div',
      { className: 'ola-drawer-header' },
      el(
        'div',
        { className: 'ola-drawer-title-wrap' },
        el('h3', { className: 'ola-drawer-title', text: 'Comments' }),
        drawerOpenCountEl,
        drawerReadOnlyEl
      ),
      el(
        'div',
        { className: 'ola-btn-row', style: { gap: '4px' } },
        diffOpenBtn,
        isolationToggleBtn,
        overlayToggleBtn,
        langToggleBtn,
        drawerRefreshBtn,
        drawerCloseBtn
      )
    ),
    drawerIsolationBannerEl,
    drawerFiltersEl,
    drawerBodyEl,
    drawerFooterEl
  );

  rootEl.appendChild(drawerBackdrop);
  rootEl.appendChild(drawerEl);

  function renderDrawerFilters() {
    drawerFiltersEl.textContent = '';
    if (state.tokenPanelOpen) {
      drawerFiltersEl.appendChild(
        el('button', {
          type: 'button',
          className: 'ola-btn',
          text: t('backToList'),
          onClick: () => {
            state.tokenPanelOpen = false;
            state.lastCreatedToken = null;
            renderDrawer();
          },
        })
      );
      drawerFiltersEl.appendChild(el('span', { className: 'ola-chip', text: t('cliTokenMgmt') }));
      return;
    }

    const scopeSeg = el(
      'div',
      { className: 'ola-seg' },
      el('button', {
        type: 'button',
        className: `ola-seg-btn${state.filterScope === 'all' ? ' ola-active' : ''}`,
        dataset: { testid: 'ola-scope-all' },
        text: t('scopeAll'),
        onClick: () => {
          state.filterScope = 'all';
          renderDrawer();
        },
      }),
      el('button', {
        type: 'button',
        className: `ola-seg-btn${state.filterScope === 'current' ? ' ola-active' : ''}`,
        dataset: { testid: 'ola-scope-current' },
        text: t('scopeCurrent'),
        onClick: () => {
          state.filterScope = 'current';
          renderDrawer();
        },
      })
    );

    const statusSeg = el(
      'div',
      { className: 'ola-seg' },
      el('button', {
        type: 'button',
        className: `ola-seg-btn${state.filterStatus === 'open' ? ' ola-active' : ''}`,
        dataset: { testid: 'ola-status-open' },
        text: `Open (${state.counts.open_count || 0})`,
        onClick: () => {
          state.filterStatus = 'open';
          renderDrawer();
        },
      }),
      el('button', {
        type: 'button',
        className: `ola-seg-btn${state.filterStatus === 'resolved' ? ' ola-active' : ''}`,
        dataset: { testid: 'ola-status-resolved' },
        text: `Resolved (${state.counts.resolved_count || 0})`,
        onClick: () => {
          state.filterStatus = 'resolved';
          renderDrawer();
        },
      })
    );

    drawerFiltersEl.appendChild(scopeSeg);
    drawerFiltersEl.appendChild(statusSeg);
  }

  function commentGroupInfo(c) {
    if (c.target_type === 'pdf_region' || c.target_type === 'pdf_text') {
      const p = c.page || 0;
      return { order: 0, sortKey: String(p).padStart(6, '0'), title: t('groupPdfPage', { page: p }) };
    }
    if (c.target_type === 'image_file') {
      const fp = c.file_path || 'image';
      return { order: 1, sortKey: fp.toLowerCase(), title: t('groupImage', { file: fp }) };
    }
    const fp = c.file_path || 'main.tex';
    return { order: 2, sortKey: fp.toLowerCase(), title: t('groupSource', { file: fp }) };
  }

  function matchesCurrentView(c) {
    if (state.activeImageEl && state.activeImagePath) {
      return c.target_type === 'image_file' && c.file_path === state.activeImagePath;
    }
    const activeDoc = resolveFilePath(null, 'doc');
    if (c.target_type === 'tex_selection') {
      return c.file_path === activeDoc;
    }
    if (c.target_type === 'pdf_region' || c.target_type === 'pdf_text') {
      return true;
    }
    return false;
  }

  function startInlineEdit(cardEl, textNode, comment) {
    state.isInlineEditing = true;
    const editArea = el('textarea', {
      className: 'ola-textarea',
      style: { minHeight: '60px', marginTop: '4px' },
    });
    editArea.value = comment.comment;

    let composing = false;
    editArea.addEventListener('compositionstart', () => {
      composing = true;
    });
    editArea.addEventListener('compositionend', () => {
      setTimeout(() => {
        composing = false;
      }, 20);
    });

    const cancelEdit = () => {
      state.isInlineEditing = false;
      renderDrawerBody();
    };

    const saveEdit = async () => {
      const next = editArea.value.trim();
      if (!next) return;
      try {
        const res = await apiJson(`/projects/${projectId}/comments/${comment.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ comment: next }),
        });
        state.isInlineEditing = false;
        if (res && res.comment) upsertLocalComment(res.comment);
        showToast(t('updatedToast', { id: comment.short_id }));
      } catch (err) {
        showToast(t('updateFailed', { msg: err.message }));
      }
    };

    editArea.addEventListener('keydown', (e) => {
      if (e.isComposing || composing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        cancelEdit();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
        e.preventDefault();
        saveEdit();
      }
    });

    const editorBox = el(
      'div',
      {
        onClick: (e) => e.stopPropagation(),
      },
      editArea,
      el(
        'div',
        { className: 'ola-btn-row', style: { marginTop: '6px', justifyContent: 'flex-end' } },
        el('button', {
          type: 'button',
          className: 'ola-btn',
          dataset: { testid: 'ola-inline-cancel' },
          text: t('cancel'),
          onClick: cancelEdit,
        }),
        el('button', {
          type: 'button',
          className: 'ola-btn ola-btn-primary',
          dataset: { testid: 'ola-inline-save' },
          text: t('save'),
          onClick: saveEdit,
        })
      )
    );
    textNode.replaceWith(editorBox);
    editArea.focus();
  }

  function renderInlineReplyComposer(comment) {
    const replyArea = el('textarea', {
      className: 'ola-textarea',
      placeholder: t('replyPlaceholder'),
      dataset: { testid: 'ola-reply-input' },
    });

    let composing = false;
    let sending = false;
    replyArea.addEventListener('compositionstart', () => {
      composing = true;
    });
    replyArea.addEventListener('compositionend', () => {
      setTimeout(() => {
        composing = false;
      }, 20);
    });

    const cancelReply = () => {
      state.activeReplyCommentId = null;
      state.isInlineEditing = false;
      renderDrawerBody();
    };

    const submitReply = async () => {
      if (sending) return;
      const body = replyArea.value.trim();
      if (!body) {
        replyArea.focus();
        return;
      }
      sending = true;
      try {
        const res = await apiJson(`/projects/${projectId}/comments/${comment.id}/replies`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body }),
        });
        state.activeReplyCommentId = null;
        state.isInlineEditing = false;
        state.replyExpandOverrides.set(comment.id, true);
        if (res && res.comment) upsertLocalComment(res.comment);
        showToast(t('replyAddedToast', { id: comment.short_id }));
      } catch (err) {
        sending = false;
        showToast(t('actionFailed', { msg: err.message }));
      }
    };

    replyArea.addEventListener('keydown', (e) => {
      if (e.isComposing || composing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancelReply();
      } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
        e.preventDefault();
        submitReply();
      }
    });

    const box = el(
      'div',
      {
        className: 'ola-reply-composer',
        dataset: { testid: 'ola-reply-composer' },
        onClick: (e) => e.stopPropagation(),
      },
      replyArea,
      el(
        'div',
        { className: 'ola-btn-row', style: { justifyContent: 'flex-end' } },
        el('button', {
          type: 'button',
          className: 'ola-btn',
          dataset: { testid: 'ola-reply-cancel' },
          text: t('cancel'),
          onClick: cancelReply,
        }),
        el('button', {
          type: 'button',
          className: 'ola-btn ola-btn-primary',
          dataset: { testid: 'ola-reply-submit' },
          text: t('send'),
          onClick: submitReply,
        })
      )
    );
    setTimeout(() => replyArea.focus(), 10);
    return box;
  }

  function renderCommentCard(c) {
    const stale = (c.target_type === 'pdf_region' || c.target_type === 'pdf_text') && isStalePdfComment(c);

    const metaChips = [el('span', { className: 'ola-card-id', text: c.short_id })];
    if (c.target_type === 'pdf_text' && c.synctex_file) {
      metaChips.push(
        el('span', {
          className: 'ola-chip ola-chip-blue',
          text: `${c.synctex_file}${c.synctex_line ? `:L${c.synctex_line}` : ''}`,
        })
      );
    } else if (c.target_type === 'tex_selection' && c.start_line) {
      metaChips.push(
        el('span', {
          className: 'ola-chip',
          text: `L${c.start_line}${c.end_line && c.end_line !== c.start_line ? `-L${c.end_line}` : ''}`,
        })
      );
    }
    if (c.visibility === 'private') {
      metaChips.push(
        el('span', {
          className: 'ola-chip ola-chip-private',
          dataset: { testid: 'ola-private-chip' },
          text: t('privateBadge'),
        })
      );
    }
    if (stale) {
      const isRelocated = state.relocatedMap.has(c.id);
      if (isRelocated) {
        metaChips.push(
          el('span', {
            className: 'ola-chip ola-chip-relocated',
            dataset: { testid: 'ola-relocated-chip' },
            text: t('relocatedBuild'),
          })
        );
      } else {
        metaChips.push(
          el('span', {
            className: 'ola-chip ola-chip-warn',
            dataset: { testid: 'ola-stale-chip' },
            text: t('staleBuild'),
          })
        );
        metaChips.push(
          el(
            'button',
            {
              type: 'button',
              className: 'ola-chip ola-chip-diff-link',
              dataset: { testid: 'ola-card-diff-btn' },
              title: t('viewInDiffBtn'),
              onClick: (e) => {
                e.stopPropagation();
                openDiffPage(c.id);
              },
            },
            t('viewInDiffBtn')
          )
        );
      }
    }

    const textNode = el('div', { className: 'ola-card-text', text: c.comment });

    const publishBtn =
      c.visibility === 'private' && isOwnComment(c)
        ? el(
            'button',
            {
              type: 'button',
              className: 'ola-icon-btn ola-iso-active',
              dataset: { testid: 'ola-card-publish' },
              title: t('publishSingleTitle'),
              onClick: async (e) => {
                e.stopPropagation();
                if (c._optimistic) return;
                try {
                  const res = await apiJson(`/projects/${projectId}/comments/${c.id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ visibility: 'public' }),
                  });
                  if (res && res.comment) upsertLocalComment(res.comment);
                  showToast(t('publishedSingleToast', { id: c.short_id }));
                } catch (err) {
                  showToast(t('actionFailed', { msg: err.message }));
                }
              },
            },
            ICONS.globe()
          )
        : null;

    const replyBtn = el(
      'button',
      {
        type: 'button',
        className: 'ola-icon-btn',
        dataset: { testid: 'ola-card-reply' },
        title: t('replyTitle'),
        onClick: (e) => {
          e.stopPropagation();
          if (c._optimistic) return;
          if (state.activeReplyCommentId === c.id) {
            state.activeReplyCommentId = null;
            state.isInlineEditing = false;
          } else {
            state.activeReplyCommentId = c.id;
            state.isInlineEditing = true;
            state.replyExpandOverrides.set(c.id, true);
          }
          renderDrawerBody();
        },
      },
      ICONS.reply()
    );

    const editBtn = el(
      'button',
      {
        type: 'button',
        className: 'ola-icon-btn',
        dataset: { testid: 'ola-card-edit' },
        title: t('editTitle'),
        onClick: (e) => {
          e.stopPropagation();
          if (c._optimistic) return;
          state.activeReplyCommentId = null;
          startInlineEdit(cardEl, textNode, c);
        },
      },
      ICONS.edit()
    );

    const resolveBtn = el(
      'button',
      {
        type: 'button',
        className: 'ola-icon-btn ola-success',
        dataset: { testid: 'ola-card-resolve' },
        title: c.status === 'open' ? t('resolveTitle') : t('reopenTitle'),
        onClick: async (e) => {
          e.stopPropagation();
          if (c._optimistic) return;
          try {
            const ep = c.status === 'open' ? 'resolve' : 'reopen';
            const res = await apiJson(`/projects/${projectId}/comments/${c.id}/${ep}`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({}),
            });
            if (res && res.comment) upsertLocalComment(res.comment);
            showToast(
              c.status === 'open'
                ? t('resolvedToast', { id: c.short_id })
                : t('reopenedToast', { id: c.short_id })
            );
          } catch (err) {
            showToast(t('actionFailed', { msg: err.message }));
          }
        },
      },
      c.status === 'open' ? ICONS.check() : ICONS.reopen()
    );

    const deleteBtn = el(
      'button',
      {
        type: 'button',
        className: 'ola-icon-btn ola-danger',
        dataset: { testid: 'ola-card-delete' },
        title: t('deleteTitle'),
        onClick: async (e) => {
          e.stopPropagation();
          if (c._optimistic) return;
          try {
            await apiJson(`/projects/${projectId}/comments/${c.id}`, { method: 'DELETE' });
            removeLocalComment(c.id);
            showToast(t('deletedToast', { id: c.short_id }), {
              duration: 5000,
              undoAction: async () => {
                try {
                  const restored = await apiJson(`/projects/${projectId}/comments/${c.id}/restore`, {
                    method: 'POST',
                  });
                  if (restored && restored.comment) upsertLocalComment(restored.comment);
                  showToast(t('restoredToast', { id: c.short_id }));
                } catch (err) {
                  showToast(t('undoFailed', { msg: err.message }));
                }
              },
            });
          } catch (err) {
            showToast(t('deleteFailed', { msg: err.message }));
          }
        },
      },
      ICONS.trash()
    );

    let bodyPreview = null;
    if ((c.target_type === 'pdf_region' || c.target_type === 'image_file') && c.crop_url) {
      bodyPreview = el(
        'div',
        {
          className: 'ola-card-crop',
          title: t('clickCropTitle'),
          onClick: (e) => {
            e.stopPropagation();
            openLightbox({
              title: `[${c.short_id}] ${c.target_type === 'pdf_region' ? t('pdfPageShort', { page: c.page }) : c.file_path}`,
              initialUrl: c.crop_url,
              cropUrl: c.crop_url,
              contextUrl: c.context_url,
              diffCommentId: stale ? c.id : null,
            });
          },
        },
        el('img', { src: c.crop_url, alt: `${c.short_id} crop`, loading: 'lazy' })
      );
    } else if (c.quote) {
      bodyPreview = el('div', {
        className: `ola-card-quote${c.target_type === 'tex_selection' ? ' ola-code' : ''}`,
        text: c.quote,
      });
    }

    let refsNode = null;
    if (Array.isArray(c.ref_images) && c.ref_images.length > 0) {
      refsNode = el(
        'div',
        { className: 'ola-card-refs' },
        ...c.ref_images.map((rf, idx) =>
          el('img', {
            src: rf.url,
            alt: `ref ${idx + 1}`,
            title: t('clickRefTitle'),
            loading: 'lazy',
            onClick: (e) => {
              e.stopPropagation();
              openLightbox({
                title: `[${c.short_id}] ${t('refPreviewTitle', { n: idx + 1 })}`,
                initialUrl: rf.url,
              });
            },
          })
        )
      );
    }

    // Compact collapsible replies (takes ZERO space when visible replies are empty)
    let repliesNode = null;
    const replies = getVisibleReplies(c);
    if (replies.length > 0) {
      const defaultExpanded = replies.length <= 2;
      const expanded = state.replyExpandOverrides.has(c.id)
        ? state.replyExpandOverrides.get(c.id)
        : defaultExpanded;
      const countText =
        replies.length === 1
          ? t('repliesCountOne')
          : t('repliesCountMany', { n: replies.length });
      const toggleBtn = el('button', {
        type: 'button',
        className: 'ola-replies-toggle',
        dataset: { testid: 'ola-replies-toggle' },
        text: `${expanded ? '▾' : '▸'} ${countText}`,
        onClick: (e) => {
          e.stopPropagation();
          state.replyExpandOverrides.set(c.id, !expanded);
          renderDrawerBody();
        },
      });
      const listEl = expanded
        ? el(
            'div',
            { className: 'ola-replies-list', dataset: { testid: 'ola-replies-list' } },
            ...replies.map((rep) => {
              const delRepBtn = state.canWrite
                ? el('button', {
                    type: 'button',
                    className: 'ola-reply-del',
                    dataset: { testid: 'ola-reply-delete', replyId: rep.id },
                    title: t('replyDeleteTitle'),
                    text: '×',
                    onClick: async (e) => {
                      e.stopPropagation();
                      try {
                        const res = await apiJson(
                          `/projects/${projectId}/comments/${c.id}/replies/${rep.id}`,
                          { method: 'DELETE' }
                        );
                        if (res && res.comment) upsertLocalComment(res.comment);
                        showToast(t('replyDeletedToast'));
                      } catch (err) {
                        showToast(t('actionFailed', { msg: err.message }));
                      }
                    },
                  })
                : null;
              return el(
                'div',
                {
                  className: 'ola-reply-item',
                  dataset: { testid: 'ola-reply-item', replyId: rep.id },
                  onClick: (e) => e.stopPropagation(),
                },
                el(
                  'div',
                  { className: 'ola-reply-head' },
                  el(
                    'span',
                    null,
                    el('span', { className: 'ola-reply-author', text: (rep.author && rep.author.name) || '' }),
                    ' · ',
                    formatRelTime(rep.created_at)
                  ),
                  delRepBtn
                ),
                el('div', { className: 'ola-reply-body', text: rep.body })
              );
            })
          )
        : null;
      repliesNode = el(
        'div',
        { className: 'ola-replies-wrap', onClick: (e) => e.stopPropagation() },
        toggleBtn,
        listEl
      );
    }

    const replyComposerNode =
      state.canWrite && state.activeReplyCommentId === c.id
        ? renderInlineReplyComposer(c)
        : null;

    const resolutionNode =
      c.status === 'resolved' && c.resolution_note
        ? el('div', {
            className: 'ola-card-resolution',
            text: t('resolutionPrefix', { note: c.resolution_note }),
          })
        : null;

    const actionButtons = state.canWrite
      ? [publishBtn, replyBtn, editBtn, resolveBtn, deleteBtn].filter(Boolean)
      : [];

    const cardEl = el(
      'div',
      {
        className: `ola-card${c.status === 'resolved' ? ' ola-resolved' : ''}`,
        dataset: { commentId: c.id, shortId: c.short_id },
        onMouseEnter: () => setSpotlight(c.id),
        onMouseLeave: () => {
          if (state.spotlightCommentId === c.id) setSpotlight(null);
        },
        onClick: () => flashCommentTarget(c),
      },
      el(
        'div',
        { className: 'ola-card-top' },
        el('div', { className: 'ola-card-meta' }, ...metaChips),
        el('div', { className: 'ola-card-actions' }, ...actionButtons)
      ),
      bodyPreview,
      textNode,
      refsNode,
      repliesNode,
      replyComposerNode,
      resolutionNode,
      el(
        'div',
        { className: 'ola-card-foot' },
        el('span', { text: (c.author && c.author.name) || '' }),
        el('span', { text: formatRelTime(c.created_at) })
      )
    );

    return cardEl;
  }

  function renderDrawerBody() {
    drawerBodyEl.textContent = '';
    if (state.tokenPanelOpen) {
      renderTokenPanel();
      return;
    }

    const filtered = getVisibleComments().filter((c) => {
      if (c.status !== state.filterStatus) return false;
      if (state.filterScope === 'current' && !matchesCurrentView(c)) return false;
      return true;
    });

    if (filtered.length === 0) {
      const emptyMsg = state.isolationMode
        ? state.filterStatus === 'open'
          ? t('emptyOpenIsolated')
          : t('emptyResolvedIsolated')
        : state.filterStatus === 'open'
          ? t('emptyOpen')
          : t('emptyResolved');
      drawerBodyEl.appendChild(
        el(
          'div',
          { className: 'ola-empty-state' },
          el('div', {
            text: emptyMsg,
          }),
          el('div', {
            style: { marginTop: '6px' },
            text: t('emptyHint'),
          })
        )
      );
      return;
    }

    const groupsMap = new Map();
    for (const c of filtered) {
      const g = commentGroupInfo(c);
      const mapKey = `${g.order}:${g.sortKey}`;
      if (!groupsMap.has(mapKey)) groupsMap.set(mapKey, { ...g, items: [] });
      groupsMap.get(mapKey).items.push(c);
    }

    const sortedGroups = Array.from(groupsMap.values()).sort((a, b) =>
      a.order !== b.order ? a.order - b.order : a.sortKey.localeCompare(b.sortKey)
    );

    for (const grp of sortedGroups) {
      const grpEl = el(
        'div',
        { className: 'ola-group' },
        el(
          'div',
          { className: 'ola-group-title' },
          el('span', { text: grp.title }),
          el('span', { text: String(grp.items.length) })
        ),
        ...grp.items.map((c) => renderCommentCard(c))
      );
      drawerBodyEl.appendChild(grpEl);
    }
  }

  // ---------------------------------------------------------------------------
  // CLI Token Settings View inside Drawer
  // ---------------------------------------------------------------------------
  async function loadTokens() {
    try {
      const data = await apiJson('/tokens');
      state.tokens = data.tokens || [];
      if (state.drawerOpen && state.tokenPanelOpen) renderTokenPanel();
    } catch (err) {
      showToast(t('loadTokensFailed', { msg: err.message }));
    }
  }

  function renderTokenPanel() {
    drawerBodyEl.textContent = '';

    const nameInput = el('input', {
      type: 'text',
      className: 'ola-input',
      value: `Local AGY (${state.projectName.slice(0, 24)})`,
      placeholder: t('tokenNamePlaceholder'),
    });

    let scopeChoice = 'all';
    const scopeSel = el(
      'select',
      {
        className: 'ola-input',
        onChange: (e) => {
          scopeChoice = e.target.value;
        },
      },
      el('option', { value: 'all', text: t('tokenScopeAll') }),
      el('option', { value: 'current', text: t('tokenScopeCurrent', { name: state.projectName }) })
    );

    const createBtn = el('button', {
      type: 'button',
      className: 'ola-btn ola-btn-primary',
      dataset: { testid: 'ola-token-create-btn' },
      text: t('generateTokenBtn'),
      onClick: async () => {
        createBtn.disabled = true;
        try {
          const body = {
            name: nameInput.value.trim() || 'CLI Token',
            current_project_id: projectId,
            current_project_name: state.projectName,
          };
          if (scopeChoice === 'current') body.project_ids = [projectId];
          const res = await apiJson('/tokens', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          });
          state.lastCreatedToken = res.token;
          await loadTokens();
          showToast(t('tokenCreatedToast'));
        } catch (err) {
          showToast(t('createFailed', { msg: err.message }));
        } finally {
          createBtn.disabled = false;
        }
      },
    });

    const panel = el(
      'div',
      { className: 'ola-token-panel' },
      el(
        'div',
        { className: 'ola-token-box' },
        el('strong', { text: t('createTokenHeading') }),
        el('div', {
          style: { fontSize: '11.5px', color: 'var(--ola-text-muted)' },
          text: t('createTokenDesc'),
        }),
        nameInput,
        scopeSel,
        createBtn
      )
    );

    if (state.lastCreatedToken) {
      const tok = state.lastCreatedToken.token;
      const initCmd = `ol-comments init --url ${window.location.origin} --token ${tok} --project ${projectId} --out ../ol-comments-inbox`;
      panel.appendChild(
        el(
          'div',
          { className: 'ola-token-box', style: { borderColor: '#93c5fd', background: '#eff6ff' } },
          el('strong', { text: t('newTokenHeading') }),
          el('div', { className: 'ola-code-block', text: tok }),
          el('div', { style: { fontSize: '11.5px', color: '#1e40af' }, text: t('initCmdLabel') }),
          el('div', { className: 'ola-code-block', text: initCmd }),
          el(
            'div',
            { className: 'ola-btn-row' },
            el('button', {
              type: 'button',
              className: 'ola-btn ola-btn-primary',
              text: t('copyInitCmd'),
              onClick: () => copyText(initCmd, t('copiedInitCmd')),
            }),
            el('button', {
              type: 'button',
              className: 'ola-btn',
              text: t('copyTokenOnly'),
              onClick: () => copyText(tok, t('copiedToken')),
            })
          )
        )
      );
    }

    const listWrap = el('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } });
    listWrap.appendChild(el('strong', { text: t('activeTokensHeading', { n: state.tokens.length }) }));

    if (state.tokens.length === 0) {
      listWrap.appendChild(
        el('div', {
          style: { fontSize: '12px', color: 'var(--ola-text-muted)' },
          text: t('noTokensYet'),
        })
      );
    } else {
      for (const tkn of state.tokens) {
        listWrap.appendChild(
          el(
            'div',
            { className: 'ola-token-item' },
            el(
              'div',
              { style: { minWidth: 0 } },
              el('div', { style: { fontWeight: 600, fontSize: '12.5px' }, text: tkn.name }),
              el('div', {
                style: { fontFamily: 'var(--ola-mono)', fontSize: '11px', color: 'var(--ola-text-muted)' },
                text: t('tokenProjectCount', { prefix: tkn.token_prefix, n: tkn.allowed_project_ids.length }),
              })
            ),
            el('button', {
              type: 'button',
              className: 'ola-btn ola-btn-danger',
              text: t('revokeBtn'),
              onClick: async () => {
                try {
                  await apiJson(`/tokens/${tkn.id}`, { method: 'DELETE' });
                  await loadTokens();
                  showToast(t('revokedToast', { name: tkn.name }));
                } catch (err) {
                  showToast(t('revokeFailed', { msg: err.message }));
                }
              },
            })
          )
        );
      }
    }

    panel.appendChild(listWrap);
    drawerBodyEl.appendChild(panel);
  }

  // ---------------------------------------------------------------------------
  // Drawer Footer Actions
  // ---------------------------------------------------------------------------
  async function copyText(text, successMsg) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(successMsg || t('copiedClipboard'));
    } catch (_) {
      const ta = el('textarea', {
        style: { position: 'fixed', opacity: '0', pointerEvents: 'none' },
      });
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(successMsg || t('copiedClipboard'));
    }
  }

  function buildAiPrompt() {
    const openComments = getVisibleComments().filter((c) => c.status === 'open');
    const summaryLines = openComments.slice(0, 20).map((c) => {
      const loc =
        c.target_type === 'pdf_region' || c.target_type === 'pdf_text'
          ? `PDF p.${c.page}${c.synctex_file ? ` (${c.synctex_file}:${c.synctex_line || ''})` : ''}`
          : c.target_type === 'image_file'
            ? c.file_path
            : `${c.file_path} L${c.start_line}-${c.end_line}`;
      return `- [${c.short_id}] (${loc}): ${c.comment.replace(/\s+/g, ' ').slice(0, 120)}`;
    });
    const pullCmd = state.isolationMode ? 'ol-comments pull --mine' : 'ol-comments pull';
    const resolveNote = t('aiPromptResolveNote');
    const resolveCmd = state.isolationMode
      ? `ol-comments resolve --all --mine --note "${resolveNote}"`
      : `ol-comments resolve --all --note "${resolveNote}"`;
    return [
      t('aiPromptLine1', { name: state.projectName, n: openComments.length, pullCmd }),
      t('aiPromptLine2', { resolveCmd }),
      summaryLines.length ? t('aiPromptOverview') + summaryLines.join('\n') : '',
    ].join('\n');
  }

  function renderDrawerFooter() {
    drawerFooterEl.textContent = '';
    if (state.tokenPanelOpen) {
      drawerFooterEl.style.display = 'none';
      return;
    }
    drawerFooterEl.style.display = 'grid';

    drawerFooterEl.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'ola-btn ola-btn-primary',
          onClick: () => copyText(buildAiPrompt(), t('copiedAiPrompt')),
        },
        ICONS.copy(),
        el('span', { text: t('copyAiPromptBtn') })
      )
    );

    drawerFooterEl.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'ola-btn',
          dataset: { testid: 'ola-download-zip-btn' },
          onClick: () => {
            const mineQs = state.isolationMode ? '&mine=1' : '';
            window.location.href = `${API_BASE}/projects/${projectId}/export.zip?status=${state.filterStatus}${mineQs}`;
          },
        },
        ICONS.download(),
        el('span', { text: t('downloadZipBtn') })
      )
    );

    drawerFooterEl.appendChild(
      el(
        'button',
        {
          type: 'button',
          className: 'ola-btn',
          dataset: { testid: 'ola-token-settings-btn' },
          onClick: () => {
            state.tokenPanelOpen = true;
            renderDrawer();
            loadTokens();
          },
        },
        ICONS.key(),
        el('span', { text: t('cliTokenSettingsBtn') })
      )
    );

    if (state.canWrite) {
      drawerFooterEl.appendChild(
        el(
          'button',
          {
            type: 'button',
            className: 'ola-btn',
            dataset: { testid: 'ola-resolve-all-btn' },
            onClick: async () => {
              if ((state.counts.open_count || 0) === 0) {
                showToast(t('noOpenToResolve'));
                return;
              }
              try {
                const res = await apiJson(`/projects/${projectId}/comments/resolve-batch`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    all: true,
                    mine_only: Boolean(state.isolationMode),
                    resolution_note: 'Batch resolved in web UI',
                  }),
                });
                for (const updated of res.comments || []) {
                  upsertLocalComment(updated);
                }
                showToast(t('batchResolvedToast', { n: res.resolved_count }));
              } catch (err) {
                showToast(t('actionFailed', { msg: err.message }));
              }
            },
          },
          ICONS.check(),
          el('span', { text: t('resolveAllBtn') })
        )
      );
    }
  }

  function renderDrawer() {
    renderIsolationControls();
    renderIsolationBanner();
    renderDrawerFilters();
    renderDrawerBody();
    renderDrawerFooter();
  }

  function openDrawer(focusCommentId) {
    state.drawerOpen = true;
    state.tokenPanelOpen = false;
    drawerBackdrop.classList.add('ola-open');
    drawerEl.classList.add('ola-open');
    renderDrawer();
    if (focusCommentId) {
      setTimeout(() => {
        const card = drawerBodyEl.querySelector(`.ola-card[data-comment-id="${focusCommentId}"]`);
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    }
  }

  function closeDrawer() {
    state.drawerOpen = false;
    state.tokenPanelOpen = false;
    state.exitModalOpen = false;
    state.lastCreatedToken = null;
    state.isInlineEditing = false;
    state.activeReplyCommentId = null;
    setSpotlight(null);
    drawerBackdrop.classList.remove('ola-open');
    drawerEl.classList.remove('ola-open');
  }

  // ---------------------------------------------------------------------------
  // Keyboard Shortcuts (Single-key B for Forced Box Mode, Esc to Cancel/Close)
  // ---------------------------------------------------------------------------
  document.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;

    if (e.key === 'Escape') {
      if (lightboxEl) {
        closeLightbox();
        return;
      }
      if (state.exitModalOpen) {
        state.exitModalOpen = false;
        renderIsolationBanner();
        return;
      }
      if (state.composer) {
        closeComposer(false);
        return;
      }
      if (state.draft) {
        clearDraft();
        return;
      }
      if (state.boxMode) {
        setBoxMode(false);
        return;
      }
      if (state.drawerOpen) {
        closeDrawer();
        return;
      }
      hideFloatPill();
      return;
    }

    if (
      (e.key === 'b' || e.key === 'B') &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      !isEditableTarget(e.target)
    ) {
      const pdfViewerPresent = Boolean(document.querySelector('.pdf-viewer .pdfViewer, .pdfjs-viewer-outer'));
      if (pdfViewerPresent) {
        e.preventDefault();
        setBoxMode(!state.boxMode);
      }
    }
  });

  // ---------------------------------------------------------------------------
  // MutationObserver + Resize/Scroll Sync (Self-healing across Overleaf React IDE)
  // ---------------------------------------------------------------------------
  let scheduledSync = false;

  function scheduleSync() {
    if (scheduledSync) return;
    scheduledSync = true;
    requestAnimationFrame(() => {
      scheduledSync = false;
      scanExistingBuildFingerprint();
      ensurePdfToolbarButton();
      renderAllPdfPageLayers();
      syncImageOverlay();
      updateBoxBannerPosition();
      clampActiveComposerToViewport();
      layoutAllVisibleTags();
    });
  }

  const mo = new MutationObserver((mutations) => {
    const hasExternal = mutations.some((m) => {
      const t = m.target;
      if (!(t instanceof Element)) return false;
      return !t.closest('#ola-root') && !t.closest('.ola-page-layer');
    });
    if (hasExternal) scheduleSync();
  });
  mo.observe(document.body, { childList: true, subtree: true });

  window.addEventListener('resize', scheduleSync, { passive: true });
  document.addEventListener('scroll', scheduleSync, { capture: true, passive: true });

  async function ensureCurrentUserFallback() {
    if (state.currentUser && state.currentUser.id) return;
    try {
      const data = await apiJson('/me');
      if (data && data.user && data.user.id) {
        state.currentUser = data.user;
        syncLocalViews();
      }
    } catch (_) {
      renderIsolationControls();
    }
  }

  // Initial Bootstrap + Multi-user Near-Real-Time Sync (5s ETag/304 while visible + focus/visibilitychange)
  scanExistingBuildFingerprint();
  ensurePdfToolbarButton();
  updateBoxBannerPosition();
  refreshEntities();
  refreshComments().then(() => ensureCurrentUserFallback());
  setInterval(scanExistingBuildFingerprint, 2500);
  setInterval(() => {
    if (Date.now() - state.lastSyncOrMutationAt < 4500) return;
    refreshComments({ silent: true });
  }, 5000);
  window.addEventListener('beforeunload', (e) => {
    if (state.pendingUploads.size > 0) {
      e.preventDefault();
      e.returnValue = '';
    }
  });
  window.addEventListener('focus', () => refreshComments({ silent: true }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      refreshComments({ silent: true });
    }
  });

  // Clean debug/automation handle
  window.__overleafAnnotator = {
    getState: () => ({
      projectId: state.projectId,
      projectName: state.projectName,
      lang: state.lang,
      overlaysHidden: state.overlaysHidden,
      isolationMode: state.isolationMode,
      currentUser: state.currentUser ? { ...state.currentUser } : null,
      myPrivateCount: getMyPrivateComments().length,
      accessLevel: state.accessLevel,
      canWrite: state.canWrite,
      boxMode: state.boxMode,
      drawerOpen: state.drawerOpen,
      currentBuildFingerprint: state.currentBuildFingerprint,
      currentContentHash: state.currentContentHash,
      currentPageHashes: { ...state.currentPageHashes },
      currentPageHashesLoaded: state.currentPageHashesLoaded,
      currentPageHashesBuildId: state.currentPageHashesBuildId,
      pdfHashesPending: state.pdfHashesPending,
      relocatedCommentIds: Array.from(state.relocatedMap.keys()),
      compileMeta: { ...state.compileMeta },
      counts: { ...state.counts },
      commentCount: getVisibleComments().length,
      totalStoredCommentCount: state.comments.length,
      activeImagePath: state.activeImagePath,
      pendingUploadCount: state.pendingUploads.size,
      composerPin: { ...state.composerPin },
      composerOpen: Boolean(state.composer && state.composer.el && state.composer.el.isConnected),
      composerIdle: Boolean(state.composer && state.composer.isIdle),
      spotlightCommentId: state.spotlightCommentId,
      commentsEtag: state.commentsEtag,
      commentsRevision: state.commentsRevision,
    }),
    waitForPending: () => Promise.all(Array.from(state.pendingUploads)),
    waitForPdfHashes: () => state.pdfPrefetchPromise || Promise.resolve(null),
    getBuildFingerprintForPage,
    isStalePdfComment,
    relocateStalePdfText,
    selectMainOutputPdf,
    isMainOutputPdfUrl,
    refreshComments,
    pollNow: () => refreshComments({ silent: true }),
    setBoxMode,
    setLang,
    setOverlaysHidden,
    setIsolationMode,
    requestExitIsolation,
    buildAiPrompt,
    openDrawer,
    closeDrawer,
    setBuildFingerprintForTest: (fp) => {
      if (typeof fp === 'string' && fp.startsWith('ph1:')) {
        const next = {};
        for (const k of Object.keys(state.currentPageHashes || { 1: '' })) {
          next[k] = fp;
        }
        state.currentPageHashes = next;
        state.currentPageHashesLoaded = true;
        state.pdfHashesPending = false;
        state.relocatedMap.clear();
        renderAllPdfPageLayers();
        if (state.drawerOpen && !state.tokenPanelOpen) renderDrawerBody();
        return;
      }
      state.pdfHashesPending = false;
      updateCompileMeta({ buildId: fp });
    },
  };
})();
