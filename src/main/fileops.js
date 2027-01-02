/* 星阅 AstroRead — 本地文件操作（重命名 / 移动 / 回收站与永久删除）
 * 只对明确传入的项目及其同级目标操作：名称重新校验、拒绝覆盖同名项目、禁止把文件夹移进自身。 */
'use strict';
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const IS_WIN = process.platform === 'win32';

const INVALID_CHARS = /[<>:"/\\|?*\u0000-\u001f\u007f]/;
const RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
const ERROR_TEXT = {
  ENOENT: '文件或文件夹不存在，可能已被移动或删除',
  EEXIST: '当前文件夹已存在同名项目',
  ENOTEMPTY: '目标文件夹不为空',
  EACCES: '没有权限修改这个项目',
  EPERM: '没有权限修改这个项目，可能正在被其他程序占用',
  EBUSY: '项目正在被其他程序占用，请关闭后重试',
  EINVAL: '名称或目标位置无效',
  ENOSPC: '磁盘空间不足',
  EROFS: '所在磁盘为只读，无法修改',
  EXDEV: '无法跨磁盘直接移动',
  ENAMETOOLONG: '名称过长'
};

function errText(err) {
  const code = err && err.code ? String(err.code) : '';
  if (code && ERROR_TEXT[code]) return ERROR_TEXT[code];
  const msg = err && err.message ? String(err.message) : String(err || '');
  return msg || '操作失败';
}

function fail(err, extra) {
  return Object.assign({ ok: false, code: (err && err.code) || 'error', error: errText(err) }, extra || {});
}

/* 校验单个名称（不允许路径分隔符，不能借重命名把项目挪出当前目录） */
function validateName(raw) {
  if (typeof raw !== 'string') return { ok: false, code: 'invalid-name', error: '名称无效' };
  const name = raw.trim();
  if (!name) return { ok: false, code: 'invalid-name', error: '名称不能为空' };
  if (name === '.' || name === '..') return { ok: false, code: 'invalid-name', error: '名称不能是 . 或 ..' };
  if (INVALID_CHARS.test(name)) {
    if (/[\\/]/.test(name)) return { ok: false, code: 'invalid-name', error: '名称不能包含 / 或 \\' };
    return { ok: false, code: 'invalid-name', error: '名称不能包含 < > : " | ? * 等字符' };
  }
  if (/[. ]$/.test(name)) return { ok: false, code: 'invalid-name', error: '名称不能以空格或句点结尾' };
  if (RESERVED_NAMES.test(name)) return { ok: false, code: 'invalid-name', error: '这是系统保留名称，请换一个名称' };
  if (name.length > 255) return { ok: false, code: 'invalid-name', error: '名称过长（最多 255 个字符）' };
  return { ok: true, name: name };
}

function rootGuard(p) {
  if (path.dirname(p) === p) return { ok: false, code: 'protected', error: '不能修改磁盘根目录' };
  return null;
}

async function lstatOrNull(p) {
  try { return await fsp.lstat(p); } catch (e) {
    if (e && e.code === 'ENOENT') return null;
    throw e;
  }
}

function samePath(a, b) {
  return IS_WIN ? a.toLowerCase() === b.toLowerCase() : a === b;
}

/* 重命名：只允许改同一文件夹内的名称；不覆盖已有项目；Windows 允许仅修改大小写 */
async function renameEntry(oldPath, newName) {
  if (typeof oldPath !== 'string' || !oldPath) return { ok: false, code: 'invalid-path', error: '找不到要重命名的项目' };
  try {
    const src = path.resolve(oldPath);
    const guard = rootGuard(src);
    if (guard) return guard;
    const v = validateName(newName);
    if (!v.ok) return v;
    const name = v.name;
    const srcDir = path.dirname(src);
    const oldName = path.basename(src);
    if (name === oldName) return { ok: true, unchanged: true, oldPath: src, path: src, name: name, oldName: oldName };
    const dest = path.join(srcDir, name);
    if (path.dirname(dest) !== srcDir) return { ok: false, code: 'invalid-name', error: '名称不能包含路径' };
    let st;
    try { st = await fsp.lstat(src); } catch (e) { return fail(e); }
    const existing = await lstatOrNull(dest);
    if (existing) {
      /* 不比较 inode：部分虚拟/网络文件系统会返回超过 2^53 的 inode，JS Number 精度丢失后会误判成同一文件。
       * 只有 Windows / macOS 的大小写不敏感文件系统允许仅修改大小写；其它情况一律视为同名冲突，绝不覆盖。 */
      const caseOnly = (IS_WIN || process.platform === 'darwin') && dest.toLowerCase() === src.toLowerCase();
      if (!caseOnly) return { ok: false, code: 'exists', error: '当前文件夹已存在「' + name + '」' };
    }
    await fsp.rename(src, dest);
    return { ok: true, oldPath: src, path: dest, name: name, oldName: oldName, isDir: st.isDirectory() };
  } catch (e) { return fail(e); }
}

/* 移动：目标必须是已存在的文件夹；不允许覆盖、不允许移动进自身或子目录；跨磁盘自动复制后移除原项目 */
async function moveEntry(oldPath, destDir) {
  if (typeof oldPath !== 'string' || !oldPath) return { ok: false, code: 'invalid-path', error: '找不到要移动的项目' };
  if (typeof destDir !== 'string' || !destDir) return { ok: false, code: 'invalid-dest', error: '请选择目标文件夹' };
  let src, destRoot;
  try {
    src = path.resolve(oldPath);
    destRoot = path.resolve(destDir);
  } catch (e) { return fail(e); }
  const guard = rootGuard(src);
  if (guard) return guard;
  try {
    let st;
    try { st = await fsp.lstat(src); } catch (e) { return fail(e); }
    let dstSt;
    try { dstSt = await fsp.stat(destRoot); } catch (e) {
      if (e && e.code === 'ENOENT') return { ok: false, code: 'no-dest', error: '目标文件夹不存在' };
      return fail(e);
    }
    if (!dstSt.isDirectory()) return { ok: false, code: 'not-dir', error: '目标位置不是文件夹' };
    const srcDir = path.dirname(src);
    const base = path.basename(src);
    if (samePath(srcDir, destRoot)) return { ok: false, code: 'same', error: '项目已经在目标文件夹中，无需移动' };
    if (st.isDirectory()) {
      const rel = path.relative(src, destRoot);
      if (rel === '' || (!path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep))) {
        return { ok: false, code: 'into-self', error: '不能把文件夹移动到它自己或它的子文件夹中' };
      }
    }
    const dest = path.join(destRoot, base);
    if (path.dirname(dest) !== destRoot) return { ok: false, code: 'invalid-dest', error: '目标位置无效' };
    const existing = await lstatOrNull(dest);
    if (existing) return { ok: false, code: 'exists', error: '目标文件夹已存在同名项目「' + base + '」' };
    let method = 'rename';
    try {
      await fsp.rename(src, dest);
    } catch (e) {
      if (!e || e.code !== 'EXDEV') throw e;
      method = 'copy';
      try {
        await fsp.cp(src, dest, {
          recursive: st.isDirectory(),
          force: false,
          errorOnExist: true,
          preserveTimestamps: true
        });
      } catch (cpErr) {
        try { await fsp.rm(dest, { recursive: true, force: true }); } catch (e2) {}
        return { ok: false, code: (cpErr && cpErr.code) || 'copy-failed', error: '跨磁盘移动失败：' + errText(cpErr) };
      }
      try {
        await fsp.rm(src, { recursive: st.isDirectory(), force: false });
      } catch (rmErr) {
        return { ok: false, code: 'partial', partial: true, copied: true, oldPath: src, path: dest, name: base, error: '已复制到目标位置，但无法移除原项目：' + errText(rmErr) };
      }
    }
    return { ok: true, method: method, oldPath: src, path: dest, destDir: destRoot, name: base, isDir: st.isDirectory() };
  } catch (e) { return fail(e); }
}

