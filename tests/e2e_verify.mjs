import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright-core';

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TESTS_DIR, '..');

const BASE_URL = (process.env.OVERLEAF_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
const REVIEWER_EMAIL = process.env.REVIEWER_EMAIL || 'reviewer@example.test';
const REVIEWER_PASS = process.env.REVIEWER_PASS || 'ChangeMeReviewer123!';
const OUTSIDER_EMAIL = process.env.OUTSIDER_EMAIL || 'outsider@example.test';
const OUTSIDER_PASS = process.env.OUTSIDER_PASS || 'ChangeMeOutsider123!';
const DEMO_PROJECT_NAME = process.env.DEMO_PROJECT_NAME || 'Visual-Grounded Review Demo';

const DEMO_ZIP = path.join(TESTS_DIR, 'demo_paper.zip');
const CLI_BIN = path.join(REPO_ROOT, 'cli', 'ol-comments');
const OLS_CLI_BIN = path.join(REPO_ROOT, 'cli', 'ols-comments');

function resolveChromiumPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  for (const candidate of ['/snap/bin/chromium', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome']) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return undefined;
}

function log(msg) {
  console.log(`[E2E] ${msg}`);
}

async function login(page, email, password) {
  await page.goto(`${BASE_URL}/login`, { waitUntil: 'networkidle' });
  if (page.url().includes('/project')) {
    log(`Already logged in as ${email}`);
    return;
  }
  await page.locator('input[name="email"], input[type="email"]').first().fill(email);
  await page.locator('input[name="password"], input[type="password"]').first().fill(password);
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL(/\/project/, { timeout: 20000 });
  log(`Logged in as ${email} -> ${page.url()}`);
}

async function ensureDemoProject(page) {
  const existing = await page.evaluate(async () => {
    const r = await fetch('/user/projects', { headers: { Accept: 'application/json' } });
    return r.json();
  });
  const found = (existing.projects || []).find(
    (p) =>
      p.name === DEMO_PROJECT_NAME ||
      (p.name || '').startsWith('Visual-Grounded Review Workflows')
  );
  if (found) {
    if (found.name !== DEMO_PROJECT_NAME) {
      await page.goto(`${BASE_URL}/project`, { waitUntil: 'networkidle' });
      await page.evaluate(
        async ({ projectId, newName }) => {
          const csrf = document.querySelector('meta[name="ol-csrfToken"]')?.content || '';
          await fetch(`/project/${projectId}/rename`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Csrf-Token': csrf },
            body: JSON.stringify({ newProjectName: newName }),
          });
        },
        { projectId: found._id, newName: DEMO_PROJECT_NAME }
      );
    }
    log(`Found existing demo project: ${found._id}`);
    return found._id;
  }

  if (!fs.existsSync(DEMO_ZIP)) {
    log('Generating demo_paper.zip via make_demo_project.py...');
    execFileSync('python3', [path.join(TESTS_DIR, 'make_demo_project.py')], { stdio: 'inherit' });
  }
  log('Uploading demo_paper.zip as new Overleaf project...');
  await page.goto(`${BASE_URL}/project`, { waitUntil: 'networkidle' });

  const zipB64 = fs.readFileSync(DEMO_ZIP).toString('base64');
  const uploadRes = await page.evaluate(
    async ({ b64, projectName }) => {
      const csrf = document.querySelector('meta[name="ol-csrfToken"]')?.content || '';
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const blob = new Blob([bin], { type: 'application/zip' });
      const fd = new FormData();
      fd.append('name', `${projectName}.zip`);
      fd.append('type', 'application/zip');
      fd.append('qqfile', blob, `${projectName}.zip`);
      const resp = await fetch('/project/new/upload', {
        method: 'POST',
        headers: { 'X-Csrf-Token': csrf },
        body: fd,
      });
      return { status: resp.status, body: await resp.json() };
    },
    { b64: zipB64, projectName: DEMO_PROJECT_NAME }
  );

  assert.equal(uploadRes.status, 200, `Upload failed: ${JSON.stringify(uploadRes)}`);
  const pid = uploadRes.body.project_id;
  log(`Uploaded demo project: ${pid}`);
  return pid;
}

async function run() {
  const browser = await chromium.launch({
    executablePath: resolveChromiumPath(),
    headless: true,
    args: ['--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'],
  });

  const consoleErrors = [];
  const pageErrors = [];

  try {
    // -----------------------------------------------------------------------
    // 1. Login as Reviewer, Open Project (1x DPR context for realistic desktop + 65% zoom test!)
    // -----------------------------------------------------------------------
    const reviewerCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      locale: 'en-US',
    });
    const page = await reviewerCtx.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    await login(page, REVIEWER_EMAIL, REVIEWER_PASS);
    const projectId = await ensureDemoProject(page);

    // Track GET /comments calls & POST /comments latencies!
    let getCommentsCallsDuringSubmit = 0;
    let trackingSubmitGets = false;
    const postTimings = [];

    page.on('request', (req) => {
      if (
        trackingSubmitGets &&
        req.method() === 'GET' &&
        req.url().includes(`/_annotator/api/projects/${projectId}/comments`)
      ) {
        getCommentsCallsDuringSubmit += 1;
      }
    });
    page.on('response', async (res) => {
      if (
        res.request().method() === 'POST' &&
        res.url().endsWith(`/_annotator/api/projects/${projectId}/comments`)
      ) {
        const timing = res.request().timing();
        const totalMs =
          timing && timing.responseEnd > 0
            ? Math.round(timing.responseEnd - Math.max(0, timing.requestStart))
            : null;
        postTimings.push({ status: res.status(), totalMs });
      }
    });

    await page.addInitScript(() => {
      window.__cspViolations = [];
      document.addEventListener('securitypolicyviolation', (e) => {
        window.__cspViolations.push({
          violatedDirective: e.violatedDirective,
          blockedURI: e.blockedURI,
        });
      });
    });

    log(`Opening project IDE: ${BASE_URL}/project/${projectId}`);
    await page.goto(`${BASE_URL}/project/${projectId}`, { waitUntil: 'domcontentloaded' });
    await page.evaluate((pid) => {
      localStorage.removeItem('ola:boxMode:v1');
      localStorage.removeItem('ola:lang:v1');
      localStorage.removeItem('ola:hideOverlays:v1');
      localStorage.removeItem(`ola:isolation:v1:${pid}`);
      sessionStorage.removeItem('ola:composerPin:v1');
    }, projectId);

    await page.waitForSelector('[data-testid="ola-launcher"]', { state: 'visible', timeout: 25000 });
    await page.waitForSelector('.pdfViewer .page[data-page-number="1"] canvas', { timeout: 60000 });
    await page.waitForSelector('.pdfViewer .page[data-page-number="1"] .textLayer span', { timeout: 30000 });
    await page.waitForSelector('[data-testid="ola-pdf-box-btn"]', { timeout: 15000 });
    await page.waitForTimeout(1500);

    const initCheck = await page.evaluate(() => {
      const script = document.querySelector('script[src="/_annotator/static/overlay.js"]');
      const pages = document.querySelectorAll('.pdfViewer .page[data-page-number]');
      const canvas1 = document.querySelector('.pdfViewer .page[data-page-number="1"] canvas');
      return {
        scriptLoaded: Boolean(script),
        hasNonceAttr: script ? script.hasAttribute('nonce') : false,
        pageCount: pages.length,
        canvas1Size: canvas1 ? { w: canvas1.width, h: canvas1.height, cssW: Math.round(canvas1.getBoundingClientRect().width) } : null,
        annotatorState: window.__overleafAnnotator?.getState(),
        csp: window.__cspViolations || [],
      };
    });
    log(`Init check (1x DPR): ${JSON.stringify(initCheck)}`);
    assert(initCheck.scriptLoaded && initCheck.hasNonceAttr, 'overlay.js nonce check failed');
    assert(initCheck.pageCount >= 2, `Expected >=2 pages, got ${initCheck.pageCount}`);
    assert.equal(initCheck.csp.length, 0, `CSP violations: ${JSON.stringify(initCheck.csp)}`);

    // Clean leftover comments
    const existingComments = await page.evaluate(async (pid) => {
      const r = await fetch(`/_annotator/api/projects/${pid}/comments?status=all`);
      return r.json();
    }, projectId);
    for (const c of existingComments.comments || []) {
      await page.evaluate(
        async ({ pid, cid }) => {
          await fetch(`/_annotator/api/projects/${pid}/comments/${cid}`, { method: 'DELETE' });
        },
        { pid: projectId, cid: c.id }
      );
    }
    await page.evaluate(() => window.__overleafAnnotator.refreshComments());
    await page.waitForTimeout(300);

    // -----------------------------------------------------------------------
    // 2. Test Smart Non-Text PDF Drag (NO button click!) + Low-Zoom 65% HD 260 DPI Upgrade + 1280x1707 Ref Image + Optimistic UI!
    // -----------------------------------------------------------------------
    log('Zooming PDF to ~65% to verify low-zoom HD 260 DPI crop upgrade + Smart Non-Text Drag...');
    // Zoom out via Overleaf's zoom-out button until page CSS width is around 420-520px (~65-75%)
    const zoomOutBtn = page.locator('.pdfjs-zoom-controls button[aria-label*="Zoom out"], .pdfjs-zoom-controls button[title*="Zoom out"]').first();
    for (let i = 0; i < 3; i++) {
      if (await zoomOutBtn.isVisible().catch(() => false)) {
        await zoomOutBtn.click();
        await page.waitForTimeout(250);
      }
    }
    const lowZoomCanvas = await page.evaluate(() => {
      const c = document.querySelector('.pdfViewer .page[data-page-number="1"] canvas');
      return c ? { w: c.width, h: c.height, cssW: Math.round(c.getBoundingClientRect().width) } : null;
    });
    log(`Low-zoom canvas dimensions: ${JSON.stringify(lowZoomCanvas)}`);

    // Ensure boxMode is OFF!
    let st = await page.evaluate(() => window.__overleafAnnotator.getState());
    assert.equal(st.boxMode, false, 'boxMode should be OFF before smart non-text drag test');

    // Find a guaranteed non-text point inside Figure 1 area on Page 1 (no .textLayer span covering it!)
    const figBoxCoords = await page.evaluate(() => {
      const pageEl = document.querySelector('.pdfViewer .page[data-page-number="1"]');
      const r = pageEl.getBoundingClientRect();
      const spans = Array.from(pageEl.querySelectorAll('.textLayer span'))
        .filter((s) => (s.textContent || '').trim().length > 0)
        .map((s) => s.getBoundingClientRect());
      const hitsText = (x, y) =>
        spans.some((sr) => x >= sr.left - 3 && x <= sr.right + 3 && y >= sr.top - 3 && y <= sr.bottom + 3);

      // Search around Figure 1 center (y = 0.52..0.78) for a clean non-text starting point
      let startX = r.left + r.width * 0.14;
      let startY = r.top + r.height * 0.56;
      for (let fy = 0.54; fy <= 0.75; fy += 0.03) {
        const tx = r.left + r.width * 0.14;
        const ty = r.top + r.height * fy;
        if (!hitsText(tx, ty)) {
          startX = tx;
          startY = ty;
          break;
        }
      }
      return {
        startX,
        startY,
        endX: r.left + r.width * 0.86,
        endY: Math.min(r.bottom - 20, startY + r.height * 0.22),
        startedOnText: hitsText(startX, startY),
      };
    });
    log(`Smart drag coordinates (boxMode=false): ${JSON.stringify(figBoxCoords)}`);
    assert.equal(figBoxCoords.startedOnText, false, 'Expected non-text starting point on Figure 1');

    // Drag directly WITHOUT clicking toolbar button!
    await page.mouse.move(figBoxCoords.startX, figBoxCoords.startY);
    await page.mouse.down();
    await page.mouse.move(figBoxCoords.endX, figBoxCoords.endY, { steps: 10 });
    await page.mouse.up();

    await page.waitForSelector('[data-testid="ola-composer"]', { timeout: 5000 });
    log('Smart non-text PDF drag automatically opened box composer without clicking toolbar button!');

    // Verify preview uses blob: ObjectURL (not slow data: URL)
    const previewSrc = await page.locator('.ola-composer-crop-wrap img').getAttribute('src');
    assert(previewSrc && previewSrc.startsWith('blob:'), `Expected blob: ObjectURL preview, got ${previewSrc?.slice(0, 30)}`);

    // Test Chinese IME composition guard
    const ta = page.locator('[data-testid="ola-composer-textarea"]');
    await ta.fill('测试拼音');
    await ta.evaluate((el) => {
      el.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
      el.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true, cancelable: true })
      );
    });
    await page.waitForTimeout(200);
    assert.equal(await page.locator('[data-testid="ola-composer"]').count(), 1, 'IME Enter must not submit');
    await ta.evaluate((el) => el.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
    await page.waitForTimeout(40);

    // Paste a real 1280x1707 reference image via Ctrl+V!
    await ta.evaluate(async (el) => {
      const c = document.createElement('canvas');
      c.width = 1280;
      c.height = 1707;
      const ctx = c.getContext('2d');
      const grad = ctx.createLinearGradient(0, 0, 1280, 1707);
      grad.addColorStop(0, '#0ea5e9');
      grad.addColorStop(0.5, '#6366f1');
      grad.addColorStop(1, '#10b981');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1280, 1707);
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 40; i++) {
        ctx.fillRect((i * 97) % 1100, (i * 131) % 1500, 140, 90);
      }
      const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
      const file = new File([blob], 'photo-1280x1707.png', { type: 'image/png' });
      const dt = new DataTransfer();
      dt.items.add(file);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForSelector('.ola-ref-thumb img', { timeout: 3000 });
    await page.waitForTimeout(250); // simulate normal typing pause while ref compresses & context builds in idle!

    await ta.fill('低缩放 65% 下直接圈图 + 1280x1707 参考图测试：请调大 Figure 1 字体并增加箭头留白');

    // Enable Optimistic UI check: ZERO extra GET /comments allowed on submit!
    getCommentsCallsDuringSubmit = 0;
    trackingSubmitGets = true;
    const uiSubmitStart = Date.now();
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="ola-composer"]', { state: 'detached', timeout: 3000 });
    const uiCloseMs = Date.now() - uiSubmitStart;
    log(`Optimistic UI composer close time: ${uiCloseMs}ms`);
    assert(uiCloseMs < 150, `Expected near-instant optimistic UI close (<150ms), took ${uiCloseMs}ms`);

    await page.evaluate(() => window.__overleafAnnotator.waitForPending());
    trackingSubmitGets = false;
    await page.waitForTimeout(100);
    assert.equal(getCommentsCallsDuringSubmit, 0, `Optimistic UI must NOT trigger extra GET /comments (got ${getCommentsCallsDuringSubmit})`);
    log(`Optimistic UI verified: 0 extra GET /comments! POST timing: ${JSON.stringify(postTimings[postTimings.length - 1])}`);

    // Verify HD 260 DPI crop upgrade at low zoom (65%)!
    const afterPdfRegion = await page.evaluate(async (pid) => {
      const r = await fetch(`/_annotator/api/projects/${pid}/comments?status=open`);
      return r.json();
    }, projectId);
    const pdfRegComment = afterPdfRegion.comments.find((c) => c.target_type === 'pdf_region');
    assert(pdfRegComment && pdfRegComment.crop_url, 'pdf_region comment missing');
    assert(pdfRegComment.context_asset.endsWith('.jpg'), `Expected JPEG context asset, got ${pdfRegComment.context_asset}`);
    assert(pdfRegComment.ref_images.length === 1 && pdfRegComment.ref_images[0].filename.endsWith('.jpg'), `Expected 1 JPEG ref image, got ${JSON.stringify(pdfRegComment.ref_images)}`);
    assert(
      Math.max(pdfRegComment.ref_images[0].width, pdfRegComment.ref_images[0].height) <= 1600,
      `Ref image should be resized <=1600px, got ${pdfRegComment.ref_images[0].width}x${pdfRegComment.ref_images[0].height}`
    );

    // Fetch upgraded HD crop & inspect pixel dimensions via Pillow!
    const hdCropB64 = await page.evaluate(async (url) => {
      const r = await fetch(url);
      const buf = new Uint8Array(await r.arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
      return btoa(s);
    }, pdfRegComment.crop_url);
    const hdCropPath = path.join(TESTS_DIR, 'sample_hd_crop_65zoom.png');
    fs.writeFileSync(hdCropPath, Buffer.from(hdCropB64, 'base64'));

    const hdDims = JSON.parse(
      execFileSync(
        'python3',
        [
          '-c',
          `import json, sys; from PIL import Image
with Image.open(sys.argv[1]) as im:
    print(json.dumps({"w": im.size[0], "h": im.size[1], "format": im.format}))`,
          hdCropPath,
        ],
        { encoding: 'utf8' }
      )
    );
    const rawCanvasCropW = Math.round(lowZoomCanvas.w * pdfRegComment.bbox.w);
    log(`65%-zoom HD Crop dims: ${hdDims.w}x${hdDims.h} (vs raw 65% canvas crop ~${rawCanvasCropW}px wide!)`);
    assert(hdDims.w >= 1100 && hdDims.w > rawCanvasCropW * 2, `Expected pypdfium2 260 DPI HD crop (>1100px & >2x raw canvas ${rawCanvasCropW}px), got ${hdDims.w}x${hdDims.h}`);

    // -----------------------------------------------------------------------
    // 2b. Direct Server Benchmark with Real 1280x1707 Reference Photo (< 200ms target!)
    // -----------------------------------------------------------------------
    log('Benchmarking direct POST latency with 1280x1707 reference image + crop + context...');
    const directBench = await page.evaluate(async ({ pid, buildFp, projectName }) => {
      const makeBlob = (w, h, mime, q) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        const g = ctx.createLinearGradient(0, 0, w, h);
        g.addColorStop(0, '#1e3a8a');
        g.addColorStop(1, '#10b981');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(40, 40, w - 80, 120);
        return new Promise((res) => c.toBlob(res, mime, q));
      };
      // Build realistic 1280x1707 JPEG ref photo + 700x400 PNG crop + 1200x1600 JPEG context
      const refBlob = await makeBlob(1280, 1707, 'image/jpeg', 0.88);
      const cropBlob = await makeBlob(700, 400, 'image/png');
      const ctxBlob = await makeBlob(1200, 1600, 'image/jpeg', 0.88);

      const runs = [];
      for (let i = 0; i < 3; i++) {
        const fd = new FormData();
        fd.append(
          'payload',
          JSON.stringify({
            target_type: 'pdf_region',
            comment: `Latency benchmark run ${i + 1}`,
            project_name: projectName,
            page: 1,
            build_fingerprint: buildFp,
            bbox: { x: 0.15, y: 0.5, w: 0.5, h: 0.2 },
          })
        );
        fd.append('crop_image', cropBlob, 'crop.png');
        fd.append('context_image', ctxBlob, 'context.jpg');
        fd.append('ref_images', refBlob, 'ref_1280x1707.jpg');

        const t0 = performance.now();
        const resp = await fetch(`/_annotator/api/projects/${pid}/comments`, { method: 'POST', body: fd });
        const body = await resp.json();
        const elapsed = Math.round((performance.now() - t0) * 10) / 10;
        runs.push({ status: resp.status, ms: elapsed, id: body.comment?.id, refSizeKB: Math.round(refBlob.size / 1024) });
        if (body.comment?.id) {
          await fetch(`/_annotator/api/projects/${pid}/comments/${body.comment.id}`, { method: 'DELETE' });
        }
      }
      return runs;
    }, { pid: projectId, buildFp: initCheck.annotatorState.currentBuildFingerprint, projectName: DEMO_PROJECT_NAME });

    log(`1280x1707 ref photo POST benchmark (3 runs): ${JSON.stringify(directBench)}`);
    const medianMs = directBench.map((r) => r.ms).sort((a, b) => a - b)[1];
    assert(medianMs < 200, `Expected <200ms POST latency with 1280x1707 ref image, got median=${medianMs}ms`);

    // -----------------------------------------------------------------------
    // 2c. Test Forced Box Mode Persistence in localStorage & Stays Active After Submit
    // -----------------------------------------------------------------------
    log('Testing forced boxMode localStorage persistence & stays active after submit...');
    await page.locator('[data-testid="ola-pdf-box-btn"]').click();
    await page.waitForSelector('[data-testid="ola-box-banner"]', { timeout: 5000 });
    let storedFlag = await page.evaluate(() => localStorage.getItem('ola:boxMode:v1'));
    assert.equal(storedFlag, '1', 'Expected ola:boxMode:v1 === "1" in localStorage');

    // Reload page -> forced boxMode must persist!
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForSelector('[data-testid="ola-pdf-box-btn"]', { timeout: 20000 });
    await page.waitForSelector('.pdfViewer .page[data-page-number="1"] canvas', { timeout: 45000 });
    await page.waitForSelector('.pdfViewer .page[data-page-number="1"] .ola-page-layer', { timeout: 10000 });
    await page.waitForSelector('[data-testid="ola-box-banner"]', { timeout: 5000 });
    await page.waitForTimeout(400);
    st = await page.evaluate(() => window.__overleafAnnotator.getState());
    assert.equal(st.boxMode, true, 'Forced boxMode must persist across reload via localStorage');

    // Draw a forced box starting right on text & test Composer Header Drag + Viewport Clamp + Pin!
    const p1Rect = await page.locator('.pdfViewer .page[data-page-number="1"]').boundingBox();
    await page.mouse.move(p1Rect.x + p1Rect.width * 0.2, p1Rect.y + p1Rect.height * 0.18);
    await page.mouse.down();
    await page.mouse.move(p1Rect.x + p1Rect.width * 0.78, p1Rect.y + p1Rect.height * 0.28, { steps: 8 });
    await page.mouse.up();
    await page.waitForSelector('[data-testid="ola-composer"]', { timeout: 5000 });

    // --- 2d. Composer Drag + Clamp + Pin (Freeze Position) ---
    log('Testing Composer header drag, viewport clamping, and Pin toggle...');
    const pinBtn = page.locator('[data-testid="ola-composer-pin"]');
    assert.equal(await pinBtn.getAttribute('aria-pressed'), 'false', 'Pin should be OFF by default');

    const headerEl = page.locator('[data-testid="ola-composer-header"]');
    const composerEl = page.locator('[data-testid="ola-composer"]');

    // Drag header far beyond bottom-right viewport edge -> must clamp inside [12, viewport - size - 12]
    let hdrBox = await headerEl.boundingBox();
    await page.mouse.move(hdrBox.x + 40, hdrBox.y + hdrBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(5000, 5000, { steps: 6 });
    await page.mouse.up();
    let clampedBox = await composerEl.boundingBox();
    assert(clampedBox.x + clampedBox.width <= 1440 - 11, `Composer right edge escaped viewport: ${JSON.stringify(clampedBox)}`);
    assert(clampedBox.y + clampedBox.height <= 900 - 11, `Composer bottom edge escaped viewport: ${JSON.stringify(clampedBox)}`);
    assert(clampedBox.x >= 11 && clampedBox.y >= 11, `Composer top/left escaped viewport: ${JSON.stringify(clampedBox)}`);

    // Drag header to a clean left-top target spot ~(96, 96)
    hdrBox = await headerEl.boundingBox();
    const dragDeltaX = 96 - clampedBox.x;
    const dragDeltaY = 96 - clampedBox.y;
    await page.mouse.move(hdrBox.x + 40, hdrBox.y + hdrBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(hdrBox.x + 40 + dragDeltaX, hdrBox.y + hdrBox.height / 2 + dragDeltaY, { steps: 8 });
    await page.mouse.up();

    const movedBox = await composerEl.boundingBox();
    assert(Math.abs(movedBox.x - 96) <= 4 && Math.abs(movedBox.y - 96) <= 4, `Expected composer near (96,96), got (${movedBox.x},${movedBox.y})`);

    // Click Pin button -> must activate Pin WITHOUT dragging/shifting composer, and save to sessionStorage
    await pinBtn.click();
    await page.waitForTimeout(100);
    assert.equal(await pinBtn.getAttribute('aria-pressed'), 'true', 'Pin button should be active');
    const afterPinBox = await composerEl.boundingBox();
    assert(Math.abs(afterPinBox.x - movedBox.x) <= 2 && Math.abs(afterPinBox.y - movedBox.y) <= 2, 'Clicking Pin button must not shift composer');

    const pinnedSession = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ola:composerPin:v1') || 'null'));
    assert(pinnedSession && pinnedSession.pinned === true, `Expected sessionStorage pin state, got ${JSON.stringify(pinnedSession)}`);
    assert(Math.abs(pinnedSession.left - Math.round(movedBox.x)) <= 2 && Math.abs(pinnedSession.top - Math.round(movedBox.y)) <= 2);
    await page.screenshot({ path: path.join(TESTS_DIR, 'screenshot_composer_pinned.png') });
    log(`Composer dragged & pinned at (${pinnedSession.left}, ${pinnedSession.top})!`);

    // --- 2e. Pinned Composer Seamless In-Place Update (Same DOM node + Preserves Draft + Post-Submit Idle State!) ---
    log('Testing pinned Composer seamless in-place update & draft preservation...');
    await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ola-composer"]');
      if (el) el.__sameInstanceMarker = 'pinned-dom-identity-ok';
    });
    const draftSeedText = '未提交草稿文字保留测试';
    await page.locator('[data-testid="ola-composer-textarea"]').fill(draftSeedText);
    const cropSrcBeforeRedraw = await page.locator('.ola-composer-crop-wrap img').getAttribute('src');

    // Redraw a new box on PDF Page 1 while Composer is open & pinned!
    const p1RectRedraw = await page.locator('.pdfViewer .page[data-page-number="1"]').boundingBox();
    await page.mouse.move(p1RectRedraw.x + p1RectRedraw.width * 0.22, p1RectRedraw.y + p1RectRedraw.height * 0.24);
    await page.mouse.down();
    await page.mouse.move(p1RectRedraw.x + p1RectRedraw.width * 0.72, p1RectRedraw.y + p1RectRedraw.height * 0.34, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(
      (prev) => {
        const s = document.querySelector('.ola-composer-crop-wrap img')?.getAttribute('src') || '';
        return Boolean(s && s !== prev);
      },
      cropSrcBeforeRedraw,
      { timeout: 5000 }
    );

    const sameNodeAfterRedraw = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ola-composer"]');
      return {
        exists: Boolean(el),
        marker: el?.__sameInstanceMarker || null,
        draftVal: document.querySelector('[data-testid="ola-composer-textarea"]')?.value || '',
        cropSrc: document.querySelector('.ola-composer-crop-wrap img')?.getAttribute('src') || '',
      };
    });
    assert.equal(sameNodeAfterRedraw.marker, 'pinned-dom-identity-ok', 'Pinned Composer DOM must NOT be destroyed/recreated on redraw!');
    assert.equal(sameNodeAfterRedraw.draftVal, draftSeedText, 'Unsent draft text must be preserved on redraw while pinned!');
    assert.notEqual(sameNodeAfterRedraw.cropSrc, cropSrcBeforeRedraw, 'Crop preview should update in-place after redraw!');
    log('Pinned Composer in-place redraw & draft preservation verified (exact same DOM node)!');

    await page.locator('[data-testid="ola-composer-textarea"]').fill('强制框选跨文字测试（提交后保持空态）');
    await page.keyboard.press('Enter');
    await page.waitForSelector('[data-testid="ola-composer-idle"]', { timeout: 5000 });
    await page.evaluate(() => window.__overleafAnnotator.waitForPending());
    await page.waitForTimeout(150);

    const idleCheck = await page.evaluate(() => {
      const el = document.querySelector('[data-testid="ola-composer"]');
      const idle = document.querySelector('[data-testid="ola-composer-idle"]');
      const submitBtn = document.querySelector('[data-testid="ola-composer-submit"]');
      return {
        marker: el?.__sameInstanceMarker || null,
        idleText: idle?.textContent || '',
        taVal: document.querySelector('[data-testid="ola-composer-textarea"]')?.value || '',
        submitDisabled: Boolean(submitBtn?.disabled),
      };
    });
    assert.equal(idleCheck.marker, 'pinned-dom-identity-ok', 'Pinned Composer must stay open in-place after submit!');
    assert(/(Added|已添加) c\d+/.test(idleCheck.idleText), `Unexpected idle text: "${idleCheck.idleText}"`);
    assert.equal(idleCheck.taVal, '', 'Textarea should clear in idle state after submit');
    assert.equal(idleCheck.submitDisabled, true, 'Submit button should be disabled in idle state');
    log(`Pinned post-submit idle state verified: "${idleCheck.idleText}"`);

    st = await page.evaluate(() => window.__overleafAnnotator.getState());
    assert.equal(st.boxMode, true, 'Forced boxMode must NOT auto-exit after submit');
    // Delete this extra temp comment so we keep clean 4-type set below
    await page.evaluate(async (pid) => {
      const r = await fetch(`/_annotator/api/projects/${pid}/comments?status=open`);
      const d = await r.json();
      const extra = (d.comments || []).find((c) => c.comment.includes('强制框选跨文字测试'));
      if (extra) await fetch(`/_annotator/api/projects/${pid}/comments/${extra.id}`, { method: 'DELETE' });
      await window.__overleafAnnotator.refreshComments();
    }, projectId);

    // Exit forced boxMode via toolbar button (keep pinned Composer open in idle state to test seamless pdf_text transition!)
    await page.locator('[data-testid="ola-pdf-box-btn"]').click();
    await page.waitForTimeout(150);
    st = await page.evaluate(() => window.__overleafAnnotator.getState());
    storedFlag = await page.evaluate(() => localStorage.getItem('ola:boxMode:v1'));
    assert.equal(st.boxMode, false, 'Toolbar button should exit forced boxMode');
    assert.equal(storedFlag, '0', 'Toolbar button should persist boxMode=0 in localStorage');
    log('Forced boxMode localStorage persistence & stay-open-after-submit verified!');

    // -----------------------------------------------------------------------
    // 3. Test pdf_text (Seamless In-Place Update on Pinned Composer + Re-Drag While Pinned)
    // -----------------------------------------------------------------------
    log('Testing pdf_text: normal mode text selection seamlessly updates pinned Composer in-place...');
    await page.waitForSelector('.pdfViewer .page[data-page-number="1"] .textLayer span', { timeout: 20000 });
    const targetSpanInfo = await page.evaluate(() => {
      const spans = Array.from(document.querySelectorAll('.pdfViewer .page[data-page-number="1"] .textLayer span'));
      const hit = spans.find((s) => (s.textContent || '').includes('Scientific manuscripts')) ||
                  spans.find((s) => (s.textContent || '').trim().length > 25);
      if (!hit) return null;
      hit.scrollIntoView({ block: 'center' });
      const r = hit.getBoundingClientRect();
      return { text: hit.textContent, x: r.left, y: r.top, w: r.width, h: r.height };
    });
    assert(targetSpanInfo, 'Could not find a textLayer span on Page 1');

    // Double-click SyncTeX must NOT pop float pill or exit idle state
    await page.mouse.dblclick(targetSpanInfo.x + 20, targetSpanInfo.y + targetSpanInfo.h / 2);
    await page.waitForTimeout(300);
    assert.equal(await page.locator('[data-testid="ola-float-comment-btn"]').count(), 0, 'dblclick must not pop + Comment');
    assert.equal(await page.locator('[data-testid="ola-composer-idle"]').count(), 1, 'dblclick must not overwrite idle composer');

    // Single drag-select on text span -> directly updates the SAME pinned Composer DOM in-place!
    await page.waitForTimeout(450);
    const spanRectAfter = await page.evaluate((needle) => {
      const spans = Array.from(document.querySelectorAll('.pdfViewer .page[data-page-number="1"] .textLayer span'));
      const hit = spans.find((s) => (s.textContent || '').includes(needle));
      if (!hit) return null;
      const r = hit.getBoundingClientRect();
      return { x: r.left, y: r.top, w: r.width, h: r.height };
    }, targetSpanInfo.text.slice(0, 20));

    await page.mouse.move(spanRectAfter.x + 4, spanRectAfter.y + spanRectAfter.h / 2);
    await page.mouse.down();
    await page.mouse.move(spanRectAfter.x + Math.min(spanRectAfter.w - 4, 210), spanRectAfter.y + spanRectAfter.h / 2, { steps: 10 });
    await page.mouse.up();

    await page.waitForSelector('[data-testid="ola-composer-idle"]', { state: 'detached', timeout: 5000 });
    await page.waitForTimeout(600);

    // Verify EXACT SAME DOM node was updated in-place at the FROZEN pin coordinates!
    const pdfTextSameNode = await page.evaluate(() => document.querySelector('[data-testid="ola-composer"]')?.__sameInstanceMarker);
    assert.equal(pdfTextSameNode, 'pinned-dom-identity-ok', 'pdf_text must update the SAME pinned Composer DOM in-place!');
    const pdfTextComposerBox = await composerEl.boundingBox();
    assert(
      Math.abs(pdfTextComposerBox.x - pinnedSession.left) <= 3 &&
      Math.abs(pdfTextComposerBox.y - pinnedSession.top) <= 3,
      `Expected pdf_text composer at pinned (${pinnedSession.left},${pinnedSession.top}), got (${pdfTextComposerBox.x},${pdfTextComposerBox.y})`
    );
    log(`pdf_text seamlessly updated pinned Composer DOM in-place at (${Math.round(pdfTextComposerBox.x)}, ${Math.round(pdfTextComposerBox.y)})!`);

    // Re-drag while pinned -> must update remembered coordinates in sessionStorage!
    const hdr2 = await headerEl.boundingBox();
    await page.mouse.move(hdr2.x + 40, hdr2.y + hdr2.height / 2);
    await page.mouse.down();
    await page.mouse.move(hdr2.x + 40 + 120, hdr2.y + hdr2.height / 2 + 140, { steps: 6 });
    await page.mouse.up();
    const updatedPin = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ola:composerPin:v1') || 'null'));
    assert(
      updatedPin && updatedPin.pinned === true &&
      Math.abs(updatedPin.left - (pinnedSession.left + 120)) <= 4 &&
      Math.abs(updatedPin.top - (pinnedSession.top + 140)) <= 4,
      `Re-drag while pinned should update sessionStorage, got ${JSON.stringify(updatedPin)}`
    );
    log(`Re-dragged while pinned -> updated remembered coordinates to (${updatedPin.left}, ${updatedPin.top})!`);

    await page.locator('[data-testid="ola-composer-textarea"]').fill('这句话建议精简修饰语，突出核心贡献');
    await page.locator('[data-testid="ola-composer-submit"]').click();
    await page.waitForSelector('[data-testid="ola-composer-idle"]', { timeout: 5000 });
    await page.evaluate(() => window.__overleafAnnotator.waitForPending());

    // -----------------------------------------------------------------------
    // 4. Test image_file + Nested/Overlapping Box Conflict Prevention (Passthrough >=6px, Inverse-Area z-index, Tag <24px Collision Avoidance, Spotlight)
    // -----------------------------------------------------------------------
    log('Testing image_file + overlapping/nested box passthrough, inverse-area z-index, tag collision avoidance, and spotlight...');
    const figuresFolder = page.locator('.file-tree li[role="treeitem"][aria-label="figures"]').first();
    if ((await figuresFolder.getAttribute('aria-expanded')) !== 'true') {
      await figuresFolder.locator('.file-tree-entity-button, .entity-name').first().click();
      await page.waitForTimeout(300);
    }
    await page.locator('.file-tree li[role="treeitem"][aria-label="overview.png"]').first().locator('.file-tree-entity-button, .entity-name').first().click();
    await page.waitForFunction(() => {
      const img = document.querySelector('.file-view img[src*="/blob/"]');
      return img && img.complete && img.naturalWidth > 100;
    }, { timeout: 15000 });
    await page.waitForSelector('[data-testid="ola-image-overlay"]', { state: 'visible', timeout: 8000 });
    await page.waitForTimeout(250);

    // Move pinned composer far right so it doesn't overlap the left-side image preview during nested drag test
    const hdr3 = await headerEl.boundingBox();
    await page.mouse.move(hdr3.x + 40, hdr3.y + hdr3.height / 2);
    await page.mouse.down();
    await page.mouse.move(1060, 120, { steps: 6 });
    await page.mouse.up();
    const imgPin = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ola:composerPin:v1') || 'null'));

    // 4a. Draw LARGE outer box on figures/overview.png (x=0.06..0.90, y=0.20..0.82)
    const imgRect = await page.locator('[data-testid="ola-image-overlay"]').boundingBox();
    await page.mouse.move(imgRect.x + imgRect.width * 0.06, imgRect.y + imgRect.height * 0.20);
    await page.mouse.down();
    await page.mouse.move(imgRect.x + imgRect.width * 0.90, imgRect.y + imgRect.height * 0.82, { steps: 8 });
    await page.mouse.up();

    await page.waitForSelector('[data-testid="ola-composer-idle"]', { state: 'detached', timeout: 5000 });
    const imgComposerBox = await composerEl.boundingBox();
    assert(
      Math.abs(imgComposerBox.x - imgPin.left) <= 3 &&
      Math.abs(imgComposerBox.y - imgPin.top) <= 3,
      `Expected image_file composer at pin (${imgPin.left},${imgPin.top}), got (${imgComposerBox.x},${imgComposerBox.y})`
    );

    // Test window resize clamping while pinned composer is open
    await page.setViewportSize({ width: 900, height: 460 });
    await page.waitForTimeout(200);
    const resizedBox = await composerEl.boundingBox();
    assert(
      resizedBox.x + resizedBox.width <= 900 - 10 && resizedBox.y + resizedBox.height <= 460 - 10,
      `Composer did not clamp on viewport shrink: ${JSON.stringify(resizedBox)}`
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.waitForTimeout(200);
    log('Viewport resize clamping verified!');

    await page.locator('[data-testid="ola-composer-textarea"]').fill('外层整图边框略宽，整体留白可收紧');
    await page.locator('[data-testid="ola-composer-submit"]').click();
    await page.waitForSelector('[data-testid="ola-composer-idle"]', { timeout: 5000 });
    await page.evaluate(() => window.__overleafAnnotator.waitForPending());
    await page.waitForTimeout(200);

    // 4b. Drag-passthrough (>=6px) starting INSIDE the existing Large Box near its top-left corner (<24px)!
    const imgRect2 = await page.locator('[data-testid="ola-image-overlay"]').boundingBox();
    const innerStartX = imgRect2.x + imgRect2.width * 0.075; // ~8px right of outer box top-left!
    const innerStartY = imgRect2.y + imgRect2.height * 0.22;  // ~6px below outer box top-left!
    const innerEndX = imgRect2.x + imgRect2.width * 0.34;
    const innerEndY = imgRect2.y + imgRect2.height * 0.70;
    await page.mouse.move(innerStartX, innerStartY);
    await page.mouse.down();
    await page.mouse.move(innerEndX, innerEndY, { steps: 10 });
    await page.mouse.up();

    // Dragging inside existing pin MUST pass through & update composer (NOT open drawer!)
    await page.waitForSelector('[data-testid="ola-composer-idle"]', { state: 'detached', timeout: 5000 });
    assert.equal((await page.evaluate(() => window.__overleafAnnotator.getState())).drawerOpen, false, 'Drag passthrough inside existing pin must NOT open drawer');
    await page.locator('[data-testid="ola-composer-textarea"]').fill('Visual Encoder 字体略小，且与右箭头对齐略偏上');
    await page.locator('[data-testid="ola-composer-submit"]').click();
    await page.waitForSelector('[data-testid="ola-composer-idle"]', { timeout: 5000 });
    await page.evaluate(() => window.__overleafAnnotator.waitForPending());
    await page.waitForTimeout(250);

    // 4c. Verify inverse-area z-index AND <24px corner tag collision avoidance!
    const overlapInfo = await page.evaluate(() => {
      const pins = Array.from(document.querySelectorAll('[data-testid="ola-image-overlay"] > .ola-box-pin'));
      return pins.map((p) => {
        const pr = p.getBoundingClientRect();
        const tag = p.querySelector('.ola-box-tag');
        const tr = tag.getBoundingClientRect();
        return {
          id: p.dataset.commentId,
          shortId: p.dataset.shortId,
          area: Math.round(pr.width * pr.height),
          zIndex: parseInt(p.style.zIndex || '0', 10),
          tagPos: tag.dataset.tagPos,
          tagRect: { l: Math.round(tr.left), t: Math.round(tr.top), r: Math.round(tr.right), b: Math.round(tr.bottom) },
        };
      });
    });
    log(`Nested/overlapping boxes geometry: ${JSON.stringify(overlapInfo)}`);
    assert.equal(overlapInfo.length, 2, `Expected 2 nested boxes on overview.png, got ${overlapInfo.length}`);
    const [largeBox, smallBox] = overlapInfo.sort((a, b) => b.area - a.area);
    assert(smallBox.zIndex > largeBox.zIndex, `Small nested box must have higher z-index (${smallBox.zIndex} vs ${largeBox.zIndex})`);
    assert.notEqual(smallBox.tagPos, largeBox.tagPos, `Nearby (<24px) tags must relocate to different corners (both were ${largeBox.tagPos})`);
    const t1 = largeBox.tagRect;
    const t2 = smallBox.tagRect;
    const tagsOverlap = !(t1.r <= t2.l || t2.r <= t1.l || t1.b <= t2.t || t2.b <= t1.t);
    assert.equal(tagsOverlap, false, `Corner tags must NOT overlap: ${JSON.stringify([t1, t2])}`);

    // Hover small box -> verify spotlight class & screenshot!
    await page.locator(`[data-testid="ola-image-overlay"] .ola-box-pin[data-comment-id="${smallBox.id}"]`).hover();
    await page.waitForTimeout(150);
    const spotActive = await page.evaluate((sid) => ({
      containerHasSpot: document.querySelector('[data-testid="ola-image-overlay"]')?.classList.contains('ola-has-spotlight'),
      pinHasSpot: document.querySelector(`[data-testid="ola-image-overlay"] .ola-box-pin[data-comment-id="${sid}"]`)?.classList.contains('ola-spotlight'),
    }), smallBox.id);
    assert.equal(spotActive.containerHasSpot, true, 'Hovering pin should set .ola-has-spotlight on overlay');
    assert.equal(spotActive.pinHasSpot, true, 'Hovered pin should have .ola-spotlight');
    await page.screenshot({ path: path.join(TESTS_DIR, 'screenshot_overlap_boxes.png') });

    // 4d. Short click (<6px) inside Small Nested Box -> selects Small Box & opens drawer!
    await page.mouse.click(innerStartX + 40, innerStartY + 40);
    await page.waitForTimeout(250);
    assert.equal((await page.evaluate(() => window.__overleafAnnotator.getState())).drawerOpen, true, 'Short click (<6px) on nested small box should open drawer');
    await page.evaluate(() => window.__overleafAnnotator.closeDrawer());

    // Delete the extra outer large box so the project cleanly keeps the 4 canonical target-type comments
    await page.evaluate(async ({ pid, cid }) => {
      await fetch(`/_annotator/api/projects/${pid}/comments/${cid}`, { method: 'DELETE' });
      await window.__overleafAnnotator.refreshComments();
    }, { pid: projectId, cid: largeBox.id });
    log('Overlapping/nested box passthrough, inverse-area z-index, tag collision avoidance, and spotlight verified!');

    // -----------------------------------------------------------------------
    // 5. Test tex_selection (Same Pinned DOM Update + Unpin Closes Idle & Restores Follow-Selection!)
    // -----------------------------------------------------------------------
    log('Testing tex_selection: main.tex CodeMirror 6 selection, pinned position & unpin restore...');
    await page.locator('.file-tree li[role="treeitem"][aria-label="main.tex"]').first().locator('.file-tree-entity-button, .entity-name').first().click();
    await page.waitForSelector('.cm-editor .cm-content .cm-line', { timeout: 15000 });
    await page.waitForTimeout(350);

    await page.evaluate(() => {
      const content = document.querySelector('.cm-editor .cm-content');
      const view = content?.cmView?.view;
      const l1 = view.state.doc.line(Math.min(14, view.state.doc.lines));
      const l2 = view.state.doc.line(Math.min(16, view.state.doc.lines));
      view.dispatch({ selection: { anchor: l1.from, head: l2.to }, scrollIntoView: true });
      view.focus();
    });
    await page.locator('.cm-editor .cm-content').dispatchEvent('mouseup');
    await page.waitForSelector('[data-testid="ola-composer-idle"]', { state: 'detached', timeout: 5000 });

    const texPinnedBox = await composerEl.boundingBox();
    assert(
      Math.abs(texPinnedBox.x - imgPin.left) <= 3 &&
      Math.abs(texPinnedBox.y - imgPin.top) <= 3,
      `Expected tex_selection composer at pin (${imgPin.left},${imgPin.top}), got (${texPinnedBox.x},${texPinnedBox.y})`
    );

    await page.locator('[data-testid="ola-composer-textarea"]').fill('Abstract 建议补上一句 260 DPI 清晰度与低延迟数据');
    await page.locator('[data-testid="ola-composer-submit"]').click();
    await page.waitForSelector('[data-testid="ola-composer-idle"]', { timeout: 5000 });
    await page.evaluate(() => window.__overleafAnnotator.waitForPending());

    // Clicking Pin (unpin) while in idle state -> closes composer & clears sessionStorage!
    await pinBtn.click();
    await page.waitForSelector('[data-testid="ola-composer"]', { state: 'detached', timeout: 3000 });
    const clearedPin = await page.evaluate(() => sessionStorage.getItem('ola:composerPin:v1'));
    assert.equal(clearedPin, null, 'Unpinning should clear sessionStorage pin state');

    // Re-open tex_selection after unpinning -> shows + Comment pill & follows selection!
    await page.locator('.cm-editor .cm-content').dispatchEvent('mouseup');
    await page.waitForSelector('[data-testid="ola-float-comment-btn"]', { timeout: 5000 });
    await page.locator('[data-testid="ola-float-comment-btn"]').click();
    await page.waitForSelector('[data-testid="ola-composer"]', { timeout: 5000 });
    const unpinnedBox = await composerEl.boundingBox();
    assert(
      Math.abs(unpinnedBox.x - imgPin.left) > 20 || Math.abs(unpinnedBox.y - imgPin.top) > 20,
      `Expected unpinned composer to follow selection instead of old pin (${imgPin.left},${imgPin.top}), got (${unpinnedBox.x},${unpinnedBox.y})`
    );
    await page.keyboard.press('Escape');
    await page.waitForSelector('[data-testid="ola-composer"]', { state: 'detached', timeout: 3000 });
    log(`Unpinning closed idle composer & restored follow-selection placement (${Math.round(unpinnedBox.x)}, ${Math.round(unpinnedBox.y)})!`);

    // -----------------------------------------------------------------------
    // 6. Floating Drawer (0 Reflow) + i18n (EN/中) + Overlay Eye Toggle (👁) + Collapsible Replies + Soft Delete 5s Undo + Recompile Stale Build Protection
    // -----------------------------------------------------------------------
    log('Testing drawer (0 reflow), i18n EN/zh toggle, canvas overlay eye toggle, collapsible replies, soft delete 5s Undo, and recompile stale build protection...');
    const pdfWidthBefore = (await page.locator('.pdf-viewer').boundingBox()).width;
    await page.locator('[data-testid="ola-launcher"]').click();
    await page.waitForTimeout(250);
    const pdfWidthAfter = (await page.locator('.pdf-viewer').boundingBox()).width;
    assert.equal(Math.round(pdfWidthBefore), Math.round(pdfWidthAfter), 'Drawer must not squeeze PDF pane');
    assert.equal(await page.locator('.ola-card').count(), 4, 'Expected 4 open cards in drawer');

    // 6a. i18n auto-detect (en-US -> en) + manual EN/中 toggle
    const initLangState = await page.evaluate(() => window.__overleafAnnotator.getState().lang);
    assert.equal(initLangState, 'en', `Expected auto-detected lang='en' in en-US Chromium, got '${initLangState}'`);
    assert.equal((await page.locator('[data-testid="ola-pdf-box-btn"]').innerText()).trim(), 'Box Select');
    assert.equal((await page.locator('[data-testid="ola-scope-all"]').innerText()).trim(), 'All');

    await page.locator('[data-testid="ola-lang-toggle"]').click();
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => window.__overleafAnnotator.getState().lang), 'zh');
    assert.equal(await page.evaluate(() => localStorage.getItem('ola:lang:v1')), 'zh');
    assert.equal((await page.locator('[data-testid="ola-pdf-box-btn"]').innerText()).trim(), '框选批注');
    assert.equal((await page.locator('[data-testid="ola-scope-all"]').innerText()).trim(), '全部');

    await page.locator('[data-testid="ola-lang-toggle"]').click();
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(() => window.__overleafAnnotator.getState().lang), 'en');
    assert.equal((await page.locator('[data-testid="ola-pdf-box-btn"]').innerText()).trim(), 'Box Select');
    log('i18n auto-detect (en) + live EN/zh toggle verified!');

    // 6b. Canvas Overlay Visibility Eye Toggle (👁) + localStorage persistence
    const pinDisplayBefore = await page.evaluate(() => {
      const pin = document.querySelector('.pdfViewer .ola-page-layer .ola-box-pin');
      return pin ? getComputedStyle(pin).display : 'missing';
    });
    assert.notEqual(pinDisplayBefore, 'none', `Expected visible PDF box pin before eye toggle, got ${pinDisplayBefore}`);
    assert.notEqual(pinDisplayBefore, 'missing', 'Expected at least 1 PDF box pin before eye toggle');

    await page.locator('[data-testid="ola-overlay-toggle"]').click();
    await page.waitForTimeout(120);
    const hiddenCheck = await page.evaluate(() => {
      const pin = document.querySelector('.pdfViewer .ola-page-layer .ola-box-pin');
      return {
        stateHidden: window.__overleafAnnotator.getState().overlaysHidden,
        lsVal: localStorage.getItem('ola:hideOverlays:v1'),
        htmlClass: document.documentElement.classList.contains('ola-overlays-hidden'),
        display: pin ? getComputedStyle(pin).display : 'missing',
      };
    });
    assert.equal(hiddenCheck.stateHidden, true);
    assert.equal(hiddenCheck.lsVal, '1');
    assert.equal(hiddenCheck.htmlClass, true);
    assert.equal(hiddenCheck.display, 'none', 'Eye toggle must hide canvas box pins');

    await page.locator('[data-testid="ola-overlay-toggle"]').click();
    await page.waitForTimeout(120);
    const restoredDisplay = await page.evaluate(() => {
      const pin = document.querySelector('.pdfViewer .ola-page-layer .ola-box-pin');
      return {
        stateHidden: window.__overleafAnnotator.getState().overlaysHidden,
        display: pin ? getComputedStyle(pin).display : 'missing',
      };
    });
    assert.equal(restoredDisplay.stateHidden, false);
    assert.notEqual(restoredDisplay.display, 'none', 'Second eye toggle click must show canvas box pins again');
    log('Canvas overlay eye toggle (hide/show + localStorage) verified!');

    // 6c. Lightweight Collapsible Replies (zero footprint when empty, add/collapse/delete + revision bump)
    const firstCardForReply = page.locator('.ola-card').first();
    assert.equal(await firstCardForReply.locator('.ola-replies-wrap').count(), 0, 'Card with 0 replies must have zero reply DOM footprint');
    await firstCardForReply.hover();
    await firstCardForReply.locator('[data-testid="ola-card-reply"]').click();
    await page.waitForSelector('[data-testid="ola-reply-input"]', { timeout: 3000 });
    await page.locator('[data-testid="ola-reply-input"]').fill('Agreed — please bump label font to 10pt bold.');
    await page.locator('[data-testid="ola-reply-submit"]').click();
    await page.waitForSelector('[data-testid="ola-reply-item"]', { timeout: 5000 });
    assert.equal(await firstCardForReply.locator('[data-testid="ola-reply-item"]').count(), 1);

    // Add a second reply, test collapse/expand toggle, then delete the second reply
    await firstCardForReply.hover();
    await firstCardForReply.locator('[data-testid="ola-card-reply"]').click();
    await page.waitForSelector('[data-testid="ola-reply-input"]', { timeout: 3000 });
    await page.locator('[data-testid="ola-reply-input"]').fill('Temporary duplicate follow-up');
    await page.locator('[data-testid="ola-reply-submit"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="ola-reply-item"]').length === 2, { timeout: 5000 });

    await firstCardForReply.locator('[data-testid="ola-replies-toggle"]').click();
    await page.waitForSelector('[data-testid="ola-replies-list"]', { state: 'detached', timeout: 3000 });
    await firstCardForReply.locator('[data-testid="ola-replies-toggle"]').click();
    await page.waitForSelector('[data-testid="ola-replies-list"]', { timeout: 3000 });

    const secondReply = firstCardForReply.locator('[data-testid="ola-reply-item"]').nth(1);
    await secondReply.hover();
    await secondReply.locator('[data-testid="ola-reply-delete"]').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="ola-reply-item"]').length === 1, { timeout: 5000 });
    log('Collapsible Replies (add, collapse/expand, delete) verified!');

    const lastCard = page.locator('.ola-card').last();
    await lastCard.hover();
    await lastCard.locator('[data-testid="ola-card-delete"]').click();
    await page.waitForSelector('.ola-toast-undo', { timeout: 5000 });
    await page.waitForTimeout(150);
    assert.equal(await page.locator('.ola-card').count(), 3, 'Card should disappear on soft delete');
    await page.locator('.ola-toast-undo').click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.ola-card').count(), 4, 'Undo should restore deleted card');

    await page.evaluate(() => window.__overleafAnnotator.waitForPdfHashes());
    const hashStateBefore = await page.evaluate(() => window.__overleafAnnotator.getState());
    const buildIdBefore = hashStateBefore.compileMeta.buildId;
    const p1HashBefore = hashStateBefore.currentPageHashes?.['1'];
    const p3HashBefore = hashStateBefore.currentPageHashes?.['3'];
    assert(p1HashBefore && p1HashBefore.startsWith('ph1:'), `Expected ph1:... page 1 hash, got ${JSON.stringify(hashStateBefore.currentPageHashes)}`);
    assert(p3HashBefore && p3HashBefore.startsWith('ph1:'), `Expected ph1:... page 3 hash, got ${JSON.stringify(hashStateBefore.currentPageHashes)}`);
    log(`PDF content hashes loaded: doc=${hashStateBefore.currentContentHash}, p1=${p1HashBefore}, p3=${p3HashBefore}`);

    // Helper: click Recompile and wait for BOTH new Overleaf buildId AND completed backend content hashing
    const recompileAndWaitHashes = async (prevBuildId) => {
      await page.locator('.toolbar-pdf-hybrid button:has-text("Recompile"), .btn-recompile').first().click();
      await page.waitForFunction(
        (prev) => {
          const s = window.__overleafAnnotator?.getState();
          return Boolean(
            s &&
              s.compileMeta?.buildId &&
              s.compileMeta.buildId !== prev &&
              s.currentPageHashesLoaded &&
              s.currentPageHashesBuildId === s.compileMeta.buildId
          );
        },
        prevBuildId,
        { timeout: 45000 }
      );
      await page.waitForTimeout(400);
      return page.evaluate(() => window.__overleafAnnotator.getState());
    };

    // 6a. Same-content recompile (% comment only): buildId MUST change, yet page hashes STAY IDENTICAL -> 0 Older build!
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      const view = document.querySelector('.cm-editor .cm-content')?.cmView?.view;
      if (!view) return;
      const doc = view.state.doc.toString();
      const marker = `\n% identical-content recompile check ${Date.now()}\n`;
      const idx = doc.indexOf('\n% identical-content recompile check ');
      if (idx >= 0) {
        view.dispatch({ changes: { from: idx, to: doc.length, insert: marker } });
      } else {
        view.dispatch({ changes: { from: doc.length, insert: marker } });
      }
    });
    await page.waitForTimeout(400);
    const stSameRecompile = await recompileAndWaitHashes(buildIdBefore);
    assert.notEqual(stSameRecompile.compileMeta.buildId, buildIdBefore, 'Overleaf buildId must change on recompile');
    assert.equal(stSameRecompile.currentPageHashes?.['1'], p1HashBefore, 'Page 1 content hash MUST stay identical on same-content recompile');
    assert.equal(stSameRecompile.currentPageHashes?.['3'], p3HashBefore, 'Page 3 content hash MUST stay identical on same-content recompile');
    assert(
      (await page.locator('.pdfViewer .page[data-page-number="1"] .ola-box-pin').count()) >= 2,
      'Page 1 boxes must NOT hide after same-content recompile'
    );
    await page.locator('[data-testid="ola-launcher"]').click();
    await page.waitForTimeout(250);
    assert.equal(await page.locator('.ola-drawer [data-testid="ola-stale-chip"]').count(), 0, 'Same-content recompile must show 0 Older build badges');
    log('Verified: same-content recompile changes buildId but keeps page hashes identical (0 Older build)!');

    // 6b. Per-page granularity: edit visible text ONLY on Page 3 -> Page 3 hash changes, Page 1 stays fresh!
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await page.evaluate(() => {
      const view = document.querySelector('.cm-editor .cm-content')?.cmView?.view;
      if (!view) return;
      const doc = view.state.doc.toString();
      const tag = `\\par\\noindent\\footnotesize Page-3 content hash check ${Date.now() % 100000}.`;
      const re = /%P3HASH_START[\s\S]*?%P3HASH_END\n?/;
      const block = `%P3HASH_START\n${tag}\n%P3HASH_END\n`;
      if (re.test(doc)) {
        const m = doc.match(re);
        view.dispatch({ changes: { from: m.index, to: m.index + m[0].length, insert: block } });
      } else {
        const endIdx = doc.lastIndexOf('\\end{document}');
        if (endIdx >= 0) {
          view.dispatch({ changes: { from: endIdx, to: endIdx, insert: `\n${block}` } });
        }
      }
    });
    await page.waitForTimeout(400);
    const stPage3Edit = await recompileAndWaitHashes(stSameRecompile.compileMeta.buildId);
    assert.notEqual(stPage3Edit.currentPageHashes?.['3'], p3HashBefore, 'Page 3 content hash MUST change after visible edit on Page 3');
    assert.equal(stPage3Edit.currentPageHashes?.['1'], p1HashBefore, 'Page 1 content hash MUST remain unchanged when only Page 3 is edited');
    assert(
      (await page.locator('.pdfViewer .page[data-page-number="1"] .ola-box-pin').count()) >= 2,
      'Page 1 boxes must STAY visible when only Page 3 changed'
    );
    log(`Verified per-page granularity: p3 changed (${p3HashBefore} -> ${stPage3Edit.currentPageHashes['3']}), p1 unchanged (${p1HashBefore})!`);

    // 6c. Guard against figure PDFs polluting output.pdf hashes (frontend selector + backend validate_pdf_url)
    const figPdfGuard = await page.evaluate(async (pid) => {
      const api = window.__overleafAnnotator;
      const figFirst = api.selectMainOutputPdf([
        { path: 'figures/fig1.pdf', type: 'pdf', build: 'bad-build', url: `/project/${pid}/build/bad-build/output/figures/fig1.pdf` },
        { path: 'output.pdf', type: 'pdf', build: 'good-build', url: `/project/${pid}/build/good-build/output/output.pdf` },
      ]);
      const onlyFigs = api.selectMainOutputPdf([
        { path: 'figures/fig1.pdf', type: 'pdf', build: 'bad-build', url: `/project/${pid}/build/bad-build/output/figures/fig1.pdf` },
        { path: 'figures/output.pdf', type: 'pdf', build: 'bad-build', url: `/project/${pid}/build/bad-build/output/figures/output.pdf` },
      ]);
      const urlCheckFig = api.isMainOutputPdfUrl(`/project/${pid}/build/b1/output/figures/fig1.pdf`);
      const urlCheckSubOut = api.isMainOutputPdfUrl(`/project/${pid}/build/b1/output/figures/output.pdf`);
      const urlCheckMain = api.isMainOutputPdfUrl(`/download/project/${pid}/build/b1/output/output.pdf?popupDownload=true`);
      const rReject1 = await fetch(`/_annotator/api/projects/${pid}/prefetch-pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pdf_url: `/project/${pid}/build/b1/output/figures/fig1.pdf`, build_fingerprint: 'b1' }),
      });
      const rReject2 = await fetch(`/_annotator/api/projects/${pid}/prefetch-pdf`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pdf_url: `/download/project/${pid}/build/b1/output/figures/output.pdf`, build_fingerprint: 'b1' }),
      });
      return {
        figFirstPath: figFirst?.path || null,
        figFirstBuild: figFirst?.build || null,
        onlyFigs,
        urlCheckFig,
        urlCheckSubOut,
        urlCheckMain,
        rejectFigStatus: rReject1.status,
        rejectSubOutStatus: rReject2.status,
      };
    }, projectId);
    assert.equal(figPdfGuard.figFirstPath, 'output.pdf', `selectMainOutputPdf must skip figure PDFs: ${JSON.stringify(figPdfGuard)}`);
    assert.equal(figPdfGuard.figFirstBuild, 'good-build');
    assert.equal(figPdfGuard.onlyFigs, null, 'selectMainOutputPdf must ignore outputFiles containing only figure PDFs');
    assert.equal(figPdfGuard.urlCheckFig, false);
    assert.equal(figPdfGuard.urlCheckSubOut, false);
    assert.equal(figPdfGuard.urlCheckMain, true);
    assert.equal(figPdfGuard.rejectFigStatus, 400, 'Backend prefetch-pdf must reject figure PDF URLs with 400');
    assert.equal(figPdfGuard.rejectSubOutStatus, 400, 'Backend prefetch-pdf must reject nested figures/output.pdf with 400');
    log('Verified figure-PDF isolation guard (frontend selectMainOutputPdf + backend validate_pdf_url 400)!');

    // 6d. Edit visible text on Page 1 (\date{...}) -> Page 1 hash changes -> Page 1 boxes stay visible as muted dashed .ola-box-stale + Older build badges!
    await page.evaluate(() => {
      const view = document.querySelector('.cm-editor .cm-content')?.cmView?.view;
      if (!view) return;
      const doc = view.state.doc.toString();
      const m = doc.match(/\\date\{[^}]*\}/);
      if (m) {
        view.dispatch({
          changes: {
            from: m.index,
            to: m.index + m[0].length,
            insert: `\\date{December 2026 (Rev ${Date.now() % 100000})}`,
          },
        });
      }
    });
    await page.waitForTimeout(400);
    const stPage1Edit = await recompileAndWaitHashes(stPage3Edit.compileMeta.buildId);
    assert.notEqual(stPage1Edit.currentPageHashes?.['1'], p1HashBefore, 'Page 1 content hash MUST change after visible edit on Page 1');
    await page.waitForTimeout(300);
    const stalePinsOnP1 = await page.locator('.pdfViewer .page[data-page-number="1"] .ola-box-pin.ola-box-stale').count();
    const freshPinsOnP1 = await page.locator('.pdfViewer .page[data-page-number="1"] .ola-box-pin:not(.ola-box-stale)').count();
    assert(stalePinsOnP1 >= 2, `Stale Page 1 boxes must remain visible as dashed .ola-box-stale (got ${stalePinsOnP1})`);
    assert.equal(freshPinsOnP1, 0, `Expected 0 fresh pins on modified Page 1 (got ${freshPinsOnP1})`);

    // Also verify a legacy pre-ph1 raw buildId comment renders visibly as a dashed .ola-box-stale pin on Page 1
    const legacyCommentId = await page.evaluate(async (pid) => {
      const r = await fetch(`/_annotator/api/projects/${pid}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target_type: 'pdf_region',
          comment: 'Legacy pre-ph1 buildId comment visibility check',
          project_name: 'Demo Paper',
          page: 1,
          build_fingerprint: 'legacy-build-0001',
          bbox: { x: 0.1, y: 0.1, w: 0.2, h: 0.08 },
        }),
      });
      const d = await r.json();
      await window.__overleafAnnotator.refreshComments();
      return d.comment?.id || null;
    }, projectId);
    assert(legacyCommentId, 'Failed to create legacy buildId test comment');
    await page.waitForTimeout(200);
    assert.equal(
      await page.locator(`.pdfViewer .page[data-page-number="1"] .ola-box-pin.ola-box-stale[data-comment-id="${legacyCommentId}"]`).count(),
      1,
      'Legacy pre-ph1 comment must remain visible on canvas as a dashed .ola-box-stale pin'
    );
    await page.evaluate(async ({ pid, cid }) => {
      await fetch(`/_annotator/api/projects/${pid}/comments/${cid}`, { method: 'DELETE' });
      await window.__overleafAnnotator.refreshComments();
    }, { pid: projectId, cid: legacyCommentId });
    await page.waitForTimeout(150);

    await page.locator('[data-testid="ola-launcher"]').click();
    await page.waitForTimeout(250);
    assert((await page.locator('.ola-drawer [data-testid="ola-stale-chip"]').count()) >= 2, 'Expected stale build badges after Page 1 content changed');
    log(`Verified true visual change detection & dashed stale box visibility: p1 changed (${p1HashBefore} -> ${stPage1Edit.currentPageHashes['1']}) -> ${stalePinsOnP1} dashed stale pin(s) kept visible!`);

    // -----------------------------------------------------------------------
    // 7. CLI Token + Security Boundaries + Read-Only Collaborator Enforcement (403 Read-only access)
    // -----------------------------------------------------------------------
    log('Generating CLI token and verifying security & read-only boundaries...');
    await page.locator('[data-testid="ola-token-settings-btn"]').click();
    await page.waitForSelector('[data-testid="ola-token-create-btn"]', { timeout: 5000 });
    await page.locator('[data-testid="ola-token-create-btn"]').click();
    await page.waitForSelector('.ola-code-block', { timeout: 5000 });
    const rawToken = (await page.locator('.ola-code-block').first().innerText()).trim();

    const commentsData = await page.evaluate(async (pid) => {
      const r = await fetch(`/_annotator/api/projects/${pid}/comments?status=all`);
      return r.json();
    }, projectId);
    const byType = Object.fromEntries(commentsData.comments.map((c) => [c.target_type, c]));
    log(`pdf_text SyncTeX result: file=${byType.pdf_text.synctex_file}, line=${byType.pdf_text.synctex_line}`);
    assert.equal(byType.image_file.file_path, 'figures/overview.png');
    assert.equal(byType.tex_selection.file_path, 'main.tex');

    // Security checks (unauthenticated + wrong-project token + token endpoint blocked for Bearer)
    assert.equal((await fetch(`${BASE_URL}/_annotator/api/projects/${projectId}/comments`)).status, 401);
    assert.equal((await fetch(`${BASE_URL}${byType.pdf_region.crop_url}`)).status, 401);
    assert.equal(
      (await fetch(`${BASE_URL}/_annotator/api/projects/000000000000000000000000/comments`, {
        headers: { Authorization: `Bearer ${rawToken}` },
      })).status,
      403
    );
    assert.equal(
      (await fetch(`${BASE_URL}/_annotator/api/tokens`, {
        headers: { Authorization: `Bearer ${rawToken}` },
      })).status,
      403
    );

    // 7a. Unauthorized outsider -> strictly 403 on comments & assets
    const outsiderCtx = await browser.newContext();
    const outsiderPage = await outsiderCtx.newPage();
    await login(outsiderPage, OUTSIDER_EMAIL, OUTSIDER_PASS);
    const outStatus = await outsiderPage.evaluate(
      async ({ pid, cropUrl }) => ({
        comments: (await fetch(`/_annotator/api/projects/${pid}/comments`)).status,
        asset: (await fetch(cropUrl)).status,
      }),
      { pid: projectId, cropUrl: byType.pdf_region.crop_url }
    );
    assert.equal(outStatus.comments, 403);
    assert.equal(outStatus.asset, 403);

    // 7b. Real Overleaf Read-Only Collaborator (via native Overleaf invite -> accept -> remove!)
    log('Testing real Overleaf readOnly collaborator write protection (403 Read-only access)...');
    const outsiderUserId = await outsiderPage.evaluate(() => {
      return document.querySelector('meta[name="ol-user_id"]')?.content || null;
    });

    // Owner sends real Overleaf readOnly invite to outsider
    const inviteRes = await page.evaluate(
      async ({ pid, email }) => {
        const csrf = document.querySelector('meta[name="ol-csrfToken"]')?.content || '';
        const r = await fetch(`/project/${pid}/invite`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Csrf-Token': csrf },
          body: JSON.stringify({ email, privileges: 'readOnly' }),
        });
        return { status: r.status, body: await r.json().catch(() => null) };
      },
      { pid: projectId, email: OUTSIDER_EMAIL }
    );
    assert.equal(inviteRes.status, 200, `Invite readOnly collaborator failed: ${JSON.stringify(inviteRes)}`);

    try {
      // Outsider reloads /project, reads the in-app invite notification token, and accepts it via Overleaf's real accept endpoint!
      await outsiderPage.goto(`${BASE_URL}/project`, { waitUntil: 'networkidle' });
      const accepted = await outsiderPage.evaluate(async (pid) => {
        const csrf = document.querySelector('meta[name="ol-csrfToken"]')?.content || '';
        let inviteToken = null;
        // Check ol-notifications meta JSON or rendered notification links
        const notifMeta = document.querySelector('meta[name="ol-notifications"]')?.content;
        if (notifMeta) {
          try {
            const list = JSON.parse(notifMeta);
            const hit = (list || []).find((n) => n?.messageOpts?.projectId === pid && n?.messageOpts?.token);
            if (hit) inviteToken = hit.messageOpts.token;
          } catch (_) {}
        }
        if (!inviteToken) {
          const link = document.querySelector(`a[href*="/project/${pid}/invite/token/"]`);
          const m = link?.getAttribute('href')?.match(/\/invite\/token\/([^/?#]+)/);
          if (m) inviteToken = m[1];
        }
        if (!inviteToken) return { ok: false, reason: 'no invite token in notifications' };

        const r = await fetch(`/project/${pid}/invite/token/${inviteToken}/accept`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Csrf-Token': csrf, Accept: 'application/json' },
          body: JSON.stringify({ token: inviteToken }),
        });
        return { ok: r.ok || r.status === 204 || r.status === 302, status: r.status };
      }, projectId);
      assert(accepted.ok, `Accept readOnly invite failed: ${JSON.stringify(accepted)}`);

      await outsiderPage.goto(`${BASE_URL}/project/${projectId}`, { waitUntil: 'domcontentloaded' });
      await outsiderPage.waitForSelector('[data-testid="ola-launcher"]', { state: 'visible', timeout: 25000 });
      await outsiderPage.waitForTimeout(800);

      const roCheck = await outsiderPage.evaluate(
        async ({ pid, cid, cropUrl }) => {
          const getComments = await fetch(`/_annotator/api/projects/${pid}/comments`);
          const commentsBody = await getComments.json();
          const getAsset = await fetch(cropUrl);

          const postComment = await fetch(`/_annotator/api/projects/${pid}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ target_type: 'tex_selection', file_path: 'main.tex', start_line: 1, comment: 'Should be blocked' }),
          });
          const patchComment = await fetch(`/_annotator/api/projects/${pid}/comments/${cid}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ comment: 'Should be blocked' }),
          });
          const delComment = await fetch(`/_annotator/api/projects/${pid}/comments/${cid}`, {
            method: 'DELETE',
          });
          const resolveComment = await fetch(`/_annotator/api/projects/${pid}/comments/${cid}/resolve`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ resolution_note: 'Should be blocked' }),
          });
          const reopenComment = await fetch(`/_annotator/api/projects/${pid}/comments/${cid}/reopen`, {
            method: 'POST',
          });
          const postReply = await fetch(`/_annotator/api/projects/${pid}/comments/${cid}/replies`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ body: 'Should be blocked' }),
          });

          // Create a CLI token as readOnly user -> must NOT escalate write permissions!
          const tokRes = await fetch('/_annotator/api/tokens', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'RO test token', project_ids: [pid], current_project_id: pid }),
          });
          const tokData = await tokRes.json();
          const roCliToken = tokData?.token?.token || null;

          return {
            getCommentsStatus: getComments.status,
            accessLevel: commentsBody.access_level,
            canWrite: commentsBody.can_write,
            getAssetStatus: getAsset.status,
            postCommentStatus: postComment.status,
            postCommentDetail: (await postComment.json()).detail,
            patchStatus: patchComment.status,
            deleteStatus: delComment.status,
            resolveStatus: resolveComment.status,
            reopenStatus: reopenComment.status,
            postReplyStatus: postReply.status,
            roCliToken,
            roTokId: tokData?.token?.id || null,
          };
        },
        { pid: projectId, cid: byType.pdf_region.id, cropUrl: byType.pdf_region.crop_url }
      );
      log(`Read-Only collaborator check: ${JSON.stringify({ ...roCheck, roCliToken: roCheck.roCliToken ? 'olc_***' : null })}`);
      assert.equal(roCheck.getCommentsStatus, 200);
      assert.equal(roCheck.getAssetStatus, 200);
      assert.equal(roCheck.accessLevel, 'readOnly');
      assert.equal(roCheck.canWrite, false);
      assert.equal(roCheck.postCommentStatus, 403);
      assert(String(roCheck.postCommentDetail || '').includes('Read-only'), `Expected Read-only detail, got ${roCheck.postCommentDetail}`);
      assert.equal(roCheck.patchStatus, 403);
      assert.equal(roCheck.deleteStatus, 403);
      assert.equal(roCheck.resolveStatus, 403);
      assert.equal(roCheck.reopenStatus, 403);
      assert.equal(roCheck.postReplyStatus, 403);

      // Verify readOnly user's UI shows Read-only badge and hides destructive card buttons
      await outsiderPage.locator('[data-testid="ola-launcher"]').click();
      await outsiderPage.waitForSelector('[data-testid="ola-readonly-badge"]', { state: 'visible', timeout: 3000 });
      assert.equal(await outsiderPage.locator('[data-testid="ola-card-delete"]').count(), 0);
      assert.equal(await outsiderPage.locator('[data-testid="ola-resolve-all-btn"]').count(), 0);

      // Verify readOnly CLI token can GET (200) but gets 403 on resolve!
      if (roCheck.roCliToken) {
        const roTokGet = await fetch(`${BASE_URL}/_annotator/api/projects/${projectId}/comments`, {
          headers: { Authorization: `Bearer ${roCheck.roCliToken}` },
        });
        assert.equal(roTokGet.status, 200);
        const roTokResolve = await fetch(`${BASE_URL}/_annotator/api/projects/${projectId}/comments/${byType.pdf_region.id}/resolve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${roCheck.roCliToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ resolution_note: 'Attempt privilege escalation' }),
        });
        assert.equal(roTokResolve.status, 403, 'Read-only CLI token must be blocked from writing');
        await outsiderPage.evaluate(async (tid) => {
          await fetch(`/_annotator/api/tokens/${tid}`, { method: 'DELETE' });
        }, roCheck.roTokId);
      }
      log('Read-Only collaborator (Cookie + CLI Token) write protection verified!');
    } finally {
      // Remove outsider collaborator & any pending invites cleanly
      await page.evaluate(
        async ({ pid, uid, invId }) => {
          const csrf = document.querySelector('meta[name="ol-csrfToken"]')?.content || '';
          if (uid) {
            await fetch(`/project/${pid}/users/${uid}`, {
              method: 'DELETE',
              headers: { 'X-Csrf-Token': csrf },
            });
          }
          if (invId) {
            await fetch(`/project/${pid}/invite/${invId}`, {
              method: 'DELETE',
              headers: { 'X-Csrf-Token': csrf },
            });
          }
        },
        { pid: projectId, uid: outsiderUserId, invId: inviteRes.body?.invite?._id || null }
      );
      await outsiderCtx.close();
    }

    // Return from token panel to live drawer list for ETag/304 auto-sync check
    await page.evaluate(() => window.__overleafAnnotator.openDrawer());
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.ola-card').count(), 4, 'Expected 4 open cards in drawer before auto-sync test');

    // -----------------------------------------------------------------------
    // 8. ETag / If-None-Match (304 Not Modified, Weak ETag) + Live Auto-Sync + ol-comments / ols-comments CLI
    // -----------------------------------------------------------------------
    log('Testing ETag / If-None-Match (304 + Cloudflare W/ ETag) & live browser auto-sync...');
    // Populate frontend commentsEtag cleanly
    await page.evaluate(() => window.__overleafAnnotator.refreshComments());
    const stateBeforeSync = await page.evaluate(() => window.__overleafAnnotator.getState());
    assert(stateBeforeSync.commentsEtag, 'Expected frontend to store ETag after refreshComments');
    const revBeforeSync = stateBeforeSync.commentsRevision;
    assert(revBeforeSync >= 1, `Expected revision >= 1, got ${revBeforeSync}`);

    // Direct HTTP ETag & 304 checks (exact ETag + Cloudflare-weakened W/ ETag)
    const etagRes1 = await fetch(`${BASE_URL}/_annotator/api/projects/${projectId}/comments?status=open`, {
      headers: { Authorization: `Bearer ${rawToken}` },
    });
    assert.equal(etagRes1.status, 200);
    const serverEtag = etagRes1.headers.get('etag');
    const etagBody1 = await etagRes1.json();
    assert(serverEtag && serverEtag.includes(`-r${etagBody1.revision}-`), `Unexpected ETag header: ${serverEtag}`);

    const etagRes304 = await fetch(`${BASE_URL}/_annotator/api/projects/${projectId}/comments?status=open`, {
      headers: { Authorization: `Bearer ${rawToken}`, 'If-None-Match': serverEtag },
    });
    assert.equal(etagRes304.status, 304, `Expected 304 Not Modified for exact ETag, got ${etagRes304.status}`);

    const etagResWeak304 = await fetch(`${BASE_URL}/_annotator/api/projects/${projectId}/comments?status=open`, {
      headers: { Authorization: `Bearer ${rawToken}`, 'If-None-Match': `W/${serverEtag}` },
    });
    assert.equal(etagResWeak304.status, 304, `Expected 304 Not Modified for weak W/ ETag, got ${etagResWeak304.status}`);

    // Frontend silent poll hits 304 Not Modified when unchanged
    const pollIdleRes = await page.evaluate(() => window.__overleafAnnotator.pollNow());
    assert.equal(pollIdleRes, 'not_modified', `Expected pollNow() -> 'not_modified', got ${pollIdleRes}`);

    // Frontend silent poll skips cleanly while user is inline-editing a card
    const firstCard = page.locator('.ola-card').first();
    await firstCard.hover();
    await firstCard.locator('[data-testid="ola-card-edit"]').click();
    await page.waitForSelector('.ola-card textarea', { timeout: 3000 });
    const pollEditRes = await page.evaluate(() => window.__overleafAnnotator.pollNow());
    assert.equal(pollEditRes, 'skipped', `Expected pollNow() -> 'skipped' while inline editing, got ${pollEditRes}`);
    await page.locator('[data-testid="ola-inline-cancel"]').click();
    await page.waitForSelector('.ola-card textarea', { state: 'detached', timeout: 3000 });
    log('ETag 304 (exact & weak W/) + inline-edit sync guard verified!');

    log('Testing ol-comments CLI full closed loop (PNG crops + JPEG contexts/refs)...');
    const tmpBase = path.join(TESTS_DIR, 'tmp_cli_test');
    fs.rmSync(tmpBase, { recursive: true, force: true });
    const fakeSyncDir = path.join(tmpBase, 'paper-repo');
    const outDir = path.join(tmpBase, 'pulled-inbox');
    const fakeHome = path.join(tmpBase, 'fake-home');
    fs.mkdirSync(fakeSyncDir, { recursive: true });
    fs.mkdirSync(fakeHome, { recursive: true });
    fs.writeFileSync(
      path.join(fakeSyncDir, '.olsync-state.json'),
      JSON.stringify({ projectName: DEMO_PROJECT_NAME })
    );

    const cliEnv = { ...process.env, HOME: fakeHome };
    const runCli = (args, cwd = fakeSyncDir, envOverride = cliEnv, bin = CLI_BIN) =>
      execFileSync(bin, args, { cwd, env: envOverride, encoding: 'utf8' });

    runCli(['init', '--url', BASE_URL, '--token', rawToken, '--out', '../pulled-inbox']);
    const pullOut = runCli(['pull', '--copy']);
    log(`CLI pull --copy:\n${pullOut.trim()}`);
    assert(
      pullOut.includes('Copied AI prompt to clipboard') || pullOut.includes('--- AI PROMPT ---'),
      `Expected --copy clipboard output or fallback prompt, got: ${pullOut}`
    );

    const inboxMd = fs.readFileSync(path.join(outDir, 'inbox.md'), 'utf8');
    assert(inboxMd.includes('- **Replies:**'), 'Expected Replies section in inbox.md');
    assert(inboxMd.includes('bump label font to 10pt bold'), 'Expected reply body in inbox.md');
    const inboxJson1 = JSON.parse(fs.readFileSync(path.join(outDir, 'inbox.json'), 'utf8'));
    const repliedComment = (inboxJson1.comments || []).find((c) => (c.replies || []).length > 0);
    assert(repliedComment && repliedComment.replies[0].body.includes('10pt bold'), 'Expected reply in inbox.json');
    const pathMatches = [...inboxMd.matchAll(/^- (?:Crop|Context|Reference): (.+)$/gm)].map((m) => m[1].trim());
    assert(pathMatches.length >= 5, `Expected >=5 asset paths, got ${pathMatches.length}`);

    const imgCheck = execFileSync(
      'python3',
      [
        '-c',
        `
import json, sys
from pathlib import Path
from PIL import Image

paths = json.loads(sys.argv[1])
for p in paths:
    with Image.open(p) as im:
        im.verify()
    with Image.open(p) as im:
        w, h = im.size
        fmt = im.format
        assert w > 10 and h > 10
        if "/context/" in p:
            rgb = im.convert("RGB")
            red_px = sum(1 for r, g, b in rgb.getdata() if r > 200 and g < 95 and b < 95)
            assert red_px > 50, f"context {p} lacks red highlight box (red_px={red_px})"
        print(f"OK {Path(p).parent.name}/{Path(p).name}: {w}x{h} ({fmt}, {Path(p).stat().st_size//1024}KB)")
`,
        JSON.stringify(pathMatches),
      ],
      { encoding: 'utf8' }
    );
    log(`Asset validation:\n${imgCheck.trim()}`);

    // Resolve 2 comments externally via CLI -> verify ETag bumps & open browser auto-syncs on focus!
    const c1 = byType.pdf_region.short_id;
    const c2 = byType.pdf_text.short_id;
    runCli(['resolve', c1, c2, '--note', '已按高清裁剪图修改并同步']);

    // Server must now return 200 (not 304) for the old ETag with higher revision
    const etagResAfter = await fetch(`${BASE_URL}/_annotator/api/projects/${projectId}/comments?status=open`, {
      headers: { Authorization: `Bearer ${rawToken}`, 'If-None-Match': serverEtag },
    });
    assert.equal(etagResAfter.status, 200, `Expected 200 after external CLI resolve, got ${etagResAfter.status}`);
    const etagBodyAfter = await etagResAfter.json();
    assert(etagBodyAfter.revision > etagBody1.revision, `Expected revision bump (${etagBodyAfter.revision} > ${etagBody1.revision})`);

    // Trigger browser window focus -> live drawer & badge must automatically drop from 4 -> 2 without reload!
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(
      (prevRev) => {
        const s = window.__overleafAnnotator?.getState();
        return s && s.commentsRevision > prevRev && s.counts?.open_count === 2;
      },
      revBeforeSync,
      { timeout: 6000 }
    );
    const liveCardCount = await page.locator('.ola-card').count();
    assert.equal(liveCardCount, 2, `Expected live drawer to auto-sync to 2 open cards after CLI resolve, got ${liveCardCount}`);
    const badgeCountText = (await page.locator('[data-testid="ola-launcher"]').innerText()).trim();
    assert(badgeCountText.includes('2'), `Expected launcher badge to auto-update to 2, got "${badgeCountText}"`);
    log(`Live auto-sync verified: external CLI resolve bumped revision ${revBeforeSync} -> ${etagBodyAfter.revision} and updated open browser UI (4 -> 2) without reload!`);

    // -----------------------------------------------------------------------
    // 8b. Decoupled overleaf-sync (`ols-comments`) Plugin Protocol via OLS_* Env Vars
    // -----------------------------------------------------------------------
    log('Testing decoupled ols-comments plugin protocol (OLS_* env vars: token & Overleaf cookie auth)...');
    const olsWorkspace = path.join(tmpBase, 'ols-synced-paper');
    const olsHome = path.join(tmpBase, 'ols-empty-home');
    fs.mkdirSync(olsWorkspace, { recursive: true });
    fs.mkdirSync(olsHome, { recursive: true });

    // Subtest A: OLS_AUTH_FILE with API token (zero .ol-comments.json, zero ~/.ol-comments/config.json)
    const olsTokenAuth = path.join(tmpBase, 'ols_token_auth.json');
    fs.writeFileSync(olsTokenAuth, JSON.stringify({ token: rawToken }));
    const olsTokenEnv = {
      ...process.env,
      HOME: olsHome,
      OLS_SERVER_URL: BASE_URL,
      OLS_PROJECT_ID: projectId,
      OLS_PROJECT_NAME: DEMO_PROJECT_NAME,
      OLS_LOCAL_PATH: olsWorkspace,
      OLS_AUTH_FILE: olsTokenAuth,
    };
    const olsPullOut = runCli(['pull'], olsWorkspace, olsTokenEnv, OLS_CLI_BIN);
    log(`ols-comments pull (OLS_* token):\n${olsPullOut.trim()}`);
    // Verify output landed OUTSIDE OLS_LOCAL_PATH (sibling ol-comments-inbox/<slug>)
    const olsJsonLine = olsPullOut.split('\n').find((l) => l.startsWith('Inbox JSON'));
    assert(olsJsonLine, `Missing Inbox JSON line in ols-comments pull output: ${olsPullOut}`);
    const olsJsonPath = olsJsonLine.split(':').slice(1).join(':').trim();
    const olsOutDir = path.dirname(olsJsonPath);
    assert(!olsOutDir.startsWith(olsWorkspace + path.sep), `ols-comments default output must be outside OLS_LOCAL_PATH (${olsOutDir})`);
    const olsInboxJson = JSON.parse(fs.readFileSync(olsJsonPath, 'utf8'));
    assert.equal(olsInboxJson.count, 2, `Expected 2 open comments via ols-comments pull, got ${olsInboxJson.count}`);

    // Subtest B: OLS_AUTH_FILE with Overleaf browser session cookies (ZERO API token!)
    const browserCookies = await reviewerCtx.cookies(BASE_URL);
    const olsCookieAuth = path.join(tmpBase, 'ols_cookie_auth.json');
    fs.writeFileSync(olsCookieAuth, JSON.stringify({ cookies: browserCookies }));
    const olsCookieEnv = {
      ...process.env,
      HOME: olsHome,
      OLS_SERVER_URL: BASE_URL,
      OLS_PROJECT_ID: projectId,
      OLS_PROJECT_NAME: DEMO_PROJECT_NAME,
      OLS_LOCAL_PATH: olsWorkspace,
      OLS_AUTH_FILE: olsCookieAuth,
    };
    const olsCookieListRaw = runCli(['list', '--json'], olsWorkspace, olsCookieEnv, OLS_CLI_BIN);
    const olsCookieList = JSON.parse(olsCookieListRaw);
    assert.equal((olsCookieList.comments || []).length, 2, `Expected 2 open comments via OLS_AUTH_FILE cookie auth, got ${(olsCookieList.comments || []).length}`);
    // Subtest C: Real overleaf-sync 2.0.1 `.olauth` schema (`{"version": 2, "server": ..., "cookies": {"overleaf.sid": ...}, "csrf": ...}`) + `--auth-file` flag on init/projects/pull/list!
    const olauthWorkspace = path.join(tmpBase, 'olauth-paper');
    const olauthHome = path.join(tmpBase, 'olauth-empty-home');
    fs.mkdirSync(olauthWorkspace, { recursive: true });
    fs.mkdirSync(olauthHome, { recursive: true });
    fs.writeFileSync(
      path.join(olauthWorkspace, '.olsync-state.json'),
      JSON.stringify({ projectName: DEMO_PROJECT_NAME })
    );
    const cookieDict = Object.fromEntries(browserCookies.map((c) => [c.name, c.value]));
    const realOlauthPath = path.join(tmpBase, '.olauth');
    fs.writeFileSync(
      realOlauthPath,
      JSON.stringify({
        version: 2,
        server: BASE_URL,
        cookies: cookieDict,
        csrf: 'e2e-dummy-csrf-token',
      })
    );
    const olauthEnv = { ...process.env, HOME: olauthHome };
    // `init --auth-file` WITHOUT `--url` or `--token` must extract `server` & cookies from .olauth and remember `auth_file`!
    const olauthInitOut = runCli(['init', '--auth-file', realOlauthPath, '--out', '../olauth-inbox'], olauthWorkspace, olauthEnv, CLI_BIN);
    assert(olauthInitOut.includes('Bound auth file'), `Expected Bound auth file in init output: ${olauthInitOut}`);
    const olauthProjectsJson = JSON.parse(runCli(['projects', '--auth-file', realOlauthPath, '--json'], olauthWorkspace, olauthEnv, CLI_BIN));
    assert((olauthProjectsJson.projects || []).some((p) => p.project_id === projectId), 'Expected demo project via .olauth projects');
    // Zero-arg pull using remembered `auth_file` in `.ol-comments.json`!
    const olauthPullOut = runCli(['pull'], olauthWorkspace, olauthEnv, CLI_BIN);
    assert(olauthPullOut.includes('Pulled 2 comment(s)'), `Expected 2 comments pulled via remembered .olauth: ${olauthPullOut}`);
    log('Real overleaf-sync 2.0.1 .olauth ("server" key + cookies) & --auth-file persistence verified!');

    log('ols-comments OLS_* plugin protocol verified (both token & Overleaf session cookie auth, output safely outside sync dir)!');

    // -----------------------------------------------------------------------
    // 9. Isolation / Blind Review Mode (Dual-User A/B End-to-End Verification!)
    // -----------------------------------------------------------------------
    log('Testing Isolation / Blind Review Mode with dual collaborators (User A + User B)...');
    // Note: At this point User A has 2 open comments (image_file + tex_selection) and 2 resolved comments.
    // Reopen A's pdf_region comment (c1) or create a clean public baseline comment on current build, and invite User B as readAndWrite!
    const collabCtx = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      deviceScaleFactor: 1,
      locale: 'en-US',
    });
    const collabPage = await collabCtx.newPage();
    await login(collabPage, OUTSIDER_EMAIL, OUTSIDER_PASS);
    const collabUserId = await collabPage.evaluate(
      () => document.querySelector('meta[name="ol-user_id"]')?.content || null
    );

    const rwInvite = await page.evaluate(
      async ({ pid, email }) => {
        const csrf = document.querySelector('meta[name="ol-csrfToken"]')?.content || '';
        const r = await fetch(`/project/${pid}/invite`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Csrf-Token': csrf },
          body: JSON.stringify({ email, privileges: 'readAndWrite' }),
        });
        return { status: r.status, body: await r.json().catch(() => null) };
      },
      { pid: projectId, email: OUTSIDER_EMAIL }
    );
    assert.equal(rwInvite.status, 200, `Invite readAndWrite collaborator failed: ${JSON.stringify(rwInvite)}`);

    const isoCleanupIds = [];
    try {
      // User B accepts readAndWrite invite and opens the project IDE
      await collabPage.goto(`${BASE_URL}/project`, { waitUntil: 'networkidle' });
      const acceptedRw = await collabPage.evaluate(async (pid) => {
        const csrf = document.querySelector('meta[name="ol-csrfToken"]')?.content || '';
        let inviteToken = null;
        const notifMeta = document.querySelector('meta[name="ol-notifications"]')?.content;
        if (notifMeta) {
          try {
            const list = JSON.parse(notifMeta);
            const hit = (list || []).find((n) => n?.messageOpts?.projectId === pid && n?.messageOpts?.token);
            if (hit) inviteToken = hit.messageOpts.token;
          } catch (_) {}
        }
        if (!inviteToken) {
          const link = document.querySelector(`a[href*="/project/${pid}/invite/token/"]`);
          const m = link?.getAttribute('href')?.match(/\/invite\/token\/([^/?#]+)/);
          if (m) inviteToken = m[1];
        }
        if (!inviteToken) return { ok: false, reason: 'no invite token' };
        const r = await fetch(`/project/${pid}/invite/token/${inviteToken}/accept`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Csrf-Token': csrf, Accept: 'application/json' },
          body: JSON.stringify({ token: inviteToken }),
        });
        return { ok: r.ok || r.status === 204 || r.status === 302, status: r.status };
      }, projectId);
      assert(acceptedRw.ok, `Accept readAndWrite invite failed: ${JSON.stringify(acceptedRw)}`);

      await collabPage.goto(`${BASE_URL}/project/${projectId}`, { waitUntil: 'domcontentloaded' });
      await collabPage.evaluate((pid) => {
        localStorage.removeItem(`ola:isolation:v1:${pid}`);
      }, projectId);
      await collabPage.waitForSelector('[data-testid="ola-launcher"]', { state: 'visible', timeout: 25000 });
      await collabPage.waitForSelector('.pdfViewer .page[data-page-number="1"] canvas', { timeout: 45000 });
      await collabPage.waitForTimeout(800);

      // 9a. Default OFF for both A and B; both identify distinct currentUser.id
      const stA0 = await page.evaluate(() => window.__overleafAnnotator.getState());
      const stB0 = await collabPage.evaluate(() => window.__overleafAnnotator.getState());
      assert.equal(stA0.isolationMode, false, 'Isolation mode must default to OFF for User A');
      assert.equal(stB0.isolationMode, false, 'Isolation mode must default to OFF for User B');
      assert(stA0.currentUser?.id && stB0.currentUser?.id, 'Both users must have resolved currentUser.id');
      assert.notEqual(stA0.currentUser.id, stB0.currentUser.id, 'User A and User B must have distinct user IDs');
      assert(stA0.commentsEtag.includes(`-u${stA0.currentUser.id}-`), `Expected user-scoped ETag for A, got ${stA0.commentsEtag}`);
      assert(stB0.commentsEtag.includes(`-u${stB0.currentUser.id}-`), `Expected user-scoped ETag for B, got ${stB0.commentsEtag}`);

      await page.evaluate(() => window.__overleafAnnotator.waitForPdfHashes());
      await collabPage.evaluate(() => window.__overleafAnnotator.waitForPdfHashes());
      const curBuildFp = await page.evaluate(() => window.__overleafAnnotator.getBuildFingerprintForPage(1));
      const collabBuildFp = await collabPage.evaluate(() => window.__overleafAnnotator.getBuildFingerprintForPage(1));
      assert(curBuildFp && curBuildFp.startsWith('ph1:'), `Expected ph1: page hash for User A, got ${curBuildFp}`);
      assert.equal(collabBuildFp, curBuildFp, 'User A and User B must get identical deterministic ph1: page hash');

      // User B creates a public PDF region comment (cB1) on Page 1 & replies to A's existing open comment!
      const aOpenBefore = await page.evaluate(async (pid) => {
        const r = await fetch(`/_annotator/api/projects/${pid}/comments?status=open`);
        return (await r.json()).comments || [];
      }, projectId);
      const aHistComment = aOpenBefore[0];
      assert(aHistComment, 'Expected at least 1 existing open comment by User A');

      const bCreated1 = await collabPage.evaluate(
        async ({ pid, fp, histCid }) => {
          const r1 = await fetch(`/_annotator/api/projects/${pid}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              target_type: 'pdf_region',
              comment: 'Collaborator B public comment #1 on Figure 1',
              project_name: 'Demo Paper',
              page: 1,
              build_fingerprint: fp,
              bbox: { x: 0.14, y: 0.56, w: 0.68, h: 0.18 },
              visibility: 'public',
            }),
          });
          const d1 = await r1.json();
          const rRep = await fetch(`/_annotator/api/projects/${pid}/comments/${histCid}/replies`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ body: 'Collaborator B reply on A historical comment' }),
          });
          const dRep = await rRep.json();
          return { status: r1.status, comment: d1.comment, replyStatus: rRep.status, reply: dRep.reply };
        },
        { pid: projectId, fp: curBuildFp, histCid: aHistComment.id }
      );
      assert.equal(bCreated1.status, 201);
      assert.equal(bCreated1.replyStatus, 201);
      const cB1 = bCreated1.comment;
      isoCleanupIds.push(cB1.id);

      // Default mode: A refreshes and sees B's comment + B's reply + B's canvas pin!
      await page.evaluate(() => window.__overleafAnnotator.refreshComments());
      await page.waitForTimeout(250);
      assert.equal(await page.locator(`.ola-card[data-comment-id="${cB1.id}"]`).count(), 1, 'Normal mode: A must see B comment card');
      assert.equal(await page.locator(`.pdfViewer .ola-box-pin[data-comment-id="${cB1.id}"]`).count(), 1, 'Normal mode: A must see B PDF box pin');
      assert.equal(
        await page.locator(`.ola-card[data-comment-id="${aHistComment.id}"] [data-testid="ola-reply-item"]`).count(),
        1,
        'Normal mode: A must see B reply on A historical comment'
      );

      // 9b. User A enables Isolation Mode -> full inbound hiding (cards, replies, PDF pins, counts, AI prompt, ZIP)!
      await page.locator('[data-testid="ola-isolation-toggle"]').click();
      await page.waitForTimeout(250);

      const stAIso = await page.evaluate((pid) => ({
        state: window.__overleafAnnotator.getState(),
        lsThis: localStorage.getItem(`ola:isolation:v1:${pid}`),
        lsOther: localStorage.getItem('ola:isolation:v1:000000000000000000000000'),
        bannerText: document.querySelector('[data-testid="ola-isolation-banner"]')?.textContent || '',
        launcherHasIso: document.querySelector('[data-testid="ola-launcher"]')?.classList.contains('ola-isolated'),
        aiPrompt: window.__overleafAnnotator.buildAiPrompt(),
      }), projectId);
      assert.equal(stAIso.state.isolationMode, true);
      assert.equal(stAIso.lsThis, '1', 'Isolation mode must persist per projectId');
      assert.equal(stAIso.lsOther, null, 'Other project isolation key must stay untouched');
      assert.equal(stAIso.launcherHasIso, true, 'Launcher must show .ola-isolated cue');
      assert(!/\b1\b/.test(stAIso.bannerText) && !/hidden/i.test(stAIso.bannerText), `Banner must NOT leak hidden count: "${stAIso.bannerText}"`);
      assert(!stAIso.aiPrompt.includes('Collaborator B public comment'), 'buildAiPrompt() must NOT leak B comments in isolation mode');
      assert(stAIso.aiPrompt.includes('ol-comments pull --mine'), `Isolation AI prompt must include "ol-comments pull --mine": ${stAIso.aiPrompt}`);
      assert(stAIso.aiPrompt.includes('ol-comments resolve --all --mine'), `Isolation AI prompt must include "ol-comments resolve --all --mine": ${stAIso.aiPrompt}`);

      // Zero visibility of B's card, B's PDF pin, or B's reply!
      assert.equal(await page.locator(`.ola-card[data-comment-id="${cB1.id}"]`).count(), 0, 'Isolation: B card must be hidden');
      assert.equal(await page.locator(`.pdfViewer .ola-box-pin[data-comment-id="${cB1.id}"]`).count(), 0, 'Isolation: B PDF pin must be hidden');
      assert.equal(
        await page.locator(`.ola-card[data-comment-id="${aHistComment.id}"] [data-testid="ola-reply-item"]`).count(),
        0,
        'Isolation: B reply on A historical comment must be hidden'
      );
      assert.equal(stAIso.state.counts.open_count, aOpenBefore.length, 'Isolation counts must exclude B comments');

      // Check ZIP export with mine=1 excludes B's comment
      const mineExport = await page.evaluate(async (pid) => {
        const r = await fetch(`/_annotator/api/projects/${pid}/export?status=open&mine=1`);
        return r.json();
      }, projectId);
      assert(!(mineExport.comments || []).some((c) => c.id === cB1.id), 'export?mine=1 must exclude B comments');

      // Realtime polling silence: B adds cB2 while A is isolated -> A polls -> ZERO visible change, ZERO toast!
      const bCreated2 = await collabPage.evaluate(
        async ({ pid, fp }) => {
          const r = await fetch(`/_annotator/api/projects/${pid}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              target_type: 'pdf_region',
              comment: 'Collaborator B realtime comment #2 during A isolation',
              project_name: 'Demo Paper',
              page: 1,
              build_fingerprint: fp,
              bbox: { x: 0.16, y: 0.58, w: 0.64, h: 0.16 },
              visibility: 'public',
            }),
          });
          return r.json();
        },
        { pid: projectId, fp: curBuildFp }
      );
      const cB2 = bCreated2.comment;
      isoCleanupIds.push(cB2.id);

      await page.evaluate(() => {
        document.querySelectorAll('.ola-toast').forEach((n) => n.remove());
      });
      await page.evaluate(() => window.__overleafAnnotator.pollNow());
      await page.waitForTimeout(200);
      assert.equal(await page.locator(`.ola-card[data-comment-id="${cB2.id}"]`).count(), 0, 'Realtime poll in isolation must NOT reveal cB2');
      assert.equal(await page.locator(`.pdfViewer .ola-box-pin[data-comment-id="${cB2.id}"]`).count(), 0, 'Realtime poll in isolation must NOT draw cB2 pin');
      assert.equal(await page.locator('.ola-toast').count(), 0, 'Realtime poll in isolation must NOT show notification toast');
      log('Inbound isolation hiding + silent realtime polling verified!');

      // 9c. Page Reload Persistence in Isolation Mode (verify persisted across reload BEFORE drawing post-reload overlapping pair!)
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForSelector('[data-testid="ola-launcher"]', { state: 'visible', timeout: 25000 });
      await page.waitForSelector('.pdfViewer .page[data-page-number="1"] canvas', { timeout: 45000 });
      await page.waitForTimeout(800);
      await page.locator('[data-testid="ola-launcher"]').click();
      await page.waitForSelector('[data-testid="ola-isolation-banner"]', { timeout: 5000 });
      assert.equal(await page.evaluate(() => window.__overleafAnnotator.getState().isolationMode), true, 'Isolation mode must persist across reload');
      assert.equal(await page.locator(`.ola-card[data-comment-id="${cB1.id}"]`).count(), 0, 'After reload in isolation, B comment must remain hidden');
      assert.equal(await page.locator(`.ola-card[data-comment-id="${cB2.id}"]`).count(), 0, 'After reload in isolation, B realtime comment must remain hidden');

      // Sync collabPage to the post-reload build & have B create an overlapping public box on Page 1
      await collabPage.reload({ waitUntil: 'domcontentloaded' });
      await collabPage.waitForSelector('[data-testid="ola-launcher"]', { state: 'visible', timeout: 25000 });
      await collabPage.waitForSelector('.pdfViewer .page[data-page-number="1"] canvas', { timeout: 45000 });
      await collabPage.waitForTimeout(800);
      await page.evaluate(() => window.__overleafAnnotator.waitForPdfHashes());
      await collabPage.evaluate(() => window.__overleafAnnotator.waitForPdfHashes());
      const postReloadFpA = await page.evaluate(() => window.__overleafAnnotator.getBuildFingerprintForPage(1));
      const postReloadFpB = await collabPage.evaluate(() => window.__overleafAnnotator.getBuildFingerprintForPage(1));
      assert.equal(postReloadFpA, postReloadFpB, 'Post-reload Page 1 content hash must match across A and B');
      const bOverlapRes = await collabPage.evaluate(
        async ({ pid, fp }) => {
          const r = await fetch(`/_annotator/api/projects/${pid}/comments`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              target_type: 'pdf_region',
              comment: 'Collaborator B overlapping box on Figure 1',
              project_name: 'Demo Paper',
              page: 1,
              build_fingerprint: fp,
              bbox: { x: 0.14, y: 0.56, w: 0.68, h: 0.18 },
              visibility: 'public',
            }),
          });
          return r.json();
        },
        { pid: projectId, fp: postReloadFpA || postReloadFpB }
      );
      const cBOverlap = bOverlapRes.comment;
      isoCleanupIds.push(cBOverlap.id);

      // 9d. User A creates a private draft in Isolation Mode (overlapping B's cBOverlap region!) via real UI box draw!
      await page.evaluate(() => window.__overleafAnnotator.closeDrawer());
      await page.locator('[data-testid="ola-pdf-box-btn"]').click();
      await page.waitForSelector('[data-testid="ola-box-banner"]', { timeout: 5000 });
      const p1IsoRect = await page.locator('.pdfViewer .page[data-page-number="1"]').boundingBox();
      await page.mouse.move(p1IsoRect.x + p1IsoRect.width * 0.14, p1IsoRect.y + p1IsoRect.height * 0.56);
      await page.mouse.down();
      await page.mouse.move(p1IsoRect.x + p1IsoRect.width * 0.82, p1IsoRect.y + p1IsoRect.height * 0.74, { steps: 8 });
      await page.mouse.up();
      await page.waitForSelector('[data-testid="ola-composer"]', { timeout: 5000 });

      // Verify Composer visibility toggle defaults to Private draft in isolation mode
      const visPill = page.locator('[data-testid="ola-composer-vis-toggle"]');
      assert.equal(await visPill.isVisible(), true, 'Composer visibility pill must be visible in isolation mode');
      assert.equal(await visPill.evaluate((el) => el.classList.contains('ola-vis-private')), true, 'Composer must default to private draft in isolation mode');

      await page.locator('[data-testid="ola-composer-textarea"]').fill('Author A private blind-review draft on Figure 1');
      await page.locator('[data-testid="ola-composer-submit"]').click();
      await page.waitForSelector('[data-testid="ola-composer"]', { state: 'detached', timeout: 3000 });
      await page.evaluate(() => window.__overleafAnnotator.waitForPending());
      await page.locator('[data-testid="ola-pdf-box-btn"]').click(); // exit forced box mode
      await page.waitForTimeout(200);

      const aAfterPriv = await page.evaluate(async (pid) => {
        const r = await fetch(`/_annotator/api/projects/${pid}/comments?status=open&visibility=private`);
        return r.json();
      }, projectId);
      const cAPriv = (aAfterPriv.comments || []).find((c) => c.comment.includes('Author A private blind-review draft'));
      assert(cAPriv && cAPriv.visibility === 'private', `Expected private draft persisted in DB, got ${JSON.stringify(aAfterPriv.comments)}`);
      isoCleanupIds.push(cAPriv.id);

      // Strict Server-Side Privacy Enforcement for User B!
      const bPrivacyAudit = await collabPage.evaluate(
        async ({ pid, privCid, privCropUrl }) => {
          const rComments = await fetch(`/_annotator/api/projects/${pid}/comments?status=all`);
          const dComments = await rComments.json();
          const rProjects = await fetch('/_annotator/api/projects');
          const dProjects = await rProjects.json();
          const rExport = await fetch(`/_annotator/api/projects/${pid}/export?status=all`);
          const dExport = await rExport.json();
          const rPatch = await fetch(`/_annotator/api/projects/${pid}/comments/${privCid}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ comment: 'Hijack attempt' }),
          });
          const rDel = await fetch(`/_annotator/api/projects/${pid}/comments/${privCid}`, { method: 'DELETE' });
          const rAsset = privCropUrl ? await fetch(privCropUrl) : { status: 404 };
          // Also try changing visibility on A's PUBLIC comment -> must be 403!
          const aPublic = (dComments.comments || []).find((c) => c.author?.id !== dComments.current_user?.id);
          const rVisFlip = aPublic
            ? await fetch(`/_annotator/api/projects/${pid}/comments/${aPublic.id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ visibility: 'private' }),
              })
            : { status: 403 };
          return {
            inComments: (dComments.comments || []).some((c) => c.id === privCid),
            inExport: (dExport.comments || []).some((c) => c.id === privCid),
            projOpenCount: (dProjects.projects || []).find((p) => p.project_id === pid)?.open_count,
            expectedBOpenCount: (dComments.comments || []).filter((c) => c.status === 'open').length,
            patchStatus: rPatch.status,
            delStatus: rDel.status,
            assetStatus: rAsset.status,
            visFlipStatus: rVisFlip.status,
          };
        },
        { pid: projectId, privCid: cAPriv.id, privCropUrl: cAPriv.crop_url }
      );
      log(`Server-side privacy audit (User B vs A's private draft): ${JSON.stringify(bPrivacyAudit)}`);
      assert.equal(bPrivacyAudit.inComments, false, 'B must NOT receive A private draft in /comments');
      assert.equal(bPrivacyAudit.inExport, false, 'B must NOT receive A private draft in /export');
      assert.equal(bPrivacyAudit.projOpenCount, bPrivacyAudit.expectedBOpenCount, '/projects count must NOT leak A private draft');
      assert.equal(bPrivacyAudit.patchStatus, 404, 'B PATCH on A private draft must return 404');
      assert.equal(bPrivacyAudit.delStatus, 404, 'B DELETE on A private draft must return 404');
      assert.equal(bPrivacyAudit.assetStatus, 404, 'B GET on A private draft crop asset must return 404');
      assert.equal(bPrivacyAudit.visFlipStatus, 403, 'Non-author visibility flip on public comment must return 403');

      // Verify CLI `--mine` & `--visibility` flags!
      const cliPrivList = JSON.parse(runCli(['list', '--mine', '--visibility', 'private', '--json']));
      assert.equal((cliPrivList.comments || []).length, 1, 'CLI --mine --visibility private should return 1 private draft');
      assert.equal(cliPrivList.comments[0].id, cAPriv.id);
      const cliPubList = JSON.parse(runCli(['list', '--visibility', 'public', '--json']));
      assert(!(cliPubList.comments || []).some((c) => c.id === cAPriv.id), 'CLI --visibility public must exclude private draft');

      // Open drawer & confirm Private badge is rendered
      await page.locator('[data-testid="ola-launcher"]').click();
      await page.waitForSelector(`.ola-card[data-comment-id="${cAPriv.id}"] [data-testid="ola-private-chip"]`, { timeout: 5000 });

      // 9e. Resolve All in Isolation Mode must NOT resolve B's comments!
      await page.locator('[data-testid="ola-resolve-all-btn"]').click();
      await page.waitForTimeout(400);
      const bStatusAfterAResolveAll = await collabPage.evaluate(async ({ pid, b1, b2, b3 }) => {
        const r = await fetch(`/_annotator/api/projects/${pid}/comments?status=all`);
        const d = await r.json();
        return {
          b1: (d.comments || []).find((c) => c.id === b1)?.status,
          b2: (d.comments || []).find((c) => c.id === b2)?.status,
          b3: (d.comments || []).find((c) => c.id === b3)?.status,
        };
      }, { pid: projectId, b1: cB1.id, b2: cB2.id, b3: cBOverlap.id });
      assert.equal(bStatusAfterAResolveAll.b1, 'open', 'A Resolve All in isolation must NOT resolve B comment cB1');
      assert.equal(bStatusAfterAResolveAll.b2, 'open', 'A Resolve All in isolation must NOT resolve B comment cB2');
      assert.equal(bStatusAfterAResolveAll.b3, 'open', 'A Resolve All in isolation must NOT resolve B comment cBOverlap');
      // Reopen A's private draft & baseline open comments, then also verify CLI `resolve --all --mine` leaves B untouched!
      await page.evaluate(async ({ pid, ids }) => {
        for (const id of ids) {
          await fetch(`/_annotator/api/projects/${pid}/comments/${id}/reopen`, { method: 'POST' });
        }
        await window.__overleafAnnotator.refreshComments();
      }, { pid: projectId, ids: [cAPriv.id, ...aOpenBefore.map((c) => c.id)] });
      await page.waitForTimeout(200);

      runCli(['resolve', '--all', '--mine', '--note', 'CLI mine resolve check']);
      const bStatusAfterCliMineResolve = await collabPage.evaluate(async ({ pid, b1, b2, b3 }) => {
        const r = await fetch(`/_annotator/api/projects/${pid}/comments?status=all`);
        const d = await r.json();
        return {
          b1: (d.comments || []).find((c) => c.id === b1)?.status,
          b2: (d.comments || []).find((c) => c.id === b2)?.status,
          b3: (d.comments || []).find((c) => c.id === b3)?.status,
        };
      }, { pid: projectId, b1: cB1.id, b2: cB2.id, b3: cBOverlap.id });
      assert.equal(bStatusAfterCliMineResolve.b1, 'open', 'CLI resolve --all --mine must NOT resolve B comment cB1');
      assert.equal(bStatusAfterCliMineResolve.b2, 'open', 'CLI resolve --all --mine must NOT resolve B comment cB2');
      assert.equal(bStatusAfterCliMineResolve.b3, 'open', 'CLI resolve --all --mine must NOT resolve B comment cBOverlap');

      // Reopen A's private draft & baseline open comments so we can verify merged overlapping PDF boxes!
      await page.evaluate(async ({ pid, ids }) => {
        for (const id of ids) {
          await fetch(`/_annotator/api/projects/${pid}/comments/${id}/reopen`, { method: 'POST' });
        }
        await window.__overleafAnnotator.refreshComments();
      }, { pid: projectId, ids: [cAPriv.id, ...aOpenBefore.map((c) => c.id)] });
      await page.waitForTimeout(250);
      log('Reload persistence + Resolve All (UI & CLI --mine) safety in isolation mode verified!');

      // 9f. Exit Isolation Merge Flow: (1) Keep Private & Exit -> (2) Re-enter -> Publish All & Exit!
      await page.locator('[data-testid="ola-isolation-exit-btn"]').click();
      await page.waitForSelector('[data-testid="ola-isolation-exit-modal"]', { timeout: 3000 });
      await page.locator('[data-testid="ola-keep-private-exit-btn"]').click();
      await page.waitForTimeout(300);

      assert.equal(await page.evaluate(() => window.__overleafAnnotator.getState().isolationMode), false);
      assert.equal(await page.locator(`.ola-card[data-comment-id="${cBOverlap.id}"]`).count(), 1, 'Keep-private exit must reveal B comments');
      assert.equal(await page.locator('[data-testid="ola-private-bar"]').count(), 1, 'Keep-private exit must show remaining private drafts bar');
      assert.equal(await page.locator(`.ola-card[data-comment-id="${cAPriv.id}"] [data-testid="ola-private-chip"]`).count(), 1, 'Private draft stays private after keep-private exit');

      // Re-enter isolation, then click Exit -> "Publish all & exit"!
      await page.locator('[data-testid="ola-isolation-toggle"]').click();
      await page.waitForSelector('[data-testid="ola-isolation-banner"]', { timeout: 3000 });
      await page.locator('[data-testid="ola-isolation-exit-btn"]').click();
      await page.waitForSelector('[data-testid="ola-isolation-exit-modal"]', { timeout: 3000 });
      await page.locator('[data-testid="ola-publish-and-exit-btn"]').click();
      await page.waitForSelector('[data-testid="ola-isolation-banner"]', { state: 'detached', timeout: 5000 });
      await page.waitForTimeout(350);

      const stAfterPublish = await page.evaluate(() => ({
        state: window.__overleafAnnotator.getState(),
        normalPrompt: window.__overleafAnnotator.buildAiPrompt(),
      }));
      assert.equal(stAfterPublish.state.isolationMode, false);
      assert.equal(stAfterPublish.state.myPrivateCount, 0, 'Publish all & exit must publish all private drafts');
      assert(
        stAfterPublish.normalPrompt.includes('`ol-comments pull`') && !stAfterPublish.normalPrompt.includes('--mine'),
        `Normal mode AI prompt must NOT include --mine: ${stAfterPublish.normalPrompt}`
      );

      // User B polls (5s ETag path) and IMMEDIATELY sees A's newly published comment!
      const bPollRes = await collabPage.evaluate(() => window.__overleafAnnotator.pollNow());
      await collabPage.waitForTimeout(300);
      const bSeesPublished = await collabPage.evaluate((cid) => {
        window.__overleafAnnotator.openDrawer();
        return {
          inDrawer: document.querySelectorAll(`.ola-card[data-comment-id="${cid}"]`).length,
          pinCount: document.querySelectorAll(`.pdfViewer .ola-box-pin[data-comment-id="${cid}"]`).length,
        };
      }, cAPriv.id);
      log(`User B after A Publish-All poll (${bPollRes}): ${JSON.stringify(bSeesPublished)}`);
      assert.equal(bSeesPublished.inDrawer, 1, 'User B must see A published comment card after pollNow()');

      // Verify overlapping merged boxes (cBOverlap + cAPriv on identical Page 1 region) have non-overlapping tags & clickable pins!
      const mergedOverlap = await page.evaluate(({ idA, idB }) => {
        const pA = document.querySelector(`.pdfViewer .ola-box-pin[data-comment-id="${idA}"]`);
        const pB = document.querySelector(`.pdfViewer .ola-box-pin[data-comment-id="${idB}"]`);
        if (!pA || !pB) return null;
        const tA = pA.querySelector('.ola-box-tag').getBoundingClientRect();
        const tB = pB.querySelector('.ola-box-tag').getBoundingClientRect();
        const overlap = !(tA.right <= tB.left || tB.right <= tA.left || tA.bottom <= tB.top || tB.bottom <= tA.top);
        return {
          posA: pA.querySelector('.ola-box-tag').dataset.tagPos,
          posB: pB.querySelector('.ola-box-tag').dataset.tagPos,
          tagsOverlap: overlap,
        };
      }, { idA: cAPriv.id, idB: cBOverlap.id });
      log(`Merged overlapping boxes (A + B identical region): ${JSON.stringify(mergedOverlap)}`);
      assert(mergedOverlap && mergedOverlap.tagsOverlap === false, `Merged overlapping box tags must NOT overlap: ${JSON.stringify(mergedOverlap)}`);
      log('Exit Isolation (Keep-Private + Publish-All) + B live sync + Merged overlapping boxes verified!');
    } finally {
      // Clean up temporary isolation test comments, B's reply, and remove B collaborator
      await page.evaluate(
        async ({ pid, cids, uid, invId }) => {
          for (const cid of cids) {
            await fetch(`/_annotator/api/projects/${pid}/comments/${cid}`, { method: 'DELETE' });
          }
          const csrf = document.querySelector('meta[name="ol-csrfToken"]')?.content || '';
          if (uid) {
            await fetch(`/project/${pid}/users/${uid}`, { method: 'DELETE', headers: { 'X-Csrf-Token': csrf } });
          }
          if (invId) {
            await fetch(`/project/${pid}/invite/${invId}`, { method: 'DELETE', headers: { 'X-Csrf-Token': csrf } });
          }
          localStorage.removeItem(`ola:isolation:v1:${pid}`);
        },
        { pid: projectId, cids: isoCleanupIds, uid: collabUserId, invId: rwInvite.body?.invite?._id || null }
      );
      await collabCtx.close();
    }

    // -----------------------------------------------------------------------
    // 10. Side-by-Side PDF Version Diff + Comment History + Overleaf History Bridge
    // -----------------------------------------------------------------------
    log('Testing Side-by-Side PDF Version Diff, Comment History, Labeling & Overleaf History Bridge...');
    await page.evaluate(() => window.__overleafAnnotator.openDrawer());
    await page.waitForSelector('[data-testid="ola-diff-open-btn"]', { state: 'visible', timeout: 5000 });

    const [diffPage] = await Promise.all([
      reviewerCtx.waitForEvent('page'),
      page.locator('[data-testid="ola-diff-open-btn"]').click(),
    ]);
    const diffPageErrors = [];
    diffPage.on('pageerror', (err) => diffPageErrors.push(err.message));

    await diffPage.waitForURL(new RegExp(`/_annotator/static/diff\\.html\\?project=${projectId}`), { timeout: 15000 });
    await diffPage.waitForFunction(
      () => {
        const s = window.__overleafDiff?.getState?.();
        return Boolean(s && s.snapshotCount >= 2 && s.summary !== null);
      },
      null,
      { timeout: 25000 }
    );

    let diffState = await diffPage.evaluate(() => window.__overleafDiff.getState());
    log(`Diff page loaded: ${diffState.snapshotCount} snapshots, historyAvailable=${diffState.historyAvailable}, summary=${JSON.stringify(diffState.summary)}`);
    assert(diffState.snapshotCount >= 2, `Expected >= 2 auto-saved PDF snapshots, got ${diffState.snapshotCount}`);

    // Default selection compares snapshots[1] (Page 3 edit) vs snapshots[0] (Page 1 \date Rev edit) -> both del & ins on Page 1!
    const prevSnap = diffState.snapshots[1];
    const newestSnap = diffState.snapshots[0];
    assert.equal(diffState.baseId, prevSnap.id, 'Default Base should be snapshots[1]');
    assert.equal(diffState.headId, newestSnap.id, 'Default Head should be snapshots[0]');

    assert(diffState.summary && !diffState.summary.identical, `Expected non-identical diff between prev & newest snapshots: ${JSON.stringify(diffState.summary)}`);
    assert(diffState.summary.changed_pages.includes(1), `Expected Page 1 in changed_pages: ${JSON.stringify(diffState.summary)}`);
    assert(diffState.summary.deleted_words > 0 && diffState.summary.inserted_words > 0, `Expected word diffs: ${JSON.stringify(diffState.summary)}`);

    // Verify red deletion highlights in Base pane and green insertion highlights in Head pane
    assert((await diffPage.locator('[data-testid="old-pane-base"] [data-testid="old-diff-del"]').count()) > 0, 'Expected red deletion bars on Base pane');
    assert((await diffPage.locator('[data-testid="old-pane-head"] [data-testid="old-diff-ins"]').count()) > 0, 'Expected green insertion bars on Head pane');

    // Verify lazy-loaded 180 DPI page PNG rendered crisply
    await diffPage.waitForFunction(() => {
      const img = document.querySelector('[data-testid="old-pane-head"] .old-page-img[data-page="1"]');
      return Boolean(img && img.complete && img.naturalWidth >= 900);
    }, null, { timeout: 15000 });

    // Verify historical comments (including resolved) appear in Base/Head & test snapshot labeling
    assert(diffState.baseCommentCount >= 1 || diffState.headCommentCount >= 1, `Expected comments attached to diff snapshots: ${JSON.stringify(diffState)}`);

    await diffPage.locator('[data-testid="old-label-btn"]').click();
    await diffPage.waitForSelector('[data-testid="old-label-modal"]:not(.old-hidden)', { timeout: 5000 });
    await diffPage.locator('[data-testid="old-label-input"]').fill('E2E Verified Revision');
    await diffPage.locator('[data-testid="old-label-save"]').click();
    await diffPage.waitForSelector('[data-testid="old-label-modal"]', { state: 'hidden', timeout: 8000 });
    await diffPage.waitForTimeout(400);
    const labeledOptionText = await diffPage.locator('[data-testid="old-head-select"]').evaluate((sel) => sel.options[sel.selectedIndex]?.textContent || '');
    assert(labeledOptionText.includes('E2E Verified Revision'), `Expected saved label in dropdown, got "${labeledOptionText}"`);

    // Verify Overleaf History TeX Diff tab & graceful token fallback
    await diffPage.locator('[data-testid="old-tab-tex"]').click();
    await diffPage.waitForTimeout(800);
    const texPanelText = await diffPage.locator('[data-testid="old-tex-diff-body"]').innerText();
    log(`TeX History Diff tab loaded (len=${texPanelText.length}, historyAvailable=${diffState.historyAvailable})`);

    // Token auth (cookie-less) to /history/tex-diff must degrade gracefully (HTTP 200, available: false, no 500)
    const tokenHistoryCheck = await page.evaluate(
      async ({ pid, tok }) => {
        const r = await fetch(`/_annotator/api/projects/${pid}/history/tex-diff?from_v=0&to_v=5`, {
          credentials: 'omit',
          headers: { Authorization: `Bearer ${tok}` },
        });
        return { status: r.status, body: await r.json() };
      },
      { pid: projectId, tok: rawToken }
    );
    assert.equal(tokenHistoryCheck.status, 200, 'Token history/tex-diff must return 200 graceful fallback');
    assert.equal(tokenHistoryCheck.body.available, false, 'Token history/tex-diff must report available:false');

    // Unauthenticated /snapshots & /diff must return 401
    const unauthDiffStatus = await page.evaluate(
      async ({ pid, b, h }) => {
        const r1 = await fetch(`/_annotator/api/projects/${pid}/snapshots`, { credentials: 'omit' });
        const r2 = await fetch(`/_annotator/api/projects/${pid}/diff?base=${b}&head=${h}`, { credentials: 'omit' });
        return { snaps: r1.status, diff: r2.status };
      },
      { pid: projectId, b: prevSnap.id, h: newestSnap.id }
    );
    assert.equal(unauthDiffStatus.snaps, 401);
    assert.equal(unauthDiffStatus.diff, 401);

    await diffPage.locator('[data-testid="old-tab-comments"]').click();
    await diffPage.waitForTimeout(250);
    await diffPage.screenshot({ path: path.join(TESTS_DIR, 'screenshot_diff_page.png') });
    assert.equal(diffPageErrors.length, 0, `Diff page JS errors: ${JSON.stringify(diffPageErrors)}`);
    await diffPage.close();
    log('Side-by-Side PDF Diff UI, Labeling, Overleaf History Bridge & Auth boundaries verified!');

    // Final CSP & console error check before closing reviewer context
    const finalCsp = await page.evaluate(() => window.__cspViolations || []);
    assert.equal(finalCsp.length, 0, `CSP violations: ${JSON.stringify(finalCsp)}`);
    assert.equal(pageErrors.length, 0, `Page errors: ${JSON.stringify(pageErrors)}`);
    const badConsole = consoleErrors.filter(
      (e) => e.includes('_annotator') || e.includes('Content Security Policy') || e.includes('removeChild') || e.includes('NotFoundError')
    );
    assert.equal(badConsole.length, 0, `Bad console errors: ${JSON.stringify(badConsole)}`);

    await reviewerCtx.close();

    runCli(['pull']);
    const inboxJson2 = JSON.parse(fs.readFileSync(path.join(outDir, 'inbox.json'), 'utf8'));
    assert.equal(inboxJson2.count, 2, 'Expected 2 open comments after resolving 2');

    fs.rmSync(tmpBase, { recursive: true, force: true });

    log('========================================================');
    log('ALL OPTIMIZATION & E2E CHECKS PASSED SUCCESSFULLY!');
    log(`65%-Zoom HD Crop sample (pypdfium2 260 DPI): ${hdCropPath} (${hdDims.w}x${hdDims.h})`);
    log(`1280x1707 ref photo POST median latency: ${medianMs}ms (< 200ms target!)`);
    log('========================================================');
  } finally {
    await browser.close();
  }
}

run().catch((err) => {
  console.error('[E2E] FAILED:', err);
  process.exit(1);
});
