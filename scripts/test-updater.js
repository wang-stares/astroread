#!/usr/bin/env node
/* 更新模块集成测试：本地模拟清单、镜像、断线续传、暂停恢复、坏源与校验失败 */
'use strict';
const path = require('path');
const fs = require('fs');
const os = require('os');
const http = require('http');
const crypto = require('crypto');
const { createUpdater, DEFAULT_MIRRORS, CHUNK_BYTES, buildInstallHelperScript, buildInstallTaskCommand } = require('../src/main/updater.js');

const VERSION = '0.7.1';
const ASSET_NAME = `AstroRead-${VERSION}-Windows-x64-Setup.exe`;
const DATA = Buffer.concat([Buffer.from('MZ'), crypto.randomBytes(5 * 1024 * 1024 - 2)]);
const SHA = crypto.createHash('sha256').update(DATA).digest('hex');

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function startServer() {
  const state = {
    modes: { m1: 'good', m2: 'good', official: 'good' },
    dropped: {},
    probeDelay: { m1: 0, m2: 0, official: 0 },
    requests: [],
    server: null,
    port: 0
  };
  const srv = http.createServer((req, res) => {
    const u = req.url.split('?')[0];
    if (u === '/manifest.json') {
      const assetUrl = `http://127.0.0.1:${state.port}/official/${ASSET_NAME}`;
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        version: VERSION, tag: 'v' + VERSION, title: `星阅 AstroRead v${VERSION}（测试）`,
        publishedAt: '2026-12-30T14:00:00Z',
        releaseUrl: `https://github.com/wang-stares/astroread/releases/tag/v${VERSION}`,
        notes: 'test release', asset: { name: ASSET_NAME, url: assetUrl, size: DATA.length, sha256: SHA }
      }));
      return;
    }
    let src = null;
    if (u.startsWith('/m1/')) src = 'm1';
    else if (u.startsWith('/m2/')) src = 'm2';
    else if (u.startsWith('/official/')) src = 'official';
    if (!src) { res.writeHead(404); res.end('not found'); return; }
    const mode = state.modes[src];
    const range = req.headers.range || '';
    const isProbe = range === 'bytes=0-32767';
    state.requests.push({ src, mode, range, isProbe, t: Date.now() });
    if (mode === 'status500') { res.writeHead(500); res.end('error'); return; }
    if (mode === 'html') { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html>proxy error</html>'); return; }
    const delayMs = isProbe ? (state.probeDelay[src] || 0) : 0;
    if (delayMs) { setTimeout(() => serve(req, res, src, mode, range, isProbe), delayMs); }
    else serve(req, res, src, mode, range, isProbe);
  });
  function serve(req, res, src, mode, range, isProbe) {
    const len = DATA.length;
    if (isProbe) {
      res.writeHead(206, {
        'Content-Type': 'application/octet-stream', 'Content-Length': 32768,
        'Content-Range': `bytes 0-32767/${len}`
      });
      res.end(DATA.slice(0, 32768));
      return;
    }
    if (mode === 'drop-always' || (mode === 'drop-once' && !state.dropped[src] && /^bytes=0-/.test(range))) {
      if (!/^bytes=0-/.test(range)) { res.writeHead(502); res.end('drop'); return; }
      state.dropped[src] = true;
      const end = 500 * 1024 - 1;
      res.writeHead(206, {
        'Content-Type': 'application/octet-stream', 'Content-Length': end + 1,
        'Content-Range': `bytes 0-${end}/${len}`
      });
      res.write(DATA.slice(0, 180 * 1024));
      setTimeout(() => { try { res.destroy(); } catch (e) {} }, 30);
      return;
    }
    if (mode === 'good-ignore-range') {
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': len });
      res.end(DATA);
      return;
    }
    let payload = DATA;
    if (mode === 'corrupt') { payload = Buffer.from(DATA); payload[len - 1] ^= 0xff; }
    let start = 0, end = len - 1;
    const m = /^bytes=(\d+)-(\d*)$/.exec(range);
    if (m) {
      start = Number(m[1]);
      if (m[2]) end = Math.min(Number(m[2]), len - 1);
    }
    if (start >= len) { res.writeHead(416, { 'Content-Range': `bytes */${len}` }); res.end(); return; }
    if (end < start) { res.writeHead(416, { 'Content-Range': `bytes */${len}` }); res.end(); return; }
    const chunk = payload.slice(start, end + 1);
    const headers = { 'Content-Type': 'application/octet-stream', 'Content-Length': chunk.length };
    if (range) headers['Content-Range'] = `bytes ${start}-${end}/${len}`;
    res.writeHead(range ? 206 : 200, headers);
    if (mode === 'slow') {
      let pos = 0;
      const tick = () => {
        if (res.destroyed) return;
        const next = Math.min(pos + 24 * 1024, chunk.length);
        res.write(chunk.slice(pos, next));
        pos = next;
        if (pos >= chunk.length) res.end();
        else setTimeout(tick, 40);
      };
      tick();
    } else {
      res.end(chunk);
    }
  }
  await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
  state.server = srv;
  state.port = srv.address().port;
  state.close = () => new Promise(resolve => srv.close(resolve));
  return state;
}

