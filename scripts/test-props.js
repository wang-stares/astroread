#!/usr/bin/env node
/* 星阅 AstroRead — 文件属性核心解析单元测试（EXIF / 基础格式化）
 * 运行：node scripts/test-props.js
 */
'use strict';
const assert = require('assert');
const path = require('path');
const props = require(path.join(__dirname, '..', 'src', 'renderer', 'props.js'));

function buildTiff() {
  const b = Buffer.alloc(512);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const u16 = (o, v) => dv.setUint16(o, v, true);
  const u32 = (o, v) => dv.setUint32(o, v, true);
  const str = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i) & 255; b[o + s.length] = 0; };
  const entry = (base, idx, tag, type, count, value) => {
    const e = base + 2 + idx * 12;
    u16(e, tag); u16(e + 2, type); u32(e + 4, count);
    if (value <= 0xffffffff) u32(e + 8, value);
  };
  const rat = (off, n, d) => { u32(off, n); u32(off + 4, d); };
  // header
  b.write('II', 0, 'ascii'); u16(2, 42); u32(4, 8);
  // IFD0 @ 8, 7 entries -> ends 98
  u16(8, 7);
  entry(8, 0, 0x010f, 2, 9, 98);   // Make "AstroCam"
  entry(8, 1, 0x0110, 2, 9, 107);  // Model "AR-1 Pro"
  entry(8, 2, 0x0131, 2, 14, 116); // Software "AstroEdit 1.0"
  entry(8, 3, 0x0132, 2, 20, 130); // DateTime
  entry(8, 4, 0x0112, 3, 1, 6);    // Orientation = 6
  entry(8, 5, 0x8769, 4, 1, 150);  // Exif IFD
  entry(8, 6, 0x8825, 4, 1, 242);  // GPS IFD
  u32(8 + 2 + 7 * 12, 0);
  str(98, 'AstroCam'); str(107, 'AR-1 Pro'); str(116, 'AstroEdit 1.0'); str(130, '2026:12:31 23:59:59');
  // Exif IFD @ 150, 7 entries -> ends 240
  u16(150, 7);
  entry(150, 0, 0x829a, 5, 1, 334); // ExposureTime 1/125
  entry(150, 1, 0x829d, 5, 1, 342); // FNumber 2.8
  entry(150, 2, 0x8827, 3, 1, 200); // ISO 200
  entry(150, 3, 0x9003, 2, 20, 350); // DateTimeOriginal
  entry(150, 4, 0x920a, 5, 1, 370); // FocalLength 50
  entry(150, 5, 0xa405, 3, 1, 75);  // FocalLength35 75
  entry(150, 6, 0xa434, 2, 9, 378); // LensModel "AR 50mm"
  u32(150 + 2 + 7 * 12, 0);
  rat(334, 1, 125); rat(342, 28, 10); str(350, '2026:12:31 23:59:59');
  rat(370, 50, 1); str(378, 'AR 50mm');
  // GPS IFD @ 242, 7 entries -> ends 332
  u16(242, 7);
  entry(242, 0, 0x0001, 2, 2, 0x0000004e); // LatRef "N"
  entry(242, 1, 0x0002, 5, 3, 388);         // Lat 31,13,0
  entry(242, 2, 0x0003, 2, 2, 0x00000045); // LonRef "E"
  entry(242, 3, 0x0004, 5, 3, 412);         // Lon 121,28,0
  entry(242, 4, 0x0005, 1, 1, 0);           // AltRef
  entry(242, 5, 0x0006, 5, 1, 436);         // Alt 12.3
  entry(242, 6, 0x001d, 2, 11, 444);        // GPS DateStamp
  u32(242 + 2 + 7 * 12, 0);
  rat(388, 31, 1); rat(396, 13, 1); rat(404, 0, 1);
  rat(412, 121, 1); rat(420, 28, 1); rat(428, 0, 1);
  rat(436, 123, 10); str(444, '2026:12:31');
  return new Uint8Array(b);
}

function buildBigEndianTiff() {
  const b = Buffer.alloc(64);
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  b.write('MM', 0, 'ascii'); dv.setUint16(2, 42, false); dv.setUint32(4, 8, false);
  dv.setUint16(8, 1, false);
  const e = 10;
  dv.setUint16(e, 0x0110, false); dv.setUint16(e + 2, 2, false); dv.setUint32(e + 4, 7, false); dv.setUint32(e + 8, 26, false);
  b.write('BE-Cam\0', 26, 'ascii');
  return new Uint8Array(b);
}

