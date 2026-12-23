(() => {
  'use strict';

  const API_BASE = '/_annotator/api';
  const LANG_STORAGE_KEY = 'ola:lang:v1';
  const ISOLATION_STORAGE_PREFIX = 'ola:isolation:v1:';

  const I18N = {
    en: {
      pageTitle: 'PDF Version Diff',
      backToOverleaf: '← Overleaf',
      baseTag: 'BASE',
      headTag: 'HEAD',
      swapTitle: 'Swap Base and Head versions',
      labelBtn: 'Label',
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
      replyPlaceholder: 'Write a reply… (Enter to send)',
      sendBtn: 'Send',
      cancelBtn: 'Cancel',
      resolvedToast: 'Marked {id} resolved',
      reopenedToast: 'Reopened {id}',
      replyAddedToast: 'Replied to {id}',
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
      baseTag: '旧版',
      headTag: '新版',
      swapTitle: '对调旧版与新版',
      labelBtn: '打标签',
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
      replyPlaceholder: '输入追评内容…（Enter 发送）',
      sendBtn: '发送',
      cancelBtn: '取消',
      resolvedToast: '已解决 {id}',
      reopenedToast: '已重新打开 {id}',
      replyAddedToast: '已回复 {id}',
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

  const params = new URLSearchParams(window.location.search);
  const projectId = (params.get('project') || '').trim();

  const state = {
    projectId,
    projectName: '',
    lang: detectLang(),
    canWrite: true,
    currentUser: null,
    snapshots: [],
    history: { available: false, labels: [], updates: [], latest_version: null },
    baseId: (params.get('base') || '').trim() || null,
    headId: (params.get('head') || '').trim() || null,
    diff: null,
    syncScroll: true,
    showDiff: true,
    showComments: true,
    showVisual: false,
    mineOnly: loadInitialMine(projectId),
    zoom: 1,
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
  const projectTitleEl = $('projectTitle');
  const baseLabelTag = $('baseLabelTag');
  const headLabelTag = $('headLabelTag');
  const baseSelect = $('baseSelect');
  const headSelect = $('headSelect');
  const swapBtn = $('swapBtn');
  const labelBtn = $('labelBtn');
  const zoomSelect = $('zoomSelect');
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

  function showToast(msg) {
    const toast = el('div', { className: 'old-toast', text: msg });
    toastWrap.appendChild(toast);
    setTimeout(() => toast.remove(), 3200);
  }

  async function apiJson(path, opts = {}) {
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

  function applyStaticI18n() {
    document.title = `${state.projectName ? `${state.projectName} · ` : ''}${t('pageTitle')}`;
    backToProjectLink.textContent = t('backToOverleaf');
    projectTitleEl.textContent = state.projectName || t('pageTitle');
    baseLabelTag.textContent = t('baseTag');
    headLabelTag.textContent = t('headTag');
    basePaneBadge.textContent = t('baseTag');
    headPaneBadge.textContent = t('headTag');
    swapBtn.title = t('swapTitle');
    labelBtn.textContent = t('labelBtn');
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
    panesWrap.style.setProperty('--old-page-w', `${Math.round(640 * state.zoom)}px`);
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
    baseDownloadLink.href = baseSnap ? `${API_BASE}/projects/${projectId}/snapshots/${baseSnap.id}/pdf` : '#';
    headDownloadLink.href = headSnap ? `${API_BASE}/projects/${projectId}/snapshots/${headSnap.id}/pdf` : '#';
    labelBtn.disabled = !state.canWrite || state.snapshots.length === 0;
    if (!state.canWrite) labelBtn.title = t('readOnlyHint');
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

  baseScroll.addEventListener('scroll', () => syncScrollBetween(baseScroll, headScroll, 'base'), { passive: true });
  headScroll.addEventListener('scroll', () => syncScrollBetween(headScroll, baseScroll, 'head'), { passive: true });

  // ---------------------------------------------------------------------------
  // Render Pages + Diff Layer + Comments Layer
  // ---------------------------------------------------------------------------
  function setupLazyObserver(rootEl) {
    return new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const stage = entry.target;
          const img = stage.querySelector('img.old-page-img[data-src]');
          if (img) {
            const src = img.dataset.src;
            if (src && !img.getAttribute('src')) {
              img.src = src;
            }
          }
          obs.unobserve(stage);
        }
      },
      { root: rootEl, rootMargin: '480px 0px' }
    );
  }

  function renderSidePages(side, snap, diffRectsByPage, visualDiffsByPage, comments, containerEl, scrollEl) {
    containerEl.textContent = '';
    if (!snap) return;

    const obs = setupLazyObserver(scrollEl);
    if (side === 'base') {
      if (baseObserver) baseObserver.disconnect();
      baseObserver = obs;
    } else {
      if (headObserver) headObserver.disconnect();
      headObserver = obs;
    }

    const commentsByPage = new Map();
    for (const c of comments || []) {
      if (!c.bbox || !c.page) continue;
      if (!commentsByPage.has(c.page)) commentsByPage.set(c.page, []);
      commentsByPage.get(c.page).push(c);
    }

    const totalPages = Math.max(1, Number(snap.page_count || 0));
    for (let p = 1; p <= totalPages; p++) {
      const pKey = String(p);
      const rects = (diffRectsByPage && diffRectsByPage[pKey]) || [];
      const visRects = (visualDiffsByPage && visualDiffsByPage[pKey]) || [];
      const pageComments = commentsByPage.get(p) || [];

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

      const placeholder = el('div', { className: 'old-page-placeholder', text: t('pageLabel', { p }) });
      const imgUrl = `${API_BASE}/projects/${projectId}/snapshots/${snap.id}/pages/${p}.png?dpi=180`;
      const img = el('img', {
        className: 'old-page-img old-hidden',
        alt: t('pageLabel', { p }),
        dataset: { src: imgUrl, page: String(p) },
        onLoad: () => {
          placeholder.remove();
          img.classList.remove('old-hidden');
        },
      });

      // Layer 1: Diff highlights (z-index: 5, pointer-events: none)
      const diffLayer = el('div', { className: 'old-diff-layer', dataset: { testid: `old-diff-layer-${side}-${p}` } });
      for (const r of rects) {
        diffLayer.appendChild(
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
        diffLayer.appendChild(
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

      // Layer 2: Comment boxes (z-index: 10, smaller boxes on top)
      const commentsLayer = el('div', { className: 'old-comments-layer' });
      const sortedCmts = [...pageComments].sort((a, b) => {
        const areaA = (a.bbox.w || 0) * (a.bbox.h || 0);
        const areaB = (b.bbox.w || 0) * (b.bbox.h || 0);
        return areaB - areaA;
      });
      sortedCmts.forEach((c, idx) => {
        const isResolved = c.status === 'resolved';
        const isPrivate = c.visibility === 'private';
        const tagText = isResolved ? `✓ ${c.short_id}` : c.short_id;
        const pin = el(
          'div',
          {
            className: `old-pin${isResolved ? ' old-pin-resolved' : ''}${isPrivate ? ' old-pin-private' : ''}${state.activeCommentId === c.id ? ' old-pin-active' : ''}`,
            dataset: {
              testid: `old-pin-${side}`,
              commentId: c.id,
              shortId: c.short_id,
              page: String(p),
              side,
            },
            title: `[${c.short_id}] ${c.comment}`,
            style: {
              left: `${(c.bbox.x * 100).toFixed(3)}%`,
              top: `${(c.bbox.y * 100).toFixed(3)}%`,
              width: `${(c.bbox.w * 100).toFixed(3)}%`,
              height: `${(c.bbox.h * 100).toFixed(3)}%`,
              zIndex: String(10 + idx),
            },
            onClick: (e) => {
              e.stopPropagation();
              focusComment(c.id, side, p);
            },
          },
          el('div', { className: 'old-pin-tag', text: tagText })
        );
        commentsLayer.appendChild(pin);
      });

      const stage = el('div', { className: 'old-page-stage' }, placeholder, img, diffLayer, commentsLayer);
      const wrap = el(
        'div',
        { className: 'old-page-wrap', dataset: { page: String(p), side } },
        el(
          'div',
          { className: 'old-page-label' },
          el('span', { text: t('pageLabel', { p }) }),
          el('span', { style: { display: 'flex', gap: '4px' } }, ...labelBadges)
        ),
        stage
      );
      containerEl.appendChild(wrap);
      obs.observe(stage);
    }
  }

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
      const firstRect = (insMap[pKey] && insMap[pKey][0]) || (delMap[pKey] && delMap[pKey][0]) || (visMap[pKey] && visMap[pKey][0]) || null;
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

  function focusComment(commentId, preferredSide, pageNum) {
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
    document.querySelectorAll('.old-card').forEach((n) => {
      n.classList.toggle('old-card-active', n.dataset.commentId === commentId);
    });

    // Scroll matching pane(s) to the comment bbox and sync opposite pane to the same page
    const pinEl =
      document.querySelector(`.old-pin[data-comment-id="${commentId}"][data-side="${preferredSide}"]`) ||
      document.querySelector(`.old-pin[data-comment-id="${commentId}"]`);

    const targetPage = pageNum || (pinEl ? parseInt(pinEl.dataset.page || '1', 10) : 1);
    const yFrac = pinEl ? parseFloat(pinEl.style.top || '15') / 100 : 0.15;

    syncingFrom = 'jump';
    if (syncUnlockTimer) clearTimeout(syncUnlockTimer);
    scrollPaneToPageY(baseScroll, targetPage, yFrac);
    scrollPaneToPageY(headScroll, targetPage, yFrac);
    syncUnlockTimer = setTimeout(() => {
      syncingFrom = null;
    }, 350);

    // Ensure Comments tab is open & scroll card into view
    if (state.drawerOpen && state.activeTab === 'comments') {
      const card = commentsList.querySelector(`.old-card[data-comment-id="${commentId}"]`);
      if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // ---------------------------------------------------------------------------
  // Right Drawer Tab 1: Comments Comparison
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

    // Update filter chip counts & active styling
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
        const sideClass = item.inBase && !item.inHead ? 'old-chip-base' : 'old-chip-head';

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
                  const ep = c.status === 'resolved' ? 'reopen' : 'resolve';
                  await apiJson(`/projects/${projectId}/comments/${c.id}/${ep}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({}),
                  });
                  showToast(t(c.status === 'resolved' ? 'reopenedToast' : 'resolvedToast', { id: c.short_id }));
                  await loadDiff();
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
              await apiJson(`/projects/${projectId}/comments/${c.id}/replies`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ body }),
              });
              state.activeReplyId = null;
              showToast(t('replyAddedToast', { id: c.short_id }));
              await loadDiff();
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
            dataset: { testid: 'old-comment-card', commentId: c.id },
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
    // Expand chunks into tagged lines and collapse large unchanged blocks around context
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
      const res = await apiJson(
        `/projects/${projectId}/history/tex-diff?from_v=${encodeURIComponent(fromV)}&to_v=${encodeURIComponent(toV)}`
      );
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

    // Native Overleaf History Labels timeline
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
  }

  // ---------------------------------------------------------------------------
  // Data Loading
  // ---------------------------------------------------------------------------
  async function loadDiff() {
    if (!state.baseId || !state.headId) return;
    summaryPill.textContent = t('computingDiff');
    renderSnapshotSelectors();
    updateUrlParams();

    const qs = new URLSearchParams({
      base: state.baseId,
      head: state.headId,
      mine: state.mineOnly ? '1' : '0',
    });
    const data = await apiJson(`/projects/${projectId}/diff?${qs.toString()}`);
    state.diff = data;

    // Reset TeX diff cache key when snapshots change
    state.texDiffCacheKey = null;

    applyStaticI18n();
    renderSummaryAndDots();
    renderSidePages(
      'base',
      data.base_snapshot,
      data.deletions_by_page || {},
      data.visual_diffs_by_page || {},
      data.base_comments || [],
      basePagesEl,
      baseScroll
    );
    renderSidePages(
      'head',
      data.head_snapshot,
      data.insertions_by_page || {},
      data.visual_diffs_by_page || {},
      data.head_comments || [],
      headPagesEl,
      headScroll
    );
    applyLayerToggles();
    renderCommentsDrawer();

    const { fromV, toV } = getHistoryVersionPair();
    texDiffBtn.classList.toggle('old-btn-active', Boolean(fromV !== null && toV !== null && fromV !== toV && state.activeTab === 'tex'));
    if (state.activeTab === 'tex') {
      loadTexDiffFiles(true);
    }
  }

  async function loadSnapshotsAndInit() {
    if (!projectId) {
      summaryPill.textContent = t('noProject');
      basePagesEl.appendChild(el('div', { className: 'old-empty-state', text: t('noProject') }));
      return;
    }

    backToProjectLink.href = `/project/${encodeURIComponent(projectId)}`;
    mineOnlyChk.checked = state.mineOnly;
    applyStaticI18n();
    applyLayerToggles();

    try {
      const data = await apiJson(`/projects/${projectId}/snapshots?mine=${state.mineOnly ? '1' : '0'}`);
      state.projectName = data.project_name || projectId;
      state.canWrite = Boolean(data.can_write);
      state.currentUser = data.current_user || null;
      state.snapshots = data.snapshots || [];
      state.history = data.history || { available: false, labels: [], updates: [], latest_version: null };

      applyStaticI18n();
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
    } catch (err) {
      showToast(t('actionFailed', { msg: err.message }));
    } finally {
      labelSaveBtn.disabled = false;
    }
  });

  // ---------------------------------------------------------------------------
  // Event Bindings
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

  lightboxClose.addEventListener('click', () => lightboxBackdrop.classList.add('old-hidden'));
  lightboxBackdrop.addEventListener('click', (e) => {
    if (e.target === lightboxBackdrop) lightboxBackdrop.classList.add('old-hidden');
  });

  zoomSelect.addEventListener('change', () => {
    state.zoom = parseFloat(zoomSelect.value) || 1;
    applyLayerToggles();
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
  prevChangeBtn.addEventListener('click', () => jumpToChangeIndex(state.changeCursor <= 0 ? state.changeAnchors.length - 1 : state.changeCursor - 1));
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
    if (e.key === 'Escape') {
      closeLabelModal();
      lightboxBackdrop.classList.add('old-hidden');
    }
  });

  // Automation / debugging handle
  window.__overleafDiff = {
    getState: () => ({
      projectId: state.projectId,
      projectName: state.projectName,
      lang: state.lang,
      canWrite: state.canWrite,
      snapshotCount: state.snapshots.length,
      snapshots: state.snapshots,
      baseId: state.baseId,
      headId: state.headId,
      summary: state.diff ? state.diff.summary : null,
      baseCommentCount: state.diff ? (state.diff.base_comments || []).length : 0,
      headCommentCount: state.diff ? (state.diff.head_comments || []).length : 0,
      resolvedBetweenCount: state.diff ? (state.diff.resolved_between || []).length : 0,
      historyAvailable: Boolean(state.history && state.history.available),
      activeTab: state.activeTab,
      mineOnly: state.mineOnly,
    }),
    selectSnapshots: async (baseId, headId) => {
      state.baseId = baseId;
      state.headId = headId;
      await loadDiff();
    },
    openTab: (tab) => {
      setDrawerOpen(true);
      setActiveTab(tab);
    },
    jumpToChangeIndex,
    reload: loadSnapshotsAndInit,
  };

  loadSnapshotsAndInit();
})();
