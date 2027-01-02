/* 星阅 AstroRead — Electron 主进程 */
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, screen, Tray, nativeImage, nativeTheme, Notification, net } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const { pathToFileURL, fileURLToPath } = require('url');
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');
const Kinds = require('../shared/kinds.js');
const LivePhoto = require('../shared/livephoto.js');
const FileOps = require('./fileops.js');
const { createUpdater } = require('./updater.js');

/* 文本编码 / 文件类型 / .doc 解析这几个依赖在启动阶段用不到，改为首次使用时才 require，
 * 避免主进程启动时同步解析大量模块拖慢首屏。 */
let _iconv = undefined, _jschardet = undefined, _FileType = undefined, _WordExtractor = undefined;
function getIconv() {
  if (_iconv === undefined) { try { _iconv = require('iconv-lite'); } catch (e) { _iconv = null; console.warn('iconv-lite missing', e.message); } }
  return _iconv;
}
function getJschardet() {
  if (_jschardet === undefined) { try { _jschardet = require('jschardet'); } catch (e) { _jschardet = null; console.warn('jschardet missing', e.message); } }
  return _jschardet;
}
function getFileType() {
  if (_FileType === undefined) { try { _FileType = require('file-type'); } catch (e) { _FileType = null; console.warn('file-type missing', e.message); } }
  return _FileType;
}
function getWordExtractor() {
  if (_WordExtractor === undefined) { try { _WordExtractor = require('word-extractor'); } catch (e) { _WordExtractor = null; console.warn('word-extractor missing', e.message); } }
  return _WordExtractor;
}

const IS_TEST = !!process.env.OMNI_TEST;
const SHOT_DIR = process.env.OMNI_SHOT_DIR || path.join(os.tmpdir(), 'omni-shots');
const IS_WIN = process.platform === 'win32';
const STARTUP_PROBE = !!process.env.OMNI_STARTUP_PROBE;
function bootMark(label) { if (STARTUP_PROBE) console.log('[boot] ' + label + ' @' + (process.uptime() * 1000).toFixed(0) + 'ms'); }
bootMark('main-loaded');

// 让 Windows 上的 Chromium 尽可能启用平台 HEVC 解码（Live Photo 的 MOV 多为 HEVC）
try { app.commandLine.appendSwitch('enable-features', 'PlatformHEVCDecoderSupport'); } catch (e) {}

let win = null;
let updater = null;
let startupCheckScheduled = false;
let rendererReady = false;
let pendingOpenPaths = [];
let pendingOpenUpdatePanel = false;
let staticPathsCache = null;
let drivesProbePromise = null;
const warmedDirListings = new Map();
let tray = null;
let trayUpdateState = null;
let trayMenuKey = '';
let trayRetryCount = 0;
let trayRetryTimer = null;
let isQuitting = false;
let pendingTrayNoticeClick = null;
let lastNotifiedUpdate = null;
let lastNotifiedDownloaded = null;
let store = null;
let storePath = null;
let windowMaterialApplied = false;
let lastMaterialCheck = 0;
const LOGIN_ITEM_NAME = '星阅 AstroRead';
let launchAtLoginState = { enabled: null, applied: false, error: '' };
let saveTimer = null;

const DEFAULT_STORE = {
  theme: 'dark',
  windowMaterial: 'mica',
  lastFolder: null,
  recentFiles: [],
  recentFolders: [],
  view: 'grid',
  sort: { key: 'name', dir: 'asc' },
  textSize: 14,
  update: { autoCheck: true, autoDownload: true, autoInstall: true },
  launchAtLogin: true,
  closeToTray: true,
  minimizeToTray: true,
  trayHintShown: false,
  windowBounds: null,
  layout: null
};

/* ------------------------------ 窗口材质（Windows 11 云母 Mica） ------------------------------ */
function windowsBuildNumber() {
  if (!IS_WIN) return 0;
  try {
    const ver = String(process.getSystemVersion ? process.getSystemVersion() : os.release() || '');
    const m = ver.match(/^(\d+)\.(\d+)\.(\d+)/);
    return m ? parseInt(m[3], 10) || 0 : 0;
  } catch (e) { return 0; }
}
/* Windows 透明效果用异步注册表探测并缓存，不在主线程 / 窗口创建路径上同步阻塞；
 * 首次结果未回来时先按开启处理，探测完成后若状态不同会自动切换窗口材质并通知渲染进程。 */
let transparencyCache = null;
let transparencyProbePending = false;
let transparencyProbeAt = 0;
function parseTransparencyOut(out) {
  const m = String(out || '').match(/EnableTransparency\s+REG_DWORD\s+0x([0-9a-f]+)/i);
  return m ? parseInt(m[1], 16) !== 0 : true;
}
function probeTransparencyAsync(force) {
  if (!IS_WIN || transparencyProbePending) return;
  if (!force && transparencyCache !== null && (Date.now() - transparencyProbeAt) < 15000) return;
  transparencyProbePending = true;
  try {
    execFile('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize', '/v', 'EnableTransparency'], {
      encoding: 'utf8', windowsHide: true, timeout: 1500
    }, function (err, out) {
      transparencyProbePending = false;
      transparencyProbeAt = Date.now();
      if (err) { if (transparencyCache === null) transparencyCache = true; return; }
      const next = parseTransparencyOut(out);
      const prev = transparencyCache;
      transparencyCache = next;
      if (prev !== next && store && store.windowMaterial === 'mica' && win && !win.isDestroyed()) {
        const info = currentMaterialInfo();
        if (info.active !== windowMaterialApplied) {
          applyWindowMaterial(info);
          try { if (win.webContents) win.webContents.send('app:materialChanged', info); } catch (e) {}
        }
      }
    });
  } catch (e) { transparencyProbePending = false; if (transparencyCache === null) transparencyCache = true; }
}
function windowsTransparencyEnabled() {
  if (!IS_WIN) return true;
  if (transparencyCache === null) probeTransparencyAsync(false);
  return transparencyCache === null ? true : transparencyCache;
}
function getMaterialCapability() {
  if (!IS_WIN) return { supported: false, platform: process.platform, build: 0, transparency: true, reason: 'platform' };
  const build = windowsBuildNumber();
  const supported = build >= 22621;
  return {
    supported: supported,
    platform: process.platform,
    build: build,
    transparency: supported ? windowsTransparencyEnabled() : true,
    reason: supported ? 'ok' : 'windows-build'
  };
}
function effectiveWindowTheme() {
  const pref = store && store.theme ? store.theme : 'dark';
  return (pref === 'dark' || (pref === 'system' && nativeTheme.shouldUseDarkColors)) ? 'dark' : 'light';
}
function solidWindowBackground() {
  return effectiveWindowTheme() === 'dark' ? '#0c0c0e' : '#f2f2ee';
}
function applyNativeThemeSource() {
  try {
    const pref = store && (store.theme === 'light' || store.theme === 'dark' || store.theme === 'system') ? store.theme : 'dark';
    if (nativeTheme.themeSource !== pref) nativeTheme.themeSource = pref;
  } catch (e) {}
}
function currentMaterialInfo() {
  const cap = getMaterialCapability();
  const selected = store && store.windowMaterial === 'mica' ? 'mica' : 'solid';
  const active = !!(store && store.windowMaterial === 'mica' && cap.supported && cap.transparency !== false);
  return Object.assign({}, cap, { selected: selected, active: active });
}
function isMicaActive() {
  return currentMaterialInfo().active;
}
function applyWindowMaterial(info) {
  info = info || currentMaterialInfo();
  if (!win || win.isDestroyed() || !IS_WIN) { windowMaterialApplied = !!info.active; return; }
  try {
    if (info.active) {
      win.setBackgroundMaterial('mica');
      win.setBackgroundColor('#00000000');
    } else {
      win.setBackgroundMaterial('none');
      win.setBackgroundColor(solidWindowBackground());
    }
    windowMaterialApplied = !!info.active;
  } catch (e) { console.warn('[window] 应用窗口材质失败:', (e && e.message) || e); }
}
function refreshMaterialFromSystem(notify) {
  if (!IS_WIN || !store || !win || win.isDestroyed() || store.windowMaterial !== 'mica') return;
  probeTransparencyAsync(false);
  const info = currentMaterialInfo();
  if (info.active !== windowMaterialApplied) {
    applyWindowMaterial(info);
    if (notify) {
      try { if (win && !win.isDestroyed() && win.webContents) win.webContents.send('app:materialChanged', info); } catch (e) {}
    }
  }
}