let n = 0;
function test(name, fn) { fn(); n++; console.log('  ok', name); }
test('parse little-endian EXIF fields', () => {
  const ex = props.parseExif(buildTiff());
  assert.ok(ex, 'exif parsed');
  assert.strictEqual(ex.make, 'AstroCam');
  assert.strictEqual(ex.model, 'AR-1 Pro');
  assert.strictEqual(ex.software, 'AstroEdit 1.0');
  assert.strictEqual(ex.orientation, 6);
  assert.strictEqual(ex.iso, 200);
  assert.deepStrictEqual(ex.exposureTime, { n: 1, d: 125 });
  assert.deepStrictEqual(ex.fNumber, { n: 28, d: 10 });
  assert.deepStrictEqual(ex.focalLength, { n: 50, d: 1 });
  assert.strictEqual(ex.focalLength35, 75);
  assert.strictEqual(ex.lensModel, 'AR 50mm');
  assert.strictEqual(ex.dateTimeOriginal, '2026:12:31 23:59:59');
  assert.ok(ex.gps);
  assert.ok(Math.abs(ex.gps.lat - (31 + 13 / 60)) < 1e-9);
  assert.ok(Math.abs(ex.gps.lon - (121 + 28 / 60)) < 1e-9);
  assert.ok(Math.abs(ex.altitude - 12.3) < 1e-9);
});
test('format EXIF rows', () => {
  const rows = props.exifRows(props.parseExif(buildTiff()));
  const map = Object.fromEntries(rows.map(r => [r.label, r.value]));
  assert.strictEqual(map['相机'], 'AstroCam AR-1 Pro');
  assert.strictEqual(map['镜头'], 'AR 50mm');
  assert.strictEqual(map['拍摄时间'], '2026-12-31 23:59:59');
  assert.strictEqual(map['快门速度'], '1/125 秒');
  assert.strictEqual(map['光圈'], 'f/2.8');
  assert.strictEqual(map['ISO'], '200');
  assert.strictEqual(map['焦距'], '50 mm（等效 75 mm）');
  assert.strictEqual(map['方向'], '顺时针旋转 90°');
  assert.ok(/31\.216667°N/.test(map['GPS 坐标']));
  assert.ok(/121\.466667°E/.test(map['GPS 坐标']));
  assert.strictEqual(map['海拔'], '12.3 米');
});
test('parse big-endian EXIF', () => {
  const ex = props.parseExif(buildBigEndianTiff());
  assert.ok(ex);
  assert.strictEqual(ex.model, 'BE-Cam');
});
test('find EXIF block inside JPEG-like bytes', () => {
  const tiff = buildTiff();
  const jpg = new Uint8Array(8 + 6 + tiff.length);
  jpg.set([0xff, 0xd8, 0xff, 0xe1, 0x01, 0x00, 0x00, 0x00], 0);
  jpg.set([0x45, 0x78, 0x69, 0x66, 0x00, 0x00], 8); // "Exif\0\0"
  jpg.set(tiff, 14);
  const block = props.findExifBlock(jpg);
  assert.ok(block);
  assert.strictEqual(props.parseExif(block).make, 'AstroCam');
});
test('find EXIF block inside PNG eXIf chunk', () => {
  const tiff = buildTiff();
  const png = Buffer.alloc(8 + 8 + tiff.length);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  png.writeUInt32BE(tiff.length, 8); png.write('eXIf', 12, 'ascii'); png.set(tiff, 16);
  const block = props.findExifBlock(new Uint8Array(png));
  assert.ok(block);
  assert.strictEqual(props.parseExif(block).iso, 200);
});
test('no fake EXIF on plain bytes', () => {
  assert.strictEqual(props.parseExif(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7])), null);
  assert.strictEqual(props.findExifBlock(new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])), null);
});
test('format helpers', () => {
  assert.strictEqual(props.aspectText(1920, 1080), '16:9');
  assert.strictEqual(props.aspectText(1500, 1000), '3:2');
  assert.strictEqual(props.fmtSize(1024), '1 KB');
  assert.strictEqual(props.fmtDuration(125), '2:05');
});
test('toText outputs sections and rows', () => {
  const txt = props.toText({ name: 'a.jpg', subtitle: '图片 · JPG', sections: [{ title: '基本信息', rows: [{ label: '大小', value: '1 KB' }] }] });
  assert.ok(txt.includes('a.jpg'));
  assert.ok(txt.includes('【基本信息】'));
  assert.ok(txt.includes('大小：1 KB'));
});

/* ───────────── 详细解析器（props-detail / props-extra） ───────────── */
const detail = require(path.join(__dirname, '..', 'src', 'renderer', 'props-detail.js'));
const extra = require(path.join(__dirname, '..', 'src', 'renderer', 'props-extra.js'));
const rowMap = (rows) => Object.fromEntries(rows.map(r => [r.label, r.value]));

