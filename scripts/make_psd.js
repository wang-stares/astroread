// 用 ag-psd 生成一个带图层的 PSD 测试样本
const fs = require('fs');
const agPsd = require('ag-psd');
const w = 900, h = 600;
const data = new Uint8ClampedArray(w * h * 4);
for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
  const i = (y * w + x) * 4, t = x / w, u = y / h;
  data[i] = Math.round(24 + 180 * t * t + 40 * (1 - u));
  data[i + 1] = Math.round(32 + 70 * (1 - u) + 30 * t);
  data[i + 2] = Math.round(96 + 110 * Math.sin(Math.PI * u) + 40 * (1 - t));
  data[i + 3] = 255;
}
// 画一个太阳
const cx = w * 0.7, cy = h * 0.34, r = 60;
for (let y = Math.max(0, cy - r); y < Math.min(h, cy + r); y++) for (let x = Math.max(0, cx - r); x < Math.min(w, cx + r); x++) {
  const d = Math.hypot(x - cx, y - cy); if (d < r) { const i = (y * w + x) * 4; const a = d > r - 3 ? 0.5 : 1; data[i] = data[i] * (1 - a) + 255 * a; data[i + 1] = data[i + 1] * (1 - a) + 226 * a; data[i + 2] = data[i + 2] * (1 - a) + 160 * a; }
}
// 画一个山脉剪影
for (let x = 0; x < w; x++) {
  const top = Math.round(h * 0.66 + 40 * Math.sin(x / 90) + 25 * Math.sin(x / 31));
  for (let y = top; y < h; y++) { const i = (y * w + x) * 4; data[i] = 18; data[i + 1] = 22; data[i + 2] = 52; }
}
const psd = { width: w, height: h, imageData: { width: w, height: h, data } };
const buf = agPsd.writePsd(psd, { generateThumbnail: false, compress: false });
fs.writeFileSync(process.argv[2], Buffer.from(buf));
console.log('psd written', buf.length);
