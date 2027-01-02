/* 星阅 AstroRead — 版本更新模块（多源检查、分块断点续传、智能换源、SHA-256 校验、自动安装） */
'use strict';
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const REPO = 'wang-stares/astroread';
const API_RELEASES = 'https://api.github.com/repos/' + REPO + '/releases?per_page=5';
const MANIFEST_URL = 'https://raw.githubusercontent.com/' + REPO + '/main/update/AstroRead-update.json';
const MANIFEST_GH_URL = 'https://github.com/' + REPO + '/raw/main/update/AstroRead-update.json';
const MANIFEST_CDNS = [
  'https://quantil.jsdelivr.net/gh/' + REPO + '@main/update/AstroRead-update.json',
  'https://fastly.jsdelivr.net/gh/' + REPO + '@main/update/AstroRead-update.json',
  'https://testingcf.jsdelivr.net/gh/' + REPO + '@main/update/AstroRead-update.json',
  'https://gcore.jsdelivr.net/gh/' + REPO + '@main/update/AstroRead-update.json',
  'https://cdn.jsdelivr.net/gh/' + REPO + '@main/update/AstroRead-update.json'
];
const RELEASES_URL = 'https://github.com/' + REPO + '/releases';
const ASSET_PREFIX = 'https://github.com/' + REPO + '/releases/download/';
const DIRECT_ASSET_PREFIXES = ['https://aka.doubaocdn.com/'];
/*
 * 内置加速线路（2027-01-02 在用户 Windows 网络实测筛选）：
 * - 新增 gh.nxnow.top（安装包实测约 0.84 MB/s，清单约 0.7s）、
 *   gh.monlor.com（约 0.31 MB/s）、github.ednovas.xyz（约 0.19 MB/s）；
 * - gh-proxy.com 清单响应最快（约 0.2s），安装包大流量偶发卡顿，保留给检查阶段并作为下载候选；
 * - gh-proxy.org 仍可用（约 0.19 MB/s）；ghproxy.net 仅作为最后的兜底；
 * - ghfast.top / ghproxy.cc / github.moeyy.xyz / slink.ltd / gh.h233.eu.org 等已失效或拒绝访问，不再放入。
 * 清单里的 mirrors 字段会被 v0.9.4 等旧版客户端读取（最多 6 个），所以默认线路控制在 6 个以内。
 */
const DEFAULT_MIRRORS = [
  'https://gh.nxnow.top/',
  'https://gh-proxy.com/',
  'https://gh.monlor.com/',
  'https://github.ednovas.xyz/',
  'https://gh-proxy.org/',
  'https://ghproxy.net/'
];
const API_MIRRORS = [
  'https://gh.nxnow.top/',
  'https://gh-proxy.com/',
  'https://gh.monlor.com/',
  'https://github.ednovas.xyz/',
  'https://gh-proxy.org/'
];
const DEFAULT_SETTINGS = { autoCheck: true, autoDownload: true, autoInstall: true };
const CONNECT_TIMEOUT_MS = 7000;
const STALL_TIMEOUT_MS = 9000;
const PROBE_TIMEOUT_MS = 4500;
const SLOW_WINDOW_MS = 5000;
const SLOW_MIN_BYTES = 64 * 1024;
const CHUNK_BYTES = 2 * 1024 * 1024;
const PARALLEL_MIN_BYTES = 8 * 1024 * 1024;
const PARALLEL_CONCURRENCY = 4;
const MAX_FAILURES_PER_SOURCE = 2;
const AUTO_INSTALL_DELAY_MS = 2600;
const INSTALL_LAUNCH_TIMEOUT_MS = 12000;
/*
 * Windows 安装助手（VBScript，经 wscript.exe 启动）：
 * - 由“任务计划程序”以当前用户启动，脱离 Electron 的 Windows Job Object；旧实现用 spawn('powershell.exe')
 *   会在主进程退出时被同一 Job 一起结束，导致应用消失但安装程序没有启动。
 * - 改用 GUI 子系统的 wscript.exe 承载助手，不再使用 PowerShell / cmd 控制台宿主，也不会闪出终端窗口。
 * - 助手先写 beacon 通知应用可以退出，再等待旧进程结束，然后以正常窗口启动 NSIS 安装向导（不再静默安装），
 *   安装完成后重新打开星阅；用户取消安装时恢复旧版本。
 */