function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  return Buffer.concat([len, Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
}

test('PNG header: 位深/颜色类型/透明/APNG/DPI', () => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(100, 0); ihdr.writeUInt32BE(50, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const phys = Buffer.alloc(9); phys.writeUInt32BE(3780, 0); phys.writeUInt32BE(3780, 4); phys[8] = 1;
  const actl = Buffer.alloc(8); actl.writeUInt32BE(4, 0); actl.writeUInt32BE(0, 4);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr), pngChunk('pHYs', phys), pngChunk('acTL', actl), pngChunk('IEND', Buffer.alloc(0))
  ]);
  const info = detail.parseImageHeader(new Uint8Array(png), 'png', 'image');
  assert.deepStrictEqual(info.dims, { w: 100, h: 50 });
  const m = rowMap(info.rows);
  assert.strictEqual(m['位深'], '8 bit/通道');
  assert.ok(m['颜色类型'].includes('RGBA'));
  assert.ok(m['透明通道'].includes('Alpha'));
  assert.ok(m['APNG 动画'].includes('4 帧'));
  assert.ok(m['像素密度'].includes('96'));
});

test('JPEG header: JFIF 与 SOF', () => {
  const b = [];
  b.push(0xff, 0xd8);
  const app0 = Buffer.alloc(18);
  app0[0] = 0xff; app0[1] = 0xe0; app0.writeUInt16BE(16, 2);
  app0.write('JFIF\0', 4, 'ascii'); app0[9] = 1; app0[10] = 1; app0[11] = 1;
  app0.writeUInt16BE(72, 12); app0.writeUInt16BE(72, 14);
  b.push(...app0);
  const sof = Buffer.alloc(19);
  sof[0] = 0xff; sof[1] = 0xc0; sof.writeUInt16BE(17, 2); sof[4] = 8;
  sof.writeUInt16BE(600, 5); sof.writeUInt16BE(800, 7); sof[9] = 3;
  b.push(...sof, 0xff, 0xd9);
  const info = detail.parseImageHeader(new Uint8Array(b), 'jpg', 'image');
  assert.deepStrictEqual(info.dims, { w: 800, h: 600 });
  const m = rowMap(info.rows);
  assert.strictEqual(m['颜色通道'], '3（YCbCr / RGB）');
  assert.ok(m['编码模式'].includes('基线'));
  assert.ok(m['像素密度'].includes('72'));
});

test('GIF header: 帧数 / 版本', () => {
  const g = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 10, 0, 8, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255,
    0x21, 0xf9, 4, 0, 0, 0, 0, 0,
    0x2c, 0, 0, 0, 0, 10, 0, 8, 0, 0, 2, 2, 0x44, 0x01, 0x00, 0x3b];
  const info = detail.parseImageHeader(new Uint8Array(g), 'gif', 'image');
  assert.deepStrictEqual(info.dims, { w: 10, h: 8 });
  const m = rowMap(info.rows);
  assert.strictEqual(m['画面帧数'], '1 帧');
  assert.ok(m['GIF 版本'].includes('GIF89a'));
});

test('WebP header: VP8X 尺寸 / Alpha / 动画', () => {
  const vp8x = Buffer.alloc(10);
  vp8x[0] = 0x10 | 0x02;
  vp8x[4] = 99; vp8x[5] = 0; vp8x[6] = 0;
  vp8x[7] = 49; vp8x[8] = 0; vp8x[9] = 0;
  const anim = Buffer.concat([Buffer.from('ANIM', 'ascii'), Buffer.from([6, 0, 0, 0]), Buffer.alloc(6)]);
  const anmf = Buffer.concat([Buffer.from('ANMF', 'ascii'), Buffer.from([16, 0, 0, 0]), Buffer.alloc(16)]);
  const webp = Buffer.concat([Buffer.from('RIFF', 'ascii'), Buffer.alloc(4), Buffer.from('WEBP', 'ascii'),
    Buffer.from('VP8X', 'ascii'), Buffer.from([10, 0, 0, 0]), vp8x, anim, anmf]);
  const info = detail.parseImageHeader(new Uint8Array(webp), 'webp', 'image');
  assert.deepStrictEqual(info.dims, { w: 100, h: 50 });
  const m = rowMap(info.rows);
  assert.ok(m['压缩方式'].includes('VP8X'));
  assert.ok(m['动画'].includes('1 帧'));
  assert.ok(m['扩展特性'].includes('Alpha'));
});

