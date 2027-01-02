/* 星阅 AstroRead — Live Photo / 动态照片解析（主进程与渲染进程共用）
 * 覆盖 Apple Live Photo 配对、.livp 包，以及 Android Motion Photo 1.0 / MicroVideo / 各厂商单文件布局：
 * 小米 / Redmi（MVIMG、MicroVideo 或标准 MotionPhoto）、Google Pixel、Samsung（SEFH/SEFT 尾标）、
 * OPPO / 一加 / realme（OpCamera、cameralbum! 尾标）、vivo / iQOO（同名 JPG+MP4 或 VCamera）、
 * 华为 / 荣耀（v6_f / LIVE_ 60 字节尾标）、魅族（MZCamera）、努比亚（nubiaVpfile 尾标）。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LivePhoto = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var VENDORS = {
    apple:   { name: 'Apple',              label: '苹果实况' },
    xiaomi:  { name: '小米 / Redmi',       label: '小米动态照片' },
    oppo:    { name: 'OPPO / 一加 / realme', label: 'OPPO 实况' },
    vivo:    { name: 'vivo / iQOO',        label: 'vivo 动态照片' },
    samsung: { name: 'Samsung',            label: '三星动态照片' },
    google:  { name: 'Google Pixel',       label: 'Pixel 动态照片' },
    huawei:  { name: '华为',               label: '华为动态照片' },
    honor:   { name: '荣耀',               label: '荣耀动态照片' },
    hm:      { name: '华为 / 荣耀',         label: '华为 / 荣耀动态照片' },
    meizu:   { name: '魅族',               label: '魅族动态照片' },
    nubia:   { name: '努比亚',             label: '努比亚动态照片' },
    android: { name: 'Android',            label: 'Android 动态照片' },
    paired:  { name: '通用',               label: '动态照片' }
  };

  function ascii(u, a, b) {
    a = Math.max(0, a | 0); b = Math.min(u.length, b | 0);
    var s = '';
    for (var i = a; i < b; i++) s += String.fromCharCode(u[i]);
    return s;
  }
  function u32be(u, p) { return ((u[p] << 24) | (u[p + 1] << 16) | (u[p + 2] << 8) | u[p + 3]) >>> 0; }
  function u32le(u, p) { return (u[p] | (u[p + 1] << 8) | (u[p + 2] << 16) | (u[p + 3] << 24)) >>> 0; }
  function u64be(u, p) { return u32be(u, p) * 4294967296 + u32be(u, p + 4); }
  function extOf(name) { var m = /\.([^.\\/]+)$/.exec(String(name || '')); return m ? m[1].toLowerCase() : ''; }
  function baseOf(name) { return String(name || '').replace(/^.*[\\/]/, '').replace(/\.[^.]+$/, ''); }
  function imageTag(ext, brand) {
    ext = String(ext || '').toLowerCase();
    if (/^(heic|heif|hif|heics|heifs|avci)$/.test(ext)) return 'HEIC';
    if (ext === 'avif') return 'AVIF';
    brand = String(brand || '');
    if (/^(avif|avis)$/i.test(brand)) return 'AVIF';
    if (/^(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1|heif)$/i.test(brand)) return 'HEIC';
    return 'JPG';
  }

  /* 配对文件（同目录静态图 + 视频）的厂商 / 文案 */
  function pairMeta(imageName, videoName) {
    var imgExt = extOf(imageName);
    var vidExt = extOf(videoName);
    var imgTag = imageTag(imgExt, '');
    var base = baseOf(imageName);
    var vTag = (vidExt === 'mov' || vidExt === 'qt') ? 'MOV' : (vidExt === 'm4v' ? 'M4V' : 'MP4');
    var format = imgTag + ' + ' + vTag;
    if (vidExt === 'mov' || vidExt === 'qt') {
      return { vendor: 'apple', label: VENDORS.apple.label, format: format, protocol: 'apple-pair' };
    }
    if (/^IMG_LP_/i.test(base)) {
      return { vendor: 'vivo', label: VENDORS.vivo.label, format: format, protocol: 'vivo-pair' };
    }
    if (/^OLIVE_/i.test(base)) {
      return { vendor: 'oppo', label: VENDORS.oppo.label, format: format, protocol: 'oppo-pair' };
    }
    if (/^MVIMG_/i.test(base)) {
      return { vendor: 'xiaomi', label: VENDORS.xiaomi.label, format: format, protocol: 'xiaomi-pair' };
    }
    return { vendor: 'paired', label: VENDORS.paired.label, format: format, protocol: 'paired' };
  }

  /* 解析 JPEG 结构找到第一个 EOI（跳过 APP 段里的 EXIF 缩略图，按段长逐段遍历） */
  function findJpegEnd(u) {
    var n = u.length;
    if (n < 4 || u[0] !== 0xFF || u[1] !== 0xD8) return 0;
    var i = 2;
    while (i + 1 < n) {
      if (u[i] !== 0xFF) { i++; continue; }
      while (i < n && u[i] === 0xFF) i++;
      if (i >= n) return 0;
      var m = u[i++];
      if (m === 0xD9) return i;
      if (m === 0x01 || (m >= 0xD0 && m <= 0xD7)) continue;
      if (i + 1 >= n) return 0;
      var len = (u[i] << 8) | u[i + 1];
      if (len < 2 || i + len > n) return 0;
      if (m === 0xDA) {
        i += len;
        while (i < n) {
          if (u[i] !== 0xFF) { i++; continue; }
          var j = i + 1;
          while (j < n && u[j] === 0xFF) j++;
          if (j >= n) return 0;
          var mm = u[j];
          if (mm === 0x00 || (mm >= 0xD0 && mm <= 0xD7)) { i = j + 1; continue; }
          break;
        }
        continue;
      }
      i += len;
    }
    return 0;
  }

  function isoBrand(u, p) {
    if (p + 8 > u.length) return '';
    if (ascii(u, p + 4, p + 8) !== 'ftyp') return '';
    var size = u32be(u, p);
    if (size < 8 || size > 4096 || p + size > u.length) return '';
    var brand = ascii(u, p + 8, p + 12);
    if (!/^[\x20-\x7e]{4}$/.test(brand)) return '';
    return brand;
  }
  function isHeifBytes(u) {
    var b = isoBrand(u, 0);
    return /^(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1|heif|avif|avis)$/i.test(b);
  }

  /* HEIC / AVIF 主图后面的内嵌视频：主图本身也是 ISO BMFF，视频从第二个顶层 ftyp 开始 */
  function findHeifVideoStart(u, limit) {
    var pos = 0, first = true, seen = 0;
    while (pos + 8 <= limit) {
      var size = u32be(u, pos), type = ascii(u, pos + 4, pos + 8), hdr = 8;
      if (size === 1) {
        if (pos + 16 > limit) break;
        size = u64be(u, pos + 8); hdr = 16;
      } else if (size === 0) size = limit - pos;
      if (!/^[\x20-\x7e]{4}$/.test(type) || size < hdr || pos + size > limit) break;
      if (first) {
        if (type !== 'ftyp') return 0;
        first = false;
      } else if (type === 'ftyp') {
        return pos;
      }
      pos += size; seen++;
      if (seen > 100000) break;
    }
    return 0;
  }

  function isoBoxChain(u, start, limit) {
    var pos = start, last = start, count = 0, types = {};
    while (pos + 8 <= limit) {
      var size = u32be(u, pos), type = ascii(u, pos + 4, pos + 8), hdr = 8;
      if (!/^[\x20-\x7e]{4}$/.test(type)) break;
      if (size === 1) {
        if (pos + 16 > limit) break;
        size = u64be(u, pos + 8); hdr = 16;
      } else if (size === 0) {
        size = limit - pos;
      }
      if (size < hdr || pos + size > limit) break;
      types[type] = (types[type] || 0) + 1;
      count++;
      last = pos + size;
      if (count > 50000) break;
      pos = last;
    }
    return { end: last, count: count, types: types, start: start };
  }

  /* Samsung MotionPhoto_Data：文件末尾 12 字节为 [未知4][blockSize:u32le][SEFT]，SEFH 目录位于 fileSize-(blockSize+8) */
  function findSamsungTrailerStart(u) {
    var n = u.length;
    if (n < 24) return 0;
    if (ascii(u, n - 4, n) !== 'SEFT') return 0;
    var blockSize = u32le(u, n - 8);
    if (!blockSize || blockSize + 8 > n) return 0;
    var end = n - (blockSize + 8);
    if (end + 24 > n) return 0;
    if (ascii(u, end, end + 4) !== 'SEFH') return 0;
    var count = u32le(u, end + 8);
    if (!count || count > 100) return 0;
    if (!u32le(u, end + 20)) return 0;
    return end;
  }

  function hasNubiaMagic(u) {
    var n = u.length;
    if (n < 30) return false;
    var magic = 'nubiaVpfile';
    var p = n - magic.length * 2;
    for (var i = 0; i < magic.length; i++) {
      if (u[p + i * 2] !== 0 || u[p + i * 2 + 1] !== magic.charCodeAt(i)) return false;
    }
    return true;
  }
  function hasHonorTail(u) {
    var n = u.length;
    if (n < 60) return false;
    var last20 = ascii(u, n - 20, n);
    if (last20.indexOf('LIVE_') === 0 || last20.indexOf('LIVE') === 0) return true;
    var first4 = ascii(u, n - 60, n - 56);
    if (first4 === 'v6_f') return true;
    return false;
  }

  /* 读取 XMP 文本（只取文件头 / 尾附近，不把整张图转成字符串） */
  function extractXmp(u) {
    var limit = Math.min(u.length, 768 * 1024);
    var head = ascii(u, 0, limit).replace(/\0/g, '');
    var s = head.indexOf('<x:xmpmeta');
    if (s < 0) s = head.indexOf('<rdf:RDF');
    if (s < 0) return '';
    var e = head.indexOf('</x:xmpmeta>', s);
    if (e >= 0) return head.slice(s, e + 12);
    e = head.indexOf('</rdf:RDF>', s);
    if (e >= 0) return head.slice(s, e + 10);
    return head.slice(Math.max(0, s), Math.min(head.length, s + 65536));
  }
  function escapeRe(s) { return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function xmpAttr(tag, local) {
    var re = new RegExp('(?:^|[\\s<])(?:[\\w.-]+:)?' + escapeRe(local) + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i');
    var m = re.exec(tag);
    if (!m) return '';
    return (m[1] != null ? m[1] : m[2] || '').trim();
  }
  function xmpValue(xml, local) {
    var re = new RegExp('(?:^|[\\s<])(?:[\\w.-]+:)?' + escapeRe(local) + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')', 'i');
    var m = re.exec(xml);
    if (m) return (m[1] != null ? m[1] : m[2] || '').trim();
    var re2 = new RegExp('<(?:[\\w.-]+:)?' + escapeRe(local) + '\\b[^>]*>([\\s\\S]*?)</(?:[\\w.-]+:)?' + escapeRe(local) + '>', 'i');
    m = re2.exec(xml);
    if (!m) return '';
    return String(m[1]).replace(/<[^>]+>/g, '').trim();
  }
  function parseXmpMeta(xmp) {
    var meta = { raw: xmp || '', hasMotionPhoto: false, hasMicroVideo: false, hasContainer: false, microVideoOffset: 0, motionPhotoLength: 0, videoLength: 0, vendorHint: '' };
    if (!xmp) return meta;
    meta.hasMotionPhoto = /(?:^|[\s<])MotionPhoto\s*(?:=\s*["']1["']|>\s*1\s*<)/i.test(xmp) || xmpValue(xmp, 'MotionPhoto') === '1';
    meta.hasMicroVideo = /(?:^|[\s<])MicroVideo\s*(?:=\s*["']1["']|>\s*1\s*<)/i.test(xmp) || xmpValue(xmp, 'MicroVideo') === '1';
    var mvo = parseInt(xmpValue(xmp, 'MicroVideoOffset') || '0', 10);
    if (mvo > 0) meta.microVideoOffset = mvo;
    var vl = parseInt(xmpValue(xmp, 'VideoLength') || '0', 10);
    if (vl > 0) meta.videoLength = vl;
    if (/Container:Directory|Item:Semantic|Semantic\s*=\s*["']Primary["']/i.test(xmp)) meta.hasContainer = true;
    // 标准 Motion Photo 1.0：在容器目录的 Item 上找 Semantic="MotionPhoto" 对应的 Length
    var tagRe = /<[^!?/][^>]*>/g, tag, lenStr;
    while ((tag = tagRe.exec(xmp))) {
      var sem = xmpAttr(tag[0], 'Semantic');
      var mime = xmpAttr(tag[0], 'Mime');
      var len = xmpAttr(tag[0], 'Length');
      if ((sem && sem.toLowerCase() === 'motionphoto') || (!sem && mime && /^video\//i.test(mime) && len)) {
        if (len && /^\d+$/.test(len)) meta.motionPhotoLength = parseInt(len, 10);
      }
    }
    if (!meta.motionPhotoLength) {
      // 有些写入器用嵌套元素而不是属性
      var blocks = xmp.split(/<(?:[\w.-]+:)?Item\b/i);
      for (var i = 1; i < blocks.length; i++) {
        var blk = blocks[i].slice(0, 1500);
        if (/Semantic\s*>\s*MotionPhoto\b/i.test(blk) || /Semantic\s*=\s*["']MotionPhoto["']/i.test(blk)) {
          var lm = /Length\s*>\s*(\d+)\s*<|Length\s*=\s*["'](\d+)["']/i.exec(blk);
          if (lm) { meta.motionPhotoLength = parseInt(lm[1] || lm[2], 10); break; }
        }
      }
    }
    var lower = xmp.replace(/xmlns(?::[\w.-]+)?\s*=\s*(?:"[^"]*"|'[^']*')/gi, ' ').toLowerCase();
    if (/opcamera:|motionphotoowner\s*=\s*["']oplus|olive_|oplus_/.test(lower)) meta.vendorHint = 'oppo';
    else if (lower.indexOf('mzcamera') >= 0 || lower.indexOf('meizu') >= 0) meta.vendorHint = 'meizu';
    else if (lower.indexOf('vcamera') >= 0 || /(?:^|[^a-z0-9])vivo(?:[^a-z0-9]|$)/.test(lower)) meta.vendorHint = 'vivo';
    else if (/(?:^|[^a-z0-9])honor(?:[^a-z0-9]|$)/.test(lower) || lower.indexOf('magicos') >= 0) meta.vendorHint = 'honor';
    else if (/(?:^|[^a-z0-9])huawei(?:[^a-z0-9]|$)/.test(lower) || lower.indexOf('harmonyos') >= 0) meta.vendorHint = 'huawei';
    else if (lower.indexOf('xiaomi') >= 0 || lower.indexOf('redmi') >= 0) meta.vendorHint = 'xiaomi';
    return meta;
  }

  function detectVendor(u, videoStart, limit, name, meta, flags) {
    var n = u.length;
    var headEnd = Math.min(n, 393216);
    var txt = ascii(u, 0, headEnd) + '\n' +
      ascii(u, Math.max(0, videoStart - 131072), Math.min(n, videoStart + 2048)) + '\n' +
      ascii(u, Math.max(0, limit - 65536), Math.min(n, limit + 128)) + '\n' +
      String(name || '');
    txt = txt.replace(/xmlns(?::[\w.-]+)?\s*=\s*(?:"[^"]*"|'[^']*')/gi, ' ').replace(/\0/g, ' ').toLowerCase();
    var nameLow = String(name || '').toLowerCase();
    if (flags && flags.nubia) return 'nubia';
    if (flags && flags.samsung) return 'samsung';
    if (meta && meta.vendorHint) return meta.vendorHint;
    if (/(cameralbum!|opcamera:|oplus_|olive_|oneplus|realme|coloros)/i.test(txt)) return 'oppo';
    if (/(mzcamera|meizu|flyme)/i.test(txt)) return 'meizu';
    if (/(vcamera|(?:^|[^a-z0-9])vivo(?:[^a-z0-9]|$)|iqoo|originos|funtouch)/i.test(txt)) return 'vivo';
    if (/(?:^|[^a-z0-9])honor(?:[^a-z0-9]|$)|magicos/i.test(txt)) return 'honor';
    if (/(?:^|[^a-z0-9])huawei(?:[^a-z0-9]|$)|harmonyos|emui|movingphoto/i.test(txt)) return 'huawei';
    if (/(xiaomi|redmi|hyperos|miui)/i.test(txt) || /^mvimg_/i.test(nameLow)) return 'xiaomi';
    if (/(samsung|galaxy)/i.test(txt)) return 'samsung';
    if (/(?:^|[^a-z0-9])pixel(?:[^a-z0-9]|$)|google pixel|pixel\b/i.test(txt) || /^pxl_/i.test(nameLow)) return 'google';
    if (flags && flags.honorTail) return 'hm';
    if (flags && flags.oppoFooter) return 'oppo';
    if (meta && meta.hasMicroVideo) return /^mvimg_/i.test(nameLow) ? 'xiaomi' : 'google';
    return 'android';
  }

  function validVideoAt(u, start, limit, meta, minStart) {
    if (start < minStart || start + 64 > limit) return null;
    var brand = isoBrand(u, start);
    if (!brand) return null;
    if (start + 4 > u.length) return null;
    var chain = isoBoxChain(u, start, limit);
    if (chain.count < 2 || chain.end - start < 1024) return null;
    if (!chain.types.mdat && !chain.types.moov && !chain.types.moof) return null;
    var end = chain.end;
    // 若 XMP 给出了视频长度，可用来裁掉个别没有按盒长封口的尾部数据；仅在明显更短且合理时裁剪
    var knownLen = (meta && (meta.motionPhotoLength || meta.microVideoOffset || meta.videoLength)) || 0;
    if (knownLen > 0 && start + knownLen > start + 512 && start + knownLen < end) end = start + knownLen;
    if (end - start < 1024) return null;
    return { start: start, end: end, brand: brand, chain: chain };
  }

  /* 检测单文件内嵌的动态照片视频 */
  function detect(u, ext, name) {
    if (!u || u.length < 2048) return null;
    var n = u.length;
    var isJpeg = u[0] === 0xFF && u[1] === 0xD8;
    var isHeif = isHeifBytes(u);
    if (!isJpeg && !isHeif) return null;
    var jpegEnd = isJpeg ? findJpegEnd(u) : 0;
    var minStart = isJpeg ? Math.max(jpegEnd || 2048, 16) : 16;
    var meta = parseXmpMeta(extractXmp(u));
    var samsungEnd = findSamsungTrailerStart(u);
    var limit = samsungEnd > 0 ? samsungEnd : n;
    if (limit - minStart < 1024) return null;

    var candidates = [];
    function tryCand(start) {
      var c = validVideoAt(u, start, limit, meta, minStart);
      if (c) candidates.push(c);
      return c;
    }

    // 1) HEIC / AVIF：优先沿主图顶层 box 链找第二个 ftyp
    if (isHeif) {
      var topStart = findHeifVideoStart(u, limit);
      if (topStart > 0) tryCand(topStart);
    }
    // 2) XMP 给出的偏移（从文件 / 视频区末尾倒推）
    if (meta.microVideoOffset > 0) {
      tryCand(n - meta.microVideoOffset);
      tryCand(limit - meta.microVideoOffset);
    }
    if (meta.motionPhotoLength > 0) {
      tryCand(n - meta.motionPhotoLength);
      tryCand(limit - meta.motionPhotoLength);
    }
    // 3) 扫描 ftyp + 校验合法 ISO BMFF 顶层盒链
    var idx = minStart;
    while (idx < limit - 12) {
      var f = u.indexOf(0x66, idx);
      if (f < 0 || f + 4 > limit) break;
      idx = f + 1;
      if (u[f + 1] !== 0x74 || u[f + 2] !== 0x79 || u[f + 3] !== 0x70) continue;
      var b = f - 4;
      if (b < minStart) continue;
      var size = u32be(u, b);
      if (size < 8 || size > 4096) continue;
      var brand = ascii(u, f + 4, f + 8);
      if (!/^[\x20-\x7e]{4}$/.test(brand)) continue;
      var c = validVideoAt(u, b, limit, meta, minStart);
      if (c) {
        var dup = candidates.some(function (x) { return x.start === c.start && x.end === c.end; });
        if (!dup) candidates.push(c);
        if (c.end > idx) idx = c.end - 1;
      }
    }
    if (!candidates.length) return null;
    candidates.sort(function (a, b) { return (b.end - b.start) - (a.end - a.start); });
    var best = candidates[0];

    var flags = {
      samsung: samsungEnd > 0,
      nubia: hasNubiaMagic(u),
      honorTail: hasHonorTail(u),
      oppoFooter: ascii(u, Math.max(0, n - 32), n).indexOf('cameralbum!') >= 0
    };
    var vendor = detectVendor(u, best.start, limit, name, meta, flags);
    var v = VENDORS[vendor] || VENDORS.android;
    var imgTag = imageTag(ext, isHeif ? ascii(u, 8, 12) : '');
    var mime = best.brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
    var imageEnd = isHeif ? best.start : (jpegEnd || best.start);
    return {
      type: 'embedded',
      vendor: vendor,
      vendorName: v.name,
      label: v.label,
      format: imgTag + ' 内嵌 ' + (mime === 'video/quicktime' ? 'MOV' : 'MP4'),
      mime: mime,
      brand: best.brand,
      start: best.start,
      end: best.end,
      offset: best.start,
      length: best.end - best.start,
      imageEnd: imageEnd,
      protocol: flags.samsung ? 'samsung-sef' : (meta.microVideoOffset ? 'microvideo' : (meta.motionPhotoLength ? 'android-motionphoto' : 'embedded-mp4')),
      vendorHint: meta.vendorHint || ''
    };
  }

  return {
    VENDORS: VENDORS,
    pairMeta: pairMeta,
    detect: detect,
    extractXmp: extractXmp,
    parseXmpMeta: parseXmpMeta,
    findJpegEnd: findJpegEnd,
    findSamsungTrailerStart: findSamsungTrailerStart,
    isHeifBytes: isHeifBytes
  };
});