/* ------------------------------ 开机自启动（Windows 登录项） ------------------------------ */
function launchSupported() {
  return IS_WIN;
}
function desiredLaunchAtLogin() {
  return !(store && store.launchAtLogin === false);
}
function inspectLaunchItem() {
  if (!IS_WIN) return null;
  try {
    const cur = app.getLoginItemSettings({ path: process.execPath, args: [] });
    const items = Array.isArray(cur.launchItems) ? cur.launchItems : [];
    // Electron 的 getLoginItemSettings().openAtLogin 只会读取默认 AppUserModelId 名称；
    // 这里使用自定义名称「星阅 AstroRead」，因此从 launchItems 中按名称核对注册表项。
    const mine = items.find(function (it) {
      return it && it.scope === 'user' && String(it.name || '').toLowerCase() === LOGIN_ITEM_NAME.toLowerCase();
    });
    return { present: !!mine, enabled: !!(mine && mine.enabled) };
  } catch (e) { return null; }
}
function applyLaunchAtLogin(fromStartup) {
  const enabled = desiredLaunchAtLogin();
  const base = { supported: IS_WIN, enabled: enabled, applied: false, simulated: IS_TEST || !app.isPackaged, error: '' };
  if (!IS_WIN) {
    launchAtLoginState = Object.assign({}, base);
    return Object.assign({}, launchAtLoginState);
  }
  // 测试环境或未打包的 electron 调试态不写入系统注册表，避免误把 electron.exe 设为启动项
  if (IS_TEST || !app.isPackaged) {
    launchAtLoginState = Object.assign(base, { applied: true });
    return Object.assign({}, launchAtLoginState);
  }
  try {
    const before = inspectLaunchItem();
    // 启动时如果启动项已经存在，不覆盖 Windows「任务管理器 → 启动应用」里用户手动关闭的状态
    if (fromStartup && enabled && before && before.present) {
      launchAtLoginState = Object.assign(base, { applied: true, actual: true, willLaunch: !!before.enabled });
      return Object.assign({}, launchAtLoginState);
    }
    if (fromStartup && !enabled && (!before || !before.present)) {
      launchAtLoginState = Object.assign(base, { applied: true, actual: false, willLaunch: false });
      return Object.assign({}, launchAtLoginState);
    }
    app.setLoginItemSettings({
      openAtLogin: enabled,
      path: process.execPath,
      args: [],
      name: LOGIN_ITEM_NAME
    });
    const cur = inspectLaunchItem();
    const actual = !!(cur && cur.present);
    const willLaunch = !!(cur && cur.present && cur.enabled);
    if (enabled && !actual) {
      launchAtLoginState = Object.assign(base, { applied: false, actual: actual, willLaunch: willLaunch, error: 'Windows 未记录该启动项' });
    } else if (!enabled && actual) {
      launchAtLoginState = Object.assign(base, { applied: false, actual: actual, willLaunch: willLaunch, error: 'Windows 未移除该启动项' });
    } else {
      launchAtLoginState = Object.assign(base, { applied: true, actual: actual, willLaunch: willLaunch });
    }
  } catch (e) {
    launchAtLoginState = Object.assign(base, { applied: false, error: (e && e.message) || String(e) });
    console.warn('[login] 设置开机自启动失败:', launchAtLoginState.error);
  }
  return Object.assign({}, launchAtLoginState);
}
function currentLaunchInfo() {
  const enabled = desiredLaunchAtLogin();
  let actual = null, willLaunch = null;
  if (IS_WIN && app.isPackaged && !IS_TEST) {
    const cached = (launchAtLoginState && launchAtLoginState.enabled === enabled && 'actual' in launchAtLoginState) ? launchAtLoginState : null;
    if (cached) { actual = cached.actual; willLaunch = cached.willLaunch; }
    else {
      const cur = inspectLaunchItem();
      if (cur) { actual = cur.present; willLaunch = cur.present ? cur.enabled : false; }
    }
  }
  const st = (launchAtLoginState && launchAtLoginState.enabled === enabled) ? launchAtLoginState : null;
  return {
    supported: IS_WIN,
    enabled: enabled,
    applied: !!(st ? st.applied : (!IS_WIN || IS_TEST || !app.isPackaged)),
    simulated: IS_TEST || !app.isPackaged,
    actual: actual,
    willLaunch: willLaunch,
    error: st ? (st.error || '') : ''
  };
}

/* ------------------------------ 存档 ------------------------------ */
function loadStore() {
  storePath = path.join(app.getPath('userData'), 'store.json');
  let parsed = null;
  try { parsed = JSON.parse(fs.readFileSync(storePath, 'utf8')); } catch (e) { parsed = null; }
  if (parsed && typeof parsed === 'object') store = Object.assign({}, DEFAULT_STORE, parsed);
  else store = Object.assign({}, DEFAULT_STORE);
  // 首次启动（旧版存档里没有 windowMaterial）：Windows 11 22H2+ 默认启用云母，其余系统保持纯色
  if (!parsed || !('windowMaterial' in parsed)) store.windowMaterial = getMaterialCapability().supported ? 'mica' : 'solid';
  if (store.windowMaterial !== 'mica' && store.windowMaterial !== 'solid') store.windowMaterial = 'solid';
  if (!store.sort || !store.sort.key) store.sort = { key: 'name', dir: 'asc' };
}
function saveStoreNow() {
  if (!storePath || !store) return;
  try {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    fs.writeFileSync(storePath, JSON.stringify(store, null, 2), 'utf8');
  } catch (e) { console.warn('save store failed', e.message); }
}
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveStoreNow, 180);
}

/* ------------------------------ 类型辅助 ------------------------------ */
const SKIP_NAMES = new Set(['desktop.ini', 'thumbs.db', '$recycle.bin', 'system volume information', '.ds_store', 'pagefile.sys', 'hiberfil.sys', 'swapfile.sys']);

function classifyName(name) { return Kinds.classify(name); }
function safeUrl(p) { try { return pathToFileURL(p).href; } catch (e) { return ''; } }
function fmtCollator() { try { return new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' }); } catch (e) { return { compare: (a, b) => a.localeCompare(b) }; } }
const collator = fmtCollator();

function baseEntry(p, st, name) {
  name = name || path.basename(p);
  const isDir = st.isDirectory();
  return {
    name,
    path: p,
    url: safeUrl(p),
    isDir,
    size: isDir ? 0 : st.size,
    mtimeMs: st.mtimeMs,
    birthtimeMs: st.birthtimeMs || st.ctimeMs || st.mtimeMs,
    ext: isDir ? '' : Kinds.extOf(name),
    kind: isDir ? 'folder' : classifyName(name),
    hidden: name.startsWith('.')
  };
}

const LIVE_PAIR_IMAGE_EXTS = new Set(['jpg', 'jpeg', 'jfif', 'pjpeg', 'pjp', 'heic', 'heif', 'hif', 'heics', 'heifs', 'avci']);
function findLivePair(dirPath, name, nameMap) {
  const ext = Kinds.extOf(name).toLowerCase();
  if (!LIVE_PAIR_IMAGE_EXTS.has(ext)) return null;
  const stem = name.replace(/\.[^.]+$/, '');
  // Apple 编辑版常见 IMG_E1234.JPG 配 IMG_1234.MOV；也兼容 IMG_1234.JPG 配 IMG_E1234.MOV
  const stems = [stem];
  const em = /^IMG_E(.+)$/i.exec(stem);
  if (em) stems.push('IMG_' + em[1]);
  else {
    const pm = /^IMG_(.+)$/i.exec(stem);
    if (pm) stems.push('IMG_E' + pm[1]);
  }
  const lm = /^(.+?)[_-](?:live|motion)$/i.exec(stem);
  if (lm) stems.push(lm[1]);
  let localMap = nameMap;
  if (!localMap) {
    try { localMap = new Map(fs.readdirSync(dirPath).map(n => [n.toLowerCase(), n])); } catch (e) { localMap = new Map(); }
  }
  const videoExts = ['.mov', '.mp4', '.m4v'];
  for (const s of stems) {
    for (const ve of videoExts) {
      const actual = localMap.get((s + ve).toLowerCase());
      if (actual && actual.toLowerCase() !== name.toLowerCase()) return actual;
    }
  }
  return null;
}
function attachLivePair(e, dirPath, name, nameMap) {
  try {
    const mv = findLivePair(dirPath, name, nameMap);
    if (!mv) return;
    const mp = path.join(dirPath, mv);
    const meta = LivePhoto.pairMeta(name, mv) || {};
    e.live = {
      path: mp,
      url: safeUrl(mp),
      name: mv,
      pair: true,
      vendor: meta.vendor || 'paired',
      label: meta.label || '动态照片',
      format: meta.format || '视频配对'
    };
  } catch (err) {}
}


/* .ts / .mts / .cts 既可能是 TypeScript 源码，也可能是 MPEG-TS 视频，按内容区分 */
function isMpegTsHead(buf) {
  if (!buf || buf.length < 1 || buf[0] !== 0x47) return false;
  if (buf.length >= 189 && buf[188] !== 0x47) return false;
  if (buf.length > 32) {
    let zeros = 0;
    const n = Math.min(buf.length, 188);
    for (let i = 0; i < n; i++) if (buf[i] === 0) zeros++;
    if (zeros < 4) return false;
  }
  return true;
}
async function refineByContent(e) {
  if (!e || e.isDir) return;
  const ext = String(e.ext || '').toLowerCase();
  if (ext === 'ts' || ext === 'mts' || ext === 'cts') {
    try {
      const fh = await fsp.open(e.path, 'r');
      const b = Buffer.alloc(192);
      const r = await fh.read(b, 0, 192, 0);
      await fh.close();
      const head = b.subarray(0, r.bytesRead);
      if (isMpegTsHead(head)) { e.kind = 'video'; e.mime = 'video/mp2t'; e.sniffed = true; }
      else { e.kind = 'code'; }
    } catch (err) {}
  }
}

/* ------------------------------ 目录扫描 ------------------------------ */
async function listDir(dirPath) {
  dirPath = path.resolve(dirPath);
  const dirents = await fsp.readdir(dirPath, { withFileTypes: true });
  const names = dirents.filter(d => !SKIP_NAMES.has(d.name.toLowerCase())).map(d => d.name);
  const nameMap = new Map(names.map(n => [n.toLowerCase(), n]));

  // 固定并发池持续喂满底层线程池：大目录不再按 512 个一批突发创建大量 Promise，也不让最后一批拖尾
  const slots = new Array(names.length);
  let next = 0;
  const worker = async () => {
    for (;;) {
      const i = next++;
      if (i >= names.length) return;
      const name = names[i];
      try {
        const p = path.join(dirPath, name);
        const st = await fsp.stat(p);
        if (!st.isDirectory() && !st.isFile()) continue;
        const e = baseEntry(p, st, name);
        if (!e.isDir) {
          const ex = String(e.ext || '').toLowerCase();
          if (ex === 'ts' || ex === 'mts' || ex === 'cts') await refineByContent(e);
        }
        if (!e.isDir && (e.kind === 'image' || e.kind === 'heic')) attachLivePair(e, dirPath, name, nameMap);
        slots[i] = e;
      } catch (err) { /* 单个条目无权限或刚被删除时跳过，不影响整个目录 */ }
    }
  };
  const CONCURRENCY = 64;
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, names.length) }, worker));
  const entries = [];
  for (const e of slots) if (e) entries.push(e);

  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    const c = collator.compare(a.name, b.name);
    return c;
  });

  const parent = path.dirname(dirPath);
  return { path: dirPath, name: path.basename(dirPath) || dirPath, parent: parent === dirPath ? null : parent, entries };
}