function makeHarness(server, userData, mirrors, extraOpts) {
  const handlers = {};
  const ipcMain = { handle(ch, fn) { handlers[ch] = fn; } };
  const store = { update: { autoCheck: false, autoDownload: false, autoInstall: false } };
  const logs = [];
  const app = {
    getVersion: () => '0.7.0',
    isPackaged: false,
    getPath: (n) => n === 'userData' ? userData : path.join(userData, n),
    quit() {}
  };
  const shell = { openPath: async () => '', openExternal: async () => true };
  const updater = createUpdater({
    app, ipcMain, getWindow: () => ({ isDestroyed: () => true }),
    getStore: () => store, scheduleSave() {},
    shell, logger: (...a) => logs.push(a.join(' ')),
    netFetch: extraOpts && extraOpts.netFetch,
    installDeps: extraOpts && extraOpts.installDeps
  });
  return { updater, handlers, store, logs, shell };
}

async function waitStatus(updater, statuses, timeoutMs) {
  const end = Date.now() + (timeoutMs || 20000);
  while (Date.now() < end) {
    const st = updater.getState();
    if (statuses.indexOf(st.status) >= 0) return st;
    await wait(40);
  }
  throw new Error('等待状态超时，当前=' + updater.getState().status);
}

const results = [];
async function run(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log('  PASS', name, '(' + (Date.now() - t0) + 'ms)');
  } catch (e) {
    results.push({ name, ok: false, error: e });
    console.log('  FAIL', name, e && e.stack || e);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg || 'assert failed'); }