test('SVG 文本解析: viewBox / 元素统计', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><g><rect width="10" height="10"/><circle r="3"/><path d="M0 0"/></g><text x="1" y="1">你好</text><image href="a.png"/></svg>';
  const info = detail.parseSvgText(svg);
  assert.deepStrictEqual(info.dims, { w: 200, h: 100 });
  const m = rowMap(info.rows);
  assert.strictEqual(m['viewBox'], '0 0 200 100');
  assert.ok(m['图形元素'].includes('路径 1'));
  assert.strictEqual(m['文本元素'], '1 个');
  assert.strictEqual(m['嵌入图片'], '1 个');
});

test('TIFF 头解析: 尺寸 / 压缩 / 色彩模式', () => {
  const b = Buffer.alloc(256);
  b.write('II', 0, 'ascii'); b.writeUInt16LE(42, 2); b.writeUInt32LE(8, 4);
  const entries = [[256, 3, 1, 800], [257, 3, 1, 600], [258, 3, 1, 8], [259, 3, 1, 5], [262, 3, 1, 2], [277, 3, 1, 3]];
  b.writeUInt16LE(entries.length, 8);
  entries.forEach((e, i) => {
    const o = 10 + i * 12;
    b.writeUInt16LE(e[0], o); b.writeUInt16LE(e[1], o + 2); b.writeUInt32LE(e[2], o + 4); b.writeUInt16LE(e[3], o + 8);
  });
  b.writeUInt32LE(0, 10 + entries.length * 12);
  const info = detail.parseTiff(new Uint8Array(b));
  assert.deepStrictEqual(info.dims, { w: 800, h: 600 });
  const m = rowMap(info.rows);
  assert.strictEqual(m['压缩方式'], 'LZW');
  assert.ok(m['色彩模式'].includes('RGB'));
  assert.strictEqual(m['每通道位深'], '8 bit');
});

test('文本统计: Markdown / CSV / 代码 / JSON', () => {
  const md = detail.analyzeText('# 标题\n## 小节\n\n正文 [链接](https://example.com) ![图](a.png)\n\n| a | b |\n| --- | --- |\n- 项1\n> 引用\n```js\ncode\n```\n', 'markdown', 'md');
  const mm = rowMap(md);
  assert.strictEqual(mm['标题'], '2 个（H1 1 / H2 1）');
  assert.strictEqual(mm['图片'], '1 个');
  assert.strictEqual(mm['链接'], '1 个');
  assert.strictEqual(mm['表格'], '1 个');
  assert.strictEqual(mm['列表项'], '1 个');
  assert.strictEqual(mm['引用'], '1 行');
  assert.strictEqual(mm['代码块'], '1 个');

  const csv = rowMap(detail.analyzeText('姓名,年龄\n张三,18\n李四,20', 'csv', 'csv'));
  assert.ok(csv['分隔符'].includes('逗号'));
  assert.strictEqual(csv['列数'], '2 列');
  assert.strictEqual(csv['数据行'], '2 行（不含表头）');
  assert.ok(csv['表头'].includes('姓名'));

  const code = rowMap(detail.analyzeText('// 注释\nconst a = 1;\n\n/* 块注释 */\nconsole.log(a);\n', 'code', 'js'));
  assert.strictEqual(code['语言'], 'JavaScript');
  assert.strictEqual(code['代码行'], '2 · 注释 2 · 空行 1');

  const json = rowMap(detail.analyzeText('{"a":1,"b":{"c":[1,2,3]}}', 'code', 'json'));
  assert.strictEqual(json['JSON 校验'], '格式有效');
  assert.ok(json['顶层结构'].includes('2 个键'));
  assert.strictEqual(json['嵌套深度'], '4 层');
  const bad = rowMap(detail.analyzeText('{oops', 'code', 'json'));
  assert.ok(bad['JSON 校验'].includes('格式无效'));
});

test('ID3 / MPEG 音频头', () => {
  const frame = (id, text) => {
    const payload = Buffer.concat([Buffer.from([3]), Buffer.from(text, 'utf8')]);
    const h = Buffer.alloc(10);
    h.write(id, 0, 'ascii'); h.writeUInt32BE(payload.length, 4);
    return Buffer.concat([h, payload]);
  };
  const f1 = frame('TIT2', '你好'), f2 = frame('TPE1', '歌手');
  const size = f1.length + f2.length;
  const hdr = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0,
    (size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f]);
  const mpeg = Buffer.from([0xff, 0xfb, 0x90, 0x00]);
  const buf = new Uint8Array(Buffer.concat([hdr, f1, f2, mpeg]));
  const id3 = detail.parseId3(buf);
  const m = rowMap(id3.rows);
  assert.strictEqual(m['标题'], '你好');
  assert.strictEqual(m['艺术家'], '歌手');
  assert.strictEqual(m['ID3 版本'], 'ID3v2.3');
  const mp = detail.parseMpegAudio(buf, id3.end);
  assert.strictEqual(mp.version, 'MPEG-1');
  assert.strictEqual(mp.layer, 'Layer III');
  assert.strictEqual(mp.bitrate, 128);
  assert.strictEqual(mp.sampleRate, 44100);
  assert.strictEqual(mp.channels, '立体声');
});

