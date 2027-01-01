/* 星阅 AstroRead — 电子制造：Gerber RS-274X 与 Excellon 钻孔多层预览 */
(function () {
  'use strict';
  const I = window.AstroIndustry;
  if (!I) return;
  const H = I.helpers;
  const esc = H.esc;

  const ROLE_BY_EXT = {
    gtl: ['top-copper', '顶层铜箔 (Top Copper)'], gbl: ['bottom-copper', '底层铜箔 (Bottom Copper)'],
    gts: ['top-mask', '顶层阻焊 (Top Solder Mask)'], gbs: ['bottom-mask', '底层阻焊 (Bottom Solder Mask)'],
    gto: ['top-silk', '顶层丝印 (Top Silkscreen)'], gbo: ['bottom-silk', '底层丝印 (Bottom Silkscreen)'],
    gtp: ['top-paste', '顶层钢网 (Top Paste)'], gbp: ['bottom-paste', '底层钢网 (Bottom Paste)'],
    gko: ['outline', '板框 / 禁止布线层 (Keep-out)'], gm1: ['mechanical', '机械层 (Mechanical)'],
    drl: ['drill', '钻孔文件 (Excellon Drill)'], xln: ['drill', 'Excellon 钻孔'],
    excellon: ['drill', 'Excellon 钻孔'], gbr: ['gerber', 'Gerber 图层'], ger: ['gerber', 'Gerber 图层'], gbx: ['gerber', 'Gerber 图层']
  };
  const ROLE_COLORS = {
    'top-copper': '#ef4444', 'bottom-copper': '#3b82f6', 'top-mask': '#a855f7', 'bottom-mask': '#6366f1',
    'top-silk': '#f8fafc', 'bottom-silk': '#cbd5e1', 'top-paste': '#94a3b8', 'bottom-paste': '#64748b',
    outline: '#facc15', mechanical: '#94a3b8', drill: '#22d3ee', gerber: '#fb923c', other: '#a78bfa'
  };
  const DRAW_ORDER = {
    'bottom-copper': 10, 'bottom-mask': 12, 'bottom-silk': 14, 'top-copper': 20, 'top-mask': 22, 'top-silk': 24,
    'top-paste': 30, 'bottom-paste': 28, mechanical: 40, gerber: 45, outline: 60, other: 50, drill: 80
  };
  function roleOf(ext) { return ROLE_BY_EXT[ext] || ['other', 'PCB 文件']; }
  function stemOf(name) { return String(name || '').toLowerCase().replace(/\.[^.]+$/, ''); }
  function rgba(hex, a) {
    const h = String(hex || '#999').replace('#', '');
    if (h.length < 6) return hex;
    const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
  }
  function arcPolyline(sx, sy, ex, ey, iv, jv, cw) {
    const cx = sx + iv, cy = sy + jv;
    const r = Math.hypot(sx - cx, sy - cy);
    if (r < 1e-9) return [{ x: ex, y: ey }];
    const a0 = Math.atan2(sy - cy, sx - cx);
    let delta = Math.atan2(ey - cy, ex - cx) - a0;
    if (cw) { if (delta >= -1e-9) delta -= Math.PI * 2; }
    else { if (delta <= 1e-9) delta += Math.PI * 2; }
    const steps = Math.max(4, Math.ceil(Math.abs(delta) / (Math.PI / 36)));
    const pts = [];
    for (let k = 1; k <= steps; k++) {
      const a = a0 + delta * k / steps;
      pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
    }
    pts[pts.length - 1] = { x: ex, y: ey };
    return pts;
  }
  function tokenizeGerber(text) {
    const s = String(text || '').replace(/\r/g, '').replace(/\n/g, '');
    const cmds = []; let i = 0, buf = '';
    while (i < s.length) {
      const ch = s[i];
      if (ch === '%') {
        const end = s.indexOf('%', i + 1);
        if (end < 0) { i++; continue; }
        const block = s.slice(i + 1, end).trim(); i = end + 1;
        if (/^AM/i.test(block)) { cmds.push({ ext: true, cmd: 'AM_MACRO' }); continue; }
        block.split('*').forEach(function (t) { t = t.trim(); if (t) cmds.push({ ext: true, cmd: t }); });
      } else if (ch === '*') {
        if (buf.trim()) cmds.push({ ext: false, cmd: buf.trim() });
        buf = ''; i++;
      } else if (ch === ' ' || ch === '\t') { i++; }
      else { buf += ch; i++; }
    }
    if (buf.trim()) cmds.push({ ext: false, cmd: buf.trim() });
    return cmds;
  }
  function apWidth(ap) {
    if (!ap) return 0.2;
    const p = ap.params || [];
    if (ap.type === 'C') return p[0] || 0.2;
    if (ap.type === 'R' || ap.type === 'O') return Math.min(p[0] || 0.2, p[1] || 0.2);
    if (ap.type === 'P') return p[0] || 0.2;
    return p[0] || 0.2;
  }

  function parseGerber(text, roleName) {
    const cmds = tokenizeGerber(text);
    const fmt = { zero: 'L', abs: true, intX: 3, decX: 3, intY: 3, decY: 3 };
    let scale = 1; // 1 mm，inch 为 25.4
    const apertures = {};
    let curAp = null, polarity = 'D', interp = 1;
    let curX = 0, curY = 0;
    let inRegion = false, curContour = null;
    const strokes = [], flashes = [], regions = [];
    let macroCount = 0, clearCount = 0, srCount = 0, singleQuad = 0, arcCount = 0, flashUnsupported = 0;
    let sawFS = false, sawMO = false;

    function parseCoord(raw, axis) {
      if (raw == null) return null;
      let s = String(raw).trim(); let sign = 1;
      if (s[0] === '+') s = s.slice(1);
      else if (s[0] === '-') { sign = -1; s = s.slice(1); }
      const dec = axis === 'x' ? fmt.decX : fmt.decY;
      const intd = axis === 'x' ? fmt.intX : fmt.intY;
      let v;
      if (s.indexOf('.') >= 0) v = parseFloat(s);
      else {
        let digits = s.replace(/[^0-9]/g, '');
        if (!digits) return null;
        if (fmt.zero === 'T') { const total = intd + dec; while (digits.length < total) digits += '0'; }
        v = parseInt(digits, 10) / Math.pow(10, dec);
      }
      if (!Number.isFinite(v)) return null;
      return sign * v;
    }
    function apertureOf(code) { return code != null ? apertures[code] : null; }
    function addStroke(x1, y1, x2, y2, ap) {
      if (Math.abs(x1 - x2) < 1e-9 && Math.abs(y1 - y2) < 1e-9) return;
      strokes.push({ x1: x1, y1: y1, x2: x2, y2: y2, width: apWidth(ap) * scale, apType: ap ? ap.type : 'C' });
    }
    for (let ci = 0; ci < cmds.length; ci++) {
      const cm = cmds[ci], cmd = cm.cmd;
      if (cm.ext) {
        if (cmd === 'AM_MACRO') { macroCount++; continue; }
        if (/^FS/i.test(cmd)) {
          const m = cmd.match(/^FS([LT])([AI])X(\d)(\d)Y(\d)(\d)/i);
          if (m) {
            fmt.zero = m[1].toUpperCase(); fmt.abs = m[2].toUpperCase() === 'A';
            fmt.intX = parseInt(m[3], 10); fmt.decX = parseInt(m[4], 10);
            fmt.intY = parseInt(m[5], 10); fmt.decY = parseInt(m[6], 10); sawFS = true;
          }
          continue;
        }
        if (/^MO/i.test(cmd)) { if (/IN/i.test(cmd)) scale = 25.4; else scale = 1; sawMO = true; continue; }
        if (/^AD/i.test(cmd)) {
          const m = cmd.match(/^ADD(\d+)([A-Za-z][A-Za-z0-9_]*?)(?:,([\s\S]*))?$/i);
          if (m) {
            const code = parseInt(m[1], 10);
            const typeFull = m[2].toUpperCase();
            let params = [];
            if (m[3] != null && m[3].trim() !== '') params = m[3].split('X').map(function (v) { return parseFloat(v); }).filter(function (v) { return Number.isFinite(v); });
            if (typeFull.length === 1 && 'CROP'.indexOf(typeFull) >= 0) apertures[code] = { code: code, type: typeFull, params: params };
            else apertures[code] = { code: code, type: 'MACRO', name: typeFull, params: params };
          }
          continue;
        }
        if (/^LP/i.test(cmd)) { polarity = /^LPC/i.test(cmd) ? 'C' : 'D'; continue; }
        if (/^SR/i.test(cmd)) { if (!/^SRX1Y1/.test(cmd) && !/^SR$/.test(cmd)) srCount++; continue; }
        continue;
      }
      if (/^G04/i.test(cmd)) continue;
      if (/^M02/i.test(cmd) || /^M00/i.test(cmd) || /^M01/i.test(cmd)) { if (/^M02/i.test(cmd)) break; else continue; }
      const re = /([GDMXYIJ])([+-]?\d*\.?\d+)/gi;
      let m; const words = [];
      while ((m = re.exec(cmd))) words.push({ c: m[1].toUpperCase(), raw: m[2] });
      if (!words.length) continue;
      let op = null, hasXY = false;
      let tx = curX, ty = curY, iv = 0, jv = 0, hasArcOff = false, g36 = false, g37 = false;
      for (let wi = 0; wi < words.length; wi++) {
        const w = words[wi], c = w.c, num = parseFloat(w.raw) || 0;
        if (c === 'G') {
          const g = Math.round(num);
          if (g === 1) interp = 1;
          else if (g === 2) interp = 2;
          else if (g === 3) interp = 3;
          else if (g === 36) g36 = true;
          else if (g === 37) g37 = true;
          else if (g === 74) singleQuad++;
          else if (g === 70) scale = 25.4;
          else if (g === 71) scale = 1;
          else if (g === 90) fmt.abs = true;
          else if (g === 91) fmt.abs = false;
        } else if (c === 'M') {
          if (Math.round(num) === 2) { /* M02 in word form */ }
        } else if (c === 'D') {
          const d = Math.round(num);
          if (d >= 10) curAp = d;
          else if (d >= 1 && d <= 3) op = d;
        } else if (c === 'X') { const v = parseCoord(w.raw, 'x'); if (v != null) { const xv = v * scale; tx = fmt.abs ? xv : curX + xv; hasXY = true; } }
        else if (c === 'Y') { const v = parseCoord(w.raw, 'y'); if (v != null) { const yv = v * scale; ty = fmt.abs ? yv : curY + yv; hasXY = true; } }
        else if (c === 'I') { const v = parseCoord(w.raw, 'x'); if (v != null) { iv = v * scale; hasArcOff = true; } }
        else if (c === 'J') { const v = parseCoord(w.raw, 'y'); if (v != null) { jv = v * scale; hasArcOff = true; } }
      }
      if (g36) { inRegion = true; curContour = null; }
      if (g37) {
        if (curContour && curContour.length >= 2) regions.push({ points: curContour.slice() });
        inRegion = false; curContour = null;
        if (op == null && !hasXY) continue;
      }
      if (inRegion) {
        if (op === 2) {
          if (curContour && curContour.length >= 2) regions.push({ points: curContour.slice() });
          curContour = [{ x: tx, y: ty }];
          curX = tx; curY = ty;
        } else if (op === 1) {
          if (!curContour) curContour = [{ x: curX, y: curY }];
          if (interp === 2 || interp === 3) {
            const pts = arcPolyline(curX, curY, tx, ty, iv, jv, interp === 2);
            pts.forEach(function (p) { curContour.push(p); });
          } else curContour.push({ x: tx, y: ty });
          curX = tx; curY = ty;
        } else if (op === 3 && hasXY) { curX = tx; curY = ty; }
        continue;
      }
      if (op === 2 && hasXY) { curX = tx; curY = ty; }
      else if (op === 3) {
        if (!hasXY && (tx !== curX || ty !== curY)) hasXY = true;
        if (hasXY) { curX = tx; curY = ty; }
        if (polarity === 'C') { clearCount++; continue; }
        const ap = apertureOf(curAp);
        if (!ap) { flashUnsupported++; continue; }
        if (ap.type === 'MACRO') { flashUnsupported++; continue; }
        flashes.push({ x: curX, y: curY, ap: { type: ap.type, code: ap.code, params: (ap.params || []).map(function (v) { return v * scale; }) } });
      } else if (op === 1) {
        if (!hasXY && (interp === 2 || interp === 3) && hasArcOff) { tx = curX; ty = curY; hasXY = true; }
        if (polarity === 'C') {
          clearCount++;
          if (hasXY) { curX = tx; curY = ty; }
          continue;
        }
        const ap = apertureOf(curAp);
        if (interp === 2 || interp === 3) {
          arcCount++;
          const pts = arcPolyline(curX, curY, tx, ty, iv, jv, interp === 2);
          let px = curX, py = curY;
          for (let k = 0; k < pts.length; k++) { addStroke(px, py, pts[k].x, pts[k].y, ap); px = pts[k].x; py = pts[k].y; }
        } else if (hasXY) addStroke(curX, curY, tx, ty, ap);
        if (hasXY) { curX = tx; curY = ty; }
      }
    }
    if (curContour && curContour.length >= 2) regions.push({ points: curContour.slice() });
    const bounds = computeBounds(strokes, flashes, regions, []);
    return {
      type: 'gerber', roleName: roleName, strokes: strokes, flashes: flashes, regions: regions, holes: [],
      apertureCount: Object.keys(apertures).length, macroCount: macroCount, clearCount: clearCount, srCount: srCount,
      singleQuad: singleQuad, arcCount: arcCount, flashUnsupported: flashUnsupported, bounds: bounds,
      sawFS: sawFS, sawMO: sawMO
    };
  }
  function parseExcellon(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    let units = 'mm', scale = 1, curTool = null, lastX = 0, lastY = 0;
    const tools = {}, holes = [];
    let toolCount = 0, slots = 0;
    function coord(raw) {
      if (raw == null) return null;
      let s = String(raw).trim(); let sign = 1;
      if (s[0] === '+') s = s.slice(1); else if (s[0] === '-') { sign = -1; s = s.slice(1); }
      if (s.indexOf('.') >= 0) { const v = parseFloat(s); return Number.isFinite(v) ? sign * v * scale : null; }
      const digits = s.replace(/[^0-9]/g, ''); if (!digits) return null;
      const v = parseInt(digits, 10);
      // 无显式小数点时，公制按 3.3（最后 3 位为小数），英制按 2.4
      return units === 'mm' ? sign * v / 1000 : sign * v / 10000;
    }
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i].replace(/;.*$/, '').trim();
      if (!line || line === '%') continue;
      if (/^M48/i.test(line)) continue;
      if (/^METRIC/i.test(line)) { units = 'mm'; scale = 1; if (/000\.000/.test(line)) { /* 3.3 默认 */ } continue; }
      if (/^INCH/i.test(line)) { units = 'inch'; scale = 25.4; continue; }
      if (/^(FMAT|IC,|VER,|DETECT|ATC|R,|M71|M72)/i.test(line)) {
        if (/^M71/i.test(line)) { units = 'mm'; scale = 1; }
        if (/^M72/i.test(line)) { units = 'inch'; scale = 25.4; }
        continue;
      }
      if (/^(M30|M00|M02|M95)/i.test(line)) break;
      const tm = line.match(/^T(\d+)(?:C([\d.]+))?/i);
      if (tm) {
        const t = parseInt(tm[1], 10);
        if (tm[2] != null) { tools[t] = parseFloat(tm[2]) * scale; toolCount++; }
        if (t > 0) curTool = t;
        continue;
      }
      if (/^G85/i.test(line) || /G85/.test(line)) { slots++; }
      const xm = line.match(/X([+-]?[\d.]+)/i), ym = line.match(/Y([+-]?[\d.]+)/i);
      if (xm || ym) {
        const x = xm ? coord(xm[1]) : lastX, y = ym ? coord(ym[1]) : lastY;
        if (x != null && y != null) {
          holes.push({ x: x, y: y, tool: curTool, dia: (curTool != null && tools[curTool] != null) ? tools[curTool] : 0.8 });
          lastX = x; lastY = y;
        }
      }
    }
    const bounds = computeBounds([], [], [], holes);
    return {
      type: 'excellon', roleName: '', strokes: [], flashes: [], regions: [], holes: holes,
      apertureCount: Object.keys(tools).length, toolCount: toolCount, holeCount: holes.length, slots: slots,
      macroCount: 0, clearCount: 0, srCount: 0, singleQuad: 0, arcCount: 0, flashUnsupported: 0, bounds: bounds
    };
  }
  function computeBounds(strokes, flashes, regions, holes) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    function add(x, y, pad) {
      pad = pad || 0;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x - pad < minX) minX = x - pad; if (x + pad > maxX) maxX = x + pad;
      if (y - pad < minY) minY = y - pad; if (y + pad > maxY) maxY = y + pad;
    }
    strokes.forEach(function (s) { const p = (s.width || 0.2) / 2; add(s.x1, s.y1, p); add(s.x2, s.y2, p); });
    flashes.forEach(function (f) {
      const ap = f.ap; const p = ap ? ap.params || [] : [];
      let r = 0.2;
      if (ap && ap.type === 'C') r = (p[0] || 0.2) / 2;
      else if (ap && (ap.type === 'R' || ap.type === 'O')) r = Math.hypot(p[0] || 0.2, p[1] || 0.2) / 2;
      else if (ap && ap.type === 'P') r = (p[0] || 0.2) / 2;
      add(f.x, f.y, r);
    });
    regions.forEach(function (rg) { rg.points.forEach(function (pt) { add(pt.x, pt.y, 0); }); });
    holes.forEach(function (h) { add(h.x, h.y, (h.dia || 0.8) / 2); });
    if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, sx: maxX - minX, sy: maxY - minY };
  }
  function mergeBounds(a, b) {
    if (!a) return b; if (!b) return a;
    const minX = Math.min(a.minX, b.minX), minY = Math.min(a.minY, b.minY), maxX = Math.max(a.maxX, b.maxX), maxY = Math.max(a.maxY, b.maxY);
    return { minX: minX, minY: minY, maxX: maxX, maxY: maxY, sx: maxX - minX, sy: maxY - minY };
  }

  I.register('pcb', async function (entry, body, token, opts, api) {
    const extMain = String(entry.ext || H.extOf(entry.name)).toLowerCase();
    const mainRole = roleOf(extMain);
    const mainRt = await I.readText(entry, api, token, 24 * 1024 * 1024);
    api.check(token);
    const layers = [];
    const notes = [];
    function makeLayer(name, path, ext, parsed, isMain) {
      const ri = roleOf(ext);
      return {
        name: name, path: path, ext: ext, role: ri[0], roleLabel: ri[1], color: ROLE_COLORS[ri[0]] || ROLE_COLORS.other,
        parsed: parsed, isMain: !!isMain, visible: true
      };
    }
    try {
      const parsedMain = mainRole[0] === 'drill' ? parseExcellon(mainRt.text.trim()) : parseGerber(mainRt.text, mainRole[1]);
      parsedMain.roleName = mainRole[1];
      layers.push(makeLayer(entry.name, entry.path, extMain, parsedMain, true));
    } catch (e) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'PCB 制造文件', message: '解析 Gerber / Excellon 文件失败：' + esc(e && e.message || e), tone: 'err' });
      return;
    }
    if (mainRt.truncated) notes.push('主文件超过读取上限 24MB，内容被截断');
    // 自动读取同目录同主文件名的兄弟 Gerber / Excellon 文件
    let siblingFound = 0, siblingFailed = 0;
    try {
      const dir = H.dirOf(entry.path);
      const stem = stemOf(entry.name);
      const res = await api.omni.listDir(dir);
      api.check(token);
      let siblings = (res && res.entries || []).filter(function (e) {
        if (e.isDir || e.path === entry.path) return false;
        if (stemOf(e.name) !== stem) return false;
        if (window.Kinds && window.Kinds.classify && window.Kinds.classify(e.name) !== 'pcb') return false;
        return true;
      });
      siblings.sort(function (a, b) {
        const ra = roleOf(H.extOf(a.name))[0], rb = roleOf(H.extOf(b.name))[0];
        return (DRAW_ORDER[ra] || 50) - (DRAW_ORDER[rb] || 50) || a.name.localeCompare(b.name);
      });
      siblings = siblings.slice(0, 10);
      for (let i = 0; i < siblings.length; i++) {
        const sib = siblings[i];
        try {
          const r = await api.omni.readText(sib.path, { maxBytes: 20 * 1024 * 1024 });
          api.check(token);
          const ext = H.extOf(sib.name).toLowerCase();
          const ri = roleOf(ext);
          const parsed = ri[0] === 'drill' ? parseExcellon(r.text.trim()) : parseGerber(r.text, ri[1]);
          parsed.roleName = ri[1];
          layers.push(makeLayer(sib.name, sib.path, ext, parsed, false));
          siblingFound++;
          if (r.truncated) notes.push(sib.name + ' 超过 20MB 被截断');
        } catch (er) { siblingFailed++; }
      }
    } catch (e) { /* 目录不可列举时仅显示主文件 */ }
    let totalStrokes = 0, totalFlashes = 0, totalRegions = 0, totalHoles = 0, globalBounds = null;
    layers.forEach(function (lay) {
      const p = lay.parsed;
      totalStrokes += p.strokes.length; totalFlashes += p.flashes.length; totalRegions += p.regions.length; totalHoles += p.holes.length;
      globalBounds = mergeBounds(globalBounds, p.bounds);
    });
    if (!globalBounds || (!totalStrokes && !totalFlashes && !totalRegions && !totalHoles)) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'PCB 制造文件', message: '没有从 Gerber / Excellon 文件中解析出可绘制的走线、焊盘、区域或钻孔图元。', tone: 'warn' });
      return;
    }
    // 解析告警汇总
    const warnings = [];
    layers.forEach(function (l) {
      const p = l.parsed, prefix = layers.length > 1 ? (l.name + '：') : '';
      if (p.macroCount) warnings.push(prefix + p.macroCount + ' 个光圈宏定义（AM）仅跳过，使用宏孔径的焊盘未渲染');
      if (p.flashUnsupported) warnings.push(prefix + p.flashUnsupported + ' 个使用宏孔径或未定义孔径的焊盘已跳过');
      if (p.clearCount) warnings.push(prefix + p.clearCount + ' 个 Clear 极性图元（LPC）已跳过，不执行铜箔挖空叠加');
      if (p.srCount) warnings.push(prefix + p.srCount + ' 个 Step & Repeat（SR）步重复设置未展开');
      if (p.singleQuad) warnings.push(prefix + '包含 G74 单象限圆弧指令，按多象限圆心近似绘制');
      if (p.slots) warnings.push(prefix + p.slots + ' 个槽孔（G85）仅按钻孔位置记录，未按槽形绘制');
    });
    if (siblingFailed) notes.push(siblingFailed + ' 个同目录兄弟文件读取失败');
    const W = globalBounds.sx, Hh = globalBounds.sy;
    opts.setExtra(' · Gerber · ' + layers.length + ' 层');
    const layerSummary = layers.map(function (l) { return roleOf(l.ext)[1].replace(/\s*\(.*\)$/, ''); }).filter(function (v, i, a) { return a.indexOf(v) === i; }).slice(0, 4).join(' · ');
    const chips = [
      { text: 'Gerber / Excellon', tone: 'accent' }, layers.length + ' 个图层',
      '板框 ' + H.fmtNum(W, 1) + ' × ' + H.fmtNum(Hh, 1) + ' mm',
      layerSummary || 'PCB 制造文件', mainRt.encoding || ''
    ];
    const layerRowsHtml = layers.map(function (l, i) {
      const p = l.parsed;
      let meta;
      if (p.type === 'excellon') meta = p.holes.length + ' 孔 · ' + p.toolCount + ' 种钻头';
      else meta = p.strokes.length + ' 线 · ' + p.flashes.length + ' 焊盘' + (p.regions.length ? ' · ' + p.regions.length + ' 区' : '');
      const roleShort = l.roleLabel.replace(/\s*\(.*\)$/, '');
      return '<div class="ind-layer-row ind-pcb-layer-row"><input type="checkbox" class="pcb-layer-cb" data-i="' + i + '" checked>' +
        '<span class="ind-layer-dot" style="background:' + l.color + '"></span>' +
        '<div class="ind-pcb-layer-main"><div class="ind-pcb-layer-top" title="' + esc(l.name) + '">' + esc(roleShort) + (l.isMain ? ' <span class="ind-badge" style="height:17px;font-size:9.5px">主文件</span>' : '') + '</div>' +
        '<div class="ind-pcb-layer-sub"><span class="ind-layer-name ind-pcb-layer-file" title="' + esc(l.name) + '">' + esc(l.name) + '</span><span class="ind-layer-meta">' + meta + '</span></div></div></div>';
    }).join('');
    const sideHtml =
      I.panel('图层（' + layers.length + '）',
        '<div class="ind-toolbar" style="margin-bottom:6px"><button class="ind-btn pcb-all-on">全部显示</button><button class="ind-btn pcb-main-only">仅主文件</button></div>' +
        '<div class="ind-layer-list" style="max-height:300px;overflow:auto">' + layerRowsHtml + '</div>',
        { cls: 'ind-pcb-layers' }) +
      I.panel('板框与统计', I.metaGrid([
        ['板框尺寸', H.fmtNum(W, 2) + ' × ' + H.fmtNum(Hh, 2) + ' mm'],
        ['图层数', layers.length + ' 层' + (siblingFound ? '（自动加载 ' + siblingFound + ' 个兄弟文件）' : '')],
        ['走线 / 描边', H.fmtInt(totalStrokes) + ' 条'],
        ['焊盘 / 闪绘', H.fmtInt(totalFlashes) + ' 个'],
        ['填充区域', H.fmtInt(totalRegions) + ' 个'],
        ['钻孔', H.fmtInt(totalHoles) + ' 个'],
        ['主文件', entry.name]
      ])) +
      I.panel('视图图例', '<div class="ind-legend">' + layers.map(function (l) {
        return '<span><i style="background:' + l.color + '"></i>' + esc(l.roleLabel.replace(/\s*\(.*\)$/, '')) + '</span>';
      }).join('') + '</div>' +
        '<div class="ind-note" style="margin-top:10px;background:var(--surface-soft);border-color:var(--line)"><svg class="ic"><use href="#i-info"/></svg><span>拖动平移、滚轮缩放、双击复位。板框（GKO）与钻孔在顶层绘制，焊盘/走线按图层颜色叠加。</span></div>');
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({ mark: (window.Kinds.META.pcb || {}).mark, grad: 'linear-gradient(140deg,#047857,#6ee7b7)', eyebrow: '电子制造 · PCB 光绘与钻孔', title: entry.name, sub: '离线解析 Gerber RS-274X 与 Excellon 钻孔文件，自动叠加同目录同主文件名的多层 PCB 图层并支持开关与缩放查看。', chips: chips }) +
      I.stats([
        { label: '图层数', value: H.fmtInt(layers.length), hint: siblingFound ? '自动加载 ' + siblingFound + ' 个兄弟层文件' : '仅当前文件' },
        { label: '走线 / 描边', value: H.fmtInt(totalStrokes), hint: totalRegions + ' 个填充区域' },
        { label: '焊盘 / 闪绘', value: H.fmtInt(totalFlashes), hint: 'D03 Flash 图元' },
        { label: '钻孔', value: H.fmtInt(totalHoles), hint: layers.some(function (l) { return l.role === 'drill'; }) ? 'Excellon 钻孔' : '未发现钻孔层' }
      ]) +
      '<div class="ind-split">' +
        '<div class="ind-viewer" data-pcb-viewer>' +
          '<div class="ind-stage ind-stage-pcb">' +
            '<canvas class="ind-pcb-canvas" aria-label="PCB 光绘预览"></canvas>' +
            '<div class="ind-hud tl"><span class="ind-hud-chip">' + esc(mainRole[1].replace(/\s*\(.*\)$/, '')) + '</span></div>' +
            '<div class="ind-hud tr"><span class="ind-hud-chip pcb-hud-count"></span></div>' +
            '<div class="ind-hud bl"><span class="ind-hud-chip">拖动平移 · 滚轮缩放 · 双击复位</span></div>' +
            '<div class="ind-hud br"><span class="ind-hud-chip pcb-zoom"></span></div>' +
          '</div>' +
          '<div class="ind-viewer-bar">' +
            '<div class="ind-ctrl" style="color:var(--text2)">单位 mm · 机械坐标 Y 轴向上 · 板框 ' + H.fmtNum(W, 1) + ' × ' + H.fmtNum(Hh, 1) + ' mm</div>' +
            '<div class="ind-ctrl-btns"><button class="ind-btn pcb-cb-outline">板框置顶</button><button class="ind-btn pcb-reset">复位视图</button></div>' +
          '</div>' +
        '</div>' +
        '<aside class="ind-side">' + sideHtml + '</aside>' +
      '</div>' +
      (notes.length ? I.notice(esc(notes.join('；')) + '。', 'warn') : '') +
      (warnings.length ? I.notice(esc(warnings.join('；')) + '。以上图元未纳入预览，请以原始 CAM 工具为准。', 'warn') : '') +
      I.notice('支持 Gerber RS-274X 常见 C / R / O / P 孔径、D01/D02/D03、G01 直线、G02/G03 多象限圆弧（G75）、G36/G37 区域填充与 LP 极性（Clear 图元跳过）；Excellon 支持显式小数及 3.3 / 2.4 整数格式钻孔。不支持光圈宏实例化、内嵌 Step & Repeat、槽孔 G85 槽形、内层压合与 DRC 检查；不导出制造文件。', 'warn') +
      '</div></div>';

    const root = body.querySelector('[data-pcb-viewer]');
    const stage = root.querySelector('.ind-stage-pcb');
    const canvas = root.querySelector('.ind-pcb-canvas');
    const ctx = canvas.getContext('2d');
    const zoomChip = root.querySelector('.pcb-zoom');
    const countChip = root.querySelector('.pcb-hud-count');
    let zoom = 1, panX = 0, panY = 0, dead = false, outlineTop = true;
    const b = globalBounds;
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
    function updateHud() {
      const n = layers.filter(function (l) { return l.visible; }).length;
      if (zoomChip) zoomChip.textContent = '缩放 ' + Math.round(zoom * 100) + '%';
      if (countChip) countChip.textContent = n + ' / ' + layers.length + ' 层可见 · ' + H.fmtNum(W, 1) + '×' + H.fmtNum(Hh, 1) + ' mm';
    }
    function draw() {
      if (dead) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = stage.getBoundingClientRect();
      const w = Math.max(50, Math.round(rect.width)), h = Math.max(50, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const bw = Math.max(W, 1e-3), bh = Math.max(Hh, 1e-3);
      const fit = Math.min((w - 70) / bw, (h - 70) / bh) || 1;
      const sc = fit * zoom;
      const ox = w / 2 + panX, oy = h / 2 + panY;
      function px(x) { return ox + (x - cx) * sc; }
      function py(y) { return oy - (y - cy) * sc; }
      // 背景点阵
      ctx.fillStyle = 'rgba(148,163,184,.14)';
      for (let gx = 20; gx < w; gx += 32) for (let gy = 20; gy < h; gy += 32) { ctx.fillRect(gx, gy, 1.3, 1.3); }
      const ordered = layers.slice().sort(function (a, c) {
        let oa = DRAW_ORDER[a.role] || 50, oc = DRAW_ORDER[c.role] || 50;
        if (a.role === 'outline') oa = outlineTop ? 60 : 55; if (c.role === 'outline') oc = outlineTop ? 60 : 55;
        return oa - oc;
      });
      function drawGerber(layer) {
        const p = layer.parsed, col = layer.color;
        // 区域填充
        if (p.regions.length) {
          for (let ri = 0; ri < p.regions.length; ri++) {
            const pts = p.regions[ri].points;
            if (!pts.length) continue;
            ctx.beginPath();
            ctx.moveTo(px(pts[0].x), py(pts[0].y));
            for (let k = 1; k < pts.length; k++) ctx.lineTo(px(pts[k].x), py(pts[k].y));
            ctx.closePath();
            ctx.fillStyle = rgba(col, layer.role === 'outline' ? 0.08 : 0.20);
            ctx.fill();
            ctx.strokeStyle = rgba(col, 0.55); ctx.lineWidth = Math.max(0.8, 0.06 * sc); ctx.stroke();
          }
        }
        // 走线
        if (p.strokes.length) {
          ctx.strokeStyle = rgba(col, 0.9);
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          const limit = p.strokes.length > 50000 ? 50000 : p.strokes.length;
          for (let i = 0; i < limit; i++) {
            const s = p.strokes[i];
            ctx.lineWidth = Math.max(layer.role === 'outline' ? 1.4 : 0.7, s.width * sc);
            ctx.beginPath(); ctx.moveTo(px(s.x1), py(s.y1)); ctx.lineTo(px(s.x2), py(s.y2)); ctx.stroke();
          }
        }
        // 焊盘 / 闪绘
        if (p.flashes.length) {
          const limit = p.flashes.length > 40000 ? 40000 : p.flashes.length;
          for (let i = 0; i < limit; i++) {
            const f = p.flashes[i], ap = f.ap, pr = ap.params || [];
            const X = px(f.x), Y = py(f.y);
            ctx.fillStyle = col;
            if (ap.type === 'C') {
              const r = Math.max(0.8, (pr[0] || 0.2) * 0.5 * sc);
              ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.fill();
            } else if (ap.type === 'R') {
              const rw = Math.max(1.2, (pr[0] || 0.2) * sc), rh = Math.max(1.2, (pr[1] || 0.2) * sc);
              ctx.fillRect(X - rw / 2, Y - rh / 2, rw, rh);
            } else if (ap.type === 'O') {
              const rw = Math.max(1.2, (pr[0] || 0.2) * sc), rh = Math.max(1.2, (pr[1] || 0.2) * sc);
              const rr = Math.min(rw, rh) / 2;
              ctx.beginPath();
              if (rw >= rh) { ctx.roundRect ? ctx.roundRect(X - rw / 2, Y - rh / 2, rw, rh, rr) : ctx.rect(X - rw / 2, Y - rh / 2, rw, rh); }
              else { ctx.roundRect ? ctx.roundRect(X - rw / 2, Y - rh / 2, rw, rh, rr) : ctx.rect(X - rw / 2, Y - rh / 2, rw, rh); }
              ctx.fill();
            } else if (ap.type === 'P') {
              const d = Math.max(1.2, (pr[0] || 0.2) * sc), n = Math.max(3, Math.round(pr[1] || 6)), rot = (pr[2] || 0) * Math.PI / 180;
              ctx.beginPath();
              for (let k = 0; k < n; k++) {
                const a = rot + k / n * Math.PI * 2;
                const vx = X + Math.cos(a) * d / 2, vy = Y + Math.sin(a) * d / 2;
                if (k === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
              }
              ctx.closePath(); ctx.fill();
            } else {
              ctx.fillRect(X - 1.5, Y - 1.5, 3, 3);
            }
          }
        }
      }
      // 先画非钻孔、非板框；再画板框；最后钻孔（穿过所有层）
      ordered.forEach(function (layer) { if (layer.visible && layer.role !== 'drill' && !(outlineTop && layer.role === 'outline')) drawGerber(layer); });
      if (outlineTop) ordered.forEach(function (layer) { if (layer.visible && layer.role === 'outline') drawGerber(layer); });
      ordered.forEach(function (layer) {
        if (!layer.visible || layer.role !== 'drill') return;
        const holes = layer.parsed.holes || [];
        const limit = holes.length > 40000 ? 40000 : holes.length;
        for (let i = 0; i < limit; i++) {
          const hle = holes[i];
          const r = Math.max(1.5, (hle.dia || 0.8) * 0.5 * sc);
          ctx.beginPath(); ctx.arc(px(hle.x), py(hle.y), r, 0, Math.PI * 2);
          ctx.fillStyle = '#0b1220'; ctx.fill();
          ctx.strokeStyle = layer.color; ctx.lineWidth = Math.max(1, Math.min(2.5, r * 0.32)); ctx.stroke();
        }
      });
      updateHud();
    }
    function bindCheckboxes() {
      body.querySelectorAll('.pcb-layer-cb').forEach(function (cb) {
        cb.addEventListener('change', function () {
          const i = parseInt(cb.getAttribute('data-i'), 10);
          if (layers[i]) { layers[i].visible = cb.checked; draw(); }
        });
      });
    }
    function syncCheckboxes() {
      body.querySelectorAll('.pcb-layer-cb').forEach(function (cb) {
        const i = parseInt(cb.getAttribute('data-i'), 10);
        if (layers[i]) cb.checked = layers[i].visible;
      });
    }
    bindCheckboxes();
    const btnAllOn = body.querySelector('.pcb-all-on');
    const btnMainOnly = body.querySelector('.pcb-main-only');
    if (btnAllOn) btnAllOn.addEventListener('click', function () { layers.forEach(function (l) { l.visible = true; }); syncCheckboxes(); draw(); });
    if (btnMainOnly) btnMainOnly.addEventListener('click', function () { layers.forEach(function (l) { l.visible = !!l.isMain; }); syncCheckboxes(); draw(); });
    const btnOutline = body.querySelector('.pcb-cb-outline');
    if (btnOutline) btnOutline.addEventListener('click', function () { outlineTop = !outlineTop; btnOutline.classList.toggle('active', outlineTop); draw(); });
    const btnReset = body.querySelector('.pcb-reset');
    if (btnReset) btnReset.addEventListener('click', function () { zoom = 1; panX = 0; panY = 0; draw(); });
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      let lx = e.clientX, ly = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
      stage.classList.add('grabbing');
      function mv(ev) {
        const dx = ev.clientX - lx, dy = ev.clientY - ly; lx = ev.clientX; ly = ev.clientY;
        panX += dx; panY += dy; draw();
      }
      function up() {
        stage.classList.remove('grabbing');
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      }
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left - rect.width / 2 - panX, my = e.clientY - rect.top - rect.height / 2 - panY;
      const f = Math.exp(-e.deltaY * 0.0012);
      const newZoom = Math.max(0.25, Math.min(24, zoom * f));
      const k = newZoom / zoom;
      panX -= mx * (k - 1); panY -= my * (k - 1);
      zoom = newZoom; draw();
    }, { passive: false });
    canvas.addEventListener('dblclick', function () { zoom = 1; panX = 0; panY = 0; draw(); });
    window.addEventListener('resize', draw);
    api.onCleanup(function () { dead = true; window.removeEventListener('resize', draw); });
    draw();
  });
})();
