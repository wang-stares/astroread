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
console.log('PROPS_UNIT_PASS ' + n);