function vbsString(value) {
  return '"' + String(value == null ? '' : value).replace(/"/g, '""').replace(/[\r\n]+/g, ' ') + '"';
}
function buildInstallHelperScript(job) {
  const lines = [
    'Option Explicit',
    'On Error Resume Next',
    'Const APP_PID = ' + Math.max(0, parseInt(job.pid, 10) || 0),
    'Const SETUP_PATH = ' + vbsString(job.setup),
    'Const EXE_PATH = ' + vbsString(job.exe),
    'Const LOG_PATH = ' + vbsString(job.log),
    'Const BEACON_PATH = ' + vbsString(job.beacon),
    'Const CANCEL_PATH = ' + vbsString(job.cancel),
    'Const GO_PATH = ' + vbsString(job.go),
    'Const TASK_NAME = ' + vbsString(job.taskName),
    'Const EXE_NAME = ' + vbsString(job.exeName),
    'Const INSTALL_DIR = ' + vbsString(job.installDir),
    'Dim sh',
    'Set sh = CreateObject("WScript.Shell")',
    '',
    'Sub WriteLog(msg)',
    '  Dim fs, f',
    '  On Error Resume Next',
    '  Set fs = CreateObject("Scripting.FileSystemObject")',
    '  Set f = fs.OpenTextFile(LOG_PATH, 8, True)',
    '  f.WriteLine Now & " [helper] " & msg',
    '  f.Close',
    'End Sub',
    '',
    'Sub WriteFlag(path, text)',
    '  Dim fs, f',
    '  On Error Resume Next',
    '  Set fs = CreateObject("Scripting.FileSystemObject")',
    '  Set f = fs.CreateTextFile(path, True)',
    '  f.Write text',
    '  f.Close',
    'End Sub',
    '',
    'Function PathExists(p)',
    '  Dim fs',
    '  PathExists = False',
    '  On Error Resume Next',
    '  Set fs = CreateObject("Scripting.FileSystemObject")',
    '  If Err.Number = 0 Then',
    '    If fs.FileExists(p) Then PathExists = True',
    '  End If',
    '  Err.Clear',
    'End Function',
    '',
    'Function ProcessAlive(pid)',
    '  Dim wmi, procs',
    '  ProcessAlive = False',
    '  On Error Resume Next',
    '  Set wmi = GetObject("winmgmts:\\\\.\\root\\cimv2")',
    '  If Err.Number <> 0 Then',
    '    Err.Clear',
    '    ProcessAlive = True',
    '    Exit Function',
    '  End If',
    '  Set procs = wmi.ExecQuery("SELECT ProcessId FROM Win32_Process WHERE ProcessId = " & pid)',
    '  If Err.Number <> 0 Then',
    '    Err.Clear',
    '    ProcessAlive = True',
    '    Exit Function',
    '  End If',
    '  If procs.Count > 0 Then ProcessAlive = True',
    'End Function',
    '',
    'Sub DeleteTask()',
    '  Dim sysRoot, schtasks, cmd',
    '  On Error Resume Next',
    '  sysRoot = sh.ExpandEnvironmentStrings("%SystemRoot%")',
    '  schtasks = sysRoot & "\\System32\\schtasks.exe"',
    '  cmd = Chr(34) & schtasks & Chr(34) & " /Delete /TN " & Chr(34) & TASK_NAME & Chr(34) & " /F"',
    '  sh.Run cmd, 0, True',
    'End Sub',
    '',
    'Function CurrentExePath()',
    '  Dim base',
    '  CurrentExePath = EXE_PATH',
    '  On Error Resume Next',
    '  base = sh.RegRead("HKCU\\Software\\AstroRead\\InstallDir")',
    '  If Err.Number = 0 And Len(base) > 0 Then CurrentExePath = base & "\\" & EXE_NAME',
    '  Err.Clear',
    'End Function',
    '',
    'Sub RunApp()',
    '  On Error Resume Next',
    '  If PathExists(CurrentExePath()) Then sh.Run Chr(34) & CurrentExePath() & Chr(34), 1, False',
    'End Sub',
    '',
    'WriteLog "helper started (vbs scheduled task)"',
    'WriteFlag BEACON_PATH, CStr(Now)',
    'DeleteTask',
    'WriteLog "waiting for app exit (pid=" & APP_PID & ")"',
    'Dim deadline, exitCode, cmd',
    'deadline = DateAdd("s", 75, Now)',
    'Do While ProcessAlive(APP_PID)',
    '  If PathExists(CANCEL_PATH) Then',
    '    WriteLog "cancelled while waiting for app exit"',
    '    WScript.Quit 3',
    '  End If',
    '  If Now > deadline Then',
    '    WriteLog "timed out waiting for app exit"',
    '    WScript.Quit 2',
    '  End If',
    '  WScript.Sleep 200',
    'Loop',
    'WScript.Sleep 700',
    'If PathExists(CANCEL_PATH) Then',
    '  WriteLog "cancelled before install"',
    '  WScript.Quit 3',
    'End If',
    'If Not PathExists(GO_PATH) Then',
    '  WriteLog "go flag missing, aborting install"',
    '  WScript.Quit 4',
    'End If',
    'If Not PathExists(SETUP_PATH) Then',
    '  WriteLog "installer missing: " & SETUP_PATH',
    '  RunApp',
    '  WScript.Quit 5',
    'End If',
    'WriteLog "starting installer (visible setup wizard)"',
    'cmd = Chr(34) & SETUP_PATH & Chr(34) & " /D=" & INSTALL_DIR',
    'Err.Clear',
    'exitCode = sh.Run(cmd, 1, True)',
    'If Err.Number <> 0 Then',
    '  WriteLog ("install exception: " & Err.Description)',
    '  Err.Clear',
    '  RunApp',
    '  WScript.Quit 6',
    'End If',
    'WriteLog "installer exit code " & CStr(exitCode)',
    'If exitCode = 0 Then',
    '  WriteLog "installer finished, reopening app"',
    '  WScript.Sleep 500',
    '  RunApp',
    'Else',
    '  WriteLog "installer cancelled or failed, reopening previous version"',
    '  RunApp',
    'End If'
  ];
  return lines.join('\r\n') + '\r\n';
}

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

function windowsWScriptPath() {
  const root = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  return path.win32.join(root, 'System32', 'wscript.exe');
}
function buildInstallTaskCommand(wscriptPath, helperPath) {
  // wscript.exe 是 Windows GUI 子系统宿主，不会创建控制台窗口；安装向导自身以普通窗口显示
  return '"' + wscriptPath + '" //B //Nologo "' + helperPath + '"';
}

function createUpdater(opts) {
  const app = opts.app;
  const ipcMain = opts.ipcMain;
  const getWindow = opts.getWindow;
  const getStore = opts.getStore;
  const scheduleSave = opts.scheduleSave || function () {};
  const shell = opts.shell;
  const onStateChange = opts.onStateChange || null;
  const installDeps = Object.assign({
    platform: process.platform,
    isPackaged: !!app.isPackaged,
    execFileSync: execFileSync,
    quit: function () { app.quit(); },
    now: function () { return Date.now(); },
    launchTimeoutMs: INSTALL_LAUNCH_TIMEOUT_MS,
    pollIntervalMs: 120
  }, opts.installDeps || {});
  /*
   * 双网络栈：
   *  - chromium：Electron net.fetch，走 Chromium 网络栈（系统代理、PAC、系统证书、企业代理）；
   *  - node：Node 内置 fetch（undici），直连/系统环境变量代理。
   * 请求时并行竞速，谁先成功用谁，避免 Windows 上某种网络配置下全部 fetch failed。
   */
  const transports = [];
  if (typeof opts.netFetch === 'function') transports.push({ name: 'chromium', fn: opts.netFetch });
  transports.push({ name: 'node', fn: function (url, init) { return fetch(url, init); } });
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
    autoInstallDeferred: false,
    fromCache: false
  };
  let checkPromise = null;
  let downloadPromise = null;
  let installTimer = null;
  let installSeq = 0;
  let activeJob = null;
  let preferredPrefix = null;
  let extraMirrors = [];
  let installedCache = null;
  let broadcastTimer = null;
  const badSources = new Map(); // prefix -> 冷却截止时间（同一次运行内不再优先尝试）
  const sourceFails = new Map(); // prefix -> 连续失败次数

  function mirrors() {
    if (Object.prototype.hasOwnProperty.call(process.env, 'ASTRO_UPDATE_MIRROR_PREFIXES')) {
      return String(process.env.ASTRO_UPDATE_MIRROR_PREFIXES || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
    }
    const out = [];
    const seen = new Set();
    extraMirrors.concat(DEFAULT_MIRRORS).forEach(function (p) {
      const v = String(p || '').trim();
      if (!/^https:\/\/[^/]+\//i.test(v)) return;
      const norm = v.endsWith('/') ? v : v + '/';
      if (seen.has(norm)) return;
      seen.add(norm);
      out.push(norm);
    });
    return out.length ? out : DEFAULT_MIRRORS.slice();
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
    if (installDeps.platform !== 'win32' || !installDeps.isPackaged) return false;
    if (installedCache !== null) return installedCache;
    try {
      installDeps.execFileSync('reg', ['query', 'HKCU\\Software\\AstroRead'], { stdio: 'ignore', windowsHide: true, timeout: 3000 });
      installedCache = true;
    } catch (e) { installedCache = false; }
    return installedCache;
  }

  function updatesDir() { return path.join(app.getPath('userData'), 'updates'); }
  function installerPath(asset) { return path.join(updatesDir(), asset.name); }
  function partPath(asset) { return path.join(updatesDir(), asset.name + '.part'); }
  function chunkDir(asset) { return path.join(updatesDir(), asset.name + '.chunks'); }
  function chunkFilePath(asset, index) { return path.join(chunkDir(asset), String(index)); }
  function chunkCount(asset) { return asset && asset.size ? Math.ceil(asset.size / CHUNK_BYTES) : 0; }
  function chunkRange(asset, index) {
    const start = index * CHUNK_BYTES;
    const end = Math.min(asset.size, start + CHUNK_BYTES) - 1;
    return { start: start, end: end, length: end - start + 1 };
  }
  async function chunkResumeInfo(asset) {
    const n = chunkCount(asset);
    const empty = { done: 0, complete: 0, total: n, indexes: [] };
    if (!asset || !asset.size || !n) return empty;
    const dir = chunkDir(asset);
    let names;
    try { names = await fsp.readdir(dir); } catch (e) { return empty; }
    const indexes = [];
    let done = 0;
    for (const name of names) {
      if (!/^\d+$/.test(name)) continue;
      const i = Number(name);
      if (i < 0 || i >= n) continue;
      try {
        const st = await fsp.stat(path.join(dir, name));
        const len = chunkRange(asset, i).length;
        if (st.isFile() && st.size === len) { indexes.push(i); done += len; }
      } catch (e) {}
    }
    indexes.sort(function (a, b) { return a - b; });
    return { done: done, complete: indexes.length, total: n, indexes: indexes };
  }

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
      fromCache: !!state.fromCache,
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
  function fetchJsonWithTransport(transport, url, timeoutMs, headers, cancelSignal) {
    const h = Object.assign({
      'User-Agent': 'AstroRead/' + app.getVersion(),
      'Accept': 'application/json',
      'Cache-Control': 'no-cache'
    }, headers || {});
    const local = new AbortController();
    let timer = null;
    let signal = local.signal;
    if (cancelSignal) {
      try { signal = AbortSignal.any([cancelSignal, local.signal]); } catch (e) { signal = local.signal; }
    }
    timer = setTimeout(function () { try { local.abort(); } catch (e) {} }, timeoutMs || 4500);
    return Promise.resolve().then(function () {
      return transport.fn(url, { headers: h, redirect: 'follow', signal: signal });
    }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.text();
    }).then(function (text) {
      try { return JSON.parse(text); } catch (e) { throw new Error('返回内容不是有效的 JSON'); }
    }).finally(function () { clearTimeout(timer); });
  }

  /* 双网络栈并行请求同一份 JSON；任一通道成功就返回并取消另一通道。 */
  function fetchJson(url, timeoutMs, headers) {
    if (transports.length === 1) return fetchJsonWithTransport(transports[0], url, timeoutMs, headers, null);
    return new Promise(function (resolve, reject) {
      const controllers = [];
      const errors = [];
      let pending = transports.length;
      let done = false;
      transports.forEach(function (t) {
        const ctl = new AbortController();
        controllers.push(ctl);
        fetchJsonWithTransport(t, url, timeoutMs, headers, ctl.signal).then(function (j) {
          if (done) return;
          done = true;
          controllers.forEach(function (c) { try { c.abort(); } catch (e) {} });
          resolve(j);
        }, function (e) {
          if (done) return;
          errors.push(e);
          pending--;
          if (pending <= 0) {
            done = true;
            const parts = [];
            errors.forEach(function (er) {
              const msg = errText(er);
              if (msg && parts.indexOf(msg) < 0) parts.push(msg);
            });
            reject(new Error('网络请求失败' + (parts.length ? '（' + parts.slice(0, 2).join('；') + '）' : '')));
          }
        });
      });
    });
  }

  function allowedAssetUrl(u) {
    if (typeof u !== 'string') return false;
    if (u.indexOf(ASSET_PREFIX) === 0) return true;
    if (DIRECT_ASSET_PREFIXES.some(function (p) { return u.indexOf(p) === 0; })) return true;
    if (/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(u)) return true; // 仅用于本地测试/自建源
    return false;
  }

  function normalizeAssetUrls(raw, primary) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
      const v = String(item || '').trim();
      if (!v || v === primary || !allowedAssetUrl(v)) continue;
      if (out.indexOf(v) < 0) out.push(v);
      if (out.length >= 4) break;
    }
    return out;
  }

  function normalizeMirrors(raw) {
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const item of raw) {
      const v = String(item || '').trim();
      if (!/^(https:\/\/[^/\s]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)\//i.test(v)) continue;
      const norm = v.endsWith('/') ? v : v + '/';
      if (out.indexOf(norm) < 0) out.push(norm);
      if (out.length >= 6) break;
    }
    return out;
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
    const altUrls = normalizeAssetUrls(a.altUrls, a.url);
    const asset = { name: a.name, url: a.url, size: Number(a.size) || 0, sha256: sha };
    if (altUrls.length) asset.altUrls = altUrls;
    return {
      version: ver,
      tag: tag,
      title: j.title || ('星阅 AstroRead v' + ver),
      publishedAt: j.publishedAt || null,
      releaseUrl: /^https:\/\/github\.com\/wang-stares\/astroread\//i.test(j.releaseUrl || '') ? j.releaseUrl : (RELEASES_URL + '/tag/' + tag),
      notes: j.notes || '',
      asset: asset,
      mirrors: normalizeMirrors(j.mirrors)
    };
  }

  function infoFromReleaseList(list) {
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
    const out = [
      { url: MANIFEST_URL, prefix: null, label: 'GitHub 原始清单', fresh: true },
      { url: MANIFEST_GH_URL, prefix: null, label: 'GitHub 页面清单', fresh: true }
    ];
    const seen = new Set(out.map(function (e) { return e.url; }));
    function add(url, prefix, label, fresh) {
      if (seen.has(url)) return;
      seen.add(url);
      out.push({ url: url, prefix: prefix || null, label: label, fresh: !!fresh });
    }
    for (const p of mirrors()) {
      // 实测 gh-proxy 系列镜像均可直接代理 raw.githubusercontent.com 清单，只发这一种形式，避免一次检查并发过多连接
      add(p + MANIFEST_URL, p, hostOf(p) + ' 清单', true);
    }
    for (const u of MANIFEST_CDNS) add(u, null, 'jsDelivr 静态清单（可能滞后）', false);
    return out;
  }

  function apiEndpoints() {
    const out = [{ url: API_RELEASES, prefix: null, label: 'GitHub API' }];
    for (const p of API_MIRRORS) out.push({ url: p + API_RELEASES, prefix: null, label: hostOf(p) + ' API' });
    return out;
  }

  /*
   * 并行请求所有更新源，取版本号最高且信息完整的结果。
   * 只有“新鲜源”（raw / github / 镜像 / API）或“比当前版本更新”的结果才允许提前收尾；
   * 如果先回来的只是 jsDelivr 旧缓存（版本 <= 当前版本），会继续等待新鲜源，避免把旧缓存误判成最新版。
   */
  function pickBestInfo(tasks, overallMs, graceMs, currentVersion) {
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
        if (best) {
          if (!best.fresh && compareVersion(best.info.version, currentVersion || '0.0.0') < 0) {
            reject(new Error('更新源暂时只返回了旧版本缓存'));
            return;
          }
          resolve(best);
        } else {
          const parts = [];
          for (const e of errors) {
            const msg = errText(e);
            if (msg && parts.indexOf(msg) < 0) parts.push(msg);
            if (parts.length >= 3) break;
          }
          reject(new Error('无法连接更新服务' + (parts.length ? '（' + parts.join('；') + '）' : '')));
        }
      }
      function better(cand, cur) {
        if (!cur) return true;
        const c = compareVersion(cand.info.version, cur.info.version);
        if (c !== 0) return c > 0;
        if (!!cand.fresh !== !!cur.fresh) return !!cand.fresh;
        const cs = !!(cand.info.asset && cand.info.asset.sha256);
        const us = !!(cur.info.asset && cur.info.asset.sha256);
        if (cs !== us) return cs;
        return String(cand.info.publishedAt || '') > String(cur.info.publishedAt || '');
      }
      function acceptable(cand) {
        if (!cand) return false;
        if (cand.fresh) return true;
        return isNewerVersion(cand.info.version, currentVersion || '0.0.0');
      }
      hardTimer = setTimeout(finish, overallMs || 6000);
      tasks.forEach(function (task) {
        Promise.resolve(task).then(function (x) {
          if (x && x.info && better(x, best)) best = x;
          if (acceptable(best) && !graceTimer) graceTimer = setTimeout(finish, graceMs || 600);
        }, function (e) {
          errors.push(e || new Error('更新源无响应'));
        }).then(function () {
          pending--;
          if (pending <= 0) finish();
        });
      });
    });
  }

  function cacheFile() { return path.join(updatesDir(), 'latest-info-cache.json'); }
  function builtinManifestFile() { return path.join(__dirname, '..', '..', 'update', 'AstroRead-update.json'); }

  async function saveLatestInfoCache(info) {
    if (!info) return;
    try {
      await fsp.mkdir(updatesDir(), { recursive: true });
      const body = {
        savedAt: new Date().toISOString(),
        info: {
          version: info.version, tag: info.tag, title: info.title,
          publishedAt: info.publishedAt, releaseUrl: info.releaseUrl,
          notes: info.notes, asset: info.asset, mirrors: info.mirrors || extraMirrors
        }
      };
      await fsp.writeFile(cacheFile(), JSON.stringify(body), 'utf8');
    } catch (e) {}
  }

  /* 网络完全不可用时读取上次成功结果；没有缓存则读取安装包里内置的清单。 */
  async function loadLatestInfoCache() {
    for (const file of [cacheFile(), builtinManifestFile()]) {
      try {
        const raw = await fsp.readFile(file, 'utf8');
        const j = JSON.parse(raw);
        const info = infoFromManifest(j && j.info ? j.info : j);
        info.fromCache = true;
        return info;
      } catch (e) {}
    }
    return null;
  }

  async function fetchLatestInfo() {
    const forcedManifest = process.env.ASTRO_UPDATE_MANIFEST;
    if (forcedManifest) {
      const j = await fetchJson(forcedManifest, 8000);
      const info = infoFromManifest(j);
      info.fromCache = false;
      if (info.mirrors && info.mirrors.length) extraMirrors = info.mirrors.slice();
      await saveLatestInfoCache(info);
      return info;
    }
    const tasks = [];
    if (!process.env.ASTRO_UPDATE_ONLY_MANIFEST) {
      for (const ep of apiEndpoints()) {
        tasks.push(fetchJson(ep.url, 4500, { 'Accept': 'application/vnd.github+json' })
          .then(function (j) { return { info: infoFromReleaseList(j), prefix: null, from: ep.label, fresh: true }; }, function (e) {
            throw new Error(ep.label + '：' + errText(e));
          }));
      }
    }
    for (const ep of manifestEndpoints()) {
      tasks.push(fetchJson(ep.url, 4000).then(function (j) {
        return { info: infoFromManifest(j), prefix: ep.prefix, from: ep.label, fresh: !!ep.fresh };
      }, function (e) {
        throw new Error(ep.label + '：' + errText(e));
      }));
    }
    if (!tasks.length) throw new Error('没有可用的更新源');
    const winner = await pickBestInfo(tasks, 6000, 600, app.getVersion());
    if (winner.prefix) preferredPrefix = winner.prefix;
    if (winner.info.mirrors && winner.info.mirrors.length) extraMirrors = winner.info.mirrors.slice();
    const info = Object.assign({}, winner.info);
    info.fromCache = !winner.fresh;
    if (winner.fresh) await saveLatestInfoCache(info);
    log('check ok:', winner.from || 'manifest', 'v' + info.version, info.fromCache ? '(缓存结果)' : '');
    return info;
  }

  /* ---------------------------- 下载源与探测 ---------------------------- */
  function candidateSources(asset) {
    const list = [];
    const seen = new Set();
    const assetUrl = String((asset && asset.url) || '');
    const mirrorable = assetUrl.indexOf(ASSET_PREFIX) === 0 || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(assetUrl);
    function addUrl(url, prefix, mirror, direct, label) {
      if (!url || seen.has(url)) return;
      seen.add(url);
      list.push({ url: url, prefix: prefix || '', mirror: !!mirror, direct: !!direct, label: label });
    }
    function add(prefix, mirror) {
      addUrl((prefix || '') + assetUrl, prefix, mirror, false, mirror ? ('镜像 · ' + hostOf(prefix)) : '官方源 · github.com');
    }
    if (mirrorable) {
      if (preferredPrefix) add(preferredPrefix, true);
      for (const p of mirrors()) add(p, true);
    }
    add('', false);
    for (const u of ((asset && asset.altUrls) || [])) {
      addUrl(u, '', false, true, '高速直连 · ' + hostOf(u));
    }
    return list;
  }

  async function probeSourceVia(transport, c, asset, outerSignal) {
    const ctl = new AbortController();
    const timer = setTimeout(function () { try { ctl.abort(); } catch (e) {} }, PROBE_TIMEOUT_MS);
    let signal = ctl.signal;
    if (outerSignal) {
      try { signal = AbortSignal.any([outerSignal, ctl.signal]); } catch (e) { signal = ctl.signal; }
    }
    const t0 = Date.now();
    let reader = null;
    try {
      const res = await transport.fn(c.url, {
        headers: { 'User-Agent': 'AstroRead/' + app.getVersion(), 'Range': 'bytes=0-32767', 'Accept': '*/*', 'Cache-Control': 'no-cache' },
        redirect: 'follow', signal: signal
      });
      if (res.status !== 200 && res.status !== 206) throw new Error('HTTP ' + res.status);
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (ct.indexOf('text/html') >= 0) throw new Error('返回了网页');
      if (res.status === 206) {
        const cr = String(res.headers.get('content-range') || '');
        const m = cr.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
        if (!m || Number(m[1]) !== 0) throw new Error('分段响应无效');
        const total = m[3] === '*' ? 0 : Number(m[3]);
        if (total && asset && asset.size && total !== asset.size) throw new Error('远端文件大小与清单不一致');
      } else {
        const len = Number(res.headers.get('content-length')) || 0;
        if (len && asset && asset.size && len !== asset.size) throw new Error('远端文件大小与清单不一致');
      }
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
      if (firstByte !== 0x4d) throw new Error('返回内容不是安装包');
      const ms = Math.max(35, Date.now() - t0);
      return { ok: true, speed: got / ms, ms: ms, range: res.status === 206, transport: transport };
    } catch (e) {
      if (outerSignal && outerSignal.aborted) { const ae = new Error('已取消'); ae.name = 'AbortError'; throw ae; }
      throw e;
    } finally {
      clearTimeout(timer);
      try { if (reader) await reader.cancel(); } catch (e2) {}
    }
  }

  /* 同时用 Chromium 网络栈与 Node 网络栈探测同一个源，谁先探测成功就用谁下载。 */
  async function probeSource(c, asset) {
    const outer = new AbortController();
    try {
      const p = await Promise.any(transports.map(function (t) { return probeSourceVia(t, c, asset, outer.signal); }));
      try { outer.abort(); } catch (e) {}
      return p;
    } catch (e) {
      const errs = (e && e.errors) || [e];
      const msg = errText(errs.find(Boolean) || e);
      return { ok: false, error: msg || '连接失败' };
    }
  }

  function rankSources(asset) {
    const now = Date.now();
    const cands = candidateSources(asset);
    return new Promise(function (resolve) {
      const results = cands.map(function (c) {
        const cool = !!(badSources.get(c.prefix) && badSources.get(c.prefix) > now);
        return { c: c, p: null, cool: cool };
      });
      let done = 0, finished = false, graceTimer = null, hardTimer = null;
      function finish() {
        if (finished) return;
        finished = true;
        clearTimeout(graceTimer); clearTimeout(hardTimer);
        const ok = results.filter(function (x) { return x.p && x.p.ok; })
          .sort(function (a, b) {
            if (!!a.cool !== !!b.cool) return a.cool ? 1 : -1;
            return b.p.speed - a.p.speed;
          })
          .map(function (x) { return Object.assign({}, x.c, { probed: true, probeSpeed: x.p.speed, supportsRange: !!x.p.range, transport: x.p.transport || null }); });
        const rest = results.filter(function (x) { return !x.p || !x.p.ok; }).map(function (x) { return x.c; });
        resolve({ ok: ok, rest: rest });
      }
      hardTimer = setTimeout(finish, PROBE_TIMEOUT_MS + 250);
      cands.forEach(function (c, i) {
        probeSource(c, asset).then(function (p) {
          results[i].p = p;
          if (p && p.ok && !graceTimer && !finished) graceTimer = setTimeout(finish, 500);
        }, function (e) {
          results[i].p = { ok: false, error: errText(e) };
        }).then(function () {
          done++;
          if (done >= cands.length) finish();
        });
      });
    });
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
    const total = asset.size || 0;
    try {
      const part = partPath(asset);
      const st = await fsp.stat(part);
      if (st.isFile() && st.size > 0) {
        if (asset.size && st.size > asset.size) { await fsp.rm(part, { force: true }); return null; }
        return { done: st.size, total: total, percent: total ? Math.min(100, st.size / total * 100) : 0 };
      }
    } catch (e) {}
    try {
      const ci = await chunkResumeInfo(asset);
      if (ci.complete > 0 && ci.done > 0) {
        return { done: Math.min(total || ci.done, ci.done), total: total, percent: total ? Math.min(100, ci.done / total * 100) : 0, chunks: ci.complete + '/' + ci.total };
      }
    } catch (e) {}
    return null;
  }

  async function assembleChunks(asset) {
    if (!asset || !asset.size) return false;
    const n = chunkCount(asset);
    const info = await chunkResumeInfo(asset);
    if (!n || info.complete !== n) return false;
    const part = partPath(asset);
    const tmp = part + '.assembling';
    let wf = null;
    try {
      await fsp.mkdir(updatesDir(), { recursive: true });
      wf = await fsp.open(tmp, 'w');
      let pos = 0;
      for (let i = 0; i < n; i++) {
        const buf = await fsp.readFile(chunkFilePath(asset, i));
        const len = chunkRange(asset, i).length;
        if (buf.length !== len) throw new Error('分段文件大小不符');
        await writeAll(wf, buf, pos);
        pos += buf.length;
      }
      await wf.close(); wf = null;
      if (pos !== asset.size) throw new Error('分段合并大小不符');
      await fsp.rm(part, { force: true });
      await fsp.rename(tmp, part);
      await fsp.rm(chunkDir(asset), { recursive: true, force: true });
      return true;
    } catch (e) {
      try { if (wf) await wf.close(); } catch (e2) {}
      try { await fsp.rm(tmp, { force: true }); } catch (e2) {}
      return false;
    }
  }

  async function promoteCompletePart(asset) {
    if (!asset || !asset.size || !asset.sha256) return null;
    const part = partPath(asset);
    try {
      let st = await fsp.stat(part).catch(function () { return null; });
      if (!st || !st.isFile() || st.size !== asset.size) {
        const assembled = await assembleChunks(asset);
        if (!assembled) return null;
        st = await fsp.stat(part);
        if (!st.isFile() || st.size !== asset.size) return null;
      }
      const sha = await hashFile(part);
      if (sha !== asset.sha256) {
        await fsp.rm(part, { force: true });
        await fsp.rm(chunkDir(asset), { recursive: true, force: true });
        return null;
      }
      const file = installerPath(asset);
      await fsp.rm(file, { force: true });
      await fsp.rename(part, file);
      await fsp.rm(chunkDir(asset), { recursive: true, force: true });
      return file;
    } catch (e) { return null; }
  }

  async function cleanupStaleDownloads(asset) {
    try {
      const dir = updatesDir();
      const entries = await fsp.readdir(dir, { withFileTypes: true });
      const keep = new Set([asset.name, asset.name + '.part', asset.name + '.chunks']);
      for (const e of entries) {
        if (keep.has(e.name)) continue;
        const p = path.join(dir, e.name);
        if (e.isFile() && /^AstroRead-.*-Windows-x64-Setup\.exe(?:\.part)?$/i.test(e.name)) {
          try { await fsp.rm(p, { force: true }); } catch (e2) {}
        } else if (e.isDirectory() && /^AstroRead-.*-Windows-x64-Setup\.exe\.chunks$/i.test(e.name)) {
          try { await fsp.rm(p, { recursive: true, force: true }); } catch (e2) {}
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
    const emsg = String(e.message || '');
    const code = e.cause && e.cause.code;
    if (/ERR_CERT|CERT_AUTHORITY|SSL_ERROR/i.test(emsg)) {
      return new Error('下载源证书校验失败');
    }
    if (/net::ERR_|ERR_(CONNECTION|NETWORK|PROXY|TIMED_OUT|INTERNET_DISCONNECTED|ADDRESS_UNREACHABLE)/i.test(emsg)) {
      return new Error('无法连接下载源（' + emsg.slice(0, 60) + '）');
    }
    if (e.name === 'TypeError' && /fetch failed/i.test(emsg)) {
      const c = e.cause && (e.cause.code || e.cause.message);
      return new Error('无法连接下载源' + (c ? '（' + String(c) + '）' : ''));
    }
    if (e.name === 'TypeError' && (/terminated|socket|network|closed/i.test(emsg) || code === 'UND_ERR_SOCKET' || code === 'ECONNRESET')) {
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

  async function hasPeMagic(file) {
    let fh = null;
    try {
      fh = await fsp.open(file, 'r');
      const b = Buffer.alloc(2);
      const r = await fh.read(b, 0, 2, 0);
      return r.bytesRead === 2 && b[0] === 0x4d && b[1] === 0x5a;
    } catch (e) { return false; }
    finally { try { if (fh) await fh.close(); } catch (e2) {} }
  }

  /*
   * 请求一个 2 MiB 的 Range 分块并顺序写入 .part。
   * 中途断线、超时、过慢或被暂停时，已经写入的字节都会保留，下一次从文件末尾续传。
   * 返回 { done, total, status }；服务器忽略 Range 返回 200 时从头写入整包。
   */
  async function requestChunk(source, asset, offset, knownTotal, onProgress, job) {
    const dir = updatesDir();
    await fsp.mkdir(dir, { recursive: true });
    const part = partPath(asset);
    let total = knownTotal || asset.size || 0;
    const chunkEnd = total ? Math.min(offset + CHUNK_BYTES - 1, total - 1) : offset + CHUNK_BYTES - 1;
    if (total && offset > chunkEnd) throw new Error('断点位置超出文件大小');

    const controller = new AbortController();
    if (job) job.abort = controller;
    let abortReason = '';
    let connectTimer = null, stallTimer = null, slowTimer = null;
    let fh = null, res = null, reader = null;
    let finished = false;

    function abortWith(reason) {
      if (finished) return;
      abortReason = reason;
      try { controller.abort(); } catch (e) {}
    }
    function closeBody() {
      try { if (reader) { const q = reader.cancel(); if (q && q.catch) q.catch(function () {}); } } catch (e) {}
      try { if (res && res.body && res.body.cancel && !res.bodyUsed) { const q = res.body.cancel(); if (q && q.catch) q.catch(function () {}); } } catch (e) {}
    }

    try {
      const headers = {
        'User-Agent': 'AstroRead/' + app.getVersion(),
        'Accept': '*/*',
        'Cache-Control': 'no-cache',
        'Range': 'bytes=' + offset + '-' + chunkEnd
      };
      connectTimer = setTimeout(function () { abortWith('connect'); }, CONNECT_TIMEOUT_MS);
      const tx = source.transport || transports[0];
      res = await tx.fn(source.url, { headers: headers, redirect: 'follow', signal: controller.signal });
      clearTimeout(connectTimer); connectTimer = null;

      if (res.status === 416) { closeBody(); throw new Error('下载源不支持当前续传位置（HTTP 416）'); }
      if (res.status !== 200 && res.status !== 206) { closeBody(); throw new Error('HTTP ' + res.status); }
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      if (ct.indexOf('text/html') >= 0) { closeBody(); throw new Error('下载源返回了网页'); }
      if (!res.body || !res.body.getReader) { closeBody(); throw new Error('下载源没有返回文件内容'); }

      let startPos = offset;
      let responseTotal = total;
      if (res.status === 206) {
        const cr = String(res.headers.get('content-range') || '');
        const m = cr.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
        if (!m) { closeBody(); throw new Error('续传响应无效'); }
        const crStart = Number(m[1]);
        const crEnd = Number(m[2]);
        const crTotal = m[3] === '*' ? 0 : Number(m[3]);
        if (crStart !== offset) { closeBody(); throw new Error('续传响应位置不匹配'); }
        if (crEnd < crStart || (crTotal && crEnd >= crTotal)) { closeBody(); throw new Error('续传响应范围无效'); }
        if (crTotal && asset.size && crTotal !== asset.size) { closeBody(); throw new Error('远端文件大小与清单不一致'); }
        if (crTotal) responseTotal = crTotal;
        startPos = offset;
      } else {
        // 下载源忽略 Range：只能从头写入
        const len = Number(res.headers.get('content-length')) || 0;
        if (asset.size && len && len !== asset.size) { closeBody(); throw new Error('远端文件大小与清单不一致'); }
        if (total && len && len !== total) { closeBody(); throw new Error('远端文件大小与清单不一致'); }
        startPos = 0;
        responseTotal = total || len || 0;
      }

      if (startPos > 0) {
        try {
          const st = await fsp.stat(part);
          if (!st.isFile() || st.size < startPos) { closeBody(); throw new Error('本地断点文件不完整'); }
        } catch (e) {
          closeBody();
          if (e && /本地断点文件/.test(String(e.message || ''))) throw e;
          throw new Error('本地断点文件不存在');
        }
        fh = await fsp.open(part, 'r+');
      } else {
        fh = await fsp.open(part, 'w');
      }
      reader = res.body.getReader();

      let pos = startPos;
      let bytesThis = 0;
      let firstByteCheck = startPos === 0;
      const startedAt = Date.now();
      let lastTick = startedAt, lastBytes = 0, lastEmit = 0, speed = 0;

      const sendProgress = function (force) {
        const now = Date.now();
        if (!force && now - lastEmit < 200) return;
        if (now - lastTick >= 200) {
          const delta = bytesThis - lastBytes;
          speed = delta * 1000 / Math.max(1, now - lastTick);
          lastTick = now; lastBytes = bytesThis;
        }
        lastEmit = now;
        const t = responseTotal || total || 0;
        onProgress({
          done: pos, total: t, percent: t ? Math.min(99.9, pos / t * 100) : 0,
          speed: speed, source: source.label, resumed: startPos > 0
        });
      };
      const armStall = function () {
        clearTimeout(stallTimer);
        stallTimer = setTimeout(function () { abortWith('stall'); }, STALL_TIMEOUT_MS);
      };
      sendProgress(true);
      armStall();
      const remaining = (responseTotal && responseTotal > startPos) ? (responseTotal - startPos) : SLOW_MIN_BYTES;
      const slowThreshold = Math.min(SLOW_MIN_BYTES, Math.max(1, Math.ceil(remaining / 2)));
      slowTimer = setTimeout(function () {
        if (bytesThis < slowThreshold) abortWith('slow');
      }, SLOW_WINDOW_MS);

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
        if (firstByteCheck) {
          firstByteCheck = false;
          if (buf[0] === 0x3c) throw new Error('下载源返回了网页');
        }
        await writeAll(fh, buf, pos);
        pos += buf.length;
        bytesThis += buf.length;
        if (asset.size && pos > asset.size) throw new Error('下载内容超出预期大小');
        sendProgress(false);
      }
      finished = true;
      clearTimeout(stallTimer); stallTimer = null;
      clearTimeout(slowTimer); slowTimer = null;
      await fh.close(); fh = null;

      if (job && job.cancelRequested) { const ce = new Error('已暂停下载'); ce.cancelled = true; throw ce; }
      if (pos === startPos) throw new Error('下载源没有返回数据');
      onProgress({
        done: pos, total: responseTotal || pos,
        percent: (responseTotal && responseTotal > 0) ? Math.min(99.9, pos / responseTotal * 100) : 99,
        speed: speed, source: source.label, resumed: startPos > 0
      });
      return { done: pos, total: responseTotal || total || 0, status: res.status };
    } catch (e) {
      finished = true;
      clearTimeout(connectTimer); clearTimeout(stallTimer); clearTimeout(slowTimer);
      try { if (fh) await fh.close(); } catch (e2) {}
      closeBody();
      if (e && (e.cancelled || (job && job.cancelRequested))) {
        const ce = new Error('已暂停下载'); ce.cancelled = true; throw ce;
      }
      if (abortReason === 'slow') {
        const se = new Error('下载源速度过慢，已切换线路'); se.slow = true; throw se;
      }
      if (abortReason === 'connect') throw new Error('连接下载源超时');
      if (abortReason === 'stall') throw new Error('下载过程中长时间没有数据');
      throw normDownloadError(e, job);
    } finally {
      if (job && job.abort === controller) job.abort = null;
    }
  }

  /*
   * 多线程分段下载（最多 4 路并发，每块 2 MiB）：
   * - 每个分块独立请求并严格校验 Content-Range，先写 .tmp 再改名为已完成分块；
   * - 暂停、断线、换源后已完成分块保留在 .chunks 目录，下次只补缺失分块；
   * - 全部完成后合并为 .part，再交由上层做统一的 SHA-256 / PE 校验与转正。
   */
  async function downloadParallel(source, asset, onProgress, job) {
    const total = asset.size;
    const n = chunkCount(asset);
    const dir = chunkDir(asset);
    await fsp.mkdir(dir, { recursive: true });
    let initialDone = 0;
    try {
      const names = await fsp.readdir(dir);
      for (const name of names) {
        const full = path.join(dir, name);
        if (!/^\d+$/.test(name)) {
          if (/\.tmp$/i.test(name)) { try { await fsp.rm(full, { force: true }); } catch (e) {} }
          continue;
        }
        const idx = Number(name);
        if (idx < 0 || idx >= n) continue;
        try {
          const st = await fsp.stat(full);
          const len = chunkRange(asset, idx).length;
          if (st.isFile() && st.size === len) initialDone += len;
          else await fsp.rm(full, { force: true });
        } catch (e) {}
      }
    } catch (e) {}

    const initial = await chunkResumeInfo(asset);
    const doneSet = new Set(initial.indexes);
    const pending = [];
    for (let i = 0; i < n; i++) if (!doneSet.has(i)) pending.push(i);
    const workerCount = Math.min(PARALLEL_CONCURRENCY, Math.max(1, pending.length));
    const sourceLabel = source.label + (workerCount > 1 ? (' · ' + workerCount + ' 线程并发') : '');
    if (!pending.length) {
      onProgress({ done: total, total: total, percent: 99.9, speed: 0, source: sourceLabel, resumed: initialDone > 0 });
      return { done: total, total: total, status: 206 };
    }

    const controller = new AbortController();
    if (job) job.abort = controller;
    let firstError = null;
    let abortReason = '';
    let sessionBytes = 0;
    let lastEmit = 0, lastTick = Date.now(), lastTickBytes = initialDone, speed = 0;
    let watchdogTimer = null;

    function abortWith(reason) {
      if (!abortReason) abortReason = reason;
      try { controller.abort(); } catch (e) {}
    }
    function emit(force) {
      const now = Date.now();
      if (!force && now - lastEmit < 200) return;
      const done = Math.min(total, initialDone + sessionBytes);
      if (now - lastTick >= 200) {
        const delta = Math.max(0, done - lastTickBytes);
        speed = delta * 1000 / Math.max(1, now - lastTick);
        lastTick = now; lastTickBytes = done;
      }
      lastEmit = now;
      onProgress({
        done: done, total: total, percent: Math.min(99.9, done / total * 100),
        speed: speed, source: sourceLabel, resumed: initialDone > 0
      });
    }

    const tx = source.transport || transports[0];
    let queuePos = 0;

    async function fetchOne(idx) {
      let partFh = null, reader = null, stallTimer = null, connectTimer = null;
      const temp = path.join(dir, String(idx) + '.tmp');
      const finalPath = path.join(dir, String(idx));
      const range = chunkRange(asset, idx);
      let pos = 0;
      try {
        connectTimer = setTimeout(function () { abortWith('connect'); }, CONNECT_TIMEOUT_MS);
        const res = await tx.fn(source.url, {
          headers: {
            'User-Agent': 'AstroRead/' + app.getVersion(),
            'Accept': '*/*',
            'Cache-Control': 'no-cache',
            'Range': 'bytes=' + range.start + '-' + range.end
          },
          redirect: 'follow', signal: controller.signal
        });
        clearTimeout(connectTimer); connectTimer = null;
        if (res.status !== 206) {
          try { if (res.body && res.body.cancel) res.body.cancel(); } catch (e) {}
          if (res.status === 200) { const re = new Error('下载源不支持分段请求'); re.noRange = true; throw re; }
          if (res.status === 416) throw new Error('下载源不支持当前分段（HTTP 416）');
          throw new Error('HTTP ' + res.status);
        }
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (ct.indexOf('text/html') >= 0) throw new Error('下载源返回了网页');
        const cr = String(res.headers.get('content-range') || '');
        const m = cr.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/i);
        if (!m) throw new Error('分段响应无效');
        if (Number(m[1]) !== range.start || Number(m[2]) !== range.end) throw new Error('分段响应范围不匹配');
        const crTotal = m[3] === '*' ? 0 : Number(m[3]);
        if (crTotal && crTotal !== total) throw new Error('远端文件大小与清单不一致');
        if (!res.body || !res.body.getReader) throw new Error('下载源没有返回文件内容');
        partFh = await fsp.open(temp, 'w');
        reader = res.body.getReader();
        const armStall = function () {
          clearTimeout(stallTimer);
          stallTimer = setTimeout(function () { abortWith('stall'); }, STALL_TIMEOUT_MS);
        };
        armStall();
        while (true) {
          if (job && job.cancelRequested) { const ce = new Error('已暂停下载'); ce.cancelled = true; throw ce; }
          const step = await reader.read();
          if (step.done) break;
          armStall();
          if (!step.value || !step.value.length) continue;
          const buf = Buffer.from(step.value);
          if (pos === 0 && range.start === 0 && buf[0] === 0x3c) throw new Error('下载源返回了网页');
          if (pos + buf.length > range.length) throw new Error('分段内容超出预期大小');
          await writeAll(partFh, buf, pos);
          pos += buf.length;
          sessionBytes += buf.length;
          emit(false);
        }
        clearTimeout(stallTimer); stallTimer = null;
        await partFh.close(); partFh = null;
        if (pos !== range.length) throw new Error('分段下载不完整（' + pos + ' / ' + range.length + '）');
        await fsp.rm(finalPath, { force: true });
        await fsp.rename(temp, finalPath);
        emit(false);
      } catch (e) {
        if (partFh) { try { await partFh.close(); } catch (e2) {} }
        try { if (reader) { const q = reader.cancel(); if (q && q.catch) q.catch(function () {}); } } catch (e2) {}
        try { await fsp.rm(temp, { force: true }); } catch (e2) {}
        throw e;
      } finally {
        clearTimeout(connectTimer); clearTimeout(stallTimer);
      }
    }

    async function worker() {
      while (!firstError && !abortReason) {
        if (job && job.cancelRequested) { abortWith('cancel'); break; }
        if (queuePos >= pending.length) break;
        const idx = pending[queuePos++];
        try {
          await fetchOne(idx);
        } catch (e) {
          if (!firstError) firstError = e;
          if (job && job.cancelRequested) abortWith('cancel');
          else if (e && e.noRange) abortWith('norange');
          else abortWith('error');
          break;
        }
      }
    }

    emit(true);
    const remaining = total - initialDone;
    const slowThreshold = Math.min(SLOW_MIN_BYTES, Math.max(1, Math.ceil(remaining / 2)));
    watchdogTimer = setTimeout(function () {
      if (sessionBytes < slowThreshold) abortWith('slow');
    }, SLOW_WINDOW_MS);

    const workers = [];
    for (let i = 0; i < workerCount; i++) workers.push(worker());
    await Promise.all(workers);
    clearTimeout(watchdogTimer); watchdogTimer = null;
    if (job && job.abort === controller) job.abort = null;

    if ((job && job.cancelRequested) || abortReason === 'cancel') {
      const ce = new Error('已暂停下载'); ce.cancelled = true; throw ce;
    }
    if (abortReason === 'slow') {
      const se = new Error('下载源速度过慢，已切换线路'); se.slow = true; throw se;
    }
    if (abortReason === 'connect') throw new Error('连接下载源超时');
    if (abortReason === 'stall') throw new Error('下载过程中长时间没有数据');
    if (firstError) {
      if (firstError.noRange || abortReason === 'norange') { const ne = new Error('下载源不支持分段请求'); ne.noRange = true; throw ne; }
      throw normDownloadError(firstError, job);
    }
    if (abortReason) {
      const ne = new Error(abortReason === 'error' ? '分段下载中断' : '下载中断');
      throw normDownloadError(ne, job);
    }
    const check = await chunkResumeInfo(asset);
    if (check.complete !== n) throw new Error('分段下载未完成（' + check.complete + ' / ' + n + '）');
    onProgress({ done: total, total: total, percent: 99.9, speed: 0, source: sourceLabel });
    return { done: total, total: total, status: 206 };
  }

  /*
   * 从单个源下载到完成：大文件且支持 Range 时走 4 路并发分段下载，其余情况走 2 MiB 顺序断点续传。
   * 任意分块失败都会保留已完成进度并交给上层换源/重试；每次请求都会校验 Content-Range 起点与总大小。
   */
  async function downloadFrom(source, asset, onProgress, job) {
    const file = installerPath(asset);
    const part = partPath(asset);
    let total = asset.size || 0;
    const partStat = await fsp.stat(part).catch(function () { return null; });
    const hasPartialPart = !!(partStat && partStat.isFile() && partStat.size > 0 && (!total || partStat.size < total));
    const useParallel = !!(source.supportsRange && total >= PARALLEL_MIN_BYTES && !hasPartialPart);
    if (useParallel) {
      try {
        await downloadParallel(source, asset, onProgress, job);
        const assembled = await assembleChunks(asset);
        if (!assembled) throw new Error('分段合并失败');
      } catch (e) {
        if (e && e.noRange) {
          try { await fsp.rm(chunkDir(asset), { recursive: true, force: true }); } catch (e2) {}
        } else {
          throw e;
        }
      }
    }

    if (!useParallel || !(await fsp.stat(part).catch(function () { return null; }))) {
      let guard = 0;
      while (true) {
        if (job && job.cancelRequested) { const ce = new Error('已暂停下载'); ce.cancelled = true; throw ce; }
        if (++guard > 200) throw new Error('分块下载次数异常');
        let offset = 0;
        try {
          const st = await fsp.stat(part);
          if (st.isFile()) offset = st.size;
        } catch (e) { offset = 0; }
        if (total && offset > total) {
          try { await fsp.rm(part, { force: true }); } catch (e) {}
          offset = 0;
        }
        if (total && offset >= total) break;
        const step = await requestChunk(source, asset, offset, total, onProgress, job);
        if (step.total) total = step.total;
        if (!asset.size && !total && step.status === 200) break;
        if (step.done <= offset && !(step.status === 200 && offset === 0 && step.done > 0)) {
          throw new Error('下载没有取得新数据');
        }
      }
    }

    const st = await fsp.stat(part).catch(function () { return null; });
    if (!st || !st.isFile() || st.size <= 0) throw new Error('下载完成后没有找到安装包文件');
    if (total && st.size !== total) throw new Error('文件大小不符（' + st.size + ' / ' + total + '）');
    if (asset.size && st.size !== asset.size) throw new Error('文件大小不符（' + st.size + ' / ' + asset.size + '）');
    const sha = await hashFile(part);
    if (asset.sha256 && sha !== asset.sha256) {
      try { await fsp.rm(part, { force: true }); } catch (e) {}
      try { await fsp.rm(chunkDir(asset), { recursive: true, force: true }); } catch (e) {}
      const ce = new Error('SHA-256 校验失败'); ce.corrupt = true; throw ce;
    }
    if (/\.exe$/i.test(asset.name || '') && !(await hasPeMagic(part))) {
      try { await fsp.rm(part, { force: true }); } catch (e) {}
      try { await fsp.rm(chunkDir(asset), { recursive: true, force: true }); } catch (e) {}
      const ce = new Error('安装包格式校验失败'); ce.corrupt = true; throw ce;
    }
    await fsp.rm(file, { force: true });
    await fsp.rename(part, file);
    try { await fsp.rm(chunkDir(asset), { recursive: true, force: true }); } catch (e) {}
    onProgress({ done: st.size, total: st.size, percent: 100, speed: 0, source: source.label });
    return { file: file, size: st.size, sha256: sha, source: source };
  }

  async function waitRetry(ms, job) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (job && job.cancelRequested) { const e = new Error('已暂停下载'); e.cancelled = true; throw e; }
      await delay(Math.min(120, end - Date.now()));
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
      state.progress = { done: r0.done, total: r0.total, percent: r0.percent, speed: 0, source: '发现未完成下载 ' + Math.round(r0.percent) + '%，正在选择最快下载源…' };
    } else {
      state.progress = { done: 0, total: asset.size || 0, percent: 0, speed: 0, source: '正在选择最快下载源…' };
    }
    broadcast();

    const ranked = await rankSources(asset);
    if (job.cancelRequested) { const e = new Error('已暂停下载'); e.cancelled = true; throw e; }
    log('sources:', 'ok=' + ranked.ok.length, 'rest=' + ranked.rest.length, ranked.ok.map(function (s) { return hostOf(s.prefix || 'github.com'); }).join(','));

    const ordered = [];
    const seen = new Set();
    function addSource(src) {
      if (!src || seen.has(src.url)) return;
      seen.add(src.url);
      ordered.push(src);
    }
    if (ranked.ok.length) {
      ranked.ok.forEach(addSource);
      fallbackFromRest(ranked.rest).forEach(addSource);
    } else {
      ranked.rest.slice(0, 4).forEach(addSource);
    }
    if (!ordered.length) throw new Error('没有可用的下载源');

    const failures = ordered.map(function () { return 0; });
    let active = 0;
    let attempts = 0;
    let lastErr = null;
    let corruptErr = null;

    while (true) {
      if (job.cancelRequested) { const e = new Error('已暂停下载'); e.cancelled = true; throw e; }
      const before = await getResumeInfo(asset);
      if (asset.size && before && before.done >= asset.size) {
        const promoted2 = await promoteCompletePart(asset);
        if (promoted2) return { file: promoted2, size: asset.size, resumed: true };
      }
      let chosen = -1;
      for (let i = 0; i < ordered.length; i++) {
        const idx = (active + i) % ordered.length;
        if (failures[idx] < MAX_FAILURES_PER_SOURCE) { chosen = idx; break; }
      }
      if (chosen < 0) break;
      active = chosen;
      const baseSrc = ordered[active];
      let src = baseSrc;
      if (transports.length > 1) {
        if (baseSrc.transport) {
          const bi = transports.indexOf(baseSrc.transport);
          const tx = transports[(Math.max(0, bi) + failures[active]) % transports.length];
          if (tx && tx !== baseSrc.transport) src = Object.assign({}, baseSrc, { transport: tx });
        } else {
          src = Object.assign({}, baseSrc, { transport: transports[failures[active] % transports.length] });
        }
      }
      if (attempts > 0) {
        try { await waitRetry(350, job); }
        catch (we) { if (we && we.cancelled) throw we; }
      }
      attempts++;
      const resume = await getResumeInfo(asset);
      state.progress = {
        done: resume ? resume.done : 0,
        total: (resume && resume.total) || asset.size || 0,
        percent: resume ? Math.min(99.9, resume.percent) : 0,
        speed: 0,
        source: (failures[active] > 0 ? '重试 · ' : '') + src.label + (resume && resume.done > 0 ? ' · 断点续传' : ' · 连接中')
      };
      broadcast();
      try {
        const res = await downloadFrom(src, asset, function (p) {
          if (state.status !== 'downloading') return;
          state.progress = p;
          broadcastThrottled();
        }, job);
        preferredPrefix = src.prefix || null;
        if (src.mirror) { badSources.delete(src.prefix); sourceFails.delete(src.prefix); }
        log('download ok:', src.label, res.size);
        return res;
      } catch (e) {
        const ne = normDownloadError(e, job);
        if (ne.cancelled) throw ne;
        lastErr = ne;
        if (ne.corrupt) {
          corruptErr = ne;
          try { await fsp.rm(partPath(asset), { force: true }); } catch (e2) {}
        }
        const inc = (ne.slow || ne.corrupt) ? MAX_FAILURES_PER_SOURCE : 1;
        failures[active] = Math.min(MAX_FAILURES_PER_SOURCE, failures[active] + inc);
        if (src.mirror) {
          const fails = (sourceFails.get(src.prefix) || 0) + 1;
          sourceFails.set(src.prefix, fails);
          if (failures[active] >= MAX_FAILURES_PER_SOURCE) badSources.set(src.prefix, Date.now() + 5 * 60 * 1000);
        }
        const rs = await getResumeInfo(asset);
        log('source failed:', src.label, errText(ne), 'saved=', rs ? rs.done : 0);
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

  function appendInstallLog(text) {
    try {
      fs.mkdirSync(updatesDir(), { recursive: true });
      fs.appendFileSync(path.join(updatesDir(), 'install.log'), new Date().toISOString() + ' [app] ' + text + '\n', 'utf8');
    } catch (e) {}
  }
  function waitForPath(file, timeoutMs, intervalMs) {
    return new Promise(function (resolve) {
      const deadline = Date.now() + timeoutMs;
      (function check() {
        if (fs.existsSync(file)) return resolve(true);
        if (Date.now() >= deadline) return resolve(false);
        setTimeout(check, intervalMs || 120);
      })();
    });
  }
  async function performInstall() {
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
    const dir = updatesDir();
    const helperPath = path.join(dir, 'install-helper.vbs');
    const jobPath = path.join(dir, 'install-job.json');
    const beaconFile = path.join(dir, 'install-launched.flag');
    const cancelFile = path.join(dir, 'install-cancelled.flag');
    const goFile = path.join(dir, 'install-go.flag');
    const logFile = path.join(dir, 'install.log');
    const taskName = 'AstroReadUpdate-' + process.pid + '-' + (++installSeq) + '-' + installDeps.now().toString(36);
    let taskCreated = false;
    try {
      fs.mkdirSync(dir, { recursive: true });
      [beaconFile, cancelFile, goFile].forEach(function (p) {
        try { fs.rmSync(p, { force: true }); } catch (e) { try { fs.unlinkSync(p); } catch (e2) {} }
      });
      const exe = app.getPath('exe');
      const setup = state.downloadedFile;
      const installDir = path.dirname(exe);
      const job = {
        pid: process.pid,
        mode: 'gui',
        setup: setup,
        setupArgs: '',
        installDir: installDir,
        exe: exe,
        exeName: path.basename(exe),
        log: logFile,
        beacon: beaconFile,
        cancel: cancelFile,
        go: goFile,
        taskName: taskName
      };
      // WSH 需要带 BOM 的 UTF-16LE 才能正确处理中文用户名 / 路径
      fs.writeFileSync(helperPath, '\ufeff' + buildInstallHelperScript(job), 'utf16le');
      fs.writeFileSync(jobPath, JSON.stringify(job, null, 2), 'utf8');
      appendInstallLog('launching update task ' + taskName + ' setup=' + setup);
      const wscriptExe = windowsWScriptPath();
      let taskCommand = buildInstallTaskCommand(wscriptExe, helperPath);
      if (taskCommand.length > 260) {
        taskCommand = '"' + wscriptExe + '" "' + helperPath + '"';
      }
      installDeps.execFileSync('schtasks.exe', ['/Create', '/TN', taskName, '/TR', taskCommand, '/SC', 'ONCE', '/ST', '23:59', '/F', '/RL', 'LIMITED'], {
        windowsHide: true, timeout: 15000, stdio: 'ignore'
      });
      taskCreated = true;
      installDeps.execFileSync('schtasks.exe', ['/Run', '/TN', taskName], {
        windowsHide: true, timeout: 15000, stdio: 'ignore'
      });
      const started = await waitForPath(beaconFile, installDeps.launchTimeoutMs, installDeps.pollIntervalMs);
      if (!started) {
        try { fs.writeFileSync(cancelFile, 'cancelled', 'utf8'); } catch (e) {}
        try { installDeps.execFileSync('schtasks.exe', ['/Delete', '/TN', taskName, '/F'], { windowsHide: true, timeout: 8000, stdio: 'ignore' }); } catch (e) {}
        appendInstallLog('helper did not start within timeout');
        state.status = 'downloaded';
        state.error = '后台安装任务没有启动，已取消本次安装；请重试或点击「运行安装程序」。';
        broadcast();
        return { ok: false, error: state.error };
      }
      fs.writeFileSync(goFile, new Date().toISOString(), 'utf8');
      appendInstallLog('helper started, quitting app for install');
      setTimeout(function () { try { installDeps.quit(); } catch (e) {} }, 350);
      return { ok: true };
    } catch (e) {
      if (taskCreated) {
        try {
          if (!fs.existsSync(beaconFile)) fs.writeFileSync(cancelFile, 'cancelled', 'utf8');
        } catch (e2) {}
        try { installDeps.execFileSync('schtasks.exe', ['/Delete', '/TN', taskName, '/F'], { windowsHide: true, timeout: 8000, stdio: 'ignore' }); } catch (e3) {}
      }
      appendInstallLog('launch failed: ' + errText(e));
      state.status = 'downloaded';
      state.error = '启动安装程序失败：' + errText(e);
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
        let info;
        try {
          info = await fetchLatestInfo();
        } catch (fe) {
          const cached = await loadLatestInfoCache();
          if (!cached) throw fe;
          info = cached;
          log('check failed, use local cache:', errText(fe));
        }
        if (info.mirrors && info.mirrors.length) extraMirrors = info.mirrors.slice();
        state.fromCache = !!info.fromCache;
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
        state.fromCache = false;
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
        const needRetry = st && (st.status === 'error' || (st.fromCache && st.status === 'up-to-date'));
        if (needRetry && retries < 2 && getSettings().autoCheck) {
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
  function browserDownloadUrl() {
    if (!state.asset || !state.asset.url) return RELEASES_URL;
    const url = state.asset.url;
    if (state.asset.altUrls && state.asset.altUrls.length) return state.asset.altUrls[0];
    const mirrorable = url.indexOf(ASSET_PREFIX) === 0 || /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//i.test(url);
    if (!mirrorable) return url;
    const prefix = preferredPrefix || (mirrors()[0] || '');
    return prefix ? (prefix + url) : url;
  }

  ipcMain.handle('update:openRelease', async function () {
    try {
      const url = /^https:\/\/github\.com\/wang-stares\/astroread\//i.test(state.releaseUrl || '') ? state.releaseUrl : RELEASES_URL;
      await shell.openExternal(url);
      return true;
    } catch (e) { return false; }
  });
  ipcMain.handle('update:openDownload', async function () {
    try {
      await shell.openExternal(browserDownloadUrl());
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

module.exports = { createUpdater, DEFAULT_MIRRORS, CHUNK_BYTES, buildInstallHelperScript, buildInstallTaskCommand, windowsWScriptPath };