/* 删除到系统回收站（由调用方传入 Electron shell） */
async function trashEntry(p, shell) {
  if (typeof p !== 'string' || !p) return { ok: false, code: 'invalid-path', error: '找不到要删除的项目' };
  const src = path.resolve(p);
  const guard = rootGuard(src);
  if (guard) return guard;
  if (!shell || typeof shell.trashItem !== 'function') return { ok: false, code: 'trash-unavailable', error: '当前系统不支持回收站，请使用永久删除' };
  try { await fsp.lstat(src); } catch (e) { return fail(e); }
  try {
    await shell.trashItem(src);
    return { ok: true, method: 'trash', path: src };
  } catch (e) {
    const msg = e && e.message ? String(e.message) : String(e || '');
    return { ok: false, code: 'trash-failed', error: '无法移到回收站' + (msg ? '：' + msg : ''), detail: msg };
  }
}

/* 永久删除（仅在回收站不可用且用户再次确认后调用） */
async function deleteEntry(p) {
  if (typeof p !== 'string' || !p) return { ok: false, code: 'invalid-path', error: '找不到要删除的项目' };
  const src = path.resolve(p);
  const guard = rootGuard(src);
  if (guard) return guard;
  try {
    let st;
    try { st = await fsp.lstat(src); } catch (e) { return fail(e); }
    await fsp.rm(src, { recursive: st.isDirectory(), force: false });
    return { ok: true, method: 'delete', path: src, isDir: st.isDirectory() };
  } catch (e) { return fail(e); }
}

module.exports = { validateName, renameEntry, moveEntry, trashEntry, deleteEntry, errText };
