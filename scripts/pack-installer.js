#!/usr/bin/env node
/* 用 NSIS 把 dist/星阅-AstroRead-<version>-Windows-x64 打成 Windows 安装程序
 * 需要先运行 `node scripts/pack-win.js` 生成 dist 目录。
 * makensis 查找顺序：环境变量 MAKENSIS → PATH → 常见安装位置 */
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = require(path.join(ROOT, 'package.json'));
const VERSION = pkg.version;
const APP_DIR_NAME = `星阅-AstroRead-${VERSION}-Windows-x64`;
const SOURCE_DIR = path.join(DIST, APP_DIR_NAME);
const OUT_NAME = `AstroRead-${VERSION}-Windows-x64-Setup.exe`;
const OUT_FILE = path.join(DIST, OUT_NAME);
const ICON_FILE = path.join(ROOT, 'assets', 'icon.ico');
const NSI_FILE = path.join(__dirname, 'installer.nsi');

function log() { console.log('[pack-installer]', ...arguments); }

function findMakensis() {
  const candidates = [];
  if (process.env.MAKENSIS) candidates.push(process.env.MAKENSIS);
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files (x86)\\NSIS\\makensis.exe',
      'C:\\Program Files\\NSIS\\makensis.exe'
    );
  } else {
    candidates.push('/usr/bin/makensis', '/usr/local/bin/makensis');
  }
  candidates.push('makensis');
  for (const c of candidates) {
    try {
      if (c === 'makensis' || fs.existsSync(c)) return c;
    } catch (e) {}
  }
  return null;
}

function main() {
  const t0 = Date.now();
  if (!fs.existsSync(path.join(SOURCE_DIR, '星阅.exe'))) {
    throw new Error('找不到 ' + SOURCE_DIR + '，请先运行 node scripts/pack-win.js');
  }
  if (!fs.existsSync(ICON_FILE)) throw new Error('找不到图标：' + ICON_FILE);
  const makensis = findMakensis();
  if (!makensis) {
    throw new Error('找不到 makensis（NSIS 3）。请安装 NSIS，或设置环境变量 MAKENSIS 指向 makensis / makensis.exe。');
  }
  if (fs.existsSync(OUT_FILE)) fs.rmSync(OUT_FILE, { force: true });
  log('makensis:', makensis);
  log('源目录:', SOURCE_DIR);
  log('开始生成安装程序（LZMA 压缩，可能需要 1–3 分钟）…');
  const env = Object.assign({}, process.env);
  if (!env.NSISDIR && makensis !== 'makensis') {
    const guess = path.resolve(path.dirname(makensis), '..');
    if (fs.existsSync(path.join(guess, 'Stubs')) && fs.existsSync(path.join(guess, 'Include'))) env.NSISDIR = guess;
  }
  execFileSync(makensis, [
    '-DPRODUCT_VERSION=' + VERSION,
    '-DSOURCE_DIR=' + SOURCE_DIR,
    '-DOUTFILE=' + OUT_FILE,
    '-DICON_FILE=' + ICON_FILE,
    NSI_FILE,
  ], { cwd: ROOT, stdio: 'inherit', env: env });
  if (!fs.existsSync(OUT_FILE)) throw new Error('makensis 执行结束但未生成安装程序');
  const size = fs.statSync(OUT_FILE).size;
  log('安装程序:', OUT_FILE, (size / 1024 / 1024).toFixed(1) + ' MB');

  // 复制到主项目目录，方便直接交付
  const mainDir = path.resolve(ROOT, '..');
  const mainOut = path.join(mainDir, OUT_NAME);
  fs.copyFileSync(OUT_FILE, mainOut);
  log('已复制到主项目目录:', mainOut);
  log('完成，用时', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}

try { main(); } catch (e) { console.error('[pack-installer] 失败:', e.message || e); process.exit(1); }