/* ------------------------------ 单文件详情 ------------------------------ */
async function statFile(filePath) {
  filePath = path.resolve(filePath);
  const st = await fsp.stat(filePath);
  const name = path.basename(filePath);
  const e = baseEntry(filePath, st, name);
  e.isDir = st.isDirectory();
  if (!e.isDir) {
    e.mime = Kinds.mimeFor(name);
    await refineByContent(e);
    // 魔数嗅探：补充 MIME，并修正误命名的未知文件
    try {
      const fh = await fsp.open(filePath, 'r');
      const head = Buffer.alloc(Math.min(4100, st.size));
      if (head.length) await fh.read(head, 0, head.length, 0);
      await fh.close();
      const FileType = getFileType();
      if (FileType && head.length >= 12) {
        const ft = await FileType.fromBuffer(head).catch(() => null);
        if (ft) {
          e.mime = ft.mime;
          if (e.kind === 'binary' && ft.ext) {
            const k = Kinds.classify('x.' + ft.ext);
            if (k !== 'binary') { e.kind = k; e.ext = ft.ext; e.sniffed = true; }
          }
        }
      }
      if (e.kind === 'binary' && head.length) {
        const txt = looksLikeText(head);
        if (txt) { e.kind = 'text'; e.sniffed = true; }
      }
    } catch (err) {}
    if (e.kind === 'image' || e.kind === 'heic') {
      const dir = path.dirname(filePath);
      attachLivePair(e, dir, name, null);
    }
  }
  e.atimeMs = st.atimeMs;
  e.ctimeMs = st.ctimeMs;
  // 文件属性页所需的磁盘 / 权限信息（只读，不改变文件）
  e.mode = st.mode;
  e.nlink = Number(st.nlink) || 1;
  e.ino = Number(st.ino) || 0;
  e.blksize = Number(st.blksize) || 0;
  e.blocks = Number(st.blocks) || 0;
  e.readonly = (st.mode & 0o222) === 0;
  e.mime = e.mime || 'inode/directory';
  return e;
}

function looksLikeText(buf) {
  const n = Math.min(buf.length, 2048);
  if (!n) return false;
  let printable = 0;
  for (let i = 0; i < n; i++) {
    const b = buf[i];
    if (b === 9 || b === 10 || b === 13 || (b >= 32 && b < 127) || b >= 128) printable++;
    if (b === 0) return false;
  }
  if (printable / n < 0.92) return false;
  // 高字节比例过高且 UTF-8 不合法 → 可能是二进制
  let hi = 0;
  for (let i = 0; i < n; i++) if (buf[i] >= 128) hi++;
  if (hi > 0) {
    try { new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return false; }
  }
  return true;
}

/* ------------------------------ 读取文件 ------------------------------ */
async function readBuffer(filePath, opts) {
  opts = opts || {};
  const st = await fsp.stat(filePath);
  if (!st.isFile()) throw new Error('不是普通文件');
  let start = Number.isFinite(opts.start) ? Math.max(0, opts.start) : 0;
  let end = Number.isFinite(opts.end) ? Math.min(st.size, opts.end) : st.size;
  let truncated = false;
  if (Number.isFinite(opts.maxBytes) && end - start > opts.maxBytes) {
    end = start + opts.maxBytes;
    truncated = true;
  }
  const hardMax = 500 * 1024 * 1024;
  if (end - start > hardMax) throw new Error('文件超过 500MB，超出内置预览上限');
  const fh = await fsp.open(filePath, 'r');
  const buf = Buffer.alloc(Math.max(0, end - start));
  try {
    if (buf.length) await fh.read(buf, 0, buf.length, start);
  } finally { await fh.close(); }
  return { data: buf, size: st.size, truncated, start, end };
}

function decodeBuffer(buf) {
  const TD = TextDecoder;
  if (!buf || !buf.length) return { text: '', encoding: 'UTF-8' };
  const iconv = getIconv();
  const jschardet = getJschardet();
  // BOM
  if (buf.length >= 3 && buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF) {
    return { text: new TD('utf-8').decode(buf.subarray(3)), encoding: 'UTF-8 (BOM)' };
  }
  if (buf.length >= 2 && buf[0] === 0xFF && buf[1] === 0xFE) {
    return { text: iconv ? iconv.decode(buf.subarray(2), 'utf16le') : new TD('utf-16le').decode(buf.subarray(2)), encoding: 'UTF-16 LE' };
  }
  if (buf.length >= 2 && buf[0] === 0xFE && buf[1] === 0xFF) {
    return { text: iconv ? iconv.decode(buf.subarray(2), 'utf16be') : new TD('utf-16be').decode(buf.subarray(2)), encoding: 'UTF-16 BE' };
  }
  // 无 BOM 的 UTF-16 启发式
  const probe = buf.subarray(0, Math.min(buf.length, 8192));
  if (probe.length >= 8) {
    let zeroEven = 0, zeroOdd = 0;
    const pairs = probe.length >> 1;
    for (let i = 0; i + 1 < probe.length; i += 2) {
      if (probe[i] === 0) zeroEven++;
      if (probe[i + 1] === 0) zeroOdd++;
    }
    if (zeroOdd > pairs * 0.3 && zeroEven < pairs * 0.05) {
      return { text: iconv ? iconv.decode(buf, 'utf16le') : new TD('utf-16le').decode(buf), encoding: 'UTF-16 LE' };
    }
    if (zeroEven > pairs * 0.3 && zeroOdd < pairs * 0.05) {
      return { text: iconv ? iconv.decode(buf, 'utf16be') : new TD('utf-16be').decode(buf), encoding: 'UTF-16 BE' };
    }
  }
  // 严格 UTF-8
  try {
    const text = new TD('utf-8', { fatal: true }).decode(buf);
    return { text, encoding: 'UTF-8' };
  } catch (e) {}

  // 统计检测（GBK / Big5 / Shift_JIS …）
  if (jschardet) {
    try {
      const sample = buf.subarray(0, Math.min(buf.length, 200000)).toString('latin1');
      const det = jschardet.detect(sample) || {};
      const enc = String(det.encoding || '').toLowerCase();
      const map = {
        'gb2312': 'gb18030', 'gbk': 'gb18030', 'gb18030': 'gb18030', 'hz-gb-2312': 'gb18030',
        'big5': 'big5', 'big5-hkscs': 'big5', 'shift_jis': 'shift_jis', 'windows-31j': 'shift_jis',
        'euc-jp': 'euc-jp', 'euc-kr': 'euc-kr', 'windows-1252': 'win1252', 'iso-8859-1': 'latin1',
        'windows-1251': 'win1251', 'koi8-r': 'koi8-r', 'iso-8859-2': 'iso88592', 'utf-16le': 'utf16le',
        'utf-16be': 'utf16be', 'utf-8': 'utf8', 'ascii': 'utf8'
      };
      const mapped = map[enc];
      if (iconv && mapped && mapped !== 'utf8' && iconv.encodingExists(mapped)) {
        const text = iconv.decode(buf, mapped);
        return { text, encoding: prettyEnc(mapped) };
      }
    } catch (e) {}
  }
  if (iconv && iconv.encodingExists('gb18030')) {
    return { text: iconv.decode(buf, 'gb18030'), encoding: 'GB18030' };
  }
  return { text: buf.toString('utf8'), encoding: 'UTF-8' };
}

function prettyEnc(m) {
  const map = { gb18030: 'GB18030', big5: 'Big5', shift_jis: 'Shift_JIS', 'euc-jp': 'EUC-JP', 'euc-kr': 'EUC-KR', win1252: 'Windows-1252', win1251: 'Windows-1251', latin1: 'Windows-1252', 'iso88592': 'ISO-8859-2', 'koi8-r': 'KOI8-R', utf16le: 'UTF-16 LE', utf16be: 'UTF-16 BE' };
  return map[m] || m;
}

async function readText(filePath, opts) {
  opts = opts || {};
  const max = Number.isFinite(opts.maxBytes) ? opts.maxBytes : 24 * 1024 * 1024;
  const r = await readBuffer(filePath, { maxBytes: max });
  const dec = decodeBuffer(r.data);
  return { text: dec.text, encoding: dec.encoding, size: r.size, truncated: r.truncated };
}

