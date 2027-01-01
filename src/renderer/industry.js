/* 星阅 AstroRead — 行业格式公共框架与医学/科学灰度切片查看器 */
(function () {
  'use strict';
  const I = window.AstroIndustry = window.AstroIndustry || { renderers: {} };
  if (!I.renderers) I.renderers = {};

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function extOf(name) {
    const s = String(name || '').toLowerCase();
    if (/\.nii\.gz$/.test(s)) return 'nii.gz';
    const i = s.lastIndexOf('.');
    return i > 0 ? s.slice(i + 1) : '';
  }
  function baseName(p) { return String(p || '').replace(/\\/g, '/').split('/').pop(); }
  function dirOf(p) { return String(p || '').replace(/[\\/][^\\/]*$/, ''); }
  function joinPath(dir, name) {
    const sep = String(dir || '').indexOf('\\') >= 0 && String(dir || '').indexOf('/') < 0 ? '\\' : '/';
    return String(dir || '').replace(/[\\/]$/, '') + sep + String(name || '').replace(/^[\\/]+/, '');
  }
  function truncate(s, n) {
    s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  }
  function fmtInt(n) { return Number.isFinite(Number(n)) ? Number(n).toLocaleString('en-US') : '—'; }
  function fmtNum(n, digits) {
    if (!Number.isFinite(Number(n))) return '—';
    const v = Number(n);
    return v.toLocaleString('en-US', { maximumFractionDigits: digits == null ? 2 : digits });
  }
  function fmtBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    const u = ['KB', 'MB', 'GB', 'TB']; let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + ' ' + u[i];
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtDateTime(ms) {
    if (!ms) return '—';
    const d = new Date(ms);
    if (isNaN(d.getTime())) return String(ms);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }
  function fmtDuration(sec) {
    if (!Number.isFinite(sec)) return '—';
    sec = Math.max(0, Math.round(sec));
    if (sec < 60) return sec + ' 秒';
    const m = Math.floor(sec / 60), s = sec % 60;
    if (m < 60) return m + ' 分 ' + s + ' 秒';
    const h = Math.floor(m / 60);
    return h + ' 小时 ' + (m % 60) + ' 分';
  }

  I.helpers = {
    esc: esc, extOf: extOf, baseName: baseName, dirOf: dirOf, joinPath: joinPath, truncate: truncate,
    fmtInt: fmtInt, fmtNum: fmtNum, fmtBytes: fmtBytes, fmtDateTime: fmtDateTime, fmtDuration: fmtDuration
  };

  I.hero = function (cfg) {
    const chips = (cfg.chips || []).filter(Boolean).map(function (c) {
      return typeof c === 'string' ? '<span class="ind-chip">' + esc(c) + '</span>' :
        '<span class="ind-chip' + (c.tone ? ' ' + c.tone : '') + '">' + esc(c.text) + '</span>';
    }).join('');
    return '<div class="ind-hero pv-anim">' +
      '<div class="ind-hero-mark" style="background:' + (cfg.grad || 'linear-gradient(140deg,#1e3a8a,#60a5fa)') + '">' + esc(cfg.mark || 'IND') + '</div>' +
      '<div class="ind-hero-main"><div class="ind-hero-eyebrow">' + esc(cfg.eyebrow || '行业格式') + '</div>' +
      '<h2>' + esc(cfg.title || '') + '</h2>' +
      (cfg.sub ? '<p>' + esc(cfg.sub) + '</p>' : '') +
      (chips ? '<div class="ind-chips">' + chips + '</div>' : '') +
      '</div></div>';
  };

  I.stats = function (items) {
    if (!items || !items.length) return '';
    return '<div class="ind-stats">' + items.map(function (it) {
      return '<div class="ind-stat' + (it.cls ? ' ' + it.cls : '') + '"><div class="ind-stat-l">' + esc(it.label) + '</div>' +
        '<div class="ind-stat-v">' + esc(it.value) + '</div>' +
        (it.hint ? '<div class="ind-stat-h">' + esc(it.hint) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  };

  I.panel = function (title, contentHtml, opts) {
    opts = opts || {};
    return '<section class="ind-panel' + (opts.cls ? ' ' + opts.cls : '') + '">' +
      (title ? '<div class="ind-panel-h"><b>' + esc(title) + '</b>' + (opts.extra || '') + '</div>' : '') +
      '<div class="ind-panel-b">' + contentHtml + '</div></section>';
  };

  I.table = function (headers, rows, opts) {
    opts = opts || {};
    const th = headers.map(function (h) { return '<th' + (h.cls ? ' class="' + h.cls + '"' : '') + '>' + esc(typeof h === 'string' ? h : h.label) + '</th>'; }).join('');
    const body = rows.map(function (r) {
      if (r && r._group) return '<tr class="ind-group-row"><td colspan="' + headers.length + '">' + esc(r._group) + '</td></tr>';
      return '<tr' + (r && r._cls ? ' class="' + r._cls + '"' : '') + (r && r._attrs ? ' ' + r._attrs : '') + '>' +
        (r && r._cells ? r._cells : r).map(function (c) {
          if (c && typeof c === 'object') return '<td' + (c.cls ? ' class="' + c.cls + '"' : '') + '>' + (c.html != null ? c.html : esc(c.text)) + '</td>';
          return '<td>' + esc(c) + '</td>';
        }).join('') + '</tr>';
    }).join('');
    return '<div class="ind-table-wrap' + (opts.cls ? ' ' + opts.cls : '') + '"><table class="ind-table"><thead><tr>' + th + '</tr></thead><tbody>' + body + '</tbody></table>' +
      (opts.foot ? '<div class="ind-table-foot">' + esc(opts.foot) + '</div>' : '') + '</div>';
  };

  I.notice = function (text, tone) {
    return '<div class="ind-note' + (tone ? ' tone-' + tone : '') + '"><svg class="ic"><use href="#i-info"/></svg><span>' + (text || '') + '</span></div>';
  };

  I.barList = function (items) {
    return '<div class="ind-bars">' + items.map(function (it) {
      const pct = Math.max(0, Math.min(100, Number(it.pct) || 0));
      return '<div class="ind-bar-row"><span class="ind-bar-l">' + esc(it.label) + '</span>' +
        '<span class="ind-bar-track"><i style="width:' + pct.toFixed(1) + '%;background:' + (it.color || 'var(--accent)') + '"></i></span>' +
        '<span class="ind-bar-v">' + esc(it.value != null ? it.value : pct.toFixed(1) + '%') + '</span></div>';
    }).join('') + '</div>';
  };

  I.readText = async function (entry, api, token, maxBytes) {
    const res = await api.omni.readText(entry.path, { maxBytes: maxBytes || 32 * 1024 * 1024 });
    api.check(token);
    return { text: String(res.text || '').replace(/^\uFEFF/, ''), encoding: res.encoding || 'UTF-8', size: res.size, truncated: !!res.truncated };
  };
  I.readBytes = async function (entry, api, token, maxBytes) {
    const res = await api.omni.readBuffer(entry.path, { maxBytes: maxBytes || 320 * 1024 * 1024 });
    api.check(token);
    return { bytes: api.u8(res.data), size: res.size, truncated: !!res.truncated };
  };

  I.metaGrid = function (rows) {
    return '<dl class="ind-kv">' + rows.filter(Boolean).map(function (r) {
      return '<dt>' + esc(r[0]) + '</dt><dd>' + (r[2] ? r[1] : esc(r[1] == null || r[1] === '' ? '—' : r[1])) + '</dd>';
    }).join('') + '</dl>';
  };

  I.boundary = function (entry, body, token, opts, api, cfg) {
    const meta = (window.Kinds.META[entry.kind] || {});
    const grad = meta.grad ? 'linear-gradient(140deg,' + meta.grad[0] + ',' + meta.grad[1] + ')' : '';
    const rows = [
      ['文件名', entry.name],
      ['类型', api.kindLabel(entry) + (entry.ext ? ' (.' + entry.ext + ')' : '')],
      ['大小', fmtBytes(entry.size) + ' · ' + fmtInt(entry.size) + ' 字节'],
      ['路径', entry.path]
    ].concat(cfg.metaExtra || []);
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({ mark: meta.mark || 'IND', grad: grad, eyebrow: '行业格式', title: cfg.title || entry.name, sub: cfg.sub || '', chips: cfg.chips || [] }) +
      I.notice(cfg.message || '当前文件包含暂不支持完整解析的内容。', cfg.tone || 'warn') +
      (cfg.detailsHtml || '') +
      I.panel('文件信息', I.metaGrid(rows)) +
      '</div></div>';
  };

  /* ------------------------------ 通用灰度 / 科学切片查看器 ------------------------------ */
  const ASTRO_STOPS = [
    [0.00, 6, 4, 22], [0.20, 34, 20, 86], [0.42, 116, 38, 116],
    [0.64, 208, 84, 72], [0.84, 250, 176, 82], [1.00, 255, 249, 226]
  ];
  function astroColor(t) {
    for (let i = 1; i < ASTRO_STOPS.length; i++) {
      if (t <= ASTRO_STOPS[i][0]) {
        const a = ASTRO_STOPS[i - 1], b = ASTRO_STOPS[i];
        const k = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
        return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
      }
    }
    return [255, 249, 226];
  }
  I.astroColor = astroColor;

  I.scalarViewerHtml = function (cfg) {
    const n = (cfg.slices || []).length;
    const presets = (cfg.presets || []).map(function (p, i) {
      return '<button class="ind-btn ind-preset" data-preset="' + i + '">' + esc(p.label) + '</button>';
    }).join('');
    return '<div class="ind-split">' +
      '<div class="ind-viewer">' +
        '<div class="ind-stage ind-stage-gray">' +
          '<canvas class="ind-gray-canvas" aria-label="' + esc(cfg.title || '影像预览') + '"></canvas>' +
          '<div class="ind-hud tl"><span class="ind-hud-chip">' + esc(cfg.stageLabel || '') + '</span></div>' +
          '<div class="ind-hud tr"><span class="ind-hud-chip ind-counter">' + (n > 1 ? ('1 / ' + n) : '') + '</span></div>' +
          '<div class="ind-hud bl"><span class="ind-hud-chip ind-hover">—</span></div>' +
        '</div>' +
        '<div class="ind-viewer-bar">' +
          (n > 1 ? '<div class="ind-ctrl ind-ctrl-grow"><label>切片</label><input type="range" class="ind-slice" min="0" max="' + (n - 1) + '" step="1" value="0"><span class="ind-slice-val">1 / ' + n + '</span></div>' : '') +
          '<div class="ind-ctrl"><label>' + esc(cfg.wwLabel || '窗宽') + '</label><input type="range" class="ind-ww"><span class="ind-ww-val"></span></div>' +
          '<div class="ind-ctrl"><label>' + esc(cfg.wcLabel || '窗位') + '</label><input type="range" class="ind-wc"><span class="ind-wc-val"></span></div>' +
          '<div class="ind-ctrl-btns">' + presets +
            (cfg.colormapToggle ? '<button class="ind-btn ind-cmap">' + esc(cfg.colormapToggle === 'gray' ? '星云色调' : '灰度') + '</button>' : '') +
            '<button class="ind-btn ind-auto">自动</button><button class="ind-btn ind-reset">复位</button></div>' +
        '</div>' +
      '</div>' +
      '<aside class="ind-side">' + (cfg.sideHtml || '') + '</aside>' +
    '</div>';
  };

  I.mountScalarViewer = function (root, cfg, api, token) {
    const canvas = root.querySelector('.ind-gray-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const slices = cfg.slices || [];
    const rgbaSlices = cfg.rgbaSlices || null;
    const w = cfg.width, h = cfg.height;
    const n = slices.length || (rgbaSlices ? rgbaSlices.length : 0);
    if (!w || !h || !n) return;
    canvas.width = w; canvas.height = h;
    // 按舞台可用空间等比适配显示尺寸：小矩阵（如 64×64 的 NIfTI、256×256 的 FITS）放大查看，
    // 大矩阵（512×512 的 DICOM）缩小到舞台内，避免 1:1 绘制时小影像缩成一小块。
    (function fitCanvas() {
      const stage = canvas.closest('.ind-stage');
      if (!stage) return;
      const sw = stage.clientWidth * 0.94, sh = stage.clientHeight * 0.94;
      if (!(sw > 0 && sh > 0)) return;
      const fit = Math.min(sw / w, sh / h);
      canvas.style.maxWidth = 'none'; canvas.style.maxHeight = 'none';
      canvas.style.width = Math.max(1, Math.round(w * fit)) + 'px';
      canvas.style.height = Math.max(1, Math.round(h * fit)) + 'px';
    })();
    let alphaMin = Infinity, alphaMax = -Infinity;
    for (let s = 0; s < Math.min(slices.length, 32); s++) {
      const arr = slices[s];
      const step = Math.max(1, Math.floor(arr.length / 60000));
      for (let i = 0; i < arr.length; i += step) {
        const v = arr[i];
        if (Number.isFinite(v)) { if (v < alphaMin) alphaMin = v; if (v > alphaMax) alphaMax = v; }
      }
    }
    if (!Number.isFinite(alphaMin)) { alphaMin = 0; alphaMax = 1; }
    if (alphaMax <= alphaMin) alphaMax = alphaMin + 1;
    const range = alphaMax - alphaMin;
    const state = {
      slice: 0,
      wc: Number.isFinite(cfg.initialWC) ? cfg.initialWC : (alphaMin + alphaMax) / 2,
      ww: Number.isFinite(cfg.initialWW) ? cfg.initialWW : range,
      cmap: cfg.colormap || 'gray',
      scale: 1, tx: 0, ty: 0
    };
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function applyWindow() {
      const low = state.wc - state.ww / 2, high = state.wc + state.ww / 2;
      const inv = state.ww < 0;
      const span = Math.max(1e-6, Math.abs(high - low));
      return { low: inv ? high : low, span: span, invert: !!cfg.invert };
    }
    const imgData = ctx.createImageData(w, h);
    function draw() {
      const win = applyWindow();
      const data = imgData.data;
      if (rgbaSlices && rgbaSlices[state.slice] && !slices.length) {
        data.set(rgbaSlices[state.slice]);
      } else {
        const arr = slices[state.slice] || [];
        const useAstro = state.cmap === 'astro';
        for (let i = 0, p = 0; i < w * h; i++, p += 4) {
          let t = (arr[i] - win.low) / win.span;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          if (cfg.gamma) t = Math.pow(t, cfg.gamma);
          if (win.invert) t = 1 - t;
          if (useAstro) {
            const c = astroColor(t);
            data[p] = c[0]; data[p + 1] = c[1]; data[p + 2] = c[2];
          } else {
            const g = Math.round(t * 255);
            data[p] = g; data[p + 1] = g; data[p + 2] = g;
          }
          data[p + 3] = 255;
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }
    function updateLabels() {
      const wwI = root.querySelector('.ind-ww'), wcI = root.querySelector('.ind-wc');
      const wwV = root.querySelector('.ind-ww-val'), wcV = root.querySelector('.ind-wc-val');
      if (wwV) wwV.textContent = cfg.unit ? fmtNum(state.ww, 1) + ' ' + cfg.unit : fmtNum(state.ww, 1);
      if (wcV) wcV.textContent = cfg.unit ? fmtNum(state.wc, 1) + ' ' + cfg.unit : fmtNum(state.wc, 1);
      if (wwI) wwI.value = String(state.ww);
      if (wcI) wcI.value = String(state.wc);
      const sl = root.querySelector('.ind-slice');
      const sv = root.querySelector('.ind-slice-val');
      const counter = root.querySelector('.ind-counter');
      if (sl) sl.value = String(state.slice);
      if (sv) sv.textContent = (state.slice + 1) + ' / ' + n;
      if (counter) counter.textContent = (state.slice + 1) + ' / ' + n;
      if (cfg.onSliceChange) cfg.onSliceChange(state.slice);
    }
    function setAutoWindow() {
      const arr = slices[state.slice];
      if (!arr) return;
      let mn = Infinity, mx = -Infinity;
      const step = Math.max(1, Math.floor(arr.length / 50000));
      for (let i = 0; i < arr.length; i += step) {
        const v = arr[i]; if (Number.isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; }
      }
      if (!Number.isFinite(mn)) return;
      state.wc = (mn + mx) / 2; state.ww = Math.max(1e-3, mx - mn);
      updateLabels(); draw();
    }
    function resetView() {
      state.scale = 1; state.tx = 0; state.ty = 0;
      canvas.style.transform = 'translate(0px,0px) scale(1)';
    }
    const wwMax = Math.max(1, range * 1.6);
    const wcMin = alphaMin - range * 0.4, wcMax = alphaMax + range * 0.4;
    const wwEl = root.querySelector('.ind-ww'), wcEl = root.querySelector('.ind-wc');
    if (wwEl) {
      wwEl.min = String(Math.max(1e-4, range * 0.02)); wwEl.max = String(wwMax); wwEl.step = 'any';
      wwEl.addEventListener('input', function () {
        state.ww = Math.max(1e-4, parseFloat(wwEl.value) || range); state.slice = state.slice; draw(); updateLabels();
      });
    }
    if (wcEl) {
      wcEl.min = String(wcMin); wcEl.max = String(wcMax); wcEl.step = 'any';
      wcEl.addEventListener('input', function () { state.wc = parseFloat(wcEl.value) || 0; draw(); updateLabels(); });
    }
    const sliceEl = root.querySelector('.ind-slice');
    if (sliceEl) sliceEl.addEventListener('input', function () {
      state.slice = clamp(parseInt(sliceEl.value, 10) || 0, 0, n - 1);
      draw(); updateLabels();
    });
    const autoBtn = root.querySelector('.ind-auto');
    if (autoBtn) autoBtn.addEventListener('click', setAutoWindow);
    const resetBtn = root.querySelector('.ind-reset');
    if (resetBtn) resetBtn.addEventListener('click', resetView);
    const cmapBtn = root.querySelector('.ind-cmap');
    if (cmapBtn) cmapBtn.addEventListener('click', function () {
      state.cmap = state.cmap === 'astro' ? 'gray' : 'astro';
      cmapBtn.textContent = state.cmap === 'astro' ? '灰度' : '星云色调';
      draw();
    });
    const presetBtns = root.querySelectorAll('.ind-preset');
    presetBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        const p = (cfg.presets || [])[parseInt(btn.getAttribute('data-preset'), 10)];
        if (!p) return;
        state.wc = p.wc; state.ww = p.ww; updateLabels(); draw();
        presetBtns.forEach(function (b) { b.classList.toggle('active', b === btn); });
      });
    });
    const hoverEl = root.querySelector('.ind-hover');
    canvas.addEventListener('mousemove', function (e) {
      if (!hoverEl) return;
      const r = canvas.getBoundingClientRect();
      const x = Math.floor((e.clientX - r.left) / r.width * w);
      const y = Math.floor((e.clientY - r.top) / r.height * h);
      if (x < 0 || y < 0 || x >= w || y >= h) { hoverEl.textContent = '—'; return; }
      const arr = slices[state.slice];
      const v = rgbaSlices && !arr ? null : arr[y * w + x];
      hoverEl.textContent = 'x ' + x + ' · y ' + y + (v != null ? (' · ' + fmtNum(v, 1) + (cfg.unit ? ' ' + cfg.unit : '')) : '');
    });
    canvas.addEventListener('mouseleave', function () { if (hoverEl) hoverEl.textContent = '—'; });
    let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) return;
      dragging = true; sx = e.clientX; sy = e.clientY; stx = state.tx; sty = state.ty;
      try { canvas.setPointerCapture(e.pointerId); } catch (er) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      state.tx = stx + (e.clientX - sx); state.ty = sty + (e.clientY - sy);
      canvas.style.transform = 'translate(' + state.tx + 'px,' + state.ty + 'px) scale(' + state.scale + ')';
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      canvas.addEventListener(ev, function () { dragging = false; });
    });
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      const f = Math.exp(-e.deltaY * 0.0012);
      state.scale = clamp(state.scale * f, 0.4, 8);
      canvas.style.transform = 'translate(' + state.tx + 'px,' + state.ty + 'px) scale(' + state.scale + ')';
    }, { passive: false });
    canvas.addEventListener('dblclick', resetView);

    updateLabels();
    draw();
  };

  I.render = async function (entry, body, token, opts, api) {
    const fn = I.renderers[entry.kind];
    if (!fn) throw new Error('未知的行业格式类型：' + entry.kind);
    await fn(entry, body, token, opts, api);
  };
  I.register = function (kind, fn) { I.renderers[kind] = fn; };
})();