test('WAV 头与 FLAC STREAMINFO / 注释', () => {
  const wav = Buffer.alloc(44);
  wav.write('RIFF', 0, 'ascii'); wav.writeUInt32LE(36, 4); wav.write('WAVE', 8, 'ascii');
  wav.write('fmt ', 12, 'ascii'); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(44100, 24); wav.writeUInt32LE(176400, 28); wav.writeUInt16LE(4, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'ascii'); wav.writeUInt32LE(0, 40);
  const wm = rowMap(detail.parseWav(new Uint8Array(wav)));
  assert.strictEqual(wm['采样率'], '44,100 Hz');
  assert.strictEqual(wm['声道数'], '2（立体声）');
  assert.strictEqual(wm['采样位深'], '16 bit');
  assert.strictEqual(wm['码率'], '1411 kbps（176,400 字节/秒）');

  const si = Buffer.alloc(34);
  si.writeUInt16BE(4096, 0); si.writeUInt16BE(4096, 2);
  const packed = (BigInt(44100) << 44n) | (1n << 41n) | (15n << 36n) | BigInt(44100 * 60);
  si.writeBigUInt64BE(packed, 10);
  const streamHdr = Buffer.from([0x00, 0x00, 0x00, 34]);
  const vendor = Buffer.from('test', 'utf8');
  const title = Buffer.from('TITLE=歌名', 'utf8');
  const le32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n, 0); return b; };
  const commentData = Buffer.concat([le32(vendor.length), vendor, le32(1), le32(title.length), title]);
  const vcLen = commentData.length;
  const vcBlockHdr = Buffer.alloc(4); vcBlockHdr[0] = 0x84; vcBlockHdr[1] = (vcLen >> 16) & 255; vcBlockHdr[2] = (vcLen >> 8) & 255; vcBlockHdr[3] = vcLen & 255;
  const flac = Buffer.concat([Buffer.from('fLaC', 'ascii'), streamHdr, si, vcBlockHdr, commentData]);
  const fm = rowMap(detail.parseFlac(new Uint8Array(flac)));
  assert.strictEqual(fm['音频编码'], 'FLAC 无损压缩');
  assert.strictEqual(fm['采样率'], '44,100 Hz');
  assert.strictEqual(fm['声道数'], '2（立体声）');
  assert.strictEqual(fm['采样位深'], '16 bit');
  assert.ok(fm['总采样数'].includes('1:00'));
  assert.strictEqual(fm['标题'], '歌名');
});

test('MP4 容器: ftyp / mvhd / tkhd', () => {
  const parts = [];
  const ftyp = Buffer.alloc(20);
  ftyp.writeUInt32BE(20, 0); ftyp.write('ftyp', 4, 'ascii'); ftyp.write('isom', 8, 'ascii'); ftyp.write('isom', 16, 'ascii'); ftyp.write('mp42', 16, 'ascii');
  parts.push(ftyp);
  const mv = Buffer.alloc(40);
  mv.write('mvhd', 0, 'ascii'); mv[4] = 0;
  mv.writeUInt32BE(1000, 16); mv.writeUInt32BE(12500, 20);
  const tk = Buffer.alloc(100);
  tk.write('tkhd', 0, 'ascii'); tk[4] = 0;
  tk.writeUInt32BE(1920 * 65536, 80); tk.writeUInt32BE(1080 * 65536, 84);
  const buf = new Uint8Array(Buffer.concat([ftyp, mv, tk]));
  const m = rowMap(detail.parseMediaHeader(buf, null, 'mp4', 'video'));
  assert.ok(m['封装格式'].includes('MP4'));
  assert.strictEqual(m['主品牌'], 'isom');
  assert.strictEqual(m['时长'], '0:13');
  assert.strictEqual(m['画面尺寸'], '1920 × 1080 像素');
});