function encodeTextForWrite(text, enc) {
  enc = String(enc || 'UTF-8');
  if (enc === 'UTF-8 (BOM)') return Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(text, 'utf8')]);
  const iconv = getIconv();
  if (iconv) {
    if (enc === 'UTF-16 LE') return Buffer.concat([Buffer.from([0xFF, 0xFE]), iconv.encode(text, 'utf16le')]);
    if (enc === 'UTF-16 BE') return Buffer.concat([Buffer.from([0xFE, 0xFF]), iconv.encode(text, 'utf16be')]);
    const map = {
      'GB18030': 'gb18030', 'Big5': 'big5', 'Shift_JIS': 'shift_jis', 'EUC-JP': 'euc-jp', 'EUC-KR': 'euc-kr',
      'Windows-1252': 'win1252', 'Windows-1251': 'win1251', 'ISO-8859-2': 'iso88592', 'KOI8-R': 'koi8-r'
    };
    const k = map[enc];
    if (k && iconv.encodingExists(k)) return iconv.encode(text, k);
  }
  return Buffer.from(text, 'utf8');
}

async function writeFileAtomic(filePath, data) {
  const st = await fsp.stat(filePath);
  if (!st.isFile()) throw new Error('只能保存到普通文件');
  const dir = path.dirname(filePath);
  const tmp = path.join(dir, '.' + path.basename(filePath) + '.astroread-' + process.pid + '-' + Date.now() + '.tmp');
  try {
    await fsp.writeFile(tmp, data);
    await fsp.rename(tmp, filePath);
  } catch (e) {
    try { await fsp.rm(tmp, { force: true }); } catch (e2) {}
    throw e;
  }
  const st2 = await fsp.stat(filePath);
  return { ok: true, size: st2.size, mtimeMs: st2.mtimeMs };
}

async function writeTextFile(filePath, text, opts) {
  opts = opts || {};
  if (typeof text !== 'string') throw new Error('文本内容无效');
  if (Buffer.byteLength(text, 'utf8') > 100 * 1024 * 1024) throw new Error('文本超过 100MB，无法保存');
  const buf = encodeTextForWrite(text, opts.encoding);
  return writeFileAtomic(filePath, buf);
}

async function writeBinaryFile(filePath, data) {
  if (!data || typeof data.byteLength !== 'number') throw new Error('文件内容无效');
  if (data.byteLength > 500 * 1024 * 1024) throw new Error('文件超过 500MB，无法保存');
  return writeFileAtomic(filePath, Buffer.from(data));
}

async function writeNewBinaryFile(filePath, data) {
  if (!data || typeof data.byteLength !== 'number') throw new Error('文件内容无效');
  if (data.byteLength > 500 * 1024 * 1024) throw new Error('文件超过 500MB，无法保存');
  const fh = await fsp.open(filePath, 'wx');
  try {
    await fh.writeFile(Buffer.from(data));
  } catch (e) {
    try { await fh.close(); } catch (e2) {}
    try { await fsp.rm(filePath, { force: true }); } catch (e3) {}
    throw e;
  }
  await fh.close();
  const st = await fsp.stat(filePath);
  return { ok: true, size: st.size, mtimeMs: st.mtimeMs };
}

function uniqueSiblingPath(filePath, ext, suffix) {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath).replace(/\.[^.]+$/, '');
  const safeExt = String(ext || '').startsWith('.') ? String(ext) : ('.' + String(ext || 'copy'));
  const tag = String(suffix == null ? ' (编辑版)' : suffix);
  let out = path.join(dir, base + tag + safeExt);
  let n = 2;
  while (fs.existsSync(out)) {
    out = path.join(dir, base + tag + ' ' + n + safeExt);
    n++;
  }
  return out;
}

async function extractDoc(filePath) {
  const WordExtractor = getWordExtractor();
  if (!WordExtractor) throw new Error('缺少 .doc 解析组件');
  const ex = new WordExtractor();
  const doc = await ex.extract(filePath);
  let body = '';
  try { body = doc.getBody() || ''; } catch (e) {}
  if (!body) { try { body = doc.getText() || ''; } catch (e) {} }
  return { text: body };
}

async function resolveUrl(baseDir, rel) {
  let clean = String(rel || '').trim();
  if (/^(https?:|data:|blob:|file:|mailto:|tel:)/i.test(clean)) return { url: clean, external: true, exists: true };
  clean = clean.split('#')[0].split('?')[0];
  let decoded = clean;
  try { decoded = decodeURIComponent(clean); } catch (e) {}
  decoded = decoded.replace(/^file:\/\/\//i, '');
  const abs = path.resolve(baseDir, decoded);
  let exists = false;
  try { await fsp.access(abs); exists = true; } catch (e) {}
  return { url: safeUrl(abs), path: abs, exists };
}


/* ------------------------------ 压缩包（7za） ------------------------------ */
function sevenZipPath() {
  try {
    if (process.env.OMNI_7ZA && fs.existsSync(process.env.OMNI_7ZA)) return process.env.OMNI_7ZA;
    if (process.platform === 'win32') {
      const arch = process.arch === 'ia32' ? 'ia32' : (process.arch === 'arm64' ? 'arm64' : 'x64');
      const cands = [
        process.resourcesPath ? path.join(process.resourcesPath, 'bin', '7za.exe') : '',
        path.join(__dirname, '../../node_modules/7zip-bin/win', arch, '7za.exe')
      ];
      for (const c of cands) { if (c && fs.existsSync(c)) return c; }
    } else {
      const plat = process.platform === 'darwin' ? 'mac' : 'linux';
      const arch = process.arch === 'arm64' ? 'arm64' : (process.arch === 'ia32' ? 'ia32' : 'x64');
      const c = path.join(__dirname, '../../node_modules/7zip-bin', plat, arch, '7za');
      if (fs.existsSync(c)) return c;
    }
  } catch (e) {}
  return null;
}

function detectArchiveFormat(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const b = Buffer.alloc(512);
    const n = fs.readSync(fd, b, 0, 512, 0);
    let tail = Buffer.alloc(0);
    try { const size = fs.fstatSync(fd).size; if (size > 32769) { tail = Buffer.alloc(6); fs.readSync(fd, tail, 0, 6, 32769); } } catch (e) {}
    fs.closeSync(fd);
    const h = b.subarray(0, n);
    if (n >= 4 && h[0] === 0x50 && h[1] === 0x4B) return 'ZIP';
    if (n >= 7 && h[0] === 0x52 && h[1] === 0x61 && h[2] === 0x72 && h[3] === 0x21 && h[4] === 0x1A && h[5] === 0x07) return 'RAR';
    if (n >= 6 && h[0] === 0x37 && h[1] === 0x7A && h[2] === 0xBC && h[3] === 0xAF && h[4] === 0x27 && h[5] === 0x1C) return '7Z';
    if (n >= 2 && h[0] === 0x1F && h[1] === 0x8B) return 'GZIP';
    if (n >= 3 && h[0] === 0x42 && h[1] === 0x5A && h[2] === 0x68) return 'BZIP2';
    if (n >= 6 && h[0] === 0xFD && h[1] === 0x37 && h[2] === 0x7A && h[3] === 0x58 && h[4] === 0x5A && h[5] === 0x00) return 'XZ';
    if (n >= 4 && h[0] === 0x28 && h[1] === 0xB5 && h[2] === 0x2F && h[3] === 0xFD) return 'ZSTD';
    if (n >= 4 && h[0] === 0x04 && h[1] === 0x22 && h[2] === 0x4D && h[3] === 0x18) return 'LZ4';
    if (n >= 4 && h[0] === 0x4D && h[1] === 0x53 && h[2] === 0x43 && h[3] === 0x46) return 'CAB';
    if (n >= 265 && h.subarray(257, 262).toString('latin1') === 'ustar') return 'TAR';
    if (tail.length >= 5 && tail.subarray(1, 6).toString('latin1') === 'CD001') return 'ISO';
  } catch (e) {}
  return '压缩包';
}

function run7zList(bin, filePath) {
  return new Promise(function (resolve) {
    let child;
    try { child = spawn(bin, ['l', '-slt', '-ba', '-sccUTF-8', '--', filePath], { windowsHide: true }); }
    catch (e) { return resolve({ ok: false, error: String((e && e.message) || e), text: '' }); }
    let done = false, total = 0, err = '', tooBig = false;
    const chunks = [];
    const finish = function (v) { if (!done) { done = true; resolve(v); } };
    const timer = setTimeout(function () { try { child.kill(); } catch (e) {} finish({ ok: false, error: '读取压缩包超时', text: '' }); }, 30000);
    child.stdout.on('data', function (d) {
      total += d.length;
      if (total > 24 * 1024 * 1024) { tooBig = true; try { child.kill(); } catch (e) {} return; }
      chunks.push(d);
    });
    child.stderr.on('data', function (d) { err += d.toString(); if (err.length > 2000) err = err.slice(-2000); });
    child.on('error', function (e) { clearTimeout(timer); finish({ ok: false, error: String((e && e.message) || e), text: '' }); });
    child.on('close', function () {
      clearTimeout(timer);
      finish({ ok: !tooBig, error: tooBig ? '文件列表太大，未能全部显示' : err.trim(), text: Buffer.concat(chunks).toString('utf8').replace(/\r/g, '') });
    });
  });
}

