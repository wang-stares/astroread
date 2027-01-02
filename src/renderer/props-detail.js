/* 星阅 AstroRead — 文件属性详细解析（按需加载，位于 props.js 之后）
 * 负责图片头 / EXIF、文本统计、Office / PDF / 媒体 / 压缩包 / 字体等更细的格式信息。
 * 所有解析都有读取上限与异常兜底，不会因为某个冷门文件阻断属性弹窗。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./props.js'));
  else root.AstroPropsDetail = factory(root.AstroProps);
})(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';

  var pushRow = P.pushRow, section = P.section, trimNum = P.trimNum, fmtSize = P.fmtSize, fmtDateTime = P.fmtDateTime, fmtDuration = P.fmtDuration, aspectText = P.aspectText;
  var MAX_IMG_BYTES = 12 * 1024 * 1024;
  var MAX_TEXT_BYTES = 2 * 1024 * 1024;
  var MAX_ZIP_BYTES = 150 * 1024 * 1024;
  var IMAGE_KINDS = { image: 1, heic: 1, livp: 1, tiff: 1, psd: 1, raw: 1, qoi: 1, hdr: 1, tga: 1, netpbm: 1, icns: 1 };
  var TEXT_KINDS = { text: 1, code: 1, markdown: 1, csv: 1 };
  var OFFICE_KINDS = { docx: 1, pptx: 1, xlsx: 1, odt: 1, ods: 1, odp: 1, epub: 1 };
  var ARCHIVE_KINDS = { archive: 1, apk: 1, comic: 1 };
  var LEGACY_KINDS = { doc: 1, ppt: 1, xls: 1 };

  function toU8(d) {
    if (!d) return null;
    if (d instanceof Uint8Array) return d;
    if (d instanceof ArrayBuffer) return new Uint8Array(d);
    if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
    try { return new Uint8Array(d); } catch (e) { return null; }
  }
  function toAB(u) {
    u = toU8(u);
    return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
  }
  function ascii(u, o, n) {
    var s = '';
    var end = Math.min(u.length, o + n);
    for (var i = o; i < end; i++) { if (u[i] === 0) break; s += String.fromCharCode(u[i]); }
    return s;
  }
  function asciiFixed(u, o, n) { var s = ''; for (var i = o; i < o + n && i < u.length; i++) { if (u[i] === 0) continue; s += String.fromCharCode(u[i]); } return s.trim(); }
  function hexBytes(u, o, n) { var a = []; for (var i = o; i < o + n && i < u.length; i++) a.push(('0' + u[i].toString(16)).slice(-2).toUpperCase()); return a.join(' '); }
  function u16le(u, o) { return u[o] | (u[o + 1] << 8); }
  function u32le(u, o) { return (u[o] | (u[o + 1] << 8) | (u[o + 2] << 16) | (u[o + 3] << 24)) >>> 0; }
  function i32le(u, o) { return u[o] | (u[o + 1] << 8) | (u[o + 2] << 16) | (u[o + 3] << 24); }
  function u16be(u, o) { return (u[o] << 8) | u[o + 1]; }
  function u32be(u, o) { return ((u[o] << 24) >>> 0) + (u[o + 1] << 16) + (u[o + 2] << 8) + u[o + 3]; }
  function f32le(u, o) { try { return new DataView(u.buffer, u.byteOffset, u.byteLength).getFloat32(o, true); } catch (e) { return NaN; } }
  function f64le(u, o) { try { return new DataView(u.buffer, u.byteOffset, u.byteLength).getFloat64(o, true); } catch (e) { return NaN; } }
  function f64be(u, o) { try { return new DataView(u.buffer, u.byteOffset, u.byteLength).getFloat64(o, false); } catch (e) { return NaN; } }
  function ratNum(r) { if (!r || typeof r !== 'object' || !r.d) return NaN; return r.n / r.d; }
  function decodeXml(s) {
    return String(s == null ? '' : s)
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return m; } })
      .replace(/&#(\d+);/g, function (m, n) { try { return String.fromCodePoint(parseInt(n, 10)); } catch (e) { return m; } })
      .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  function xmlVal(xml, local) {
    if (!xml) return '';
    var re = new RegExp('<(?:[\\w.-]+:)?' + local + '(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?' + local + '>', 'i');
    var m = re.exec(xml);
    if (!m) return '';
    return decodeXml(m[1].replace(/<[^>]+>/g, '')).trim();
  }
  function xmlAttr(tag, local) {
    if (!tag) return '';
    var m = new RegExp('(?:^|\\s)(?:[\\w.-]+:)?' + local + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i').exec(tag);
    return m ? decodeXml(m[1] != null ? m[1] : m[2]) : '';
  }
  function xmlCount(s, local) {
    if (!s) return 0;
    var re = new RegExp('<(?:[\\w.-]+:)?' + local + '(?:\\s[^>]*)?>', 'g');
    return (s.match(re) || []).length;
  }
  function fmtIsoDate(s) {
    s = String(s || '').trim();
    if (!s) return '';
    var t = Date.parse(s);
    if (Number.isFinite(t)) return fmtDateTime(t);
    return s;
  }
  function fmtPdfDate(s) {
    s = String(s || '').trim();
    var m = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?/.exec(s);
    if (!m) return s;
    return m[1] + (m[2] ? '-' + m[2] : '') + (m[3] ? '-' + m[3] : '') + (m[4] ? ' ' + m[4] : '') + (m[5] ? ':' + m[5] : '') + (m[6] ? ':' + m[6] : '');
  }
  function timeout(promise, ms, label) {
    return new Promise(function (resolve) {
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; resolve({ __timeout: true, label: label || '' }); } }, ms);
      Promise.resolve(promise).then(function (v) { if (!done) { done = true; clearTimeout(timer); resolve(v); } }, function (e) { if (!done) { done = true; clearTimeout(timer); resolve({ __error: e }); } });
    });
  }
  async function loadGlobal(libName, globalName) {
    if (typeof window === 'undefined') return null;
    if (!window[globalName] && window.OmniLibs && typeof window.OmniLibs.load === 'function') {
      try { await window.OmniLibs.load(libName); } catch (e) {}
    }
    return window[globalName] || null;
  }
  async function readBuf(st, maxBytes, start, end) {
    var omni = P.omniApi();
    if (!omni || !st.path) return null;
    try {
      var opts = { maxBytes: maxBytes };
      if (Number.isFinite(start)) opts.start = start;
      if (Number.isFinite(end)) opts.end = end;
      var r = await omni.readBuffer(st.path, opts);
      return r && r.data ? toU8(r.data) : null;
    } catch (e) { return null; }
  }

  /* ============================= 图片头解析 ============================= */
  function parseJpeg(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 4 || u[0] !== 0xff || u[1] !== 0xd8) return res;
    var p = 2, n = u.length, exif = false, icc = 0, comment = '', xmp = false;
    var sofs = [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf];
    while (p + 1 < n) {
      while (p < n && u[p] === 0xff) p++;
      if (p >= n) break;
      var m = u[p++];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) continue;
      if (m === 0xd9 || m === 0xda || p + 2 > n) break;
      var len = u16be(u, p);
      if (len < 2 || p + len > n) break;
      var q = p + 2;
      if (m === 0xe0 && len >= 16 && ascii(u, q, 4) === 'JFIF') {
        var units = u[q + 7], xd = u16be(u, q + 8), yd = u16be(u, q + 10);
        if (xd && units === 1) pushRow(rows, '像素密度', xd + ' × ' + yd + ' DPI');
        else if (xd && units === 2) pushRow(rows, '像素密度', Math.round(xd * 2.54) + ' × ' + Math.round(yd * 2.54) + ' DPI');
      }
      if (m === 0xe1) {
        if (ascii(u, q, 4) === 'Exif') exif = true;
        if (ascii(u, q, 29).indexOf('http://ns.adobe.com/xap/1.0/') === 0) xmp = true;
      }
      if (m === 0xe2 && ascii(u, q, 11) === 'ICC_PROFILE') icc++;
      if (m === 0xfe) comment = ascii(u, q, Math.min(len - 2, 200)).replace(/[\x00-\x1f]/g, ' ').trim();
      if (sofs.indexOf(m) >= 0 && len >= 8) {
        var prec = u[q], h = u16be(u, q + 1), w = u16be(u, q + 3), comps = u[q + 5];
        res.dims = w && h ? { w: w, h: h } : null;
        pushRow(rows, '编码模式', (m === 0xc2 || m === 0xc6 || m === 0xca || m === 0xce) ? '渐进式 JPEG（Progressive）' : '基线 JPEG（Baseline）');
        pushRow(rows, '颜色通道', comps === 1 ? '1（灰度）' : (comps === 3 ? '3（YCbCr / RGB）' : (comps === 4 ? '4（CMYK / YCCK）' : comps + ' 个')));
        pushRow(rows, '采样精度', prec + ' bit');
        if (exif) pushRow(rows, '元数据段', '包含 EXIF' + (xmp ? '、XMP' : '') + (icc ? '、ICC 色彩配置' : ''));
        else if (xmp || icc) pushRow(rows, '元数据段', (xmp ? 'XMP' : '') + (xmp && icc ? '、' : '') + (icc ? 'ICC 色彩配置' : ''));
        if (comment) pushRow(rows, '图片备注', comment.length > 100 ? comment.slice(0, 100) + '…' : comment);
        break;
      }
      p += len;
    }
    return res;
  }
  function parsePng(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 33 || u[0] !== 0x89 || ascii(u, 1, 3) !== 'PNG') return res;
    var p = 8, n = u.length, chunks = 0, textMeta = {}, frameCount = 0, plays = 0, hasPal = false, hasTrns = false;
    while (p + 12 <= n && chunks < 4000) {
      var len = u32be(u, p), type = ascii(u, p + 4, 4);
      if (p + 12 + len > n) { if (type === 'IDAT') break; len = n - p - 12; }
      var d = p + 8;
      chunks++;
      if (type === 'IHDR' && len >= 13) {
        var w = u32be(u, d), h = u32be(u, d + 4), bd = u[d + 8], ct = u[d + 9], il = u[d + 12];
        res.dims = w && h ? { w: w, h: h } : null;
        var ctMap = { 0: '灰度', 2: 'RGB 真彩', 3: '索引色', 4: '灰度 + Alpha', 6: 'RGBA 真彩 + Alpha' };
        var chMap = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
        res.pngColorType = ct;
        pushRow(rows, '位深', bd + ' bit/通道');
        pushRow(rows, '颜色类型', (ctMap[ct] || ('类型 ' + ct)) + '（' + (chMap[ct] || '?') + ' 通道）');
        pushRow(rows, '隔行扫描', il === 1 ? 'Adam7 隔行' : '非隔行');
      } else if (type === 'PLTE') hasPal = true;
      else if (type === 'tRNS') hasTrns = true;
      else if (type === 'acTL' && len >= 8) { frameCount = u32be(u, d); plays = u32be(u, d + 4); }
      else if (type === 'pHYs' && len >= 9 && u[d + 8] === 1) {
        var px = u32be(u, d), py = u32be(u, d + 4);
        if (px && py) pushRow(rows, '像素密度', Math.round(px * 0.0254) + ' × ' + Math.round(py * 0.0254) + ' DPI');
      } else if (type === 'tEXt' && len > 2) {
        var raw = '';
        for (var ti = 0; ti < Math.min(len, 400); ti++) raw += String.fromCharCode(u[d + ti]);
        var zero = raw.indexOf('\0');
        if (zero > 0) {
          var key = raw.slice(0, zero).toLowerCase(), val = raw.slice(zero + 1).trim();
          if (val && (key === 'title' || key === 'author' || key === 'software' || key === 'description' || key === 'comment')) textMeta[key] = val;
        }
      } else if (type === 'IEND') break;
      p += 12 + len;
    }
    var alpha = res.pngColorType === 4 || res.pngColorType === 6 || hasTrns;
    pushRow(rows, '透明通道', alpha ? (hasTrns && res.pngColorType !== 4 && res.pngColorType !== 6 ? '支持（tRNS 透明色）' : '支持（Alpha 通道）') : '不含（不透明）');
    if (hasPal) pushRow(rows, '调色板', '包含索引调色板');
    if (frameCount) pushRow(rows, 'APNG 动画', frameCount + ' 帧' + (plays === 0 ? '，无限循环' : '，循环 ' + plays + ' 次'));
    pushRow(rows, '结构', chunks + ' 个数据块');
    if (textMeta.title) pushRow(rows, '标题', textMeta.title);
    if (textMeta.author) pushRow(rows, '作者', textMeta.author);
    if (textMeta.software) pushRow(rows, '生成软件', textMeta.software);
    if (textMeta.description) pushRow(rows, '描述', textMeta.description);
    if (textMeta.comment) pushRow(rows, '备注', textMeta.comment);
    return res;
  }
  function gifSkipSub(u, p, n) {
    while (p < n) { var b = u[p++]; if (!b) break; p += b; }
    return p;
  }
  function parseGif(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 13) return res;
    var sig = ascii(u, 0, 6);
    if (sig !== 'GIF87a' && sig !== 'GIF89a') return res;
    var w = u16le(u, 6), h = u16le(u, 8), packed = u[10];
    res.dims = w && h ? { w: w, h: h } : null;
    var gct = (packed & 0x80) ? (1 << ((packed & 7) + 1)) : 0;
    var p = 13 + (gct ? gct * 3 : 0), n = u.length, frames = 0, loop = null, transparent = false;
    while (p < n) {
      var b = u[p++];
      if (b === 0x3b) break;
      if (b === 0x21) {
        if (p >= n) break;
        var label = u[p++];
        if (label === 0xf9) {
          if (p + 1 > n) break;
          var sz = u[p]; if (p + 1 + sz <= n && sz >= 4) { if (u[p + 1] & 1) transparent = true; }
          p += 1 + sz; p = gifSkipSub(u, p, n);
        } else if (label === 0xff) {
          if (p >= n) break;
          var asz = u[p++];
          var app = ascii(u, p, Math.min(asz, 16)); p += asz;
          if (app.indexOf('NETSCAPE') === 0 && p + 3 < n) {
            var ss = u[p];
            if (ss >= 3 && u[p + 1] === 1) loop = u16le(u, p + 2);
            p = gifSkipSub(u, p, n);
          } else p = gifSkipSub(u, p, n);
        } else p = gifSkipSub(u, p, n);
      } else if (b === 0x2c) {
        if (p + 9 > n) break;
        frames++;
        var lpack = u[p + 8]; p += 9;
        if (lpack & 0x80) p += 3 * (1 << ((lpack & 7) + 1));
        p += 1;
        p = gifSkipSub(u, p, n);
      } else break;
    }
    pushRow(rows, 'GIF 版本', sig === 'GIF89a' ? 'GIF89a（支持动画 / 透明）' : 'GIF87a');
    pushRow(rows, '画面帧数', frames > 0 ? frames + ' 帧' : '1 帧');
    if (loop != null) pushRow(rows, '循环播放', loop === 0 ? '无限循环' : loop + ' 次');
    pushRow(rows, '全局调色板', gct ? gct + ' 色' : '无（局部调色板）');
    pushRow(rows, '透明色', transparent ? '支持' : '不含');
    return res;
  }
  function parseWebp(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 16 || ascii(u, 0, 4) !== 'RIFF' || ascii(u, 8, 4) !== 'WEBP') return res;
    var p = 12, n = u.length, vp8 = {}, animFrames = 0, loop = null, flags = 0, codec = '';
    while (p + 8 <= n) {
      var id = ascii(u, p, 4), sz = u32le(u, p + 4), d = p + 8;
      if (d + sz > n) sz = Math.max(0, n - d);
      if (id === 'VP8X' && sz >= 10) {
        flags = u[d];
        var w = 1 + (u[d + 4] | (u[d + 5] << 8) | (u[d + 6] << 16));
        var h = 1 + (u[d + 7] | (u[d + 8] << 8) | (u[d + 9] << 16));
        res.dims = { w: w, h: h };
        if (!codec) codec = 'VP8X 扩展容器';
      } else if (id === 'VP8 ' && sz >= 10) {
        if (u[d + 3] === 0x9d && u[d + 4] === 0x01 && u[d + 5] === 0x2a) {
          res.dims = { w: u16le(u, d + 6) & 0x3fff, h: u16le(u, d + 8) & 0x3fff };
        }
        if (!codec) codec = 'VP8 有损压缩';
      } else if (id === 'VP8L' && sz >= 5) {
        var bits = u32le(u, d + 1);
        res.dims = { w: (bits & 0x3fff) + 1, h: ((bits >>> 14) & 0x3fff) + 1 };
        if (!codec) codec = 'VP8L 无损压缩';
      } else if (id === 'ANIM' && sz >= 6) { loop = u16le(u, d + 4); }
      else if (id === 'ANMF') animFrames++;
      p = d + sz + (sz & 1);
    }
    if (!codec && res.dims) codec = 'WebP';
    pushRow(rows, '压缩方式', codec);
    if (animFrames) pushRow(rows, '动画', animFrames + ' 帧' + (loop === 0 ? '，无限循环' : (loop != null ? '，循环 ' + loop + ' 次' : '')));
    if (flags) {
      var feats = [];
      if (flags & 0x10) feats.push('Alpha 透明');
      if (flags & 0x02) feats.push('动画');
      if (flags & 0x20) feats.push('ICC 色彩配置');
      if (flags & 0x08) feats.push('EXIF');
      if (flags & 0x04) feats.push('XMP');
      if (feats.length) pushRow(rows, '扩展特性', feats.join(' · '));
    }
    return res;
  }
  function parseBmp(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 30 || ascii(u, 0, 2) !== 'BM') return res;
    var dib = u32le(u, 14), w = i32le(u, 18), h = i32le(u, 22);
    var topDown = h < 0; h = Math.abs(h);
    if (w > 0 && h > 0) res.dims = { w: w, h: h };
    var bpp = u16le(u, 28), comp = u32le(u, 30);
    var compMap = { 0: 'BI_RGB（无压缩）', 1: 'RLE8', 2: 'RLE4', 3: 'BI_BITFIELDS', 4: 'JPEG', 5: 'PNG', 6: 'BI_ALPHABITFIELDS' };
    pushRow(rows, 'DIB 头大小', dib + ' 字节');
    pushRow(rows, '像素位深', bpp + ' bit' + (bpp === 32 ? '（含 Alpha 通道）' : bpp === 24 ? '（RGB）' : ''));
    pushRow(rows, '压缩方式', compMap[comp] || ('类型 ' + comp));
    pushRow(rows, '像素顺序', topDown ? '自上而下' : '自下而上');
    if (dib >= 40 && u.length >= 54) pushRow(rows, '色彩配置', 'sRGB / 设备默认');
    return res;
  }
  function parseSvgText(text) {
    var rows = [], res = { rows: rows, dims: null };
    var s = String(text || '');
    if (!/<svg[\s>]/i.test(s)) return res;
    var m = /<svg\b([^>]*)>/i.exec(s);
    var attrs = m ? m[1] : '';
    var vb = /\bviewBox\s*=\s*["']([^"']+)["']/i.exec(attrs);
    var viewBox = vb ? vb[1].trim() : '';
    var wAttr = /\bwidth\s*=\s*["']([^"']+)["']/i.exec(attrs);
    var hAttr = /\bheight\s*=\s*["']([^"']+)["']/i.exec(attrs);
    var wv = wAttr ? parseFloat(wAttr[1]) : NaN, hv = hAttr ? parseFloat(hAttr[1]) : NaN;
    if (viewBox) {
      var vbNums = viewBox.split(/[\s,]+/).map(Number);
      pushRow(rows, 'viewBox', viewBox);
      if (vbNums.length === 4 && vbNums[2] && vbNums[3]) {
        if (!Number.isFinite(wv) && !Number.isFinite(hv)) res.dims = { w: vbNums[2], h: vbNums[3] };
        if (vbNums[0] || vbNums[1]) pushRow(rows, '视口起点', trimNum(vbNums[0], 2) + ', ' + trimNum(vbNums[1], 2));
      }
    }
    var wPct = wAttr && /%/.test(wAttr[1]), hPct = hAttr && /%/.test(hAttr[1]);
    if (Number.isFinite(wv) && Number.isFinite(hv) && wv > 0 && hv > 0 && !wPct && !hPct) res.dims = { w: Math.round(wv), h: Math.round(hv) };
    if (wAttr) pushRow(rows, '声明宽度', wAttr[1]);
    if (hAttr) pushRow(rows, '声明高度', hAttr[1]);
    if (/\bxmlns\s*=/.test(attrs)) pushRow(rows, '命名空间', /xmlns:xlink/i.test(attrs) ? 'SVG + XLink' : 'SVG');
    var count = function (tag) { return (s.match(new RegExp('<' + tag + '[\\s/>]', 'gi')) || []).length; };
    var shapes = count('path') + count('rect') + count('circle') + count('ellipse') + count('line') + count('polyline') + count('polygon');
    pushRow(rows, '元素总数', String((s.match(/<[a-zA-Z][\w:.-]*(?:\s[^>]*)?>/g) || []).length));
    pushRow(rows, '图形元素', shapes + ' 个（路径 ' + count('path') + '，矩形 ' + count('rect') + '，圆 ' + count('circle') + '）');
    pushRow(rows, '文本元素', count('text') + ' 个');
    if (count('image')) pushRow(rows, '嵌入图片', count('image') + ' 个');
    if (count('g')) pushRow(rows, '分组', count('g') + ' 个');
    if (count('use')) pushRow(rows, '复用引用', count('use') + ' 个');
    if (count('linearGradient') + count('radialGradient')) pushRow(rows, '渐变定义', (count('linearGradient') + count('radialGradient')) + ' 个');
    if (count('script')) pushRow(rows, '脚本', count('script') + ' 个（含交互脚本）');
    if (count('style')) pushRow(rows, '内嵌样式', count('style') + ' 个');
    return res;
  }
  function parseIco(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 6) return res;
    var type = u16le(u, 2), count = u16le(u, 4);
    if ((type !== 1 && type !== 2) || count < 1 || count > 256) return res;
    var sizes = [], bpps = [], maxArea = 0, maxSize = null;
    for (var i = 0; i < count; i++) {
      var e = 6 + i * 16; if (e + 16 > u.length) break;
      var w = u[e] || 256, h = u[e + 1] || 256, bpp = u16le(u, e + 6), bytes = u32le(u, e + 8);
      var lab = w + '×' + h; if (sizes.indexOf(lab) < 0) sizes.push(lab);
      if (bpp && bpps.indexOf(bpp) < 0) bpps.push(bpp);
      if (w * h > maxArea) { maxArea = w * h; maxSize = { w: w, h: h }; }
      if (!res.dims && bytes) res.dims = { w: w, h: h };
    }
    if (maxSize) res.dims = maxSize;
    pushRow(rows, '图标类型', type === 1 ? 'Windows 图标（ICO）' : 'Windows 光标（CUR）');
    pushRow(rows, '内嵌图像', count + ' 个');
    if (sizes.length) pushRow(rows, '包含尺寸', sizes.join('、'));
    if (bpps.length) pushRow(rows, '色深', bpps.sort(function (a, b) { return a - b; }).map(function (x) { return x + ' bit'; }).join('、'));
    return res;
  }
  function parsePsd(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 26 || ascii(u, 0, 4) !== '8BPS') return res;
    var ver = u16be(u, 4), ch = u16be(u, 12), h = u32be(u, 14), w = u32be(u, 18), depth = u16be(u, 22), mode = u16be(u, 24);
    var mm = { 0: '位图', 1: '灰度', 2: '索引颜色', 3: 'RGB', 4: 'CMYK', 7: '多通道', 8: '双色调', 9: 'Lab' };
    if (w && h) res.dims = { w: w, h: h };
    pushRow(rows, '文档版本', ver === 2 ? 'PSB（大型文档）' : 'PSD');
    pushRow(rows, '颜色模式', mm[mode] || ('模式 ' + mode));
    pushRow(rows, '位深', depth + ' bit/通道');
    pushRow(rows, '通道数', ch + ' 个');
    return res;
  }
  function parseTiff(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 8) return res;
    var le = u[0] === 0x49 && u[1] === 0x49;
    var be = u[0] === 0x4d && u[1] === 0x4d;
    if (!le && !be) return res;
    var dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    var magic = dv.getUint16(2, le);
    pushRow(rows, '字节序', le ? '小端（Intel）' : '大端（Motorola）');
    if (magic === 43) { pushRow(rows, 'TIFF 版本', 'BigTIFF（64 位偏移）'); return res; }
    if (magic !== 42) return res;
    var off = dv.getUint32(4, le), pages = 0, first = null, visited = {};
    while (off && pages < 64 && off + 2 <= u.length && !visited[off]) {
      visited[off] = 1;
      var n = dv.getUint16(off, le);
      if (n > 512) break;
      var ifd = {};
      for (var i = 0; i < n; i++) {
        var eo = off + 2 + i * 12; if (eo + 12 > u.length) break;
        var tag = dv.getUint16(eo, le), type = dv.getUint16(eo + 2, le), cnt = dv.getUint32(eo + 4, le);
        try { if (cnt <= 16) ifd[tag] = readTiffValue(dv, eo + 8, type, cnt, le, u); } catch (e) {}
      }
      if (!first) first = ifd;
      pages++;
      var no = off + 2 + n * 12; if (no + 4 > u.length) break;
      off = dv.getUint32(no, le);
    }
    if (first) {
      var w = first[256], h = first[257];
      if (Array.isArray(w)) w = w[0]; if (Array.isArray(h)) h = h[0];
      if (w && h) res.dims = { w: Number(w), h: Number(h) };
      var comp = first[259]; var compMap = { 1: '无压缩', 2: 'CCITT RLE', 5: 'LZW', 6: 'JPEG（旧）', 7: 'JPEG', 8: 'Deflate / ZIP', 32773: 'PackBits', 32946: 'Deflate' };
      if (comp != null) pushRow(rows, '压缩方式', compMap[Array.isArray(comp) ? comp[0] : comp] || ('类型 ' + comp));
      var bits = first[258], samples = first[277], photo = first[262];
      if (samples != null) pushRow(rows, '每像素通道', String(Array.isArray(samples) ? samples[0] : samples) + ' 个');
      if (bits != null) pushRow(rows, '每通道位深', (Array.isArray(bits) ? bits.join(' / ') : String(bits)) + ' bit');
      var pm = { 0: 'WhiteIsZero', 1: 'BlackIsZero', 2: 'RGB', 3: 'Palette', 4: '透明遮罩', 5: 'CMYK', 6: 'YCbCr', 8: 'CIELab' };
      if (photo != null) pushRow(rows, '色彩模式', pm[Array.isArray(photo) ? photo[0] : photo] || ('模式 ' + photo));
      var ori = first[274]; if (ori != null) pushRow(rows, '方向', String(Array.isArray(ori) ? ori[0] : ori));
      var xr = ratNum(first[282]), yr = ratNum(first[283]);
      if (Number.isFinite(xr) && xr > 0) pushRow(rows, '分辨率', trimNum(xr, 0) + ' × ' + trimNum(yr, 0) + ' DPI');
    }
    pushRow(rows, '图像页数', pages + ' 页（IFD）');
    return res;
  }
  function readTiffValue(dv, vOff, type, cnt, le, u) {
    var sizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8 };
    var sz = sizes[type]; if (!sz) return null;
    var total = sz * cnt;
    var at = total > 4 ? dv.getUint32(vOff, le) : vOff;
    if (at + total > u.length) return null;
    if (type === 5) return { n: dv.getUint32(at, le), d: dv.getUint32(at + 4, le) };
    var out = [];
    for (var i = 0; i < cnt; i++) {
      if (type === 1) out.push(dv.getUint8(at + i));
      else if (type === 3) out.push(dv.getUint16(at + i * 2, le));
      else if (type === 4) out.push(dv.getUint32(at + i * 4, le));
    }
    return cnt === 1 ? out[0] : out;
  }
  function parseHeif(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 16 || ascii(u, 4, 4) !== 'ftyp') return res;
    var boxSize = Math.min(u32be(u, 0), u.length);
    var major = ascii(u, 8, 4), minor = u32be(u, 12), compat = [];
    for (var i = 16; i + 4 <= boxSize; i += 4) { var b = ascii(u, i, 4); if (b && compat.indexOf(b) < 0) compat.push(b); }
    var brands = { heic: 'HEIC（HEVC 主图）', heix: 'HEIC（HEVC 主图，10 bit）', hevc: 'HEIC 序列', hevx: 'HEIC 序列', mif1: 'HEIF（通用图像容器）', msf1: 'HEIF 图像序列', avif: 'AVIF（AV1 主图）', avis: 'AVIF 序列', avci: 'AVCI（AVC 主图）' };
    pushRow(rows, '容器格式', 'ISO BMFF / HEIF');
    pushRow(rows, '主品牌', major + (brands[major] ? '（' + brands[major] + '）' : ''));
    if (compat.length) pushRow(rows, '兼容品牌', compat.join(', '));
    var best = null, limit = Math.min(u.length - 16, 4 * 1024 * 1024);
    for (var p = 4; p < limit; p++) {
      if (u[p] === 0x69 && u[p + 1] === 0x73 && u[p + 2] === 0x70 && u[p + 3] === 0x65) {
        var w = u32be(u, p + 8), h = u32be(u, p + 12);
        if (w > 0 && h > 0 && w < 200000 && h < 200000 && (!best || w * h > best.w * best.h)) best = { w: w, h: h };
      }
    }
    if (best) res.dims = best;
    if (/avif|avis/.test(major)) pushRow(rows, '图像编码', 'AV1');
    else if (/heic|heix|hevc|hevx/.test(major)) pushRow(rows, '图像编码', 'HEVC / H.265');
    else if (/avci/.test(major)) pushRow(rows, '图像编码', 'H.264 / AVC');
    return res;
  }
  function parseQoi(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 14 || ascii(u, 0, 4) !== 'qoif') return res;
    var w = u32be(u, 4), h = u32be(u, 8);
    if (w && h) res.dims = { w: w, h: h };
    pushRow(rows, '压缩方式', 'QOI 无损压缩');
    pushRow(rows, '颜色通道', (u[12] === 4 ? '4（RGBA）' : '3（RGB）'));
    pushRow(rows, '色彩空间', u[13] === 1 ? '线性 RGB' : 'sRGB');
    return res;
  }
  function parseHdrText(u) {
    var rows = [], res = { rows: rows, dims: null };
    var head = ascii(u, 0, Math.min(u.length, 400)).replace(/\r/g, '\n');
    if (head.indexOf('#?RADIANCE') < 0 && head.indexOf('#?RGBE') < 0) return res;
    var m = /-Y\s+(\d+)\s+\+X\s+(\d+)/.exec(head);
    if (m) res.dims = { w: Number(m[2]), h: Number(m[1]) };
    pushRow(rows, '编码', head.indexOf('#?RADIANCE') >= 0 ? 'Radiance HDR（RGBE）' : 'RGBE');
    if (res.dims) pushRow(rows, '方向', '-Y +X（自上而下）');
    return res;
  }
  function parseNetpbm(u) {
    var rows = [], res = { rows: rows, dims: null };
    var head = ascii(u, 0, Math.min(u.length, 512));
    var m = /^(P[1-6])\s/.exec(head);
    if (!m) return res;
    var magic = m[1];
    var names = { P1: 'PBM 位图（ASCII）', P2: 'PGM 灰度（ASCII）', P3: 'PPM 真彩（ASCII）', P4: 'PBM 位图（二进制）', P5: 'PGM 灰度（二进制）', P6: 'PPM 真彩（二进制）' };
    var tokens = head.replace(/#[^\n]*/g, ' ').trim().split(/\s+/);
    var w = Number(tokens[1]), h = Number(tokens[2]), maxv = Number(tokens[3]);
    if (w > 0 && h > 0) res.dims = { w: w, h: h };
    pushRow(rows, 'Netpbm 类型', names[magic] || magic);
    pushRow(rows, '编码', /^P[123]$/.test(magic) ? 'ASCII 文本' : '二进制');
    if (Number.isFinite(maxv) && /^P[2356]$/.test(magic)) pushRow(rows, '最大亮度值', String(maxv));
    return res;
  }
  function parseTga(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 18) return res;
    var type = u[2], w = u16le(u, 12), h = u16le(u, 14), bpp = u[16], desc = u[17];
    var map = { 1: '索引色', 2: '真彩', 3: '灰度', 9: 'RLE 索引色', 10: 'RLE 真彩', 11: 'RLE 灰度' };
    if (!map[type] || !w || !h || w > 65535 || h > 65535) return res;
    res.dims = { w: w, h: h };
    pushRow(rows, '图像类型', map[type]);
    pushRow(rows, '像素位深', bpp + ' bit');
    if (desc & 0x0f) pushRow(rows, 'Alpha 通道', (desc & 0x0f) + ' bit');
    pushRow(rows, '像素顺序', (desc & 0x20) ? '自上而下' : '自下而上');
    return res;
  }
  function parseIcns(u) {
    var rows = [], res = { rows: rows, dims: null };
    if (u.length < 8 || ascii(u, 0, 4) !== 'icns') return res;
    var total = u32be(u, 4), p = 8, types = [];
    while (p + 8 <= u.length) {
      var ty = ascii(u, p, 4), ln = u32be(u, p + 4);
      if (!ty || ln < 8) break;
      if (types.indexOf(ty) < 0) types.push(ty);
      p += ln;
    }
    pushRow(rows, '容器', 'Apple ICNS 图标集');
    pushRow(rows, '图像资源', types.length + ' 个');
    if (types.length) pushRow(rows, '包含类型', types.join(', '));
    if (total) pushRow(rows, '内部长度', total.toLocaleString() + ' 字节');
    return res;
  }
  function parseImageHeader(u, ext, kind) {
    ext = String(ext || '').toLowerCase();
    if (!u || !u.length) return { rows: [], dims: null };
    try {
      if (ext === 'svg') {
        var txt = '';
        try { txt = new TextDecoder('utf-8').decode(u); } catch (e) { txt = ascii(u, 0, Math.min(u.length, 200000)); }
        return parseSvgText(txt);
      }
      if (u[0] === 0xff && u[1] === 0xd8) return parseJpeg(u);
      if (u[0] === 0x89 && ascii(u, 1, 3) === 'PNG') return parsePng(u);
      if (ascii(u, 0, 3) === 'GIF') return parseGif(u);
      if (ascii(u, 0, 4) === 'RIFF' && ascii(u, 8, 4) === 'WEBP') return parseWebp(u);
      if (ascii(u, 0, 2) === 'BM') return parseBmp(u);
      if (u[0] === 0 && u[1] === 0 && u[2] === 1) return parseIco(u);
      if (u[0] === 0 && u[1] === 0 && u[2] === 2) return parseIco(u);
      if (ascii(u, 0, 4) === '8BPS') return parsePsd(u);
      if ((u[0] === 0x49 && u[1] === 0x49 && u[2] === 42) || (u[0] === 0x4d && u[1] === 0x4d && u[2] === 0) || (u[0] === 0x49 && u[1] === 0x49 && u[2] === 43) || (u[0] === 0x4d && u[1] === 0x4d && u[2] === 0)) {
        if (kind === 'tiff' || ext === 'tif' || ext === 'tiff') return parseTiff(u);
      }
      if (ascii(u, 4, 4) === 'ftyp') return parseHeif(u);
      if (ascii(u, 0, 4) === 'qoif') return parseQoi(u);
      if (ascii(u, 0, 4) === 'icns') return parseIcns(u);
      var head = ascii(u, 0, Math.min(u.length, 200)).trim();
      if (/^#\?(RADIANCE|RGBE)/.test(head)) return parseHdrText(u);
      if (/^P[1-6]\s/.test(head)) return parseNetpbm(u);
      if (kind === 'tga' || ext === 'tga') return parseTga(u);
    } catch (e) {}
    return { rows: [], dims: null };
  }

  /* ============================= 图片属性汇总 ============================= */
  function loadImgDims(url, timeoutMs) {
    return new Promise(function (resolve) {
      if (!url || typeof Image === 'undefined') { resolve(null); return; }
      var img = new Image(), done = false;
      var finish = function (v) { if (done) return; done = true; clearTimeout(timer); img.onload = img.onerror = null; resolve(v); };
      var timer = setTimeout(function () { finish(null); }, timeoutMs || 4200);
      img.onload = function () { var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height; finish(w && h ? { w: w, h: h } : null); };
      img.onerror = function () { finish(null); };
      try { img.src = url; } catch (e) { finish(null); }
    });
  }
  async function probeImageDims(st, virtual) {
    var dims = null;
    if (st.url && st.kind !== 'livp') dims = await loadImgDims(st.url, 4200);
    if (dims) return dims;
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
  async function probeHeicDims(st) {
    if (typeof window === 'undefined') return null;
    try {
      var heic = await loadGlobal('heic2any', 'heic2any');
      if (!heic || !P.omniApi()) return null;
      if (st.size > 100 * 1024 * 1024) return null;
      var u = await readBuf(st, 100 * 1024 * 1024);
      if (!u) return null;
      var blob = new Blob([u], { type: 'image/heic' });
      var out = await heic({ blob: blob, toType: 'image/jpeg', quality: 0.85 });
      if (Array.isArray(out)) out = out[0];
      var url = URL.createObjectURL(out);
      var dims = await loadImgDims(url, 4000);
      try { URL.revokeObjectURL(url); } catch (e) {}
      return dims;
    } catch (e) { return null; }
  }
  async function collectImage(sections, st, virtual, emit) {
    var kind = st.kind || '', ext = String(st.ext || '').toLowerCase();
    var u = null;
    if (!virtual && st.path) u = await readBuf(st, MAX_IMG_BYTES);
    var info = u ? parseImageHeader(u, ext, kind) : { rows: [], dims: null };
    var rows = [];
    var metaLabel = { image: '图片', heic: 'HEIF 图片', livp: 'Apple Live Photo 包', tiff: 'TIFF 图片', psd: 'Photoshop 文档', raw: '相机 RAW', qoi: 'QOI 图片', hdr: 'HDR 高动态图片', tga: 'TGA 图片', netpbm: 'Netpbm 图片', icns: 'Apple 图标' }[kind] || '图片';
    pushRow(rows, '格式', metaLabel + (ext ? '（.' + ext + '）' : ''));
    if (st.mime && st.mime !== 'application/octet-stream') pushRow(rows, 'MIME', st.mime);
    if (u && info.rows) info.rows.forEach(function (r) { rows.push(r); });
    var dims = (info.dims && info.dims.w && info.dims.h) ? info.dims : null;
    if (!dims && (kind === 'livp' || st.kind === 'image' && ext === 'svg')) {
      if (ext === 'svg' && u) {
        try { dims = parseSvgText(new TextDecoder('utf-8').decode(u)).dims; } catch (e) {}
      }
    }
    if (!dims) dims = await probeImageDims(st, virtual);
    if (!dims && kind === 'heic' && !virtual) dims = await probeHeicDims(st);
    var exifBlock = null, exif = null;
    if (u) {
      try {
        var b = P.findExifBlock(u);
        if (b) exif = P.parseExif(b);
      } catch (e) {}
    }
    if ((!dims || dims.w === 0 || dims.h === 0) && exif && exif.pixelX && exif.pixelY) dims = { w: Number(exif.pixelX), h: Number(exif.pixelY) };
    if (dims && dims.w && dims.h) {
      pushRow(rows, '尺寸', dims.w + ' × ' + dims.h + ' 像素');
      pushRow(rows, '宽高比', aspectText(dims.w, dims.h));
      pushRow(rows, '总像素', trimNum(dims.w * dims.h / 1000000, 2) + ' MP（' + Number(dims.w * dims.h).toLocaleString() + ' 像素）');
      pushRow(rows, '横竖方向', dims.w === dims.h ? '正方形' : (dims.w > dims.h ? '横向' : '竖向'));
    } else {
      pushRow(rows, '尺寸', '未能读取（可先打开预览解码）');
    }
    if (st.live) {
      pushRow(rows, '实况照片', (st.live.label || '实况照片') + (st.live.format ? ' · ' + st.live.format : ''));
      if (st.live.name) {
        var pairText = st.live.name;
        if (st.live.path && P.omniApi()) {
          try { var ps = await P.omniApi().stat(st.live.path); if (ps && Number.isFinite(Number(ps.size))) pairText += '（' + fmtSize(ps.size) + '）'; } catch (e) {}
        }
        pushRow(rows, '配对视频', pairText);
      } else if (st.live.motion) pushRow(rows, '动态部分', '内嵌在图片文件中');
    }
    if (kind === 'livp') pushRow(rows, '说明', 'Apple Live Photo 打包文件（主图 + 配对视频）');
    if (kind === 'raw' && ext) pushRow(rows, '相机 RAW 容器', ext.toUpperCase() + '（参数取自 EXIF 与解码器）');
    var exRows = exif ? P.exifRows(exif) : [];
    if (!exRows.length && kind !== 'livp') pushRow(rows, 'EXIF', '未检测到拍摄信息（可能是截图、已去除，或为该格式不支持 EXIF）');
    else if (exRows.length) pushRow(rows, 'EXIF', '已读取 ' + exRows.length + ' 项拍摄信息');
    section(sections, 'image', '图像属性', 'i-image', rows);
    if (exRows.length) section(sections, 'exif', '拍摄信息 · EXIF', 'i-image', exRows);
    if (typeof emit === 'function') emit();
  }

  /* ============================= 文本统计 ============================= */
  function countCjk(s) { var m = s.match(/[\u3400-\u9fff\uf900-\ufaff]/g); return m ? m.length : 0; }
  function countWords(s) { return countCjk(s) + ((s.match(/[A-Za-z0-9_]+/g) || []).length); }
  function splitCsvLine(line, delim) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (q) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { out.push(cur); cur = ''; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  }
  function analyzeText(text, kind, ext) {
    var rows = [];
    ext = String(ext || '').toLowerCase();
    text = String(text == null ? '' : text);
    var noTail = text.replace(/\r\n|\r|\n$/, '');
    var lines = noTail ? noTail.split(/\r\n|\r|\n/) : [];
    var lineCount = lines.length;
    var emptyLines = 0, longest = 0, totalLen = 0, tabLines = 0;
    lines.forEach(function (ln) { if (!ln.trim()) emptyLines++; if (ln.length > longest) longest = ln.length; totalLen += ln.length; if (/^\t/.test(ln)) tabLines++; });
    var crlf = (text.match(/\r\n/g) || []).length;
    var rest = text.replace(/\r\n/g, '');
    var lf = (rest.match(/\n/g) || []).length;
    var cr = (rest.match(/\r/g) || []).length;
    var eol = '无换行';
    if (crlf && !lf && !cr) eol = 'Windows (CRLF)';
    else if (!crlf && lf && !cr) eol = 'Unix (LF)';
    else if (!crlf && !lf && cr) eol = 'Mac (CR)';
    else if (crlf + lf + cr > 0) eol = '混合换行（CRLF ' + crlf + ' / LF ' + lf + ' / CR ' + cr + '）';
    pushRow(rows, '行数', lineCount.toLocaleString() + ' 行' + (emptyLines ? '（空行 ' + emptyLines.toLocaleString() + '）' : ''));
    pushRow(rows, '字符数', text.length.toLocaleString() + ' 个' + (countCjk(text) ? '（汉字 ' + countCjk(text).toLocaleString() + '）' : ''));
    var words = countWords(text);
    if (words) pushRow(rows, '词数（估算）', words.toLocaleString() + ' 个');
    pushRow(rows, '换行符', eol);
    pushRow(rows, '行长度', '最长 ' + longest.toLocaleString() + ' 字符 · 平均 ' + (lineCount ? Math.round(totalLen / lineCount) : 0).toLocaleString() + ' 字符');
    if (tabLines) pushRow(rows, '缩进', tabLines.toLocaleString() + ' 行以 Tab 开头');

    if (kind === 'csv') {
      var delim = '\t';
      if (ext !== 'tsv' && ext !== 'tab') {
        var firstLine = lines[0] || '';
        if (firstLine.indexOf(',') >= 0) delim = ',';
        else if (firstLine.indexOf(';') >= 0) delim = ';';
        else if (firstLine.indexOf('\t') >= 0) delim = '\t';
      }
      var delimName = delim === '\t' ? 'Tab（制表符）' : (delim === ',' ? '逗号（CSV）' : (delim === ';' ? '分号' : '无分隔符'));
      var header = lines.length ? splitCsvLine(lines[0], delim) : [];
      var maxCols = header.length;
      for (var ci = 1; ci < Math.min(lines.length, 500); ci++) { var cols = splitCsvLine(lines[ci], delim).length; if (cols > maxCols) maxCols = cols; }
      pushRow(rows, '分隔符', delimName);
      pushRow(rows, '列数', maxCols + ' 列');
      pushRow(rows, '数据行', Math.max(0, lineCount - 1).toLocaleString() + ' 行（不含表头）');
      if (header.length) pushRow(rows, '表头', header.slice(0, 20).join(' | ') + (header.length > 20 ? ' …' : ''));
      if (lines.length > 500) pushRow(rows, '列数统计范围', '前 500 行');
    } else if (kind === 'markdown') {
      var hs = [0, 0, 0, 0, 0, 0], headCount = 0;
      lines.forEach(function (ln) { var hm = /^(#{1,6})\s+/.exec(ln); if (!hm) return; var lv = Math.min(6, hm[1].length); hs[lv - 1]++; headCount++; });
      var hDetail = [];
      for (var hi = 0; hi < 6; hi++) if (hs[hi]) hDetail.push('H' + (hi + 1) + ' ' + hs[hi]);
      pushRow(rows, '标题', headCount + ' 个' + (hDetail.length ? '（' + hDetail.join(' / ') + '）' : ''));
      var images = (text.match(/!\[[^\]]*\]\([^)]+\)/g) || []).length;
      var links = (text.match(/\[[^\]]*\]\([^)]+\)/g) || []).length - images;
      pushRow(rows, '图片', images + ' 个');
      pushRow(rows, '链接', Math.max(0, links) + ' 个');
      pushRow(rows, '代码块', Math.floor((text.match(/^```/gm) || []).length / 2) + ' 个');
      pushRow(rows, '表格', (text.match(/^\s*\|?\s*:?-{3,}:?\s*\|/gm) || []).length + ' 个');
      pushRow(rows, '列表项', (text.match(/^\s*(?:[-*+]|\d+\.)\s+/gm) || []).length + ' 个');
      pushRow(rows, '引用', (text.match(/^\s*>\s?/gm) || []).length + ' 行');
      if (words) pushRow(rows, '阅读时间（估算）', Math.max(1, Math.ceil(words / 300)) + ' 分钟（约 300 字/分钟）');
    } else if (kind === 'code') {
      var langMap = { js: 'JavaScript', mjs: 'JavaScript', cjs: 'JavaScript', jsx: 'React JSX', ts: 'TypeScript', tsx: 'React TSX', json: 'JSON', jsonc: 'JSON with Comments', json5: 'JSON5', html: 'HTML', htm: 'HTML', xhtml: 'XHTML', css: 'CSS', scss: 'SCSS', sass: 'Sass', less: 'Less', py: 'Python', c: 'C', h: 'C/C++ 头文件', cpp: 'C++', cc: 'C++', hpp: 'C++ 头文件', cs: 'C#', go: 'Go', rs: 'Rust', java: 'Java', kt: 'Kotlin', swift: 'Swift', rb: 'Ruby', php: 'PHP', lua: 'Lua', r: 'R', sql: 'SQL', sh: 'Shell', bash: 'Bash', zsh: 'Zsh', ps1: 'PowerShell', bat: 'Batch', cmd: 'Batch', yml: 'YAML', yaml: 'YAML', toml: 'TOML', ini: 'INI', xml: 'XML', vue: 'Vue SFC', svelte: 'Svelte', dart: 'Dart', scala: 'Scala', groovy: 'Groovy', swift: 'Swift' };
      if (langMap[ext]) pushRow(rows, '语言', langMap[ext]);
      var lineComment = /^(js|mjs|cjs|jsx|ts|tsx|java|kt|kts|swift|go|rs|c|cpp|cc|cxx|hpp|hh|cs|dart|scala|groovy|php|jsonc?)$/i.test(ext) ? '//' : (/^(py|rb|sh|bash|zsh|fish|yaml|yml|toml|r|pl|pm|nix)$/i.test(ext) ? '#' : (/^(sql|lua)$/i.test(ext) ? '--' : ''));
      var commentLines = 0, blankLines = 0, codeLines = 0, block = null;
      lines.forEach(function (ln) {
        var t = ln.trim();
        if (!t) { blankLines++; return; }
        if (block) { commentLines++; if (t.indexOf(block[1]) >= 0) block = null; return; }
        if (/^(html?|xhtml|xml|svg|vue|svelte)$/i.test(ext) && t.indexOf('<!--') >= 0 && t.indexOf('-->') < 0) { block = ['<!--', '-->']; commentLines++; return; }
        if (t.indexOf('/*') >= 0 && t.indexOf('*/') < 0) { block = ['/*', '*/']; commentLines++; return; }
        if (t.indexOf('/*') === 0 && t.indexOf('*/') > 0) { commentLines++; return; }
        if ((lineComment && t.indexOf(lineComment) === 0) || (ext === 'bat' || ext === 'cmd') && /^(rem\b|::)/i.test(t)) { commentLines++; return; }
        codeLines++;
      });
      pushRow(rows, '代码行', codeLines.toLocaleString() + (commentLines ? ' · 注释 ' + commentLines.toLocaleString() : '') + (blankLines ? ' · 空行 ' + blankLines.toLocaleString() : ''));
      if (/^(html?|xhtml)$/i.test(ext)) {
        var tm = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(text);
        if (tm) { var title = decodeXml(tm[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim(); if (title) pushRow(rows, '页面标题', title); }
        var lm = /<html\b[^>]*\blang\s*=\s*["']([^"']+)["']/i.exec(text); if (lm) pushRow(rows, '页面语言', lm[1]);
        var styleCount = xmlCount(text, 'style') + xmlCount(text, 'link');
        pushRow(rows, '页面元素', '脚本 ' + xmlCount(text, 'script') + ' · 样式 ' + styleCount + ' · 图片 ' + xmlCount(text, 'img') + ' · 表格 ' + xmlCount(text, 'table'));
      } else if (/^(json|jsonc|json5)$/i.test(ext)) {
        var jtext = ext === 'json' ? text : text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
        try {
          var obj = JSON.parse(jtext);
          pushRow(rows, 'JSON 校验', '格式有效');
          var topDesc = '';
          if (Array.isArray(obj)) topDesc = '数组（' + obj.length + ' 项）';
          else if (obj === null) topDesc = 'null';
          else if (typeof obj === 'object') topDesc = '对象（' + Object.keys(obj).length + ' 个键）';
          else topDesc = typeof obj;
          pushRow(rows, '顶层结构', topDesc);
          var depth = 0, stack = [{ v: obj, d: 1 }], seenCount = 0;
          while (stack.length && seenCount < 50000) {
            var cur = stack.pop(); seenCount++;
            if (cur.d > depth) depth = cur.d;
            if (cur.v && typeof cur.v === 'object') {
              if (cur.d < 32) {
                if (Array.isArray(cur.v)) { for (var ai = 0; ai < Math.min(cur.v.length, 5000); ai++) stack.push({ v: cur.v[ai], d: cur.d + 1 }); }
                else { var ks = Object.keys(cur.v); for (var ki = 0; ki < Math.min(ks.length, 5000); ki++) stack.push({ v: cur.v[ks[ki]], d: cur.d + 1 }); }
              }
            }
          }
          pushRow(rows, '嵌套深度', depth + ' 层');
        } catch (je) { pushRow(rows, 'JSON 校验', '格式无效（' + String(je.message || je).slice(0, 80) + '）'); }
      } else if (/^(xml|xsl|xslt|svg)$/i.test(ext)) {
        var rm = /<([A-Za-z_][\w:.-]*)\b/.exec(text.replace(/<\?[\s\S]*?\?>/g, '').replace(/<!--[\s\S]*?-->/g, ''));
        if (rm) pushRow(rows, '根元素', rm[1]);
        pushRow(rows, '元素数量', String((text.match(/<[A-Za-z_][\w:.-]*(?:\s[^>]*)?>/g) || []).length));
      }
    } else {
      var firstLine = lines.length ? lines[0].trim() : '';
      if (firstLine) pushRow(rows, '首行预览', firstLine.length > 90 ? firstLine.slice(0, 90) + '…' : firstLine);
    }
    return rows;
  }
  async function collectText(sections, st, virtual, emit) {
    var omni = P.omniApi();
    if (!omni || virtual) return;
    var res;
    try { res = await omni.readText(st.path, { maxBytes: MAX_TEXT_BYTES }); } catch (e) { return; }
    if (!res) return;
    var text = String(res.text || '');
    var rows = [];
    pushRow(rows, '编码', res.encoding || 'UTF-8');
    var enc = res.encoding || '';
    if (/BOM|UTF-16/i.test(enc)) pushRow(rows, '字节序标记', /LE/.test(enc) ? 'UTF-16 LE BOM' : (/BE/.test(enc) ? 'UTF-16 BE BOM' : 'UTF-8 BOM'));
    try {
      var head = await readBuf(st, 4);
      if (head && head.length >= 3 && head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf && !/BOM/.test(enc)) pushRow(rows, '字节序标记', 'UTF-8 BOM');
    } catch (e) {}
    if (res.size != null) pushRow(rows, '实际大小', fmtSize(res.size) + '（' + Number(res.size).toLocaleString() + ' 字节）');
    if (res.truncated) pushRow(rows, '统计范围', '文件较大，仅统计前 2 MB 内容');
    var stats = analyzeText(text, st.kind, st.ext);
    stats.forEach(function (r) { rows.push(r); });
    section(sections, 'text', '文本属性', 'i-text', rows);
    if (typeof emit === 'function') emit();
  }

  /* ============================= 音视频属性 ============================= */
  function probeMediaMeta(st) {
    return new Promise(function (resolve) {
      if (typeof document === 'undefined' || !st.url) { resolve(null); return; }
      var isVideo = st.kind === 'video';
      var el = document.createElement(isVideo ? 'video' : 'audio');
      var done = false;
      var finish = function (v) { if (done) return; done = true; clearTimeout(timer); el.onloadedmetadata = el.onerror = null; try { el.removeAttribute('src'); el.load(); } catch (e) {} resolve(v); };
      var timer = setTimeout(function () { finish(null); }, 4500);
      el.preload = 'metadata';
      el.onloadedmetadata = function () {
        finish({ duration: el.duration, w: el.videoWidth || 0, h: el.videoHeight || 0 });
      };
      el.onerror = function () { finish(null); };
      try { el.src = st.url; } catch (e) { finish(null); }
    });
  }
  function decodeId3Text(bytes, enc) {
    bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    var body = bytes;
    var e = 'utf-8';
    if (enc === 0) e = 'windows-1252';
    else if (enc === 1) {
      if (body[0] === 0xff && body[1] === 0xfe) { body = body.subarray(2); e = 'utf-16le'; }
      else if (body[0] === 0xfe && body[1] === 0xff) { body = body.subarray(2); e = 'utf-16be'; }
      else e = 'utf-16le';
    } else if (enc === 2) e = 'utf-16be';
    try {
      if (typeof TextDecoder !== 'undefined') return new TextDecoder(e).decode(body).replace(/\0+$/g, '').trim();
    } catch (err) {}
    var s = '';
    for (var i = 0; i < body.length; i++) if (body[i]) s += String.fromCharCode(body[i]);
    return s.trim();
  }
  function cleanId3Text(s) { return String(s || '').replace(/\0[\s\S]*$/g, '').replace(/\u0000/g, '').trim(); }
  function parseId3(u) {
    var rows = [], out = { rows: rows, end: 0 };
    if (u.length < 10 || ascii(u, 0, 3) !== 'ID3') return out;
    var ver = u[3], flags = u[5];
    var size = ((u[6] & 0x7f) << 21) | ((u[7] & 0x7f) << 14) | ((u[8] & 0x7f) << 7) | (u[9] & 0x7f);
    out.end = Math.min(u.length, 10 + size);
    pushRow(rows, 'ID3 版本', 'ID3v2.' + ver);
    var p = 10 + ((flags & 0x40) ? 4 : 0);
    var limit = Math.min(out.end, u.length);
    var map = { TIT2: '标题', TPE1: '艺术家', TPE2: '专辑艺术家', TALB: '专辑', TYER: '年份', TDRC: '年份', TRCK: '曲目', TPOS: '碟号', TCON: '曲风', TCOM: '作曲', TCOP: '版权', TPUB: '发行商', TSSE: '编码软件', COMM: '备注' };
    var frames = 0;
    while (p + 10 <= limit && frames < 64) {
      var id, fs;
      if (ver === 2) { id = ascii(u, p, 3); fs = (u[p + 3] << 16) | (u[p + 4] << 8) | u[p + 5]; p += 6; }
      else { id = ascii(u, p, 4); fs = ver === 4 ? (((u[p + 4] & 0x7f) << 21) | ((u[p + 5] & 0x7f) << 14) | ((u[p + 6] & 0x7f) << 7) | (u[p + 7] & 0x7f)) : u32be(u, p + 4); p += 10; }
      if (!id || id.charCodeAt(0) === 0 || fs <= 0 || p + fs > limit) break;
      frames++;
      if (map[id]) {
        var data = u.subarray(p, p + fs);
        if (id === 'COMM') {
          var enc = data[0], descEnd = 1;
          var step = (enc === 1 || enc === 2) ? 2 : 1;
          while (descEnd + 1 < data.length && !(data[descEnd] === 0 && (step === 1 || data[descEnd + 1] === 0))) descEnd += step;
          var txt = decodeId3Text(data.subarray(descEnd + step + step), enc);
          if (!txt) txt = decodeId3Text(data.subarray(step), enc);
          cleanId3Text(txt) && pushRow(rows, map[id], cleanId3Text(txt));
        } else if (id === 'TPE1' || id === 'TIT2' || id === 'TALB' || id === 'TPE2' || id === 'TCOM') {
          var val = cleanId3Text(decodeId3Text(data.subarray(1), data[0]));
          if (val && !rows.some(function (r) { return r.label === map[id]; })) pushRow(rows, map[id], val);
        } else {
          var v2 = cleanId3Text(decodeId3Text(data.subarray(1), data[0]));
          if (v2) pushRow(rows, map[id], v2);
        }
      }
      p += fs;
    }
    return out;
  }
  function parseMpegAudio(u, start) {
    var p = start || 0, end = Math.min(u.length, p + 65536);
    var br1l3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
    var br2l3 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    var sr1 = [44100, 48000, 32000], sr2 = [22050, 24000, 16000], sr25 = [11025, 12000, 8000];
    for (; p + 4 <= end; p++) {
      if (u[p] !== 0xff || (u[p + 1] & 0xe0) !== 0xe0) continue;
      var b1 = u[p + 1], b2 = u[p + 2], b3 = u[p + 3];
      var verBits = (b1 >> 3) & 3, layerBits = (b1 >> 1) & 3, brIdx = (b2 >> 4) & 15, srIdx = (b2 >> 2) & 3;
      if (verBits === 1 || layerBits === 0 || layerBits === 4 || brIdx === 0 || brIdx === 15 || srIdx === 3) continue;
      var ver = verBits === 3 ? 1 : (verBits === 2 ? 2 : 25);
      var layer = 4 - layerBits; // 1,2,3
      var br = layer === 3 ? (ver === 1 ? br1l3[brIdx] : br2l3[brIdx]) : 0;
      var sr = srIdx === 3 ? 0 : (ver === 1 ? sr1[srIdx] : (ver === 2 ? sr2[srIdx] : sr25[srIdx]));
      if (!sr) continue;
      var mode = (b3 >> 6) & 3;
      return { version: ver === 1 ? 'MPEG-1' : (ver === 2 ? 'MPEG-2' : 'MPEG-2.5'), layer: layer === 3 ? 'Layer III' : ('Layer ' + ['', 'I', 'II', 'III'][layer]), bitrate: br, sampleRate: sr, channels: mode === 3 ? '单声道' : (mode === 1 ? '联合立体声' : '立体声') };
    }
    return null;
  }
  function parseWav(u) {
    var rows = [];
    if (ascii(u, 0, 4) !== 'RIFF' || ascii(u, 8, 4) !== 'WAVE') return rows;
    var p = 12, n = u.length, fmt = null, dataSize = 0, info = {};
    while (p + 8 <= n) {
      var id = ascii(u, p, 4), sz = u32le(u, p + 4), d = p + 8;
      if (id === 'fmt ' && sz >= 16 && d + 16 <= n) {
        fmt = { tag: u16le(u, d), ch: u16le(u, d + 2), sr: u32le(u, d + 4), byteRate: u32le(u, d + 8), bits: u16le(u, d + 14) };
      } else if (id === 'data') dataSize = sz;
      else if (id === 'LIST' && ascii(u, d, 4) === 'INFO') {
        var q = d + 4;
        while (q + 8 <= Math.min(d + sz, n)) {
          var iid = ascii(u, q, 4), isz = u32le(u, q + 4);
          if (iid === 'INAM') info.title = decodeXml(ascii(u, q + 8, Math.min(isz, 200)).replace(/\0+$/g, ''));
          else if (iid === 'IART') info.artist = decodeXml(ascii(u, q + 8, Math.min(isz, 200)).replace(/\0+$/g, ''));
          else if (iid === 'IPRD') info.album = decodeXml(ascii(u, q + 8, Math.min(isz, 200)).replace(/\0+$/g, ''));
          else if (iid === 'ICRD') info.date = decodeXml(ascii(u, q + 8, Math.min(isz, 200)).replace(/\0+$/g, ''));
          else if (iid === 'ISFT') info.software = decodeXml(ascii(u, q + 8, Math.min(isz, 200)).replace(/\0+$/g, ''));
          q += 8 + isz + (isz & 1);
        }
      }
      p = d + sz + (sz & 1);
    }
    if (fmt) {
      var tagMap = { 1: 'PCM 整数线性', 3: 'IEEE 浮点', 6: 'A-law', 7: 'μ-law', 0x11: 'IMA ADPCM', 0x55: 'MPEG Layer 3', 0xfffe: 'WAVE_FORMAT_EXTENSIBLE' };
      pushRow(rows, '音频编码', tagMap[fmt.tag] || ('格式标签 0x' + fmt.tag.toString(16)));
      pushRow(rows, '采样率', fmt.sr.toLocaleString() + ' Hz');
      pushRow(rows, '声道数', fmt.ch + (fmt.ch === 1 ? '（单声道）' : fmt.ch === 2 ? '（立体声）' : ''));
      pushRow(rows, '采样位深', fmt.bits + ' bit');
      pushRow(rows, '码率', Math.round(fmt.byteRate * 8 / 1000) + ' kbps（' + fmt.byteRate.toLocaleString() + ' 字节/秒）');
      if (dataSize) pushRow(rows, '音频数据', fmtSize(dataSize));
    }
    if (info.title) pushRow(rows, '标题', info.title);
    if (info.artist) pushRow(rows, '艺术家', info.artist);
    if (info.album) pushRow(rows, '专辑', info.album);
    if (info.date) pushRow(rows, '年份', info.date);
    if (info.software) pushRow(rows, '编码软件', info.software);
    return rows;
  }
  function parseFlac(u) {
    var rows = [];
    if (u.length < 42 || ascii(u, 0, 4) !== 'fLaC') return rows;
    var p = 4, hasStream = false, tags = {};
    while (p + 4 <= u.length) {
      var h = u[p], isLast = !!(h & 0x80), type = h & 0x7f, len = (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3];
      p += 4;
      if (p + len > u.length) break;
      if (type === 0 && len >= 34) {
        hasStream = true;
        var sr = ((u[p + 10] << 12) | (u[p + 11] << 4) | (u[p + 12] >> 4));
        var ch = ((u[p + 12] >> 1) & 7) + 1;
        var bps = (((u[p + 12] & 1) << 4) | (u[p + 13] >> 4)) + 1;
        var total = ((u[p + 13] & 15) * 4294967296) + u32be(u, p + 14);
        pushRow(rows, '音频编码', 'FLAC 无损压缩');
        pushRow(rows, '采样率', sr.toLocaleString() + ' Hz');
        pushRow(rows, '声道数', ch + (ch === 1 ? '（单声道）' : ch === 2 ? '（立体声）' : ''));
        pushRow(rows, '采样位深', bps + ' bit');
        if (total > 0 && sr > 0) pushRow(rows, '总采样数', total.toLocaleString() + '（' + fmtDuration(total / sr) + '）');
      } else if (type === 4 && len > 8) {
        var q = p, vl = u32le(u, q); q += 4 + vl;
        if (q + 4 <= p + len) {
          var cnt = u32le(u, q); q += 4;
          for (var i = 0; i < cnt && q + 4 <= p + len; i++) {
            var cl = u32le(u, q); q += 4;
            var s = '';
            try { s = new TextDecoder('utf-8').decode(u.subarray(q, q + Math.min(cl, 4000))); } catch (e) { s = ascii(u, q, Math.min(cl, 400)); }
            q += cl;
            var eq = s.indexOf('=');
            if (eq > 0) { var k = s.slice(0, eq).toUpperCase(), val = decodeXml(s.slice(eq + 1)).trim(); if (val) tags[k] = val; }
          }
        }
      }
      p += len;
      if (isLast) break;
    }
    if (!hasStream) return rows;
    var m = { TITLE: '标题', ARTIST: '艺术家', ALBUM: '专辑', ALBUMARTIST: '专辑艺术家', DATE: '年份', TRACKNUMBER: '曲目', GENRE: '曲风', COMPOSER: '作曲', COMMENT: '备注', ENCODER: '编码软件' };
    Object.keys(m).forEach(function (k) { if (tags[k] && !rows.some(function (r) { return r.label === m[k]; })) pushRow(rows, m[k], tags[k]); });
    return rows;
  }
  function mp4KeyInfo(parts) {
    var info = { duration: 0, width: 0, height: 0 };
    function scan(u, wantDuration) {
      if (!u) return;
      var limit = u.length - 8;
      for (var p = 0; p <= limit; p++) {
        if (!(u[p] === 0x6d && u[p + 1] === 0x76 && u[p + 2] === 0x68 && u[p + 3] === 0x64) && !(u[p] === 0x74 && u[p + 1] === 0x6b && u[p + 2] === 0x68 && u[p + 3] === 0x64)) continue;
        if (u[p] === 0x6d && wantDuration && !info.duration) {
          var v = u[p + 4];
          var scale, dur;
          if (v === 1) {
            if (p + 36 > u.length) continue;
            scale = u32be(u, p + 24);
            var hi = u32be(u, p + 28), lo = u32be(u, p + 32);
            dur = hi * 4294967296 + lo;
          } else {
            scale = u32be(u, p + 16);
            dur = u32be(u, p + 20);
          }
          if (scale > 0 && dur > 0 && dur < 1e12) info.duration = dur / scale;
        } else if (u[p] === 0x74 && (u[p + 4] === 0 || u[p + 4] === 1)) {
          var vv = u[p + 4], base = vv === 1 ? 92 : 80;
          if (p + base + 8 <= u.length) {
            var w = u32be(u, p + base) / 65536, h = u32be(u, p + base + 4) / 65536;
            if (w > 1 && h > 1 && w < 100000 && h < 100000) { if (w * h > info.width * info.height) { info.width = w; info.height = h; } }
          }
        }
      }
    }
    scan(parts[0], true); scan(parts[1], true);
    return info;
  }
  function scanCodecs(chunks) {
    var vids = [], auds = [], all = chunks.filter(Boolean);
    var vmap = [['avc1', 'H.264 / AVC'], ['avc3', 'H.264 / AVC'], ['hvc1', 'H.265 / HEVC'], ['hev1', 'H.265 / HEVC'], ['vp09', 'VP9'], ['V_VP9', 'VP9'], ['av01', 'AV1'], ['V_AV1', 'AV1'], ['mp4v', 'MPEG-4 Visual'], ['V_VP8', 'VP8'], ['apch', 'Apple ProRes 422 HQ'], ['apcn', 'Apple ProRes 422'], ['apcs', 'Apple ProRes 422 LT'], ['apco', 'Apple ProRes 422 Proxy'], ['dvh1', 'Dolby Vision'], ['dav1', 'Dolby Vision'], ['mjp2', 'Motion JPEG 2000']];
    var amap = [['mp4a', 'AAC'], ['Opus', 'Opus'], ['A_OPUS', 'Opus'], ['ac-3', 'Dolby Digital (AC-3)'], ['ec-3', 'Dolby Digital Plus (E-AC-3)'], ['alac', 'Apple Lossless (ALAC)'], ['fLaC', 'FLAC'], ['A_VORBIS', 'Vorbis'], ['vorbis', 'Vorbis'], ['samr', 'AMR-NB'], ['sawb', 'AMR-WB'], ['twos', 'PCM'], ['sowt', 'PCM']];
    function has(c) {
      for (var i = 0; i < all.length; i++) {
        var u = all[i]; if (!u) continue;
        for (var p = 0; p + 4 <= u.length; p++) {
          if (u[p] === c.charCodeAt(0) && u[p + 1] === c.charCodeAt(1) && u[p + 2] === c.charCodeAt(2) && u[p + 3] === c.charCodeAt(3)) return true;
        }
      }
      return false;
    }
    vmap.forEach(function (x) { if (vids.length < 2 && has(x[0])) vids.push(x[1]); });
    amap.forEach(function (x) { if (auds.length < 3 && has(x[0]) && auds.indexOf(x[1]) < 0) auds.push(x[1]); });
    return { video: vids, audio: auds };
  }
  function parseMediaHeader(u, tail, ext, kind) {
    var rows = [];
    ext = String(ext || '').toLowerCase();
    var id3 = null;
    if (u && ascii(u, 0, 3) === 'ID3') {
      id3 = parseId3(u);
      id3.rows.forEach(function (r) { rows.push(r); });
      var mp = parseMpegAudio(u, id3.end || 0) || parseMpegAudio(u, 0);
      if (mp) {
        pushRow(rows, '音频编码', mp.version + ' ' + mp.layer);
        if (mp.bitrate) pushRow(rows, '比特率', mp.bitrate + ' kbps');
        pushRow(rows, '采样率', mp.sampleRate.toLocaleString() + ' Hz');
        pushRow(rows, '声道', mp.channels);
      }
      return rows;
    }
    if (u && ascii(u, 0, 4) === 'fLaC') { return parseFlac(u); }
    if (u && ascii(u, 0, 4) === 'RIFF' && ascii(u, 8, 4) === 'WAVE') { return parseWav(u); }
    if (u && ascii(u, 0, 4) === 'OggS') {
      var txt = ascii(u, 0, Math.min(u.length, 4096));
      pushRow(rows, '封装格式', 'Ogg');
      if (txt.indexOf('OpusHead') >= 0) {
        var oh = txt.indexOf('OpusHead');
        var ch = oh + 9 < u.length ? u[oh + 9] : 0;
        pushRow(rows, '音频编码', 'Opus');
        if (ch) pushRow(rows, '声道', ch + ' 声道');
        pushRow(rows, '采样率', '48,000 Hz（Opus 输出）');
      } else if (txt.indexOf('vorbis') >= 0) pushRow(rows, '音频编码', 'Vorbis');
      else pushRow(rows, '音频编码', 'Ogg 封装音频');
      return rows;
    }
    var parts = [u, tail].filter(Boolean);
    var brand = u && u.length >= 12 && ascii(u, 4, 4) === 'ftyp' ? ascii(u, 8, 4) : '';
    if (brand) {
      var bmap = { isom: 'MP4（ISO BMFF）', iso2: 'MP4（ISO BMFF）', mp41: 'MP4', mp42: 'MP4', avc1: 'MP4（AVC）', M4A: 'M4A 音频', M4B: 'M4B 有声书', M4V: 'M4V 视频', qt: 'QuickTime（MOV）', '3gp4': '3GP', '3gp5': '3GP', '3g2a': '3G2', F4V: 'F4V', dash: 'MP4（DASH）', MSMP: 'MP4（Smooth Streaming）' };
      pushRow(rows, '封装格式', bmap[brand] || ('ISO BMFF（' + brand + '）'));
      pushRow(rows, '主品牌', brand);
      var compat = [];
      var bsz = Math.min(u32be(u, 0), u.length);
      for (var i = 16; i + 4 <= bsz; i += 4) { var cb = ascii(u, i, 4); if (cb && compat.indexOf(cb) < 0 && compat.length < 6) compat.push(cb); }
      if (compat.length) pushRow(rows, '兼容品牌', compat.join(', '));
      try {
        var ki = mp4KeyInfo(parts);
        if (ki.duration > 0) pushRow(rows, '时长', fmtDuration(ki.duration));
        if (kind === 'video' && ki.width > 1 && ki.height > 1) pushRow(rows, '画面尺寸', Math.round(ki.width) + ' × ' + Math.round(ki.height) + ' 像素');
      } catch (e) {}
    } else if (u && ascii(u, 0, 4) === 'RIFF' && ascii(u, 8, 4) === 'AVI ') {
      pushRow(rows, '封装格式', 'AVI（RIFF）');
    } else if (u && ascii(u, 0, 4) === 'RIFF' && ascii(u, 8, 4) === 'WAVE') {
      return parseWav(u);
    } else if (u && u.length >= 4 && u[0] === 0x1a && u[1] === 0x45 && u[2] === 0xdf && u[3] === 0xa3) {
      var doc = ascii(u, 0, Math.min(u.length, 4096));
      pushRow(rows, '封装格式', doc.indexOf('webm') >= 0 ? 'WebM（Matroska）' : 'Matroska（MKV）');
    } else if (u && u.length > 1 && u[0] === 0xff && (u[1] & 0xe0) === 0xe0) {
      var mp2 = parseMpegAudio(u, 0);
      if (mp2) {
        pushRow(rows, '音频编码', mp2.version + ' ' + mp2.layer);
        if (mp2.bitrate) pushRow(rows, '比特率', mp2.bitrate + ' kbps');
        pushRow(rows, '采样率', mp2.sampleRate.toLocaleString() + ' Hz');
        pushRow(rows, '声道', mp2.channels);
      }
      return rows;
    } else if (ext === 'wma' || ext === 'asf') {
      pushRow(rows, '封装格式', 'ASF（Windows Media）');
    } else if (ext === 'flv') pushRow(rows, '封装格式', 'FLV');
    else if (ext === 'rm' || ext === 'rmvb') pushRow(rows, '封装格式', 'RealMedia');
    else if (ext === 'mpg' || ext === 'mpeg' || ext === 'mpe' || ext === 'm2v') pushRow(rows, '封装格式', 'MPEG 节目流 / 基本流');
    if (brand || (u && ascii(u, 0, 4) === 'RIFF')) {
      var codecs = scanCodecs(parts);
      if (codecs.video.length) pushRow(rows, '视频编码', codecs.video.join(' / '));
      if (codecs.audio.length) pushRow(rows, '音频编码', codecs.audio.join(' / '));
    }
    return rows;
  }
  async function collectMedia(sections, st, virtual, emit) {
    var rows = [];
    var meta = await probeMediaMeta(st);
    if (meta) {
      if (Number.isFinite(meta.duration) && meta.duration > 0) {
        pushRow(rows, '时长', fmtDuration(meta.duration) + '（' + trimNum(meta.duration, 2) + ' 秒）');
        if (Number.isFinite(Number(st.size)) && st.size > 0) {
          var kbps = Math.round(Number(st.size) * 8 / meta.duration / 1000);
          pushRow(rows, '平均码率', (kbps >= 1000 ? trimNum(kbps / 1000, 2) + ' Mbps' : kbps + ' kbps') + '（按文件大小 / 时长估算）');
        }
      }
      if (st.kind === 'video' && meta.w && meta.h) {
        pushRow(rows, '画面尺寸', meta.w + ' × ' + meta.h + ' 像素');
        pushRow(rows, '宽高比', aspectText(meta.w, meta.h));
        pushRow(rows, '分辨率等级', meta.w * meta.h >= 7680 * 4320 ? '8K' : meta.w * meta.h >= 3840 * 2160 ? '4K UHD' : meta.w * meta.h >= 1920 * 1080 ? '1080p Full HD' : meta.w * meta.h >= 1280 * 720 ? '720p HD' : meta.w * meta.h >= 640 * 360 ? '标清 / 低清' : '小尺寸');
      }
    }
    if (!virtual && st.path) {
      var head = await readBuf(st, 4 * 1024 * 1024);
      var tail = null;
      if (st.size && st.size > 4 * 1024 * 1024 && /^(mp4|m4v|mov|m4a|m4b|3gp|3g2)$/i.test(String(st.ext || ''))) {
        tail = await readBuf(st, 2 * 1024 * 1024, Math.max(0, st.size - 2 * 1024 * 1024), st.size);
      }
      try {
        var hrows = parseMediaHeader(head, tail, st.ext, st.kind);
        hrows.forEach(function (r) { if (!rows.some(function (x) { return x.label === r.label; })) rows.push(r); });
      } catch (e) {}
    }
    if (!meta) {
      if (!rows.some(function (r) { return r.label === '时长'; })) pushRow(rows, '媒体信息', '当前系统解码器无法读取时长与画面尺寸');
      if (!rows.length) pushRow(rows, '媒体信息', '当前系统解码器无法读取该文件的媒体信息');
    }
    if (!rows.length) pushRow(rows, '媒体信息', '未读取到媒体元数据');
    section(sections, 'media', '媒体属性', st.kind === 'video' ? 'i-video' : 'i-music', rows);
    if (typeof emit === 'function') emit();
  }

  /* ============================= PDF 文档属性 ============================= */
  async function pdfMetaFromRaw(u) {
    var rows = [];
    if (!u) return rows;
    var head = ascii(u, 0, Math.min(u.length, 4096));
    var m = /%PDF-(\d\.\d)/.exec(head);
    if (m) pushRow(rows, 'PDF 版本', 'PDF ' + m[1]);
    var whole = ascii(u, 0, Math.min(u.length, 256 * 1024));
    var keys = [['Title', '标题'], ['Author', '作者'], ['Subject', '主题'], ['Keywords', '关键词'], ['Creator', '创建工具'], ['Producer', '生成软件']];
    keys.forEach(function (kv) {
      if (rows.some(function (r) { return r.label === kv[1]; })) return;
      var re = new RegExp('/' + kv[0] + '\\s*\\(([^)]{0,300})\\)');
      var mm = re.exec(whole);
      if (mm) pushRow(rows, kv[1], decodeXml(mm[1].replace(/\\([()\\])/g, '$1')).trim());
    });
    var cd = /\/CreationDate\s*\(D:[^)]+\)/.exec(whole), md = /\/ModDate\s*\(D:[^)]+\)/.exec(whole);
    if (cd && !rows.some(function (r) { return r.label === '创建时间'; })) {
      var cm = /D:([0-9+\-']+)/.exec(cd[0]); if (cm) pushRow(rows, '创建时间', fmtPdfDate('D:' + cm[1]));
    }
    if (md && !rows.some(function (r) { return r.label === '修改时间'; })) {
      var dm = /D:([0-9+\-']+)/.exec(md[0]); if (dm) pushRow(rows, '修改时间', fmtPdfDate('D:' + dm[1]));
    }
    return rows;
  }
  async function collectPdf(sections, st, virtual, emit) {
    var rows = [];
    var rawHead = null, rawInfo = [];
    if (!virtual && st.path) {
      rawHead = await readBuf(st, 128 * 1024);
      try { rawInfo = await pdfMetaFromRaw(rawHead); } catch (e) {}
    }
    var versionRow = null;
    if (rawHead) { var vm = /%PDF-(\d\.\d)/.exec(ascii(rawHead, 0, 32)); if (vm) versionRow = 'PDF ' + vm[1]; }
    var already = false;
    if (!virtual && st.path && P.omniApi() && (!Number.isFinite(Number(st.size)) || Number(st.size) <= 96 * 1024 * 1024)) {
      var pdfjsLib = await loadGlobal('pdfjs', 'pdfjsLib');
      if (pdfjsLib) {
        var buf = await readBuf(st, 96 * 1024 * 1024);
        if (buf) {
          var doc = null;
          try {
            var task = pdfjsLib.getDocument({ data: buf, isEvalSupported: false, disableFontFace: true, useSystemFonts: false });
            doc = await timeout(task.promise, 7000, 'pdf');
            if (doc && doc.__timeout) { doc = null; pushRow(rows, '解析提示', 'PDF 页面结构较大，页面与元数据解析超时，仅显示文件头信息'); }
          } catch (e) {
            var msg = String((e && e.name) || '') + ' ' + String((e && e.message) || e);
            if (/password/i.test(msg)) pushRow(rows, '加密', 'PDF 受密码保护，无法读取页面与文档元数据');
          }
          if (doc && !doc.__timeout) {
            if (versionRow) pushRow(rows, 'PDF 版本', versionRow);
            if (doc.numPages) pushRow(rows, '页数', doc.numPages.toLocaleString() + ' 页');
            try {
              var md = await doc.getMetadata();
              var info = (md && md.info) || {};
              var t = info.Title || ''; if (!t && md && md.metadata) { try { var v = md.metadata.get('dc:title'); t = v ? String(v) : ''; } catch (e) {} }
              if (t) pushRow(rows, '标题', String(t).trim());
              if (info.Author) pushRow(rows, '作者', String(info.Author).trim());
              if (info.Subject) pushRow(rows, '主题', String(info.Subject).trim());
              if (info.Keywords) pushRow(rows, '关键词', String(info.Keywords).trim());
              if (info.Creator) pushRow(rows, '创建工具', String(info.Creator).trim());
              if (info.Producer) pushRow(rows, '生成软件', String(info.Producer).trim());
              if (info.CreationDate) pushRow(rows, '创建时间', fmtPdfDate(info.CreationDate));
              if (info.ModDate) pushRow(rows, '修改时间', fmtPdfDate(info.ModDate));
              if (md && md.encrypted) pushRow(rows, '加密', '文档已加密' + (info && info.Permissions ? '（权限受限）' : ''));
            } catch (e) {}
            try {
              var page = await doc.getPage(1);
              var vp = page.getViewport({ scale: 1 });
              var wpt = vp.width, hpt = vp.height;
              var wmm = wpt * 25.4 / 72, hmm = hpt * 25.4 / 72;
              var label = '';
              if (Math.abs(wpt - 595.28) < 8 && Math.abs(hpt - 841.89) < 8) label = ' · A4 纵向';
              else if (Math.abs(hpt - 595.28) < 8 && Math.abs(wpt - 841.89) < 8) label = ' · A4 横向';
              else if (Math.abs(wpt - 612) < 6 && Math.abs(hpt - 792) < 6) label = ' · Letter 纵向';
              else if (Math.abs(hpt - 612) < 6 && Math.abs(wpt - 792) < 6) label = ' · Letter 横向';
              pushRow(rows, '页面尺寸', trimNum(wmm, 1) + ' × ' + trimNum(hmm, 1) + ' mm（' + trimNum(wpt, 1) + ' × ' + trimNum(hpt, 1) + ' pt）' + label + ' · ' + aspectText(Math.round(wpt), Math.round(hpt)));
            } catch (e) {}
            already = true;
            try { if (doc.destroy) doc.destroy(); } catch (e) {}
          }
        }
      }
    }
    if (!already) {
      if (versionRow) pushRow(rows, 'PDF 版本', versionRow);
      rawInfo.forEach(function (r) { if (!rows.some(function (x) { return x.label === r.label; })) rows.push(r); });
      if (!versionRow) pushRow(rows, 'PDF 版本', '未检测到 PDF 文件头');
    }
    section(sections, 'doc', '文档属性', 'i-doc', rows);
    if (typeof emit === 'function') emit();
  }

  /* ============================= Office / ODF / EPUB ============================= */
  async function getJSZip() { return await loadGlobal('jszip', 'JSZip'); }
  async function readZipText(zip, name, maxBytes) {
    try {
      var f = zip.file(name);
      if (!f) return '';
      if (maxBytes && f._data && f._data.uncompressedSize && f._data.uncompressedSize > maxBytes) return '';
      return await f.async('string');
    } catch (e) { return ''; }
  }
  async function openZip(st) {
    if (!P.omniApi() || !st.path || (Number.isFinite(Number(st.size)) && st.size > MAX_ZIP_BYTES)) return null;
    var JSZip = await getJSZip();
    if (!JSZip) return null;
    var u = await readBuf(st, MAX_ZIP_BYTES);
    if (!u) return null;
    try { return await JSZip.loadAsync(toAB(u)); } catch (e) { return null; }
  }
  function parseCoreXml(xml) {
    var props = [
      ['标题', xmlVal(xml, 'title')], ['主题', xmlVal(xml, 'subject')], ['作者', xmlVal(xml, 'creator')],
      ['最后修改者', xmlVal(xml, 'lastModifiedBy')], ['修订次数', xmlVal(xml, 'revision')],
      ['关键词', xmlVal(xml, 'keywords')], ['说明', xmlVal(xml, 'description')], ['类别', xmlVal(xml, 'category')],
      ['语言', xmlVal(xml, 'language')], ['内容状态', xmlVal(xml, 'contentStatus')],
      ['创建时间', fmtIsoDate(xmlVal(xml, 'created'))], ['修改时间', fmtIsoDate(xmlVal(xml, 'modified'))],
      ['最后打印时间', fmtIsoDate(xmlVal(xml, 'lastPrinted'))]
    ];
    var rows = [];
    props.forEach(function (p) { pushRow(rows, p[0], p[1]); });
    return rows;
  }
  function parseAppXml(xml) {
    var rows = [];
    var map = [['Application', '生成程序'], ['Company', '公司'], ['Manager', '文档管理员'], ['Template', '模板'], ['Pages', '页数'], ['Words', '字数'], ['Characters', '字符数'], ['CharactersWithSpaces', '字符数（含空格）'], ['Paragraphs', '段落数'], ['Lines', '行数'], ['Slides', '幻灯片数'], ['Notes', '备注数'], ['HiddenSlides', '隐藏幻灯片'], ['TotalTime', '编辑总时长（分钟）'], ['DocSecurity', '文档安全等级'], ['AppVersion', '程序版本']];
    map.forEach(function (kv) {
      var v = xmlVal(xml, kv[0]);
      if (!v) return;
      if (kv[0] === 'TotalTime' && Number(v) > 0) {
        var mins = Number(v), h = Math.floor(mins / 60), m = mins % 60;
        pushRow(rows, '编辑总时长', (h ? h + ' 小时 ' : '') + m + ' 分钟');
      } else pushRow(rows, kv[1], v);
    });
    return rows;
  }
  async function collectOffice(sections, st, virtual, emit) {
    if (virtual) return;
    if (Number.isFinite(Number(st.size)) && st.size > MAX_ZIP_BYTES) {
      section(sections, 'doc', '文档属性', 'i-doc', [{ label: '提示', value: '文件超过 150 MB，属性页未展开内部结构' }]);
      return;
    }
    var zip = await openZip(st);
    if (!zip) return;
    var names = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; });
    var core = await readZipText(zip, 'docProps/core.xml', 4 * 1024 * 1024);
    var app = await readZipText(zip, 'docProps/app.xml', 4 * 1024 * 1024);
    var metaRows = parseCoreXml(core);
    parseAppXml(app).forEach(function (r) { metaRows.push(r); });
    if (st.kind === 'docx') {
      var docXml = await readZipText(zip, 'word/document.xml', 80 * 1024 * 1024);
      var srows = [];
      if (docXml) {
        pushRow(srows, '段落', (docXml.match(/<w:p[ >]/g) || []).length.toLocaleString() + ' 段');
        var hcount = (docXml.match(/<w:pStyle[^>]*w:val="(?:Heading|heading|Title|Subtitle|标题)[^"]*"/g) || []).length;
        pushRow(srows, '标题段落', hcount.toLocaleString() + ' 个');
        pushRow(srows, '表格', (docXml.match(/<w:tbl[ >]/g) || []).length.toLocaleString() + ' 个');
        pushRow(srows, '内嵌图片/图形', ((docXml.match(/<w:drawing[ >]/g) || []).length + (docXml.match(/<w:pict[ >]/g) || []).length).toLocaleString() + ' 个');
        pushRow(srows, '节', (docXml.match(/<w:sectPr[ >]/g) || []).length + ' 节');
        pushRow(srows, '超链接', (docXml.match(/<w:hyperlink[ >]/g) || []).length + ' 个');
        var media = names.filter(function (n) { return /^word\/media\//.test(n); }).length;
        if (media) pushRow(srows, '媒体文件', media + ' 个');
        var headers = names.filter(function (n) { return /^word\/header\d+\.xml$/.test(n); }).length;
        var footers = names.filter(function (n) { return /^word\/footer\d+\.xml$/.test(n); }).length;
        if (headers || footers) pushRow(srows, '页眉 / 页脚', '页眉 ' + headers + ' · 页脚 ' + footers);
        var comments = await readZipText(zip, 'word/comments.xml', 8 * 1024 * 1024);
        if (comments) pushRow(srows, '批注', ((comments.match(/<w:comment[ >]/g) || []).length) + ' 条');
        if (zip.file('word/footnotes.xml')) pushRow(srows, '脚注', ((await readZipText(zip, 'word/footnotes.xml', 4 * 1024 * 1024)).match(/<w:footnote[ >]/g) || []).length + ' 条');
        if (zip.file('word/endnotes.xml')) pushRow(srows, '尾注', ((await readZipText(zip, 'word/endnotes.xml', 4 * 1024 * 1024)).match(/<w:endnote[ >]/g) || []).length + ' 条');
        var ins = (docXml.match(/<w:ins[ >]/g) || []).length, del = (docXml.match(/<w:del[ >]/g) || []).length;
        if (ins || del) pushRow(srows, '修订记录', '插入 ' + ins + ' · 删除 ' + del);
        if (zip.file('word/vbaProject.bin')) pushRow(srows, '宏', '包含 VBA 宏');
      }
      if (metaRows.length) section(sections, 'doc', '文档属性', 'i-doc', metaRows);
      if (srows.length) section(sections, 'structure', '文档结构', 'i-doc', srows);
    } else if (st.kind === 'pptx') {
      var srows2 = [];
      var slides = names.filter(function (n) { return /^ppt\/slides\/slide\d+\.xml$/.test(n); }).sort();
      var notes = names.filter(function (n) { return /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(n); });
      var media2 = names.filter(function (n) { return /^ppt\/media\//.test(n); });
      var charts = names.filter(function (n) { return /^ppt\/charts\/chart\d+\.xml$/.test(n); });
      pushRow(srows2, '幻灯片', slides.length + ' 页');
      if (notes.length) pushRow(srows2, '备注页', notes.length + ' 页');
      if (media2.length) pushRow(srows2, '媒体文件', media2.length + ' 个');
      if (charts.length) pushRow(srows2, '图表', charts.length + ' 个');
      pushRow(srows2, '母版 / 版式', names.filter(function (n) { return /^ppt\/slideMasters\/slideMaster\d+\.xml$/.test(n); }).length + ' 个母版 · ' + names.filter(function (n) { return /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n); }).length + ' 个版式');
      var totalSp = 0, totalPic = 0, totalTbl = 0, totalTx = 0, hiddenSlides = 0, totalSlidesRead = 0;
      for (var si = 0; si < slides.length && totalSlidesRead < 60; si++) {
        var sx = await readZipText(zip, slides[si], 12 * 1024 * 1024);
        if (!sx) continue;
        totalSlidesRead++;
        totalSp += (sx.match(/<p:sp[ >]/g) || []).length;
        totalPic += (sx.match(/<p:pic[ >]/g) || []).length;
        totalTbl += (sx.match(/<a:tbl[ >]/g) || []).length;
        totalTx += (sx.match(/<a:t[ >]/g) || []).length;
        if (/<p:sld\b[^>]*\bshow="0"/.test(sx)) hiddenSlides++;
      }
      if (totalSp) pushRow(srows2, '形状', totalSp + ' 个（图片形状 ' + totalPic + ' · 表格 ' + totalTbl + '）');
      if (totalTx) pushRow(srows2, '文本片段', totalTx + ' 段');
      if (hiddenSlides) pushRow(srows2, '隐藏幻灯片', hiddenSlides + ' 页');
      if (slides.length > totalSlidesRead) pushRow(srows2, '统计范围', '前 ' + totalSlidesRead + ' 页幻灯片');
      var pres = await readZipText(zip, 'ppt/presentation.xml', 4 * 1024 * 1024);
      var szm = /<p:sldSz\b[^>]*>/.exec(pres || '');
      if (szm) {
        var cx = Number(xmlAttr(szm[0], 'cx')), cy = Number(xmlAttr(szm[0], 'cy'));
        if (cx && cy) {
          var wcm = cx / 360000, hcm = cy / 360000;
          pushRow(srows2, '幻灯片尺寸', trimNum(wcm, 2) + ' × ' + trimNum(hcm, 2) + ' cm · ' + aspectText(cx, cy));
        }
      }
      if (metaRows.length) section(sections, 'doc', '文档属性', 'i-doc', metaRows);
      if (srows2.length) section(sections, 'structure', '演示结构', 'i-doc', srows2);
    } else if (st.kind === 'xlsx') {
      var xrows = [];
      var wb = await readZipText(zip, 'xl/workbook.xml', 8 * 1024 * 1024);
      var sheetTags = wb.match(/<sheet\b[^>]*>/g) || [];
      var sheetNames = sheetTags.map(function (t) { var nm = xmlAttr(t, 'name'); var stt = xmlAttr(t, 'state'); return nm + (stt === 'hidden' || stt === 'veryHidden' ? '（隐藏）' : ''); });
      pushRow(xrows, '工作表', sheetTags.length + ' 个');
      if (sheetNames.length) pushRow(xrows, '工作表名称', sheetNames.join('、'));
      if (wb) {
        var dn = (wb.match(/<definedName\b[^>]*>/g) || []).length; if (dn) pushRow(xrows, '定义名称', dn + ' 个');
        var cp = /<calcPr\b[^>]*>/.exec(wb);
        if (cp) { var cm2 = xmlAttr(cp[0], 'calcMode'); if (cm2) pushRow(xrows, '计算模式', cm2 === 'manual' ? '手动重算' : (cm2 === 'autoNoTable' ? '自动（不含数据表）' : '自动重算')); }
        if (/<workbookProtection\b/.test(wb)) pushRow(xrows, '工作簿保护', '已启用保护');
      }
      var shared = await readZipText(zip, 'xl/sharedStrings.xml', 40 * 1024 * 1024);
      if (shared) pushRow(xrows, '共享字符串', ((shared.match(/<si[ >]/g) || []).length).toLocaleString() + ' 条');
      pushRow(xrows, '结构部件', '表格 ' + names.filter(function (n) { return /^xl\/tables\//.test(n); }).length + ' · 图表 ' + names.filter(function (n) { return /^xl\/charts\//.test(n); }).length + ' · 图片 ' + names.filter(function (n) { return /^xl\/media\//.test(n); }).length);
      if (metaRows.length) section(sections, 'doc', '文档属性', 'i-doc', metaRows);
      if (xrows.length) section(sections, 'structure', '工作簿结构', 'i-doc', xrows);
    }
    if (typeof emit === 'function') emit();
  }
  async function collectOdf(sections, st, virtual, emit) {
    if (virtual || Number.isFinite(Number(st.size)) && st.size > MAX_ZIP_BYTES) return;
    var zip = await openZip(st);
    if (!zip) return;
    var meta = await readZipText(zip, 'meta.xml', 8 * 1024 * 1024);
    var rows = [];
    if (meta) {
      var map = [['title', '标题'], ['subject', '主题'], ['creator', '作者'], ['initial-creator', '初始作者'], ['description', '说明'], ['keyword', '关键词'], ['language', '语言'], ['generator', '生成软件'], ['editing-cycles', '编辑次数']];
      map.forEach(function (kv) {
        var re = new RegExp('<(?:[\\w.-]+:)?' + kv[0] + '(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w.-]+:)?' + kv[0] + '>', 'i');
        var m = re.exec(meta); if (m) pushRow(rows, kv[1], decodeXml(m[1]).trim());
      });
      var c = xmlVal(meta, 'creation-date'), d = xmlVal(meta, 'date');
      if (c) pushRow(rows, '创建时间', fmtIsoDate(c));
      if (d) pushRow(rows, '修改时间', fmtIsoDate(d));
      var ed = xmlVal(meta, 'editing-duration'); if (ed) pushRow(rows, '编辑时长', ed.replace(/^PT/, '').replace(/(\d+)H/, '$1 小时 ').replace(/(\d+)M/, '$1 分 ').replace(/(\d+)S/, '$1 秒').trim());
    }
    var statM = /<(?:[\w.-]+:)?document-statistic\b([^>]*)\/?>/.exec(meta || '');
    if (statM) {
      var a = statM[1];
      var statMap = [['page-count', '页数'], ['table-count', '表格'], ['image-count', '图片'], ['object-count', '嵌入对象'], ['paragraph-count', '段落'], ['word-count', '字数'], ['character-count', '字符数'], ['sheet-count', '工作表'], ['cell-count', '单元格'], ['non-whitespace-character-count', '非空白字符']];
      statMap.forEach(function (kv) { var v = xmlAttr(a, kv[0]); if (v) pushRow(rows, kv[1], Number(v).toLocaleString()); });
    }
    var content = await readZipText(zip, 'content.xml', 60 * 1024 * 1024);
    var srows = [];
    if (content) {
      if (st.kind === 'odt') {
        pushRow(srows, '段落', xmlCount(content, 'p').toLocaleString() + ' 段');
        var hc = xmlCount(content, 'h'); if (hc) pushRow(srows, '标题', hc + ' 个');
        pushRow(srows, '表格', xmlCount(content, 'table') + ' 个');
        pushRow(srows, '图片', xmlCount(content, 'image') + ' 个');
        var li = xmlCount(content, 'list-item'); if (li) pushRow(srows, '列表项', li + ' 个');
      } else if (st.kind === 'ods') {
        var tnames = [];
        (content.match(/<table:table\b[^>]*>/g) || []).forEach(function (t) { var nm = xmlAttr(t, 'name'); if (nm) tnames.push(nm); });
        pushRow(srows, '工作表', tnames.length + ' 个');
        if (tnames.length) pushRow(srows, '工作表名称', tnames.slice(0, 12).join('、') + (tnames.length > 12 ? '…' : ''));
        pushRow(srows, '行', xmlCount(content, 'table-row').toLocaleString() + ' 行');
        pushRow(srows, '单元格', xmlCount(content, 'table-cell').toLocaleString() + ' 个');
        var formulas = (content.match(/table:formula=/g) || []).length; if (formulas) pushRow(srows, '公式', formulas.toLocaleString() + ' 个');
      } else if (st.kind === 'odp') {
        pushRow(srows, '幻灯片', xmlCount(content, 'page').toLocaleString() + ' 页');
        var notes = xmlCount(content, 'notes'); if (notes) pushRow(srows, '备注页', notes + ' 页');
        pushRow(srows, '图片', xmlCount(content, 'image') + ' 个');
        pushRow(srows, '文本框', xmlCount(content, 'p') + ' 个');
      }
    }
    if (rows.length) section(sections, 'doc', '文档属性', 'i-doc', rows);
    if (srows.length) section(sections, 'structure', st.kind === 'ods' ? '工作簿结构' : (st.kind === 'odp' ? '演示结构' : '文档结构'), 'i-doc', srows);
    if (typeof emit === 'function') emit();
  }
  async function collectEpub(sections, st, virtual, emit) {
    if (virtual) return;
    var zip = await openZip(st);
    if (!zip) return;
    var container = await readZipText(zip, 'META-INF/container.xml', 1024 * 1024);
    var opfPath = '';
    var m = /full-path\s*=\s*"([^"]+)"/.exec(container || '') || /full-path\s*=\s*'([^']+)'/.exec(container || '');
    if (m) opfPath = decodeXml(m[1]);
    if (!opfPath) {
      var names = Object.keys(zip.files);
      var cand = names.find(function (n) { return /\.opf$/i.test(n); });
      if (cand) opfPath = cand;
    }
    var opf = opfPath ? await readZipText(zip, opfPath, 8 * 1024 * 1024) : '';
    var rows = [], srows = [];
    if (opf) {
      pushRow(rows, '书名', xmlVal(opf, 'title'));
      var creators = opf.match(/<(?:[\w.-]+:)?creator[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?creator>/gi) || [];
      if (creators.length) pushRow(rows, '作者', creators.map(function (x) { return decodeXml(x.replace(/<[^>]+>/g, '')).trim(); }).filter(Boolean).join('、'));
      pushRow(rows, '语言', xmlVal(opf, 'language'));
      pushRow(rows, '出版社', xmlVal(opf, 'publisher'));
      pushRow(rows, '出版日期', xmlVal(opf, 'date'));
      pushRow(rows, '标识符', xmlVal(opf, 'identifier'));
      pushRow(rows, '简介', xmlVal(opf, 'description').slice(0, 300));
      var subj = opf.match(/<(?:[\w.-]+:)?subject[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?subject>/gi) || [];
      if (subj.length) pushRow(rows, '主题', subj.map(function (x) { return decodeXml(x.replace(/<[^>]+>/g, '')).trim(); }).join('、'));
      var ver = /<package\b[^>]*\bversion\s*=\s*["']([^"']+)["']/.exec(opf);
      if (ver) pushRow(rows, 'EPUB 版本', ver[1]);
      pushRow(rows, '版权', xmlVal(opf, 'rights'));
    }
    var items = (opf.match(/<item\b[^>]*>/gi) || []);
    var spine = (opf.match(/<itemref\b[^>]*>/gi) || []);
    if (items.length) {
      var imgs = items.filter(function (t) { return /image\//.test(xmlAttr(t, 'media-type')); }).length;
      pushRow(srows, '章节（spine）', spine.length + ' 章');
      pushRow(srows, '资源清单', items.length + ' 项（图片 ' + imgs + ' 个）');
      var cover = items.find(function (t) { return /cover/i.test(xmlAttr(t, 'id')) || /cover/i.test(xmlAttr(t, 'href')); });
      if (cover) pushRow(srows, '封面', xmlAttr(cover, 'href') || '已声明');
    }
    if (rows.length || srows.length) {
      section(sections, 'doc', '电子书属性', 'i-book', rows);
      if (srows.length) section(sections, 'structure', '书籍结构', 'i-book', srows);
    }
    if (typeof emit === 'function') emit();
  }
  async function collectRtf(sections, st, virtual, emit) {
    var omni = P.omniApi(); if (!omni || virtual) return;
    var res; try { res = await omni.readText(st.path, { maxBytes: MAX_TEXT_BYTES }); } catch (e) { return; }
    var raw = String(res && res.text || '');
    var rows = [], srows = [];
    function rtfGroup(name) { var i = raw.indexOf('{\\' + name); if (i < 0) return ''; var depth = 0, out = ''; for (var p = i; p < raw.length; p++) { var ch = raw[p]; if (ch === '{') depth++; else if (ch === '}') { depth--; if (depth === 0) break; } else if (depth === 1) out += ch; } return out.replace(/\\'([0-9a-fA-F]{2})/g, '').replace(/\\[a-zA-Z]+-?\d* ?/g, '').replace(/[{}]/g, '').trim(); }
    [['title', '标题'], ['author', '作者'], ['company', '公司'], ['subject', '主题'], ['keywords', '关键词']].forEach(function (kv) { var v = rtfGroup(kv[0]); if (v) pushRow(rows, kv[1], v.slice(0, 200)); });
    pushRow(rows, '格式', 'RTF 富文本' + (/\\fromtext|\\fromhtml/.test(raw) ? '（由其他格式转换）' : ''));
    pushRow(rows, '编码', res.encoding || 'UTF-8');
    if (/\\rtf1/.test(raw)) pushRow(srows, 'RTF 版本', '1');
    var fonttbl = rtfGroup('fonttbl'); var fonts = (fonttbl.match(/\\f\d+/g) || []).length; if (fonts) pushRow(srows, '字体表', fonts + ' 种字体');
    var colortbl = rtfGroup('colortbl'); var colors = (colortbl.match(/\\(?:red|green|blue)/g) || []).length / 3; if (colors) pushRow(srows, '颜色表', Math.round(colors) + ' 种颜色');
    var pages = (raw.match(/\\page\b/g) || []).length; if (pages) pushRow(srows, '分页符', pages + ' 个（约 ' + (pages + 1) + ' 页）');
    var paras = (raw.match(/\\par\b/g) || []).length; if (paras) pushRow(srows, '段落标记', paras.toLocaleString() + ' 个');
    var picts = (raw.match(/\\pict\b/g) || []).length; if (picts) pushRow(srows, '嵌入图片', picts + ' 个');
    var objs = (raw.match(/\\objdata\b/g) || []).length; if (objs) pushRow(srows, '嵌入对象', objs + ' 个');
    var plain = raw.replace(/\\'([0-9a-fA-F]{2})/g, ' ').replace(/\\[a-zA-Z]+-?\d* ?/g, ' ').replace(/[{}]/g, ' ').replace(/\s+/g, ' ').trim();
    if (plain) pushRow(srows, '正文估算', plain.length.toLocaleString() + ' 字符（' + countWords(plain).toLocaleString() + ' 词）');
    if (rows.length) section(sections, 'doc', '文档属性', 'i-doc', rows);
    if (srows.length) section(sections, 'structure', '内容概览', 'i-doc', srows);
    if (typeof emit === 'function') emit();
  }

  /* ============================= 压缩包 / APK / 漫画 ============================= */
  async function collectArchive(sections, st, virtual, emit) {
    if (virtual) return;
    var omni = P.omniApi(); if (!omni || !omni.archiveList) return;
    var rows = [];
    var r = await timeout(omni.archiveList(st.path), 8000, 'archive');
    if (!r || r.__timeout) { pushRow(rows, '提示', '压缩包目录读取超时（可能文件较大、分卷或已加密）'); }
    else if (r.__error) { pushRow(rows, '提示', '读取压缩包目录失败：' + ((r.__error && r.__error.message) || r.__error)); }
    else if (!r.ok) { if (r.error) pushRow(rows, '提示', r.error); }
    else {
      var files = r.files || [];
      var dirs = 0, fcount = 0, total = 0, comp = 0, enc = 0, exts = {}, largest = null;
      files.forEach(function (f) {
        if (f.dir) { dirs++; return; }
        fcount++;
        var sz = Number(f.size) || 0; total += sz; comp += Number(f.comp) || 0;
        if (f.encrypted) enc++;
        var nm = String(f.name || ''); var dot = nm.lastIndexOf('.');
        var ex = dot > 0 ? nm.slice(dot + 1).toLowerCase().slice(0, 12) : '';
        if (ex) exts[ex] = (exts[ex] || 0) + 1;
        if (!largest || sz > largest.size) largest = { name: nm, size: sz };
      });
      pushRow(rows, '压缩格式', String(r.format || (st.ext || '').toUpperCase() || '压缩包'));
      pushRow(rows, '条目总数', files.length.toLocaleString() + ' 项（文件 ' + fcount.toLocaleString() + ' · 文件夹 ' + dirs.toLocaleString() + '）');
      if (total) pushRow(rows, '解压后大小', fmtSize(total) + '（' + total.toLocaleString() + ' 字节）');
      if (comp) {
        pushRow(rows, '压缩后大小', fmtSize(comp) + '（' + comp.toLocaleString() + ' 字节）');
        if (total) pushRow(rows, '压缩率', trimNum(comp / total * 100, 1) + '%（压缩后 / 解压后）');
      }
      if (enc) pushRow(rows, '加密条目', enc + ' 个（需要密码才能解压）');
      if (largest && fcount) pushRow(rows, '最大文件', largest.name + '（' + fmtSize(largest.size) + '）');
      var top = Object.keys(exts).sort(function (a, b) { return exts[b] - exts[a]; }).slice(0, 6).map(function (e) { return '.' + e + ' ×' + exts[e]; });
      if (top.length) pushRow(rows, '主要类型', top.join(' · '));
      if (files.length >= 3000) pushRow(rows, '统计范围', '仅前 3000 项（压缩包条目过多）');
      if (st.kind === 'apk') {
        var names = files.map(function (f) { return f.name; });
        var abis = [];
        names.forEach(function (n) { var mm = /^lib\/([^/]+)\//.exec(n); if (mm && abis.indexOf(mm[1]) < 0) abis.push(mm[1]); });
        pushRow(rows, 'APK 组成', 'AndroidManifest ' + (names.indexOf('AndroidManifest.xml') >= 0 ? '有' : '未见') + ' · classes.dex ' + names.filter(function (n) { return /^classes\d*\.dex$/.test(n); }).length + ' 个 · 资源 ' + (names.indexOf('resources.arsc') >= 0 ? '有' : '未见'));
        if (abis.length) pushRow(rows, '原生库架构', abis.join('、'));
      }
      if (st.kind === 'comic') {
        var pages = files.filter(function (f) { return !f.dir && /\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(f.name); }).length;
        if (pages) pushRow(rows, '漫画页数', pages + ' 页');
      }
    }
    if (rows.length) section(sections, st.kind === 'apk' ? 'apk' : 'archive', st.kind === 'apk' ? '应用包信息' : '压缩包信息', 'i-folder', rows);
    if (typeof emit === 'function') emit();
  }

  /* ============================= 字体属性 ============================= */
  function decodeUtf16be(u, o, len) {
    var s = '';
    for (var i = o; i + 1 < o + len && i + 1 < u.length; i += 2) { var c = (u[i] << 8) | u[i + 1]; if (c === 0) break; s += String.fromCharCode(c); }
    return s;
  }
  function parseSfntInfo(u) {
    var rows = [];
    if (!u || u.length < 12) return rows;
    var sig = ascii(u, 0, 4), base = 0;
    if (sig === 'ttcf') {
      var nf = u32be(u, 8);
      pushRow(rows, '字体集', 'TrueType Collection（TTC），含 ' + nf + ' 个字体');
      if (nf > 0 && u.length >= 16) base = u32be(u, 12);
    } else if (sig === 'wOFF' || sig === 'wOF2') {
      pushRow(rows, '容器', sig === 'wOFF' ? 'WOFF' : 'WOFF2');
      pushRow(rows, '内部字体类型', ascii(u, 4, 4) === 'OTTO' ? 'OpenType（CFF）' : 'TrueType');
      pushRow(rows, '表数量', String(u16be(u, 12)));
      return rows;
    }
    if (base < 0 || base + 12 > u.length) return rows;
    var flavorHex = hexBytes(u, base, 4).replace(/ /g, '');
    if (flavorHex === '00010000') pushRow(rows, '字体格式', 'TrueType（glyf 轮廓）');
    else if (flavorHex === '4F54544F') pushRow(rows, '字体格式', 'OpenType（CFF 轮廓）');
    else if (flavorHex === '74727565') pushRow(rows, '字体格式', 'Apple TrueType');
    else pushRow(rows, '字体格式', 'SFNT（' + hexBytes(u, base, 4) + '）');
    var numTables = u16be(u, base + 4);
    var tables = {};
    for (var i = 0; i < numTables; i++) {
      var r = base + 12 + i * 16; if (r + 16 > u.length) break;
      var tag = ascii(u, r, 4), off = u32be(u, r + 8), len = u32be(u, r + 12);
      if (off + len <= u.length) tables[tag] = { offset: off, length: len };
    }
    if (tables.head) {
      var ho = tables.head.offset;
      if (ho + 54 <= u.length) {
        var upm = u16be(u, ho + 18); if (upm) pushRow(rows, '设计单位（UPM）', upm + ' units/em');
        var created = u32be(u, ho + 20);
        if (created > 2082844800) { var cd = new Date((created - 2082844800) * 1000); if (cd.getFullYear() > 1970 && cd.getFullYear() < 2100) pushRow(rows, '字体创建时间', fmtDateTime(cd.getTime())); }
      }
    }
    if (tables.maxp) { var ng = u16be(u, tables.maxp.offset + 4); if (ng) pushRow(rows, '字形数量', ng.toLocaleString() + ' 个'); }
    if (tables['OS/2']) {
      var oo = tables['OS/2'].offset;
      if (oo + 64 <= u.length) {
        var wt = u16be(u, oo + 4), wd = u16be(u, oo + 6), fsType = u16be(u, oo + 8), vendor = ascii(u, oo + 58, 4).trim();
        var wmap = { 100: 'Thin', 200: 'ExtraLight', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'SemiBold', 700: 'Bold', 800: 'ExtraBold', 900: 'Black' };
        var wsel = wt; Object.keys(wmap).forEach(function (k) { if (Math.abs(Number(k) - wt) < Math.abs(Number(wsel) - wt)) wsel = k; });
        pushRow(rows, '字重', wt + '（' + (wmap[wsel] || wmap[wt] || '自定义') + '）');
        var wdmap = { 1: '超窄', 2: '窄', 3: '较窄', 4: '正常', 5: '较宽', 6: '宽', 7: '很宽', 8: '超宽', 9: '特宽' };
        pushRow(rows, '字宽', wd + '（' + (wdmap[wd] || '自定义') + '）');
        if (vendor) pushRow(rows, '厂商代码', vendor);
        var emb = [];
        if (fsType & 0x0002) emb.push('受限许可嵌入');
        if (fsType & 0x0004) emb.push('仅预览与打印');
        if (fsType & 0x0008) emb.push('允许可编辑嵌入');
        if (fsType & 0x0100) emb.push('禁止子集化');
        if (fsType & 0x0200) emb.push('仅位图嵌入');
        pushRow(rows, '嵌入许可', emb.length ? emb.join('、') : '允许安装与嵌入（无限制）');
      }
    }
    if (tables.name) {
      var no = tables.name.offset;
      if (no + 6 <= u.length) {
        var fmt = u16be(u, no), count = u16be(u, no + 2), strOff = u16be(u, no + 4);
        var best = {};
        var want = { 0: '版权', 1: '字族', 2: '字型', 4: '完整名称', 5: '版本', 6: 'PostScript 名称', 8: '制造商', 9: '设计师', 10: '描述', 13: '许可说明', 14: '许可网址', 16: '排版字族', 17: '排版字型' };
        for (var j = 0; j < count && no + 6 + j * 12 + 12 <= u.length; j++) {
          var e = no + 6 + j * 12;
          var pid = u16be(u, e), eid = u16be(u, e + 2), lid = u16be(u, e + 4), nid = u16be(u, e + 6), len = u16be(u, e + 8), soff = u16be(u, e + 10);
          if (!want[nid] || !len) continue;
          var sp = no + strOff + soff; if (sp + len > u.length) continue;
          var str = '';
          if (pid === 3 || pid === 0) str = decodeUtf16be(u, sp, len);
          else { for (var k = 0; k < len; k++) { var c = u[sp + k]; if (c >= 32) str += String.fromCharCode(c); } }
          str = str.trim(); if (!str) continue;
          var score = (pid === 3 ? 10 : 0) + (pid === 3 && lid === 0x0804 ? 8 : (pid === 3 && lid === 0x0404 ? 6 : (pid === 3 && lid === 0x0409 ? 4 : 0))) + (fmt === 1 && typeof pid === 'number' ? 0 : 0);
          if (!best[nid] || score > best[nid].score) best[nid] = { value: str, score: score };
        }
        var use = function (id) { return best[id] ? best[id].value : ''; };
        var full = use(4) || use(16) || use(1);
        pushRow(rows, '字体名称', full);
        pushRow(rows, '字族', use(16) || use(1));
        pushRow(rows, '字型', use(17) || use(2));
        pushRow(rows, '版本', use(5));
        pushRow(rows, 'PostScript 名称', use(6));
        pushRow(rows, '制造商', use(8));
        pushRow(rows, '设计师', use(9));
        pushRow(rows, '版权', (use(0) || '').slice(0, 240));
        pushRow(rows, '许可说明', (use(13) || '').slice(0, 240));
      }
    }
    return rows;
  }
  async function collectFont(sections, st, virtual, emit) {
    var rows = [];
    if (!virtual && st.path) {
      var u = await readBuf(st, 12 * 1024 * 1024);
      if (u) { try { parseSfntInfo(u).forEach(function (r) { rows.push(r); }); } catch (e) {} }
    }
    if (!rows.length) pushRow(rows, '字体信息', '未能解析字体名称表（可能为压缩或特殊子集字体）');
    section(sections, 'font', '字体属性', 'i-text', rows);
    if (typeof emit === 'function') emit();
  }

  /* ============================= 旧版 Office ============================= */
  async function collectLegacy(sections, st, virtual, emit) {
    var rows = [];
    var labels = { doc: 'Word 97–2003 文档（.doc）', ppt: 'PowerPoint 97–2003 演示（.ppt）', xls: 'Excel 97–2003 工作簿（.xls）' };
    var ext = String(st.ext || '').toLowerCase();
    var label = labels[st.kind] || '旧版 Office 文档';
    if (ext === 'wps') label = 'WPS 文字旧版文档（.wps）';
    else if (ext === 'dps') label = 'WPS 演示旧版文档（.dps）';
    else if (ext === 'et') label = 'WPS 表格旧版文档（.et）';
    pushRow(rows, '文档格式', label);
    var u = null;
    if (!virtual && st.path) u = await readBuf(st, 16);
    if (u && u.length >= 8 && hexBytes(u, 0, 8) === 'D0 CF 11 E0 A1 B1 1A E1') pushRow(rows, '容器', 'OLE 复合文档（Microsoft Compound File）');
    else pushRow(rows, '容器', '旧版二进制格式');
    pushRow(rows, '读取方式', st.kind === 'ppt' ? '提取文字 / 大纲预览；编辑后可另存为 .pptx' : (st.kind === 'xls' ? '按原格式读取表格；编辑可直接写回或另存' : '提取文字预览；编辑后可另存为 .docx'));
    if (rows.length) section(sections, 'doc', '文档属性', 'i-doc', rows);
    if (typeof emit === 'function') emit();
  }

  /* ============================= 通用二进制 / PE ============================= */
  function parsePeInfo(u) {
    var rows = [];
    if (!u || u.length < 64 || u[0] !== 0x4d || u[1] !== 0x5a) return rows;
    var pe = u32le(u, 0x3c);
    if (pe + 24 > u.length || ascii(u, pe, 4) !== 'PE\0\0') return rows;
    var machine = u16le(u, pe + 4), sections = u16le(u, pe + 6), ts = u32le(u, pe + 8), chars = u16le(u, pe + 22);
    var optMagic = u16le(u, pe + 24), isPlus = optMagic === 0x20b;
    var mm = { 0x14c: 'x86（32 位）', 0x8664: 'x64（64 位）', 0xaa64: 'ARM64', 0x1c0: 'ARM', 0x1c4: 'ARMv7', 0x200: 'IA64' };
    pushRow(rows, '可执行格式', isPlus ? 'PE32+（64 位）' : 'PE32（32 位）');
    pushRow(rows, '目标架构', mm[machine] || ('Machine 0x' + machine.toString(16)));
    pushRow(rows, '文件类型', (chars & 0x2000) ? '动态链接库（DLL）' : ((chars & 0x0002) ? '可执行程序（EXE）' : ((chars & 0x0001) ? '目标文件' : 'PE 映像')));
    pushRow(rows, '节区数量', sections + ' 个');
    if (ts > 0) { var d = new Date(ts * 1000); if (d.getFullYear() > 1980 && d.getFullYear() < 2100) pushRow(rows, '编译时间', fmtDateTime(d.getTime())); }
    if (pe + 24 + 70 <= u.length) { var sub = u16le(u, pe + 24 + 68); var sm = { 1: '原生（Native）', 2: 'Windows GUI', 3: 'Windows 控制台', 9: 'Windows CE GUI', 10: 'EFI 应用', 11: 'EFI 启动驱动', 12: 'EFI 运行时驱动', 14: 'Xbox' }; pushRow(rows, '子系统', sm[sub] || ('类型 ' + sub)); }
    return rows;
  }
  async function collectGeneric(sections, st, virtual, emit) {
    var rows = [];
    if (!virtual && st.path) {
      var u = await readBuf(st, 4096, 0, Math.min(Number(st.size) || 4096, 4096));
      if (u && u.length) {
        var sig = hexBytes(u, 0, Math.min(16, u.length));
        pushRow(rows, '文件签名', sig);
        var printable = '';
        for (var i = 0; i < Math.min(16, u.length); i++) printable += (u[i] >= 32 && u[i] < 127) ? String.fromCharCode(u[i]) : '.';
        pushRow(rows, '签名文本', printable);
        if (u[0] === 0x4d && u[1] === 0x5a) { try { parsePeInfo(u).forEach(function (r) { rows.push(r); }); } catch (e) {} }
        else if (u[0] === 0x7f && ascii(u, 1, 3) === 'ELF') pushRow(rows, '可执行格式', 'ELF（Linux / Unix 可执行文件）');
      }
    }
    if (!rows.length) return;
    section(sections, 'structure', '文件结构', 'i-info', rows);
    if (typeof emit === 'function') emit();
  }

  function getExtra() {
    try {
      if (typeof globalThis !== 'undefined' && globalThis.AstroPropsExtra) return globalThis.AstroPropsExtra;
      if (typeof window !== 'undefined' && window.AstroPropsExtra) return window.AstroPropsExtra;
      if (typeof require === 'function') return require('./props-extra.js');
    } catch (e) {}
    return null;
  }

  async function collect(sections, st, virtual, emit) {
    var kind = st.kind || '', ext = String(st.ext || '').toLowerCase();
    var after = function () { if (typeof emit === 'function') { try { emit(); } catch (e) {} } };
    if (IMAGE_KINDS[kind] || ext === 'svg') { await collectImage(sections, st, virtual, emit); return; }
    if (TEXT_KINDS[kind]) { await collectText(sections, st, virtual, emit); return; }
    if (kind === 'audio' || kind === 'video') { await collectMedia(sections, st, virtual, emit); return; }
    if (kind === 'pdf') { await collectPdf(sections, st, virtual, emit); return; }
    if (OFFICE_KINDS[kind]) {
      if (kind === 'epub') await collectEpub(sections, st, virtual, emit);
      else if (kind === 'odt' || kind === 'ods' || kind === 'odp') await collectOdf(sections, st, virtual, emit);
      else await collectOffice(sections, st, virtual, emit);
      return;
    }
    if (kind === 'rtf') { await collectRtf(sections, st, virtual, emit); return; }
    if (LEGACY_KINDS[kind]) { await collectLegacy(sections, st, virtual, emit); return; }
    if (ARCHIVE_KINDS[kind]) { await collectArchive(sections, st, virtual, emit); return; }
    if (kind === 'font') { await collectFont(sections, st, virtual, emit); return; }
    var extra = getExtra();
    if (extra && typeof extra.collect === 'function') {
      var handled = false;
      try { handled = await extra.collect(sections, st, virtual, emit); } catch (e) { handled = false; }
      if (handled) { after(); return; }
    }
    await collectGeneric(sections, st, virtual, emit);
  }

  return {
    collect: collect,
    parseImageHeader: parseImageHeader,
    parseJpeg: parseJpeg,
    parsePng: parsePng,
    parseGif: parseGif,
    parseWebp: parseWebp,
    parseSvgText: parseSvgText,
    parseTiff: parseTiff,
    parseHeif: parseHeif,
    analyzeText: analyzeText,
    parseId3: parseId3,
    parseMpegAudio: parseMpegAudio,
    parseWav: parseWav,
    parseFlac: parseFlac,
    parseMediaHeader: parseMediaHeader,
    parseSfntInfo: parseSfntInfo,
    parsePeInfo: parsePeInfo,
    parseCoreXml: parseCoreXml,
    parseAppXml: parseAppXml,
    _fmtPdfDate: fmtPdfDate,
    _xmlVal: xmlVal,
    _decodeXml: decodeXml
  };
});
