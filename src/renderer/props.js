/* 星阅 AstroRead — 文件属性（按需加载）
 * 统一提供所有格式的基础信息与 EXIF；更细的按格式解析位于 props-detail.js。
 * 所有读取都在本机完成，不上传任何内容，也不会把重解析放进首屏。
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
  function section(sections, id, title, icon, rows) {
    if (rows && rows.length) sections.push({ id: id, title: title, icon: icon || 'i-info', rows: rows });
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
  function decodeUndefinedBytes(v) {
    if (Array.isArray(v)) return new Uint8Array(v);
    if (typeof v === 'number') return new Uint8Array([v]);
    return null;
  }
  function decodeUserComment(v) {
    var u = decodeUndefinedBytes(v);
    if (!u || !u.length) return '';
    var prefix = '';
    for (var i = 0; i < 8 && i < u.length; i++) prefix += String.fromCharCode(u[i]);
    var body = u.subarray(8);
    if (!body.length) return '';
    var enc = 'utf-8';
    if (prefix.indexOf('UNICODE') === 0) {
      var be = body.length >= 2 && body[0] === 0 && body[1] !== 0;
      enc = be ? 'utf-16be' : 'utf-16le';
      if (body[0] === 0xff && body[1] === 0xfe) { body = body.subarray(2); enc = 'utf-16le'; }
      else if (body[0] === 0xfe && body[1] === 0xff) { body = body.subarray(2); enc = 'utf-16be'; }
    } else if (prefix.indexOf('ASCII') !== 0 && u[0] !== 0) {
      body = u;
    }
    try {
      if (typeof TextDecoder !== 'undefined') return new TextDecoder(enc).decode(body).replace(/\0+$/g, '').trim();
    } catch (e) {}
    var out = '';
    for (var j = 0; j < body.length; j++) if (body[j]) out += String.fromCharCode(body[j]);
    return out.trim();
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
    txt('imageDescription', 0x010e);
    txt('make', 0x010f); txt('model', 0x0110); txt('software', 0x0131); txt('hostComputer', 0x013c);
    txt('dateTime', 0x0132); txt('artist', 0x013b); txt('copyright', 0x8298);
    if (ifd0[0x0112] != null) out.orientation = ifd0[0x0112];
    if (ifd0[0x011a]) out.xResolution = ifd0[0x011a];
    if (ifd0[0x011b]) out.yResolution = ifd0[0x011b];
    if (ifd0[0x0128] != null) out.resolutionUnit = ifd0[0x0128];
    var exif = ifd0[0x8769] ? readIfd(dv, ifd0[0x8769], le) : {};
    if (exif[0x829a]) out.exposureTime = exif[0x829a];
    if (exif[0x829d]) out.fNumber = exif[0x829d];
    if (exif[0x8822] != null) out.exposureProgram = exif[0x8822];
    if (exif[0x8827] != null) out.iso = exif[0x8827];
    if (exif[0x8830] != null) out.sensitivityType = exif[0x8830];
    if (exif[0x9201]) out.shutterSpeedValue = exif[0x9201];
    if (exif[0x9202]) out.apertureValue = exif[0x9202];
    if (exif[0x9203]) out.brightnessValue = exif[0x9203];
    if (exif[0x9205]) out.maxAperture = exif[0x9205];
    if (exif[0x9206]) out.subjectDistance = exif[0x9206];
    if (exif[0x9214] != null) out.subjectArea = exif[0x9214];
    if (exif[0x9286] != null) { var uc = decodeUserComment(exif[0x9286]); if (uc) out.userComment = uc; }
    txt = function (k, tag) { if (typeof exif[tag] === 'string' && exif[tag]) out[k] = exif[tag]; };
    txt('dateTimeOriginal', 0x9003); txt('dateTimeDigitized', 0x9004);
    txt('offsetTime', 0x9010); txt('offsetTimeOriginal', 0x9011); txt('offsetTimeDigitized', 0x9012);
    txt('lensMake', 0xa433); txt('lensModel', 0xa434); txt('lensSerial', 0xa435);
    txt('cameraOwner', 0xa430); txt('bodySerial', 0xa431); txt('imageUniqueID', 0xa420);
    if (exif[0x9204]) out.exposureBias = exif[0x9204];
    if (exif[0x9207] != null) out.metering = exif[0x9207];
    if (exif[0x9208] != null) out.lightSource = exif[0x9208];
    if (exif[0x9209] != null) out.flash = exif[0x9209];
    if (exif[0x920a]) out.focalLength = exif[0x920a];
    if (exif[0xa405] != null) out.focalLength35 = exif[0xa405];
    if (exif[0xa403] != null) out.whiteBalance = exif[0xa403];
    if (exif[0xa001] != null) out.colorSpace = exif[0xa001];
    if (exif[0xa002] != null) out.pixelX = exif[0xa002];
    if (exif[0xa003] != null) out.pixelY = exif[0xa003];
    if (exif[0xa217] != null) out.sensingMethod = exif[0xa217];
    if (exif[0xa401] != null) out.customRendered = exif[0xa401];
    if (exif[0xa402] != null) out.exposureMode = exif[0xa402];
    if (exif[0xa404]) out.digitalZoom = exif[0xa404];
    if (exif[0xa406] != null) out.sceneCaptureType = exif[0xa406];
    if (exif[0xa407] != null) out.gainControl = exif[0xa407];
    if (exif[0xa408] != null) out.contrast = exif[0xa408];
    if (exif[0xa409] != null) out.saturation = exif[0xa409];
    if (exif[0xa40a] != null) out.sharpness = exif[0xa40a];
    if (exif[0xa40c] != null) out.subjectDistanceRange = exif[0xa40c];
    if (exif[0xa432] != null) out.lensSpec = exif[0xa432];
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
      if (Array.isArray(gps[0x0007]) && gps[0x0007].length >= 3) {
        var hh = ratValue(gps[0x0007][0]), mm = ratValue(gps[0x0007][1]), ss = ratValue(gps[0x0007][2]);
        if (Number.isFinite(hh) && Number.isFinite(mm) && Number.isFinite(ss)) {
          var pp = function (x) { return String(Math.floor(x)).padStart(2, '0'); };
          out.gpsTime = pp(hh) + ':' + pp(mm) + ':' + pp(ss);
        }
      }
      var sp = ratValue(gps[0x000d]);
      if (Number.isFinite(sp)) {
        var sr = String(gps[0x000c] || 'K').toUpperCase().charAt(0);
        out.gpsSpeed = { value: sp, unit: sr === 'M' ? 'mph' : (sr === 'N' ? '节' : 'km/h') };
      }
      var dir = ratValue(gps[0x0011]);
      if (Number.isFinite(dir)) out.gpsDirection = dir;
      if (gps[0x0009] != null) out.gpsStatus = gps[0x0009] === 1 ? '已定位' : '未定位';
      if (gps[0x000a] != null) out.gpsMeasureMode = gps[0x000a] === 3 ? '3D 定位' : (gps[0x000a] === 2 ? '2D 定位' : '');
      if (gps[0x001f]) { var herr = ratValue(gps[0x001f]); if (Number.isFinite(herr)) out.gpsHError = herr; }
      if (typeof gps[0x001c] === 'string') out.gpsArea = gps[0x001c];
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
  function mapLookup(map, v) { return (v != null && map[v]) ? map[v] : ''; }
  function exifRows(exif) {
    var rows = [];
    if (!exif) return rows;
    if (exif.imageDescription) pushRow(rows, '图像描述', exif.imageDescription);
    var make = String(exif.make || '').trim(), model = String(exif.model || '').trim();
    var camera = '';
    if (make && model) camera = model.toLowerCase().indexOf(make.toLowerCase()) >= 0 ? model : make + ' ' + model;
    else camera = model || make;
    pushRow(rows, '相机', camera);
    var lens = String(exif.lensModel || exif.lensMake || '').trim();
    if (exif.lensMake && exif.lensModel && exif.lensModel.indexOf(exif.lensMake) < 0) lens = exif.lensMake + ' ' + exif.lensModel;
    pushRow(rows, '镜头', lens);
    if (exif.lensSpec && Array.isArray(exif.lensSpec)) {
      var nums = exif.lensSpec.map(function (x) { return ratValue(x); }).filter(function (x) { return Number.isFinite(x); });
      if (nums.length === 3 && nums[0] && nums[1]) pushRow(rows, '镜头规格', trimNum(nums[0], 1) + '-' + trimNum(nums[1], 1) + ' mm · f/' + trimNum(nums[2], 1));
      else if (nums.length === 4 && nums[0] && nums[1]) pushRow(rows, '镜头规格', trimNum(nums[0], 1) + '-' + trimNum(nums[1], 1) + ' mm · f/' + trimNum(nums[2], 1) + '-' + trimNum(nums[3], 1));
    }
    pushRow(rows, '相机序列号', exif.bodySerial);
    pushRow(rows, '镜头序列号', exif.lensSerial);
    var shotAt = exif.dateTimeOriginal || exif.dateTimeDigitized || exif.dateTime;
    if (shotAt) {
      var dtext = prettifyExifDate(shotAt);
      var tz = exif.offsetTimeOriginal || exif.offsetTimeDigitized || exif.offsetTime;
      if (tz && tz !== '   :  ') dtext += '（' + tz.trim() + '）';
      pushRow(rows, '拍摄时间', dtext);
    }
    if (exif.dateTimeDigitized && exif.dateTimeOriginal && exif.dateTimeDigitized !== exif.dateTimeOriginal) pushRow(rows, '数字化时间', prettifyExifDate(exif.dateTimeDigitized));
    var exp = ratValue(exif.exposureTime);
    if (!(Number.isFinite(exp) && exp > 0) && exif.shutterSpeedValue) {
      var apex = ratValue(exif.shutterSpeedValue);
      if (Number.isFinite(apex)) exp = Math.pow(2, -apex);
    }
    if (Number.isFinite(exp) && exp > 0) {
      if (exp < 1) {
        var inv = 1 / exp;
        if (Math.abs(inv - Math.round(inv)) < 0.05) pushRow(rows, '快门速度', '1/' + Math.round(inv) + ' 秒');
        else pushRow(rows, '快门速度', trimNum(exp, 2) + ' 秒');
      } else pushRow(rows, '快门速度', trimNum(exp, 1) + ' 秒');
    }
    var fn = ratValue(exif.fNumber);
    if (!(Number.isFinite(fn) && fn > 0) && exif.apertureValue) {
      var av = ratValue(exif.apertureValue);
      if (Number.isFinite(av)) fn = Math.pow(2, av / 2);
    }
    if (Number.isFinite(fn) && fn > 0) pushRow(rows, '光圈', 'f/' + trimNum(fn, 1));
    var maxAp = exif.maxAperture ? ratValue(exif.maxAperture) : NaN;
    if (Number.isFinite(maxAp)) { var mf = Math.pow(2, maxAp / 2); if (Number.isFinite(mf) && mf > 0) pushRow(rows, '最大光圈', 'f/' + trimNum(mf, 1)); }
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
    pushRow(rows, '曝光程序', mapLookup(epMap, exif.exposureProgram));
    var emMap = { 0: '自动曝光', 1: '手动曝光', 2: '自动包围曝光' };
    pushRow(rows, '曝光模式', mapLookup(emMap, exif.exposureMode));
    var mtMap = { 0: '未知', 1: '平均测光', 2: '中央重点测光', 3: '点测光', 4: '多点测光', 5: '评价测光', 6: '局部测光' };
    pushRow(rows, '测光模式', mapLookup(mtMap, exif.metering));
    var lsMap = { 0: '未知', 1: '日光', 2: '荧光灯', 3: '钨丝灯', 4: '闪光灯', 9: '晴天', 10: '阴天', 11: '阴影', 12: '日光色荧光灯', 13: '日光白荧光灯', 14: '冷白荧光灯', 15: '白荧光灯', 17: '标准光 A', 18: '标准光 B', 19: '标准光 C', 20: 'D55', 21: 'D65', 22: 'D75', 23: 'D50', 24: 'ISO 影棚灯', 255: '其他' };
    if (exif.lightSource != null) pushRow(rows, '光源', lsMap[exif.lightSource] || String(exif.lightSource));
    if (exif.flash != null) {
      var fv = Number(exif.flash), fls = [];
      fls.push((fv & 1) ? '闪光' : '未闪光');
      var frm = (fv >> 1) & 3, frmMap = { 0: '', 2: '未检测到返回光', 3: '检测到返回光' };
      if (frmMap[frm]) fls.push(frmMap[frm]);
      var fm = (fv >> 3) & 3, fmMap = { 1: '强制闪光', 2: '强制关闭', 3: '自动' };
      if (fmMap[fm]) fls.push(fmMap[fm]);
      if (fv & 0x20) fls.push('无闪光功能');
      if (fv & 0x40) fls.push('防红眼');
      pushRow(rows, '闪光灯', fls.filter(Boolean).join('，'));
    }
    if (exif.subjectDistance) {
      var sd = ratValue(exif.subjectDistance);
      if (Number.isFinite(sd) && sd > 0) pushRow(rows, '主体距离', trimNum(sd, 2) + ' 米');
    }
    if (exif.digitalZoom) {
      var dz = ratValue(exif.digitalZoom);
      if (Number.isFinite(dz) && dz > 0) pushRow(rows, '数字变焦', trimNum(dz, 2) + '×');
    }
    if (exif.whiteBalance != null) pushRow(rows, '白平衡', Number(exif.whiteBalance) === 0 ? '自动' : '手动');
    if (exif.colorSpace != null) pushRow(rows, '色彩空间', Number(exif.colorSpace) === 1 ? 'sRGB' : (Number(exif.colorSpace) === 65535 ? '未校准' : String(exif.colorSpace)));
    var oriMap = { 1: '正常', 2: '水平翻转', 3: '旋转 180°', 4: '垂直翻转', 5: '水平翻转并旋转 270°', 6: '顺时针旋转 90°', 7: '水平翻转并旋转 90°', 8: '逆时针旋转 90°' };
    pushRow(rows, '方向', mapLookup(oriMap, exif.orientation));
    var crMap = { 0: '标准处理', 1: '自定义处理' }; pushRow(rows, '自定义处理', mapLookup(crMap, exif.customRendered));
    var scMap = { 0: '标准', 1: '人像', 2: '风景', 3: '微距', 4: '夜景', 5: '其他' }; pushRow(rows, '场景类型', mapLookup(scMap, exif.sceneCaptureType));
    var gcMap = { 0: '无增益', 1: '低增益', 2: '高增益', 3: '弱光模式', 4: '低增益（弱光）' }; pushRow(rows, '增益控制', mapLookup(gcMap, exif.gainControl));
    var csMap = { 0: '标准', 1: '柔和', 2: '强烈' };
    pushRow(rows, '对比度', mapLookup(csMap, exif.contrast));
    pushRow(rows, '饱和度', mapLookup(csMap, exif.saturation));
    pushRow(rows, '锐度', mapLookup(csMap, exif.sharpness));
    var sdrMap = { 0: '未知', 1: '微距', 2: '近景', 3: '远景' }; pushRow(rows, '主体距离范围', mapLookup(sdrMap, exif.subjectDistanceRange));
    var stMap = { 1: '未定义', 2: '芯片感光面', 3: '彩色滤光片阵列', 4: '彩色滤光片阵列', 5: 'CMOS', 7: '三线传感器', 8: '四线传感器' }; pushRow(rows, '感光方式', mapLookup(stMap, exif.sensingMethod));
    if (exif.xResolution || exif.yResolution) {
      var xu = ratValue(exif.xResolution), yu = ratValue(exif.yResolution);
      var unit = exif.resolutionUnit === 2 ? '英寸' : (exif.resolutionUnit === 3 ? '厘米' : '');
      var resTxt = (Number.isFinite(xu) ? trimNum(xu, 1) : '?') + ' × ' + (Number.isFinite(yu) ? trimNum(yu, 1) : '?') + (unit ? ' / ' + unit : '');
      pushRow(rows, '分辨率', resTxt);
    }
    if (exif.software) pushRow(rows, '处理软件', String(exif.software).trim());
    if (exif.artist) pushRow(rows, '作者', String(exif.artist).trim());
    if (exif.cameraOwner) pushRow(rows, '相机所有者', String(exif.cameraOwner).trim());
    if (exif.copyright) pushRow(rows, '版权', String(exif.copyright).trim());
    if (exif.hostComputer) pushRow(rows, '主机', String(exif.hostComputer).trim());
    if (exif.imageUniqueID) pushRow(rows, '唯一图像 ID', String(exif.imageUniqueID).trim());
    if (exif.userComment) pushRow(rows, '用户备注', exif.userComment);
    if (exif.gps) {
      var lat = exif.gps.lat, lon = exif.gps.lon;
      pushRow(rows, 'GPS 坐标', Math.abs(lat).toFixed(6) + '°' + (lat >= 0 ? 'N' : 'S') + ', ' + Math.abs(lon).toFixed(6) + '°' + (lon >= 0 ? 'E' : 'W'));
      if (exif.altitude != null && Number.isFinite(exif.altitude)) pushRow(rows, '海拔', trimNum(exif.altitude, 1) + ' 米');
      if (exif.gpsDate) pushRow(rows, 'GPS 日期', prettifyExifDate(exif.gpsDate) + (exif.gpsTime ? ' ' + exif.gpsTime + ' UTC' : ''));
      if (exif.gpsSpeed) pushRow(rows, '移动速度', trimNum(exif.gpsSpeed.value, 1) + ' ' + exif.gpsSpeed.unit);
      if (exif.gpsDirection != null) pushRow(rows, '拍摄朝向', trimNum(exif.gpsDirection, 1) + '°');
      if (exif.gpsStatus) pushRow(rows, '定位状态', exif.gpsStatus + (exif.gpsMeasureMode ? ' · ' + exif.gpsMeasureMode : ''));
      if (exif.gpsHError) pushRow(rows, '水平定位误差', trimNum(exif.gpsHError, 1) + ' 米');
      if (exif.gpsArea) pushRow(rows, 'GPS 区域信息', exif.gpsArea);
    }
    return rows;
  }

  function getDetail() {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.AstroPropsDetail) return globalThis.AstroPropsDetail;
      if (typeof window !== 'undefined' && window.AstroPropsDetail) return window.AstroPropsDetail;
      if (typeof require === 'function') return require('./props-detail.js');
    } catch (e) {}
    return null;
  }

  function basicInfo(st, isDir, virtual) {
    var basic = [];
    pushRow(basic, '名称', st.name || '');
    var ext = st.ext ? String(st.ext) : '';
    var meta = null;
    try { meta = (K && K.META && K.META[st.kind]) || null; } catch (e) {}
    var typeLabel = isDir ? '文件夹' : ((meta && meta.label) || '文件');
    pushRow(basic, '类型', typeLabel + (!isDir && st.mime && st.mime !== 'inode/directory' ? ' · ' + st.mime : ''));
    if (!isDir) {
      if (Number.isFinite(Number(st.size))) pushRow(basic, '大小', fmtSize(st.size) + '（' + Number(st.size).toLocaleString() + ' 字节）');
      pushRow(basic, '扩展名', ext ? '.' + ext : '无');
    } else {
      pushRow(basic, '大小', '文件夹（自动统计）');
    }
    var location = virtual ? (st._displayPath || st.path || '') : dirOf(st.path || '');
    if (virtual) pushRow(basic, '位置', location);
    else if (location) pushRow(basic, '所在文件夹', location);
    if (!virtual && st.path) pushRow(basic, '完整路径', st.path);
    if (Number.isFinite(Number(st.mtimeMs))) pushRow(basic, '修改时间', fmtDateTime(st.mtimeMs));
    if (!virtual) {
      if (Number.isFinite(Number(st.birthtimeMs))) pushRow(basic, '创建时间', fmtDateTime(st.birthtimeMs));
      if (Number.isFinite(Number(st.ctimeMs))) pushRow(basic, '元数据变更', fmtDateTime(st.ctimeMs));
      if (Number.isFinite(Number(st.atimeMs))) pushRow(basic, '访问时间', fmtDateTime(st.atimeMs));
      var attrs = [];
      if (st.hidden) attrs.push('隐藏文件');
      if (st.readonly === true) attrs.push('只读');
      if (st.readonly === false) attrs.push('可读写');
      if (attrs.length) pushRow(basic, '属性', attrs.join(' · '));
      if (Number.isFinite(Number(st.blocks)) && Number.isFinite(Number(st.blksize)) && st.blocks > 0) {
        var alloc = Number(st.blocks) * 512;
        pushRow(basic, '占用磁盘空间', fmtSize(alloc) + '（' + alloc.toLocaleString() + ' 字节）');
      }
      if (Number.isFinite(Number(st.blksize)) && st.blksize > 0) pushRow(basic, '存储块大小', Number(st.blksize).toLocaleString() + ' 字节');
      if (Number.isFinite(Number(st.nlink)) && st.nlink > 1) pushRow(basic, '硬链接数', String(st.nlink));
      if (Number.isFinite(Number(st.ino)) && st.ino > 0) pushRow(basic, '文件索引号', String(st.ino));
      if (st.mode != null) {
        var om = omniApi();
        if (om && om.platform !== 'win32' && Number.isFinite(Number(st.mode))) pushRow(basic, '权限', '0' + (Number(st.mode) & 0o777).toString(8));
      }
    }
    if (virtual) pushRow(basic, '说明', '压缩包内条目，按只读方式预览');
    if (st.sniffed) pushRow(basic, '识别方式', '扩展名未知，按文件内容识别');
    if (st.live) pushRow(basic, '实况照片', (st.live.label || '实况照片') + (st.live.format ? ' · ' + st.live.format : ''));
    return basic;
  }

  function kindLabelOf(e) {
    try {
      if (!e) return '其他';
      if (e.isDir) return '文件夹';
      var m = K && K.META && K.META[e.kind];
      return (m && m.label) || '其他文件';
    } catch (err) { return '其他'; }
  }

  async function collect(entry, onProgress) {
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
    var basic = basicInfo(st, isDir, virtual);

    var out = {
      name: st.name || '', path: st.path || '', isDir: isDir, virtual: virtual,
      kind: st.kind || '', ext: ext, typeLabel: typeLabel, subtitle: subtitle,
      mark: isDir ? 'folder' : (typeof st.kind === 'string' ? meta.mark : '?'), grad: grad,
      size: st.size, mime: st.mime || '', sections: [{ id: 'basic', title: '基本信息', icon: isDir ? 'i-folder' : 'i-info', rows: basic }]
    };
    function emit() {
      if (typeof onProgress === 'function') { try { onProgress(out); } catch (e) {} }
    }
    if (isDir && !virtual && omni) {
      try {
        var lr = await omni.listDir(st.path);
        var ens = (lr && lr.entries) || [];
        var dirs = 0, files = 0, totalBytes = 0, kinds = {};
        ens.forEach(function (x) {
          if (x && x.isDir) dirs++;
          else {
            files++;
            if (x && Number.isFinite(Number(x.size))) totalBytes += Number(x.size);
            var lbl = kindLabelOf(x);
            kinds[lbl] = (kinds[lbl] || 0) + 1;
          }
        });
        pushRow(basic, '包含', ens.length.toLocaleString() + ' 项（' + dirs + ' 个文件夹，' + files + ' 个文件）');
        if (totalBytes > 0) pushRow(basic, '直接子项大小', fmtSize(totalBytes) + '（' + totalBytes.toLocaleString() + ' 字节）');
        var topKinds = Object.keys(kinds).sort(function (a, b) { return kinds[b] - kinds[a]; }).slice(0, 5).map(function (k) { return k + ' ' + kinds[k]; });
        if (topKinds.length) pushRow(basic, '子项类型', topKinds.join(' · '));
      } catch (e) {}
    }
    emit();

    var detail = getDetail();
    if (!isDir && detail && typeof detail.collect === 'function') {
      try {
        await detail.collect(out.sections, st, virtual, emit, { basic: basic, out: out });
      } catch (e) {
        out.sections.push({ id: 'detail-error', title: '详细信息', icon: 'i-info', rows: [{ label: '提示', value: '部分格式信息读取失败：' + ((e && e.message) || e) }] });
      }
    }
    emit();
    return out;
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
    fmtDateTime: fmtDateTime,
    fmtDuration: fmtDuration,
    trimNum: trimNum,
    pushRow: pushRow,
    section: section,
    omniApi: omniApi
  };
});