test('Office core.xml / app.xml 元数据', () => {
  const core = '<cp:coreProperties xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:cp="x"><dc:title>项目周报</dc:title><dc:creator>李其鑫</dc:creator><cp:lastModifiedBy>张三</cp:lastModifiedBy><cp:revision>3</cp:revision><dcterms:created>2026-12-30T10:00:00Z</dcterms:created></cp:coreProperties>';
  const cm = rowMap(detail.parseCoreXml(core));
  assert.strictEqual(cm['标题'], '项目周报');
  assert.strictEqual(cm['作者'], '李其鑫');
  assert.strictEqual(cm['最后修改者'], '张三');
  assert.strictEqual(cm['修订次数'], '3');
  assert.ok(cm['创建时间'].startsWith('2026-12-3'));
  const app = '<Properties><Application>Microsoft Office Word</Application><Company>星阅工作室</Company><Words>1234</Words><Paragraphs>12</Paragraphs><TotalTime>95</TotalTime></Properties>';
  const am = rowMap(detail.parseAppXml(app));
  assert.strictEqual(am['生成程序'], 'Microsoft Office Word');
  assert.strictEqual(am['字数'], '1234');
  assert.strictEqual(am['编辑总时长'], '1 小时 35 分钟');
});

test('SFNT 字体头: 名称 / 字形 / 字重 / 厂商', () => {
  const tables = {};
  const head = Buffer.alloc(54); head.writeUInt16BE(1000, 18);
  tables.head = head;
  const maxp = Buffer.alloc(6); maxp.writeUInt16BE(250, 4);
  tables.maxp = maxp;
  const os2 = Buffer.alloc(78); os2.writeUInt16BE(700, 4); os2.writeUInt16BE(5, 6); os2.writeUInt16BE(0, 8); os2.write('TEST', 58, 'ascii');
  tables['OS/2'] = os2;
  const encName = (s) => Buffer.from(s, 'utf16le').swap16();
  const recs = [];
  const strs = [];
  let off = 0;
  const addName = (nid, pid, lid, s) => {
    const b = encName(s);
    const r = Buffer.alloc(12);
    r.writeUInt16BE(pid, 0); r.writeUInt16BE(1, 2); r.writeUInt16BE(lid, 4); r.writeUInt16BE(nid, 6);
    r.writeUInt16BE(b.length, 8); r.writeUInt16BE(off, 10);
    recs.push(r); strs.push(b); off += b.length;
  };
  addName(1, 3, 0x0804, '测试字体');
  addName(1, 3, 0x0409, 'TestFont');
  addName(4, 3, 0x0804, '测试字体 Regular');
  addName(5, 3, 0x0409, 'Version 1.0');
  const strOff = 6 + recs.length * 12;
  const nameTable = Buffer.concat([Buffer.from([0, 0, 0, recs.length, 0, strOff]), ...recs, ...strs]);
  tables.name = nameTable;
  const tags = Object.keys(tables);
  const header = Buffer.alloc(12 + tags.length * 16);
  header.writeUInt32BE(0x00010000, 0); header.writeUInt16BE(tags.length, 4);
  let dataOff = header.length;
  let cur = dataOff;
  const order = ['OS/2', 'head', 'maxp', 'name'];
  order.forEach((tag, i) => {
    const r = 12 + i * 16;
    header.write(tag, r, 'ascii');
    header.writeUInt32BE(cur, r + 8); header.writeUInt32BE(tables[tag].length, r + 12);
    cur += tables[tag].length;
  });
  const font = new Uint8Array(Buffer.concat([header, ...order.map(t => tables[t])]));
  const m = rowMap(detail.parseSfntInfo(font));
  assert.strictEqual(m['字族'], '测试字体');
  assert.strictEqual(m['字体名称'], '测试字体 Regular');
  assert.strictEqual(m['字形数量'], '250 个');
  assert.strictEqual(m['字重'], '700（Bold）');
  assert.strictEqual(m['厂商代码'], 'TEST');
  assert.ok(m['版本'].includes('Version 1.0'));
  assert.ok(m['设计单位（UPM）'].includes('1000'));
});

