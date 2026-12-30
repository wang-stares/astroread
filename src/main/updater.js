/* 星阅 AstroRead — 版本更新模块（检查、镜像加速下载、校验、自动安装） */
'use strict';
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');

const REPO = 'wang-stares/astroread';
const API_LATEST = 'https://api.github.com/repos/' + REPO + '/releases/latest';
const API_RELEASES = 'https://api.github.com/repos/' + REPO + '/releases?per_page=30';
const MANIFEST_URL = 'https://raw.githubusercontent.com/' + REPO + '/main/update/AstroRead-update.json';
const RELEASES_URL = 'https://github.com/' + REPO + '/releases';
const ASSET_PREFIX = 'https://github.com/' + REPO + '/releases/download/';
const DEFAULT_MIRRORS = [
  'https://ghfast.top/',
  'https://gh-proxy.com/',
  'https://ghproxy.net/',
  'https://github.moeyy.xyz/',
  'https://ghproxy.cc/'
];
const DEFAULT_SETTINGS = { autoCheck: true, autoDownload: true, autoInstall: true };

function parseVersion(v) {
  const m = String(v || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
}
function isNewerVersion(remote, current) {
  const a = parseVersion(remote), b = parseVersion(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}
function normalizeSettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const out = Object.assign({}, DEFAULT_SETTINGS);
  for (const k of Object.keys(out)) if (typeof r[k] === 'boolean') out[k] = r[k];
  return out;
}
function hostOf(url) {
  try { return new URL(url).host; } catch (e) { return url; }
}
function extractChecksum(body, assetName) {
  if (!body) return null;
  const lines = String(body).split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].indexOf('SHA-256') < 0) continue;
    if (assetName && lines[i].indexOf(assetName) < 0) continue;
    for (let j = i + 1; j < Math.min(i + 8, lines.length); j++) {
      const m = lines[j].match(/\b[a-fA-F0-9]{64}\b/);
      if (m) return m[0].toLowerCase();
    }
  }
  return null;
}
function psQuote(s) { return String(s).replace(/'/g, "''"); }
function delay(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

function createUpdater(opts) {
  const app = opts.app;
  const ipcMain = opts.ipcMain;
  const getWindow = opts.getWindow;
  const getStore = opts.getStore;
  const scheduleSave = opts.scheduleSave || function () {};
  const shell = opts.shell;
  const log = function () {
    try { (opts.logger || console.log).apply(null, ['[updater]'].concat(Array.prototype.slice.call(arguments))); } catch (e) {}
  };

  const state = {
    status: 'idle', // idle | checking | up-to-date | available | downloading | downloaded | installing | error
    hasUpdate: false,
    latestVersion: null,
    title: null,
    notes: '',
    publishedAt: null,
    releaseUrl: RELEASES_URL,
    asset: null,
    progress: null,
    error: null,
    lastCheckedAt: null,
    downloadedFile: null,
    autoInstallPending: false
  };
  let checkPromise = null;
  let downloadPromise = null;
  let installTimer = null;
  let preferredPrefix = null;
  let installedCache = null;
  let broadcastTimer = null;

  function mirrors() {
    if (Object.prototype.hasOwnProperty.call(process.env, 'ASTRO_UPDATE_MIRROR_PREFIXES')) {
      return String(process.env.ASTRO_UPDATE_MIRROR_PREFIXES || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    }
    return DEFAULT_MIRRORS.slice();
  }

  function getSettings() {
    const s = getStore();
    return normalizeSettings(s && s.update);
  }
  function setSettings(patch) {
    const s = getStore();
    if (!s) return getSettings();
    s.update = normalizeSettings(Object.assign({}, normalizeSettings(s.update), patch || {}));
    scheduleSave();
    return s.update;
  }

  function canAutoInstall() {
    if (process.platform !== 'win32' || !app.isPackaged) return false;
    if (installedCache !== null) return installedCache;
    try {
      execFileSync('reg', ['query', 'HKCU\\Software\\AstroRead'], { stdio: 'ignore', windowsHide: true, timeout: 3000 });
      installedCache = true;
    } catch (e) { installedCache = false; }
    return installedCache;
  }

  function updatesDir() { return path.join(app.getPath('userData'), 'updates'); }

  function buildState() {
    return {
      status: state.status,
      currentVersion: app.getVersion(),
      canInstall: canAutoInstall(),
      platform: process.platform,
      hasUpdate: state.hasUpdate,
      latestVersion: state.latestVersion,
      title: state.title,
      notes: state.notes,
      publishedAt: state.publishedAt,
      releaseUrl: state.releaseUrl,
      asset: state.asset ? { name: state.asset.name, size: state.asset.size, sha256: state.asset.sha256 } : null,
      progress: state.progress ? Object.assign({}, state.progress) : null,
      error: state.error,
      lastCheckedAt: state.lastCheckedAt,
      autoInstallPending: state.autoInstallPending,
      settings: getSettings()
    };
  }

  function broadcast() {
    const w = getWindow();
    if (!w || w.isDestroyed()) return;
    try { w.webContents.send('update:state', buildState()); } catch (e) {}
  }
  function broadcastThrottled() {
    if (broadcastTimer) return;
    broadcastTimer = setTimeout(function () { broadcastTimer = null; broadcast(); }, 220);
  }

  /* ---------------------------- 网络与解析 ---------------------------- */
  async function fetchJson(url, timeoutMs, headers) {
    const h = Object.assign({ 'User-Agent': 'AstroRead/' + app.getVersion(), 'Accept': 'application/json' }, headers || {});
    const res = await fetch(url, { headers: h, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs || 9000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    try { return JSON.parse(text); } catch (e) { throw new Error('返回内容不是有效的 JSON'); }
  }

  function allowedAssetUrl(u, tag, name) {
    if (typeof u !== 'string') return false;
    if (u.indexOf(ASSET_PREFIX) === 0) return true;
    if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(u)) return true; // 仅用于本地测试/自建源
    return false;
  }

  function infoFromApi(j) {
    if (!j || j.draft || !j.tag_name) throw new Error('Release 数据无效');
    const ver = String(j.tag_name).replace(/^v/i, '');
    if (!/^\d+\.\d+\.\d+/.test(ver)) throw new Error('版本号无效');
    const assets = j.assets || [];
    const asset = assets.find(function (a) { return /^AstroRead-.*-Windows-x64-Setup\.exe$/i.test(a.name || ''); });
    if (!asset || !asset.browser_download_url) throw new Error('未找到 Windows 安装包');
    let sha = String(asset.digest || '').replace(/^sha256:/i, '').toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(sha)) sha = extractChecksum(j.body, asset.name);
    return {
      version: ver,
      tag: j.tag_name,
      title: j.name || ('星阅 AstroRead v' + ver),
      publishedAt: j.published_at || null,
      releaseUrl: j.html_url || (RELEASES_URL + '/tag/' + j.tag_name),
      notes: j.body || '',
      asset: { name: asset.name, url: asset.browser_download_url, size: Number(asset.size) || 0, sha256: sha || null }
    };
  }

  function infoFromManifest(j, baseUrl) {
    if (!j || typeof j !== 'object' || !j.version) throw new Error('更新清单无效');
    const ver = String(j.version).replace(/^v/i, '');
    if (!/^\d+\.\d+\.\d+/.test(ver)) throw new Error('版本号无效');
    const a = j.asset || {};
    if (!a.name || !a.url) throw new Error('清单缺少安装包信息');
    const tag = j.tag || ('v' + ver);
    if (!allowedAssetUrl(a.url, tag, a.name)) throw new Error('安装包地址不被信任');
    let sha = String(a.sha256 || '').toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(sha)) throw new Error('清单缺少 SHA-256 校验值');
    return {
      version: ver,
      tag: tag,
      title: j.title || ('星阅 AstroRead v' + ver),
      publishedAt: j.publishedAt || null,
      releaseUrl: /^https:\/\/github\.com\/wang-stares\/astroread\//i.test(j.releaseUrl || '') ? j.releaseUrl : (RELEASES_URL + '/tag/' + tag),
      notes: j.notes || '',
      asset: { name: a.name, url: a.url, size: Number(a.size) || 0, sha256: sha }
    };
  }

  async function fetchLatestFromReleaseList() {
    const list = await fetchJson(process.env.ASTRO_UPDATE_API_LIST || API_RELEASES, 9000, { 'Accept': 'application/vnd.github+json' });
    if (!Array.isArray(list)) throw new Error('Release 列表无效');
    const items = [];
    for (const r of list) {
      try { items.push(infoFromApi(r)); } catch (e) {}
    }
    if (!items.length) throw new Error('没有可用的发布版本');
    items.sort(function (a, b) {
      const av = parseVersion(a.version), bv = parseVersion(b.version);
      for (let i = 0; i < 3; i++) {
        if (av[i] !== bv[i]) return bv[i] - av[i];
      }
      return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
    });
    return items[0];
  }

  async function fetchLatestInfo() {
    const forcedManifest = process.env.ASTRO_UPDATE_MANIFEST;
    const tasks = [];
    if (forcedManifest) {
      tasks.push(fetchJson(forcedManifest, 8000).then(function (j) { return { info: infoFromManifest(j, forcedManifest), prefix: null }; }));
    } else if (!process.env.ASTRO_UPDATE_ONLY_MANIFEST) {
      tasks.push(fetchJson(process.env.ASTRO_UPDATE_API || API_LATEST, 9000, { 'Accept': 'application/vnd.github+json' })
        .then(function (j) { return { info: infoFromApi(j), prefix: null }; }));
      tasks.push(fetchLatestFromReleaseList().then(function (info) { return { info: info, prefix: null }; }));
    }
    if (!forcedManifest) {
      const mUrls = [MANIFEST_URL];
      for (const p of mirrors()) mUrls.push(p + MANIFEST_URL);
      for (const mu of mUrls) {
        const prefix = mu === MANIFEST_URL ? null : mu.slice(0, mu.length - MANIFEST_URL.length);
        tasks.push(fetchJson(mu, 6500).then(function (j) { return { info: infoFromManifest(j, mu), prefix: prefix }; }));
      }
    }
    if (!tasks.length) throw new Error('没有可用的更新源');
    try {
      const winner = await Promise.any(tasks);
      if (winner.prefix) preferredPrefix = winner.prefix;
      return winner.info;
    } catch (e) {
      const list = (e && e.errors) || [];
      const msg = list.map(function (x) { return x && x.message ? x.message : String(x); }).filter(Boolean).slice(0, 2).join('；');
      throw new Error('无法连接更新服务' + (msg ? '（' + msg + '）' : ''));
    }
  }

  /* ---------------------------- 下载 ---------------------------- */
  function candidateSources(assetUrl) {
    const list = [];
    const seen = new Set();
    function add(prefix, mirror) {
      const url = (prefix || '') + assetUrl;
      if (seen.has(url)) return;
      seen.add(url);
      list.push({
        url: url,
        prefix: prefix || '',
        mirror: !!mirror,
        label: mirror ? ('镜像源 · ' + hostOf(prefix)) : '官方源'
      });
    }
    if (preferredPrefix) add(preferredPrefix, true);
    for (const p of mirrors()) add(p, true);
    add('', false);
    return list;
  }

  async function probeSource(c, timeoutMs) {
    const ctl = new AbortController();
    const timer = setTimeout(function () { ctl.abort(); }, timeoutMs || 3800);
    const t0 = Date.now();
    try {
      const res = await fetch(c.url, {
        headers: { 'User-Agent': 'AstroRead/' + app.getVersion(), 'Range': 'bytes=0-65535', 'Accept': '*/*' },
        redirect: 'follow', signal: ctl.signal
      });
      if (res.status !== 200 && res.status !== 206) throw new Error('HTTP ' + res.status);
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (ct.indexOf('text/html') >= 0) throw new Error('返回了网页');
      const reader = res.body && res.body.getReader ? res.body.getReader() : null;
      if (!reader) throw new Error('无法读取响应');
      let got = 0, firstByte = -1;
      while (got < 65536) {
        const step = await reader.read();
        if (step.done) break;
        const v = step.value;
        if (firstByte < 0 && v && v.length) firstByte = v[0];
        got += v ? v.length : 0;
      }
      try { await reader.cancel(); } catch (e) {}
      if (got <= 0) throw new Error('空响应');
      if (firstByte === 0x3c) throw new Error('返回了 HTML');
      const ms = Math.max(40, Date.now() - t0);
      return { ok: true, speed: got / ms, ms: ms };
    } catch (e) {
      return { ok: false, error: String((e && e.message) || e) };
    } finally { clearTimeout(timer); }
  }

  async function rankSources(assetUrl) {
    const cands = candidateSources(assetUrl);
    const results = await Promise.all(cands.map(function (c) { return probeSource(c).then(function (p) { return { c: c, p: p }; }); }));
    const ok = results.filter(function (x) { return x.p.ok; }).sort(function (a, b) { return b.p.speed - a.p.speed; }).map(function (x) { return Object.assign({}, x.c, { probed: true }); });
    const rest = results.filter(function (x) { return !x.p.ok; }).map(function (x) { return x.c; });
    return ok.concat(rest);
  }

  async function hashFile(file) {
    return new Promise(function (resolve, reject) {
      const h = crypto.createHash('sha256');
      const rs = fs.createReadStream(file);
      rs.on('data', function (d) { h.update(d); });
      rs.on('error', reject);
      rs.on('end', function () { resolve(h.digest('hex')); });
    });
  }

  async function verifyExistingInstaller(info) {
    if (!info || !info.asset || !info.asset.sha256) return null;
    const file = path.join(updatesDir(), info.asset.name);
    try {
      const st = await fsp.stat(file);
      if (!st.isFile()) return null;
      if (info.asset.size && st.size !== info.asset.size) return null;
      const sha = await hashFile(file);
      if (sha !== info.asset.sha256) return null;
      return file;
    } catch (e) { return null; }
  }

  async function downloadFrom(source, asset, onProgress) {
    const dir = updatesDir();
    await fsp.mkdir(dir, { recursive: true });
    const file = path.join(dir, asset.name);
    const part = file + '.part';
    try { await fsp.rm(part, { force: true }); } catch (e) {}
    const ctl = new AbortController();
    let stall = setTimeout(function () { ctl.abort(); }, 15000);
    let fh = null;
    try {
      const res = await fetch(source.url, {
        headers: { 'User-Agent': 'AstroRead/' + app.getVersion(), 'Accept': '*/*' },
        redirect: 'follow', signal: ctl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (ct.indexOf('text/html') >= 0) throw new Error('下载源返回了网页');
      const total = Number(res.headers.get('content-length')) || asset.size || 0;
      const hash = crypto.createHash('sha256');
      let received = 0;
      let lastTick = Date.now(), lastBytes = 0, speed = 0, lastEmit = 0;
      fh = await fsp.open(part, 'w');
      const reader = res.body.getReader();
      onProgress({ done: 0, total: total, percent: 0, speed: 0, source: source.label });
      while (true) {
        const step = await reader.read();
        if (step.done) break;
        clearTimeout(stall);
        stall = setTimeout(function () { ctl.abort(); }, 20000);
        if (!step.value || !step.value.length) continue;
        const buf = Buffer.from(step.value);
        let off = 0;
        while (off < buf.length) {
          const w = await fh.write(buf, off, buf.length - off);
          off += w.bytesWritten;
        }
        hash.update(buf);
        received += buf.length;
        const now = Date.now();
        if (now - lastEmit >= 220) {
          speed = (received - lastBytes) * 1000 / Math.max(1, now - lastTick);
          lastTick = now; lastBytes = received; lastEmit = now;
          onProgress({ done: received, total: total || asset.size || 0, percent: total ? Math.min(99.9, received / total * 100) : 0, speed: speed, source: source.label });
        }
      }
      clearTimeout(stall);
      await fh.close(); fh = null;
      const sha = hash.digest('hex');
      if (asset.size && received !== asset.size) throw new Error('文件大小不符（' + received + ' / ' + asset.size + '）');
      if (asset.sha256 && sha !== asset.sha256) throw new Error('SHA-256 校验失败');
      await fsp.rm(file, { force: true });
      await fsp.rename(part, file);
      onProgress({ done: received, total: received, percent: 100, speed: speed, source: source.label });
      return { file: file, size: received, sha256: sha };
    } catch (e) {
      clearTimeout(stall);
      try { if (fh) await fh.close(); } catch (e2) {}
      try { await fsp.rm(part, { force: true }); } catch (e3) {}
      throw e;
    }
  }

  function scheduleAutoInstall() {
    if (state.status !== 'downloaded' || !state.downloadedFile) return;
    const s = getSettings();
    if (!s.autoInstall || !canAutoInstall()) { state.autoInstallPending = false; broadcast(); return; }
    if (installTimer) return;
    state.autoInstallPending = true;
    broadcast();
    installTimer = setTimeout(function () {
      installTimer = null;
      if (!state.autoInstallPending) return;
      if (!getSettings().autoInstall) { state.autoInstallPending = false; broadcast(); return; }
      performInstall();
    }, 1800);
  }

  function startDownload() {
    if (downloadPromise) return downloadPromise;
    if (!state.hasUpdate || !state.asset) return Promise.resolve(buildState());
    if (state.status === 'downloaded' || state.status === 'installing') { scheduleAutoInstall(); return Promise.resolve(buildState()); }
    if (state.status === 'downloading') return Promise.resolve(buildState());
    clearTimeout(installTimer); installTimer = null;
    state.autoInstallPending = false;
    state.status = 'downloading';
    state.error = null;
    state.progress = { done: 0, total: state.asset.size || 0, percent: 0, speed: 0, source: '正在选择最快的下载源…' };
    broadcast();
    downloadPromise = (async function () {
      const asset = state.asset;
      let lastErr = null;
      try {
        const sources = await rankSources(asset.url);
        for (let i = 0; i < sources.length; i++) {
          const src = sources[i];
          try {
            if (i > 0) {
              state.progress = { done: 0, total: asset.size || 0, percent: 0, speed: 0, source: '切换下载源：' + src.label };
              broadcast();
            }
            const res = await downloadFrom(src, asset, function (p) {
              if (state.status !== 'downloading') return;
              state.progress = p;
              broadcastThrottled();
            });
            state.downloadedFile = res.file;
            state.status = 'downloaded';
            state.progress = { done: res.size, total: res.size, percent: 100, speed: 0, source: src.label };
            state.error = null;
            broadcast();
            log('download ok:', src.label, res.size);
            scheduleAutoInstall();
            return buildState();
          } catch (e) {
            lastErr = e;
            log('download source failed:', src.label, (e && e.message) || e);
          }
        }
        throw lastErr || new Error('没有可用的下载源');
      } catch (e) {
        state.status = 'error';
        state.progress = null;
        state.error = '下载更新失败：' + String((e && e.message) || e);
        broadcast();
        return buildState();
      } finally {
        downloadPromise = null;
      }
    })();
    return downloadPromise;
  }

  /* ---------------------------- 安装 ---------------------------- */
  function performInstall() {
    if (state.status === 'installing') return { ok: true };
    if (state.status !== 'downloaded' || !state.downloadedFile || !fs.existsSync(state.downloadedFile)) {
      return { ok: false, error: '安装包不存在，请重新检查更新' };
    }
    if (!canAutoInstall()) {
      return { ok: false, error: '当前为绿色版或非 Windows 环境，无法自动安装；请运行已下载的安装程序。' };
    }
    clearTimeout(installTimer); installTimer = null;
    state.autoInstallPending = false;
    state.status = 'installing';
    state.error = null;
    broadcast();
    try {
      const exe = app.getPath('exe');
      const setup = state.downloadedFile;
      const ps = [
        "$ErrorActionPreference = 'SilentlyContinue'",
        '$procId = ' + process.pid,
        'while (Get-Process -Id $procId -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 250 }',
        "$p = Start-Process -FilePath '" + psQuote(setup) + "' -ArgumentList '/S' -PassThru -Wait",
        "if ($p -and $p.ExitCode -eq 0) {",
        "  Start-Process -FilePath '" + psQuote(exe) + "'",
        "  Remove-Item -LiteralPath '" + psQuote(setup) + "' -Force -ErrorAction SilentlyContinue",
        '}'
      ].join('\n');
      const enc = Buffer.from(ps, 'utf16le').toString('base64');
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-EncodedCommand', enc], {
        detached: true, stdio: 'ignore', windowsHide: true
      });
      child.unref();
      setTimeout(function () { try { app.quit(); } catch (e) {} }, 650);
      return { ok: true };
    } catch (e) {
      state.status = 'downloaded';
      state.error = '启动安装程序失败：' + String((e && e.message) || e);
      broadcast();
      return { ok: false, error: state.error };
    }
  }

  async function openInstaller() {
    if (!state.downloadedFile || !fs.existsSync(state.downloadedFile)) return { ok: false, error: '安装包不存在' };
    try {
      const err = await shell.openPath(state.downloadedFile);
      return { ok: !err, error: err || undefined };
    } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  }

  /* ---------------------------- 检查更新 ---------------------------- */
  function checkForUpdates(manual) {
    if (checkPromise) return checkPromise;
    if (state.status === 'downloading' || state.status === 'installing') return Promise.resolve(buildState());
    clearTimeout(installTimer); installTimer = null;
    state.autoInstallPending = false;
    state.status = 'checking';
    state.error = null;
    broadcast();
    checkPromise = (async function () {
      try {
        const info = await fetchLatestInfo();
        state.lastCheckedAt = Date.now();
        state.latestVersion = info.version;
        state.title = info.title;
        state.notes = info.notes || '';
        state.publishedAt = info.publishedAt || null;
        state.releaseUrl = info.releaseUrl || RELEASES_URL;
        state.asset = info.asset;
        state.hasUpdate = isNewerVersion(info.version, app.getVersion());
        if (!state.hasUpdate) {
          state.status = 'up-to-date';
          state.progress = null;
          state.downloadedFile = null;
          state.error = null;
          broadcast();
          return buildState();
        }
        const existing = await verifyExistingInstaller(info);
        if (existing) {
          state.downloadedFile = existing;
          state.status = 'downloaded';
          state.progress = { done: info.asset.size, total: info.asset.size, percent: 100, speed: 0, source: '已完成' };
          broadcast();
          scheduleAutoInstall();
          return buildState();
        }
        state.status = 'available';
        state.progress = null;
        broadcast();
        if (getSettings().autoDownload) startDownload();
        return buildState();
      } catch (e) {
        state.status = 'error';
        state.error = '检查更新失败：' + String((e && e.message) || e);
        broadcast();
        log('check failed:', (e && e.message) || e);
        return buildState();
      } finally {
        checkPromise = null;
      }
    })();
    return checkPromise;
  }

  function scheduleStartupCheck(delayMs) {
    if (process.env.ASTRO_UPDATE_DISABLE === '1') return;
    const wait = typeof delayMs === 'number' ? delayMs : 1800;
    setTimeout(function () {
      if (!getSettings().autoCheck) return;
      checkForUpdates(false);
    }, wait);
  }

  ipcMain.handle('update:getState', function () { return buildState(); });
  ipcMain.handle('update:check', function () { return checkForUpdates(true); });
  ipcMain.handle('update:download', function () { startDownload(); return buildState(); });
  ipcMain.handle('update:install', function () { return performInstall(); });
  ipcMain.handle('update:openInstaller', function () { return openInstaller(); });
  ipcMain.handle('update:setSettings', function (e, patch) {
    setSettings(patch && typeof patch === 'object' ? patch : {});
    broadcast();
    return buildState();
  });
  ipcMain.handle('update:openRelease', async function () {
    try {
      const url = /^https:\/\/github\.com\/wang-stares\/astroread\//i.test(state.releaseUrl || '') ? state.releaseUrl : RELEASES_URL;
      await shell.openExternal(url);
      return true;
    } catch (e) { return false; }
  });

  return {
    scheduleStartupCheck: scheduleStartupCheck,
    checkForUpdates: checkForUpdates,
    getState: buildState,
    broadcast: broadcast
  };
}

module.exports = { createUpdater: createUpdater, normalizeSettings: normalizeSettings, isNewerVersion: isNewerVersion };