function parse7zList(text) {
  const blocks = text.split(/\n\s*\n/);
  const files = [], seen = new Set();
  for (const block of blocks) {
    const o = {};
    for (const line of block.split('\n')) {
      const m = line.match(/^([^=]+?)\s*=\s?(.*)$/);
      if (m) o[m[1].trim()] = m[2].trim();
    }
    if (!o.Path) continue;
    const name = o.Path; if (seen.has(name)) continue; seen.add(name);
    const isDir = o.Folder === '+' || !!(o.Attributes && /^D/i.test(o.Attributes)) || /[\\/]$/.test(name);
    const size = parseInt(o.Size, 10) || 0;
    const compRaw = parseInt(o['Packed Size'], 10);
    files.push({ name: name, size: size, comp: Number.isFinite(compRaw) ? compRaw : 0, dir: isDir, encrypted: o.Encrypted === '+' });
    if (files.length >= 3000) break;
  }
  return files;
}

function extract7zToFile(bin, filePath, outPath, maxBytes) {
  return new Promise(function (resolve) {
    let child;
    try { child = spawn(bin, ['e', '-so', '-bd', '--', filePath], { windowsHide: true }); }
    catch (e) { return resolve(false); }
    let done = false, total = 0, ok = true;
    const ws = fs.createWriteStream(outPath);
    const finish = function (v) { if (!done) { done = true; resolve(v); } };
    const timer = setTimeout(function () { ok = false; try { child.kill(); } catch (e) {} try { ws.destroy(); } catch (e) {} finish(false); }, 30000);
    child.stdout.on('data', function (d) {
      total += d.length;
      if (total > maxBytes) { ok = false; try { child.kill(); } catch (e) {} try { ws.destroy(); } catch (e) {} return; }
      try { ws.write(d); } catch (e) {}
    });
    child.stderr.on('data', function () {});
    child.on('error', function () { clearTimeout(timer); try { ws.destroy(); } catch (e) {} finish(false); });
    child.on('close', function (code) {
      clearTimeout(timer);
      if (!ok) return finish(false);
      ws.end(function () { finish(code === 0); });
    });
  });
}

function decodeTarName(buf) {
  let s = buf.toString('utf8');
  if (s.indexOf('\uFFFD') >= 0) { try { s = new TextDecoder('gbk').decode(buf); } catch (e) {} }
  return s;
}

function parseTarFile(filePath) {
  const st = fs.statSync(filePath);
  if (st.size > 512 * 1024 * 1024) return [];
  const buf = fs.readFileSync(filePath);
  const files = [];
  let off = 0, nextName = null, zeroRun = 0;
  while (off + 512 <= buf.length) {
    const hdr = buf.subarray(off, off + 512);
    let allZero = true;
    for (let i = 0; i < 512; i++) { if (hdr[i] !== 0) { allZero = false; break; } }
    if (allZero) { zeroRun++; if (zeroRun >= 2) break; off += 512; continue; }
    zeroRun = 0;
    const nameRaw = hdr.subarray(0, 100);
    let end = nameRaw.indexOf(0); if (end < 0) end = 100;
    let name = decodeTarName(nameRaw.subarray(0, end));
    const prefixRaw = hdr.subarray(345, 500);
    let pEnd = prefixRaw.indexOf(0); if (pEnd < 0) pEnd = 155;
    const prefix = decodeTarName(prefixRaw.subarray(0, pEnd));
    const size = parseInt(hdr.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8) || 0;
    const type = String.fromCharCode(hdr[156] || 48);
    const dataOff = off + 512;
    const dataEnd = Math.min(buf.length, dataOff + size);
    if (type === 'x' || type === 'g') {
      const data = buf.subarray(dataOff, dataEnd).toString('utf8');
      for (const line of data.split('\n')) {
        const m = line.match(/^\d+ ([^=]+)=(.*)$/);
        if (m && m[1] === 'path') nextName = m[2];
      }
    } else if (type === 'L') {
      nextName = buf.subarray(dataOff, dataEnd).toString('utf8').replace(/\0+$/, '');
    } else if (type === '0' || type === '\0' || type === '7' || type === '5') {
      let full = nextName || (prefix ? prefix + '/' : '') + name;
      nextName = null;
      if (full.startsWith('./')) full = full.slice(2);
      const isDir = type === '5' || full.endsWith('/');
      if (full) files.push({ name: full, size: isDir ? 0 : size, comp: 0, dir: isDir, encrypted: false });
      if (files.length >= 3000) break;
    } else { nextName = null; }
    off = dataOff + Math.ceil(size / 512) * 512;
  }
  return files;
}

async function listArchive7z(filePath) {
  const bin = sevenZipPath();
  if (!bin) return { ok: false, error: '缺少解压组件 7za' };
  const fmt = detectArchiveFormat(filePath);
  const res = await run7zList(bin, filePath);
  if (!res.ok && !res.text) return { ok: false, error: res.error || '读取压缩包失败' };
  let files = parse7zList(res.text);
  // .tar.gz / .tar.bz2 / .tar.xz / .tar.zst：7za 第一层只看到里面的 .tar，再解一层列出真实文件
  const isWrappedTar = files.length === 1 && !files[0].dir && /\.tar$/i.test(files[0].name) && /^(GZIP|BZIP2|XZ|ZSTD)$/.test(fmt);
  if (isWrappedTar) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'astroread-arc-'));
    const tmpTar = path.join(tmpDir, 'inner.tar');
    try {
      if (await extract7zToFile(bin, filePath, tmpTar, 512 * 1024 * 1024)) {
        const inner = parseTarFile(tmpTar);
        if (inner.length) {
          const label = ({ GZIP: 'TAR.GZ', BZIP2: 'TAR.BZ2', XZ: 'TAR.XZ', ZSTD: 'TAR.ZST' })[fmt] || 'TAR';
          return { ok: true, files: inner, format: label };
        }
      }
    } catch (e) {}
    finally { try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (e) {} }
  }
  if (!files.length) return { ok: false, error: res.error || '没有读取到文件列表（可能已加密或需要分卷）' };
  return { ok: true, files: files, format: fmt };
}

const ARCHIVE_CACHE_DIR = path.join(os.tmpdir(), 'astroread-archive-cache');
function cleanupArchiveCache() {
  try { fsp.rm(ARCHIVE_CACHE_DIR, { recursive: true, force: true }).catch(() => {}); } catch (e) {}
}

function extract7zEntryToFile(bin, archivePath, entryName, outPath, maxBytes) {
  return new Promise(function (resolve) {
    let child;
    try { child = spawn(bin, ['e', '-so', '-bd', '--', archivePath, entryName], { windowsHide: true }); }
    catch (e) { return resolve({ ok: false, error: '无法启动解压组件' }); }
    let done = false, total = 0, tooBig = false, err = '';
    const ws = fs.createWriteStream(outPath);
    const finish = function (v) { if (!done) { done = true; clearTimeout(timer); resolve(v); } };
    const timer = setTimeout(function () { try { child.kill(); } catch (e) {} try { ws.destroy(); } catch (e) {} finish({ ok: false, error: '解压超时' }); }, 60000);
    child.stdout.on('data', function (d) {
      total += d.length;
      if (total > maxBytes) { tooBig = true; try { child.kill(); } catch (e) {} try { ws.destroy(); } catch (e) {} return; }
      try { ws.write(d); } catch (e) {}
    });
    child.stderr.on('data', function (d) { err += d.toString(); if (err.length > 1000) err = err.slice(-1000); });
    child.on('error', function (e) { clearTimeout(timer); try { ws.destroy(); } catch (e2) {} finish({ ok: false, error: String((e && e.message) || e) }); });
    child.on('close', function (code) {
      if (tooBig) { clearTimeout(timer); try { ws.destroy(); } catch (e) {} return finish({ ok: false, error: '文件超过 300MB，无法直接预览' }); }
      if (code !== 0) { clearTimeout(timer); try { ws.destroy(); } catch (e) {} return finish({ ok: false, error: (err.trim() || '解压失败') }); }
      ws.end(function () { finish({ ok: true }); });
    });
  });
}

async function extractArchiveEntry(archivePath, entryName) {
  if (!entryName || typeof entryName !== 'string' || entryName.indexOf('\0') >= 0) return { ok: false, error: '文件名无效' };
  const bin = sevenZipPath();
  if (!bin) return { ok: false, error: '缺少解压组件 7za' };
  let archStat;
  try { archStat = await fsp.stat(archivePath); } catch (e) { return { ok: false, error: '找不到压缩包' }; }
  if (!archStat.isFile()) return { ok: false, error: '不是压缩包文件' };
  const base = path.basename(entryName.replace(/\\/g, '/')) || 'file';
  const safeBase = base.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 120) || 'file';
  const hash = crypto.createHash('sha1').update(archivePath + '|' + entryName + '|' + archStat.size + '|' + archStat.mtimeMs).digest('hex').slice(0, 20);
  const dir = path.join(ARCHIVE_CACHE_DIR, hash);
  const outPath = path.join(dir, safeBase);
  try {
    await fsp.mkdir(dir, { recursive: true });
    const existed = await fsp.stat(outPath).then(function (s) { return s.isFile() && s.size >= 0; }).catch(function () { return false; });
    if (existed) return { ok: true, path: outPath };
    const r = await extract7zEntryToFile(bin, archivePath, entryName, outPath, 300 * 1024 * 1024);
    if (!r.ok) { try { await fsp.rm(outPath, { force: true }); } catch (e) {} return { ok: false, error: r.error || '无法从压缩包中提取该文件' }; }
    return { ok: true, path: outPath };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
}