(async () => {
  const server = await startServer();
  const manifest = `http://127.0.0.1:${server.port}/manifest.json`;
  const mirrors = `http://127.0.0.1:${server.port}/m1/,http://127.0.0.1:${server.port}/m2/`;
  process.env.ASTRO_UPDATE_MANIFEST = manifest;
  process.env.ASTRO_UPDATE_MIRROR_PREFIXES = mirrors;
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'astroread-updater-test-'));
  let caseNo = 0;
  function freshHarness() {
    const dir = path.join(tmpRoot, 'case-' + (++caseNo));
    fs.mkdirSync(dir, { recursive: true });
    server.modes = { m1: 'good', m2: 'good', official: 'good' };
    server.dropped = {};
    server.probeDelay = { m1: 0, m2: 0, official: 0 };
    server.requests = [];
    return makeHarness(server, dir, mirrors);
  }
  function assertDownloaded(h, updater, msg) {
    const st = updater.getState();
    assert(st.status === 'downloaded', (msg || '') + ' 状态应为 downloaded，实际=' + st.status + ' error=' + st.error);
    const file = path.join(h.store.update.userData || '', '');
    return st;
  }

  await run('1. 清单获取 -> 发现新版本', async () => {
    const h = freshHarness();
    const st = await h.updater.checkForUpdates(true);
    assert(st.status === 'available', 'status=' + st.status + ' err=' + st.error);
    assert(st.hasUpdate === true, 'hasUpdate');
    assert(st.latestVersion === VERSION, 'latestVersion');
    assert(st.asset && st.asset.sha256 === SHA, 'asset sha');
  });

  await run('2. 首源中途断线 -> 同源续传完成', async () => {
    const h = freshHarness();
    server.modes = { m1: 'drop-once', m2: 'html', official: 'status500' };
    await h.updater.checkForUpdates(true);
    const st = await h.updater.download();
    assert(st.status === 'downloaded', 'status=' + st.status + ' err=' + st.error);
    const file = path.join(tmpRoot, 'case-' + caseNo, 'updates', ASSET_NAME);
    assert(fs.existsSync(file), '安装包不存在');
    assert(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') === SHA, '文件内容 SHA 不符');
    const resumed = server.requests.some(r => !r.isProbe && /^bytes=[1-9]\d*-\d+$/.test(r.range));
    assert(resumed, '应发生 Range 断点续传请求，实际: ' + JSON.stringify(server.requests.filter(r => !r.isProbe)));
  });

  await run('3. 切源续传 -> 第二个镜像从断点继续', async () => {
    const h = freshHarness();
    server.modes = { m1: 'drop-once', m2: 'good', official: 'status500' };
    server.probeDelay = { m1: 0, m2: 10, official: 0 };
    await h.updater.checkForUpdates(true);
    const st = await h.updater.download();
    assert(st.status === 'downloaded', 'status=' + st.status + ' err=' + st.error);
    const resumed = server.requests.some(r => !r.isProbe && /^bytes=[1-9]\d*-\d+$/.test(r.range));
    assert(resumed, '切源后应断点续传');
  });

  await run('4. 下载源忽略 Range -> 自动从头下载成功', async () => {
    const h = freshHarness();
    server.modes = { m1: 'good-ignore-range', m2: 'status500', official: 'status500' };
    await h.updater.checkForUpdates(true);
    const dir = path.join(tmpRoot, 'case-' + caseNo, 'updates');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, ASSET_NAME + '.part'), DATA.slice(0, 300 * 1024));
    const st = await h.updater.download();
    assert(st.status === 'downloaded', 'status=' + st.status + ' err=' + st.error);
    const file = path.join(dir, ASSET_NAME);
    assert(fs.existsSync(file) && fs.statSync(file).size === DATA.length, '最终文件大小');
  });

  await run('5. 代理返回网页/500 -> 跳过坏源选择可用源', async () => {
    const h = freshHarness();
    server.modes = { m1: 'html', m2: 'status500', official: 'good' };
    await h.updater.checkForUpdates(true);
    const st = await h.updater.download();
    assert(st.status === 'downloaded', 'status=' + st.status + ' err=' + st.error);
  });

  await run('6. 所有源中途断线 -> 保留 .part，重试后继续完成', async () => {
    const h = freshHarness();
    server.modes = { m1: 'drop-always', m2: 'html', official: 'status500' };
    await h.updater.checkForUpdates(true);
    const st1 = await h.updater.download();
    assert(st1.status === 'error', '首次应失败，实际=' + st1.status);
    assert(st1.resume && st1.resume.done > 0, '应保留部分进度，resume=' + JSON.stringify(st1.resume));
    assert(st1.error && st1.error.indexOf('下载更新失败') === 0, '错误文案=' + st1.error);
    const dir = path.join(tmpRoot, 'case-' + caseNo, 'updates');
    assert(fs.existsSync(path.join(dir, ASSET_NAME + '.part')), 'part 文件应保留');
    // 恢复后用正常源继续
    server.modes = { m1: 'good', m2: 'html', official: 'status500' };
    const before = server.requests.length;
    const st2 = await h.updater.download();
    assert(st2.status === 'downloaded', '续传应成功，实际=' + st2.status + ' err=' + st2.error);
    const after = server.requests.slice(before);
    assert(after.some(r => !r.isProbe && /^bytes=[1-9]\d*-\d+$/.test(r.range)), '重试应从断点续传: ' + JSON.stringify(after));
  });

  await run('7. 暂停下载 -> 保留进度；继续下载 -> 断点续传完成', async () => {
    const h = freshHarness();
    server.modes = { m1: 'slow', m2: 'status500', official: 'status500' };
    await h.updater.checkForUpdates(true);
    const dp = h.updater.download();
    const mid = await waitStatus(h.updater, ['downloading'], 5000);
    // 等到有一定进度
    let waited = 0;
    while (h.updater.getState().progress && h.updater.getState().progress.done < 80 * 1024 && waited < 6000) { await wait(60); waited += 60; }
    h.updater.cancel();
    await dp;
    const paused = h.updater.getState();
    assert(paused.status === 'paused', '状态=' + paused.status + ' err=' + paused.error);
    assert(paused.resume && paused.resume.done > 0, 'resume=' + JSON.stringify(paused.resume));
    const dir = path.join(tmpRoot, 'case-' + caseNo, 'updates');
    const partSize = fs.statSync(path.join(dir, ASSET_NAME + '.part')).size;
    assert(partSize === paused.resume.done, 'part 大小与进度一致');
    server.modes = { m1: 'good', m2: 'status500', official: 'status500' };
    const before = server.requests.length;
    const done = await h.updater.download();
    assert(done.status === 'downloaded', '继续下载状态=' + done.status + ' err=' + done.error);
    const after = server.requests.slice(before);
    assert(after.some(r => !r.isProbe && r.range.startsWith('bytes=' + partSize + '-')), '应从暂停位置续传，part=' + partSize + ' req=' + JSON.stringify(after));
  });

  await run('8. 内容损坏 SHA 不匹配 -> 清除坏进度并报错；换好源可重新下载', async () => {
    const h = freshHarness();
    server.modes = { m1: 'corrupt', m2: 'html', official: 'status500' };
    await h.updater.checkForUpdates(true);
    const st = await h.updater.download();
    assert(st.status === 'error', '应失败，实际=' + st.status);
    assert(st.error && st.error.indexOf('SHA-256') >= 0, '应提示校验失败，实际=' + st.error);
    assert(!st.resume, '坏进度应清除，resume=' + JSON.stringify(st.resume));
    const dir = path.join(tmpRoot, 'case-' + caseNo, 'updates');
    assert(!fs.existsSync(path.join(dir, ASSET_NAME + '.part')), '坏 part 应删除');
    server.modes = { m1: 'good', m2: 'html', official: 'status500' };
    const ok = await h.updater.download();
    assert(ok.status === 'downloaded', '重新下载应成功，状态=' + ok.status + ' err=' + ok.error);
  });

  await run('9. 已有完整 .part -> 直接校验并转正，不再重复下载', async () => {
    const h = freshHarness();
    server.modes = { m1: 'good', m2: 'good', official: 'good' };
    await h.updater.checkForUpdates(true);
    const dir = path.join(tmpRoot, 'case-' + caseNo, 'updates');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, ASSET_NAME + '.part'), DATA);
    const before = server.requests.length;
    const st = await h.updater.download();
    assert(st.status === 'downloaded', 'status=' + st.status);
    assert(server.requests.length === before, '不应再发起网络请求');
    assert(fs.existsSync(path.join(dir, ASSET_NAME)), '应转正安装包');
  });

  await run('10. 已下载版本再次检查更新 -> 校验已有安装包，不重新下载', async () => {
    const h = freshHarness();
    server.modes = { m1: 'good', m2: 'good', official: 'good' };
    await h.updater.checkForUpdates(true);
    const st1 = await h.updater.download();
    assert(st1.status === 'downloaded', '首次下载=' + st1.status);
    const before = server.requests.filter(r => !r.isProbe).length;
    const st2 = await h.updater.checkForUpdates(true);
    assert(st2.status === 'downloaded', '再次检查 status=' + st2.status + ' err=' + st2.error);
    const after = server.requests.filter(r => !r.isProbe).length;
    assert(after === before, '不应重新下载');
  });

  await run('11. 启动自动检查 autoDownload=true -> 自动开始下载并完成', async () => {
    const h = freshHarness();
    h.store.update.autoDownload = true;
    server.modes = { m1: 'good', m2: 'good', official: 'good' };
    const st = await h.updater.checkForUpdates(true);
    assert(st.status === 'downloading' || st.status === 'downloaded', '检查后应自动下载，status=' + st.status);
    const done = await h.updater.waitForDownload();
    assert(done.status === 'downloaded', '自动下载完成状态=' + done.status + ' err=' + done.error);
  });

  await run('12. 下载线路已扩充为实测可用源，分块大小为 2 MB', async () => {
    assert(Array.isArray(DEFAULT_MIRRORS) && DEFAULT_MIRRORS.length === 6, '线路数量=' + JSON.stringify(DEFAULT_MIRRORS));
    assert(DEFAULT_MIRRORS[0] === 'https://gh.nxnow.top/', '首选应为实测最快的 gh.nxnow.top');
    ['https://gh.nxnow.top/', 'https://gh.monlor.com/', 'https://github.ednovas.xyz/'].forEach(function (u) {
      assert(DEFAULT_MIRRORS.indexOf(u) >= 0, '应包含新增可用源 ' + u);
    });
    assert(DEFAULT_MIRRORS.indexOf('https://gh-proxy.com/') > 0, '应保留 gh-proxy.com');
    assert(DEFAULT_MIRRORS.indexOf('https://gh-proxy.org/') > 0, '应保留 gh-proxy.org');
    assert(DEFAULT_MIRRORS.indexOf('https://ghproxy.net/') > 0, '应保留 ghproxy.net 兜底');
    const dead = ['ghfast.top', 'github.moeyy.xyz', 'ghproxy.cc', 'ghproxy.cfd', 'slink.ltd', 'gh.h233.eu.org'];
    dead.forEach(function (h) { assert(!DEFAULT_MIRRORS.some(function (x) { return x.indexOf(h) >= 0; }), '不应包含失效源 ' + h); });
    assert(CHUNK_BYTES === 2 * 1024 * 1024, 'CHUNK_BYTES=' + CHUNK_BYTES);
  });

  await run('13. 浏览器下载兜底入口返回可用的镜像安装包地址', async () => {
    const h = freshHarness();
    await h.updater.checkForUpdates(true);
    let opened = null;
    h.shell.openExternal = async (u) => { opened = u; };
    const ok = await h.handlers['update:openDownload']();
    assert(ok === true, 'openDownload 应返回 true');
    assert(opened && opened.startsWith(`http://127.0.0.1:${server.port}/m1/`) && opened.endsWith('/' + ASSET_NAME), '应返回首个镜像的安装包地址，实际=' + opened);
  });

  await run('14. Chromium 通道失败时，Node 通道自动接管检查与下载', async () => {
    const dir = path.join(tmpRoot, 'case-' + (++caseNo));
    fs.mkdirSync(dir, { recursive: true });
    server.modes = { m1: 'good', m2: 'good', official: 'good' };
    server.dropped = {};
    server.probeDelay = { m1: 0, m2: 0, official: 0 };
    server.requests = [];
    const h = makeHarness(server, dir, mirrors, { netFetch: async () => { throw new Error('net::ERR_PROXY_CONNECTION_FAILED'); } });
    const st = await h.updater.checkForUpdates(true);
    assert(st.status === 'available', 'check via node failed: ' + st.status + ' ' + st.error);
    const done = await h.updater.download();
    assert(done.status === 'downloaded', 'download via node failed: ' + done.status + ' ' + done.error);
  });

  await run('15. Node 通道 fetch failed 时，Chromium 通道自动接管检查与下载', async () => {
    const dir = path.join(tmpRoot, 'case-' + (++caseNo));
    fs.mkdirSync(dir, { recursive: true });
    server.modes = { m1: 'good', m2: 'good', official: 'good' };
    server.dropped = {};
    server.probeDelay = { m1: 0, m2: 0, official: 0 };
    server.requests = [];
    const realFetch = global.fetch;
    const h = makeHarness(server, dir, mirrors, { netFetch: (u, init) => realFetch(u, init) });
    global.fetch = async () => { throw new TypeError('fetch failed'); };
    try {
      const st = await h.updater.checkForUpdates(true);
      assert(st.status === 'available', 'check via chromium failed: ' + st.status + ' ' + st.error);
      const done = await h.updater.download();
      assert(done.status === 'downloaded', 'download via chromium failed: ' + done.status + ' ' + done.error);
    } finally {
      global.fetch = realFetch;
    }
  });

  await run('16. 网络完全不可用时使用上次检查缓存，不显示检查失败', async () => {
    const dir = path.join(tmpRoot, 'case-' + (++caseNo));
    fs.mkdirSync(dir, { recursive: true });
    server.modes = { m1: 'good', m2: 'good', official: 'good' };
    server.dropped = {};
    server.probeDelay = { m1: 0, m2: 0, official: 0 };
    server.requests = [];
    const h = makeHarness(server, dir, mirrors);
    const first = await h.updater.checkForUpdates(true);
    assert(first.status === 'available' && !first.fromCache, '首次检查应来自网络: ' + first.status);
    const prevManifest = process.env.ASTRO_UPDATE_MANIFEST;
    process.env.ASTRO_UPDATE_MANIFEST = 'http://127.0.0.1:1/manifest.json';
    try {
      const cached = await h.updater.checkForUpdates(true);
      assert(cached.status === 'available', '缓存回退状态=' + cached.status + ' ' + cached.error);
      assert(cached.fromCache === true, 'fromCache 应为 true');
      assert(cached.latestVersion === VERSION, '缓存版本=' + cached.latestVersion);
    } finally {
      process.env.ASTRO_UPDATE_MANIFEST = prevManifest;
    }
  });

  function winInstallHarness(opts) {
    opts = opts || {};
    const dir = path.join(tmpRoot, 'case-' + (++caseNo));
    fs.mkdirSync(dir, { recursive: true });
    server.modes = { m1: 'good', m2: 'good', official: 'good' };
    server.dropped = {};
    server.probeDelay = { m1: 0, m2: 0, official: 0 };
    server.requests = [];
    const calls = [];
    let quitResolve = null;
    const quitPromise = new Promise(function (resolve) { quitResolve = resolve; });
    const installDeps = {
      platform: 'win32',
      isPackaged: true,
      now: function () { return 1767200000000; },
      launchTimeoutMs: opts.launchTimeoutMs || 1500,
      pollIntervalMs: opts.pollIntervalMs || 25,
      quit: function () { quitResolve(true); },
      execFileSync: function (cmd, args) {
        calls.push({ cmd: cmd, args: args.slice() });
        if (cmd === 'reg') return Buffer.from('');
        if (cmd === 'schtasks.exe') {
          const action = args[0];
          if (action === '/Create' && opts.failCreate) throw new Error('拒绝访问');
          if (action === '/Run') {
            if (!opts.noBeacon) {
              const job = JSON.parse(fs.readFileSync(path.join(dir, 'updates', 'install-job.json'), 'utf8'));
              fs.writeFileSync(job.beacon, new Date().toISOString(), 'utf8');
            }
            return '';
          }
          if (action === '/Delete') return '';
          return '';
        }
        return Buffer.from('');
      }
    };
    const h = makeHarness(server, dir, mirrors, { installDeps: installDeps });
    return Object.assign(h, { dir, calls, quitPromise, installDeps });
  }
  async function downloadReady(h) {
    await h.updater.checkForUpdates(true);
    const st = await h.updater.download();
    assert(st.status === 'downloaded', '下载状态=' + st.status + ' err=' + st.error);
    return st;
  }

  await run('17. 自动安装改由无终端计划任务助手启动可见安装向导，确认助手就绪后才退出应用', async () => {
    const sample = buildInstallHelperScript({
      pid: process.pid, setup: String.raw`C:\Users\a b\Setup.exe`, exe: String.raw`C:\Users\a b\星阅.exe`, exeName: '星阅.exe',
      installDir: String.raw`C:\Users\a b`, log: String.raw`C:\Users\a b\install.log`, beacon: String.raw`C:\Users\a b\b`, cancel: String.raw`C:\Users\a b\c`,
      go: String.raw`C:\Users\a b\g`, taskName: 'AstroReadUpdate-test'
    });
    assert(sample.indexOf('ProcessAlive(APP_PID)') >= 0, '助手应等待旧进程退出');
    assert(sample.indexOf('go flag missing') >= 0, '助手应校验安装确认标记');
    assert(sample.indexOf('installer exit code') >= 0, '助手应记录安装程序退出码');
    assert(sample.indexOf('Chr(34) & SETUP_PATH & Chr(34) & " /D=" & INSTALL_DIR') >= 0 && sample.indexOf('sh.Run(cmd, 1, True)') >= 0, '助手应以可见安装向导启动安装程序并沿用原安装目录');
    assert(sample.indexOf('/S') < 0, '不再静默安装');
    assert(sample.indexOf('RunApp') >= 0 && sample.indexOf('sh.Run Chr(34) & CurrentExePath() & Chr(34), 1, False') >= 0, '助手应重新启动星阅');
    assert(sample.indexOf('HKCU\\Software\\AstroRead\\InstallDir') >= 0, '助手应从注册表读取安装后的程序目录');
    assert(sample.indexOf('WScript.Shell') >= 0 && sample.indexOf('powershell') < 0, '助手应为 VBS，不经过 PowerShell 终端');
    assert(sample.indexOf(String.raw`winmgmts:\\.\root\cimv2`) >= 0, '助手应使用 WMI 检查旧进程');
    const cmd = buildInstallTaskCommand('C:\\Windows\\System32\\wscript.exe', 'C:\\Users\\a b\\星阅\\updates\\install-helper.vbs');
    assert(cmd.indexOf('wscript.exe') > 0 && cmd.indexOf('//B //Nologo') > 0 && cmd.indexOf('install-helper.vbs') > 0, '任务命令应经 wscript 无终端启动: ' + cmd);
    assert(cmd.indexOf('powershell') < 0 && cmd.indexOf('cmd.exe') < 0, '任务命令不应出现控制台宿主');
    const h = winInstallHarness();
    await downloadReady(h);
    const r = await h.handlers['update:install']();
    assert(r && r.ok === true, 'install 应返回 ok: ' + JSON.stringify(r));
    const quit = await Promise.race([h.quitPromise.then(function () { return true; }), wait(1500).then(function () { return false; })]);
    assert(quit, '助手就绪后应调用 quit');
    const create = h.calls.find(function (c) { return c.cmd === 'schtasks.exe' && c.args[0] === '/Create'; });
    assert(create, '应创建计划任务');
    const trIdx = create.args.indexOf('/TR');
    assert(trIdx > 0 && create.args[trIdx + 1].indexOf('wscript.exe') > 0 && create.args[trIdx + 1].indexOf('install-helper.vbs') > 0, '任务命令应经 wscript 指向 VBS 助手: ' + JSON.stringify(create.args));
    assert(create.args.indexOf('/RL') > 0 && create.args.indexOf('LIMITED') > 0, '任务应以普通权限运行');
    assert(h.calls.some(function (c) { return c.cmd === 'schtasks.exe' && c.args[0] === '/Run'; }), '应运行计划任务');
    const helper = fs.readFileSync(path.join(h.dir, 'updates', 'install-helper.vbs'), 'utf16le');
    assert(helper.charCodeAt(0) === 0xFEFF && helper.indexOf('SETUP_PATH') > 0 && helper.indexOf(h.dir) > 0, 'VBS 助手应是带 BOM 的 UTF-16LE 并内嵌路径');
    const job = JSON.parse(fs.readFileSync(path.join(h.dir, 'updates', 'install-job.json'), 'utf8'));
    assert(job.pid === process.pid && job.taskName && job.go && job.cancel && job.beacon, 'job 配置完整');
    assert(job.mode === 'gui' && job.setupArgs === '' && job.installDir === h.dir, '安装模式应为可见 GUI 向导，不再传 /S: ' + JSON.stringify(job));
    assert(fs.existsSync(job.go), '就绪后应写 go 标记');
    const log = fs.readFileSync(path.join(h.dir, 'updates', 'install.log'), 'utf8');
    assert(log.indexOf('launching update task') > 0 && log.indexOf('helper started') > 0, 'install.log 应记录启动过程');
  });

  await run('18. 计划任务创建失败 -> 不退出，恢复 downloaded 并提示错误', async () => {
    const h = winInstallHarness({ failCreate: true });
    await downloadReady(h);
    let quitCalled = false;
    h.installDeps.quit = function () { quitCalled = true; };
    const r = await h.handlers['update:install']();
    assert(r && r.ok === false && r.error.indexOf('启动安装程序失败') === 0, '应返回启动失败: ' + JSON.stringify(r));
    assert(h.updater.getState().status === 'downloaded', '应恢复 downloaded，避免应用消失');
    await wait(450);
    assert(!quitCalled, '任务创建失败时绝对不能退出应用');
  });

  await run('19. 安装助手超时未就绪 -> 写取消标记、删除任务、恢复应用', async () => {
    const h = winInstallHarness({ noBeacon: true, launchTimeoutMs: 180, pollIntervalMs: 20 });
    await downloadReady(h);
    let quitCalled = false;
    h.installDeps.quit = function () { quitCalled = true; };
    const r = await h.handlers['update:install']();
    assert(r && r.ok === false && r.error.indexOf('后台安装任务没有启动') === 0, '应提示后台任务未启动: ' + JSON.stringify(r));
    assert(h.updater.getState().status === 'downloaded', '应恢复 downloaded');
    assert(fs.existsSync(path.join(h.dir, 'updates', 'install-cancelled.flag')), '应写入取消标记');
    assert(h.calls.some(function (c) { return c.cmd === 'schtasks.exe' && c.args[0] === '/Delete'; }), '应删除残留计划任务');
    await wait(450);
    assert(!quitCalled, '助手未就绪时绝对不能退出应用');
  });

  await run('20. 清单备用直链 altUrls -> 优先高速直连并 4 路并发分段下载', async () => {
    const bigName = ASSET_NAME;
    const bigData = Buffer.concat([Buffer.from('MZ'), crypto.randomBytes(9 * 1024 * 1024 - 2)]);
    const bigSha = crypto.createHash('sha256').update(bigData).digest('hex');
    const bs = { reqs: [], active: 0, maxActive: 0, slowMs: 0 };
    const bigServer = http.createServer((req, res) => {
      const u = req.url.split('?')[0];
      const port = bigServer.address().port;
      if (u === '/manifest-big.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          version: VERSION, tag: 'v' + VERSION, title: 'big', publishedAt: '2027-01-02T00:00:00Z',
          releaseUrl: `https://github.com/wang-stares/astroread/releases/tag/v${VERSION}`, notes: 'big',
          mirrors: [],
          asset: {
            name: bigName, url: `http://127.0.0.1:${port}/official/${bigName}`,
            altUrls: ['https://evil.example.com/Stealer.exe', `http://127.0.0.1:${port}/direct/${bigName}`],
            size: bigData.length, sha256: bigSha
          }
        }));
        return;
      }
      if (u.startsWith('/official/')) { res.writeHead(500); res.end('bad'); return; }
      if (!u.startsWith('/direct/')) { res.writeHead(404); res.end('nf'); return; }
      const range = req.headers.range || '';
      const m = /^bytes=(\d+)-(\d+)$/.exec(range);
      if (!m) { res.writeHead(400); res.end(); return; }
      const start = Number(m[1]), end = Math.min(Number(m[2]), bigData.length - 1);
      const payload = bigData.slice(start, end + 1);
      res.writeHead(206, {
        'Content-Type': 'application/octet-stream', 'Content-Length': payload.length,
        'Content-Range': `bytes ${start}-${end}/${bigData.length}`
      });
      if (start === 0 && end === 32767) { res.end(payload); return; }
      bs.reqs.push({ range, start, end });
      bs.active++;
      if (bs.active > bs.maxActive) bs.maxActive = bs.active;
      let pos = 0;
      const step = () => {
        if (res.destroyed) { bs.active--; return; }
        if (pos >= payload.length) { res.end(); bs.active--; return; }
        const next = Math.min(pos + 64 * 1024, payload.length);
        res.write(payload.slice(pos, next));
        pos = next;
        if (bs.slowMs > 0) setTimeout(step, bs.slowMs);
        else setImmediate(step);
      };
      step();
    });
    await new Promise(resolve => bigServer.listen(0, '127.0.0.1', resolve));
    const port = bigServer.address().port;
    const prevManifest = process.env.ASTRO_UPDATE_MANIFEST;
    process.env.ASTRO_UPDATE_MANIFEST = `http://127.0.0.1:${port}/manifest-big.json`;
    try {
      const dir = path.join(tmpRoot, 'case-' + (++caseNo));
      fs.mkdirSync(dir, { recursive: true });
      const h = makeHarness(server, dir, mirrors);
      const st = await h.updater.checkForUpdates(true);
      assert(st.status === 'available', 'check status=' + st.status + ' err=' + st.error);
      let opened = null;
      h.shell.openExternal = async (u) => { opened = u; };
      await h.handlers['update:openDownload']();
      assert(opened === `http://127.0.0.1:${port}/direct/${bigName}`, '应过滤非法直链并优先返回合法备用直链，实际=' + opened);
      const done = await h.updater.download();
      assert(done.status === 'downloaded', '下载状态=' + done.status + ' err=' + done.error);
      const file = path.join(dir, 'updates', bigName);
      assert(fs.existsSync(file) && crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') === bigSha, '合并后的文件内容不符');
      assert(bs.maxActive >= 2, '应发生多线程并发下载，实际并发=' + bs.maxActive);
      assert(bs.reqs.length >= 5, '9MB 应拆成 5 个 2MB 分块请求，实际=' + bs.reqs.length);
      assert(!fs.existsSync(path.join(dir, 'updates', bigName + '.chunks')), '完成后应清理分块目录');
    } finally {
      process.env.ASTRO_UPDATE_MANIFEST = prevManifest;
      await new Promise(resolve => bigServer.close(resolve));
    }
  });

  await run('21. 多线程分段下载暂停 -> 已完成分块保留，继续只补缺失分块', async () => {
    const bigName = ASSET_NAME;
    const bigData = Buffer.concat([Buffer.from('MZ'), crypto.randomBytes(12 * 1024 * 1024 - 2)]);
    const bigSha = crypto.createHash('sha256').update(bigData).digest('hex');
    const bs = { reqs: [], slowMs: 25 };
    const bigServer = http.createServer((req, res) => {
      const u = req.url.split('?')[0];
      const port = bigServer.address().port;
      if (u === '/manifest-big.json') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          version: VERSION, tag: 'v' + VERSION, title: 'big', publishedAt: '2027-01-02T00:00:00Z',
          releaseUrl: `https://github.com/wang-stares/astroread/releases/tag/v${VERSION}`, notes: 'big', mirrors: [],
          asset: { name: bigName, url: `http://127.0.0.1:${port}/official/${bigName}`, altUrls: [`http://127.0.0.1:${port}/direct/${bigName}`], size: bigData.length, sha256: bigSha }
        }));
        return;
      }
      if (u.startsWith('/official/')) { res.writeHead(500); res.end('bad'); return; }
      if (!u.startsWith('/direct/')) { res.writeHead(404); res.end('nf'); return; }
      const range = req.headers.range || '';
      const m = /^bytes=(\d+)-(\d+)$/.exec(range);
      if (!m) { res.writeHead(400); res.end(); return; }
      const start = Number(m[1]), end = Math.min(Number(m[2]), bigData.length - 1);
      const payload = bigData.slice(start, end + 1);
      res.writeHead(206, {
        'Content-Type': 'application/octet-stream', 'Content-Length': payload.length,
        'Content-Range': `bytes ${start}-${end}/${bigData.length}`
      });
      if (start === 0 && end === 32767) { res.end(payload); return; }
      bs.reqs.push({ range, start, end });
      let pos = 0;
      const step = () => {
        if (res.destroyed) return;
        if (pos >= payload.length) { res.end(); return; }
        const next = Math.min(pos + 64 * 1024, payload.length);
        res.write(payload.slice(pos, next));
        pos = next;
        if (bs.slowMs > 0) setTimeout(step, bs.slowMs); else setImmediate(step);
      };
      step();
    });
    await new Promise(resolve => bigServer.listen(0, '127.0.0.1', resolve));
    const port = bigServer.address().port;
    const prevManifest = process.env.ASTRO_UPDATE_MANIFEST;
    process.env.ASTRO_UPDATE_MANIFEST = `http://127.0.0.1:${port}/manifest-big.json`;
    try {
      const dir = path.join(tmpRoot, 'case-' + (++caseNo));
      fs.mkdirSync(dir, { recursive: true });
      const h = makeHarness(server, dir, mirrors);
      await h.updater.checkForUpdates(true);
      const chunksDir = path.join(dir, 'updates', bigName + '.chunks');
      const dp = h.updater.download();
      const endWait = Date.now() + 12000;
      let completeCount = 0;
      while (Date.now() < endWait) {
        try {
          completeCount = fs.readdirSync(chunksDir).filter(n => /^\d+$/.test(n)).length;
        } catch (e) { completeCount = 0; }
        if (completeCount >= 1 && completeCount < 6) break;
        await wait(25);
      }
      assert(completeCount >= 1 && completeCount < 6, '应在部分分块完成时暂停，complete=' + completeCount);
      h.updater.cancel();
      await dp;
      const paused = h.updater.getState();
      assert(paused.status === 'paused', '暂停状态=' + paused.status + ' err=' + paused.error);
      assert(paused.resume && paused.resume.done >= completeCount * CHUNK_BYTES, '暂停进度应包含已完成分块: ' + JSON.stringify(paused.resume));
      const doneChunks = fs.readdirSync(chunksDir).filter(n => /^\d+$/.test(n)).map(Number);
      const doneRanges = doneChunks.map(i => [i * CHUNK_BYTES, Math.min(bigData.length, (i + 1) * CHUNK_BYTES) - 1]);
      const before = bs.reqs.length;
      bs.slowMs = 0;
      const ok = await h.updater.download();
      assert(ok.status === 'downloaded', '继续下载状态=' + ok.status + ' err=' + ok.error);
      const afterReqs = bs.reqs.slice(before);
      afterReqs.forEach(function (r) {
        doneRanges.forEach(function (dr) {
          assert(r.end < dr[0] || r.start > dr[1], '不应重复请求已完成分块 ' + JSON.stringify(dr) + '，实际请求=' + r.range);
        });
      });
      const file = path.join(dir, 'updates', bigName);
      assert(crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') === bigSha, '续传合并后的文件内容不符');
    } finally {
      process.env.ASTRO_UPDATE_MANIFEST = prevManifest;
      await new Promise(resolve => bigServer.close(resolve));
    }
  });

  await server.close();
  try { fs.rmSync(tmpRoot, { recursive: true, force: true }); } catch (e) {}
  const failed = results.filter(r => !r.ok);
  console.log('\n[test-updater] 通过 ' + (results.length - failed.length) + '/' + results.length);
  if (failed.length) {
    console.log('FAILED_LIST', failed.map(f => f.name));
    process.exit(1);
  }
})().catch(async e => {
  console.error(e);
  try { if (server) await server.close(); } catch (e2) {}
  process.exit(1);
});
