/* 星阅 AstroRead — 版本更新模块（多源检查、断点续传、自动重试、校验、自动安装） */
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
const MANIFEST_CDNS = [
  'https://fastly.jsdelivr.net/gh/' + REPO + '@main/update/AstroRead-update.json',
  'https://cdn.jsdelivr.net/gh/' + REPO + '@main/update/AstroRead-update.json'
];
const RELEASES_URL = 'https://github.com/' + REPO + '/releases';
const ASSET_PREFIX = 'https://github.com/' + REPO + '/releases/download/';
const DEFAULT_MIRRORS = [
  'https://gh-proxy.com/',
  'https://ghproxy.net/',
  'https://ghfast.top/',
  'https://github.moeyy.xyz/',
  'https://ghproxy.cc/'
];
const DEFAULT_SETTINGS = { autoCheck: true, autoDownload: true, autoInstall: true };
const CONNECT_TIMEOUT_MS = 15000;
const STALL_TIMEOUT_MS = 20000;
const PROBE_TIMEOUT_MS = 3000;
const AUTO_INSTALL_DELAY_MS = 2600;

function parseVersion(v) {
  const m = String(v || '').trim().replace(/^v/i, '').match(/^(\d+)\.(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
}
function compareVersion(a, b) {
  const av = parseVersion(a), bv = parseVersion(b);
  for (let i = 0; i < 3; i++) {
    if (av[i] > bv[i]) return 1;
    if (av[i] < bv[i]) return -1;
  }
  return 0;
}
function isNewerVersion(remote, current) { return compareVersion(remote, current) > 0; }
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
function errText(e) {
  if (!e) return '未知错误';
  let m = String(e.message || e);
  if (e.cause) {
    const c = e.cause.code || e.cause.message;
    if (c && m.indexOf(String(c)) < 0) m += '（' + String(c) + '）';
  }
  m = m.replace(/\s+/g, ' ').trim();
  return m.length > 180 ? m.slice(0, 180) + '…' : m;
}

function createUpdater(opts) {
  const app = opts.app;
  const ipcMain = opts.ipcMain;
  const getWindow = opts.getWindow;
  const getStore = opts.getStore;
  const scheduleSave = opts.scheduleSave || function () {};
  const shell = opts.shell;
  const onStateChange = opts.onStateChange || null;
  const log = function () {
    try { (opts.logger || console.log).apply(null, ['[updater]'].concat(Array.prototype.slice.call(arguments))); } catch (e) {}
  };

  const state = {
    status: 'idle', // idle | checking | up-to-date | available | downloading | paused | downloaded | installing | error
    hasUpdate: false,
    latestVersion: null,
    title: null,
    notes: '',
    publishedAt: null,
    releaseUrl: RELEASES_URL,
    asset: null,
    progress: null,
    resume: null, // 已保存的部分下载：{ done, total, percent }
    error: null,
    lastCheckedAt: null,
    downloadedFile: null,
    autoInstallPending: false,
    autoInstallDeferred: false
  };
  let checkPromise = null;
  let downloadPromise = null;
  let installTimer = null;
  let activeJob = null;
  let preferredPrefix = null;
  let installedCache = null;
  let broadcastTimer = null;
  const badSources = new Map(); // prefix -> 冷却截止时间（同一次运行内不再优先尝试）
  const sourceFails = new Map(); // prefix -> 连续失败次数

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
  function installerPath(asset) { return path.join(updatesDir(), asset.name); }
  function partPath(asset) { return path.join(updatesDir(), asset.name + '.part'); }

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
      resume: state.resume ? Object.assign({}, state.resume) : null,
      error: state.error,
      lastCheckedAt: state.lastCheckedAt,
      autoInstallPending: state.autoInstallPending,
      autoInstallDeferred: state.autoInstallDeferred,
      settings: getSettings()
    };
  }

  function broadcast() {
    const st = buildState();
    if (typeof onStateChange === 'function') { try { onStateChange(st); } catch (e) {} }
    const w = getWindow();
    if (!w || w.isDestroyed()) return;
    try { w.webContents.send('update:state', st); } catch (e) {}
  }
  function broadcastThrottled() {
    if (broadcastTimer) return;
    broadcastTimer = setTimeout(function () { broadcastTimer = null; broadcast(); }, 200);
  }

  /* ---------------------------- 检查更新与清单 ---------------------------- */
  async function fetchJson(url, timeoutMs, headers) {
    const h = Object.assign({
      'User-Agent': 'AstroRead/' + app.getVersion(),
      'Accept': 'application/json',
      'Cache-Control': 'no-cache'
    }, headers || {});
    const res = await fetch(url, { headers: h, redirect: 'follow', signal: AbortSignal.timeout(timeoutMs || 7000) });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const text = await res.text();
    try { return JSON.parse(text); } catch (e) { throw new Error('返回内容不是有效的 JSON'); }
  }

  function allowedAssetUrl(u) {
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

  function infoFromManifest(j) {
    if (!j || typeof j !== 'object' || !j.version) throw new Error('更新清单无效');
    const ver = String(j.version).replace(/^v/i, '');
    if (!/^\d+\.\d+\.\d+/.test(ver)) throw new Error('版本号无效');
    const a = j.asset || {};
    if (!a.name || !a.url) throw new Error('清单缺少安装包信息');
    const tag = j.tag || ('v' + ver);
    if (!allowedAssetUrl(a.url)) throw new Error('安装包地址不被信任');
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
    const list = await fetchJson(process.env.ASTRO_UPDATE_API_LIST || API_RELEASES, 5000, { 'Accept': 'application/vnd.github+json' });
    if (!Array.isArray(list)) throw new Error('Release 列表无效');
    const items = [];
    for (const r of list) {
      try { items.push(infoFromApi(r)); } catch (e) {}
    }
    if (!items.length) throw new Error('没有可用的发布版本');
    items.sort(function (a, b) {
      const c = compareVersion(b.version, a.version);
      if (c !== 0) return c;
      return String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''));
    });
    return items[0];
  }

  function manifestEndpoints() {
    const out = [{ url: MANIFEST_URL, prefix: null }];
    for (const u of MANIFEST_CDNS) out.push({ url: u, prefix: null });
    for (const p of mirrors()) out.push({ url: p + MANIFEST_URL, prefix: p });
    return out;
  }

  /* 并行请求所有更新源；只要有一个源先返回，再等最多 1 秒收齐其他源，取版本号最高且信息完整的结果，避免慢源或缓存旧清单覆盖新版本。 */
  function pickBestInfo(tasks, overallMs) {
    return new Promise(function (resolve, reject) {
      let pending = tasks.length;
      let best = null;
      let graceTimer = null;
      let hardTimer = null;
      let finished = false;
      const errors = [];
      function finish() {
        if (finished) return;
        finished = true;
        clearTimeout(graceTimer); clearTimeout(hardTimer);
        if (best) resolve(best);
        else {
          const parts = [];
          for (const e of errors) {
            const msg = errText(e);
            if (msg && parts.indexOf(msg) < 0) parts.push(msg);
            if (parts.length >= 2) break;
          }
          reject(new Error('无法连接更新服务' + (parts.length ? '（' + parts.join('；') + '）' : '')));
        }
      }
      function better(cand, cur) {
        if (!cur) return true;
        const c = compareVersion(cand.info.version, cur.info.version);
        if (c !== 0) return c > 0;
        const cs = !!(cand.info.asset && cand.info.asset.sha256);
        const us = !!(cur.info.asset && cur.info.asset.sha256);
        if (cs !== us) return cs;
        return String(cand.info.publishedAt || '') > String(cur.info.publishedAt || '');
      }
      hardTimer = setTimeout(finish, overallMs || 7000);
      tasks.forEach(function (task) {
        Promise.resolve(task).then(function (x) {
          if (x && x.info && better(x, best)) best = x;
          if (best && !graceTimer) graceTimer = setTimeout(finish, 1000);
        }, function (e) {
          errors.push(e || new Error('更新源无响应'));
        }).then(function () {
          pending--;
          if (pending <= 0) finish();
        });
      });
    });
  }

  async function fetchLatestInfo() {
    const forcedManifest = process.env.ASTRO_UPDATE_MANIFEST;
    if (forcedManifest) {
      const j = await fetchJson(forcedManifest, 8000);
      return infoFromManifest(j);
    }
    const tasks = [];
    if (!process.env.ASTRO_UPDATE_ONLY_MANIFEST) {
      tasks.push(fetchJson(process.env.ASTRO_UPDATE_API || API_LATEST, 5000, { 'Accept': 'application/vnd.github+json' })
        .then(function (j) { return { info: infoFromApi(j), prefix: null, from: 'api' }; }));
      tasks.push(fetchLatestFromReleaseList().then(function (info) { return { info: info, prefix: null, from: 'api-list' }; }));
    }
    for (const ep of manifestEndpoints()) {
      tasks.push(fetchJson(ep.url, 5500).then(function (j) {
        return { info: infoFromManifest(j), prefix: ep.prefix, from: 'manifest' };
      }));
    }
    if (!tasks.length) throw new Error('没有可用的更新源');
    const winner = await pickBestInfo(tasks, 7000);
    if (winner.prefix) preferredPrefix = winner.prefix;
    return winner.info;
  }

  /* ---------------------------- 下载源与探测 ---------------------------- */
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
        label: mirror ? ('镜像 · ' + hostOf(prefix)) : '官方源 · github.com'
      });
    }
    if (preferredPrefix) add(preferredPrefix, true);
    for (const p of mirrors()) add(p, true);
    add('', false);
    return list;
  }

  async function probeSource(c) {
    const ctl = new AbortController();
    const timer = setTimeout(function () { ctl.abort(); }, PROBE_TIMEOUT_MS);
    const t0 = Date.now();
    let reader = null;
    try {
      const res = await fetch(c.url, {
        headers: { 'User-Agent': 'AstroRead/' + app.getVersion(), 'Range': 'bytes=0-32767', 'Accept': '*/*' },
        redirect: 'follow', signal: ctl.signal
      });
      if (res.status !== 200 && res.status !== 206) throw new Error('HTTP ' + res.status);
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (ct.indexOf('text/html') >= 0) throw new Error('返回了网页');
      if (!res.body || !res.body.getReader) throw new Error('无法读取响应');
      reader = res.body.getReader();
      let got = 0, firstByte = -1;
      while (got < 32768) {
        const step = await reader.read();
        if (step.done) break;
        const v = step.value;
        if (firstByte < 0 && v && v.length) firstByte = v[0];
        got += v ? v.length : 0;
      }
      if (got <= 0) throw new Error('空响应');
      if (firstByte === 0x3c) throw new Error('返回了 HTML');
      const ms = Math.max(35, Date.now() - t0);
      return { ok: true, speed: got / ms, ms: ms, range: res.status === 206 };
    } catch (e) {
      return { ok: false, error: errText(e) };
    } finally {
      clearTimeout(timer);
      try { if (reader) await reader.cancel(); } catch (e2) {}
    }
  }

  async function rankSources(assetUrl) {
    const now = Date.now();
    const cands = candidateSources(assetUrl);
    const results = await Promise.all(cands.map(function (c) {
      const cool = badSources.get(c.prefix) && badSources.get(c.prefix) > now;
      return probeSource(c).then(function (p) { return { c: c, p: p, cool: cool }; }, function (e) { return { c: c, p: { ok: false, error: errText(e) }, cool: cool }; });
    }));
    const ok = results.filter(function (x) { return x.p.ok; })
      .sort(function (a, b) {
        if (!!a.cool !== !!b.cool) return a.cool ? 1 : -1;
        return b.p.speed - a.p.speed;
      })
      .map(function (x) { return Object.assign({}, x.c, { probed: true, probeSpeed: x.p.speed, supportsRange: !!x.p.range }); });
    const rest = results.filter(function (x) { return !x.p.ok; }).map(function (x) { return x.c; });
    return { ok: ok, rest: rest };
  }

  function fallbackFromRest(rest) {
    const out = [];
    const official = rest.find(function (c) { return !c.mirror; });
    if (official) out.push(official);
    if (preferredPrefix) {
      const p = rest.find(function (c) { return c.prefix === preferredPrefix; });
      if (p) out.push(p);
    }
    if (!out.length && rest.length) out.push(rest[0]);
    return out.slice(0, 2);
  }

  /* ---------------------------- 下载文件与校验 ---------------------------- */
  async function hashFile(file) {
    return new Promise(function (resolve, reject) {
      const h = crypto.createHash('sha256');
      const rs = fs.createReadStream(file);
      rs.on('data', function (d) { h.update(d); });
      rs.on('error', reject);
      rs.on('end', function () { resolve(h.digest('hex')); });
    });
  }

  async function verifyExistingInstaller(asset) {
    if (!asset || !asset.sha256) return null;
    try {
      const file = installerPath(asset);
      const st = await fsp.stat(file);
      if (!st.isFile()) return null;
      if (asset.size && st.size !== asset.size) return null;
      const sha = await hashFile(file);
      if (sha !== asset.sha256) return null;
      return file;
    } catch (e) { return null; }
  }

  async function getResumeInfo(asset) {
    if (!asset) return null;
    try {
      const part = partPath(asset);
      const st = await fsp.stat(part);
      if (!st.isFile() || st.size <= 0) return null;
      if (asset.size && st.size > asset.size) { await fsp.rm(part, { force: true }); return null; }
      const total = asset.size || 0;
      return { done: st.size, total: total, percent: total ? Math.min(100, st.size / total * 100) : 0 };
    } catch (e) { return null; }
  }

  async function promoteCompletePart(asset) {
    if (!asset || !asset.size || !asset.sha256) return null;
    const part = partPath(asset);
    try {
      const st = await fsp.stat(part);
      if (!st.isFile() || st.size !== asset.size) return null;
      const sha = await hashFile(part);
      if (sha !== asset.sha256) { await fsp.rm(part, { force: true }); return null; }
      const file = installerPath(asset);
      await fsp.rm(file, { force: true });
      await fsp.rename(part, file);
      return file;
    } catch (e) { return null; }
  }

  async function cleanupStaleDownloads(asset) {
    try {
      const dir = updatesDir();
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      const keep = new Set([asset.name, asset.name + '.part']);
      for (const e of entries) {
        if (!e.isFile() || keep.has(e.name)) continue;
        if (/^AstroRead-.*-Windows-x64-Setup\.exe(?:\.part)?$/i.test(e.name)) {
          try { await fsp.rm(path.join(dir, e.name), { force: true }); } catch (e2) {}
        }
      }
    } catch (e) {}
  }

  function normDownloadError(e, job) {
    if (job && job.cancelRequested) {
      const err = new Error('已暂停下载');
      err.cancelled = true;
      return err;
    }
    if (!e) return new Error('下载失败');
    if (e.name === 'AbortError' || /aborted|abort/i.test(String(e.message || ''))) {
      return new Error('连接超时或长时间没有数据');
    }
    if (e.name === 'TimeoutError') return new Error('连接超时');
    if (e.name === 'TypeError' && /fetch failed/i.test(String(e.message || ''))) {
      const c = e.cause && (e.cause.code || e.cause.message);
      return new Error('无法连接下载源' + (c ? '（' + String(c) + '）' : ''));
    }
    const code = e.cause && e.cause.code;
    if (e.name === 'TypeError' && (/terminated|socket|network/i.test(String(e.message || '')) || code === 'UND_ERR_SOCKET' || code === 'ECONNRESET')) {
      return new Error('网络连接中断');
    }
    return e;
  }

  async function writeAll(fh, buf, pos) {
    let off = 0;
    while (off < buf.length) {
      const w = await fh.write(buf, off, buf.length - off, pos + off);
      off += w.bytesWritten;
    }
  }

  /*
   * 单次下载尝试：保留并复用 .part，支持 HTTP Range 断点续传。
   * 失败（网络中断/超时/切源）时保留 .part 供后续续传；只有校验失败才删除损坏的部分文件。
   */
  async function downloadFrom(source, asset, onProgress, job) {
    const dir = updatesDir();
    await fsp.mkdir(dir, { recursive: true });
    const file = installerPath(asset);
    const part = partPath(asset);
    let existing = 0;
    try {
      const st = await fsp.stat(part);
      if (st.isFile()) existing = st.size;
    } catch (e) { existing = 0; }
    if (asset.size && existing > asset.size) { try { await fsp.rm(part, { force: true }); } catch (e) {} existing = 0; }

    const controller = new AbortController();
    if (job) job.abort = controller;
    let connectTimer = null;
    let stallTimer = null;
    let fh = null;
    let res = null;
    let reader = null;

    function armConnect() {
      clearTimeout(connectTimer);
      connectTimer = setTimeout(function () { try { controller.abort(); } catch (e) {} }, CONNECT_TIMEOUT_MS);
    }
    function armStall() {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(function () { try { controller.abort(); } catch (e) {} }, STALL_TIMEOUT_MS);
    }
    function closeBody() {
      try { if (reader) { const p = reader.cancel(); if (p && p.catch) p.catch(function () {}); } } catch (e) {}
      try { if (res && res.body && res.body.cancel && !res.bodyUsed) { const p = res.body.cancel(); if (p && p.catch) p.catch(function () {}); } } catch (e) {}
    }

    try {
      const headers = { 'User-Agent': 'AstroRead/' + app.getVersion(), 'Accept': '*/*', 'Cache-Control': 'no-cache' };
      if (existing > 0) headers['Range'] = 'bytes=' + existing + '-';
      armConnect();
      res = await fetch(source.url, { headers: headers, redirect: 'follow', signal: controller.signal });
      clearTimeout(connectTimer); connectTimer = null;

      if (res.status === 416) {
        closeBody();
        throw new Error('下载源不支持当前续传位置（HTTP 416）');
      }
      if (!res.ok) {
        closeBody();
        throw new Error('HTTP ' + res.status);
      }
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (ct.indexOf('text/html') >= 0) {
        closeBody();
        throw new Error('下载源返回了网页');
      }
      if (!res.body || !res.body.getReader) {
        closeBody();
        throw new Error('下载源没有返回文件内容');
      }

      let total = asset.size || 0;
      let fresh = false;
      if (res.status === 206) {
        const cr = String(res.headers.get('content-range') || '');
        const m = cr.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
        if (!m || Number(m[1]) !== existing) {
          closeBody();
          throw new Error('续传响应不匹配');
        }
        const crTotal = m[3] === '*' ? 0 : Number(m[3]);
        if (crTotal && asset.size && crTotal !== asset.size) {
          closeBody();
          throw new Error('远端文件大小与清单不一致');
        }
        if (crTotal) total = crTotal;
        fresh = existing === 0;
      } else if (res.status === 200) {
        // 下载源忽略 Range：只能从头写入
        existing = 0;
        const len = Number(res.headers.get('content-length')) || 0;
        if (asset.size && len && len !== asset.size) {
          closeBody();
          throw new Error('远端文件大小与清单不一致');
        }
        total = len || asset.size || 0;
        fresh = true;
      } else {
        closeBody();
        throw new Error('HTTP ' + res.status);
      }

      if (fresh) fh = await fsp.open(part, 'w');
      else fh = await fsp.open(part, 'r+');
      reader = res.body.getReader();
      let received = existing;
      let lastTick = Date.now(), lastBytes = received, lastEmit = 0, speed = 0;
      const sendProgress = function (force) {
        const now = Date.now();
        if (!force && now - lastEmit < 200) return;
        if (now - lastTick >= 200) {
          speed = (received - lastBytes) * 1000 / Math.max(1, now - lastTick);
          lastTick = now; lastBytes = received;
        }
        lastEmit = now;
        const t = total || asset.size || 0;
        onProgress({
          done: received, total: t, percent: t ? Math.min(99.9, received / t * 100) : 0,
          speed: speed, source: source.label, resumed: existing > 0
        });
      };
      sendProgress(true);
      armStall();
      while (true) {
        if (job && job.cancelRequested) {
          try { await reader.cancel(); } catch (e) {}
          const ce = new Error('已暂停下载'); ce.cancelled = true; throw ce;
        }
        const step = await reader.read();
        if (step.done) break;
        armStall();
        if (!step.value || !step.value.length) continue;
        const buf = Buffer.from(step.value);
        await writeAll(fh, buf, received);
        received += buf.length;
        if (asset.size && received > asset.size) throw new Error('下载内容超出预期大小');
        sendProgress(false);
      }
      clearTimeout(stallTimer); stallTimer = null;
      await fh.close(); fh = null;
      if (job && job.cancelRequested) { const ce = new Error('已暂停下载'); ce.cancelled = true; throw ce; }
      if (total && received !== total) throw new Error('连接提前中断（' + received + ' / ' + total + '）');
      if (asset.size && received !== asset.size) throw new Error('文件大小不符（' + received + ' / ' + asset.size + '）');
      const sha = await hashFile(part);
      if (asset.sha256 && sha !== asset.sha256) {
        try { await fsp.rm(part, { force: true }); } catch (e) {}
        const ce = new Error('SHA-256 校验失败'); ce.corrupt = true; throw ce;
      }
      await fsp.rm(file, { force: true });
      await fsp.rename(part, file);
      onProgress({ done: received, total: received, percent: 100, speed: speed, source: source.label });
      return { file: file, size: received, sha256: sha, source: source };
    } catch (e) {
      clearTimeout(connectTimer); clearTimeout(stallTimer);
      try { if (fh) await fh.close(); } catch (e2) {}
      if (!e || !e.cancelled) closeBody();
      const ne = normDownloadError(e, job);
      if (e && e.corrupt) ne.corrupt = true;
      if (e && e.cancelled) ne.cancelled = true;
      throw ne;
    } finally {
      if (job && job.abort === controller) job.abort = null;
    }
  }

  async function waitRetry(ms, job) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (job && job.cancelRequested) { const e = new Error('已暂停下载'); e.cancelled = true; throw e; }
      await delay(Math.min(150, end - Date.now()));
    }
  }

  async function downloadWithRetries(asset, job) {
    await fsp.mkdir(updatesDir(), { recursive: true });
    const existingFinal = await verifyExistingInstaller(asset);
    if (existingFinal) return { file: existingFinal, size: asset.size, resumed: true };
    const promoted = await promoteCompletePart(asset);
    if (promoted) return { file: promoted, size: asset.size, resumed: true };

    const r0 = await getResumeInfo(asset);
    if (r0) {
      state.progress = { done: r0.done, total: r0.total, percent: r0.percent, speed: 0, source: '发现未完成下载 ' + Math.round(r0.percent) + '%，正在测试下载源…' };
    } else {
      state.progress = { done: 0, total: asset.size || 0, percent: 0, speed: 0, source: '正在测试下载源速度…' };
    }
    broadcast();

    const ranked = await rankSources(asset.url);
    if (job.cancelRequested) { const e = new Error('已暂停下载'); e.cancelled = true; throw e; }
    log('sources:', 'ok=' + ranked.ok.length, 'rest=' + ranked.rest.length, ranked.ok.map(function (s) { return hostOf(s.prefix || 'github.com'); }).join(','));

    const primary = ranked.ok;
    const passes = [];
    if (primary.length) {
      passes.push({ items: primary, retry: 0 });
      passes.push({ items: primary, retry: 1 });
      const fb = fallbackFromRest(ranked.rest);
      if (fb.length) passes.push({ items: fb, retry: 2 });
    } else {
      passes.push({ items: ranked.rest.slice(0, 5), retry: 0 });
    }

    let lastErr = null;
    let corruptErr = null;
    let attempts = 0;
    for (let pi = 0; pi < passes.length; pi++) {
      const pass = passes[pi];
      for (let si = 0; si < pass.items.length; si++) {
        const src = pass.items[si];
        if (job.cancelRequested) { const e = new Error('已暂停下载'); e.cancelled = true; throw e; }
        if (pi > 0) {
          try { await waitRetry(pass.retry === 1 ? 700 : 1200, job); }
          catch (we) { if (we && we.cancelled) throw we; }
        }
        attempts++;
        const resume = await getResumeInfo(asset);
        state.progress = {
          done: resume ? resume.done : 0,
          total: (resume && resume.total) || asset.size || 0,
          percent: resume ? Math.min(99.9, resume.percent) : 0,
          speed: 0,
          source: (pass.retry === 1 ? '重试 · ' : (pass.retry === 2 ? '备用 · ' : '')) + src.label + (resume && resume.done > 0 ? ' · 断点续传' : ' · 连接中')
        };
        broadcast();
        try {
          const res = await downloadFrom(src, asset, function (p) {
            if (state.status !== 'downloading') return;
            state.progress = p;
            broadcastThrottled();
          }, job);
          if (src.prefix) preferredPrefix = src.prefix; else if (!src.mirror) preferredPrefix = null;
          badSources.delete(src.prefix);
          sourceFails.delete(src.prefix);
          return res;
        } catch (e) {
          const ne = normDownloadError(e, job);
          if (ne.cancelled) throw ne;
          lastErr = ne;
          if (ne.corrupt) {
            corruptErr = ne;
            try { await fsp.rm(partPath(asset), { force: true }); } catch (e2) {}
          } else if (src.mirror) {
            const fails = (sourceFails.get(src.prefix) || 0) + 1;
            sourceFails.set(src.prefix, fails);
            if (fails >= 2) badSources.set(src.prefix, Date.now() + 5 * 60 * 1000);
          }
          const rs = await getResumeInfo(asset);
          log('source failed:', src.label, errText(ne), 'saved=', rs ? rs.done : 0);
        }
      }
    }
    throw new Error((corruptErr ? errText(corruptErr) : (lastErr ? errText(lastErr) : '没有可用的下载源')) + '（已尝试 ' + attempts + ' 次）');
  }

  function startDownload() {
    if (downloadPromise) return downloadPromise;
    if (!state.hasUpdate || !state.asset) return Promise.resolve(buildState());
    if (state.status === 'downloaded' || state.status === 'installing') { scheduleAutoInstall(); return Promise.resolve(buildState()); }
    if (state.status === 'downloading' || state.status === 'checking') return Promise.resolve(buildState());
    clearTimeout(installTimer); installTimer = null;
    state.autoInstallPending = false;
    state.autoInstallDeferred = false;
    state.status = 'downloading';
    state.error = null;
    state.progress = { done: 0, total: state.asset.size || 0, percent: 0, speed: 0, source: '正在准备下载…' };
    const job = { cancelRequested: false, abort: null };
    activeJob = job;
    broadcast();
    downloadPromise = (async function () {
      const asset = state.asset;
      try {
        const res = await downloadWithRetries(asset, job);
        state.downloadedFile = res.file;
        state.status = 'downloaded';
        state.progress = { done: res.size, total: res.size, percent: 100, speed: 0, source: '已完成' };
        state.resume = null;
        state.error = null;
        state.autoInstallPending = false;
        state.autoInstallDeferred = false;
        broadcast();
        log('download ok:', res.size, 'file:', res.file);
        cleanupStaleDownloads(asset);
        scheduleAutoInstall();
      } catch (e) {
        if ((e && e.cancelled) || job.cancelRequested) {
          state.status = 'paused';
          state.progress = null;
          state.error = null;
          try { state.resume = await getResumeInfo(asset); } catch (e2) { state.resume = null; }
          broadcast();
          log('download paused at', state.resume && state.resume.done);
        } else {
          state.status = 'error';
          state.progress = null;
          try { state.resume = await getResumeInfo(asset); } catch (e2) { state.resume = null; }
          state.error = '下载更新失败：' + errText(e);
          broadcast();
          log('download failed:', errText(e));
        }
      } finally {
        if (activeJob === job) activeJob = null;
        downloadPromise = null;
      }
      return buildState();
    })();
    return downloadPromise;
  }

  function cancelDownload() {
    if (activeJob && state.status === 'downloading') {
      activeJob.cancelRequested = true;
      if (state.progress) { state.progress.source = '正在暂停下载…'; state.progress.speed = 0; broadcast(); }
      try { if (activeJob.abort) activeJob.abort.abort(); } catch (e) {}
    }
    return buildState();
  }

  /* ---------------------------- 安装 ---------------------------- */
  async function windowHasUnsavedChanges() {
    const w = getWindow();
    if (!w || w.isDestroyed()) return false;
    try {
      const r = await Promise.race([
        w.webContents.executeJavaScript('Boolean(window.Preview && window.Preview.isDirty && window.Preview.isDirty())', true),
        delay(900).then(function () { return false; })
      ]);
      return !!r;
    } catch (e) { return false; }
  }

  function scheduleAutoInstall() {
    if (state.status !== 'downloaded' || !state.downloadedFile) return;
    const s = getSettings();
    if (!s.autoInstall || !canAutoInstall()) {
      state.autoInstallPending = false;
      state.autoInstallDeferred = false;
      broadcast();
      return;
    }
    if (installTimer) return;
    state.autoInstallPending = true;
    state.autoInstallDeferred = false;
    broadcast();
    installTimer = setTimeout(async function () {
      installTimer = null;
      if (!state.autoInstallPending) return;
      if (!getSettings().autoInstall) { state.autoInstallPending = false; broadcast(); return; }
      if (state.status !== 'downloaded') return;
      const dirty = await windowHasUnsavedChanges();
      if (dirty) {
        state.autoInstallPending = false;
        state.autoInstallDeferred = true;
        broadcast();
        return;
      }
      if (state.status === 'downloaded' && state.autoInstallPending) performInstall();
    }, AUTO_INSTALL_DELAY_MS);
  }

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
    state.autoInstallDeferred = false;
    state.status = 'installing';
    state.error = null;
    broadcast();
    try {
      const exe = app.getPath('exe');
      const setup = state.downloadedFile;
      const logFile = path.join(updatesDir(), 'install.log');
      const ps = [
        "$ErrorActionPreference = 'Continue'",
        "function Write-InstLog($m) { try { Add-Content -LiteralPath '" + psQuote(logFile) + "' -Value ((Get-Date -Format o) + ' ' + $m) -Encoding UTF8 -ErrorAction SilentlyContinue } catch {} }",
        '$procId = ' + process.pid,
        "Write-InstLog 'waiting for app exit'",
        'while (Get-Process -Id $procId -ErrorAction SilentlyContinue) { Start-Sleep -Milliseconds 250 }',
        "Write-InstLog 'starting installer'",
        'try {',
        "  $p = Start-Process -FilePath '" + psQuote(setup) + "' -ArgumentList '/S' -PassThru -Wait",
        "  Write-InstLog ('installer exit code ' + $(if ($p) { $p.ExitCode } else { 'null' }))",
        "  if ($p -and $p.ExitCode -eq 0) {",
        "    Start-Sleep -Milliseconds 350",
        "    Start-Process -FilePath '" + psQuote(exe) + "'",
        "    Remove-Item -LiteralPath '" + psQuote(setup) + "' -Force -ErrorAction SilentlyContinue",
        '  } else {',
        "    Write-InstLog 'installer failed, restarting previous version'",
        "    Start-Process -FilePath '" + psQuote(exe) + "'",
        '  }',
        '} catch {',
        "  Write-InstLog ('install exception: ' + $_.Exception.Message)",
        "  try { Start-Process -FilePath '" + psQuote(exe) + "' } catch {}",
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

  /* ---------------------------- 检查入口 ---------------------------- */
  function checkForUpdates(manual) {
    if (checkPromise) return checkPromise;
    if (state.status === 'downloading' || state.status === 'installing' || downloadPromise) return Promise.resolve(buildState());
    const prevStatus = state.status;
    const prevVersion = state.latestVersion;
    clearTimeout(installTimer); installTimer = null;
    state.autoInstallPending = false;
    state.autoInstallDeferred = false;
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
          state.resume = null;
          state.downloadedFile = null;
          state.error = null;
          broadcast();
          return buildState();
        }
        const existing = await verifyExistingInstaller(info.asset);
        if (existing) {
          state.downloadedFile = existing;
          state.status = 'downloaded';
          state.resume = null;
          state.progress = { done: info.asset.size, total: info.asset.size, percent: 100, speed: 0, source: '已完成' };
          broadcast();
          scheduleAutoInstall();
          return buildState();
        }
        state.resume = await getResumeInfo(info.asset);
        if (prevStatus === 'paused' && prevVersion === info.version && state.resume) {
          state.status = 'paused';
          state.progress = null;
          broadcast();
          return buildState();
        }
        state.status = 'available';
        state.progress = null;
        broadcast();
        if (getSettings().autoDownload) startDownload();
        return buildState();
      } catch (e) {
        state.status = 'error';
        state.error = '检查更新失败：' + errText(e);
        broadcast();
        log('check failed:', errText(e));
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
    let retries = 0;
    function run() {
      if (!getSettings().autoCheck) return;
      checkForUpdates(false).then(function (st) {
        if (st && st.status === 'error' && retries < 2 && getSettings().autoCheck) {
          retries++;
          setTimeout(run, retries === 1 ? 15000 : 45000);
        }
      });
    }
    setTimeout(run, wait);
  }

  ipcMain.handle('update:getState', function () { return buildState(); });
  ipcMain.handle('update:check', function () { return checkForUpdates(true); });
  ipcMain.handle('update:download', function () { startDownload(); return buildState(); });
  ipcMain.handle('update:cancel', function () { return cancelDownload(); });
  ipcMain.handle('update:install', function () { return performInstall(); });
  ipcMain.handle('update:openInstaller', function () { return openInstaller(); });
  ipcMain.handle('update:setSettings', function (e, patch) {
    const prev = getSettings();
    setSettings(patch && typeof patch === 'object' ? patch : {});
    const next = getSettings();
    if (state.status === 'downloaded' && canAutoInstall()) {
      if (!next.autoInstall) {
        clearTimeout(installTimer); installTimer = null;
        state.autoInstallPending = false;
        state.autoInstallDeferred = false;
      } else if (!state.autoInstallPending && !installTimer) {
        state.autoInstallDeferred = false;
        scheduleAutoInstall();
      }
    }
    if (next.autoDownload && !prev.autoDownload && state.hasUpdate && state.status === 'available') {
      startDownload();
    }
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
    broadcast: broadcast,
    download: startDownload,
    cancel: cancelDownload,
    waitForDownload: function () { return downloadPromise || Promise.resolve(buildState()); }
  };
}

module.exports = { createUpdater };
