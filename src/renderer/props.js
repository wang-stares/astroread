/* 星阅 AstroRead — 文件属性（按需加载）
 * 统一提供所有格式的基础属性；图片额外读取尺寸与 EXIF，文本读取编码/行数/字符数，
 * 音视频读取时长与画面尺寸，文件夹统计条目。所有读取都在本机完成，不上传任何内容。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AstroProps = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var K = null;
  try {
    if (typeof window !== 'undefined' && window.Kinds) K = window.Kinds;
    else if (typeof require === 'function') K = require('../shared/kinds.js');
  } catch (e) {}

  var IMAGE_KINDS = { image: 1, heic: 1, livp: 1, tiff: 1, psd: 1, raw: 1, qoi: 1, hdr: 1, tga: 1, netpbm: 1, icns: 1 };
  var TEXT_KINDS = { text: 1, code: 1, markdown: 1, csv: 1 };
  var MAX_EXIF_BYTES = 2 * 1024 * 1024;
  var MAX_TEXT_BYTES = 2 * 1024 * 1024;

  function omniApi() {
    if (typeof window !== 'undefined' && window.omni) return window.omni;
    if (typeof globalThis !== 'undefined' && globalThis.omni) return globalThis.omni;
    return null;
  }
  function dirOf(p) { return String(p || '').replace(/[\\/][^\\/]*$/, ''); }
  function fmtSize(n) {
    n = Number(n);
    if (!Number.isFinite(n) || n < 0) return '—';
    if (n < 1024) return Math.round(n) + ' B';
    if (n < 1048576) return (n / 1024).toFixed(n < 10240 ? 1 : 0).replace(/\.0$/, '') + ' KB';
    if (n < 1073741824) return (n / 1048576).toFixed(n < 10485760 ? 1 : 0).replace(/\.0$/, '') + ' MB';
    return (n / 1073741824).toFixed(2).replace(/\.?0+$/, '') + ' GB';
  }
  function fmtDateTime(ms) {
    if (!Number.isFinite(Number(ms))) return '';
    var d = new Date(Number(ms));
    if (isNaN(d.getTime())) return '';
    var p = function (x) { return String(x).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds());
  }
  function fmtDuration(sec) {
    if (!Number.isFinite(sec)) return '';
    sec = Math.max(0, sec);
    var total = Math.round(sec);
    var h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    if (h > 0) return h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
    return m + ':' + String(s).padStart(2, '0');
  }
  function trimNum(n, digits) {
    if (!Number.isFinite(n)) return '';
    var p = Math.pow(10, digits == null ? 1 : digits);
    return String(Math.round(n * p) / p);
  }
  function gcd(a, b) { a = Math.abs(Math.round(a)); b = Math.abs(Math.round(b)); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function aspectText(w, h) {
    if (!w || !h) return '';
    var g = gcd(w, h), rw = w / g, rh = h / g;
    if (rw <= 64 && rh <= 64) return rw + ':' + rh;
    return trimNum(w / h, 2) + ' : 1';
  }
  function pushRow(rows, label, value) {
    if (value == null || value === '') return;
    var s = String(value);
    if (!s || s === '—' || s === '未知') return;
    rows.push({ label: label, value: s });
  }

  /* ----------------------------- EXIF 解析 ----------------------------- */
  function u16(dv, off, le) { return dv.getUint16(off, le); }
  function u32(dv, off, le) { return dv.getUint32(off, le); }
  function decodeAscii(dv, off, count) {
    var bytes = [];
    for (var i = 0; i < count && off + i < dv.byteLength; i++) {
      var b = dv.getUint8(off + i);
      if (b === 0) break;
      bytes.push(b);
    }
    if (!bytes.length) return '';
    if (typeof TextDecoder !== 'undefined') {
      try { return new TextDecoder('utf-8').decode(new Uint8Array(bytes)).replace(/\0+$/g, '').trim(); } catch (e) {}
    }
    return String.fromCharCode.apply(null, bytes).trim();
  }
  function readTagValue(dv, valueOff, type, count, le) {
    if (!count || count < 0 || count > 200000) return null;
    var unit = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 6: 1, 7: 1, 8: 2, 9: 4, 10: 8, 11: 4, 12: 8 }[type];
    if (!unit) return null;
    var total = unit * count;
    var dataOff = valueOff;
    if (total > 4) {
      dataOff = u32(dv, valueOff, le);
      if (dataOff < 0 || dataOff + total > dv.byteLength) return null;
    } else if (dataOff + total > dv.byteLength) return null;
    if (type === 2) return decodeAscii(dv, dataOff, count);
    if (type === 7) {
      if (count === 1) return dv.getUint8(dataOff);
      var arr7 = []; for (var i7 = 0; i7 < count; i7++) arr7.push(dv.getUint8(dataOff + i7)); return arr7;
    }
    if (type === 5 || type === 10) {
      var rats = [];
      for (var i = 0; i < count; i++) {
        var o = dataOff + i * 8;
        if (type === 5) rats.push({ n: u32(dv, o, le), d: u32(dv, o + 4, le) });
        else rats.push({ n: dv.getInt32(o, le), d: dv.getInt32(o + 4, le) });
      }
      return count === 1 ? rats[0] : rats;
    }
    var vals = [];
    for (var j = 0; j < count; j++) {
      var p = dataOff + j * unit;
      if (type === 1 || type === 6) vals.push(dv.getUint8(p));
      else if (type === 3) vals.push(u16(dv, p, le));
      else if (type === 4) vals.push(u32(dv, p, le));
      else if (type === 8) vals.push(dv.getInt16(p, le));
      else if (type === 9) vals.push(dv.getInt32(p, le));
      else if (type === 11) vals.push(dv.getFloat32(p, le));
      else if (type === 12) vals.push(dv.getFloat64(p, le));
    }
    return count === 1 ? vals[0] : vals;
  }
  function readIfd(dv, offset, le) {
    var out = {};
    if (!Number.isFinite(offset) || offset <= 0 || offset + 2 > dv.byteLength) return out;
    var n = u16(dv, offset, le);
    if (n > 512) n = 512;
    for (var i = 0; i < n; i++) {
      var eo = offset + 2 + i * 12;
      if (eo + 12 > dv.byteLength) break;
      var tag = u16(dv, eo, le);
      var type = u16(dv, eo + 2, le);
      var count = u32(dv, eo + 4, le);
      var val = readTagValue(dv, eo + 8, type, count, le);
      if (val !== null) out[tag] = val;
    }
    return out;
  }
  function ratValue(r) {
    if (Array.isArray(r)) r = r[0];
    if (!r || typeof r !== 'object') return NaN;
    if (!r.d) return NaN;
    return r.n / r.d;
  }
  function gpsDms(v) {
    if (!Array.isArray(v) || v.length < 3) return NaN;
    var a = ratValue(v[0]), b = ratValue(v[1]), c = ratValue(v[2]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return NaN;
    return a + b / 60 + c / 3600;
  }
  function parseExif(input) {
    if (!input) return null;
    var buf = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (buf.length < 8) return null;
    var dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    var le = buf[0] === 0x49 && buf[1] === 0x49;
    if (!le && !(buf[0] === 0x4d && buf[1] === 0x4d)) return null;
    if (u16(dv, 2, le) !== 42) return null;
    var ifd0 = readIfd(dv, u32(dv, 4, le), le);
    var out = {};
    var txt = function (k, tag) { if (typeof ifd0[tag] === 'string' && ifd0[tag]) out[k] = ifd0[tag]; };
    txt('make', 0x010f); txt('model', 0x0110); txt('software', 0x0131);
    txt('dateTime', 0x0132); txt('artist', 0x013b); txt('copyright', 0x8298);
    if (ifd0[0x0112] != null) out.orientation = ifd0[0x0112];
    var exif = ifd0[0x8769] ? readIfd(dv, ifd0[0x8769], le) : {};
    if (exif[0x829a]) out.exposureTime = exif[0x829a];
    if (exif[0x829d]) out.fNumber = exif[0x829d];
    if (exif[0x8822] != null) out.exposureProgram = exif[0x8822];
    if (exif[0x8827] != null) out.iso = exif[0x8827];
    txt = function (k, tag) { if (typeof exif[tag] === 'string' && exif[tag]) out[k] = exif[tag]; };
    txt('dateTimeOriginal', 0x9003); txt('dateTimeDigitized', 0x9004);
    txt('lensMake', 0xa433); txt('lensModel', 0xa434);
    if (exif[0x9204]) out.exposureBias = exif[0x9204];
    if (exif[0x9207] != null) out.metering = exif[0x9207];
    if (exif[0x9209] != null) out.flash = exif[0x9209];
    if (exif[0x920a]) out.focalLength = exif[0x920a];
    if (exif[0xa405] != null) out.focalLength35 = exif[0xa405];
    if (exif[0xa403] != null) out.whiteBalance = exif[0xa403];
    if (exif[0xa001] != null) out.colorSpace = exif[0xa001];
    if (exif[0xa002] != null) out.pixelX = exif[0xa002];
    if (exif[0xa003] != null) out.pixelY = exif[0xa003];
    var gps = ifd0[0x8825] ? readIfd(dv, ifd0[0x8825], le) : {};
    var lat = gpsDms(gps[0x0002]), lon = gpsDms(gps[0x0004]);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      var latRef = String(gps[0x0001] || 'N').toUpperCase().charAt(0) === 'S' ? 'S' : 'N';
      var lonRef = String(gps[0x0003] || 'E').toUpperCase().charAt(0) === 'W' ? 'W' : 'E';
      out.gps = { lat: latRef === 'S' ? -lat : lat, lon: lonRef === 'W' ? -lon : lon, latRef: latRef, lonRef: lonRef };
      if (gps[0x0006]) {
        var alt = ratValue(gps[0x0006]);
        if (Number.isFinite(alt)) out.altitude = (gps[0x0005] === 1 ? -alt : alt);
      }
      if (typeof gps[0x001d] === 'string') out.gpsDate = gps[0x001d];
    }
    return out;
  }
  function findAscii(u, str, from) {
    var pat = [];
    for (var i = 0; i < str.length; i++) pat.push(str.charCodeAt(i) & 255);
    var n = u.length, m = pat.length;
    var limit = Math.min(n - m, 512 * 1024);
    outer: for (var p = from || 0; p <= limit; p++) {
      for (var j = 0; j < m; j++) if (u[p + j] !== pat[j]) continue outer;
      return p;
    }
    return -1;
  }
  function findExifBlock(input) {
    var u = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (u.length < 8) return null;
    if ((u[0] === 0x49 && u[1] === 0x49 && u[2] === 42 && u[3] === 0) || (u[0] === 0x4d && u[1] === 0x4d && u[2] === 0 && u[3] === 42)) return u;
    var idx = findAscii(u, 'Exif\u0000\u0000', 0);
    if (idx >= 0 && idx + 6 + 8 <= u.length) return u.subarray(idx + 6);
    if (u[0] === 0x89 && u[1] === 0x50 && u[2] === 0x4e && u[3] === 0x47) {
      var e = findAscii(u, 'eXIf', 0);
      if (e >= 4 && e + 4 <= u.length) {
        var dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
        var len = dv.getUint32(e - 4, false);
        if (len > 8 && e + 4 + len <= u.length) return u.subarray(e + 4, e + 4 + len);
      }
    }
    return null;
  }
  function prettifyExifDate(s) {
    s = String(s || '').trim();
    if (!s) return '';
    return s.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3');
  }
  function exifRows(exif) {
    var rows = [];
    if (!exif) return rows;
    var make = String(exif.make || '').trim(), model = String(exif.model || '').trim();
    var camera = '';
    if (make && model) camera = model.toLowerCase().indexOf(make.toLowerCase()) >= 0 ? model : make + ' ' + model;
    else camera = model || make;
    pushRow(rows, '相机', camera);
    var lens = String(exif.lensModel || exif.lensMake || '').trim();
    pushRow(rows, '镜头', lens);
    var shotAt = exif.dateTimeOriginal || exif.dateTimeDigitized || exif.dateTime;
    if (shotAt) pushRow(rows, '拍摄时间', prettifyExifDate(shotAt));
    var exp = ratValue(exif.exposureTime);
    if (Number.isFinite(exp) && exp > 0) {
      if (exp < 1) {
        var inv = 1 / exp;
        if (Math.abs(inv - Math.round(inv)) < 0.05) pushRow(rows, '快门速度', '1/' + Math.round(inv) + ' 秒');
        else pushRow(rows, '快门速度', trimNum(exp, 2) + ' 秒');
      } else pushRow(rows, '快门速度', trimNum(exp, 1) + ' 秒');
    }
    var fn = ratValue(exif.fNumber);
    if (Number.isFinite(fn) && fn > 0) pushRow(rows, '光圈', 'f/' + trimNum(fn, 1));
    if (exif.iso != null) pushRow(rows, 'ISO', Array.isArray(exif.iso) ? exif.iso.join(' / ') : exif.iso);
    var fl = ratValue(exif.focalLength);
    if (Number.isFinite(fl) && fl > 0) {
      var ft = trimNum(fl, 1) + ' mm';
      if (exif.focalLength35 && Math.abs(Number(exif.focalLength35) - fl) > 0.5) ft += '（等效 ' + trimNum(Number(exif.focalLength35), 0) + ' mm）';
      pushRow(rows, '焦距', ft);
    }
    var bias = ratValue(exif.exposureBias);
    if (Number.isFinite(bias)) pushRow(rows, '曝光补偿', (bias > 0 ? '+' : '') + trimNum(bias, 1) + ' EV');
    var epMap = { 0: '未定义', 1: '手动', 2: '程序自动', 3: '光圈优先', 4: '快门优先', 5: '创意程序', 6: '运动模式', 7: '人像模式', 8: '风景模式' };
    if (exif.exposureProgram != null && epMap[exif.exposureProgram]) pushRow(rows, '曝光程序', epMap[exif.exposureProgram]);
    var mtMap = { 0: '未知', 1: '平均测光', 2: '中央重点测光', 3: '点测光', 4: '多点测光', 5: '评价测光', 6: '局部测光' };
    if (exif.metering != null && mtMap[exif.metering]) pushRow(rows, '测光模式', mtMap[exif.metering]);
    if (exif.flash != null) pushRow(rows, '闪光灯', (Number(exif.flash) & 1) ? '闪光' : '未闪光');
    if (exif.whiteBalance != null) pushRow(rows, '白平衡', Number(exif.whiteBalance) === 0 ? '自动' : '手动');
    if (exif.colorSpace != null) pushRow(rows, '色彩空间', Number(exif.colorSpace) === 1 ? 'sRGB' : (Number(exif.colorSpace) === 65535 ? '未校准' : String(exif.colorSpace)));
    var oriMap = { 1: '正常', 2: '水平翻转', 3: '旋转 180°', 4: '垂直翻转', 5: '水平翻转并旋转 270°', 6: '顺时针旋转 90°', 7: '水平翻转并旋转 90°', 8: '逆时针旋转 90°' };
    if (exif.orientation != null && oriMap[exif.orientation]) pushRow(rows, '方向', oriMap[exif.orientation]);
    if (exif.software) pushRow(rows, '处理软件', String(exif.software).trim());
    if (exif.artist) pushRow(rows, '作者', String(exif.artist).trim());
    if (exif.gps) {
      var lat = exif.gps.lat, lon = exif.gps.lon;
      pushRow(rows, 'GPS 坐标', Math.abs(lat).toFixed(6) + '°' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lon).toFixed(6) + '°' + (lon >= 0 ? 'E' : 'W'));
      if (exif.altitude != null && Number.isFinite(exif.altitude)) pushRow(rows, '海拔', trimNum(exif.altitude, 1) + ' 米');
      if (exif.gpsDate) pushRow(rows, 'GPS 日期', prettifyExifDate(exif.gpsDate));
    }
    return rows;
  }

  /* ----------------------------- 图片与媒体探测 ----------------------------- */
  function loadImageDims(url, timeoutMs) {
    return new Promise(function (resolve) {
      if (!url) { resolve(null); return; }
      var img = new Image();
      var done = false;
      var finish = function (v) { if (done) return; done = true; clearTimeout(timer); img.onload = img.onerror = null; resolve(v); };
      var timer = setTimeout(function () { finish(null); }, timeoutMs || 4500);
      img.onload = function () { var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height; finish(w && h ? { w: w, h: h } : null); };
      img.onerror = function () { finish(null); };
      try { img.src = url; } catch (e) { finish(null); }
    });
  }
  async function probeHeicDims(st) {
    var omni = omniApi();
    if (!omni || !st.path || !st.size || st.size > 100 * 1024 * 1024) return null;
    try {
      if (!window.heic2any && window.OmniLibs && window.OmniLibs.load) { try { await window.OmniLibs.load('heic2any'); } catch (e) {} }
      if (!window.heic2any) return null;
      var r = await omni.readBuffer(st.path, { maxBytes: 100 * 1024 * 1024 });
      var blob = new Blob([r.data], { type: 'image/heic' });
      var out = await window.heic2any({ blob: blob, toType: 'image/jpeg', quality: 0.85 });
      if (Array.isArray(out)) out = out[0];
      var url = URL.createObjectURL(out);
      var dims = await loadImageDims(url, 4000);
      try { URL.revokeObjectURL(url); } catch (e) {}
      return dims;
    } catch (e) { return null; }
  }
  async function probeImageDims(st, virtual) {
    var dims = null;
    if (st.url && st.kind !== 'livp') dims = await loadImageDims(st.url, 4500);
    if (dims) return dims;
    if (st.kind === 'heic' && !virtual) {
      dims = await probeHeicDims(st);
      if (dims) return dims;
    }
    // 某些格式（TIFF / PSD / RAW / LIVP）由预览引擎转成 canvas / blob 后显示；若当前预览正是该文件，借用已解码尺寸
    try {
      if (typeof document !== 'undefined' && document.querySelector('#pvName') && document.querySelector('#pvName').textContent === st.name) {
        var img = document.querySelector('#pvBody .img-canvas img, #pvBody .img-canvas canvas');
        if (img) {
          if (img.tagName === 'CANVAS' && img.width && img.height) return { w: img.width, h: img.height };
          if (img.naturalWidth && img.naturalHeight) return { w: img.naturalWidth, h: img.naturalHeight };
        }
      }
    } catch (e) {}
    return null;
  }
  async function readExifFromFile(st, virtual) {
    var omni = omniApi();
    if (!omni || !st.path || virtual || st.kind === 'livp') return null;
    try {
      var r = await omni.readBuffer(st.path, { maxBytes: MAX_EXIF_BYTES });
      if (!r || !r.data) return null;
      var block = findExifBlock(r.data);
      return block ? parseExif(block) : null;
    } catch (e) { return null; }
  }
  function probeMediaMeta(st) {
    return new Promise(function (resolve) {
      if (typeof document === 'undefined' || !st.url) { resolve(null); return; }
      var isVideo = st.kind === 'video';
      var el = document.createElement(isVideo ? 'video' : 'audio');
      var done = false;
      var finish = function (v) { if (done) return; done = true; clearTimeout(timer); el.onloadedmetadata = el.onerror = null; try { el.removeAttribute('src'); el.load(); } catch (e) {} resolve(v); };
      var timer = setTimeout(function () { finish(null); }, 5000);
      el.preload = 'metadata';
      el.onloadedmetadata = function () {
        finish({ duration: el.duration, w: el.videoWidth || 0, h: el.videoHeight || 0 });
      };
      el.onerror = function () { finish(null); };
      try { el.src = st.url; } catch (e) { finish(null); }
    });
  }

  /* ----------------------------- 分格式属性 ----------------------------- */
  async function addImageSections(sections, st, virtual) {
    var rows = [];
    var ext = String(st.ext || '').toLowerCase();
    var meta = (K && K.META && K.META[st.kind]) || null;
    var fmtName = ext === 'svg' ? 'SVG 矢量图' : ((meta && meta.label) || '图片') + (ext ? '（.' + ext + '）' : '');
    pushRow(rows, '格式', fmtName);
    if (st.mime && st.mime !== 'application/octet-stream') pushRow(rows, 'MIME', st.mime);
    var dims = await probeImageDims(st, virtual);
    if (dims && dims.w && dims.h) {
      pushRow(rows, '尺寸', dims.w + ' × ' + dims.h + ' 像素');
      pushRow(rows, '宽高比', aspectText(dims.w, dims.h));
      pushRow(rows, '总像素', trimNum(dims.w * dims.h / 1000000, 1) + ' MP');
    } else {
      pushRow(rows, '尺寸', '未能读取（可先打开预览解码）');
    }
    if (st.live) {
      var liveLabel = st.live.label || '实况照片';
      var liveFmt = st.live.format || '';
      pushRow(rows, '实况照片', liveLabel + (liveFmt ? ' · ' + liveFmt : ''));
      if (st.live.name) {
        var pairText = st.live.name;
        if (st.live.path) {
          try {
            var omni = omniApi();
            if (omni) { var ps = await omni.stat(st.live.path); if (ps && Number.isFinite(ps.size)) pairText += '（' + fmtSize(ps.size) + '）'; }
          } catch (e) {}
        }
        pushRow(rows, '配对视频', pairText);
      } else if (st.live.motion) {
        pushRow(rows, '动态部分', '内嵌在图片文件中');
      }
    }
    if (st.kind === 'livp') pushRow(rows, '说明', 'Apple Live Photo 打包文件（主图 + 配对视频）');
    sections.push({ id: 'image', title: '图像属性', icon: 'i-image', rows: rows });

    var exif = await readExifFromFile(st, virtual);
    var exRows = exif ? exifRows(exif) : [];
    if (exRows.length) sections.push({ id: 'exif', title: '拍摄信息 · EXIF', icon: 'i-image', rows: exRows });
    else if (IMAGE_KINDS[st.kind] && st.kind !== 'livp') rows.push({ label: 'EXIF', value: '未检测到拍摄信息（可能是截图或已去除）' });
  }
  async function addTextSections(sections, st, virtual) {
    var omni = omniApi();
    if (!omni || virtual) return;
    var res;
    try { res = await omni.readText(st.path, { maxBytes: MAX_TEXT_BYTES }); } catch (e) { return; }
    if (!res) return;
    var text = String(res.text || '');
    var rows = [];
    pushRow(rows, '编码', res.encoding || 'UTF-8');
    var noTail = text.replace(/\r\n|\r|\n$/, '');
    var lines = noTail ? noTail.split(/\r\n|\r|\n/).length : 0;
    pushRow(rows, '行数', lines.toLocaleString());
    pushRow(rows, '字符数', text.length.toLocaleString());
    var crlf = (text.match(/\r\n/g) || []).length;
    var rest = text.replace(/\r\n/g, '');
    var lf = (rest.match(/\n/g) || []).length;
    var cr = (rest.match(/\r/g) || []).length;
    var eol = '无换行';
    if (crlf && !lf && !cr) eol = 'Windows (CRLF)';
    else if (!crlf && lf && !cr) eol = 'Unix (LF)';
    else if (!crlf && !lf && cr) eol = 'Mac (CR)';
    else if (crlf + lf + cr > 0) eol = '混合换行';
    pushRow(rows, '换行符', eol);
    if (res.truncated) pushRow(rows, '统计范围', '仅前 2 MB');
    if (st.kind === 'markdown') {
      var hs = (text.match(/^#{1,6}\s+.*$/gm) || []).length;
      pushRow(rows, '标题', hs.toLocaleString() + ' 个');
    }
    if (st.kind === 'code' && /^(html?|xhtml)$/i.test(st.ext || '')) {
      var tm = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (tm) {
        var title = tm[1].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        pushRow(rows, '页面标题', title);
      }
    }
    sections.push({ id: 'text', title: '文本属性', icon: 'i-text', rows: rows });
  }
  async function addMediaSections(sections, st) {
    var rows = [];
    var meta = await probeMediaMeta(st);
    if (meta) {
      if (Number.isFinite(meta.duration) && meta.duration > 0) pushRow(rows, '时长', fmtDuration(meta.duration) + '（' + trimNum(meta.duration, 1) + ' 秒）');
      if (st.kind === 'video' && meta.w && meta.h) {
        pushRow(rows, '画面尺寸', meta.w + ' × ' + meta.h + ' 像素');
        pushRow(rows, '宽高比', aspectText(meta.w, meta.h));
      }
    } else {
      pushRow(rows, '媒体信息', '当前系统解码器无法读取时长与画面尺寸');
    }
    if (rows.length) sections.push({ id: 'media', title: '媒体属性', icon: st.kind === 'video' ? 'i-video' : 'i-music', rows: rows });
  }
  async function addPdfSection(sections, st, virtual) {
    var omni = omniApi();
    if (!omni || virtual) return;
    try {
      var r = await omni.readBuffer(st.path, { maxBytes: 32 });
      var s = '';
      var u = r.data instanceof Uint8Array ? r.data : new Uint8Array(r.data);
      for (var i = 0; i < u.length && i < 16; i++) s += String.fromCharCode(u[i]);
      var m = s.match(/%PDF-(\d\.\d)/);
      if (m) sections.push({ id: 'doc', title: '文档属性', icon: 'i-doc', rows: [{ label: 'PDF 版本', value: 'PDF ' + m[1] }] });
    } catch (e) {}
  }

  async function collect(entry) {
    var omni = omniApi();
    var virtual = !!entry._virtual;
    var st = Object.assign({}, entry);
    if (!virtual && entry.path && omni) {
      try { var fresh = await omni.stat(entry.path); st = Object.assign({}, entry, fresh); } catch (e) {}
    }
    var isDir = !!st.isDir;
    var meta = (K && K.META && K.META[st.kind]) || (K && K.META && K.META.binary) || { label: '文件', grad: ['#64748b', '#94a3b8'], mark: '?' };
    var typeLabel = isDir ? '文件夹' : (meta.label || '文件');
    var ext = st.ext ? String(st.ext) : '';
    var subtitle = typeLabel + (ext ? ' · ' + ext.toUpperCase() : '') + (virtual ? ' · 压缩包内' : '');
    var grad = isDir ? ['#4f7dff', '#7aa2ff'] : (meta.grad || ['#64748b', '#94a3b8']);
    var basic = [];
    pushRow(basic, '名称', st.name || '');
    var typeText = isDir ? '文件夹' : typeLabel + (st.mime ? ' · ' + st.mime : '');
    pushRow(basic, '类型', typeText);
    if (isDir) {
      pushRow(basic, '大小', '—');
    } else {
      if (Number.isFinite(Number(st.size))) pushRow(basic, '大小', fmtSize(st.size) + '（' + Number(st.size).toLocaleString() + ' 字节）');
      pushRow(basic, '扩展名', ext ? '.' + ext : '无');
    }
    var location = virtual ? (st._displayPath || st.path || '') : dirOf(st.path || '');
    if (virtual) pushRow(basic, '位置', location);
    else if (location) pushRow(basic, '所在文件夹', location);
    if (Number.isFinite(Number(st.mtimeMs))) pushRow(basic, '修改时间', fmtDateTime(st.mtimeMs));
    if (!virtual) {
      if (Number.isFinite(Number(st.birthtimeMs))) pushRow(basic, '创建时间', fmtDateTime(st.birthtimeMs));
      if (Number.isFinite(Number(st.atimeMs))) pushRow(basic, '访问时间', fmtDateTime(st.atimeMs));
      if (st.hidden) pushRow(basic, '属性', '隐藏文件');
    }
    if (virtual) pushRow(basic, '说明', '压缩包内条目，按只读方式预览');
    if (st.live) pushRow(basic, '实况照片', (st.live.label || '实况照片') + (st.live.format ? ' · ' + st.live.format : ''));
    if (isDir && !virtual && omni) {
      try {
        var lr = await omni.listDir(st.path);
        var ens = (lr && lr.entries) || [];
        var dirs = ens.filter(function (x) { return x.isDir; }).length;
        pushRow(basic, '包含', ens.length.toLocaleString() + ' 项（' + dirs + ' 个文件夹，' + (ens.length - dirs) + ' 个文件）');
      } catch (e) {}
    }
    var sections = [{ id: 'basic', title: '基本信息', icon: isDir ? 'i-folder' : 'i-info', rows: basic }];
    if (!isDir) {
      if (IMAGE_KINDS[st.kind]) { try { await addImageSections(sections, st, virtual); } catch (e) {} }
      else if (TEXT_KINDS[st.kind]) { try { await addTextSections(sections, st, virtual); } catch (e) {} }
      else if (st.kind === 'audio' || st.kind === 'video') { try { await addMediaSections(sections, st); } catch (e) {} }
      else if (st.kind === 'pdf') { try { await addPdfSection(sections, st, virtual); } catch (e) {} }
    }
    return {
      name: st.name || '', path: st.path || '', isDir: isDir, virtual: virtual,
      kind: st.kind || '', ext: ext, typeLabel: typeLabel, subtitle: subtitle,
      mark: isDir ? 'folder' : (typeof st.kind === 'string' ? meta.mark : '?'), grad: grad,
      size: st.size, mime: st.mime || '', sections: sections
    };
  }
  function toText(data) {
    if (!data) return '';
    var lines = [];
    lines.push(data.name || '');
    if (data.subtitle) lines.push(data.subtitle);
    lines.push('');
    (data.sections || []).forEach(function (sec) {
      lines.push('【' + sec.title + '】');
      (sec.rows || []).forEach(function (r) { lines.push(r.label + '：' + r.value); });
      lines.push('');
    });
    return lines.join('\n').replace(/\n+$/, '');
  }

  return {
    collect: collect,
    toText: toText,
    parseExif: parseExif,
    findExifBlock: findExifBlock,
    exifRows: exifRows,
    aspectText: aspectText,
    fmtSize: fmtSize,
    fmtDuration: fmtDuration
  };
});