/* ------------------------------ 外部打开（资源管理器 / 命令行 / 二次启动） ------------------------------ */
function normalizeOpenPath(raw, cwd) {
  if (!raw || typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s || s.startsWith('-')) return null;
  if (/^file:\/\//i.test(s)) {
    try { s = fileURLToPath(s); } catch (e) { return null; }
  } else if (!path.isAbsolute(s) && cwd) {
    s = path.resolve(cwd, s);
  }
  try { return fs.existsSync(s) ? path.resolve(s) : null; } catch (e) { return null; }
}

function extractOpenPaths(argv, cwd) {
  const out = [];
  const appPath = app.isPackaged ? null : path.resolve(app.getAppPath());
  for (let i = 1; i < (argv || []).length; i++) {
    const raw = argv[i];
    if (!raw || raw.startsWith('-')) continue;
    let p = raw;
    if (/^file:\/\//i.test(p)) { try { p = fileURLToPath(p); } catch (e) { continue; } }
    else if (!path.isAbsolute(p)) p = path.resolve(cwd || process.cwd(), p);
    if (appPath && path.resolve(p) === appPath) continue;
    const norm = normalizeOpenPath(p, cwd);
    if (norm && out.indexOf(norm) < 0) out.push(norm);
  }
  return out;
}

function showMainWindow() {
  if (!win || win.isDestroyed()) return;
  if (!win.isVisible()) win.show();
  if (win.isMinimized()) win.restore();
  win.focus();
  updateTrayMenu();
}

/* ------------------------------ 系统托盘 ------------------------------ */
function trayIconCandidates() {
  const out = [];
  const packedDir = process.resourcesPath ? path.join(process.resourcesPath, 'bin') : '';
  const devDir = path.join(__dirname, '../../assets');
  function add(p) { if (p && out.indexOf(p) < 0) out.push(p); }
  if (packedDir) {
    add(path.join(packedDir, IS_WIN ? 'tray.ico' : 'tray-32.png'));
    add(path.join(packedDir, 'tray-32.png'));
    add(path.join(packedDir, 'tray.ico'));
  }
  if (IS_WIN) {
    add(path.join(devDir, 'icon.ico'));
    add(path.join(devDir, 'icon-32.png'));
  } else {
    add(path.join(devDir, 'icon-32.png'));
    add(path.join(devDir, 'icon.ico'));
  }
  return out;
}
function loadTrayImage() {
  const candidates = trayIconCandidates();
  for (const p of candidates) {
    try {
      if (!fs.existsSync(p)) continue;
      let img = nativeImage.createFromPath(p);
      if (img.isEmpty()) {
        try { img = nativeImage.createFromBuffer(fs.readFileSync(p)); } catch (e) {}
      }
      if (img && !img.isEmpty()) return { image: img, path: p };
    } catch (e) {}
  }
  return null;
}
function isWindowForeground() {
  if (!win || win.isDestroyed()) return false;
  try { return win.isVisible() && !win.isMinimized() && win.isFocused(); } catch (e) { return false; }
}
function showTrayNotice(title, body, onClick) {
  pendingTrayNoticeClick = onClick || null;
  if (tray && IS_WIN && typeof tray.displayBalloon === 'function') {
    try { tray.displayBalloon({ iconType: 'info', title: title, content: body }); return; } catch (e) {}
  }
  try {
    if (Notification && Notification.isSupported()) {
      const n = new Notification({ title: title, body: body });
      n.on('click', function () { if (onClick) onClick(); });
      n.show();
    }
  } catch (e) {}
}
function showFromTray() {
  if (!win || win.isDestroyed()) {
    if (app.isReady()) createWindow();
  } else {
    showMainWindow();
  }
  updateTrayMenu();
}
function hideToTray() {
  if (!win || win.isDestroyed()) return;
  try { win.hide(); } catch (e) {}
  updateTrayMenu();
  if (store && !store.trayHintShown) {
    store.trayHintShown = true;
    scheduleSave();
    showTrayNotice('星阅已最小化到系统托盘', '星阅仍在后台运行，点击托盘图标可重新打开，右键托盘图标可检查更新或退出。', showFromTray);
  }
}
function showUpdatePanelFromTray() {
  showFromTray();
  if (!win || win.isDestroyed()) return;
  if (rendererReady) { try { win.webContents.send('app:showUpdatePanel'); } catch (e) {} }
  else pendingOpenUpdatePanel = true;
}
function trayUpdateMenuLabel(st) {
  if (!st) return '检查更新';
  if (st.status === 'checking') return '正在检查更新…';
  if (st.status === 'installing') return '正在安装新版本…';
  if (st.hasUpdate && st.latestVersion) {
    const v = 'v' + st.latestVersion;
    if (st.status === 'downloading') {
      const p = st.progress && st.progress.total ? Math.round(st.progress.percent || 0) : 0;
      return '正在下载新版本 ' + v + (p ? '（' + p + '%）' : '') + '…';
    }
    if (st.status === 'paused') return '继续下载新版本 ' + v;
    if (st.status === 'downloaded') return '新版本 ' + v + ' 已下载，查看安装';
    if (st.status === 'error') return '新版本 ' + v + ' 下载失败，重试';
    return '查看新版本 ' + v;
  }
  return '检查更新';
}
function updateTrayMenu() {
  if (!tray) return;
  const visible = !!(win && !win.isDestroyed() && win.isVisible() && !win.isMinimized());
  const st = trayUpdateState;
  const pct = (st && st.status === 'downloading' && st.progress) ? Math.floor((st.progress.percent || 0) / 10) : -1;
  const key = [visible ? '1' : '0', st ? st.status : '', st && st.latestVersion || '', st && st.hasUpdate ? '1' : '0', pct].join('|');
  if (key === trayMenuKey) return;
  trayMenuKey = key;
  const updateLabel = trayUpdateMenuLabel(st);
  const busy = !!(st && (st.status === 'checking' || st.status === 'installing' || st.status === 'downloading'));
  const items = [
    { label: visible ? '隐藏到系统托盘' : '显示星阅', click: function () { if (visible) { if (win && !win.isDestroyed()) win.hide(); updateTrayMenu(); } else showFromTray(); } },
    { label: updateLabel, enabled: !busy, click: function () { onTrayUpdateClick(); } },
    { type: 'separator' },
    { label: '退出星阅', click: function () { quitFromTray(); } }
  ];
  try { tray.setContextMenu(Menu.buildFromTemplate(items)); } catch (e) {}
  let tip = '星阅 AstroRead v' + app.getVersion();
  if (st && st.hasUpdate && st.latestVersion) {
    if (st.status === 'downloading') tip += ' · 正在下载 v' + st.latestVersion + (st.progress && st.progress.total ? ' ' + Math.round(st.progress.percent || 0) + '%' : '');
    else if (st.status === 'downloaded') tip += ' · 新版本 v' + st.latestVersion + ' 已下载';
    else tip += ' · 发现新版本 v' + st.latestVersion;
  }
  try { tray.setToolTip(tip); } catch (e) {}
}
function onTrayUpdateClick() {
  if (!updater) return;
  const st = trayUpdateState;
  if (st && st.hasUpdate && st.latestVersion) { showUpdatePanelFromTray(); return; }
  runTrayCheckUpdate();
}
function runTrayCheckUpdate() {
  if (!updater || (trayUpdateState && (trayUpdateState.status === 'checking' || trayUpdateState.status === 'installing'))) return;
  showTrayNotice('正在检查更新', '星阅 AstroRead 正在后台检查新版本…', showUpdatePanelFromTray);
  Promise.resolve(updater.checkForUpdates(true)).then(function (st) {
    if (!st) return;
    if (st.status === 'up-to-date') {
      showTrayNotice('已是最新版本', '星阅 AstroRead v' + app.getVersion() + ' 已是最新版本。', showFromTray);
    } else if (st.status === 'error') {
      showTrayNotice('检查更新失败', st.error || '请稍后重试。', showUpdatePanelFromTray);
    } else if (st.hasUpdate && st.latestVersion) {
      if (isWindowForeground()) showUpdatePanelFromTray();
    }
  }).catch(function (e) { showTrayNotice('检查更新失败', String((e && e.message) || e), showUpdatePanelFromTray); });
}
function onUpdaterStateChange(st) {
  trayUpdateState = st;
  updateTrayMenu();
  if (!st || !st.hasUpdate || !st.latestVersion) return;
  const v = st.latestVersion;
  if (lastNotifiedUpdate !== v) {
    lastNotifiedUpdate = v;
    if (!isWindowForeground()) {
      showTrayNotice('发现新版本 v' + v, '星阅 AstroRead 新版本已发布，点击查看更新公告。', showUpdatePanelFromTray);
    }
  }
  if (st.status === 'downloaded' && lastNotifiedDownloaded !== v) {
    lastNotifiedDownloaded = v;
    if (!isWindowForeground()) {
      showTrayNotice('新版本 v' + v + ' 已下载', '安装包已校验通过，点击打开星阅完成更新。', showUpdatePanelFromTray);
    }
  }
}
function quitFromTray() {
  isQuitting = true;
  try { app.quit(); } catch (e) {}
  setTimeout(function () {
    if (win && !win.isDestroyed()) { isQuitting = false; showMainWindow(); }
  }, 700);
}
function scheduleTrayRetry() {
  if (IS_TEST || tray || trayRetryTimer || trayRetryCount >= 3) return;
  trayRetryCount++;
  const waitMs = trayRetryCount === 1 ? 1200 : (trayRetryCount === 2 ? 4000 : 10000);
  trayRetryTimer = setTimeout(function () {
    trayRetryTimer = null;
    createTray();
  }, waitMs);
}
function createTray() {
  if (IS_TEST || tray) return;
  try {
    const loaded = loadTrayImage();
    if (!loaded) {
      console.warn('[tray] 找不到可用的托盘图标，稍后重试');
      scheduleTrayRetry();
      return;
    }
    tray = new Tray(loaded.image);
    tray.on('click', function () {
      if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized() && win.isFocused()) { win.hide(); updateTrayMenu(); }
      else showFromTray();
    });
    tray.on('double-click', function () { showFromTray(); });
    tray.on('balloon-click', function () {
      const fn = pendingTrayNoticeClick; pendingTrayNoticeClick = null;
      if (typeof fn === 'function') fn();
    });
    trayMenuKey = '';
    updateTrayMenu();
    console.log('[tray] 已创建系统托盘图标:', loaded.path);
  } catch (e) {
    console.warn('[tray] 创建系统托盘失败:', (e && e.message) || e);
    try { if (tray && !tray.isDestroyed()) tray.destroy(); } catch (e2) {}
    tray = null;
    scheduleTrayRetry();
  }
}

