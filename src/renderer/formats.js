/* 星阅 AstroRead — 扩展格式预览
   漫画压缩包 CBZ/CBR/CB7/CBT · Kindle MOBI/AZW/PRC/AZW3 · 设计稿 AI/EPS/Sketch/FIG/XD
   QOI / Radiance HDR 图片 · 3D 模型 OBJ/STL/PLY/3MF/glTF/GLB */
(function () {
  'use strict';
  const F = {};
  window.AstroFormats = F;

  const MAX_IMG_PIXELS = 48 * 1024 * 1024;
  const MAX_MODEL_FACES = 160000;
  const MAX_MODEL_DRAW = 32000;

  function extOf(name) {
    const s = String(name || '').toLowerCase();
    const i = s.lastIndexOf('.');
    return i > 0 ? s.slice(i + 1) : '';
  }
  function baseName(p) { return String(p || '').replace(/\\/g, '/').split('/').pop(); }
  function dirOf(p) { return String(p || '').replace(/[\\/][^\\/]*$/, ''); }
  function joinPath(dir, name) {
    const sep = String(dir || '').indexOf('\\') >= 0 && String(dir || '').indexOf('/') < 0 ? '\\' : '/';
    return String(dir || '').replace(/[\\/]$/, '') + sep + String(name || '').replace(/^[\\/]+/, '');
  }
  function textDecoder(enc) {
    try { return new TextDecoder(enc || 'utf-8'); } catch (e) { return new TextDecoder('utf-8'); }
  }
  function decodeBytes(u, enc) {
    const d = textDecoder(enc);
    return d.decode(u).replace(/^\uFEFF/, '');
  }
  function latin1(u) {
    let s = '';
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return s;
  }
  function ascii(u, start, len) {
    let s = '';
    for (let i = 0; i < len && start + i < u.length; i++) s += String.fromCharCode(u[start + i]);
    return s;
  }
  function rd16(u, o) { return (u[o] << 8) | u[o + 1]; }
  function rd32(u, o) { return ((u[o] << 24) | (u[o + 1] << 16) | (u[o + 2] << 8) | u[o + 3]) >>> 0; }
  function rd16le(u, o) { return u[o] | (u[o + 1] << 8); }
  function rd32le(u, o) { return (u[o] | (u[o + 1] << 8) | (u[o + 2] << 16) | (u[o + 3] << 24)) >>> 0; }
  function detectImageMime(u) {
    if (!u || u.length < 4) return '';
    if (u[0] === 0xFF && u[1] === 0xD8 && u[2] === 0xFF) return 'image/jpeg';
    if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4E && u[3] === 0x47) return 'image/png';
    if (u[0] === 0x47 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x38) return 'image/gif';
    if (u[0] === 0x42 && u[1] === 0x4D) return 'image/bmp';
    if (u[0] === 0x52 && u[1] === 0x49 && u[2] === 0x46 && u[3] === 0x46 && u[8] === 0x57 && u[9] === 0x45 && u[10] === 0x42 && u[11] === 0x50) return 'image/webp';
    return '';
  }
  function mimeByExt(ext) {
    const e = String(ext || '').toLowerCase();
    return ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', svg: 'image/svg+xml' })[e] || 'application/octet-stream';
  }
  function naturalCompare(a, b) {
    return String(a).localeCompare(String(b), 'zh-CN', { numeric: true, sensitivity: 'base' });
  }
  function truncate(s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function canvasFromRgba(w, h, rgba) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const data = rgba instanceof Uint8ClampedArray ? rgba : new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
    canvas.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
    return canvas;
  }
  function formatNotice(api, entry, body, token, opts, o) {
    body.innerHTML = api.cardHtml(entry, {
      sub: o.sub || api.kindLabel(entry),
      msg: o.msg,
      buttons: api.BTN_OPEN_EXT + api.BTN_LOCATE,
      extra: o.extra || '',
      mark: o.mark,
      grad: o.grad
    });
    api.bindCardActions(body, entry, opts);
  }

  /* =====================================================================
     1. 漫画压缩包 CBZ / CBR / CB7 / CBT
     ===================================================================== */
  const COMIC_IMG_RE = /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i;
  function comicImageName(name) {
    const n = String(name || '').replace(/\\/g, '/');
    if (!n || /\/$/.test(n)) return false;
    if (/(^|\/)__MACOSX\//i.test(n)) return false;
    if (/(^|\/)\.[^/]+/.test(n)) return false;
    if (/(^|\/)\._/.test(n)) return false;
    return COMIC_IMG_RE.test(n);
  }

  async function loadComicSource(entry, api, token) {
    const zipLike = /^cbz$/i.test(entry.ext || '');
    if (zipLike) {
      try {
        const res = await api.omni.readBuffer(entry.path, { maxBytes: 650 * 1024 * 1024 });
        api.check(token);
        if (!res || res.truncated) throw new Error('文件过大');
        let zip = null;
        try { zip = await JSZip.loadAsync(api.toAB(res.data)); } catch (e) { zip = null; }
        if (zip) {
          const names = Object.keys(zip.files).filter(function (k) { return !zip.files[k].dir && comicImageName(k); }).sort(naturalCompare);
          if (names.length) {
            return {
              format: 'CBZ 漫画', pages: names,
              loadPage: async function (i) {
                const u = await zip.file(names[i]).async('uint8array');
                if (!u || !u.length) throw new Error('图片为空');
                return u;
              }
            };
          }
        }
      } catch (e) { /* 回退 7za */ }
    }
    if (typeof api.omni.archiveList !== 'function') throw new Error('无法读取漫画压缩包（非 ZIP 格式）');
    const r = await api.omni.archiveList(entry.path);
    api.check(token);
    if (!r || !r.ok) throw new Error((r && r.error) || '无法列出压缩包内容');
    const files = (r.files || []).filter(function (f) { return !f.dir && comicImageName(f.name); }).map(function (f) { return f.name; }).sort(naturalCompare);
    if (!files.length) throw new Error('压缩包中没有可预览的漫画图片（支持 JPG / PNG / WebP / GIF / BMP / AVIF）');
    const ext = (String(entry.ext || '') || extOf(entry.name || entry.path || '') || 'cbz').toLowerCase();
    const label = ({ cbr: 'CBR 漫画', cb7: 'CB7 漫画', cbt: 'CBT 漫画', cbz: 'CBZ 漫画' })[ext] || '漫画压缩包';
    return {
      format: label, pages: files,
      loadPage: async function (i) {
        const ex = await api.omni.archiveExtract(entry.path, files[i]);
        if (!ex || !ex.ok) throw new Error((ex && ex.error) || '解压失败');
        const r2 = await api.omni.readBuffer(ex.path, { maxBytes: 96 * 1024 * 1024 });
        if (!r2 || r2.truncated) throw new Error('图片过大');
        return api.u8(r2.data);
      }
    };
  }

  async function renderComic(entry, body, token, opts, api) {
    const src = await loadComicSource(entry, api, token);
    const pages = src.pages;
    const total = pages.length;
    opts.setExtra(' · ' + src.format + ' · ' + total + ' 页');

    body.innerHTML =
      '<div class="comic-shell">' +
        '<div class="comic-viewport" tabindex="0">' +
          '<img class="comic-page" alt="" draggable="false" hidden>' +
          '<div class="comic-loading"><div class="spinner"></div><span>正在载入漫画页…</span></div>' +
          '<div class="comic-err" hidden></div>' +
        '</div>' +
        '<div class="comic-hud tl"><span class="comic-chip"><b>' + api.esc(src.format) + '</b> · 共 ' + total + ' 页</span></div>' +
        '<div class="comic-hud tr">' +
          '<button class="comic-chip comic-tbtn" data-comic="thumbs" title="显示或隐藏缩略图"><svg class="ic"><use href="#i-layers"/></svg><span>缩略图</span></button>' +
        '</div>' +
        '<div class="comic-toolbar">' +
          '<button class="icon-btn" data-comic="prev" title="上一页（← / PageUp）"><svg class="ic"><use href="#i-prev"/></svg></button>' +
          '<button class="icon-btn" data-comic="next" title="下一页（→ / PageDown / 空格）"><svg class="ic"><use href="#i-next"/></svg></button>' +
          '<div class="comic-pagebox"><input class="comic-page-input" type="text" inputmode="numeric" value="1" aria-label="页码"><span class="comic-pagetotal">/ ' + total + '</span></div>' +
          '<div class="vsep"></div>' +
          '<button class="icon-btn" data-comic="out" title="缩小（滚轮）"><svg class="ic"><use href="#i-zoom-out"/></svg></button>' +
          '<span class="comic-zoomval">100%</span>' +
          '<button class="icon-btn" data-comic="in" title="放大（滚轮）"><svg class="ic"><use href="#i-zoom-in"/></svg></button>' +
          '<button class="icon-btn" data-comic="fit" title="适应窗口（双击画面）"><svg class="ic"><use href="#i-fit"/></svg></button>' +
          '<button class="icon-btn" data-comic="rot" title="旋转 90°"><svg class="ic"><use href="#i-rotate"/></svg></button>' +
          '<div class="vsep"></div>' +
          '<button class="comic-tool-text" data-comic="thumbs" title="缩略图目录"><svg class="ic"><use href="#i-layers"/></svg>目录</button>' +
        '</div>' +
        '<aside class="comic-thumbs" aria-label="漫画缩略图">' +
          '<div class="comic-thumbs-head"><span>页面缩略图</span><button class="icon-btn" data-comic="thumbs" title="关闭"><svg class="ic"><use href="#i-x"/></svg></button></div>' +
          '<div class="comic-thumb-grid"></div>' +
        '</aside>' +
      '</div>';

    const shell = body.querySelector('.comic-shell');
    const viewport = body.querySelector('.comic-viewport');
    const img = body.querySelector('.comic-page');
    const loading = body.querySelector('.comic-loading');
    const errBox = body.querySelector('.comic-err');
    const input = body.querySelector('.comic-page-input');
    const zoomVal = body.querySelector('.comic-zoomval');
    const thumbs = body.querySelector('.comic-thumbs');
    const thumbGrid = body.querySelector('.comic-thumb-grid');

    let idx = 0, zoom = 1, rot = 0, tx = 0, ty = 0;
    let loadSeq = 0, pageCache = new Map(), thumbsBuilt = false, thumbIO = null;
    let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;

    function apply() {
      img.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + zoom + ') rotate(' + rot + 'deg)';
      zoomVal.textContent = Math.round(zoom * 100) + '%';
    }
    function resetView() { zoom = 1; rot = 0; tx = 0; ty = 0; apply(); }
    function setLoading(on) { loading.hidden = !on; if (on) { errBox.hidden = true; img.hidden = true; } }
    function showErr(msg) {
      loading.hidden = true; img.hidden = true;
      errBox.hidden = false; errBox.textContent = msg;
    }

    async function getUrl(i) {
      if (pageCache.has(i)) {
        const v = pageCache.get(i);
        pageCache.delete(i); pageCache.set(i, v);
        return v;
      }
      const u = await src.loadPage(i);
      const blob = new Blob([u], { type: mimeByExt(extOf(pages[i])) });
      const url = api.addBlob(URL.createObjectURL(blob));
      pageCache.set(i, url);
      while (pageCache.size > 24) {
        const k = pageCache.keys().next().value;
        if (k === idx) break;
        const old = pageCache.get(k); pageCache.delete(k);
        try { URL.revokeObjectURL(old); } catch (e) {}
      }
      return url;
    }

    function updateActiveThumb() {
      if (!thumbsBuilt) return;
      thumbGrid.querySelectorAll('.comic-thumb').forEach(function (b) {
        b.classList.toggle('active', Number(b.getAttribute('data-i')) === idx);
      });
    }

    async function showPage(i, push) {
      const n = Math.max(0, Math.min(total - 1, i));
      idx = n;
      input.value = String(n + 1);
      resetView();
      updateActiveThumb();
      const seq = ++loadSeq;
      setLoading(true);
      try {
        const url = await getUrl(n);
        if (seq !== loadSeq || !api.alive(token)) return;
        img.onload = function () {
          if (seq !== loadSeq || !api.alive(token)) return;
          setLoading(false);
          img.hidden = false;
          img.classList.remove('pop'); void img.offsetWidth; img.classList.add('pop');
        };
        img.onerror = function () { if (seq === loadSeq) showErr('这一页图片无法解码'); };
        img.src = url;
        // 预载相邻页
        setTimeout(function () {
          if (seq !== loadSeq || !api.alive(token)) return;
          [n + 1, n - 1].forEach(function (k) { if (k >= 0 && k < total) getUrl(k).catch(function () {}); });
        }, 120);
        if (thumbsBuilt) updateActiveThumb();
      } catch (e) {
        if (seq !== loadSeq) return;
        showErr('无法载入第 ' + (n + 1) + ' 页：' + ((e && e.message) || e));
      }
    }

    function buildThumbs() {
      if (thumbsBuilt) return;
      thumbsBuilt = true;
      const frag = document.createDocumentFragment();
      for (let i = 0; i < total; i++) {
        const b = document.createElement('button');
        b.className = 'comic-thumb' + (i === idx ? ' active' : '');
        b.setAttribute('data-i', String(i));
        b.title = pages[i];
        b.innerHTML = '<span class="comic-thumb-no">' + (i + 1) + '</span><span class="comic-thumb-img"></span>';
        b.addEventListener('click', function () { showPage(i); });
        frag.appendChild(b);
      }
      thumbGrid.appendChild(frag);
      if (window.IntersectionObserver) {
        thumbIO = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (!en.isIntersecting) return;
            const b = en.target;
            thumbIO.unobserve(b);
            const i = Number(b.getAttribute('data-i'));
            getUrl(i).then(function (url) {
              if (!api.alive(token)) return;
              const host = b.querySelector('.comic-thumb-img');
              if (!host) return;
              const im = document.createElement('img');
              im.alt = ''; im.loading = 'lazy'; im.src = url;
              host.appendChild(im);
            }).catch(function () {});
          });
        }, { root: thumbs, rootMargin: '240px 0px' });
        thumbGrid.querySelectorAll('.comic-thumb').forEach(function (b) { thumbIO.observe(b); });
      }
      api.onCleanup(function () { if (thumbIO) { try { thumbIO.disconnect(); } catch (e) {} } });
    }
    function toggleThumbs(force) {
      const open = force != null ? force : !thumbs.classList.contains('open');
      if (open) buildThumbs();
      thumbs.classList.toggle('open', open);
      shell.classList.toggle('thumbs-open', open);
    }

    shell.querySelectorAll('[data-comic]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        const act = btn.getAttribute('data-comic');
        if (act === 'prev') showPage(idx - 1);
        else if (act === 'next') showPage(idx + 1);
        else if (act === 'in') { zoom = Math.max(0.25, Math.min(8, zoom * 1.2)); apply(); }
        else if (act === 'out') { zoom = Math.max(0.25, Math.min(8, zoom / 1.2)); apply(); }
        else if (act === 'fit') resetView();
        else if (act === 'rot') { rot = (rot + 90) % 360; apply(); }
        else if (act === 'thumbs') toggleThumbs();
      });
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        const v = parseInt(input.value, 10);
        if (v >= 1 && v <= total) showPage(v - 1);
        else input.value = String(idx + 1);
        input.blur();
      }
    });
    input.addEventListener('blur', function () { input.value = String(idx + 1); });

    viewport.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoom = Math.max(0.25, Math.min(8, zoom * Math.exp(-e.deltaY * 0.0014)));
      apply();
    }, { passive: false });
    viewport.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || zoom <= 1.001) return;
      dragging = true; sx = e.clientX; sy = e.clientY; stx = tx; sty = ty;
      viewport.classList.add('grabbing');
      try { viewport.setPointerCapture(e.pointerId); } catch (er) {}
    });
    viewport.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      tx = stx + (e.clientX - sx); ty = sty + (e.clientY - sy); apply();
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      viewport.addEventListener(ev, function () { dragging = false; viewport.classList.remove('grabbing'); });
    });
    viewport.addEventListener('dblclick', function () {
      if (zoom > 1.01) resetView(); else { zoom = 2.2; tx = 0; ty = 0; apply(); }
    });

    const keyHandler = function (e) {
      if (!api.alive(token)) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      let handled = true;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ' || e.key === 'ArrowDown') { if (!e.repeat || e.key !== ' ') showPage(idx + 1); }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || e.key === 'ArrowUp') showPage(idx - 1);
      else if (e.key === 'Home') showPage(0);
      else if (e.key === 'End') showPage(total - 1);
      else if (e.key === '+' || e.key === '=') { zoom = Math.min(8, zoom * 1.2); apply(); }
      else if (e.key === '-') { zoom = Math.max(0.25, zoom / 1.2); apply(); }
      else if (e.key === 'Escape') { if (thumbs.classList.contains('open')) toggleThumbs(false); else handled = false; }
      else handled = false;
      if (handled) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener('keydown', keyHandler, true);
    api.onCleanup(function () { window.removeEventListener('keydown', keyHandler, true); });

    await showPage(0);
    if (api.alive(token)) {
      try { viewport.focus({ preventScroll: true }); } catch (e) {}
    }
  }

  /* =====================================================================
     2. Kindle / Mobipocket：MOBI / AZW / PRC / AZW3
     ===================================================================== */
  function palmDocDecompress(data) {
    const out = [];
    let i = 0;
    const n = data.length;
    while (i < n) {
      const c = data[i++];
      if (c >= 1 && c <= 8) {
        const cnt = Math.min(c, n - i);
        for (let k = 0; k < cnt; k++) out.push(data[i++]);
      } else if (c <= 0x7F) {
        out.push(c);
      } else if (c <= 0xBF) {
        if (i >= n) break;
        const c2 = data[i++];
        const pair = ((c & 0x3F) << 8) | c2;
        const dist = pair >> 3;
        const len = (pair & 0x07) + 3;
        if (dist === 0 || dist > out.length) throw new Error('PalmDOC 压缩数据损坏');
        for (let k = 0; k < len; k++) out.push(out[out.length - dist]);
      } else {
        out.push(0x20, c ^ 0x80);
      }
    }
    return Uint8Array.from(out);
  }

  function stripMobiTrailing(rec, flags) {
    flags = flags & 0x7FFF;
    if (!flags) return rec;
    let end = rec.length;
    // bit 15..1：尾部条目按位从高到低排列在记录末端，逐项向前剥离
    for (let bit = 15; bit >= 1; bit--) {
      if (!(flags & (1 << bit))) continue;
      if (end <= 0) break;
      let pos = end - 1, size = 0, shift = 0, ok = false;
      while (pos >= 0 && shift <= 28) {
        const b = rec[pos--];
        size |= (b & 0x7F) << shift;
        shift += 7;
        if (b & 0x80) { ok = true; break; }
      }
      if (!ok || size <= 0 || size > end) break;
      end -= size;
    }
    // bit 0：跨记录边界多字节字符重叠，末字节低 2 位表示额外字节数
    if (flags & 1) {
      if (end > 0) {
        const cnt = (rec[end - 1] & 3) + 1;
        if (cnt <= end) end -= cnt;
      }
    }
    return rec.subarray(0, end);
  }

  function parseMobi(u, api, entry) {
    if (u.length < 86) throw new Error('MOBI 文件过短或已损坏');
    const kind = ascii(u, 60, 8);
    if (kind !== 'BOOKMOBI' && kind.indexOf('TEXt') !== 0) {
      // 有些 PRC 会在 60 字节处放其它 type/creator，只要 Record 0 具备 PalmDOC 头也接受
    }
    const numRecords = rd16(u, 76);
    if (!numRecords || 78 + numRecords * 8 > u.length) throw new Error('MOBI 文件头记录表无效');
    const offsets = [];
    for (let i = 0; i < numRecords; i++) offsets.push(rd32(u, 78 + i * 8));
    offsets.push(u.length);
    function rec(i) {
      if (i < 0 || i >= numRecords) return new Uint8Array(0);
      const a = Math.max(0, Math.min(u.length, offsets[i]));
      const b = Math.max(a, Math.min(u.length, offsets[i + 1]));
      return u.subarray(a, b);
    }
    const r0 = rec(0);
    if (r0.length < 16) throw new Error('MOBI Record 0 不完整');
    const compression = rd16(r0, 0);
    const textLength = rd32(r0, 4);
    const textRecordCount = rd16(r0, 8);
    const encryption = rd16(r0, 12);
    const hasMobi = r0.length >= 116 && ascii(r0, 16, 4) === 'MOBI';
    let headerLen = 0, encoding = 'windows-1252', encodingCode = 1252, firstImage = 0xFFFFFFFF;
    let fullNameOffset = 0, fullNameLength = 0, exthFlags = 0, extraFlags = 0, mobiVersion = 0;
    let mobiType = 2, exth = {};
    if (hasMobi) {
      headerLen = rd32(r0, 20);
      mobiType = rd32(r0, 24);
      encodingCode = rd32(r0, 28) || 1252;
      encoding = encodingCode === 65001 ? 'utf-8' : 'windows-1252';
      mobiVersion = rd32(r0, 36);
      fullNameOffset = rd32(r0, 84);
      fullNameLength = rd32(r0, 88);
      firstImage = rd32(r0, 108);
      exthFlags = rd32(r0, 128);
      if (headerLen >= 228 && r0.length >= 244) extraFlags = rd16(r0, 242) & 0x7FFF;
    }
    // EXTH 元数据
    if (hasMobi && (exthFlags & 0x40) && headerLen > 0) {
      let p = 16 + headerLen;
      let found = false;
      for (let k = 0; k < 4 && p + 12 <= r0.length; k++, p++) {
        if (ascii(r0, p, 4) === 'EXTH') { found = true; break; }
      }
      if (found) {
        const exthLen = rd32(r0, p + 4);
        const count = rd32(r0, p + 8);
        let q = p + 12;
        const stop = Math.min(r0.length, p + Math.max(12, exthLen));
        for (let i = 0; i < count && q + 8 <= stop; i++) {
          const type = rd32(r0, q);
          const len = rd32(r0, q + 4);
          if (len < 8 || q + len > r0.length) break;
          (exth[type] || (exth[type] = [])).push(r0.subarray(q + 8, q + len));
          q += len;
        }
      }
    }
    function exthText(type) {
      const arr = exth[type];
      if (!arr || !arr.length) return '';
      try { return decodeBytes(arr[0], encoding).replace(/\0+$/g, '').trim(); } catch (e) { return ''; }
    }
    let title = '';
    if (fullNameOffset && fullNameLength && fullNameOffset + fullNameLength <= r0.length) {
      try { title = decodeBytes(r0.subarray(fullNameOffset, fullNameOffset + fullNameLength), encoding).replace(/\0/g, '').trim(); } catch (e) {}
    }
    if (!title) title = exthText(503) || api.esc(entry.name.replace(/\.[^.]+$/, ''));
    const author = exthText(100);
    const publisher = exthText(101) || exthText(102);
    const description = exthText(103);
    const subject = exthText(105);
    const pubDate = exthText(106);
    const isbn = exthText(104);
    const rights = exthText(109);
    const updatedTitle = exthText(503);
    // 封面
    let coverBytes = null, coverMime = '';
    if (firstImage !== 0xFFFFFFFF && exth[201] && exth[201][0] && exth[201][0].length >= 4) {
      const coverOff = rd32(exth[201][0], 0);
      const ci = firstImage + coverOff;
      if (ci >= 0 && ci < numRecords) {
        const cb = rec(ci);
        const m = detectImageMime(cb);
        if (m) { coverBytes = cb; coverMime = m; }
      }
    }
    const kf8Boundary = exth[121] && exth[121][0] && exth[121][0].length >= 4 ? rd32(exth[121][0], 0) : 0;
    const isDrm = !!encryption;
    const isHuff = compression === 17480;
    const isKf8Only = (mobiVersion >= 8 || mobiType === 8) && !kf8Boundary;
    let rawBytes = null;
    if (!isDrm && !isHuff && !isKf8Only) {
      const chunks = [];
      let total = 0;
      const limit = Math.min(textRecordCount || numRecords - 1, numRecords - 1);
      for (let i = 1; i <= limit; i++) {
        let data = rec(i);
        if (!data.length) continue;
        if (extraFlags) data = stripMobiTrailing(data, extraFlags);
        let dec;
        if (compression === 2) dec = palmDocDecompress(data);
        else if (compression === 1) dec = data;
        else throw new Error('不支持的 MOBI 压缩方式（' + compression + '）');
        chunks.push(dec);
        total += dec.length;
        if (total > 220 * 1024 * 1024) break;
      }
      let all = new Uint8Array(total), off = 0;
      chunks.forEach(function (c) { all.set(c, off); off += c.length; });
      if (textLength > 0 && textLength < all.length) all = all.subarray(0, textLength);
      rawBytes = all;
    }
    return {
      compression: compression, textRecordCount: textRecordCount, firstImage: firstImage, numRecords: numRecords,
      rec: rec, title: title || '未命名电子书', author: author, publisher: publisher, description: description,
      subject: subject, pubDate: pubDate, isbn: isbn, rights: rights, updatedTitle: updatedTitle,
      encoding: encoding, mobiVersion: mobiVersion, hasMobi: hasMobi, isDrm: isDrm, isHuff: isHuff,
      isKf8Only: isKf8Only, coverBytes: coverBytes, coverMime: coverMime, rawBytes: rawBytes
    };
  }

  async function renderMobi(entry, body, token, opts, api) {
    const res = await api.omni.readBuffer(entry.path, { maxBytes: 400 * 1024 * 1024 });
    api.check(token);
    if (!res || res.truncated) throw new Error('电子书文件过大（超过 400 MB）');
    const data = api.u8(res.data);
    let meta;
    try { meta = parseMobi(data, api, entry); }
    catch (e) { throw new Error('MOBI 解析失败：' + ((e && e.message) || e)); }
    api.check(token);

    let coverUrl = '';
    if (meta.coverBytes) {
      try { coverUrl = api.addBlob(URL.createObjectURL(new Blob([meta.coverBytes], { type: meta.coverMime || 'image/jpeg' }))); } catch (e) {}
    }
    const title = meta.title || entry.name.replace(/\.[^.]+$/, '');
    const author = meta.author ? meta.author : '';
    const desc = meta.description ? truncate(meta.description.replace(/<[^>]+>/g, ' '), 240) : '';
    const facts = [];
    facts.push(meta.isKf8Only ? 'KF8 / AZW3' : (entry.ext || 'mobi').toUpperCase());
    if (meta.author) facts.push('作者 ' + meta.author);
    if (meta.publisher) facts.push(meta.publisher);
    if (meta.pubDate) facts.push(meta.pubDate);

    function heroHtml() {
      return '<div class="mobi-hero pv-anim">' +
        (coverUrl
          ? '<div class="mobi-cover"><img src="' + coverUrl + '" alt="封面" draggable="false"></div>'
          : '<div class="mobi-cover mobi-cover-ph"><span>MOBI</span></div>') +
        '<div class="mobi-head">' +
          '<div class="mobi-kicker">Kindle 电子书 · ' + api.esc(meta.isKf8Only ? 'KF8' : 'Mobipocket') + '</div>' +
          '<h1 class="mobi-title">' + api.esc(title) + '</h1>' +
          '<div class="mobi-author">' + api.esc(author || '未知作者') + (meta.publisher ? ' · ' + api.esc(meta.publisher) : '') + '</div>' +
          '<div class="mobi-chips">' + facts.map(function (f) { return '<span class="chip">' + api.esc(f) + '</span>'; }).join('') + '</div>' +
          (desc ? '<p class="mobi-desc">' + api.esc(desc) + '</p>' : '') +
        '</div>' +
      '</div>';
    }

    function notice(msg, extra) {
      opts.setExtra(' · ' + title + ' · ' + (meta.isKf8Only ? 'KF8 元数据' : '仅文件信息'));
      body.innerHTML = '<div class="mobi-shell pv-scroll"><div class="mobi-wrap">' + heroHtml() +
        '<div class="mobi-notice"><svg class="ic"><use href="#i-info"/></svg><div>' + msg + (extra || '') + '</div></div>' +
        '<div class="mobi-foot-actions"><button class="fb-btn primary" data-act="open-ext"><svg class="ic"><use href="#i-external"/></svg>用系统默认程序打开</button><button class="fb-btn" data-act="locate"><svg class="ic"><use href="#i-folder-open"/></svg>在文件夹中显示</button></div>' +
      '</div></div>';
      api.bindCardActions(body, entry, opts);
    }

    if (meta.isDrm) {
      notice('这本电子书带有 <b>DRM 加密保护</b>。星阅不会移除 DRM，因此无法显示正文。', ' 你可以在 Kindle 或已授权的阅读器中打开它；封面与元数据来自未加密的文件头。');
      return;
    }
    if (meta.isKf8Only) {
      notice('这是纯 <b>KF8 (AZW3)</b> 电子书。星阅目前可以读取它的封面与书籍信息，但暂未支持 KF8 的完整排版正文。', ' 如果你需要阅读正文，可以在 Kindle / Calibre 中打开，或导出为 EPUB / MOBI7 后再用星阅阅读。');
      return;
    }
    if (meta.isHuff) {
      notice('这本电子书使用了 <b>HUFF/CDIC</b> 高压缩算法，星阅暂不支持解压正文。', ' 封面与书籍信息已正常读取；正文可在 Kindle / Calibre 中打开。');
      return;
    }
    if (!meta.rawBytes) {
      notice('这本电子书没有可读取的正文记录。', ' 可能是空书、词典或特殊结构；封面与元数据来自文件头。');
      return;
    }

    let raw = decodeBytes(meta.rawBytes, meta.encoding);
    raw = raw.replace(/^\s+/, '');
    // 验证正文是否可读（纯 KF8 或损坏数据兜底）
    const plainRaw = raw.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const tagCount = (raw.match(/<\/?(?:p|div|br|span|h\d|img|body|html|a)\b/gi) || []).length;
    if (plainRaw.length < 8 || (raw.length > 80 && /[\u0000-\u0008\u000E-\u001F]/.test(raw.slice(0, 4000)) && tagCount < 2)) {
      notice('这本电子书没有可读的正文文本。', ' 可能是特殊编码或结构；封面与元数据已正常读取。');
      return;
    }

    // 图片引用 recindex → 图片记录
    const imgMap = {};
    const recIdxSet = new Set();
    let rm;
    const recRe = /\brecindex\s*=\s*["']?(\d+)/gi;
    while ((rm = recRe.exec(raw)) && recIdxSet.size < 48) recIdxSet.add(parseInt(rm[1], 10));
    recIdxSet.forEach(function (n) {
      if (n <= 0) return;
      const ri = meta.firstImage + n - 1;
      if (ri < 0 || ri >= meta.numRecords) return;
      const rb = meta.rec(ri);
      if (!rb.length || rb.length > 14 * 1024 * 1024) return;
      const mime = detectImageMime(rb);
      if (!mime) return;
      try { imgMap[n] = api.addBlob(URL.createObjectURL(new Blob([rb], { type: mime }))); } catch (e) {}
    });

    let html = raw
      .replace(/<mbp:pagebreak[^>]*>/gi, '<hr class="mobi-break">')
      .replace(/<\/mbp:pagebreak>/gi, '')
      .replace(/<\?xml[^>]*\?>/gi, '')
      .replace(/<a\b[^>]*\bfilepos\s*=\s*["'][^"']*["'][^>]*>([\s\S]*?)<\/a>/gi, '$1')
      .replace(/<img\b[^>]*>/gi, function (tag) {
        const m = tag.match(/\brecindex\s*=\s*["']?(\d+)/i);
        if (!m) return tag;
        const src = imgMap[parseInt(m[1], 10)];
        let t = tag.replace(/\b(?:recindex|src)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
        if (src) t = t.replace(/^<img/i, '<img src="' + src + '"');
        return t.replace(/\s{2,}/g, ' ');
      });
    if (tagCount < 1) {
      // 纯文本 MOBI：按空行拆成段落
      html = html.split(/\r?\n/).map(function (ln) {
        const t = ln.trim();
        return t ? '<p>' + api.esc(t).replace(/&amp;/g, '&') + '</p>' : '';
      }).join('');
    } else {
      if (window.DOMPurify) {
        try {
          html = window.DOMPurify.sanitize(html, {
            FORBID_TAGS: ['style', 'script', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'link', 'meta'],
            FORBID_ATTR: ['onerror', 'onload', 'onclick', 'filepos'],
            ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|cid|xmpp|blob|data):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i
          });
        } catch (e) { /* 保留原始 HTML 兜底 */ }
      }
    }
    const textLen = (html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()).length;
    opts.setExtra(' · ' + title + (author ? ' · ' + author : '') + ' · MOBI');
    body.innerHTML =
      '<div class="mobi-shell pv-scroll">' +
        '<div class="mobi-wrap">' +
          heroHtml() +
          '<article class="mobi-paper"><div class="mobi-paper-meta"><span>正文</span><span>约 ' + textLen.toLocaleString('en-US') + ' 字</span></div><div class="mobi-body rich">' + html + '</div></article>' +
        '</div>' +
      '</div>';
  }

  /* =====================================================================
     3. 设计文件 AI / EPS / Sketch / FIG / XD
     ===================================================================== */
  function designInfoHtml(info) {
    const esc = info.esc;
    let h = '<div class="design-side-head">';
    h += '<div class="design-kicker">' + esc(info.kicker || '设计文件') + '</div>';
    h += '<h1 class="design-title">' + esc(info.title || '') + '</h1>';
    if (info.subtitle) h += '<div class="design-sub">' + esc(info.subtitle) + '</div>';
    h += '</div>';
    if (info.chips && info.chips.length) {
      h += '<div class="design-chips">' + info.chips.map(function (c) {
        return '<span class="chip">' + (c.html ? c.html : esc(c)) + '</span>';
      }).join('') + '</div>';
    }
    (info.sections || []).forEach(function (sec) {
      if (!sec) return;
      h += '<div class="design-sec"><div class="design-sec-h">' + esc(sec.title) + (sec.count != null ? '<span>' + esc(String(sec.count)) + '</span>' : '') + '</div>';
      h += sec.html || '';
      h += '</div>';
    });
    if (info.note) h += '<div class="design-note"><svg class="ic"><use href="#i-info"/></svg><span>' + info.note + '</span></div>';
    return h;
  }

  function mountDesign(entry, body, token, opts, api, info) {
    opts.setExtra(info.extra || (' · ' + (info.kicker || '设计文件')));
    body.innerHTML =
      '<div class="design-shell">' +
        '<div class="design-main"><div class="design-canvas">' +
          (info.preview
            ? ''
            : '<div class="design-ph"><div class="design-ph-tile" style="background:' + (info.phGrad || 'linear-gradient(145deg,#9d174d,#f472b6)') + '">' + api.esc(info.phMark || 'AI') + '</div><div class="design-ph-title">' + api.esc(info.phTitle || '没有内嵌预览图') + '</div><div class="design-ph-sub">' + api.esc(info.phSub || '可查看右侧的图层与文档信息') + '</div></div>') +
        '</div></div>' +
        '<aside class="design-side pv-scroll">' + designInfoHtml(Object.assign({ esc: api.esc }, info)) + '</aside>' +
      '</div>';
    if (info.preview) {
      const host = body.querySelector('.design-canvas');
      const pv = info.preview;
      const cfg = {
        src: pv.src || undefined, element: pv.element || undefined,
        width: pv.width || 0, height: pv.height || 0,
        plain: !!pv.plain, sizeText: info.sizeText || '', badge: pv.badge || info.kicker || '',
        lbEntry: pv.lbEntry || entry
      };
      api.openImageStage(host, opts, cfg);
    }
  }

  function dataUrlToBytes(url) {
    const m = /^data:([^;,]*)(;base64)?,(.*)$/.exec(url);
    if (!m) throw new Error('无效的 data URL');
    const isB64 = !!m[2];
    const raw = isB64 ? atob(m[3]) : decodeURIComponent(m[3]);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function base64ToBytes(b64) {
    const raw = atob(String(b64).replace(/\s+/g, ''));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function listHtml(items, cls, max) {
    if (!items || !items.length) return '<div class="design-empty">无</div>';
    return '<div class="' + cls + '">' + items.slice(0, max || 60).map(function (it) {
      return '<div class="' + cls + '-item">' + it + '</div>';
    }).join('') + (items.length > (max || 60) ? '<div class="design-empty">…… 共 ' + items.length + ' 项</div>' : '') + '</div>';
  }
  function kvHtml(rows) {
    return '<dl class="design-kv">' + rows.filter(Boolean).map(function (r) {
      return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>';
    }).join('') + '</dl>';
  }

  async function readZip(entry, api, token, maxBytes) {
    const res = await api.omni.readBuffer(entry.path, { maxBytes: maxBytes || 520 * 1024 * 1024 });
    api.check(token);
    if (!res || res.truncated) throw new Error('文件过大');
    let zip;
    try { zip = await JSZip.loadAsync(api.toAB(res.data)); }
    catch (e) { throw new Error('不是有效的 ZIP 容器：' + ((e && e.message) || e)); }
    return zip;
  }
  async function zipBlobUrl(zip, path, api) {
    const f = zip.file(path);
    if (!f) return '';
    const bytes = await f.async('uint8array');
    return api.addBlob(URL.createObjectURL(new Blob([bytes], { type: mimeByExt(extOf(path)) })));
  }
  function zipPickPreview(zip, patterns) {
    const names = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; });
    for (let i = 0; i < patterns.length; i++) {
      const hit = names.find(function (n) { return patterns[i].test(n); });
      if (hit) return hit;
    }
    return '';
  }
  function zipEntrySize(zip, name) {
    try { const d = zip.files[name]._data || {}; return d.uncompressedSize || 0; } catch (e) { return 0; }
  }

  async function renderSketch(entry, body, token, opts, api) {
    const zip = await readZip(entry, api, token);
    api.check(token);
    let meta = {};
    try { const mf = zip.file('meta.json'); if (mf) meta = JSON.parse(await mf.async('string')); } catch (e) {}
    const artboards = [], texts = [], seenText = new Set();
    const pageNames = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir && /(^|\/)pages\/[^/]+\.json$/i.test(n); }).slice(0, 24);
    for (let pi = 0; pi < pageNames.length; pi++) {
      try {
        const pj = JSON.parse(await zip.file(pageNames[pi]).async('string'));
        const walk = function (layer) {
          if (!layer || typeof layer !== 'object') return;
          const cls = layer._class;
          if (cls === 'artboard' || cls === 'symbolMaster') {
            const fr = layer.frame || {};
            artboards.push({ name: String(layer.name || '未命名画板'), w: Math.round(fr.width || 0), h: Math.round(fr.height || 0) });
          }
          if (cls === 'text' && layer.attributedString && typeof layer.attributedString.string === 'string') {
            const t = layer.attributedString.string.replace(/\s+/g, ' ').trim();
            if (t && !seenText.has(t)) { seenText.add(t); texts.push(t); }
          }
          if (Array.isArray(layer.layers)) layer.layers.forEach(walk);
        };
        walk(pj);
      } catch (e) {}
    }
    const previewPath = zipPickPreview(zip, [/^previews\/preview\.(png|jpe?g|webp)$/i, /^preview\.(png|jpe?g|webp)$/i, /(^|\/)previews?\/.*\.(png|jpe?g|webp)$/i, /^images\/.*\.(png|jpe?g)$/i]);
    let previewUrl = '';
    if (previewPath) previewUrl = await zipBlobUrl(zip, previewPath, api);
    api.check(token);
    const appVer = meta.appVersion || meta.app || meta.version || '';
    const sections = [];
    if (artboards.length) {
      sections.push({
        title: '画板', count: artboards.length,
        html: '<div class="design-list">' + artboards.slice(0, 40).map(function (a) {
          return '<div class="design-list-row"><span class="design-list-name">' + api.esc(a.name) + '</span><span class="design-list-meta">' + a.w + ' × ' + a.h + '</span></div>';
        }).join('') + '</div>'
      });
    }
    if (texts.length) {
      sections.push({
        title: '文本图层', count: texts.length,
        html: '<div class="design-textlist">' + texts.slice(0, 80).map(function (t) { return '<div class="design-textitem">' + api.esc(truncate(t, 320)) + '</div>'; }).join('') + '</div>'
      });
    }
    sections.push({
      title: '文档信息',
      html: kvHtml([
        ['格式', 'Sketch 设计稿'],
        appVer ? ['Sketch 版本', api.esc(String(appVer))] : null,
        ['页面 JSON', pageNames.length + ' 个'],
        ['内嵌预览', previewPath ? api.esc(previewPath) : '无'],
        ['文件大小', api.fmtSize(entry.size)]
      ])
    });
    mountDesign(entry, body, token, opts, api, {
      kicker: 'Sketch · 设计稿预览',
      title: entry.name.replace(/\.sketch$/i, ''),
      subtitle: (meta.pagesAndArtboards ? Object.keys(meta.pagesAndArtboards).length + ' 个页面' : pageNames.length + ' 个页面') + (artboards.length ? ' · ' + artboards.length + ' 个画板' : ''),
      chips: [{ html: '<b>' + artboards.length + '</b> 画板' }, { html: '<b>' + texts.length + '</b> 文本图层' }, meta.version ? 'v' + api.esc(String(meta.version)) : null].filter(Boolean),
      sections: sections,
      preview: previewUrl ? { src: previewUrl, badge: 'Sketch · 内嵌预览' } : null,
      phMark: 'S', phGrad: 'linear-gradient(145deg,#b45309,#fbbf24)', phTitle: '这个 Sketch 文件没有内嵌预览图',
      phSub: artboards.length ? '右侧已解析出画板与文本图层，可在 Sketch 中查看完整画面' : '右侧列出了文件内的图层与文档信息',
      note: '预览来自 Sketch 文件内的 <b>previews/preview</b> 与图层 JSON；渐变、蒙版、符号实例等完整效果请以 Sketch 打开为准。',
      extra: ' · Sketch' + (artboards.length ? ' · ' + artboards.length + ' 个画板' : '')
    });
  }

  async function renderFig(entry, body, token, opts, api) {
    const zip = await readZip(entry, api, token);
    api.check(token);
    let meta = {};
    try { const mf = zip.file('meta.json'); if (mf) meta = JSON.parse(await mf.async('string')); } catch (e) {}
    const previewPath = zipPickPreview(zip, [/^thumbnail\.(png|jpe?g|webp)$/i, /^previews?\/.*\.(png|jpe?g|webp)$/i, /^images\/.*\.(png|jpe?g|webp)$/i]);
    let previewUrl = '';
    if (previewPath) previewUrl = await zipBlobUrl(zip, previewPath, api);
    const images = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir && /^images\/.+\.(png|jpe?g|webp|svg)$/i.test(n); });
    const fileName = meta.file_name || meta.name || (meta.file && meta.file.name) || '';
    api.check(token);
    mountDesign(entry, body, token, opts, api, {
      kicker: 'Figma · 本地文件预览',
      title: fileName || entry.name.replace(/\.fig$/i, ''),
      subtitle: 'Figma 本地文件（.fig）',
      chips: [{ html: '<b>' + images.length + '</b> 内嵌图片' }, previewUrl ? '含缩略图' : '无缩略图', meta.version ? 'v' + api.esc(String(meta.version)) : null].filter(Boolean),
      preview: previewUrl ? { src: previewUrl, badge: 'Figma · 内嵌缩略图' } : null,
      phMark: 'F', phGrad: 'linear-gradient(145deg,#7c3aed,#f472b6)', phTitle: '这个 .fig 文件没有内嵌缩略图',
      phSub: 'Figma 本地文件采用私有二进制画布，星阅读取其中的预览与元数据',
      sections: [
        { title: '文档信息', html: kvHtml([
          ['格式', 'Figma 本地设计文件'],
          ['内嵌图片', images.length + ' 张'],
          ['缩略图', previewPath ? api.esc(previewPath) : '无'],
          meta.developer_related ? ['开发模式关联', '是'] : null,
          ['文件大小', api.fmtSize(entry.size)]
        ]) },
        { title: '容器内容', html: listHtml(Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; }).slice(0, 24).map(function (n) { return api.esc(n); }), 'design-list') }
      ],
      note: 'Figma 的 .fig 是私有二进制格式。星阅展示文件内嵌的 <b>thumbnail.png</b> 与基础元数据；完整画板、组件与原型请在 Figma 中打开。',
      extra: ' · Figma · 内嵌缩略图'
    });
  }

  async function renderXd(entry, body, token, opts, api) {
    const zip = await readZip(entry, api, token);
    api.check(token);
    const names = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; });
    const renditions = names.filter(function (n) { return /^renditions\/.*\.(png|jpe?g|webp)$/i.test(n); }).sort(function (a, b) { return zipEntrySize(zip, b) - zipEntrySize(zip, a); });
    const previewPath = renditions[0] || zipPickPreview(zip, [/^resources\/.*\.(png|jpe?g|webp)$/i, /\.(png|jpe?g)$/i]);
    let previewUrl = '';
    if (previewPath) previewUrl = await zipBlobUrl(zip, previewPath, api);
    const artboardNames = [];
    names.forEach(function (n) {
      const m = /^artwork\/artboard-([^/]+)\/graphics\/graphicContent\.agc$/i.exec(n);
      if (m) artboardNames.push(decodeURIComponent(m[1]));
    });
    const texts = [], seen = new Set();
    function collect(node, depth) {
      if (texts.length >= 120 || depth > 10 || node == null) return;
      if (Array.isArray(node)) { node.forEach(function (v) { collect(v, depth + 1); }); return; }
      if (typeof node === 'object') {
        Object.keys(node).forEach(function (k) {
          const v = node[k];
          if (typeof v === 'string' && /^(name|text|content|label)$/i.test(k)) {
            const t = v.replace(/\s+/g, ' ').trim();
            if (t && t.length <= 500 && !seen.has(t)) { seen.add(t); texts.push(t); }
          } else if (v && typeof v === 'object') collect(v, depth + 1);
        });
      }
    }
    const agcs = names.filter(function (n) { return /\.agc$/i.test(n) && (/graphicContent/i.test(n) || /resources\//i.test(n)); }).slice(0, 16);
    for (let i = 0; i < agcs.length; i++) {
      try { collect(JSON.parse(await zip.file(agcs[i]).async('string')), 0); } catch (e) {}
    }
    let metaTitle = '', metaCreator = '';
    try {
      const mx = zip.file('META-INF/metadata.xml');
      if (mx) {
        const doc = new DOMParser().parseFromString(await mx.async('string'), 'application/xml');
        const g = function (tag) { const el = doc.getElementsByTagName(tag)[0]; return el ? el.textContent.trim() : ''; };
        metaTitle = g('title') || g('dc:title');
        metaCreator = g('creator') || g('dc:creator');
      }
    } catch (e) {}
    // 画板名优先取 artwork 目录名；若有 manifest/graphicContent 的 name 也保留去重
    const boards = [];
    artboardNames.forEach(function (n) {
      const clean = n.replace(/[-_][0-9a-f]{8,}$/i, '') || n;
      boards.push({ name: clean });
    });
    if (!boards.length && texts.length) boards.push({ name: texts[0] });
    api.check(token);
    mountDesign(entry, body, token, opts, api, {
      kicker: 'Adobe XD · 原型预览',
      title: metaTitle || entry.name.replace(/\.xd$/i, ''),
      subtitle: (boards.length || 0) + ' 个画板 · ' + renditions.length + ' 张渲染图',
      chips: [{ html: '<b>' + boards.length + '</b> 画板' }, { html: '<b>' + texts.length + '</b> 文本内容' }, previewUrl ? '含内嵌渲染图' : '无渲染图'].filter(Boolean),
      preview: previewUrl ? { src: previewUrl, badge: 'XD · 内嵌渲染预览' } : null,
      phMark: 'Xd', phGrad: 'linear-gradient(145deg,#db2777,#f472b6)', phTitle: '这个 XD 文件没有内嵌渲染图',
      phSub: '右侧列出了 artwork 中的画板与可提取的文本内容',
      sections: [
        boards.length ? { title: '画板', count: boards.length, html: '<div class="design-list">' + boards.slice(0, 40).map(function (b) { return '<div class="design-list-row"><span class="design-list-name">' + api.esc(b.name) + '</span><span class="design-list-meta">artboard</span></div>'; }).join('') + '</div>' } : null,
        texts.length ? { title: '文本内容', count: texts.length, html: '<div class="design-textlist">' + texts.slice(0, 80).map(function (t) { return '<div class="design-textitem">' + api.esc(truncate(t, 320)) + '</div>'; }).join('') + '</div>' } : null,
        { title: '文档信息', html: kvHtml([
          ['格式', 'Adobe XD 原型文件'],
          ['渲染图', renditions.length + ' 张'],
          ['画板数据', agcs.length + ' 个 .agc 文件'],
          metaCreator ? ['创建者', api.esc(metaCreator)] : null,
          ['文件大小', api.fmtSize(entry.size)]
        ]) }
      ],
      note: '预览来自 XD 文件内嵌的 <b>renditions</b> 渲染图与 artwork 结构；交互热点、原型连线与矢量编辑请在 Adobe XD 中打开。',
      extra: ' · Adobe XD · ' + (boards.length || 0) + ' 个画板'
    });
  }

  function pdfSetup() {
    if (window.pdfjsLib) {
      try { pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('../../node_modules/pdfjs-dist/build/pdf.worker.min.js', document.baseURI).href; } catch (e) {}
    }
  }
  pdfSetup();

  async function renderAi(entry, body, token, opts, api) {
    const res = await api.omni.readBuffer(entry.path, { maxBytes: 520 * 1024 * 1024 });
    api.check(token);
    if (!res || res.truncated) throw new Error('AI 文件过大');
    const u = api.u8(res.data);
    let isPdf = false;
    const probe = Math.min(u.length, 2048);
    for (let i = 0; i + 5 <= probe; i++) {
      if (u[i] === 0x25 && u[i + 1] === 0x50 && u[i + 2] === 0x44 && u[i + 3] === 0x46 && u[i + 4] === 0x2D) { isPdf = true; break; }
    }
    if (!isPdf) {
      const head = latin1(u.subarray(0, Math.min(u.length, 256 * 1024)));
      const pick = function (re) { const m = re.exec(head); return m ? m[1].trim() : ''; };
      const title = pick(/%%Title:\s*(.+)/i), creator = pick(/%%Creator:\s*(.+)/i), bbox = pick(/%%BoundingBox:\s*(.+)/i);
      const lines = head.split(/\r?\n/).filter(function (l) { return /^%%(Title|Creator|CreationDate|BoundingBox|HiResBoundingBox|Pages):/i.test(l); }).slice(0, 14);
      formatNotice(api, entry, body, token, opts, {
        sub: 'Adobe Illustrator · 旧版 PostScript',
        mark: 'Ai',
        grad: 'linear-gradient(140deg,#9d174d,#f472b6)',
        msg: '这是旧版 <b>PostScript</b> 结构的 AI 文件，没有内嵌 PDF 兼容页面，星阅无法直接渲染画面。',
        extra: '<div><div class="fb-sec-h">PostScript 文档信息</div>' +
          (title || creator || bbox ? '<dl class="meta-grid">' + (title ? '<dt>标题</dt><dd>' + api.esc(title) + '</dd>' : '') + (creator ? '<dt>创建程序</dt><dd>' + api.esc(creator) + '</dd>' : '') + (bbox ? '<dt>BoundingBox</dt><dd>' + api.esc(bbox) + '</dd>' : '') + '</dl>' : '') +
          (lines.length ? '<div class="extract-box">' + api.esc(lines.join('\n')) + '</div>' : '') +
          '<p class="design-inline-note">你可以用 Illustrator 重新保存为带 PDF 兼容层的 AI，或导出 PDF / PNG 后再用星阅查看。</p></div>'
      });
      return;
    }
    if (!window.pdfjsLib) throw new Error('PDF 预览引擎未加载');
    const ab = api.toAB(res.data);
    const base = new URL('../../node_modules/pdfjs-dist/', document.baseURI).href;
    const task = pdfjsLib.getDocument({ data: ab, cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/' });
    let pdf;
    try { pdf = await task.promise; }
    catch (e) { throw new Error('AI 内嵌 PDF 页面解析失败：' + ((e && e.message) || e)); }
    api.onCleanup(function () { try { pdf.destroy(); } catch (e) {} });
    api.check(token);
    const pageCount = pdf.numPages || 1;
    const page = await pdf.getPage(1);
    api.check(token);
    const vp1 = page.getViewport({ scale: 1 });
    const scale = Math.max(1, Math.min(3.2, 1500 / Math.max(1, vp1.width)));
    const vp = page.getViewport({ scale: scale });
    const rawCanvas = document.createElement('canvas');
    rawCanvas.width = Math.max(1, Math.round(vp.width));
    rawCanvas.height = Math.max(1, Math.round(vp.height));
    const ctx = rawCanvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, rawCanvas.width, rawCanvas.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    api.check(token);
    let info = {};
    try { const md = await pdf.getMetadata(); info = (md && md.info) || {}; } catch (e) {}
    const wmm = Math.round(vp1.width / 72 * 25.4), hmm = Math.round(vp1.height / 72 * 25.4);
    mountDesign(entry, body, token, opts, api, {
      kicker: 'Adobe Illustrator · AI 预览',
      title: info.Title || entry.name.replace(/\.ai$/i, ''),
      subtitle: 'PDF 兼容页面 · 第 1 页 / 共 ' + pageCount + ' 页',
      chips: [{ html: '<b>' + pageCount + '</b> 页' }, Math.round(vp1.width) + ' × ' + Math.round(vp1.height) + ' pt', 'PDF 兼容'],
      preview: { element: rawCanvas, width: rawCanvas.width, height: rawCanvas.height, badge: 'AI · PDF 兼容预览', lbEntry: entry },
      sections: [
        { title: '画板', html: kvHtml([
          ['第 1 页尺寸', Math.round(vp1.width) + ' × ' + Math.round(vp1.height) + ' pt（约 ' + wmm + ' × ' + hmm + ' mm）'],
          ['页数', pageCount + ' 页' + (pageCount > 1 ? '（当前显示第 1 页）' : '')]
        ]) },
        { title: '文档信息', html: kvHtml([
          ['格式', 'Adobe Illustrator（PDF 兼容）'],
          info.Creator ? ['创建程序', api.esc(String(info.Creator))] : null,
          info.Producer ? ['PDF 生成器', api.esc(String(info.Producer))] : null,
          info.CreationDate ? ['创建时间', api.esc(String(info.CreationDate))] : null,
          ['文件大小', api.fmtSize(entry.size)]
        ]) }
      ],
      note: 'AI 的 PDF 兼容页面由内置 PDF 引擎渲染。专色、图层、混合模式与实时效果以 Illustrator 为准' + (pageCount > 1 ? '；当前只显示第 1 页。' : '。'),
      extra: ' · AI · PDF 兼容预览' + (pageCount > 1 ? ' · 共 ' + pageCount + ' 页' : '')
    });
  }

  async function renderEps(entry, body, token, opts, api) {
    const res = await api.omni.readBuffer(entry.path, { maxBytes: 160 * 1024 * 1024 });
    api.check(token);
    const u = api.u8(res.data);
    let tiff = null, psStart = 0, psLen = 0, hasTiff = false;
    if (u.length >= 30 && u[0] === 0xC5 && u[1] === 0xD0 && u[2] === 0xD3 && u[3] === 0xC6) {
      psStart = rd32le(u, 4); psLen = rd32le(u, 8);
      const tiffStart = rd32le(u, 20), tiffLen = rd32le(u, 24);
      if (tiffLen > 0 && tiffStart + tiffLen <= u.length) { tiff = u.subarray(tiffStart, tiffStart + tiffLen); hasTiff = true; }
    }
    // 提取 PostScript 前部的信息
    let psSlice;
    if (u[0] === 0xC5 && u[1] === 0xD0 && u[2] === 0xD3 && u[3] === 0xC6) {
      const st = Math.max(0, Math.min(u.length, psStart));
      psSlice = u.subarray(st, Math.min(u.length, st + Math.min(psLen || 128 * 1024, 256 * 1024)));
    } else psSlice = u.subarray(0, Math.min(u.length, 256 * 1024));
    let head = decodeBytes(psSlice, 'utf-8');
    if (head.indexOf('\uFFFD') >= 0) head = latin1(psSlice);
    const pick = function (re) { const m = re.exec(head); return m ? m[1].trim() : ''; };
    const title = pick(/%%Title:\s*(.+)/i), creator = pick(/%%Creator:\s*(.+)/i);
    const bbox = pick(/%%(?:HiRes)?BoundingBox:\s*(.+)/i);
    const lines = head.split(/\r?\n/).filter(function (l) { return /^%%(Title|Creator|CreationDate|BoundingBox|HiResBoundingBox|Pages|DocumentProcessColors|DocumentSuppliedResources):/i.test(l); }).slice(0, 16);

    let canvas = null;
    if (tiff) {
      try {
        const ab = tiff.buffer.slice(tiff.byteOffset, tiff.byteOffset + tiff.byteLength);
        const ifds = UTIF.decode(ab);
        if (ifds && ifds.length) {
          UTIF.decodeImage(ab, ifds[0]);
          const rgba = UTIF.toRGBA8(ifds[0]);
          if (ifds[0].width && ifds[0].height) canvas = canvasFromRgba(ifds[0].width, ifds[0].height, rgba);
        }
      } catch (e) { canvas = null; }
    }
    if (canvas) {
      mountDesign(entry, body, token, opts, api, {
        kicker: 'EPS · 内嵌预览',
        title: title || entry.name.replace(/\.eps$/i, ''),
        subtitle: 'EPS 矢量文件 · 内嵌 TIFF 兼容预览',
        chips: [{ html: '<b>' + canvas.width + ' × ' + canvas.height + '</b> px' }, 'TIFF 预览'],
        preview: { element: canvas, width: canvas.width, height: canvas.height, badge: 'EPS · 内嵌预览', lbEntry: entry },
        sections: [
          { title: '文档信息', html: kvHtml([
            ['格式', 'EPS（DOS EPS Binary）'],
            creator ? ['创建程序', api.esc(creator)] : null,
            bbox ? ['BoundingBox', api.esc(bbox)] : null,
            ['预览尺寸', canvas.width + ' × ' + canvas.height + ' px'],
            ['文件大小', api.fmtSize(entry.size)]
          ]) },
          lines.length ? { title: 'PostScript 头信息', html: '<div class="design-code">' + api.esc(lines.join('\n')) + '</div>' } : null
        ],
        note: 'EPS 预览来自文件内嵌的 <b>TIFF</b> 兼容图像；高分辨率矢量内容与专色请用 Illustrator / Ghostscript 查看。',
        extra: ' · EPS · 内嵌预览'
      });
      return;
    }
    formatNotice(api, entry, body, token, opts, {
      sub: 'EPS 矢量文件' + (hasTiff ? ' · 内嵌预览无法解码' : ' · 无内嵌 TIFF 预览'),
      mark: 'EPS',
      grad: 'linear-gradient(140deg,#9d174d,#f472b6)',
      msg: '这个 EPS 文件' + (hasTiff ? '内嵌的 TIFF 预览无法解码' : '没有内嵌 TIFF 兼容预览图') + '，星阅无法直接渲染 EPS 矢量画面。',
      extra: '<div><div class="fb-sec-h">PostScript 文档信息</div>' +
        (title || creator || bbox ? '<dl class="meta-grid">' + (title ? '<dt>标题</dt><dd>' + api.esc(title) + '</dd>' : '') + (creator ? '<dt>创建程序</dt><dd>' + api.esc(creator) + '</dd>' : '') + (bbox ? '<dt>BoundingBox</dt><dd>' + api.esc(bbox) + '</dd>' : '') + '</dl>' : '') +
        (lines.length ? '<div class="extract-box">' + api.esc(lines.join('\n')) + '</div>' : '') +
        '<p class="design-inline-note">可用 Ghostscript / Illustrator 将 EPS 转为 PDF 或 PNG 后再用星阅预览。</p></div>'
    });
  }

  async function renderDesign(entry, body, token, opts, api) {
    const ext = String(entry.ext || '').toLowerCase();
    if (ext === 'ai') return renderAi(entry, body, token, opts, api);
    if (ext === 'eps') return renderEps(entry, body, token, opts, api);
    if (ext === 'sketch') return renderSketch(entry, body, token, opts, api);
    if (ext === 'fig') return renderFig(entry, body, token, opts, api);
    if (ext === 'xd') return renderXd(entry, body, token, opts, api);
    formatNotice(api, entry, body, token, opts, {
      sub: '设计文件',
      msg: '暂不支持这个设计文件的预览。',
      extra: ''
    });
  }

  /* =====================================================================
     4. QOI 图片
     ===================================================================== */
  function decodeQoi(u) {
    if (u.length < 22 || u[0] !== 0x71 || u[1] !== 0x6F || u[2] !== 0x69 || u[3] !== 0x66) throw new Error('不是有效的 QOI 文件（缺少 qoif 标识）');
    const w = rd32(u, 4), h = rd32(u, 8);
    if (!w || !h || w > 20000 || h > 20000 || w * h > MAX_IMG_PIXELS) throw new Error('QOI 图片尺寸无效或过大（' + w + '×' + h + '）');
    const channels = u[12], colorspace = u[13];
    if (channels !== 3 && channels !== 4) throw new Error('QOI 通道数无效');
    const total = w * h;
    const out = new Uint8ClampedArray(total * 4);
    const index = new Uint8Array(64 * 4);
    let r = 0, g = 0, b = 0, a = 255;
    let p = 14, op = 0, pixels = 0;
    const hash = function () { return (r * 3 + g * 5 + b * 7 + a * 11) % 64; };
    while (pixels < total) {
      if (p >= u.length) throw new Error('QOI 像素数据不完整');
      const byte = u[p++];
      let run = 1;
      if (byte === 0xFE) {
        if (p + 2 >= u.length) throw new Error('QOI RGB 像素数据不完整');
        r = u[p++]; g = u[p++]; b = u[p++];
      } else if (byte === 0xFF) {
        if (p + 3 >= u.length) throw new Error('QOI RGBA 像素数据不完整');
        r = u[p++]; g = u[p++]; b = u[p++]; a = u[p++];
      } else if ((byte & 0xC0) === 0x00) {
        const off = (byte & 0x3F) * 4;
        r = index[off]; g = index[off + 1]; b = index[off + 2]; a = index[off + 3];
      } else if ((byte & 0xC0) === 0x40) {
        r = (r + ((byte >> 4) & 3) - 2) & 255;
        g = (g + ((byte >> 2) & 3) - 2) & 255;
        b = (b + (byte & 3) - 2) & 255;
      } else if ((byte & 0xC0) === 0x80) {
        if (p >= u.length) throw new Error('QOI LUMA 像素数据不完整');
        const b2 = u[p++];
        const vg = (byte & 0x3F) - 32;
        r = (r + vg - 8 + ((b2 >> 4) & 0x0F)) & 255;
        g = (g + vg) & 255;
        b = (b + vg - 8 + (b2 & 0x0F)) & 255;
      } else {
        run = (byte & 0x3F) + 1;
      }
      if ((byte & 0xC0) !== 0xC0) {
        const off = hash() * 4;
        index[off] = r; index[off + 1] = g; index[off + 2] = b; index[off + 3] = a;
      }
      for (let k = 0; k < run && pixels < total; k++) {
        out[op++] = r; out[op++] = g; out[op++] = b; out[op++] = a;
        pixels++;
      }
    }
    return { width: w, height: h, rgba: out, channels: channels, colorspace: colorspace };
  }

  async function renderQoi(entry, body, token, opts, api) {
    const res = await api.omni.readBuffer(entry.path, { maxBytes: 200 * 1024 * 1024 });
    api.check(token);
    if (!res || res.truncated) throw new Error('QOI 文件过大');
    let img;
    try { img = decodeQoi(api.u8(res.data)); } catch (e) { throw new Error('QOI 解码失败：' + ((e && e.message) || e)); }
    api.check(token);
    const canvas = canvasFromRgba(img.width, img.height, img.rgba);
    body.innerHTML = '';
    api.openImageStage(body, opts, {
      element: canvas, width: img.width, height: img.height, sizeText: api.fmtSize(entry.size),
      badge: 'QOI 无损图像', lbEntry: entry
    });
    opts.setExtra(' · ' + img.width + '×' + img.height + ' · ' + (img.channels === 4 ? 'RGBA' : 'RGB'));
  }

  /* =====================================================================
     5. Radiance HDR / RGBE
     ===================================================================== */
  function decodeHdr(u) {
    // 解析 ASCII 头部
    let p = 0;
    const lines = [];
    let guard = 0;
    while (p < u.length && guard++ < 200) {
      let s = '';
      while (p < u.length && u[p] !== 10) {
        if (u[p] !== 13) s += String.fromCharCode(u[p]);
        p++;
      }
      if (p < u.length) p++;
      if (!s.length) break;
      lines.push(s);
      if (lines.length === 1 && !/^#\?(RADIANCE|RGBE)/i.test(s)) throw new Error('不是有效的 Radiance HDR 文件');
    }
    if (!lines.length || !/^#\?(RADIANCE|RGBE)/i.test(lines[0] || '') && !lines.some(function (l) { return /^FORMAT\s*=/i.test(l); })) {
      throw new Error('不是有效的 Radiance HDR 文件');
    }
    // 分辨率行
    let resLine = '';
    while (p < u.length) {
      let s = '';
      while (p < u.length && u[p] !== 10) { if (u[p] !== 13) s += String.fromCharCode(u[p]); p++; }
      if (p < u.length) p++;
      if (s.trim()) { resLine = s.trim(); break; }
    }
    let m = /^-Y\s+(\d+)\s+\+X\s+(\d+)$/.exec(resLine);
    let invalid = false;
    if (!m) { m = /^\+Y\s+(\d+)\s+\+X\s+(\d+)$/.exec(resLine); }
    if (!m) throw new Error('HDR 分辨率行无效（仅支持标准 -Y H +X W 扫描线）');
    const h = parseInt(m[1], 10), w = parseInt(m[2], 10);
    if (!w || !h || w > 30000 || h > 30000 || w * h > 24 * 1024 * 1024) throw new Error('HDR 图像尺寸无效或过大（' + w + '×' + h + '）');
    const rgbe = new Uint8Array(w * h * 4);
    let pos = p;
    for (let y = 0; y < h; y++) {
      if (pos + 4 > u.length) throw new Error('HDR 像素数据不完整');
      const isNew = w >= 8 && w <= 32767 && u[pos] === 2 && u[pos + 1] === 2 && (u[pos + 2] & 0x80) === 0;
      const rowOff = y * w * 4;
      if (!isNew) {
        // 旧式平铺格式：每像素 4 字节 RGBE
        if (pos + w * 4 > u.length) throw new Error('HDR 像素数据不完整');
        rgbe.set(u.subarray(pos, pos + w * 4), rowOff);
        pos += w * 4;
        continue;
      }
      const scanW = (u[pos + 2] << 8) | u[pos + 3];
      if (scanW !== w) throw new Error('HDR 扫描线宽度不一致');
      pos += 4;
      const chans = [new Uint8Array(w), new Uint8Array(w), new Uint8Array(w), new Uint8Array(w)];
      for (let c = 0; c < 4; c++) {
        let x = 0;
        while (x < w) {
          if (pos >= u.length) throw new Error('HDR RLE 数据不完整');
          const code = u[pos++];
          if (code > 128) {
            const run = code - 128;
            if (pos >= u.length) throw new Error('HDR RLE 数据不完整');
            const val = u[pos++];
            if (x + run > w) throw new Error('HDR RLE 游程越界');
            chans[c].fill(val, x, x + run); x += run;
          } else {
            if (code === 0) throw new Error('HDR RLE 零长度游程无效');
            if (pos + code > u.length) throw new Error('HDR RLE 字面量越界');
            if (x + code > w) throw new Error('HDR RLE 字面量越界');
            chans[c].set(u.subarray(pos, pos + code), x);
            pos += code; x += code;
          }
        }
      }
      for (let x = 0; x < w; x++) {
        const o = rowOff + x * 4;
        rgbe[o] = chans[0][x]; rgbe[o + 1] = chans[1][x]; rgbe[o + 2] = chans[2][x]; rgbe[o + 3] = chans[3][x];
      }
    }
    // 自动曝光（对数平均亮度）+ Reinhard 色调映射 + sRGB gamma
    let sumLog = 0, cnt = 0;
    const step = Math.max(1, Math.floor((w * h) / 120000));
    for (let i = 0; i < w * h; i += step) {
      const e = rgbe[i * 4 + 3];
      if (!e) continue;
      const f = Math.pow(2, e - 136);
      const lum = (0.2126 * rgbe[i * 4] + 0.7152 * rgbe[i * 4 + 1] + 0.0722 * rgbe[i * 4 + 2]) * f;
      if (lum > 1e-5) { sumLog += Math.log(lum); cnt++; }
    }
    const avgLog = cnt ? Math.exp(sumLog / cnt) : 0.18;
    const exposure = 0.18 / Math.max(1e-5, avgLog);
    // sRGB 传输曲线近似
    function gamma(v) { v = Math.max(0, Math.min(1, v)); return v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055; }
    const out = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const e = rgbe[i * 4 + 3], o = i * 4;
      if (!e) { out[o] = out[o + 1] = out[o + 2] = 0; out[o + 3] = 255; continue; }
      const f = Math.pow(2, e - 136) * exposure;
      // Reinhard 压缩
      const r = rgbe[i * 4] * f, g = rgbe[i * 4 + 1] * f, b = rgbe[i * 4 + 2] * f;
      out[o] = Math.round(gamma(r / (1 + r)) * 255);
      out[o + 1] = Math.round(gamma(g / (1 + g)) * 255);
      out[o + 2] = Math.round(gamma(b / (1 + b)) * 255);
      out[o + 3] = 255;
    }
    return { width: w, height: h, rgba: out, headerLines: lines.length };
  }

  async function renderHdr(entry, body, token, opts, api) {
    const res = await api.omni.readBuffer(entry.path, { maxBytes: 260 * 1024 * 1024 });
    api.check(token);
    if (!res || res.truncated) throw new Error('HDR 文件过大');
    let img;
    try { img = decodeHdr(api.u8(res.data)); } catch (e) { throw new Error('HDR 解码失败：' + ((e && e.message) || e)); }
    api.check(token);
    const canvas = canvasFromRgba(img.width, img.height, img.rgba);
    body.innerHTML = '';
    const stage = api.openImageStage(body, opts, {
      element: canvas, width: img.width, height: img.height, sizeText: api.fmtSize(entry.size),
      badge: 'Radiance HDR · 自动曝光', lbEntry: entry
    });
    const noteChip = document.createElement('span');
    noteChip.className = 'img-chip'; noteChip.textContent = 'Reinhard 色调映射';
    if (stage && stage.topLeft) stage.topLeft.appendChild(noteChip);
    opts.setExtra(' · ' + img.width + '×' + img.height + ' · HDR');
  }

  /* =====================================================================
     6. 3D 模型 OBJ / STL / PLY / 3MF / glTF / GLB
     ===================================================================== */
  function ModelBuilder() {
    this.verts = [];
    this.faces = [];
    this.faceColors = null;
    this.vertexCount = 0;
    this.totalFaces = 0;
    this.truncated = false;
    this.hasColors = false;
  }
  ModelBuilder.prototype.addVertex = function (x, y, z) {
    this.verts.push(x, y, z);
    return this.vertexCount++;
  };
  ModelBuilder.prototype.addTriangle = function (a, b, c, color) {
    this.totalFaces++;
    if (this.faces.length / 3 >= MAX_MODEL_FACES) { this.truncated = true; return; }
    this.faces.push(a, b, c);
    if (color) {
      if (!this.faceColors) { this.faceColors = []; const prev = this.faces.length / 3 - 1; for (let i = 0; i < prev; i++) this.faceColors.push(null); }
      this.faceColors.push([color[0], color[1], color[2]]);
    } else if (this.faceColors) this.faceColors.push(null);
  };
  ModelBuilder.prototype.colorOf = function (colors, idxs) {
    if (!colors) return null;
    let r = 0, g = 0, b = 0, n = 0;
    idxs.forEach(function (i) {
      if (colors[i]) { r += colors[i][0]; g += colors[i][1]; b += colors[i][2]; n++; }
    });
    return n ? [r / n, g / n, b / n] : null;
  };
  ModelBuilder.prototype.finish = function (zUp) {
    let verts = new Float32Array(this.verts);
    if (zUp) {
      // CAD / 3D 打印 / 测绘模型通常为 Z 轴向上；显示层统一为 Y 轴向上（保持右手系与三角面绕序）
      verts = new Float32Array(verts.length);
      for (let i = 0; i + 2 < this.verts.length; i += 3) {
        verts[i] = this.verts[i];
        verts[i + 1] = this.verts[i + 2];
        verts[i + 2] = -this.verts[i + 1];
      }
    }
    return {
      verts: verts, faces: new Uint32Array(this.faces),
      faceColors: this.faceColors, vertexCount: this.vertexCount,
      faceCount: this.faces.length / 3, totalFaces: this.totalFaces, truncated: this.truncated
    };
  };

  function parseObj(u, builder) {
    const lines = decodeBytes(u, 'utf-8').split(/\r?\n/);
    const colors = [];
    let hasVColors = false;
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li].trim();
      if (!line || line[0] === '#') continue;
      if (line.startsWith('v ')) {
        const p = line.split(/\s+/);
        const x = parseFloat(p[1]), y = parseFloat(p[2]), z = parseFloat(p[3]);
        if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue;
        const vi = builder.addVertex(x, y, z);
        if (p.length >= 7) {
          let r = parseFloat(p[4]), g = parseFloat(p[5]), b = parseFloat(p[6]);
          if (isFinite(r) && isFinite(g) && isFinite(b)) {
            if (r > 1 || g > 1 || b > 1) { r /= 255; g /= 255; b /= 255; }
            colors[vi] = [Math.min(1, Math.max(0, r)), Math.min(1, Math.max(0, g)), Math.min(1, Math.max(0, b))];
            hasVColors = true;
          }
        }
      } else if (line.startsWith('f ')) {
        const p = line.split(/\s+/).slice(1);
        if (p.length < 3) continue;
        const idxs = [];
        for (let i = 0; i < p.length; i++) {
          const raw = p[i].split('/')[0];
          let n = parseInt(raw, 10);
          if (!isFinite(n) || n === 0) continue;
          if (n < 0) n = builder.vertexCount + n + 1; // 转为 1-based
          else n = n;
          if (n < 1 || n > builder.vertexCount) continue;
          idxs.push(n - 1);
        }
        if (idxs.length < 3) continue;
        for (let i = 1; i < idxs.length - 1; i++) {
          const tri = [idxs[0], idxs[i], idxs[i + 1]];
          builder.addTriangle(tri[0], tri[1], tri[2], hasVColors ? builder.colorOf(colors, tri) : null);
        }
      }
    }
  }

  function parseStl(u, builder) {
    let binary = false, count = 0;
    if (u.length >= 84) {
      const n = rd32le(u, 80);
      if (n > 0 && 84 + n * 50 <= u.length && 84 + n * 50 >= u.length - 2) { binary = true; count = n; }
    }
    if (binary) {
      const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
      const lim = Math.min(count, MAX_MODEL_FACES);
      builder.totalFaces = count;
      if (count > MAX_MODEL_FACES) builder.truncated = true;
      for (let i = 0; i < lim; i++) {
        const off = 84 + i * 50 + 12;
        const a = builder.addVertex(dv.getFloat32(off, true), dv.getFloat32(off + 4, true), dv.getFloat32(off + 8, true));
        const b = builder.addVertex(dv.getFloat32(off + 12, true), dv.getFloat32(off + 16, true), dv.getFloat32(off + 20, true));
        const c = builder.addVertex(dv.getFloat32(off + 24, true), dv.getFloat32(off + 28, true), dv.getFloat32(off + 32, true));
        builder.totalFaces--; // addTriangle 会累加，上面已手动设置
        builder.addTriangle(a, b, c, null);
      }
      if (lim === 0) builder.totalFaces = 0;
      return;
    }
    const text = decodeBytes(u, 'utf-8');
    if (!/\bfacet\b/i.test(text.slice(0, 4096)) && !/\bvertex\b/i.test(text)) throw new Error('STL 文件没有可用的三角面数据');
    const lines = text.split(/\r?\n/);
    let tri = [];
    const re = /^\s*vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/i;
    for (let i = 0; i < lines.length; i++) {
      const m = re.exec(lines[i]);
      if (!m) continue;
      const x = parseFloat(m[1]), y = parseFloat(m[2]), z = parseFloat(m[3]);
      if (!isFinite(x) || !isFinite(y) || !isFinite(z)) continue;
      tri.push([x, y, z]);
      if (tri.length === 3) {
        const a = builder.addVertex(tri[0][0], tri[0][1], tri[0][2]);
        const b = builder.addVertex(tri[1][0], tri[1][1], tri[1][2]);
        const c = builder.addVertex(tri[2][0], tri[2][1], tri[2][2]);
        builder.addTriangle(a, b, c, null);
        tri = [];
      }
    }
  }

  const PLY_TYPES = {
    char: [1, 'getInt8'], int8: [1, 'getInt8'], uchar: [1, 'getUint8'], uint8: [1, 'getUint8'],
    short: [2, 'getInt16'], int16: [2, 'getInt16'], ushort: [2, 'getUint16'], uint16: [2, 'getUint16'],
    int: [4, 'getInt32'], int32: [4, 'getInt32'], uint: [4, 'getUint32'], uint32: [4, 'getUint32'],
    float: [4, 'getFloat32'], float32: [4, 'getFloat32'], double: [8, 'getFloat64'], float64: [8, 'getFloat64']
  };
  function parsePly(u, builder) {
    const headEnd = u.indexOf(0x65, 0); // 找 end_header（逐字节搜索更稳妥）
    let pos = 0, headerEnd = -1;
    const headerLines = [];
    while (pos < u.length && pos < 65536) {
      let end = pos; while (end < u.length && u[end] !== 10) end++;
      let s = ''; for (let i = pos; i < end; i++) if (u[i] !== 13) s += String.fromCharCode(u[i]);
      headerLines.push(s);
      pos = end < u.length ? end + 1 : u.length;
      if (s.trim() === 'end_header') { headerEnd = pos; break; }
    }
    if (headerEnd < 0) throw new Error('PLY 缺少 end_header');
    let format = '', elements = [], cur = null;
    for (let i = 0; i < headerLines.length; i++) {
      const parts = headerLines[i].trim().split(/\s+/);
      if (parts[0] === 'format') format = parts[1];
      else if (parts[0] === 'element') { cur = { name: parts[1], count: parseInt(parts[2], 10) || 0, props: [] }; elements.push(cur); }
      else if (parts[0] === 'property' && cur) {
        if (parts[1] === 'list') cur.props.push({ list: true, countType: parts[2], type: parts[3], name: parts[4] });
        else cur.props.push({ list: false, type: parts[1], name: parts[2] });
      }
    }
    if (!format) throw new Error('PLY 缺少 format 声明');
    const vElem = elements.find(function (e) { return e.name === 'vertex'; });
    const fElem = elements.find(function (e) { return e.name === 'face'; });
    if (!vElem) throw new Error('PLY 缺少 vertex 元素');
    const vertexColors = [];
    function normColor(v) { return v > 1 ? v / 255 : v; }
    if (format === 'ascii') {
      const tokens = decodeBytes(u.subarray(headerEnd), 'utf-8').trim().split(/\s+/);
      let ti = 0;
      const next = function () { return tokens[ti++]; };
      for (let ei = 0; ei < elements.length; ei++) {
        const el = elements[ei];
        for (let k = 0; k < el.count; k++) {
          let x = 0, y = 0, z = 0, r = null, g = null, b = null;
          let faceIdxs = null;
          for (let pi = 0; pi < el.props.length; pi++) {
            const pr = el.props[pi];
            if (pr.list) {
              const n = parseInt(next(), 10) || 0;
              const arr = [];
              for (let j = 0; j < n; j++) arr.push(parseInt(next(), 10));
              if (el === fElem && /vertex_indices|vertex_index/i.test(pr.name)) faceIdxs = arr;
            } else {
              const val = parseFloat(next());
              if (el === vElem) {
                if (pr.name === 'x') x = val; else if (pr.name === 'y') y = val; else if (pr.name === 'z') z = val;
                else if (/^(red|r)$/i.test(pr.name)) r = val; else if (/^(green|g)$/i.test(pr.name)) g = val; else if (/^(blue|b)$/i.test(pr.name)) b = val;
              }
            }
          }
          if (el === vElem) {
            const vi = builder.addVertex(x, y, z);
            if (r != null && g != null && b != null) vertexColors[vi] = [normColor(r), normColor(g), normColor(b)];
          } else if (el === fElem && faceIdxs && faceIdxs.length >= 3) {
            for (let j = 1; j < faceIdxs.length - 1; j++) {
              const tri = [faceIdxs[0], faceIdxs[j], faceIdxs[j + 1]];
              builder.addTriangle(tri[0], tri[1], tri[2], builder.colorOf(vertexColors, tri));
            }
          }
        }
      }
      return;
    }
    if (format !== 'binary_little_endian' && format !== 'binary_big_endian') throw new Error('不支持的 PLY 编码：' + format);
    const le = format === 'binary_little_endian';
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let p = headerEnd;
    function scalar(type) {
      const info = PLY_TYPES[type];
      if (!info) throw new Error('PLY 类型不支持：' + type);
      const val = dv[info[1]](p, le); p += info[0]; return val;
    }
    function skip(type) { const info = PLY_TYPES[type]; if (!info) throw new Error('PLY 类型不支持：' + type); p += info[0]; }
    for (let ei = 0; ei < elements.length; ei++) {
      const el = elements[ei];
      for (let k = 0; k < el.count; k++) {
        let x = 0, y = 0, z = 0, r = null, g = null, b = null;
        let faceIdxs = null;
        for (let pi = 0; pi < el.props.length; pi++) {
          const pr = el.props[pi];
          if (pr.list) {
            const n = scalar(pr.countType);
            const arr = [];
            const itemSize = PLY_TYPES[pr.type] ? PLY_TYPES[pr.type][0] : 0;
            const wantFace = el === fElem && /vertex_indices|vertex_index/i.test(pr.name);
            for (let j = 0; j < n; j++) {
              if (wantFace) arr.push(scalar(pr.type));
              else skip(pr.type);
            }
            if (wantFace) faceIdxs = arr;
          } else {
            const val = scalar(pr.type);
            if (el === vElem) {
              if (pr.name === 'x') x = val; else if (pr.name === 'y') y = val; else if (pr.name === 'z') z = val;
              else if (/^(red|r)$/i.test(pr.name)) r = val; else if (/^(green|g)$/i.test(pr.name)) g = val; else if (/^(blue|b)$/i.test(pr.name)) b = val;
            }
          }
        }
        if (el === vElem) {
          const vi = builder.addVertex(x, y, z);
          if (r != null && g != null && b != null) vertexColors[vi] = [normColor(r), normColor(g), normColor(b)];
        } else if (el === fElem && faceIdxs && faceIdxs.length >= 3) {
          for (let j = 1; j < faceIdxs.length - 1; j++) {
            const tri = [faceIdxs[0], faceIdxs[j], faceIdxs[j + 1]];
            builder.addTriangle(tri[0], tri[1], tri[2], builder.colorOf(vertexColors, tri));
          }
        }
      }
    }
  }

  async function parse3mf(u, builder) {
    let zip;
    try { zip = await JSZip.loadAsync(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); }
    catch (e) { throw new Error('3MF 容器解析失败：' + ((e && e.message) || e)); }
    const names = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir && /\.model$/i.test(n); });
    if (!names.length) throw new Error('3MF 中没有 .model 模型文件');
    names.sort(function (a, b) { return (/3dmodel\.model$/i.test(a) ? -1 : 0) - (/3dmodel\.model$/i.test(b) ? -1 : 0); });
    for (let ni = 0; ni < names.length; ni++) {
      const xml = await zip.file(names[ni]).async('string');
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      if (doc.getElementsByTagName('parsererror').length) throw new Error('3MF 模型 XML 解析失败');
      const meshes = Array.from(doc.getElementsByTagName('*')).filter(function (el) { return (el.localName || el.tagName) === 'mesh'; });
      for (let mi = 0; mi < meshes.length; mi++) {
        const mesh = meshes[mi];
        const base = builder.vertexCount;
        const vEls = Array.from(mesh.children || []).filter(function (el) { return (el.localName || el.tagName) === 'vertices'; });
        const vList = [];
        vEls.forEach(function (ve) { Array.from(ve.children || []).forEach(function (v) { if ((v.localName || v.tagName) === 'vertex') vList.push(v); }); });
        vList.forEach(function (v) {
          const x = parseFloat(v.getAttribute('x')), y = parseFloat(v.getAttribute('y')), z = parseFloat(v.getAttribute('z'));
          builder.addVertex(isFinite(x) ? x : 0, isFinite(y) ? y : 0, isFinite(z) ? z : 0);
        });
        const triEls = Array.from(mesh.children || []).filter(function (el) { return (el.localName || el.tagName) === 'triangles'; });
        triEls.forEach(function (te) {
          Array.from(te.children || []).forEach(function (t) {
            if ((t.localName || t.tagName) !== 'triangle') return;
            const a = parseInt(t.getAttribute('v1'), 10), b = parseInt(t.getAttribute('v2'), 10), c = parseInt(t.getAttribute('v3'), 10);
            if (!isFinite(a) || !isFinite(b) || !isFinite(c)) return;
            if (a < 0 || b < 0 || c < 0 || a >= vList.length || b >= vList.length || c >= vList.length) return;
            builder.addTriangle(base + a, base + b, base + c, null);
          });
        });
      }
    }
  }

  // glTF / GLB
  function mat4Identity() { return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; }
  function mat4Mul(a, b) { // 列主序 a*b
    const o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }
  function mat4FromNode(node) {
    if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix.slice();
    const t = node.translation || [0, 0, 0], q = node.rotation || [0, 0, 0, 1], s = node.scale || [1, 1, 1];
    let x = q[0], y = q[1], z = q[2], w = q[3];
    const len = Math.hypot(x, y, z, w) || 1; x /= len; y /= len; z /= len; w /= len;
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    return [
      (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0,
      (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0,
      (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0,
      t[0], t[1], t[2], 1
    ];
  }
  function transformPoint(m, x, y, z) {
    return [
      m[0] * x + m[4] * y + m[8] * z + m[12],
      m[1] * x + m[5] * y + m[9] * z + m[13],
      m[2] * x + m[6] * y + m[10] * z + m[14]
    ];
  }
  async function parseGltf(u, entry, builder, api, token) {
    let json, glbBin = null;
    const magic = u.length >= 12 ? ascii(u, 0, 4) : '';
    if (magic === 'glTF') {
      const version = rd32le(u, 4);
      if (version !== 2) throw new Error('仅支持 glTF 2.0 / GLB 文件（当前版本 ' + version + '）');
      let off = 12;
      while (off + 8 <= u.length) {
        const clen = rd32le(u, off), ctype = rd32le(u, off + 4);
        const cdata = u.subarray(off + 8, Math.min(u.length, off + 8 + clen));
        if (ctype === 0x4E4F534A) { try { json = JSON.parse(decodeBytes(cdata, 'utf-8')); } catch (e) { throw new Error('GLB JSON 块解析失败'); } }
        else if (ctype === 0x004E4942) glbBin = cdata;
        off += 8 + clen;
      }
      if (!json) throw new Error('GLB 缺少 JSON 块');
    } else {
      try { json = JSON.parse(decodeBytes(u, 'utf-8')); } catch (e) { throw new Error('glTF JSON 解析失败'); }
    }
    const buffers = [];
    const bufDefs = json.buffers || [];
    for (let i = 0; i < bufDefs.length; i++) {
      const bd = bufDefs[i];
      if (bd.uri) {
        if (/^data:/i.test(bd.uri)) buffers.push(dataUrlToBytes(bd.uri));
        else {
          const rel = decodeURIComponent(bd.uri);
          const r = await api.omni.readBuffer(joinPath(dirOf(entry.path), rel), { maxBytes: 300 * 1024 * 1024 });
          api.check(token);
          if (!r || r.truncated) throw new Error('glTF 外部缓冲文件过大');
          buffers.push(api.u8(r.data));
        }
      } else buffers.push(glbBin || new Uint8Array(0));
    }
    function bufSlice(index, byteOffset, byteLength) {
      const b = buffers[index];
      if (!b) throw new Error('glTF 缓冲索引无效');
      const start = byteOffset || 0, end = Math.max(start, start + byteLength);
      if (end > b.length) throw new Error('glTF 缓冲越界');
      return b.subarray(start, end);
    }
    const parts = json.bufferViews || [], accesses = json.accessors || [];
    const COMP = { 5120: [1, 'getInt8'], 5121: [1, 'getUint8'], 5122: [2, 'getInt16'], 5123: [2, 'getUint16'], 5125: [4, 'getUint32'], 5126: [4, 'getFloat32'] };
    const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
    function readAccessor(idx) {
      const acc = accesses[idx];
      if (!acc) throw new Error('glTF accessor 无效');
      const comp = COMP[acc.componentType], nc = NCOMP[acc.type];
      if (!comp || !nc) throw new Error('glTF accessor 类型暂不支持');
      const out = new Array(acc.count * nc);
      if (acc.bufferView == null) return out; // 全零
      const bv = parts[acc.bufferView];
      const bytes = bufSlice(bv.buffer, (bv.byteOffset || 0) + (acc.byteOffset || 0), 1); // 只做存在校验
      const baseOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
      const stride = bv.byteStride || comp[0] * nc;
      const dv = new DataView(buffers[bv.buffer].buffer, buffers[bv.buffer].byteOffset, buffers[bv.buffer].byteLength);
      const norm = !!acc.normalized;
      for (let i = 0; i < acc.count; i++) {
        const o = baseOffset + i * stride;
        for (let c = 0; c < nc; c++) {
          const val = dv[comp[1]](o + c * comp[0], true);
          out[i * nc + c] = val;
        }
      }
      return out;
    }
    function collectScene() {
      const scenes = json.scenes || [];
      const sceneIdx = json.scene != null ? json.scene : 0;
      const roots = scenes[sceneIdx] && scenes[sceneIdx].nodes ? scenes[sceneIdx].nodes.slice() : [];
      if (!roots.length && json.nodes) {
        // 没有 scene 信息时按全部根节点处理
        const childSet = new Set();
        json.nodes.forEach(function (n) { (n.children || []).forEach(function (c) { childSet.add(c); }); });
        json.nodes.forEach(function (n, i) { if (!childSet.has(i)) roots.push(i); });
      }
      return roots;
    }
    function visit(nodeIdx, parentMat, depth) {
      if (depth > 32) return;
      const node = (json.nodes || [])[nodeIdx];
      if (!node) return;
      const world = mat4Mul(parentMat, mat4FromNode(node));
      if (node.mesh != null) {
        const mesh = (json.meshes || [])[node.mesh];
        if (mesh) (mesh.primitives || []).forEach(function (prim) {
          if (prim.mode != null && prim.mode !== 4) return; // 仅三角面
          if (!prim.attributes || prim.attributes.POSITION == null) return;
          const pos = readAccessor(prim.attributes.POSITION);
          const vcount = pos.length / 3;
          const base = builder.vertexCount;
          const tmp = new Array(vcount);
          for (let i = 0; i < vcount; i++) {
            const tp = transformPoint(world, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
            tmp[i] = tp;
            builder.addVertex(tp[0], tp[1], tp[2]);
          }
          let color = null;
          try {
            const mat = prim.material != null && json.materials ? json.materials[prim.material] : null;
            const bc = mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorFactor;
            if (bc && bc.length >= 3) color = [bc[0], bc[1], bc[2]];
          } catch (e) {}
          let indices;
          if (prim.indices != null) indices = readAccessor(prim.indices);
          else { indices = new Array(vcount); for (let i = 0; i < vcount; i++) indices[i] = i; }
          for (let i = 0; i + 2 < indices.length; i += 3) {
            const a = indices[i], b = indices[i + 1], c = indices[i + 2];
            if (a < 0 || b < 0 || c < 0 || a >= vcount || b >= vcount || c >= vcount) continue;
            builder.addTriangle(base + a, base + b, base + c, color);
            if (builder.truncated) break;
          }
        });
      }
      (node.children || []).forEach(function (ci) { visit(ci, world, depth + 1); });
    }
    const roots = collectScene();
    const I = mat4Identity();
    roots.forEach(function (ri) { visit(ri, I, 0); });
  }

  async function parseModel(entry, api, token) {
    const ext = String(entry.ext || '').toLowerCase();
    const builder = new ModelBuilder();
    const start = Date.now();
    if (ext === 'gltf' || ext === 'glb') {
      const res = await api.omni.readBuffer(entry.path, { maxBytes: 300 * 1024 * 1024 });
      api.check(token);
      if (!res || res.truncated) throw new Error('模型文件过大');
      await parseGltf(api.u8(res.data), entry, builder, api, token);
    } else if (ext === 'obj') {
      const res = await api.omni.readBuffer(entry.path, { maxBytes: 180 * 1024 * 1024 });
      api.check(token);
      if (!res || res.truncated) throw new Error('OBJ 文件过大');
      parseObj(api.u8(res.data), builder);
    } else if (ext === 'stl') {
      const res = await api.omni.readBuffer(entry.path, { maxBytes: 220 * 1024 * 1024 });
      api.check(token);
      if (!res || res.truncated) throw new Error('STL 文件过大');
      parseStl(api.u8(res.data), builder);
    } else if (ext === 'ply') {
      const res = await api.omni.readBuffer(entry.path, { maxBytes: 220 * 1024 * 1024 });
      api.check(token);
      if (!res || res.truncated) throw new Error('PLY 文件过大');
      parsePly(api.u8(res.data), builder);
    } else if (ext === '3mf') {
      const res = await api.omni.readBuffer(entry.path, { maxBytes: 320 * 1024 * 1024 });
      api.check(token);
      if (!res || res.truncated) throw new Error('3MF 文件过大');
      await parse3mf(api.u8(res.data), builder);
    } else throw new Error('不支持的 3D 模型格式');
    const model = builder.finish(ext !== 'gltf' && ext !== 'glb');
    if (!model.faceCount) throw new Error('模型中没有可渲染的三角面');
    model.parseMs = Date.now() - start;
    return model;
  }

  function startModelViewer(body, token, opts, api, entry, model) {
    const ext = String(entry.ext || '').toUpperCase();
    opts.setExtra(' · ' + ext + ' · ' + model.totalFaces.toLocaleString('en-US') + ' 面');
    body.innerHTML =
      '<div class="model-shell">' +
        '<canvas class="model-canvas"></canvas>' +
        '<div class="model-hud tl">' +
          '<span class="img-chip"><b>' + api.esc(ext) + '</b> 3D 模型</span>' +
          '<span class="img-chip">' + model.vertexCount.toLocaleString('en-US') + ' 顶点</span>' +
          '<span class="img-chip">' + model.totalFaces.toLocaleString('en-US') + ' 三角面</span>' +
          '<span class="img-chip">' + api.fmtSize(entry.size) + '</span>' +
        '</div>' +
        '<div class="model-hud tr">' +
          '<button class="model-pill" data-m="reset" title="重置视角（双击画面）"><svg class="ic"><use href="#i-fit"/></svg>重置</button>' +
          '<button class="model-pill" data-m="wire" title="切换线框叠加"><svg class="ic"><use href="#i-layers"/></svg>线框</button>' +
          '<button class="model-pill" data-m="spin" title="自动缓慢旋转"><svg class="ic"><use href="#i-refresh"/></svg>自动旋转</button>' +
        '</div>' +
        '<div class="model-hint">拖动旋转 · 滚轮缩放 · 双击复位' + (model.truncated ? ' · 模型较大，仅绘制前 ' + MAX_MODEL_FACES.toLocaleString('en-US') + ' 个三角面' : '') + '</div>' +
      '</div>';
    const shell = body.querySelector('.model-shell');
    const canvas = body.querySelector('.model-canvas');
    const ctx = canvas.getContext('2d');
    const btnWire = body.querySelector('[data-m="wire"]');
    const btnSpin = body.querySelector('[data-m="spin"]');

    // 归一化到单位包围球
    const v = model.verts, nV = model.vertexCount;
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < nV; i++) {
      const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const cxm = (minX + maxX) / 2, cym = (minY + maxY) / 2, czm = (minZ + maxZ) / 2;
    let radius = 0;
    for (let i = 0; i < nV; i += Math.max(1, Math.floor(nV / 4000))) {
      const d = Math.hypot(v[i * 3] - cxm, v[i * 3 + 1] - cym, v[i * 3 + 2] - czm);
      if (d > radius) radius = d;
    }
    if (!isFinite(radius) || radius <= 1e-9) radius = 1;
    const scale = 1 / radius;
    const nrm = new Float32Array(nV * 3);
    for (let i = 0; i < nV; i++) {
      nrm[i * 3] = (v[i * 3] - cxm) * scale;
      nrm[i * 3 + 1] = (v[i * 3 + 1] - cym) * scale;
      nrm[i * 3 + 2] = (v[i * 3 + 2] - czm) * scale;
    }
    // 面列表（必要时均匀采样）
    const faceTotal = model.faceCount;
    const drawFaces = [];
    if (faceTotal <= MAX_MODEL_DRAW) { for (let i = 0; i < faceTotal; i++) drawFaces.push(i); }
    else { const step = faceTotal / MAX_MODEL_DRAW; for (let k = 0; k < MAX_MODEL_DRAW; k++) drawFaces.push(Math.min(faceTotal - 1, Math.floor(k * step))); }
    const drawnTotal = drawFaces.length;
    const fc = model.faceColors;
    // 颜色缓存
    const colorCache = new Map();
    function faceStyle(col, shade, spec) {
      const baseR = col ? Math.round(col[0] * 255) : 92;
      const baseG = col ? Math.round(col[1] * 255) : 150;
      const baseB = col ? Math.round(col[2] * 255) : 255;
      const q = Math.max(0.18, Math.min(1.32, shade));
      const sp = Math.max(0, Math.min(1, spec || 0)) * 64;
      const r = Math.min(255, Math.round(baseR * q + sp));
      const g = Math.min(255, Math.round(baseG * q + sp));
      const b = Math.min(255, Math.round(baseB * q + sp));
      const key = (r << 16) | (g << 8) | b;
      let s = colorCache.get(key);
      if (!s) { s = 'rgb(' + r + ',' + g + ',' + b + ')'; colorCache.set(key, s); }
      return s;
    }
    const DEF_YAW = 0.72, DEF_PITCH = 0.42;
    let yaw = DEF_YAW, pitch = DEF_PITCH, zoom = 1, wire = false, spinning = false;
    let W = 800, H = 600, dpr = 1, raf = 0, spinRaf = 0, needsRender = false;
    function schedule() {
      if (needsRender) return;
      needsRender = true;
      raf = requestAnimationFrame(function () { needsRender = false; if (api.alive(token)) render(); });
    }
    function render() {
      const rect = shell.getBoundingClientRect();
      W = Math.max(1, Math.round(rect.width)); H = Math.max(1, Math.round(rect.height));
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const cyaw = Math.cos(yaw), syaw = Math.sin(yaw), cpit = Math.cos(pitch), spit = Math.sin(pitch);
      const f = Math.min(W, H) * 0.37 * zoom;
      const camera = 3.3;
      const cx = W / 2, cy = H / 2;
      // 视图空间主光 / 辅光方向（单位向量）
      function norm3(x, y, z) { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; }
      const L1 = norm3(0.42, 0.58, 0.70), L2 = norm3(-0.62, 0.18, 0.46);
      const H1 = norm3(L1[0], L1[1], L1[2] + 1);
      const drawList = new Array(drawnTotal);
      const sx3 = new Float32Array(3), sy3 = new Float32Array(3), sz3 = new Float32Array(3);
      const px2 = new Float32Array(3), py2 = new Float32Array(3);
      let dc = 0;
      const faces = model.faces;
      for (let di = 0; di < drawnTotal; di++) {
        const fi = drawFaces[di];
        const ia = faces[fi * 3] * 3, ib = faces[fi * 3 + 1] * 3, ic = faces[fi * 3 + 2] * 3;
        let ok = true;
        for (let k = 0; k < 3; k++) {
          const ii = k === 0 ? ia : k === 1 ? ib : ic;
          const x = nrm[ii], y = nrm[ii + 1], z = nrm[ii + 2];
          const x1 = x * cyaw + z * syaw;
          const z1 = -x * syaw + z * cyaw;
          const y1 = y * cpit - z1 * spit;
          const z2 = y * spit + z1 * cpit;
          if (camera - z2 < 0.15) { ok = false; break; }
          sx3[k] = x1; sy3[k] = y1; sz3[k] = z2;
          const persp = camera / (camera - z2);
          px2[k] = cx + x1 * f * persp;
          py2[k] = cy - y1 * f * persp;
        }
        if (!ok) continue;
        // 用真实三维坐标求法线（而不是屏幕像素坐标），保证光照体现体积
        const e1x = sx3[1] - sx3[0], e1y = sy3[1] - sy3[0], e1z = sz3[1] - sz3[0];
        const e2x = sx3[2] - sx3[0], e2y = sy3[2] - sy3[0], e2z = sz3[2] - sz3[0];
        let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
        const nl = Math.hypot(nx, ny, nz);
        if (nl < 1e-10) continue;
        nx /= nl; ny /= nl; nz /= nl;
        if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        const key = Math.max(0, nx * L1[0] + ny * L1[1] + nz * L1[2]);
        const fill = Math.max(0, nx * L2[0] + ny * L2[1] + nz * L2[2]);
        const spec = Math.pow(Math.max(0, nx * H1[0] + ny * H1[1] + nz * H1[2]), 28);
        const rim = Math.pow(1 - Math.min(1, Math.abs(nz)), 3) * 0.18;
        const depthAvg = (sz3[0] + sz3[1] + sz3[2]) / 3;
        drawList[dc++] = {
          x0: px2[0], y0: py2[0], x1: px2[1], y1: py2[1], x2: px2[2], y2: py2[2],
          depth: depthAvg, style: faceStyle(fc ? fc[fi] : null, 0.27 + 0.70 * key + 0.20 * fill + rim, spec)
        };
      }
      drawList.length = dc;
      drawList.sort(function (a, b) { return a.depth - b.depth; });
      if (wire) ctx.lineJoin = 'round';
      for (let i = 0; i < dc; i++) {
        const t = drawList[i];
        ctx.beginPath();
        ctx.moveTo(t.x0, t.y0); ctx.lineTo(t.x1, t.y1); ctx.lineTo(t.x2, t.y2); ctx.closePath();
        ctx.fillStyle = t.style; ctx.fill();
        // 同色细描边填补相邻三角面之间的抗锯齿缝隙；线框模式再叠加可见网格线
        ctx.strokeStyle = wire ? 'rgba(225,236,255,0.30)' : t.style;
        ctx.lineWidth = wire ? 0.6 : 0.7; ctx.stroke();
      }
    }
    function resetView() { yaw = DEF_YAW; pitch = DEF_PITCH; zoom = 1; schedule(); }
    function tickSpin() {
      if (!spinning || !api.alive(token)) return;
      yaw += 0.008;
      render();
      spinRaf = requestAnimationFrame(tickSpin);
    }
    function toggleSpin(force) {
      spinning = force != null ? force : !spinning;
      btnSpin.classList.toggle('active', spinning);
      if (spinning) { spinRaf = requestAnimationFrame(tickSpin); }
      else { cancelAnimationFrame(spinRaf); spinRaf = 0; }
    }
    let dragging = false, sx = 0, sy = 0, syaw = 0, spit0 = 0;
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      dragging = true; sx = e.clientX; sy = e.clientY; syaw = yaw; spit0 = pitch;
      canvas.classList.add('grabbing');
      try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
      if (spinning) toggleSpin(false);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      yaw = syaw + (e.clientX - sx) * 0.009;
      pitch = Math.max(-1.45, Math.min(1.45, spit0 + (e.clientY - sy) * 0.009));
      schedule();
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      canvas.addEventListener(ev, function () { dragging = false; canvas.classList.remove('grabbing'); });
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoom = Math.max(0.35, Math.min(5, zoom * Math.exp(-e.deltaY * 0.0012)));
      schedule();
    }, { passive: false });
    canvas.addEventListener('dblclick', resetView);
    btnWire.addEventListener('click', function () { wire = !wire; btnWire.classList.toggle('active', wire); schedule(); });
    btnSpin.addEventListener('click', function () { toggleSpin(); });
    body.querySelector('[data-m="reset"]').addEventListener('click', resetView);

    let ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(function () { schedule(); });
      ro.observe(shell);
    } else window.addEventListener('resize', schedule);
    api.onCleanup(function () {
      cancelAnimationFrame(raf); cancelAnimationFrame(spinRaf);
      if (ro) { try { ro.disconnect(); } catch (e) {} }
      window.removeEventListener('resize', schedule);
    });
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    requestAnimationFrame(function () { if (!api.alive(token)) return; render(); });
    void shell.offsetHeight;
  }

  async function renderModel(entry, body, token, opts, api) {
    const model = await parseModel(entry, api, token);
    api.check(token);
    startModelViewer(body, token, opts, api, entry, model);
  }

  /* =====================================================================
     分发
     ===================================================================== */
  F.render = async function (entry, body, token, opts, api) {
    switch (entry.kind) {
      case 'comic': return renderComic(entry, body, token, opts, api);
      case 'mobi': return renderMobi(entry, body, token, opts, api);
      case 'design': return renderDesign(entry, body, token, opts, api);
      case 'qoi': return renderQoi(entry, body, token, opts, api);
      case 'hdr': return renderHdr(entry, body, token, opts, api);
      case 'model': return renderModel(entry, body, token, opts, api);
      default: throw new Error('未知的扩展格式类型：' + entry.kind);
    }
  };
})();
