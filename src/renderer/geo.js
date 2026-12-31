/* 星阅 AstroRead — CAD 与地理测绘专业格式预览
 * CAD：DWG / DXF / DWFx / SXF / Jw_cad（ezpzfile-cad，MIT）；DWF 经典 / DGN 等给出明确说明卡
 * GIS：SHP(+DBF/PRJ) / DBF / SHX / KML / KMZ / GPX / GeoJSON / GML
 * 测绘：CASS .dat、XYZ/PTS 坐标点、LAS 点云（LAZ 说明卡）
 * 本文件依赖 window.omni 与 Kinds，由 preview.js 调用 GeoPreview.render()
 */
(function () {
  'use strict';

  const G = {};
  const PALETTE = ['#2e6bff', '#0c7a48', '#d97706', '#dc2626', '#7c3aed', '#0891b2', '#be185d', '#65a30d', '#475569', '#b45309'];
  const ELEV_STOPS = [[37, 99, 235], [6, 182, 212], [34, 197, 94], [234, 179, 8], [249, 115, 22], [220, 38, 38]];
  const CLASS_NAMES = ['未分类', '未定义', '地面', '低植被', '中植被', '高植被', '建筑物', '低噪点', '模型关键点', '水体', '铁路', '路面', '重叠点', '护墙', '线状物', '塔架', '连接件', '桥', '高噪点', '保留'];
  const CLASS_COLORS = ['#64748b', '#94a3b8', '#16a34a', '#4ade80', '#22c55e', '#15803d', '#f97316', '#ef4444', '#eab308', '#0ea5e9', '#a855f7', '#dc2626', '#c084fc', '#fbbf24', '#84cc16', '#fb7185', '#d97706', '#14b8a6', '#7f1d1d', '#525252'];
  const TYPE_LABEL = { point: '点', line: '线', polygon: '面' };
  const MAX_SHP_POINTS = 600000;
  const MAX_FEATURES = 20000;
  const MAX_TABLE_ROWS = 300;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function u8(x) { return x instanceof Uint8Array ? x : new Uint8Array(x); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmtInt(n) { return Number(n || 0).toLocaleString('en-US'); }
  function fmtNum(v, digits) {
    if (!Number.isFinite(v)) return '—';
    const d = digits == null ? 3 : digits;
    return Number(v).toFixed(d).replace(/\.?0+$/, function (m) { return m.indexOf('.') === 0 ? '' : m; });
  }
  function fmtCoord(v, unit) {
    if (!Number.isFinite(v)) return '—';
    if (unit === 'deg') return v.toFixed(6);
    return Number(v).toLocaleString('en-US', { maximumFractionDigits: 3 });
  }
  function shortText(s, n) {
    const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n - 1) + '…' : t;
  }
  function propText(v) {
    if (v == null) return '';
    if (typeof v === 'object') { try { return shortText(JSON.stringify(v), 240); } catch (e) { return '[对象]'; } }
    return shortText(String(v), 240);
  }
  function stripHtml(s) {
    return String(s == null ? '' : s).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function extLower(p) {
    const m = String(p || '').match(/\.([^./\\]+)$/);
    return m ? m[1].toLowerCase() : '';
  }
  function siblingPath(p, ext) {
    const s = String(p || '');
    if (/\.[^./\\]+$/.test(s)) return s.replace(/\.[^./\\]+$/, '.' + ext);
    return s + '.' + ext;
  }
  function typeLabel(t) { return TYPE_LABEL[t] || t || '要素'; }

  /* ======================================================================
   * CAD 图纸（DWG / DXF / DWFx / SXF / JWW）
   * ==================================================================== */
  let cadLibPromise = null;
  function loadCadLib() {
    if (!cadLibPromise) cadLibPromise = import('../../node_modules/ezpzfile-cad/dist/index.js');
    return cadLibPromise;
  }

  function cadFallbackCard(entry, body, token, opts, api, title, msg, extraRows) {
    if (!api.alive(token)) return;
    body.innerHTML = api.cardHtml(entry, {
      grad: 'linear-gradient(140deg,#92400e,#f59e0b)', mark: 'CAD',
      sub: title || 'CAD 图纸', msg: msg,
      buttons: api.BTN_OPEN_EXT + api.BTN_LOCATE,
      metaExtra: extraRows || null
    });
    api.bindCardActions(body, entry, opts);
  }

  // 有些 DWG 带有极少量远离主图的离群实体（如外部参照点、构造线端点），
  // 库会按整张图纸尺寸出图导致主体缩成一个小点。这里按可见图元的分位数范围裁剪 SVG 视口。
  function cropCadSvg(svg, sheet, hiddenByName) {
    try {
      const size = sheet && sheet.size;
      const W = size && size.w, H = size && size.h;
      if (!(W > 0 && H > 0)) return svg;
      const m = /^<svg[^>]*width="([^"]+)"[^>]*height="([^"]+)"[^>]*viewBox="0 0 ([^"]+) ([^"]+)"[^>]*>/.exec(svg);
      if (!m) return svg;
      const tr = /<g transform="translate\(0 ([^"]+)\) scale\(1 -1\)"/.exec(svg);
      if (!tr || Math.abs(Number(tr[1]) - H) > 0.5) return svg;
      const xs = [], ys = [];
      (sheet.items || []).forEach(function (it) {
        if (hiddenByName.get(String(it.layer || '0'))) return;
        if (it.pts && it.pts.length >= 2) {
          for (let i = 0; i + 1 < it.pts.length; i += 2) { xs.push(it.pts[i]); ys.push(it.pts[i + 1]); }
        } else if (it.x != null && it.y != null) {
          xs.push(it.x); ys.push(it.y);
        } else if (it.cx != null && it.cy != null) {
          const r = Math.abs(it.r || 0);
          xs.push(it.cx - r, it.cx + r); ys.push(it.cy - r, it.cy + r);
        }
      });
      if (xs.length < 24) return svg;
      const sx = xs.slice().sort(function (a, b) { return a - b; });
      const sy = ys.slice().sort(function (a, b) { return a - b; });
      const qx = function (p) { return sx[Math.floor((sx.length - 1) * p)]; };
      const qy = function (p) { return sy[Math.floor((sy.length - 1) * p)]; };
      let rx0 = qx(0.001), rx1 = qx(0.999), ry0 = qy(0.001), ry1 = qy(0.999);
      let cw = rx1 - rx0, ch = ry1 - ry0;
      if (!(cw > 0 && ch > 0)) return svg;
      // 主体本来就铺满图纸时不裁剪（避免裁掉图框、边框）
      if (cw * ch > W * H * 0.32) return svg;
      if (cw > W * 0.9 || ch > H * 0.9) return svg;
      const margin = Math.max(cw, ch) * 0.045;
      rx0 -= margin; rx1 += margin; ry0 -= margin; ry1 += margin;
      rx0 = Math.max(0, rx0); ry0 = Math.max(0, ry0);
      rx1 = Math.min(W, rx1); ry1 = Math.min(H, ry1);
      cw = rx1 - rx0; ch = ry1 - ry0;
      if (!(cw > 0 && ch > 0)) return svg;
      const sy0 = H - ry1;
      const num = function (n) { return String(Math.round(n * 1000) / 1000); };
      return '<svg xmlns="http://www.w3.org/2000/svg" width="' + num(cw) + 'mm" height="' + num(ch) + 'mm" viewBox="' + num(rx0) + ' ' + num(sy0) + ' ' + num(cw) + ' ' + num(ch) + '">' + svg.slice(m[0].length);
    } catch (e) { return svg; }
  }

  // 大范围地形图缩放到窗口时，固定 0.18mm 的纸面线宽会细到看不见；按视口尺寸给一个最小屏幕线宽。
  function normalizeCadStrokes(svg) {
    const m = /viewBox="([^"]+)"/.exec(svg);
    if (!m) return svg;
    const vb = m[1].trim().split(/\s+/).map(Number);
    if (vb.length !== 4 || !(vb[2] > 0) || !(vb[3] > 0)) return svg;
    const minStroke = Math.max(vb[2], vb[3]) / 650;
    return svg.replace(/stroke-width="([0-9.]+)"/g, function (all, v) {
      const n = Number(v);
      return Number.isFinite(n) && n < minStroke ? 'stroke-width="' + (Math.round(minStroke * 1000) / 1000) + '"' : all;
    });
  }

  async function renderCad(entry, body, token, opts, api) {
    const ext = extLower(entry.name || entry.path);
    if (ext === 'dgn') {
      opts.setExtra(' · DGN · 暂不支持直接渲染');
      cadFallbackCard(entry, body, token, opts, api, 'MicroStation DGN',
        '当前内置 CAD 引擎可以读取 DWG、DXF、DWFx、SXF、Jw_cad 等二维图纸，暂不支持 MicroStation <b>.dgn</b> 的二进制图形。<br>可以在 MicroStation 或 ODA 查看器中另存为 DWG / DXF 后再用星阅打开。');
      return;
    }
    if ((entry.size || 0) > 120 * 1024 * 1024) {
      opts.setExtra(' · CAD 图纸');
      cadFallbackCard(entry, body, token, opts, api, 'CAD 图纸过大',
        '这张图纸超过 <b>120 MB</b>，超出当前内置 CAD 解析的安全上限。建议先用 CAD 软件清理冗余图块，或另存为 DXF 后再预览。');
      return;
    }
    await new Promise(function (r) { setTimeout(r, 20); });
    api.check(token);
    let lib, drawing;
    try {
      lib = await loadCadLib();
      const res = await api.omni.readBuffer(entry.path);
      api.check(token);
      drawing = await lib.openCad(u8(res.data), function () {}, { name: entry.name });
      api.check(token);
    } catch (e) {
      const c = String((e && e.code) || '');
      const vm = String((e && e.message) || e || '');
      let msg;
      if (c === 'dwf-classic') {
        msg = '这是旧版 <b>DWF（经典 DWF）</b> 文件，当前只支持 DWFx。<br>请用 AutoCAD / ODA File Converter 另存为 <b>DWG、DXF 或 DWFx</b> 后再预览。';
      } else if (c === 'encrypted') {
        msg = '文件已加密或受密码保护，无法读取图纸内容。请先在原软件中解除密码保护后再打开。';
      } else if (c === 'unsupported-version') {
        msg = '当前 CAD 解析引擎暂不支持这个版本' + (e && e.versionTag ? '（<b>' + esc(e.versionTag) + '</b>）' : '') + '。可以另存为 AutoCAD 2018 及以下的 DWG / DXF 再试。';
      } else if (c === 'too-large') {
        msg = '图纸内容过大，超出内置 CAD 解析上限。';
      } else {
        msg = '无法把这个文件识别为受支持的 CAD 图纸（支持 DWG R12–2018+、DXF ASCII/二进制、DWFx、SXF、Jw_cad）。<br>文件可能已损坏、被加密，或者只是 CAD 的字体/备份附属文件。';
      }
      opts.setExtra(' · CAD 图纸');
      cadFallbackCard(entry, body, token, opts, api, '无法渲染这张 CAD 图纸',
        msg + '<div class="geo-err-detail">' + esc(c ? c + ' · ' : '') + esc(shortText(vm, 180)) + '</div>');
      return;
    }
    if (!drawing || drawing.kind !== '2d' || !drawing.sheets || !drawing.sheets.length) {
      if (drawing && drawing.kind === '3d') {
        const cats = (drawing.model && drawing.model.categories && drawing.model.categories.length) || 0;
        const levels = (drawing.model && drawing.model.levels && drawing.model.levels.length) || 0;
        const geoms = drawing.geometry ? (Array.isArray(drawing.geometry.elements) ? drawing.geometry.elements.length : Object.keys(drawing.geometry).length) : 0;
        opts.setExtra(' · CAD 三维模型');
        cadFallbackCard(entry, body, token, opts, api, 'CAD 三维模型',
          '这是一个三维 CAD / BIM 模型。当前版本聚焦二维工程图纸的 CAD 查看，三维模型只展示基础统计。',
          [['类别', String(cats)], ['楼层 / 标高', String(levels)], ['几何体', String(geoms)]]);
      } else {
        opts.setExtra(' · CAD 图纸');
        cadFallbackCard(entry, body, token, opts, api, 'CAD 图纸',
          '图纸里没有可绘制的二维图元（可能是空模板，或所有实体都位于未加载的外部参照中）。');
      }
      return;
    }

    const meta = drawing.meta || {};
    const info = meta.info || {};
    const allSheets = drawing.sheets || [];
    const sheets = allSheets.filter(function (s) { return s && s.items && s.items.length; });
    const useSheets = sheets.length ? sheets : allSheets;

    // 汇总所有图层（图纸图层 + 各布局里出现的图层）
    const layerDefs = [];
    const layerIndex = new Map();
    function addLayerDef(name, def) {
      const nm = String(name || '0');
      if (layerIndex.has(nm)) {
        const cur = layerDefs[layerIndex.get(nm)];
        if (def) {
          if (def.color) cur.color = def.color;
          if (def.visible === false) cur.visible = false;
          if (def.frozen) cur.frozen = true;
        }
        return;
      }
      const idx = layerDefs.length;
      layerIndex.set(nm, idx);
      layerDefs.push({
        name: nm,
        color: (def && def.color) || PALETTE[idx % PALETTE.length],
        visible: !(def && (def.visible === false || def.frozen)),
        frozen: !!(def && def.frozen)
      });
    }
    (drawing.layers || []).forEach(function (l) { addLayerDef(l.name, l); });
    useSheets.forEach(function (s) { (s.items || []).forEach(function (it) { addLayerDef(it.layer || '0', null); }); });
    if (!layerDefs.length) addLayerDef('0', { color: '#111111', visible: true });

    const hiddenByName = new Map();
    layerDefs.forEach(function (l) { hiddenByName.set(l.name, !l.visible); });
    const preparedCache = new Map();
    let activeSheet = 0;
    let currentUrl = '';
    let zoom = 1, tx = 0, ty = 0;

    const release = meta.release || info.release || '';
    const versionTag = info.versionTag || info.version || '';
    const units = info.units || '';
    const entityN = info.entities != null ? info.entities : useSheets[activeSheet].items.length;
    opts.setExtra(' · ' + (meta.label || 'CAD 图纸').split('(')[0].trim() + (release ? ' · ' + release : '') + ' · ' + fmtInt(entityN) + ' 个图元');

    const tables = [];
    const baseRows = [];
    if (meta.label) baseRows.push(['格式', meta.label + (release ? ' · ' + release : '')]);
    if (versionTag) baseRows.push(['版本标识', String(versionTag)]);
    if (units) baseRows.push(['图形单位', String(units) + '（按 mm 绘制）']);
    if (info.entities != null) baseRows.push(['图元总数', fmtInt(info.entities)]);
    if (info.layers != null) baseRows.push(['图层数', fmtInt(info.layers)]);
    if (info.objects != null) baseRows.push(['对象数', fmtInt(info.objects)]);
    if (info.blocks != null) baseRows.push(['图块数', fmtInt(info.blocks)]);
    baseRows.push(['布局数', String(allSheets.length)]);
    if (meta.warnings && meta.warnings.length) baseRows.push(['解析提示', fmtInt(meta.warnings.length) + ' 条']);

    body.innerHTML =
      '<div class="cad-shell">' +
        '<div class="pv-strip geo-strip">' +
          '<span class="chip"><b>' + esc(meta.label || 'CAD 图纸') + '</b></span>' +
          (release ? '<span class="chip">' + esc(release) + '</span>' : '') +
          '<span class="chip">' + fmtInt(entityN) + ' 个图元</span>' +
          '<span class="chip">' + layerDefs.length + ' 个图层</span>' +
          '<span class="strip-spacer"></span>' +
          '<button class="mini-btn" data-cad-zoom="out" title="缩小">−</button>' +
          '<button class="mini-btn" data-cad-zoom="reset" title="适应窗口">适应</button>' +
          '<button class="mini-btn" data-cad-zoom="in" title="放大">＋</button>' +
        '</div>' +
        '<div class="cad-main">' +
          '<div class="cad-stage" data-cad-stage>' +
            '<div class="cad-paper"><img class="cad-svg" data-cad-img alt="CAD 图纸预览" draggable="false"></div>' +
            '<div class="cad-hint">滚轮缩放 · 拖动平移 · 双击适应窗口</div>' +
          '</div>' +
          '<aside class="cad-side geo-side">' +
            '<div class="geo-card" data-cad-sheets-card></div>' +
            '<div class="geo-card"><div class="geo-card-h">图层 <span class="geo-count" data-cad-layer-count></span></div><div class="geo-layers" data-cad-layers></div></div>' +
            '<div class="geo-card"><div class="geo-card-h">图纸信息</div><dl class="geo-info">' +
              baseRows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('') +
            '</dl>' + ((meta.warnings && meta.warnings.length) ? '<details class="geo-details"><summary>解析提示</summary><div class="geo-warn-list">' + meta.warnings.slice(0, 6).map(function (w) { return '<div>' + esc(w) + '</div>'; }).join('') + '</div></details>' : '') + '</div>' +
          '</aside>' +
        '</div>' +
      '</div>';

    const stage = body.querySelector('[data-cad-stage]');
    const img = body.querySelector('[data-cad-img]');
    const layersHost = body.querySelector('[data-cad-layers]');
    const layerCountEl = body.querySelector('[data-cad-layer-count]');
    const sheetsCard = body.querySelector('[data-cad-sheets-card]');

    function layerNames() { return layerDefs.map(function (l) { return l.name; }); }
    function hiddenArray() {
      const arr = new Uint8Array(layerDefs.length);
      for (let i = 0; i < layerDefs.length; i++) if (hiddenByName.get(layerDefs[i].name)) arr[i] = 1;
      return arr;
    }
    function countByLayer(sheet) {
      const counts = new Map();
      (sheet.items || []).forEach(function (it) {
        const nm = String(it.layer || '0');
        counts.set(nm, (counts.get(nm) || 0) + 1);
      });
      return counts;
    }
    function paintLayers() {
      const counts = countByLayer(useSheets[activeSheet]);
      let visibleLayers = 0;
      layerDefs.forEach(function (l) { if (!hiddenByName.get(l.name) && counts.get(l.name)) visibleLayers++; });
      layerCountEl.textContent = visibleLayers + ' / ' + layerDefs.length;
      layersHost.innerHTML = layerDefs.map(function (l, i) {
        const c = counts.get(l.name) || 0;
        const checked = !hiddenByName.get(l.name);
        return '<label class="geo-layer' + (c ? '' : ' is-empty') + '">' +
          '<input type="checkbox" data-cad-layer="' + i + '"' + (checked ? ' checked' : '') + '>' +
          '<span class="geo-dot" style="background:' + esc(l.color) + '"></span>' +
          '<span class="geo-layer-name" title="' + esc(l.name) + '">' + esc(l.name) + '</span>' +
          '<span class="geo-layer-n">' + fmtInt(c) + '</span></label>';
      }).join('');
    }
    function paintSheets() {
      if (useSheets.length <= 1) {
        sheetsCard.classList.add('hidden');
        return;
      }
      sheetsCard.classList.remove('hidden');
      sheetsCard.innerHTML = '<div class="geo-card-h">图纸 <span class="geo-count">' + useSheets.length + '</span></div><div class="cad-sheet-tabs">' +
        useSheets.map(function (s, i) {
          const nm = s && s.name ? String(s.name) : ('布局 ' + ((s && s.number != null ? s.number : i) + 1));
          return '<button class="mini-btn' + (i === activeSheet ? ' on' : '') + '" data-cad-sheet="' + i + '">' + esc(nm) + '</button>';
        }).join('') + '</div>';
    }
    function applyTransform() {
      img.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + zoom.toFixed(3) + ')';
    }
    function resetView() { zoom = 1; tx = 0; ty = 0; applyTransform(); }
    function renderSheetSvg() {
      try {
        const prepKey = activeSheet;
        if (!preparedCache.has(prepKey)) {
          preparedCache.set(prepKey, lib.prepare(useSheets[activeSheet], layerNames()));
        }
        let svg = lib.toSvg(preparedCache.get(prepKey), hiddenArray());
        svg = cropCadSvg(svg, useSheets[activeSheet], hiddenByName);
        svg = normalizeCadStrokes(svg);
        if (currentUrl) { try { URL.revokeObjectURL(currentUrl); } catch (e) {} }
        currentUrl = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
        img.src = currentUrl;
        resetView();
      } catch (e) {
        api.toast('绘制图层失败：' + shortText((e && e.message) || e, 80));
      }
    }
    function setSheet(i) {
      if (i < 0 || i >= useSheets.length) return;
      activeSheet = i;
      paintSheets();
      paintLayers();
      renderSheetSvg();
    }

    paintSheets();
    paintLayers();
    renderSheetSvg();
    api.onCleanup(function () {
      if (currentUrl) { try { URL.revokeObjectURL(currentUrl); } catch (e) {} }
    });

    // 图层开关
    layersHost.addEventListener('change', function (ev) {
      const cb = ev.target && ev.target.closest ? ev.target.closest('[data-cad-layer]') : null;
      if (!cb) return;
      const idx = Number(cb.getAttribute('data-cad-layer'));
      const def = layerDefs[idx];
      if (!def) return;
      hiddenByName.set(def.name, !cb.checked);
      paintLayers();
      renderSheetSvg();
    });
    sheetsCard.addEventListener('click', function (ev) {
      const btn = ev.target && ev.target.closest ? ev.target.closest('[data-cad-sheet]') : null;
      if (!btn) return;
      setSheet(Number(btn.getAttribute('data-cad-sheet')));
    });

    // 缩放 / 平移
    body.querySelectorAll('[data-cad-zoom]').forEach(function (b) {
      b.addEventListener('click', function () {
        const act = b.getAttribute('data-cad-zoom');
        if (act === 'reset') resetView();
        else { zoom = clamp(zoom * (act === 'in' ? 1.25 : 0.8), 0.15, 16); applyTransform(); }
      });
    });
    let drag = null;
    stage.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      drag = { x: ev.clientX, y: ev.clientY, tx: tx, ty: ty };
      try { stage.setPointerCapture(ev.pointerId); } catch (e) {}
      stage.classList.add('is-drag');
    });
    stage.addEventListener('pointermove', function (ev) {
      if (!drag) return;
      tx = drag.tx + (ev.clientX - drag.x);
      ty = drag.ty + (ev.clientY - drag.y);
      applyTransform();
    });
    function endDrag(ev) {
      if (!drag) return;
      drag = null;
      stage.classList.remove('is-drag');
      try { stage.releasePointerCapture(ev.pointerId); } catch (e) {}
    }
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
    stage.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      const factor = Math.exp(-ev.deltaY * 0.0012);
      zoom = clamp(zoom * factor, 0.15, 16);
      applyTransform();
    }, { passive: false });
    stage.addEventListener('dblclick', resetView);
  }

  /* ======================================================================
   * 通用小工具：XML / 模型 / 表格
   * ==================================================================== */
  function parseXml(text, label) {
    const doc = new DOMParser().parseFromString(String(text || '').replace(/^\uFEFF/, ''), 'application/xml');
    const perr = doc.getElementsByTagName('parsererror');
    if (perr && perr.length) throw new Error(label + ' 不是有效的 XML 文档');
    return doc;
  }
  function byLocal(root, name) {
    try {
      const list = root.getElementsByTagNameNS('*', name);
      if (list && list.length) return Array.prototype.slice.call(list);
    } catch (e) {}
    try { return Array.prototype.slice.call(root.getElementsByTagName(name)); } catch (e) { return []; }
  }
  function directChild(el, name) {
    if (!el) return null;
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c;
    return null;
  }
  function directText(el, name) {
    const c = directChild(el, name);
    return c ? String(c.textContent || '').trim() : '';
  }
  function newModel(formatLabel, unit, crs) {
    return {
      formatLabel: formatLabel, unit: unit || 'm', crs: crs || '未声明坐标系',
      meta: [], layers: [], features: [], points: null, table: null, warnings: [],
      _layerIndex: new Map(), _layerSeq: 0
    };
  }
  function ensureLayer(model, name, color) {
    const nm = String(name || '默认图层');
    if (model._layerIndex.has(nm)) return model._layerIndex.get(nm);
    const idx = model.layers.length;
    model._layerIndex.set(nm, idx);
    model.layers.push({
      name: nm, color: color || PALETTE[idx % PALETTE.length],
      visible: true, _seq: idx
    });
    return idx;
  }
  function pushFeature(model, layerName, feature, color) {
    const li = ensureLayer(model, layerName || '默认图层', color);
    feature.layer = li;
    feature.id = model.features.length;
    if (!feature.props) feature.props = {};
    model.features.push(feature);
    return feature;
  }
  function computeFeatureBounds(features) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    function add(x, y) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    (features || []).forEach(function (f) {
      if (f.points) f.points.forEach(function (p) { add(p[0], p[1]); });
      if (f.lines) f.lines.forEach(function (ln) { ln.forEach(function (p) { add(p[0], p[1]); }); });
      if (f.rings) f.rings.forEach(function (rg) { rg.forEach(function (p) { add(p[0], p[1]); }); });
    });
    return Number.isFinite(x0) && Number.isFinite(y0) && Number.isFinite(x1) && Number.isFinite(y1) ? [x0, y0, x1, y1] : null;
  }
  function computeBounds(model) {
    if (model.points && model.points.length) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      let z0 = Infinity, z1 = -Infinity;
      model.points.forEach(function (p) {
        if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x;
        if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y;
        if (Number.isFinite(p.z)) { if (p.z < z0) z0 = p.z; if (p.z > z1) z1 = p.z; }
      });
      if (!Number.isFinite(z0)) { z0 = 0; z1 = 0; }
      model.zRange = [z0, z1];
      return [x0, y0, x1, y1];
    }
    return computeFeatureBounds(model.features);
  }
  function guessUnit(model) {
    if (!model.bounds) return;
    if (model.unit === 'deg') return;
    if (model._forceUnit) return;
    const b = model.bounds;
    if (Math.max(Math.abs(b[0]), Math.abs(b[2])) <= 180 && Math.max(Math.abs(b[1]), Math.abs(b[3])) <= 90) {
      // GeoJSON / GML 未显式声明时的经纬度判断
      if (model._allowDegGuess) model.unit = 'deg';
    }
  }
  function buildGenericTable(model, maxCols) {
    const keys = [];
    let hasAny = false;
    for (let i = 0; i < model.features.length && keys.length < (maxCols || 9); i++) {
      const p = model.features[i].props || {};
      for (const k in p) {
        if (/^(描述|description|name|title|名称|标题|NAME|Name|TITLE)$/.test(k)) continue;
        if (!Object.prototype.hasOwnProperty.call(p, k)) continue;
        const v = propText(p[k]);
        if (!v) continue;
        hasAny = true;
        if (keys.indexOf(k) < 0 && keys.length < (maxCols || 9)) keys.push(k);
      }
    }
    if (!hasAny || !keys.length) return;
    const rows = [];
    const n = Math.min(model.features.length, MAX_TABLE_ROWS);
    for (let i = 0; i < n; i++) {
      const f = model.features[i];
      const row = [f.name || ('#' + (i + 1))];
      keys.forEach(function (k) { row.push(propText(f.props && f.props[k])); });
      rows.push(row);
    }
    model.table = { title: '要素属性', columns: ['名称'].concat(keys), rows: rows, total: model.features.length, note: model.features.length > n ? '仅显示前 ' + n + ' 条，共 ' + fmtInt(model.features.length) + ' 条' : '' };
  }
  function tableHtml(table) {
    if (!table || !table.columns || !table.columns.length) return '';
    const head = '<thead><tr>' + table.columns.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') + '</tr></thead>';
    const bodyRows = table.rows.map(function (r) {
      return '<tr>' + r.map(function (c) { return '<td>' + esc(c == null ? '' : c) + '</td>'; }).join('') + '</tr>';
    }).join('');
    return '<table class="geo-table">' + head + '<tbody>' + bodyRows + '</tbody></table>';
  }
  function metaRowsHtml(rows) {
    return rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1] == null ? '—' : r[1]) + '</dd>'; }).join('');
  }
  function geoFailCard(entry, body, token, opts, api, title, msg, extraBtn) {
    if (!api.alive(token)) return;
    body.innerHTML = api.cardHtml(entry, {
      sub: title || api.kindLabel(entry), msg: msg,
      buttons: (extraBtn || '') + api.BTN_OPEN_EXT + api.BTN_LOCATE,
      meta: false
    });
    api.bindCardActions(body, entry, opts);
  }

  /* ======================================================================
   * XML 地理数据：KML / KMZ / GPX / GML
   * ==================================================================== */
  function parseKmlCoords(text) {
    const out = [];
    String(text || '').trim().split(/\s+/).forEach(function (tok) {
      if (!tok) return;
      const parts = tok.split(',');
      const x = Number(parts[0]), y = Number(parts[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y]);
    });
    return out;
  }
  function kmlGeomCoords(el) {
    const list = byLocal(el, 'coordinates');
    return list.length ? parseKmlCoords(list[0].textContent) : [];
  }
  function collectKmlGeometry(el, out) {
    for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
      const n = c.localName;
      if (n === 'Point') {
        const pts = kmlGeomCoords(c);
        if (pts.length) out.push({ type: 'point', points: [pts[0]] });
      } else if (n === 'LineString' || n === 'LinearRing') {
        const pts = kmlGeomCoords(c);
        if (pts.length >= 2) out.push({ type: 'line', lines: [pts] });
      } else if (n === 'Polygon') {
        const rings = [];
        byLocal(c, 'outerBoundaryIs').slice(0, 1).concat(byLocal(c, 'innerBoundaryIs')).forEach(function (b, i) {
          const cs = kmlGeomCoords(b);
          if (cs.length >= 3) rings.push(cs);
        });
        if (!rings.length) {
          // 某些 KML 无 outerBoundaryIs 包装，直接挂 LinearRing
          byLocal(c, 'LinearRing').forEach(function (r) {
            const cs = kmlGeomCoords(r);
            if (cs.length >= 3) rings.push(cs);
          });
        }
        if (rings.length) out.push({ type: 'polygon', rings: rings });
      } else if (n === 'MultiGeometry') {
        collectKmlGeometry(c, out);
      }
    }
  }
  function kmlLayerName(pm) {
    const parts = [];
    let cur = pm.parentNode;
    while (cur && cur.nodeType === 1) {
      if (cur.localName === 'Folder' || cur.localName === 'Document') {
        const nm = directText(cur, 'name');
        if (nm) parts.unshift(nm);
        if (cur.localName === 'Document') break;
      }
      cur = cur.parentNode;
    }
    return parts.join(' / ') || 'KML 要素';
  }
  function parseKmlModel(text, formatLabel) {
    const doc = parseXml(text, 'KML');
    const model = newModel(formatLabel || 'KML 地图', 'deg', 'WGS 84（经纬度）');
    const pms = byLocal(doc, 'Placemark');
    const layerColors = new Map();
    pms.forEach(function (pm, i) {
      const props = {};
      const nm = directText(pm, 'name') || ('要素 #' + (i + 1));
      const desc = stripHtml(directText(pm, 'description'));
      if (desc) props['描述'] = shortText(desc, 240);
      byLocal(pm, 'Data').forEach(function (d) {
        const k = d.getAttribute('name') || directText(d, 'displayName');
        const v = directText(d, 'value');
        if (k && v) props[k] = shortText(v, 200);
      });
      byLocal(pm, 'SimpleData').forEach(function (d) {
        const k = d.getAttribute('name');
        const v = String(d.textContent || '').trim();
        if (k && v) props[k] = shortText(v, 200);
      });
      const geoms = [];
      collectKmlGeometry(pm, geoms);
      if (!geoms.length) return;
      const layerName = kmlLayerName(pm);
      if (!layerColors.has(layerName)) layerColors.set(layerName, PALETTE[layerColors.size % PALETTE.length]);
      geoms.forEach(function (g, gi) {
        const f = { name: geoms.length > 1 ? nm + ' (' + (gi + 1) + ')' : nm, type: g.type, props: Object.assign({}, props) };
        if (g.type === 'point') f.points = g.points;
        else if (g.type === 'line') f.lines = g.lines;
        else f.rings = g.rings;
        pushFeature(model, layerName, f, layerColors.get(layerName));
      });
    });
    model.bounds = computeFeatureBounds(model.features);
    buildGenericTable(model);
    return model;
  }
  async function parseKmzModel(entry, token, api) {
    const res = await api.omni.readBuffer(entry.path, { maxBytes: 80 * 1024 * 1024 });
    api.check(token);
    if (res.truncated) throw new Error('KMZ 超过 80 MB，暂不支持预览');
    if (!window.JSZip) throw new Error('缺少 ZIP 解压组件，无法读取 KMZ');
    const zip = await window.JSZip.loadAsync(u8(res.data));
    api.check(token);
    let files = [];
    zip.forEach(function (rel, f) { if (!f.dir && /\.kml$/i.test(rel)) files.push({ rel: rel, f: f }); });
    if (!files.length) throw new Error('KMZ 里没有找到 .kml 文档');
    files.sort(function (a, b) { return (a.rel.toLowerCase() === 'doc.kml' ? -1 : 0) - (b.rel.toLowerCase() === 'doc.kml' ? -1 : 0) || a.rel.length - b.rel.length; });
    const kmlText = await files[0].f.async('string');
    api.check(token);
    const model = parseKmlModel(kmlText, 'KMZ 地图');
    model.meta.push(['KML 文档', files[0].rel]);
    if (files.length > 1) model.meta.push(['包内 KML', files.length + ' 个，预览主文档']);
    model.bounds = computeFeatureBounds(model.features);
    return model;
  }
  function parseGpxModel(text) {
    const doc = parseXml(text, 'GPX');
    const model = newModel('GPX 轨迹', 'deg', 'WGS 84（经纬度）');
    const wptLayer = ensureLayer(model, '航点', '#2e6bff');
    const trkLayer = ensureLayer(model, '轨迹', '#0c7a48');
    const rteLayer = ensureLayer(model, '路线', '#d97706');
    function latlon(el) {
      const lat = Number(el.getAttribute('lat')), lon = Number(el.getAttribute('lon'));
      return Number.isFinite(lat) && Number.isFinite(lon) ? [lon, lat] : null;
    }
    byLocal(doc, 'wpt').forEach(function (w, i) {
      const p = latlon(w); if (!p) return;
      const nm = directText(w, 'name') || ('航点 ' + (i + 1));
      const props = {};
      const ele = directText(w, 'ele'); if (ele) props['海拔'] = ele + ' m';
      const tm = directText(w, 'time'); if (tm) props['时间'] = tm;
      const desc = stripHtml(directText(w, 'desc')); if (desc) props['描述'] = shortText(desc, 200);
      pushFeature(model, '航点', { name: nm, type: 'point', points: [p], props: props }, '#2e6bff');
    });
    byLocal(doc, 'trk').forEach(function (trk, ti) {
      const nm = directText(trk, 'name') || ('轨迹 ' + (ti + 1));
      const lines = [];
      byLocal(trk, 'trkseg').forEach(function (seg) {
        const pts = [];
        byLocal(seg, 'trkpt').forEach(function (tp) { const p = latlon(tp); if (p) pts.push(p); });
        if (pts.length >= 2) lines.push(pts);
      });
      if (!lines.length) return;
      const props = {};
      const desc = stripHtml(directText(trk, 'desc')); if (desc) props['描述'] = shortText(desc, 200);
      let count = 0; lines.forEach(function (l) { count += l.length; });
      props['节点数'] = String(count);
      pushFeature(model, '轨迹', { name: nm, type: 'line', lines: lines, props: props }, '#0c7a48');
    });
    byLocal(doc, 'rte').forEach(function (rte, ri) {
      const nm = directText(rte, 'name') || ('路线 ' + (ri + 1));
      const pts = [];
      byLocal(rte, 'rtept').forEach(function (rp) { const p = latlon(rp); if (p) pts.push(p); });
      if (pts.length < 2) return;
      const props = {};
      const desc = stripHtml(directText(rte, 'desc')); if (desc) props['描述'] = shortText(desc, 200);
      props['节点数'] = String(pts.length);
      pushFeature(model, '路线', { name: nm, type: 'line', lines: [pts], props: props }, '#d97706');
    });
    model.bounds = computeFeatureBounds(model.features);
    buildGenericTable(model);
    return model;
  }
  function parseGmlPosList(text, dim) {
    const nums = String(text || '').trim().split(/\s+/).map(Number).filter(function (n) { return Number.isFinite(n); });
    const d = dim >= 3 ? 3 : 2;
    const pts = [];
    for (let i = 0; i + 1 < nums.length; i += d) pts.push([nums[i], nums[i + 1]]);
    return pts;
  }
  function parseGmlCoordinates(text) {
    const out = [];
    String(text || '').trim().split(/\s+/).forEach(function (tok) {
      if (!tok) return;
      const p = tok.split(',');
      const x = Number(p[0]), y = Number(p[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) out.push([x, y]);
    });
    return out;
  }
  function gmlCoords(el) {
    const posList = byLocal(el, 'posList')[0];
    if (posList) {
      const dimAttr = posList.getAttribute('srsDimension') || el.getAttribute('srsDimension') || '2';
      return parseGmlPosList(posList.textContent, parseInt(dimAttr, 10) || 2);
    }
    const coords = byLocal(el, 'coordinates')[0];
    if (coords) return parseGmlCoordinates(coords.textContent);
    const posListMany = byLocal(el, 'pos');
    if (posListMany.length) {
      if (posListMany.length === 1) {
        const nums = String(posListMany[0].textContent || '').trim().split(/\s+/).map(Number).filter(Number.isFinite);
        return nums.length >= 2 ? [[nums[0], nums[1]]] : [];
      }
      const pts = [];
      posListMany.forEach(function (p) {
        const nums = String(p.textContent || '').trim().split(/\s+/).map(Number).filter(Number.isFinite);
        if (nums.length >= 2) pts.push([nums[0], nums[1]]);
      });
      return pts;
    }
    return [];
  }
  const GML_GEOM = ['Point', 'LineString', 'LinearRing', 'Polygon', 'MultiPoint', 'MultiCurve', 'MultiLineString', 'MultiSurface', 'MultiPolygon'];
  function isGmlGeomEl(el) { return el && el.localName && GML_GEOM.indexOf(el.localName) >= 0; }
  function parseGmlGeometryEl(el, out) {
    const n = el.localName;
    if (n === 'Point' || n === 'MultiPoint') {
      const pts = gmlCoords(el);
      if (pts.length) out.push({ type: 'point', points: pts });
    } else if (n === 'LineString' || n === 'LinearRing' || n === 'MultiLineString' || n === 'MultiCurve') {
      const lines = [];
      if (n === 'MultiLineString' || n === 'MultiCurve') {
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
          if (c.localName === 'LineString' || c.localName === 'Curve') {
            const sub = [];
            parseGmlGeometryEl(c, sub);
            sub.forEach(function (g) { if (g.lines) lines.push.apply(lines, g.lines); });
          }
        }
      }
      if (!lines.length) {
        const cs = gmlCoords(el);
        if (cs.length >= 2) lines.push(cs);
      }
      if (lines.length) out.push({ type: 'line', lines: lines });
    } else if (n === 'Polygon' || n === 'MultiPolygon' || n === 'MultiSurface') {
      if (n === 'Polygon') {
        const rings = [];
        const ext = byLocal(el, 'exterior').concat(byLocal(el, 'outerBoundaryIs')).slice(0, 1);
        const ints = byLocal(el, 'interior').concat(byLocal(el, 'innerBoundaryIs'));
        let outerCs = [];
        if (ext.length) outerCs = gmlCoords(ext[0]);
        if (!outerCs.length) {
          const lr = byLocal(el, 'LinearRing')[0];
          if (lr) outerCs = gmlCoords(lr);
        }
        if (outerCs.length >= 3) rings.push(outerCs);
        ints.forEach(function (ir) {
          const cs = gmlCoords(ir);
          if (cs.length >= 3) rings.push(cs);
        });
        if (rings.length) out.push({ type: 'polygon', rings: rings });
      } else {
        let found = false;
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
          if (c.localName === 'Polygon' || c.localName === 'Surface' || c.localName === 'MultiSurface') {
            parseGmlGeometryEl(c, out); found = true;
          } else if (c.localName === 'SurfaceMember' || c.localName === 'surfaceMember' || c.localName === 'member') {
            for (let cc = c.firstElementChild; cc; cc = cc.nextElementSibling) {
              if (isGmlGeomEl(cc)) { parseGmlGeometryEl(cc, out); found = true; }
            }
          }
        }
        if (!found) {
          byLocal(el, 'Polygon').forEach(function (p) { parseGmlGeometryEl(p, out); });
        }
      }
    }
  }
  function parseGmlModel(text) {
    const doc = parseXml(text, 'GML');
    const root = doc.documentElement;
    const model = newModel('GML 地理数据', 'm', 'GML 坐标系');
    let members = byLocal(doc, 'featureMember').concat(byLocal(doc, 'member'));
    let featureEls = [];
    if (members.length) {
      members.forEach(function (m) {
        for (let c = m.firstElementChild; c; c = c.nextElementSibling) {
          if (c.localName) { featureEls.push(c); break; }
        }
      });
    }
    if (!featureEls.length) {
      // 无 featureMember 的简化 GML：取包含几何的最外层非 gml 元素
      const all = Array.prototype.slice.call(doc.getElementsByTagName('*'));
      featureEls = all.filter(function (el) {
        if (!el.localName || /^(gml|wfs|ogr|xs|schema)$/i.test((el.prefix || ''))) return false;
        if (GML_GEOM.indexOf(el.localName) >= 0) return false;
        let hasGeom = false;
        for (let c = el.firstElementChild; c; c = c.nextElementSibling) {
          if (isGmlGeomEl(c) || (function () { let g = false; byLocal(c, 'Point').concat(byLocal(c, 'LineString'), byLocal(c, 'Polygon')).forEach(function () { g = true; }); return g; })()) { hasGeom = true; break; }
        }
        return hasGeom;
      });
    }
    let srsName = '';
    const geoms = byLocal(doc, 'Point').concat(byLocal(doc, 'LineString'), byLocal(doc, 'Polygon'));
    for (let i = 0; i < geoms.length && !srsName; i++) {
      let el = geoms[i];
      while (el && el.getAttribute && !srsName) {
        const s = el.getAttribute('srsName');
        if (s) srsName = s;
        el = el.parentNode;
      }
    }
    if (srsName) model.crs = srsName;
    const layerByType = { point: '点要素', line: '线要素', polygon: '面要素' };
    const colorByType = { point: '#2e6bff', line: '#0c7a48', polygon: '#d97706' };
    featureEls.forEach(function (fe, fi) {
      const props = {};
      let nm = '';
      Array.prototype.slice.call(fe.children || []).forEach(function (ch) {
        const ln = ch.localName || '';
        if (GML_GEOM.indexOf(ln) >= 0 || ln === 'boundedBy') return;
        if (/^(geometry|geom|shape|the_geom)$/i.test(ln)) return;
        if (byLocal(ch, 'pos').length || byLocal(ch, 'posList').length || byLocal(ch, 'coordinates').length) return;
        const txt = String(ch.textContent || '').trim();
        if (!txt) return;
        if (!nm && /^(name|名称|title)$/i.test(ln)) nm = txt;
        if (Object.keys(props).length < 10 && txt.length < 240) props[ln] = txt;
      });
      if (!nm) nm = directText(fe, 'name') || ('要素 #' + (fi + 1));
      if (!Object.keys(props).length && nm) props['名称'] = nm;
      // 收集最外层几何元素（跳过已被父几何包含的子几何）
      const found = [];
      const allGeom = [];
      function walk(node) {
        for (let c = node.firstElementChild; c; c = c.nextElementSibling) {
          if (isGmlGeomEl(c)) allGeom.push(c);
          walk(c);
        }
      }
      walk(fe);
      allGeom.forEach(function (g) {
        let p = g.parentNode;
        while (p && p !== fe) {
          if (isGmlGeomEl(p)) return;
          p = p.parentNode;
        }
        found.push(g);
      });
      const parsed = [];
      found.forEach(function (g) { parseGmlGeometryEl(g, parsed); });
      parsed.forEach(function (g, gi) {
        const f = { name: parsed.length > 1 ? nm + ' (' + (gi + 1) + ')' : nm, type: g.type, props: Object.assign({}, props) };
        if (g.type === 'point') f.points = g.points;
        else if (g.type === 'line') f.lines = g.lines;
        else f.rings = g.rings;
        pushFeature(model, layerByType[g.type], f, colorByType[g.type]);
      });
    });
    model.bounds = computeFeatureBounds(model.features);
    model._allowDegGuess = true;
    guessUnit(model);
    if (srsName) model.crs = srsName;
    buildGenericTable(model);
    return model;
  }

  /* ======================================================================
   * GeoJSON
   * ==================================================================== */
  function parseGeoJsonModel(text) {
    let root;
    try { root = JSON.parse(String(text || '').replace(/^\uFEFF/, '')); }
    catch (e) { throw new Error('GeoJSON 不是有效的 JSON 文本'); }
    const model = newModel('GeoJSON', 'm', 'GeoJSON 坐标');
    const layerByType = { point: '点要素', line: '线要素', polygon: '面要素' };
    const colorByType = { point: '#2e6bff', line: '#0c7a48', polygon: '#d97706' };
    function validPt(p) {
      return Array.isArray(p) && p.length >= 2 && Number.isFinite(Number(p[0])) && Number.isFinite(Number(p[1])) ? [Number(p[0]), Number(p[1])] : null;
    }
    function ringCoords(arr) {
      if (!Array.isArray(arr)) return [];
      const out = [];
      arr.forEach(function (p) { const q = validPt(p); if (q) out.push(q); });
      return out;
    }
    function addGeom(geom, nm, props, layerName, color) {
      if (!geom) return;
      const t = geom.type;
      if (t === 'Point') {
        const p = validPt(geom.coordinates); if (!p) return;
        pushFeature(model, layerByType.point, { name: nm, type: 'point', points: [p], props: Object.assign({}, props) }, colorByType.point);
      } else if (t === 'MultiPoint') {
        const pts = (geom.coordinates || []).map(validPt).filter(Boolean); if (!pts.length) return;
        pushFeature(model, layerByType.point, { name: nm, type: 'point', points: pts, props: Object.assign({}, props) }, colorByType.point);
      } else if (t === 'LineString') {
        const ln = ringCoords(geom.coordinates); if (ln.length < 2) return;
        pushFeature(model, layerByType.line, { name: nm, type: 'line', lines: [ln], props: Object.assign({}, props) }, colorByType.line);
      } else if (t === 'MultiLineString') {
        const lines = (geom.coordinates || []).map(ringCoords).filter(function (l) { return l.length >= 2; });
        if (!lines.length) return;
        pushFeature(model, layerByType.line, { name: nm, type: 'line', lines: lines, props: Object.assign({}, props) }, colorByType.line);
      } else if (t === 'Polygon') {
        const rings = (geom.coordinates || []).map(ringCoords).filter(function (r) { return r.length >= 3; });
        if (!rings.length) return;
        pushFeature(model, layerByType.polygon, { name: nm, type: 'polygon', rings: rings, props: Object.assign({}, props) }, colorByType.polygon);
      } else if (t === 'MultiPolygon') {
        (geom.coordinates || []).forEach(function (poly, i) {
          const rings = (poly || []).map(ringCoords).filter(function (r) { return r.length >= 3; });
          if (!rings.length) return;
          pushFeature(model, layerByType.polygon, { name: nm + ' (' + (i + 1) + ')', type: 'polygon', rings: rings, props: Object.assign({}, props) }, colorByType.polygon);
        });
      } else if (t === 'GeometryCollection') {
        (geom.geometries || []).forEach(function (g, i) { addGeom(g, nm + ' (' + (i + 1) + ')', props); });
      }
    }
    const items = Array.isArray(root) ? root : root && root.type === 'FeatureCollection' ? (root.features || []) : root && root.type === 'Feature' ? [root] : (root && root.type ? [{ type: 'Feature', geometry: root, properties: {} }] : []);
    items.forEach(function (item, i) {
      if (!item) return;
      const props = item.properties && typeof item.properties === 'object' ? item.properties : {};
      let nm = props.name || props.NAME || props.名称 || props.title || props.标题 || props.NAME_1 || props.name_1 || ('要素 #' + (i + 1));
      addGeom(item.geometry || item, shortText(String(nm), 60), props);
    });
    model.bounds = computeFeatureBounds(model.features);
    model._allowDegGuess = true;
    guessUnit(model);
    model.crs = model.unit === 'deg' ? 'WGS 84 / 经纬度坐标' : 'GeoJSON 投影坐标';
    // 限制属性表列数，避免属性过多撑爆
    buildGenericTable(model, 8);
    return model;
  }

  /* ======================================================================
   * Shapefile / DBF
   * ==================================================================== */
  function decodeBytesWithEncoding(bytes, hint) {
    let enc = '';
    if (hint) {
      const h = String(hint).toLowerCase().trim();
      if (/936|gbk|gb2312|gb18030|cp936/.test(h)) enc = 'gb18030';
      else if (/utf-?8/.test(h)) enc = 'utf-8';
      else if (/1252/.test(h)) enc = 'windows-1252';
    }
    if (enc) { try { return new TextDecoder(enc).decode(bytes); } catch (e) {} }
    try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (e) {}
    try { return new TextDecoder('gb18030').decode(bytes); } catch (e) {}
    return new TextDecoder('utf-8').decode(bytes);
  }
  function parseDbf(u8buf, cpgHint) {
    const u = u8(u8buf);
    if (u.length < 32) throw new Error('DBF 文件头不完整');
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    const version = u[0];
    const numRecords = dv.getUint32(4, true);
    const headerLen = dv.getUint16(8, true);
    const recLen = dv.getUint16(10, true);
    const fields = [];
    let off = 32;
    while (off + 32 <= u.length && off < headerLen && u[off] !== 0x0D) {
      let name = '';
      for (let i = 0; i < 11; i++) { const b = u[off + i]; if (!b) break; name += String.fromCharCode(b); }
      const type = String.fromCharCode(u[off + 11] || 67);
      const len = u[off + 16] || 1;
      const dec = u[off + 17] || 0;
      fields.push({ name: name || ('FIELD' + fields.length), type: type, len: len, dec: dec });
      off += 32;
    }
    if (!fields.length) throw new Error('DBF 中没有字段定义');
    const maxRec = Math.min(numRecords, 50000, Math.floor((u.length - headerLen) / Math.max(1, recLen)));
    const records = [];
    for (let r = 0; r < maxRec; r++) {
      let p = headerLen + r * recLen;
      if (p + recLen > u.length) break;
      p += 1; // 删除标记
      const rec = {};
      fields.forEach(function (f) {
        const raw = u.subarray(p, Math.min(u.length, p + f.len));
        p += f.len;
        const txt = decodeBytesWithEncoding(raw, cpgHint).replace(/[\u0000\s]+$/g, '').trim();
        if (f.type === 'N' || f.type === 'F') {
          const n = Number(txt);
          rec[f.name] = txt && Number.isFinite(n) ? n : (txt || '');
        } else if (f.type === 'L') {
          rec[f.name] = /^[YT]/i.test(txt) ? true : /^[NF]/i.test(txt) ? false : txt;
        } else if (f.type === 'D' && /^\d{8}$/.test(txt)) {
          rec[f.name] = txt.slice(0, 4) + '-' + txt.slice(4, 6) + '-' + txt.slice(6, 8);
        } else {
          rec[f.name] = txt;
        }
      });
      records.push(rec);
    }
    return { version: version, numRecords: numRecords, headerLen: headerLen, recLen: recLen, fields: fields, records: records };
  }
  function dbfTable(dbf) {
    const columns = ['#'].concat(dbf.fields.map(function (f) { return f.name; }));
    const rows = [];
    const n = Math.min(dbf.records.length, MAX_TABLE_ROWS);
    for (let i = 0; i < n; i++) {
      const rec = dbf.records[i];
      rows.push([String(i + 1)].concat(dbf.fields.map(function (f) { return propText(rec[f.name]); })));
    }
    return { title: 'DBF 属性表', columns: columns, rows: rows, total: dbf.numRecords, note: dbf.numRecords > n ? '仅显示前 ' + n + ' 条，共 ' + fmtInt(dbf.numRecords) + ' 条' : '' };
  }
  function shapeTypeName(t) {
    const names = { 0: 'Null', 1: 'Point', 3: 'PolyLine', 5: 'Polygon', 8: 'MultiPoint', 11: 'PointZ', 13: 'PolyLineZ', 15: 'PolygonZ', 18: 'MultiPointZ', 21: 'PointM', 23: 'PolyLineM', 25: 'PolygonM', 28: 'MultiPointM' };
    return names[t] || ('Shape ' + t);
  }
  function parseShpRecords(u, maxFeatures, maxPoints) {
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    if (u.length < 100 || dv.getInt32(0, false) !== 9994) throw new Error('不是有效的 Shapefile（.shp）文件');
    const fileLen = Math.min(u.length, dv.getInt32(24, false) * 2 || u.length);
    const shapeType = dv.getInt32(32, true);
    const hdrBox = [dv.getFloat64(36, true), dv.getFloat64(44, true), dv.getFloat64(52, true), dv.getFloat64(60, true)];
    const features = [];
    let off = 100, totalPoints = 0, truncated = false, recordIndex = 0;
    while (off + 8 <= fileLen) {
      if (features.length >= maxFeatures || totalPoints >= maxPoints) { truncated = true; break; }
      const contentBytes = dv.getInt32(off + 4, false) * 2;
      off += 8;
      if (contentBytes <= 0 || off + contentBytes > u.length) break;
      const type = dv.getInt32(off, true);
      const end = off + contentBytes;
      const firstNew = features.length;
      if (type === 1 || type === 11 || type === 21) {
        const x = dv.getFloat64(off + 4, true), y = dv.getFloat64(off + 12, true);
        if (Number.isFinite(x) && Number.isFinite(y)) { features.push({ type: 'point', points: [[x, y]] }); totalPoints++; }
      } else if (type === 8 || type === 18 || type === 28) {
        if (off + 40 <= end) {
          const np = dv.getInt32(off + 36, true);
          if (np >= 0 && off + 40 + np * 16 <= end) {
            const pts = [];
            for (let i = 0; i < np && totalPoints + i < maxPoints; i++) {
              const x = dv.getFloat64(off + 40 + i * 16, true), y = dv.getFloat64(off + 48 + i * 16, true);
              if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
            }
            totalPoints += pts.length;
            if (pts.length) features.push({ type: 'point', points: pts });
          }
        }
      } else if (type === 3 || type === 13 || type === 23 || type === 5 || type === 15 || type === 25) {
        if (off + 44 <= end) {
          const numParts = dv.getInt32(off + 36, true);
          const numPoints = dv.getInt32(off + 40, true);
          const partsOff = off + 44;
          const ptsOff = partsOff + numParts * 4;
          if (numParts > 0 && numPoints >= 0 && ptsOff + numPoints * 16 <= end) {
            const parts = [];
            for (let i = 0; i < numParts; i++) parts.push(dv.getInt32(partsOff + i * 4, true));
            parts.push(numPoints);
            const chunks = [];
            for (let k = 0; k < numParts; k++) {
              const s = parts[k], e = Math.min(numPoints, parts[k + 1]);
              if (e - s < 2) continue;
              if (totalPoints + (e - s) > maxPoints) { truncated = true; break; }
              const pts = [];
              for (let i = s; i < e; i++) {
                const x = dv.getFloat64(ptsOff + i * 16, true), y = dv.getFloat64(ptsOff + i * 16 + 8, true);
                if (Number.isFinite(x) && Number.isFinite(y)) pts.push([x, y]);
              }
              totalPoints += pts.length;
              if (pts.length >= (type === 5 || type === 15 || type === 25 ? 3 : 2)) chunks.push(pts);
            }
            const isPolygon = type === 5 || type === 15 || type === 25;
            if (chunks.length) {
              if (isPolygon) features.push({ type: 'polygon', rings: chunks });
              else features.push({ type: 'line', lines: chunks });
            }
          }
        }
      }
      for (let k = firstNew; k < features.length; k++) features[k]._recIdx = recordIndex;
      recordIndex++;
      off += contentBytes;
    }
    return { features: features, shapeType: shapeType, hdrBox: hdrBox, truncated: truncated, fileLen: fileLen };
  }
  function pickFeatureName(rec, idx) {
    if (rec) {
      const keys = ['名称', 'name', 'NAME', 'Name', '地名', 'title', 'TITLE', 'NAME_1', 'NAME_2', 'name_1', '村名', '乡镇', '地类', 'DLBM', 'TDLY', 'BSM', 'YSDM', 'OBJECTID', 'FID', '点号', 'ID', 'id'];
      for (let i = 0; i < keys.length; i++) {
        const v = rec[keys[i]];
        if (v != null && String(v).trim() !== '') return shortText(String(v), 60);
      }
    }
    return '要素 #' + (idx + 1);
  }
  async function readSiblingBytes(entryPath, ext, api, maxBytes) {
    try {
      const r = await api.omni.readBuffer(siblingPath(entryPath, ext), { maxBytes: maxBytes || 16 * 1024 * 1024 });
      return u8(r.data);
    } catch (e) { return null; }
  }
  async function parseShapefileModel(entry, token, api) {
    if ((entry.size || 0) > 180 * 1024 * 1024) throw new Error('Shapefile 超过 180 MB，超出预览上限');
    const res = await api.omni.readBuffer(entry.path, { maxBytes: 180 * 1024 * 1024 });
    api.check(token);
    const u = u8(res.data);
    const parsed = parseShpRecords(u, MAX_FEATURES, MAX_SHP_POINTS);
    api.check(token);
    const model = newModel('Shapefile 矢量图', 'm', '未声明坐标系（缺少 .prj）');
    // 同名附属文件
    let dbf = null, dbfName = '';
    const cpgBytes = await readSiblingBytes(entry.path, 'cpg', api, 4096);
    api.check(token);
    const cpgText = cpgBytes ? decodeBytesWithEncoding(cpgBytes).trim() : '';
    const dbfBytes = await readSiblingBytes(entry.path, 'dbf', api, 64 * 1024 * 1024);
    api.check(token);
    if (dbfBytes) {
      try { dbf = parseDbf(dbfBytes, cpgText); dbfName = '同名 .dbf'; } catch (e) {}
    }
    const prjBytes = await readSiblingBytes(entry.path, 'prj', api, 256 * 1024);
    api.check(token);
    let wkt = '';
    if (prjBytes) wkt = decodeBytesWithEncoding(prjBytes).trim();
    if (!wkt) {
      const qpj = await readSiblingBytes(entry.path, 'qpj', api, 256 * 1024);
      api.check(token);
      if (qpj) wkt = decodeBytesWithEncoding(qpj).trim();
    }
    if (wkt) {
      const crs = extractCrsName(wkt);
      model.crs = crs || 'Shapefile 投影 / 地理坐标系';
      model.crsWkt = wkt;
      if (/^\s*(GEOGCS|GEOGCRS)/i.test(wkt) || (!/PROJCS|PROJCRS/i.test(wkt) && /GEOGCS|GEOGCRS/i.test(wkt))) {
        model.unit = 'deg';
        model._forceUnit = true;
      }
    }
    if (cpgText) model.meta.push(['DBF 编码', cpgText]);
    const isPolygon = [5, 15, 25].indexOf(parsed.shapeType) >= 0;
    const isLine = [3, 13, 23].indexOf(parsed.shapeType) >= 0;
    const layerName = isPolygon ? '面要素' : isLine ? '线要素' : '点要素';
    const layerColor = isPolygon ? '#d97706' : isLine ? '#0c7a48' : '#2e6bff';
    parsed.features.forEach(function (f, i) {
      const rec = dbf && dbf.records[f._recIdx != null ? f._recIdx : i] ? dbf.records[f._recIdx != null ? f._recIdx : i] : null;
      const feat = { name: pickFeatureName(rec, i), type: f.type, props: rec ? Object.assign({}, rec) : {} };
      if (f.type === 'point') feat.points = f.points;
      else if (f.type === 'line') feat.lines = f.lines;
      else feat.rings = f.rings;
      pushFeature(model, layerName, feat, layerColor);
    });
    model.bounds = computeFeatureBounds(model.features);
    model.meta.push(['图形类型', shapeTypeName(parsed.shapeType)]);
    if (dbf) model.meta.push(['属性表', dbfName + ' · ' + fmtInt(dbf.numRecords) + ' 条']);
    if (parsed.truncated) model.warnings.push('要素数量或节点数过多，已截断预览（最多 ' + fmtInt(MAX_FEATURES) + ' 个要素 / ' + fmtInt(MAX_SHP_POINTS) + ' 个节点）。');
    if (!parsed.features.length) model.warnings.push('图形中没有可显示的要素（可能是空 Shapefile 或只含 Null 记录）。');
    if (dbf) {
      const columns = ['#'].concat(dbf.fields.map(function (f) { return f.name; }));
      const rows = [];
      const n = Math.min(model.features.length, MAX_TABLE_ROWS, dbf.records.length);
      for (let i = 0; i < n; i++) {
        const rec = dbf.records[i];
        rows.push([String(i + 1)].concat(dbf.fields.map(function (f) { return propText(rec[f.name]); })));
      }
      model.table = { title: '属性表', columns: columns, rows: rows, total: dbf.numRecords, note: dbf.numRecords > n ? '仅显示前 ' + n + ' 条，共 ' + fmtInt(dbf.numRecords) + ' 条' : '' };
    }
    return model;
  }
  function parseShxCard(entry, body, token, opts, api) {
    return api.omni.readBuffer(entry.path, { maxBytes: 4096 }).then(function (res) {
      if (!api.alive(token)) return;
      const u = u8(res.data);
      const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
      let rows = [['文件头', '不完整']];
      if (u.length >= 100 && dv.getInt32(0, false) === 9994) {
        const fileLen = dv.getInt32(24, false) * 2;
        rows = [
          ['文件代码', String(dv.getInt32(0, false))],
          ['版本', String(dv.getInt32(28, true))],
          ['图形类型', shapeTypeName(dv.getInt32(32, true))],
          ['索引记录数', fmtInt(Math.max(0, Math.floor((fileLen - 100) / 8)))],
          ['范围 X', fmtNum(dv.getFloat64(36, true), 3) + ' ~ ' + fmtNum(dv.getFloat64(52, true), 3)],
          ['范围 Y', fmtNum(dv.getFloat64(44, true), 3) + ' ~ ' + fmtNum(dv.getFloat64(60, true), 3)]
        ];
      }
      opts.setExtra(' · Shapefile 索引');
      body.innerHTML = api.cardHtml(entry, {
        sub: 'Shapefile 索引文件 (.shx)', msg: '这是 Shapefile 的 <b>.shx 索引文件</b>，只记录图形记录的偏移量，不包含几何坐标与属性。<br>请打开同名 <b>.shp</b> 文件查看地图和属性表。',
        buttons: api.BTN_OPEN_EXT + api.BTN_LOCATE, metaExtra: rows
      });
      api.bindCardActions(body, entry, opts);
    }).catch(function (e) {
      if (!api.alive(token)) return;
      geoFailCard(entry, body, token, opts, api, '无法读取 .shx 索引', esc((e && e.message) || e));
    });
  }
  async function renderDbfCard(entry, body, token, opts, api) {
    try {
      const res = await api.omni.readBuffer(entry.path, { maxBytes: 120 * 1024 * 1024 });
      api.check(token);
      const cpgBytes = await readSiblingBytes(entry.path, 'cpg', api, 4096);
      api.check(token);
      const dbf = parseDbf(u8(res.data), cpgBytes ? decodeBytesWithEncoding(cpgBytes) : '');
      const table = dbfTable(dbf);
      const rows = [['记录数', fmtInt(dbf.numRecords)], ['字段数', String(dbf.fields.length)], ['记录长度', String(dbf.recLen) + ' 字节'], ['版本标记', '0x' + dbf.version.toString(16).padStart(2, '0')], ['显示记录', fmtInt(dbf.records.length)]];
      opts.setExtra(' · DBF 属性表 · ' + fmtInt(dbf.numRecords) + ' 条记录');
      body.innerHTML = api.cardHtml(entry, {
        grad: 'linear-gradient(140deg,#0f766e,#34d399)', mark: 'DBF',
        sub: 'dBASE 属性表 (.dbf)', msg: '这是独立的 <b>DBF 属性表</b>，常见为 Shapefile 的属性文件。下面展示字段与记录（前 ' + MAX_TABLE_ROWS + ' 条）。',
        buttons: api.BTN_OPEN_EXT + api.BTN_LOCATE,
        extra: '<div class="geo-embed"><div class="geo-table-panel is-embed"><div class="geo-table-bar"><span>' + esc(table.title) + '</span><span class="geo-table-n">' + esc(table.note || ('共 ' + fmtInt(dbf.numRecords) + ' 条')) + '</span></div><div class="geo-table-scroll">' + tableHtml(table) + '</div></div></div>',
        metaExtra: rows
      });
      api.bindCardActions(body, entry, opts);
    } catch (e) {
      if (!api.alive(token)) return;
      geoFailCard(entry, body, token, opts, api, '无法读取 DBF 属性表', esc((e && e.message) || e) + '<br>确认文件没有损坏，且不是 dBase 以外的二进制文件。');
    }
  }

  /* ======================================================================
   * 坐标参考系 / PRJ / CPG
   * ==================================================================== */
  function extractCrsName(wkt) {
    const s = String(wkt || '');
    const m = s.match(/(?:PROJCS|GEOGCS|GEOCCS|LOCAL_CS|COMPD_CS|PROJCRS|GEOGCRS|VERTCRS)\s*\[\s*"([^"]+)"/i);
    if (m) return m[1];
    const m2 = s.match(/"([^"]{2,80})"/);
    return m2 ? m2[1] : '';
  }
  async function renderCrsCard(entry, body, token, opts, api) {
    try {
      const res = await api.omni.readText(entry.path, { maxBytes: 512 * 1024 });
      api.check(token);
      const text = res.text.trim();
      const ext = extLower(entry.name || entry.path);
      if (ext === 'cpg') {
        opts.setExtra(' · 字符编码声明');
        body.innerHTML = api.cardHtml(entry, {
          grad: 'linear-gradient(140deg,#0f766e,#34d399)', mark: 'CPG',
          sub: 'DBF 字符编码声明 (.cpg)',
          msg: '这个文件用于告诉 GIS 软件：同名 <b>.dbf</b> 属性表使用哪种字符编码。星阅读取同名 DBF 时也会参考它。',
          extra: '<div class="geo-raw"><pre class="geo-pre">' + esc(text) + '</pre></div>',
          buttons: api.BTN_OPEN_EXT + api.BTN_LOCATE
        });
        api.bindCardActions(body, entry, opts);
        return;
      }
      const name = extractCrsName(text) || text.split('\n')[0].slice(0, 60) || '未命名坐标系';
      const kind = /PROJCS|PROJCRS/i.test(text) ? '投影坐标系' : /GEOGCS|GEOGCRS/i.test(text) ? '地理坐标系' : '坐标参考系';
      opts.setExtra(' · ' + kind);
      body.innerHTML = api.cardHtml(entry, {
        grad: 'linear-gradient(140deg,#0f766e,#34d399)', mark: 'CRS',
        sub: kind + '（.' + ext + '）',
        msg: '这是 GIS / 测绘数据使用的 <b>坐标参考系（WKT）</b> 定义文件，通常与同名 <b>.shp</b> 配套使用。',
        extra: '<div class="geo-crs"><div class="geo-crs-name">' + esc(name) + '</div><div class="geo-crs-kind">' + esc(kind) + '</div></div>' +
          '<div class="geo-raw"><div class="geo-sub-h">WKT 原文</div><pre class="geo-pre">' + esc(text) + '</pre></div>',
        buttons: api.BTN_OPEN_EXT + api.BTN_LOCATE
      });
      api.bindCardActions(body, entry, opts);
    } catch (e) {
      if (api.alive(token)) geoFailCard(entry, body, token, opts, api, '无法读取坐标参考系', esc((e && e.message) || e));
    }
  }

  /* ======================================================================
   * 点云与坐标点：LAS / LAZ / XYZ / PTS / CASS DAT
   * ==================================================================== */
  function parseNumericTokens(line) {
    const s = String(line || '').trim();
    if (!s) return null;
    const tokens = s.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 3) return null;
    const nums = tokens.map(function (t) { return Number(t); });
    return { tokens: tokens, nums: nums };
  }
  function parseXyzPtsText(text, ext) {
    const lines = String(text || '').replace(/\uFEFF/g, '').replace(/\r/g, '').split('\n');
    const pts = [];
    let total = 0, skipped = 0;
    for (let li = 0; li < lines.length; li++) {
      const raw = lines[li].trim();
      if (!raw || raw.charAt(0) === '#' || raw.charAt(0) === ';') continue;
      let x = NaN, y = NaN, z = NaN, id = '', code = '';
      if (ext === 'dat') {
        // CASS 坐标数据文件：点号,编码,Y（东坐标）,X（北坐标）,高程 — 无编码时保留空字段
        const cols = raw.split(/[,，]/);
        if (cols.length >= 5) {
          id = cols[0].trim(); code = cols[1].trim();
          // 内部以 x = 东坐标、y = 北坐标 存储，方便画布横轴向右为东
          x = Number(cols[2]); y = Number(cols[3]); z = Number(cols[4]);
        }
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
          const parts = parseNumericTokens(raw);
          if (!parts) { skipped++; continue; }
          const nums = parts.nums;
          let idx = -1;
          for (let k = 0; k + 2 < nums.length; k++) {
            if (Number.isFinite(nums[k]) && Number.isFinite(nums[k + 1]) && Number.isFinite(nums[k + 2])) { idx = k; break; }
          }
          if (idx < 0) { skipped++; continue; }
          x = nums[idx]; y = nums[idx + 1]; z = nums[idx + 2];
          id = parts.tokens[0] || ''; if (idx >= 2) code = parts.tokens[1] || '';
        }
      } else {
        // XYZ / PTS：空白或逗号分隔，常见 x y z [intensity] 或 id x y z
        const parts = parseNumericTokens(raw);
        if (!parts) { skipped++; continue; }
        const nums = parts.nums;
        const finite = nums.map(Number.isFinite);
        if (parts.tokens.length >= 3 && finite[0] && finite[1] && finite[2]) {
          x = nums[0]; y = nums[1]; z = nums[2];
        } else {
          let idx = -1;
          for (let k = 0; k + 2 < finite.length; k++) if (finite[k] && finite[k + 1] && finite[k + 2]) { idx = k; break; }
          if (idx < 0) { skipped++; continue; }
          x = nums[idx]; y = nums[idx + 1]; z = nums[idx + 2];
          if (idx >= 1) id = parts.tokens[0];
        }
      }
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) { skipped++; continue; }
      total++;
      if (pts.length < 300000) pts.push({ id: id || String(total), code: code || '', x: x, y: y, z: z });
    }
    return { points: pts, total: total, skipped: skipped };
  }
  function parseLas(u8buf) {
    const u = u8(u8buf);
    if (u.length < 227 || u[0] !== 0x4c || u[1] !== 0x41 || u[2] !== 0x53 || u[3] !== 0x46) {
      throw new Error('不是有效的 LAS 文件（缺少 LASF 文件头）');
    }
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    const version = u[24] + '.' + u[25];
    const headerSize = dv.getUint16(94, true);
    const offsetToData = dv.getUint32(96, true);
    const vlrCount = dv.getUint32(100, true);
    const formatRaw = u[104];
    const pointFormat = formatRaw & 0x3f;
    const recLen = dv.getUint16(105, true);
    let count = dv.getUint32(107, true);
    if (headerSize >= 375 && u.length >= 255) {
      const c64 = Number(dv.getBigUint64(247, true));
      if (c64 > 0) count = c64;
    }
    if (formatRaw & 0xc0) return { compressed: true, version: version, headerSize: headerSize, vlrCount: vlrCount, pointFormat: pointFormat };
    const scale = [dv.getFloat64(131, true), dv.getFloat64(139, true), dv.getFloat64(147, true)];
    const offset = [dv.getFloat64(155, true), dv.getFloat64(163, true), dv.getFloat64(171, true)];
    const hdrMax = [dv.getFloat64(179, true), dv.getFloat64(195, true), dv.getFloat64(211, true)];
    const hdrMin = [dv.getFloat64(187, true), dv.getFloat64(203, true), dv.getFloat64(219, true)];
    if (!recLen || pointFormat > 10) return { compressed: false, error: '不支持的 LAS 点记录格式 ' + pointFormat + '（记录长度 ' + recLen + '）', version: version, pointFormat: pointFormat, recLen: recLen, count: count };
    const available = Math.floor((u.length - offsetToData) / recLen);
    const usable = Math.max(0, Math.min(count || available, available));
    const maxPreview = 300000;
    const step = usable > maxPreview ? Math.ceil(usable / maxPreview) : 1;
    const points = [];
    const classCounts = new Map();
    let totalSampled = 0;
    for (let i = 0; i < usable; i += step) {
      const p = offsetToData + i * recLen;
      if (p + 12 > u.length) break;
      const X = dv.getInt32(p, true), Y = dv.getInt32(p + 4, true), Z = dv.getInt32(p + 8, true);
      const x = X * scale[0] + offset[0], y = Y * scale[1] + offset[1], z = Z * scale[2] + offset[2];
      let cls = 0;
      if (pointFormat <= 5) cls = u[p + 15] & 0x1f;
      else cls = u[p + 16] & 0x1f;
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        points.push({ x: x, y: y, z: z, cls: cls, id: String(i + 1), code: '' });
        classCounts.set(cls, (classCounts.get(cls) || 0) + 1);
        totalSampled++;
      }
    }
    return {
      compressed: false, version: version, headerSize: headerSize, offsetToData: offsetToData, vlrCount: vlrCount,
      pointFormat: pointFormat, recLen: recLen, count: count, usable: usable, sampled: points.length, step: step,
      points: points, classCounts: classCounts, hdrMin: hdrMin, hdrMax: hdrMax, scale: scale, offset: offset
    };
  }
  function classColor(cls) {
    const i = Number(cls) || 0;
    return CLASS_COLORS[i % CLASS_COLORS.length];
  }
  function className(cls) {
    const i = Number(cls) || 0;
    return CLASS_NAMES[i] || ('分类 ' + i);
  }
  function elevColor(t) {
    t = clamp(Number(t) || 0, 0, 1);
    const pos = t * (ELEV_STOPS.length - 1);
    const i = Math.min(ELEV_STOPS.length - 2, Math.floor(pos));
    const f = pos - i;
    const a = ELEV_STOPS[i], b = ELEV_STOPS[i + 1];
    const r = Math.round(a[0] + (b[0] - a[0]) * f), g = Math.round(a[1] + (b[1] - a[1]) * f), bl = Math.round(a[2] + (b[2] - a[2]) * f);
    return 'rgb(' + r + ',' + g + ',' + bl + ')';
  }
  async function parsePointCloudEntry(entry, token, api) {
    const ext = extLower(entry.name || entry.path);
    const model = newModel(ext === 'las' || ext === 'laz' ? 'LAS 点云' : ext === 'pts' ? 'PTS 点云' : ext === 'dat' ? 'CASS 观测数据' : 'XYZ 坐标点', 'm', '未声明坐标系');
    model.pointMode = true;
    if (ext === 'laz') {
      model.lazHint = true;
      model.meta.push(['格式', 'LAZ 压缩点云']);
      return model;
    }
    if (ext === 'las') {
      if ((entry.size || 0) > 120 * 1024 * 1024) throw new Error('LAS 文件超过 120 MB，超出当前点云预览上限');
      const res = await api.omni.readBuffer(entry.path, { maxBytes: 120 * 1024 * 1024 });
      api.check(token);
      const las = parseLas(u8(res.data));
      model.meta.push(['LAS 版本', las.version || '—']);
      if (las.compressed) { model.lazHint = true; model.meta.push(['压缩格式', 'LAZ']); return model; }
      if (las.error) throw new Error(las.error);
      model.points = las.points;
      model.pointRadius = las.sampled > 3000 ? 1.35 : 3.2;
      model.labelPoints = false;
      model.coordLabels = ['X', 'Y', 'Z（高程）'];
      model.meta.push(['格式', 'LAS ' + las.version + ' · 点格式 ' + las.pointFormat]);
      model.meta.push(['记录长度', String(las.recLen) + ' 字节']);
      model.meta.push(['点记录数', fmtInt(las.count)]);
      if (las.step > 1) model.meta.push(['预览采样', '每 ' + las.step + ' 点取 1，显示 ' + fmtInt(las.sampled) + ' 点']);
      model.meta.push(['VLR 记录', fmtInt(las.vlrCount)]);
      model.classCounts = las.classCounts;
      model.bounds = computeBounds(model);
      return model;
    }
    // XYZ / PTS / DAT 文本
    if ((entry.size || 0) > 80 * 1024 * 1024) throw new Error('坐标文本超过 80 MB，超出预览上限');
    const res = await api.omni.readText(entry.path, { maxBytes: 40 * 1024 * 1024 });
    api.check(token);
    const text = res.text || '';
    // 粗查二进制/非文本
    let bad = 0;
    const probe = text.slice(0, 2048);
    for (let i = 0; i < probe.length; i++) {
      const code = probe.charCodeAt(i);
      if (code === 0xfffd || (code < 9 && code !== 0) || (code > 13 && code < 32)) bad++;
    }
    if (probe.length && bad / probe.length > 0.02) throw new Error('文件内容不像文本坐标数据（可能是二进制 .dat 文件）');
    const parsed = parseXyzPtsText(text, ext);
    if (!parsed.points.length) throw new Error('没有解析到有效的 X / Y / Z 坐标点');
    model.points = parsed.points;
    model.pointRadius = parsed.points.length > 2500 ? 1.6 : parsed.points.length > 500 ? 2.4 : 3.8;
    model.labelPoints = ext === 'dat' && parsed.points.length <= 180;
    model.outlinePoints = parsed.points.length <= 2500;
    model.coordLabels = ext === 'dat' ? ['Y（东坐标）', 'X（北坐标）', '高程 Z'] : ['X（东坐标）', 'Y（北坐标）', '高程 Z'];
    model.meta.push(['格式', ext === 'dat' ? 'CASS 观测数据 (.dat)' : ext === 'pts' ? 'PTS 坐标点 (.pts)' : 'XYZ 坐标点 (.xyz)']);
    model.meta.push(['点数', fmtInt(parsed.total)]);
    if (parsed.skipped) model.meta.push(['跳过行数', fmtInt(parsed.skipped)]);
    if (parsed.total > parsed.points.length) model.warnings.push('点数超过 300,000，仅载入前 300,000 个点。');
    model.bounds = computeBounds(model);
    const zr = model.zRange || [0, 0];
    model.meta.push(['高程范围', fmtNum(zr[0], 3) + ' ~ ' + fmtNum(zr[1], 3) + ' m']);
    const rows = [];
    const n = Math.min(parsed.points.length, MAX_TABLE_ROWS);
    for (let i = 0; i < n; i++) {
      const p = parsed.points[i];
      rows.push([p.id || String(i + 1), p.code || '', fmtCoord(p.x, 'm'), fmtCoord(p.y, 'm'), fmtNum(p.z, 3)]);
    }
    model.table = { title: '坐标点表', columns: ext === 'dat' ? ['点号', '编码', 'Y / 东坐标', 'X / 北坐标', '高程 Z'] : ['点号', '编码', 'X / 东坐标', 'Y / 北坐标', '高程 Z'], rows: rows, total: parsed.total, note: parsed.total > n ? '仅显示前 ' + n + ' 条，共 ' + fmtInt(parsed.total) + ' 条' : '' };
    return model;
  }

  /* ======================================================================
   * 通用地图 / 点云画布视图
   * ==================================================================== */
  function niceStep(target) {
    const t = Math.abs(target) || 1;
    const p = Math.pow(10, Math.floor(Math.log10(t)));
    const f = t / p;
    const m = f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10;
    return m * p;
  }
  function fmtGridLabel(v, step, unit) {
    if (unit === 'deg') {
      const dec = clamp(Math.ceil(-Math.log10(step)) + 0, 0, 7);
      return v.toFixed(dec) + '°';
    }
    const dec = clamp(Math.ceil(-Math.log10(step)) + 1, 0, 2);
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: dec });
  }
  function drawMapGrid(ctx, w, h, view, unit) {
    const cs = getComputedStyle(document.documentElement);
    const gridCol = cs.getPropertyValue('--line').trim() || 'rgba(128,128,128,.14)';
    const gridCol2 = cs.getPropertyValue('--line-strong').trim() || 'rgba(128,128,128,.24)';
    const textCol = cs.getPropertyValue('--text3').trim() || '#888';
    const step = niceStep(84 / Math.max(view.scale, 1e-12));
    const x0 = (0 - view.ox) / view.scale, x1 = (w - view.ox) / view.scale;
    const y0 = (view.oy - h) / view.scale, y1 = (view.oy - 0) / view.scale;
    const startX = Math.floor(x0 / step) * step, startY = Math.floor(y0 / step) * step;
    const maxLines = 120;
    let count = 0;
    ctx.save();
    ctx.lineWidth = 1;
    ctx.font = '10px ' + (cs.getPropertyValue('--mono').trim() || 'monospace');
    ctx.fillStyle = textCol;
    ctx.globalAlpha = 0.95;
    for (let x = startX; x <= x1 + step * 0.5 && count < maxLines; x += step, count++) {
      const sx = view.ox + x * view.scale;
      if (sx < -1 || sx > w + 1) continue;
      ctx.strokeStyle = gridCol;
      ctx.beginPath(); ctx.moveTo(Math.round(sx) + 0.5, 0); ctx.lineTo(Math.round(sx) + 0.5, h); ctx.stroke();
      const label = fmtGridLabel(x, step, unit);
      const tw = ctx.measureText(label).width;
      const lx = clamp(sx + 4, 4, w - tw - 4);
      ctx.fillStyle = cs.getPropertyValue('--surface').trim() || 'rgba(255,255,255,.7)';
      ctx.globalAlpha = 0.72; ctx.fillRect(lx - 2, 3, tw + 4, 12);
      ctx.globalAlpha = 0.95; ctx.fillStyle = textCol; ctx.fillText(label, lx, 13);
    }
    count = 0;
    for (let y = startY; y <= y1 + step * 0.5 && count < maxLines; y += step, count++) {
      const sy = view.oy - y * view.scale;
      if (sy < -1 || sy > h + 1) continue;
      ctx.strokeStyle = gridCol;
      ctx.beginPath(); ctx.moveTo(0, Math.round(sy) + 0.5); ctx.lineTo(w, Math.round(sy) + 0.5); ctx.stroke();
      const label = fmtGridLabel(y, step, unit);
      const tw = ctx.measureText(label).width;
      const ly = clamp(sy - 4, 24, h - 4);
      ctx.fillStyle = cs.getPropertyValue('--surface').trim() || 'rgba(255,255,255,.7)';
      ctx.globalAlpha = 0.72; ctx.fillRect(3, ly - 10, tw + 4, 12);
      ctx.globalAlpha = 0.95; ctx.fillStyle = textCol; ctx.fillText(label, 5, ly);
    }
    // 图框细线
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = gridCol2;
    ctx.strokeRect(0.5, 0.5, Math.max(0, w - 1), Math.max(0, h - 1));
    ctx.restore();
  }
  function distanceToSegment(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    if (!len2) return Math.hypot(px - ax, py - ay);
    let t = ((px - ax) * dx + (py - ay) * dy) / len2;
    t = clamp(t, 0, 1);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  }
  function pointInRing(px, py, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > py) !== (yj > py)) && (px < (xj - xi) * (py - yi) / ((yj - yi) || 1e-15) + xi)) inside = !inside;
    }
    return inside;
  }
  function drawFeatureGeometry(ctx, f, view, color, selected) {
    const ox = view.ox, oy = view.oy, s = view.scale;
    if (f.type === 'polygon' && f.rings) {
      const path = new Path2D();
      f.rings.forEach(function (ring) {
        if (!ring.length) return;
        path.moveTo(ox + ring[0][0] * s, oy - ring[0][1] * s);
        for (let i = 1; i < ring.length; i++) path.lineTo(ox + ring[i][0] * s, oy - ring[i][1] * s);
        path.closePath();
      });
      ctx.save();
      ctx.fillStyle = color;
      ctx.globalAlpha = selected ? 0.34 : 0.17;
      ctx.fill(path, 'evenodd');
      ctx.globalAlpha = 1;
      ctx.strokeStyle = selected ? '#2e6bff' : color;
      ctx.lineWidth = selected ? 2.6 : 1.4;
      ctx.stroke(path);
      ctx.restore();
    } else if (f.type === 'line' && f.lines) {
      ctx.save();
      ctx.strokeStyle = selected ? '#2e6bff' : color;
      ctx.lineWidth = selected ? 3 : 1.7;
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (selected) { ctx.shadowColor = 'rgba(46,107,255,.45)'; ctx.shadowBlur = 6; }
      f.lines.forEach(function (ln) {
        if (!ln.length) return;
        ctx.beginPath();
        ctx.moveTo(ox + ln[0][0] * s, oy - ln[0][1] * s);
        for (let i = 1; i < ln.length; i++) ctx.lineTo(ox + ln[i][0] * s, oy - ln[i][1] * s);
        ctx.stroke();
      });
      ctx.restore();
    } else if (f.type === 'point' && f.points) {
      ctx.save();
      f.points.forEach(function (p) {
        const sx = ox + p[0] * s, sy = oy - p[1] * s;
        ctx.beginPath();
        ctx.arc(sx, sy, selected ? 5.2 : 3.7, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = selected ? '#2e6bff' : 'rgba(255,255,255,.92)';
        ctx.stroke();
      });
      ctx.restore();
    }
  }
  function drawFeatureLabels(ctx, model, view, state, w, h) {
    const total = model.features.length;
    const showAll = total <= 90;
    const cs = getComputedStyle(document.documentElement);
    const surface = cs.getPropertyValue('--surface').trim() || '#fff';
    const textCol = cs.getPropertyValue('--text').trim() || '#222';
    ctx.save();
    ctx.font = '11px ' + (cs.getPropertyValue('--font').trim() || 'sans-serif');
    model.features.forEach(function (f, idx) {
      if (f.type !== 'point' || !f.points || !f.points.length) return;
      if (model.layers[f.layer] && model.layers[f.layer].visible === false) return;
      if (!showAll && idx !== state.selected) return;
      if (idx > 300) return;
      const p = f.points[0];
      const sx = view.ox + p[0] * view.scale, sy = view.oy - p[1] * view.scale;
      if (sx < -30 || sy < -20 || sx > w + 30 || sy > h + 20) return;
      const label = shortText(f.name || '', 18);
      if (!label) return;
      ctx.lineWidth = 3; ctx.strokeStyle = surface; ctx.globalAlpha = 0.85;
      ctx.strokeText(label, sx + 7, sy - 6);
      ctx.globalAlpha = 1; ctx.fillStyle = idx === state.selected ? '#2e6bff' : textCol;
      ctx.fillText(label, sx + 7, sy - 6);
    });
    ctx.restore();
  }
  function drawPointCloud(ctx, model, view, state, w, h) {
    const pts = model.points || [];
    if (!pts.length) return;
    const zr = model.zRange || [0, 1];
    const span = Math.max(1e-9, zr[1] - zr[0]);
    const useClass = state.colorMode === 'classification' && model.classCounts && model.classCounts.size > 0;
    const dense = pts.length > 2500;
    const baseR = model.pointRadius || (dense ? 1.4 : 3.2);
    const s = view.scale, ox = view.ox, oy = view.oy;
    ctx.save();
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const sx = ox + p.x * s, sy = oy - p.y * s;
      if (sx < -8 || sy < -8 || sx > w + 8 || sy > h + 8) continue;
      ctx.fillStyle = useClass ? classColor(p.cls || 0) : elevColor((p.z - zr[0]) / span);
      if (dense) {
        ctx.fillRect(sx - baseR, sy - baseR, baseR * 2, baseR * 2);
      } else {
        ctx.beginPath(); ctx.arc(sx, sy, baseR, 0, Math.PI * 2); ctx.fill();
        if (model.outlinePoints) { ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.2; ctx.stroke(); }
      }
    }
    if (model.labelPoints && pts.length <= 200) {
      const cs = getComputedStyle(document.documentElement);
      const surface = cs.getPropertyValue('--surface').trim() || '#fff';
      const textCol = cs.getPropertyValue('--text').trim() || '#222';
      ctx.font = '10.5px ' + (cs.getPropertyValue('--font').trim() || 'sans-serif');
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const sx = ox + p.x * s, sy = oy - p.y * s;
        if (sx < -20 || sy < -12 || sx > w + 20 || sy > h + 12) continue;
        const lab = (p.id || '') + (p.z != null ? ' · ' + fmtNum(p.z, 1) : '');
        ctx.lineWidth = 3; ctx.strokeStyle = surface; ctx.globalAlpha = 0.85; ctx.strokeText(lab, sx + 6, sy - 5);
        ctx.globalAlpha = 1; ctx.fillStyle = i === state.selected ? '#2e6bff' : textCol; ctx.fillText(lab, sx + 6, sy - 5);
      }
    }
    if (state.selected >= 0 && pts[state.selected]) {
      const p = pts[state.selected];
      const sx = ox + p.x * s, sy = oy - p.y * s;
      ctx.beginPath(); ctx.arc(sx, sy, 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#2e6bff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.beginPath(); ctx.arc(sx, sy, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#2e6bff'; ctx.fill();
    }
    ctx.restore();
  }
  function mountGeoStage(stageEl, model, hooks) {
    const canvas = document.createElement('canvas');
    canvas.className = 'geo-canvas';
    stageEl.appendChild(canvas);
    const readout = document.createElement('div');
    readout.className = 'geo-readout';
    readout.textContent = '拖动平移 · 滚轮缩放 · 双击适应窗口';
    stageEl.appendChild(readout);
    const ctx = canvas.getContext('2d');
    const state = {
      w: 0, h: 0, dpr: 1,
      view: { scale: 1, ox: 0, oy: 0 },
      bounds: model.bounds || [0, 0, 1, 1],
      fitted: false,
      unit: model.unit || 'm'
    };
    function fit() {
      const w = state.w || 400, h = state.h || 300;
      const b = state.bounds || [0, 0, 1, 1];
      let minX = b[0], minY = b[1], maxX = b[2], maxY = b[3];
      let bw = maxX - minX, bh = maxY - minY;
      const pad = 32;
      if (!(bw > 0)) { const padX = state.unit === 'deg' ? 0.001 : 1; minX -= padX; maxX += padX; bw = maxX - minX; }
      if (!(bh > 0)) { const padY = state.unit === 'deg' ? 0.001 : 1; minY -= padY; maxY += padY; bh = maxY - minY; }
      const scale = Math.max(1e-12, Math.min((w - pad * 2) / bw, (h - pad * 2) / bh));
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
      state.fitScale = scale;
      state.view.scale = scale;
      state.view.ox = w / 2 - cx * scale;
      state.view.oy = h / 2 + cy * scale;
      state.fitted = true;
    }
    function redraw() {
      if (!ctx || !state.w || !state.h) return;
      ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
      ctx.clearRect(0, 0, state.w, state.h);
      drawMapGrid(ctx, state.w, state.h, state.view, state.unit);
      ctx.save();
      hooks.draw(ctx, state.view, state.w, state.h);
      ctx.restore();
    }
    function resize() {
      const rect = stageEl.getBoundingClientRect();
      const w = Math.max(80, Math.round(rect.width));
      const h = Math.max(80, Math.round(rect.height));
      const dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      state.w = w; state.h = h; state.dpr = dpr;
      const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      if (!state.fitted) fit();
      redraw();
    }
    function zoomAt(factor, mx, my) {
      const old = state.view.scale;
      const next = clamp(old * factor, Math.max(1e-12, (state.fitScale || 1) * 0.05), Math.max(1e-12, (state.fitScale || 1) * 400));
      if (next === old) return;
      const ratio = next / old;
      state.view.ox = mx - (mx - state.view.ox) * ratio;
      state.view.oy = my - (my - state.view.oy) * ratio;
      state.view.scale = next;
      redraw();
    }
    function zoomCenter(factor) { zoomAt(factor, state.w / 2, state.h / 2); }
    function reset() { fit(); redraw(); }
    const ro = new ResizeObserver(function () { resize(); });
    ro.observe(stageEl);
    const mo = new MutationObserver(function () { redraw(); });
    try { mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); } catch (e) {}
    if (hooks.cleanup) hooks.cleanup(function () { ro.disconnect(); mo.disconnect(); });

    let drag = null;
    const pxToWorld = function (sx, sy) {
      return [(sx - state.view.ox) / state.view.scale, (state.view.oy - sy) / state.view.scale];
    };
    canvas.addEventListener('pointerdown', function (ev) {
      if (ev.button !== 0) return;
      drag = { x: ev.clientX, y: ev.clientY, ox: state.view.ox, oy: state.view.oy, moved: false };
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}
      canvas.classList.add('is-drag');
    });
    canvas.addEventListener('pointermove', function (ev) {
      const rect = canvas.getBoundingClientRect();
      const sx = ev.clientX - rect.left, sy = ev.clientY - rect.top;
      if (drag) {
        const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        if (Math.hypot(dx, dy) > 3) drag.moved = true;
        state.view.ox = drag.ox + dx;
        state.view.oy = drag.oy + dy;
        redraw();
        return;
      }
      const wpt = pxToWorld(sx, sy);
      readout.textContent = 'X ' + fmtCoord(wpt[0], state.unit) + '   Y ' + fmtCoord(wpt[1], state.unit);
    });
    function endDrag(ev) {
      if (!drag) return;
      const moved = drag.moved;
      drag = null;
      canvas.classList.remove('is-drag');
      try { canvas.releasePointerCapture(ev.pointerId); } catch (e) {}
      if (!moved && ev.type === 'pointerup') {
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left, sy = ev.clientY - rect.top;
        const hit = hooks.hit ? hooks.hit(sx, sy, state.view) : -1;
        if (hooks.pick) hooks.pick(hit);
      }
    }
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerleave', function () { if (!drag) readout.textContent = '拖动平移 · 滚轮缩放 · 双击适应窗口'; });
    canvas.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      const rect = canvas.getBoundingClientRect();
      zoomAt(Math.exp(-ev.deltaY * 0.0012), ev.clientX - rect.left, ev.clientY - rect.top);
    }, { passive: false });
    canvas.addEventListener('dblclick', reset);
    requestAnimationFrame(function () { resize(); });
    return { state: state, redraw: redraw, fit: reset, zoomCenter: zoomCenter };
  }

  /* ======================================================================
   * 地图 / 点云 统一视图
   * ==================================================================== */
  function featureHitTest(model, state, sx, sy, view) {
    const tol = 7;
    const p2 = function (pt) { return [view.ox + pt[0] * view.scale, view.oy - pt[1] * view.scale]; };
    let best = -1, bestD = Infinity;
    for (let fi = model.features.length - 1; fi >= 0; fi--) {
      const f = model.features[fi];
      const layer = model.layers[f.layer];
      if (layer && layer.visible === false) continue;
      let d = Infinity;
      if (f.type === 'point' && f.points) {
        for (let i = 0; i < f.points.length; i++) {
          const q = p2(f.points[i]);
          const dd = Math.hypot(sx - q[0], sy - q[1]);
          if (dd < d) d = dd;
        }
        if (d <= 9 && d < bestD) { best = fi; bestD = d; }
      } else if (f.type === 'line' && f.lines) {
        for (let li = 0; li < f.lines.length; li++) {
          const ln = f.lines[li];
          for (let i = 1; i < ln.length; i++) {
            const a = p2(ln[i - 1]), b = p2(ln[i]);
            const dd = distanceToSegment(sx, sy, a[0], a[1], b[0], b[1]);
            if (dd < d) d = dd;
            if (d <= tol) break;
          }
          if (d <= tol) break;
        }
        if (d <= tol && d < bestD) { best = fi; bestD = d; }
      } else if (f.type === 'polygon' && f.rings) {
        let inside = false;
        for (let ri = 0; ri < f.rings.length; ri++) {
          if (pointInRing(sx, sy, f.rings[ri].map(p2))) inside = !inside;
          const ring = f.rings[ri];
          for (let i = 1; i < ring.length; i++) {
            const a = p2(ring[i - 1]), b = p2(ring[i]);
            const dd = distanceToSegment(sx, sy, a[0], a[1], b[0], b[1]);
            if (dd < d) d = dd;
          }
        }
        if (inside) d = 0.5;
        if (d <= tol && d < bestD) { best = fi; bestD = d; }
      }
    }
    return best;
  }
  function pointHitTest(model, state, sx, sy, view) {
    const pts = model.points || [];
    const r = pts.length > 2500 ? 9 : 11;
    let best = -1, bd = r * r;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const px = view.ox + p.x * view.scale, py = view.oy - p.y * view.scale;
      const dx = px - sx, dy = py - sy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; best = i; }
    }
    return best;
  }
  function featureSelectionHtml(model, idx) {
    const f = model.features[idx];
    if (!f) return '';
    const layer = model.layers[f.layer];
    let nodes = 0;
    if (f.points) nodes = f.points.length;
    else if (f.lines) f.lines.forEach(function (l) { nodes += l.length; });
    else if (f.rings) f.rings.forEach(function (r) { nodes += r.length; });
    const rows = [['名称', f.name || '要素 #' + (idx + 1)], ['类型', typeLabel(f.type)], ['图层', layer ? layer.name : '—'], ['节点 / 点数', fmtInt(nodes)]];
    const props = f.props || {};
    Object.keys(props).slice(0, 14).forEach(function (k) {
      const v = propText(props[k]);
      if (v) rows.push([k, v]);
    });
    return '<dl class="geo-props">' + metaRowsHtml(rows) + '</dl>';
  }
  function pointSelectionHtml(model, idx) {
    const p = model.points[idx];
    if (!p) return '';
    const labels = model.coordLabels || ['X', 'Y', 'Z（高程）'];
    const rows = [['序号', '#' + (idx + 1)]];
    if (p.id) rows.push([model.pointMode && !model.classCounts ? '点号' : 'ID', p.id]);
    if (p.code) rows.push(['编码', p.code]);
    rows.push([labels[0], fmtCoord(p.x, model.unit)]);
    rows.push([labels[1], fmtCoord(p.y, model.unit)]);
    rows.push([labels[2] || 'Z（高程）', fmtNum(p.z, 3) + ' m']);
    if (model.classCounts && model.classCounts.size && p.cls != null) rows.push(['分类', p.cls + ' · ' + className(p.cls)]);
    return '<dl class="geo-props">' + metaRowsHtml(rows) + '</dl>';
  }
  function renderDataView(model, entry, body, token, opts, api) {
    const isPointModel = !!(model.points && model.points.length);
    const total = isPointModel ? model.points.length : model.features.length;
    if (!total) {
      geoFailCard(entry, body, token, opts, api, model.formatLabel || '地理数据', '没有可显示的几何要素或坐标点。');
      return;
    }
    const state = { selected: -1, colorMode: 'elevation' };
    const zr = model.zRange || [0, 0];
    const crsText = model.crs || '未声明坐标系';
    opts.setExtra(' · ' + model.formatLabel + ' · ' + (isPointModel ? fmtInt(total) + ' 个点' : fmtInt(total) + ' 个要素') + (isPointModel ? '' : (model.layers.length > 1 ? ' · ' + model.layers.length + ' 个图层' : '')));

    const hasPoints = isPointModel;
    const tablePanel = model.table && model.table.rows && model.table.rows.length ? (function () {
      return '<div class="geo-table-panel"><div class="geo-table-bar"><span>' + esc(model.table.title || '属性表') + '</span><span class="geo-table-n">' + esc(model.table.note || ('共 ' + fmtInt(model.table.total || model.table.rows.length) + ' 条')) + '</span></div><div class="geo-table-scroll">' + tableHtml(model.table) + '</div></div>';
    })() : '';
    const featListHtml = !hasPoints ? (function () {
      const n = Math.min(model.features.length, 240);
      const out = [];
      for (let i = 0; i < n; i++) {
        const f = model.features[i];
        const layer = model.layers[f.layer];
        out.push('<button class="geo-feat-item" data-feat="' + i + '"><span class="geo-dot" style="background:' + esc(layer ? layer.color : '#888') + '"></span><span class="geo-feat-name">' + esc(f.name || ('要素 #' + (i + 1))) + '</span></button>');
      }
      if (model.features.length > n) out.push('<div class="geo-list-note">仅列出前 ' + n + ' 个，共 ' + fmtInt(model.features.length) + ' 个</div>');
      return out.join('');
    })() : '';

    const chips = ['<span class="chip"><b>' + esc(model.formatLabel) + '</b></span>',
      '<span class="chip">' + fmtInt(total) + (hasPoints ? ' 个点' : ' 个要素') + '</span>',
      (model.unit === 'deg' ? '<span class="chip">经纬度 °</span>' : '<span class="chip">单位 m</span>'),
      '<span class="chip" title="' + esc(crsText) + '">' + esc(shortText(crsText, 30)) + '</span>'];
    if (hasPoints) chips.push('<span class="chip">高程 ' + esc(fmtNum(zr[0], 2)) + ' ~ ' + esc(fmtNum(zr[1], 2)) + ' m</span>');
    if (hasPoints && model.classCounts && model.classCounts.size > 1) chips.push('<button class="mini-btn" data-pc-color title="切换点云着色方式">按高程着色</button>');

    body.innerHTML =
      '<div class="geo-shell">' +
        '<div class="pv-strip geo-strip">' + chips.join('') +
          '<span class="strip-spacer"></span>' +
          '<button class="mini-btn" data-geo-zoom="out" title="缩小">−</button>' +
          '<button class="mini-btn" data-geo-zoom="fit" title="适应窗口">适应</button>' +
          '<button class="mini-btn" data-geo-zoom="in" title="放大">＋</button>' +
        '</div>' +
        '<div class="geo-main">' +
          '<div class="geo-stage" data-geo-stage></div>' +
          '<aside class="geo-side">' +
            (hasPoints
              ? '<div class="geo-card"><div class="geo-card-h">高程与分类</div><div class="geo-legend" data-pc-legend></div></div>'
              : '<div class="geo-card"><div class="geo-card-h">图层 <span class="geo-count">' + model.layers.length + '</span></div><div class="geo-layers" data-geo-layers>' +
                  model.layers.map(function (l, i) {
                    const cnt = model.features.filter(function (f) { return f.layer === i; }).length;
                    return '<label class="geo-layer"><input type="checkbox" data-layer="' + i + '" checked><span class="geo-dot" style="background:' + esc(l.color) + '"></span><span class="geo-layer-name" title="' + esc(l.name) + '">' + esc(l.name) + '</span><span class="geo-layer-n">' + fmtInt(cnt) + '</span></label>';
                  }).join('') + '</div><button class="geo-lite-btn" data-layer-all>全部显示</button></div>' +
                '<div class="geo-card"><div class="geo-card-h">要素列表 <span class="geo-count">' + fmtInt(model.features.length) + '</span></div><div class="geo-feat-list">' + featListHtml + '</div></div>') +
            '<div class="geo-card"><div class="geo-card-h">' + (hasPoints ? '点信息' : '要素信息') + '</div><div data-geo-sel><div class="geo-empty">点击图中' + (hasPoints ? '点' : '要素') + '或右侧列表查看属性</div></div></div>' +
            '<div class="geo-card"><div class="geo-card-h">数据信息</div><dl class="geo-info">' + metaRowsHtml([
              ['格式', model.formatLabel],
              ['坐标系', crsText],
              [hasPoints ? '点数' : '要素数', fmtInt(total) + (hasPoints && model.meta.some(function (r) { return r[0] === '预览采样'; }) ? '（抽样显示）' : '')],
              ['范围 X', fmtCoord(model.bounds ? model.bounds[0] : NaN, model.unit) + ' ~ ' + fmtCoord(model.bounds ? model.bounds[2] : NaN, model.unit)],
              ['范围 Y', fmtCoord(model.bounds ? model.bounds[1] : NaN, model.unit) + ' ~ ' + fmtCoord(model.bounds ? model.bounds[3] : NaN, model.unit)]
            ].concat(model.meta || [])) +
            '</dl>' + (model.crsWkt ? '<details class="geo-details"><summary>坐标系 WKT</summary><pre class="geo-pre geo-pre-sm">' + esc(model.crsWkt) + '</pre></details>' : '') +
            (model.warnings && model.warnings.length ? '<div class="geo-warn-list">' + model.warnings.slice(0, 5).map(function (w) { return '<div>' + esc(w) + '</div>'; }).join('') + '</div>' : '') +
            '</div>' +
          '</aside>' +
        '</div>' +
        tablePanel +
      '</div>';

    const stageEl = body.querySelector('[data-geo-stage]');
    const selHost = body.querySelector('[data-geo-sel]');
    const legendHost = body.querySelector('[data-pc-legend]');
    const layersHost = body.querySelector('[data-geo-layers]');

    function layerVisible(li) { const l = model.layers[li]; return !l || l.visible !== false; }
    function updateSelection() {
      if (state.selected < 0) {
        selHost.innerHTML = '<div class="geo-empty">点击图中' + (hasPoints ? '点' : '要素') + '或右侧列表查看属性</div>';
      } else if (hasPoints) {
        selHost.innerHTML = pointSelectionHtml(model, state.selected);
      } else {
        selHost.innerHTML = featureSelectionHtml(model, state.selected);
      }
      body.querySelectorAll('.geo-feat-item').forEach(function (b) {
        b.classList.toggle('active', Number(b.getAttribute('data-feat')) === state.selected);
      });
    }
    function renderLegend() {
      if (!legendHost) return;
      if (!model.classCounts || !model.classCounts.size) {
        legendHost.innerHTML = '<div class="geo-legend-bar" style="background:linear-gradient(90deg,' + ELEV_STOPS.map(function (c) { return 'rgb(' + c.join(',') + ')'; }).join(',') + ')"></div><div class="geo-legend-ends"><span>' + esc(fmtNum(zr[0], 2)) + ' m</span><span>' + esc(fmtNum(zr[1], 2)) + ' m</span></div><div class="geo-legend-note">按高程 Z 着色（蓝 → 红）</div>';
        return;
      }
      const rows = [];
      rows.push('<div class="geo-legend-bar" style="background:linear-gradient(90deg,' + ELEV_STOPS.map(function (c) { return 'rgb(' + c.join(',') + ')'; }).join(',') + ')"></div><div class="geo-legend-ends"><span>' + esc(fmtNum(zr[0], 2)) + ' m</span><span>' + esc(fmtNum(zr[1], 2)) + ' m</span></div>');
      const arr = [];
      model.classCounts.forEach(function (cnt, cls) { arr.push({ cls: cls, cnt: cnt }); });
      arr.sort(function (a, b) { return b.cnt - a.cnt; });
      rows.push('<div class="geo-class-list">' + arr.slice(0, 10).map(function (x) {
        return '<div class="geo-class-row"><span class="geo-dot" style="background:' + classColor(x.cls) + '"></span><span class="geo-class-name">' + esc(x.cls + ' · ' + className(x.cls)) + '</span><span class="geo-layer-n">' + fmtInt(x.cnt) + '</span></div>';
      }).join('') + (arr.length > 10 ? '<div class="geo-list-note">共 ' + arr.length + ' 种分类</div>' : '') + '</div>');
      rows.push('<div class="geo-legend-note">' + (state.colorMode === 'classification' ? '当前按分类着色' : '当前按高程着色') + '</div>');
      legendHost.innerHTML = rows.join('');
    }
    renderLegend();

    const stageView = mountGeoStage(stageEl, model, {
      draw: function (ctx, view, w, h) {
        if (hasPoints) {
          drawPointCloud(ctx, model, view, state, w, h);
        } else {
          // 面 → 线 → 点
          model.features.forEach(function (f, idx) {
            if (f.type !== 'polygon' || !layerVisible(f.layer)) return;
            drawFeatureGeometry(ctx, f, view, model.layers[f.layer].color, idx === state.selected);
          });
          model.features.forEach(function (f, idx) {
            if (f.type !== 'line' || !layerVisible(f.layer)) return;
            drawFeatureGeometry(ctx, f, view, model.layers[f.layer].color, idx === state.selected);
          });
          model.features.forEach(function (f, idx) {
            if (f.type !== 'point' || !layerVisible(f.layer)) return;
            drawFeatureGeometry(ctx, f, view, model.layers[f.layer].color, idx === state.selected);
          });
          drawFeatureLabels(ctx, model, view, state, w, h);
        }
      },
      hit: function (sx, sy, view) {
        return hasPoints ? pointHitTest(model, state, sx, sy, view) : featureHitTest(model, state, sx, sy, view);
      },
      pick: function (hit) {
        state.selected = hit;
        updateSelection();
        stageView.redraw();
      },
      cleanup: function (fn) { api.onCleanup(fn); }
    });

    body.querySelectorAll('[data-geo-zoom]').forEach(function (b) {
      b.addEventListener('click', function () {
        const act = b.getAttribute('data-geo-zoom');
        if (act === 'fit') stageView.fit();
        else stageView.zoomCenter(act === 'in' ? 1.25 : 0.8);
      });
    });
    if (layersHost) {
      layersHost.addEventListener('change', function (ev) {
        const cb = ev.target.closest ? ev.target.closest('[data-layer]') : null;
        if (!cb) return;
        const li = Number(cb.getAttribute('data-layer'));
        if (model.layers[li]) model.layers[li].visible = !!cb.checked;
        if (state.selected >= 0 && model.features[state.selected] && model.features[state.selected].layer === li && !cb.checked) {
          state.selected = -1; updateSelection();
        }
        stageView.redraw();
      });
      const allBtn = body.querySelector('[data-layer-all]');
      if (allBtn) allBtn.addEventListener('click', function () {
        model.layers.forEach(function (l) { l.visible = true; });
        layersHost.querySelectorAll('[data-layer]').forEach(function (cb) { cb.checked = true; });
        stageView.redraw();
      });
    }
    body.querySelectorAll('.geo-feat-item').forEach(function (b) {
      b.addEventListener('click', function () {
        const idx = Number(b.getAttribute('data-feat'));
        if (!Number.isFinite(idx)) return;
        state.selected = idx;
        updateSelection();
        stageView.redraw();
      });
    });
    const pcBtn = body.querySelector('[data-pc-color]');
    if (pcBtn) pcBtn.addEventListener('click', function () {
      state.colorMode = state.colorMode === 'classification' ? 'elevation' : 'classification';
      pcBtn.textContent = state.colorMode === 'classification' ? '按高程着色' : '按分类着色';
      pcBtn.classList.toggle('on', state.colorMode === 'classification');
      renderLegend();
      stageView.redraw();
    });
    updateSelection();
  }

  /* ======================================================================
   * 总入口
   * ==================================================================== */
  G.render = async function (entry, body, token, opts, api) {
    const ext = extLower(entry.name || entry.path);
    try {
      if (entry.kind === 'cad') { await renderCad(entry, body, token, opts, api); return; }
      if (entry.kind === 'geodata') {
        if (ext === 'prj' || ext === 'qpj' || ext === 'wkt' || ext === 'cpg') { await renderCrsCard(entry, body, token, opts, api); return; }
        if (ext === 'shx') { await parseShxCard(entry, body, token, opts, api); return; }
        if (ext === 'dbf') { await renderDbfCard(entry, body, token, opts, api); return; }
        let model;
        if (ext === 'shp') model = await parseShapefileModel(entry, token, api);
        else if (ext === 'kmz') model = await parseKmzModel(entry, token, api);
        else {
          const res = await api.omni.readText(entry.path, { maxBytes: 60 * 1024 * 1024 });
          api.check(token);
          if (res.truncated) throw new Error('文件超过 60 MB，暂不支持完整预览');
          const text = res.text || '';
          if (ext === 'kml') model = parseKmlModel(text, 'KML 地图');
          else if (ext === 'gpx') model = parseGpxModel(text);
          else if (ext === 'geojson') model = parseGeoJsonModel(text);
          else if (ext === 'gml') model = parseGmlModel(text);
          else throw new Error('暂不支持 .' + ext + ' 地理数据');
        }
        if (!model.features.length) {
          opts.setExtra(' · ' + model.formatLabel);
          geoFailCard(entry, body, token, opts, api, model.formatLabel, '文件里没有可绘制的地理要素（可能为空数据，或只包含栅格/元数据）。');
          return;
        }
        model.bounds = computeBounds(model);
        renderDataView(model, entry, body, token, opts, api);
        return;
      }
      if (entry.kind === 'pointcloud' || entry.kind === 'survey') {
        let model;
        try {
          model = await parsePointCloudEntry(entry, token, api);
        } catch (e) {
          if (entry.kind === 'survey') {
            opts.setExtra(' · 测绘观测数据');
            body.innerHTML = api.cardHtml(entry, {
              grad: 'linear-gradient(140deg,#9a3412,#fb923c)', mark: 'SUR',
              sub: '测绘观测数据（.' + ext + '）',
              msg: '无法把这份 .' + ext + ' 文件解析为 CASS 坐标点（常见格式：<b>点号,编码,东坐标,北坐标,高程</b>）。<br>' + esc(shortText((e && e.message) || e, 160)),
              buttons: '<button class="fb-btn" data-act="as-text">作为文本打开</button>' + api.BTN_OPEN_EXT + api.BTN_LOCATE
            });
            api.bindCardActions(body, entry, opts, {
              'as-text': function () { api.renderAsText(entry, body, token, opts); }
            });
            return;
          }
          throw e;
        }
        if (model.lazHint) {
          opts.setExtra(' · ' + model.formatLabel + ' · LAZ 压缩');
          body.innerHTML = api.cardHtml(entry, {
            grad: 'linear-gradient(140deg,#4c1d95,#a78bfa)', mark: 'LAZ',
            sub: 'LAZ 压缩点云',
            msg: model.meta.length && model.meta[0][1] === 'LAZ 压缩点云'
              ? 'LAZ 是 LAS 的无损压缩格式（laszip）。当前星阅支持未压缩的 <b>.las</b> 点云，还没有内置 LAZ 解压器。<br>可以用 CloudCompare、QGIS 或 laszip 把 .laz 转为 .las 后再预览。'
              : '这个文件头显示它是经过 LAZ 压缩的点云（点格式标记含压缩位）。当前星阅支持未压缩的 <b>.las</b> 点云；请先转为 .las 再打开。',
            buttons: api.BTN_OPEN_EXT + api.BTN_LOCATE
          });
          api.bindCardActions(body, entry, opts);
          return;
        }
        if (model.meta && model.meta.some(function (r) { return r[0] === '点数' && r[1] === '—'; })) { /* noop */ }
        renderDataView(model, entry, body, token, opts, api);
        return;
      }
      throw new Error('未知的地理/CAD 格式');
    } catch (e) {
      if (e && e.cancelled) return;
      if (!api.alive(token)) return;
      geoFailCard(entry, body, token, opts, api, api.kindLabel(entry) + ' 解析失败',
        '这个文件在解析时出了问题：<b>' + esc(shortText((e && e.message) || e, 220)) + '</b><br>可能是文件损坏、内容与扩展名不符，或属于暂未支持的子格式。');
    }
  };

  window.GeoPreview = G;
})();
