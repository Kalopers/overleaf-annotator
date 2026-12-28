(() => {
  'use strict';

  const API_BASE = '/_annotator/api';
  const DEMO_BASE = 'demo';
  const LANG_STORAGE_KEY = 'ola:lang:v1';
  const ISOLATION_STORAGE_PREFIX = 'ola:isolation:v1:';
  const URL_PARAMS = new URLSearchParams(window.location.search);
  const isDemoMode = URL_PARAMS.get('demo') === '1';
  const COMPOSER_PIN_STORAGE_KEY = isDemoMode ? 'old:demo:composerPin:v1' : 'old:composerPin:v1';
  const COMPOSER_SAFE_MARGIN = 12;
  const REF_MAX_SIDE = 1600;
  const MAX_REF_IMAGES = 10;
  const SMART_DRAG_THRESHOLD_PX = 8;
  const TAG_COLLISION_DIST_PX = 24;
  const ZOOM_LEVELS = [0.5, 0.65, 0.75, 0.85, 1, 1.15, 1.25, 1.4, 1.5, 1.75, 2, 2.5];
  const ZOOM_REDRAW_DEBOUNCE_MS = 140;
  const WHEEL_ZOOM_THRESHOLD = 48;
  const WHEEL_ZOOM_RESET_MS = 220;
  const TRACKPAD_STEP_COOLDOWN_MS = 70;

  const I18N = {
    en: {
      pageTitle: 'PDF Version Diff',
      backToOverleaf: '← Overleaf',
      demoBadge: '✨ Interactive Demo',
      demoBannerText: 'Demo Sandbox · Local interactive preview — edits stay in your browser (no server writes)',
      demoResetBtn: '↺ Reset',
      demoResetTitle: 'Reset demo back to initial 7 comments and default versions',
      demoResetToast: 'Demo reset to initial state',
      baseTag: 'BASE',
      headTag: 'HEAD',
      swapTitle: 'Swap Base and Head versions',
      labelBtn: 'Label',
      boxBtn: 'Box',
      boxBtnTitle: 'Forced box mode (shortcut B, or hold Alt + drag over text; in normal mode drag directly on figures/blank areas to draw a box)',
      boxBannerText: 'Box annotation mode · Drag anywhere (including over text) · Press Esc to exit',
      zoomTitle: 'Zoom PDF view (Ctrl/Cmd + Wheel, Ctrl/Cmd + / - / 0)',
      exitBtn: 'Exit',
      panelBtn: 'Panel',
      langSwitchBtn: '中文',
      prevChange: '↑ Prev',
      nextChange: '↓ Next',
      syncScroll: 'Sync scroll',
      diffHighlights: 'Diff highlights',
      commentsToggle: 'Comments',
      visualHints: 'Visual hints',
      visualHintsCount: 'Visual hints ({n})',
      onlyMine: 'Only mine',
      texDiffBtn: 'TeX Diff',
      tabComments: 'Comments',
      tabTex: 'TeX History Diff',
      filterAll: 'All ({n})',
      filterOpen: 'Open ({n})',
      filterResolved: 'Resolved ({n})',
      loading: 'Loading snapshots…',
      computingDiff: 'Computing word-level diff…',
      noProject: 'Missing project ID in URL (?project=...).',
      authRequired: 'Please sign in to Overleaf first, then reload this page.',
      noSnapshots: 'No PDF snapshots saved yet. Compile the project in Overleaf once to create the first snapshot.',
      singleSnapshotHint: 'Only 1 PDF snapshot so far · Recompile after editing to compare versions',
      identicalPill: 'Identical PDF content (0 word changes)',
      summaryChanges: '{pages} page(s) changed · -{del} / +{ins} words',
      pageLabel: 'Page {p}',
      pagesShort: '{n}p',
      commentsShort: '{n} cmt',
      changedTagBase: '-{n} del',
      changedTagHead: '+{n} ins',
      changedTagVis: 'visual',
      noCommentsFilter: 'No comments match this filter.',
      groupPage: 'Page {p}',
      sideBase: 'Base',
      sideHead: 'Head',
      sideBoth: 'Base + Head',
      resolvedBadge: '✓ Resolved',
      privateBadge: 'Private',
      resolveBtn: 'Resolve',
      reopenBtn: 'Reopen',
      replyBtn: 'Reply',
      deleteBtn: 'Delete',
      undoBtn: 'Undo',
      replyPlaceholder: 'Write a reply… (Enter to send)',
      sendBtn: 'Send',
      cancelBtn: 'Cancel',
      selCommentBtn: 'Comment',
      selCopyBtn: 'Copy',
      copiedToast: 'Copied selected text',
      composerPinnedTitle: 'Composer Pinned',
      composerPlaceholder: 'Write a review comment… (Ctrl+V to paste reference screenshot)',
      composerIdlePlaceholder: 'Draw a box or select text to start another (you can draft text first)…',
      composerHint: 'Enter to submit · Ctrl+V image',
      addCommentBtn: 'Add Comment',
      savingBtn: 'Saving…',
      addedPrefix: 'Added {id}',
      idleSuffix: ' · Draw a box or select text to add another',
      commentWord: 'comment',
      needSelectionToast: 'Draw a box or select text before submitting (draft preserved)',
      pinTitleOn: 'Position pinned (click to unpin and follow selection)',
      pinTitleOff: 'Pin popover position (keep future comments anchored here)',
      pinnedToast: 'Composer position pinned',
      unpinnedToast: 'Unpinned composer — following selection',
      dragHeaderTitle: 'Drag to move composer',
      closeEscTitle: 'Close (Esc)',
      addRefTitle: 'Attach reference screenshot (or Ctrl+V)',
      maxRefsToast: 'Up to 10 reference images per comment',
      removeRefTitle: 'Remove reference image',
      clickRefTitle: 'Click to view reference image',
      refPreviewTitle: 'Reference #{n}',
      visPublic: 'Public',
      visPrivate: 'Private',
      visToggleTitle: 'Click to toggle comment visibility (Public / Private draft)',
      baseOlderSuffix: ' (older version)',
      addedToast: 'Added comment {id}',
      deletedToast: 'Deleted {id}',
      restoredToast: 'Restored {id}',
      resolvedToast: 'Marked {id} resolved',
      reopenedToast: 'Reopened {id}',
      replyAddedToast: 'Replied to {id}',
      canvasNotReadyToast: 'Page is still rendering, please try again',
      actionFailed: 'Action failed: {msg}',
      labelModalTitle: 'Label PDF Snapshot',
      labelTarget: 'Snapshot',
      labelInput: 'Label name',
      labelPlaceholder: 'e.g. ACL Submission v1',
      syncOverleafLabel: 'Also create Overleaf History Label',
      saveBtn: 'Save',
      labelSavedToast: 'Saved label "{label}"',
      labelSyncedToast: 'Saved label "{label}" (synced to Overleaf History)',
      labelClearedToast: 'Cleared snapshot label',
      texDiffHeading: 'Overleaf History TeX Diff (v{from} → v{to})',
      texDiffNoVersions: 'No distinct Overleaf History versions linked to these two snapshots yet. Compile new revisions in Overleaf to link History versions automatically.',
      texDiffUnavailable: 'Overleaf native History API is unavailable for this session.',
      texDiffNoFiles: 'No modified source files between v{from} and v{to}.',
      texDiffBinary: 'Binary file changed (no text diff preview).',
      texDiffLoading: 'Loading TeX diff…',
      texDiffCollapsed: '··· {n} unchanged line(s) ···',
      historyLabelsHeading: 'Overleaf History Labels',
      noHistoryLabels: 'No Overleaf History labels yet.',
      previewTitle: 'Attachment Preview',
      pdfLinkTitle: 'Open original snapshot PDF',
      readOnlyHint: 'Read-only access',
      backfillTag: 'cached',
    },
    zh: {
      pageTitle: 'PDF 版本对比',
      backToOverleaf: '← 返回 Overleaf',
      demoBadge: '✨ 交互演示',
      demoBannerText: '演示沙盒 · 本地互动不写库 — 可自由划词/拖框批注、切换图形差异与 TeX 源码对比，刷新即复原',
      demoResetBtn: '↺ 重置演示',
      demoResetTitle: '一键恢复初始 7 条批注与默认对比版本',
      demoResetToast: '已重置演示到初始状态',
      baseTag: '旧版',
      headTag: '新版',
      swapTitle: '对调旧版与新版',
      labelBtn: '打标签',
      boxBtn: '框选批注',
      boxBtnTitle: '强制框选模式（快捷键 B，或按住 Alt 在文字上强制框选；普通模式下在图表/空白处可直接拖框）',
      boxBannerText: '框选批注模式 · 在任意位置拖拽画框（可跨文字）· 按 Esc 退出',
      zoomTitle: '缩放 PDF 视图（Ctrl/Cmd + 滚轮，或 Ctrl/Cmd + / - / 0）',
      exitBtn: '退出',
      panelBtn: '侧栏',
      langSwitchBtn: 'EN',
      prevChange: '↑ 上一处',
      nextChange: '↓ 下一处',
      syncScroll: '同步滚动',
      diffHighlights: 'Diff 红绿高亮',
      commentsToggle: '批注框',
      visualHints: '图形差异',
      visualHintsCount: '图形差异 ({n})',
      onlyMine: '仅看我的',
      texDiffBtn: 'TeX 源码 Diff',
      tabComments: '批注对照',
      tabTex: 'TeX 源码 Diff',
      filterAll: '全部 ({n})',
      filterOpen: '待解决 ({n})',
      filterResolved: '已解决 ({n})',
      loading: '正在加载 PDF 快照…',
      computingDiff: '正在计算词级版本差异…',
      noProject: 'URL 缺少项目参数（?project=...）。',
      authRequired: '请先登录 Overleaf 后刷新本页面。',
      noSnapshots: '该项目尚未保存 PDF 快照，请先在 Overleaf 中编译一次论文即可自动存档。',
      singleSnapshotHint: '当前仅有 1 个 PDF 快照 · 修改并重新编译后即可对比版本差异',
      identicalPill: '两版 PDF 内容完全一致（0 处词变动）',
      summaryChanges: '{pages} 页有改动 · -{del} / +{ins} 词',
      pageLabel: '第 {p} 页',
      pagesShort: '{n}页',
      commentsShort: '{n}条批注',
      changedTagBase: '-{n} 删',
      changedTagHead: '+{n} 增',
      changedTagVis: '图形',
      noCommentsFilter: '当前筛选下没有批注。',
      groupPage: '第 {p} 页',
      sideBase: '旧版',
      sideHead: '新版',
      sideBoth: '双版均有',
      resolvedBadge: '✓ 已解决',
      privateBadge: '仅自己可见',
      resolveBtn: '解决',
      reopenBtn: '重开',
      replyBtn: '回复',
      deleteBtn: '删除',
      undoBtn: '撤销',
      replyPlaceholder: '输入追评内容…（Enter 发送）',
      sendBtn: '发送',
      cancelBtn: '取消',
      selCommentBtn: '批注',
      selCopyBtn: '复制',
      copiedToast: '已复制选中文字',
      composerPinnedTitle: '批注弹窗已固定',
      composerPlaceholder: '写下批注修改意见…（支持 Ctrl+V 粘贴参考截图）',
      composerIdlePlaceholder: '继续框选区域或划词即可新建（可先输入草稿）…',
      composerHint: 'Enter 提交 · Ctrl+V 贴图',
      addCommentBtn: '添加批注',
      savingBtn: '保存中…',
      addedPrefix: '已添加 {id}',
      idleSuffix: ' · 框选或划词继续添加',
      commentWord: '批注',
      needSelectionToast: '请先框选区域或划词再提交（草稿会保留）',
      pinTitleOn: '已固定弹窗位置（点击取消固定，恢复跟随选区）',
      pinTitleOff: '固定弹窗位置（后续新建批注均在此处打开）',
      pinnedToast: '已固定批注弹窗位置',
      unpinnedToast: '已取消固定位置，恢复跟随选区',
      dragHeaderTitle: '按住拖拽移动弹窗位置',
      closeEscTitle: '关闭 (Esc)',
      addRefTitle: '添加参考截图 (或直接 Ctrl+V)',
      maxRefsToast: '单条批注最多粘贴 10 张参考图',
      removeRefTitle: '移除参考图',
      clickRefTitle: '点击查看参考图',
      refPreviewTitle: '参考截图 #{n}',
      visPublic: '公开',
      visPrivate: '私密',
      visToggleTitle: '点击切换本条批注可见性（公开 / 仅自己可见私密草稿）',
      baseOlderSuffix: '（旧版本）',
      addedToast: '已添加批注 {id}',
      deletedToast: '已删除 {id}',
      restoredToast: '已恢复 {id}',
      resolvedToast: '已解决 {id}',
      reopenedToast: '已重新打开 {id}',
      replyAddedToast: '已回复 {id}',
      canvasNotReadyToast: '页面正在渲染中，请稍候重试',
      actionFailed: '操作失败：{msg}',
      labelModalTitle: '给 PDF 快照打标签',
      labelTarget: '目标快照',
      labelInput: '标签名称',
      labelPlaceholder: '例如：ACL 投稿版 v1',
      syncOverleafLabel: '同时同步创建 Overleaf History 标签',
      saveBtn: '保存',
      labelSavedToast: '已保存标签「{label}」',
      labelSyncedToast: '已保存标签「{label}」（已同步到 Overleaf History）',
      labelClearedToast: '已清除快照标签',
      texDiffHeading: 'Overleaf 原生源码 Diff (v{from} → v{to})',
      texDiffNoVersions: '这两个快照暂无不同的 Overleaf History 版本号。在 Overleaf 中修改编译新版本后会自动关联。',
      texDiffUnavailable: '当前会话无法访问 Overleaf 原生 History 接口。',
      texDiffNoFiles: 'v{from} 与 v{to} 之间没有源码文件变动。',
      texDiffBinary: '二进制文件已变更（不支持文本差异预览）。',
      texDiffLoading: '正在加载源码差异…',
      texDiffCollapsed: '··· 省略 {n} 行未变动代码 ···',
      historyLabelsHeading: 'Overleaf History 标签时间线',
      noHistoryLabels: '暂无 Overleaf History 标签。',
      previewTitle: '图片预览',
      pdfLinkTitle: '打开该版本原始 PDF',
      readOnlyHint: '只读权限',
      backfillTag: '历史缓存',
    },
  };

  function detectLang() {
    try {
      const saved = window.localStorage.getItem(LANG_STORAGE_KEY);
      if (saved === 'en' || saved === 'zh') return saved;
    } catch (_) {}
    return String(navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
  }

  function loadInitialMine(pid) {
    if (!pid) return false;
    try {
      return window.localStorage.getItem(`${ISOLATION_STORAGE_PREFIX}${pid}`) === '1';
    } catch (_) {
      return false;
    }
  }

  function loadComposerPinState() {
    try {
      const raw = window.localStorage.getItem(COMPOSER_PIN_STORAGE_KEY);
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
      if (
        pinState &&
        pinState.pinned &&
        typeof pinState.left === 'number' &&
        Number.isFinite(pinState.left) &&
        typeof pinState.top === 'number' &&
        Number.isFinite(pinState.top)
      ) {
        window.localStorage.setItem(
          COMPOSER_PIN_STORAGE_KEY,
          JSON.stringify({
            pinned: true,
            left: Math.round(pinState.left),
            top: Math.round(pinState.top),
          })
        );
      } else {
        window.localStorage.removeItem(COMPOSER_PIN_STORAGE_KEY);
      }
    } catch (_) {}
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function isEditableTarget(target) {
    if (!target || !(target instanceof Element)) return false;
    return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
  }

  const params = URL_PARAMS;
  const projectId = isDemoMode ? 'demo-brewformer' : (params.get('project') || '').trim();

  const state = {
    demoMode: isDemoMode,
    demoManifest: null,
    demoComments: [],
    demoNextSeq: 8,
    demoDiffCache: new Map(),
    demoTexDiffData: null,
    demoObjectUrls: [],
    projectId,
    projectName: '',
    lang: detectLang(),
    canWrite: true,
    currentUser: null,
    snapshots: [],
    history: { available: false, labels: [], updates: [], latest_version: null },
    baseId: (params.get('base') || '').trim() || null,
    headId: (params.get('head') || '').trim() || null,
    initialFocusCommentId: (params.get('comment') || '').trim() || null,
    diff: null,
    syncScroll: true,
    showDiff: true,
    showComments: true,
    showVisual: false,
    mineOnly: isDemoMode ? false : loadInitialMine(projectId),
    boxMode: false,
    isDrawingBox: false,
    isDraggingComposer: false,
    zoom: 1,
    basePageWidth: 520,
    drawerOpen: true,
    activeTab: 'comments', // 'comments' | 'tex'
    commentFilter: 'all', // 'all' | 'open' | 'resolved_between'
    activeCommentId: null,
    activeReplyId: null,
    changeAnchors: [],
    changeCursor: -1,
    texDiffCacheKey: null,
    texFiles: [],
    selectedTexPath: null,
    texChunks: null,
    texBinary: false,
    texAvailable: false,
    texReason: null,
    pdfJsVersion: null,
    pageRecords: {
      base: new Map(),
      head: new Map(),
    },
    pendingSelection: null,
    composerOpen: false,
    composerIdle: false,
    composerLastAddedId: '',
    composerSpec: null,
    composerPin: loadComposerPinState(),
    composerRefs: [],
    composerVisibility: 'public',
    composerSubmitting: false,
    draftBoxEl: null,
  };

  function t(key, vars) {
    const dict = I18N[state.lang] || I18N.en;
    let str = dict[key] !== undefined ? dict[key] : I18N.en[key] || key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll(`{${k}}`, String(v));
      }
    }
    return str;
  }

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

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const backToProjectLink = $('backToProjectLink');
  const demoBadge = $('demoBadge');
  const demoResetBtn = $('demoResetBtn');
  const demoBanner = $('demoBanner');
  const demoBannerText = $('demoBannerText');
  const projectTitleEl = $('projectTitle');
  const baseLabelTag = $('baseLabelTag');
  const headLabelTag = $('headLabelTag');
  const baseSelect = $('baseSelect');
  const headSelect = $('headSelect');
  const swapBtn = $('swapBtn');
  const labelBtn = $('labelBtn');
  const boxModeBtn = $('boxModeBtn');
  const boxModeBanner = $('boxModeBanner');
  const boxModeBannerText = $('boxModeBannerText');
  const boxModeExitBtn = $('boxModeExitBtn');
  const zoomSelect = $('zoomSelect');
  const zoomHud = $('zoomHud');
  const langBtn = $('langBtn');
  const drawerToggleBtn = $('drawerToggleBtn');
  const summaryPill = $('summaryPill');
  const prevChangeBtn = $('prevChangeBtn');
  const nextChangeBtn = $('nextChangeBtn');
  const pageDotsBar = $('pageDotsBar');
  const syncScrollChk = $('syncScrollChk');
  const syncScrollLbl = $('syncScrollLbl');
  const showDiffChk = $('showDiffChk');
  const showDiffLbl = $('showDiffLbl');
  const showCommentsChk = $('showCommentsChk');
  const showCommentsLbl = $('showCommentsLbl');
  const showVisualChk = $('showVisualChk');
  const showVisualLbl = $('showVisualLbl');
  const mineOnlyChk = $('mineOnlyChk');
  const mineOnlyLbl = $('mineOnlyLbl');
  const texDiffBtn = $('texDiffBtn');
  const panesWrap = $('panesWrap');
  const basePaneBadge = $('basePaneBadge');
  const headPaneBadge = $('headPaneBadge');
  const basePaneMeta = $('basePaneMeta');
  const headPaneMeta = $('headPaneMeta');
  const baseDownloadLink = $('baseDownloadLink');
  const headDownloadLink = $('headDownloadLink');
  const baseScroll = $('baseScroll');
  const headScroll = $('headScroll');
  const basePagesEl = $('basePages');
  const headPagesEl = $('headPages');
  const rightDrawer = $('rightDrawer');
  const tabCommentsBtn = $('tabCommentsBtn');
  const tabTexBtn = $('tabTexBtn');
  const panelComments = $('panelComments');
  const panelTex = $('panelTex');
  const commentFilterBar = $('commentFilterBar');
  const commentsList = $('commentsList');
  const texDiffBody = $('texDiffBody');
  const selectionBar = $('selectionBar');
  const selCommentBtn = $('selCommentBtn');
  const selCopyBtn = $('selCopyBtn');
  const composerPopover = $('composerPopover');
  const composerHeader = $('composerHeader');
  const composerVersionBadge = $('composerVersionBadge');
  const composerPinBtn = $('composerPinBtn');
  const composerCloseBtn = $('composerCloseBtn');
  const composerIdleBanner = $('composerIdleBanner');
  const composerQuotePreview = $('composerQuotePreview');
  const composerCropPreview = $('composerCropPreview');
  const composerTextarea = $('composerTextarea');
  const composerRefStrip = $('composerRefStrip');
  const composerRefInput = $('composerRefInput');
  const composerAddRefBtn = $('composerAddRefBtn');
  const composerVisBtn = $('composerVisBtn');
  const composerHint = $('composerHint');
  const composerCancelBtn = $('composerCancelBtn');
  const composerSubmitBtn = $('composerSubmitBtn');
  const labelModalBackdrop = $('labelModalBackdrop');
  const labelModalTitle = $('labelModalTitle');
  const labelModalClose = $('labelModalClose');
  const labelTargetLbl = $('labelTargetLbl');
  const labelTargetSelect = $('labelTargetSelect');
  const labelInputLbl = $('labelInputLbl');
  const labelInput = $('labelInput');
  const syncOverleafLabelChk = $('syncOverleafLabelChk');
  const syncOverleafLabelLbl = $('syncOverleafLabelLbl');
  const labelCancelBtn = $('labelCancelBtn');
  const labelSaveBtn = $('labelSaveBtn');
  const lightboxBackdrop = $('lightboxBackdrop');
  const lightboxTitle = $('lightboxTitle');
  const lightboxClose = $('lightboxClose');
  const lightboxBody = $('lightboxBody');
  const toastWrap = $('toastWrap');

  let baseObserver = null;
  let headObserver = null;
  let syncingFrom = null;
  let syncUnlockTimer = null;
  let selectionTimer = null;
  let resizeTimer = null;
  let zoomRedrawTimer = null;
  let zoomHudTimer = null;
  let zoomFlashTimer = null;
  let wheelZoomAccum = 0;
  let wheelZoomResetTimer = null;
  let lastTrackpadStepAt = 0;
  let gestureStartZoom = null;
  let composerImeComposing = false;

  // PDF.js module + per-snapshot PDFDocumentProxy cache
  let pdfjsLibPromise = null;
  const pdfDocCache = new Map(); // snapId -> Promise<{ doc, aspectRatio } | null>

  async function getPdfJs() {
    if (!pdfjsLibPromise) {
      pdfjsLibPromise = import('./vendor/pdfjs/pdf.min.mjs')
        .then((mod) => {
          mod.GlobalWorkerOptions.workerSrc = new URL(
            './vendor/pdfjs/pdf.worker.min.mjs',
            window.location.href
          ).href;
          state.pdfJsVersion = mod.version || '4.x';
          return mod;
        })
        .catch((err) => {
          console.warn('[overleaf-diff] PDF.js import failed, using PNG fallback:', err);
          return null;
        });
    }
    return pdfjsLibPromise;
  }

  function deepClone(obj) {
    if (typeof structuredClone === 'function') {
      return structuredClone(obj);
    }
    return JSON.parse(JSON.stringify(obj));
  }

  function resolveSnapshotPdfUrl(snap) {
    if (!snap || !snap.id) return '#';
    if (isDemoMode) {
      return snap.pdf_url || `${DEMO_BASE}/${snap.filename || 'v1.pdf'}`;
    }
    return `${API_BASE}/projects/${projectId}/snapshots/${snap.id}/pdf`;
  }

  async function loadSnapshotPdfDoc(snap, side = 'base') {
    if (!snap || !snap.id) return null;
    const cacheKey = side === 'head' && state.baseId === state.headId ? `${snap.id}:dup` : snap.id;
    if (pdfDocCache.has(cacheKey)) {
      return pdfDocCache.get(cacheKey);
    }
    const loadPromise = (async () => {
      const pdfjsLib = await getPdfJs();
      if (!pdfjsLib) return null;
      const pdfUrl = resolveSnapshotPdfUrl(snap);
      try {
        const loadingTask = pdfjsLib.getDocument({
          url: pdfUrl,
          withCredentials: !isDemoMode,
          cMapUrl: new URL('./vendor/pdfjs/cmaps/', window.location.href).href,
          cMapPacked: true,
          standardFontDataUrl: new URL('./vendor/pdfjs/standard_fonts/', window.location.href).href,
        });
        const doc = await loadingTask.promise;
        let aspectRatio = 0.707;
        try {
          const p1 = await doc.getPage(1);
          const vp1 = p1.getViewport({ scale: 1 });
          if (vp1.width > 0 && vp1.height > 0) {
            aspectRatio = vp1.width / vp1.height;
          }
        } catch (_) {}
        return { doc, aspectRatio };
      } catch (err) {
        console.warn(`[overleaf-diff] Snapshot PDF load failed (${snap.id}), falling back to PNG:`, err);
        return null;
      }
    })();
    pdfDocCache.set(cacheKey, loadPromise);
    return loadPromise;
  }

  function showToast(msg, opts = {}) {
    const duration = opts.duration || 3200;
    const toast = el('div', { className: 'old-toast' }, el('span', { text: msg }));
    let timer = null;
    const dismiss = () => {
      if (timer) clearTimeout(timer);
      if (toast.parentNode) toast.remove();
    };
    if (opts.undoAction) {
      toast.appendChild(
        el('button', {
          type: 'button',
          className: 'old-toast-undo',
          text: t('undoBtn'),
          onClick: async () => {
            dismiss();
            await opts.undoAction();
          },
        })
      );
    }
    toastWrap.appendChild(toast);
    timer = setTimeout(dismiss, duration);
  }

  async function fetchStaticJson(url) {
    const res = await fetch(url, {
      credentials: 'omit',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`Static demo asset error (HTTP ${res.status}): ${url}`);
    }
    return res.json();
  }

  async function apiJson(path, opts = {}) {
    if (isDemoMode) {
      throw new Error('API calls are disabled in Demo Sandbox mode');
    }
    const res = await fetch(`${API_BASE}${path}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json', ...(opts.headers || {}) },
      ...opts,
    });
    if (res.status === 401) {
      const err = new Error(t('authRequired'));
      err.status = 401;
      throw err;
    }
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j.detail) detail = String(j.detail);
      } catch (_) {}
      const err = new Error(detail);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  function formatShortTime(isoStr) {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr.slice(0, 16);
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatSnapshotOption(snap) {
    const parts = [];
    const olLabel = (snap.overleaf_labels && snap.overleaf_labels[0]?.comment) || '';
    if (snap.label && olLabel && snap.label !== olLabel) {
      parts.push(`[${snap.label} / ${olLabel}]`);
    } else if (snap.label) {
      parts.push(`[${snap.label}]`);
    } else if (olLabel) {
      parts.push(`[${olLabel}]`);
    }
    parts.push(formatShortTime(snap.created_at));
    parts.push(t('pagesShort', { n: snap.page_count || 0 }));
    const hv = snap.effective_history_version ?? snap.history_version;
    if (hv !== null && hv !== undefined) {
      parts.push(`v${hv}`);
    }
    const cTotal = snap.comment_counts ? snap.comment_counts.total : 0;
    parts.push(t('commentsShort', { n: cTotal }));
    return parts.join(' · ');
  }

  function getSnapById(id) {
    return state.snapshots.find((s) => s.id === id) || null;
  }

  function isOwnComment(c) {
    if (!c) return false;
    const uid = state.currentUser && state.currentUser.id;
    return Boolean(uid && c.author && c.author.id && String(c.author.id) === String(uid));
  }

  function computeSharedBasePageWidth() {
    const w1 = baseScroll.clientWidth || 640;
    const w2 = headScroll.clientWidth || 640;
    const avail = Math.min(w1, w2) - 36;
    return Math.max(320, Math.min(640, Math.floor(avail)));
  }

  function applyStaticI18n() {
    document.title = `${state.projectName ? `${state.projectName} · ` : ''}${t('pageTitle')}`;
    if (isDemoMode) {
      backToProjectLink.classList.remove('old-hidden');
      backToProjectLink.textContent = 'GitHub ↗';
      backToProjectLink.href = 'https://github.com/Kalopers/overleaf-annotator';
      backToProjectLink.target = '_blank';
      backToProjectLink.rel = 'noopener noreferrer';
      backToProjectLink.title = 'Open GitHub repository';
      if (demoBadge) {
        demoBadge.classList.remove('old-hidden');
        demoBadge.textContent = t('demoBadge');
      }
      if (demoBanner) demoBanner.classList.remove('old-hidden');
      if (demoBannerText) demoBannerText.textContent = t('demoBannerText');
      if (demoResetBtn) {
        demoResetBtn.classList.remove('old-hidden');
        demoResetBtn.textContent = t('demoResetBtn');
        demoResetBtn.title = t('demoResetTitle');
      }
    } else {
      backToProjectLink.classList.remove('old-hidden');
      backToProjectLink.textContent = t('backToOverleaf');
      if (demoBadge) demoBadge.classList.add('old-hidden');
      if (demoBanner) demoBanner.classList.add('old-hidden');
      if (demoResetBtn) demoResetBtn.classList.add('old-hidden');
    }
    projectTitleEl.textContent = state.projectName || t('pageTitle');
    baseLabelTag.textContent = t('baseTag');
    headLabelTag.textContent = t('headTag');
    basePaneBadge.textContent = t('baseTag');
    headPaneBadge.textContent = t('headTag');
    swapBtn.title = t('swapTitle');
    labelBtn.textContent = t('labelBtn');
    boxModeBtn.textContent = t('boxBtn');
    boxModeBtn.title = state.canWrite ? t('boxBtnTitle') : t('readOnlyHint');
    boxModeBannerText.textContent = t('boxBannerText');
    boxModeExitBtn.textContent = t('exitBtn');
    zoomSelect.title = t('zoomTitle');
    drawerToggleBtn.textContent = t('panelBtn');
    langBtn.textContent = t('langSwitchBtn');
    prevChangeBtn.textContent = t('prevChange');
    nextChangeBtn.textContent = t('nextChange');
    syncScrollLbl.textContent = t('syncScroll');
    showDiffLbl.textContent = t('diffHighlights');
    showCommentsLbl.textContent = t('commentsToggle');
    const visCount = state.diff
      ? Object.values(state.diff.visual_diffs_by_page || {}).reduce((acc, arr) => acc + arr.length, 0)
      : 0;
    showVisualLbl.textContent = visCount > 0 ? t('visualHintsCount', { n: visCount }) : t('visualHints');
    mineOnlyLbl.textContent = t('onlyMine');
    texDiffBtn.textContent = t('texDiffBtn');
    tabCommentsBtn.textContent = t('tabComments');
    tabTexBtn.textContent = t('tabTex');
    selCommentBtn.textContent = t('selCommentBtn');
    selCopyBtn.textContent = t('selCopyBtn');
    composerHeader.title = t('dragHeaderTitle');
    composerCloseBtn.title = t('closeEscTitle');
    composerAddRefBtn.title = t('addRefTitle');
    composerTextarea.placeholder = state.composerIdle ? t('composerIdlePlaceholder') : t('composerPlaceholder');
    composerHint.textContent = t('composerHint');
    composerCancelBtn.textContent = t('cancelBtn');
    updateComposerPinUI();
    updateComposerVisUI();
    updateComposerSubmitUI();
    if (state.composerIdle) {
      renderComposerIdleBanner();
    } else if (state.composerSpec) {
      updateComposerBadgeUI(state.composerSpec);
    }
    if (state.composerRefs.length > 0) {
      renderComposerRefStrip();
    }
    labelModalTitle.textContent = t('labelModalTitle');
    labelTargetLbl.textContent = t('labelTarget');
    labelInputLbl.textContent = t('labelInput');
    labelInput.placeholder = t('labelPlaceholder');
    syncOverleafLabelLbl.textContent = t('syncOverleafLabel');
    labelCancelBtn.textContent = t('cancelBtn');
    labelSaveBtn.textContent = t('saveBtn');
    lightboxTitle.textContent = t('previewTitle');
    baseDownloadLink.title = t('pdfLinkTitle');
    headDownloadLink.title = t('pdfLinkTitle');
  }

  function applyLayerToggles() {
    panesWrap.classList.toggle('old-hide-diffs', !state.showDiff);
    panesWrap.classList.toggle('old-hide-comments', !state.showComments);
    panesWrap.classList.toggle('old-hide-visuals', !state.showVisual);
    panesWrap.classList.toggle('old-box-mode', Boolean(state.boxMode && state.canWrite));
    boxModeBtn.classList.toggle('old-btn-box-on', Boolean(state.boxMode && state.canWrite));
    boxModeBtn.setAttribute('aria-pressed', String(Boolean(state.boxMode && state.canWrite)));
    boxModeBanner.classList.toggle('old-hidden', !(state.boxMode && state.canWrite));
  }

  function setBoxMode(enabled) {
    if (enabled && !state.canWrite) return;
    state.boxMode = Boolean(enabled);
    if (state.boxMode) {
      hideSelectionBar();
      try {
        window.getSelection()?.removeAllRanges();
      } catch (_) {}
    }
    applyLayerToggles();
  }

  function updateUrlParams() {
    const u = new URL(window.location.href);
    if (state.baseId) u.searchParams.set('base', state.baseId);
    if (state.headId) u.searchParams.set('head', state.headId);
    window.history.replaceState(null, '', u.toString());
  }

  function renderSnapshotSelectors() {
    const buildOptions = (sel, selectedId) => {
      sel.textContent = '';
      for (const s of state.snapshots) {
        const opt = el('option', { value: s.id, text: formatSnapshotOption(s) });
        if (s.id === selectedId) opt.selected = true;
        sel.appendChild(opt);
      }
    };
    buildOptions(baseSelect, state.baseId);
    buildOptions(headSelect, state.headId);

    const baseSnap = getSnapById(state.baseId);
    const headSnap = getSnapById(state.headId);
    basePaneMeta.textContent = baseSnap ? formatSnapshotOption(baseSnap) : '—';
    headPaneMeta.textContent = headSnap ? formatSnapshotOption(headSnap) : '—';
    baseDownloadLink.href = resolveSnapshotPdfUrl(baseSnap);
    headDownloadLink.href = resolveSnapshotPdfUrl(headSnap);
    labelBtn.disabled = !state.canWrite || state.snapshots.length === 0;
    boxModeBtn.disabled = !state.canWrite || state.snapshots.length === 0;
    if (!state.canWrite) {
      labelBtn.title = t('readOnlyHint');
      boxModeBtn.title = t('readOnlyHint');
    }
  }

  // ---------------------------------------------------------------------------
  // Dual-Pane Synchronized Scrolling
  // ---------------------------------------------------------------------------
  function syncScrollBetween(sourceEl, targetEl, tag) {
    if (!state.syncScroll) return;
    if (syncingFrom && syncingFrom !== tag) return;
    syncingFrom = tag;
    if (syncUnlockTimer) clearTimeout(syncUnlockTimer);

    const srcPages = sourceEl.querySelectorAll('.old-page-wrap[data-page]');
    const dstPages = targetEl.querySelectorAll('.old-page-wrap[data-page]');
    if (!srcPages.length || !dstPages.length) {
      syncingFrom = null;
      return;
    }

    const probeY = sourceEl.scrollTop + 44;
    let activePage = srcPages[0];
    for (const p of srcPages) {
      if (p.offsetTop <= probeY) activePage = p;
      else break;
    }
    const pageNum = parseInt(activePage.dataset.page || '1', 10);
    const ratio = Math.max(0, Math.min(1, (probeY - activePage.offsetTop) / Math.max(1, activePage.offsetHeight)));
    const targetIdx = Math.min(dstPages.length - 1, Math.max(0, pageNum - 1));
    const dstPage = dstPages[targetIdx];
    if (dstPage) {
      targetEl.scrollTop = Math.max(0, dstPage.offsetTop + ratio * dstPage.offsetHeight - 44);
    }

    syncUnlockTimer = setTimeout(() => {
      syncingFrom = null;
    }, 60);
  }

  baseScroll.addEventListener('scroll', () => {
    hideSelectionBar();
    syncScrollBetween(baseScroll, headScroll, 'base');
  }, { passive: true });
  headScroll.addEventListener('scroll', () => {
    hideSelectionBar();
    syncScrollBetween(headScroll, baseScroll, 'head');
  }, { passive: true });

  // ---------------------------------------------------------------------------
  // PDF.js Vector Canvas + Native .textLayer Lazy Rendering (with PNG Fallback)
  // ---------------------------------------------------------------------------
  function applyStageDimensions(rec, cssW, cssH, scaleFactor) {
    rec.stageEl.style.width = `${cssW}px`;
    rec.stageEl.style.height = `${cssH}px`;
    if (rec.canvasEl) {
      rec.canvasEl.style.width = `${cssW}px`;
      rec.canvasEl.style.height = `${cssH}px`;
    }
    if (scaleFactor && Number.isFinite(scaleFactor)) {
      rec.stageEl.style.setProperty('--scale-factor', String(scaleFactor));
    }
    rec.labelEl.style.width = `${cssW}px`;
  }

  function renderPageFallbackPng(rec) {
    if (!rec.stageEl.isConnected) return;
    if (isDemoMode) return;
    rec.mode = 'png';
    rec.stageEl.dataset.renderMode = 'png';
    const cssW = Math.round(state.basePageWidth * state.zoom);
    if (rec.fallbackImgEl && rec.fallbackImgEl.getAttribute('src')) {
      if (rec.fallbackImgEl.naturalWidth > 0) {
        const cssH = Math.round((cssW * rec.fallbackImgEl.naturalHeight) / rec.fallbackImgEl.naturalWidth);
        applyStageDimensions(rec, cssW, cssH, null);
      }
      return;
    }
    const imgUrl = `${API_BASE}/projects/${projectId}/snapshots/${rec.snap.id}/pages/${rec.pageNum}.png?dpi=220`;
    const img = el('img', {
      className: 'old-page-img old-hidden',
      alt: t('pageLabel', { p: rec.pageNum }),
      dataset: { page: String(rec.pageNum) },
      onLoad: () => {
        if (!rec.stageEl.isConnected) return;
        const w = Math.round(state.basePageWidth * state.zoom);
        const h = img.naturalWidth ? Math.round((w * img.naturalHeight) / img.naturalWidth) : Math.round(w / 0.707);
        applyStageDimensions(rec, w, h, null);
        if (rec.placeholderEl) rec.placeholderEl.classList.add('old-hidden');
        img.classList.remove('old-hidden');
        layoutStagePins(rec.commentsLayerEl);
      },
    });
    img.src = imgUrl;
    if (rec.canvasEl && rec.canvasEl.parentNode) {
      rec.canvasEl.remove();
      rec.canvasEl = null;
    }
    rec.fallbackImgEl = img;
    rec.stageEl.insertBefore(img, rec.stageEl.firstChild);
  }

  const IS_SAFARI_ENGINE =
    /^((?!chrome|android).)*safari/i.test(navigator.userAgent || '');

  function computeCrispOutputScale(cssW, cssH) {
    const dpr = Math.max(window.devicePixelRatio || 1, 1);
    const maxArea = IS_SAFARI_ENGINE ? 4096 * 4096 : 6144 * 6144;
    const maxSide = IS_SAFARI_ENGINE ? 4096 : 8192;
    const minTargetPxW = IS_SAFARI_ENGINE ? 1300 : 1650;

    // Pick an exact integer multiple of devicePixelRatio (k * dpr) to eliminate fractional
    // bilinear blur (e.g. 1.5 / 1.25 = 1.2x on Windows 125% displays) while ensuring
    // narrow side-by-side two-column academic pages render at >= ~190 DPI.
    let k = Math.min(3, Math.max(1, Math.ceil(minTargetPxW / Math.max(cssW * dpr, 1))));
    while (k > 1) {
      const s = k * dpr;
      const pw = cssW * s;
      const ph = cssH * s;
      if (pw <= maxSide && ph <= maxSide && pw * ph <= maxArea) {
        return { dpr, outputScale: s };
      }
      k -= 1;
    }

    let s = dpr;
    const maxDim = Math.max(cssW, cssH, 1);
    if (maxDim * s > maxSide) s = maxSide / maxDim;
    if (cssW * s * cssH * s > maxArea) {
      s = Math.min(s, Math.sqrt(maxArea / Math.max(cssW * cssH, 1)));
    }
    return { dpr, outputScale: Math.max(1, s) };
  }

  async function renderPdfPage(rec) {
    if (!rec || !rec.stageEl.isConnected) return;
    const curDpr = Math.max(window.devicePixelRatio || 1, 1);
    if (
      rec.mode === 'pdfjs' &&
      rec.renderedZoom === state.zoom &&
      rec.renderedBaseW === state.basePageWidth &&
      rec.renderedDpr === curDpr
    ) {
      return;
    }

    const myToken = ++rec.renderToken;
    if (rec.renderTask) {
      try {
        rec.renderTask.cancel();
      } catch (_) {}
      rec.renderTask = null;
    }
    if (rec.textLayerInstance) {
      try {
        rec.textLayerInstance.cancel();
      } catch (_) {}
      rec.textLayerInstance = null;
    }

    const pdfjsLib = await getPdfJs();
    const docEntry = await loadSnapshotPdfDoc(rec.snap, rec.side);
    if (myToken !== rec.renderToken || !rec.stageEl.isConnected) return;

    if (!pdfjsLib || !docEntry || !docEntry.doc || rec.pageNum > docEntry.doc.numPages) {
      renderPageFallbackPng(rec);
      return;
    }

    try {
      const page = await docEntry.doc.getPage(rec.pageNum);
      if (myToken !== rec.renderToken || !rec.stageEl.isConnected) return;

      const vp1 = page.getViewport({ scale: 1 });
      rec.baseWidthPt = vp1.width;
      rec.baseHeightPt = vp1.height;

      const targetCssW = Math.round(state.basePageWidth * state.zoom);
      const cssScale = targetCssW / Math.max(vp1.width, 1);
      const viewport = page.getViewport({ scale: cssScale });
      const cssW = Math.max(1, Math.floor(viewport.width));
      const cssH = Math.max(1, Math.floor(viewport.height));

      applyStageDimensions(rec, cssW, cssH, viewport.scale);

      // Integer-DPR supersampled HiDPI canvas rendering (eliminates fractional downsampling blur)
      const { dpr, outputScale } = computeCrispOutputScale(cssW, cssH);

      const nextCanvas = document.createElement('canvas');
      nextCanvas.className = 'old-page-canvas';
      nextCanvas.dataset.page = String(rec.pageNum);
      nextCanvas.dataset.side = rec.side;
      nextCanvas.width = Math.max(1, Math.round(cssW * outputScale));
      nextCanvas.height = Math.max(1, Math.round(cssH * outputScale));
      nextCanvas.style.width = `${cssW}px`;
      nextCanvas.style.height = `${cssH}px`;

      const ctx = nextCanvas.getContext('2d', { alpha: false });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, nextCanvas.width, nextCanvas.height);

      const scaleX = nextCanvas.width / Math.max(viewport.width, 1);
      const scaleY = nextCanvas.height / Math.max(viewport.height, 1);
      const renderTask = page.render({
        canvasContext: ctx,
        viewport,
        transform: scaleX !== 1 || scaleY !== 1 ? [scaleX, 0, 0, scaleY, 0, 0] : null,
      });
      rec.renderTask = renderTask;
      await renderTask.promise;
      rec.renderTask = null;

      if (myToken !== rec.renderToken || !rec.stageEl.isConnected) return;

      // Swap freshly rendered canvas in place (zero blank flash during zoom)
      if (rec.fallbackImgEl && rec.fallbackImgEl.parentNode) {
        rec.fallbackImgEl.remove();
        rec.fallbackImgEl = null;
      }
      if (rec.canvasEl && rec.canvasEl.parentNode) {
        rec.canvasEl.replaceWith(nextCanvas);
      } else {
        rec.stageEl.insertBefore(nextCanvas, rec.stageEl.firstChild);
      }
      rec.canvasEl = nextCanvas;
      if (rec.placeholderEl) rec.placeholderEl.classList.add('old-hidden');

      // Render aligned native PDF.js .textLayer (selectable + Ctrl+F)
      const textContent = await page.getTextContent();
      if (myToken !== rec.renderToken || !rec.stageEl.isConnected) return;

      const nextTextLayer = document.createElement('div');
      nextTextLayer.className = 'textLayer';
      nextTextLayer.dataset.page = String(rec.pageNum);
      nextTextLayer.dataset.side = rec.side;

      const tl = new pdfjsLib.TextLayer({
        textContentSource: textContent,
        container: nextTextLayer,
        viewport,
      });
      rec.textLayerInstance = tl;
      await tl.render();
      rec.textLayerInstance = null;

      if (myToken !== rec.renderToken || !rec.stageEl.isConnected) return;

      if (rec.textLayerEl && rec.textLayerEl.parentNode) {
        rec.textLayerEl.replaceWith(nextTextLayer);
      } else {
        rec.stageEl.insertBefore(nextTextLayer, rec.commentsLayerEl);
      }
      rec.textLayerEl = nextTextLayer;
      markDiffMarginLineNumbers(rec.stageEl, nextTextLayer);

      rec.mode = 'pdfjs';
      rec.renderedZoom = state.zoom;
      rec.renderedBaseW = state.basePageWidth;
      rec.renderedDpr = dpr;
      rec.stageEl.dataset.renderMode = 'pdfjs';

      layoutStagePins(rec.commentsLayerEl);
    } catch (err) {
      if (err && (err.name === 'RenderingCancelledException' || err.name === 'AbortException')) {
        return;
      }
      if (myToken !== rec.renderToken || !rec.stageEl.isConnected) return;
      console.warn(`[overleaf-diff] PDF.js render failed (${rec.side} p.${rec.pageNum}), falling back to PNG:`, err);
      renderPageFallbackPng(rec);
    }
  }

  function isStageNearViewport(stageEl, scrollEl, marginPx = 650) {
    if (!stageEl || !stageEl.isConnected || !scrollEl) return false;
    const sr = scrollEl.getBoundingClientRect();
    const pr = stageEl.getBoundingClientRect();
    return pr.bottom >= sr.top - marginPx && pr.top <= sr.bottom + marginPx;
  }

  function setupLazyObserver(side, rootEl) {
    return new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const pageNum = parseInt(entry.target.dataset.page || '0', 10);
          const rec = state.pageRecords[side].get(pageNum);
          if (rec && !zoomRedrawTimer) {
            renderPdfPage(rec);
          }
        }
      },
      { root: rootEl, rootMargin: '600px 0px' }
    );
  }

  function findNearestZoomIndex(val) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < ZOOM_LEVELS.length; i++) {
      const d = Math.abs(ZOOM_LEVELS[i] - val);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function computePageCssMetrics(rec) {
    const targetCssW = Math.max(1, Math.round(state.basePageWidth * state.zoom));
    if (rec && rec.baseWidthPt && rec.baseHeightPt) {
      const cssScale = targetCssW / Math.max(rec.baseWidthPt, 1);
      const cssW = Math.max(1, Math.floor(rec.baseWidthPt * cssScale));
      const cssH = Math.max(1, Math.floor(rec.baseHeightPt * cssScale));
      return { cssW, cssH, scaleFactor: cssScale };
    }
    const aspect = (rec && rec.aspectRatio) || 0.707;
    return {
      cssW: targetCssW,
      cssH: Math.max(1, Math.floor(targetCssW / aspect)),
      scaleFactor: null,
    };
  }

  function capturePaneScrollAnchor(scrollEl, side, refClientX, refClientY) {
    if (!scrollEl || !state.pageRecords[side] || state.pageRecords[side].size === 0) {
      return null;
    }
    const sr = scrollEl.getBoundingClientRect();
    if (!sr.width || !sr.height) return null;

    const cx = Number.isFinite(refClientX) ? clamp(refClientX, sr.left, sr.right) : sr.left + sr.width / 2;
    const cy = Number.isFinite(refClientY) ? clamp(refClientY, sr.top, sr.bottom) : sr.top + sr.height / 2;
    const offsetInViewportX = cx - sr.left;
    const offsetInViewportY = cy - sr.top;

    let bestRec = null;
    let bestRect = null;
    let bestDist = Infinity;

    for (const rec of state.pageRecords[side].values()) {
      if (!rec.stageEl || !rec.stageEl.isConnected) continue;
      const pr = rec.stageEl.getBoundingClientRect();
      if (!pr.width || !pr.height) continue;
      const dist = cy < pr.top ? pr.top - cy : cy > pr.bottom ? cy - pr.bottom : 0;
      if (dist < bestDist) {
        bestDist = dist;
        bestRec = rec;
        bestRect = pr;
        if (dist === 0) break;
      }
    }

    if (!bestRec || !bestRect) return null;

    let fracY;
    let extraPxY = 0;
    if (cy < bestRect.top) {
      fracY = 0;
      extraPxY = cy - bestRect.top;
    } else if (cy > bestRect.bottom) {
      fracY = 1;
      extraPxY = cy - bestRect.bottom;
    } else {
      fracY = (cy - bestRect.top) / Math.max(1, bestRect.height);
    }

    let fracX;
    let extraPxX = 0;
    if (cx < bestRect.left) {
      fracX = 0;
      extraPxX = cx - bestRect.left;
    } else if (cx > bestRect.right) {
      fracX = 1;
      extraPxX = cx - bestRect.right;
    } else {
      fracX = (cx - bestRect.left) / Math.max(1, bestRect.width);
    }

    return {
      rec: bestRec,
      fracX,
      fracY,
      extraPxX,
      extraPxY,
      offsetInViewportX,
      offsetInViewportY,
    };
  }

  function restorePaneScrollAnchor(scrollEl, anchor) {
    if (!scrollEl || !anchor || !anchor.rec || !anchor.rec.stageEl || !anchor.rec.stageEl.isConnected) {
      return;
    }
    const sr = scrollEl.getBoundingClientRect();
    const pr = anchor.rec.stageEl.getBoundingClientRect();
    if (!pr.width || !pr.height) return;

    const stageContentTop = scrollEl.scrollTop + (pr.top - sr.top);
    const stageContentLeft = scrollEl.scrollLeft + (pr.left - sr.left);

    const targetTop = stageContentTop + anchor.fracY * pr.height + anchor.extraPxY - anchor.offsetInViewportY;
    const targetLeft = stageContentLeft + anchor.fracX * pr.width + anchor.extraPxX - anchor.offsetInViewportX;

    const maxTop = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
    const maxLeft = Math.max(0, scrollEl.scrollWidth - scrollEl.clientWidth);

    scrollEl.scrollTop = clamp(targetTop, 0, maxTop);
    scrollEl.scrollLeft = clamp(targetLeft, 0, maxLeft);
  }

  function captureDualPaneAnchors(anchorPoint) {
    const baseRect = baseScroll.getBoundingClientRect();
    const headRect = headScroll.getBoundingClientRect();

    let baseX = baseRect.left + baseRect.width / 2;
    let baseY = baseRect.top + baseRect.height / 2;
    let headX = headRect.left + headRect.width / 2;
    let headY = headRect.top + headRect.height / 2;

    if (
      anchorPoint &&
      Number.isFinite(anchorPoint.clientX) &&
      Number.isFinite(anchorPoint.clientY)
    ) {
      const { clientX, clientY } = anchorPoint;
      const inBase =
        clientX >= baseRect.left &&
        clientX <= baseRect.right &&
        clientY >= baseRect.top &&
        clientY <= baseRect.bottom;
      const inHead =
        clientX >= headRect.left &&
        clientX <= headRect.right &&
        clientY >= headRect.top &&
        clientY <= headRect.bottom;

      if (inBase && baseRect.width > 0 && baseRect.height > 0) {
        const relX = (clientX - baseRect.left) / baseRect.width;
        const relY = (clientY - baseRect.top) / baseRect.height;
        baseX = clientX;
        baseY = clientY;
        headX = headRect.left + relX * headRect.width;
        headY = headRect.top + relY * headRect.height;
      } else if (inHead && headRect.width > 0 && headRect.height > 0) {
        const relX = (clientX - headRect.left) / headRect.width;
        const relY = (clientY - headRect.top) / headRect.height;
        headX = clientX;
        headY = clientY;
        baseX = baseRect.left + relX * baseRect.width;
        baseY = baseRect.top + relY * baseRect.height;
      }
    }

    return {
      base: capturePaneScrollAnchor(baseScroll, 'base', baseX, baseY),
      head: capturePaneScrollAnchor(headScroll, 'head', headX, headY),
    };
  }

  function restoreDualPaneAnchors(anchors) {
    if (!anchors) return;
    syncingFrom = 'zoom';
    if (syncUnlockTimer) clearTimeout(syncUnlockTimer);
    if (anchors.base) restorePaneScrollAnchor(baseScroll, anchors.base);
    if (anchors.head) restorePaneScrollAnchor(headScroll, anchors.head);
    syncUnlockTimer = setTimeout(() => {
      syncingFrom = null;
    }, 120);
  }

  function showZoomFeedback(zoomVal) {
    const pctText = `${Math.round(zoomVal * 100)}%`;
    if (zoomHud) {
      zoomHud.textContent = pctText;
      zoomHud.classList.add('old-zoom-hud-visible');
      if (zoomHudTimer) clearTimeout(zoomHudTimer);
      zoomHudTimer = setTimeout(() => {
        zoomHudTimer = null;
        zoomHud.classList.remove('old-zoom-hud-visible');
      }, 850);
    }
    if (zoomSelect) {
      zoomSelect.classList.add('old-zoom-flash');
      if (zoomFlashTimer) clearTimeout(zoomFlashTimer);
      zoomFlashTimer = setTimeout(() => {
        zoomFlashTimer = null;
        zoomSelect.classList.remove('old-zoom-flash');
      }, 450);
    }
  }

  function applyInstantStageResize() {
    for (const side of ['base', 'head']) {
      for (const rec of state.pageRecords[side].values()) {
        if (!rec.stageEl || !rec.stageEl.isConnected) continue;
        const { cssW, cssH, scaleFactor } = computePageCssMetrics(rec);
        applyStageDimensions(rec, cssW, cssH, scaleFactor);

        if (rec.mode === 'png') {
          if (rec.fallbackImgEl && rec.fallbackImgEl.naturalWidth > 0) {
            const imgH = Math.round((cssW * rec.fallbackImgEl.naturalHeight) / rec.fallbackImgEl.naturalWidth);
            applyStageDimensions(rec, cssW, imgH, null);
          }
          layoutStagePins(rec.commentsLayerEl);
          continue;
        }

        // Cancel any superseded in-flight render during rapid zooming; keep existing canvas smoothly CSS-scaled
        rec.renderToken += 1;
        if (rec.renderTask) {
          try { rec.renderTask.cancel(); } catch (_) {}
          rec.renderTask = null;
        }
        if (rec.textLayerInstance) {
          try { rec.textLayerInstance.cancel(); } catch (_) {}
          rec.textLayerInstance = null;
        }
        // Mark stale so visible pages redraw crisply after debounce and offscreen pages redraw on scroll
        rec.renderedZoom = null;
        rec.renderedBaseW = null;
        layoutStagePins(rec.commentsLayerEl);
      }
    }
  }

  function flushCrispPdfRedraw() {
    for (const side of ['base', 'head']) {
      const scrollEl = side === 'base' ? baseScroll : headScroll;
      for (const rec of state.pageRecords[side].values()) {
        if (!rec.stageEl || !rec.stageEl.isConnected) continue;
        if (rec.mode === 'png') {
          renderPageFallbackPng(rec);
          layoutStagePins(rec.commentsLayerEl);
          continue;
        }
        if (
          rec.renderedZoom !== state.zoom ||
          rec.renderedBaseW !== state.basePageWidth
        ) {
          if (isStageNearViewport(rec.stageEl, scrollEl, 650)) {
            renderPdfPage(rec);
          } else {
            layoutStagePins(rec.commentsLayerEl);
          }
        }
      }
    }
    clampActiveComposerToViewport();
  }

  function scheduleCrispPdfRedraw(immediate = false) {
    if (zoomRedrawTimer) {
      clearTimeout(zoomRedrawTimer);
      zoomRedrawTimer = null;
    }
    if (immediate) {
      flushCrispPdfRedraw();
      return;
    }
    zoomRedrawTimer = setTimeout(() => {
      zoomRedrawTimer = null;
      flushCrispPdfRedraw();
    }, ZOOM_REDRAW_DEBOUNCE_MS);
  }

  function setZoom(targetZoom, opts = {}) {
    const parsed = Number(targetZoom);
    const nextZoom = Number.isFinite(parsed)
      ? ZOOM_LEVELS[findNearestZoomIndex(parsed)]
      : 1;

    zoomSelect.value = String(nextZoom);
    if (opts.showFeedback !== false) {
      showZoomFeedback(nextZoom);
    }
    if (nextZoom === state.zoom) {
      return false;
    }

    const anchors = captureDualPaneAnchors(opts.anchorPoint || null);
    state.zoom = nextZoom;
    hideSelectionBar();
    applyInstantStageResize();
    restoreDualPaneAnchors(anchors);
    clampActiveComposerToViewport();
    scheduleCrispPdfRedraw(Boolean(opts.immediateRedraw));
    return true;
  }

  function stepZoom(deltaSteps, opts = {}) {
    const curIdx = findNearestZoomIndex(state.zoom);
    const nextIdx = clamp(curIdx + deltaSteps, 0, ZOOM_LEVELS.length - 1);
    return setZoom(ZOOM_LEVELS[nextIdx], opts);
  }

  function rerenderForScaleChange(opts = {}) {
    const anchors = captureDualPaneAnchors(opts.anchorPoint || null);
    hideSelectionBar();
    applyInstantStageResize();
    restoreDualPaneAnchors(anchors);
    clampActiveComposerToViewport();
    scheduleCrispPdfRedraw(opts.immediateRedraw !== false);
  }

  // ---------------------------------------------------------------------------
  // Comment Pin Layer Rendering & Collision Avoidance
  // ---------------------------------------------------------------------------
  function escapeAttrVal(val) {
    const s = String(val ?? '');
    return typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(s) : s.replace(/["\\]/g, '\\$&');
  }

  function getValidTextHighlightRects(c) {
    if (!c || c.target_type !== 'pdf_text' || !Array.isArray(c.highlight_rects)) return [];
    let rects = c.highlight_rects
      .filter(
        (hr) =>
          hr &&
          typeof hr.x === 'number' &&
          Number.isFinite(hr.x) &&
          typeof hr.y === 'number' &&
          Number.isFinite(hr.y) &&
          typeof hr.w === 'number' &&
          Number.isFinite(hr.w) &&
          typeof hr.h === 'number' &&
          Number.isFinite(hr.h) &&
          hr.w > 0 &&
          hr.h > 0
      )
      .map((hr) => ({ x: hr.x, y: hr.y, w: hr.w, h: hr.h }));
    if (rects.length <= 1) return rects;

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

  function setCommentHoverHighlight(commentId, side, hovered) {
    const cid = escapeAttrVal(commentId);
    const s = escapeAttrVal(side);
    const sel = `.old-comment-box[data-comment-id="${cid}"][data-side="${s}"], .old-comment-hl[data-comment-id="${cid}"][data-side="${s}"]`;
    document.querySelectorAll(sel).forEach((node) => {
      node.classList.toggle('old-comment-hover', hovered);
    });
  }

  function layoutStagePins(commentsLayerEl) {
    if (!commentsLayerEl || !commentsLayerEl.isConnected) return;
    const cRect = commentsLayerEl.getBoundingClientRect();
    if (!cRect.width || !cRect.height) return;

    const pins = Array.from(commentsLayerEl.querySelectorAll(':scope > .old-pin'));
    if (!pins.length) return;

    const entries = pins
      .map((pin) => {
        const x = parseFloat(pin.dataset.bx || '0') || 0;
        const y = parseFloat(pin.dataset.by || '0') || 0;
        const w = parseFloat(pin.dataset.bw || '0') || 0;
        const h = parseFloat(pin.dataset.bh || '0') || 0;
        const label = pin.textContent || '';
        const tagW = Math.max(26, pin.offsetWidth || label.length * 7 + 12);
        return {
          pin,
          shortId: pin.dataset.shortId || label,
          leftPx: x * cRect.width,
          topPx: y * cRect.height,
          rightPx: (x + w) * cRect.width,
          bottomPx: (y + h) * cRect.height,
          tagW,
        };
      })
      .sort((a, b) => a.topPx - b.topPx || a.leftPx - b.leftPx || a.shortId.localeCompare(b.shortId));

    const placed = [];
    const tagH = 18;

    function collides(left, top, w) {
      const cx = left + w / 2;
      const cy = top + tagH / 2;
      for (const p of placed) {
        if (Math.hypot(left - p.left, top - p.top) < TAG_COLLISION_DIST_PX) return true;
        if (Math.hypot(cx - p.cx, cy - p.cy) < TAG_COLLISION_DIST_PX) return true;
        if (Math.abs(cx - p.cx) < (w + p.w) / 2 + 2 && Math.abs(cy - p.cy) < tagH + 2) return true;
      }
      return false;
    }

    for (const item of entries) {
      const candidates = [
        { left: item.leftPx - 2, top: Math.max(-16, item.topPx - 19) },
        { left: Math.min(cRect.width - item.tagW + 2, item.rightPx + 2 - item.tagW), top: Math.max(-16, item.topPx - 19) },
        { left: item.leftPx - 2, top: item.bottomPx + 2 },
        { left: Math.min(cRect.width - item.tagW + 2, item.rightPx + 2 - item.tagW), top: item.bottomPx + 2 },
      ];
      let chosen = candidates.find((cand) => !collides(cand.left, cand.top, item.tagW));
      if (!chosen) {
        for (let step = 1; step <= 12; step++) {
          const candLeft = item.leftPx - 2 + step * (item.tagW + 4);
          const candTop = Math.max(-16, item.topPx - 19);
          if (!collides(candLeft, candTop, item.tagW)) {
            chosen = { left: candLeft, top: candTop };
            break;
          }
        }
      }
      if (!chosen) chosen = candidates[0];

      const clampedLeft = clamp(chosen.left, -4, Math.max(0, cRect.width - item.tagW + 4));
      item.pin.style.left = `${Math.round(clampedLeft)}px`;
      item.pin.style.top = `${Math.round(chosen.top)}px`;

      placed.push({
        left: clampedLeft,
        top: chosen.top,
        cx: clampedLeft + item.tagW / 2,
        cy: chosen.top + tagH / 2,
        w: item.tagW,
        h: tagH,
      });
    }
  }

  function getSideCommentsForPage(side, pageNum) {
    if (!state.diff) return [];
    const list = side === 'base' ? state.diff.base_comments || [] : state.diff.head_comments || [];
    return list.filter((c) => {
      if (Number(c.page) !== Number(pageNum)) return false;
      return Boolean(c.bbox || getValidTextHighlightRects(c).length > 0);
    });
  }

  function renderPageCommentsLayer(rec) {
    if (!rec || !rec.commentsLayerEl) return;
    const layer = rec.commentsLayerEl;
    layer.textContent = '';

    const pageComments = getSideCommentsForPage(rec.side, rec.pageNum);
    const getSortArea = (c) => {
      if (c.bbox) return (c.bbox.w || 0) * (c.bbox.h || 0);
      const rects = getValidTextHighlightRects(c);
      return rects.reduce((acc, r) => acc + r.w * r.h, 0);
    };
    const sorted = [...pageComments].sort((a, b) => {
      const areaA = getSortArea(a);
      const areaB = getSortArea(b);
      return areaB - areaA || String(a.short_id || '').localeCompare(String(b.short_id || ''));
    });

    sorted.forEach((c, idx) => {
      const isResolved = c.status === 'resolved';
      const isPrivate = c.visibility === 'private';
      const isActive = state.activeCommentId === c.id;
      const statusCls = `${isResolved ? ' old-comment-resolved' : ''}${isPrivate ? ' old-comment-private' : ''}`;
      const validHlRects = getValidTextHighlightRects(c);
      const hasTextHighlights = validHlRects.length > 0;
      const pinAnchor = hasTextHighlights ? validHlRects[0] : c.bbox;
      if (!pinAnchor) return;

      // 1) Highlight body — strictly pointer-events: none so text underneath stays 100% selectable!
      // For pdf_text with highlight_rects: ONLY draw precise per-segment .old-comment-hl (never an enclosing .old-comment-box!).
      // For pdf_region (or legacy pdf_text missing highlight_rects): draw .old-comment-box.
      if (hasTextHighlights) {
        for (const hr of validHlRects) {
          layer.appendChild(
            el('div', {
              className: `old-comment-hl${statusCls}${isActive ? ' old-comment-active' : ''}`,
              dataset: {
                testid: `old-comment-hl-${rec.side}`,
                commentId: c.id,
                shortId: c.short_id,
                page: String(rec.pageNum),
                side: rec.side,
              },
              style: {
                left: `${(hr.x * 100).toFixed(3)}%`,
                top: `${(hr.y * 100).toFixed(3)}%`,
                width: `${(hr.w * 100).toFixed(3)}%`,
                height: `${(hr.h * 100).toFixed(3)}%`,
              },
            })
          );
        }
      } else if (c.bbox) {
        layer.appendChild(
          el('div', {
            className: `old-comment-box${c.target_type === 'pdf_text' ? ' old-comment-text-box' : ''}${statusCls}${isActive ? ' old-comment-active' : ''}`,
            dataset: {
              testid: `old-comment-box-${rec.side}`,
              commentId: c.id,
              shortId: c.short_id,
              page: String(rec.pageNum),
              side: rec.side,
            },
            style: {
              left: `${(c.bbox.x * 100).toFixed(3)}%`,
              top: `${(c.bbox.y * 100).toFixed(3)}%`,
              width: `${(c.bbox.w * 100).toFixed(3)}%`,
              height: `${(c.bbox.h * 100).toFixed(3)}%`,
            },
          })
        );
      }

      // 2) Clickable Pin badge (.old-pin) — ONLY element with pointer-events: auto above .textLayer!
      // Anchored to highlight_rects[0] for pdf_text (e.g. directly above first selected segment), or c.bbox for pdf_region.
      const tagText = isResolved ? `✓ ${c.short_id}` : c.short_id;
      const pin = el('button', {
        type: 'button',
        className: `old-pin${isResolved ? ' old-pin-resolved' : ''}${isPrivate ? ' old-pin-private' : ''}${isActive ? ' old-pin-active' : ''}`,
        dataset: {
          testid: `old-pin-${rec.side}`,
          commentId: c.id,
          shortId: c.short_id,
          page: String(rec.pageNum),
          side: rec.side,
          bx: String(pinAnchor.x),
          by: String(pinAnchor.y),
          bw: String(pinAnchor.w),
          bh: String(pinAnchor.h),
        },
        title: `[${c.short_id}] ${c.comment}`,
        text: tagText,
        style: {
          left: `${(pinAnchor.x * 100).toFixed(3)}%`,
          top: `calc(${(pinAnchor.y * 100).toFixed(3)}% - 18px)`,
          zIndex: String(12 + idx),
        },
        onMouseEnter: () => setCommentHoverHighlight(c.id, rec.side, true),
        onMouseLeave: () => setCommentHoverHighlight(c.id, rec.side, false),
        onClick: (e) => {
          e.stopPropagation();
          focusComment(c.id, rec.side, rec.pageNum);
        },
      });
      layer.appendChild(pin);
    });

    layoutStagePins(layer);
  }

  function renderSidePages(side, snap, diffRectsByPage, visualDiffsByPage, containerEl, scrollEl) {
    // Cancel any previous render tasks for this side
    for (const prevRec of state.pageRecords[side].values()) {
      prevRec.renderToken += 1;
      if (prevRec.renderTask) {
        try { prevRec.renderTask.cancel(); } catch (_) {}
      }
      if (prevRec.textLayerInstance) {
        try { prevRec.textLayerInstance.cancel(); } catch (_) {}
      }
    }
    state.pageRecords[side].clear();
    containerEl.textContent = '';
    if (!snap) return;

    const obs = setupLazyObserver(side, scrollEl);
    if (side === 'base') {
      if (baseObserver) baseObserver.disconnect();
      baseObserver = obs;
    } else {
      if (headObserver) headObserver.disconnect();
      headObserver = obs;
    }

    const totalPages = Math.max(1, Number(snap.page_count || 0));
    const initCssW = Math.round(state.basePageWidth * state.zoom);
    const initCssH = Math.round(initCssW / 0.707);

    // Kick off PDF document loading immediately in parallel with DOM construction
    const docPromise = loadSnapshotPdfDoc(snap, side);

    for (let p = 1; p <= totalPages; p++) {
      const pKey = String(p);
      const rects = (diffRectsByPage && diffRectsByPage[pKey]) || [];
      const visRects = (visualDiffsByPage && visualDiffsByPage[pKey]) || [];

      const labelBadges = [];
      if (rects.length > 0) {
        labelBadges.push(
          el('span', {
            className: `old-page-changed-tag ${side === 'base' ? 'old-page-changed-base' : 'old-page-changed-head'}`,
            text: side === 'base' ? t('changedTagBase', { n: rects.length }) : t('changedTagHead', { n: rects.length }),
          })
        );
      }
      if (visRects.length > 0) {
        labelBadges.push(
          el('span', {
            className: 'old-page-changed-tag',
            style: { background: '#f5f3ff', color: '#6d28d9' },
            text: t('changedTagVis'),
          })
        );
      }

      const placeholderEl = el('div', { className: 'old-page-placeholder', text: t('pageLabel', { p }) });

      // Layer 1: Diff highlights (z-index: 2, pointer-events: none)
      const diffLayerEl = el('div', {
        className: 'old-diff-layer',
        dataset: { testid: `old-diff-layer-${side}-${p}` },
      });
      for (const r of rects) {
        diffLayerEl.appendChild(
          el('div', {
            className: `old-diff-rect ${side === 'base' ? 'old-diff-del' : 'old-diff-ins'}`,
            dataset: { testid: side === 'base' ? 'old-diff-del' : 'old-diff-ins' },
            style: {
              left: `${(r.x * 100).toFixed(3)}%`,
              top: `${(r.y * 100).toFixed(3)}%`,
              width: `${(r.w * 100).toFixed(3)}%`,
              height: `${(r.h * 100).toFixed(3)}%`,
            },
          })
        );
      }
      for (const vr of visRects) {
        diffLayerEl.appendChild(
          el('div', {
            className: 'old-diff-rect old-diff-visual',
            dataset: { testid: 'old-diff-visual' },
            style: {
              left: `${(vr.x * 100).toFixed(3)}%`,
              top: `${(vr.y * 100).toFixed(3)}%`,
              width: `${(vr.w * 100).toFixed(3)}%`,
              height: `${(vr.h * 100).toFixed(3)}%`,
            },
          })
        );
      }

      // Layer 2: PDF.js .textLayer placeholder (replaced upon page render)
      const textLayerEl = el('div', { className: 'textLayer', dataset: { page: String(p), side } });

      // Layer 3: Comments layer (highlight rects pointer-events: none; ONLY .old-pin pointer-events: auto)
      const commentsLayerEl = el('div', { className: 'old-comments-layer' });

      // Layer 4: Box drawing layer (pointer-events: auto only in Box Mode or Alt-drag)
      const drawLayerEl = el('div', {
        className: 'old-draw-layer',
        dataset: { side, page: String(p) },
      });

      const stageEl = el(
        'div',
        {
          className: 'old-page-stage',
          dataset: { side, page: String(p), snapshotId: snap.id, testid: `old-page-stage-${side}-${p}` },
          style: { width: `${initCssW}px`, height: `${initCssH}px` },
        },
        placeholderEl,
        diffLayerEl,
        textLayerEl,
        commentsLayerEl,
        drawLayerEl
      );

      const frameEl = el('div', { className: 'old-page-frame' }, stageEl);
      const labelEl = el(
        'div',
        { className: 'old-page-label', style: { width: `${initCssW}px` } },
        el('span', { text: t('pageLabel', { p }) }),
        el('span', { style: { display: 'flex', gap: '4px' } }, ...labelBadges)
      );

      const wrapEl = el(
        'div',
        { className: 'old-page-wrap', dataset: { page: String(p), side } },
        labelEl,
        frameEl
      );

      const rec = {
        side,
        snap,
        pageNum: p,
        wrapEl,
        labelEl,
        frameEl,
        stageEl,
        placeholderEl,
        canvasEl: null,
        fallbackImgEl: null,
        diffLayerEl,
        textLayerEl,
        commentsLayerEl,
        drawLayerEl,
        renderedZoom: null,
        renderedBaseW: null,
        renderToken: 0,
        renderTask: null,
        textLayerInstance: null,
        baseWidthPt: null,
        baseHeightPt: null,
        aspectRatio: 0.707,
        mode: 'pending',
      };

      state.pageRecords[side].set(p, rec);
      renderPageCommentsLayer(rec);
      bindBoxDrawToStage(rec);

      containerEl.appendChild(wrapEl);
      obs.observe(stageEl);
    }

    // Once PDF metadata loads, refine unrendered page placeholder aspect ratios
    docPromise.then((docEntry) => {
      if (!docEntry || !docEntry.aspectRatio) return;
      for (const rec of state.pageRecords[side].values()) {
        rec.aspectRatio = docEntry.aspectRatio;
        if (rec.mode === 'pending' && rec.stageEl.isConnected && !rec.baseWidthPt) {
          const { cssW, cssH } = computePageCssMetrics(rec);
          applyStageDimensions(rec, cssW, cssH, null);
          layoutStagePins(rec.commentsLayerEl);
        }
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Text Selection Annotation (pdf_text) — Adaptive Margin Line-Number Safe Extraction
  // ---------------------------------------------------------------------------
  function collectDiffTextEntries(stageEl, textLayerEl) {
    const textLayer = textLayerEl || (stageEl && stageEl.querySelector('.textLayer'));
    if (!textLayer || !stageEl) return null;
    const stageRect = stageEl.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) return null;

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
      const nx0 = (r.left - stageRect.left) / stageRect.width;
      const ny0 = (r.top - stageRect.top) / stageRect.height;
      const nx1 = (r.right - stageRect.left) / stageRect.width;
      const ny1 = (r.bottom - stageRect.top) / stageRect.height;
      const isPureNum = Boolean(trimmed && /^\d{1,4}$/.test(trimmed));
      entries.push({ node, parent, raw, trimmed, r, nx0, ny0, nx1, ny1, isPureNum });
    }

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

    return { textLayer, stageRect, entries, skipIdx };
  }

  function markDiffMarginLineNumbers(stageEl, textLayerEl) {
    const tl = textLayerEl || (stageEl && stageEl.querySelector('.textLayer'));
    if (tl) {
      tl.querySelectorAll('.old-margin-lineno').forEach((elNode) => {
        elNode.classList.remove('old-margin-lineno');
      });
    }
    const info = collectDiffTextEntries(stageEl, textLayerEl);
    if (!info || info.entries.length === 0) return;
    const { textLayer, entries, skipIdx } = info;
    const skipParents = new Set();
    for (const idx of skipIdx) {
      const parent = entries[idx].parent;
      if (
        parent &&
        parent !== textLayer &&
        parent.tagName === 'SPAN' &&
        /^\d{1,4}$/.test((parent.textContent || '').trim())
      ) {
        skipParents.add(parent);
      }
    }
    textLayer.querySelectorAll('.old-margin-lineno').forEach((elNode) => {
      if (!skipParents.has(elNode)) elNode.classList.remove('old-margin-lineno');
    });
    skipParents.forEach((elNode) => {
      elNode.classList.add('old-margin-lineno');
    });
  }

  function extractPdfTextSelection(stageEl, range) {
    const info = collectDiffTextEntries(stageEl);
    if (!info) return null;
    const { stageRect, entries, skipIdx } = info;

    const chars = [];
    const selectedParts = [];
    const highlightRects = [];
    let minL = Infinity;
    let minT = Infinity;
    let maxR = -Infinity;
    let maxB = -Infinity;
    let selStartIdx = -1;
    let selEndIdx = -1;
    let prevRect = null;

    for (let entryIdx = 0; entryIdx < entries.length; entryIdx++) {
      if (skipIdx.has(entryIdx)) continue;
      const { node, parent, raw, r } = entries[entryIdx];
      if (parent && parent.classList && parent.classList.contains('old-margin-lineno')) continue;

      const newLine =
        prevRect &&
        Math.abs(r.top - prevRect.top) > Math.max(4, Math.min(r.height, prevRect.height) * 0.5);
      const horizGap =
        prevRect &&
        !newLine &&
        r.left - prevRect.right > Math.max(1.5, Math.min(r.height, prevRect.height) * 0.12);

      if ((newLine || horizGap) && chars.length > 0 && chars[chars.length - 1] !== ' ') {
        chars.push(' ');
      }

      const nodeStreamStart = chars.length;
      const collapsed = raw.replace(/\s+/g, ' ');
      for (let i = 0; i < collapsed.length; i++) {
        const ch = collapsed[i];
        if (ch === ' ' && (chars.length === 0 || chars[chars.length - 1] === ' ')) continue;
        chars.push(ch);
      }
      const nodeStreamEnd = chars.length;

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
            const approxSelLen = piece.replace(/\s+/g, ' ').length;
            if (selStartIdx < 0) {
              selStartIdx = Math.min(nodeStreamEnd, nodeStreamStart + approxPrefix);
            }
            selEndIdx = Math.min(nodeStreamEnd, nodeStreamStart + approxPrefix + approxSelLen);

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
                  x: clamp((cr.left - stageRect.left) / stageRect.width, 0, 1),
                  y: clamp((cr.top - stageRect.top) / stageRect.height, 0, 1),
                  w: clamp(cr.width / stageRect.width, 0.001, 1),
                  h: clamp(cr.height / stageRect.height, 0.001, 1),
                });
              }
            } catch (_) {}
          }
        }
      }

      prevRect = r;
    }

    const fullText = chars.join('').replace(/\s+/g, ' ').trim();
    let quote = selectedParts.join('').replace(/\s+/g, ' ').trim();

    // Fallback to raw range rects if custom walk yielded nothing
    if (!quote || highlightRects.length === 0) {
      const rawQuote = range.toString().replace(/\s+/g, ' ').trim();
      if (!rawQuote) return null;
      quote = rawQuote;
      const fallbackRects = Array.from(range.getClientRects()).filter((r) => r.width > 1 && r.height > 1);
      if (!fallbackRects.length) return null;
      highlightRects.length = 0;
      minL = Infinity;
      minT = Infinity;
      maxR = -Infinity;
      maxB = -Infinity;
      for (const cr of fallbackRects) {
        minL = Math.min(minL, cr.left);
        minT = Math.min(minT, cr.top);
        maxR = Math.max(maxR, cr.right);
        maxB = Math.max(maxB, cr.bottom);
        highlightRects.push({
          x: clamp((cr.left - stageRect.left) / stageRect.width, 0, 1),
          y: clamp((cr.top - stageRect.top) / stageRect.height, 0, 1),
          w: clamp(cr.width / stageRect.width, 0.001, 1),
          h: clamp(cr.height / stageRect.height, 0.001, 1),
        });
      }
      const idx = fullText.indexOf(quote);
      if (idx >= 0) {
        selStartIdx = idx;
        selEndIdx = idx + quote.length;
      }
    }

    if (!Number.isFinite(minL) || !Number.isFinite(maxR) || maxR <= minL || maxB <= minT) {
      return null;
    }

    const bbox = {
      x: clamp((minL - stageRect.left) / stageRect.width, 0, 1),
      y: clamp((minT - stageRect.top) / stageRect.height, 0, 1),
      w: clamp((maxR - minL) / stageRect.width, 0.002, 1),
      h: clamp((maxB - minT) / stageRect.height, 0.002, 1),
    };

    const contextBefore =
      selStartIdx > 0 ? fullText.slice(Math.max(0, selStartIdx - 80), selStartIdx).trim() : '';
    const contextAfter =
      selEndIdx >= 0 && selEndIdx < fullText.length
        ? fullText.slice(selEndIdx, selEndIdx + 80).trim()
        : '';

    return {
      quote,
      contextBefore,
      contextAfter,
      highlightRects,
      bbox,
      anchorRect: { left: minL, top: minT, right: maxR, bottom: maxB },
    };
  }

  function hideSelectionBar() {
    selectionBar.classList.add('old-hidden');
    state.pendingSelection = null;
  }

  function showSelectionBar(selInfo) {
    state.pendingSelection = selInfo;
    selCommentBtn.classList.toggle('old-hidden', !state.canWrite);
    selectionBar.classList.remove('old-hidden');

    const barW = selectionBar.offsetWidth || 136;
    const barH = selectionBar.offsetHeight || 34;
    const { anchorRect } = selInfo;
    let left = anchorRect.left + (anchorRect.right - anchorRect.left) / 2 - barW / 2;
    let top = anchorRect.top - barH - 8;
    if (top < 8) top = anchorRect.bottom + 8;
    left = clamp(left, 10, Math.max(10, window.innerWidth - barW - 10));
    top = clamp(top, 8, Math.max(8, window.innerHeight - barH - 8));

    selectionBar.style.left = `${Math.round(left)}px`;
    selectionBar.style.top = `${Math.round(top)}px`;
  }

  async function copyTextToClipboard(text) {
    if (!text) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        showToast(t('copiedToast'));
        return;
      }
    } catch (_) {}
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(t('copiedToast'));
    } catch (_) {}
    ta.remove();
  }

  document.addEventListener('mouseup', (e) => {
    if (state.boxMode || state.isDrawingBox || state.isDraggingComposer) return;
    if (e.target instanceof Element && e.target.closest('#selectionBar, #composerPopover, .old-modal-backdrop')) {
      return;
    }
    if (selectionTimer) clearTimeout(selectionTimer);
    selectionTimer = setTimeout(() => {
      selectionTimer = null;
      if (state.boxMode || state.isDrawingBox || state.isDraggingComposer) return;
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || !sel.rangeCount) {
        hideSelectionBar();
        return;
      }
      const range = sel.getRangeAt(0);
      const commonNode =
        range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? range.commonAncestorContainer
          : range.commonAncestorContainer.parentElement;
      if (!commonNode) {
        hideSelectionBar();
        return;
      }
      const textLayer = commonNode.closest('.textLayer');
      if (!textLayer) {
        hideSelectionBar();
        return;
      }
      const stageEl = textLayer.closest('.old-page-stage[data-side][data-page]');
      if (!stageEl) {
        hideSelectionBar();
        return;
      }
      const side = stageEl.dataset.side;
      const pageNum = parseInt(stageEl.dataset.page || '0', 10);
      const snap = side === 'base' ? getSnapById(state.baseId) : getSnapById(state.headId);
      if (!snap || !pageNum) {
        hideSelectionBar();
        return;
      }
      const extracted = extractPdfTextSelection(stageEl, range);
      if (!extracted) {
        hideSelectionBar();
        return;
      }
      const selInfo = {
        side,
        snap,
        page: pageNum,
        ...extracted,
      };
      // If Composer is already open & pinned, update in-place directly on mouseup (1:1 with overlay.js)
      if (state.composerOpen && state.composerPin.pinned && state.canWrite) {
        hideSelectionBar();
        openComposer({
          targetType: 'pdf_text',
          side: selInfo.side,
          snap: selInfo.snap,
          page: selInfo.page,
          bbox: selInfo.bbox,
          highlightRects: selInfo.highlightRects,
          quote: selInfo.quote,
          contextBefore: selInfo.contextBefore,
          contextAfter: selInfo.contextAfter,
          anchorRect: selInfo.anchorRect,
        });
      } else {
        showSelectionBar(selInfo);
      }
    }, 35);
  });

  document.addEventListener('mousedown', (e) => {
    if (e.target instanceof Element && !e.target.closest('#selectionBar')) {
      hideSelectionBar();
    }
  });

  selCopyBtn.addEventListener('mousedown', (e) => e.preventDefault());
  selCopyBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const quote = state.pendingSelection ? state.pendingSelection.quote : '';
    hideSelectionBar();
    copyTextToClipboard(quote);
  });

  selCommentBtn.addEventListener('mousedown', (e) => e.preventDefault());
  selCommentBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const selInfo = state.pendingSelection;
    hideSelectionBar();
    if (!selInfo || !state.canWrite) return;
    openComposer({
      targetType: 'pdf_text',
      side: selInfo.side,
      snap: selInfo.snap,
      page: selInfo.page,
      bbox: selInfo.bbox,
      highlightRects: selInfo.highlightRects,
      quote: selInfo.quote,
      contextBefore: selInfo.contextBefore,
      contextAfter: selInfo.contextAfter,
      anchorRect: selInfo.anchorRect,
    });
  });

  // ---------------------------------------------------------------------------
  // Region Box Annotation (pdf_region) — Canvas Crop + Context + Nearby Text
  // ---------------------------------------------------------------------------
  function clearDraftBox() {
    if (state.draftBoxEl && state.draftBoxEl.parentNode) {
      state.draftBoxEl.remove();
    }
    state.draftBoxEl = null;
  }

  function captureRegionDataUrls(sourceEl, bbox) {
    const isCanvas = sourceEl instanceof HTMLCanvasElement;
    const natW = isCanvas ? sourceEl.width : sourceEl.naturalWidth;
    const natH = isCanvas ? sourceEl.height : sourceEl.naturalHeight;
    if (!natW || !natH) {
      throw new Error('Page canvas is not rendered yet');
    }

    // 1) Crisp lossless PNG crop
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
    const cropDataUrl = cropCanvas.toDataURL('image/png');

    // 2) Full-page context image with red highlight rectangle (JPEG q=0.88, max width 1400px)
    const maxCtxW = 1400;
    const scale = natW > maxCtxW ? maxCtxW / natW : 1;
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

    const contextDataUrl = ctxCanvas.toDataURL('image/jpeg', 0.88);
    return { cropDataUrl, contextDataUrl };
  }

  function extractNearbyTextFromStage(stageEl, bbox) {
    const textLayer = stageEl.querySelector('.textLayer');
    if (!textLayer) return '';
    const stageRect = stageEl.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) return '';

    const pad = 0.04;
    const x1 = stageRect.left + (bbox.x - pad) * stageRect.width;
    const y1 = stageRect.top + (bbox.y - pad) * stageRect.height;
    const x2 = stageRect.left + (bbox.x + bbox.w + pad) * stageRect.width;
    const y2 = stageRect.top + (bbox.y + bbox.h + pad) * stageRect.height;

    const spans = textLayer.querySelectorAll('span');
    const collected = [];
    for (const sp of spans) {
      const txt = (sp.textContent || '').trim();
      if (!txt) continue;
      const r = sp.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      // Skip ACL extreme left/right margin line numbers
      if (/^\d{1,4}$/.test(txt)) {
        const nx0 = (r.left - stageRect.left) / stageRect.width;
        const nx1 = (r.right - stageRect.left) / stageRect.width;
        if (nx1 < 0.095 || nx0 > 0.905) continue;
      }
      if (r.right >= x1 && r.left <= x2 && r.bottom >= y1 && r.top <= y2) {
        collected.push(txt);
      }
      if (collected.length >= 60) break;
    }
    return collected.join(' ').slice(0, 600);
  }

  function isTextLayerSpanHit(spanEl, clientX, clientY) {
    if (!spanEl || !spanEl.matches || !spanEl.matches('.textLayer span:not(.markedContent)')) {
      return false;
    }
    if (spanEl.getAttribute('role') === 'img') return false;
    if ((spanEl.textContent || '').trim().length === 0) return false;
    const r = spanEl.getBoundingClientRect();
    return (
      r.width > 0 &&
      r.height > 0 &&
      clientX >= r.left - 2 &&
      clientX <= r.right + 2 &&
      clientY >= r.top - 2 &&
      clientY <= r.bottom + 2
    );
  }

  function isPointOnPdfText(clientX, clientY, target, stageEl) {
    // 1) Direct hit on a non-empty .textLayer text span
    if (target && target instanceof Element) {
      const directSpan = target.closest('.textLayer span:not(.markedContent)');
      if (isTextLayerSpanHit(directSpan, clientX, clientY)) {
        return true;
      }
    }

    // 2) Check elementsFromPoint in case a transparent wrapper sat above span
    if (typeof document.elementsFromPoint === 'function') {
      const hits = document.elementsFromPoint(clientX, clientY);
      for (const h of hits) {
        if (isTextLayerSpanHit(h, clientX, clientY)) {
          return true;
        }
      }
    }

    // 3) Inspect nearby spans inside this page stage's .textLayer within 2px tolerance
    const textLayer = stageEl && stageEl.querySelector('.textLayer');
    if (textLayer) {
      const spans = textLayer.querySelectorAll('span:not(.markedContent)');
      for (const sp of spans) {
        if (isTextLayerSpanHit(sp, clientX, clientY)) {
          return true;
        }
      }
    }
    return false;
  }

  function startBoxDrawOnRec(rec, startPt, curPt = startPt) {
    if (!state.canWrite) return;
    // Keep Composer intact if already open & pinned (zero jump & preserves draft!)
    if (!(state.composerOpen && state.composerPin.pinned)) {
      closeComposer();
    }
    if (selectionTimer) {
      clearTimeout(selectionTimer);
      selectionTimer = null;
    }
    hideSelectionBar();
    clearDraftBox();
    try {
      window.getSelection()?.removeAllRanges();
    } catch (_) {}

    const stageRect = rec.stageEl.getBoundingClientRect();
    if (!stageRect.width || !stageRect.height) return;

    state.isDrawingBox = true;
    panesWrap.classList.add('old-drawing-now');

    const startX = clamp((startPt.clientX - stageRect.left) / stageRect.width, 0, 1);
    const startY = clamp((startPt.clientY - stageRect.top) / stageRect.height, 0, 1);

    const draftEl = el('div', { className: 'old-draft-box', dataset: { testid: 'old-draft-box' } });
    rec.drawLayerEl.appendChild(draftEl);
    state.draftBoxEl = draftEl;

    const computeBbox = (clientX, clientY) => {
      const curX = clamp((clientX - stageRect.left) / stageRect.width, 0, 1);
      const curY = clamp((clientY - stageRect.top) / stageRect.height, 0, 1);
      return {
        x: Math.min(startX, curX),
        y: Math.min(startY, curY),
        w: Math.max(0.002, Math.abs(curX - startX)),
        h: Math.max(0.002, Math.abs(curY - startY)),
      };
    };

    const paintDraft = (b) => {
      draftEl.style.left = `${(b.x * 100).toFixed(3)}%`;
      draftEl.style.top = `${(b.y * 100).toFixed(3)}%`;
      draftEl.style.width = `${(b.w * 100).toFixed(3)}%`;
      draftEl.style.height = `${(b.h * 100).toFixed(3)}%`;
    };

    let bbox = computeBbox(curPt.clientX, curPt.clientY);
    paintDraft(bbox);

    const onMove = (ev) => {
      ev.preventDefault();
      bbox = computeBbox(ev.clientX, ev.clientY);
      paintDraft(bbox);
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      try {
        window.getSelection()?.removeAllRanges();
      } catch (_) {}
      hideSelectionBar();
      state.isDrawingBox = false;
      panesWrap.classList.remove('old-drawing-now');

      const pxW = bbox.w * stageRect.width;
      const pxH = bbox.h * stageRect.height;
      if (pxW < 8 || pxH < 8) {
        clearDraftBox();
        return;
      }

      const sourceEl = rec.canvasEl || (rec.fallbackImgEl && rec.fallbackImgEl.complete ? rec.fallbackImgEl : null);
      if (!sourceEl) {
        clearDraftBox();
        showToast(t('canvasNotReadyToast'));
        return;
      }

      try {
        const { cropDataUrl, contextDataUrl } = captureRegionDataUrls(sourceEl, bbox);
        const nearbyText = extractNearbyTextFromStage(rec.stageEl, bbox);
        const boxRect = draftEl.getBoundingClientRect();
        openComposer({
          targetType: 'pdf_region',
          side: rec.side,
          snap: rec.snap,
          page: rec.pageNum,
          bbox,
          nearbyText,
          cropDataUrl,
          contextDataUrl,
          anchorRect: boxRect,
        });
      } catch (err) {
        clearDraftBox();
        showToast(t('actionFailed', { msg: err.message }));
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }

  function bindBoxDrawToStage(rec) {
    rec.stageEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !state.canWrite) return;
      if (state.isDrawingBox || state.isDraggingComposer) return;
      const targetEl = e.target instanceof Element ? e.target : null;

      // 1) Forced box mode (B toggle) or Alt+drag: draw anywhere (including over text)
      if (state.boxMode || e.altKey) {
        if (!state.boxMode && targetEl && targetEl.closest('.old-pin')) return;
        e.preventDefault();
        e.stopPropagation();
        startBoxDrawOnRec(rec, e, e);
        return;
      }

      // 2) Normal mode: Smart Non-Text Drag-to-Box (1:1 with overlay.js)
      if (e.ctrlKey || e.metaKey) return;
      if (
        targetEl &&
        targetEl.closest(
          '.old-pin, button, a, input, textarea, select, #selectionBar, #composerPopover, .old-modal-backdrop'
        )
      ) {
        return;
      }
      // Clicking on PDF text keeps 100% native .textLayer selection, copy & pdf_text annotation
      if (isPointOnPdfText(e.clientX, e.clientY, targetEl, rec.stageEl)) return;

      const downX = e.clientX;
      const downY = e.clientY;
      let promoted = false;

      const cleanupPending = () => {
        window.removeEventListener('mousemove', onPendingMove);
        window.removeEventListener('mouseup', onPendingUp);
        window.removeEventListener('blur', cleanupPending);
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
        hideSelectionBar();

        startBoxDrawOnRec(
          rec,
          { clientX: downX, clientY: downY },
          { clientX: ev.clientX, clientY: ev.clientY }
        );
      };

      const onPendingUp = () => {
        cleanupPending();
      };

      window.addEventListener('mousemove', onPendingMove);
      window.addEventListener('mouseup', onPendingUp);
      window.addEventListener('blur', cleanupPending);
    });
  }

  // ---------------------------------------------------------------------------
  // Floating Comment Composer Popover (Drag, Pin, Continuous Idle, Ref Images)
  // ---------------------------------------------------------------------------
  function canvasToBlob(canvas, mime = 'image/png', quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error(`Failed to encode ${mime}`));
        },
        mime,
        quality
      );
    });
  }

  function dataUrlToBlob(dataUrl) {
    const parts = String(dataUrl || '').split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/data:([^;]+);base64/i);
    const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
    const bin = atob(parts[1]);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  async function compressRefImage(blob) {
    // Resize pasted/uploaded reference screenshots to longest side <= 1600px and encode JPEG q=0.88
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

  function clampComposerPosition(popoverEl, rawLeft, rawTop) {
    const pw = popoverEl.offsetWidth || 416;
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
    if (!state.composerOpen || composerPopover.classList.contains('old-hidden')) return;
    const curLeft = parseFloat(composerPopover.style.left);
    const curTop = parseFloat(composerPopover.style.top);
    const rect = composerPopover.getBoundingClientRect();
    const baseLeft = Number.isFinite(curLeft) ? curLeft : rect.left;
    const baseTop = Number.isFinite(curTop) ? curTop : rect.top;
    const targetLeft =
      state.composerPin.pinned && typeof state.composerPin.left === 'number'
        ? state.composerPin.left
        : baseLeft;
    const targetTop =
      state.composerPin.pinned && typeof state.composerPin.top === 'number'
        ? state.composerPin.top
        : baseTop;
    applyComposerPosition(composerPopover, targetLeft, targetTop);
  }

  function positionComposerPopover(anchorRect) {
    if (
      state.composerPin.pinned &&
      typeof state.composerPin.left === 'number' &&
      typeof state.composerPin.top === 'number'
    ) {
      applyComposerPosition(composerPopover, state.composerPin.left, state.composerPin.top);
      return;
    }

    const pw = composerPopover.offsetWidth || 416;
    const ph = composerPopover.offsetHeight || 280;
    const ar = anchorRect || { left: 200, top: 180, right: 320, bottom: 220 };
    let left = ar.right + COMPOSER_SAFE_MARGIN;
    if (left + pw > window.innerWidth - COMPOSER_SAFE_MARGIN) {
      left = ar.left - pw - COMPOSER_SAFE_MARGIN;
    }
    if (left < COMPOSER_SAFE_MARGIN) {
      left = ar.left;
    }
    let top = ar.top;
    if (top + ph > window.innerHeight - COMPOSER_SAFE_MARGIN) {
      top = window.innerHeight - ph - COMPOSER_SAFE_MARGIN;
    }
    applyComposerPosition(composerPopover, left, top);
  }

  function formatVersionBadgeText(side, snap, page) {
    const hv = snap ? (snap.effective_history_version ?? snap.history_version) : null;
    const verPart =
      hv !== null && hv !== undefined
        ? `v${hv}`
        : (snap && (snap.label || snap.id.slice(0, 10))) || '?';
    if (side === 'base') {
      return `BASE · ${verPart} · P.${page}${t('baseOlderSuffix')}`;
    }
    return `HEAD · ${verPart} · P.${page}`;
  }

  function updateComposerBadgeUI(spec) {
    if (!spec) {
      composerVersionBadge.textContent = t('composerPinnedTitle');
      composerVersionBadge.className = 'old-ver-badge old-ver-badge-pinned';
      return;
    }
    composerVersionBadge.textContent = formatVersionBadgeText(spec.side, spec.snap, spec.page);
    composerVersionBadge.className = `old-ver-badge ${spec.side === 'base' ? 'old-ver-badge-base' : 'old-ver-badge-head'}`;
  }

  function updateComposerPinUI() {
    const pinned = Boolean(state.composerPin.pinned);
    composerPinBtn.classList.toggle('old-pinned', pinned);
    composerPinBtn.setAttribute('aria-pressed', String(pinned));
    composerPinBtn.title = pinned ? t('pinTitleOn') : t('pinTitleOff');
  }

  function updateComposerVisUI() {
    const isPriv = state.composerVisibility === 'private';
    composerVisBtn.textContent = isPriv ? `🔒 ${t('visPrivate')}` : `🌐 ${t('visPublic')}`;
    composerVisBtn.classList.toggle('old-vis-private', isPriv);
    composerVisBtn.title = t('visToggleTitle');
  }

  function updateComposerSubmitUI() {
    composerSubmitBtn.disabled = Boolean(state.composerSubmitting);
    composerSubmitBtn.classList.toggle('old-btn-idle', Boolean(state.composerIdle && !state.composerSubmitting));
    composerSubmitBtn.textContent = state.composerSubmitting ? t('savingBtn') : t('addCommentBtn');
  }

  function renderComposerIdleBanner() {
    composerVersionBadge.textContent = t('composerPinnedTitle');
    composerVersionBadge.className = 'old-ver-badge old-ver-badge-pinned';
    composerIdleBanner.textContent = '';
    composerIdleBanner.appendChild(
      el('strong', { text: t('addedPrefix', { id: state.composerLastAddedId || t('commentWord') }) })
    );
    composerIdleBanner.appendChild(document.createTextNode(t('idleSuffix')));
    composerIdleBanner.classList.remove('old-hidden');
  }

  function clearComposerRefs() {
    for (const item of state.composerRefs) {
      if (item && item.previewUrl) {
        try { URL.revokeObjectURL(item.previewUrl); } catch (_) {}
      }
    }
    state.composerRefs = [];
    composerRefStrip.textContent = '';
    composerRefStrip.classList.add('old-hidden');
  }

  function renderComposerRefStrip() {
    composerRefStrip.textContent = '';
    if (!state.composerRefs.length) {
      composerRefStrip.classList.add('old-hidden');
      clampActiveComposerToViewport();
      return;
    }
    composerRefStrip.classList.remove('old-hidden');
    for (const item of state.composerRefs) {
      const thumb = el(
        'div',
        { className: 'old-ref-thumb', dataset: { testid: 'old-composer-ref-thumb' } },
        el('img', { src: item.previewUrl, alt: 'reference' }),
        el('button', {
          type: 'button',
          className: 'old-ref-remove',
          dataset: { testid: 'old-composer-ref-remove' },
          title: t('removeRefTitle'),
          text: '×',
          onClick: (e) => {
            e.stopPropagation();
            const idx = state.composerRefs.indexOf(item);
            if (idx >= 0) {
              state.composerRefs.splice(idx, 1);
              if (item.previewUrl) {
                try { URL.revokeObjectURL(item.previewUrl); } catch (_) {}
              }
              renderComposerRefStrip();
            }
          },
        })
      );
      composerRefStrip.appendChild(thumb);
    }
    clampActiveComposerToViewport();
  }

  function addComposerRefBlobs(blobs) {
    let overflowed = false;
    let added = false;
    for (const rawBlob of blobs) {
      if (!rawBlob || !rawBlob.type || !rawBlob.type.startsWith('image/')) continue;
      if (state.composerRefs.length >= MAX_REF_IMAGES) {
        overflowed = true;
        break;
      }
      const previewUrl = URL.createObjectURL(rawBlob);
      const readyPromise = compressRefImage(rawBlob);
      state.composerRefs.push({ previewUrl, readyPromise });
      added = true;
    }
    if (overflowed) {
      showToast(t('maxRefsToast'));
    }
    if (added) {
      renderComposerRefStrip();
    }
  }

  function closeComposer() {
    composerPopover.classList.add('old-hidden');
    state.composerOpen = false;
    state.composerIdle = false;
    state.composerLastAddedId = '';
    state.composerSpec = null;
    state.composerSubmitting = false;
    composerTextarea.value = '';
    composerTextarea.placeholder = t('composerPlaceholder');
    composerIdleBanner.textContent = '';
    composerIdleBanner.classList.add('old-hidden');
    composerQuotePreview.textContent = '';
    composerQuotePreview.classList.add('old-hidden');
    composerCropPreview.textContent = '';
    composerCropPreview.classList.add('old-hidden');
    clearComposerRefs();
    updateComposerSubmitUI();
    clearDraftBox();
  }

  function applyComposerSpecInPlace(spec, isInitial = false) {
    // Switching to text selection clears any stale region box drawn on canvas
    if (spec.targetType === 'pdf_text') {
      clearDraftBox();
    }
    state.composerSpec = spec;
    state.composerIdle = false;
    state.composerSubmitting = false;

    updateComposerBadgeUI(spec);
    updateComposerPinUI();
    updateComposerVisUI();
    updateComposerSubmitUI();

    composerIdleBanner.textContent = '';
    composerIdleBanner.classList.add('old-hidden');

    if (spec.targetType === 'pdf_text' && spec.quote) {
      composerQuotePreview.textContent = spec.quote;
      composerQuotePreview.classList.remove('old-hidden');
      composerCropPreview.textContent = '';
      composerCropPreview.classList.add('old-hidden');
    } else if (spec.targetType === 'pdf_region' && spec.cropDataUrl) {
      composerQuotePreview.textContent = '';
      composerQuotePreview.classList.add('old-hidden');
      composerCropPreview.textContent = '';
      composerCropPreview.appendChild(
        el('img', {
          src: spec.cropDataUrl,
          alt: 'crop preview',
          onLoad: () => clampActiveComposerToViewport(),
        })
      );
      composerCropPreview.classList.remove('old-hidden');
    } else {
      composerQuotePreview.classList.add('old-hidden');
      composerCropPreview.classList.add('old-hidden');
    }

    composerTextarea.placeholder = t('composerPlaceholder');

    if (!isInitial) {
      clampActiveComposerToViewport();
      setTimeout(() => {
        try {
          composerTextarea.focus({ preventScroll: true });
        } catch (_) {
          composerTextarea.focus();
        }
      }, 15);
    }
  }

  function enterComposerIdleState(shortId) {
    clearDraftBox();
    state.composerSpec = null;
    state.composerIdle = true;
    state.composerSubmitting = false;
    state.composerLastAddedId = shortId || t('commentWord');
    state.composerVisibility = 'public';

    composerTextarea.value = '';
    composerTextarea.placeholder = t('composerIdlePlaceholder');
    composerQuotePreview.textContent = '';
    composerQuotePreview.classList.add('old-hidden');
    composerCropPreview.textContent = '';
    composerCropPreview.classList.add('old-hidden');
    clearComposerRefs();

    renderComposerIdleBanner();
    updateComposerPinUI();
    updateComposerVisUI();
    updateComposerSubmitUI();
    clampActiveComposerToViewport();

    setTimeout(() => {
      try {
        composerTextarea.focus({ preventScroll: true });
      } catch (_) {
        composerTextarea.focus();
      }
    }, 15);
  }

  function openComposer(spec) {
    if (!state.canWrite) return;
    hideSelectionBar();

    // Seamless in-place update when Composer is already open & pinned (zero jump, preserves draft & refs!)
    if (state.composerOpen && state.composerPin.pinned && !composerPopover.classList.contains('old-hidden')) {
      applyComposerSpecInPlace(spec, false);
      return;
    }

    state.composerOpen = true;
    state.composerVisibility = 'public';
    composerTextarea.value = '';
    clearComposerRefs();

    applyComposerSpecInPlace(spec, true);
    composerPopover.classList.remove('old-hidden');
    positionComposerPopover(spec.anchorRect);

    setTimeout(() => {
      try {
        composerTextarea.focus({ preventScroll: true });
      } catch (_) {
        composerTextarea.focus();
      }
    }, 20);
  }

  async function submitComposer() {
    if (state.composerSubmitting) return;
    if (state.composerIdle || !state.composerSpec) {
      showToast(t('needSelectionToast'));
      composerTextarea.focus();
      return;
    }
    const text = composerTextarea.value.trim();
    if (!text) {
      composerTextarea.focus();
      return;
    }

    const spec = state.composerSpec;
    const snap = spec.snap;
    const pageKey = String(spec.page);
    const exactPageHash =
      (snap && snap.page_hashes && snap.page_hashes[pageKey]) ||
      (snap && snap.content_hash) ||
      null;
    const snapPdfUrl = snap ? `${API_BASE}/projects/${projectId}/snapshots/${snap.id}/pdf` : null;
    const snapshotRefs = [...state.composerRefs];
    const stayPinnedOpen = Boolean(state.composerPin.pinned);

    const payload = {
      target_type: spec.targetType,
      comment: text,
      project_name: state.projectName || null,
      page: spec.page,
      snapshot_id: snap ? snap.id : null,
      pdf_url: snapPdfUrl,
      build_fingerprint: exactPageHash,
      bbox: spec.bbox || null,
      highlight_rects: spec.highlightRects || null,
      quote: spec.quote || null,
      context_before: spec.contextBefore || null,
      context_after: spec.contextAfter || null,
      nearby_text: spec.nearbyText || null,
      visibility: state.composerVisibility,
    };

    state.composerSubmitting = true;
    updateComposerSubmitUI();

    try {
      const compressedRefs = await Promise.all(snapshotRefs.map((r) => r.readyPromise));

      let created = null;
      if (isDemoMode) {
        const seqNum = state.demoNextSeq++;
        const shortId = `c${String(seqNum).padStart(2, '0')}`;
        const nowIso = new Date().toISOString();
        const refImages = [];
        compressedRefs.forEach((cr, idx) => {
          if (cr && cr.blob) {
            const url = URL.createObjectURL(cr.blob);
            state.demoObjectUrls.push(url);
            refImages.push({
              filename: `${shortId}_ref_${idx + 1}.${cr.ext || 'jpg'}`,
              url,
              width: 0,
              height: 0,
            });
          }
        });
        created = {
          id: `demo_${shortId}_${Date.now()}`,
          short_id: shortId,
          project_id: state.projectId,
          target_type: spec.targetType,
          page: spec.page,
          build_fingerprint: exactPageHash,
          file_path: null,
          start_line: null,
          end_line: null,
          bbox: spec.bbox ? { ...spec.bbox } : null,
          highlight_rects: spec.highlightRects ? spec.highlightRects.map((r) => ({ ...r })) : null,
          quote: spec.quote || null,
          context_before: spec.contextBefore || null,
          context_after: spec.contextAfter || null,
          nearby_text: spec.nearbyText || null,
          synctex_file: null,
          synctex_line: null,
          crop_asset: spec.cropDataUrl ? `${shortId}_crop.png` : null,
          crop_url: spec.cropDataUrl || null,
          context_asset: spec.contextDataUrl ? `${shortId}_context.jpg` : null,
          context_url: spec.contextDataUrl || null,
          ref_images: refImages,
          comment: text,
          status: 'open',
          resolution_note: null,
          visibility: state.composerVisibility,
          author: state.currentUser ? { ...state.currentUser } : { id: 'demo-author', name: 'Demo Author', email: '' },
          created_at: nowIso,
          updated_at: nowIso,
          resolved_at: null,
          resolved_by: null,
          replies: [],
        };
        state.demoComments.push(created);
      } else {
        const fd = new FormData();
        fd.append('payload', JSON.stringify(payload));
        if (spec.cropDataUrl) {
          const cropBlob = dataUrlToBlob(spec.cropDataUrl);
          if (cropBlob) fd.append('crop_image', cropBlob, 'crop.png');
        }
        if (spec.contextDataUrl) {
          const ctxBlob = dataUrlToBlob(spec.contextDataUrl);
          if (ctxBlob) fd.append('context_image', ctxBlob, 'context.jpg');
        }
        compressedRefs.forEach((cr, idx) => {
          if (cr && cr.blob) {
            fd.append('ref_images', cr.blob, `ref_${idx + 1}.${cr.ext || 'jpg'}`);
          }
        });

        const res = await apiJson(`/projects/${projectId}/comments`, {
          method: 'POST',
          body: fd,
        });
        created = res && res.comment;
      }

      if (created) {
        applyLocalCommentCreated(created, spec.side);
        showToast(t('addedToast', { id: created.short_id }));
        if (stayPinnedOpen) {
          enterComposerIdleState(created.short_id);
          focusComment(created.id, spec.side, created.page, { scrollPanes: false });
        } else {
          closeComposer();
          focusComment(created.id, spec.side, created.page);
        }
      } else {
        if (stayPinnedOpen) {
          enterComposerIdleState(t('commentWord'));
        } else {
          closeComposer();
        }
      }
    } catch (err) {
      state.composerSubmitting = false;
      updateComposerSubmitUI();
      showToast(t('actionFailed', { msg: err.message }));
    }
  }

  composerPinBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (state.composerPin.pinned) {
      state.composerPin = { pinned: false, left: null, top: null };
      saveComposerPinState(state.composerPin);
      updateComposerPinUI();
      showToast(t('unpinnedToast'));
      if (state.composerIdle) {
        closeComposer();
      }
    } else {
      const rect = composerPopover.getBoundingClientRect();
      const pos = clampComposerPosition(composerPopover, rect.left, rect.top);
      state.composerPin = { pinned: true, left: pos.left, top: pos.top };
      saveComposerPinState(state.composerPin);
      updateComposerPinUI();
      showToast(t('pinnedToast'));
    }
  });

  composerHeader.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    if (e.target instanceof Element && e.target.closest('button, a, input, select')) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    const origRect = composerPopover.getBoundingClientRect();
    let lastPos = { left: origRect.left, top: origRect.top };

    composerPopover.classList.add('old-dragging');
    composerHeader.classList.add('old-dragging');
    state.isDraggingComposer = true;

    const onMove = (ev) => {
      ev.preventDefault();
      lastPos = applyComposerPosition(
        composerPopover,
        origRect.left + (ev.clientX - startX),
        origRect.top + (ev.clientY - startY)
      );
    };

    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      state.isDraggingComposer = false;
      composerPopover.classList.remove('old-dragging');
      composerHeader.classList.remove('old-dragging');
      if (state.composerPin.pinned) {
        state.composerPin = { pinned: true, left: lastPos.left, top: lastPos.top };
        saveComposerPinState(state.composerPin);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  });

  composerAddRefBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    composerRefInput.click();
  });

  composerRefInput.addEventListener('change', (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length) addComposerRefBlobs(files);
    composerRefInput.value = '';
  });

  composerPopover.addEventListener('paste', (e) => {
    const cd = e.clipboardData;
    if (!cd) return;
    const blobs = [];
    if (cd.items && cd.items.length) {
      for (const item of cd.items) {
        if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) blobs.push(blob);
        }
      }
    }
    if (!blobs.length && cd.files && cd.files.length) {
      for (const file of cd.files) {
        if (file && file.type && file.type.startsWith('image/')) {
          blobs.push(file);
        }
      }
    }
    if (blobs.length) {
      e.preventDefault();
      e.stopPropagation();
      addComposerRefBlobs(blobs);
    }
  });

  composerVisBtn.addEventListener('click', () => {
    state.composerVisibility = state.composerVisibility === 'private' ? 'public' : 'private';
    updateComposerVisUI();
  });
  composerCloseBtn.addEventListener('click', closeComposer);
  composerCancelBtn.addEventListener('click', closeComposer);
  composerSubmitBtn.addEventListener('click', submitComposer);
  composerTextarea.addEventListener('compositionstart', () => { composerImeComposing = true; });
  composerTextarea.addEventListener('compositionend', () => {
    setTimeout(() => { composerImeComposing = false; }, 20);
  });
  composerTextarea.addEventListener('keydown', (e) => {
    if (e.isComposing || composerImeComposing || e.keyCode === 229) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeComposer();
      return;
    }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey || !e.shiftKey)) {
      e.preventDefault();
      submitComposer();
    }
  });

  // ---------------------------------------------------------------------------
  // Live In-Place State Sync (No Canvas Teardown on Create/Resolve/Reply/Delete)
  // ---------------------------------------------------------------------------
  function commentMatchesSnapshotLocal(comment, snap) {
    if (!comment || !snap) return false;
    const fp = (comment.build_fingerprint || '').trim();
    const pageHashes = snap.page_hashes || {};
    if (fp.startsWith('ph1:')) {
      if (comment.page !== null && comment.page !== undefined) {
        return pageHashes[String(comment.page)] === fp;
      }
      return Object.values(pageHashes).includes(fp);
    }
    if (fp.startsWith('ch1:')) {
      return Boolean(snap.content_hash && snap.content_hash === fp);
    }
    return false;
  }

  function refreshSnapshotCountDelta(snapId, totalDelta, openDelta, resolvedDelta) {
    const snap = getSnapById(snapId);
    if (!snap) return;
    if (!snap.comment_counts) snap.comment_counts = { total: 0, open: 0, resolved: 0 };
    snap.comment_counts.total = Math.max(0, (snap.comment_counts.total || 0) + totalDelta);
    snap.comment_counts.open = Math.max(0, (snap.comment_counts.open || 0) + openDelta);
    snap.comment_counts.resolved = Math.max(0, (snap.comment_counts.resolved || 0) + resolvedDelta);
  }

  function rerenderAffectedPageLayers(pageNum) {
    const p = Number(pageNum || 0);
    if (!p) return;
    const baseRec = state.pageRecords.base.get(p);
    if (baseRec) renderPageCommentsLayer(baseRec);
    const headRec = state.pageRecords.head.get(p);
    if (headRec) renderPageCommentsLayer(headRec);
  }

  function applyLocalCommentCreated(comment, fallbackSide = null) {
    if (!state.diff || !comment) return;
    const baseSnap = state.diff.base_snapshot;
    const headSnap = state.diff.head_snapshot;

    let inBase = commentMatchesSnapshotLocal(comment, baseSnap);
    let inHead = commentMatchesSnapshotLocal(comment, headSnap);
    if (!inBase && !inHead && fallbackSide) {
      if (fallbackSide === 'base') inBase = true;
      else inHead = true;
    }

    const upsert = (arr) => {
      const idx = arr.findIndex((x) => x.id === comment.id);
      if (idx >= 0) arr[idx] = comment;
      else arr.push(comment);
    };

    const isResolved = comment.status === 'resolved';
    if (inBase) {
      upsert(state.diff.base_comments);
      if (isResolved) upsert(state.diff.resolved_between);
    }
    if (inHead) {
      upsert(state.diff.head_comments);
    }

    for (const s of state.snapshots) {
      const matches =
        commentMatchesSnapshotLocal(comment, s) ||
        (!comment.build_fingerprint && ((inBase && s.id === state.baseId) || (inHead && s.id === state.headId)));
      if (matches) {
        refreshSnapshotCountDelta(s.id, 1, isResolved ? 0 : 1, isResolved ? 1 : 0);
      }
    }

    if (state.commentFilter === 'resolved_between' && !isResolved) {
      state.commentFilter = 'all';
    }
    renderSnapshotSelectors();
    rerenderAffectedPageLayers(comment.page);
    renderCommentsDrawer();
  }

  function applyLocalCommentUpdated(comment) {
    if (!state.diff || !comment) return;
    let prevStatus = null;
    let inBase = false;

    const replaceIn = (arr, isBaseArr = false) => {
      const idx = arr.findIndex((x) => x.id === comment.id);
      if (idx >= 0) {
        if (!prevStatus) prevStatus = arr[idx].status;
        arr[idx] = comment;
        if (isBaseArr) inBase = true;
      }
    };

    replaceIn(state.diff.base_comments, true);
    replaceIn(state.diff.head_comments, false);

    // Keep resolved_between synchronized in real time
    const rbIdx = (state.diff.resolved_between || []).findIndex((x) => x.id === comment.id);
    if (comment.status === 'resolved') {
      if (rbIdx >= 0) {
        state.diff.resolved_between[rbIdx] = comment;
      } else if (inBase) {
        state.diff.resolved_between.push(comment);
      }
    } else if (rbIdx >= 0) {
      state.diff.resolved_between.splice(rbIdx, 1);
    }

    if (prevStatus && prevStatus !== comment.status) {
      const openDelta = comment.status === 'resolved' ? -1 : 1;
      const resDelta = comment.status === 'resolved' ? 1 : -1;
      for (const s of state.snapshots) {
        if (commentMatchesSnapshotLocal(comment, s)) {
          refreshSnapshotCountDelta(s.id, 0, openDelta, resDelta);
        }
      }
      renderSnapshotSelectors();
    }

    rerenderAffectedPageLayers(comment.page);
    renderCommentsDrawer();
  }

  function applyLocalCommentDeleted(comment) {
    if (!state.diff || !comment) return;
    const cid = comment.id;
    const hadBase = state.diff.base_comments.some((x) => x.id === cid);
    const hadHead = state.diff.head_comments.some((x) => x.id === cid);

    state.diff.base_comments = state.diff.base_comments.filter((x) => x.id !== cid);
    state.diff.head_comments = state.diff.head_comments.filter((x) => x.id !== cid);
    state.diff.resolved_between = state.diff.resolved_between.filter((x) => x.id !== cid);

    const isResolved = comment.status === 'resolved';
    for (const s of state.snapshots) {
      const matched =
        commentMatchesSnapshotLocal(comment, s) ||
        (hadBase && s.id === state.baseId) ||
        (hadHead && s.id === state.headId);
      if (matched) {
        refreshSnapshotCountDelta(s.id, -1, isResolved ? 0 : -1, isResolved ? -1 : 0);
      }
    }

    if (state.activeCommentId === cid) state.activeCommentId = null;
    if (state.activeReplyId === cid) state.activeReplyId = null;

    if (state.commentFilter === 'resolved_between' && !isResolved) {
      state.commentFilter = 'all';
    }
    renderSnapshotSelectors();
    rerenderAffectedPageLayers(comment.page);
    renderCommentsDrawer();
  }

  // ---------------------------------------------------------------------------
  // Summary Pill, Change Anchors, Jump & Focus
  // ---------------------------------------------------------------------------
  function renderSummaryAndDots() {
    pageDotsBar.textContent = '';
    state.changeAnchors = [];
    state.changeCursor = -1;

    if (!state.diff) {
      summaryPill.textContent = t('loading');
      prevChangeBtn.disabled = true;
      nextChangeBtn.disabled = true;
      return;
    }

    if (state.snapshots.length <= 1) {
      summaryPill.textContent = t('singleSnapshotHint');
      prevChangeBtn.disabled = true;
      nextChangeBtn.disabled = true;
      return;
    }

    const sum = state.diff.summary || {};
    const changedPages = sum.changed_pages || [];
    if (sum.identical || (changedPages.length === 0 && !sum.deleted_words && !sum.inserted_words)) {
      summaryPill.textContent = t('identicalPill');
      prevChangeBtn.disabled = true;
      nextChangeBtn.disabled = true;
      return;
    }

    summaryPill.textContent = '';
    summaryPill.appendChild(
      el('span', {
        text: t('summaryChanges', {
          pages: changedPages.length,
          del: sum.deleted_words || 0,
          ins: sum.inserted_words || 0,
        }),
      })
    );

    const delMap = state.diff.deletions_by_page || {};
    const insMap = state.diff.insertions_by_page || {};
    const visMap = state.diff.visual_diffs_by_page || {};

    changedPages.forEach((p, idx) => {
      const pKey = String(p);
      const firstRect =
        (insMap[pKey] && insMap[pKey][0]) ||
        (delMap[pKey] && delMap[pKey][0]) ||
        (visMap[pKey] && visMap[pKey][0]) ||
        null;
      state.changeAnchors.push({ page: p, y: firstRect ? firstRect.y : 0.1 });

      const dot = el('button', {
        type: 'button',
        className: 'old-page-dot',
        dataset: { testid: `old-page-dot-${p}`, anchorIdx: String(idx) },
        text: String(p),
        title: t('pageLabel', { p }),
        onClick: () => jumpToChangeIndex(idx),
      });
      pageDotsBar.appendChild(dot);
    });

    prevChangeBtn.disabled = state.changeAnchors.length === 0;
    nextChangeBtn.disabled = state.changeAnchors.length === 0;
  }

  function scrollPaneToPageY(scrollEl, pageNum, yFrac = 0.15) {
    const wraps = scrollEl.querySelectorAll('.old-page-wrap[data-page]');
    if (!wraps.length) return;
    const clamped = Math.max(1, Math.min(wraps.length, pageNum));
    const target = scrollEl.querySelector(`.old-page-wrap[data-page="${clamped}"]`);
    if (!target) return;
    const stage = target.querySelector('.old-page-stage') || target;
    const topPos = target.offsetTop + stage.offsetHeight * yFrac - scrollEl.clientHeight * 0.35;
    scrollEl.scrollTo({ top: Math.max(0, topPos), behavior: 'smooth' });
  }

  function jumpToChangeIndex(idx) {
    if (!state.changeAnchors.length) return;
    const wrapped = ((idx % state.changeAnchors.length) + state.changeAnchors.length) % state.changeAnchors.length;
    state.changeCursor = wrapped;
    const anchor = state.changeAnchors[wrapped];
    pageDotsBar.querySelectorAll('.old-page-dot').forEach((d, i) => {
      d.classList.toggle('old-dot-active', i === wrapped);
    });
    syncingFrom = 'jump';
    if (syncUnlockTimer) clearTimeout(syncUnlockTimer);
    scrollPaneToPageY(baseScroll, anchor.page, anchor.y);
    scrollPaneToPageY(headScroll, anchor.page, anchor.y);
    syncUnlockTimer = setTimeout(() => {
      syncingFrom = null;
    }, 350);
  }

  function focusComment(commentId, preferredSide, pageNum, opts = {}) {
    const scrollPanes = opts.scrollPanes !== false;
    state.activeCommentId = commentId;
    document.querySelectorAll('.old-pin').forEach((n) => {
      const match = n.dataset.commentId === commentId;
      n.classList.toggle('old-pin-active', match);
      if (match) {
        n.classList.remove('old-pin-flash');
        void n.offsetWidth;
        n.classList.add('old-pin-flash');
      }
    });
    document.querySelectorAll('.old-comment-box, .old-comment-hl').forEach((n) => {
      const match = n.dataset.commentId === commentId;
      n.classList.toggle('old-comment-active', match);
      if (match) {
        n.classList.remove('old-comment-flash');
        void n.offsetWidth;
        n.classList.add('old-comment-flash');
      }
    });
    document.querySelectorAll('.old-card').forEach((n) => {
      n.classList.toggle('old-card-active', n.dataset.commentId === commentId);
    });

    if (scrollPanes) {
      const cid = escapeAttrVal(commentId);
      const pSide = escapeAttrVal(preferredSide || '');
      const anchorEl =
        (preferredSide &&
          (document.querySelector(`.old-pin[data-comment-id="${cid}"][data-side="${pSide}"]`) ||
            document.querySelector(`.old-comment-hl[data-comment-id="${cid}"][data-side="${pSide}"]`) ||
            document.querySelector(`.old-comment-box[data-comment-id="${cid}"][data-side="${pSide}"]`))) ||
        document.querySelector(`.old-pin[data-comment-id="${cid}"]`) ||
        document.querySelector(`.old-comment-hl[data-comment-id="${cid}"]`) ||
        document.querySelector(`.old-comment-box[data-comment-id="${cid}"]`);

      const targetPage = pageNum || (anchorEl ? parseInt(anchorEl.dataset.page || '1', 10) : 1);
      let yFrac = 0.15;
      if (anchorEl) {
        if (anchorEl.dataset.by !== undefined) {
          const parsedBy = parseFloat(anchorEl.dataset.by);
          if (Number.isFinite(parsedBy)) yFrac = parsedBy;
        } else {
          const parsedTop = parseFloat(anchorEl.style.top || '');
          if (Number.isFinite(parsedTop)) yFrac = parsedTop / 100;
        }
      }

      syncingFrom = 'jump';
      if (syncUnlockTimer) clearTimeout(syncUnlockTimer);
      scrollPaneToPageY(baseScroll, targetPage, yFrac);
      scrollPaneToPageY(headScroll, targetPage, yFrac);
      syncUnlockTimer = setTimeout(() => {
        syncingFrom = null;
      }, 350);
    }

    if (state.drawerOpen && state.activeTab === 'comments') {
      const card = commentsList.querySelector(`.old-card[data-comment-id="${escapeAttrVal(commentId)}"]`);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // ---------------------------------------------------------------------------
  // Right Drawer Tab 1: Comments Comparison (Resolve / Reopen / Reply / Delete)
  // ---------------------------------------------------------------------------
  function buildMergedComments() {
    if (!state.diff) return [];
    const byId = new Map();
    const resolvedBetweenIds = new Set((state.diff.resolved_between || []).map((c) => c.id));

    for (const c of state.diff.base_comments || []) {
      byId.set(c.id, { comment: c, inBase: true, inHead: false, resolvedBetween: resolvedBetweenIds.has(c.id) });
    }
    for (const c of state.diff.head_comments || []) {
      const prev = byId.get(c.id);
      if (prev) {
        prev.comment = c;
        prev.inHead = true;
      } else {
        byId.set(c.id, { comment: c, inBase: false, inHead: true, resolvedBetween: resolvedBetweenIds.has(c.id) });
      }
    }
    for (const c of state.diff.resolved_between || []) {
      if (!byId.has(c.id)) {
        byId.set(c.id, { comment: c, inBase: true, inHead: false, resolvedBetween: true });
      }
    }

    return Array.from(byId.values()).sort((a, b) => {
      const pa = Number(a.comment.page || 9999);
      const pb = Number(b.comment.page || 9999);
      if (pa !== pb) return pa - pb;
      return String(a.comment.short_id || '').localeCompare(String(b.comment.short_id || ''));
    });
  }

  function openLightbox(src, titleText) {
    lightboxTitle.textContent = titleText || t('previewTitle');
    lightboxBody.textContent = '';
    lightboxBody.appendChild(el('img', { src, alt: titleText || '' }));
    lightboxBackdrop.classList.remove('old-hidden');
  }

  function renderCommentsDrawer() {
    const merged = buildMergedComments();
    const openItems = merged.filter((x) => x.comment.status === 'open');
    const resolvedItems = merged.filter((x) => x.resolvedBetween || x.comment.status === 'resolved');

    commentFilterBar.querySelectorAll('.old-filter-chip').forEach((btn) => {
      const f = btn.dataset.filter;
      btn.classList.toggle('old-filter-active', f === state.commentFilter);
      if (f === 'all') btn.textContent = t('filterAll', { n: merged.length });
      else if (f === 'open') btn.textContent = t('filterOpen', { n: openItems.length });
      else if (f === 'resolved_between') btn.textContent = t('filterResolved', { n: resolvedItems.length });
    });

    const filtered =
      state.commentFilter === 'open'
        ? openItems
        : state.commentFilter === 'resolved_between'
          ? resolvedItems
          : merged;

    commentsList.textContent = '';
    if (!filtered.length) {
      commentsList.appendChild(el('div', { className: 'old-empty-state', text: t('noCommentsFilter') }));
      return;
    }

    const groups = new Map();
    for (const item of filtered) {
      const p = Number(item.comment.page || 0);
      if (!groups.has(p)) groups.set(p, []);
      groups.get(p).push(item);
    }

    for (const [pageNum, items] of groups.entries()) {
      commentsList.appendChild(
        el('div', { className: 'old-group-heading', text: t('groupPage', { p: pageNum || '?' }) })
      );
      for (const item of items) {
        const c = item.comment;
        const sideLabel = item.inBase && item.inHead ? t('sideBoth') : item.inBase ? t('sideBase') : t('sideHead');
        const sideClass =
          item.inBase && item.inHead ? 'old-chip-both' : item.inBase ? 'old-chip-base' : 'old-chip-head';

        const chips = [
          el('span', { className: 'old-chip old-chip-id', text: c.short_id }),
          el('span', { className: `old-chip ${sideClass}`, text: sideLabel }),
        ];
        if (c.status === 'resolved') {
          chips.push(el('span', { className: 'old-chip old-chip-resolved', text: t('resolvedBadge') }));
        }
        if (c.visibility === 'private') {
          chips.push(el('span', { className: 'old-chip old-chip-private', text: t('privateBadge') }));
        }

        const actions = [];
        if (state.canWrite) {
          actions.push(
            el('button', {
              type: 'button',
              className: 'old-mini-btn',
              dataset: { testid: 'old-card-resolve-toggle' },
              text: c.status === 'resolved' ? t('reopenBtn') : t('resolveBtn'),
              onClick: async (e) => {
                e.stopPropagation();
                try {
                  const wasResolved = c.status === 'resolved';
                  if (isDemoMode) {
                    const target = state.demoComments.find((x) => x.id === c.id);
                    if (target) {
                      const nowIso = new Date().toISOString();
                      target.status = wasResolved ? 'open' : 'resolved';
                      target.updated_at = nowIso;
                      target.resolved_at = wasResolved ? null : nowIso;
                      target.resolved_by = wasResolved ? null : (state.currentUser?.name || 'Demo Author');
                      showToast(t(wasResolved ? 'reopenedToast' : 'resolvedToast', { id: c.short_id }));
                      applyLocalCommentUpdated({ ...target });
                    }
                  } else {
                    const ep = wasResolved ? 'reopen' : 'resolve';
                    const res = await apiJson(`/projects/${projectId}/comments/${c.id}/${ep}`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({}),
                    });
                    showToast(t(wasResolved ? 'reopenedToast' : 'resolvedToast', { id: c.short_id }));
                    if (res && res.comment) {
                      applyLocalCommentUpdated(res.comment);
                    }
                  }
                } catch (err) {
                  showToast(t('actionFailed', { msg: err.message }));
                }
              },
            })
          );
          actions.push(
            el('button', {
              type: 'button',
              className: 'old-mini-btn',
              dataset: { testid: 'old-card-reply-btn' },
              text: t('replyBtn'),
              onClick: (e) => {
                e.stopPropagation();
                state.activeReplyId = state.activeReplyId === c.id ? null : c.id;
                renderCommentsDrawer();
              },
            })
          );
          if (isOwnComment(c) || isDemoMode) {
            actions.push(
              el('button', {
                type: 'button',
                className: 'old-mini-btn old-mini-btn-danger',
                dataset: { testid: 'old-card-delete-btn' },
                text: t('deleteBtn'),
                onClick: async (e) => {
                  e.stopPropagation();
                  try {
                    const deletedCopy = deepClone(c);
                    const fallbackSide = item.inHead ? 'head' : 'base';
                    if (isDemoMode) {
                      state.demoComments = state.demoComments.filter((x) => x.id !== c.id);
                      applyLocalCommentDeleted(deletedCopy);
                      showToast(t('deletedToast', { id: deletedCopy.short_id }), {
                        duration: 5000,
                        undoAction: async () => {
                          if (!state.demoComments.some((x) => x.id === deletedCopy.id)) {
                            state.demoComments.push(deletedCopy);
                          }
                          applyLocalCommentCreated(deletedCopy, fallbackSide);
                          showToast(t('restoredToast', { id: deletedCopy.short_id }));
                        },
                      });
                    } else {
                      await apiJson(`/projects/${projectId}/comments/${c.id}`, {
                        method: 'DELETE',
                      });
                      applyLocalCommentDeleted(deletedCopy);
                      showToast(t('deletedToast', { id: deletedCopy.short_id }), {
                        duration: 5000,
                        undoAction: async () => {
                          try {
                            const r = await apiJson(`/projects/${projectId}/comments/${deletedCopy.id}/restore`, {
                              method: 'POST',
                            });
                            if (r && r.comment) {
                              applyLocalCommentCreated(r.comment, fallbackSide);
                              showToast(t('restoredToast', { id: deletedCopy.short_id }));
                            }
                          } catch (undoErr) {
                            showToast(t('actionFailed', { msg: undoErr.message }));
                          }
                        },
                      });
                    }
                  } catch (err) {
                    showToast(t('actionFailed', { msg: err.message }));
                  }
                },
              })
            );
          }
        }

        const cardChildren = [
          el('div', { className: 'old-card-head' }, el('div', { className: 'old-card-chips' }, ...chips)),
        ];

        if (c.crop_url) {
          cardChildren.push(
            el(
              'div',
              {
                className: 'old-card-crop',
                onClick: (e) => {
                  e.stopPropagation();
                  openLightbox(c.context_url || c.crop_url, `${c.short_id} · ${t('pageLabel', { p: c.page || '?' })}`);
                },
              },
              el('img', { src: c.crop_url, alt: c.short_id, loading: 'lazy' })
            )
          );
        } else if (c.quote) {
          cardChildren.push(el('div', { className: 'old-card-quote', text: c.quote }));
        }

        cardChildren.push(el('div', { className: 'old-card-text', text: c.comment }));

        if (Array.isArray(c.ref_images) && c.ref_images.length > 0) {
          cardChildren.push(
            el(
              'div',
              { className: 'old-card-refs', dataset: { testid: 'old-card-refs' } },
              ...c.ref_images.map((rf, idx) =>
                el('img', {
                  src: rf.url,
                  alt: `ref ${idx + 1}`,
                  title: t('clickRefTitle'),
                  loading: 'lazy',
                  dataset: { testid: 'old-card-ref-img' },
                  onClick: (e) => {
                    e.stopPropagation();
                    openLightbox(rf.url, `[${c.short_id}] ${t('refPreviewTitle', { n: idx + 1 })}`);
                  },
                })
              )
            )
          );
        }

        const replies = c.replies || [];
        if (replies.length > 0) {
          cardChildren.push(
            el(
              'div',
              { className: 'old-replies-box' },
              ...replies.map((r) =>
                el(
                  'div',
                  { className: 'old-reply-item' },
                  el('strong', { text: `${(r.author && r.author.name) || 'User'}: ` }),
                  r.body
                )
              )
            )
          );
        }

        if (state.activeReplyId === c.id && state.canWrite) {
          const ta = el('textarea', {
            className: 'old-textarea',
            rows: '2',
            placeholder: t('replyPlaceholder'),
            dataset: { testid: 'old-reply-textarea' },
            onClick: (e) => e.stopPropagation(),
          });
          let composing = false;
          ta.addEventListener('compositionstart', () => { composing = true; });
          ta.addEventListener('compositionend', () => { setTimeout(() => { composing = false; }, 20); });
          const doSend = async () => {
            const body = ta.value.trim();
            if (!body) return;
            try {
              if (isDemoMode) {
                const target = state.demoComments.find((x) => x.id === c.id);
                if (target) {
                  const nowIso = new Date().toISOString();
                  if (!Array.isArray(target.replies)) target.replies = [];
                  target.replies.push({
                    id: `demo_r_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    comment_id: target.id,
                    body,
                    author: state.currentUser ? { ...state.currentUser } : { id: 'demo-author', name: 'Demo Author', email: '' },
                    created_at: nowIso,
                  });
                  target.updated_at = nowIso;
                  state.activeReplyId = null;
                  showToast(t('replyAddedToast', { id: c.short_id }));
                  applyLocalCommentUpdated({ ...target, replies: [...target.replies] });
                }
              } else {
                const res = await apiJson(`/projects/${projectId}/comments/${c.id}/replies`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ body }),
                });
                state.activeReplyId = null;
                showToast(t('replyAddedToast', { id: c.short_id }));
                if (res && res.comment) {
                  applyLocalCommentUpdated(res.comment);
                }
              }
            } catch (err) {
              showToast(t('actionFailed', { msg: err.message }));
            }
          };
          ta.addEventListener('keydown', (e) => {
            if (e.isComposing || composing || e.keyCode === 229) return;
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              doSend();
            } else if (e.key === 'Escape') {
              state.activeReplyId = null;
              renderCommentsDrawer();
            }
          });
          cardChildren.push(
            el(
              'div',
              { className: 'old-reply-form', onClick: (e) => e.stopPropagation() },
              ta,
              el(
                'div',
                { style: { display: 'flex', justifyContent: 'flex-end', gap: '5px' } },
                el('button', {
                  type: 'button',
                  className: 'old-btn old-btn-compact',
                  text: t('cancelBtn'),
                  onClick: () => {
                    state.activeReplyId = null;
                    renderCommentsDrawer();
                  },
                }),
                el('button', {
                  type: 'button',
                  className: 'old-btn old-btn-compact old-btn-primary',
                  dataset: { testid: 'old-reply-send' },
                  text: t('sendBtn'),
                  onClick: doSend,
                })
              )
            )
          );
          setTimeout(() => ta.focus(), 10);
        }

        cardChildren.push(
          el(
            'div',
            { className: 'old-card-meta' },
            el('span', { text: `${(c.author && c.author.name) || ''} · ${formatShortTime(c.created_at)}` }),
            el('div', { className: 'old-card-actions' }, ...actions)
          )
        );

        const card = el(
          'div',
          {
            className: `old-card${state.activeCommentId === c.id ? ' old-card-active' : ''}`,
            dataset: { testid: 'old-comment-card', commentId: c.id, shortId: c.short_id },
            onClick: () => focusComment(c.id, item.inHead ? 'head' : 'base', c.page),
          },
          ...cardChildren
        );
        commentsList.appendChild(card);
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Right Drawer Tab 2: Overleaf History TeX Source Diff & Labels Timeline
  // ---------------------------------------------------------------------------
  function getHistoryVersionPair() {
    const baseSnap = getSnapById(state.baseId);
    const headSnap = getSnapById(state.headId);
    const fromV = baseSnap ? (baseSnap.effective_history_version ?? baseSnap.history_version) : null;
    const toV = headSnap ? (headSnap.effective_history_version ?? headSnap.history_version) : null;
    return { fromV, toV };
  }

  function renderUnifiedChunks(chunks) {
    const rawLines = [];
    for (const ch of chunks || []) {
      const kind = ch.type || 'equal';
      const parts = String(ch.text || '').split('\n');
      parts.forEach((line, idx) => {
        if (idx === parts.length - 1 && line === '') return;
        rawLines.push({ kind, text: line });
      });
    }
    const isChanged = rawLines.map((l) => l.kind !== 'equal');
    const keep = new Array(rawLines.length).fill(false);
    const ctx = 3;
    for (let i = 0; i < rawLines.length; i++) {
      if (!isChanged[i]) continue;
      for (let k = Math.max(0, i - ctx); k <= Math.min(rawLines.length - 1, i + ctx); k++) {
        keep[k] = true;
      }
    }

    const box = el('div', { className: 'old-code-diff', dataset: { testid: 'old-code-diff' } });
    let skipped = 0;
    const flushSkipped = () => {
      if (skipped > 0) {
        box.appendChild(el('div', { className: 'old-code-line-sep', text: t('texDiffCollapsed', { n: skipped }) }));
        skipped = 0;
      }
    };

    for (let i = 0; i < rawLines.length; i++) {
      if (!keep[i]) {
        skipped += 1;
        continue;
      }
      flushSkipped();
      const l = rawLines[i];
      const prefix = l.kind === 'delete' ? '- ' : l.kind === 'insert' ? '+ ' : '  ';
      const cls =
        l.kind === 'delete'
          ? 'old-code-line old-code-line-del'
          : l.kind === 'insert'
            ? 'old-code-line old-code-line-ins'
            : 'old-code-line old-code-line-eq';
      box.appendChild(el('div', { className: cls, text: prefix + l.text }));
    }
    flushSkipped();
    if (!box.childNodes.length) {
      box.appendChild(el('div', { className: 'old-code-line-sep', text: t('texDiffNoFiles', getHistoryVersionPair()) }));
    }
    return box;
  }

  async function loadTexFileDiff(pathname) {
    const { fromV, toV } = getHistoryVersionPair();
    if (fromV === null || toV === null || fromV === toV) return;
    state.selectedTexPath = pathname;
    state.texChunks = null;
    state.texBinary = false;
    renderTexDiffDrawer();

    try {
      if (isDemoMode) {
        if (!state.demoTexDiffData) {
          const texPath = (state.demoManifest && state.demoManifest.tex_diff_file) || `${DEMO_BASE}/tex_diff.json`;
          state.demoTexDiffData = await fetchStaticJson(texPath);
        }
        if (state.selectedTexPath !== pathname) return;
        const entry =
          (state.demoTexDiffData.chunks_by_file && state.demoTexDiffData.chunks_by_file[pathname]) || null;
        state.texAvailable = Boolean(state.demoTexDiffData.available);
        state.texBinary = Boolean(entry && entry.binary);
        const rawChunks = (entry && entry.chunks) || [];
        if (fromV > toV) {
          state.texChunks = rawChunks.map((ch) => ({
            ...ch,
            type: ch.type === 'insert' ? 'delete' : ch.type === 'delete' ? 'insert' : ch.type,
          }));
        } else {
          state.texChunks = rawChunks;
        }
        renderTexDiffDrawer();
        return;
      }

      const res = await apiJson(
        `/projects/${projectId}/history/tex-diff?from_v=${encodeURIComponent(fromV)}&to_v=${encodeURIComponent(toV)}&pathname=${encodeURIComponent(pathname)}`
      );
      if (state.selectedTexPath !== pathname) return;
      state.texAvailable = Boolean(res.available);
      state.texBinary = Boolean(res.binary);
      state.texChunks = res.chunks || [];
      renderTexDiffDrawer();
    } catch (_) {
      state.texChunks = [];
      renderTexDiffDrawer();
    }
  }

  async function loadTexDiffFiles(force = false) {
    const { fromV, toV } = getHistoryVersionPair();
    const key = `${fromV}->${toV}`;
    if (!force && state.texDiffCacheKey === key) {
      renderTexDiffDrawer();
      return;
    }
    state.texDiffCacheKey = key;
    state.texFiles = [];
    state.selectedTexPath = null;
    state.texChunks = null;

    if (fromV === null || toV === null || fromV === toV) {
      state.texAvailable = false;
      state.texReason = 'no_versions';
      renderTexDiffDrawer();
      return;
    }

    texDiffBody.textContent = '';
    texDiffBody.appendChild(el('div', { className: 'old-empty-state', text: t('texDiffLoading') }));

    try {
      let res;
      if (isDemoMode) {
        if (!state.demoTexDiffData) {
          const texPath = (state.demoManifest && state.demoManifest.tex_diff_file) || `${DEMO_BASE}/tex_diff.json`;
          state.demoTexDiffData = await fetchStaticJson(texPath);
        }
        res = state.demoTexDiffData;
      } else {
        res = await apiJson(
          `/projects/${projectId}/history/tex-diff?from_v=${encodeURIComponent(fromV)}&to_v=${encodeURIComponent(toV)}`
        );
      }
      state.texAvailable = Boolean(res.available);
      state.texReason = res.reason || null;
      state.texFiles = res.files || [];
      renderTexDiffDrawer();
      if (state.texAvailable && state.texFiles.length > 0) {
        const preferred = state.texFiles.find((f) => /\.(tex|bib)$/i.test(f.pathname)) || state.texFiles[0];
        if (preferred) loadTexFileDiff(preferred.pathname);
      }
    } catch (_) {
      state.texAvailable = false;
      state.texReason = 'upstream_error';
      renderTexDiffDrawer();
    }
  }

  function renderTexDiffDrawer() {
    texDiffBody.textContent = '';
    const { fromV, toV } = getHistoryVersionPair();
    const hasPair = fromV !== null && toV !== null && fromV !== toV;

    const section = el('div', { className: 'old-tex-section' });
    if (!hasPair) {
      section.appendChild(el('div', { className: 'old-empty-state', text: t('texDiffNoVersions') }));
    } else if (!state.texAvailable) {
      section.appendChild(el('div', { className: 'old-empty-state', text: t('texDiffUnavailable') }));
    } else {
      section.appendChild(
        el('div', {
          className: 'old-group-heading',
          text: t('texDiffHeading', { from: Math.min(fromV, toV), to: Math.max(fromV, toV) }),
        })
      );
      if (!state.texFiles.length) {
        section.appendChild(
          el('div', {
            className: 'old-empty-state',
            text: t('texDiffNoFiles', { from: Math.min(fromV, toV), to: Math.max(fromV, toV) }),
          })
        );
      } else {
        for (const f of state.texFiles) {
          section.appendChild(
            el(
              'button',
              {
                type: 'button',
                className: `old-tex-file-btn${state.selectedTexPath === f.pathname ? ' old-tex-file-active' : ''}`,
                dataset: { testid: 'old-tex-file-btn', pathname: f.pathname },
                onClick: () => loadTexFileDiff(f.pathname),
              },
              el('span', { text: f.pathname }),
              el('span', { className: 'old-chip', text: f.operation })
            )
          );
        }

        if (state.selectedTexPath) {
          section.appendChild(el('div', { className: 'old-group-heading', text: state.selectedTexPath }));
          if (state.texChunks === null) {
            section.appendChild(el('div', { className: 'old-empty-state', text: t('texDiffLoading') }));
          } else if (state.texBinary) {
            section.appendChild(el('div', { className: 'old-empty-state', text: t('texDiffBinary') }));
          } else {
            section.appendChild(renderUnifiedChunks(state.texChunks));
          }
        }
      }
    }
    texDiffBody.appendChild(section);

    const labelsSec = el('div', { className: 'old-tex-section' });
    labelsSec.appendChild(el('div', { className: 'old-group-heading', text: t('historyLabelsHeading') }));
    const labels = (state.history && state.history.labels) || [];
    if (!labels.length) {
      labelsSec.appendChild(el('div', { className: 'old-empty-state', text: t('noHistoryLabels') }));
    } else {
      for (const lb of labels.slice(0, 20)) {
        labelsSec.appendChild(
          el(
            'div',
            { className: 'old-timeline-item', dataset: { testid: 'old-history-label-item' } },
            el(
              'div',
              { style: { display: 'flex', justifyContent: 'space-between', gap: '6px' } },
              el('strong', { text: lb.comment || '(unnamed)' }),
              el('span', { className: 'old-chip', text: `v${lb.version}` })
            ),
            el('span', {
              style: { color: '#64748b', fontSize: '11px' },
              text: `${lb.user_display_name || ''} · ${formatShortTime(lb.created_at)}`,
            })
          )
        );
      }
    }
    texDiffBody.appendChild(labelsSec);
  }

  function setActiveTab(tab) {
    state.activeTab = tab === 'tex' ? 'tex' : 'comments';
    tabCommentsBtn.classList.toggle('old-tab-active', state.activeTab === 'comments');
    tabTexBtn.classList.toggle('old-tab-active', state.activeTab === 'tex');
    panelComments.classList.toggle('old-hidden', state.activeTab !== 'comments');
    panelTex.classList.toggle('old-hidden', state.activeTab !== 'tex');
    if (state.activeTab === 'tex') {
      loadTexDiffFiles();
    }
  }

  function setDrawerOpen(open) {
    state.drawerOpen = Boolean(open);
    rightDrawer.classList.toggle('old-hidden', !state.drawerOpen);
    drawerToggleBtn.classList.toggle('old-btn-active', state.drawerOpen);
    scheduleResponsiveRelayout();
  }

  function scheduleResponsiveRelayout() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resizeTimer = null;
      const nextW = computeSharedBasePageWidth();
      if (Math.abs(nextW - state.basePageWidth) >= 12) {
        state.basePageWidth = nextW;
        rerenderForScaleChange();
      }
    }, 150);
  }

  // ---------------------------------------------------------------------------
  // Data Loading (Production API + Static Demo Sandbox Mode)
  // ---------------------------------------------------------------------------
  function recomputeDemoSnapshotCounts() {
    if (!isDemoMode) return;
    const visible = state.demoComments.filter((c) => !state.mineOnly || isOwnComment(c));
    for (const snap of state.snapshots) {
      let total = 0;
      let open = 0;
      let resolved = 0;
      for (const c of visible) {
        if (commentMatchesSnapshotLocal(c, snap)) {
          total += 1;
          if (c.status === 'resolved') resolved += 1;
          else open += 1;
        }
      }
      snap.comment_counts = { total, open, resolved };
    }
  }

  function partitionDemoCommentsLocal(baseSnap, headSnap) {
    const visible = state.demoComments.filter((c) => !state.mineOnly || isOwnComment(c));
    const baseComments = [];
    const headComments = [];
    const resolvedBetween = [];
    for (const c of visible) {
      const inBase = commentMatchesSnapshotLocal(c, baseSnap);
      const inHead = commentMatchesSnapshotLocal(c, headSnap);
      if (inBase) baseComments.push(c);
      if (inHead) headComments.push(c);
      if (c.status === 'resolved' && inBase) {
        resolvedBetween.push(c);
      }
    }
    return {
      base_comments: baseComments,
      head_comments: headComments,
      resolved_between: resolvedBetween,
    };
  }

  async function fetchDemoDiffPayload(baseSnap, headSnap) {
    let diffCore;
    if (baseSnap.id === headSnap.id) {
      diffCore = {
        algo_version: 'v1',
        engine: 'pymupdf',
        base_page_count: baseSnap.page_count || 3,
        head_page_count: headSnap.page_count || 3,
        summary: {
          changed_pages: [],
          base_changed_pages: [],
          head_changed_pages: [],
          deleted_words: 0,
          inserted_words: 0,
          visual_diff_pages: [],
          identical: true,
        },
        deletions_by_page: {},
        insertions_by_page: {},
        visual_diffs_by_page: {},
      };
    } else {
      const pairKey = `${baseSnap.id}__${headSnap.id}`;
      if (!state.demoDiffCache.has(pairKey)) {
        const filePath =
          (state.demoManifest && state.demoManifest.diff_files && state.demoManifest.diff_files[pairKey]) ||
          `${DEMO_BASE}/diff_v1_v2.json`;
        const loaded = await fetchStaticJson(filePath);
        state.demoDiffCache.set(pairKey, loaded);
      }
      diffCore = deepClone(state.demoDiffCache.get(pairKey));
    }

    const partitioned = partitionDemoCommentsLocal(baseSnap, headSnap);
    return {
      project_id: state.projectId,
      base_snapshot: deepClone(baseSnap),
      head_snapshot: deepClone(headSnap),
      ...diffCore,
      ...partitioned,
    };
  }

  function applyDemoManifestFresh(manifest) {
    for (const url of state.demoObjectUrls) {
      try { URL.revokeObjectURL(url); } catch (_) {}
    }
    state.demoObjectUrls = [];

    state.projectId = manifest.project_id || 'demo-brewformer';
    state.projectName = manifest.project_name || 'BrewFormer · Demo';
    state.canWrite = true;
    state.currentUser = deepClone(
      manifest.current_user || { id: 'demo-author', name: 'Demo Author', email: 'demo@brewformer.example' }
    );
    state.snapshots = deepClone(manifest.snapshots || []);
    state.history = deepClone(
      manifest.history || { available: false, labels: [], updates: [], latest_version: null }
    );
    state.demoComments = deepClone(manifest.comments || []);
    state.demoNextSeq = Number(manifest.next_comment_seq || state.demoComments.length + 1);
    recomputeDemoSnapshotCounts();
  }

  async function resetDemoSandbox() {
    if (!isDemoMode || !state.demoManifest) return;
    hideSelectionBar();
    closeComposer();
    setBoxMode(false);
    state.activeCommentId = null;
    state.activeReplyId = null;
    state.commentFilter = 'all';
    state.mineOnly = false;
    mineOnlyChk.checked = false;
    state.composerPin = { pinned: false, left: null, top: null };
    saveComposerPinState(state.composerPin);

    applyDemoManifestFresh(state.demoManifest);
    state.baseId = state.demoManifest.default_base_id || (state.snapshots[1] && state.snapshots[1].id) || (state.snapshots[0] && state.snapshots[0].id);
    state.headId = state.demoManifest.default_head_id || (state.snapshots[0] && state.snapshots[0].id);

    applyStaticI18n();
    applyLayerToggles();
    renderSnapshotSelectors();
    await loadDiff();
    showToast(t('demoResetToast'));
  }

  async function loadDiff() {
    if (!state.baseId || !state.headId) return;
    if (zoomRedrawTimer) {
      clearTimeout(zoomRedrawTimer);
      zoomRedrawTimer = null;
    }
    hideSelectionBar();
    closeComposer();
    summaryPill.textContent = t('computingDiff');
    state.basePageWidth = computeSharedBasePageWidth();
    if (isDemoMode) {
      recomputeDemoSnapshotCounts();
    }
    renderSnapshotSelectors();
    updateUrlParams();

    // Start preloading PDF.js + both PDFs in parallel with diff loading!
    const baseSnapObj = getSnapById(state.baseId);
    const headSnapObj = getSnapById(state.headId);
    if (baseSnapObj) loadSnapshotPdfDoc(baseSnapObj, 'base');
    if (headSnapObj) loadSnapshotPdfDoc(headSnapObj, 'head');

    let data;
    if (isDemoMode) {
      if (!baseSnapObj || !headSnapObj) return;
      data = await fetchDemoDiffPayload(baseSnapObj, headSnapObj);
    } else {
      const qs = new URLSearchParams({
        base: state.baseId,
        head: state.headId,
        mine: state.mineOnly ? '1' : '0',
      });
      data = await apiJson(`/projects/${projectId}/diff?${qs.toString()}`);
    }
    state.diff = data;
    state.texDiffCacheKey = null;

    // Enrich diff's base_snapshot & head_snapshot with history metadata from state.snapshots
    if (baseSnapObj && data.base_snapshot) {
      data.base_snapshot.effective_history_version = baseSnapObj.effective_history_version;
      data.base_snapshot.overleaf_labels = baseSnapObj.overleaf_labels;
    }
    if (headSnapObj && data.head_snapshot) {
      data.head_snapshot.effective_history_version = headSnapObj.effective_history_version;
      data.head_snapshot.overleaf_labels = headSnapObj.overleaf_labels;
    }

    applyStaticI18n();
    renderSummaryAndDots();
    renderSidePages(
      'base',
      data.base_snapshot,
      data.deletions_by_page || {},
      data.visual_diffs_by_page || {},
      basePagesEl,
      baseScroll
    );
    renderSidePages(
      'head',
      data.head_snapshot,
      data.insertions_by_page || {},
      data.visual_diffs_by_page || {},
      headPagesEl,
      headScroll
    );
    applyLayerToggles();
    renderCommentsDrawer();

    if (state.initialFocusCommentId) {
      const targetRef = state.initialFocusCommentId;
      state.initialFocusCommentId = null;
      const merged = buildMergedComments();
      const hit = merged.find(
        (m) => m.comment.id === targetRef || String(m.comment.short_id || '').toLowerCase() === targetRef.toLowerCase()
      );
      if (hit) {
        const preferredSide = hit.inBase ? 'base' : 'head';
        setTimeout(() => focusComment(hit.comment.id, preferredSide, hit.comment.page), 160);
      }
    }

    const { fromV, toV } = getHistoryVersionPair();
    texDiffBtn.classList.toggle('old-btn-active', Boolean(fromV !== null && toV !== null && fromV !== toV && state.activeTab === 'tex'));
    if (state.activeTab === 'tex') {
      loadTexDiffFiles(true);
    }
  }

  async function loadSnapshotsAndInit() {
    if (isDemoMode) {
      mineOnlyChk.checked = state.mineOnly;
      applyStaticI18n();
      applyLayerToggles();
      getPdfJs();

      try {
        if (!state.demoManifest) {
          state.demoManifest = await fetchStaticJson(`${DEMO_BASE}/manifest.json`);
          applyDemoManifestFresh(state.demoManifest);
          if (!state.headId || !getSnapById(state.headId)) {
            state.headId = state.demoManifest.default_head_id || (state.snapshots[0] && state.snapshots[0].id);
          }
          if (!state.baseId || !getSnapById(state.baseId)) {
            state.baseId =
              state.demoManifest.default_base_id ||
              (state.snapshots.length >= 2 ? state.snapshots[1].id : state.snapshots[0] && state.snapshots[0].id);
          }
        } else {
          recomputeDemoSnapshotCounts();
        }
        applyStaticI18n();
        applyLayerToggles();
        renderSnapshotSelectors();
        await loadDiff();
      } catch (err) {
        summaryPill.textContent = err.message;
        basePagesEl.textContent = '';
        basePagesEl.appendChild(el('div', { className: 'old-empty-state', text: err.message }));
      }
      return;
    }

    if (!projectId) {
      summaryPill.textContent = t('noProject');
      basePagesEl.appendChild(el('div', { className: 'old-empty-state', text: t('noProject') }));
      return;
    }

    if (!isDemoMode) {
      backToProjectLink.href = `/project/${encodeURIComponent(projectId)}`;
    }
    mineOnlyChk.checked = state.mineOnly;
    applyStaticI18n();
    applyLayerToggles();

    // Warm up local PDF.js ESM module immediately
    getPdfJs();

    try {
      const data = await apiJson(`/projects/${projectId}/snapshots?mine=${state.mineOnly ? '1' : '0'}`);
      state.projectName = data.project_name || projectId;
      state.canWrite = Boolean(data.can_write);
      state.currentUser = data.current_user || null;
      state.snapshots = data.snapshots || [];
      state.history = data.history || { available: false, labels: [], updates: [], latest_version: null };

      if (!state.canWrite) state.boxMode = false;
      applyStaticI18n();
      applyLayerToggles();

      if (!state.snapshots.length) {
        summaryPill.textContent = t('noSnapshots');
        basePagesEl.textContent = '';
        headPagesEl.textContent = '';
        basePagesEl.appendChild(el('div', { className: 'old-empty-state', text: t('noSnapshots') }));
        renderSnapshotSelectors();
        renderTexDiffDrawer();
        return;
      }

      if (!state.headId || !getSnapById(state.headId)) {
        state.headId = state.snapshots[0].id;
      }
      if (!state.baseId || !getSnapById(state.baseId)) {
        state.baseId = state.snapshots.length >= 2 ? state.snapshots[1].id : state.snapshots[0].id;
      }

      renderSnapshotSelectors();
      await loadDiff();
    } catch (err) {
      summaryPill.textContent = err.message;
      basePagesEl.textContent = '';
      basePagesEl.appendChild(el('div', { className: 'old-empty-state', text: err.message }));
    }
  }

  // ---------------------------------------------------------------------------
  // Label Modal
  // ---------------------------------------------------------------------------
  function openLabelModal() {
    if (!state.canWrite || !state.snapshots.length) return;
    labelTargetSelect.textContent = '';
    for (const s of state.snapshots) {
      const opt = el('option', { value: s.id, text: formatSnapshotOption(s) });
      if (s.id === state.headId) opt.selected = true;
      labelTargetSelect.appendChild(opt);
    }
    const curSnap = getSnapById(state.headId) || state.snapshots[0];
    labelInput.value = curSnap ? curSnap.label || '' : '';
    syncOverleafLabelChk.checked = Boolean(state.history && state.history.available);
    syncOverleafLabelChk.disabled = !(state.history && state.history.available);
    labelModalBackdrop.classList.remove('old-hidden');
    setTimeout(() => labelInput.focus(), 20);
  }

  function closeLabelModal() {
    labelModalBackdrop.classList.add('old-hidden');
  }

  labelTargetSelect.addEventListener('change', () => {
    const s = getSnapById(labelTargetSelect.value);
    labelInput.value = s ? s.label || '' : '';
  });

  labelSaveBtn.addEventListener('click', async () => {
    const snapId = labelTargetSelect.value;
    const label = labelInput.value.trim();
    labelSaveBtn.disabled = true;
    try {
      if (isDemoMode) {
        const snap = getSnapById(snapId);
        if (snap) {
          snap.label = label;
          const synced = Boolean(syncOverleafLabelChk.checked && !syncOverleafLabelChk.disabled && label);
          if (synced) {
            const ver = snap.effective_history_version ?? snap.history_version ?? 18;
            if (!state.history.labels) state.history.labels = [];
            state.history.labels.unshift({
              id: `lbl_demo_${Date.now()}`,
              comment: label,
              version: ver,
              created_at: new Date().toISOString(),
              user_id: state.currentUser?.id || 'demo-author',
              user_display_name: state.currentUser?.name || 'Demo Author',
            });
          }
          closeLabelModal();
          if (!label) showToast(t('labelClearedToast'));
          else if (synced) showToast(t('labelSyncedToast', { label }));
          else showToast(t('labelSavedToast', { label }));
          renderSnapshotSelectors();
          renderTexDiffDrawer();
        }
      } else {
        const res = await apiJson(`/projects/${projectId}/snapshots`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            snapshot_id: snapId,
            label,
            sync_overleaf_label: Boolean(syncOverleafLabelChk.checked && !syncOverleafLabelChk.disabled),
          }),
        });
        closeLabelModal();
        if (!label) showToast(t('labelClearedToast'));
        else if (res.synced_to_overleaf) showToast(t('labelSyncedToast', { label }));
        else showToast(t('labelSavedToast', { label }));
        await loadSnapshotsAndInit();
      }
    } catch (err) {
      showToast(t('actionFailed', { msg: err.message }));
    } finally {
      labelSaveBtn.disabled = false;
    }
  });

  // ---------------------------------------------------------------------------
  // Event Bindings & Keyboard Shortcuts (B, Alt, Esc)
  // ---------------------------------------------------------------------------
  baseSelect.addEventListener('change', () => {
    state.baseId = baseSelect.value;
    loadDiff().catch((e) => showToast(e.message));
  });

  headSelect.addEventListener('change', () => {
    state.headId = headSelect.value;
    loadDiff().catch((e) => showToast(e.message));
  });

  swapBtn.addEventListener('click', () => {
    const tmp = state.baseId;
    state.baseId = state.headId;
    state.headId = tmp;
    loadDiff().catch((e) => showToast(e.message));
  });

  labelBtn.addEventListener('click', openLabelModal);
  labelModalClose.addEventListener('click', closeLabelModal);
  labelCancelBtn.addEventListener('click', closeLabelModal);
  labelModalBackdrop.addEventListener('click', (e) => {
    if (e.target === labelModalBackdrop) closeLabelModal();
  });

  if (demoResetBtn) {
    demoResetBtn.addEventListener('click', () => {
      resetDemoSandbox().catch((e) => showToast(e.message));
    });
  }

  boxModeBtn.addEventListener('click', () => setBoxMode(!state.boxMode));
  boxModeExitBtn.addEventListener('click', () => setBoxMode(false));

  lightboxClose.addEventListener('click', () => lightboxBackdrop.classList.add('old-hidden'));
  lightboxBackdrop.addEventListener('click', (e) => {
    if (e.target === lightboxBackdrop) lightboxBackdrop.classList.add('old-hidden');
  });

  zoomSelect.addEventListener('change', () => {
    setZoom(parseFloat(zoomSelect.value) || 1, { immediateRedraw: true, showFeedback: true });
  });

  function isZoomBlockedByOverlay(target) {
    if (!lightboxBackdrop.classList.contains('old-hidden')) return true;
    if (!labelModalBackdrop.classList.contains('old-hidden')) return true;
    if (target instanceof Element && target.closest('#lightboxBackdrop')) return true;
    return false;
  }

  window.addEventListener(
    'wheel',
    (ev) => {
      if (!(ev.ctrlKey || ev.metaKey)) return;
      if (isZoomBlockedByOverlay(ev.target)) return;

      ev.preventDefault();

      let dy = ev.deltaY;
      if (ev.deltaMode === 1) dy *= 33;
      else if (ev.deltaMode === 2) dy *= 120;
      if (!Number.isFinite(dy) || dy === 0) return;

      if (wheelZoomResetTimer) clearTimeout(wheelZoomResetTimer);
      wheelZoomResetTimer = setTimeout(() => {
        wheelZoomResetTimer = null;
        wheelZoomAccum = 0;
      }, WHEEL_ZOOM_RESET_MS);

      const anchorPoint = { clientX: ev.clientX, clientY: ev.clientY };

      if (Math.abs(dy) >= WHEEL_ZOOM_THRESHOLD) {
        wheelZoomAccum = 0;
        stepZoom(dy < 0 ? 1 : -1, {
          anchorPoint,
          immediateRedraw: false,
          showFeedback: true,
        });
        return;
      }

      const now = performance.now();
      if (now - lastTrackpadStepAt < TRACKPAD_STEP_COOLDOWN_MS) return;
      if (wheelZoomAccum !== 0 && Math.sign(wheelZoomAccum) !== Math.sign(dy)) {
        wheelZoomAccum = 0;
      }
      wheelZoomAccum += dy;

      if (Math.abs(wheelZoomAccum) >= WHEEL_ZOOM_THRESHOLD) {
        const dir = wheelZoomAccum < 0 ? 1 : -1;
        wheelZoomAccum = 0;
        lastTrackpadStepAt = now;
        stepZoom(dir, {
          anchorPoint,
          immediateRedraw: false,
          showFeedback: true,
        });
      }
    },
    { passive: false }
  );

  // Safari native trackpad pinch-to-zoom fallback
  window.addEventListener(
    'gesturestart',
    (ev) => {
      if (isZoomBlockedByOverlay(ev.target)) return;
      ev.preventDefault();
      gestureStartZoom = state.zoom;
    },
    { passive: false }
  );
  window.addEventListener(
    'gesturechange',
    (ev) => {
      if (isZoomBlockedByOverlay(ev.target)) return;
      ev.preventDefault();
      if (gestureStartZoom && typeof ev.scale === 'number' && ev.scale > 0) {
        setZoom(gestureStartZoom * ev.scale, {
          anchorPoint:
            Number.isFinite(ev.clientX) && Number.isFinite(ev.clientY)
              ? { clientX: ev.clientX, clientY: ev.clientY }
              : null,
          immediateRedraw: false,
          showFeedback: true,
        });
      }
    },
    { passive: false }
  );
  window.addEventListener('gestureend', () => {
    gestureStartZoom = null;
  });

  langBtn.addEventListener('click', () => {
    state.lang = state.lang === 'zh' ? 'en' : 'zh';
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, state.lang);
    } catch (_) {}
    applyStaticI18n();
    renderSnapshotSelectors();
    renderSummaryAndDots();
    renderCommentsDrawer();
    renderTexDiffDrawer();
  });

  drawerToggleBtn.addEventListener('click', () => setDrawerOpen(!state.drawerOpen));
  prevChangeBtn.addEventListener('click', () =>
    jumpToChangeIndex(state.changeCursor <= 0 ? state.changeAnchors.length - 1 : state.changeCursor - 1)
  );
  nextChangeBtn.addEventListener('click', () => jumpToChangeIndex(state.changeCursor + 1));

  syncScrollChk.addEventListener('change', () => { state.syncScroll = syncScrollChk.checked; });
  showDiffChk.addEventListener('change', () => { state.showDiff = showDiffChk.checked; applyLayerToggles(); });
  showCommentsChk.addEventListener('change', () => { state.showComments = showCommentsChk.checked; applyLayerToggles(); });
  showVisualChk.addEventListener('change', () => { state.showVisual = showVisualChk.checked; applyLayerToggles(); });
  mineOnlyChk.addEventListener('change', () => {
    state.mineOnly = mineOnlyChk.checked;
    loadSnapshotsAndInit();
  });

  texDiffBtn.addEventListener('click', () => {
    setDrawerOpen(true);
    setActiveTab('tex');
  });
  tabCommentsBtn.addEventListener('click', () => setActiveTab('comments'));
  tabTexBtn.addEventListener('click', () => setActiveTab('tex'));

  commentFilterBar.addEventListener('click', (e) => {
    const btn = e.target.closest('.old-filter-chip');
    if (!btn) return;
    state.commentFilter = btn.dataset.filter || 'all';
    renderCommentsDrawer();
  });

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !isZoomBlockedByOverlay(e.target)) {
      const isZoomIn =
        e.key === '=' ||
        e.key === '+' ||
        e.code === 'NumpadAdd' ||
        (!e.shiftKey && e.code === 'Equal');
      const isZoomOut =
        (!e.shiftKey && (e.key === '-' || e.code === 'Minus')) ||
        e.code === 'NumpadSubtract';
      const isZoomReset =
        !e.shiftKey && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0');

      if (isZoomIn) {
        e.preventDefault();
        stepZoom(1, { immediateRedraw: false, showFeedback: true });
        return;
      }
      if (isZoomOut) {
        e.preventDefault();
        stepZoom(-1, { immediateRedraw: false, showFeedback: true });
        return;
      }
      if (isZoomReset) {
        e.preventDefault();
        setZoom(1, { immediateRedraw: true, showFeedback: true });
        return;
      }
    }
    if (e.key === 'Alt' && state.canWrite && !isEditableTarget(e.target)) {
      panesWrap.classList.add('old-alt-box');
    }
    if (e.key === 'Escape') {
      if (!lightboxBackdrop.classList.contains('old-hidden')) {
        lightboxBackdrop.classList.add('old-hidden');
        return;
      }
      if (!labelModalBackdrop.classList.contains('old-hidden')) {
        closeLabelModal();
        return;
      }
      if (state.composerOpen) {
        closeComposer();
        return;
      }
      if (state.draftBoxEl) {
        clearDraftBox();
        return;
      }
      if (!selectionBar.classList.contains('old-hidden')) {
        hideSelectionBar();
        return;
      }
      if (state.boxMode) {
        setBoxMode(false);
      }
      return;
    }
    if (
      (e.key === 'b' || e.key === 'B') &&
      !e.ctrlKey &&
      !e.metaKey &&
      !e.altKey &&
      state.canWrite &&
      !isEditableTarget(e.target) &&
      labelModalBackdrop.classList.contains('old-hidden') &&
      lightboxBackdrop.classList.contains('old-hidden')
    ) {
      e.preventDefault();
      setBoxMode(!state.boxMode);
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'Alt') {
      panesWrap.classList.remove('old-alt-box');
    }
  });

  window.addEventListener('blur', () => {
    panesWrap.classList.remove('old-alt-box');
  });

  window.addEventListener('resize', () => {
    clampActiveComposerToViewport();
    scheduleResponsiveRelayout();
  });

  // Re-render sharp PDF canvases when moving across displays with different DPI / scaling
  let dprMql = null;
  let lastObservedDpr = Math.max(window.devicePixelRatio || 1, 1);
  function watchDevicePixelRatio() {
    if (typeof window.matchMedia !== 'function') return;
    if (dprMql) {
      try {
        dprMql.removeEventListener('change', onDprChange);
      } catch (_) {}
    }
    lastObservedDpr = Math.max(window.devicePixelRatio || 1, 1);
    dprMql = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
    try {
      dprMql.addEventListener('change', onDprChange, { once: true });
    } catch (_) {}
  }
  function onDprChange() {
    const nextDpr = Math.max(window.devicePixelRatio || 1, 1);
    watchDevicePixelRatio();
    if (Math.abs(nextDpr - lastObservedDpr) > 0.001 || true) {
      lastObservedDpr = nextDpr;
      rerenderForScaleChange();
    }
  }
  watchDevicePixelRatio();

  // Automation / debugging handle
  window.__overleafDiff = {
    getState: () => {
      const countRendered = (side, mode) => {
        let n = 0;
        for (const rec of state.pageRecords[side].values()) {
          if (rec.mode === mode) n += 1;
        }
        return n;
      };
      return {
        demoMode: isDemoMode,
        totalDemoCommentCount: isDemoMode ? state.demoComments.length : null,
        projectId: state.projectId,
        projectName: state.projectName,
        lang: state.lang,
        canWrite: state.canWrite,
        boxMode: state.boxMode,
        zoom: state.zoom,
        zoomLevels: [...ZOOM_LEVELS],
        pdfJsVersion: state.pdfJsVersion,
        snapshotCount: state.snapshots.length,
        snapshots: state.snapshots,
        baseId: state.baseId,
        headId: state.headId,
        summary: state.diff ? state.diff.summary : null,
        baseCommentCount: state.diff ? (state.diff.base_comments || []).length : 0,
        headCommentCount: state.diff ? (state.diff.head_comments || []).length : 0,
        resolvedBetweenCount: state.diff ? (state.diff.resolved_between || []).length : 0,
        basePdfJsPages: countRendered('base', 'pdfjs'),
        headPdfJsPages: countRendered('head', 'pdfjs'),
        baseCanvasCount: basePagesEl.querySelectorAll('canvas.old-page-canvas').length,
        headCanvasCount: headPagesEl.querySelectorAll('canvas.old-page-canvas').length,
        baseTextSpanCount: basePagesEl.querySelectorAll('.textLayer span').length,
        headTextSpanCount: headPagesEl.querySelectorAll('.textLayer span').length,
        historyAvailable: Boolean(state.history && state.history.available),
        activeTab: state.activeTab,
        mineOnly: state.mineOnly,
        composerOpen: state.composerOpen,
        composerIdle: state.composerIdle,
        composerPinned: Boolean(state.composerPin && state.composerPin.pinned),
        composerPin: { ...state.composerPin },
        composerRefCount: state.composerRefs.length,
      };
    },
    selectSnapshots: async (baseId, headId) => {
      state.baseId = baseId;
      state.headId = headId;
      await loadDiff();
    },
    setBoxMode,
    setZoom,
    stepZoom,
    openTab: (tab) => {
      setDrawerOpen(true);
      setActiveTab(tab);
    },
    jumpToChangeIndex,
    resetDemo: resetDemoSandbox,
    reload: loadSnapshotsAndInit,
  };

  loadSnapshotsAndInit();
})();