function deliverOpenPaths(paths) {
  const list = (paths || []).filter(Boolean);
  if (!list.length) return;
  if (win && !win.isDestroyed() && rendererReady) {
    win.webContents.send('app:openPaths', list);
  } else {
    for (const p of list) if (pendingOpenPaths.indexOf(p) < 0) pendingOpenPaths.push(p);
  }
  showMainWindow();
}

/* ------------------------------ 窗口 ------------------------------ */
function createWindow() {
  rendererReady = false;
  let bounds = { width: 1480, height: 940 };
  if (store.windowBounds && store.windowBounds.width >= 1000 && store.windowBounds.height >= 600) {
    bounds = Object.assign({}, store.windowBounds);
    try {
      const wa = screen.getDisplayMatching(bounds).workArea;
      if (bounds.x > wa.x + wa.width - 200 || bounds.y > wa.y + wa.height - 150 || bounds.x + bounds.width < wa.x + 200) {
        delete bounds.x; delete bounds.y;
      }
    } catch (e) {}
  }
  const startInfo = currentMaterialInfo();
  const startMica = startInfo.active;
  win = new BrowserWindow({
    width: bounds.width,
    height: bounds.height,
    x: bounds.x,
    y: bounds.y,
    minWidth: 1120,
    minHeight: 700,
    frame: false,
    show: false,
    backgroundColor: startMica ? '#00000000' : solidWindowBackground(),
    ...(IS_WIN ? { backgroundMaterial: startMica ? 'mica' : 'none' } : {}),
    title: '星阅 AstroRead',
    icon: path.join(__dirname, IS_WIN ? '../../assets/icon.ico' : '../../assets/icon-256.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
      sandbox: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  Menu.setApplicationMenu(null);
  windowMaterialApplied = startMica;

  const q = IS_TEST ? ('?test=1' + (process.env.OMNI_TEST_DIR ? '&dir=' + encodeURIComponent(process.env.OMNI_TEST_DIR) : '')) : '';
  bootMark('window-created');
  win.loadFile(path.join(__dirname, '../renderer/index.html'), { search: q });
  win.webContents.once('did-finish-load', () => {
    bootMark('did-finish-load');
    if (!startupCheckScheduled && updater && !IS_TEST) {
      startupCheckScheduled = true;
      updater.scheduleStartupCheck(1800);
    }
  });

  win.once('ready-to-show', () => {
    bootMark('ready-to-show');
    win.show();
    // 托盘图标稍后创建，不挡窗口首帧显示
    if (!IS_TEST && !tray) setTimeout(createTray, 120);
  });
  win.on('maximize', () => { if (win && win.webContents) win.webContents.send('win:maximized', true); });
  win.on('unmaximize', () => { if (win && win.webContents) win.webContents.send('win:maximized', false); });

  let bTimer = null;
  const saveBounds = () => {
    clearTimeout(bTimer);
    bTimer = setTimeout(() => {
      try {
        if (!win || win.isDestroyed() || win.isMinimized()) return;
        store.windowBounds = win.isMaximized() ? (store.windowBounds || null) : win.getNormalBounds();
        if (win.isMaximized()) { const b = win.getNormalBounds(); store.windowBounds = b; }
        scheduleSave();
      } catch (e) {}
    }, 400);
  };
  win.on('resize', saveBounds);
  win.on('move', saveBounds);
  win.on('close', (e) => {
    try {
      const b = win.isMaximized() ? win.getNormalBounds() : win.getBounds();
      store.windowBounds = b;
      saveStoreNow();
    } catch (err) {}
    if (!IS_TEST && !isQuitting && (!store || store.closeToTray !== false)) {
      e.preventDefault();
      hideToTray();
    }
  });
  win.on('closed', () => { win = null; rendererReady = false; });
  win.on('show', () => { updateTrayMenu(); refreshMaterialFromSystem(true); });
  win.on('focus', () => {
    if (!IS_WIN || !store || store.windowMaterial !== 'mica') return;
    const now = Date.now();
    if (now - lastMaterialCheck < 1200) return;
    lastMaterialCheck = now;
    refreshMaterialFromSystem(true);
  });
  win.on('hide', updateTrayMenu);
  win.on('minimize', () => {
    updateTrayMenu();
    if (IS_TEST || isQuitting || !store || store.minimizeToTray === false) return;
    setTimeout(function () {
      if (!win || win.isDestroyed() || isQuitting) return;
      if (!win.isMinimized()) return;
      hideToTray();
    }, 60);
  });
  win.on('restore', () => { updateTrayMenu(); refreshMaterialFromSystem(false); });

  if (IS_TEST || STARTUP_PROBE) {
    win.webContents.on('console-message', (...args) => {
      let level, message, line, sourceId;
      if (args.length === 1 && args[0] && typeof args[0] === 'object' && 'message' in args[0]) {
        level = args[0].level; message = args[0].message; line = args[0].lineNumber; sourceId = args[0].sourceId;
      } else { level = args[1]; message = args[2]; line = args[3]; sourceId = args[4]; }
      console.log('[renderer]', level, message, (sourceId || '') + ':' + (line || ''));
    });
    win.webContents.on('render-process-gone', (e, d) => console.log('[renderer-gone]', JSON.stringify(d)));
  }
}

/* ------------------------------ 启动加速辅助 ------------------------------ */
function getStaticPaths() {
  if (staticPathsCache) return staticPathsCache;
  const out = { platform: process.platform, sep: path.sep, home: app.getPath('home'), appVersion: app.getVersion(), userData: app.getPath('userData') };
  for (const k of ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos']) {
    try { out[k] = app.getPath(k); } catch (e) { out[k] = null; }
  }
  staticPathsCache = out;
  return out;
}
function probeDrivesAsync() {
  if (drivesProbePromise) return drivesProbePromise;
  if (!IS_WIN) {
    drivesProbePromise = Promise.resolve([{ path: '/', name: '根目录 /' }]);
    return drivesProbePromise;
  }
  const letters = [];
  for (let c = 67; c <= 90; c++) letters.push(String.fromCharCode(c));
  drivesProbePromise = Promise.all(letters.map((L) => new Promise((resolve) => {
    const p = L + ':\\';
    let settled = false;
    let timer = null;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve(ok ? { path: p, name: (L === 'C' ? '系统盘 (C:)' : '磁盘 (' + L + ':)') } : null);
    };
    timer = setTimeout(() => finish(false), 200);
    try { fsp.access(p).then(() => finish(true), () => finish(false)); }
    catch (e) { finish(false); }
  }))).then((list) => {
    const drives = list.filter(Boolean);
    if (!drives.length) drives.push({ path: '/', name: '根目录 /' });
    return drives;
  }).catch(() => [{ path: '/', name: '根目录 /' }]);
  return drivesProbePromise;
}
function warmStartupDir(dirPath) {
  if (!dirPath) return;
  let key;
  try { key = path.resolve(dirPath); } catch (e) { return; }
  if (warmedDirListings.has(key)) return;
  bootMark('warm-start');
  const promise = listDir(key).then((res) => { bootMark('warm-done'); return res; }).catch(() => { warmedDirListings.delete(key); return null; });
  warmedDirListings.set(key, { at: Date.now(), promise: promise });
}

/* ------------------------------ IPC ------------------------------ */
function registerIpc() {
  ipcMain.on('win:minimize', () => { if (win) win.minimize(); });
  ipcMain.on('win:toggleMaximize', () => { if (!win) return; if (win.isMaximized()) win.unmaximize(); else win.maximize(); });
  ipcMain.on('win:close', () => { if (win) win.close(); });

  ipcMain.handle('app:peekOpenPaths', () => pendingOpenPaths.slice());
  ipcMain.handle('app:rendererReady', () => {
    bootMark('renderer-ready-ipc');
    rendererReady = true;
    const out = pendingOpenPaths.slice();
    pendingOpenPaths = [];
    if (pendingOpenUpdatePanel && win && !win.isDestroyed()) {
      pendingOpenUpdatePanel = false;
      win.webContents.send('app:showUpdatePanel');
    }
    return out;
  });
  ipcMain.handle('app:paths', async () => {
    const out = Object.assign({}, getStaticPaths());
    out.drives = await probeDrivesAsync();
    return out;
  });
  // 预加载阶段同步取一份启动快照：存档、基础路径、材质/自启动信息，让渲染进程无需等待多次 IPC 就能画出首屏
  ipcMain.on('app:boot', (e) => {
    try {
      e.returnValue = {
        store: store || null,
        paths: Object.assign({}, getStaticPaths()),
        materialInfo: currentMaterialInfo(),
        launchInfo: currentLaunchInfo(),
        pendingOpenPaths: pendingOpenPaths.slice()
      };
    } catch (err) { e.returnValue = null; }
  });

  ipcMain.handle('fs:listDir', async (e, p) => {
    let key = null;
    try { key = path.resolve(p); } catch (err) {}
    const warmed = key ? warmedDirListings.get(key) : null;
    if (warmed) {
      bootMark('listDir-hit-warm');
      warmedDirListings.delete(key);
      if (Date.now() - warmed.at < 15000) {
        try { const res = await warmed.promise; if (res) { bootMark('listDir-return-warm'); return res; } } catch (err) {}
      }
    }
    bootMark('listDir-scan');
    const out = await listDir(p);
    bootMark('listDir-scan-done');
    return out;
  });
  ipcMain.handle('fs:listFiles', async (e, paths) => {
    const out = [];
    for (const p of (paths || [])) {
      try { const e2 = await statFile(p); out.push(e2); } catch (err) {}
    }
    return out;
  });
  ipcMain.handle('fs:stat', async (e, p) => statFile(p));
  ipcMain.handle('fs:readBuffer', async (e, p, opts) => readBuffer(p, opts));
  ipcMain.handle('fs:readText', async (e, p, opts) => readText(p, opts));
  ipcMain.handle('fs:writeText', async (e, p, text, opts) => writeTextFile(p, text, opts));
  ipcMain.handle('fs:writeBuffer', async (e, p, data) => writeBinaryFile(p, data));
  ipcMain.handle('fs:writeNewBuffer', async (e, p, data) => writeNewBinaryFile(p, data));
  ipcMain.handle('fs:extractDoc', async (e, p) => extractDoc(p));
  ipcMain.handle('fs:uniqueSibling', async (e, p, ext, suffix) => uniqueSiblingPath(p, ext, suffix));
  ipcMain.handle('fs:rename', async (e, p, newName) => FileOps.renameEntry(p, newName));
  ipcMain.handle('fs:move', async (e, p, destDir) => FileOps.moveEntry(p, destDir));
  ipcMain.handle('fs:trash', async (e, p) => FileOps.trashEntry(p, shell));
  ipcMain.handle('fs:delete', async (e, p) => FileOps.deleteEntry(p));
  ipcMain.handle('archive:list', async (e, p) => listArchive7z(p));
  ipcMain.handle('archive:extract', async (e, archivePath, entryName) => extractArchiveEntry(archivePath, entryName));
  ipcMain.handle('fs:resolveUrl', async (e, base, rel) => resolveUrl(base, rel));
  ipcMain.handle('fs:openPath', async (e, p) => { try { const err = await shell.openPath(p); return err || ''; } catch (err) { return String(err); } });
  ipcMain.handle('fs:showInFolder', async (e, p) => { try { shell.showItemInFolder(p); return true; } catch (err) { return false; } });
  ipcMain.handle('fs:openExternal', async (e, u) => {
    try { if (/^(https?:|mailto:)/i.test(u)) await shell.openExternal(u); return true; } catch (err) { return false; }
  });

  ipcMain.handle('dialog:openFiles', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: '选择要阅读的文件', properties: ['openFile', 'multiSelections'],
      filters: [{ name: '所有文件', extensions: ['*'] }]
    });
    return r.canceled ? [] : r.filePaths;
  });
  ipcMain.handle('dialog:openFolder', async () => {
    const r = await dialog.showOpenDialog(win, { title: '选择文件夹', properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('dialog:pickMoveFolder', async (e, p) => {
    try {
      let base = '';
      let defaultPath;
      if (typeof p === 'string' && p) {
        const abs = path.resolve(p);
        base = path.basename(abs);
        defaultPath = path.dirname(abs);
      }
      const opts = {
        title: base ? '移动「' + base + '」到…' : '选择目标文件夹',
        buttonLabel: '移动到此处',
        properties: ['openDirectory', 'createDirectory']
      };
      if (defaultPath) opts.defaultPath = defaultPath;
      const r = (win && !win.isDestroyed()) ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
      return r.canceled ? null : ((r.filePaths && r.filePaths[0]) || null);
    } catch (err) { return null; }
  });

  ipcMain.handle('store:get', () => store);
  ipcMain.handle('store:set', (e, patch) => {
    if (patch && typeof patch === 'object') {
      let needMaterial = false, needTheme = false, needLaunch = false;
      const next = Object.assign({}, patch);
      if ('windowMaterial' in next && next.windowMaterial !== 'mica' && next.windowMaterial !== 'solid') next.windowMaterial = store.windowMaterial;
      if ('launchAtLogin' in next) next.launchAtLogin = next.launchAtLogin !== false;
      for (const k of Object.keys(DEFAULT_STORE)) {
        if (k in next) {
          if (store[k] !== next[k]) {
            if (k === 'windowMaterial') needMaterial = true;
            if (k === 'theme') { needTheme = true; needMaterial = true; }
            if (k === 'launchAtLogin') needLaunch = true;
          }
          store[k] = next[k];
        }
      }
      scheduleSave();
      if (needTheme) applyNativeThemeSource();
      if (needMaterial) applyWindowMaterial();
      if (needLaunch) applyLaunchAtLogin();
    }
    return true;
  });
  ipcMain.handle('app:materialInfo', () => {
    const info = currentMaterialInfo();
    applyWindowMaterial(info);
    return info;
  });
  ipcMain.handle('app:launchInfo', () => currentLaunchInfo());
  ipcMain.handle('app:setLaunchAtLogin', (e, enabled) => {
    store.launchAtLogin = !!enabled;
    scheduleSave();
    applyLaunchAtLogin();
    return currentLaunchInfo();
  });

  updater = createUpdater({
    app: app, ipcMain: ipcMain, getWindow: () => win, getStore: () => store,
    scheduleSave: scheduleSave, shell: shell, logger: console.log,
    netFetch: (net && typeof net.fetch === 'function') ? function (url, init) { return net.fetch(url, init); } : null,
    onStateChange: onUpdaterStateChange
  });
  try { trayUpdateState = updater.getState(); } catch (e) {}
  updateTrayMenu();

  if (IS_TEST) {
    ipcMain.handle('test:shot', async (e, name) => {
      try {
        const img = await win.webContents.capturePage();
        fs.mkdirSync(SHOT_DIR, { recursive: true });
        const fp = path.join(SHOT_DIR, name + '.png');
        fs.writeFileSync(fp, img.toPNG());
        return fp;
      } catch (err) { return String(err); }
    });
    ipcMain.on('test:log', (e, ...a) => console.log('[test]', ...a));
    ipcMain.on('test:done', () => { setTimeout(() => { app.quit(); }, 400); });
    ipcMain.handle('test:size', () => win.getContentSize());
    ipcMain.on('test:resize', (e, w, h) => { try { win.setContentSize(w, h); } catch (err) {} });
  }
}

/* ------------------------------ 启动 ------------------------------ */
if (!IS_TEST) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) { app.quit(); } else {
    app.on('second-instance', (event, argv, workingDirectory) => {
      showMainWindow();
      const paths = extractOpenPaths(argv, workingDirectory);
      if (paths.length) deliverOpenPaths(paths);
    });
  }
  app.on('open-file', (event, filePath) => {
    event.preventDefault();
    deliverOpenPaths([filePath]);
  });
}
if (IS_WIN) { try { app.setAppUserModelId('com.astroread.app'); } catch (e) {} }

app.whenReady().then(() => {
  bootMark('whenReady');
  cleanupArchiveCache();
  loadStore();
  bootMark('store-loaded');
  applyNativeThemeSource();
  applyLaunchAtLogin(true);
  bootMark('launch-info-checked');
  registerIpc();
  bootMark('ipc-registered');
  if (!IS_TEST) {
    const launchPaths = extractOpenPaths(process.argv, process.cwd());
    if (launchPaths.length) deliverOpenPaths(launchPaths);
  }
  // 启动时先异步探测一次 Windows 透明效果，结果将在窗口创建前尽量就绪
  probeTransparencyAsync(false);
  // 预热上次打开的文件夹，与窗口/渲染进程启动并行，缩短首屏文件列表出现时间。
  // 磁盘盘符探测改到渲染进程首屏后再按需触发（app:paths），避免启动时和目录扫描争抢 libuv 线程池。
  if (!IS_TEST && !pendingOpenPaths.length && store && store.lastFolder) warmStartupDir(store.lastFolder);
  createWindow();
  updateTrayMenu();
  try { nativeTheme.on('updated', () => { if (store && store.theme === 'system') applyWindowMaterial(); }); } catch (e) {}
  app.on('activate', () => {
    if (!tray) createTray();
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showMainWindow();
  });
});

app.on('window-all-closed', () => {
  if (isQuitting || !tray || !store || store.closeToTray === false) app.quit();
});
app.on('before-quit', () => { isQuitting = true; clearTimeout(saveTimer); clearTimeout(trayRetryTimer); trayRetryTimer = null; saveStoreNow(); });
app.on('will-quit', () => {
  clearTimeout(trayRetryTimer); trayRetryTimer = null;
  try { if (tray) tray.destroy(); } catch (e) {}
  tray = null;
});