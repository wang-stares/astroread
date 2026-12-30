#!/usr/bin/env node
/* 生成应用内更新检查用的发布清单 dist/AstroRead-update.json
 * 用法：node scripts/make-update-manifest.js <发布公告 Markdown 文件> [发布时间 ISO]
 * 需先运行 npm run pack:all 生成安装程序。 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const pkg = require('../package.json');
const { DEFAULT_MIRRORS } = require('../src/main/updater.js');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const VERSION = pkg.version;
const SETUP_NAME = `AstroRead-${VERSION}-Windows-x64-Setup.exe`;
const SETUP_PATH = path.join(DIST, SETUP_NAME);
const REPO = 'wang-stares/astroread';
const TAG = `v${VERSION}`;

function main() {
  const notesFile = process.argv[2];
  if (!notesFile) throw new Error('请传入发布公告 Markdown 文件路径');
  if (!fs.existsSync(notesFile)) throw new Error('找不到发布公告文件：' + notesFile);
  if (!fs.existsSync(SETUP_PATH)) throw new Error('找不到安装程序：' + SETUP_PATH + '（请先运行 npm run pack:all）');
  const notes = fs.readFileSync(notesFile, 'utf8');
  const data = fs.readFileSync(SETUP_PATH);
  const sha = crypto.createHash('sha256').update(data).digest('hex');
  const publishedAt = process.argv[3] || new Date().toISOString();
  const isPrerelease = String(VERSION).split('.')[0] === '0';
  const manifest = {
    schema: 1,
    version: VERSION,
    tag: TAG,
    title: `星阅 AstroRead ${TAG}${isPrerelease ? '（预览版）' : ''}`,
    publishedAt: publishedAt,
    releaseUrl: `https://github.com/${REPO}/releases/tag/${TAG}`,
    notes: notes,
    mirrors: DEFAULT_MIRRORS.slice(),
    asset: {
      name: SETUP_NAME,
      url: `https://github.com/${REPO}/releases/download/${TAG}/${encodeURIComponent(SETUP_NAME)}`,
      size: data.length,
      sha256: sha
    }
  };
  const out = path.join(DIST, 'AstroRead-update.json');
  fs.writeFileSync(out, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  const mainOut = path.join(path.resolve(ROOT, '..'), 'AstroRead-update.json');
  fs.copyFileSync(out, mainOut);
  const feedDir = path.join(ROOT, 'update');
  fs.mkdirSync(feedDir, { recursive: true });
  const feedOut = path.join(feedDir, 'AstroRead-update.json');
  fs.copyFileSync(out, feedOut);
  console.log('[make-update-manifest]', out);
  console.log('[make-update-manifest]', feedOut);
  console.log('[make-update-manifest]', SETUP_NAME, data.length, 'bytes', sha);
}
try { main(); } catch (e) { console.error('[make-update-manifest] 失败:', e.message || e); process.exit(1); }
