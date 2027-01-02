/* 星阅 AstroRead — 预览引擎（所有格式的渲染器） */
(function () {
  'use strict';
  const K = window.Kinds;
  const omni = window.omni;
  const P = {};
  window.Preview = P;

  /* ------------------------- 基础工具 ------------------------- */
  const current = { seq: 0, blobUrls: [], cleanups: [], baseDir: '' };

  function alive(token) { return token === current.seq; }
  function check(token) { if (!alive(token)) { const e = new Error('cancelled'); e.cancelled = true; throw e; } }
  function addBlob(url) { current.blobUrls.push(url); return url; }
  function onCleanup(fn) { current.cleanups.push(fn); }
  function runCleanups() {
    for (const fn of current.cleanups) { try { fn(); } catch (e) {} }
    for (const u of current.blobUrls) { try { URL.revokeObjectURL(u); } catch (e) {} }
    current.cleanups = []; current.blobUrls = [];
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function escAttr(s) { return esc(s).replace(/\n/g, ' '); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function fmtSize(n) {
    if (!Number.isFinite(n)) return '—';
    if (n < 1024) return n + ' B';
    const u = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + ' ' + u[i];
  }
  function fmtDate(ms) {
    if (!ms) return '—';
    const d = new Date(ms);
    const p = function (x) { return String(x).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function fmtDur(s) {
    if (!isFinite(s)) return '0:00';
    s = Math.round(s);
    const m = Math.floor(s / 60), sec = s % 60;
    if (m >= 60) { const h = Math.floor(m / 60); return h + ':' + String(m % 60).padStart(2, '0') + ':' + String(sec).padStart(2, '0'); }
    return m + ':' + String(sec).padStart(2, '0');
  }
  function u8(data) { return data instanceof Uint8Array ? data : new Uint8Array(data); }
  function toAB(data) {
    const u = u8(data);
    return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
  }
  function dirOf(p) { return String(p || '').replace(/[\\/][^\\/]*$/, ''); }
  function kindLabel(entry) { const m = K.META[entry.kind]; return (m && m.label) || '文件'; }
  function tileGrad(entry) { const m = K.META[entry.kind] || K.META.binary; return 'linear-gradient(140deg,' + m.grad[0] + ',' + m.grad[1] + ')'; }
  function tileMark(entry) {
    const m = K.META[entry.kind] || K.META.binary;
    if (entry.kind === 'binary' && entry.ext) return entry.ext.slice(0, 4).toUpperCase();
    return m.mark;
  }
  function setVeilText(body, text) {
    const span = body.querySelector('.veil span');
    if (span) span.textContent = text;
  }
  function copyText(text) {
    try {
      navigator.clipboard.writeText(text).then(function () { toast('已复制到剪贴板'); }, function () { legacyCopy(text); });
    } catch (e) { legacyCopy(text); }
  }
  function legacyCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
      toast('已复制到剪贴板');
    } catch (e) { toast('复制失败'); }
  }
  let toastTimer = null;
  function toast(msg) {
    const t = document.getElementById('toast');
    if (!t) return;
    t.textContent = msg; t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2400);
  }

  /* ------------------------- 入口 ------------------------- */
  P.render = async function (entry, body, opts) {
    const token = opts.seq;
    // 压缩包内文件：顶部返回条 + 独立宿主，内部复用全部格式渲染器
    if (opts.archiveContext) {
      body.className = 'pv-body';
      body.innerHTML =
        '<div class="arc-open-nav">' +
          '<button class="mini-btn" data-arc-back><svg class="ic"><use href="#i-back"/></svg>返回压缩包</button>' +
          '<span class="arc-open-path" title="' + escAttr(entry._displayPath || entry.path) + '">' + esc(opts.archiveContext.name) + ' / ' + esc(entry._archiveEntry || entry.name) + '</span>' +
          '<span class="arc-open-ro">压缩包内只读预览</span>' +
        '</div>' +
        '<div class="arc-open-host"><div class="arc-open-inner"></div></div>';
      const back = body.querySelector('[data-arc-back]');
      if (back) back.addEventListener('click', function () { if (opts.goBackArchive) opts.goBackArchive(); });
      const host = body.querySelector('.arc-open-inner');
      const innerOpts = Object.assign({}, opts, { archiveContext: null, goBackArchive: null });
      await P.render(entry, host, innerOpts);
      return;
    }
    current.seq = token;
    runCleanups();
    const toastEl = document.getElementById('toast');
    if (toastEl) toastEl.classList.add('hidden');
    dirtyState.dirty = false; dirtyState.saver = null;
    current.baseDir = dirOf(entry.path);
    body.className = 'pv-body';
    body.innerHTML = '';
    if (entry.isDir) { renderFolder(entry, body, token, opts); return; }
    body.innerHTML = '<div class="veil"><div class="spinner"></div><span>正在解析…</span></div>';
    try {
      // 大体积解析库按文件类别按需加载（PDF / Office / HEIC / PSD 等），加载完再派发渲染
      if (window.OmniLibs && window.OmniLibs.ensureForPreview) {
        await window.OmniLibs.ensureForPreview(entry.kind, entry.ext);
        check(token);
      }
      switch (entry.kind) {
        case 'markdown': await renderText(entry, body, token, opts, true); break;
        case 'text': case 'code': await renderText(entry, body, token, opts, false); break;
        case 'docx':
          if (window.AstroEdit && window.AstroEdit.renderDocx) await window.AstroEdit.renderDocx(entry, body, token, opts, editApi);
          else await renderDocx(entry, body, token, opts);
          break;
        case 'doc':
          if (await hasZipMagic(entry)) {
            if (window.AstroEdit && window.AstroEdit.renderDocx) await window.AstroEdit.renderDocx(entry, body, token, opts, editApi);
            else await renderDocLegacy(entry, body, token, opts);
          } else if (window.AstroEdit && window.AstroEdit.renderLegacyDoc) {
            await window.AstroEdit.renderLegacyDoc(entry, body, token, opts, editApi);
          } else {
            await renderDocLegacy(entry, body, token, opts);
          }
          break;
        case 'rtf':
          if (window.AstroEdit && window.AstroEdit.renderRtf) await window.AstroEdit.renderRtf(entry, body, token, opts, editApi);
          else await renderRtf(entry, body, token, opts);
          break;
        case 'odt':
          if (window.AstroEdit && window.AstroEdit.renderOdt) await window.AstroEdit.renderOdt(entry, body, token, opts, editApi);
          else await renderOdt(entry, body, token, opts);
          break;
        case 'ofd': await renderOfd(entry, body, token, opts); break;
        case 'pptx': await renderPptx(entry, body, token, opts); break;
        case 'ppt':
          if (await hasZipMagic(entry)) await renderPptx(entry, body, token, opts);
          else if (window.AstroEdit && window.AstroEdit.renderLegacyPpt) await window.AstroEdit.renderLegacyPpt(entry, body, token, opts, editApi);
          else await renderPptLegacy(entry, body, token, opts);
          break;
        case 'odp':
          if (window.AstroEdit && window.AstroEdit.renderOdp) await window.AstroEdit.renderOdp(entry, body, token, opts, editApi);
          else await renderOdp(entry, body, token, opts);
          break;
        case 'xlsx': case 'xls': case 'ods': case 'csv':
          if (window.AstroEdit && window.AstroEdit.renderSheet) await window.AstroEdit.renderSheet(entry, body, token, opts, editApi);
          else await renderSheet(entry, body, token, opts);
          break;
        case 'pdf': await renderPdf(entry, body, token, opts); break;
        case 'epub': await renderEpub(entry, body, token, opts); break;
        case 'fb2': await renderFb2(entry, body, token, opts); await attachSourceEdit(entry, body, token, opts); break;
        case 'image':
          if (String(entry.ext || '').toLowerCase() === 'svg' && window.AstroEdit && window.AstroEdit.renderSvg) await window.AstroEdit.renderSvg(entry, body, token, opts, editApi);
          else await renderImage(entry, body, token, opts);
          break;
        case 'heic': await renderHeic(entry, body, token, opts); break;
        case 'livp': await renderLivp(entry, body, token, opts); break;
        case 'tiff': await renderTiff(entry, body, token, opts); break;
        case 'psd': await renderPsd(entry, body, token, opts); break;
        case 'raw': await renderRaw(entry, body, token, opts); break;
        case 'icns': await renderIcns(entry, body, token, opts); break;
        case 'tga': await renderTga(entry, body, token, opts); break;
        case 'netpbm': await renderNetpbm(entry, body, token, opts); break;
        case 'video': await renderVideo(entry, body, token, opts); break;
        case 'audio': await renderAudio(entry, body, token, opts); break;
        case 'font': await renderFont(entry, body, token, opts); break;
        case 'archive': case 'apk': await renderArchive(entry, body, token, opts); break;
        case 'exe': await renderExe(entry, body, token, opts); break;
        case 'iwork': await renderProprietary(entry, body, token, opts, 'iwork'); break;
        case 'ebook': await renderProprietary(entry, body, token, opts, 'ebook'); break;
        case 'disk': await renderProprietary(entry, body, token, opts, 'disk'); break;
        case 'mobi': case 'comic': case 'qoi': case 'hdr': case 'model': case 'design':
          if (window.AstroFormats && window.AstroFormats.render) {
            await window.AstroFormats.render(entry, body, token, opts, formatsApi);
          } else if (entry.kind === 'design' || entry.kind === 'mobi') {
            await renderProprietary(entry, body, token, opts, entry.kind === 'design' ? 'design' : 'ebook');
          } else {
            await renderBinary(entry, body, token, opts);
          }
          await attachSourceEdit(entry, body, token, opts);
          break;
        case 'cad': case 'geodata': case 'pointcloud': case 'survey':
          await window.GeoPreview.render(entry, body, token, opts, geoApi);
          await attachSourceEdit(entry, body, token, opts);
          break;
        case 'finance': case 'hl7': case 'dicom': case 'nifti': case 'fits': case 'molecule':
        case 'gcode': case 'pcb': case 'step': case 'pcap': case 'edi':
          if (window.AstroIndustry && window.AstroIndustry.render) {
            await window.AstroIndustry.render(entry, body, token, opts, formatsApi);
          } else {
            await renderBinary(entry, body, token, opts);
          }
          await attachSourceEdit(entry, body, token, opts);
          break;
        default: await renderBinary(entry, body, token, opts); break;
      }
    } catch (err) {
      if (err && err.cancelled) return;
      console.error('[Preview] 渲染失败:', entry.name, err);
      if (alive(token)) renderErrorCard(entry, body, token, opts, err);
    }
  };

  /* ------------------------- 通用卡片 ------------------------- */
  function metaRows(entry, extra) {
    const rows = [];
    rows.push(['类型', kindLabel(entry) + (entry.ext ? ' (.' + entry.ext + ')' : '') + (entry.sniffed ? ' · 通过内容识别' : '')]);
    if (!entry.isDir) rows.push(['大小', fmtSize(entry.size) + ' · ' + Number(entry.size).toLocaleString('en-US') + ' 字节']);
    rows.push(['修改时间', fmtDate(entry.mtimeMs)]);
    if (entry.mime && entry.mime !== 'inode/directory') rows.push(['MIME', entry.mime]);
    rows.push(['路径', entry.path]);
    if (extra) for (const r of extra) rows.push(r);
    return rows.map(function (r) { return '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>'; }).join('');
  }

  function cardHtml(entry, o) {
    const mark = o.mark || tileMark(entry);
    return '<div class="fb-shell"><div class="fb-card pv-anim">' +
      '<div class="fb-head"><div class="fb-tile" style="background:' + (o.grad || tileGrad(entry)) + '"><span>' + (o.icon ? o.icon : esc(mark)) + '</span></div>' +
      '<div><div class="fb-title">' + esc(entry.name) + '</div><div class="fb-kind">' + esc(o.sub || kindLabel(entry)) + '</div></div></div>' +
      (o.msg ? '<div class="fb-msg">' + o.msg + '</div>' : '') +
      (o.buttons ? '<div class="fb-actions">' + o.buttons + '</div>' : '') +
      (o.extra || '') +
      (o.meta === false ? '' : '<div><div class="fb-sec-h">文件信息</div><dl class="meta-grid">' + metaRows(entry, o.metaExtra) + '</dl></div>') +
      '</div></div>';
  }

  const BTN_OPEN_EXT = '<button class="fb-btn primary" data-act="open-ext"><svg class="ic"><use href="#i-external"/></svg>用系统默认程序打开</button>';
  const BTN_LOCATE = '<button class="fb-btn" data-act="locate"><svg class="ic"><use href="#i-folder-open"/></svg>在文件夹中显示</button>';

  function bindCardActions(el, entry, opts, handlers) {
    el.querySelectorAll('[data-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const act = btn.getAttribute('data-act');
        if (act === 'open-ext') omni.openPath(entry.path);
        else if (act === 'locate') omni.showInFolder(entry.path);
        else if (handlers && handlers[act]) handlers[act](btn);
      });
    });
  }

  function renderErrorCard(entry, body, token, opts, err) {
    const msg = (err && err.message) ? String(err.message) : String(err);
    body.innerHTML = cardHtml(entry, {
      grad: 'linear-gradient(140deg,#7f1d1d,#b91c1c)', mark: '!', sub: '解析失败',
      msg: '这个文件在解析时出了问题：<b>' + esc(msg) + '</b><br>可能是文件损坏、受密码保护，或属于暂不支持的子格式。你可以用系统默认程序打开它。',
      buttons: BTN_OPEN_EXT + BTN_LOCATE
    });
    bindCardActions(body, entry, opts);
  }

  /* CAD / 地理测绘格式渲染器的共享接口（geo.js） */
  const geoApi = {
    omni: omni,
    cardHtml: cardHtml,
    bindCardActions: bindCardActions,
    BTN_OPEN_EXT: BTN_OPEN_EXT,
    BTN_LOCATE: BTN_LOCATE,
    alive: alive,
    check: check,
    toast: toast,
    onCleanup: onCleanup,
    kindLabel: kindLabel,
    renderAsText: async function (entry, body, token, opts) {
      body.innerHTML = '<div class="veil"><div class="spinner"></div><span>正在按文本解码…</span></div>';
      try { await renderText(entry, body, token, opts, false); }
      catch (e) { if (alive(token)) renderErrorCard(entry, body, token, opts, e); }
    }
  };

  /* 扩展格式预览器（formats.js：漫画 / Kindle / 设计稿 / QOI / HDR / 3D 模型） */
  const formatsApi = {
    omni: omni,
    esc: esc,
    escAttr: escAttr,
    fmtSize: fmtSize,
    u8: u8,
    toAB: toAB,
    alive: alive,
    check: check,
    toast: toast,
    addBlob: addBlob,
    onCleanup: onCleanup,
    cardHtml: cardHtml,
    bindCardActions: bindCardActions,
    BTN_OPEN_EXT: BTN_OPEN_EXT,
    BTN_LOCATE: BTN_LOCATE,
    kindLabel: kindLabel,
    openImageStage: function (host, opts2, cfg) { return openImageStage(host, opts2, cfg); }
  };

  /* ------------------------- 文件夹 ------------------------- */
  function renderFolder(entry, body, token, opts) {
    opts.setExtra(' · 文件夹');
    body.innerHTML = cardHtml(entry, {
      icon: '<svg class="ic" style="width:28px;height:28px;color:#fff"><use href="#i-folder"/></svg>',
      sub: '文件夹', meta: true,
      metaExtra: [['包含', '正在统计…']],
      msg: '这是一个文件夹。双击左侧列表中的文件夹，或点击下方按钮进入浏览。',
      buttons: '<button class="fb-btn primary" data-act="enter"><svg class="ic"><use href="#i-folder-open"/></svg>打开文件夹</button>' + BTN_LOCATE
    });
    bindCardActions(body, entry, opts, { enter: function () { opts.navigate(entry.path); } });
    omni.listDir(entry.path).then(function (res) {
      if (!alive(token)) return;
      const dirs = res.entries.filter(function (e) { return e.isDir; }).length;
      const files = res.entries.length - dirs;
      const dd = body.querySelectorAll('.meta-grid dd');
      if (dd.length) dd[dd.length - 1].textContent = res.entries.length + ' 项（' + dirs + ' 个文件夹，' + files + ' 个文件）';
    }).catch(function () {});
  }

  /* ------------------------- 文本 / 代码 / Markdown / HTML（可交互编辑） ------------------------- */
  const dirtyState = { dirty: false, saver: null };
  P.isDirty = function () { return !!dirtyState.dirty; };
  P.discardCurrent = function () { dirtyState.dirty = false; dirtyState.saver = null; };
  P.saveCurrent = async function () {
    if (!dirtyState.dirty) return true;
    if (!dirtyState.saver) return true;
    try { return await dirtyState.saver(); }
    catch (e) { toast('保存失败：' + ((e && e.message) || e)); return false; }
  };
  function setDirtyState(v, saver) { dirtyState.dirty = !!v; if (arguments.length > 1) dirtyState.saver = saver; }

  function baseName(p) { return String(p || '').split(/[\\/]/).pop() || p || ''; }
  function detectEol(s) { return /\r\n/.test(s) ? '\r\n' : (/\r/.test(s) ? '\r' : '\n'); }
  function toLf(s) { return String(s == null ? '' : s).replace(/\r\n?/g, '\n'); }
  function fromLf(s, eol) { return eol === '\n' ? s : String(s).replace(/\n/g, eol); }
  function isHtmlExt(ext) { return ['html', 'htm', 'xhtml'].indexOf(String(ext || '').toLowerCase()) >= 0; }
  function editBlockReason(entry, res, maxBytes) {
    if (entry._virtual) return '压缩包内只读预览';
    if (res && res.truncated) return '文件已截断，只读';
    if (res && res.size > (maxBytes || 8 * 1024 * 1024)) return '文件较大，只读';
    return '';
  }
  function countText(s) { const t = String(s || ''); return { lines: t.length ? t.split('\n').length : 0, chars: t.length }; }
  function dirtyChip(on) {
    const el = document.querySelector('#pvBody [data-dirty]');
    if (el) el.classList.toggle('hidden', !on);
  }
  function highlightCodeToHtml(code, lang, kind) {
    if (code.length > 500000) return esc(code);
    if (lang && window.hljs && hljs.getLanguage(lang)) {
      try { return hljs.highlight(code, { language: lang, ignoreIllegals: true }).value; } catch (e) { return esc(code); }
    }
    if (kind === 'code' && window.hljs) {
      try { return hljs.highlightAuto(code).value; } catch (e) { return esc(code); }
    }
    return esc(code);
  }

  async function renderText(entry, body, token, opts, isMd) {
    const res = await omni.readText(entry.path);
    check(token);
    if (isMd) { await renderMarkdown(entry, body, token, opts, res.text, res); return; }
    if (isHtmlExt(entry.ext)) { await renderHtmlDoc(entry, body, token, opts, res); return; }
    renderPlainTextWorkspace(entry, body, token, opts, res);
  }

  function renderPlainTextWorkspace(entry, body, token, opts, res) {
    const rawText = String(res.text == null ? '' : res.text);
    const eol = detectEol(rawText);
    // 内部统一用 LF 保存，避免每次输入都整段复制并跑正则归一化；保存时再按原文件换行写回
    let text = toLf(rawText);
    let saved = text;
    const blocked = editBlockReason(entry, res, 8 * 1024 * 1024);
    const editable = !blocked;
    let mode = (entry.kind === 'text' && editable) ? 'edit' : 'read';
    let fs = 13.5;
    const lang = K.languageFor(entry.ext);
    let ta = null;
    let countsTimer = 0;
    let countCache = null;
    onCleanup(function () { if (countsTimer) { clearTimeout(countsTimer); countsTimer = 0; } });

    body.innerHTML = '<div class="pv-strip edit-strip ed-strip" data-txt-bar></div><div class="tx-edit-host"></div>';
    const bar = body.querySelector('[data-txt-bar]');
    const host = body.querySelector('.tx-edit-host');

    function getReadCode() {
      let code = text, l = lang;
      if ((entry.ext === 'json' || entry.ext === 'jsonc') && text.length < 1500000) {
        try { code = JSON.stringify(JSON.parse(text), null, 2); l = 'json'; } catch (e) {}
      }
      return { code: code, lang: l };
    }
    function counts() {
      if (countCache && countCache.text === text) return countCache;
      const c = countText(text);
      countCache = { text: text, lines: c.lines, chars: c.chars };
      return countCache;
    }
    function setCounts() {
      const c = counts();
      const lEl = bar.querySelector('[data-txt-lines]'); if (lEl) lEl.textContent = c.lines.toLocaleString();
      const cEl = bar.querySelector('[data-txt-chars]'); if (cEl) cEl.textContent = c.chars.toLocaleString();
    }
    function refreshDirty() {
      const d = text !== saved;
      dirtyChip(d);
      const sb = bar.querySelector('[data-save]'); if (sb) sb.disabled = !d;
      setDirtyState(d, save);
    }
    function paintBar() {
      const c = counts();
      const rc = getReadCode();
      bar.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + (entry.kind === 'code' ? '#0ea5e9' : '#64748b') + '"></i><b>' + (entry.kind === 'code' ? (rc.lang ? esc(rc.lang) + ' 代码' : '源代码') : '纯文本') + '</b></span>' +
        '<span class="chip">编码 <b>' + esc(res.encoding) + '</b></span>' +
        '<span class="chip"><b data-txt-lines>' + c.lines.toLocaleString() + '</b> 行</span>' +
        '<span class="chip"><b data-txt-chars>' + c.chars.toLocaleString() + '</b> 字符</span>' +
        (res.truncated ? '<span class="chip warn">已截断，仅显示前 24MB</span>' : '') +
        '<span class="strip-spacer"></span>' +
        (mode === 'read' ?
          '<button class="mini-btn" data-txt="dec" title="减小字号">A−</button>' +
          '<button class="mini-btn" data-txt="inc" title="增大字号">A＋</button>' +
          '<button class="mini-btn" data-txt="copy"><svg class="ic"><use href="#i-copy"/></svg>复制全文</button>' : '') +
        (editable ? '<span class="edit-seg"><button class="mini-btn' + (mode === 'read' ? ' on' : '') + '" data-txt-mode="read">阅读视图</button><button class="mini-btn' + (mode === 'edit' ? ' on' : '') + '" data-txt-mode="edit">编辑</button></span>' : '<span class="chip warn">' + esc(blocked) + '</span>') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        (editable ? '<button class="mini-btn save-btn" data-save disabled>保存</button>' : '');
      bar.querySelectorAll('[data-txt]').forEach(function (b) {
        b.addEventListener('click', function () {
          const t = b.getAttribute('data-txt');
          const inner = host.querySelector('.text-inner');
          if (t === 'inc' && inner) { fs = clamp(fs + 1, 9, 28); inner.style.fontSize = fs + 'px'; }
          else if (t === 'dec' && inner) { fs = clamp(fs - 1, 9, 28); inner.style.fontSize = fs + 'px'; }
          else if (t === 'copy') copyText(fromLf(getReadCode().code, eol));
        });
      });
      bar.querySelectorAll('[data-txt-mode]').forEach(function (b) {
        b.addEventListener('click', function () { switchMode(b.getAttribute('data-txt-mode')); });
      });
      const sb = bar.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
    }
    function paintHost() {
      if (countsTimer) { clearTimeout(countsTimer); countsTimer = 0; }
      if (mode === 'edit') {
        host.innerHTML = '<div class="edit-shell pv-scroll"><div class="ed-code-wrap"><pre class="ed-gutter" data-txt-gutter aria-hidden="true"></pre><textarea class="edit-ta ed-code-ta" spellcheck="false" wrap="off"></textarea></div></div>';
        ta = host.querySelector('.edit-ta');
        const gutter = host.querySelector('[data-txt-gutter]');
        function updateGutter() {
          if (!ta || !gutter || !ta.isConnected) return;
          const val = ta.value;
          let n = 1;
          for (let i = 0; i < val.length; i++) if (val.charCodeAt(i) === 10) n++;
          const maxNo = Math.min(n, 150000);
          const arr = new Array(maxNo);
          for (let gi = 1; gi <= maxNo; gi++) arr[gi - 1] = gi;
          gutter.textContent = arr.join('\n') + (n > maxNo ? '\n…' : '');
          gutter.scrollTop = ta.scrollTop;
        }
        ta.value = text;
        updateGutter();
        ta.addEventListener('input', function () {
          text = ta.value;
          refreshDirty();
          // 超大文本输入时，行号与字数统计延后合并更新，避免每敲一个字符都扫全文
          if (text.length > 200000) {
            if (!countsTimer) {
              countsTimer = setTimeout(function () {
                countsTimer = 0;
                if (!ta || !ta.isConnected) return;
                setCounts();
                updateGutter();
              }, 120);
            }
          } else {
            setCounts();
            updateGutter();
          }
        });
        ta.addEventListener('scroll', function () { gutter.scrollTop = ta.scrollTop; });
      } else {
        ta = null;
        const rc = getReadCode();
        const c = counts();
        const html = highlightCodeToHtml(rc.code, rc.lang, entry.kind);
        let nums = '';
        if (c.lines > 0 && c.lines <= 150000) {
          const arr = new Array(c.lines);
          for (let i = 0; i < c.lines; i++) arr[i] = i + 1;
          nums = arr.join('\n');
        }
        host.innerHTML = '<div class="text-shell pv-scroll"><div class="text-inner" style="font-size:' + fs + 'px"><div class="gutter">' + nums + '</div><pre><code class="hljs">' + html + '</code></pre></div></div>';
      }
    }
    function paint() { paintBar(); paintHost(); refreshDirty(); }
    function switchMode(next) {
      if (!editable) return;
      if (mode === 'edit' && ta) text = ta.value;
      mode = next; paint();
      if (mode === 'edit' && ta) { ta.focus(); }
    }
    async function save() {
      if (!editable) return true;
      if (mode === 'edit' && ta) text = ta.value;
      const out = fromLf(text, eol);
      const r = await omni.writeText(entry.path, out, { encoding: res.encoding });
      saved = text;
      if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      refreshDirty();
      if (opts.refreshMeta) opts.refreshMeta();
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok) toast('已保存'); }
      catch (e) { toast('保存失败：' + ((e && e.message) || e)); }
    }
    paint();
  }

  /* ------------------------- 通用源码编辑（文本型行业格式） ------------------------- */
  const SOURCE_EDIT_EXTS = {
    cad: ['dxf', 'p21', 'sfz'],
    geodata: ['prj', 'qpj', 'wkt', 'cpg', 'kml', 'gpx', 'geojson', 'gml'],
    pointcloud: ['pts', 'xyz'],
    survey: ['dat'],
    finance: ['ofx', 'qfx', 'qif', 'mt940', 'mt942'],
    hl7: ['hl7'],
    molecule: ['pdb', 'ent', 'mol', 'sdf', 'sd'],
    gcode: ['gcode', 'nc', 'ngc', 'gco', 'tap'],
    pcb: ['gbr', 'ger', 'gbx', 'gtl', 'gbl', 'gts', 'gbs', 'gto', 'gbo', 'gtp', 'gbp', 'gko', 'gm1', 'drl', 'xln', 'excellon'],
    step: ['ifc', 'step', 'stp'],
    edi: ['edi', 'x12', 'edifact'],
    model: ['obj', 'gltf', 'stl', 'ply'],
    design: ['eps', 'ai'],
    fb2: ['fb2']
  };
  function isSourceEditable(entry) {
    if (!entry) return false;
    const list = SOURCE_EDIT_EXTS[entry.kind] || [];
    return list.indexOf(String(entry.ext || '').toLowerCase()) >= 0;
  }
  function looksBinaryText(raw) {
    if (!raw) return false;
    if (raw.indexOf('\u0000') >= 0) return true;
    if (/^%PDF-/i.test(raw.slice(0, 8))) return true;
    let bad = 0;
    const sample = raw.length > 20000 ? raw.slice(0, 20000) : raw;
    for (let i = 0; i < sample.length; i++) {
      const code = sample.charCodeAt(i);
      if (code === 0xFFFD || (code < 9 && code !== 0) || (code > 13 && code < 32)) bad++;
    }
    return bad > Math.max(6, sample.length * 0.01);
  }
  async function hasZipMagic(entry) {
    try {
      const r = await omni.readBuffer(entry.path, { maxBytes: 4 });
      const u = u8(r.data);
      return u.length >= 4 && u[0] === 0x50 && u[1] === 0x4B && (u[2] === 0x03 || u[2] === 0x05 || u[2] === 0x07);
    } catch (e) { return false; }
  }
  async function attachSourceEdit(entry, body, token, opts) {
    if (!isSourceEditable(entry) || entry._virtual) return;
    if (body.querySelector('.src-edit-strip')) return;
    const previewHost = document.createElement('div');
    previewHost.className = 'src-preview-host';
    while (body.firstChild) previewHost.appendChild(body.firstChild);
    const meta = K.META[entry.kind] || K.META.binary;
    const color = (meta.grad && meta.grad[0]) || '#64748b';
    const strip = document.createElement('div');
    strip.className = 'pv-strip edit-strip src-edit-strip';
    strip.innerHTML =
      '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + color + '"></i><b>' + esc(kindLabel(entry)) + '</b></span>' +
      '<span class="chip">.' + esc(String(entry.ext || '').toLowerCase()) + '</span>' +
      '<span class="chip">结构化预览 · 可编辑源码</span>' +
      '<span class="strip-spacer"></span>' +
      '<button class="mini-btn" data-src-edit title="打开纯文本源码编辑器，修改后写回原文件">✎ 编辑源码</button>';
    body.appendChild(strip);
    body.appendChild(previewHost);
    let editing = false;
    const btn = strip.querySelector('[data-src-edit]');
    btn.addEventListener('click', openEditor);

    async function openEditor() {
      if (editing) return;
      if (Number(entry.size || 0) > 16 * 1024 * 1024) { toast('文件超过 16MB，暂不支持源码编辑'); return; }
      let res;
      try { res = await omni.readText(entry.path, { maxBytes: 16 * 1024 * 1024 + 1 }); }
      catch (e) { toast('读取源码失败：' + ((e && e.message) || e)); return; }
      if (!alive(token)) return;
      const raw = String(res.text || '');
      if (res.truncated || looksBinaryText(raw)) {
        toast(res.truncated ? '文件超过 16MB，暂不支持源码编辑' : '该文件包含二进制内容，无法按源码直接编辑');
        return;
      }
      editing = true;
      const eol = detectEol(raw);
      let text = toLf(raw);
      let saved = text;
      const encoding = res.encoding || 'UTF-8';
      let editorDirty = false;

      const editBar = document.createElement('div');
      editBar.className = 'pv-strip edit-strip ed-strip src-edit-strip';
      const editHost = document.createElement('div');
      editHost.className = 'src-edit-host';
      editHost.innerHTML = '<div class="edit-shell pv-scroll"><div class="ed-code-wrap"><pre class="ed-gutter" data-src-gutter aria-hidden="true"></pre><textarea class="edit-ta ed-code-ta" spellcheck="false" wrap="off"></textarea></div></div>';
      previewHost.classList.add('hidden');
      strip.classList.add('hidden');
      body.appendChild(editBar);
      body.appendChild(editHost);
      const ta = editHost.querySelector('.edit-ta');
      const gutter = editHost.querySelector('[data-src-gutter]');
      ta.value = text;
      try { ta.setSelectionRange(0, 0); ta.scrollTop = 0; } catch (e) {}

      function updateGutter() {
        const n = ta.value.split('\n').length;
        let g = '';
        for (let i = 1; i <= n; i++) g += i + '\n';
        gutter.textContent = g;
        gutter.scrollTop = ta.scrollTop;
      }
      function updateCounts() {
        const l = editBar.querySelector('[data-src-lines]');
        const c = editBar.querySelector('[data-src-chars]');
        if (l) l.textContent = Number(ta.value.split('\n').length).toLocaleString();
        if (c) c.textContent = Number(ta.value.length).toLocaleString();
      }
      function refreshEditDirty() {
        editorDirty = ta.value !== saved;
        dirtyChip(editorDirty);
        const sb = editBar.querySelector('[data-save]'); if (sb) sb.disabled = !editorDirty;
        setDirtyState(editorDirty, saveEdit);
      }
      function paintEditBar() {
        editBar.innerHTML =
          '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + color + '"></i><b>' + esc(kindLabel(entry)) + ' · 源码编辑</b></span>' +
          '<span class="chip">编码 <b>' + esc(encoding) + '</b></span>' +
          '<span class="chip"><b data-src-lines>' + Number(text.split('\n').length).toLocaleString() + '</b> 行</span>' +
          '<span class="chip"><b data-src-chars>' + Number(text.length).toLocaleString() + '</b> 字符</span>' +
          '<span class="strip-spacer"></span>' +
          '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
          '<button class="mini-btn" data-src-back title="返回结构化预览">返回预览</button>' +
          '<button class="mini-btn save-btn" data-save disabled>保存</button>';
        editBar.querySelector('[data-src-back]').addEventListener('click', closeEditor);
        editBar.querySelector('[data-save]').addEventListener('click', doSaveEdit);
        updateCounts();
        refreshEditDirty();
      }
      let closingEditor = false;
      async function closeEditor() {
        if (closingEditor) return;
        closingEditor = true;
        try {
          if (editorDirty) {
            let proceed = false;
            if (typeof opts.askDirty === 'function') proceed = await opts.askDirty();
            else proceed = window.confirm('有未保存的修改，确定放弃修改并返回预览吗？');
            if (!proceed) return;
          }
          editing = false;
          document.removeEventListener('keydown', onSrcEditorKey, true);
          if (editBar.parentNode) editBar.parentNode.removeChild(editBar);
          if (editHost.parentNode) editHost.parentNode.removeChild(editHost);
          previewHost.classList.remove('hidden');
          strip.classList.remove('hidden');
          dirtyChip(false);
          setDirtyState(false, null);
        } finally { closingEditor = false; }
      }
      function onSrcEditorKey(e) {
        if (e.key !== 'Escape' || e.defaultPrevented || !editing) return;
        if (document.querySelector('.confirm-modal:not(.hidden), .pop-menu:not(.hidden), #ctxMenu:not(.hidden)')) return;
        const lb = document.getElementById('lightbox'); if (lb && !lb.classList.contains('hidden')) return;
        e.preventDefault(); e.stopPropagation();
        closeEditor();
      }
      document.addEventListener('keydown', onSrcEditorKey, true);
      onCleanup(function () { document.removeEventListener('keydown', onSrcEditorKey, true); });
      async function saveEdit() {
        const r = await omni.writeText(entry.path, fromLf(ta.value, eol), { encoding: encoding });
        text = ta.value; saved = text; editorDirty = false;
        if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
        refreshEditDirty();
        if (opts.refreshMeta) opts.refreshMeta();
        toast('已保存，正在刷新预览…');
        setTimeout(function () { if (alive(token)) P.render(entry, body, opts); }, 60);
        return true;
      }
      async function doSaveEdit() {
        try { await saveEdit(); }
        catch (e) { toast('保存失败：' + ((e && e.message) || e)); }
      }
      ta.addEventListener('input', function () { updateCounts(); refreshEditDirty(); updateGutter(); });
      ta.addEventListener('scroll', function () { gutter.scrollTop = ta.scrollTop; });
      ta.addEventListener('keydown', function (e) {
        if (e.key === 'Tab') {
          e.preventDefault();
          const st = ta.selectionStart, en = ta.selectionEnd;
          ta.setRangeText('  ', st, en, 'end');
          ta.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
      paintEditBar();
      updateGutter();
      try { ta.focus(); } catch (e) {}
    }
  }

  function splitFrontmatter(src) {
    const m = String(src).match(/^---\n[\s\S]*?\n---[ \t]*(?:\n|$)/);
    if (m && /^[\w-]+:/m.test(m[0])) return { fm: m[0], body: src.slice(m[0].length) };
    return { fm: '', body: String(src) };
  }
  function joinFrontmatter(fm, body) { return fm + body; }
  function mdToHtmlDoc(mdText) {
    let html = '';
    try { html = window.marked.parse(mdText); } catch (e) { html = '<pre>' + esc(mdText) + '</pre>'; }
    return new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
  }
  async function resolveMdImages(doc, baseDir) {
    const imgs = Array.prototype.slice.call(doc.querySelectorAll('img'));
    await Promise.all(imgs.map(async function (img) {
      const original = img.getAttribute('src') || '';
      if (!original) return;
      if (/^(https?:|data:|blob:|file:)/i.test(original)) { img.setAttribute('loading', 'lazy'); return; }
      img.setAttribute('data-md-src', original);
      img.setAttribute('loading', 'lazy');
      try {
        const r = await omni.resolveUrl(baseDir, original);
        if (r.exists) img.setAttribute('src', r.url);
        else { img.removeAttribute('src'); img.classList.add('md-img-missing'); img.setAttribute('alt', img.getAttribute('alt') || ('图片未找到：' + original)); }
      } catch (e) {}
    }));
    doc.querySelectorAll('a').forEach(function (a) {
      const href = a.getAttribute('href') || '';
      if (href) a.setAttribute('data-md-href', href);
      if (/^https?:/i.test(href)) { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener'); }
      else if (href) a.setAttribute('href', href);
    });
  }
  function sanitizeMdHtml(doc) {
    return window.DOMPurify.sanitize(doc.body.innerHTML, {
      ADD_ATTR: ['target', 'loading', 'data-md-src', 'data-md-href', 'disabled'],
      ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|file|blob|data):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i
    });
  }
  function makeTurndown() {
    const td = new window.TurndownService({
      headingStyle: 'atx', hr: '---', bulletListMarker: '-', codeBlockStyle: 'fenced',
      emDelimiter: '*', strongDelimiter: '**', linkStyle: 'inlined'
    });
    try { if (window.turndownPluginGfm) td.use(window.turndownPluginGfm.gfm); } catch (e) {}
    td.addRule('astroImage', {
      filter: function (node) { return node.nodeName === 'IMG'; },
      replacement: function (content, node) {
        const src = node.getAttribute('data-md-src') || node.getAttribute('src') || '';
        if (!src) return '';
        const alt = (node.getAttribute('alt') || '').replace(/([\[\]])/g, '\\$1');
        const title = node.getAttribute('title');
        return '![' + alt + '](' + src + (title ? ' "' + String(title).replace(/"/g, '\\"') + '"' : '') + ')';
      }
    });
    td.addRule('astroLink', {
      filter: function (node) { return node.nodeName === 'A' && node.hasAttribute('data-md-href'); },
      replacement: function (content, node) {
        return '[' + content + '](' + node.getAttribute('data-md-href') + ')';
      }
    });
    return td;
  }

  async function renderMarkdown(entry, body, token, opts, text, res) {
    const eol = detectEol(text);
    let source = toLf(text);
    let savedSource = source;
    let wysTouched = false;
    let mode = 'wys';
    const blocked = editBlockReason(entry, res, 8 * 1024 * 1024);
    const editable = !blocked;

    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-md-bar></div>' +
      '<div class="md-edit-shell">' +
        '<div class="md-wys-wrap" data-md-wys-wrap><div class="rich md-body md-wys" data-md-wys contenteditable="' + (editable ? 'true' : 'false') + '" spellcheck="false" data-placeholder="开始写 Markdown…"></div></div>' +
        '<textarea class="edit-ta md-src hidden" data-md-srcbox spellcheck="false" wrap="off"' + (editable ? '' : ' readonly') + '></textarea>' +
      '</div>';
    const bar = body.querySelector('[data-md-bar]');
    const wysWrap = body.querySelector('[data-md-wys-wrap]');
    const wysEl = body.querySelector('[data-md-wys]');
    const srcEl = body.querySelector('[data-md-srcbox]');
    let savedRange = null;

    function splitSource() { return splitFrontmatter(source); }
    function currentMarkdown() {
      if (mode === 'source') return srcEl.value;
      if (!wysTouched) return source;
      const parts = splitSource();
      const td = makeTurndown();
      let out = td.turndown(wysEl);
      out = out.replace(/\u00a0/g, ' ');
      // preserve original trailing newline behaviour
      if (out && !/\n$/.test(out)) out += '\n';
      source = joinFrontmatter(parts.fm, out);
      wysTouched = false;
      return source;
    }
    function refreshDirty() {
      let d = false;
      if (mode === 'source') d = srcEl.value !== savedSource;
      else d = wysTouched || source !== savedSource;
      dirtyChip(d);
      const sb = bar.querySelector('[data-save]'); if (sb) sb.disabled = !d;
      setDirtyState(d, save);
    }
    function updateCountsDom() {
      const el = bar.querySelector('[data-md-chars]');
      if (el) {
        const n = mode === 'source' ? srcEl.value.length : (wysEl.textContent || '').length;
        el.textContent = n.toLocaleString();
      }
    }
    function saveSelection() {
      try {
        const sel = window.getSelection();
        if (!sel || !sel.rangeCount) return;
        const r = sel.getRangeAt(0);
        if (wysEl.contains(r.commonAncestorContainer)) savedRange = r.cloneRange();
      } catch (e) {}
    }
    function restoreSelection() {
      try {
        if (!savedRange) return;
        const sel = window.getSelection();
        sel.removeAllRanges(); sel.addRange(savedRange);
      } catch (e) {}
    }
    function insertHtmlAtCaret(html) {
      restoreSelection();
      wysEl.focus();
      let ok = false;
      try { ok = document.execCommand('insertHTML', false, html); } catch (e) {}
      if (!ok) { wysEl.insertAdjacentHTML('beforeend', html); }
      onWysInput();
    }
    async function runCmd(cmd) {
      if (!editable || mode !== 'wys') return;
      restoreSelection(); wysEl.focus();
      try {
        if (cmd === 'bold' || cmd === 'italic' || cmd === 'strikeThrough' || cmd === 'insertUnorderedList' || cmd === 'insertOrderedList' || cmd === 'insertHorizontalRule') {
          document.execCommand(cmd, false, null);
        } else if (cmd === 'h2' || cmd === 'h3' || cmd === 'p' || cmd === 'blockquote') {
          document.execCommand('formatBlock', false, cmd);
        } else if (cmd === 'link') {
          const url = window.prompt('链接地址', 'https://');
          if (!url) return;
          const sel = window.getSelection();
          if (sel && sel.rangeCount && !sel.getRangeAt(0).collapsed) {
            restoreSelection();
            document.execCommand('createLink', false, url);
          } else {
            insertHtmlAtCaret('<a data-md-href="' + escAttr(url) + '" href="' + escAttr(url) + '">' + esc(url) + '</a>');
          }
        } else if (cmd === 'image') {
          const url = window.prompt('图片地址（支持相对路径或网络 URL）', '');
          if (!url) return;
          insertHtmlAtCaret('<img data-md-src="' + escAttr(url) + '" src="' + escAttr(url) + '" alt="">');
        } else if (cmd === 'code') {
          document.execCommand('formatBlock', false, 'pre');
        }
      } catch (e) {}
      onWysInput();
    }
    function onWysInput() {
      wysTouched = true;
      updateCountsDom();
      refreshDirty();
    }
    function paintBar() {
      const parts = splitSource();
      const chars = mode === 'source' ? srcEl.value.length : (wysEl.textContent || '').length;
      const tools = editable && mode === 'wys' ?
        '<span class="md-tools">' +
          '<button class="tool-btn" data-md-cmd="bold" title="加粗 (Ctrl+B)"><b>B</b></button>' +
          '<button class="tool-btn" data-md-cmd="italic" title="斜体 (Ctrl+I)"><i>I</i></button>' +
          '<button class="tool-btn" data-md-cmd="h2" title="二级标题">H2</button>' +
          '<button class="tool-btn" data-md-cmd="blockquote" title="引用">❝</button>' +
          '<button class="tool-btn" data-md-cmd="insertUnorderedList" title="无序列表">•≡</button>' +
          '<button class="tool-btn" data-md-cmd="insertOrderedList" title="有序列表">1≡</button>' +
          '<button class="tool-btn" data-md-cmd="link" title="插入链接">链接</button>' +
          '<button class="tool-btn" data-md-cmd="image" title="插入图片">图片</button>' +
          '<button class="tool-btn" data-md-cmd="insertHorizontalRule" title="分割线">—</button>' +
        '</span>' : '';
      bar.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:#64748b"></i><b>Markdown</b></span>' +
        '<span class="chip">编码 <b>' + esc(res.encoding) + '</b></span>' +
        '<span class="chip"><b data-md-chars>' + chars.toLocaleString() + '</b> 字符</span>' +
        (parts.fm && editable ? '' : '') +
        '<span class="strip-spacer"></span>' + tools +
        '<span class="edit-seg"><button class="mini-btn' + (mode === 'read' ? ' on' : '') + '" data-md-mode="read">阅读</button><button class="mini-btn' + (mode === 'wys' ? ' on' : '') + '" data-md-mode="wys">所见即所得</button><button class="mini-btn' + (mode === 'source' ? ' on' : '') + '" data-md-mode="source">源码</button></span>' +
        (editable ? '' : '<span class="chip warn">' + esc(blocked) + '</span>') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        (editable ? '<button class="mini-btn save-btn" data-save disabled>保存</button>' : '');
      bar.querySelectorAll('[data-md-mode]').forEach(function (b) {
        b.addEventListener('click', function () { switchMode(b.getAttribute('data-md-mode')); });
      });
      bar.querySelectorAll('[data-md-cmd]').forEach(function (b) {
        b.addEventListener('mousedown', function (e) { e.preventDefault(); saveSelection(); });
        b.addEventListener('click', function (e) { e.preventDefault(); runCmd(b.getAttribute('data-md-cmd')); });
      });
      const sb = bar.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
      refreshDirty();
    }
    async function fillWys(mdText) {
      const parts = splitFrontmatter(mdText);
      const doc = mdToHtmlDoc(parts.body);
      await resolveMdImages(doc, current.baseDir);
      check(token);
      const clean = sanitizeMdHtml(doc);
      wysEl.innerHTML = clean;
      wysEl.querySelectorAll('pre code').forEach(function (b) { try { hljs.highlightElement(b); } catch (e) {} });
      wysWrap.scrollTop = 0;
    }
    function applyModeVisibility() {
      if (mode === 'source') { wysWrap.classList.add('hidden'); srcEl.classList.remove('hidden'); }
      else {
        srcEl.classList.add('hidden');
        wysWrap.classList.remove('hidden');
        wysWrap.classList.toggle('md-reading', mode === 'read');
        wysEl.setAttribute('contenteditable', (editable && mode === 'wys') ? 'true' : 'false');
      }
    }
    async function switchMode(next) {
      if (next === mode) return;
      if (next !== 'read' && next !== 'wys' && next !== 'source') return;
      if ((mode === 'wys' || mode === 'read') && next === 'source') {
        source = currentMarkdown();
        srcEl.value = source;
        mode = 'source'; applyModeVisibility(); paintBar(); updateCountsDom();
      } else if (mode === 'source' && (next === 'wys' || next === 'read')) {
        source = srcEl.value;
        wysTouched = false;
        await fillWys(source);
        check(token);
        mode = next; applyModeVisibility(); paintBar(); updateCountsDom();
      } else if ((mode === 'wys' || mode === 'read') && (next === 'wys' || next === 'read')) {
        mode = next; applyModeVisibility(); paintBar(); updateCountsDom();
      }
    }
    async function save() {
      if (!editable) return true;
      const md = currentMarkdown();
      const out = fromLf(md, eol);
      const r = await omni.writeText(entry.path, out, { encoding: res.encoding });
      savedSource = md; wysTouched = false;
      if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      refreshDirty(); updateCountsDom();
      if (opts.refreshMeta) opts.refreshMeta();
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok) toast('已保存'); }
      catch (e) { toast('保存失败：' + ((e && e.message) || e)); }
    }

    // 初始内容（先把 WYS 渲染出来）
    await fillWys(source);
    check(token);

    srcEl.addEventListener('input', function () { refreshDirty(); updateCountsDom(); });
    wysEl.addEventListener('input', onWysInput);
    wysEl.addEventListener('mouseup', saveSelection);
    wysEl.addEventListener('keyup', saveSelection);
    wysEl.addEventListener('paste', function (e) {
      if (!editable) { e.preventDefault(); return; }
      e.preventDefault();
      const txt = (e.clipboardData || window.clipboardData).getData('text/plain');
      restoreSelection();
      let ok = false;
      try { ok = document.execCommand('insertText', false, txt); } catch (e2) {}
      if (!ok) { wysEl.insertAdjacentText('beforeend', txt); }
      onWysInput();
    });
    wysEl.addEventListener('click', async function (ev) {
      const a = ev.target.closest('a');
      if (!a) return;
      ev.preventDefault();
      if (!(ev.ctrlKey || ev.metaKey)) { toast('按住 Ctrl 点击可打开链接'); return; }
      const href = a.getAttribute('data-md-href') || a.getAttribute('href') || '';
      if (!href) return;
      if (/^https?:/i.test(href)) { omni.openExternal(href); return; }
      if (href.charAt(0) === '#') {
        const el = wysEl.querySelector('[id="' + CSS.escape(href.slice(1)) + '"]');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      try {
        const r = await omni.resolveUrl(current.baseDir, href);
        if (!r.exists) { toast('找不到链接指向的文件：' + href); return; }
        const st = await omni.stat(r.path);
        if (st.isDir) opts.navigate(r.path); else opts.openPathInApp(r.path);
      } catch (e) { toast('无法打开本地链接'); }
    });
    wysEl.addEventListener('dblclick', function (ev) {
      const img = ev.target.closest('img');
      if (!img || !img.src) return;
      if (opts.openLightbox) opts.openLightbox({ name: img.getAttribute('alt') || entry.name, path: entry.path, kind: 'image', url: img.src, _virtual: true }, img.src);
    });
    srcEl.addEventListener('keydown', function (e) {
      if (e.key === 'Tab' && editable) {
        e.preventDefault();
        const st = srcEl.selectionStart, en = srcEl.selectionEnd;
        srcEl.setRangeText('  ', st, en, 'end');
        refreshDirty(); updateCountsDom();
      }
    });
    // 快捷键在 WYS 中保留浏览器原生的 Ctrl+B / Ctrl+I
    function onMdKey(e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (mode !== 'wys' && mode !== 'source') return;
      if (document.querySelector('.confirm-modal:not(.hidden), .pop-menu:not(.hidden), #ctxMenu:not(.hidden)')) return;
      const lb = document.getElementById('lightbox'); if (lb && !lb.classList.contains('hidden')) return;
      e.preventDefault(); e.stopPropagation();
      switchMode('read');
    }
    document.addEventListener('keydown', onMdKey, true);
    onCleanup(function () { document.removeEventListener('keydown', onMdKey, true); });
    paintBar();
    updateCountsDom();
  }

  /* ------------------------- HTML 互动预览 / 元素检查 / 源码编辑 ------------------------- */
  function buildHtmlSrcdoc(src, entry) {
    let base = '';
    try {
      if (entry.url && /^file:/i.test(entry.url)) base = '<base href="' + escAttr(entry.url.replace(/[^/]*$/, '')) + '">';
      else if (current.baseDir) base = '<base href="' + escAttr('file://' + current.baseDir.replace(/\\/g, '/')) + '/">';
    } catch (e) {}
    const inject = '<meta charset="utf-8">' + base;
    if (/<head[^>]*>/i.test(src)) return src.replace(/<head[^>]*>/i, function (m) { return m + inject; });
    if (/<html[^>]*>/i.test(src)) return src.replace(/<html[^>]*>/i, function (m) { return m + '<head>' + inject + '</head>'; });
    return '<!doctype html><html><head>' + inject + '</head><body>' + src + '</body></html>';
  }

  /* 该函数会被序列化后注入到沙箱 iframe 内运行，不能引用父页面闭包变量 */
  function astroInspectRuntime() {
    var HOST_SRC = 'astro-inspect-host';
    var FRAME_SRC = 'astro-inspect-frame';
    var hoverBox, selBox, tagLabel, selectedEl = null, lastHover = null;
    function post(msg) { try { parent.postMessage(msg, '*'); } catch (e) {} }
    function px(v) { var n = parseFloat(v); return isFinite(n) ? Math.round(n) : 0; }
    function cssEsc(s) {
      if (window.CSS && CSS.escape) { try { return CSS.escape(s); } catch (e) {} }
      return String(s).replace(/[^a-zA-Z0-9_-]/g, function (c) { return '\\' + c; });
    }
    function uniqueByQuery(sel, el) {
      try { var list = document.querySelectorAll(sel); return list.length === 1 && list[0] === el; } catch (e) { return false; }
    }
    function selectorFor(el) {
      if (!el || el.nodeType !== 1) return '';
      if (el === document.documentElement) return 'html';
      if (el.id && /^[A-Za-z_][\w-]*$/.test(el.id)) {
        var sid = '#' + el.id;
        if (uniqueByQuery(sid, el)) return sid;
      }
      var parts = [], cur = el, guard = 0;
      while (cur && cur.nodeType === 1 && guard++ < 80) {
        if (cur === document.documentElement) { parts.unshift('html'); break; }
        var part = cur.tagName.toLowerCase();
        if (cur.id && /^[A-Za-z_][\w-]*$/.test(cur.id) && uniqueByQuery('#' + cur.id, cur)) {
          parts.unshift('#' + cur.id); break;
        }
        var cls = [];
        for (var i = 0; i < cur.classList.length; i++) {
          var c = cur.classList[i];
          if (/^[A-Za-z_][\w-]*$/.test(c)) cls.push(c);
        }
        if (cls.length) part += '.' + cls.slice(0, 2).join('.');
        var parent = cur.parentElement;
        if (parent) {
          var sibs = parent.children, same = [];
          for (var j = 0; j < sibs.length; j++) if (sibs[j].tagName === cur.tagName) same.push(sibs[j]);
          if (same.length > 1) {
            var idx = 0;
            for (var k = 0; k < same.length; k++) if (same[k] === cur) { idx = k + 1; break; }
            part += ':nth-of-type(' + idx + ')';
          }
        }
        parts.unshift(part);
        cur = parent;
      }
      return parts.join(' > ');
    }
    function shortLabel(el) {
      if (!el || el.nodeType !== 1) return '';
      var s = el.tagName.toLowerCase();
      if (el.id) s += '#' + el.id;
      var cls = [];
      for (var i = 0; i < el.classList.length && cls.length < 1; i++) cls.push(el.classList[i]);
      if (cls.length) s += '.' + cls[0];
      return s;
    }
    function cleanRect(r) {
      return { x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) };
    }
    function place(box, r) {
      box.style.left = Math.max(-4, r.left) + 'px';
      box.style.top = Math.max(-4, r.top) + 'px';
      box.style.width = Math.max(1, r.width) + 'px';
      box.style.height = Math.max(1, r.height) + 'px';
    }
    function updateSelectedRect() {
      if (!selectedEl || !selBox) return;
      try {
        if (!selectedEl.isConnected) { selectedEl = null; selBox.style.display = 'none'; if (tagLabel) tagLabel.style.display = 'none'; return; }
        var r = selectedEl.getBoundingClientRect();
        selBox.style.display = 'block'; place(selBox, r);
      } catch (e) {}
    }
    function updateHoverRect(el) {
      if (!hoverBox || !el) return;
      var r = el.getBoundingClientRect();
      hoverBox.style.display = 'block'; place(hoverBox, r);
      if (tagLabel) {
        tagLabel.style.display = 'block';
        tagLabel.textContent = '<' + shortLabel(el) + '>';
        var ly = r.top - 24;
        if (ly < 4) ly = Math.min(window.innerHeight - 26, r.bottom + 4);
        tagLabel.style.top = Math.max(4, ly) + 'px';
        tagLabel.style.left = Math.max(4, Math.min(window.innerWidth - tagLabel.offsetWidth - 8, r.left)) + 'px';
      }
    }
    var COMPUTED_PROPS = [
      'display', 'position', 'width', 'height', 'color', 'backgroundColor', 'backgroundImage',
      'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'textAlign',
      'marginTop', 'marginRight', 'marginBottom', 'marginLeft',
      'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
      'borderTopColor', 'borderStyle', 'borderRadius', 'boxShadow',
      'opacity', 'zIndex', 'overflow', 'boxSizing', 'transform', 'transition',
      'flexDirection', 'justifyContent', 'alignItems', 'gap', 'gridTemplateColumns'
    ];
    function cleanValue(v) {
      var s = String(v == null ? '' : v);
      return s.length > 300 ? s.slice(0, 300) + '…' : s;
    }
    function collectInfo(el) {
      var cs = getComputedStyle(el);
      var r = el.getBoundingClientRect();
      var attrs = [];
      for (var i = 0; i < el.attributes.length; i++) {
        var a = el.attributes[i];
        var av = String(a.value || '');
        attrs.push({ name: a.name, value: av.length > 1200 ? av.slice(0, 1200) + '…' : av });
      }
      var computed = [];
      for (var p = 0; p < COMPUTED_PROPS.length; p++) {
        var prop = COMPUTED_PROPS[p];
        var val = cs[prop];
        if (val === undefined || val === '') continue;
        computed.push({ name: prop, value: cleanValue(val) });
      }
      var pseudoBefore = getComputedStyle(el, '::before').content || '';
      var pseudoAfter = getComputedStyle(el, '::after').content || '';
      if (pseudoBefore && pseudoBefore !== 'none' && pseudoBefore !== 'normal') computed.push({ name: '::before content', value: cleanValue(pseudoBefore) });
      if (pseudoAfter && pseudoAfter !== 'none' && pseudoAfter !== 'normal') computed.push({ name: '::after content', value: cleanValue(pseudoAfter) });
      var bt = px(cs.borderTopWidth), br = px(cs.borderRightWidth), bb = px(cs.borderBottomWidth), bl = px(cs.borderLeftWidth);
      var pt = px(cs.paddingTop), pr = px(cs.paddingRight), pb = px(cs.paddingBottom), pl = px(cs.paddingLeft);
      var mt = px(cs.marginTop), mr = px(cs.marginRight), mb = px(cs.marginBottom), ml = px(cs.marginLeft);
      var boxModel = {
        marginTop: mt, marginRight: mr, marginBottom: mb, marginLeft: ml,
        borderTop: bt, borderRight: br, borderBottom: bb, borderLeft: bl,
        paddingTop: pt, paddingRight: pr, paddingBottom: pb, paddingLeft: pl,
        width: Math.round(r.width), height: Math.round(r.height),
        contentWidth: Math.max(0, Math.round(r.width - pl - pr - bl - br)),
        contentHeight: Math.max(0, Math.round(r.height - pt - pb - bt - bb))
      };
      var path = [], cur = el, guard = 0;
      while (cur && cur.nodeType === 1 && guard++ < 60) {
        path.unshift({ tag: cur.tagName.toLowerCase(), label: shortLabel(cur), selector: selectorFor(cur) });
        cur = cur.parentElement;
      }
      var clone = el.cloneNode(true);
      try {
        var junk = clone.querySelectorAll('#__astro_insp_hover,#__astro_insp_sel,#__astro_insp_label,#__astro_insp_style,script[data-astro-inspect]');
        for (var q = 0; q < junk.length; q++) junk[q].parentNode.removeChild(junk[q]);
      } catch (e) {}
      var outer = clone.outerHTML || '';
      if (outer.length > 12000) outer = outer.slice(0, 12000) + '\n…（已截断）';
      var innerText = '';
      try { innerText = el.innerText || el.textContent || ''; } catch (e2) { innerText = el.textContent || ''; }
      innerText = innerText.replace(/\s+/g, ' ').trim();
      if (innerText.length > 500) innerText = innerText.slice(0, 500) + '…';
      var kids = [];
      for (var cidx = 0; cidx < el.children.length && cidx < 8; cidx++) kids.push(shortLabel(el.children[cidx]));
      return {
        tag: el.tagName.toLowerCase(), id: el.id || '', classes: Array.prototype.slice.call(el.classList || []),
        selector: selectorFor(el), attrs: attrs, computed: computed, boxModel: boxModel,
        box: cleanRect(r), scroll: {
          scrollWidth: el.scrollWidth, scrollHeight: el.scrollHeight,
          clientWidth: el.clientWidth, clientHeight: el.clientHeight,
          offsetWidth: el.offsetWidth, offsetHeight: el.offsetHeight
        },
        path: path, text: innerText, html: outer, children: kids, childCount: el.children.length,
        styleAttr: el.getAttribute('style') || ''
      };
    }
    function selectElement(el, shouldScroll) {
      if (!el || el.nodeType !== 1) return;
      selectedEl = el;
      updateSelectedRect();
      if (hoverBox) hoverBox.style.display = 'none';
      if (tagLabel) tagLabel.style.display = 'none';
      post({ source: FRAME_SRC, type: 'select', info: collectInfo(el) });
    }
    function start() {
      var style = document.createElement('style');
      style.id = '__astro_insp_style';
      style.textContent =
        '#__astro_insp_hover{position:fixed;z-index:2147483646;pointer-events:none;border:2px solid #3b82f6;background:rgba(59,130,246,.14);border-radius:2px;box-sizing:border-box}' +
        '#__astro_insp_sel{position:fixed;z-index:2147483647;pointer-events:none;border:2px solid #f97316;background:rgba(249,115,22,.13);box-shadow:0 0 0 1px rgba(255,255,255,.85),0 4px 16px rgba(15,23,42,.18);border-radius:2px;box-sizing:border-box;display:none}' +
        '#__astro_insp_label{position:fixed;z-index:2147483647;pointer-events:none;background:#0f172a;color:#fff;font:600 11px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace;padding:2px 7px;border-radius:5px;white-space:nowrap;max-width:80vw;overflow:hidden;text-overflow:ellipsis;box-shadow:0 4px 14px rgba(15,23,42,.3);display:none}';
      (document.head || document.documentElement).appendChild(style);
      hoverBox = document.createElement('div'); hoverBox.id = '__astro_insp_hover';
      selBox = document.createElement('div'); selBox.id = '__astro_insp_sel';
      tagLabel = document.createElement('div'); tagLabel.id = '__astro_insp_label';
      (document.body || document.documentElement).appendChild(hoverBox);
      (document.body || document.documentElement).appendChild(selBox);
      (document.body || document.documentElement).appendChild(tagLabel);
      var raf = 0, pendingEl = null;
      function onMove(ev) {
        var el = document.elementFromPoint(ev.clientX, ev.clientY);
        if (!el || el.id === '__astro_insp_hover' || el.id === '__astro_insp_sel' || el.id === '__astro_insp_label') return;
        pendingEl = el;
        if (raf) return;
        raf = requestAnimationFrame(function () { raf = 0; if (pendingEl && pendingEl !== selectedEl) updateHoverRect(pendingEl); });
      }
      document.addEventListener('mousemove', onMove, true);
      document.addEventListener('mouseleave', function () { if (hoverBox) hoverBox.style.display = 'none'; if (tagLabel) tagLabel.style.display = 'none'; }, true);
      function pickAt(ev) { return document.elementFromPoint(ev.clientX, ev.clientY); }
      document.addEventListener('mousedown', function (ev) { ev.preventDefault(); ev.stopPropagation(); }, true);
      document.addEventListener('mouseup', function (ev) { ev.preventDefault(); ev.stopPropagation(); }, true);
      document.addEventListener('click', function (ev) {
        var el = pickAt(ev);
        if (!el) return;
        ev.preventDefault(); ev.stopPropagation(); ev.stopImmediatePropagation();
        selectElement(el, false);
      }, true);
      document.addEventListener('dblclick', function (ev) { ev.preventDefault(); ev.stopPropagation(); }, true);
      document.addEventListener('submit', function (ev) { ev.preventDefault(); ev.stopPropagation(); }, true);
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') {
          ev.preventDefault(); selectedEl = null;
          if (selBox) selBox.style.display = 'none';
          post({ source: FRAME_SRC, type: 'cleared' });
        }
      }, true);
      window.addEventListener('scroll', updateSelectedRect, true);
      window.addEventListener('resize', updateSelectedRect, true);
      window.addEventListener('message', function (ev) {
        var d = ev.data || {};
        if (!d || d.source !== HOST_SRC) return;
        if (d.action === 'selectSelector') {
          var el = null;
          try { el = document.querySelector(d.selector); } catch (e) {}
          if (el) {
            try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e2) {}
            selectElement(el, false);
          } else post({ source: FRAME_SRC, type: 'notfound', selector: d.selector });
        } else if (d.action === 'clear') {
          selectedEl = null; if (selBox) selBox.style.display = 'none';
          if (hoverBox) hoverBox.style.display = 'none'; if (tagLabel) tagLabel.style.display = 'none';
        }
      });
      post({ source: FRAME_SRC, type: 'ready' });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  }

  function injectHtmlInspector(html) {
    var script = '<script data-astro-inspect="1">(' + astroInspectRuntime.toString() + ')();<\/script>';
    var lower = html.toLowerCase();
    var idx = lower.lastIndexOf('</body>');
    if (idx >= 0) return html.slice(0, idx) + script + html.slice(idx);
    return html + script;
  }

  function boxModelHtml(bm) {
    function v(n) { return String(Math.round(n || 0)); }
    function layer(cls, name, b) {
      var prefix = cls.split(' ')[1].replace('bm-', '');
      var keys = {
        margin: ['marginTop', 'marginRight', 'marginBottom', 'marginLeft'],
        border: ['borderTop', 'borderRight', 'borderBottom', 'borderLeft'],
        padding: ['paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft']
      }[prefix];
      return '<span class="bm-name">' + name + '</span>' +
        '<span class="bm-v t">' + v(b[keys[0]]) + '</span>' +
        '<span class="bm-v r">' + v(b[keys[1]]) + '</span>' +
        '<span class="bm-v b">' + v(b[keys[2]]) + '</span>' +
        '<span class="bm-v l">' + v(b[keys[3]]) + '</span>';
    }
    return '<div class="bm bm-margin">' + layer('bm bm-margin', 'margin', bm) +
      '<div class="bm bm-border">' + layer('bm bm-border', 'border', bm) +
        '<div class="bm bm-padding">' + layer('bm bm-padding', 'padding', bm) +
          '<div class="bm-content">' + v(bm.contentWidth) + ' × ' + v(bm.contentHeight) + ' px</div>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  async function renderHtmlDoc(entry, body, token, opts, res) {
    const eol = detectEol(res.text);
    let source = toLf(res.text);
    let savedSource = source;
    let mode = 'preview';
    const blocked = editBlockReason(entry, res, 8 * 1024 * 1024);
    const editable = !blocked;
    let dirty = false;
    let activeInfo = null;
    let inspectReady = false;
    let pendingSelector = '';
    let frameTimer = null;
    let frameUrl = null;

    body.innerHTML = '<div class="pv-strip edit-strip ed-strip" data-html-bar></div>' +
      '<div class="html-edit-shell" data-html-shell>' +
        '<div class="html-stage">' +
          '<iframe class="html-frame" sandbox="allow-scripts allow-forms allow-modals allow-pointer-lock" data-html-frame></iframe>' +
          '<textarea class="edit-ta html-src hidden" data-html-src spellcheck="false" wrap="off"' + (editable ? '' : ' readonly') + '></textarea>' +
        '</div>' +
        '<aside class="html-inspector" data-html-insp aria-label="HTML 元素检查">' +
          '<div class="insp-head"><div class="insp-title"><i class="insp-dot"></i>元素检查</div><div class="insp-hint" data-insp-hint>点击左侧页面中的任意元素，查看标签、属性、计算样式与盒模型</div></div>' +
          '<div class="insp-body" data-insp-body></div>' +
        '</aside>' +
      '</div>';
    const bar = body.querySelector('[data-html-bar]');
    const htmlShell = body.querySelector('[data-html-shell]');
    const frame = body.querySelector('[data-html-frame]');
    const srcEl = body.querySelector('[data-html-src]');
    const inspBody = body.querySelector('[data-insp-body]');
    const inspHint = body.querySelector('[data-insp-hint]');
    srcEl.value = source;
    onCleanup(function () {
      clearTimeout(frameTimer);
      if (frameUrl) { try { URL.revokeObjectURL(frameUrl); } catch (e) {} frameUrl = null; }
      window.removeEventListener('message', onFrameMessage);
    });

    function renderInspectorEmpty(msg) {
      inspBody.innerHTML = '<div class="insp-empty"><b>还没有选中元素</b>' + esc(msg || '在左侧页面上移动鼠标并点击任意元素，即可查看它的标签、属性、计算样式和盒模型。') + '</div>';
    }
    function sendFrameCmd(action, extra) {
      try {
        if (frame.contentWindow) frame.contentWindow.postMessage(Object.assign({ source: 'astro-inspect-host', action: action }, extra || {}), '*');
      } catch (e) {}
    }
    function onFrameMessage(ev) {
      if (!ev || ev.source !== frame.contentWindow) return;
      const d = ev.data || {};
      if (d.source !== 'astro-inspect-frame') return;
      if (d.type === 'ready') {
        inspectReady = true;
        if (mode === 'inspect') htmlShell.dataset.inspectReady = '1';
        if (mode === 'inspect' && inspHint) inspHint.textContent = '点击左侧页面元素查看详情 · 可通过 DOM 路径切换祖先 · Esc 取消选择';
        if (pendingSelector) {
          const sel = pendingSelector; pendingSelector = '';
          sendFrameCmd('selectSelector', { selector: sel });
        }
      } else if (d.type === 'select' && d.info) {
        activeInfo = d.info;
        renderInspectorInfo(d.info);
      } else if (d.type === 'notfound') {
        toast('未找到对应元素，页面可能已变化');
      } else if (d.type === 'cleared') {
        activeInfo = null;
        renderInspectorEmpty('已取消选择。点击左侧页面中的任意元素继续检查。');
      }
    }
    window.addEventListener('message', onFrameMessage);

    function renderInspectorInfo(info) {
      const attrs = info.attrs || [];
      const computed = info.computed || [];
      const path = info.path || [];
      const bm = info.boxModel || {};
      const sel = info.selector || '';
      const attrRows = attrs.length
        ? attrs.map(function (a) { return '<tr><td>' + esc(a.name) + '</td><td>' + esc(a.value) + '</td></tr>'; }).join('')
        : '';
      const compRows = computed.map(function (c) { return '<tr><td>' + esc(c.name) + '</td><td>' + esc(c.value) + '</td></tr>'; }).join('');
      const pathHtml = path.map(function (step, i) {
        return (i ? '<span class="sep">›</span>' : '') +
          '<button type="button" class="' + (step.selector === sel ? 'on' : '') + '" data-insp-pick="' + escAttr(step.selector) + '" title="' + escAttr(step.selector) + '">' + esc(step.label || step.tag) + '</button>';
      }).join('');
      const layoutRows = [
        ['盒尺寸', (info.box ? info.box.width : 0) + ' × ' + (info.box ? info.box.height : 0) + ' px'],
        ['滚动尺寸', (info.scroll ? info.scroll.scrollWidth + ' × ' + info.scroll.scrollHeight + ' px' : '—')],
        ['可视尺寸', (info.scroll ? info.scroll.clientWidth + ' × ' + info.scroll.clientHeight + ' px' : '—')],
        ['子元素', String(info.childCount == null ? 0 : info.childCount) + ((info.children && info.children.length) ? ' · ' + info.children.join(' / ') : '')],
        ['style 属性', info.styleAttr || '（无）']
      ].map(function (r) { return '<tr><td>' + esc(r[0]) + '</td><td>' + esc(r[1]) + '</td></tr>'; }).join('');
      inspBody.innerHTML =
        '<div class="insp-tagline"><span class="insp-tag">&lt;' + esc(info.tag) + '&gt;</span>' +
          (info.id ? '<span class="insp-nodeid">#' + esc(info.id) + '</span>' : '') +
          (info.classes && info.classes.length ? '<span class="insp-nodeid">.' + esc(info.classes.join('.')) + '</span>' : '') +
        '</div>' +
        '<div class="insp-sel" title="' + escAttr(sel) + '">' + esc(sel) + '</div>' +
        '<div class="insp-actions">' +
          '<button type="button" class="insp-act" data-insp-act="copy-sel">复制选择器</button>' +
          '<button type="button" class="insp-act" data-insp-act="copy-info">复制全部信息</button>' +
          '<button type="button" class="insp-act primary" data-insp-act="edit-src">编辑源码</button>' +
        '</div>' +
        '<div class="insp-sec"><div class="insp-sec-h">DOM 路径</div><div class="insp-path">' + pathHtml + '</div></div>' +
        '<div class="insp-sec"><div class="insp-sec-h">盒模型 · ' + (info.box ? info.box.width : 0) + ' × ' + (info.box ? info.box.height : 0) + ' px</div>' + boxModelHtml(bm) + '</div>' +
        '<div class="insp-sec"><div class="insp-sec-h">元素属性 · ' + attrs.length + '</div>' + (attrs.length ? '<table class="insp-kv">' + attrRows + '</table>' : '<div class="insp-muted">没有 HTML 属性</div>') + '</div>' +
        '<div class="insp-sec"><div class="insp-sec-h">计算样式 · ' + computed.length + ' 项</div><table class="insp-kv">' + compRows + '</table></div>' +
        '<div class="insp-sec"><div class="insp-sec-h">文本内容</div><pre class="insp-pre">' + esc(info.text || '（无文本）') + '</pre></div>' +
        '<div class="insp-sec"><div class="insp-sec-h">HTML 片段</div><pre class="insp-pre">' + esc(info.html || '') + '</pre></div>' +
        '<div class="insp-sec"><div class="insp-sec-h">布局与滚动</div><table class="insp-kv">' + layoutRows + '</table></div>';
    }

    inspBody.addEventListener('click', function (ev) {
      const actEl = ev.target.closest('[data-insp-act]');
      if (actEl) {
        const act = actEl.getAttribute('data-insp-act');
        if (act === 'edit-src') { switchMode('source'); setTimeout(function () { try { srcEl.focus(); } catch (e) {} }, 60); return; }
        if (!activeInfo) return;
        if (act === 'copy-sel') { copyText(activeInfo.selector || ''); return; }
        if (act === 'copy-info') {
          const payload = {
            tag: activeInfo.tag, id: activeInfo.id, classes: activeInfo.classes, selector: activeInfo.selector,
            attributes: activeInfo.attrs, boxModel: activeInfo.boxModel, box: activeInfo.box,
            computed: activeInfo.computed, path: activeInfo.path, text: activeInfo.text, html: activeInfo.html
          };
          copyText(JSON.stringify(payload, null, 2));
          return;
        }
      }
      const pick = ev.target.closest('[data-insp-pick]');
      if (pick) {
        const selector = pick.getAttribute('data-insp-pick') || '';
        if (!selector) return;
        sendFrameCmd('selectSelector', { selector: selector });
      }
    });

    function renderFrame() {
      inspectReady = false;
      try { delete htmlShell.dataset.inspectReady; } catch (e) {}
      const srcHtml = mode === 'source' ? srcEl.value : source;
      let html = buildHtmlSrcdoc(srcHtml, entry);
      if (mode === 'inspect') html = injectHtmlInspector(html);
      try {
        const prev = frameUrl;
        frameUrl = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
        frame.removeAttribute('srcdoc');
        frame.src = frameUrl;
        frame.dataset.htmlSource = 'blob';
        if (prev) setTimeout(function () { try { URL.revokeObjectURL(prev); } catch (e) {} }, 800);
      } catch (e) {
        frameUrl = null;
        frame.srcdoc = html;
        frame.dataset.htmlSource = 'srcdoc';
      }
    }
    function refreshDirty() {
      if (mode === 'source') dirty = srcEl.value !== savedSource;
      else if (mode === 'preview') dirty = source !== savedSource;
      dirtyChip(dirty);
      const sb = bar.querySelector('[data-save]'); if (sb) sb.disabled = !dirty;
      setDirtyState(dirty, save);
    }
    function paintBar() {
      bar.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:#ea580c"></i><b>HTML</b></span>' +
        '<span class="chip">编码 <b>' + esc(res.encoding) + '</b></span>' +
        '<span class="chip">' + (mode === 'inspect' ? '点击元素查看标签 / 样式 / 盒模型' : (editable ? '沙箱内可运行脚本，支持点击互动' : '只读预览')) + '</span>' +
        '<span class="strip-spacer"></span>' +
        '<span class="edit-seg"><button class="mini-btn' + (mode === 'preview' ? ' on' : '') + '" data-html-mode="preview">互动预览</button><button class="mini-btn' + (mode === 'inspect' ? ' on' : '') + '" data-html-mode="inspect">元素检查</button><button class="mini-btn' + (mode === 'source' ? ' on' : '') + '" data-html-mode="source">源码</button></span>' +
        (editable ? '' : '<span class="chip warn">' + esc(blocked) + '</span>') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        (editable ? '<button class="mini-btn save-btn" data-save disabled>保存</button>' : '') +
        '<button class="mini-btn" data-html-reload title="重新载入预览">刷新预览</button>';
      bar.querySelectorAll('[data-html-mode]').forEach(function (b) {
        b.addEventListener('click', function () { switchMode(b.getAttribute('data-html-mode')); });
      });
      const sb = bar.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
      const rb = bar.querySelector('[data-html-reload]');
      if (rb) rb.addEventListener('click', function () {
        if (mode === 'inspect') { activeInfo = null; renderInspectorEmpty('正在重新载入页面与元素检查器…'); }
        renderFrame();
      });
      refreshDirty();
    }
    function applyMode() {
      htmlShell.classList.toggle('inspecting', mode === 'inspect');
      if (mode === 'source') { frame.classList.add('hidden'); srcEl.classList.remove('hidden'); }
      else { srcEl.classList.add('hidden'); frame.classList.remove('hidden'); }
    }
    function switchMode(next) {
      if (next === mode) return;
      if (mode === 'source') {
        source = srcEl.value;
        dirty = source !== savedSource;
      }
      if (next === 'source') srcEl.value = source;
      mode = next;
      applyMode(); paintBar();
      if (mode === 'inspect') {
        activeInfo = null; pendingSelector = '';
        renderInspectorEmpty('正在载入页面与元素检查器…');
      }
      renderFrame();
      if (mode !== 'inspect') refreshDirty();
    }
    async function save() {
      if (!editable) return true;
      if (mode === 'source') { source = srcEl.value; dirty = source !== savedSource; }
      const out = fromLf(source, eol);
      const r = await omni.writeText(entry.path, out, { encoding: res.encoding });
      savedSource = source; dirty = false;
      if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      refreshDirty();
      if (opts.refreshMeta) opts.refreshMeta();
      if (mode === 'preview' || mode === 'inspect') renderFrame();
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok) toast('已保存'); }
      catch (e) { toast('保存失败：' + ((e && e.message) || e)); }
    }
    srcEl.addEventListener('input', function () { dirty = srcEl.value !== savedSource; refreshDirty(); });
    // 源码输入后自动延迟刷新互动预览（300ms debounce，仅当切换到预览时或直接更新 iframe）
    srcEl.addEventListener('input', function () {
      clearTimeout(frameTimer);
      frameTimer = setTimeout(function () { if (alive(token) && mode === 'source') { renderFrame(); } }, 350);
    });
    renderInspectorEmpty();
    paintBar();
    applyMode();
    renderFrame();
    opts.setExtra(' · HTML 互动预览' + (editable ? ' · 元素检查 · 可直接编辑源码' : ''));
  }

  /* ------------------------- DOCX ------------------------- */
  function docxTextFallback(ab) {
    if (!window.JSZip) return '';
    return JSZip.loadAsync(ab).then(function (zip) {
      const f = zip.file('word/document.xml');
      if (!f) return '';
      return f.async('string').then(function (xml) {
        const doc = new DOMParser().parseFromString(xml, 'application/xml');
        const ps = doc.getElementsByTagName('w:p');
        const out = [];
        for (let i = 0; i < ps.length; i++) {
          const ts = ps[i].getElementsByTagName('w:t');
          let s = '';
          for (let j = 0; j < ts.length; j++) s += ts[j].textContent;
          if (s.trim()) out.push(s.trim());
        }
        return out.join('\n');
      });
    }).catch(function () { return ''; });
  }

  async function renderDocx(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path);
    check(token);
    const ab = toAB(res.data);
    body.innerHTML = '<div class="doc-scroll pv-scroll"><div class="docx-host pv-anim"></div></div>';
    const host = body.querySelector('.docx-host');
    try {
      await window.docx.renderAsync(ab, host, null, {
        className: 'docx', inWrapper: true, ignoreWidth: false, ignoreHeight: false,
        breakPages: true, renderHeaders: true, renderFooters: true, renderFootnotes: true,
        renderEndnotes: false, useBase64URL: true, ignoreLastRenderedPageBreak: true
      });
      check(token);
    } catch (e) {
      console.warn('docx-preview failed, fallback to text:', e);
      check(token);
      const txt = await docxTextFallback(ab);
      check(token);
      if (!txt) throw e;
      body.innerHTML = '<div class="pv-strip"><span class="chip warn">DOCX 版式渲染失败，已回退为文本提取</span></div>' +
        '<div class="md-shell pv-scroll"><div class="rich pv-anim">' + txt.split(/\n{2,}/).map(function (p) { return '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>'; }).join('') + '</div></div>';
    }
  }

  /* ------------------------- 旧版 DOC ------------------------- */
  async function renderDocLegacy(entry, body, token, opts) {
    let r;
    try { r = await omni.extractDoc(entry.path); } catch (e) { throw new Error('旧版 .doc 解析失败（' + e.message + '）'); }
    check(token);
    const text = (r.text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const paras = text.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!paras.length) throw new Error('未能从该 .doc 文件中提取到文字');
    body.innerHTML =
      '<div class="pv-strip"><span class="chip">旧版 Word <b>.doc</b></span><span class="chip"><b>' + paras.length + '</b> 段</span>' +
      '<span class="chip">仅提取文字，版式会简化</span><span class="strip-spacer"></span>' +
      '<button class="mini-btn" data-doc="copy"><svg class="ic"><use href="#i-copy"/></svg>复制全文</button></div>' +
      '<div class="md-shell pv-scroll"><div class="rich pv-anim">' +
      '<div class="notice info" style="margin-bottom:18px"><svg class="ic"><use href="#i-info"/></svg><span>这是旧版二进制 Word（.doc / .wps）格式。星阅已为你提取全部文字内容，图片与精细排版可能不会显示。</span></div>' +
      paras.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') + '</div></div>';
    body.querySelector('[data-doc="copy"]').addEventListener('click', function () { copyText(text); });
  }

  /* ------------------------- RTF ------------------------- */
  function rtfToHtml(u8raw) {
    let raw = '';
    const CH = 0x8000;
    for (let i = 0; i < u8raw.length; i += CH) raw += String.fromCharCode.apply(null, u8raw.subarray(i, i + CH));
    const cpMatch = raw.match(/\\ansicpg(\d+)/);
    let enc = 'windows-1252';
    if (cpMatch) {
      const cp = +cpMatch[1];
      if (cp === 936) enc = 'gbk'; else if (cp === 950) enc = 'big5'; else if (cp === 932) enc = 'shift_jis';
      else if (cp === 949) enc = 'euc-kr'; else if (cp === 65001) enc = 'utf-8';
    }
    let decoder; try { decoder = new TextDecoder(enc); } catch (e) { decoder = new TextDecoder('windows-1252'); }

    let i = 0; const n = raw.length; const out = []; const stack = [];
    let st = { b: 0, i: 0, u: 0 }; let skip = false; let skipDepth = 0;
    let bytes = [];
    function flushBytes() {
      if (!bytes.length) return;
      out.push(esc(decoder.decode(new Uint8Array(bytes))));
      bytes = [];
    }
    function sync(from, to) {
      for (const k of [['b', 'b'], ['i', 'i'], ['u', 'u']]) {
        if (!!from[k[0]] !== !!to[k[0]]) out.push(to[k[0]] ? '<' + k[1] + '>' : '</' + k[1] + '>');
      }
    }
    const SKIP_DEST = new Set(['fonttbl', 'colortbl', 'stylesheet', 'info', 'pict', 'object', 'listtable', 'listoverridetable', 'revtbl', 'themedata', 'colorschememapping', 'latentstyles', 'datastore', 'xmlnstbl', 'rsidtbl', 'generator', 'filetbl', 'header', 'headerl', 'headerr', 'footer', 'footerl', 'footerr', 'footnote', 'annotation', 'bkmkstart', 'bkmkend', 'fldinst', 'fldrslt', 'shp', 'shpinst', 'nonshppict', 'pgdsctbl', 'pntext', 'pn']);
    while (i < n) {
      const c = raw[i];
      if (c === '{') {
        i++; stack.push({ st: Object.assign({}, st), skip: skip });
        if (skip) skipDepth++;
        continue;
      }
      if (c === '}') {
        i++; flushBytes();
        const prev = stack.pop();
        if (prev) {
          if (skip) { skipDepth--; if (skipDepth <= 0) { skip = false; skipDepth = 0; } }
          if (!skip && !prev.skip) sync(st, prev.st);
          st = prev.st;
          if (!skip) out.push('\n');
        }
        continue;
      }
      if (c === '\\') {
        i++;
        const nc = raw[i];
        if (nc === undefined) break;
        if (nc === '\\' || nc === '{' || nc === '}') { if (!skip) { flushBytes(); out.push(esc(nc)); } i++; continue; }
        if (nc === "'") {
          const hex = raw.substr(i + 1, 2); i += 3;
          if (!skip) { const b = parseInt(hex, 16); if (!isNaN(b)) bytes.push(b); }
          continue;
        }
        if (nc === '*') { i++; if (!skip) { skip = true; skipDepth = 1; } continue; }
        if (nc === '~') { if (!skip) { flushBytes(); out.push('&nbsp;'); } i++; continue; }
        if (nc === '-' || nc === '_' || nc === ':') { i++; continue; }
        if (nc === '\n' || nc === '\r') { i++; continue; }
        const m = /^([a-zA-Z]+)(-?\d+)? ?/.exec(raw.slice(i, i + 48));
        if (m) {
          const word = m[1]; const num = m[2] !== undefined ? parseInt(m[2], 10) : null;
          i += m[0].length;
          if (skip) continue;
          if (SKIP_DEST.has(word)) { skip = true; skipDepth = 1; continue; }
          if (word === 'par' || word === 'sect') { flushBytes(); out.push('</p><p>'); continue; }
          if (word === 'line') { flushBytes(); out.push('<br>'); continue; }
          if (word === 'tab') { flushBytes(); out.push('&emsp;'); continue; }
          if (word === 'b' || word === 'i' || word === 'ul') {
            const next = Object.assign({}, st); next[word] = num === 0 ? 0 : 1; sync(st, next); st = next; continue;
          }
          if (word === 'plain') { const next = { b: 0, i: 0, u: 0 }; sync(st, next); st = next; continue; }
          if (word === 'u' && num !== null) {
            const code = num < 0 ? num + 65536 : num;
            flushBytes(); out.push(esc(String.fromCharCode(code)));
            i++; if (raw[i] === '?') i++;
            continue;
          }
          if (word === 'emdash') { flushBytes(); out.push('—'); continue; }
          if (word === 'endash') { flushBytes(); out.push('–'); continue; }
          if (word === 'lquote') { out.push('‘'); continue; }
          if (word === 'rquote') { out.push('’'); continue; }
          if (word === 'ldblquote') { out.push('“'); continue; }
          if (word === 'rdblquote') { out.push('”'); continue; }
          if (word === 'bullet') { out.push('•'); continue; }
          continue;
        }
        i++; continue;
      }
      if (c === '\r' || c === '\n') { i++; continue; }
      if (!skip) { flushBytes(); out.push(esc(c)); }
      i++;
    }
    flushBytes();
    let html = out.join('');
    html = html.replace(/(<\/p><p>)+/g, '</p><p>').replace(/<p>\s*<\/p>/g, '');
    return '<p>' + html + '</p>';
  }

  async function renderRtf(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path, { maxBytes: 24 * 1024 * 1024 });
    check(token);
    const html = rtfToHtml(u8(res.data));
    const plain = html.replace(/<[^>]+>/g, '');
    if (!plain.trim()) throw new Error('RTF 文件中没有可显示的文字');
    body.innerHTML =
      '<div class="pv-strip"><span class="chip"><b>RTF 富文本</b></span><span class="chip">已解析 <b>' + plain.length.toLocaleString() + '</b> 字符</span><span class="strip-spacer"></span>' +
      '<button class="mini-btn" data-rtf="copy"><svg class="ic"><use href="#i-copy"/></svg>复制全文</button></div>' +
      '<div class="md-shell pv-scroll"><div class="rich pv-anim">' + html + '</div></div>';
    body.querySelector('[data-rtf="copy"]').addEventListener('click', function () { copyText(plain); });
  }

  /* ------------------------- ODT ------------------------- */
  function odtTextOf(node) {
    let s = '';
    for (let i = 0; i < node.childNodes.length; i++) {
      const c = node.childNodes[i];
      if (c.nodeType === 3) s += c.nodeValue;
      else if (c.nodeType === 1) {
        const ln = c.localName;
        if (ln === 's') s += ' '.repeat(Math.max(1, parseInt(c.getAttribute('text:c') || '1', 10)));
        else if (ln === 'tab') s += '\t';
        else if (ln === 'line-break') s += '\n';
        else if (ln === 'note' || ln === 'annotation') {}
        else s += odtTextOf(c);
      }
    }
    return s;
  }
  function odtToHtml(contentXml) {
    const doc = new DOMParser().parseFromString(contentXml, 'application/xml');
    const err = doc.getElementsByTagName('parsererror');
    if (err.length) throw new Error('ODT content.xml 解析失败');
    const bodyEl = Array.prototype.find.call(doc.getElementsByTagName('*'), function (e) { return e.localName === 'text' && /office:text$/.test(e.namespaceURI || '') || (e.localName === 'text' && e.parentNode && e.parentNode.localName === 'body'); }) || doc.documentElement;
    let out = '';
    function walk(parent) {
      for (let i = 0; i < parent.children.length; i++) {
        const el = parent.children[i];
        const ln = el.localName;
        if (ln === 'h') {
          const lvl = clamp(parseInt(el.getAttribute('text:outline-level') || '1', 10), 1, 4);
          out += '<h' + lvl + '>' + esc(odtTextOf(el)) + '</h' + lvl + '>';
        } else if (ln === 'p') {
          const t = odtTextOf(el);
          out += '<p>' + esc(t).replace(/\n/g, '<br>') + '</p>';
        } else if (ln === 'list') {
          out += '<ul>' + Array.prototype.map.call(el.children, function (li) {
            if (li.localName === 'list-item' || li.localName === 'list-header') return '<li>' + (li.localName === 'list-header' ? '<strong>' + esc(odtTextOf(li)) + '</strong>' : Array.prototype.map.call(li.children, function (c) { return c.localName === 'p' ? esc(odtTextOf(c)) : (c.localName === 'list' ? '<ul>' + Array.prototype.map.call(c.children, function (x) { return '<li>' + esc(odtTextOf(x)) + '</li>'; }).join('') + '</ul>' : ''); }).join('<br>')) + '</li>';
            return '';
          }).join('') + '</ul>';
        } else if (ln === 'table') {
          let t = '<table>';
          Array.prototype.forEach.call(el.children, function (row) {
            if (row.localName !== 'table-row' && row.localName !== 'table-header-rows') return;
            const rows = row.localName === 'table-header-rows' ? row.children : [row];
            Array.prototype.forEach.call(rows, function (r) {
              t += '<tr>';
              Array.prototype.forEach.call(r.children, function (cell) {
                if (cell.localName !== 'table-cell' && cell.localName !== 'covered-table-cell') return;
                const span = parseInt(cell.getAttribute('table:number-columns-spanned') || '1', 10);
                t += '<td' + (span > 1 ? ' colspan="' + span + '"' : '') + '>' + esc(Array.prototype.map.call(cell.children, function (p) { return p.localName === 'p' || p.localName === 'h' ? odtTextOf(p) : ''; }).filter(Boolean).join('\n')).replace(/\n/g, '<br>') + '</td>';
              });
              t += '</tr>';
            });
          });
          t += '</table>';
          out += t;
        } else if (ln === 'section' || ln === 'index-body') {
          walk(el);
        }
      }
    }
    walk(bodyEl);
    return out;
  }

  async function renderOdt(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path, { maxBytes: 60 * 1024 * 1024 });
    check(token);
    const zip = await JSZip.loadAsync(toAB(res.data));
    const f = zip.file('content.xml');
    if (!f) throw new Error('ODT 文件中缺少 content.xml');
    const xml = await f.async('string');
    check(token);
    const html = odtToHtml(xml);
    body.innerHTML =
      '<div class="pv-strip"><span class="chip"><b>OpenDocument 文本</b></span><span class="chip">版式为简化还原</span><span class="strip-spacer"></span>' +
      '<button class="mini-btn" data-odt="copy"><svg class="ic"><use href="#i-copy"/></svg>复制全文</button></div>' +
      '<div class="doc-scroll pv-scroll"><div class="odt-paper pv-anim">' + html + '</div></div>';
    body.querySelector('[data-odt="copy"]').addEventListener('click', function () { copyText(body.querySelector('.odt-paper').innerText); });
  }

  /* ------------------------- PPTX ------------------------- */
  async function pptxTextFallback(ab) {
    try {
      const zip = await JSZip.loadAsync(ab);
      const slides = Object.keys(zip.files).filter(function (k) { return /^ppt\/slides\/slide\d+\.xml$/.test(k); })
        .sort(function (a, b) { return parseInt(a.match(/(\d+)\.xml/)[1], 10) - parseInt(b.match(/(\d+)\.xml/)[1], 10); });
      const cards = [];
      for (let i = 0; i < slides.length; i++) {
        const xml = await zip.file(slides[i]).async('string');
        const doc = new DOMParser().parseFromString(xml, 'application/xml');
        const ts = doc.getElementsByTagName('a:t');
        const lines = [];
        for (let j = 0; j < ts.length; j++) { const t = ts[j].textContent.trim(); if (t) lines.push(t); }
        cards.push({ idx: i + 1, lines: lines });
      }
      return cards;
    } catch (e) { return []; }
  }
  function pptCardsHtml(cards) {
    return cards.map(function (c) {
      return '<div class="ppt-text-card"><h4>幻灯片 ' + c.idx + '</h4>' + (c.lines.length ? c.lines.map(function (l) { return '<p>' + esc(l) + '</p>'; }).join('') : '<p style="color:#94a3b8">（本页没有可提取的文字）</p>') + '</div>';
    }).join('');
  }

  async function parsePptxForEdit(ab) {
    const zip = await JSZip.loadAsync(ab);
    const names = Object.keys(zip.files).filter(function (k) { return /^ppt\/slides\/slide\d+\.xml$/.test(k); })
      .sort(function (a, b) { return parseInt(a.match(/(\d+)\.xml$/)[1], 10) - parseInt(b.match(/(\d+)\.xml$/)[1], 10); });
    const slides = [];
    for (const name of names) {
      const f = zip.file(name);
      if (!f) continue;
      const xml = await f.async('string');
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      const nodes = Array.prototype.slice.call(doc.getElementsByTagName('a:t'));
      slides.push({ path: name, doc: doc, nodes: nodes });
    }
    return { zip: zip, slides: slides };
  }
  async function buildPptxBuffer(zip, slides) {
    for (const sl of slides) {
      for (const n of sl.nodes) {
        const v = n.textContent || '';
        if (/^\s|\s$/.test(v)) n.setAttribute('xml:space', 'preserve');
      }
      const xml = new XMLSerializer().serializeToString(sl.doc);
      zip.file(sl.path, xml);
    }
    return await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  }

  async function renderPptx(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path);
    check(token);
    const ab = toAB(res.data);
    let workAb = ab;
    let zip = null, slides = [];
    let parsed = false;
    try {
      const parsedData = await parsePptxForEdit(ab);
      check(token);
      zip = parsedData.zip; slides = parsedData.slides;
      parsed = slides.length > 0;
    } catch (e) { parsed = false; }
    const writable = !entry._virtual && !res.truncated;
    const editable = writable && parsed;
    let mode = 'preview';
    let dirty = false;
    let hasEdits = false;
    let busy = false;
    let stripEl, pvPane, editPane, host, editCards;
    let previewSeq = 0;
    const nodeInputs = new Map();
    const isWpsPpt = String(entry.ext || '').toLowerCase() === 'dps';

    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-ppt-bar></div>' +
      '<div class="pptx-pane pv-scroll" data-ppt-pv><div class="pptx-host pv-anim"></div></div>' +
      '<div class="pptx-pane pv-scroll hidden" data-ppt-edit><div class="pptx-edit-card"><div class="ed-paper-note"><span><b>文字大纲编辑</b> · 直接修改每页的文字内容，版式、图片、表格结构和动画保持不变；空文本也可以重新填写。保存后会写回原文件。<span class="ed-paper-tip">提示：在幻灯片预览里双击一段文字，可直接跳到对应的编辑框。</span></span></div><div class="pptx-edit-cards" data-ppt-cards></div></div></div>';
    stripEl = body.querySelector('[data-ppt-bar]');
    pvPane = body.querySelector('[data-ppt-pv]');
    editPane = body.querySelector('[data-ppt-edit]');
    host = body.querySelector('.pptx-host');
    editCards = body.querySelector('[data-ppt-cards]');

    function refreshDirty() {
      dirtyChip(dirty);
      const sb = stripEl.querySelector('[data-save]'); if (sb) sb.disabled = !dirty;
      setDirtyState(dirty, save);
    }
    function paintBar() {
      stripEl.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:#d24726"></i><b>' + (isWpsPpt ? 'WPS 演示 (.dps)' : 'PowerPoint 演示') + '</b></span>' +
        '<span class="chip">共 <b>' + slides.length + '</b> 页</span>' +
        '<span class="chip">保留版式与动画</span>' +
        '<span class="strip-spacer"></span>' +
        (editable ? '<span class="edit-seg"><button class="mini-btn' + (mode === 'preview' ? ' on' : '') + '" data-ppt-mode="preview">幻灯片预览</button><button class="mini-btn' + (mode === 'edit' ? ' on' : '') + '" data-ppt-mode="edit">编辑文字</button></span>' : '<span class="chip warn">' + esc(entry._virtual ? '压缩包内只读预览' : (!parsed ? '无法解析编辑结构，仅预览' : '只读')) + '</span>') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        (editable ? '<button class="mini-btn save-btn" data-save disabled>保存</button>' : '');
      stripEl.querySelectorAll('[data-ppt-mode]').forEach(function (b) {
        b.addEventListener('click', function () { switchMode(b.getAttribute('data-ppt-mode')); });
      });
      const sb = stripEl.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
      refreshDirty();
    }
    async function renderPreview(buffer) {
      const my = ++previewSeq;
      const availW = Math.max(480, Math.min(1120, body.clientWidth - 56));
      host.innerHTML = '<div class="veil"><div class="spinner"></div><span>正在渲染幻灯片…</span></div>';
      host.style.width = '';
      try {
        const pre = window.pptxPreview.init(host, { width: availW, mode: 'list' });
        await pre.preview(buffer);
        if (my !== previewSeq || !alive(token)) return false;
        host.querySelectorAll('.veil').forEach(function (v) { v.remove(); });
        const slideCount = pre.slideCount || host.querySelectorAll('.pptx-preview-slide-wrapper').length;
        if (!slideCount) throw new Error('empty');
        opts.setExtra(' · 共 ' + slideCount + ' 页 · 预览宽度 ' + availW + 'px' + (editable ? ' · 可编辑文字' : ''));
        return true;
      } catch (e) {
        if (my !== previewSeq || !alive(token)) return false;
        console.warn('pptx-preview 失败，回退文本:', e);
        const cards = await pptxTextFallback(buffer);
        if (my !== previewSeq || !alive(token)) return false;
        if (!cards.length) {
          if (mode === 'edit') return false;
          throw new Error('PPTX 解析失败');
        }
        opts.setExtra(' · 版式渲染失败，已回退为文字大纲（共 ' + cards.length + ' 页）' + (editable ? ' · 可编辑文字' : ''));
        host.innerHTML = '<div class="notice info" style="width:min(840px,100%)"><svg class="ic"><use href="#i-info"/></svg><span>这一份 PPTX 使用了较复杂的版式，内置渲染器未能完整还原。以下为全部幻灯片的文字内容。</span></div>' + pptCardsHtml(cards);
        return true;
      }
    }
    function autoGrow(el) { el.style.height = 'auto'; el.style.height = Math.max(32, el.scrollHeight) + 'px'; }
    function buildEditCards() {
      editCards.innerHTML = '';
      slides.forEach(function (sl, si) {
        const card = document.createElement('div');
        card.className = 'pptx-edit-slide';
        const title = document.createElement('div');
        title.className = 'pptx-edit-slide-h';
        title.innerHTML = '<span>幻灯片 ' + (si + 1) + '</span><span class="pptx-edit-count">' + sl.nodes.length + ' 段文字</span>';
        card.appendChild(title);
        if (!sl.nodes.length) {
          const empty = document.createElement('div'); empty.className = 'pptx-edit-empty'; empty.textContent = '这一页没有可编辑的文字'; card.appendChild(empty);
        } else {
          sl.nodes.forEach(function (node) {
            const ta = document.createElement('textarea');
            ta.className = 'ppt-text-input';
            ta.rows = 1;
            ta.spellcheck = false;
            ta.value = node.textContent || '';
            ta.placeholder = '（空文本）';
            ta.addEventListener('input', function () {
              node.textContent = ta.value;
              if (/^\s|\s$/.test(ta.value)) node.setAttribute('xml:space', 'preserve');
              dirty = true; hasEdits = true;
              refreshDirty();
              autoGrow(ta);
            });
            card.appendChild(ta);
            nodeInputs.set(node, ta);
            setTimeout(function () { autoGrow(ta); }, 0);
          });
        }
        editCards.appendChild(card);
      });
    }
    async function switchMode(next) {
      if (busy || next === mode) return;
      busy = true;
      try {
        if (next === 'preview' && mode === 'edit') {
          if (hasEdits) {
            workAb = await buildPptxBuffer(zip, slides);
          }
          mode = 'preview';
          pvPane.classList.remove('hidden'); editPane.classList.add('hidden');
          paintBar();
          await renderPreview(workAb);
        } else if (next === 'edit' && mode === 'preview') {
          mode = 'edit';
          pvPane.classList.add('hidden'); editPane.classList.remove('hidden');
          paintBar();
        }
      } catch (e) { toast('切换失败：' + ((e && e.message) || e)); }
      finally { busy = false; }
    }
    async function save() {
      if (!editable) return true;
      const buf = await buildPptxBuffer(zip, slides);
      const r = await omni.writeBuffer(entry.path, new Uint8Array(buf));
      workAb = buf; hasEdits = false; dirty = false;
      if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      refreshDirty();
      if (opts.refreshMeta) opts.refreshMeta();
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok) toast('已保存，已写回 ' + entry.name); }
      catch (e) { toast('保存失败：' + ((e && e.message) || e)); }
    }

    function normPptText(x) { return String(x == null ? '' : x).replace(/\s+/g, ''); }
    pvPane.addEventListener('dblclick', async function (ev) {
      if (!editable || mode !== 'preview' || busy) return;
      let node = ev.target;
      while (node && node !== pvPane && !((node.textContent || '').trim())) node = node.parentElement;
      const clicked = normPptText(node && node.textContent);
      if (!clicked) return;
      let target = null, bestLen = 0;
      slides.forEach(function (sl) {
        sl.nodes.forEach(function (n) {
          const nt = normPptText(n.textContent || '');
          if (!nt) return;
          if ((clicked.indexOf(nt) >= 0 || nt.indexOf(clicked) >= 0) && nt.length > bestLen) { target = n; bestLen = nt.length; }
        });
      });
      if (!target) return;
      ev.preventDefault();
      await switchMode('edit');
      const ta = nodeInputs.get(target);
      if (ta && mode === 'edit') {
        try { ta.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
        setTimeout(function () { try { ta.focus(); const len = ta.value.length; ta.setSelectionRange(len, len); } catch (e) {} }, 60);
      }
    });

    paintBar();
    if (editable) buildEditCards();
    await renderPreview(workAb);
  }

  async function renderPptLegacy(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path, { maxBytes: 64 * 1024 * 1024 });
    check(token);
    const strings = extractReadable(res.data).slice(0, 120);
    if (!strings.length) throw new Error('未能从旧版 .ppt 中提取到文字');
    body.innerHTML = '<div class="pptx-scroll pv-scroll"><div class="pptx-host pv-anim">' +
      '<div class="notice info" style="width:min(840px,100%)"><svg class="ic"><use href="#i-info"/></svg><span>这是旧版二进制演示文稿（.ppt）。星阅已从中提取出可读文字；若要查看完整画面，请用 PowerPoint / WPS 打开。</span></div>' +
      '<div class="ppt-text-card"><h4>提取到的文字片段</h4>' + strings.map(function (s) { return '<p>' + esc(s) + '</p>'; }).join('') + '</div>' +
      '</div></div>';
  }

  /* ------------------------- ODP ------------------------- */
  async function renderOdp(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path);
    check(token);
    const zip = await JSZip.loadAsync(toAB(res.data));
    const f = zip.file('content.xml');
    if (!f) throw new Error('ODP 文件中缺少 content.xml');
    const xml = await f.async('string');
    check(token);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const pages = doc.getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:drawing:1.0', 'page');
    const cards = [];
    for (let i = 0; i < pages.length; i++) {
      const ps = pages[i].getElementsByTagNameNS('urn:oasis:names:tc:opendocument:xmlns:text:1.0', 'p');
      const lines = [];
      for (let j = 0; j < ps.length; j++) { const t = ps[j].textContent.trim(); if (t) lines.push(t); }
      cards.push({ idx: i + 1, lines: lines });
    }
    if (!cards.length) throw new Error('ODP 中没有幻灯片');
    opts.setExtra(' · 共 ' + cards.length + ' 页');
    body.innerHTML = '<div class="pptx-scroll pv-scroll"><div class="pptx-host pv-anim">' +
      '<div class="notice info" style="width:min(840px,100%)"><svg class="ic"><use href="#i-info"/></svg><span>ODP 演示文稿：已按幻灯片提取全部文字内容。</span></div>' +
      pptCardsHtml(cards) + '</div></div>';
  }

  /* ------------------------- 表格 XLSX / XLS / ODS / CSV ------------------------- */
  async function renderSheet(entry, body, token, opts) {
    let wb;
    if (entry.kind === 'csv') {
      const r = await omni.readText(entry.path, { maxBytes: 16 * 1024 * 1024 });
      check(token);
      wb = XLSX.read(r.text, { type: 'string' });
      opts.setExtra(' · ' + r.encoding);
    } else {
      const res = await omni.readBuffer(entry.path);
      check(token);
      wb = XLSX.read(res.data, { type: 'array', cellDates: true });
    }
    check(token);
    const names = wb.SheetNames;
    if (!names || !names.length) throw new Error('工作簿中没有工作表');
    body.innerHTML = '<div class="sheet-shell"><div class="sheet-tabs"></div><div class="sheet-scroll pv-scroll"><div class="sheet-note"></div><div class="sheet-card"></div></div></div>';
    const tabs = body.querySelector('.sheet-tabs');
    const scroll = body.querySelector('.sheet-scroll');
    const note = body.querySelector('.sheet-note');
    const card = body.querySelector('.sheet-card');
    const tabBtns = [];
    names.forEach(function (name, i) {
      const b = document.createElement('button');
      b.className = 'sheet-tab' + (i === 0 ? ' active' : '');
      b.textContent = name;
      b.addEventListener('click', function () { tabBtns.forEach(function (x) { x.classList.remove('active'); }); b.classList.add('active'); drawSheet(names[i]); });
      tabs.appendChild(b); tabBtns.push(b);
    });
    if (names.length === 1) tabs.style.display = 'none';

    function drawSheet(name) {
      const ws = wb.Sheets[name];
      card.innerHTML = ''; note.textContent = '';
      if (!ws) { note.textContent = '空工作表'; return; }
      const ref = ws['!ref'] || 'A1';
      const range = XLSX.utils.decode_range(ref);
      const MAXR = 3000, MAXC = 120;
      const lastR = Math.min(range.e.r, range.s.r + MAXR - 1);
      const lastC = Math.min(range.e.c, range.s.c + MAXC - 1);
      const totalR = range.e.r - range.s.r + 1, totalC = range.e.c - range.s.c + 1;
      const merges = ws['!merges'] || [];
      const startMap = new Map(), covered = new Set();
      for (let mi = 0; mi < merges.length; mi++) {
        const m = merges[mi];
        if (m.s.r > lastR || m.s.c > lastC || m.e.r < range.s.r || m.e.c < range.s.c) continue;
        const sr = Math.max(m.s.r, range.s.r), sc = Math.max(m.s.c, range.s.c);
        const er = Math.min(m.e.r, lastR), ec = Math.min(m.e.c, lastC);
        startMap.set(sr + ',' + sc, { r: er, c: ec });
        for (let r = sr; r <= er; r++) for (let c = sc; c <= ec; c++) { if (r !== sr || c !== sc) covered.add(r + ',' + c); }
      }
      const html = [];
      html.push('<table>');
      for (let r = range.s.r; r <= lastR; r++) {
        html.push('<tr>');
        for (let c = range.s.c; c <= lastC; c++) {
          const key = r + ',' + c;
          if (covered.has(key)) continue;
          const cell = ws[XLSX.utils.encode_cell({ r: r, c: c })];
          let v = '';
          if (cell) {
            if (cell.w !== undefined) v = cell.w;
            else if (cell.v !== undefined) v = cell.v instanceof Date ? XLSX.SSF.format('yyyy-mm-dd', cell.v) : String(cell.v);
            else v = String(cell.v == null ? '' : cell.v);
          }
          const isNum = cell && (cell.t === 'n') && !(cell.w && /[^\d.,%\-+eE\s]/.test(cell.w));
          let span = '';
          const st = startMap.get(key);
          if (st && (st.r !== r || st.c !== c)) span = ' rowspan="' + (st.r - r + 1) + '" colspan="' + (st.c - c + 1) + '"';
          html.push('<td' + (isNum ? ' class="num"' : '') + span + ' title="' + escAttr(v) + '">' + esc(v) + '</td>');
        }
        html.push('</tr>');
      }
      html.push('</table>');
      card.innerHTML = html.join('');
      const bits = [];
      if (totalR > MAXR) bits.push('仅显示前 ' + MAXR.toLocaleString() + ' 行（共 ' + totalR.toLocaleString() + ' 行）');
      if (totalC > MAXC) bits.push('仅显示前 ' + MAXC + ' 列（共 ' + totalC + ' 列）');
      note.textContent = bits.join(' · ');
      scroll.scrollTop = 0;
      opts.setExtra(' · ' + names.length + ' 个工作表 · ' + totalR.toLocaleString() + ' 行 × ' + totalC + ' 列');
    }
    drawSheet(names[0]);
  }

  /* ------------------------- PDF ------------------------- */
  function pdfWorkerInit() {
    if (window.pdfjsLib) {
      try { pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('../../node_modules/pdfjs-dist/build/pdf.worker.min.js', document.baseURI).href; } catch (e) {}
    }
  }
  pdfWorkerInit();

  async function renderPdf(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path);
    check(token);
    const ab = toAB(res.data);
    const abForEdit = ab.slice(0); // pdf.js 会接管传入的 ArrayBuffer，编辑另存一份原始副本
    const base = new URL('../../node_modules/pdfjs-dist/', document.baseURI).href;
    const task = pdfjsLib.getDocument({ data: ab, cMapUrl: base + 'cmaps/', cMapPacked: true, standardFontDataUrl: base + 'standard_fonts/' });
    const pdf = await task.promise;
    check(token);
    const pageCount = pdf.numPages;
    opts.setExtra(' · 共 ' + pageCount + ' 页');

    const pdfCanEdit = !entry._virtual && !res.truncated && res.size < 120 * 1024 * 1024;
    body.innerHTML =
      '<div class="pdf-shell">' +
        '<div class="pv-strip edit-strip ed-strip">' +
          '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:#dc2626"></i><b>PDF 文档</b></span>' +
          '<span class="chip">共 <b>' + pageCount + '</b> 页</span>' +
          '<span class="pdf-ctl"><button class="icon-btn" data-pdf="out" title="缩小"><svg class="ic"><use href="#i-zoom-out"/></svg></button>' +
          '<span class="pdf-zoomval" data-pdf="val">—</span>' +
          '<button class="icon-btn" data-pdf="in" title="放大"><svg class="ic"><use href="#i-zoom-in"/></svg></button>' +
          '<button class="mini-btn" data-pdf="fit">适应宽度</button></span>' +
          '<span class="strip-spacer"></span>' +
          (pdfCanEdit ? '<button class="ed-tool-btn" data-pdf="organize" title="排序、旋转、删除、复制或追加页面"><svg class="ic"><use href="#i-layers"/></svg>整理页面</button>' : '<span class="chip">只读预览</span>') +
          '<button class="mini-btn" data-pdf="ext"><svg class="ic"><use href="#i-external"/></svg>系统打开</button>' +
        '</div>' +
        '<div class="pdf-scroll pv-scroll"><div class="pdf-pages"></div></div>' +
      '</div>';
    const scroller = body.querySelector('.pdf-scroll');
    const pagesEl = body.querySelector('.pdf-pages');
    const valEl = body.querySelector('[data-pdf="val"]');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const pageCache = new Map();
    async function getPageObj(pageNo) {
      if (!pageCache.has(pageNo)) pageCache.set(pageNo, await pdf.getPage(pageNo));
      return pageCache.get(pageNo);
    }
    const p1 = await getPageObj(1);
    const vp1unit = p1.getViewport({ scale: 1 });
    let fitMode = true;
    let scale = Math.max(0.3, (Math.max(320, scroller.clientWidth - 42)) / vp1unit.width);
    let io = null;
    let destroyed = false;

    function updateVal() { valEl.textContent = Math.round(scale * 100) + '%'; }

    function makeDiv(i) {
      const div = document.createElement('div');
      div.className = 'pdf-page';
      div.dataset.idx = i;
      div.innerHTML = '<div class="pdf-ph"></div>';
      const wv = Math.floor(vp1unit.width * scale), hv = Math.floor(vp1unit.height * scale);
      div.style.width = wv + 'px'; div.style.height = hv + 'px';
      return div;
    }

    async function renderPage(div) {
      if (div.dataset.rendered === '1' || div.dataset.busy === '1' || destroyed) return;
      div.dataset.busy = '1';
      try {
        const idx = +div.dataset.idx;
        const pageObj = await getPageObj(idx + 1);
        if (destroyed || !alive(token)) return;
        const vp = pageObj.getViewport({ scale: scale });
        let canvas = div.querySelector('canvas');
        if (!canvas) { canvas = document.createElement('canvas'); div.appendChild(canvas); }
        canvas.width = Math.floor(vp.width * dpr); canvas.height = Math.floor(vp.height * dpr);
        canvas.style.width = Math.floor(vp.width) + 'px'; canvas.style.height = Math.floor(vp.height) + 'px';
        div.style.width = Math.floor(vp.width) + 'px'; div.style.height = Math.floor(vp.height) + 'px';
        const ph = div.querySelector('.pdf-ph'); if (ph) ph.remove();
        await pageObj.render({ canvasContext: canvas.getContext('2d'), viewport: pageObj.getViewport({ scale: scale * dpr }) }).promise;
        if (!destroyed) div.dataset.rendered = '1';
      } catch (e) {
        if (e && e.name === 'RenderingCancelledException') { div.dataset.rendered = ''; }
        else console.warn('pdf page render failed', e);
      }
      div.dataset.busy = '';
    }

    function buildPages() {
      if (io) { io.disconnect(); io = null; }
      pagesEl.innerHTML = '';
      updateVal();
      const frag = document.createDocumentFragment();
      for (let i = 0; i < pageCount; i++) frag.appendChild(makeDiv(i));
      pagesEl.appendChild(frag);
      io = new IntersectionObserver(function (entries) {
        for (const en of entries) {
          if (en.isIntersecting) { io.unobserve(en.target); renderPage(en.target); }
        }
      }, { root: scroller, rootMargin: '1200px 0px' });
      pagesEl.querySelectorAll('.pdf-page').forEach(function (d) { io.observe(d); });
      onCleanup(function () { if (io) io.disconnect(); });
    }

    async function refit() {
      fitMode = true;
      const w = Math.max(320, scroller.clientWidth - 42);
      scale = Math.max(0.3, w / vp1unit.width);
      buildPages();
      scroller.scrollTop = 0;
    }

    body.querySelectorAll('[data-pdf]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const act = btn.getAttribute('data-pdf');
        if (act === 'in') { fitMode = false; scale = clamp(scale * 1.25, 0.2, 6); buildPages(); }
        else if (act === 'out') { fitMode = false; scale = clamp(scale / 1.25, 0.2, 6); buildPages(); }
        else if (act === 'fit') refit();
        else if (act === 'organize') {
          if (io) { io.disconnect(); io = null; }
          if (window.AstroEdit && window.AstroEdit.openPdfOrganizer) {
            window.AstroEdit.openPdfOrganizer(entry, body, token, opts, editApi, { pdf: pdf, ab: abForEdit, pageCount: pageCount })
              .catch(function (e) { toast('无法进入页面整理：' + ((e && e.message) || e)); });
          } else toast('页面整理组件未加载');
        }
        else if (act === 'ext') omni.openPath(entry.path);
      });
    });

    buildPages();
    onCleanup(function () {
      destroyed = true;
      try { task.destroy(); } catch (e) {}
    });
  }

  /* ------------------------- EPUB ------------------------- */
  function zipResolve(baseDir, rel) {
    rel = String(rel || '').split('#')[0].split('?')[0];
    try { rel = decodeURIComponent(rel); } catch (e) {}
    const parts = (baseDir + rel).split('/'); const out = [];
    for (const p of parts) { if (p === '' || p === '.') continue; if (p === '..') out.pop(); else out.push(p); }
    return out.join('/');
  }
  function zipDir(p) { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i + 1); }

  async function renderEpub(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path);
    check(token);
    const ab = toAB(res.data);
    const zip = await JSZip.loadAsync(ab);
    check(token);
    const cfile = zip.file('META-INF/container.xml');
    if (!cfile) throw new Error('不是有效的 EPUB：缺少 container.xml');
    const cdoc = new DOMParser().parseFromString(await cfile.async('string'), 'application/xml');
    const rf = cdoc.getElementsByTagName('rootfile')[0];
    if (!rf) throw new Error('EPUB container.xml 无效');
    const opfPath = rf.getAttribute('full-path');
    const ofile = zip.file(opfPath);
    if (!ofile) throw new Error('EPUB 缺少 OPF 文件');
    const odoc = new DOMParser().parseFromString(await ofile.async('string'), 'application/xml');
    const titleEl = odoc.getElementsByTagName('dc:title')[0];
    const creatorEl = odoc.getElementsByTagName('dc:creator')[0];
    const bookTitle = (titleEl && titleEl.textContent || entry.name).trim();
    const author = (creatorEl && creatorEl.textContent || '').trim();
    const opfDir = zipDir(opfPath);
    const manifest = {};
    const items = odoc.getElementsByTagName('item');
    for (let i = 0; i < items.length; i++) manifest[items[i].getAttribute('id')] = { href: items[i].getAttribute('href'), type: items[i].getAttribute('media-type') || '' };
    const refs = odoc.getElementsByTagName('itemref');
    const spine = [];
    for (let i = 0; i < refs.length; i++) { const it = manifest[refs[i].getAttribute('idref')]; if (it) spine.push(it); }
    if (!spine.length) throw new Error('EPUB 中没有可读章节');

    const MAX_CH = 80;
    const chapters = [];
    for (let ci = 0; ci < Math.min(spine.length, MAX_CH); ci++) {
      const item = spine[ci];
      if (item.type && item.type.indexOf('html') < 0 && item.type.indexOf('xml') < 0) continue;
      const path = zipResolve(opfDir, item.href);
      const zf = zip.file(path);
      if (!zf) continue;
      let html = '';
      try { html = await zf.async('string'); } catch (e) { continue; }
      check(token);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const h = doc.querySelector('h1,h2,h3');
      let label = (h && h.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) || ('第 ' + (chapters.length + 1) + ' 节');
      const images = Array.prototype.slice.call(doc.querySelectorAll('img, image'));
      for (const im of images) {
        let src = im.getAttribute('src') || im.getAttribute('xlink:href') || im.getAttribute('href') || '';
        if (!src) continue;
        if (/^(https?:|data:)/i.test(src)) continue;
        const ip = zipResolve(zipDir(path), src);
        const zimg = zip.file(ip);
        if (zimg) {
          try {
            const b64 = await zimg.async('base64');
            const ext = (ip.split('.').pop() || '').toLowerCase();
            const mime = ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : ext === 'svg' ? 'image/svg+xml' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
            const url = 'data:' + mime + ';base64,' + b64;
            if (im.tagName.toLowerCase() === 'image') { im.setAttribute('href', url); im.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', url); }
            else im.setAttribute('src', url);
          } catch (e) {}
        } else { im.removeAttribute('src'); im.removeAttribute('href'); }
      }
      check(token);
      const clean = window.DOMPurify.sanitize(doc.body ? doc.body.innerHTML : html, { ADD_TAGS: ['svg', 'image'], ADD_ATTR: ['xlink:href', 'href'] });
      chapters.push({ label: label, html: clean });
    }
    if (!chapters.length) throw new Error('EPUB 中没有可提取的章节');
    opts.setExtra(' · ' + bookTitle + (author ? ' · ' + author : '') + ' · ' + spine.length + ' 章');

    body.innerHTML =
      '<div class="epub-shell pv-scroll"><div class="epub-wrap">' +
        '<div class="epub-head pv-anim">' +
          '<div class="epub-cover"><svg class="ic"><use href="#i-doc"/></svg></div>' +
          '<div class="epub-info"><div class="epub-title">' + esc(bookTitle) + '</div>' +
          '<div class="epub-author">' + esc(author || '佚名') + ' · ' + spine.length + ' 章' + (spine.length > MAX_CH ? '（预览前 ' + MAX_CH + ' 章）' : '') + '</div></div>' +
        '</div>' +
        '<div class="epub-toc">' + chapters.map(function (c, i) { return '<button class="epub-toc-btn" data-ch="' + i + '">' + esc(c.label) + '</button>'; }).join('') + '</div>' +
        '<div class="epub-body rich">' + chapters.map(function (c, i) { return '<section class="epub-ch" id="epub-ch-' + i + '"><div class="epub-ch-no">' + String(i + 1).padStart(2, '0') + '</div>' + c.html + '</section>'; }).join('') + '</div>' +
      '</div></div>';
    body.querySelectorAll('.epub-toc-btn').forEach(function (b) {
      b.addEventListener('click', function () {
        const sec = body.querySelector('#epub-ch-' + b.getAttribute('data-ch'));
        if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });
  }

  /* ------------------------- OFD 版式文档 ------------------------- */
  function xmlLocal(node, local) {
    if (!node) return null;
    const arr = node.getElementsByTagName('*');
    const l = String(local).toLowerCase();
    for (let i = 0; i < arr.length; i++) {
      const el = arr[i];
      if ((el.localName || el.nodeName.split(':').pop() || '').toLowerCase() === l) return el;
    }
    return null;
  }
  function xmlLocalAll(node, local) {
    const out = [];
    if (!node) return out;
    const arr = node.getElementsByTagName('*');
    const l = String(local).toLowerCase();
    for (let i = 0; i < arr.length; i++) {
      const el = arr[i];
      if ((el.localName || el.nodeName.split(':').pop() || '').toLowerCase() === l) out.push(el);
    }
    return out;
  }
  function xmlAttr(el, name) {
    if (!el) return '';
    if (el.hasAttribute && el.hasAttribute(name)) return el.getAttribute(name);
    const attrs = el.attributes || [];
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs[i];
      if ((a.localName || a.name.split(':').pop()) === name) return a.value;
    }
    return '';
  }
  function parseOfdBox(s) {
    const a = String(s || '').trim().split(/\s+/).map(Number);
    if (a.length < 4 || !a.slice(0, 4).every(Number.isFinite)) return null;
    return a.slice(0, 4);
  }
  function parseOfdColor(str) {
    if (!str) return '#1b1b19';
    const a = String(str).trim().split(/\s+/).map(parseFloat);
    if (a.length >= 3 && a.slice(0, 3).every(Number.isFinite)) {
      let r = a[0], g = a[1], b = a[2];
      const m = Math.max(r, g, b);
      if (m <= 1.0001) { r *= 255; g *= 255; b *= 255; }
      return 'rgb(' + Math.round(clamp(r, 0, 255)) + ',' + Math.round(clamp(g, 0, 255)) + ',' + Math.round(clamp(b, 0, 255)) + ')';
    }
    return '#1b1b19';
  }

  async function renderOfd(entry, body, token, opts) {
    setVeilText(body, '正在解析 OFD 版式文档…');
    const res = await omni.readBuffer(entry.path, { maxBytes: 400 * 1024 * 1024 });
    check(token);
    let zip;
    try { zip = await JSZip.loadAsync(toAB(res.data)); } catch (e) { throw new Error('OFD 解析失败：不是有效的 OFD 容器'); }
    check(token);
    function parseXml(text) {
      const d = new DOMParser().parseFromString(text, 'application/xml');
      if (d.getElementsByTagName('parsererror').length) throw new Error('OFD XML 损坏');
      return d;
    }
    let ofdFile = zip.file('OFD.xml');
    if (!ofdFile) { const k = Object.keys(zip.files).find(function (n) { return /(^|\/)ofd\.xml$/i.test(n); }); if (k) ofdFile = zip.file(k); }
    if (!ofdFile) throw new Error('不是有效的 OFD：缺少 OFD.xml');
    const ofdDoc = parseXml(await ofdFile.async('string'));
    let docRoot = ((xmlLocal(ofdDoc, 'DocRoot') || {}).textContent || '').trim().replace(/^\/+/, '');
    if (!docRoot) {
      const cand = Object.keys(zip.files).find(function (k) { return /Document\.xml$/i.test(k) && !/Res\//i.test(k); });
      if (cand) docRoot = cand;
    }
    let docFile = zip.file(docRoot);
    if (!docFile) docFile = zip.file('Doc_0/Document.xml');
    if (!docFile) throw new Error('OFD 缺少 Document.xml');
    docRoot = docFile.name || docRoot;
    const docDir = zipDir(docRoot);
    const docXml = parseXml(await docFile.async('string'));
    const docInfo = xmlLocal(docXml, 'DocInfo');
    const docTitle = ((xmlLocal(docInfo || docXml, 'DocTitle') || {}).textContent || '').trim();

    const pageLocs = [];
    for (const pe of xmlLocalAll(docXml, 'Page')) {
      const base = xmlAttr(pe, 'BaseLoc');
      if (base) pageLocs.push(zipResolve(docDir, base));
    }
    if (!pageLocs.length) {
      const keys = Object.keys(zip.files).filter(function (k) { return /Pages\/[^/]+Content\.xml$/i.test(k) || /Pages\/Page_\d+\/Content\.xml$/i.test(k); }).sort();
      for (const k of keys) pageLocs.push(k);
    }
    if (!pageLocs.length) throw new Error('OFD 中没有找到页面内容');

    // 资源表（DocumentRes / PublicRes）
    const resMap = {};
    const resXmlKeys = Object.keys(zip.files).filter(function (k) { return /\.xml$/i.test(k) && !zip.files[k].dir && (/(^|\/)[A-Za-z0-9_]*Res\.xml$/i.test(k) || /Res\//i.test(k)); });
    for (const k of resXmlKeys) {
      let rd; try { rd = parseXml(await zip.file(k).async('string')); } catch (e) { continue; }
      for (const mm of xmlLocalAll(rd, 'MultiMedia')) {
        const id = xmlAttr(mm, 'ID'), mf = xmlAttr(mm, 'MediaFile');
        if (!id || !mf) continue;
        let p = zipResolve(zipDir(k), mf);
        if (!zip.file(p)) {
          const found = Object.keys(zip.files).find(function (kk) { return kk.toLowerCase().endsWith('/' + mf.toLowerCase()) || kk.toLowerCase() === mf.toLowerCase(); });
          if (found) p = found;
        }
        resMap[id] = p;
      }
    }
    let defBox = null;
    const area0 = xmlLocal(xmlLocal(docXml, 'CommonData') || docXml, 'PageArea');
    if (area0) { const pb = xmlLocal(area0, 'PhysicalBox'); if (pb) defBox = parseOfdBox(pb.textContent); }

    const imgUrlCache = {};
    async function resUrl(id) {
      if (imgUrlCache[id] !== undefined) return imgUrlCache[id];
      const path = resMap[id];
      const zf = path ? zip.file(path) : null;
      if (!zf) { imgUrlCache[id] = ''; return ''; }
      try {
        const b64 = await zf.async('base64');
        const ext = (path.split('.').pop() || '').toLowerCase();
        const mime = ext === 'png' ? 'image/png' : ext === 'gif' ? 'image/gif' : ext === 'svg' ? 'image/svg+xml' : ext === 'bmp' ? 'image/bmp' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
        imgUrlCache[id] = 'data:' + mime + ';base64,' + b64;
      } catch (e) { imgUrlCache[id] = ''; }
      return imgUrlCache[id];
    }

    const MAX_PAGES = 60;
    const pagesHtml = [];
    for (let pi = 0; pi < Math.min(pageLocs.length, MAX_PAGES); pi++) {
      let pdoc;
      try { pdoc = parseXml(await zip.file(pageLocs[pi]).async('string')); }
      catch (e) { pagesHtml.push('<div class="ofd-page ofd-empty">第 ' + (pi + 1) + ' 页解析失败</div>'); continue; }
      const pageEl = xmlLocal(pdoc, 'Page') || pdoc.documentElement;
      let box = defBox;
      const area = xmlLocal(pageEl, 'Area');
      if (area) { const pb = xmlLocal(area, 'PhysicalBox'); if (pb) { const b = parseOfdBox(pb.textContent); if (b) box = b; } }
      if (!box) box = [0, 0, 210, 297];
      const pw = Math.max(10, box[2]), ph = Math.max(10, box[3]);
      const PW = Math.max(420, Math.min(840, (body.clientWidth || 900) - 76)), unit = PW / pw, PH = Math.round(ph * unit);
      const pageDiv = document.createElement('div');
      pageDiv.className = 'ofd-page';
      pageDiv.style.width = PW + 'px'; pageDiv.style.height = PH + 'px';
      const inner = document.createElement('div');
      inner.className = 'ofd-inner';
      pageDiv.appendChild(inner);
      const ox = box[0] || 0, oy = box[1] || 0;

      for (const to of xmlLocalAll(pageEl, 'TextObject')) {
        const codes = xmlLocalAll(to, 'TextCode');
        if (!codes.length) continue;
        const size = parseFloat(xmlAttr(to, 'Size')) || 3.5;
        const color = parseOfdColor(xmlAttr(to, 'Color'));
        const bnd = parseOfdBox(xmlAttr(to, 'Boundary'));
        const weight = parseInt(xmlAttr(to, 'FontWeight') || xmlAttr(to, 'Weight') || '0', 10);
        for (const tc of codes) {
          const txt = (tc.textContent || '').replace(/\r/g, '');
          if (!txt.trim()) continue;
          let x = parseFloat(xmlAttr(tc, 'X')), y = parseFloat(xmlAttr(tc, 'Y'));
          if (!Number.isFinite(x) && bnd) x = bnd[0];
          if (!Number.isFinite(y) && bnd) y = bnd[1];
          if (!Number.isFinite(x)) x = 0;
          if (!Number.isFinite(y)) y = 0;
          const sp = document.createElement('div');
          sp.className = 'ofd-el ofd-text';
          sp.style.left = ((x - ox) * unit) + 'px';
          sp.style.top = ((y - oy) * unit) + 'px';
          sp.style.fontSize = Math.max(6, size * unit) + 'px';
          sp.style.color = color;
          if (weight >= 600) sp.style.fontWeight = '700';
          if (txt.indexOf('\n') >= 0) sp.style.whiteSpace = 'pre';
          sp.textContent = txt;
          inner.appendChild(sp);
        }
      }
      for (const io of xmlLocalAll(pageEl, 'ImageObject')) {
        const rid = xmlAttr(io, 'ResourceID');
        const bnd = parseOfdBox(xmlAttr(io, 'Boundary'));
        if (!bnd) continue;
        const url = await resUrl(rid);
        if (!url) continue;
        const img = document.createElement('img');
        img.className = 'ofd-el ofd-img';
        img.src = url; img.alt = '';
        img.style.left = ((bnd[0] - ox) * unit) + 'px';
        img.style.top = ((bnd[1] - oy) * unit) + 'px';
        img.style.width = Math.max(1, bnd[2] * unit) + 'px';
        img.style.height = Math.max(1, bnd[3] * unit) + 'px';
        inner.appendChild(img);
      }
      if (!inner.children.length) inner.innerHTML = '<div class="ofd-blank">此页没有可提取的文字或图片（可能是矢量路径或扫描页）</div>';
      pagesHtml.push(pageDiv.outerHTML);
    }

    opts.setExtra(' · ' + pageLocs.length + ' 页' + (docTitle ? ' · ' + docTitle : '') + (pageLocs.length > MAX_PAGES ? '（预览前 ' + MAX_PAGES + ' 页）' : ''));
    body.innerHTML =
      '<div class="ofd-shell pv-scroll">' +
        (docTitle ? '<div class="ofd-doc-head"><span class="ofd-tag">OFD</span><span class="ofd-doc-title">' + esc(docTitle) + '</span><span class="ofd-doc-sub">' + pageLocs.length + ' 页 · 固定版式文档</span></div>' : '') +
        '<div class="ofd-pages">' + pagesHtml.map(function (h, i) {
          return '<div class="ofd-page-wrap"><div class="ofd-pageno">第 ' + (i + 1) + ' 页 / 共 ' + pageLocs.length + ' 页</div>' + h + '</div>';
        }).join('') + '</div>' +
        (pageLocs.length > MAX_PAGES ? '<div class="ofd-more">仅预览前 ' + MAX_PAGES + ' 页，完整内容请用系统程序打开</div>' : '') +
      '</div>';
  }

  /* ------------------------- FB2 电子书 ------------------------- */
  function fb2Inner(node, binaries) {
    let out = '';
    const kids = node.childNodes || [];
    for (let i = 0; i < kids.length; i++) {
      const n = kids[i];
      if (n.nodeType === 3) { out += esc(n.nodeValue); continue; }
      if (n.nodeType !== 1) continue;
      const name = (n.localName || n.nodeName.split(':').pop() || '').toLowerCase();
      if (name === 'image') {
        const href = xmlAttr(n, 'href') || xmlAttr(n, 'src');
        const id = String(href || '').replace(/^#/, '');
        const b = binaries[id];
        if (b) out += '<img class="fb2-img" src="data:' + b.type + ';base64,' + b.data + '" alt="">';
        continue;
      }
      if (name === 'empty-line') { out += '<br>'; continue; }
      const inner = fb2Inner(n, binaries);
      if (name === 'section') out += '<section>' + inner + '</section>';
      else if (name === 'title') out += '<h2>' + inner + '</h2>';
      else if (name === 'subtitle') out += '<h3>' + inner + '</h3>';
      else if (name === 'p') out += '<p>' + inner + '</p>';
      else if (name === 'v') out += '<p class="fb2-v">' + inner + '</p>';
      else if (name === 'emphasis') out += '<em>' + inner + '</em>';
      else if (name === 'strong') out += '<strong>' + inner + '</strong>';
      else if (name === 'strikethrough') out += '<s>' + inner + '</s>';
      else if (name === 'code') out += '<code>' + inner + '</code>';
      else if (name === 'sup') out += '<sup>' + inner + '</sup>';
      else if (name === 'sub') out += '<sub>' + inner + '</sub>';
      else if (name === 'a') out += '<span class="fb2-link">' + inner + '</span>';
      else if (name === 'cite') out += '<blockquote>' + inner + '</blockquote>';
      else if (name === 'epigraph') out += '<blockquote class="fb2-epigraph">' + inner + '</blockquote>';
      else if (name === 'poem') out += '<div class="fb2-poem">' + inner + '</div>';
      else if (name === 'stanza') out += '<div class="fb2-stanza">' + inner + '</div>';
      else if (name === 'text-author') out += '<div class="fb2-author">' + inner + '</div>';
      else if (name === 'table') out += '<table>' + inner + '</table>';
      else if (name === 'tr') out += '<tr>' + inner + '</tr>';
      else if (name === 'td' || name === 'th') out += '<' + name + '>' + inner + '</' + name + '>';
      else out += inner;
    }
    return out;
  }

  async function renderFb2(entry, body, token, opts) {
    setVeilText(body, '正在解析 FB2 电子书…');
    const res = await omni.readText(entry.path);
    check(token);
    const doc = new DOMParser().parseFromString(res.text, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('FB2 解析失败：XML 格式无效');
    const ti = xmlLocal(doc, 'title-info');
    const bookTitle = ((xmlLocal(ti || doc, 'book-title') || {}).textContent || '').trim() || entry.name.replace(/\.fb2$/i, '');
    const authors = xmlLocalAll(ti, 'author').map(function (a) {
      return ['first-name', 'middle-name', 'last-name'].map(function (n) { return ((xmlLocal(a, n) || {}).textContent || '').trim(); }).filter(Boolean).join(' ');
    }).filter(Boolean).join('、');
    const binaries = {};
    for (const b of xmlLocalAll(doc, 'binary')) {
      const id = xmlAttr(b, 'id');
      let ct = (xmlAttr(b, 'content-type') || 'image/jpeg').toLowerCase();
      if (!/^image\/(png|jpeg|jpg|gif|webp|svg\+xml)$/.test(ct)) ct = 'image/jpeg';
      if (id) binaries[id] = { type: ct, data: (b.textContent || '').replace(/\s+/g, '') };
    }
    const bodies = xmlLocalAll(doc, 'body');
    const html = bodies.map(function (b) { return fb2Inner(b, binaries); }).join('');
    if (!html.trim()) throw new Error('FB2 中没有可显示的正文');
    opts.setExtra(' · ' + bookTitle + (authors ? ' · ' + authors : '') + ' · FB2');
    body.innerHTML =
      '<div class="fb2-shell pv-scroll"><div class="fb2-wrap">' +
        '<div class="fb2-head pv-anim">' +
          '<div class="fb2-cover">FB2</div>' +
          '<div><div class="fb2-title">' + esc(bookTitle) + '</div><div class="fb2-author">' + esc(authors || '佚名') + ' · FictionBook</div></div>' +
        '</div>' +
        '<article class="fb2-body rich">' + html + '</article>' +
      '</div></div>';
  }

  /* ------------------------- 图片查看器 ------------------------- */
  function openImageStage(body, opts, cfg) {
    const stage = document.createElement('div');
    stage.className = 'img-stage';
    stage.innerHTML =
      '<div class="img-canvas"></div>' +
      '<div class="img-top-left"></div>' +
      '<div class="img-top-right"></div>' +
      '<div class="img-toolbar">' +
        '<button class="icon-btn" data-img="out" title="缩小（滚轮）"><svg class="ic"><use href="#i-zoom-out"/></svg></button>' +
        '<span class="zoom-val">100%</span>' +
        '<button class="icon-btn" data-img="in" title="放大（滚轮）"><svg class="ic"><use href="#i-zoom-in"/></svg></button>' +
        '<button class="icon-btn" data-img="fit" title="适应窗口（双击）"><svg class="ic"><use href="#i-fit"/></svg></button>' +
        '<button class="icon-btn" data-img="one" title="原始尺寸 1:1" style="font-size:10.5px;font-weight:700">1:1</button>' +
        (cfg.onEdit ? '<div class="vsep"></div><button class="icon-btn" data-img="edit" title="编辑图片（旋转 / 翻转 / 光色调整）"><svg class="ic"><use href="#i-settings"/></svg></button>' : '') +
        '<div class="vsep"></div>' +
        '<button class="icon-btn" data-img="rot" title="旋转 90°"><svg class="ic"><use href="#i-rotate"/></svg></button>' +
        '<button class="icon-btn" data-img="full" title="全屏查看（空格）"><svg class="ic"><use href="#i-fullscreen"/></svg></button>' +
      '</div>';
    const canvasBox = stage.querySelector('.img-canvas');
    const tl = stage.querySelector('.img-top-left');
    const tr = stage.querySelector('.img-top-right');
    const zoomVal = stage.querySelector('.zoom-val');
    const infoChip = document.createElement('span');
    infoChip.className = 'img-chip';
    tr.appendChild(infoChip);

    let target = null, zoom = 1, rot = 0, tx = 0, ty = 0, oneZoom = 1, nw = 0, nh = 0;
    let videoEl = null, liveBtn = null, liveFormatChip = null, liveCfg = null;

    function apply() {
      if (target) target.style.transform = 'translate(' + tx + 'px,' + ty + 'px) scale(' + zoom + ') rotate(' + rot + 'deg)';
      zoomVal.textContent = Math.round(zoom * 100) + '%';
    }
    function reset() { zoom = 1; rot = 0; tx = 0; ty = 0; apply(); }
    function refreshInfo() {
      const dims = (nw && nh) ? (nw + ' × ' + nh + ' px') : '';
      infoChip.textContent = dims + (cfg.sizeText ? (dims ? ' · ' : '') + cfg.sizeText : '');
      const dispW = target ? target.clientWidth : 0;
      oneZoom = (nw && dispW) ? Math.max(1, nw / dispW) : 1;
    }
    function setContent(el, w, h) {
      canvasBox.innerHTML = '';
      target = el;
      el.draggable = false;
      nw = w || 0; nh = h || 0;
      canvasBox.appendChild(el);
      reset();
      requestAnimationFrame(refreshInfo);
    }

    if (cfg.src) {
      const img = new Image();
      img.alt = '';
      if (cfg.plain) img.className = 'plain';
      img.decoding = 'async';
      img.onload = function () {
        nw = img.naturalWidth || cfg.width || 0;
        nh = img.naturalHeight || cfg.height || 0;
        refreshInfo();
      };
      img.onerror = function () { if (cfg.onError) cfg.onError(); };
      img.src = cfg.src;
      setContent(img, cfg.width || 0, cfg.height || 0);
    } else if (cfg.element) {
      setContent(cfg.element, cfg.width || cfg.element.width || 0, cfg.height || cfg.element.height || 0);
    }

    if (cfg.badge) {
      const chip = document.createElement('span');
      chip.className = 'img-chip'; chip.textContent = cfg.badge;
      tl.appendChild(chip);
    }

    function liveExtraText(live) {
      if (!live) return '';
      return ' · ' + (live.label || '实况照片') + (live.format ? ' · ' + live.format : '');
    }
    function updateLiveControls() {
      if (!liveBtn || !liveCfg) return;
      const playing = !!videoEl;
      liveBtn.classList.toggle('on', playing);
      liveBtn.title = (playing ? '停止播放' : '播放') + (liveCfg.label || '实况照片') + (liveCfg.format ? '（' + liveCfg.format + '）' : '');
      liveBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
      liveBtn.innerHTML = '<span class="live-dot"></span><span class="live-label">' + esc(liveCfg.label || '实况照片') + '</span><span class="live-act">' + (playing ? '停止' : '播放') + '</span>';
      if (liveCfg.format) {
        if (!liveFormatChip) { liveFormatChip = document.createElement('span'); liveFormatChip.className = 'img-chip live-format-chip'; tl.appendChild(liveFormatChip); }
        liveFormatChip.textContent = liveCfg.format;
      } else if (liveFormatChip) { liveFormatChip.remove(); liveFormatChip = null; }
    }
    function stopLive() {
      if (!videoEl) { updateLiveControls(); return; }
      const v = videoEl; videoEl = null;
      try { v.pause(); } catch (e) {}
      try { v.removeAttribute('src'); if (typeof v.load === 'function') v.load(); } catch (e) {}
      try { v.remove(); } catch (e) {}
      stage.classList.remove('live-playing');
      updateLiveControls();
    }
    function playLive() {
      if (!liveCfg || !liveCfg.url) return;
      stopLive();
      const v = document.createElement('video');
      videoEl = v;
      v.className = 'live-video';
      v.src = liveCfg.url;
      v.loop = false; v.autoplay = true; v.playsInline = true; v.muted = false; v.controls = false;
      v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
      v.preload = 'auto';
      let failed = false;
      function fail() {
        if (failed) return; failed = true;
        if (videoEl === v) {
          const lv = liveCfg;
          stopLive();
          toast('当前环境无法解码' + (lv.label || '实况') + '视频（可能是 HEVC 编码），已保留静态画面');
        }
      }
      v.addEventListener('error', fail);
      v.addEventListener('ended', function () { if (videoEl === v) stopLive(); });
      v.addEventListener('click', function (e) { e.stopPropagation(); if (videoEl === v) stopLive(); });
      stage.appendChild(v);
      stage.classList.add('live-playing');
      updateLiveControls();
      const p = v.play();
      if (p && p.catch) p.catch(function (err) {
        if (videoEl !== v) return;
        if (err && (err.name === 'NotSupportedError' || v.error)) fail();
      });
    }
    function toggleLive() { if (videoEl) stopLive(); else playLive(); }
    function setLive(live) {
      if (videoEl) stopLive();
      liveCfg = live || null;
      if (!liveCfg) {
        if (liveBtn) { liveBtn.remove(); liveBtn = null; }
        if (liveFormatChip) { liveFormatChip.remove(); liveFormatChip = null; }
        return;
      }
      if (!liveBtn) {
        liveBtn = document.createElement('button');
        liveBtn.className = 'live-btn';
        liveBtn.type = 'button';
        liveBtn.addEventListener('click', toggleLive);
        tl.appendChild(liveBtn);
      }
      updateLiveControls();
    }
    onCleanup(function () {
      if (!videoEl) return;
      const v = videoEl; videoEl = null;
      try { v.pause(); } catch (e) {}
      try { v.remove(); } catch (e) {}
    });
    if (cfg.live) setLive(cfg.live);

    // 控件
    stage.querySelectorAll('[data-img]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        const act = btn.getAttribute('data-img');
        if (act === 'edit') { if (cfg.onEdit) cfg.onEdit(); return; }
        if (act === 'in') zoom = clamp(zoom * 1.25, 0.05, 30);
        else if (act === 'out') zoom = clamp(zoom / 1.25, 0.05, 30);
        else if (act === 'fit') { reset(); return; }
        else if (act === 'one') { zoom = oneZoom; tx = ty = 0; }
        else if (act === 'rot') rot = (rot + 90) % 360;
        else if (act === 'full') {
          let src = cfg.src || (nw && nh && target ? target.toDataURL('image/png') : null);
          if (opts.openLightbox) opts.openLightbox(cfg.lbEntry || null, src);
          return;
        }
        apply();
      });
    });
    stage.addEventListener('wheel', function (e) {
      if (e.target.closest('.img-toolbar')) return;
      e.preventDefault();
      zoom = clamp(zoom * Math.exp(-e.deltaY * 0.0014), 0.05, 30);
      apply();
    }, { passive: false });
    let dragging = false, sx = 0, sy = 0, stx = 0, sty = 0;
    canvasBox.addEventListener('pointerdown', function (e) {
      if (e.button !== 0 || zoom <= 1.001) return;
      dragging = true; sx = e.clientX; sy = e.clientY; stx = tx; sty = ty;
      canvasBox.classList.add('grabbing');
      try { canvasBox.setPointerCapture(e.pointerId); } catch (err) {}
    });
    canvasBox.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      tx = stx + (e.clientX - sx); ty = sty + (e.clientY - sy); apply();
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      canvasBox.addEventListener(ev, function () { dragging = false; canvasBox.classList.remove('grabbing'); });
    });
    canvasBox.addEventListener('dblclick', function () {
      if (Math.abs(zoom - 1) < 0.01) { zoom = Math.min(Math.max(2, Math.min(oneZoom, 4)), 4); tx = ty = 0; }
      else { zoom = 1; tx = ty = 0; rot = rot; }
      apply();
    });

    body.appendChild(stage);
    return { stage: stage, setContent: setContent, reset: reset, refreshInfo: refreshInfo, topLeft: tl, setLive: setLive, stopLive: stopLive };
  }

  /* ------------------------- Live Photo / 动态照片 ------------------------- */
  function pairLiveInfo(live) {
    if (!live || !live.url) return null;
    const V = (window.LivePhoto && window.LivePhoto.VENDORS) || {};
    const v = V[live.vendor] || null;
    return {
      url: live.url,
      label: live.label || (v && v.label) || '实况照片',
      vendor: live.vendor || 'apple',
      vendorName: live.vendorName || (v && v.name) || '',
      format: live.format || '实况视频',
      pair: true,
      name: live.name || '',
      path: live.path || ''
    };
  }
  function liveMetaExtra(live) {
    if (!live) return '';
    return ' · ' + (live.label || '实况照片') + (live.format ? ' · ' + live.format : '');
  }
  function makeEmbeddedLive(u, info) {
    const mime = info.mime || 'video/mp4';
    const url = addBlob(URL.createObjectURL(new Blob([u.slice(info.start, info.end)], { type: mime })));
    return {
      url: url, label: info.label, vendor: info.vendor, vendorName: info.vendorName,
      format: info.format, motion: true, mime: mime, offset: info.offset, length: info.length
    };
  }
  function detectEmbeddedLive(u, entry) {
    if (!window.LivePhoto || typeof window.LivePhoto.detect !== 'function') return null;
    try { return window.LivePhoto.detect(u, entry.ext, entry.name); } catch (e) { return null; }
  }

  /* 动态照片轻量预检：普通大图只读首尾小块，避免为了扫描内嵌视频把整张几十 MB 的 JPEG/AVIF 搬进渲染进程 */
  const LIVE_SCAN_SMALL = 1536 * 1024;
  const LIVE_PROBE_HEAD = 256 * 1024;
  const LIVE_PROBE_TAIL = 1024 * 1024;
  const LIVE_HEAD_MARK = /MotionPhoto|MicroVideo|MicroVideoOffset|GCamera|Container:Directory|Item:Semantic|opcamera|mzcamera|vcamera/i;
  const LIVE_TAIL_MARK = /SEFT|SEFH|cameralbum!|ftyp|moov|mdat/i;
  let latin1Decoder = null;
  function latin1Text(u) {
    try {
      if (!latin1Decoder) latin1Decoder = new TextDecoder('latin1');
      return latin1Decoder.decode(u);
    } catch (e) {
      let out = '';
      for (let i = 0; i < u.length; i += 8192) out += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
      return out;
    }
  }
  async function embeddedLiveMayExist(entry, token) {
    const size = Number(entry.size) || 0;
    if (size <= 32 * 1024 || entry._virtual) return false;
    if (size <= LIVE_SCAN_SMALL) return true;
    try {
      const tailStart = Math.max(0, size - LIVE_PROBE_TAIL);
      const got = await Promise.all([
        omni.readBuffer(entry.path, { maxBytes: LIVE_PROBE_HEAD }),
        omni.readBuffer(entry.path, { start: tailStart, maxBytes: LIVE_PROBE_TAIL })
      ]);
      check(token);
      if (LIVE_HEAD_MARK.test(latin1Text(u8(got[0].data)))) return true;
      if (LIVE_TAIL_MARK.test(latin1Text(u8(got[1].data)))) return true;
      return false;
    } catch (e) {
      if (e && e.cancelled) throw e;
      return true; // 预检失败时退回原来的完整扫描路径
    }
  }

  async function renderImage(entry, body, token, opts) {
    const isSvg = entry.ext === 'svg';
    const ext = String(entry.ext || '').toLowerCase();
    const isAvif = ext === 'avif';
    let live = pairLiveInfo(entry.live);
    let src = entry.url;
    const imgEditable = !isSvg && !entry._virtual && window.AstroEdit && window.AstroEdit.canEditImage && window.AstroEdit.canEditImage(entry);

    // AVIF 主图也可能内嵌 MP4：先轻量预检，确认有动态照片线索才读整文件，显示时裁出主图部分
    if (!live && isAvif && entry.size > 32 * 1024 && entry.size < 300 * 1024 * 1024) {
      try {
        if (await embeddedLiveMayExist(entry, token)) {
          const res = await omni.readBuffer(entry.path, { maxBytes: 300 * 1024 * 1024 });
          check(token);
          const u = u8(res.data);
          const info = detectEmbeddedLive(u, entry);
          if (info) {
            const imgBlob = new Blob([u.slice(0, info.imageEnd || info.start)], { type: 'image/avif' });
            src = addBlob(URL.createObjectURL(imgBlob));
            live = makeEmbeddedLive(u, info);
          }
        }
      } catch (e) { if (e && e.cancelled) throw e; }
    }

    function updateExtra() {
      opts.setExtra((imgEditable ? ' · 可编辑图片' : '') + liveMetaExtra(live));
    }
    updateExtra();
    body.innerHTML = '';
    const stage = openImageStage(body, opts, {
      src: src, plain: isSvg, sizeText: fmtSize(entry.size), live: live,
      lbEntry: entry,
      onEdit: imgEditable ? function () {
        window.AstroEdit.openImageEditor(entry, body, token, opts, editApi).catch(function (e) { toast('无法进入图片编辑：' + ((e && e.message) || e)); });
      } : null,
      onError: function () { throw new Error('图片解码失败，可能文件已损坏'); }
    });
    check(token);

    // JPEG / 动态照片：先显示静态画面，再在后台轻量预检并扫描内嵌视频（不阻塞首屏）；普通大图不整文件搬运
    if (!live && /^(jpg|jpeg|jfif|pjpeg|pjp)$/i.test(ext) && entry.size > 32 * 1024 && entry.size < 300 * 1024 * 1024) {
      (async function () {
        try {
          if (!(await embeddedLiveMayExist(entry, token))) return;
          const res = await omni.readBuffer(entry.path, { maxBytes: 300 * 1024 * 1024 });
          if (!alive(token)) return;
          const u = u8(res.data);
          const info = detectEmbeddedLive(u, entry);
          if (!info || !alive(token)) return;
          const lv = makeEmbeddedLive(u, info);
          if (!alive(token)) return;
          live = lv;
          stage.setLive(lv);
          updateExtra();
          if (opts.setLiveBadge) opts.setLiveBadge(lv.label);
        } catch (e) { /* 扫描失败不影响静态图显示 */ }
      })();
    }
  }

  /* ------------------------- HEIC ------------------------- */
  async function renderHeic(entry, body, token, opts) {
    setVeilText(body, '正在解码 HEIC / HEIF 图片…');
    const res = await omni.readBuffer(entry.path, { maxBytes: 400 * 1024 * 1024 });
    check(token);
    const u = u8(res.data);
    let live = pairLiveInfo(entry.live);
    let imgBytes = u;
    if (!live) {
      const info = detectEmbeddedLive(u, entry);
      if (info) {
        imgBytes = u.slice(0, info.imageEnd || info.start);
        live = makeEmbeddedLive(u, info);
      }
    }
    const blob = new Blob([imgBytes], { type: 'image/heic' });
    let out;
    try {
      if (!window.heic2any) throw new Error('解码组件未加载');
      out = await window.heic2any({ blob: blob, toType: 'image/jpeg', quality: 0.93 });
    } catch (e) {
      throw new Error('HEIC 解码失败：' + ((e && e.message) || e) + '。可尝试更新系统 HEIF 扩展，或用系统默认程序打开。');
    }
    check(token);
    if (Array.isArray(out)) out = out[0];
    const url = addBlob(URL.createObjectURL(out));
    body.innerHTML = '';
    openImageStage(body, opts, {
      src: url, sizeText: fmtSize(entry.size), badge: 'HEIC → JPEG', live: live,
      lbEntry: entry, overrideSrc: url,
      onError: function () { toast('HEIC 解码结果无法显示'); }
    });
    opts.setExtra(liveMetaExtra(live) + ' · 已转为 JPEG 显示');
    if (live && live.motion && opts.setLiveBadge) opts.setLiveBadge(live.label);
  }

  /* ------------------------- Apple LIVP 包 ------------------------- */
  async function renderLivp(entry, body, token, opts) {
    setVeilText(body, '正在解包 Apple Live Photo（LIVP）…');
    const res = await omni.readBuffer(entry.path, { maxBytes: 400 * 1024 * 1024 });
    check(token);
    if (!window.JSZip) throw new Error('压缩组件未加载');
    let zip;
    try { zip = await window.JSZip.loadAsync(toAB(res.data)); } catch (e) {
      throw new Error('LIVP 解析失败：不是有效的 Live Photo 压缩包');
    }
    const all = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; });
    function fsize(n) { const d = zip.files[n]._data || {}; return d.uncompressedSize || 0; }
    const imgCands = all.filter(function (n) { return /\.(heic|heif|hif|jpg|jpeg|png|avif|webp)$/i.test(n); }).sort(function (a, b) { return fsize(b) - fsize(a); });
    const vidCands = all.filter(function (n) { return /\.(mov|mp4|m4v)$/i.test(n); }).sort(function (a, b) { return fsize(b) - fsize(a); });
    if (!imgCands.length) throw new Error('LIVP 包中没有可显示的静态图');
    const imgName = imgCands[0];
    const imgExt = (imgName.split('.').pop() || '').toLowerCase();
    const imgBytes = await zip.file(imgName).async('uint8array');
    check(token);
    let imageBlob, badge;
    if (/^(heic|heif|hif)$/.test(imgExt)) {
      if (!window.heic2any && window.OmniLibs) { try { await window.OmniLibs.load('heic2any'); } catch (e) {} }
      check(token);
      let out;
      try {
        if (!window.heic2any) throw new Error('解码组件未加载');
        out = await window.heic2any({ blob: new Blob([imgBytes], { type: 'image/heic' }), toType: 'image/jpeg', quality: 0.93 });
      } catch (e) {
        throw new Error('LIVP 中的 HEIC 主图解码失败：' + ((e && e.message) || e));
      }
      check(token);
      if (Array.isArray(out)) out = out[0];
      imageBlob = out; badge = 'LIVP · HEIC → JPEG';
    } else {
      const mime = imgExt === 'png' ? 'image/png' : imgExt === 'webp' ? 'image/webp' : imgExt === 'avif' ? 'image/avif' : 'image/jpeg';
      imageBlob = new Blob([imgBytes], { type: mime }); badge = 'LIVP · ' + imgExt.toUpperCase();
    }
    const imageUrl = addBlob(URL.createObjectURL(imageBlob));
    let live = null;
    if (vidCands.length) {
      const vidName = vidCands[0];
      const vidExt = (vidName.split('.').pop() || '').toLowerCase();
      const vidBytes = await zip.file(vidName).async('uint8array');
      check(token);
      const mime = (vidExt === 'mov' || vidExt === 'qt') ? 'video/quicktime' : 'video/mp4';
      const vUrl = addBlob(URL.createObjectURL(new Blob([vidBytes], { type: mime })));
      const meta = (window.LivePhoto && window.LivePhoto.pairMeta && window.LivePhoto.pairMeta(imgName, vidName)) || { vendor: 'apple', label: '苹果实况', format: imgExt.toUpperCase() + ' + MOV' };
      live = { url: vUrl, label: meta.label || '苹果实况', vendor: meta.vendor || 'apple', format: meta.format || 'LIVP', pair: true, package: true };
    }
    body.innerHTML = '';
    openImageStage(body, opts, {
      src: imageUrl, sizeText: fmtSize(entry.size), badge: badge, live: live,
      lbEntry: entry, overrideSrc: imageUrl,
      onError: function () { toast('LIVP 主图无法显示'); }
    });
    opts.setExtra(' · Apple Live Photo 包' + (live ? ' · ' + live.format : ''));
    if (live && opts.setLiveBadge) opts.setLiveBadge(live.label);
    check(token);
  }

  /* ------------------------- TIFF ------------------------- */
  async function renderTiff(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path, { maxBytes: 120 * 1024 * 1024 });
    check(token);
    const ab = toAB(res.data);
    let ifds;
    try { ifds = UTIF.decode(ab); } catch (e) { throw new Error('TIFF 解析失败：' + e.message); }
    const pages = [];
    for (const ifd of (ifds || [])) {
      try {
        UTIF.decodeImage(ab, ifd);
        if (ifd.width && ifd.height && ifd.data && ifd.data.length) pages.push(ifd);
      } catch (e) { /* 跳过无法解码的页 */ }
    }
    if (!pages.length) throw new Error('TIFF 中没有可显示的图像页');
    const total = pages.length;
    function drawPage(i) {
      const rgba = UTIF.toRGBA8(pages[i]);
      const w = pages[i].width, h = pages[i].height;
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength), w, h), 0, 0);
      return { canvas: canvas, w: w, h: h };
    }
    const first = drawPage(0);
    body.innerHTML = '';
    const api = openImageStage(body, opts, {
      element: first.canvas, width: first.w, height: first.h, sizeText: fmtSize(entry.size),
      badge: 'TIFF' + (total > 1 ? ' · ' + total + ' 页' : ''), lbEntry: entry,
      onError: function () {}
    });
    if (total > 1) {
      let cur = 0;
      const pager = document.createElement('div');
      pager.className = 'tiff-pager';
      pager.innerHTML = '<button class="icon-btn" data-pg="prev" title="上一页"><svg class="ic"><use href="#i-prev"/></svg></button><span>1 / ' + total + '</span><button class="icon-btn" data-pg="next" title="下一页"><svg class="ic"><use href="#i-next"/></svg></button>';
      const label = pager.querySelector('span');
      pager.querySelectorAll('[data-pg]').forEach(function (b) {
        b.addEventListener('click', function () {
          cur = (cur + (b.getAttribute('data-pg') === 'next' ? 1 : total - 1)) % total;
          try { const p = drawPage(cur); api.setContent(p.canvas, p.w, p.h); label.textContent = (cur + 1) + ' / ' + total; }
          catch (e) { toast('这一页 TIFF 解码失败'); }
        });
      });
      api.stage.appendChild(pager);
    }
    opts.setExtra(' · ' + total + ' 页');
  }

  /* ------------------------- PSD ------------------------- */
  async function renderPsd(entry, body, token, opts) {
    setVeilText(body, '正在解析 Photoshop 文档…');
    const res = await omni.readBuffer(entry.path, { maxBytes: 260 * 1024 * 1024 });
    check(token);
    let psd;
    try { psd = agPsd.readPsd(toAB(res.data), { skipLayerImageData: true, skipThumbnail: true, useImageData: true }); }
    catch (e) { throw new Error('PSD 解析失败：' + (e.message || e)); }
    check(token);
    let imgData = psd.imageData;
    if ((!imgData || !imgData.width) && psd.canvas) {
      const ctx = psd.canvas.getContext('2d');
      imgData = ctx.getImageData(0, 0, psd.canvas.width, psd.canvas.height);
    }
    if (!imgData || !imgData.width) throw new Error('PSD 中没有可用的合成图像（可能只有图层数据）');
    let idata;
    try {
      const data = imgData.data instanceof Uint8ClampedArray ? imgData.data : new Uint8ClampedArray(imgData.data);
      idata = new ImageData(data, imgData.width, imgData.height);
    } catch (e) { throw new Error('PSD 合成图像数据异常'); }
    const canvas = document.createElement('canvas');
    canvas.width = imgData.width; canvas.height = imgData.height;
    canvas.getContext('2d').putImageData(idata, 0, 0);
    body.innerHTML = '';
    openImageStage(body, opts, { element: canvas, width: canvas.width, height: canvas.height, sizeText: fmtSize(entry.size), badge: 'PSD 合成图', lbEntry: entry });
    opts.setExtra(' · 合成图像 ' + canvas.width + '×' + canvas.height + ' · 图层 ' + ((psd.children && psd.children.length) || 0));
  }

  /* ------------------------- RAW ------------------------- */
  function findEmbeddedJpeg(u) {
    let best = null, bestLen = 0;
    for (let i = 0; i + 3 < u.length; i++) {
      if (u[i] === 0xFF && u[i + 1] === 0xD8 && u[i + 2] === 0xFF) {
        for (let j = i + 3; j + 1 < u.length; j++) {
          if (u[j] === 0xFF && u[j + 1] === 0xD9) {
            const len = j + 2 - i;
            if (len > bestLen && len > 4096) { bestLen = len; best = i; }
            break;
          }
          if (j - i > 40 * 1024 * 1024) break;
        }
        if (bestLen > 8 * 1024 * 1024) break;
      }
    }
    if (best === null) return null;
    return u.subarray(best, best + bestLen);
  }
  async function renderRaw(entry, body, token, opts) {
    setVeilText(body, '正在寻找 RAW 内嵌预览图…');
    const res = await omni.readBuffer(entry.path, { maxBytes: 160 * 1024 * 1024 });
    check(token);
    const jpg = findEmbeddedJpeg(u8(res.data));
    if (!jpg) {
      body.innerHTML = cardHtml(entry, {
        sub: '相机 RAW 原片',
        msg: '这个 RAW 文件中没有找到可用的内嵌 JPEG 预览。<br>RAW 格式高度依赖相机厂商的解码算法，建议使用相机附带软件或导出为 JPEG / TIFF 后阅读。',
        buttons: BTN_OPEN_EXT + BTN_LOCATE
      });
      bindCardActions(body, entry, opts);
      return;
    }
    const blob = new Blob([jpg], { type: 'image/jpeg' });
    const url = addBlob(URL.createObjectURL(blob));
    body.innerHTML = '';
    openImageStage(body, opts, { src: url, sizeText: fmtSize(entry.size), badge: 'RAW → 内嵌预览', lbEntry: entry, overrideSrc: url });
    opts.setExtra(' · 已显示内嵌 JPEG 预览');
  }

  /* ------------------------- Apple ICNS ------------------------- */
  function readU32BE(u, o) { return ((u[o] << 24) | (u[o + 1] << 16) | (u[o + 2] << 8) | u[o + 3]) >>> 0; }
  function pngDims(u) {
    if (u.length < 24) return { w: 0, h: 0 };
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    return { w: dv.getUint32(16, false), h: dv.getUint32(20, false) };
  }
  async function renderIcns(entry, body, token, opts) {
    setVeilText(body, '正在解析 Apple 图标…');
    const res = await omni.readBuffer(entry.path, { maxBytes: 64 * 1024 * 1024 });
    check(token);
    const u = u8(res.data);
    if (u.length < 8 || String.fromCharCode(u[0], u[1], u[2], u[3]) !== 'icns') throw new Error('不是有效的 ICNS 图标文件');
    const total = Math.min(u.length, readU32BE(u, 4) || u.length);
    let best = null, off = 8;
    while (off + 8 <= total) {
      const type = String.fromCharCode(u[off], u[off + 1], u[off + 2], u[off + 3]);
      const len = readU32BE(u, off + 4);
      if (len < 8 || off + len > u.length) break;
      const data = u.subarray(off + 8, off + len);
      if (data.length > 24 && data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4E && data[3] === 0x47) {
        const d = pngDims(data);
        const area = (d.w || 1) * (d.h || 1);
        if (!best || area > best.area) best = { data: data, type: type, w: d.w, h: d.h, area: area };
      }
      off += len;
    }
    if (!best) {
      body.innerHTML = cardHtml(entry, {
        sub: 'Apple 图标集 (.icns)',
        msg: '这个 ICNS 图标集中没有找到 PNG 格式的图像块（可能是旧式 RLE / JPEG 2000 图标格式）。可以用系统工具转换为 PNG 后查看。',
        buttons: BTN_OPEN_EXT + BTN_LOCATE
      });
      bindCardActions(body, entry, opts);
      return;
    }
    const url = addBlob(URL.createObjectURL(new Blob([best.data], { type: 'image/png' })));
    body.innerHTML = '';
    openImageStage(body, opts, {
      src: url, sizeText: fmtSize(entry.size), width: best.w || 0, height: best.h || 0,
      badge: 'ICNS → PNG', lbEntry: entry,
      onError: function () { toast('ICNS 图标无法显示'); }
    });
    opts.setExtra(' · 最佳图像 ' + (best.w || '?') + '×' + (best.h || '?') + ' (' + best.type.trim() + ')');
  }

  /* ------------------------- TGA ------------------------- */
  function decodeTga(u) {
    if (u.length < 18) throw new Error('TGA 文件过短');
    const idLen = u[0], cmapType = u[1], imgType = u[2];
    const cmapLen = u[5] | (u[6] << 8), cmapBpp = u[7];
    const w = u[12] | (u[13] << 8), h = u[14] | (u[15] << 8);
    const bpp = u[16], desc = u[17];
    if (!w || !h) throw new Error('TGA 尺寸无效');
    if ([1, 2, 3, 9, 10, 11].indexOf(imgType) < 0) throw new Error('不支持的 TGA 图像类型');
    const bytes = Math.ceil(bpp / 8);
    let off = 18 + idLen;
    let palette = null;
    if (cmapType === 1) {
      const es = Math.ceil(cmapBpp / 8);
      palette = [];
      for (let i = 0; i < cmapLen; i++) {
        const p = off + i * es;
        if (p + es > u.length) break;
        if (es >= 3) palette.push([u[p + 2], u[p + 1], u[p], es === 4 ? u[p + 3] : 255]);
        else palette.push([u[p], u[p], u[p], 255]);
      }
      off += cmapLen * es;
    }
    const total = w * h;
    const pixels = new Uint8Array(total * bytes);
    const rle = (imgType === 9 || imgType === 10 || imgType === 11);
    if (!rle) {
      if (off + pixels.length > u.length) throw new Error('TGA 数据不完整');
      pixels.set(u.subarray(off, off + pixels.length));
    } else {
      let p = 0, o = off;
      while (p < total) {
        if (o >= u.length) throw new Error('TGA RLE 数据不完整');
        const hdr = u[o++], cnt = (hdr & 0x7f) + 1;
        if (hdr & 0x80) {
          if (o + bytes > u.length) throw new Error('TGA 数据不完整');
          const px = u.subarray(o, o + bytes); o += bytes;
          for (let k = 0; k < cnt && p < total; k++) { pixels.set(px, p * bytes); p++; }
        } else {
          const n = Math.min(cnt, total - p);
          if (o + n * bytes > u.length) throw new Error('TGA 数据不完整');
          pixels.set(u.subarray(o, o + n * bytes), p * bytes); o += n * bytes; p += n;
        }
      }
    }
    const rgba = new Uint8ClampedArray(total * 4);
    const grayType = (imgType === 3 || imgType === 11);
    for (let i = 0; i < total; i++) {
      const p = i * bytes;
      let r = 0, g = 0, b = 0, a = 255;
      if (palette) {
        const c = palette[pixels[p]] || [0, 0, 0, 255];
        r = c[0]; g = c[1]; b = c[2]; a = c[3];
      } else if (grayType) {
        if (bpp === 16) { r = g = b = pixels[p]; a = pixels[p + 1]; }
        else { r = g = b = pixels[p]; }
      } else if (bpp === 32) { b = pixels[p]; g = pixels[p + 1]; r = pixels[p + 2]; a = pixels[p + 3]; }
      else if (bpp === 24) { b = pixels[p]; g = pixels[p + 1]; r = pixels[p + 2]; }
      else if (bpp === 16) {
        const v = pixels[p] | (pixels[p + 1] << 8);
        r = Math.round(((v >> 10) & 31) * 255 / 31); g = Math.round(((v >> 5) & 31) * 255 / 31); b = Math.round((v & 31) * 255 / 31);
        a = (v & 0x8000) ? 255 : 255;
      } else if (bpp === 8) { r = g = b = pixels[p]; }
      else throw new Error('不支持的 TGA 像素深度：' + bpp);
      rgba[i * 4] = r; rgba[i * 4 + 1] = g; rgba[i * 4 + 2] = b; rgba[i * 4 + 3] = a;
    }
    const topOrigin = !!(desc & 0x20), rightOrigin = !!(desc & 0x10);
    if (!topOrigin || rightOrigin) {
      const out = new Uint8ClampedArray(total * 4);
      for (let y = 0; y < h; y++) {
        const sy = topOrigin ? y : (h - 1 - y);
        for (let x = 0; x < w; x++) {
          const sx = rightOrigin ? (w - 1 - x) : x;
          const si = (sy * w + sx) * 4, di = (y * w + x) * 4;
          out[di] = rgba[si]; out[di + 1] = rgba[si + 1]; out[di + 2] = rgba[si + 2]; out[di + 3] = rgba[si + 3];
        }
      }
      return { width: w, height: h, rgba: out };
    }
    return { width: w, height: h, rgba: rgba };
  }
  function rgbaCanvas(w, h, rgba) {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
    return canvas;
  }
  async function renderTga(entry, body, token, opts) {
    setVeilText(body, '正在解码 TGA 图片…');
    const res = await omni.readBuffer(entry.path, { maxBytes: 160 * 1024 * 1024 });
    check(token);
    let img;
    try { img = decodeTga(u8(res.data)); } catch (e) { throw new Error('TGA 解码失败：' + e.message); }
    const canvas = rgbaCanvas(img.width, img.height, img.rgba);
    body.innerHTML = '';
    openImageStage(body, opts, {
      element: canvas, width: img.width, height: img.height, sizeText: fmtSize(entry.size),
      badge: 'TGA', lbEntry: entry
    });
    opts.setExtra(' · ' + img.width + '×' + img.height);
  }

  /* ------------------------- Netpbm (PPM / PGM / PBM) ------------------------- */
  function decodeNetpbm(u) {
    const len = u.length; let pos = 0;
    function skipWs() {
      while (pos < len) {
        const c = u[pos];
        if (c === 35) { while (pos < len && u[pos] !== 10) pos++; }
        else if (c === 32 || c === 9 || c === 10 || c === 13) pos++;
        else break;
      }
    }
    function token() {
      skipWs(); let s = '';
      while (pos < len && u[pos] !== 32 && u[pos] !== 9 && u[pos] !== 10 && u[pos] !== 13 && u[pos] !== 35) { s += String.fromCharCode(u[pos++]); }
      return s;
    }
    const magic = token();
    if (!/^P[1-6]$/.test(magic)) throw new Error('不是有效的 Netpbm 图片');
    const w = parseInt(token(), 10), h = parseInt(token(), 10);
    if (!w || !h) throw new Error('Netpbm 尺寸无效');
    const isBitmap = (magic === 'P1' || magic === 'P4');
    const maxv = isBitmap ? 1 : (parseInt(token(), 10) || 255);
    if (isBitmap || magic === 'P2' || magic === 'P3') skipWs();
    else { if (u[pos] === 13 && u[pos + 1] === 10) pos += 2; else if (u[pos] === 32 || u[pos] === 9 || u[pos] === 10 || u[pos] === 13) pos++; }
    const total = w * h;
    const rgba = new Uint8ClampedArray(total * 4);
    const scale = function (v) { return maxv === 255 ? v : Math.round(clamp(v / maxv, 0, 1) * 255); };
    if (magic === 'P4') {
      const rowBytes = Math.ceil(w / 8);
      if (pos + rowBytes * h > len) throw new Error('Netpbm 数据不完整');
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const bit = (u[pos + y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
        const v = bit ? 0 : 255;
        const i = (y * w + x) * 4; rgba[i] = rgba[i + 1] = rgba[i + 2] = v; rgba[i + 3] = 255;
      }
      return { width: w, height: h, rgba: rgba };
    }
    if (magic === 'P5' || magic === 'P6') {
      const ch = magic === 'P6' ? 3 : 1;
      const by = maxv > 255 ? 2 : 1;
      if (pos + total * ch * by > len) throw new Error('Netpbm 数据不完整');
      for (let i = 0; i < total; i++) {
        if (ch === 3) {
          let r, g, b;
          if (by === 2) { r = (u[pos] << 8) | u[pos + 1]; g = (u[pos + 2] << 8) | u[pos + 3]; b = (u[pos + 4] << 8) | u[pos + 5]; pos += 6; }
          else { r = u[pos]; g = u[pos + 1]; b = u[pos + 2]; pos += 3; }
          rgba[i * 4] = scale(r); rgba[i * 4 + 1] = scale(g); rgba[i * 4 + 2] = scale(b); rgba[i * 4 + 3] = 255;
        } else {
          let g;
          if (by === 2) { g = (u[pos] << 8) | u[pos + 1]; pos += 2; } else g = u[pos++];
          const v = scale(g); rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255;
        }
      }
      return { width: w, height: h, rgba: rgba };
    }
    const ch = magic === 'P3' ? 3 : 1;
    for (let i = 0; i < total; i++) {
      for (let c = 0; c < ch; c++) {
        const t = token();
        if (!t) throw new Error('Netpbm 数据不完整');
        let v = parseInt(t, 10);
        v = isBitmap ? (v ? 0 : 255) : scale(v);
        if (ch === 3) rgba[i * 4 + c] = v;
        else { rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = v; }
      }
      rgba[i * 4 + 3] = 255;
    }
    return { width: w, height: h, rgba: rgba };
  }
  async function renderNetpbm(entry, body, token, opts) {
    setVeilText(body, '正在解码 Netpbm 图片…');
    const res = await omni.readBuffer(entry.path, { maxBytes: 160 * 1024 * 1024 });
    check(token);
    let img;
    try { img = decodeNetpbm(u8(res.data)); } catch (e) { throw new Error('Netpbm 解码失败：' + e.message); }
    const canvas = rgbaCanvas(img.width, img.height, img.rgba);
    body.innerHTML = '';
    openImageStage(body, opts, {
      element: canvas, width: img.width, height: img.height, sizeText: fmtSize(entry.size),
      badge: entry.ext.toUpperCase(), lbEntry: entry
    });
    opts.setExtra(' · ' + img.width + '×' + img.height);
  }

  /* ------------------------- 视频 ------------------------- */
  async function renderVideo(entry, body, token, opts) {
    body.innerHTML =
      '<div class="media-shell"><div class="video-stage"><video controls preload="metadata" playsinline></video></div>' +
      '<div class="media-caption"></div></div>';
    const vid = body.querySelector('video');
    const cap = body.querySelector('.media-caption');
    vid.src = entry.url;
    let failed = false;
    vid.addEventListener('loadedmetadata', function () {
      if (!alive(token)) return;
      const bits = [];
      if (vid.videoWidth) bits.push('<span class="chip"><b>' + vid.videoWidth + ' × ' + vid.videoHeight + '</b></span>');
      if (isFinite(vid.duration)) bits.push('<span class="chip">时长 <b>' + fmtDur(vid.duration) + '</b></span>');
      bits.push('<span class="chip">' + esc(entry.ext.toUpperCase()) + '</span>');
      bits.push('<span class="chip"><b>' + fmtSize(entry.size) + '</b></span>');
      cap.innerHTML = bits.join('') + '<span class="strip-spacer"></span><button class="mini-btn" data-v="ext"><svg class="ic"><use href="#i-external"/></svg>系统打开</button>';
      cap.querySelector('[data-v="ext"]').addEventListener('click', function () { omni.openPath(entry.path); });
      opts.setExtra(' · ' + (vid.videoWidth || '?') + '×' + (vid.videoHeight || '?') + ' · ' + fmtDur(vid.duration));
    });
    vid.addEventListener('error', function () {
      if (failed || !alive(token)) return;
      failed = true;
      const canPlay = vid.canPlayType && (vid.canPlayType('video/mp4') || '');
      body.innerHTML =
        '<div class="media-shell"><div class="media-unsupported">' +
        '<div class="big-ic"><svg class="ic"><use href="#i-video"/></svg></div>' +
        '<p><b>内置内核无法解码这段视频</b><br>可能是 HEVC / WMV / AVI / RMVB 等较老的编码格式（本机支持 ' + esc(canPlay || '有限') + '）。<br>你可以用系统默认播放器打开观看。</p>' +
        '<div class="fb-actions"><button class="fb-btn primary" data-act="open-ext"><svg class="ic"><use href="#i-external"/></svg>用系统播放器打开</button>' + BTN_LOCATE + '</div>' +
        '</div></div>';
      bindCardActions(body, entry, opts);
    });
    onCleanup(function () { try { vid.pause(); vid.removeAttribute('src'); vid.load(); } catch (e) {} });
    check(token);
  }

  /* ------------------------- 音频 ------------------------- */
  function parseId3(u) {
    try {
      if (u.length < 10 || !(u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33)) return null;
      const ver = u[3];
      const size = ((u[6] & 0x7f) << 21) | ((u[7] & 0x7f) << 14) | ((u[8] & 0x7f) << 7) | (u[9] & 0x7f);
      let pos = 10; const end = Math.min(u.length, 10 + size);
      const out = { title: null, artist: null, album: null, cover: null, coverMime: null };
      const dec = function (bytes, enc) {
        try {
          if (enc === 0) return new TextDecoder('windows-1252').decode(bytes);
          if (enc === 1) return new TextDecoder('utf-16').decode(bytes);
          if (enc === 2) return new TextDecoder('utf-16be').decode(bytes);
          return new TextDecoder('utf-8').decode(bytes);
        } catch (e) { return ''; }
      };
      while (pos + 10 <= end) {
        const id = String.fromCharCode(u[pos], u[pos + 1], u[pos + 2], u[pos + 3]);
        if (!/^[A-Z0-9]{4}$/.test(id)) break;
        let fsize;
        if (ver === 4) fsize = ((u[pos + 4] & 0x7f) << 21) | ((u[pos + 5] & 0x7f) << 14) | ((u[pos + 6] & 0x7f) << 7) | (u[pos + 7] & 0x7f);
        else fsize = (u[pos + 4] << 24) | (u[pos + 5] << 16) | (u[pos + 6] << 8) | u[pos + 7];
        const dstart = pos + 10; const dend = Math.min(end, dstart + fsize);
        if (fsize <= 0 || dstart >= u.length) break;
        if (id === 'TIT2' || id === 'TPE1' || id === 'TALB') {
          const enc = u[dstart];
          const text = dec(u.subarray(dstart + 1, dend), enc).replace(/\0+$/g, '').trim();
          if (text) { if (id === 'TIT2') out.title = text; else if (id === 'TPE1') out.artist = text; else out.album = text; }
        } else if (id === 'APIC' && dend - dstart > 100) {
          let p = dstart + 1; const enc = u[dstart];
          const mstart = p; while (p < dend && u[p] !== 0) p++;
          const mime = dec(u.subarray(mstart, p), 0); p++;
          p++; // picture type
          if (enc === 1 || enc === 2) { while (p + 1 < dend && !(u[p] === 0 && u[p + 1] === 0)) p += 2; p += 2; }
          else { while (p < dend && u[p] !== 0) p++; p++; }
          if (p < dend) { out.coverMime = mime || 'image/jpeg'; out.cover = u.subarray(p, dend); }
        }
        pos = dstart + fsize;
      }
      return out;
    } catch (e) { return null; }
  }

  async function renderAudio(entry, body, token, opts) {
    body.innerHTML =
      '<div class="audio-shell"><div class="audio-card pv-anim">' +
        '<div class="audio-art"><svg class="audio-note"><use href="#i-music"/></svg></div>' +
        '<div class="audio-title"></div><div class="audio-sub">正在读取音频信息…</div>' +
        '<div class="eq"><span></span><span></span><span></span><span></span></div>' +
        '<div class="audio-progress"><span class="audio-time" data-t="cur">0:00</span><input class="rng" type="range" min="0" max="1000" value="0" data-a="seek"><span class="audio-time" data-t="dur">0:00</span></div>' +
        '<div class="audio-controls"><button class="play-big" title="播放 / 暂停"><svg class="ic"><use href="#i-play"/></svg></button></div>' +
        '<div class="audio-vol"><svg class="ic"><use href="#i-volume"/></svg><input class="rng" type="range" min="0" max="100" value="80" data-a="vol"></div>' +
      '</div></div>';
    const card = body.querySelector('.audio-card');
    const art = body.querySelector('.audio-art');
    const titleEl = body.querySelector('.audio-title');
    const subEl = body.querySelector('.audio-sub');
    const seek = body.querySelector('[data-a="seek"]');
    const vol = body.querySelector('[data-a="vol"]');
    const curEl = body.querySelector('[data-t="cur"]');
    const durEl = body.querySelector('[data-t="dur"]');
    const playBtn = body.querySelector('.play-big');
    const playIco = playBtn.querySelector('use');

    titleEl.textContent = entry.name.replace(/\.[^.]+$/, '');
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.volume = 0.8;
    audio.src = entry.url;
    onCleanup(function () { try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch (e) {} });

    // ID3 标签
    (async function () {
      try {
        const r = await omni.readBuffer(entry.path, { end: 400 * 1024 });
        if (!alive(token)) return;
        const tags = parseId3(u8(r.data));
        if (tags) {
          if (tags.title) titleEl.textContent = tags.title;
          const parts = [];
          if (tags.artist) parts.push(tags.artist);
          if (tags.album) parts.push(tags.album);
          parts.push(entry.ext.toUpperCase());
          subEl.textContent = parts.join(' · ');
          if (tags.cover) {
            const url = addBlob(URL.createObjectURL(new Blob([tags.cover], { type: tags.coverMime || 'image/jpeg' })));
            const img = document.createElement('img');
            img.src = url; img.alt = '';
            art.appendChild(img);
          }
        } else {
          subEl.textContent = entry.ext.toUpperCase() + ' 音频';
        }
      } catch (e) { subEl.textContent = entry.ext.toUpperCase() + ' 音频'; }
    })();

    function setRange(el, pct) { el.style.setProperty('--val', pct + '%'); }
    function setPlaying(on) {
      card.classList.toggle('playing', on);
      art.classList.toggle('playing', on);
      playIco.setAttribute('href', on ? '#i-pause' : '#i-play');
    }
    playBtn.addEventListener('click', function () {
      if (audio.paused) audio.play().catch(function () { toast('无法播放此音频'); });
      else audio.pause();
    });
    audio.addEventListener('play', function () { setPlaying(true); });
    audio.addEventListener('pause', function () { setPlaying(false); });
    audio.addEventListener('ended', function () { setPlaying(false); seek.value = 0; setRange(seek, 0); });
    audio.addEventListener('loadedmetadata', function () {
      if (!alive(token)) return;
      durEl.textContent = fmtDur(audio.duration);
      opts.setExtra(' · ' + fmtDur(audio.duration) + ' · ' + fmtSize(entry.size));
    });
    audio.addEventListener('timeupdate', function () {
      if (!isFinite(audio.duration) || !audio.duration) return;
      const pct = audio.currentTime / audio.duration;
      seek.value = Math.round(pct * 1000);
      setRange(seek, pct * 100);
      curEl.textContent = fmtDur(audio.currentTime);
    });
    audio.addEventListener('error', function () {
      if (!alive(token)) return;
      body.innerHTML =
        '<div class="media-shell"><div class="media-unsupported">' +
        '<div class="big-ic"><svg class="ic"><use href="#i-music"/></svg></div>' +
        '<p><b>内置内核无法解码这段音频</b><br>可能是 WMA / APE / AMR / MIDI 等格式。<br>你可以用系统默认播放器播放。</p>' +
        '<div class="fb-actions"><button class="fb-btn primary" data-act="open-ext"><svg class="ic"><use href="#i-external"/></svg>用系统播放器打开</button>' + BTN_LOCATE + '</div>' +
        '</div></div>';
      bindCardActions(body, entry, opts);
    });
    seek.addEventListener('input', function () {
      if (isFinite(audio.duration)) {
        audio.currentTime = (seek.value / 1000) * audio.duration;
        setRange(seek, seek.value / 10);
      }
    });
    function volSync() { audio.volume = vol.value / 100; setRange(vol, vol.value); }
    vol.addEventListener('input', volSync); volSync(); setRange(seek, 0);
    check(token);
  }

  /* ------------------------- 字体 ------------------------- */
  async function renderFont(entry, body, token, opts) {
    const res = await omni.readBuffer(entry.path, { maxBytes: 120 * 1024 * 1024 });
    check(token);
    const family = 'OmniFont_' + token;
    let ok = false;
    try {
      const ff = new FontFace(family, toAB(res.data));
      await ff.load();
      document.fonts.add(ff);
      onCleanup(function () { try { document.fonts.delete(ff); } catch (e) {} });
      ok = true;
    } catch (e) { ok = false; }
    if (!ok) {
      body.innerHTML = cardHtml(entry, {
        sub: '字体文件',
        msg: '这个字体文件无法被预览内核加载（TTC 集合、EOT 或受保护字体可能不支持）。你可以把它安装到系统后使用。',
        buttons: BTN_OPEN_EXT + BTN_LOCATE
      });
      bindCardActions(body, entry, opts);
      return;
    }
    const f = "font-family:'" + family + "',var(--font)";
    const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@#%&?!¥$€';
    body.innerHTML =
      '<div class="font-shell pv-scroll"><div class="font-card pv-anim">' +
        '<div><div class="font-hero" style="' + f + '">星阅 AstroRead</div>' +
        '<div class="font-cjk" style="' + f + '">天地玄黄，宇宙洪荒。日月盈昃，辰宿列张。</div></div>' +
        '<div class="font-block"><div class="font-lab">字号预览</div><div class="font-scale" style="' + f + '">' +
          '<div style="font-size:64px">星阅 AstroRead 2026</div>' +
          '<div style="font-size:44px">万物皆可阅 · 一个窗口读懂所有文件</div>' +
          '<div style="font-size:30px">The quick brown fox jumps over the lazy dog</div>' +
          '<div style="font-size:22px">天不生仲尼，万古如长夜。— 字体预览 0123456789</div>' +
          '<div style="font-size:16px">支持中文、English、日本語、한국어、€£¥₩ 多种文字与符号</div>' +
          '<div style="font-size:12px">小字号预览：把每一次阅读都变成一种享受。</div>' +
        '</div></div>' +
        '<div class="font-block"><div class="font-lab">字符集</div><div class="font-glyphs" style="' + f + '">' +
          glyphs.split('').map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') +
          '永国字文福爱梦书墨山水风云'.split('').map(function (c) { return '<span>' + esc(c) + '</span>'; }).join('') +
        '</div></div>' +
      '</div></div>';
    opts.setExtra(' · 已在预览内核中加载字体');
  }

  /* ------------------------- 压缩包 / APK ------------------------- */
  async function renderArchive(entry, body, token, opts) {
    let files = null, totalRaw = 0, totalComp = 0, formatLabel = '', heroHtml = '';
    let zipObj = null, zipAll = [];

    // 先看文件头，ZIP 系（含 APK）用 JSZip 取得更精确的压缩前后大小；其余交给 7za
    let pk = false;
    try {
      const h = await omni.readBuffer(entry.path, { end: 4 });
      const b = u8(h.data);
      pk = b.length >= 2 && b[0] === 0x50 && b[1] === 0x4B;
    } catch (e) {}
    if (pk) {
      try {
        const res = await omni.readBuffer(entry.path, { maxBytes: 400 * 1024 * 1024 });
        check(token);
        try { zipObj = await JSZip.loadAsync(toAB(res.data)); } catch (e2) { zipObj = null; }
        if (zipObj) {
          zipAll = Object.keys(zipObj.files).filter(function (k) { return !zipObj.files[k].dir; });
          files = zipAll.map(function (k) {
            const f = zipObj.files[k];
            const d = f._data || {};
            return { name: k, size: d.uncompressedSize || 0, comp: d.compressedSize || 0 };
          });
          formatLabel = 'ZIP';
        }
      } catch (e) { /* 超过 400MB 或损坏，交给 7za 兜底 */ }
    }
    if (files) {
      files.sort(function (a, b) { return a.name.localeCompare(b.name); });
      totalRaw = files.reduce(function (s, f) { return s + f.size; }, 0);
      totalComp = files.reduce(function (s, f) { return s + f.comp; }, 0);
      if (entry.kind === 'apk') {
        let iconUrl = '';
        try {
          const cands = zipAll.filter(function (n) { return /^res\/(mipmap|drawable)[^/]*\/(ic_launcher|app_icon|icon|launcher)[^/]*\.(png|webp|jpg)$/i.test(n); });
          if (cands.length) {
            cands.sort(function (a, b) { return ((zipObj.files[b]._data || {}).uncompressedSize || 0) - ((zipObj.files[a]._data || {}).uncompressedSize || 0); });
            const blob = await zipObj.file(cands[0]).async('blob');
            iconUrl = addBlob(URL.createObjectURL(blob));
          }
        } catch (e) {}
        const dex = zipAll.filter(function (n) { return /^classes\d*\.dex$/.test(n); }).length;
        heroHtml = '<div class="apk-hero pv-anim">' +
          '<div class="apk-ico">' + (iconUrl ? '<img src="' + iconUrl + '" alt="">' : '<svg class="ic"><use href="#i-folder"/></svg>') + '</div>' +
          '<div><div class="apk-name">' + esc(entry.name.replace(/\.(apk|xapk|apks|aab|apkm)$/i, '')) + '</div>' +
          '<div class="apk-sub">Android 应用安装包 · ' + files.length + ' 个文件' + (dex ? ' · ' + dex + ' 个 DEX' : '') + ' · 解压后约 ' + fmtSize(totalRaw) + '</div></div></div>';
      }
    } else {
      // 非 ZIP / 加密 ZIP：交给 7za 列出目录（RAR、7Z、TAR、GZ、BZ2、XZ、ISO、CAB…）
      if (typeof omni.archiveList === 'function') {
        let r = null;
        try { r = await omni.archiveList(entry.path); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
        check(token);
        if (r && r.ok) {
          formatLabel = r.format || '压缩包';
          files = (r.files || []).filter(function (f) { return !f.dir; }).map(function (f) { return { name: f.name, size: f.size || 0, comp: f.comp || 0, enc: !!f.encrypted }; });
          files.sort(function (a, b) { return a.name.localeCompare(b.name); });
          totalRaw = files.reduce(function (s, f) { return s + f.size; }, 0);
          totalComp = files.reduce(function (s, f) { return s + f.comp; }, 0);
        } else {
          body.innerHTML = cardHtml(entry, {
            sub: '压缩包' + (formatLabel ? ' · ' + formatLabel : ''),
            msg: '这个压缩包暂时无法列出内部文件：<b>' + esc((r && r.error) || '格式不受支持') + '</b><br>可能是加密压缩包、分卷压缩包或文件已损坏。你仍然可以用系统默认的解压软件打开它。',
            buttons: BTN_OPEN_EXT + BTN_LOCATE
          });
          bindCardActions(body, entry, opts);
          return;
        }
      } else {
        throw new Error('无法解析压缩包（可能不是 ZIP 格式，或已加密）');
      }
    }

    const MAX = 400;
    const rows = files.slice(0, MAX).map(function (f) {
      return '<div class="arch-row clickable" tabindex="0" role="button" data-arc-name="' + escAttr(f.name) + '" data-arc-enc="' + (f.enc ? '1' : '0') + '" title="点击直接打开预览：' + escAttr(f.name) + '">' +
        '<span class="arch-name"><span class="arch-path">' + esc(f.name) + '</span>' + (f.enc ? ' <span class="chip" style="padding:1px 6px;font-size:10px">加密</span>' : '') + '<span class="arch-go">打开 ›</span></span>' +
        '<span class="arch-size">' + fmtSize(f.size) + '</span><span class="arch-comp">' + (f.comp ? fmtSize(f.comp) : '—') + '</span></div>';
    }).join('');

    body.innerHTML =
      '<div class="arch-shell"><div class="arch-scroll pv-scroll"><div class="arch-inner">' + heroHtml +
        '<div class="pv-strip" style="border:none;padding:0 4px 10px">' +
          '<span class="chip"><b>' + files.length.toLocaleString() + '</b> 个文件</span>' +
          '<span class="chip">格式 <b>' + esc(formatLabel || '压缩包') + '</b></span>' +
          '<span class="chip">解压后 <b>' + fmtSize(totalRaw) + '</b></span>' +
          (totalComp > 0 ? '<span class="chip">压缩后 <b>' + fmtSize(totalComp) + '</b></span>' : '') +
          (totalComp > 0 && totalRaw > 0 ? '<span class="chip">压缩率 <b>' + Math.max(0, Math.round((1 - totalComp / Math.max(1, totalRaw)) * 100)) + '%</b></span>' : '') +
          (files.length > MAX ? '<span class="chip">仅列出前 ' + MAX + ' 项</span>' : '') +
          '<span class="strip-spacer"></span>' +
          '<span class="chip">点击条目直接打开预览</span>' +
        '</div>' +
        '<div class="arch-card"><div class="arch-row head"><span>文件</span><span class="arch-size">原始大小</span><span class="arch-comp">' + (totalComp > 0 ? '压缩后' : '备注') + '</span></div>' + rows + (files.length ? '' : '<div class="arch-row"><span>空压缩包</span><span></span><span></span></div>') + '</div>' +
      '</div></div></div>';
    opts.setExtra(' · ' + (formatLabel || '压缩包') + ' · ' + files.length + ' 个文件 · ' + fmtSize(totalRaw));
    body.querySelectorAll('.arch-row.clickable').forEach(function (row) {
      const activate = async function () {
        if (row.dataset.arcEnc === '1') { toast('这个文件已加密，无法直接预览'); return; }
        if (row.dataset.busy || !alive(token)) return;
        row.dataset.busy = '1'; row.classList.add('loading');
        try {
          const inner = row.dataset.arcName || '';
          const r = await omni.archiveExtract(entry.path, inner);
          if (!alive(token)) return;
          if (!r || !r.ok) { toast('无法打开：' + ((r && r.error) || '解压失败')); return; }
          const st = await omni.stat(r.path);
          if (!alive(token)) return;
          const vEntry = Object.assign({}, st, {
            name: baseName(inner) || inner,
            _virtual: true,
            _archiveEntry: inner,
            _archivePath: entry.path,
            _displayPath: entry.path + ' / ' + inner
          });
          if (opts.openArchiveEntry) opts.openArchiveEntry(entry, vEntry);
          else toast('当前窗口不支持打开压缩包内文件');
        } catch (e) { toast('无法打开：' + ((e && e.message) || e)); }
        finally { row.dataset.busy = ''; row.classList.remove('loading'); }
      };
      row.addEventListener('click', activate);
      row.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); activate(); }
      });
    });
  }

  /* ------------------------- 旧格式 / 专有格式 ------------------------- */
  function extractReadable(u) {
    const out = [];
    let cur = '';
    for (let i = 0; i < u.length; i++) {
      const b = u[i];
      if (b >= 32 && b < 127) { cur += String.fromCharCode(b); }
      else { if (cur.length >= 8 && /[A-Za-z]{3,}/.test(cur)) out.push(cur); cur = ''; }
    }
    if (cur.length >= 8) out.push(cur);
    let s = '';
    const flush = function () { if (s.length >= 3 && /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/.test(s)) out.push(s.trim()); s = ''; };
    for (let i = 0; i + 1 < u.length; i += 2) {
      const code = u[i] | (u[i + 1] << 8);
      if ((code >= 0x20 && code < 0xD800) || (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3000 && code <= 0x303f) || (code >= 0xff00 && code <= 0xffef) || code === 10 || code === 13 || code === 9) {
        s += String.fromCharCode(code);
        if (s.length > 3000) flush();
      } else flush();
    }
    flush();
    const seen = new Set(); const res = [];
    for (let i = 0; i < out.length && res.length < 300; i++) {
      const t = out[i].replace(/\s+/g, ' ').trim();
      if (t.length >= 4 && !seen.has(t)) { seen.add(t); res.push(t); }
    }
    return res;
  }

  const PROP_MSG = {
    iwork: 'Pages / Numbers / Keynote 使用 Apple 的私有文档格式，内置引擎无法还原版式。你可以查看下面提取出的可读文本片段；完整阅读建议在 iWork 中导出为 PDF 或 Office 格式。',
    ebook: 'DJVU 是扫描版电子书常用的专有格式，暂不支持完整排版渲染。下面展示的是文件信息与可提取的文本片段；MOBI / AZW / AZW3 / PRC 已由 Kindle 阅读引擎单独支持。',
    disk: '磁盘映像（DMG / ISO / VHD 等）不是可直接阅读的文档。可以用系统工具挂载后查看其中的文件。',
    design: '设计源文件需要由设计预览引擎读取。如果此提示出现，说明当前版本未加载设计预览组件；建议导出为图片或 PDF 后再查看。'
  };

  async function renderProprietary(entry, body, token, opts, type) {
    let strings = [];
    try {
      const res = await omni.readBuffer(entry.path, { maxBytes: 10 * 1024 * 1024 });
      check(token);
      strings = extractReadable(u8(res.data)).slice(0, 40);
    } catch (e) {}
    check(token);
    body.innerHTML = cardHtml(entry, {
      sub: kindLabel(entry) + ' · 仅文件信息',
      msg: PROP_MSG[type] || '这个格式暂不支持完整渲染。',
      buttons: BTN_OPEN_EXT + BTN_LOCATE,
      extra: strings.length ? '<div><div class="fb-sec-h">提取到的文本片段</div><div class="extract-box">' + esc(strings.join('\n')) + '</div></div>' : ''
    });
    bindCardActions(body, entry, opts);
  }

  /* ------------------------- 可执行文件 / 二进制兜底 ------------------------- */
  function parsePe(u) {
    try {
      if (u.length < 64 || u[0] !== 0x4d || u[1] !== 0x5a) return null;
      const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
      const pe = dv.getUint32(0x3c, true);
      if (pe + 96 > u.length || u[pe] !== 0x50 || u[pe + 1] !== 0x45 || u[pe + 2] !== 0 || u[pe + 3] !== 0) return null;
      const machine = dv.getUint16(pe + 4, true);
      const ts = dv.getUint32(pe + 8, true);
      const optSize = dv.getUint16(pe + 20, true);
      const chars = dv.getUint16(pe + 22, true);
      const magic = dv.getUint16(pe + 24, true);
      const subsys = optSize >= 70 ? dv.getUint16(pe + 24 + 68, true) : 0;
      const mNames = { 0x14c: 'x86 (32 位)', 0x8664: 'x64 (64 位)', 0xaa64: 'ARM64', 0x1c0: 'ARM' };
      return {
        arch: mNames[machine] || ('0x' + machine.toString(16)),
        bits: magic === 0x20b ? 'PE32+' : 'PE32',
        time: ts ? new Date(ts * 1000).toLocaleString() : '未知',
        dll: (chars & 0x2000) ? 'DLL 库' : '可执行程序',
        subsys: subsys === 2 ? '图形界面 (GUI)' : subsys === 3 ? '控制台 (Console)' : String(subsys || '未知')
      };
    } catch (e) { return null; }
  }

  function hexDump(u, maxBytes) {
    const n = Math.min(u.length, maxBytes || 1024);
    const lines = [];
    for (let i = 0; i < n; i += 16) {
      let hex = '', asc = '';
      for (let j = 0; j < 16; j++) {
        if (i + j < n) {
          const b = u[i + j];
          hex += b.toString(16).padStart(2, '0') + ' ';
          asc += (b >= 32 && b < 127) ? String.fromCharCode(b) : '.';
        } else hex += '   ';
      }
      lines.push(i.toString(16).padStart(8, '0') + '  ' + hex + ' |' + asc + '|');
    }
    return lines.join('\n');
  }

  async function renderExe(entry, body, token, opts) {
    let head = new Uint8Array(0);
    try { const r = await omni.readBuffer(entry.path, { end: 64 * 1024 }); check(token); head = u8(r.data); } catch (e) {}
    const pe = parsePe(head);
    const extra = pe ? '<div><div class="fb-sec-h">可执行文件信息</div><dl class="meta-grid">' +
      '<dt>架构</dt><dd>' + esc(pe.arch) + ' · ' + esc(pe.bits) + '</dd>' +
      '<dt>类型</dt><dd>' + esc(pe.dll) + ' · ' + esc(pe.subsys) + '</dd>' +
      '<dt>编译时间</dt><dd>' + esc(pe.time) + '</dd></dl></div>' : '';
    body.innerHTML = cardHtml(entry, {
      sub: pe ? 'Windows ' + pe.dll : 'Windows 程序 / 系统文件',
      msg: '这是可执行文件或系统组件，不是文档。星阅可以展示它的基础信息与原始字节，但不会运行它。',
      buttons: BTN_OPEN_EXT + BTN_LOCATE + '<button class="fb-btn" data-act="hex">查看十六进制</button>',
      extra: extra + '<div class="hex-wrap" data-hex="1"></div>'
    });
    bindCardActions(body, entry, opts, {
      hex: async function () {
        const r = await omni.readBuffer(entry.path, { end: 1024 });
        if (!alive(token)) return;
        const host = body.querySelector('[data-hex]');
        host.innerHTML = '<div class="fb-sec-h">文件头（前 1024 字节）</div><div class="hex-dump">' + esc(hexDump(u8(r.data), 1024)) + '</div>';
        host.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }

  async function renderBinary(entry, body, token, opts) {
    let head = new Uint8Array(0);
    try { const r = await omni.readBuffer(entry.path, { end: Math.min(entry.size || 4096, 4096) }); check(token); head = u8(r.data); } catch (e) {}
    let strings = [];
    if ((entry.size || 0) < 24 * 1024 * 1024) {
      try {
        const r = await omni.readBuffer(entry.path, { maxBytes: 4 * 1024 * 1024 });
        check(token);
        strings = extractReadable(u8(r.data)).slice(0, 40);
      } catch (e) {}
    }
    check(token);
    body.innerHTML = cardHtml(entry, {
      sub: kindLabel(entry) + (entry.ext ? ' · .' + entry.ext : ''),
      msg: '星阅暂时无法为这个文件做富文本渲染。下面展示了它的文件信息、文件头字节' + (strings.length ? '，以及按启发式规则提取出的可读文本片段' : '') + '。<br>你也可以尝试「作为文本打开」，或者用系统默认程序打开它。',
      buttons: '<button class="fb-btn" data-act="as-text">作为文本打开</button>' + BTN_OPEN_EXT + BTN_LOCATE,
      extra:
        (strings.length ? '<div><div class="fb-sec-h">提取到的文本片段</div><div class="extract-box">' + esc(strings.join('\n')) + '</div></div>' : '') +
        (head.length ? '<div><div class="fb-sec-h">文件头（十六进制）</div><div class="hex-dump">' + esc(hexDump(head, 512)) + '</div></div>' : '')
    });
    bindCardActions(body, entry, opts, {
      'as-text': async function () {
        body.innerHTML = '<div class="veil"><div class="spinner"></div><span>正在按文本解码…</span></div>';
        try { await renderText(entry, body, token, opts, false); }
        catch (e) { renderErrorCard(entry, body, token, opts, e); }
      }
    });
  }

  /* ------------------------- 共享编辑 API ------------------------- */
  const editApi = {
    esc: esc, escAttr: escAttr, clamp: clamp, fmtSize: fmtSize, toast: toast, copyText: copyText,
    alive: alive, check: check, setDirtyState: setDirtyState, dirtyChip: dirtyChip,
    editBlockReason: editBlockReason, countText: countText, detectEol: detectEol, toLf: toLf, fromLf: fromLf,
    odtToHtml: odtToHtml, rtfToHtml: rtfToHtml, onCleanup: onCleanup
  };
})();