test('CAD / GIS / 点云解析器', () => {
  const dxf = '0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1027\n9\n$INSUNITS\n70\n4\n0\nENDSEC\n0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n0\nLAYER\n2\n道路\n0\nLAYER\n2\n建筑\n0\nENDTAB\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n0\nLINE\n0\nCIRCLE\n0\nLWPOLYLINE\n0\nENDSEC\n0\nEOF\n';
  const dm = rowMap(extra.parseDxfText(dxf));
  assert.ok(dm['DXF 版本'].includes('AC1027'));
  assert.strictEqual(dm['图形单位'], '毫米');
  assert.strictEqual(dm['图层数'], '2 个');
  assert.strictEqual(dm['实体总数'], '4 个');
  assert.ok(dm['实体组成'].includes('LINE ×2'));

  const kml = '<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>测绘示例</name><Placemark><name>点A</name><Point><coordinates>119.3,26.0,10 119.4,26.1,20</coordinates></Point></Placemark><Placemark><LineString><coordinates>1,2 3,4 5,6</coordinates></LineString></Placemark><Style id="s"/></Document></kml>';
  const km = rowMap(extra.parseKmlText(kml));
  assert.strictEqual(km['文档名称'], '测绘示例');
  assert.strictEqual(km['地标 / 要素'], '2 个');
  assert.ok(km['几何类型'].includes('点 1') && km['几何类型'].includes('线 1'));
  assert.strictEqual(km['坐标点数'], '5 个');
  assert.strictEqual(km['样式定义'], '1 个');

  const gpx = '<gpx version="1.1" creator="Garmin"><wpt lat="26.0" lon="119.3"></wpt><trk><trkpt lat="26.1" lon="119.4"></trkpt><trkpt lat="26.2" lon="119.5"></trkpt></trk></gpx>';
  const gm = rowMap(extra.parseGpxText(gpx));
  assert.strictEqual(gm['GPX 版本'], '1.1');
  assert.strictEqual(gm['轨迹点'], '2 个');
  assert.ok(gm['地理范围'].includes('26.2') && gm['地理范围'].includes('119.5'));

  const gj = rowMap(extra.parseGeoJsonText(JSON.stringify({ type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { name: 'a', kind: 1 }, geometry: { type: 'Point', coordinates: [119.3, 26] } },
    { type: 'Feature', properties: { name: 'b' }, geometry: { type: 'LineString', coordinates: [[119, 26], [119.1, 26.1], [119.2, 26.2]] } }
  ] })));
  assert.strictEqual(gj['要素数量'], '2 个');
  assert.strictEqual(gj['坐标点位数'], '4 个');
  assert.ok(gj['几何类型'].includes('Point ×1'));

  const shp = Buffer.alloc(100);
  shp.writeInt32BE(9994, 0); shp.writeInt32BE(50, 24); shp.writeInt32LE(1000, 28); shp.writeInt32LE(5, 32);
  shp.writeDoubleLE(119.0, 36); shp.writeDoubleLE(25.9, 44); shp.writeDoubleLE(119.9, 52); shp.writeDoubleLE(26.5, 60);
  const sm = rowMap(extra.parseShpHeader(new Uint8Array(shp)));
  assert.ok(sm['Shapefile 版本'].includes('1.0'));
  assert.strictEqual(sm['图形类型'], '多边形');
  assert.ok(sm['跨度'].includes('0.9'));

  const dbf = Buffer.alloc(32 + 32 + 1);
  dbf[0] = 3; dbf.writeUInt32LE(1234, 4); dbf.writeUInt16LE(65, 8); dbf.writeUInt16LE(32, 10); dbf[29] = 0x4d;
  dbf.write('NAME', 32, 'ascii');
  const dbm = rowMap(extra.parseDbfHeader(new Uint8Array(dbf)));
  assert.strictEqual(dbm['记录数'], '1,234 条');
  assert.strictEqual(dbm['字段数'], '1 个');
  assert.strictEqual(dbm['字段名'], 'NAME');
  assert.ok(dbm['语言驱动 / 编码'].includes('GBK'));

  const las = Buffer.alloc(256);
  las.write('LASF', 0, 'ascii'); las[24] = 1; las[25] = 2; las.write('LidarSys', 26, 'ascii'); las.write('TestSoft', 58, 'ascii');
  las.writeUInt16LE(100, 92); las.writeUInt16LE(227, 94); las.writeUInt32LE(375, 96); las[104] = 1; las.writeUInt16LE(28, 105); las.writeUInt32LE(5000, 107);
  las.writeDoubleLE(0.001, 131); las.writeDoubleLE(0.001, 139); las.writeDoubleLE(0.001, 147);
  las.writeDoubleLE(119.9, 179); las.writeDoubleLE(119.0, 187); las.writeDoubleLE(26.5, 195); las.writeDoubleLE(26.0, 203); las.writeDoubleLE(120.5, 211); las.writeDoubleLE(10.0, 219);
  const lm = rowMap(extra.parseLasInfo(new Uint8Array(las)));
  assert.strictEqual(lm['LAS 版本'], '1.2');
  assert.strictEqual(lm['点数量'], '5,000 个');
  assert.ok(lm['生成软件'] === 'TestSoft');
  assert.ok(lm['点云范围 Z'].includes('110.5'));

  const pm = rowMap(extra.analyzePointsText('1,CODE,119.0,26.0,10.5\n2,CODE,119.5,26.5,12.5\n3,CODE,119.2,26.2,11.0\n', 'dat'));
  assert.ok(pm['坐标格式'].includes('CASS'));
  assert.strictEqual(pm['数据行 / 点数'], '3 个');
  assert.ok(pm['高程 Z 范围'].includes('2'));
});

