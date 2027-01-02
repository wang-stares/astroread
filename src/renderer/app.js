/* 星阅 AstroRead — 应用主逻辑（文件浏览、选中、主题、灯箱、快捷键） */
(function () {
  'use strict';
  const omni = window.omni;
  const K = window.Kinds;
  const $ = function (s, r) { return (r || document).querySelector(s); };
  const $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  let bootTestMode = false;
  const A = {
    store: null, paths: { sep: (omni.platform === 'win32' ? '\\' : '/'), drives: [] }, theme: 'dark', view: 'grid',
    material: { supported: false, platform: '', build: 0, transparency: true, reason: 'platform', selected: 'solid', active: false },
    launch: { supported: false, enabled: true, simulated: true, actual: null, willLaunch: null, error: '' },
    sort: { key: 'name', dir: 'asc' }, textSize: 14,
    location: null, entries: [], filtered: [], selectedPath: null, selectedEntry: null,
    hist: [], hi: -1, search: '', seq: 0, metaBase: '', archiveOrigin: null
  };
  window.OmniApp = A;

  /* ------------------------- 工具 ------------------------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function fmtSize(n) {
    if (!Number.isFinite(n)) return '—';
    if (n < 1024) return n + ' B';
    const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + ' ' + u[i];
  }
  function fmtDate(ms) {
    if (!ms) return '—';
    const d = new Date(ms); const p = function (x) { return String(x).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  let toastTimer = null;
  function toastApp(msg) {
    const t = $('#toast'); if (!t) return;
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2400);
  }
  function copyPath(p) {
    try { navigator.clipboard.writeText(p).then(function () { toastApp('已复制路径'); }, function () {}); } catch (e) {}
  }
  function persist(patch) { Object.assign(A.store || (A.store = {}), patch); try { omni.setStore(patch); } catch (e) {} }

  /* ------------------------- 上次文件夹的轻量快照（首屏先画缓存，再后台刷新） ------------------------- */
  const DIR_CACHE_KEY = 'astroread.dirCache.v2';
  const DIR_CACHE_MAX_FOLDERS = 8;
  const DIR_CACHE_MAX_ENTRIES = 600;
  let dirCacheMem = null;
  function dirCacheData() {
    if (dirCacheMem) return dirCacheMem;
    try {
      const raw = window.localStorage ? localStorage.getItem(DIR_CACHE_KEY) : '';
      const obj = raw ? JSON.parse(raw) : {};
      dirCacheMem = (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
    } catch (e) { dirCacheMem = {}; }
    return dirCacheMem;
  }
  function readCachedDir(p) {
    if (!p) return null;
    try {
      const item = dirCacheData()[p];
      const res = item && item.res;
      if (!res || res.path !== p || !Array.isArray(res.entries)) return null;
      return res;
    } catch (e) { return null; }
  }
  function writeCachedDir(res) {
    if (bootTestMode || !res || !res.path || !Array.isArray(res.entries)) return;
    try {
      const data = dirCacheData();
      data[res.path] = {
        t: Date.now(),
        res: { path: res.path, name: res.name, parent: res.parent, entries: res.entries.slice(0, DIR_CACHE_MAX_ENTRIES) }
      };
      const keys = Object.keys(data).sort(function (a, b) { return ((data[b] && data[b].t) || 0) - ((data[a] && data[a].t) || 0); });
      keys.slice(DIR_CACHE_MAX_FOLDERS).forEach(function (k) { delete data[k]; });
      localStorage.setItem(DIR_CACHE_KEY, JSON.stringify(data));
    } catch (e) { /* 隐私模式 / 配额不足时忽略，不影响正常浏览 */ }
  }
  function sameDirEntries(a, b) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      const x = a[i], y = b[i];
      if (!x || !y) return false;
      if (x.path !== y.path || x.name !== y.name || x.isDir !== y.isDir || x.size !== y.size || x.mtimeMs !== y.mtimeMs || x.kind !== y.kind) return false;
    }
    return true;
  }

  /* ------------------------- 三栏布局：折叠、展开与无级缩放 ------------------------- */
  const LAYOUT = {
    version: 3,
    railCollapseAt: 48, railMax: 208, railWide: 136, railDefault: 56,
    browserCollapseAt: 120, browserDefault: 412,
    previewCollapseAt: 240,
    stripW: 34, gap: 10, collapsedGap: 4, pad: 14, collapsedPad: 8, splitterW: 12
  };
  A.layout = { version: LAYOUT.version, railW: LAYOUT.railDefault, browserW: LAYOUT.browserDefault, railCollapsed: false, browserCollapsed: false, previewCollapsed: false };
  let layoutSyncRaf = 0;
  let layoutDrag = null;
  let reopenDrag = null;
  let suppressReopenClick = null;

  function loadLayout(raw) {
    const r = (raw && typeof raw === 'object') ? raw : {};
    const num = function (v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; };
    const legacy = !(Number(r.version) >= LAYOUT.version);
    let bw = num(r.browserW, LAYOUT.browserDefault);
    // v0.7.6 的“最小宽度 320”存档（例如浏览器被卡在 320px）升级后恢复为舒适的默认宽度
    if (legacy && Math.abs(bw - 320) <= 1) bw = LAYOUT.browserDefault;
    let rw = num(r.railW, LAYOUT.railDefault);
    // v0.10.6 及更早版本的 68px 默认导航轨存档迁移到新的 56px 默认宽度
    if (legacy && Math.abs(rw - 68) <= 1) rw = LAYOUT.railDefault;
    A.layout = {
      version: LAYOUT.version,
      railW: clamp(rw, LAYOUT.railCollapseAt + 1, LAYOUT.railMax),
      browserW: clamp(bw, LAYOUT.browserCollapseAt + 1, 4096),
      railCollapsed: r.railCollapsed === true,
      browserCollapsed: r.browserCollapsed === true,
      previewCollapsed: r.previewCollapsed === true
    };
    if (A.layout.browserCollapsed && A.layout.previewCollapsed) A.layout.browserCollapsed = false;
  }
  function shellTight() { const l = A.layout; return !!(l.railCollapsed || l.browserCollapsed || l.previewCollapsed); }
  function shellPad() { return shellTight() ? LAYOUT.collapsedPad : LAYOUT.pad; }
  function shellGap() { return shellTight() ? LAYOUT.collapsedGap : LAYOUT.gap; }
  function shellInnerWidth() {
    const shell = $('#shell'); if (!shell) return 0;
    return Math.max(0, shell.clientWidth - shellPad() * 2);
  }
  function railSlotWidth() { return A.layout.railCollapsed ? LAYOUT.stripW : A.layout.railW; }
  function splitAvailWidth() { return Math.max(0, shellInnerWidth() - railSlotWidth() - 2 * shellGap()); }
  function maxBrowserWidth() {
    const avail = splitAvailWidth();
    return Math.max(LAYOUT.browserCollapseAt + 1, Math.floor(avail - (LAYOUT.previewCollapseAt + 1)));
  }
  function maxRailWidth() {
    const l = A.layout, gap = shellGap();
    let requiredAfter;
    if (l.previewCollapsed) requiredAfter = (LAYOUT.browserCollapseAt + 1) + gap + LAYOUT.stripW;
    else if (l.browserCollapsed) requiredAfter = LAYOUT.stripW + gap + (LAYOUT.previewCollapseAt + 1);
    else requiredAfter = l.browserW + gap + (LAYOUT.previewCollapseAt + 1);
    const avail = shellInnerWidth() - requiredAfter - gap;
    return Math.max(LAYOUT.railCollapseAt + 1, Math.min(LAYOUT.railMax, Math.floor(avail)));
  }
  function syncSplitters() {
    const shell = $('#shell'); if (!shell) return;
    const sr = shell.getBoundingClientRect();
    const place = function (el, prev) {
      if (!el || !prev || el.classList.contains('hidden') || prev.classList.contains('hidden')) return;
      const r = prev.getBoundingClientRect();
      el.style.left = Math.round(r.right - sr.left + shellGap() / 2 - LAYOUT.splitterW / 2) + 'px';
    };
    place($('#splitRail'), A.layout.railCollapsed ? $('#railReopen') : $('#sidebar'));
    place($('#splitBrowser'), A.layout.browserCollapsed ? $('#browserReopen') : $('#browser'));
  }
  function applyLayout(opts) {
    opts = opts || {};
    const l = A.layout, shell = $('#shell'); if (!shell) return;
    if (l.browserCollapsed && l.previewCollapsed) l.browserCollapsed = false;
    const dragging = opts.dragging === true;
    if (!dragging) {
      l.version = LAYOUT.version;
      l.railW = Math.round(clamp(l.railW, LAYOUT.railCollapseAt + 1, LAYOUT.railMax));
      l.browserW = Math.round(clamp(l.browserW, LAYOUT.browserCollapseAt + 1, 4096));
      if (!l.previewCollapsed) l.browserW = Math.min(l.browserW, maxBrowserWidth());
      if (!l.railCollapsed) l.railW = Math.min(l.railW, maxRailWidth());
    } else {
      l.railW = Math.max(0, Math.round(l.railW));
      l.browserW = Math.max(0, Math.round(l.browserW));
    }
    const root = document.documentElement;
    root.style.setProperty('--rail-w', (l.railCollapsed ? LAYOUT.stripW : l.railW) + 'px');
    root.style.setProperty('--browser-w', l.browserW + 'px');
    const sidebar = $('#sidebar'), browser = $('#browser'), preview = $('#preview');
    sidebar.classList.toggle('hidden', l.railCollapsed);
    sidebar.classList.toggle('rail-wide', l.railW >= LAYOUT.railWide);
    $('#railReopen').classList.toggle('hidden', !l.railCollapsed);
    browser.classList.toggle('hidden', l.browserCollapsed);
    $('#browserReopen').classList.toggle('hidden', !l.browserCollapsed);
    preview.classList.toggle('hidden', l.previewCollapsed);
    $('#previewReopen').classList.toggle('hidden', !l.previewCollapsed);
    shell.classList.toggle('rail-collapsed', l.railCollapsed);
    shell.classList.toggle('browser-collapsed', l.browserCollapsed);
    shell.classList.toggle('preview-collapsed', l.previewCollapsed);
    const br = browser.getBoundingClientRect(), pr = preview.getBoundingClientRect();
    browser.classList.toggle('browser-narrow', !l.browserCollapsed && br.width > 0 && br.width < 380);
    browser.classList.toggle('browser-tiny', !l.browserCollapsed && br.width > 0 && br.width < 300);
    browser.classList.toggle('browser-ultra', !l.browserCollapsed && br.width > 0 && br.width < 176);
    preview.classList.toggle('pv-compact', !l.previewCollapsed && pr.width > 0 && pr.width < 480);
    const syncBtn = function (id, expanded, panel) {
      const b = $(id); if (!b) return;
      b.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      b.title = expanded ? '收起' + panel : '展开' + panel;
      b.setAttribute('aria-label', expanded ? '收起' + panel : '展开' + panel);
    };
    syncBtn('#btnCollapseRail', !l.railCollapsed, '导航栏');
    syncBtn('#btnCollapseBrowser', !l.browserCollapsed, '文件列表');
    syncBtn('#btnCollapsePreview', !l.previewCollapsed, '预览面板');
    const spRail = $('#splitRail'), spBrowser = $('#splitBrowser');
    spRail.classList.toggle('hidden', l.railCollapsed);
    spBrowser.classList.toggle('hidden', l.browserCollapsed || l.previewCollapsed);
    spRail.setAttribute('aria-valuemin', String(LAYOUT.railCollapseAt + 1));
    spRail.setAttribute('aria-valuenow', String(l.railW));
    spRail.setAttribute('aria-valuemax', String(maxRailWidth()));
    spBrowser.setAttribute('aria-valuemin', String(LAYOUT.browserCollapseAt + 1));
    spBrowser.setAttribute('aria-valuenow', String(l.browserW));
    spBrowser.setAttribute('aria-valuemax', String(maxBrowserWidth()));
    const will = (layoutDrag && layoutDrag.kind === 'split' && layoutDrag.willCollapse) || '';
    document.body.classList.toggle('will-hide-rail', will === 'rail');
    document.body.classList.toggle('will-hide-browser', will === 'browser');
    document.body.classList.toggle('will-hide-preview', will === 'preview');
    const hint = $('#layoutHint');
    if (hint) {
      if (will) {
        hint.textContent = will === 'rail' ? '松开即可隐藏导航栏' : will === 'browser' ? '松开即可隐藏文件列表' : '松开即可隐藏预览';
        hint.classList.remove('hidden');
      } else hint.classList.add('hidden');
    }
    syncSplitters();
    if (opts.persist) persist({ layout: Object.assign({}, l) });
  }
  function scheduleLayoutSync() {
    if (layoutSyncRaf) return;
    layoutSyncRaf = requestAnimationFrame(function () {
      layoutSyncRaf = 0;
      if (layoutDrag && layoutDrag.kind === 'split') return;
      applyLayout({ dragging: !!(reopenDrag && reopenDrag.activated) });
    });
  }
  function setPanelWidth(panel, width, opts) {
    opts = opts || {};
    if (panel === 'rail') {
      if (width <= LAYOUT.railCollapseAt) {
        if (!A.layout.railCollapsed) setPanelCollapsed('rail', true, { persist: opts.persist !== false });
        return;
      }
      A.layout.railW = clamp(width, LAYOUT.railCollapseAt + 1, maxRailWidth());
    } else if (panel === 'browser') {
      if (A.layout.browserCollapsed || A.layout.previewCollapsed) return;
      if (width <= LAYOUT.browserCollapseAt) {
        setPanelCollapsed('browser', true, { persist: opts.persist !== false });
        return;
      }
      A.layout.browserW = clamp(width, LAYOUT.browserCollapseAt + 1, maxBrowserWidth());
    } else return;
    applyLayout({ persist: !!opts.persist });
  }
  function resetPanelWidth(panel) {
    setPanelWidth(panel, panel === 'rail' ? LAYOUT.railDefault : LAYOUT.browserDefault, { persist: true });
    toastApp(panel === 'rail' ? '导航栏宽度已恢复默认' : '文件列表宽度已恢复默认');
  }
  function collapseNotice(panel) {
    if (panel === 'rail') toastApp('导航栏已收起 · 点左侧「展开导航」或往右拖可展开');
    else if (panel === 'browser') toastApp('文件列表已收起 · 点「展开列表」或往右拖可展开');
    else toastApp('预览已收起 · 点右侧「展开预览」或往左拖可展开');
  }
  function setPanelCollapsed(panel, collapsed, opts) {
    opts = opts || {};
    const l = A.layout, next = !!collapsed;
    let was = false;
    if (panel === 'rail') { was = l.railCollapsed; l.railCollapsed = next; }
    else if (panel === 'browser') {
      was = l.browserCollapsed;
      l.browserCollapsed = next;
      if (next && l.previewCollapsed) l.previewCollapsed = false;
    } else if (panel === 'preview') {
      was = l.previewCollapsed;
      l.previewCollapsed = next;
      if (next && l.browserCollapsed) l.browserCollapsed = false;
    } else return;
    applyLayout({ persist: opts.persist !== false });
    if (next && !was && opts.notice !== false) collapseNotice(panel);
    if (opts.focus) {
      let target = null;
      if (panel === 'rail') target = next ? $('#railReopen') : $('#btnCollapseRail');
      else if (panel === 'browser') target = next ? $('#browserReopen') : $('#btnCollapseBrowser');
      else target = next ? $('#previewReopen') : $('#btnCollapsePreview');
      if (target) { try { target.focus({ preventScroll: true }); } catch (e) {} }
    }
  }
  function togglePanelCollapsed(panel) { setPanelCollapsed(panel, !A.layout[panel + 'Collapsed'], { focus: true }); }
  // 外部入口（桌面 / 资源管理器 / 命令行 / 二次启动 / 拖放）打开文件：默认收起导航栏与文件列表，让预览区占满窗口。
  // 只在本次会话生效，不写回已保存的布局偏好。
  function focusOnExternalFile() {
    const l = A.layout;
    if (l.railCollapsed && l.browserCollapsed && !l.previewCollapsed) return;
    l.railCollapsed = true;
    l.browserCollapsed = true;
    l.previewCollapsed = false;
    applyLayout({ persist: false });
  }
  function finishLayoutDrag() {
    if (!layoutDrag) return;
    const d = layoutDrag; layoutDrag = null;
    d.handle.classList.remove('dragging');
    document.body.classList.remove('col-resizing');
    try { d.handle.releasePointerCapture(d.pointerId); } catch (e) {}
    if (d.willCollapse === 'rail') {
      A.layout.railW = clamp(d.startW, LAYOUT.railCollapseAt + 1, LAYOUT.railMax);
      setPanelCollapsed('rail', true);
    } else if (d.willCollapse === 'browser') {
      A.layout.browserW = clamp(d.startW, LAYOUT.browserCollapseAt + 1, Math.max(LAYOUT.browserCollapseAt + 1, maxBrowserWidth()));
      setPanelCollapsed('browser', true);
    } else if (d.willCollapse === 'preview') {
      A.layout.browserW = Math.max(LAYOUT.browserCollapseAt + 1, Math.round(d.startW));
      setPanelCollapsed('preview', true);
    } else if (d.panel === 'rail') {
      A.layout.railW = clamp(A.layout.railW, LAYOUT.railCollapseAt + 1, maxRailWidth());
      applyLayout({ persist: true });
    } else {
      A.layout.browserW = clamp(A.layout.browserW, LAYOUT.browserCollapseAt + 1, maxBrowserWidth());
      applyLayout({ persist: true });
    }
    document.body.classList.remove('will-hide-rail', 'will-hide-browser', 'will-hide-preview');
    const hint = $('#layoutHint'); if (hint) hint.classList.add('hidden');
  }
  function bindLayoutSplitters() {
    [['#splitRail', 'rail'], ['#splitBrowser', 'browser']].forEach(function (pair) {
      const el = $(pair[0]), panel = pair[1];
      if (!el) return;
      el.addEventListener('pointerdown', function (e) {
        if (el.classList.contains('hidden')) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.preventDefault();
        layoutDrag = {
          kind: 'split', handle: el, panel: panel, pointerId: e.pointerId, startX: e.clientX,
          startW: panel === 'rail' ? A.layout.railW : A.layout.browserW, willCollapse: ''
        };
        el.classList.add('dragging'); document.body.classList.add('col-resizing');
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        try { el.focus({ preventScroll: true }); } catch (err) {}
      });
      el.addEventListener('pointermove', function (e) {
        if (!layoutDrag || layoutDrag.kind !== 'split' || layoutDrag.handle !== el || layoutDrag.pointerId !== e.pointerId) return;
        const dx = e.clientX - layoutDrag.startX;
        if (layoutDrag.panel === 'rail') {
          const raw = clamp(layoutDrag.startW + dx, 0, maxRailWidth());
          A.layout.railW = raw;
          layoutDrag.willCollapse = raw <= LAYOUT.railCollapseAt ? 'rail' : '';
          applyLayout({ dragging: true });
        } else {
          const avail = splitAvailWidth();
          const raw = clamp(layoutDrag.startW + dx, 0, avail);
          A.layout.browserW = raw;
          const previewW = avail - raw;
          layoutDrag.willCollapse = raw <= LAYOUT.browserCollapseAt ? 'browser' : (previewW <= LAYOUT.previewCollapseAt ? 'preview' : '');
          applyLayout({ dragging: true });
        }
      });
      const end = function (e) {
        if (!layoutDrag || layoutDrag.kind !== 'split' || layoutDrag.handle !== el) return;
        if (e && e.pointerId != null && e.pointerId !== layoutDrag.pointerId) return;
        finishLayoutDrag();
      };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
      el.addEventListener('lostpointercapture', function () { if (layoutDrag && layoutDrag.kind === 'split' && layoutDrag.handle === el) finishLayoutDrag(); });
      el.addEventListener('dblclick', function (e) { e.preventDefault(); resetPanelWidth(panel); });
      el.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        const step = e.shiftKey ? 32 : 12;
        const delta = e.key === 'ArrowRight' ? step : -step;
        const cur = panel === 'rail' ? A.layout.railW : A.layout.browserW;
        setPanelWidth(panel, cur + delta, { persist: true });
      });
    });
  }
  function expandFromStrip(panel, progress) {
    if (panel === 'rail') {
      A.layout.railCollapsed = false;
      A.layout.railW = clamp(LAYOUT.stripW + progress, LAYOUT.railCollapseAt + 1, maxRailWidth());
    } else if (panel === 'browser') {
      A.layout.browserCollapsed = false;
      if (A.layout.previewCollapsed) A.layout.previewCollapsed = false;
      A.layout.browserW = clamp(LAYOUT.stripW + progress, LAYOUT.browserCollapseAt + 1, maxBrowserWidth());
    } else {
      A.layout.previewCollapsed = false;
      if (A.layout.browserCollapsed) A.layout.browserCollapsed = false;
      const avail = splitAvailWidth();
      const maxPw = Math.max(LAYOUT.previewCollapseAt + 1, avail - (LAYOUT.browserCollapseAt + 1));
      const pw = clamp(LAYOUT.stripW + progress, LAYOUT.previewCollapseAt + 1, maxPw);
      A.layout.browserW = Math.max(LAYOUT.browserCollapseAt + 1, avail - pw);
    }
    applyLayout({ dragging: true });
  }
  function onReopenMove(e) {
    if (!reopenDrag || e.pointerId !== reopenDrag.pointerId) return;
    const progress = (e.clientX - reopenDrag.startX) * reopenDrag.dir;
    if (!reopenDrag.activated) {
      if (progress < 10) return;
      reopenDrag.activated = true;
      document.body.classList.add('col-resizing');
    }
    expandFromStrip(reopenDrag.panel, progress);
  }
  function onReopenEnd(e) {
    if (!reopenDrag || (e && e.pointerId != null && e.pointerId !== reopenDrag.pointerId)) return;
    const d = reopenDrag; reopenDrag = null;
    document.removeEventListener('pointermove', onReopenMove);
    document.removeEventListener('pointerup', onReopenEnd);
    document.removeEventListener('pointercancel', onReopenEnd);
    try { d.el.releasePointerCapture(d.pointerId); } catch (err) {}
    document.body.classList.remove('col-resizing');
    if (d.activated) {
      applyLayout({ persist: true });
      suppressReopenClick = d.panel;
      setTimeout(function () { if (suppressReopenClick === d.panel) suppressReopenClick = null; }, 0);
    }
  }
  function bindReopenStrips() {
    [['railReopen', 'rail', 1], ['browserReopen', 'browser', 1], ['previewReopen', 'preview', -1]].forEach(function (t) {
      const el = $('#' + t[0]); if (!el) return;
      el.addEventListener('pointerdown', function (e) {
        if (el.classList.contains('hidden')) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        reopenDrag = { el: el, panel: t[1], dir: t[2], pointerId: e.pointerId, startX: e.clientX, activated: false };
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        document.addEventListener('pointermove', onReopenMove);
        document.addEventListener('pointerup', onReopenEnd);
        document.addEventListener('pointercancel', onReopenEnd);
      });
    });
  }
  function consumeReopenClick(panel) {
    if (suppressReopenClick === panel) { suppressReopenClick = null; return true; }
    return false;
  }

  /* ------------------------- 未保存确认（保存 / 不保存 / 取消） ------------------------- */
  const UNS = { resolver: null };
  function askUnsaved() {
    return new Promise(function (resolve) {
      UNS.resolver = resolve;
      const name = (A.selectedEntry && A.selectedEntry.name) || '当前文件';
      $('#unsavedMsg').textContent = '「' + name + '」还有未保存的修改。要先保存吗？';
      $('#unsavedModal').classList.remove('hidden');
      try { $('#unsavedSave').focus(); } catch (e) {}
    });
  }
  function closeUnsaved(choice) {
    if (!UNS.resolver) return;
    const r = UNS.resolver; UNS.resolver = null;
    $('#unsavedModal').classList.add('hidden');
    r(choice);
  }
  const OPEN_MENU = { open: false };
  function closeOpenMenu() {
    if (!OPEN_MENU.open) return;
    OPEN_MENU.open = false;
    $('#openMenu').classList.add('hidden');
    $('#btnOpenMenu').setAttribute('aria-expanded', 'false');
  }
  // 下拉菜单用 fixed 定位并钳在视口内：文件列表拖得很窄时，菜单不会从左侧溢出面板被裁掉。
  function positionOpenMenu() {
    const btn = $('#btnOpenMenu'), menu = $('#openMenu');
    if (!btn || !menu || !OPEN_MENU.open) return;
    const pad = 8;
    const r = btn.getBoundingClientRect();
    const mw = menu.offsetWidth || 212;
    const mh = menu.offsetHeight || 86;
    let left = r.left;
    if (left + mw > window.innerWidth - pad) left = window.innerWidth - pad - mw;
    if (left < pad) left = pad;
    let top = r.bottom + 7;
    if (top + mh > window.innerHeight - pad) top = Math.max(pad, r.top - mh - 7);
    menu.style.position = 'fixed';
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
    menu.style.right = 'auto';
  }
  function toggleOpenMenu(force) {
    const next = typeof force === 'boolean' ? force : !OPEN_MENU.open;
    OPEN_MENU.open = next;
    $('#openMenu').classList.toggle('hidden', !next);
    $('#btnOpenMenu').setAttribute('aria-expanded', next ? 'true' : 'false');
    if (next) positionOpenMenu();
  }
  function kindLabel(entry) { const m = K.META[entry.kind]; return (m && m.label) || '文件'; }
  function tileMark(entry) { const m = K.META[entry.kind] || K.META.binary; if ((entry.kind === 'binary' || entry.kind === 'archive') && entry.ext) return entry.ext.slice(0, 4).toUpperCase(); if (entry.kind === 'netpbm' && entry.ext) return entry.ext.toUpperCase(); return m.mark; }
  function tileGrad(entry) { const m = K.META[entry.kind] || K.META.binary; return 'linear-gradient(140deg,' + m.grad[0] + ',' + m.grad[1] + ')'; }
  function tileColor(entry) { const m = K.META[entry.kind] || K.META.binary; return entry.isDir ? '#2e6bff' : m.grad[0]; }
  function setPageTitle(page) { const el = $('#tbPage'); if (el) el.textContent = page; }
  const IMG_KINDS = ['image', 'heic', 'tiff', 'psd', 'raw'];
  const PLAIN_IMG = /\.(jpe?g|jfif|png|apng|gif|webp|bmp|svg|ico|avif)$/i;

  /* ------------------------- 主题与侧栏 ------------------------- */
  function systemTheme() {
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  function resolveTheme(pref) {
    return pref === 'system' ? systemTheme() : (pref === 'dark' ? 'dark' : 'light');
  }
  function themePref() {
    const t = A.store && A.store.theme;
    return (t === 'light' || t === 'dark' || t === 'system') ? t : 'system';
  }
  function applyTheme(t) {
    A.theme = t;
    document.documentElement.setAttribute('data-theme', t);
    const use = $('#btnTheme use');
    if (use) use.setAttribute('href', t === 'dark' ? '#i-sun' : '#i-moon');
    const tip = t === 'dark' ? '切换到浅色主题' : '切换到深色主题';
    $('#btnTheme').title = tip; $('#btnTheme').setAttribute('data-tip', tip);
    syncThemeSeg();
  }
  function syncThemeSeg() {
    const pref = themePref();
    $$('#themeSeg [data-theme-choice]').forEach(function (b) {
      const on = b.dataset.themeChoice === pref;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setThemePref(pref) {
    if (pref !== 'light' && pref !== 'dark' && pref !== 'system') return;
    persist({ theme: pref });
    applyTheme(resolveTheme(pref));
  }

  /* ------------------------- 窗口材质（Windows 11 云母 Mica） ------------------------- */
  function materialPref() {
    return (A.store && A.store.windowMaterial === 'mica') ? 'mica' : 'solid';
  }
  function materialSupported() {
    return !!(A.material && A.material.supported);
  }
  function micaActive() {
    return materialPref() === 'mica' && materialSupported() && A.material.transparency !== false;
  }
  function setMaterialInfo(info) {
    A.material = Object.assign({
      supported: false, platform: '', build: 0, transparency: true, reason: 'unsupported', selected: materialPref(), active: false
    }, info || {});
    applyMaterial();
    syncMaterialSeg();
  }
  async function refreshMaterialInfo() {
    let info = null;
    if (omni.materialInfo) {
      try { info = await omni.materialInfo(); } catch (e) { info = null; }
    }
    setMaterialInfo(info);
  }
  function applyMaterial() {
    const active = micaActive();
    document.documentElement.setAttribute('data-material', active ? 'mica' : 'solid');
    if (A.material) A.material.active = active;
    updateMicaNote();
  }
  function syncMaterialSeg() {
    const pref = materialPref();
    $$('#materialSeg [data-material-choice]').forEach(function (b) {
      const on = b.dataset.materialChoice === pref;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function updateMicaNote() {
    const note = $('#micaNote'); const text = $('#micaNoteText'); const link = $('#micaOpenSettings');
    if (!note || !text) return;
    const pref = materialPref();
    const info = A.material || {};
    let msg = '', showLink = false;
    if (pref === 'mica' && !info.supported) {
      if (info.reason === 'windows-build') {
        msg = '当前 Windows 版本不支持云母材质（需要 Windows 11 22H2 及以上）；窗口会保持纯色背景，偏好已保存，升级系统后自动生效。';
      } else {
        msg = '当前系统不支持云母材质（需要 Windows 11 22H2 及以上）；窗口会保持纯色背景，偏好已保存，在支持的 Windows 11 上会自动生效。';
      }
    } else if (pref === 'mica' && info.supported && info.transparency === false) {
      msg = 'Windows 的「透明效果」已关闭，云母暂时会显示为纯色；开启后会自动恢复云母底纹。';
      showLink = true;
    } else {
      note.classList.add('hidden');
      if (link) link.classList.add('hidden');
      return;
    }
    text.textContent = msg;
    note.classList.remove('hidden');
    if (link) link.classList.toggle('hidden', !showLink);
  }
  function setMaterialPref(pref) {
    if (pref !== 'solid' && pref !== 'mica') return;
    persist({ windowMaterial: pref });
    applyMaterial();
    syncMaterialSeg();
  }

  /* ------------------------- 开机自启动（Windows 登录项） ------------------------- */
  function launchPref() {
    return !(A.store && A.store.launchAtLogin === false);
  }
  function syncLaunchSetting() {
    const btn = $('[data-launch-setting]');
    if (btn) btn.setAttribute('aria-checked', launchPref() ? 'true' : 'false');
    updateLaunchNote();
  }
  function updateLaunchNote() {
    const note = $('#launchNote'); const text = $('#launchNoteText');
    if (!note || !text) return;
    const info = A.launch || {};
    const enabled = launchPref();
    let msg = '';
    if (info.error) {
      msg = '写入系统启动项失败：' + info.error + '；可稍后重试。';
    } else if (!info.supported) {
      msg = '当前系统不支持开机自动启动（仅支持 Windows）；偏好已保存，在 Windows 上会自动生效。';
    } else if (enabled && info.actual === true && info.willLaunch === false) {
      msg = 'Windows 已在任务管理器中关闭了星阅的启动项，请到「任务管理器 → 启动应用」中重新启用。';
    } else {
      note.classList.add('hidden');
      return;
    }
    text.textContent = msg;
    note.classList.remove('hidden');
  }
  function setLaunchInfo(info) {
    A.launch = Object.assign({
      supported: false, enabled: launchPref(), simulated: true, actual: null, willLaunch: null, error: ''
    }, info || {});
    syncLaunchSetting();
  }
  async function refreshLaunchInfo() {
    let info = null;
    if (omni.launchInfo) {
      try { info = await omni.launchInfo(); } catch (e) { info = null; }
    }
    setLaunchInfo(info);
  }
  async function setLaunchPref(next) {
    const val = !!next;
    if (A.store) A.store.launchAtLogin = val;
    let info = null;
    try {
      if (omni.setLaunchAtLogin) info = await omni.setLaunchAtLogin(val);
      else persist({ launchAtLogin: val });
    } catch (e) {
      A.launch = Object.assign({}, A.launch, { error: (e && e.message) || String(e) });
    }
    if (info && typeof info === 'object') {
      A.launch = Object.assign({}, A.launch, info);
    } else if (omni.launchInfo) {
      try { const fresh = await omni.launchInfo(); if (fresh) A.launch = Object.assign({}, A.launch, fresh); } catch (e) {}
    }
    syncLaunchSetting();
    toastApp(val ? '已开启开机自动启动' : '已关闭开机自动启动');
  }
  function sidebarItem(opts) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rail-btn';
    b.dataset.path = opts.path; b.title = opts.title || opts.path;
    b.setAttribute('data-tip', opts.label); b.setAttribute('aria-label', opts.label);
    b.innerHTML = '<svg class="ic"><use href="#' + opts.icon + '"/></svg>';
    const lab = document.createElement('span'); lab.className = 'rail-label'; lab.textContent = opts.label;
    b.appendChild(lab);
    if (opts.onClick) b.addEventListener('click', opts.onClick);
    return b;
  }
  function renderSidebar() {
    const p = A.paths;
    const places = [
      [p.home, '主文件夹', 'i-home'], [p.desktop, '桌面', 'i-desktop'], [p.documents, '文档', 'i-doc'],
      [p.downloads, '下载', 'i-download'], [p.pictures, '图片', 'i-image'], [p.music, '音乐', 'i-music'], [p.videos, '视频', 'i-video']
    ].filter(function (x) { return x[0]; });
    const host = $('#placesList'); host.innerHTML = '';
    places.forEach(function (pl) { host.appendChild(sidebarItem({ icon: pl[2], label: pl[1], path: pl[0] })); });
    renderDrives();
  }
  function renderDrives() {
    const dr = $('#drivesList'); if (!dr) return;
    dr.innerHTML = '';
    ((A.paths && A.paths.drives) || []).forEach(function (d) { dr.appendChild(sidebarItem({ icon: 'i-drive', label: d.name, path: d.path })); });
  }
  function recentTile(r, cls) {
    const m = K.META[r.kind] || K.META.binary;
    const tile = document.createElement('span'); tile.className = cls || 'sb-recent-tile';
    tile.style.setProperty('--tc', m.grad[0]);
    if (r.kind === 'image' && PLAIN_IMG.test(r.name) && r.url) {
      const img = document.createElement('img'); img.src = r.url; img.loading = 'lazy'; img.alt = '';
      img.onerror = function () { tile.innerHTML = ''; tile.textContent = 'IMG'; };
      tile.appendChild(img);
    } else {
      tile.textContent = ((r.kind === 'binary' || r.kind === 'archive') && r.name && r.name.indexOf('.') > 0) ? r.name.split('.').pop().slice(0, 4).toUpperCase() : (r.kind === 'netpbm' && r.name && r.name.indexOf('.') > 0 ? r.name.split('.').pop().toUpperCase() : m.mark);
    }
    return tile;
  }
  function shortParent(p) {
    const parts = String(p || '').split(/[\\/]+/).filter(Boolean);
    return parts.length >= 2 ? parts[parts.length - 2] : '';
  }
  function renderWelcomeRecent() {
    const host = $('#wcRecent'); if (!host) return;
    host.innerHTML = '';
    const rec = ((A.store && A.store.recentFiles) || []).slice(0, 8);
    const empty = $('#wcRecentEmpty'); if (empty) empty.classList.toggle('hidden', rec.length > 0);
    host.classList.toggle('hidden', !rec.length);
    const meta = $('#wcRecentMeta'); if (meta) meta.textContent = rec.length ? '点击即可打开' : '';
    rec.forEach(function (r) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'wc-file'; b.dataset.recentPath = r.path; b.title = r.path;
      b.appendChild(recentTile(r, 'sb-recent-tile'));
      const info = document.createElement('span'); info.className = 'wc-file-info';
      const nm = document.createElement('span'); nm.className = 'wc-file-name'; nm.textContent = r.name;
      const sub = document.createElement('span'); sub.className = 'wc-file-meta';
      const bits = []; if (r.time) bits.push(fmtDate(r.time));
      const parent = shortParent(r.path); if (parent) bits.push(parent);
      sub.textContent = bits.join(' · ') || r.path;
      info.appendChild(nm); info.appendChild(sub); b.appendChild(info); host.appendChild(b);
    });
  }
  function renderWelcomePlaces() {
    const host = $('#wcPlaces'); if (!host) return;
    const p = A.paths || {}; host.innerHTML = '';
    const places = [
      [p.home, '主文件夹', 'i-home'], [p.desktop, '桌面', 'i-desktop'], [p.documents, '文档', 'i-doc'],
      [p.downloads, '下载', 'i-download'], [p.pictures, '图片', 'i-image'], [p.music, '音乐', 'i-music'], [p.videos, '视频', 'i-video']
    ];
    (p.drives || []).forEach(function (d) { places.push([d.path, d.name, 'i-drive']); });
    const seen = {};
    places.forEach(function (pl) {
      if (!pl[0] || seen[pl[0]]) return; seen[pl[0]] = true;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'wc-place'; b.dataset.placePath = pl[0]; b.title = pl[0];
      b.innerHTML = '<span class="wc-place-ic"><svg class="ic"><use href="#' + pl[2] + '"/></svg></span>';
      const nm = document.createElement('span'); nm.className = 'wc-place-nm'; nm.textContent = pl[1]; b.appendChild(nm);
      host.appendChild(b);
    });
    const wrap = $('#wcPlacesWrap'); if (wrap) wrap.classList.toggle('hidden', !host.children.length);
  }
  function renderSidebarActive() {
    const cur = A.location && A.location.type === 'folder' ? A.location.path : null;
    $$('#sidebar .rail-btn[data-path]').forEach(function (b) {
      b.classList.toggle('active', !!cur && b.dataset.path === cur);
    });
    $('#navHome').classList.toggle('active', !A.location);
  }
  function addRecentFile(entry) {
    if (!entry || entry.isDir) return;
    const item = { path: entry.path, name: entry.name, kind: entry.kind, url: entry.url, time: Date.now() };
    const rf = ((A.store && A.store.recentFiles) || []).filter(function (x) { return x.path !== entry.path; });
    const next = [item].concat(rf).slice(0, 14);
    persist({ recentFiles: next });
    // 首页不可见时先不重建最近列表，等回到首页时再统一重绘，避免每次点文件都做无用 DOM 更新
    const welcome = $('#welcome');
    if (!welcome || !welcome.classList.contains('hidden')) renderWelcomeRecent();
  }

  /* ------------------------- 列表渲染 ------------------------- */
  function makeTile(entry) {
    const t = document.createElement('div');
    t.className = 'tilebg';
    t.style.setProperty('--tc', tileColor(entry));
    const mark = tileMark(entry);
    if (mark === 'folder') {
      t.innerHTML = '<span class="tile-mark"><svg class="ic"><use href="#i-folder"/></svg></span>';
    } else {
      const m = document.createElement('span'); m.className = 'tile-mark';
      if (mark === '▶' || mark === '♪') { m.innerHTML = '<svg class="ic"><use href="' + (mark === '▶' ? '#i-play' : '#i-music') + '"/></svg>'; }
      else m.textContent = mark;
      t.appendChild(m);
    }
    // 仅在扩展名能补充信息时显示说明文字（如 W → DOCX、♪ → MP3），避免「TXT / TXT」重复
    if (!entry.isDir) {
      const extText = (entry.ext || entry.kind).toUpperCase().slice(0, 7);
      if (extText && extText !== String(mark).toUpperCase()) {
        const ext = document.createElement('span'); ext.className = 'tile-ext';
        ext.textContent = extText;
        t.appendChild(ext);
      }
    }
    return t;
  }
  function buildCard(entry) {
    const card = document.createElement('div');
    card.className = 'fcard'; card.dataset.path = entry.path; card.title = entry.name;
    const thumb = document.createElement('div'); thumb.className = 'fthumb';
    if (entry.isDir) {
      thumb.appendChild(makeTile(entry));
    } else if (entry.kind === 'image' && entry.ext !== 'svg') {
      const img = document.createElement('img'); img.loading = 'lazy'; img.decoding = 'async'; img.src = entry.url; img.alt = '';
      img.onerror = function () { thumb.innerHTML = ''; thumb.appendChild(makeTile(entry)); };
      thumb.appendChild(img);
    } else if (entry.ext === 'svg') {
      const img = document.createElement('img'); img.loading = 'lazy'; img.src = entry.url; img.alt = ''; img.style.objectFit = 'contain'; img.style.padding = '10px'; img.style.background = 'transparent';
      img.onerror = function () { thumb.innerHTML = ''; thumb.appendChild(makeTile(entry)); };
      thumb.appendChild(img);
    } else {
      thumb.appendChild(makeTile(entry));
    }
    if (entry.live) { const lp = document.createElement('span'); lp.className = 'live-pill'; lp.innerHTML = '<i></i>LIVE'; thumb.appendChild(lp); }
    const name = document.createElement('div'); name.className = 'fname'; name.textContent = entry.name;
    const meta = document.createElement('div'); meta.className = 'fmeta';
    meta.textContent = entry.isDir ? '文件夹' : (fmtSize(entry.size) + ' · ' + kindLabel(entry));
    card.appendChild(thumb); card.appendChild(name); card.appendChild(meta);
    return card;
  }
  function buildRow(entry) {
    const row = document.createElement('div');
    row.className = 'frow'; row.dataset.path = entry.path; row.title = entry.name;
    const small = document.createElement('div'); small.className = 'fsmall';
    if (entry.isDir) {
      const t = document.createElement('div'); t.className = 'fsmall-tile';
      t.style.setProperty('--tc', '#2e6bff');
      t.innerHTML = '<svg class="ic" style="width:15px;height:15px"><use href="#i-folder"/></svg>';
      small.appendChild(t);
    } else if (entry.kind === 'image' && entry.ext !== 'svg') {
      const img = document.createElement('img'); img.loading = 'lazy'; img.src = entry.url; img.alt = '';
      img.onerror = function () { small.innerHTML = ''; const t = document.createElement('div'); t.className = 'fsmall-tile'; t.style.setProperty('--tc', tileColor(entry)); t.innerHTML = '<span>' + esc(tileMark(entry)) + '</span>'; small.appendChild(t); };
      small.appendChild(img);
    } else {
      const t = document.createElement('div'); t.className = 'fsmall-tile';
      t.style.setProperty('--tc', tileColor(entry));
      t.innerHTML = '<span>' + esc(tileMark(entry)) + '</span>';
      small.appendChild(t);
    }
    const name = document.createElement('span'); name.className = 'c-name'; name.textContent = entry.name;
    const kind = document.createElement('span'); kind.className = 'c-kind'; kind.textContent = entry.isDir ? '文件夹' : kindLabel(entry);
    const size = document.createElement('span'); size.className = 'c-size'; size.textContent = entry.isDir ? '—' : fmtSize(entry.size);
    const date = document.createElement('span'); date.className = 'c-date'; date.textContent = fmtDate(entry.mtimeMs).slice(5);
    row.appendChild(small); row.appendChild(name); row.appendChild(kind); row.appendChild(size); row.appendChild(date);
    return row;
  }
  /* 列表渐进渲染：大目录先同步画出首屏一屏左右，剩余条目分片补齐，避免一次创建上千 DOM 卡住主线程 */
  const LIST_FIRST_CHUNK = 140;
  const LIST_NEXT_CHUNK = 240;
  let listRenderGen = 0;
  let listNodeByPath = new Map();
  let listSelectedEl = null;
  const lowerNameCache = new WeakMap();
  function lowerName(entry) {
    if (!entry) return '';
    let v = lowerNameCache.get(entry);
    if (v === undefined) { v = String(entry.name || '').toLowerCase(); lowerNameCache.set(entry, v); }
    return v;
  }
  function setListSelected(el, scroll) {
    if (listSelectedEl && listSelectedEl !== el) listSelectedEl.classList.remove('selected');
    listSelectedEl = el || null;
    if (!el) return;
    el.classList.add('selected');
    if (scroll !== false) { try { el.scrollIntoView({ block: 'nearest' }); } catch (e) {} }
  }
  function renderList() {
    const list = $('#fileList');
    const gen = ++listRenderGen;
    const view = A.view;
    const items = A.filtered;
    list.className = view;
    list.innerHTML = '';
    listNodeByPath = new Map();
    listSelectedEl = null;
    $('#listHead').classList.toggle('hidden', view !== 'list');
    const empty = !items.length;
    $('#listEmpty').classList.toggle('hidden', !empty);
    if (empty) $('#listEmptyText').textContent = A.search ? '没有匹配「' + A.search + '」的文件' : '这个文件夹是空的';

    let idx = 0;
    function appendUntil(limit) {
      const end = Math.min(items.length, limit);
      if (idx >= end) return;
      const frag = document.createDocumentFragment();
      for (; idx < end; idx++) {
        const entry = items[idx];
        const node = view === 'grid' ? buildCard(entry) : buildRow(entry);
        listNodeByPath.set(entry.path, node);
        frag.appendChild(node);
      }
      list.appendChild(frag);
      if (A.selectedPath) {
        const sel = listNodeByPath.get(A.selectedPath);
        if (sel && sel !== listSelectedEl) setListSelected(sel, false);
      }
    }
    appendUntil(LIST_FIRST_CHUNK);
    updateFoot();
    highlightSelection(false);
    if (idx < items.length) {
      const step = function () {
        if (gen !== listRenderGen || A.view !== view) return;
        appendUntil(idx + LIST_NEXT_CHUNK);
        if (idx < items.length) setTimeout(step, 0);
        else highlightSelection(false);
      };
      setTimeout(step, 0);
    }
  }
  function highlightSelection(scroll) {
    if (!A.selectedPath) { setListSelected(null); return; }
    const el = listNodeByPath.get(A.selectedPath);
    if (el && el.isConnected) setListSelected(el, scroll);
    else setListSelected(null);
  }
  function updateFoot() {
    const fc = $('#footCount');
    fc.textContent = A.filtered.length + (A.filtered.length !== A.entries.length ? ' / ' + A.entries.length : '') + ' 个项目';
    $('#footSel').textContent = A.selectedEntry ? ('已选：' + A.selectedEntry.name) : '';
    const sub = $('#browserSub');
    if (sub && A.location) {
      const dirs = A.entries.filter(function (e) { return e.isDir; }).length;
      const files = A.entries.length - dirs;
      const size = A.entries.reduce(function (n, e) { return n + (e.isDir ? 0 : (e.size || 0)); }, 0);
      const parts = [A.entries.length + ' 个项目'];
      if (A.location.type === 'folder') parts.push(dirs + ' 个文件夹');
      parts.push(files + ' 个文件');
      if (size > 0) parts.push(fmtSize(size));
      sub.textContent = parts.join(' · ');
    }
  }
  let sortCollator = null;
  function getSortCollator() {
    if (sortCollator) return sortCollator;
    try { sortCollator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' }); }
    catch (e) { sortCollator = { compare: function (a, b) { return String(a).localeCompare(String(b)); } }; }
    return sortCollator;
  }
  function sortEntries(arr) {
    const key = A.sort.key, s = A.sort.dir === 'desc' ? -1 : 1;
    const coll = getSortCollator();
    arr.sort(function (a, b) {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      let r = 0;
      if (key === 'name') r = coll.compare(a.name, b.name);
      else if (key === 'size') r = (a.size || 0) - (b.size || 0);
      else if (key === 'date') r = (a.mtimeMs || 0) - (b.mtimeMs || 0);
      else if (key === 'kind') r = coll.compare(a.kind, b.kind) || coll.compare(a.name, b.name);
      return r * s;
    });
  }
  function applyFilter() {
    cancelSearchTimer();
    const q = A.search.trim().toLowerCase();
    A.filtered = q ? A.entries.filter(function (e) { return lowerName(e).indexOf(q) >= 0; }) : A.entries.slice();
    sortEntries(A.filtered);
    renderList();
    updatePreviewNav();
  }
  /* 搜索输入防抖 + 中文输入法组合态：连续打字和拼音候选阶段不再每个按键都整表重绘 */
  const SEARCH_DEBOUNCE_MS = 90;
  let searchTimer = 0;
  let searchComposing = false;
  function cancelSearchTimer() {
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = 0; }
  }
  function flushPendingSearch() {
    if (!searchTimer) return;
    cancelSearchTimer();
    applyFilter();
  }

  /* ------------------------- 导航 ------------------------- */
  function splitPath(p) {
    const parts = [];
    if (A.paths.sep === '\\') {
      const drive = p.slice(0, 2);
      parts.push({ name: drive, path: drive + '\\' });
      let cur = drive + '\\';
      p.slice(3).split('\\').filter(Boolean).forEach(function (seg) { cur = cur.endsWith('\\') ? cur + seg : cur + '\\' + seg; parts.push({ name: seg, path: cur }); });
    } else {
      parts.push({ name: '/', path: '/' });
      let cur = '';
      p.split('/').filter(Boolean).forEach(function (seg) { cur += '/' + seg; parts.push({ name: seg, path: cur }); });
    }
    return parts;
  }
  function renderCrumbs() {
    const host = $('#crumbs'); host.innerHTML = '';
    if (!A.location) { host.innerHTML = '<span class="crumb last">首页</span>'; return; }
    if (A.location.type === 'files') { host.innerHTML = '<span class="crumb last">' + A.entries.length + ' 个文件</span>'; return; }
    let parts = splitPath(A.location.path);
    let show = parts;
    let ellipsis = false;
    if (parts.length > 4) { show = [parts[0], null].concat(parts.slice(-2)); ellipsis = true; }
    show.forEach(function (pt, i) {
      if (i > 0) { const sp = document.createElement('span'); sp.className = 'crumb-sep'; sp.textContent = '›'; host.appendChild(sp); }
      if (pt === null) { const e = document.createElement('span'); e.className = 'crumb'; e.textContent = '…'; e.title = '中间还有 ' + (parts.length - 4) + ' 级'; host.appendChild(e); return; }
      const b = document.createElement('button'); b.className = 'crumb' + (i === show.length - 1 ? ' last' : '');
      b.textContent = pt.name; b.title = pt.path;
      b.addEventListener('click', function () { if (pt.path !== A.location.path) navigate(pt.path); });
      host.appendChild(b);
    });
  }
  function navStateForCur() {
    if (!A.location) return { type: 'welcome' };
    if (A.location.type === 'files') return { type: 'files', paths: A.entries.filter(function (e) { return !e.isDir; }).map(function (e) { return e.path; }) };
    return { type: 'folder', path: A.location.path };
  }
  function pushHist(st) {
    A.hist = A.hist.slice(0, A.hi + 1);
    A.hist.push(st); A.hi = A.hist.length - 1;
    updateNavBtns();
  }
  function updateNavBtns() {
    $('#btnBack').disabled = A.hi <= 0;
    $('#btnFwd').disabled = A.hi >= A.hist.length - 1;
    const canUp = !!(A.location && A.location.type === 'folder' && A.location.parent);
    $('#btnUp').disabled = !canUp;
    $('#btnRefresh').disabled = !(A.location && A.location.type === 'folder');
  }
  function hideWelcome() { $('#welcome').classList.add('hidden'); }
  async function showWelcome(push, opts) {
    opts = opts || {};
    if (!opts._skipDirty && !(await ensureNoDirty())) return false;
    closeContextMenu(); closeOpenMenu();
    hideWelcome(); $('#welcome').classList.remove('hidden');
    clearSelection(true);
    A.location = null;
    renderCrumbs(); renderSidebarActive(); renderWelcomeRecent(); renderWelcomePlaces(); updateNavBtns();
    setPageTitle('首页');
    const bt = $('#browserTitle'), bs = $('#browserSub');
    if (bt) bt.textContent = '文件库';
    if (bs) bs.textContent = '从左侧选择一个位置';
    if (push) pushHist({ type: 'welcome' });
    return true;
  }
  function loadPreviewModule() {
    if (window.Preview) return Promise.resolve(window.Preview);
    if (!window.OmniLibs || !window.OmniLibs.load) return Promise.resolve(null);
    return window.OmniLibs.load('preview').then(function () { return window.Preview || null; }, function () { return window.Preview || null; });
  }
  let previewPrefetchScheduled = false;
  function schedulePreviewPrefetch() {
    if (previewPrefetchScheduled || bootTestMode || window.Preview) return;
    previewPrefetchScheduled = true;
    const run = function () {
      if (!window.OmniLibs || !window.OmniLibs.load) return;
      const load = function (name) { return window.OmniLibs && window.OmniLibs.load ? window.OmniLibs.load(name).catch(function () {}) : Promise.resolve(); };
      if (window.Preview) { load('jszip').then(function () { return load('turndown'); }); return; }
      window.OmniLibs.load('preview').catch(function () {}).then(function () {
        // 预览引擎就绪后，空闲时顺手预取两个常用的小体积依赖，首次打开 ZIP/Office 或保存 Markdown 不用再等脚本
        return load('jszip');
      }).then(function () { return load('turndown'); });
    };
    if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 1500 });
    else setTimeout(run, 300);
  }
  async function ensureNoDirty() {
    const P = window.Preview;
    if (!P || !P.isDirty || !P.isDirty()) return true;
    const choice = await askUnsaved();
    if (choice === 'cancel') return false;
    if (choice === 'discard') {
      if (P.discardCurrent) P.discardCurrent();
      return true;
    }
    try { return !!(await P.saveCurrent()); }
    catch (e) { toastApp('保存失败：' + ((e && e.message) || e)); return false; }
  }
  function applyDirResult(res, opts) {
    opts = opts || {};
    if (A.layout.browserCollapsed && !opts.keepBrowserCollapsed) setPanelCollapsed('browser', false);
    hideWelcome();
    A.location = { type: 'folder', path: res.path, parent: res.parent, name: res.name };
    A.entries = res.entries || [];
    setPageTitle('文件库');
    const bt = $('#browserTitle'); if (bt) bt.textContent = res.name || res.path || '文件夹';
    A.search = ''; cancelSearchTimer(); searchComposing = false;
    $('#searchInput').value = ''; $('#btnClearSearch').classList.add('hidden');
    clearSelection(true);
    applyFilter();
    renderCrumbs(); renderSidebarActive(); updateNavBtns();
  }
  async function navigate(dirPath, opts) {
    opts = opts || {};
    if (!opts._skipDirty) {
      const P = window.Preview;
      if (P && P.isDirty && P.isDirty() && !(await ensureNoDirty())) return false;
    }
    let res;
    bootMark('nav-listDir-call');
    try { res = await omni.listDir(dirPath); }
    catch (e) { toastApp('无法打开文件夹：' + ((e && e.message) || e)); return false; }
    bootMark('nav-listDir-done');
    if (!res) return false;
    // 启动时先用上次缓存画出了同一个文件夹：内容没变就不整页重绘，避免首屏闪烁
    const unchanged = !!(opts.fromCache && A.location && A.location.type === 'folder' && A.location.path === res.path && sameDirEntries(A.entries, res.entries));
    if (unchanged) {
      A.entries = res.entries || [];
      A.filtered = A.entries.slice();
      sortEntries(A.filtered);
      updateFoot();
      renderCrumbs(); renderSidebarActive(); updateNavBtns();
      // 列表完全没变时不重写 localStorage 快照，省掉一次整目录序列化
      persist({ lastFolder: res.path });
      if (opts.hist !== false) pushHist(navStateForCur());
      updatePreviewNav();
    } else {
      applyDirResult(res, opts);
      writeCachedDir(res);
      persist({ lastFolder: res.path });
      if (opts.hist !== false) pushHist(navStateForCur());
    }
    if (opts.selectPath) {
      const e = A.entries.find(function (x) { return x.path === opts.selectPath; });
      if (e) await selectEntry(e, true);
    }
    return true;
  }
  async function setVirtualFiles(paths, opts) {
    opts = opts || {};
    if (!opts._skipDirty && !(await ensureNoDirty())) return false;
    let entries = [];
    try { entries = await omni.listFiles(paths); } catch (e) { entries = []; }
    entries = entries.filter(function (e) { return e && !e.isDir; });
    if (!entries.length) { toastApp('没有可预览的文件'); return false; }
    if (A.layout.browserCollapsed && !opts.keepBrowserCollapsed) setPanelCollapsed('browser', false);
    hideWelcome();
    A.location = { type: 'files', name: '已打开的文件', path: null, parent: null };
    A.entries = entries; A.search = '';
    cancelSearchTimer(); searchComposing = false;
    setPageTitle('文件库');
    const bt = $('#browserTitle'); if (bt) bt.textContent = '已打开的文件'; $('#searchInput').value = ''; $('#btnClearSearch').classList.add('hidden');
    clearSelection(true);
    applyFilter();
    renderCrumbs(); renderSidebarActive(); updateNavBtns();
    if (opts.hist !== false) pushHist({ type: 'files', paths: entries.map(function (e) { return e.path; }) });
    await selectEntry(entries[0], true);
    return true;
  }
  async function restoreNav(st) {
    if (!st || st.type === 'welcome') { await showWelcome(false, { _skipDirty: true }); return; }
    if (st.type === 'folder') { await navigate(st.path, { hist: false, _skipDirty: true }); }
    else if (st.type === 'files') { await setVirtualFiles(st.paths, { hist: false, _skipDirty: true }); }
  }
  async function goBack() {
    if (A.hi <= 0) return;
    if (!(await ensureNoDirty())) return;
    A.hi--; updateNavBtns();
    await restoreNav(A.hist[A.hi]);
  }
  async function goForward() {
    if (A.hi >= A.hist.length - 1) return;
    if (!(await ensureNoDirty())) return;
    A.hi++; updateNavBtns();
    await restoreNav(A.hist[A.hi]);
  }
  function refreshCurrent() {
    if (A.location && A.location.type === 'folder') navigate(A.location.path, { hist: false, selectPath: A.selectedPath });
  }
  async function openFileInFolder(p, opts) {
    opts = opts || {};
    const keep = opts.keepBrowserCollapsed === true;
    let st;
    try { st = await omni.stat(p); } catch (e) { toastApp('无法打开该文件'); return false; }
    if (st.isDir) return await navigate(st.path);
    const parent = p.replace(/[\\/][^\\/]*$/, '') || p;
    if (st.sniffed || st.kind !== K.classify(st.name)) { /* stat 已完成类型修正 */ }
    if (parent && parent !== p && parent !== A.location?.path) {
      const ok = await navigate(parent, { selectPath: p, keepBrowserCollapsed: keep });
      if (ok && A.selectedPath === p) return true;
      if (ok) { const e = A.entries.find(function (x) { return x.path === p; }); if (e) return await selectEntry(e, true); }
      return false;
    }
    if (parent === A.location?.path) {
      const e = A.entries.find(function (x) { return x.path === p; });
      if (e) return await selectEntry(e, true);
    }
    const ok = await navigate(parent, { selectPath: p, keepBrowserCollapsed: keep });
    if (ok && A.selectedPath === p) return true;
    if (ok) { const e = A.entries.find(function (x) { return x.path === p; }); if (e) return await selectEntry(e, true); }
    return !!ok && A.selectedPath === p;
  }
  async function openPaths(paths, opts) {
    opts = opts || {};
    const external = opts.external === true;
    const list = (paths || []).filter(Boolean);
    if (!list.length) return false;
    const prev = { railCollapsed: A.layout.railCollapsed, browserCollapsed: A.layout.browserCollapsed, previewCollapsed: A.layout.previewCollapsed };
    const restorePrev = function () {
      const l = A.layout;
      l.railCollapsed = prev.railCollapsed; l.browserCollapsed = prev.browserCollapsed; l.previewCollapsed = prev.previewCollapsed;
      if (l.browserCollapsed && l.previewCollapsed) l.previewCollapsed = false;
      applyLayout({ persist: false });
    };
    const begin = function () { if (external) focusOnExternalFile(); };
    const done = function (opened) {
      if (external) { if (opened) focusOnExternalFile(); else restorePrev(); }
      return opened;
    };
    if (list.length === 1) {
      const only = await omni.stat(list[0]).catch(function () { return null; });
      if (!only) { toastApp('无法打开该文件'); return false; }
      if (only.isDir) return await navigate(only.path);
      begin();
      return done(await openFileInFolder(only.path, { keepBrowserCollapsed: external }));
    }
    const stats = await Promise.all(list.map(function (p) { return omni.stat(p).catch(function () { return null; }); }));
    const dirs = stats.filter(function (s) { return s && s.isDir; });
    const files = stats.filter(function (s) { return s && !s.isDir; });
    if (dirs.length === 1 && !files.length) return await navigate(dirs[0].path);
    if (files.length === 1 && !dirs.length) { begin(); return done(await openFileInFolder(files[0].path, { keepBrowserCollapsed: external })); }
    if (files.length) { begin(); return done(await setVirtualFiles(files.map(function (f) { return f.path; }), { keepBrowserCollapsed: external })); }
    if (dirs.length) return await navigate(dirs[0].path);
    return false;
  }
  async function chooseOpenFiles() {
    const ps = await omni.openFilesDialog();
    if (ps && ps.length) await openPaths(ps);
  }
  async function chooseOpenFolder() {
    const p = await omni.openFolderDialog();
    if (p) await navigate(p);
  }

  /* ------------------------- 预览与选中 ------------------------- */
  function updateHeader(entry) {
    $('#pvName').textContent = entry ? entry.name : '星阅';
    $('#pvName').title = entry ? (entry._displayPath || entry.path) : '';
    const badges = $('#pvBadges'); badges.innerHTML = '';
    const iconEl = $('#pvIcon');
    if (!entry) {
      $('#pvMeta').textContent = '从左侧选择一个文件，即刻预览'; A.metaBase = '';
      if (iconEl) { iconEl.style.removeProperty('--tc'); iconEl.innerHTML = '<svg class="ic"><use href="#i-text"/></svg>'; }
      return;
    }
    const meta = K.META[entry.kind] || K.META.binary;
    if (iconEl) {
      iconEl.style.setProperty('--tc', tileColor(entry));
      if (entry.isDir || entry.kind === 'folder') iconEl.innerHTML = '<svg class="ic" style="color:inherit"><use href="#i-folder"/></svg>';
      else iconEl.textContent = tileMark(entry);
    }
    const b = document.createElement('span'); b.className = 'badge';
    const dot = document.createElement('span'); dot.className = 'dot'; dot.style.setProperty('--bc', meta.grad[0]);
    b.appendChild(dot); b.appendChild(document.createTextNode(entry.isDir ? '文件夹' : (meta.label || '文件')));
    badges.appendChild(b);
    if (entry.live) { const lb = document.createElement('span'); lb.className = 'badge live'; lb.innerHTML = '<span class="dot"></span>LIVE ' + esc(entry.live.label || '实况'); badges.appendChild(lb); }
    if (entry._virtual) { const vb = document.createElement('span'); vb.className = 'badge'; vb.textContent = '压缩包内文件'; badges.appendChild(vb); }
    const parts = [];
    if (!entry.isDir) parts.push(fmtSize(entry.size));
    parts.push(fmtDate(entry.mtimeMs));
    A.metaBase = parts.join(' · ');
    $('#pvMeta').textContent = A.metaBase;
  }
  function setExtra(text) { $('#pvMeta').textContent = (A.metaBase || '') + (text || ''); }
  function setLiveBadge(label) {
    const badges = $('#pvBadges'); if (!badges || badges.querySelector('.badge.live')) return;
    const lb = document.createElement('span'); lb.className = 'badge live';
    const dot = document.createElement('span'); dot.className = 'dot';
    lb.appendChild(dot); lb.appendChild(document.createTextNode('LIVE ' + (label || '实况')));
    badges.appendChild(lb);
  }
  function updatePreviewNav() {
    const navFiles = A.filtered.filter(function (e) { return !e.isDir; });
    const idx = navFiles.findIndex(function (e) { return e.path === A.selectedPath; });
    const virt = !!(A.selectedEntry && A.selectedEntry._virtual);
    $('#pvPrev').disabled = virt || !(idx > 0);
    $('#pvNext').disabled = virt || !(idx >= 0 && idx < navFiles.length - 1);
    $('#pvLocate').disabled = !A.selectedEntry || virt;
    $('#pvOpenExt').disabled = !A.selectedEntry || A.selectedEntry.isDir || virt;
    const opsBtn = $('#btnFileOps');
    if (opsBtn) {
      const hasEntry = !!A.selectedEntry;
      opsBtn.disabled = !hasEntry;
      syncFileOpsMenuItems();
      if (!hasEntry) closeFileOpsMenu();
    }
  }
  async function selectArchiveEntry(archiveEntry, vEntry) {
    A.archiveOrigin = archiveEntry;
    A.selectedEntry = vEntry;
    A.selectedPath = archiveEntry.path;
    highlightSelection(true); updateFoot();
    $('#pvEmpty').classList.add('hidden');
    const seq = ++A.seq;
    updateHeader(vEntry);
    updatePreviewNav();
    try {
      let P = window.Preview;
      if (!P) {
        $('#pvBody').innerHTML = '<div class="veil"><div class="spinner"></div><span>正在加载预览组件…</span></div>';
        P = await loadPreviewModule();
      }
      if (seq !== A.seq) return;
      if (!P) throw new Error('预览组件加载失败');
      await P.render(vEntry, $('#pvBody'), {
        seq: seq, setExtra: setExtra, setLiveBadge: setLiveBadge, textSize: A.textSize,
        navigate: function (p) { navigate(p); },
        openPathInApp: function (p) { openFileInFolder(p); },
        openLightbox: function (e, src) { openLightbox(e, src); },
        toast: toastApp,
        archiveContext: archiveEntry,
        goBackArchive: function () { A.archiveOrigin = null; selectEntry(archiveEntry); },
        refreshMeta: function () { if (A.selectedEntry === vEntry) updateHeader(vEntry); },
        askDirty: function () { return ensureNoDirty(); },
        reloadCurrent: function () { try { return selectEntry(vEntry, true); } catch (e) {} }
      });
    } catch (e) { console.error(e); }
  }
  async function selectEntry(entry, fromList) {
    if (!(await ensureNoDirty())) { highlightSelection(true); return false; }
    if (A.layout.previewCollapsed) setPanelCollapsed('preview', false);
    A.archiveOrigin = null;
    A.selectedEntry = entry;
    A.selectedPath = entry.path;
    highlightSelection(true);
    updateFoot();
    $('#pvEmpty').classList.add('hidden');
    const seq = ++A.seq;
    updateHeader(entry);
    updatePreviewNav();
    try {
      let P = window.Preview;
      if (!P) {
        $('#pvBody').innerHTML = '<div class="veil"><div class="spinner"></div><span>正在加载预览组件…</span></div>';
        P = await loadPreviewModule();
      }
      if (seq !== A.seq) return true;
      if (!P) throw new Error('预览组件加载失败');
      await P.render(entry, $('#pvBody'), {
        seq: seq, setExtra: setExtra, setLiveBadge: setLiveBadge, textSize: A.textSize,
        navigate: function (p) { navigate(p); },
        openPathInApp: function (p) { openFileInFolder(p); },
        openLightbox: function (e, src) { openLightbox(e, src); },
        toast: toastApp,
        openArchiveEntry: selectArchiveEntry,
        refreshMeta: function () { if (A.selectedEntry === entry) updateHeader(entry); },
        askDirty: function () { return ensureNoDirty(); },
        reloadCurrent: function () { try { return selectEntry(entry, true); } catch (e) {} }
      });
    } catch (e) { console.error(e); }
    if (seq === A.seq && !entry.isDir) addRecentFile(entry);
    return true;
  }
  function clearSelection(resetPreview) {
    A.selectedPath = null; A.selectedEntry = null; A.archiveOrigin = null;
    if (resetPreview) {
      A.seq++;
      $('#pvBody').innerHTML = '';
      updateHeader(null);
      $('#pvEmpty').classList.remove('hidden');
    }
    highlightSelection(false); updateFoot(); updatePreviewNav();
  }
  function selectPrevNext(dir) {
    const navFiles = A.filtered.filter(function (e) { return !e.isDir; });
    if (!navFiles.length) return;
    let i = navFiles.findIndex(function (e) { return e.path === A.selectedPath; });
    if (i < 0) i = dir > 0 ? -1 : navFiles.length;
    const t = navFiles[i + dir];
    if (t) selectEntry(t);
  }
  function moveSelection(delta) {
    if (!A.filtered.length) return;
    let idx = A.filtered.findIndex(function (e) { return e.path === A.selectedPath; });
    if (idx < 0) idx = delta > 0 ? -1 : A.filtered.length;
    idx = clamp(idx + delta, 0, A.filtered.length - 1);
    selectEntry(A.filtered[idx]);
  }
  function getSelectedEntry() { return A.selectedEntry; }

  /* ------------------------- 全屏灯箱 ------------------------- */
  const LB = { open: false, list: [], idx: 0, zoom: 1, rot: 0, tx: 0, ty: 0 };
  function lbApply() {
    const img = $('#lbImg');
    img.style.transform = 'translate(' + LB.tx + 'px,' + LB.ty + 'px) scale(' + LB.zoom + ') rotate(' + LB.rot + 'deg)';
    $('#lbZoom').textContent = Math.round(LB.zoom * 100) + '%';
  }
  function lbReset() { LB.zoom = 1; LB.rot = 0; LB.tx = 0; LB.ty = 0; lbApply(); }
  function lbShow() {
    const item = LB.list[LB.idx];
    if (!item) return;
    const img = $('#lbImg');
    img.src = item._src || item.url;
    img.onerror = function () { toastApp('这张图片无法在全屏中显示'); };
    $('#lbName').textContent = item.name || '';
    $('#lbCounter').textContent = LB.list.length > 1 ? ((LB.idx + 1) + ' / ' + LB.list.length) : '';
    $('#lbPrev').disabled = LB.list.length < 2;
    $('#lbNext').disabled = LB.list.length < 2;
    lbReset();
  }
  function openLightbox(entry, overrideSrc) {
    if (!entry) return;
    let list, idx = 0;
    if (entry._virtual) {
      list = [{ name: entry.name, path: entry.path, url: entry.url, kind: entry.kind || 'image', ext: entry.ext || '', mime: entry.mime || '', size: entry.size, mtimeMs: entry.mtimeMs, _virtual: true, _src: overrideSrc || entry.url }];
    } else if (entry.kind === 'image') {
      list = A.filtered.filter(function (e) { return !e.isDir && e.kind === 'image'; });
      idx = list.findIndex(function (e) { return e.path === entry.path; });
      if (idx < 0) { list = [{ name: entry.name, path: entry.path, url: overrideSrc || entry.url, _src: overrideSrc }]; idx = 0; }
      else if (overrideSrc) list = list.map(function (e) { return e.path === entry.path ? Object.assign({}, e, { _src: overrideSrc }) : e; });
    } else {
      if (!overrideSrc) { toastApp('此格式请直接在预览区查看'); return; }
      list = [{ name: entry.name, path: entry.path, url: overrideSrc, _src: overrideSrc }];
    }
    LB.list = list; LB.idx = idx; LB.open = true;
    $('#lightbox').classList.remove('hidden');
    lbShow();
  }
  function closeLightbox() {
    LB.open = false;
    $('#lightbox').classList.add('hidden');
    $('#lbImg').removeAttribute('src');
  }
  function lbStep(d) {
    if (LB.list.length < 2) return;
    LB.idx = (LB.idx + d + LB.list.length) % LB.list.length;
    lbShow();
  }
  function lbZoomBy(f) { LB.zoom = clamp(LB.zoom * f, 0.05, 30); lbApply(); }
  function bindLightbox() {
    $('#lbInfo').addEventListener('click', function () { const item = LB.list[LB.idx]; if (item) openFileProperties(item); });
    $('#lbClose').addEventListener('click', closeLightbox);
    $('#lbPrev').addEventListener('click', function () { lbStep(-1); });
    $('#lbNext').addEventListener('click', function () { lbStep(1); });
    $('#lbZoomIn').addEventListener('click', function () { lbZoomBy(1.25); });
    $('#lbZoomOut').addEventListener('click', function () { lbZoomBy(1 / 1.25); });
    $('#lbRotate').addEventListener('click', function () { LB.rot = (LB.rot + 90) % 360; lbApply(); });
    $('#lbFit').addEventListener('click', lbReset);
    const stage = $('#lightbox');
    stage.addEventListener('wheel', function (e) {
      e.preventDefault();
      lbZoomBy(Math.exp(-e.deltaY * 0.0014));
    }, { passive: false });
    let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    const stageEl = $('.lb-stage');
    stageEl.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.lb-nav') || e.target.closest('.lb-top')) return;
      dragging = true; sx = e.clientX; sy = e.clientY; stx = LB.tx; sty = LB.ty;
      stageEl.classList.add('grabbing');
      try { stageEl.setPointerCapture(e.pointerId); } catch (err) {}
    });
    stageEl.addEventListener('pointermove', function (e) { if (!dragging) return; LB.tx = stx + (e.clientX - sx); LB.ty = sty + (e.clientY - sy); lbApply(); });
    ['pointerup', 'pointercancel'].forEach(function (ev) { stageEl.addEventListener(ev, function () { dragging = false; stageEl.classList.remove('grabbing'); }); });
    stageEl.addEventListener('dblclick', function (e) {
      if (e.target.closest('.lb-nav')) return;
      if (Math.abs(LB.zoom - 1) < 0.01) { LB.zoom = 2.2; LB.tx = 0; LB.ty = 0; } else { LB.zoom = 1; LB.tx = 0; LB.ty = 0; }
      lbApply();
    });
    stage.addEventListener('click', function (e) {
      if (e.target === stageEl || e.target.id === 'lightbox') closeLightbox();
    });
  }

  /* ------------------------- 文件操作：重命名 / 移动到 / 删除 ------------------------- */
  const FILEOP = { resolver: null };
  const REN = { entry: null, busy: false };
  const FILE_OPS = { open: false };
  const PROPS = { open: false, entry: null, seq: 0, data: null, loading: false, partialSig: '' };
  const FOP_BUSY_CODES = { EBUSY: 1, EPERM: 1, EACCES: 1 };

  function waitMs(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }
  function isBusyFsResult(r) { return !!(r && !r.ok && FOP_BUSY_CODES[r.code]); }
  function cancelPreviewRender() { A.seq++; const body = $('#pvBody'); if (body) body.innerHTML = ''; }
  function canManageEntry(entry) {
    if (!entry || entry._virtual) return false;
    if (!A.location || A.location.type !== 'folder') return false;
    return A.entries.some(function (x) { return x.path === entry.path && !x._virtual; });
  }
  function validateEntryName(raw) {
    if (typeof raw !== 'string') return { ok: false, error: '名称无效' };
    const name = raw.trim();
    if (!name) return { ok: false, error: '名称不能为空' };
    if (name === '.' || name === '..') return { ok: false, error: '名称不能是 . 或 ..' };
    if (/[<>:"/\\|?*\u0000-\u001f\u007f]/.test(name)) {
      if (/[\\/]/.test(name)) return { ok: false, error: '名称不能包含 / 或 \\' };
      return { ok: false, error: '名称不能包含 < > : " | ? * 等字符' };
    }
    if (/[. ]$/.test(name)) return { ok: false, error: '名称不能以空格或句点结尾' };
    if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i.test(name)) return { ok: false, error: '这是系统保留名称，请换一个名称' };
    if (name.length > 255) return { ok: false, error: '名称过长（最多 255 个字符）' };
    return { ok: true, name: name };
  }

  function closeFileOpsMenu() {
    if (!FILE_OPS.open) return;
    FILE_OPS.open = false;
    const menu = $('#fileOpsMenu'); if (menu) menu.classList.add('hidden');
    const btn = $('#btnFileOps'); if (btn) btn.setAttribute('aria-expanded', 'false');
  }
  function positionFileOpsMenu() {
    const btn = $('#btnFileOps'), menu = $('#fileOpsMenu');
    if (!btn || !menu || !FILE_OPS.open) return;
    const pad = 8, r = btn.getBoundingClientRect();
    const mw = menu.offsetWidth || 208, mh = menu.offsetHeight || 222;
    let left = Math.min(r.right - mw, window.innerWidth - pad - mw);
    if (left < pad) left = pad;
    let top = r.bottom + 7;
    if (top + mh > window.innerHeight - pad) top = Math.max(pad, r.top - mh - 7);
    menu.style.position = 'fixed';
    menu.style.left = Math.round(left) + 'px';
    menu.style.top = Math.round(top) + 'px';
    menu.style.right = 'auto';
  }
  function syncFileOpsMenuItems() {
    const menu = $('#fileOpsMenu'); if (!menu) return;
    const canOps = canManageEntry(A.selectedEntry);
    menu.querySelectorAll('[data-fop-manage]').forEach(function (el) { el.classList.toggle('hidden', !canOps); });
  }
  function toggleFileOpsMenu(force) {
    const next = (typeof force === 'boolean' ? force : !FILE_OPS.open) && !!A.selectedEntry;
    if (next) { closeOpenMenu(); syncFileOpsMenuItems(); }
    FILE_OPS.open = next;
    const menu = $('#fileOpsMenu'), btn = $('#btnFileOps');
    if (menu) menu.classList.toggle('hidden', !next);
    if (btn) btn.setAttribute('aria-expanded', next ? 'true' : 'false');
    if (next) positionFileOpsMenu();
  }

  /* ------------------------- 文件属性（所有格式通用） ------------------------- */
  function copyPlainText(text, okMsg) {
    const done = function () { toastApp(okMsg || '已复制到剪贴板'); };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { fallbackCopyPlain(text, okMsg); });
        return;
      }
    } catch (e) {}
    fallbackCopyPlain(text, okMsg);
  }
  function fallbackCopyPlain(text, okMsg) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      toastApp(ok ? (okMsg || '已复制到剪贴板') : '复制失败');
    } catch (e) { toastApp('复制失败'); }
  }
  function propsSectionHtml(sec) {
    const rows = (sec.rows || []).map(function (r) {
      return '<div class="props-row"><dt>' + esc(r.label) + '</dt><dd>' + esc(r.value) + '</dd></div>';
    }).join('');
    return '<section class="props-sec">' +
      '<div class="props-sec-h"><svg class="ic"><use href="#' + esc(sec.icon || 'i-info') + '"/></svg><span>' + esc(sec.title || '') + '</span></div>' +
      '<dl class="props-grid">' + rows + '</dl></section>';
  }
  function propsHeader(entry) {
    const isDir = !!(entry && (entry.isDir || entry.kind === 'folder'));
    const ext = entry && entry.ext ? ' · ' + String(entry.ext).toUpperCase() : '';
    const type = isDir ? '文件夹' : kindLabel(entry || {});
    $('#propsTitle').textContent = (entry && entry.name) || '文件属性';
    $('#propsTitle').title = (entry && entry.name) || '';
    $('#propsSub').textContent = type + ext + (entry && entry._virtual ? ' · 压缩包内' : '');
    const iconEl = $('#propsIcon');
    if (iconEl) {
      iconEl.style.background = isDir ? 'linear-gradient(140deg,#4f7dff,#7aa2ff)' : tileGrad(entry);
      iconEl.innerHTML = isDir ? '<svg class="ic"><use href="#i-folder"/></svg>' : esc(tileMark(entry));
    }
  }
  function renderPropsData(data, partial) {
    const el = $('#propsIcon');
    if (el) {
      const grad = Array.isArray(data.grad) ? data.grad : ['#64748b', '#94a3b8'];
      el.style.background = data.isDir ? 'linear-gradient(140deg,#4f7dff,#7aa2ff)' : 'linear-gradient(140deg,' + grad[0] + ',' + grad[1] + ')';
      el.innerHTML = data.isDir ? '<svg class="ic"><use href="#i-folder"/></svg>' : esc(data.mark || '?');
    }
    $('#propsTitle').textContent = data.name || '文件属性';
    $('#propsTitle').title = data.name || '';
    $('#propsSub').textContent = data.subtitle || '';
    const secs = (data.sections || []).map(propsSectionHtml).join('');
    $('#propsBody').innerHTML = partial ? (secs + '<div class="props-progress"><span class="props-progress-dot"></span>正在读取更多格式信息…</div>') : secs;
    $('#propsCopy').disabled = !!partial;
    $('#propsLocate').disabled = !!data.virtual || !data.path;
  }
  function renderPropsFallback(entry, err) {
    PROPS.data = null;
    const isDir = !!(entry && (entry.isDir || entry.kind === 'folder'));
    propsHeader(entry);
    const rows = [];
    rows.push({ label: '名称', value: entry && entry.name || '—' });
    rows.push({ label: '类型', value: isDir ? '文件夹' : kindLabel(entry || {}) });
    if (!isDir && entry && Number.isFinite(Number(entry.size))) {
      rows.push({ label: '大小', value: fmtSize(entry.size) + '（' + Number(entry.size).toLocaleString() + ' 字节）' });
    }
    const loc = entry && (entry._displayPath || entry.path);
    if (loc) rows.push({ label: entry._virtual ? '位置' : '所在文件夹', value: entry._virtual ? loc : loc.replace(/[\\/][^\\/]*$/, '') });
    if (entry && Number.isFinite(Number(entry.mtimeMs))) rows.push({ label: '修改时间', value: fmtDate(entry.mtimeMs) });
    $('#propsBody').innerHTML = propsSectionHtml({ title: '基本信息', icon: 'i-info', rows: rows }) +
      '<div class="props-error">读取部分属性时出错：' + esc((err && err.message) || err || '未知错误') + '</div>';
    $('#propsCopy').disabled = false;
    $('#propsLocate').disabled = !entry || !!entry._virtual;
  }
  async function openFileProperties(entry) {
    if (!entry) return false;
    closeContextMenu(); closeFileOpsMenu(); closeOpenMenu();
    const seq = ++PROPS.seq;
    PROPS.open = true; PROPS.entry = entry; PROPS.data = null; PROPS.loading = true; PROPS.partialSig = '';
    propsHeader(entry);
    $('#propsBody').innerHTML = '<div class="props-loading"><div class="spinner"></div><span>正在读取属性…</span></div>';
    $('#propsCopy').disabled = true;
    $('#propsLocate').disabled = true;
    $('#propsModal').classList.remove('hidden');
    document.body.classList.add('props-open');
    setTimeout(function () { try { $('#propsClose').focus({ preventScroll: true }); } catch (e) {} }, 30);
    try {
      if (!window.AstroProps) {
        if (!window.OmniLibs || !window.OmniLibs.load) throw new Error('属性组件未加载');
        await window.OmniLibs.load('props');
      }
      if (seq !== PROPS.seq || !PROPS.open) return false;
      if (!window.AstroProps) throw new Error('属性组件加载失败');
      const data = await window.AstroProps.collect(entry, function (part) {
        if (seq !== PROPS.seq || !PROPS.open || !PROPS.loading || !part) return;
        const sig = (part.sections || []).map(function (s) { return (s.id || s.title) + ':' + ((s.rows || []).length); }).join('|');
        if (sig === PROPS.partialSig) return;
        PROPS.partialSig = sig;
        PROPS.data = part;
        renderPropsData(part, true);
      });
      if (seq !== PROPS.seq || !PROPS.open) return false;
      PROPS.data = data; PROPS.loading = false;
      renderPropsData(data, false);
      return true;
    } catch (e) {
      if (seq !== PROPS.seq || !PROPS.open) return false;
      PROPS.loading = false;
      renderPropsFallback(entry, e);
      return false;
    }
  }
  function closePropsModal() {
    if (!PROPS.open) return;
    PROPS.open = false; PROPS.seq++; PROPS.entry = null; PROPS.data = null; PROPS.loading = false; PROPS.partialSig = '';
    $('#propsModal').classList.add('hidden');
    document.body.classList.remove('props-open');
  }

  /* 把最近打开记录、文件名与 URL 同步到操作后的新路径；删除时移除对应项 */
  function rewriteStoredPath(oldPath, newPath, info) {
    info = info || {};
    const sep = (A.paths && A.paths.sep) || (omni.platform === 'win32' ? '\\' : '/');
    function inside(p, root) {
      if (!p || !root) return false;
      if (p === root) return true;
      const rootSep = (root.endsWith('/') || root.endsWith('\\')) ? root : root + sep;
      return p.indexOf(rootSep) === 0;
    }
    const rf = (A.store && A.store.recentFiles) || [];
    let changed = false;
    const next = [];
    rf.forEach(function (x) {
      if (!x || !x.path) { next.push(x); return; }
      if (x.path === oldPath) {
        changed = true;
        if (!info.remove) {
          next.push(Object.assign({}, x, {
            path: newPath, name: info.name || x.name, kind: info.kind || x.kind, url: info.url || ''
          }));
        }
        return;
      }
      if (inside(x.path, oldPath)) {
        changed = true;
        if (!info.remove) {
          next.push(Object.assign({}, x, { path: newPath + x.path.slice(oldPath.length), url: '' }));
        }
        return;
      }
      next.push(x);
    });
    if (changed) persist({ recentFiles: next });
    if (!info.remove && A.store && A.store.lastFolder && inside(A.store.lastFolder, oldPath)) {
      const nl = newPath + A.store.lastFolder.slice(oldPath.length);
      A.store.lastFolder = nl; persist({ lastFolder: nl });
    }
  }

  /* 操作成功后重新扫描当前文件夹，不整页跳转；保留 A.search 与排序设置 */
  async function reloadFolderListing(opts) {
    opts = opts || {};
    if (!A.location || A.location.type !== 'folder') return null;
    let res;
    try { res = await omni.listDir(A.location.path); }
    catch (e) { toastApp('刷新文件夹失败：' + ((e && e.message) || e)); return null; }
    A.location = { type: 'folder', path: res.path, parent: res.parent, name: res.name };
    A.entries = res.entries || [];
    const wanted = opts.selectPath || null;
    const selected = wanted ? A.entries.find(function (x) { return x.path === wanted; }) : null;
    A.selectedPath = selected ? selected.path : null;
    A.selectedEntry = selected || null;
    const bt = $('#browserTitle'); if (bt) bt.textContent = res.name || res.path || '文件夹';
    setPageTitle('文件库');
    applyFilter();
    renderCrumbs(); renderSidebarActive(); updateNavBtns();
    writeCachedDir(res); persist({ lastFolder: res.path });
    return { res: res, entry: selected };
  }

  function showRenameError(msg) {
    const el = $('#renameError'); if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('hidden', !msg);
  }
  function closeRenameDialog(force) {
    if (REN.busy && !force) return;
    REN.entry = null; REN.busy = false;
    const modal = $('#renameModal'); if (modal) modal.classList.add('hidden');
    const ok = $('#renameOk'), cancel = $('#renameCancel'), input = $('#renameInput');
    if (ok) ok.disabled = false;
    if (cancel) cancel.disabled = false;
    if (input) input.disabled = false;
    showRenameError('');
  }
  async function openRenameDialog(entry) {
    closeContextMenu(); closeFileOpsMenu(); closeOpenMenu();
    if (!canManageEntry(entry)) { toastApp('只能重命名当前文件夹里的项目'); return false; }
    if (!(await ensureNoDirty())) return false;
    if (!canManageEntry(entry)) return false;
    REN.entry = entry; REN.busy = false;
    $('#renameTitle').textContent = '重命名' + (entry.isDir ? '文件夹' : '文件');
    $('#renameSub').textContent = '原名称：' + entry.name;
    const hint = $('#renameHint');
    if (entry.live && entry.live.name) {
      hint.textContent = '提示：这是实况照片，配对视频「' + entry.live.name + '」不会随本文件自动改名。';
      hint.classList.remove('hidden');
    } else hint.classList.add('hidden');
    const input = $('#renameInput');
    input.value = entry.name; input.disabled = false;
    showRenameError('');
    $('#renameModal').classList.remove('hidden');
    setTimeout(function () {
      try {
        input.focus();
        const dot = entry.isDir ? -1 : entry.name.lastIndexOf('.');
        const end = dot > 0 ? dot : entry.name.length;
        input.setSelectionRange(0, end);
      } catch (e) {}
    }, 30);
    return true;
  }

  async function performRename(entry, rawName) {
    if (!canManageEntry(entry)) return { ok: false, code: 'unmanaged', error: '只能重命名当前文件夹里的项目' };
    const v = validateEntryName(rawName);
    if (!v.ok) return v;
    if (v.name === entry.name) return { ok: true, unchanged: true, path: entry.path, name: entry.name, oldName: entry.name };
    if (!(await ensureNoDirty())) return { ok: false, code: 'cancelled', cancelled: true };
    const wasSelected = A.selectedPath === entry.path;
    let released = false;
    let r;
    try { r = await omni.renameEntry(entry.path, v.name); }
    catch (e) { r = { ok: false, code: 'error', error: (e && e.message) || String(e) }; }
    if (!r.ok && wasSelected && isBusyFsResult(r)) {
      cancelPreviewRender(); released = true; await waitMs(80);
      try { r = await omni.renameEntry(entry.path, v.name); }
      catch (e) { r = { ok: false, code: 'error', error: (e && e.message) || String(e) }; }
    }
    if (!r || !r.ok) {
      if (released && canManageEntry(entry)) await selectEntry(entry, true);
      return r || { ok: false, code: 'error', error: '重命名失败' };
    }
    if (wasSelected) cancelPreviewRender();
    const keepSel = wasSelected ? r.path : A.selectedPath;
    const refreshed = await reloadFolderListing({ selectPath: keepSel });
    const ne = refreshed && refreshed.entry;
    rewriteStoredPath(entry.path, r.path, {
      name: r.name,
      kind: ne ? ne.kind : K.classify(r.name),
      url: ne ? ne.url : ''
    });
    if (wasSelected) {
      if (ne) await selectEntry(ne, true);
      else clearSelection(true);
    }
    if (!refreshed) {
      toastApp('已重命名为「' + r.name + '」，请按 F5 刷新列表');
      return { ok: true, path: r.path, name: r.name, oldName: entry.name, refreshFailed: true };
    }
    toastApp('已重命名为「' + r.name + '」');
    return { ok: true, path: r.path, name: r.name, oldName: entry.name };
  }

  async function submitRenameDialog() {
    if (REN.busy || !REN.entry) return;
    const entry = REN.entry;
    const input = $('#renameInput');
    const v = validateEntryName(input.value);
    if (!v.ok) { showRenameError(v.error); try { input.focus(); } catch (e) {} return; }
    if (v.name === entry.name) { closeRenameDialog(true); return; }
    REN.busy = true; showRenameError('');
    input.disabled = true; $('#renameOk').disabled = true; $('#renameCancel').disabled = true;
    let r;
    try { r = await performRename(entry, v.name); }
    catch (e) { r = { ok: false, code: 'error', error: (e && e.message) || String(e) }; }
    REN.busy = false;
    if (r && r.ok) { closeRenameDialog(true); return; }
    if (r && r.cancelled) { closeRenameDialog(true); return; }
    input.disabled = false; $('#renameOk').disabled = false; $('#renameCancel').disabled = false;
    showRenameError((r && r.error) || '重命名失败');
    try { input.focus(); input.select(); } catch (e) {}
  }

  async function performMove(entry, destDir) {
    if (!canManageEntry(entry)) return { ok: false, code: 'unmanaged', error: '只能移动当前文件夹里的项目' };
    if (!destDir) return { ok: false, code: 'cancelled', cancelled: true };
    if (!(await ensureNoDirty())) return { ok: false, code: 'cancelled', cancelled: true };
    const wasSelected = A.selectedPath === entry.path;
    let released = false;
    if (wasSelected) { cancelPreviewRender(); released = true; await waitMs(30); }
    let r;
    try { r = await omni.moveEntry(entry.path, destDir); }
    catch (e) { r = { ok: false, code: 'error', error: (e && e.message) || String(e) }; }
    if (!r.ok && released && isBusyFsResult(r)) {
      await waitMs(70);
      try { r = await omni.moveEntry(entry.path, destDir); }
      catch (e) { r = { ok: false, code: 'error', error: (e && e.message) || String(e) }; }
    }
    if (!r.ok) {
      if (r.partial && r.copied) {
        const refreshed = await reloadFolderListing({ selectPath: wasSelected ? entry.path : A.selectedPath });
        if (wasSelected) {
          const e2 = refreshed && refreshed.entry;
          if (e2) await selectEntry(e2, true); else clearSelection(true);
        }
      } else if (released) {
        if (r.code !== 'ENOENT' && canManageEntry(entry)) await selectEntry(entry, true);
        else { clearSelection(true); await reloadFolderListing({}); }
      }
      toastApp(r.error || '移动失败');
      return r;
    }
    const keepSel = wasSelected ? null : A.selectedPath;
    if (wasSelected) clearSelection(true);
    let newStat = null;
    try { newStat = await omni.stat(r.path); } catch (e) {}
    rewriteStoredPath(entry.path, r.path, { name: r.name, kind: newStat ? newStat.kind : undefined, url: newStat ? newStat.url : '' });
    const refreshed = await reloadFolderListing({ selectPath: keepSel });
    const destName = String(r.destDir || destDir).split(/[\\/]+/).filter(Boolean).pop() || String(destDir);
    let msg = '已移动到「' + destName + '」';
    if (entry.live && entry.live.name) msg += '；配对视频「' + entry.live.name + '」仍在原处';
    toastApp(msg);
    return { ok: true, method: r.method, path: r.path, name: r.name, oldPath: entry.path, refreshFailed: !refreshed };
  }

  async function chooseMoveEntry(entry) {
    closeContextMenu(); closeFileOpsMenu(); closeOpenMenu();
    if (!canManageEntry(entry)) { toastApp('只能移动当前文件夹里的项目'); return { ok: false, code: 'unmanaged', error: '只能移动当前文件夹里的项目' }; }
    if (!(await ensureNoDirty())) return { ok: false, code: 'cancelled', cancelled: true };
    let dest = null;
    try { dest = await omni.pickMoveFolder(entry.path); } catch (e) { dest = null; }
    if (!dest) return { ok: false, code: 'cancelled', cancelled: true };
    return await performMove(entry, dest);
  }

  function askFileOp(opts) {
    return new Promise(function (resolve) {
      FILEOP.resolver = resolve;
      $('#foTitle').textContent = opts.title || '确认操作';
      $('#foMsg').textContent = opts.msg || '';
      $('#foOk').textContent = opts.okLabel || '确认';
      const use = $('#foIco use'); if (use) use.setAttribute('href', '#' + (opts.icon || 'i-trash'));
      const ico = $('#foIco'); if (ico) { ico.classList.toggle('danger', opts.danger !== false); ico.classList.remove('op'); }
      $('#fileOpModal').classList.remove('hidden');
      try { $('#foCancel').focus(); } catch (e) {}
    });
  }
  function closeFileOp(ok) {
    if (!FILEOP.resolver) return;
    const resolve = FILEOP.resolver; FILEOP.resolver = null;
    $('#fileOpModal').classList.add('hidden');
    resolve(!!ok);
  }

  async function finishDeleteEntry(entry, wasSelected, method) {
    rewriteStoredPath(entry.path, '', { remove: true });
    if (wasSelected) clearSelection(true);
    const refreshed = await reloadFolderListing({ selectPath: wasSelected ? null : A.selectedPath });
    toastApp((method === 'trash' ? '已移到回收站：' : '已永久删除：') + entry.name);
    return { ok: true, method: method, path: entry.path, name: entry.name, refreshFailed: !refreshed };
  }

  async function deleteEntryNow(entry) {
    if (!canManageEntry(entry)) return { ok: false, code: 'unmanaged', error: '只能删除当前文件夹里的项目' };
    const wasSelected = A.selectedPath === entry.path;
    let released = false;
    if (wasSelected) { cancelPreviewRender(); released = true; await waitMs(30); }
    let r;
    try { r = await omni.trashEntry(entry.path); }
    catch (e) { r = { ok: false, code: 'error', error: (e && e.message) || String(e) }; }
    if (!r.ok && released && isBusyFsResult(r)) {
      await waitMs(70);
      try { r = await omni.trashEntry(entry.path); }
      catch (e) { r = { ok: false, code: 'error', error: (e && e.message) || String(e) }; }
    }
    if (r.ok) return await finishDeleteEntry(entry, wasSelected, 'trash');
    if (r.code === 'ENOENT') {
      rewriteStoredPath(entry.path, '', { remove: true });
      if (wasSelected) clearSelection(true);
      await reloadFolderListing({ selectPath: wasSelected ? null : A.selectedPath });
      toastApp('项目已不存在，已刷新列表');
      return { ok: true, missing: true, path: entry.path };
    }
    const detail = r.detail ? '（' + r.detail + '）' : '';
    const permanent = await askFileOp({
      title: '无法移到回收站',
      msg: '无法把「' + entry.name + '」移到系统回收站' + detail + '。\n是否改为永久删除？此操作无法撤销。',
      okLabel: '永久删除', icon: 'i-warn', danger: true
    });
    if (!permanent) {
      if (released && canManageEntry(entry)) await selectEntry(entry, true);
      else if (released) clearSelection(true);
      return { ok: false, code: 'cancelled', cancelled: true };
    }
    try { r = await omni.deleteEntry(entry.path); }
    catch (e) { r = { ok: false, code: 'error', error: (e && e.message) || String(e) }; }
    if (!r.ok && released && isBusyFsResult(r)) {
      await waitMs(70);
      try { r = await omni.deleteEntry(entry.path); }
      catch (e) { r = { ok: false, code: 'error', error: (e && e.message) || String(e) }; }
    }
    if (r.ok) return await finishDeleteEntry(entry, wasSelected, 'delete');
    if (r.code === 'ENOENT') {
      rewriteStoredPath(entry.path, '', { remove: true });
      if (wasSelected) clearSelection(true);
      await reloadFolderListing({ selectPath: wasSelected ? null : A.selectedPath });
      toastApp('项目已不存在，已刷新列表');
      return { ok: true, missing: true, path: entry.path };
    }
    if (released && canManageEntry(entry)) await selectEntry(entry, true);
    else if (released) clearSelection(true);
    toastApp('删除失败：' + (r.error || '未知错误'));
    return r;
  }

  async function requestDeleteEntry(entry) {
    closeContextMenu(); closeFileOpsMenu(); closeOpenMenu();
    if (!canManageEntry(entry)) { toastApp('只能删除当前文件夹里的项目'); return { ok: false, code: 'unmanaged', error: '只能删除当前文件夹里的项目' }; }
    if (!(await ensureNoDirty())) return { ok: false, code: 'cancelled', cancelled: true };
    if (!canManageEntry(entry)) return { ok: false, code: 'cancelled', cancelled: true };
    let msg = entry.isDir
      ? '将把文件夹「' + entry.name + '」及其中所有内容移到系统回收站，可在回收站中还原。'
      : '将把文件「' + entry.name + '」移到系统回收站，可在回收站中还原。';
    if (entry.live && entry.live.name) msg += '\n提示：实况照片的配对视频「' + entry.live.name + '」不会一并删除。';
    const ok = await askFileOp({
      title: '删除' + (entry.isDir ? '文件夹' : '文件') + '？',
      msg: msg, okLabel: '移到回收站', icon: 'i-trash', danger: true
    });
    if (!ok) return { ok: false, code: 'cancelled', cancelled: true };
    return await deleteEntryNow(entry);
  }

  /* ------------------------- 右键菜单 ------------------------- */
  function closeContextMenu() { $('#ctxMenu').classList.add('hidden'); }
  function showContextMenu(entry, x, y) {
    const menu = $('#ctxMenu'); menu.innerHTML = '';
    const items = [];
    const manage = canManageEntry(entry);
    if (entry.isDir) items.push({ icon: 'i-folder', label: '打开', fn: function () { navigate(entry.path); } });
    if (!entry.isDir && IMG_KINDS.indexOf(entry.kind) >= 0) items.push({ icon: 'i-image', label: '全屏查看', fn: function () { openLightbox(entry); } });
    if (!entry.isDir) items.push({ icon: 'i-external', label: '用系统默认程序打开', fn: function () { omni.openPath(entry.path); } });
    items.push({ icon: 'i-folder-open', label: '在文件夹中显示', fn: function () { omni.showInFolder(entry.path); } });
    if (manage) {
      items.push({ sep: true });
      items.push({ icon: 'i-rename', label: '重命名', kbd: 'F2', fn: function () { openRenameDialog(entry); } });
      items.push({ icon: 'i-move', label: '移动到…', fn: function () { chooseMoveEntry(entry); } });
    }
    items.push({ sep: true });
    items.push({ icon: 'i-info', label: '属性', kbd: 'Alt+Enter', fn: function () { openFileProperties(entry); } });
    items.push({ icon: 'i-copy', label: '复制文件路径', fn: function () { copyPath(entry.path); } });
    if (manage) {
      items.push({ sep: true });
      items.push({ icon: 'i-trash', label: '删除', kbd: 'Delete', danger: true, fn: function () { requestDeleteEntry(entry); } });
    }
    items.forEach(function (it) {
      if (it.sep) { const s = document.createElement('div'); s.className = 'ctx-sep'; menu.appendChild(s); return; }
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ctx-item' + (it.danger ? ' danger' : '');
      b.innerHTML = '<svg class="ic"><use href="#' + it.icon + '"/></svg><span></span>';
      b.querySelector('span').textContent = it.label;
      if (it.kbd) { const k = document.createElement('kbd'); k.textContent = it.kbd; b.appendChild(k); }
      b.addEventListener('click', function () { closeContextMenu(); it.fn(); });
      menu.appendChild(b);
    });
    menu.classList.remove('hidden');
    const mw = menu.offsetWidth || 220, mh = menu.offsetHeight || 240;
    menu.style.left = Math.max(8, Math.min(x, window.innerWidth - mw - 12)) + 'px';
    menu.style.top = Math.max(8, Math.min(y, window.innerHeight - mh - 12)) + 'px';
  }

  /* ------------------------- 设置与更新 ------------------------- */
  const UPD = { state: null, modalOpen: false, manual: false, notesKey: null, promptDismissed: null, tab: 'appearance' };

  function updClock(ms) {
    if (!ms) return '';
    const d = new Date(ms); const p = function (x) { return String(x).padStart(2, '0'); };
    return p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function updSpeed(bps) {
    if (!Number.isFinite(bps) || bps <= 0) return '';
    if (bps >= 1024 * 1024) return (bps / 1024 / 1024).toFixed(1) + ' MB/s';
    if (bps >= 1024) return (bps / 1024).toFixed(0) + ' KB/s';
    return Math.round(bps) + ' B/s';
  }
  function updNotesHtml(md) {
    let html = '';
    try { html = window.marked ? window.marked.parse(md || '') : esc(md || ''); } catch (e) { html = '<p>' + esc(md || '') + '</p>'; }
    if (window.DOMPurify) html = window.DOMPurify.sanitize(html, { ADD_ATTR: ['target', 'rel'] });
    return html;
  }
  function updStatusInfo(st) {
    const v = 'v' + (st.latestVersion || '');
    const checked = st.lastCheckedAt ? (' · 上次检查 ' + updClock(st.lastCheckedAt)) : '';
    switch (st.status) {
      case 'checking': return { text: '正在检查更新…', cls: 'busy' };
      case 'up-to-date':
        if (st.fromCache) return { text: '暂时无法连接更新服务，已使用上次保存的检查结果：当前已是最新版本' + checked, cls: 'warn' };
        return { text: '已是最新版本' + checked, cls: 'ok' };
      case 'available':
        if (st.resume && st.resume.done > 0) return { text: '发现新版本 ' + v + '，上次下载已保存 ' + Math.round(st.resume.percent) + '% 进度', cls: 'warn' };
        return { text: '发现新版本 ' + v + '，可以立即下载', cls: 'warn' };
      case 'downloading': return { text: '正在下载新版本 ' + v + '…', cls: 'busy' };
      case 'paused':
        return { text: '已暂停下载新版本 ' + v + (st.resume && st.resume.done > 0 ? '，已保存 ' + Math.round(st.resume.percent) + '% 进度' : ''), cls: 'warn' };
      case 'downloaded':
        if (st.autoInstallPending) return { text: '新版本 ' + v + ' 已下载并校验通过，即将启动安装程序…', cls: 'busy' };
        if (st.autoInstallDeferred) return { text: '新版本 ' + v + ' 已下载并校验通过；当前有未保存文件，已暂缓启动安装程序', cls: 'ok' };
        return { text: '新版本 ' + v + ' 已下载并校验通过' + (st.canInstall ? '，点击「启动安装程序」完成更新' : (st.platform === 'win32' ? '，请运行下载的安装程序' : '，可前往发布页面下载')), cls: 'ok' };
      case 'installing': return { text: '正在安装新版本并重启…', cls: 'busy' };
      case 'error': return { text: st.error || '更新失败，请稍后重试', cls: 'err' };
      default:
        return { text: (st.settings && st.settings.autoCheck) ? '启动时会自动检查新版本' : '启动时自动检查已关闭，可手动检查更新', cls: '' };
    }
  }
  function renderUpdateBadge(st) {
    const active = !!(st && st.hasUpdate && ['available', 'downloading', 'paused', 'downloaded', 'installing', 'error'].indexOf(st.status) >= 0);
    const ready = !!active && (st.status === 'downloaded' || st.status === 'installing');
    const busy = !!active && st.status === 'downloading';
    const err = !!active && (st.status === 'error' || st.status === 'paused');
    const badge = $('#updateBadge');
    if (badge) {
      badge.classList.toggle('hidden', !active);
      badge.classList.toggle('ready', ready);
      badge.classList.toggle('busy', busy);
      badge.classList.toggle('err', err);
    }
    const sb = $('#setUpdateBadge');
    if (sb) {
      sb.classList.toggle('hidden', !active);
      sb.classList.toggle('ready', ready);
      sb.classList.toggle('busy', busy);
      sb.classList.toggle('err', err);
    }
  }
  function renderUpdatePrompt(st) {
    const el = $('#updPrompt'); if (!el) return;
    const activeStatuses = ['available', 'downloading', 'paused', 'downloaded', 'error'];
    const active = !!(st && st.hasUpdate && st.latestVersion && activeStatuses.indexOf(st.status) >= 0);
    if (!active || UPD.modalOpen) { el.classList.add('hidden'); return; }
    const ver = st.latestVersion;
    if (UPD.promptDismissed === ver) { el.classList.add('hidden'); return; }
    const cur = 'v' + (st.currentVersion || '—');
    const label = 'v' + ver;
    let title = '发现新版本 ' + label;
    let text = '';
    let primary = '';
    let action = '';
    let showProg = false;
    let pct = 0;
    let indeterminate = false;
    let tone = '';
    const rs = st.resume;
    if (st.status === 'available') {
      if (rs && rs.done > 0) {
        text = '当前版本 ' + cur + '，上次下载已保存 ' + Math.round(rs.percent) + '% 进度，可点击「继续下载」从断点续传。';
        primary = '继续下载';
        showProg = true; pct = rs.percent;
      } else {
        text = '当前版本 ' + cur + '，新版本已经发布，更新公告已准备好，可以立即下载安装。';
        primary = '立即下载';
      }
      action = 'download';
    } else if (st.status === 'downloading') {
      title = '正在下载新版本 ' + label;
      const p = st.progress || {};
      const total = p.total || 0;
      const done = p.done || 0;
      pct = total ? clamp(p.percent != null ? p.percent : (done / total * 100), 0, 100) : 0;
      text = total
        ? '正在后台下载并校验，已完成 ' + Math.round(pct) + '%（' + fmtSize(done) + ' / ' + fmtSize(total) + '），完成后会提示你安装。'
        : '正在连接下载源并准备下载，完成后会提示你安装。';
      primary = '查看进度';
      action = 'open';
      showProg = true;
      indeterminate = !total;
      tone = 'busy';
    } else if (st.status === 'paused') {
      title = '已暂停下载新版本 ' + label;
      text = rs && rs.done > 0
        ? '已保留 ' + Math.round(rs.percent) + '% 的下载进度，点击「继续下载」会从断点继续。'
        : '下载已暂停，点击「继续下载」重新开始下载。';
      primary = '继续下载';
      action = 'download';
      if (rs && rs.done > 0) { showProg = true; pct = rs.percent; }
      tone = 'warn';
    } else if (st.status === 'downloaded') {
      showProg = true; pct = 100;
      if (st.autoInstallPending) {
        title = '新版本 ' + label + ' 已下载';
        text = '安装包已下载并校验通过，即将启动安装程序并退出星阅。';
        tone = 'ok';
      } else if (st.canInstall) {
        title = '新版本 ' + label + ' 已准备好';
        text = st.autoInstallDeferred
          ? '安装包已校验通过；当前有未保存文件，已暂缓启动安装程序。保存后点击「启动安装程序」完成更新。'
          : '安装包已下载并校验通过，点击「启动安装程序」完成更新。';
        primary = '启动安装程序';
        action = 'install';
        tone = 'ok';
      } else if (st.platform === 'win32') {
        title = '新版本 ' + label + ' 已准备好';
        text = '安装包已下载并校验通过；当前是绿色版或未通过安装程序安装，请运行安装程序完成更新。';
        primary = '运行安装程序';
        action = 'installer';
        tone = 'ok';
      } else {
        title = '新版本 ' + label + ' 已发布';
        text = '当前系统不支持自动安装更新，可以前往发布页面下载。';
        primary = '打开发布页面';
        action = 'release';
        tone = 'ok';
      }
    } else if (st.status === 'error') {
      title = '新版本 ' + label + ' 下载失败';
      if (st.asset) {
        if (rs && rs.done > 0) {
          text = '已保留 ' + Math.round(rs.percent) + '% 的下载进度，点击「继续下载」会从断点续传；也可以查看更新公告后手动打开发布页面下载。';
          primary = '继续下载';
          showProg = true; pct = rs.percent;
        } else {
          text = '暂时没有可用的下载源，可以点击「重试下载」，或在「设置 → 更新」里点击「浏览器下载安装包」。';
          primary = '重试下载';
        }
        action = 'download';
      } else {
        title = '检查新版本失败';
        text = st.error || '检查更新失败，请稍后重试。';
        primary = '重新检查';
        action = 'check';
      }
      tone = 'err';
    }
    $('#updPromptTitle').textContent = title;
    $('#updPromptText').textContent = text;
    const prim = $('#updPromptPrimary');
    prim.textContent = primary;
    prim.dataset.updAction = action;
    prim.classList.toggle('hidden', !primary);
    const openBtn = $('#updPromptOpen');
    openBtn.textContent = st.status === 'downloading' ? '更新公告' : '查看更新公告';
    const prog = $('#updPromptProg');
    prog.classList.toggle('hidden', !showProg);
    prog.classList.toggle('indeterminate', !!indeterminate);
    $('#updPromptBar').style.width = (showProg && !indeterminate ? pct : 0) + '%';
    el.dataset.tone = tone;
    el.classList.remove('hidden');
  }
  function renderUpdateState(st) {
    if (!st) return;
    renderUpdateBadge(st);
    renderUpdatePrompt(st);
    if (!UPD.modalOpen) return;
    $('#updCurrentVer').textContent = 'v' + (st.currentVersion || '—');
    const info = updStatusInfo(st);
    const statusEl = $('#updStatus');
    statusEl.textContent = info.text;
    statusEl.className = 'upd-status' + (info.cls ? ' ' + info.cls : '');

    const busy = st.status === 'checking' || st.status === 'downloading' || st.status === 'installing';
    const checkBtn = $('#updCheckBtn');
    checkBtn.disabled = busy;
    checkBtn.classList.toggle('is-loading', st.status === 'checking');
    checkBtn.innerHTML = st.status === 'checking'
      ? '<svg class="ic"><use href="#i-refresh"/></svg>检查中…'
      : '<svg class="ic"><use href="#i-refresh"/></svg>检查更新';

    // 下载进度与暂停
    const progWrap = $('#updProgressWrap');
    const cancelBtn = $('#updCancelBtn');
    if (st.status === 'downloading' && st.progress) {
      progWrap.classList.remove('hidden');
      cancelBtn.classList.remove('hidden');
      const p = st.progress || {}; const total = p.total || 0; const done = p.done || 0;
      const pct = total ? clamp(p.percent != null ? p.percent : (done / total * 100), 0, 100) : 0;
      const bits = [];
      if (p.source) bits.push(p.source);
      if (p.resumed) bits.push('断点续传');
      if (done > 0) bits.push(fmtSize(done) + (total ? ' / ' + fmtSize(total) : ''));
      if (p.speed > 0) bits.push(updSpeed(p.speed));
      $('#updProgText').textContent = bits.join(' · ') || '正在下载…';
      $('#updProgPct').textContent = total ? Math.round(pct) + '%' : '连接中';
      const bar = $('#updProgBar'); bar.style.width = (total ? pct : 0) + '%';
      bar.parentElement.classList.toggle('indeterminate', !total);
    } else {
      progWrap.classList.add('hidden');
      cancelBtn.classList.add('hidden');
      const bar = $('#updProgBar'); bar.parentElement.classList.remove('indeterminate');
    }

    // 更新公告
    const box = $('#updNewBox');
    const showBox = !!(st.hasUpdate && st.latestVersion);
    box.classList.toggle('hidden', !showBox);
    if (showBox) {
      $('#updNewTitle').textContent = st.title || ('星阅 AstroRead v' + st.latestVersion);
      $('#updNewDate').textContent = st.publishedAt ? fmtDate(Date.parse(st.publishedAt)).slice(0, 10) + ' 发布' : '';
      const key = (st.latestVersion || '') + '|' + (st.notes || '');
      if (UPD.notesKey !== key) {
        UPD.notesKey = key;
        $('#updNotes').innerHTML = updNotesHtml(st.notes || '暂无更新公告。');
      }
      const dlBtn = $('#updDownloadBtn');
      const rs = st.resume;
      const canResume = !!(rs && rs.done > 0);
      const canDl = st.status === 'available' || st.status === 'paused' || (st.status === 'error' && !!st.asset);
      dlBtn.classList.toggle('hidden', !canDl);
      let dlLabel = '立即下载';
      if (st.status === 'paused') dlLabel = '继续下载';
      else if (st.status === 'error') dlLabel = canResume ? '继续下载' : '重试下载';
      dlBtn.innerHTML = '<svg class="ic"><use href="#i-download"/></svg>' + dlLabel;

      const instBtn = $('#updInstallBtn');
      instBtn.classList.toggle('hidden', !(st.status === 'downloaded' && st.canInstall));
      const installerBtn = $('#updInstallerBtn');
      const showManualInstaller = st.status === 'downloaded' && st.platform === 'win32' && (!st.canInstall || !!st.error);
      installerBtn.classList.toggle('hidden', !showManualInstaller);
      const browserBtn = $('#updBrowserBtn');
      browserBtn.classList.toggle('hidden', !(st.status === 'error' && !!st.asset));

      const hint = $('#updHint');
      let hintText = '';
      if (st.status === 'downloaded') {
        if (st.autoInstallPending) hintText = '安装包已校验，正在等待启动安装程序…';
        else if (st.autoInstallDeferred) hintText = '检测到当前文件有未保存修改，已暂缓启动安装程序；保存后点击「启动安装程序」完成更新。';
        else if (st.canInstall && st.error) hintText = st.error;
        else if (st.canInstall) hintText = '安装包已下载并校验通过，启动安装程序后会先退出星阅，在安装向导中完成升级。';
        else if (st.platform === 'win32') hintText = '当前是绿色版或未通过安装程序安装，无法自动覆盖；点击「运行安装程序」手动完成更新。';
        else hintText = '当前系统不支持自动安装更新，请在 Windows 安装版中使用，或前往发布页面下载。';
      } else if (st.status === 'paused') {
        hintText = canResume ? '已保留下载进度（' + Math.round(rs.percent) + '%），点击「继续下载」会从断点继续。' : '已暂停下载，点击「继续下载」重新开始。';
      } else if (st.status === 'error' && st.asset) {
        hintText = canResume
          ? '已保留下载进度（' + Math.round(rs.percent) + '%），点击「继续下载」会从断点续传；仍失败时，可点击「浏览器下载安装包」或「打开发布页面」。'
          : '已自动尝试所有可用下载源，仍未完成；可点击「重试下载」，或点击「浏览器下载安装包」用浏览器下载。';
      } else if (st.status === 'available' && canResume) {
        hintText = '发现上次未完成的下载（已保存 ' + Math.round(rs.percent) + '%），开始后会从断点续传。';
        if (st.fromCache) hintText += ' 当前为上次保存的检查结果，更新服务恢复后会自动刷新。';
      } else if (st.status === 'available' && st.fromCache) {
        hintText = '暂时无法连接更新服务，已使用上次保存的检查结果；仍可继续下载更新。';
      }
      hint.textContent = hintText;
      hint.className = 'upd-hint' + ((st.status === 'error' || st.status === 'paused') && st.asset ? ' err' : '') + (hintText ? '' : ' hidden');
    }

    // 开关
    $$('.upd-switch[data-upd-setting]').forEach(function (btn) {
      const on = !!(st.settings && st.settings[btn.dataset.updSetting]);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }
  function onUpdateState(st, opts) {
    if (!st) return;
    const prev = UPD.state;
    UPD.state = st;
    const prevStatus = prev && prev.status;
    renderUpdateState(st);
    if (!opts || !opts.silent) {
      if (st.hasUpdate && st.status === 'available' && prevStatus !== 'available') toastApp('发现新版本 v' + (st.latestVersion || ''));
      if (st.status === 'downloaded' && prevStatus !== 'downloaded') toastApp('新版本 v' + (st.latestVersion || '') + ' 已下载并校验通过');
      if (st.status === 'installing' && prevStatus !== 'installing') toastApp('正在安装新版本并重启…');
      if (st.status === 'up-to-date' && UPD.manual) toastApp('已是最新版本');
      if (st.status === 'error' && prevStatus === 'downloading') toastApp(st.asset ? '更新包下载失败，已保留下载进度，可在「设置 → 更新」中继续下载' : (st.error || '更新失败'));
      else if (st.status === 'error' && UPD.manual) toastApp(st.error || '检查更新失败');
    }
    if (UPD.manual && st.status !== 'checking') UPD.manual = false;
  }
  function syncTraySetting() {
    const states = {
      closeToTray: !(A.store && A.store.closeToTray === false),
      minimizeToTray: !(A.store && A.store.minimizeToTray === false)
    };
    $$('.upd-switch[data-tray-setting]').forEach(function (btn) {
      const key = btn.dataset.traySetting;
      if (Object.prototype.hasOwnProperty.call(states, key)) btn.setAttribute('aria-checked', states[key] ? 'true' : 'false');
    });
  }
  function syncAboutInfo() {
    const v = (A.paths && A.paths.appVersion) ? ('v' + A.paths.appVersion) : '';
    const av = $('#aboutVersion'); if (av) av.textContent = v;
    const fv = $('#setFootVersion'); if (fv) fv.textContent = v;
    const dp = $('#setDataPath');
    if (dp && A.paths && A.paths.userData) { dp.textContent = A.paths.userData; dp.title = A.paths.userData; }
  }
  function syncSettingsPane() {
    syncTraySetting();
    syncLaunchSetting();
    syncThemeSeg();
    syncMaterialSeg();
    updateMicaNote();
    const view = A.view === 'list' ? 'list' : 'grid';
    $$('#viewSeg [data-view-choice]').forEach(function (b) {
      const on = b.dataset.viewChoice === view;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    syncAboutInfo();
  }
  function setSettingsTab(tab) {
    const tabs = ['appearance', 'system', 'update', 'about'];
    if (tabs.indexOf(tab) < 0) tab = 'appearance';
    UPD.tab = tab;
    $$('.set-tab[data-set-tab]').forEach(function (btn) {
      const on = btn.dataset.setTab === tab;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
    $$('.set-page[data-set-page]').forEach(function (p) {
      p.classList.toggle('hidden', p.dataset.setPage !== tab);
    });
    const content = $('.set-content'); if (content) content.scrollTop = 0;
    if (tab === 'about') syncAboutInfo();
    if (tab === 'update') {
      if (UPD.state) renderUpdateState(UPD.state);
      if (omni.update) omni.update.getState().then(function (st) { if (st) onUpdateState(st, { silent: true }); }).catch(function () {});
    }
  }
  function openSettingsModal(tab) {
    UPD.modalOpen = true;
    if (!window.marked && window.OmniLibs && window.OmniLibs.load) {
      window.OmniLibs.load('markup').then(function () {
        if (UPD.state) { UPD.notesKey = null; renderUpdateState(UPD.state); }
      }).catch(function () {});
    }
    if (UPD.state && UPD.state.hasUpdate && UPD.state.latestVersion) UPD.promptDismissed = UPD.state.latestVersion;
    syncSettingsPane();
    $('#updateModal').classList.remove('hidden');
    $('#btnUpdates').classList.add('active');
    setSettingsTab(tab || UPD.tab || 'appearance');
    if (omni.materialInfo) refreshMaterialInfo().then(function () { syncSettingsPane(); }).catch(function () {});
    if (omni.launchInfo) refreshLaunchInfo().catch(function () {});
    if (UPD.state) renderUpdateState(UPD.state);
    if (omni.update) omni.update.getState().then(function (st) { if (st) onUpdateState(st, { silent: true }); }).catch(function () {});
  }
  function closeSettingsModal() {
    UPD.modalOpen = false;
    if (UPD.state && UPD.state.hasUpdate && UPD.state.latestVersion) UPD.promptDismissed = UPD.state.latestVersion;
    $('#updateModal').classList.add('hidden');
    $('#btnUpdates').classList.remove('active');
    renderUpdatePrompt(UPD.state);
  }
  function bindSettingsEvents() {
    $('#btnUpdates').addEventListener('click', function () { openSettingsModal(); });
    $('#updClose').addEventListener('click', closeSettingsModal);
    $('#updateModal').addEventListener('mousedown', function (e) { if (e.target === this) closeSettingsModal(); });
    $$('.set-tab[data-set-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () { setSettingsTab(btn.dataset.setTab); });
    });
    const tabbar = $('.set-tabs');
    if (tabbar) tabbar.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const btns = $$('.set-tab[data-set-tab]');
      const idx = btns.indexOf(document.activeElement);
      if (idx < 0) return;
      e.preventDefault();
      const next = btns[(idx + (e.key === 'ArrowRight' ? 1 : -1) + btns.length) % btns.length];
      next.focus(); setSettingsTab(next.dataset.setTab);
    });
    $$('#themeSeg [data-theme-choice]').forEach(function (btn) {
      btn.addEventListener('click', function () { setThemePref(btn.dataset.themeChoice); });
    });
    $$('#materialSeg [data-material-choice]').forEach(function (btn) {
      btn.addEventListener('click', function () { setMaterialPref(btn.dataset.materialChoice); });
    });
    const launchBtn = $('[data-launch-setting]');
    if (launchBtn) launchBtn.addEventListener('click', function () { setLaunchPref(!launchPref()); });
    const micaLink = $('#micaOpenSettings');
    if (micaLink) micaLink.addEventListener('click', function () {
      try { omni.openExternal('ms-settings:personalization-colors'); } catch (e) {}
    });
    $$('#viewSeg [data-view-choice]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const v = btn.dataset.viewChoice === 'list' ? 'list' : 'grid';
        if (A.view !== v) {
          A.view = v; persist({ view: v }); syncViewButtons(); renderList();
        }
        syncSettingsPane();
      });
    });
    $$('.upd-switch[data-tray-setting]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const key = btn.dataset.traySetting;
        if (key !== 'closeToTray' && key !== 'minimizeToTray') return;
        const cur = !(A.store && A.store[key] === false);
        const next = !cur;
        const patch = {}; patch[key] = next;
        persist(patch);
        syncTraySetting();
        if (key === 'closeToTray') toastApp(next ? '关闭窗口时将最小化到系统托盘' : '关闭窗口时将直接退出星阅');
        else toastApp(next ? '最小化窗口时将隐藏到系统托盘' : '最小化窗口时将保留在任务栏');
      });
    });
    $('#setOpenDataDir').addEventListener('click', function () {
      const dir = A.paths && A.paths.userData;
      if (!dir) { toastApp('未能获取数据目录'); return; }
      try { omni.openPath(dir); } catch (e) {}
    });
    $('#aboutReleaseBtn').addEventListener('click', function () {
      try { omni.openExternal('https://github.com/wang-stares/astroread/releases'); } catch (e) {}
    });
  }
  function bindUpdateEvents() {
    if (!omni.update) return;
    $('#updPromptDismiss').addEventListener('click', function () {
      if (UPD.state && UPD.state.latestVersion) UPD.promptDismissed = UPD.state.latestVersion;
      renderUpdatePrompt(UPD.state);
    });
    $('#updPromptOpen').addEventListener('click', function () { openSettingsModal('update'); });
    $('#updPromptPrimary').addEventListener('click', function () {
      const action = this.dataset.updAction;
      if (action === 'download') { try { omni.update.download(); } catch (e) {} }
      else if (action === 'open') { openSettingsModal('update'); }
      else if (action === 'install') {
        Promise.resolve(omni.update.install()).then(function (r) { if (r && r.ok === false) toastApp(r.error || '无法安装更新'); }).catch(function () { toastApp('无法安装更新'); });
      } else if (action === 'installer') {
        Promise.resolve(omni.update.openInstaller()).then(function (r) { if (r && r.ok === false) toastApp(r.error || '无法打开安装程序'); }).catch(function () {});
      } else if (action === 'release') {
        try { omni.update.openRelease(); } catch (e) {}
      } else if (action === 'check') {
        UPD.manual = true;
        try { omni.update.check(); } catch (e) {}
      }
    });
    $('#updCheckBtn').addEventListener('click', function () {
      UPD.manual = true;
      try { omni.update.check(); } catch (e) {}
    });
    $('#updDownloadBtn').addEventListener('click', function () { try { omni.update.download(); } catch (e) {} });
    $('#updCancelBtn').addEventListener('click', function () { try { omni.update.cancel(); } catch (e) {} });
    $('#updInstallBtn').addEventListener('click', function () {
      Promise.resolve(omni.update.install()).then(function (r) { if (r && r.ok === false) toastApp(r.error || '无法安装更新'); }).catch(function () { toastApp('无法安装更新'); });
    });
    $('#updInstallerBtn').addEventListener('click', function () {
      Promise.resolve(omni.update.openInstaller()).then(function (r) { if (r && r.ok === false) toastApp(r.error || '无法打开安装程序'); }).catch(function () {});
    });
    $('#updBrowserBtn').addEventListener('click', function () {
      Promise.resolve(omni.update.openDownload()).then(function (r) { if (r === false) toastApp('无法打开浏览器下载'); }).catch(function () { toastApp('无法打开浏览器下载'); });
    });
    $('#updReleaseBtn').addEventListener('click', function () { try { omni.update.openRelease(); } catch (e) {} });
    $('#updNotes').addEventListener('click', function (e) {
      const a = e.target.closest && e.target.closest('a');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      e.preventDefault();
      if (/^https?:\/\//i.test(href)) { try { omni.openExternal(href); } catch (err) {} }
    });
    $$('.upd-switch[data-upd-setting]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const key = btn.dataset.updSetting;
        const cur = UPD.state && UPD.state.settings ? !!UPD.state.settings[key] : true;
        const patch = {}; patch[key] = !cur;
        Promise.resolve(omni.update.setSettings(patch)).then(function (st) { if (st) onUpdateState(st, { silent: true }); }).catch(function () {});
      });
    });
  }

  /* ------------------------- 事件绑定 ------------------------- */
  function bindEvents() {
    // 窗口控制
    $('#btnMin').addEventListener('click', function () { omni.win.minimize(); });
    $('#btnMax').addEventListener('click', function () { omni.win.toggleMaximize(); });
    $('#btnClose').addEventListener('click', function () { omni.win.close(); });
    $('#titlebar').addEventListener('dblclick', function (e) { if (!e.target.closest('.tb-right')) omni.win.toggleMaximize(); });
    omni.win.onMaximized(function (max) {
      const use = $('#btnMax use'); if (use) use.setAttribute('href', max ? '#i-restore' : '#i-max');
      $('#btnMax').title = max ? '还原' : '最大化';
    });
    // 主题
    $('#btnTheme').addEventListener('click', function () {
      const t = A.theme === 'dark' ? 'light' : 'dark';
      persist({ theme: t }); applyTheme(t);
    });
    // 三栏折叠 / 展开
    $('#btnCollapseRail').addEventListener('click', function () { togglePanelCollapsed('rail'); });
    $('#railReopen').addEventListener('click', function () {
      if (consumeReopenClick('rail')) return;
      setPanelCollapsed('rail', false, { focus: true });
    });
    $('#btnCollapseBrowser').addEventListener('click', function () { togglePanelCollapsed('browser'); });
    $('#browserReopen').addEventListener('click', function () {
      if (consumeReopenClick('browser')) return;
      setPanelCollapsed('browser', false, { focus: true });
    });
    $('#btnCollapsePreview').addEventListener('click', function () { togglePanelCollapsed('preview'); });
    $('#previewReopen').addEventListener('click', function () {
      if (consumeReopenClick('preview')) return;
      setPanelCollapsed('preview', false, { focus: true });
    });
    bindLayoutSplitters();
    bindReopenStrips();
    bindSettingsEvents();
    bindUpdateEvents();
    // 打开菜单（浏览文件时随时可用）
    $('#btnOpenMenu').addEventListener('click', function (e) { e.stopPropagation(); toggleOpenMenu(); });
    window.addEventListener('resize', function () {
      if (OPEN_MENU.open) positionOpenMenu();
      if (FILE_OPS.open) positionFileOpsMenu();
    });
    $('#openMenu').addEventListener('click', function (e) {
      const b = e.target.closest('[data-open]'); if (!b) return;
      closeOpenMenu();
      if (b.dataset.open === 'files') chooseOpenFiles(); else chooseOpenFolder();
    });
    // 列表内文件操作
    $('#btnFileOps').addEventListener('click', function (e) {
      e.stopPropagation();
      closeContextMenu();
      toggleFileOpsMenu();
    });
    $('#fileOpsMenu').addEventListener('click', function (e) {
      const b = e.target.closest('[data-fop]'); if (!b) return;
      e.stopPropagation();
      const entry = A.selectedEntry;
      closeFileOpsMenu();
      if (!entry) return;
      if (b.dataset.fop === 'props') { openFileProperties(entry); return; }
      if (!canManageEntry(entry)) { toastApp('请先选择当前文件夹里的文件'); return; }
      if (b.dataset.fop === 'rename') openRenameDialog(entry);
      else if (b.dataset.fop === 'move') chooseMoveEntry(entry);
      else if (b.dataset.fop === 'copy') copyPath(entry.path);
      else if (b.dataset.fop === 'delete') requestDeleteEntry(entry);
    });
    document.addEventListener('mousedown', function (e) {
      if (OPEN_MENU.open && !e.target.closest('.open-wrap')) closeOpenMenu();
      if (FILE_OPS.open && !e.target.closest('.pv-ops-wrap')) closeFileOpsMenu();
    });
    // 重命名弹窗
    $('#renameInput').addEventListener('input', function () {
      if (!$('#renameError').classList.contains('hidden')) showRenameError('');
    });
    $('#renameInput').addEventListener('keydown', function (e) {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); submitRenameDialog(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRenameDialog(); }
    });
    $('#renameOk').addEventListener('click', function () { submitRenameDialog(); });
    $('#renameCancel').addEventListener('click', function () { closeRenameDialog(); });
    $('#renameModal').addEventListener('mousedown', function (e) { if (e.target === this) closeRenameDialog(); });
    // 删除确认 / 永久删除确认弹窗
    $('#foOk').addEventListener('click', function () { closeFileOp(true); });
    $('#foCancel').addEventListener('click', function () { closeFileOp(false); });
    $('#fileOpModal').addEventListener('mousedown', function (e) { if (e.target === this) closeFileOp(false); });
    // 文件属性弹窗
    $('#propsClose').addEventListener('click', closePropsModal);
    $('#propsOk').addEventListener('click', closePropsModal);
    $('#propsModal').addEventListener('mousedown', function (e) { if (e.target === this) closePropsModal(); });
    $('#propsCopy').addEventListener('click', function () {
      if (!PROPS.entry) return;
      let txt = '';
      if (PROPS.data && window.AstroProps && window.AstroProps.toText) txt = window.AstroProps.toText(PROPS.data);
      if (!txt) txt = [PROPS.entry.name || '', PROPS.entry._displayPath || PROPS.entry.path || ''].filter(Boolean).join('\n');
      copyPlainText(txt, '已复制文件属性');
    });
    $('#propsLocate').addEventListener('click', function () {
      const en = PROPS.entry; if (!en || en._virtual) return;
      closePropsModal();
      try { omni.showInFolder(en.path); } catch (e) {}
    });
    // 未保存确认弹窗
    $('#unsavedSave').addEventListener('click', function () { closeUnsaved('save'); });
    $('#unsavedDiscard').addEventListener('click', function () { closeUnsaved('discard'); });
    $('#unsavedCancel').addEventListener('click', function () { closeUnsaved('cancel'); });
    $('#unsavedModal').addEventListener('mousedown', function (e) { if (e.target === this) closeUnsaved('cancel'); });
    // 侧栏
    $('#navHome').addEventListener('click', function () { closeOpenMenu(); showWelcome(true); });
    $('#sidebar').addEventListener('click', function (e) {
      closeOpenMenu();
      const rec = e.target.closest('[data-recent-path]');
      if (rec) { openFileInFolder(rec.dataset.recentPath); return; }
      const it = e.target.closest('.rail-btn[data-path]');
      if (it) navigate(it.dataset.path);
    });
    $('#wcRecent').addEventListener('click', function (e) {
      const rec = e.target.closest('[data-recent-path]');
      if (rec) openFileInFolder(rec.dataset.recentPath);
    });
    // 导航栏
    $('#btnBack').addEventListener('click', goBack);
    $('#btnFwd').addEventListener('click', goForward);
    $('#btnUp').addEventListener('click', function () { if (A.location && A.location.parent) navigate(A.location.parent); });
    $('#btnRefresh').addEventListener('click', refreshCurrent);
    // 搜索 / 排序 / 视图
    $('#searchInput').addEventListener('compositionstart', function () {
      searchComposing = true;
      cancelSearchTimer();
    });
    $('#searchInput').addEventListener('compositionend', function (e) {
      searchComposing = false;
      A.search = e.target.value;
      $('#btnClearSearch').classList.toggle('hidden', !A.search);
      cancelSearchTimer();
      applyFilter();
    });
    $('#searchInput').addEventListener('input', function (e) {
      if (searchComposing || e.isComposing) {
        $('#btnClearSearch').classList.toggle('hidden', !e.target.value);
        return;
      }
      A.search = e.target.value;
      $('#btnClearSearch').classList.toggle('hidden', !A.search);
      cancelSearchTimer();
      if (!A.search.trim()) { applyFilter(); return; }
      searchTimer = setTimeout(function () {
        searchTimer = 0;
        applyFilter();
      }, SEARCH_DEBOUNCE_MS);
    });
    $('#btnClearSearch').addEventListener('click', function () {
      cancelSearchTimer();
      searchComposing = false;
      A.search = ''; $('#searchInput').value = ''; $('#btnClearSearch').classList.add('hidden'); applyFilter(); $('#searchInput').focus();
    });
    $('#sortSel').addEventListener('change', function (e) {
      const v = e.target.value.split('-');
      A.sort = { key: v[0], dir: v[1] || 'asc' };
      persist({ sort: A.sort }); applyFilter();
    });
    $('#viewSwitch').addEventListener('click', function (e) {
      const b = e.target.closest('button[data-view]'); if (!b) return;
      A.view = b.dataset.view; persist({ view: A.view }); syncViewButtons(); renderList();
    });
    // 文件列表
    const list = $('#fileList');
    list.addEventListener('click', function (e) {
      const el = e.target.closest('[data-path]'); if (!el) return;
      const entry = A.filtered.find(function (x) { return x.path === el.dataset.path; });
      if (entry && entry.path !== A.selectedPath) selectEntry(entry);
    });
    list.addEventListener('dblclick', function (e) {
      const el = e.target.closest('[data-path]'); if (!el) return;
      const entry = A.filtered.find(function (x) { return x.path === el.dataset.path; }); if (!entry) return;
      if (entry.isDir) navigate(entry.path);
      else if (IMG_KINDS.indexOf(entry.kind) >= 0) openLightbox(entry);
      // 其它文件单击即可在右侧预览；外部打开请用预览区「外部打开」或右键菜单
    });
    list.addEventListener('contextmenu', function (e) {
      const el = e.target.closest('[data-path]'); if (!el) return;
      e.preventDefault();
      const entry = A.filtered.find(function (x) { return x.path === el.dataset.path; }); if (!entry) return;
      if (entry.path !== A.selectedPath) selectEntry(entry);
      closeFileOpsMenu();
      showContextMenu(entry, e.clientX, e.clientY);
    });
    document.addEventListener('mousedown', function (e) { if (!e.target.closest('#ctxMenu')) closeContextMenu(); });
    $('#listWrap').addEventListener('scroll', function () { closeContextMenu(); closeFileOpsMenu(); }, true);
    // 预览工具
    $('#pvPrev').addEventListener('click', function () { selectPrevNext(-1); });
    $('#pvNext').addEventListener('click', function () { selectPrevNext(1); });
    $('#pvLocate').addEventListener('click', function () { if (A.selectedEntry) omni.showInFolder(A.selectedEntry.path); });
    $('#pvOpenExt').addEventListener('click', function () { if (A.selectedEntry) omni.openPath(A.selectedEntry.path); });
    // 首页
    $('#wcOpenFiles').addEventListener('click', chooseOpenFiles);
    $('#wcOpenFolder').addEventListener('click', chooseOpenFolder);
    $('#wcDrop').addEventListener('click', chooseOpenFiles);
    $('#wcPlaces').addEventListener('click', function (e) {
      const it = e.target.closest('[data-place-path]');
      if (it) navigate(it.dataset.placePath);
    });
    // 拖放
    // 拖放
    let dragDepth = 0;
    window.addEventListener('dragenter', function (e) {
      e.preventDefault();
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], 'Files') >= 0) {
        dragDepth++; $('#dropOverlay').classList.remove('hidden');
      }
    });
    window.addEventListener('dragover', function (e) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
    window.addEventListener('dragleave', function (e) {
      dragDepth = Math.max(0, dragDepth - 1);
      if (!dragDepth) $('#dropOverlay').classList.add('hidden');
    });
    window.addEventListener('drop', function (e) {
      e.preventDefault();
      dragDepth = 0; $('#dropOverlay').classList.add('hidden');
      const files = Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || []);
      const paths = files.map(function (f) { return omni.pathForFile(f); }).filter(Boolean);
      if (!paths.length) { toastApp('未能识别拖入的文件'); return; }
      openPaths(paths, { external: true });
    });
    // 键盘
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', function (e) { if (window.Preview && window.Preview.isDirty && window.Preview.isDirty()) { e.preventDefault(); e.returnValue = ''; } });
    bindLightbox();
  }

  function onKeyDown(e) {
    if (PROPS.open) {
      if (e.key === 'Escape') { closePropsModal(); e.preventDefault(); }
      return;
    }
    if (FILEOP.resolver) {
      if (e.key === 'Escape') { closeFileOp(false); e.preventDefault(); }
      return;
    }
    if (REN.entry) {
      if (e.key === 'Escape' && !e.isComposing) { closeRenameDialog(); e.preventDefault(); }
      return;
    }
    if (UNS.resolver) {
      if (e.key === 'Escape') { closeUnsaved('cancel'); e.preventDefault(); }
      return;
    }
    if (UPD.modalOpen) { if (e.key === 'Escape') { closeSettingsModal(); e.preventDefault(); } return; }
    if (e.key === 'Escape' && FILE_OPS.open) { closeFileOpsMenu(); e.preventDefault(); return; }
    if (e.key === 'Escape' && OPEN_MENU.open) { closeOpenMenu(); e.preventDefault(); return; }
    const tag = ((e.target && e.target.tagName) || '').toLowerCase();
    const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || !!(e.target && e.target.isContentEditable);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
      e.preventDefault();
      if (e.shiftKey) chooseOpenFolder(); else chooseOpenFiles();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (window.Preview && window.Preview.saveCurrent) window.Preview.saveCurrent();
      return;
    }
    if (LB.open) {
      if (e.key === 'Escape') { closeLightbox(); e.preventDefault(); }
      else if (e.altKey && e.key === 'Enter') { const item = LB.list[LB.idx]; if (item) { openFileProperties(item); e.preventDefault(); } }
      else if (e.key === 'ArrowLeft') { lbStep(-1); e.preventDefault(); }
      else if (e.key === 'ArrowRight') { lbStep(1); e.preventDefault(); }
      else if (e.key === '+' || e.key === '=') { lbZoomBy(1.25); e.preventDefault(); }
      else if (e.key === '-') { lbZoomBy(1 / 1.25); e.preventDefault(); }
      else if (e.key === '0') { lbReset(); e.preventDefault(); }
      return;
    }
    if (e.key === 'Escape') { closeContextMenu(); closeFileOpsMenu(); if (typing) e.target.blur(); return; }
    if (e.altKey && e.key === 'Enter') {
      const en = getSelectedEntry();
      if (en) { e.preventDefault(); openFileProperties(en); }
      return;
    }
    if (e.altKey && e.key === 'ArrowLeft') { e.preventDefault(); goBack(); return; }
    if (e.altKey && e.key === 'ArrowRight') { e.preventDefault(); goForward(); return; }
    if (e.key === 'F5') { e.preventDefault(); refreshCurrent(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault(); $('#searchInput').focus(); $('#searchInput').select(); return;
    }
    if (typing) {
      if (e.key === 'ArrowDown' && e.target.id === 'searchInput') { flushPendingSearch(); moveSelection(1); e.preventDefault(); }
      else if (e.key === 'ArrowUp' && e.target.id === 'searchInput') { flushPendingSearch(); moveSelection(-1); e.preventDefault(); }
      return;
    }
    if (e.key === 'F2') {
      const en = getSelectedEntry();
      if (canManageEntry(en)) { e.preventDefault(); openRenameDialog(en); }
      return;
    }
    if (e.key === 'Delete') {
      const en = getSelectedEntry();
      if (canManageEntry(en)) { e.preventDefault(); requestDeleteEntry(en); }
      return;
    }
    if (e.key === 'ArrowDown') { moveSelection(1); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { moveSelection(-1); e.preventDefault(); }
    else if (e.key === 'ArrowRight' && e.shiftKey) { selectPrevNext(1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft' && e.shiftKey) { selectPrevNext(-1); e.preventDefault(); }
    else if (e.key === 'Enter') {
      const en = getSelectedEntry();
      if (en) { if (en.isDir) navigate(en.path); else if (IMG_KINDS.indexOf(en.kind) >= 0) openLightbox(en); }
    } else if (e.key === 'Backspace') {
      if (A.location && A.location.type === 'folder' && A.location.parent) { e.preventDefault(); navigate(A.location.parent); }
    } else if (e.key === ' ') {
      const en = getSelectedEntry();
      if (en && !en.isDir && IMG_KINDS.indexOf(en.kind) >= 0) { e.preventDefault(); openLightbox(en); }
    }
  }

  function syncViewButtons() {
    $$('#viewSwitch button').forEach(function (b) { b.classList.toggle('active', b.dataset.view === A.view); });
  }
  function syncControls() {
    syncViewButtons();
    const v = A.sort.key + '-' + A.sort.dir;
    const sel = $('#sortSel');
    sel.value = v;
    if (sel.value !== v) { sel.value = 'name-asc'; A.sort = { key: 'name', dir: 'asc' }; }
  }

  /* ------------------------- 启动 ------------------------- */
  function bootMark(label) {
    if (window.omni && omni.probe) {
      let fcp = '';
      try { const p = performance.getEntriesByType('paint').find(function (x) { return x.name === 'first-contentful-paint'; }); if (p) fcp = ' fcp=' + Math.round(p.startTime); } catch (e) {}
      console.log('[boot-r] ' + label + ' @' + Math.round(performance.now()) + 'ms' + fcp);
    }
  }
  async function init() {
    const bootQs = new URLSearchParams(location.search);
    const bootTest = bootQs.get('test') === '1' && !!window.OmniTest;
    bootTestMode = bootTest;
    const boot = (omni.boot && typeof omni.boot === 'object') ? omni.boot : null;
    if (window.omni && omni.probe) bootMark('init-start');

    // 预加载阶段已经同步带回了启动快照（存档/基础路径/材质/自启动），首屏不再等待多次串行 IPC
    let store = null;
    if (boot && boot.store && typeof boot.store === 'object') {
      try { store = JSON.parse(JSON.stringify(boot.store)); } catch (e) { store = null; }
    }
    if (!store) {
      try { store = await omni.getStore(); } catch (e) { store = {}; }
    }
    A.store = store || {};
    bootMark('store-ready');

    if (omni.onMaterialChanged) omni.onMaterialChanged(function (info) {
      if (info && typeof info === 'object') {
        A.material = Object.assign({}, A.material, info);
        applyMaterial();
        syncMaterialSeg();
      }
    });

    A.view = A.store.view === 'list' ? 'list' : 'grid';
    A.sort = (A.store.sort && A.store.sort.key) ? A.store.sort : { key: 'name', dir: 'asc' };
    A.textSize = A.store.textSize || 14;
    loadLayout(A.store.layout);

    const pref = themePref();
    applyTheme(resolveTheme(pref));
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const onSysTheme = function () { if (themePref() === 'system') applyTheme(resolveTheme('system')); };
      if (mq.addEventListener) mq.addEventListener('change', onSysTheme);
      else if (mq.addListener) mq.addListener(onSysTheme);
    }

    // 材质 / 自启动：有启动快照就直接同步应用，没有时再后台补取
    if (boot && boot.materialInfo) setMaterialInfo(boot.materialInfo);
    else refreshMaterialInfo();
    if (boot && boot.launchInfo) setLaunchInfo(boot.launchInfo);
    else refreshLaunchInfo();

    // 基础路径（主文件夹/桌面/文档…）来自启动快照，先渲染侧栏；完整磁盘列表稍后到齐再补充
    if (boot && boot.paths && typeof boot.paths === 'object') {
      A.paths = Object.assign({ drives: [] }, boot.paths);
      if (!A.paths.sep) A.paths.sep = (omni.platform === 'win32' ? '\\' : '/');
    }
    renderSidebar();
    renderSidebarActive();
    bootMark('sidebar/boot-info');

    // 磁盘列表（含 Windows 盘符探测）不占用首屏关键路径：先用启动快照把常用位置画出来，空闲时再补盘符
    let pathsP = null;
    let pathsFetchScheduled = false;
    const startPaths = function () {
      if (!pathsP) {
        pathsP = window.omni.paths
          ? window.omni.paths().catch(function () { return null; })
          : Promise.resolve(null);
      }
      return pathsP;
    };
    const applyPaths = function (p) {
      if (!p || typeof p !== 'object') return;
      bootMark('paths-applied-start');
      const prev = A.paths || {};
      const placesKeys = ['home', 'desktop', 'documents', 'downloads', 'pictures', 'music', 'videos'];
      let samePlaces = true;
      for (let i = 0; i < placesKeys.length; i++) {
        if ((prev[placesKeys[i]] || null) !== (p[placesKeys[i]] || null)) { samePlaces = false; break; }
      }
      A.paths = p;
      if (!A.paths.sep) A.paths.sep = (omni.platform === 'win32' ? '\\' : '/');
      // 启动快照里的常用位置与完整路径一致时，只补画磁盘列表，避免重建整个侧栏
      const placeHost = $('#placesList');
      if (!samePlaces || !placeHost || !placeHost.children.length) renderSidebar();
      else renderDrives();
      renderSidebarActive();
      if (!A.location) { renderWelcomePlaces(); renderCrumbs(); }
      bootMark('paths-applied');
    };
    if (!(boot && boot.paths)) {
      // 极少数拿不到启动快照的情况：才等待路径返回
      try { const p0 = await startPaths(); if (p0) { A.paths = p0; if (!A.paths.sep) A.paths.sep = (omni.platform === 'win32' ? '\\' : '/'); renderSidebar(); } } catch (e) {}
    }

    const bootPending = (boot && Array.isArray(boot.pendingOpenPaths)) ? boot.pendingOpenPaths.slice() : null;
    let early = [];
    if (!bootTest) {
      if (bootPending) early = bootPending;
      else if (window.omni.peekOpenPaths) {
        try { early = await window.omni.peekOpenPaths(); } catch (e) { early = []; }
      }
      // 由桌面 / 资源管理器 / 命令行带着文件启动时，首帧就收起导航与文件列表，避免先展开再收起
      if (early && early.length) {
        try {
          const est = await Promise.all(early.map(function (p) { return omni.stat(p).catch(function () { return null; }); }));
          if (est.some(function (x) { return x && !x.isDir; })) {
            A.layout.railCollapsed = true; A.layout.browserCollapsed = true; A.layout.previewCollapsed = false;
          }
        } catch (e) {}
      }
    }

    syncControls();
    bootMark('controls');
    bindEvents();
    bootMark('events-bound');
    applyLayout();
    bootMark('layout-applied');
    if (!A.store.layout || A.store.layout.version !== LAYOUT.version) persist({ layout: Object.assign({}, A.layout) });
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(scheduleLayoutSync);
      ['#shell', '#sidebar', '#browser', '#preview', '#railReopen', '#browserReopen', '#previewReopen'].forEach(function (sel) {
        const el = $(sel); if (el) ro.observe(el);
      });
    }
    window.addEventListener('resize', scheduleLayoutSync);
    syncSettingsPane();
    if (omni.onShowUpdatePanel) omni.onShowUpdatePanel(function () { openSettingsModal('update'); });
    bootMark('settings-synced');
    if (omni.update) {
      omni.update.onState(function (st) { onUpdateState(st); });
      omni.update.getState().then(function (st) { if (st) onUpdateState(st, { silent: true }); }).catch(function () {});
    }

    // 启动时先把上次文件夹的缓存列表画出来（如果有），完整目录扫描回来后只做无闪烁刷新
    let hydratedPath = null;
    if (!bootTest && !(early && early.length) && A.store.lastFolder) {
      const cached = readCachedDir(A.store.lastFolder);
      if (cached) {
        try {
          applyDirResult(cached, { keepBrowserCollapsed: true });
          renderSidebarActive();
          hydratedPath = cached.path;
        } catch (e) { hydratedPath = null; }
      }
    }
    if (!hydratedPath) {
      renderWelcomeRecent();
      renderWelcomePlaces();
      renderCrumbs();
      updatePreviewNav();
    }
    bootMark(hydratedPath ? 'cached-listing-shown' : 'init-sync-done');
    if (pathsP) pathsP.then(applyPaths).catch(function () {});
    const schedulePathsFetch = function () {
      if (pathsP || pathsFetchScheduled || !window.omni.paths) return;
      pathsFetchScheduled = true;
      const run = function () { startPaths().then(applyPaths).catch(function () {}); };
      if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 650 });
      else setTimeout(run, 120);
    };

    if (bootTest) {
      try { const p = await startPaths(); if (p) applyPaths(p); } catch (e) {}
      window.OmniTest.run(); return;
    }

    // 从资源管理器 / 命令行 / 二次启动传入的文件或文件夹：直接打开并展示
    if (window.omni.onOpenPaths) window.omni.onOpenPaths(function (paths) { if (paths && paths.length) openPaths(paths, { external: true }); });
    const readyP = window.omni.rendererReady
      ? Promise.resolve(window.omni.rendererReady()).catch(function () { return []; })
      : Promise.resolve([]);
    if (early && early.length) {
      // 带文件参数启动：等主进程交接完待打开路径，直接展示文件
      const launchPaths = await readyP;
      bootMark('renderer-ready');
      if (launchPaths && launchPaths.length) { await openPaths(launchPaths, { external: true }); schedulePreviewPrefetch(); schedulePathsFetch(); return; }
    } else {
      // 普通启动不等这一次 IPC 往返：让后台刷新上次文件夹和主进程收尾并行进行
      readyP.then(function (paths) { if (paths && paths.length) openPaths(paths, { external: true }); }).catch(function () {});
      bootMark('renderer-ready');
    }

    let ok = false;
    if (A.store.lastFolder) {
      try { ok = await navigate(A.store.lastFolder, { hist: true, fromCache: hydratedPath === A.store.lastFolder }); } catch (e) { ok = false; }
    }
    if (!ok) { showWelcome(true); }
    schedulePreviewPrefetch();
    schedulePathsFetch();
    bootMark('init-complete');
  }
  // 对外暴露给测试脚本
  window.OmniUI = {
    navigate: navigate, selectEntry: selectEntry, openFileInFolder: openFileInFolder, openPaths: openPaths,
    showWelcome: showWelcome, openLightbox: openLightbox, closeLightbox: closeLightbox,
    setView: function (v) { A.view = v; syncViewButtons(); renderList(); },
    setSearch: function (q) { cancelSearchTimer(); A.search = q || ''; $('#searchInput').value = A.search; $('#btnClearSearch').classList.toggle('hidden', !A.search); applyFilter(); },
    setSort: function (key, dir) { A.sort = { key: key, dir: dir }; syncControls(); applyFilter(); },
    setTheme: function (t) { applyTheme(t); },
    materialState: function () { return Object.assign({}, A.material, { pref: materialPref(), active: micaActive() }); },
    launchState: function () { return Object.assign({}, A.launch, { pref: launchPref() }); },
    refreshLaunchInfo: function () { return refreshLaunchInfo(); },
    previewLaunchSupport: function (supported, actual, willLaunch) {
      A.launch = Object.assign({}, A.launch, {
        supported: !!supported,
        simulated: true,
        actual: supported ? (actual !== false) : null,
        willLaunch: supported ? (willLaunch !== false) : null,
        error: ''
      });
      syncLaunchSetting();
      return Object.assign({}, A.launch, { pref: launchPref() });
    },
    previewMaterialSupport: function (supported, transparency) {
      A.material = Object.assign({}, A.material, {
        supported: !!supported,
        transparency: transparency !== false,
        reason: supported ? 'ok' : 'platform'
      });
      applyMaterial();
      syncMaterialSeg();
      return Object.assign({}, A.material, { pref: materialPref(), active: micaActive() });
    },
    previewUpdate: function (st) {
      const prev = UPD.state;
      UPD.state = st;
      if (UPD.modalOpen) renderUpdateState(st);
      return function () {
        UPD.state = prev;
        renderUpdateBadge(prev);
        renderUpdatePrompt(prev);
        if (UPD.modalOpen && prev) renderUpdateState(prev);
      };
    },
    setPanelCollapsed: setPanelCollapsed, setPanelWidth: setPanelWidth, resetPanelWidth: resetPanelWidth,
    getLayout: function () { return Object.assign({}, A.layout); },
    canManageSelected: function () { return canManageEntry(A.selectedEntry); },
    openRenameDialog: function () { return openRenameDialog(A.selectedEntry); },
    renameSelected: function (name) { return performRename(A.selectedEntry, name); },
    chooseMoveSelected: function () { return chooseMoveEntry(A.selectedEntry); },
    moveSelectedTo: function (destDir) { return performMove(A.selectedEntry, destDir); },
    requestDeleteSelected: function () { return requestDeleteEntry(A.selectedEntry); },
    deleteSelectedNow: function () { return deleteEntryNow(A.selectedEntry); },
    openProperties: function (entry) { return openFileProperties(entry || A.selectedEntry); },
    closeProperties: closePropsModal,
    propsState: function () { return { open: PROPS.open, loading: PROPS.loading, hasData: !!PROPS.data, entry: PROPS.entry && PROPS.entry.path }; },
    state: A
  };

  window.addEventListener('DOMContentLoaded', function () { init().catch(function (e) { console.error('init failed', e); }); });
})();