/* 星阅 AstroRead — 制造行业：G-code 数控加工路径 */
(function () {
  'use strict';
  const I = window.AstroIndustry;
  if (!I) return;
  const H = I.helpers;
  const esc = H.esc;

  function arcPoints(sx, sy, ex, ey, iVal, jVal, rVal, cw) {
    let cx, cy, radius;
    if (iVal != null || jVal != null) {
      cx = sx + (iVal || 0); cy = sy + (jVal || 0);
      radius = Math.hypot(sx - cx, sy - cy);
    } else if (rVal != null) {
      const dx = ex - sx, dy = ey - sy, d = Math.hypot(dx, dy);
      if (d < 1e-9) return null;
      const r = Math.max(Math.abs(rVal), d / 2);
      const h = Math.sqrt(Math.max(0, r * r - d * d / 4));
      const mx = (sx + ex) / 2, my = (sy + ey) / 2;
      const ux = -dy / d, uy = dx / d;
      let sign = cw ? -1 : 1;
      if (rVal < 0) sign = -sign;
      cx = mx + sign * h * ux; cy = my + sign * h * uy;
      radius = r;
    } else return null;
    if (radius < 1e-9) return null;
    const a0 = Math.atan2(sy - cy, sx - cx);
    let delta = Math.atan2(ey - cy, ex - cx) - a0;
    if (cw) { if (delta >= -1e-9) delta -= Math.PI * 2; }
    else { if (delta <= 1e-9) delta += Math.PI * 2; }
    const steps = Math.max(4, Math.ceil(Math.abs(delta) / (Math.PI / 36)));
    const pts = [];
    for (let k = 1; k <= steps; k++) {
      const a = a0 + delta * k / steps;
      pts.push({ x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) });
    }
    pts[pts.length - 1] = { x: ex, y: ey };
    return pts;
  }
  function parseGcode(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    let units = 1, abs = true, feed = 0, motion = -1, relE = false;
    const pos = { x: 0, y: 0, z: 0 };
    const segments = [];
    const feeds = [];
    let g92Seen = 0, g2g3 = 0, arcFallback = 0, lineHits = 0;
    function addSeg(x0, y0, z0, x1, y1, z1, rapid, f, lineNo) {
      const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0);
      if (len < 1e-7) return;
      segments.push({ x0: x0, y0: y0, z0: z0, x1: x1, y1: y1, z1: z1, rapid: rapid, feed: f, line: lineNo, len: len });
    }
    for (let ln = 0; ln < lines.length; ln++) {
      let clean = lines[ln].replace(/\([^)]*\)/g, ' ').replace(/;.*$/, '').replace(/\*\d+\s*$/, '').trim();
      if (!clean || clean[0] === '%') continue;
      const re = /([A-Za-z])\s*([-+]?(?:\d+\.?\d*|\.\d+))/g;
      const words = []; let m;
      while ((m = re.exec(clean))) words.push({ c: m[1].toUpperCase(), v: parseFloat(m[2]) });
      if (!words.length) continue;
      let nextMotion = motion, sawG92 = false, hasCoord = false;
      const coords = {}; const g92 = {};
      let iVal = null, jVal = null, rVal = null, fVal = null;
      for (let w = 0; w < words.length; w++) {
        const wd = words[w], c = wd.c, v = wd.v;
        if (c === 'G') {
          const g = Math.round(v);
          if (g === 0 || g === 1 || g === 2 || g === 3) nextMotion = g;
          else if (g === 20) units = 25.4;
          else if (g === 21) units = 1;
          else if (g === 90) abs = true;
          else if (g === 91) abs = false;
          else if (g === 92) sawG92 = true;
        } else if (c === 'M') {
          if (Math.round(v) === 82) relE = false;
          else if (Math.round(v) === 83) relE = true;
        } else if (c === 'F') { fVal = v * units; feed = fVal; if (fVal > 0) feeds.push(fVal); }
        else if (c === 'I') iVal = v * units;
        else if (c === 'J') jVal = v * units;
        else if (c === 'R') rVal = v * units;
        else if (c === 'X' || c === 'Y' || c === 'Z') {
          coords[c.toLowerCase()] = v * units; hasCoord = true;
          if (sawG92) g92[c.toLowerCase()] = v * units;
        }
      }
      if (sawG92) {
        g92Seen++;
        ['x', 'y', 'z'].forEach(function (k) { if (g92[k] != null) pos[k] = g92[k]; });
        continue;
      }
      if (nextMotion < 0) { motion = nextMotion; continue; }
      motion = nextMotion;
      if (!hasCoord) continue;
      const target = { x: pos.x, y: pos.y, z: pos.z };
      ['x', 'y', 'z'].forEach(function (k) {
        if (coords[k] != null) target[k] = abs ? coords[k] : pos[k] + coords[k];
      });
      const changed = Math.abs(target.x - pos.x) > 1e-9 || Math.abs(target.y - pos.y) > 1e-9 || Math.abs(target.z - pos.z) > 1e-9;
      if (motion === 2 || motion === 3) {
        g2g3++;
        const pts = arcPoints(pos.x, pos.y, target.x, target.y, iVal, jVal, rVal, motion === 2);
        if (pts && pts.length) {
          let px = pos.x, py = pos.y, pz = pos.z;
          for (let k = 0; k < pts.length; k++) {
            const zz = pos.z + (target.z - pos.z) * ((k + 1) / pts.length);
            addSeg(px, py, pz, pts[k].x, pts[k].y, zz, false, feed, ln + 1);
            px = pts[k].x; py = pts[k].y; pz = zz;
          }
        } else if (changed) {
          arcFallback++;
          addSeg(pos.x, pos.y, pos.z, target.x, target.y, target.z, false, feed, ln + 1);
        }
      } else if (motion === 0 || motion === 1) {
        if (changed) { addSeg(pos.x, pos.y, pos.z, target.x, target.y, target.z, motion === 0, motion === 1 ? feed : 0, ln + 1); lineHits++; }
      }
      pos.x = target.x; pos.y = target.y; pos.z = target.z;
    }
    if (!segments.length) return { segments: [] };
    // 按 Z 高度分层
    const zKeys = [];
    const zKey = function (z) { return z.toFixed(3); };
    const zMap = new Map();
    const addZ = function (z) { const k = zKey(z); if (!zMap.has(k)) { zMap.set(k, Math.round(z * 1000) / 1000); zKeys.push(k); } };
    // 加工层只统计切削段所在的 Z 高度；安全抬刀 / 回零等空程高度不算独立层
    segments.forEach(function (s) { if (!s.rapid) { addZ(s.z0); addZ(s.z1); } });
    if (!zMap.size) segments.forEach(function (s) { addZ(s.z0); addZ(s.z1); });
    const layerZ = Array.from(zMap.values()).sort(function (a, b) { return a - b; });
    function nearestLayer(z) {
      let best = 0, bd = Infinity;
      for (let i = 0; i < layerZ.length; i++) { const d = Math.abs(layerZ[i] - z); if (d < bd) { bd = d; best = i; } }
      return best;
    }
    const layers = layerZ.map(function (z, i) { return { index: i, z: z, segments: 0, cutLength: 0, rapidLength: 0 }; });
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    segments.forEach(function (s) {
      const zMid = (s.z0 + s.z1) / 2;
      // 斜向下刀段归到较高的层，水平段按 z0 精确对应
      let li;
      if (Math.abs(s.z0 - s.z1) < 1e-6) li = nearestLayer(s.z0);
      else li = nearestLayer(Math.min(s.z0, s.z1)); // 下刀/抬刀归入起始层
      s.layer = li;
      if (s.rapid) { layers[li].rapidLength += s.len; } else { layers[li].segments++; layers[li].cutLength += s.len; }
      [s.x0, s.x1].forEach(function (v) { if (v < minX) minX = v; if (v > maxX) maxX = v; });
      [s.y0, s.y1].forEach(function (v) { if (v < minY) minY = v; if (v > maxY) maxY = v; });
      [s.z0, s.z1].forEach(function (v) { if (v < minZ) minZ = v; if (v > maxZ) maxZ = v; });
    });
    const bounds = { minX: minX, minY: minY, minZ: minZ, maxX: maxX, maxY: maxY, maxZ: maxZ, sx: maxX - minX, sy: maxY - minY, sz: maxZ - minZ };
    let cutLen = 0, rapidLen = 0, cutSeconds = 0;
    segments.forEach(function (s) {
      if (s.rapid) rapidLen += s.len;
      else { cutLen += s.len; if (s.feed > 0) cutSeconds += s.len / s.feed * 60; }
    });
    const rapidSeconds = rapidLen / 6000 * 60;
    return {
      segments: segments, layers: layers, bounds: bounds, cutLen: cutLen, rapidLen: rapidLen,
      cutSeconds: cutSeconds, rapidSeconds: rapidSeconds, feeds: feeds, g92Seen: g92Seen, g2g3: g2g3,
      arcFallback: arcFallback, lineHits: lineHits, lineCount: lines.length
    };
  }
  function layerColor(i, n) {
    const t = n <= 1 ? 0.5 : i / (n - 1);
    return 'hsl(' + (190 + t * 140).toFixed(0) + ', 82%, 62%)';
  }

  I.register('gcode', async function (entry, body, token, opts, api) {
    const rt = await I.readText(entry, api, token, 36 * 1024 * 1024);
    api.check(token);
    const g = parseGcode(rt.text);
    if (!g.segments || !g.segments.length) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'G-code 数控加工路径', message: '未找到有效的 G0 / G1 / G2 / G3 直线或圆弧运动指令。', tone: 'warn' });
      return;
    }
    const S = g.segments;
    const L = g.layers.length;
    const b = g.bounds;
    opts.setExtra(' · G-code · ' + L + ' 层 · ' + S.length + ' 段');
    const feedMin = g.feeds.length ? Math.min.apply(null, g.feeds) : 0;
    const feedMax = g.feeds.length ? Math.max.apply(null, g.feeds) : 0;
    const est = g.cutSeconds + g.rapidSeconds;
    const thinned = S.length > 24000 ? (function () {
      const step = Math.ceil(S.length / 24000), out = [];
      for (let i = 0; i < S.length; i += step) out.push(S[i]);
      return out;
    })() : S;
    const layerRows = g.layers.map(function (ly) {
      return '<div class="ind-layer-row"><span class="ind-layer-dot" style="background:' + layerColor(ly.index, L) + '"></span>' +
        '<span class="ind-layer-name">第 ' + (ly.index + 1) + ' 层</span>' +
        '<span class="ind-layer-meta">Z ' + H.fmtNum(ly.z, 2) + ' mm · ' + ly.segments + ' 段</span></div>';
    }).join('');
    const sideHtml =
      I.panel('加工概览', I.metaGrid([
        ['总路径长度', H.fmtNum(g.cutLen + g.rapidLen, 1) + ' mm'],
        ['切削路径', H.fmtNum(g.cutLen, 1) + ' mm'],
        ['空程快速移动', H.fmtNum(g.rapidLen, 1) + ' mm'],
        ['加工层数', L + ' 层'],
        ['路径段数', H.fmtInt(S.length)],
        ['包围盒尺寸', H.fmtNum(b.sx, 1) + ' × ' + H.fmtNum(b.sy, 1) + ' × ' + H.fmtNum(b.sz, 2) + ' mm'],
        ['进给 F 范围', g.feeds.length ? H.fmtNum(feedMin, 0) + ' ~ ' + H.fmtNum(feedMax, 0) + ' mm/min' : '未声明'],
        ['预计加工时间', g.feeds.length ? H.fmtDuration(est) + '（按 F 进给）' : '—（未声明进给）']
      ])) +
      I.panel('图层与 Z 高度', '<div style="max-height:320px;overflow:auto">' + layerRows + '</div>') +
      I.panel('路径图例', '<div class="ind-legend"><span><i style="background:#94a3b8"></i>G0 空程（虚线）</span><span><i style="background:hsl(250,82%,62%)"></i>G1/G2/G3 切削路径（按层着色）</span></div>' +
        '<div class="ind-note" style="margin-top:10px;background:var(--surface-soft);border-color:var(--line)"><svg class="ic"><use href="#i-info"/></svg><span>路径按 Z 轴高度自动分层；下刀/抬刀段归入起始高度层。拖动旋转、滚轮缩放、双击复位。</span></div>');
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({ mark: (window.Kinds.META.gcode || {}).mark, grad: 'linear-gradient(140deg,#b45309,#fcd34d)', eyebrow: '制造行业 · 数控加工 G-code', title: entry.name, sub: '解析 CNC / 3D 打印机 G-code 运动指令（G0/G1/G2/G3、G20/G21、G90/G91、G92），离线绘制三维刀具路径并按层统计。', chips: [{ text: 'G-code', tone: 'accent' }, L + ' 层', H.fmtInt(S.length) + ' 段', H.fmtNum(b.sx, 1) + '×' + H.fmtNum(b.sy, 1) + '×' + H.fmtNum(b.sz, 2) + ' mm', rt.encoding] }) +
      I.stats([
        { label: '加工层数', value: H.fmtInt(L), hint: 'Z ' + H.fmtNum(g.layers[0].z, 2) + ' ~ ' + H.fmtNum(g.layers[L - 1].z, 2) + ' mm' },
        { label: '切削长度', value: H.fmtNum(g.cutLen / 1000, 2) + ' m', hint: H.fmtInt(S.length) + ' 个路径段' },
        { label: '空程长度', value: H.fmtNum(g.rapidLen / 1000, 2) + ' m', hint: 'G0 快速移动' },
        { label: '预计加工时间', value: g.feeds.length ? H.fmtDuration(est) : '—', hint: g.feeds.length ? '含空程（按 6000 mm/min）' : '未声明 F 进给' }
      ]) +
      '<div class="ind-split">' +
        '<div class="ind-viewer" data-gcode-viewer>' +
          '<div class="ind-stage ind-stage-3d">' +
            '<canvas class="ind-gcode-canvas" aria-label="G-code 三维路径"></canvas>' +
            '<div class="ind-hud tl"><span class="ind-hud-chip">G-code 三维加工路径</span></div>' +
            '<div class="ind-hud tr"><span class="ind-hud-chip gc-layer-hud"></span></div>' +
            '<div class="ind-hud bl"><span class="ind-hud-chip">拖动旋转 · 滚轮缩放 · 双击复位</span></div>' +
            '<div class="ind-hud br"><span class="ind-hud-chip">' + H.fmtNum(b.sx, 1) + ' × ' + H.fmtNum(b.sy, 1) + ' × ' + H.fmtNum(b.sz, 2) + ' mm</span></div>' +
          '</div>' +
          '<div class="ind-viewer-bar">' +
            '<div class="ind-ctrl ind-ctrl-grow"><label>显示到第</label><input type="range" class="gc-layer-range" min="1" max="' + L + '" step="1" value="' + L + '"><span class="gc-layer-val">' + L + ' / ' + L + ' 层</span></div>' +
            '<div class="ind-ctrl-btns">' +
              '<button class="ind-btn gc-rapid active">隐藏空程</button>' +
              '<button class="ind-btn gc-spin">自动旋转</button>' +
              '<button class="ind-btn gc-reset">复位视角</button>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<aside class="ind-side">' + sideHtml + '</aside>' +
      '</div>' +
      (thinned.length < S.length ? I.notice('路径段超过 24,000，画布仅抽样绘制 ' + thinned.length + ' 段用于预览；上方统计仍按全部路径计算。', 'warn') : '') +
      (g.arcFallback ? I.notice(g.arcFallback + ' 条 G2/G3 圆弧缺少有效 I/J/R 参数，已按直线段处理。', 'warn') : '') +
      I.notice('支持 G0/G1/G2/G3、G20/G21（英寸/毫米）、G90/G91（绝对/相对）、G92 坐标预置、F 进给，以及 M82/M83 解析；不解释 M/S/T 工艺指令、不模拟材料去除、不做碰撞检测。', 'warn') +
      '</div></div>';

    const root = body.querySelector('[data-gcode-viewer]');
    const stage = root.querySelector('.ind-stage-3d');
    const canvas = root.querySelector('.ind-gcode-canvas');
    const ctx = canvas.getContext('2d');
    const hudLayer = root.querySelector('.gc-layer-hud');
    const range = root.querySelector('.gc-layer-range');
    const rangeVal = root.querySelector('.gc-layer-val');
    const btnRapid = root.querySelector('.gc-rapid');
    const btnSpin = root.querySelector('.gc-spin');
    const btnReset = root.querySelector('.gc-reset');
    let rotX = -0.82, rotY = 0.58, zoom = 1, visibleLayers = L, showRapid = true, spin = false, dead = false, raf = 0;
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, cz = (b.minZ + b.maxZ) / 2;
    const radius = Math.max(1, Math.hypot(b.sx, b.sy, b.sz) / 2 * 0.8);
    function updateHud() {
      if (hudLayer) hudLayer.textContent = '显示 ' + visibleLayers + ' / ' + L + ' 层';
      if (rangeVal) rangeVal.textContent = visibleLayers + ' / ' + L + ' 层';
    }
    function project(x, y, z, view) {
      // 模型坐标系 Z 轴向上：映射为屏幕竖直方向
      const x0 = x - cx, y0 = z - cz, z0 = y - cy;
      const x1 = x0 * view.cy + z0 * view.sy;
      const z1 = -x0 * view.sy + z0 * view.cy;
      const y2 = y0 * view.cx - z1 * view.sx;
      const z2 = y0 * view.sx + z1 * view.cx;
      const p = view.focal / (view.focal + z2);
      return { x: view.w / 2 + x1 * p * view.scale, y: view.h / 2 - y2 * p * view.scale, z: z2, p: p };
    }
    function draw() {
      if (dead) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = stage.getBoundingClientRect();
      const w = Math.max(50, Math.round(rect.width)), h = Math.max(50, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const view = {
        w: w, h: h, cx: Math.cos(rotX), sx: Math.sin(rotX), cy: Math.cos(rotY), sy: Math.sin(rotY),
        focal: radius * 3.4, scale: Math.min(w, h) * 0.43 / radius * zoom
      };
      // 底面网格（Z = minZ 平面）
      ctx.save();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(148,163,184,.16)';
      const gn = 5;
      for (let i = 0; i <= gn; i++) {
        const tx = b.minX + (b.sx || 1) * i / gn, ty = b.minY + (b.sy || 1) * i / gn;
        const p1 = project(tx, b.minY, b.minZ, view), p2 = project(tx, b.maxY, b.minZ, view);
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        const q1 = project(b.minX, ty, b.minZ, view), q2 = project(b.maxX, ty, b.minZ, view);
        ctx.beginPath(); ctx.moveTo(q1.x, q1.y); ctx.lineTo(q2.x, q2.y); ctx.stroke();
      }
      ctx.restore();
      const rapids = [], cuts = [];
      for (let i = 0; i < thinned.length; i++) {
        const s = thinned[i];
        if (s.layer >= visibleLayers) continue;
        if (s.rapid && !showRapid) continue;
        const p0 = project(s.x0, s.y0, s.z0, view), p1 = project(s.x1, s.y1, s.z1, view);
        const item = { x1: p0.x, y1: p0.y, x2: p1.x, y2: p1.y, depth: (p0.z + p1.z) / 2, layer: s.layer };
        if (s.rapid) rapids.push(item); else cuts.push(item);
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // 空程：虚线淡灰
      ctx.setLineDash([4, 5]);
      ctx.strokeStyle = 'rgba(148,163,184,.42)';
      ctx.lineWidth = 1;
      for (let i = 0; i < rapids.length; i++) {
        const it = rapids[i];
        ctx.beginPath(); ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); ctx.stroke();
      }
      ctx.setLineDash([]);
      cuts.sort(function (a, b2) { return b2.depth - a.depth; });
      for (let i = 0; i < cuts.length; i++) {
        const it = cuts[i];
        ctx.strokeStyle = layerColor(it.layer, L);
        ctx.lineWidth = 1.9;
        ctx.beginPath(); ctx.moveTo(it.x1, it.y1); ctx.lineTo(it.x2, it.y2); ctx.stroke();
      }
    }
    function loop() {
      if (dead || !spin) return;
      rotY += 0.012; draw(); raf = requestAnimationFrame(loop);
    }
    function resizeDraw() { draw(); }
    if (range) range.addEventListener('input', function () {
      visibleLayers = Math.max(1, Math.min(L, parseInt(range.value, 10) || L));
      updateHud(); draw();
    });
    if (btnRapid) btnRapid.addEventListener('click', function () {
      showRapid = !showRapid;
      btnRapid.classList.toggle('active', showRapid);
      btnRapid.textContent = showRapid ? '隐藏空程' : '显示空程';
      draw();
    });
    if (btnSpin) btnSpin.addEventListener('click', function () {
      spin = !spin; btnSpin.classList.toggle('active', spin); btnSpin.textContent = spin ? '暂停旋转' : '自动旋转';
      if (spin) raf = requestAnimationFrame(loop); else cancelAnimationFrame(raf);
    });
    if (btnReset) btnReset.addEventListener('click', function () { rotX = -0.82; rotY = 0.58; zoom = 1; draw(); });
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      let lx = e.clientX, ly = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
      stage.classList.add('grabbing');
      function mv(ev) {
        const dx = ev.clientX - lx, dy = ev.clientY - ly; lx = ev.clientX; ly = ev.clientY;
        rotY += dx * 0.009; rotX = Math.max(-1.55, Math.min(-0.05, rotX + dy * 0.009)); draw();
      }
      function up() {
        stage.classList.remove('grabbing');
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      }
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoom = Math.max(0.3, Math.min(8, zoom * Math.exp(-e.deltaY * 0.0012)));
      draw();
    }, { passive: false });
    canvas.addEventListener('dblclick', function () { rotX = -0.82; rotY = 0.58; zoom = 1; draw(); });
    window.addEventListener('resize', resizeDraw);
    api.onCleanup(function () { dead = true; cancelAnimationFrame(raf); window.removeEventListener('resize', resizeDraw); });
    updateHud();
    draw();
  });
})();