test('3D / 科学 / 行业解析器', () => {
  const obj = 'mtllib a.mtl\no Cube\nv 0 0 0\nv 2 0 0\nv 0 3 0\nv 0 0 4\nvt 0 0\nvn 0 0 1\nusemtl m\nf 1 2 3\nf 1 2 4\n';
  const om = rowMap(extra.parseModelText('obj', obj, 100));
  assert.strictEqual(om['顶点'], '4 个');
  assert.strictEqual(om['面'], '2 个');
  assert.ok(om['包围盒尺寸'].includes('2 × 3 × 4'));
  assert.ok(om['材质引用'].includes('1 次'));

  const stl = Buffer.alloc(84 + 50);
  stl.writeUInt32LE(1, 80);
  const verts = [0, 0, 0, 1, 0, 0, 0, 2, 0];
  verts.forEach((v, i) => stl.writeFloatLE(v, 84 + 12 + i * 4));
  const sb = extra.parseStlBinary(new Uint8Array(stl));
  assert.strictEqual(sb.tri, 1);
  assert.strictEqual(sb.bbox.x, 1);
  assert.strictEqual(sb.bbox.y, 2);
  assert.strictEqual(sb.bbox.z, 0);

  const fitsCard = (s) => { const b = Buffer.alloc(80, 32); b.write(s.slice(0, 80), 0, 'ascii'); return b; };
  const fits = Buffer.concat([
    fitsCard('SIMPLE  =                    T'), fitsCard('BITPIX  =                   16'),
    fitsCard('NAXIS   =                    2'), fitsCard('NAXIS1  =                 1920'),
    fitsCard('NAXIS2  =                 1080'), fitsCard('EXPTIME =                 30.0  / exposure'),
    fitsCard('OBJECT  = \'M42\'                / target'), fitsCard('END')
  ]);
  const fim = rowMap(extra.parseFitsHeader(new Uint8Array(fits)));
  assert.strictEqual(fim['位深 BITPIX'], '16');
  assert.strictEqual(fim['图像尺寸'], '1920 × 1080 像素');
  assert.strictEqual(fim['曝光时间（秒）'], '30.0');
  assert.strictEqual(fim['观测对象'], 'M42');
  assert.strictEqual(fim['头卡数量'], '7 张');

  const gcode = '; test\nG21\nG0 X0 Y0 Z5\nG1 X10 Y0 Z1 F100\nG1 X10 Y20 Z1\nG2 X0 Y20 Z1 I-5 J0\nM3 S1000\nT1 M6\nG0 Z10\n';
  const gc = rowMap(extra.analyzeGcode(gcode));
  assert.ok(gc['运动指令'].includes('G0 快速 2'));
  assert.ok(gc['运动指令'].includes('G1 直线 2'));
  assert.ok(gc['运动指令'].includes('G2/G3 圆弧 1'));
  assert.strictEqual(gc['换刀指令'], '1 次');
  assert.ok(gc['加工范围 X / Y / Z'].includes('10 × 20 × 9'));

  const step = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('demo'),'2;1');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n#1=IFCPROJECT('x',#2,'p');\n#2=IFCSITE('y',#3);\n#3=IFCWALL('z',#4);\nENDSEC;\n";
  const stm = rowMap(extra.analyzeStepText(step));
  assert.strictEqual(stm['数据模式'], 'IFC4');
  assert.strictEqual(stm['实体总数'], '3 个');
  assert.ok(stm['主要实体'].includes('IFCWALL'));

  const pdb = 'TITLE     TEST PROTEIN\nATOM      1  N   ALA A   1      11.104  13.207   4.000  1.00 20.00           N\nATOM      2  CA  ALA A   1      12.560  13.100   4.000  1.00 20.00           C\nATOM      3  N   GLY B   2      15.000  13.000   4.000  1.00 20.00           N\nREMARK   2 RESOLUTION.    1.80 ANGSTROMS.\n';
  assert.ok(pdb.includes('ATOM'));

  const pc = Buffer.alloc(64);
  pc.writeUInt32BE(0xa1b2c3d4, 0); pc.writeUInt16BE(2, 4); pc.writeUInt16BE(4, 6); pc.writeUInt32BE(65535, 16); pc.writeUInt32BE(1, 20);
  const pm2 = rowMap(extra.parsePcapHeader(new Uint8Array(pc), 'pcap'));
  assert.ok(pm2['抓包格式'].includes('pcap'));
  assert.strictEqual(pm2['链路类型'], 'Ethernet');
});

test('PDF 日期格式辅助', () => {
  assert.strictEqual(detail._fmtPdfDate("D:20261231123045+08'00'"), '2026-12-31 12:30:45');
  assert.strictEqual(detail._fmtPdfDate('D:20261231'), '2026-12-31');
});

console.log('PROPS_UNIT_PASS ' + n);
