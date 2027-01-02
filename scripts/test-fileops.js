#!/usr/bin/env node
/* 文件操作核心（重命名 / 移动 / 回收站 / 永久删除）单元测试：node scripts/test-fileops.js */
'use strict';
const assert = require('assert');
const fsp = require('fs').promises;
const fs = require('fs');
const os = require('os');
const path = require('path');
const F = require('../src/main/fileops.js');

let passed = 0;
async function check(name, fn) {
  try { await fn(); passed++; console.log('ok ' + name); }
  catch (e) { console.error('FAIL ' + name + '\n ' + (e && (e.stack || e.message) || e)); process.exitCode = 1; throw e; }
}
async function exists(p) { try { await fsp.lstat(p); return true; } catch (e) { return false; } }
async function write(p, text) { await fsp.mkdir(path.dirname(p), { recursive: true }); await fsp.writeFile(p, text, 'utf8'); }
async function read(p) { return fsp.readFile(p, 'utf8'); }

(async function main() {
  const root = await fsp.mkdtemp(path.join(os.tmpdir(), 'astroread-fileops-'));
  const work = path.join(root, '工作');
  const dest = path.join(root, '目标');
  const trashDir = path.join(root, '模拟回收站');
  await fsp.mkdir(work, { recursive: true });
  await fsp.mkdir(dest, { recursive: true });
  await fsp.mkdir(trashDir, { recursive: true });

  await check('validate-name', async function () {
    for (const bad of ['', '   ', '.', '..', 'a/b.txt', 'a\\b.txt', 'a:b', 'a*b', 'a?b', 'a<b', 'a>b', 'a|b', 'a\u0001b', '结尾.', 'CON', 'con.txt', 'COM1', 'lpt9.doc', 'a'.repeat(256)]) {
      const r = F.validateName(bad);
      assert.strictEqual(r.ok, false, 'should reject ' + JSON.stringify(bad));
    }
    assert.deepStrictEqual(F.validateName('  报告 2027.docx  '), { ok: true, name: '报告 2027.docx' });
    assert.deepStrictEqual(F.validateName('结尾 '), { ok: true, name: '结尾' });
    assert.strictEqual(F.validateName('.env').ok, true);
    assert.strictEqual(F.validateName('a.b.c').ok, true);
    assert.strictEqual(F.validateName('绘图-最终版（修订）.dwg').ok, true);
  });

  await check('rename-file', async function () {
    const src = path.join(work, '旧名字.txt');
    await write(src, 'hello-重命名');
    const r = await F.renameEntry(src, '新 名字.txt');
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.path, path.join(work, '新 名字.txt'));
    assert.strictEqual(r.oldPath, src);
    assert.strictEqual(await exists(src), false);
    assert.strictEqual(await read(r.path), 'hello-重命名');
    const same = await F.renameEntry(r.path, '新 名字.txt');
    assert.strictEqual(same.ok, true);
    assert.strictEqual(same.unchanged, true);
  });

  await check('rename-rejects-traversal-and-conflict', async function () {
    const src = path.join(work, '旧名字.txt');
    await write(src, 'A');
    await write(path.join(work, '已有.txt'), 'B');
    await write(path.join(work, '外.txt'), 'OUT');
    const bad = await F.renameEntry(src, '../外.txt');
    assert.strictEqual(bad.ok, false);
    assert.strictEqual(bad.code, 'invalid-name');
    assert.strictEqual(await exists(path.join(root, '外.txt')), false);
    assert.strictEqual(await read(path.join(work, '外.txt')), 'OUT');
    const conflict = await F.renameEntry(src, '已有.txt');
    assert.strictEqual(conflict.ok, false);
    assert.strictEqual(conflict.code, 'exists');
    assert.strictEqual(await read(src), 'A');
    assert.strictEqual(await read(path.join(work, '已有.txt')), 'B');
    const missing = await F.renameEntry(path.join(work, '不存在.txt'), 'x.txt');
    assert.strictEqual(missing.ok, false);
    assert.strictEqual(missing.code, 'ENOENT');
    if (process.platform !== 'win32' && process.platform !== 'darwin') {
      await write(path.join(work, 'case.txt'), 'lower');
      await write(path.join(work, 'Case.txt'), 'upper');
      const caseConflict = await F.renameEntry(path.join(work, 'case.txt'), 'Case.txt');
      assert.strictEqual(caseConflict.ok, false);
      assert.strictEqual(caseConflict.code, 'exists');
      assert.strictEqual(await read(path.join(work, 'Case.txt')), 'upper');
    }
  });

  await check('rename-folder', async function () {
    const dir = path.join(work, '旧文件夹');
    await write(path.join(dir, '里面.txt'), 'inside');
    const r = await F.renameEntry(dir, '新文件夹');
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.isDir, true);
    assert.strictEqual(await exists(dir), false);
    assert.strictEqual(await read(path.join(work, '新文件夹', '里面.txt')), 'inside');
  });

  await check('move-file-and-folder', async function () {
    const f = path.join(work, '移动我.txt');
    await write(f, 'move-file');
    const r = await F.moveEntry(f, dest);
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.path, path.join(dest, '移动我.txt'));
    assert.strictEqual(await exists(f), false);
    assert.strictEqual(await read(r.path), 'move-file');
    const d = path.join(work, '移动目录');
    await write(path.join(d, '子目录', 'a.txt'), 'folder-move');
    const r2 = await F.moveEntry(d, dest);
    assert.strictEqual(r2.ok, true, JSON.stringify(r2));
    assert.strictEqual(r2.isDir, true);
    assert.strictEqual(await exists(d), false);
    assert.strictEqual(await read(path.join(dest, '移动目录', '子目录', 'a.txt')), 'folder-move');
  });

  await check('move-guards-same-collision-and-into-self', async function () {
    const a = path.join(work, '保留.txt');
    await write(a, 'A');
    const same = await F.moveEntry(a, work);
    assert.strictEqual(same.ok, false);
    assert.strictEqual(same.code, 'same');
    await write(path.join(dest, '保留.txt'), 'DEST');
    const conflict = await F.moveEntry(a, dest);
    assert.strictEqual(conflict.ok, false);
    assert.strictEqual(conflict.code, 'exists');
    assert.strictEqual(await read(a), 'A');
    assert.strictEqual(await read(path.join(dest, '保留.txt')), 'DEST');
    const dir = path.join(work, '父目录');
    await fsp.mkdir(path.join(dir, '子目录'), { recursive: true });
    const intoSelf = await F.moveEntry(dir, dir);
    assert.strictEqual(intoSelf.ok, false);
    assert.strictEqual(intoSelf.code, 'into-self');
    const intoChild = await F.moveEntry(dir, path.join(dir, '子目录'));
    assert.strictEqual(intoChild.ok, false);
    assert.strictEqual(intoChild.code, 'into-self');
    const noDest = await F.moveEntry(a, path.join(work, '没有这个目录'));
    assert.strictEqual(noDest.ok, false);
    assert.strictEqual(noDest.code, 'no-dest');
    const notDir = await F.moveEntry(a, a);
    assert.strictEqual(notDir.ok, false);
    assert.strictEqual(notDir.code, 'not-dir');
    assert.strictEqual(await exists(a), true);
  });

  await check('move-cross-device-fallback', async function () {
    const shmRoot = path.join('/dev/shm', 'astroread-fileops-' + process.pid + '-' + Date.now());
    const srcStat = await fsp.stat(root);
    let shmStat = null;
    try { shmStat = await fsp.stat('/dev/shm'); } catch (e) {}
    if (!shmStat || shmStat.dev === srcStat.dev) { console.log('skip cross-device (same device)'); return; }
    await fsp.mkdir(shmRoot, { recursive: true });
    try {
      const f = path.join(work, '跨盘文件.txt');
      await write(f, 'cross-device-file');
      const r = await F.moveEntry(f, shmRoot);
      assert.strictEqual(r.ok, true, JSON.stringify(r));
      assert.strictEqual(r.method, 'copy');
      assert.strictEqual(await exists(f), false);
      assert.strictEqual(await read(path.join(shmRoot, '跨盘文件.txt')), 'cross-device-file');
      const d = path.join(work, '跨盘目录');
      await write(path.join(d, '嵌套', 'b.txt'), 'cross-device-dir');
      const r2 = await F.moveEntry(d, shmRoot);
      assert.strictEqual(r2.ok, true, JSON.stringify(r2));
      assert.strictEqual(r2.method, 'copy');
      assert.strictEqual(await exists(d), false);
      assert.strictEqual(await read(path.join(shmRoot, '跨盘目录', '嵌套', 'b.txt')), 'cross-device-dir');
    } finally { await fsp.rm(shmRoot, { recursive: true, force: true }); }
  });

  await check('trash-entry-with-shell', async function () {
    const fakeShell = { trashItem: async function (p) { const to = path.join(trashDir, path.basename(p)); await fsp.rename(p, to); } };
    const f = path.join(work, '进回收站.txt');
    await write(f, 'trash');
    const r = await F.trashEntry(f, fakeShell);
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(r.method, 'trash');
    assert.strictEqual(await exists(f), false);
    assert.strictEqual(await read(path.join(trashDir, '进回收站.txt')), 'trash');
    const d = path.join(work, '回收目录');
    await write(path.join(d, 'x.txt'), 'x');
    const r2 = await F.trashEntry(d, fakeShell);
    assert.strictEqual(r2.ok, true, JSON.stringify(r2));
    assert.strictEqual(await exists(d), false);
    const none = await F.trashEntry(path.join(work, '没有.txt'), fakeShell);
    assert.strictEqual(none.ok, false);
    assert.strictEqual(none.code, 'ENOENT');
    const noShell = await F.trashEntry(path.join(trashDir, '进回收站.txt'), null);
    assert.strictEqual(noShell.ok, false);
    assert.strictEqual(noShell.code, 'trash-unavailable');
    const failShell = { trashItem: async function () { throw new Error('trash backend missing'); } };
    const failed = await F.trashEntry(path.join(trashDir, '进回收站.txt'), failShell);
    assert.strictEqual(failed.ok, false);
    assert.strictEqual(failed.code, 'trash-failed');
    assert.ok(failed.error.indexOf('回收站') >= 0);
  });

  await check('delete-permanent-and-root-guard', async function () {
    const f = path.join(work, '永久删除.txt');
    await write(f, 'del');
    const r = await F.deleteEntry(f);
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.strictEqual(await exists(f), false);
    const d = path.join(work, '永久目录');
    await write(path.join(d, 'nested.txt'), 'nested');
    const r2 = await F.deleteEntry(d);
    assert.strictEqual(r2.ok, true, JSON.stringify(r2));
    assert.strictEqual(await exists(d), false);
    const rootDir = path.parse(work).root;
    assert.strictEqual((await F.deleteEntry(rootDir)).code, 'protected');
    assert.strictEqual((await F.trashEntry(rootDir, { trashItem: async function () {} })).code, 'protected');
    const missing = await F.deleteEntry(path.join(work, '不存在.txt'));
    assert.strictEqual(missing.ok, false);
    assert.strictEqual(missing.code, 'ENOENT');
  });

  await fsp.rm(root, { recursive: true, force: true });
  console.log('FILEOPS_UNIT_PASS ' + passed);
})().catch(async function (e) {
  console.error('FILEOPS_UNIT_FAIL', e && e.message || e);
  process.exitCode = 1;
});
