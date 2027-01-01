/* 星阅 AstroRead — 化学与生命科学：SDF/MOL 分子与 PDB 蛋白质结构 */
(function () {
  'use strict';
  const I = window.AstroIndustry;
  if (!I) return;
  const H = I.helpers;
  const esc = H.esc;

  const ELEMENT_COLORS = {
    C: '#94a3b8', H: '#f1f5f9', O: '#ef4444', N: '#3b82f6', S: '#eab308', P: '#f97316',
    F: '#22c55e', Cl: '#16a34a', Br: '#b45309', I: '#8b5cf6', Fe: '#c2410c', Zn: '#a1a1aa',
    Mg: '#4ade80', Ca: '#38bdf8', Na: '#a78bfa', K: '#c084fc', Se: '#fb923c', Cu: '#fb923c', Mn: '#c084fc'
  };
  const VDW = { C: 1.70, H: 1.20, O: 1.52, N: 1.55, S: 1.80, P: 1.80, F: 1.47, Cl: 1.75, Br: 1.85, I: 1.98, Fe: 1.94, Zn: 1.39, Mg: 1.73, Ca: 1.97 };
  const COV = { C: 0.76, H: 0.31, O: 0.66, N: 0.71, S: 1.05, P: 1.07, F: 0.57, Cl: 1.02, Br: 1.20, I: 1.39, Fe: 1.32, Zn: 1.22, Mg: 1.41, Ca: 1.76, Na: 1.66, K: 2.03, Se: 1.20, Cu: 1.32, Mn: 1.39 };
  const MASS = { H: 1.008, C: 12.011, N: 14.007, O: 15.999, S: 32.06, P: 30.974, F: 18.998, Cl: 35.45, Br: 79.904, I: 126.904, Fe: 55.845, Zn: 65.38, Mg: 24.305, Ca: 40.078, Na: 22.99, K: 39.098, Se: 78.971, Cu: 63.546, Mn: 54.938 };

  function normElem(s) {
    s = String(s || '').trim();
    if (!s) return 'C';
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  }
  function elemColor(el) { return ELEMENT_COLORS[normElem(el)] || '#a78bfa'; }
  function vdwR(el) { return VDW[normElem(el)] || 1.65; }
  function covR(el) { return COV[normElem(el)] || 0.8; }

  function formulaOf(atoms) {
    const c = {};
    atoms.forEach(function (a) { const el = normElem(a.el); c[el] = (c[el] || 0) + 1; });
    const keys = Object.keys(c);
    let order;
    if (c.C) {
      order = ['C'].concat(c.H ? ['H'] : []).concat(keys.filter(function (k) { return k !== 'C' && k !== 'H'; }).sort());
    } else order = keys.sort();
    return { formula: order.map(function (k) { return k + (c[k] > 1 ? c[k] : ''); }).join(''), counts: c, order: order };
  }
  function weightOf(atoms) {
    let w = 0, unknown = false;
    atoms.forEach(function (a) { const m = MASS[normElem(a.el)]; if (m == null) unknown = true; else w += m; });
    return unknown ? NaN : w;
  }

  /* ------------------------------ 解析 SDF / MOL / PDB ------------------------------ */
  function parseMolBlock(block, idx) {
    const lines = String(block || '').replace(/\r/g, '').split('\n');
    if (lines.length < 4) return { error: '块过短' };
    const counts = lines[3] || '';
    if (/V3000/i.test(counts)) return { unsupported: 'V3000' };
    const na = parseInt(counts.slice(0, 3), 10), nb = parseInt(counts.slice(3, 6), 10);
    if (!(na > 0) || !Number.isFinite(na)) return { error: '缺少原子数' };
    const atoms = [];
    for (let i = 0; i < na && 4 + i < lines.length; i++) {
      const l = lines[4 + i];
      const x = parseFloat(l.slice(0, 10)), y = parseFloat(l.slice(10, 20)), z = parseFloat(l.slice(20, 30));
      const sym = l.slice(31, 34).trim() || (l.slice(31).trim().split(/\s+/)[0] || '');
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      atoms.push({ x: x, y: y, z: z, el: normElem(sym), name: sym });
    }
    if (!atoms.length) return { error: '没有有效原子坐标' };
    const bonds = [];
    const bondStart = 4 + na;
    for (let i = 0; i < nb && bondStart + i < lines.length; i++) {
      const l = lines[bondStart + i];
      const a = parseInt(l.slice(0, 3), 10) - 1, b = parseInt(l.slice(3, 6), 10) - 1, order = parseInt(l.slice(6, 9), 10) || 1;
      if (a >= 0 && b >= 0 && a < atoms.length && b < atoms.length && a !== b && a !== b) bonds.push({ a: a, b: b, order: order });
    }
    const props = {};
    let p = bondStart + nb;
    // 跳过 M  CHG / M  ISO 等属性行直到 M  END
    while (p < lines.length && !/^M\s+END/i.test(lines[p])) p++;
    p++;
    while (p < lines.length) {
      const line = (lines[p] || '').trim();
      const m = line.match(/^>\s*<([^>]+)>/);
      if (m) {
        const key = m[1].trim(); const vals = [];
        p++;
        while (p < lines.length && lines[p].trim() !== '' && !/^>/.test(lines[p])) { vals.push(lines[p].trim()); p++; }
        props[key] = vals.join(' ');
      } else p++;
    }
    const title = (lines[0] || '').trim() || ('分子 ' + (idx + 1));
    return { name: title, atoms: atoms, bonds: bonds, props: props };
  }
  function parseSdf(text) {
    const blocks = String(text || '').split(/\$\$\$\$/);
    const records = [];
    let v3000 = 0, errors = 0;
    for (let i = 0; i < blocks.length; i++) {
      let b = blocks[i];
      if (i > 0) b = b.replace(/^\r?\n/, '');
      if (!b.trim()) continue;
      const r = parseMolBlock(b, records.length);
      if (r.unsupported) { v3000++; continue; }
      if (r.error) { errors++; continue; }
      records.push(r);
      if (records.length >= 60) break;
    }
    return { records: records, v3000: v3000, errors: errors };
  }
  function parsePdb(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const meta = { title: '', pdbId: '', header: '', resolution: '', method: '', modelCount: 0 };
    const rawAtoms = [];
    const serialToIndex = new Map();
    const conectPairs = [];
    let sawModel = false, atomsClosed = false, waters = 0;
    const validTwo = { HE: 'He', LI: 'Li', BE: 'Be', NE: 'Ne', NA: 'Na', MG: 'Mg', AL: 'Al', SI: 'Si', CL: 'Cl', AR: 'Ar', CA: 'Ca', FE: 'Fe', ZN: 'Zn', CU: 'Cu', MN: 'Mn', CO: 'Co', NI: 'Ni', BR: 'Br', SE: 'Se', PT: 'Pt', AU: 'Au', AG: 'Ag', HG: 'Hg', PB: 'Pb', CD: 'Cd', CR: 'Cr' };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (line.length < 6) continue;
      const rec = line.slice(0, 6).trim();
      if (rec === 'TITLE') { meta.title += (meta.title ? ' ' : '') + line.slice(10).trim(); continue; }
      if (rec === 'HEADER') { meta.header = line.slice(10, 50).trim(); meta.pdbId = line.slice(62, 66).trim(); continue; }
      if (rec === 'REMARK') {
        const m = line.match(/RESOLUTION\.\s+([\d.]+)\s+ANGSTROM/i);
        if (m && !meta.resolution) meta.resolution = m[1];
        continue;
      }
      if (rec === 'EXPDTA') { meta.method = line.slice(10).trim(); continue; }
      if (rec === 'MODEL') { meta.modelCount++; sawModel = true; if (meta.modelCount > 1) atomsClosed = true; continue; }
      if (rec === 'ENDMDL') { if (sawModel) atomsClosed = true; continue; }
      if (rec === 'CONECT' && !atomsClosed) {
        const nums = line.slice(6).trim().split(/\s+/).map(function (x) { return parseInt(x, 10); }).filter(function (n) { return Number.isFinite(n); });
        if (nums.length >= 2) { const a = nums[0]; for (let k = 1; k < nums.length; k++) conectPairs.push([a, nums[k]]); }
        continue;
      }
      if (rec !== 'ATOM' && rec !== 'HETATM') continue;
      if (atomsClosed) continue;
      const alt = line[16];
      if (alt && alt !== ' ' && alt !== 'A' && alt !== '1') continue;
      const resName = line.slice(17, 20).trim();
      if (resName === 'HOH' || resName === 'WAT') { waters++; continue; }
      const x = parseFloat(line.slice(30, 38)), y = parseFloat(line.slice(38, 46)), z = parseFloat(line.slice(46, 54));
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
      let el = line.slice(76, 78).trim();
      if (!el) {
        const rawName = line.slice(12, 16);
        if (rawName[0] !== ' ' && rawName.trim().length >= 2) {
          const two = rawName.trim().slice(0, 2).toUpperCase();
          if (validTwo[two]) el = validTwo[two]; else el = rawName.trim().charAt(0);
        } else el = rawName.trim().charAt(0);
      }
      el = normElem(el);
      const serial = parseInt(line.slice(6, 11), 10);
      const atom = {
        x: x, y: y, z: z, el: el, name: line.slice(12, 16).trim(), resName: resName,
        chain: line.slice(21, 22).trim() || '-', resSeq: line.slice(22, 26).trim(), het: rec === 'HETATM'
      };
      serialToIndex.set(serial, rawAtoms.length);
      rawAtoms.push(atom);
    }
    let truncated = 0;
    let atoms = rawAtoms;
    if (atoms.length > 4500) { truncated = atoms.length - 4500; atoms = atoms.slice(0, 4500); }
    const bonds = [];
    const conectOk = conectPairs.filter(function (p) { return serialToIndex.has(p[0]) && serialToIndex.has(p[1]); });
    if (conectOk.length >= 8 && conectOk.length > atoms.length * 0.2) {
      const seen = new Set();
      conectOk.forEach(function (p) {
        const a = serialToIndex.get(p[0]), b = serialToIndex.get(p[1]);
        if (a >= atoms.length || b >= atoms.length || a === b) return;
        const key = a < b ? a + '-' + b : b + '-' + a;
        if (seen.has(key)) return; seen.add(key);
        bonds.push({ a: a, b: b, order: 1 });
      });
    } else if (atoms.length <= 2200) {
      inferBonds(atoms, bonds);
    }
    const chains = {}, residues = new Set();
    let hetCount = 0;
    atoms.forEach(function (a) {
      if (a.het) hetCount++;
      else {
        chains[a.chain] = (chains[a.chain] || 0) + 1;
        residues.add(a.chain + '|' + a.resSeq + '|' + a.resName);
      }
    });
    return { meta: meta, atoms: atoms, bonds: bonds, truncatedAtoms: truncated, waters: waters, chains: Object.keys(chains), residueCount: residues.size, hetCount: hetCount };
  }
  function inferBonds(atoms, bonds) {
    const cell = 3.0, grid = new Map();
    function gi(v) { return Math.floor(v / cell); }
    for (let i = 0; i < atoms.length; i++) {
      const a = atoms[i];
      const cx = gi(a.x), cy = gi(a.y), cz = gi(a.z);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) {
        const arr = grid.get((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz));
        if (!arr) continue;
        for (let k = 0; k < arr.length; k++) {
          const j = arr[k], b = atoms[j];
          const ddx = a.x - b.x, ddy = a.y - b.y, ddz = a.z - b.z;
          const d2 = ddx * ddx + ddy * ddy + ddz * ddz;
          if (d2 < 0.16 || d2 > 6.76) continue;
          const maxD = covR(a.el) + covR(b.el) + 0.45;
          if (d2 <= maxD * maxD) bonds.push({ a: j, b: i, order: 1 });
        }
      }
      const key = cx + ',' + cy + ',' + cz;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(i);
    }
  }

  /* ------------------------------ 分子三维查看器 ------------------------------ */
  function shade(hex, amt) {
    const h = String(hex || '#999').replace('#', '');
    if (h.length < 6) return hex;
    let r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    if (amt >= 0) { r += (255 - r) * amt; g += (255 - g) * amt; b += (255 - b) * amt; }
    else { r *= (1 + amt); g *= (1 + amt); b *= (1 + amt); }
    return 'rgb(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ')';
  }
  function createMolViewer(root, api, token, initialMol) {
    const stage = root.querySelector('.ind-stage-3d');
    const canvas = root.querySelector('.ind-mol-canvas');
    const ctx = canvas.getContext('2d');
    const hudLeft = root.querySelector('.mol-hud-left');
    const hudRight = root.querySelector('.mol-hud-right');
    const hudMode = root.querySelector('.mol-hud-mode');
    const btnReset = root.querySelector('.mol-reset');
    const btnSpin = root.querySelector('.mol-spin');
    const btnLabels = root.querySelector('.mol-labels');
    const btnSpace = root.querySelector('.mol-space');
    let mol = null, center = [0, 0, 0], radius = 5;
    let rotX = -0.35, rotY = 0.6, zoom = 1, spin = false, labels = false, space = false;
    let dead = false, raf = 0;
    function computeBounds() {
      let sx = 0, sy = 0, sz = 0;
      const n = mol.atoms.length || 1;
      mol.atoms.forEach(function (a) { sx += a.x; sy += a.y; sz += a.z; });
      center = [sx / n, sy / n, sz / n];
      let r = 0;
      mol.atoms.forEach(function (a) { const d = Math.hypot(a.x - center[0], a.y - center[1], a.z - center[2]); if (d > r) r = d; });
      radius = Math.max(1.2, r);
    }
    function updateButtons() {
      if (btnSpin) { btnSpin.textContent = spin ? '暂停旋转' : '自动旋转'; btnSpin.classList.toggle('active', spin); }
      if (btnLabels) { btnLabels.textContent = labels ? '隐藏标注' : '元素标注'; btnLabels.classList.toggle('active', labels); }
      if (btnSpace) { btnSpace.textContent = space ? '球棍模型' : '空间填充'; btnSpace.classList.toggle('active', space); }
      if (hudMode) hudMode.textContent = space ? '空间填充模型' : '球棍模型';
    }
    function resize() {
      const dpr = window.devicePixelRatio || 1;
      const rect = stage.getBoundingClientRect();
      const w = Math.max(50, Math.round(rect.width)), h = Math.max(50, Math.round(rect.height));
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
      return { w: w, h: h, dpr: dpr };
    }
    function draw() {
      if (dead || !mol) return;
      const dim = resize();
      const w = dim.w, h = dim.h, dpr = dim.dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const atoms = mol.atoms, bonds = mol.bonds || [];
      const cy = Math.cos(rotY), sy = Math.sin(rotY), cx = Math.cos(rotX), sx = Math.sin(rotX);
      const focal = radius * 3.4;
      const baseScale = Math.min(w, h) * 0.44 / radius * zoom;
      const proj = new Array(atoms.length);
      for (let i = 0; i < atoms.length; i++) {
        const a = atoms[i];
        const x0 = a.x - center[0], y0 = a.y - center[1], z0 = a.z - center[2];
        const x1 = x0 * cy + z0 * sy;
        const z1 = -x0 * sy + z0 * cy;
        const y2 = y0 * cx - z1 * sx;
        const z2 = y0 * sx + z1 * cx;
        const p = focal / (focal + z2);
        proj[i] = { sx: w / 2 + x1 * p * baseScale, sy: h / 2 - y2 * p * baseScale, z: z2, p: p };
      }
      const items = [];
      for (let i = 0; i < bonds.length; i++) {
        const b = bonds[i], pa = proj[b.a], pb = proj[b.b];
        if (!pa || !pb) continue;
        const pm = (pa.p + pb.p) / 2;
        items.push({ kind: 'bond', a: b.a, b: b.b, pa: pa, pb: pb, depth: (pa.z + pb.z) / 2 + 0.05, order: b.order || 1, w: Math.max(1, 0.15 * 2 * pm * baseScale) });
      }
      for (let i = 0; i < atoms.length; i++) {
        const a = atoms[i], p = proj[i];
        const rr = (space ? vdwR(a.el) * 0.58 : 0.30) * p.p * baseScale;
        items.push({ kind: 'atom', i: i, atom: a, p: p, depth: p.z, r: Math.max(1.4, rr) });
      }
      items.sort(function (a, b) { return b.depth - a.depth; });
      for (let k = 0; k < items.length; k++) {
        const it = items[k];
        if (it.kind === 'bond') {
          if (space) continue;
          const ca = elemColor(atoms[it.a].el), cb = elemColor(atoms[it.b].el);
          ctx.strokeStyle = shade(ca, -0.12);
          ctx.lineCap = 'round';
          const dx = it.pb.sx - it.pa.sx, dy = it.pb.sy - it.pa.sy, len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len, ny = dx / len;
          const offs = it.order === 3 ? [-1, 0, 1] : (it.order === 2 ? [-0.6, 0.6] : [0]);
          ctx.lineWidth = it.order === 3 ? Math.max(0.8, it.w * 0.42) : (it.order === 2 ? Math.max(0.9, it.w * 0.55) : Math.max(1.1, it.w));
          for (let o = 0; o < offs.length; o++) {
            const ox = nx * it.w * 0.52 * offs[o], oy = ny * it.w * 0.52 * offs[o];
            ctx.beginPath(); ctx.moveTo(it.pa.sx + ox, it.pa.sy + oy); ctx.lineTo(it.pb.sx + ox, it.pb.sy + oy); ctx.stroke();
          }
        } else {
          const a = it.atom, r = it.r, x = it.p.sx, y = it.p.sy, col = elemColor(a.el);
          const grd = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.12, x, y, r * 1.04);
          grd.addColorStop(0, shade(col, 0.55));
          grd.addColorStop(0.55, col);
          grd.addColorStop(1, shade(col, -0.42));
          ctx.fillStyle = grd;
          ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
          if (labels && r >= 4.2 && a.el !== 'C' && a.el !== 'H') {
            const fs = Math.max(8, Math.min(12, r * 0.85));
            ctx.font = '700 ' + fs + 'px ui-sans-serif, system-ui, sans-serif';
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(5,8,15,.72)'; ctx.strokeText(a.el, x, y + 0.5);
            ctx.fillStyle = '#ffffff'; ctx.fillText(a.el, x, y + 0.5);
          }
        }
      }
    }
    function frameLoop() {
      if (dead || !spin) return;
      rotY += 0.012;
      draw();
      raf = requestAnimationFrame(frameLoop);
    }
    function setMol(next) {
      mol = next;
      computeBounds();
      rotX = -0.35; rotY = 0.6; zoom = 1; space = false;
      labels = mol.atoms.length <= 120;
      if (hudLeft) hudLeft.textContent = H.truncate(mol.name || '分子结构', 26);
      if (hudRight) hudRight.textContent = '原子 ' + mol.atoms.length + ' · 化学键 ' + (mol.bonds || []).length;
      updateButtons();
      draw();
    }
    function resizeDraw() { draw(); }
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      let lx = e.clientX, ly = e.clientY, moved = false;
      try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
      stage.classList.add('grabbing');
      function mv(ev) {
        const dx = ev.clientX - lx, dy = ev.clientY - ly; lx = ev.clientX; ly = ev.clientY;
        rotY += dx * 0.009; rotX = Math.max(-1.55, Math.min(1.55, rotX + dy * 0.009)); moved = true; draw();
      }
      function up() {
        stage.classList.remove('grabbing');
        window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      }
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      zoom = Math.max(0.35, Math.min(8, zoom * Math.exp(-e.deltaY * 0.0012)));
      draw();
    }, { passive: false });
    canvas.addEventListener('dblclick', function () { rotX = -0.35; rotY = 0.6; zoom = 1; draw(); });
    if (btnReset) btnReset.addEventListener('click', function () { rotX = -0.35; rotY = 0.6; zoom = 1; draw(); });
    if (btnSpin) btnSpin.addEventListener('click', function () {
      spin = !spin; updateButtons();
      if (spin) raf = requestAnimationFrame(frameLoop); else cancelAnimationFrame(raf);
    });
    if (btnLabels) btnLabels.addEventListener('click', function () { labels = !labels; updateButtons(); draw(); });
    if (btnSpace) btnSpace.addEventListener('click', function () { space = !space; updateButtons(); draw(); });
    window.addEventListener('resize', resizeDraw);
    api.onCleanup(function () {
      dead = true; cancelAnimationFrame(raf);
      window.removeEventListener('resize', resizeDraw);
      if (btnSpin) spin = false;
    });
    setMol(initialMol);
    return { setMol: setMol, redraw: draw };
  }

  function legendHtml(atoms) {
    const c = {};
    atoms.forEach(function (a) { const el = normElem(a.el); c[el] = (c[el] || 0) + 1; });
    const list = Object.keys(c).sort(function (a, b) { return c[b] - c[a]; }).slice(0, 12);
    return '<div class="ind-legend">' + list.map(function (el) {
      return '<span><i style="background:' + elemColor(el) + '"></i>' + esc(el) + ' <b style="color:var(--text3);font-weight:600">' + c[el] + '</b></span>';
    }).join('') + '</div>';
  }
  function viewerShellHtml(recordsToolbar) {
    return '<div class="ind-split">' +
      '<div class="ind-viewer" data-mol-viewer>' +
        '<div class="ind-stage ind-stage-3d">' +
          '<canvas class="ind-mol-canvas" aria-label="分子三维结构"></canvas>' +
          '<div class="ind-hud tl"><span class="ind-hud-chip mol-hud-left">分子结构</span></div>' +
          '<div class="ind-hud tr"><span class="ind-hud-chip mol-hud-right"></span></div>' +
          '<div class="ind-hud bl"><span class="ind-hud-chip">拖动旋转 · 滚轮缩放 · 双击复位</span></div>' +
          '<div class="ind-hud br"><span class="ind-hud-chip mol-hud-mode">球棍模型</span></div>' +
        '</div>' +
        '<div class="ind-viewer-bar">' +
          (recordsToolbar || '<div class="ind-records"></div>') +
          '<div class="ind-ctrl-btns"><button class="ind-btn mol-reset">复位视角</button><button class="ind-btn mol-spin">自动旋转</button><button class="ind-btn mol-labels">元素标注</button><button class="ind-btn mol-space">空间填充</button></div>' +
        '</div>' +
      '</div>' +
      '<aside class="ind-side ind-mol-side"></aside>' +
    '</div>';
  }

  /* ====================== SDF / MOL ====================== */
  I.register('molecule', async function (entry, body, token, opts, api) {
    const rt = await I.readText(entry, api, token, 24 * 1024 * 1024);
    api.check(token);
    const ext = String(entry.ext || H.extOf(entry.name)).toLowerCase();
    if (ext === 'pdb' || ext === 'ent') {
      const pdb = parsePdb(rt.text);
      if (!pdb.atoms.length) {
        I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'PDB 蛋白质结构', message: '未在 PDB 文件中找到 ATOM / HETATM 原子坐标记录。', tone: 'warn' });
        return;
      }
      const m = pdb.meta;
      opts.setExtra(' · PDB · ' + pdb.atoms.length + ' 个原子');
      const heroTitle = m.title ? H.truncate(m.title, 46) : entry.name;
      const noteParts = [];
      if (pdb.truncatedAtoms) noteParts.push('原子数超过显示上限，仅显示前 4500 个原子（省略 ' + pdb.truncatedAtoms + ' 个）');
      if (pdb.atoms.length > 2200) noteParts.push('蛋白较大，未进行距离成键推断');
      if (m.modelCount > 1) noteParts.push('含 ' + m.modelCount + ' 个 MODEL，仅展示第 1 个模型');
      if (pdb.waters) noteParts.push('已隐藏 ' + pdb.waters + ' 个水分子（HOH）');
      const sideInfo =
        I.panel('蛋白信息', I.metaGrid([
          ['标题', m.title || entry.name], ['PDB ID', m.pdbId || '—'], ['实验方法', m.method || '—'],
          ['分辨率', m.resolution ? m.resolution + ' Å' : '—'], ['链', pdb.chains.length ? pdb.chains.join(', ') : '—'],
          ['氨基酸残基', String(pdb.residueCount)], ['原子数', H.fmtInt(pdb.atoms.length)], ['化学键', H.fmtInt(pdb.bonds.length)],
          ['HETATM 原子', String(pdb.hetCount)], ['水分子（隐藏）', String(pdb.waters)]
        ])) +
        I.panel('元素配色', legendHtml(pdb.atoms)) +
        I.panel('说明', '<div class="ind-note" style="background:var(--surface-soft);border-color:var(--line)"><svg class="ic"><use href="#i-info"/></svg><span>PDB 根据原子坐标与共价半径推断连接关系并做球棍模型展示；不显示二级结构缎带、表面静电势或氢键网络。</span></div>');
      body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
        I.hero({ mark: (window.Kinds.META.molecule || {}).mark, grad: 'linear-gradient(140deg,#be185d,#f9a8d4)', eyebrow: '生物医药 · 蛋白质结构', title: heroTitle, sub: 'PDB 结构文件：读取 ATOM / HETATM 坐标、残基与链信息，生成可旋转缩放的球棍三维预览。', chips: [{ text: 'PDB', tone: 'accent' }, m.pdbId || '', m.method || '', m.resolution ? '分辨率 ' + m.resolution + ' Å' : '', rt.encoding] }) +
        I.stats([
          { label: '原子数', value: H.fmtInt(pdb.atoms.length), hint: '含 HETATM ' + pdb.hetCount + ' 个' },
          { label: '化学键', value: H.fmtInt(pdb.bonds.length), hint: pdb.bonds.length ? '距离推断 / CONECT' : '未推断' },
          { label: '残基 / 链', value: pdb.residueCount + ' / ' + pdb.chains.length, hint: pdb.chains.length ? '链 ' + pdb.chains.join(', ') : '—' },
          { label: '分辨率', value: m.resolution ? m.resolution + ' Å' : '—', hint: m.method || 'PDB 结构' }
        ]) +
        (noteParts.length ? I.notice(noteParts.join('；') + '。', 'warn') : '') +
        viewerShellHtml() +
        I.notice('PDB 仅支持标准 ATOM / HETATM 记录与 CONECT；不解析 mmCIF、多构象交替位置、电子密度图与配体化学键级。', 'warn') +
        '</div></div>';
      const viewerRoot = body.querySelector('[data-mol-viewer]');
      const sideEl = body.querySelector('.ind-mol-side');
      sideEl.innerHTML = sideInfo;
      createMolViewer(viewerRoot, api, token, { name: m.pdbId || m.title || entry.name, atoms: pdb.atoms, bonds: pdb.bonds });
      return;
    }
    const sdf = parseSdf(rt.text);
    if (!sdf.records.length) {
      I.boundary(entry, body, token, opts, api, {
        title: entry.name, sub: 'SDF / MOL 分子结构',
        message: sdf.v3000 ? '检测到 V3000 格式分子块，当前版本仅支持 V2000 MOL / SDF 结构解析。' : '未找到有效的 V2000 MOL / SDF 分子记录（缺少原子数或坐标）。',
        tone: 'warn'
      });
      return;
    }
    const recCount = sdf.records.length;
    const first = sdf.records[0];
    const f0 = formulaOf(first.atoms), w0 = weightOf(first.atoms);
    opts.setExtra(' · SDF · ' + recCount + ' 个分子');
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({ mark: (window.Kinds.META.molecule || {}).mark, grad: 'linear-gradient(140deg,#be185d,#f9a8d4)', eyebrow: '化学与制药 · 分子结构', title: entry.name, sub: '解析 V2000 MOL / SDF 多记录分子文件：元素、化学键、分子式与属性字段，并以球棍 / 空间填充模型三维展示。', chips: [{ text: ext === 'sdf' ? 'SDF' : 'MOL', tone: 'accent' }, 'V2000', recCount + ' 个分子记录', rt.encoding] }) +
      I.stats([
        { label: '分子记录', value: H.fmtInt(recCount), hint: sdf.v3000 ? '另有 ' + sdf.v3000 + ' 条 V3000 记录暂不支持' : 'SDF 多记录' },
        { label: '原子数', value: H.fmtInt(first.atoms.length), hint: '当前记录', cls: 'mol-stat-atoms' },
        { label: '化学键', value: H.fmtInt(first.bonds.length), hint: '当前记录', cls: 'mol-stat-bonds' },
        { label: '相对分子质量', value: Number.isFinite(w0) ? H.fmtNum(w0, 2) : '—', hint: f0.formula || '—', cls: 'mol-stat-mw' }
      ]) +
      viewerShellHtml('<div class="ind-records">' + sdf.records.map(function (r, i) {
        return '<button class="ind-pill mol-rec' + (i === 0 ? ' active' : '') + '" data-r="' + i + '" title="' + esc(r.name) + '">' + esc(H.truncate(r.name, 12)) + '</button>';
      }).join('') + '</div>') +
      (sdf.v3000 ? I.notice('检测到 ' + sdf.v3000 + ' 条 V3000 格式记录，已跳过；当前仅解析 V2000 MOL / SDF 块。', 'warn') : '') +
      I.notice('三维模型由原子坐标与成键表离线绘制；不计算电荷、立体化学、氢键、分子对接或量子化学性质，相对分子质量按常见元素平均原子量估算。', 'warn') +
      '</div></div>';
    const viewerRoot = body.querySelector('[data-mol-viewer]');
    const sideEl = body.querySelector('.ind-mol-side');
    const statAtoms = body.querySelector('.mol-stat-atoms .ind-stat-v');
    const statBonds = body.querySelector('.mol-stat-bonds .ind-stat-v');
    const statMw = body.querySelector('.mol-stat-mw .ind-stat-v');
    const statMwHint = body.querySelector('.mol-stat-mw .ind-stat-h');
    function recInfoHtml(rec) {
      const f = formulaOf(rec.atoms), w = weightOf(rec.atoms);
      const propEntries = Object.keys(rec.props || {});
      const propsHtml = propEntries.length ? I.panel('SDF 属性字段', I.table(['字段', '值'], propEntries.map(function (k) { return [{ text: k, cls: 'strong' }, { text: rec.props[k], cls: 'mono' }]; }), { cls: 'full' })) : '';
      return I.panel('分子信息', I.metaGrid([
        ['名称', rec.name], ['原子数', String(rec.atoms.length)], ['化学键', String(rec.bonds.length)],
        ['分子式', f.formula || '—'], ['相对分子质量', Number.isFinite(w) ? H.fmtNum(w, 2) : '—'],
        ['元素组成', f.order.map(function (k) { return k + ' × ' + f.counts[k]; }).slice(0, 8).join(' · ')]
      ])) + propsHtml + I.panel('元素配色', legendHtml(rec.atoms));
    }
    const viewer = createMolViewer(viewerRoot, api, token, first);
    sideEl.innerHTML = recInfoHtml(first);
    body.querySelectorAll('.mol-rec').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const idx = parseInt(btn.getAttribute('data-r'), 10);
        const rec = sdf.records[idx];
        if (!rec) return;
        body.querySelectorAll('.mol-rec').forEach(function (b) { b.classList.toggle('active', b === btn); });
        const f = formulaOf(rec.atoms), w = weightOf(rec.atoms);
        if (statAtoms) statAtoms.textContent = H.fmtInt(rec.atoms.length);
        if (statBonds) statBonds.textContent = H.fmtInt(rec.bonds.length);
        if (statMw) statMw.textContent = Number.isFinite(w) ? H.fmtNum(w, 2) : '—';
        if (statMwHint) statMwHint.textContent = f.formula || '—';
        sideEl.innerHTML = recInfoHtml(rec);
        viewer.setMol(rec);
      });
    });
  });
})();
