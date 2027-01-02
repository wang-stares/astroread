/* 星阅 AstroRead — 可编辑文档工作区（表格 / 文稿 / 演示 / 图片 / PDF 页面编辑）
 * 依赖 preview.js 提供的共享 api；所有编辑都写回原文件，并由 Preview.isDirty / saveCurrent 统一托管未保存状态。
 */
(function () {
  'use strict';
  const E = {};
  window.AstroEdit = E;
  const omni = window.omni;

  function createEl(tag, cls, text) {
    const d = document.createElement(tag);
    if (cls) d.className = cls;
    if (text !== undefined && text !== null) d.textContent = text;
    return d;
  }
  function cloneCell(c) {
    if (!c) return null;
    const o = {};
    Object.keys(c).forEach(function (k) {
      const v = c[k];
      if (v instanceof Date) o[k] = new Date(v.getTime());
      else if (v && typeof v === 'object') { try { o[k] = JSON.parse(JSON.stringify(v)); } catch (e) { o[k] = v; } }
      else o[k] = v;
    });
    return o;
  }
  function colName(c) {
    let s = '', n = c + 1;
    while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
    return s;
  }
  function addrOf(r, c) { return colName(c) + (r + 1); }
  function stripHtml(x) { return String(x == null ? '' : x); }

  /* ============================================================
   * 1. 表格：CSV / TSV / Excel / ODS 内联编辑
   * ============================================================ */
  E.renderSheet = async function (entry, body, token, opts, api) {
    const XLSX = window.XLSX;
    if (!XLSX) throw new Error('表格组件未加载');
    const isCsv = entry.kind === 'csv';
    let wb, srcRes, encoding = 'UTF-8', eol = '\n', delimiter = ',';
    if (isCsv) {
      const r = await omni.readText(entry.path, { maxBytes: 16 * 1024 * 1024 });
      api.check(token);
      srcRes = { size: r.size, truncated: r.truncated, encoding: r.encoding };
      encoding = r.encoding || 'UTF-8';
      eol = api.detectEol(r.text);
      delimiter = (entry.ext === 'tsv' || entry.ext === 'tab') ? '\t' : ',';
      wb = XLSX.read(r.text, { type: 'string', cellDates: true });
    } else {
      const res = await omni.readBuffer(entry.path);
      api.check(token);
      srcRes = res;
      wb = XLSX.read(res.data, { type: 'array', cellDates: true, cellStyles: true, cellNF: true });
    }
    const names = (wb.SheetNames || []).slice();
    if (!names.length) throw new Error('工作簿中没有工作表');

    const editable = !entry._virtual && !srcRes.truncated;
    const allowFormula = !isCsv;
    let mode = 'preview';
    let active = 0;
    let dirty = false;
    let undoStack = [], redoStack = [];
    let selected = { r: 0, c: 0 };
    let editing = null;
    let committing = false;
    let bookType = 'xlsx';
    if (!isCsv) {
      const ext = String(entry.ext || '').toLowerCase();
      let isZip = false, isOle = false;
      try {
        const raw = srcRes && srcRes.data;
        const head = raw instanceof Uint8Array ? raw : new Uint8Array(raw || 0);
        isZip = head.length >= 4 && head[0] === 0x50 && head[1] === 0x4B && (head[2] === 0x03 || head[2] === 0x05 || head[2] === 0x07);
        isOle = head.length >= 4 && head[0] === 0xD0 && head[1] === 0xCF && head[2] === 0x11 && head[3] === 0xE0;
      } catch (e) {}
      // WPS 表格 .et 既可能是 OLE 二进制（旧版 xls 兼容），也可能是 OOXML zip；以真实文件头决定写回格式
      if (entry.kind === 'ods' || ext === 'ods' || ext === 'ots') bookType = 'ods';
      else if (isZip) {
        if (ext === 'xlsm') bookType = 'xlsm';
        else if (ext === 'xlsb') bookType = 'xlsb';
        else bookType = 'xlsx';
      } else if (isOle) bookType = 'biff8';
      else if (ext === 'xlsb') bookType = 'xlsb';
      else if (ext === 'xlsm') bookType = 'xlsm';
      else if (entry.kind === 'xls' || ext === 'xls' || ext === 'xlt' || ext === 'et') bookType = 'biff8';
      else bookType = 'xlsx';
    }
    const editBlocked = api.editBlockReason(entry, srcRes, 64 * 1024 * 1024);
    const canEdit = editable && !editBlocked;
    const kindColor = (window.Kinds && window.Kinds.META && window.Kinds.META[entry.kind] && window.Kinds.META[entry.kind].grad[0]) || '#15803d';

    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-sh-bar></div>' +
      '<div class="sheet-shell sh-shell">' +
        '<div class="sh-tabs-row"><div class="sheet-tabs" data-sh-tabs></div><span class="strip-spacer"></span><span class="sh-tip" data-sh-tip></span></div>' +
        '<div class="sh-formula hidden" data-sh-formula>' +
          '<div class="sh-namebox" data-sh-name>A1</div>' +
          '<span class="sh-fx-mark">ƒx</span>' +
          '<input class="sh-fx-input" data-sh-fx spellcheck="false" autocomplete="off" placeholder="输入内容或公式，回车确认">' +
          '<button class="mini-btn sh-fx-ok" data-sh-fx-ok title="确认输入">确认</button>' +
        '</div>' +
        '<div class="sheet-scroll pv-scroll" data-sh-scroll tabindex="0">' +
          '<div class="sheet-note" data-sh-note></div>' +
          '<div class="sh-grid-wrap"><div class="sheet-card sh-card" data-sh-card></div><input class="sh-cell-input hidden" data-sh-cell-input spellcheck="false" autocomplete="off"></div>' +
        '</div>' +
      '</div>';

    const barEl = body.querySelector('[data-sh-bar]');
    const tabsEl = body.querySelector('[data-sh-tabs]');
    const tipEl = body.querySelector('[data-sh-tip]');
    const formulaEl = body.querySelector('[data-sh-formula]');
    const nameBox = body.querySelector('[data-sh-name]');
    const fxInput = body.querySelector('[data-sh-fx]');
    const fxOk = body.querySelector('[data-sh-fx-ok]');
    const scrollEl = body.querySelector('[data-sh-scroll]');
    const noteEl = body.querySelector('[data-sh-note]');
    const cardEl = body.querySelector('[data-sh-card]');
    const editInput = body.querySelector('[data-sh-cell-input]');
    const wrapEl = editInput.parentNode;

    function activeSheet() { return wb.Sheets[names[active]]; }
    function rawEditValue(cell) {
      if (!cell) return '';
      if (cell.f) return '=' + cell.f;
      if (cell.v instanceof Date) return XLSX.SSF.format('yyyy-mm-dd', cell.v);
      return cell.v == null ? '' : String(cell.v);
    }
    function displayValue(cell) {
      if (!cell) return '';
      if (cell.w !== undefined) return String(cell.w);
      if (cell.v instanceof Date) return XLSX.SSF.format('yyyy-mm-dd', cell.v);
      if (cell.v !== undefined && cell.v !== null) return String(cell.v);
      if (cell.f) return '=' + cell.f;
      return '';
    }
    function parseInput(text) {
      if (text === '') return null;
      if (allowFormula && text.charAt(0) === '=' && text.length > 1) return { t: 'n', f: text.slice(1) };
      const trimmed = text.trim();
      if (trimmed && trimmed === text && /^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(trimmed) && !/^[-+]?0\d/.test(trimmed)) {
        return { t: 'n', v: Number(trimmed) };
      }
      return { t: 's', v: text };
    }
    function setDirty(v) {
      dirty = !!v;
      api.dirtyChip(dirty);
      const sb = barEl.querySelector('[data-save]'); if (sb) sb.disabled = !dirty;
      api.setDirtyState(dirty, save);
    }
    function refreshDirty() { setDirty(dirty); }

    function paintBar() {
      const ws = activeSheet();
      const ref = ws && ws['!ref'];
      let dims = '0 行 × 0 列';
      if (ref) { try { const rg = XLSX.utils.decode_range(ref); dims = (rg.e.r - rg.s.r + 1) + ' 行 × ' + (rg.e.c - rg.s.c + 1) + ' 列'; } catch (e) {} }
      const canUndo = mode === 'edit' && undoStack.length > 0;
      const canRedo = mode === 'edit' && redoStack.length > 0;
      barEl.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + kindColor + '"></i><b>' + api.esc(isCsv ? (entry.ext === 'tsv' || entry.ext === 'tab' ? 'TSV 表格' : 'CSV 表格') : (String(entry.ext || '').toLowerCase() === 'et' ? 'WPS 表格 (.et)' : (window.Kinds.META[entry.kind] && window.Kinds.META[entry.kind].label || '表格'))) + '</b></span>' +
        '<span class="chip"><b>' + (names.length > 1 ? '工作表 ' + (active + 1) + ' / ' + names.length : '1 个工作表') + '</b></span>' +
        '<span class="chip" data-sh-dims>' + api.esc(dims) + '</span>' +
        (isCsv ? '<span class="chip">编码 <b>' + api.esc(encoding) + '</b></span>' : '') +
        '<span class="strip-spacer"></span>' +
        (mode === 'edit' && canEdit ?
          '<span class="sh-tools">' +
            '<button class="tool-btn" data-sh-addrow title="在末尾追加一行">＋ 行</button>' +
            '<button class="tool-btn" data-sh-addcol title="在末尾追加一列">＋ 列</button>' +
            '<span class="vsep"></span>' +
            '<button class="tool-btn" data-sh-undo title="撤销 (Ctrl+Z)"' + (canUndo ? '' : ' disabled') + '>↶ 撤销</button>' +
            '<button class="tool-btn" data-sh-redo title="重做 (Ctrl+Y)"' + (canRedo ? '' : ' disabled') + '>↷ 重做</button>' +
          '</span>' : '') +
        (canEdit ?
          '<span class="edit-seg"><button class="mini-btn' + (mode === 'preview' ? ' on' : '') + '" data-sh-mode="preview">只读预览</button><button class="mini-btn' + (mode === 'edit' ? ' on' : '') + '" data-sh-mode="edit">编辑表格</button></span>' :
          '<span class="chip warn">' + api.esc(editBlocked || '只读') + '</span>') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        (canEdit ? '<button class="mini-btn save-btn" data-save disabled>保存</button>' : '');
      barEl.querySelectorAll('[data-sh-mode]').forEach(function (b) {
        b.addEventListener('click', function () { setMode(b.getAttribute('data-sh-mode')); });
      });
      const sb = barEl.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
      const addRow = barEl.querySelector('[data-sh-addrow]');
      if (addRow) addRow.addEventListener('click', function () { extendRange(1, 0); });
      const addCol = barEl.querySelector('[data-sh-addcol]');
      if (addCol) addCol.addEventListener('click', function () { extendRange(0, 1); });
      const ub = barEl.querySelector('[data-sh-undo]');
      if (ub) ub.addEventListener('click', undo);
      const rb = barEl.querySelector('[data-sh-redo]');
      if (rb) rb.addEventListener('click', redo);
      const dimEl = barEl.querySelector('[data-sh-dims]'); if (dimEl) dimEl.textContent = dims;
      refreshDirty();
    }

    function paintTabs() {
      tabsEl.innerHTML = '';
      names.forEach(function (name, i) {
        const b = createEl('button', 'sheet-tab' + (i === active ? ' active' : ''), name);
        b.type = 'button';
        b.addEventListener('click', function () {
          if (editing) commitEdit(0, 0);
          active = i; selected = { r: 0, c: 0 };
          tabsEl.querySelectorAll('.sheet-tab').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
          renderActive();
        });
        tabsEl.appendChild(b);
      });
      tabsEl.style.display = names.length > 1 ? '' : 'none';
    }

    function updateFormulaBar() {
      const ws = activeSheet();
      const cell = ws && ws[XLSX.utils.encode_cell({ r: selected.r, c: selected.c })];
      nameBox.textContent = addrOf(selected.r, selected.c);
      const v = rawEditValue(cell);
      if (document.activeElement !== fxInput) fxInput.value = v;
      fxInput.disabled = !(mode === 'edit' && canEdit);
      fxOk.disabled = fxInput.disabled;
    }

    function markSelected() {
      if (mode !== 'edit') return;
      const td = cardEl.querySelector('td[data-r="' + selected.r + '"][data-c="' + selected.c + '"]');
      cardEl.querySelectorAll('td.sel').forEach(function (x) { x.classList.remove('sel'); });
      if (td) td.classList.add('sel');
    }

    function clearEditOverlay() {
      editing = null;
      editInput.classList.add('hidden');
      cardEl.querySelectorAll('td.editing').forEach(function (x) { x.classList.remove('editing'); });
    }

    function renderActive(keep) {
      const ws = activeSheet();
      const oldTop = keep ? scrollEl.scrollTop : 0, oldLeft = keep ? scrollEl.scrollLeft : 0;
      cardEl.innerHTML = ''; noteEl.textContent = '';
      if (!ws) { noteEl.textContent = '空工作表'; updateFormulaBar(); return; }
      const ref = ws['!ref'] || 'A1';
      const range = XLSX.utils.decode_range(ref);
      const MAXR = mode === 'edit' ? 800 : 3000;
      const MAXC = mode === 'edit' ? 40 : 120;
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
      html.push('<table class="sh-table"><thead><tr><th class="sh-corner"></th>');
      for (let c = range.s.c; c <= lastC; c++) html.push('<th class="sh-colh">' + colName(c) + '</th>');
      html.push('</tr></thead><tbody>');
      for (let r = range.s.r; r <= lastR; r++) {
        html.push('<tr><th class="sh-rowh">' + (r + 1) + '</th>');
        for (let c = range.s.c; c <= lastC; c++) {
          const key = r + ',' + c;
          if (covered.has(key)) continue;
          const cell = ws[XLSX.utils.encode_cell({ r: r, c: c })];
          const v = displayValue(cell);
          const isNum = cell && (cell.t === 'n') && !(cell.w && /[^\d.,%\-+eE\s]/.test(cell.w));
          let span = '';
          const st = startMap.get(key);
          if (st && (st.r !== r || st.c !== c)) span = ' rowspan="' + (st.r - r + 1) + '" colspan="' + (st.c - c + 1) + '"';
          const cls = [isNum ? 'num' : '', cell && cell.f ? 'has-formula' : ''].filter(Boolean).join(' ');
          const attrs = mode === 'edit' ? ' data-r="' + r + '" data-c="' + c + '"' : '';
          html.push('<td' + (cls ? ' class="' + cls + '"' : '') + span + attrs + ' title="' + api.escAttr(v) + '">' + api.esc(v) + '</td>');
        }
        html.push('</tr>');
      }
      html.push('</tbody></table>');
      cardEl.innerHTML = html.join('');
      const bits = [];
      if (totalR > MAXR) bits.push(mode === 'edit' ? '编辑模式显示前 ' + MAXR + ' 行（共 ' + totalR.toLocaleString() + ' 行）' : '仅显示前 ' + MAXR.toLocaleString() + ' 行（共 ' + totalR.toLocaleString() + ' 行）');
      if (totalC > MAXC) bits.push(mode === 'edit' ? '前 ' + MAXC + ' 列（共 ' + totalC + ' 列）' : '仅显示前 ' + MAXC + ' 列（共 ' + totalC + ' 列）');
      if (mode === 'edit' && canEdit) bits.push('单击选中单元格，双击或直接输入即可编辑；支持公式（以 = 开头）与 Ctrl+Z 撤销');
      noteEl.textContent = bits.join(' · ');
      const dimEl = barEl.querySelector('[data-sh-dims]'); if (dimEl) dimEl.textContent = totalR.toLocaleString() + ' 行 × ' + totalC + ' 列';
      if (mode === 'edit') markSelected();
      updateFormulaBar();
      if (keep) { scrollEl.scrollTop = oldTop; scrollEl.scrollLeft = oldLeft; }
      opts.setExtra(' · ' + names.length + ' 个工作表 · ' + totalR.toLocaleString() + ' 行 × ' + totalC + ' 列' + (canEdit ? ' · 可编辑' : ''));
    }

    function ensureRangeCover(r, c) {
      const ws = activeSheet();
      let rg;
      if (ws['!ref']) rg = XLSX.utils.decode_range(ws['!ref']);
      else rg = { s: { r: r, c: c }, e: { r: r, c: c } };
      let changed = false;
      if (!ws['!ref']) { ws['!ref'] = XLSX.utils.encode_range(rg); changed = true; }
      if (r > rg.e.r) { rg.e.r = r; changed = true; }
      if (c > rg.e.c) { rg.e.c = c; changed = true; }
      if (r < rg.s.r) { rg.s.r = r; changed = true; }
      if (c < rg.s.c) { rg.s.c = c; changed = true; }
      if (changed) ws['!ref'] = XLSX.utils.encode_range(rg);
    }
    function writeCell(ws, r, c, cell) {
      const addr = XLSX.utils.encode_cell({ r: r, c: c });
      if (cell) ws[addr] = cell; else delete ws[addr];
      if (cell) ensureRangeCover(r, c);
    }
    function commitValue(r, c, text) {
      const ws = activeSheet();
      const addr = XLSX.utils.encode_cell({ r: r, c: c });
      const prev = cloneCell(ws[addr]);
      const next = parseInput(text);
      const prevText = rawEditValue(prev), nextText = next ? rawEditValue(next) : '';
      if (prevText === nextText) return false;
      if (next && prev && prev.s !== undefined) next.s = prev.s;
      writeCell(ws, r, c, next);
      undoStack.push({ sheet: names[active], addr: addr, prev: prev, next: cloneCell(next) });
      if (undoStack.length > 200) undoStack.shift();
      redoStack = [];
      return true;
    }

    function beginEdit(r, c, initial) {
      if (!(mode === 'edit' && canEdit)) return;
      const td = cardEl.querySelector('td[data-r="' + r + '"][data-c="' + c + '"]');
      if (!td) return;
      if (editing) commitEdit(0, 0);
      selectCell(r, c, true);
      const cell = activeSheet()[XLSX.utils.encode_cell({ r: r, c: c })];
      editing = { r: r, c: c, td: td };
      td.classList.add('editing');
      const wr = wrapEl.getBoundingClientRect(), tr = td.getBoundingClientRect();
      editInput.style.left = (tr.left - wr.left) + 'px';
      editInput.style.top = (tr.top - wr.top) + 'px';
      editInput.style.width = Math.max(tr.width, 128) + 'px';
      editInput.style.height = tr.height + 'px';
      editInput.value = initial !== undefined ? initial : rawEditValue(cell);
      editInput.classList.remove('hidden');
      editInput.focus();
      try { if (initial !== undefined) editInput.setSelectionRange(editInput.value.length, editInput.value.length); else editInput.select(); } catch (e) {}
    }
    function commitEdit(dr, dc) {
      if (!editing || committing) return;
      committing = true;
      const ed = editing;
      const text = editInput.value;
      clearEditOverlay();
      let changed = false;
      try { changed = commitValue(ed.r, ed.c, text); } catch (e) { console.warn(e); }
      committing = false;
      if (changed) { dirty = true; renderActive(true); }
      const ws = activeSheet();
      let rg; try { rg = XLSX.utils.decode_range(ws['!ref'] || 'A1'); } catch (e) { rg = { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } }; }
      const nr = Math.max(rg.s.r, Math.min(rg.e.r, ed.r + (dr || 0)));
      const nc = Math.max(rg.s.c, Math.min(rg.e.c, ed.c + (dc || 0)));
      selectCell(nr, nc, true);
      if (changed) paintBar();
    }
    function cancelEdit() { clearEditOverlay(); selectCell(selected.r, selected.c, true); }
    function selectCell(r, c, focusGrid) {
      selected = { r: r, c: c };
      markSelected();
      updateFormulaBar();
      const td = cardEl.querySelector('td[data-r="' + r + '"][data-c="' + c + '"]');
      if (td && focusGrid) { try { td.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) {} }
      if (focusGrid && document.activeElement !== fxInput && document.activeElement !== editInput) { try { scrollEl.focus({ preventScroll: true }); } catch (e) {} }
    }
    function moveSel(dr, dc) {
      const ws = activeSheet(); let rg;
      try { rg = XLSX.utils.decode_range(ws['!ref'] || 'A1'); } catch (e) { rg = { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } }; }
      selectCell(Math.max(rg.s.r, Math.min(rg.e.r, selected.r + dr)), Math.max(rg.s.c, Math.min(rg.e.c, selected.c + dc)), true);
    }
    function extendRange(dr, dc) {
      if (!(mode === 'edit' && canEdit)) return;
      if (editing) commitEdit(0, 0);
      const ws = activeSheet();
      let rg;
      if (ws['!ref']) rg = XLSX.utils.decode_range(ws['!ref']); else rg = { s: { r: 0, c: 0 }, e: { r: 0, c: 0 } };
      if (dr) rg.e.r = Math.max(rg.e.r, selected.r) + 1; else rg.e.c = Math.max(rg.e.c, selected.c) + 1;
      ws['!ref'] = XLSX.utils.encode_range(rg);
      dirty = true;
      renderActive(true);
      paintBar();
      if (dr) selectCell(rg.e.r, rg.s.c, true); else selectCell(rg.s.r, rg.e.c, true);
    }
    function applyHistory(from, to) {
      if (!from.length) return;
      const op = from.pop();
      const ws = wb.Sheets[op.sheet]; if (!ws) return;
      const cell = to === undoStack ? op.prev : op.next;
      if (cell) { ws[op.addr] = cloneCell(cell); try { ensureRangeCover(XLSX.utils.decode_cell(op.addr).r, XLSX.utils.decode_cell(op.addr).c); } catch (e) {} }
      else delete ws[op.addr];
      to.push(op);
      dirty = true;
      if (editing) clearEditOverlay();
      renderActive(true);
      paintBar();
    }
    function undo() { applyHistory(undoStack, redoStack); }
    function redo() { applyHistory(redoStack, undoStack); }

    function setMode(next) {
      if (!canEdit || next === mode) return;
      if (editing) commitEdit(0, 0);
      mode = next;
      formulaEl.classList.toggle('hidden', mode !== 'edit');
      paintBar();
      renderActive(false);
      if (mode === 'edit') { try { scrollEl.focus({ preventScroll: true }); } catch (e) {} }
    }

    async function save() {
      if (!canEdit) return true;
      if (editing) commitEdit(0, 0);
      if (isCsv) {
        const ws = wb.Sheets[names[active]];
        let text = XLSX.utils.sheet_to_csv(ws, { FS: delimiter, blankrows: false });
        const out = api.fromLf(text, eol);
        const r = await omni.writeText(entry.path, out, { encoding: encoding });
        if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      } else {
        const out = XLSX.write(wb, { bookType: bookType, type: 'array', cellStyles: true, compression: true });
        const u8 = out instanceof Uint8Array ? out : (out instanceof ArrayBuffer ? new Uint8Array(out) : new Uint8Array(out.buffer || out));
        const r = await omni.writeBuffer(entry.path, u8);
        if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      }
      dirty = false;
      refreshDirty();
      if (opts.refreshMeta) opts.refreshMeta();
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok) api.toast('已保存'); }
      catch (e) { api.toast('保存失败：' + ((e && e.message) || e)); }
    }

    // 事件
    cardEl.addEventListener('mousedown', function (e) {
      if (!(mode === 'edit' && canEdit)) return;
      const td = e.target.closest('td[data-r]');
      if (!td) return;
      const r = +td.getAttribute('data-r'), c = +td.getAttribute('data-c');
      if (editing && editing.r === r && editing.c === c) return;
      if (editing) commitEdit(0, 0);
      e.preventDefault();
      selectCell(r, c, true);
    });
    cardEl.addEventListener('dblclick', function (e) {
      if (!(mode === 'edit' && canEdit)) return;
      const td = e.target.closest('td[data-r]');
      if (!td) return;
      beginEdit(+td.getAttribute('data-r'), +td.getAttribute('data-c'));
    });
    scrollEl.addEventListener('keydown', function (e) {
      if (document.activeElement === editInput || document.activeElement === fxInput) return;
      if (mode !== 'edit' || !canEdit) return;
      if (e.ctrlKey || e.metaKey) {
        if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
        else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
        return;
      }
      if (e.key === 'ArrowUp') { e.preventDefault(); moveSel(-1, 0); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); moveSel(1, 0); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSel(0, -1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); moveSel(0, 1); }
      else if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); beginEdit(selected.r, selected.c); }
      else if (e.key === 'Tab') { e.preventDefault(); moveSel(0, e.shiftKey ? -1 : 1); }
      else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        if (commitValue(selected.r, selected.c, '')) { dirty = true; renderActive(true); paintBar(); }
      } else if (e.key.length === 1 && !e.altKey) {
        e.preventDefault();
        beginEdit(selected.r, selected.c, e.key);
      }
    });
    editInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); commitEdit(e.shiftKey ? -1 : 1, 0); }
      else if (e.key === 'Tab') { e.preventDefault(); commitEdit(0, e.shiftKey ? -1 : 1); }
      else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
      e.stopPropagation();
    });
    editInput.addEventListener('blur', function () {
      if (editing && !committing) setTimeout(function () { if (editing && document.activeElement !== editInput) commitEdit(0, 0); }, 0);
    });
    fxInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); commitFx(); }
      else if (e.key === 'Escape') { e.preventDefault(); updateFormulaBar(); fxInput.blur(); }
      e.stopPropagation();
    });
    fxOk.addEventListener('click', commitFx);
    function commitFx() {
      if (!(mode === 'edit' && canEdit)) return;
      if (editing) { commitEdit(0, 0); return; }
      if (commitValue(selected.r, selected.c, fxInput.value)) { dirty = true; renderActive(true); paintBar(); }
      updateFormulaBar();
      try { scrollEl.focus({ preventScroll: true }); } catch (e) {}
    }
    fxInput.addEventListener('focus', function () { if (editing) commitEdit(0, 0); });

    paintTabs();
    formulaEl.classList.toggle('hidden', true);
    paintBar();
    renderActive(false);
    opts.setExtra(' · ' + names.length + ' 个工作表' + (canEdit ? ' · 可编辑' : ' · 只读'));
    if (mode === 'preview') paintBar();
  };

  /* ============================================================
   * 2. 文档文稿：DOCX / ODT 纸面编辑（保留版式预览，段落级写回）
   * ============================================================ */
  function firstDesc(root, local) {
    if (!root) return null;
    const all = root.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) if (all[i].localName === local) return all[i];
    return null;
  }
  function descAll(root, local) {
    const out = [];
    if (!root) return out;
    const all = root.getElementsByTagName('*');
    for (let i = 0; i < all.length; i++) if (all[i].localName === local) out.push(all[i]);
    return out;
  }
  function attrByLocal(el, local) {
    if (!el || !el.attributes) return '';
    for (let i = 0; i < el.attributes.length; i++) {
      const a = el.attributes[i];
      if (a.localName === local || a.name === local || a.name.split(':').pop() === local) return a.value;
    }
    return '';
  }
  function makeIdGen() { let n = 0; return function () { return ++n; }; }
  function focusAtEnd(el, collapseStart) {
    try {
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(!collapseStart);
      const sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(range);
    } catch (e) {}
  }

  function mountBlockEditor(cfg) {
    const entry = cfg.entry, body = cfg.body, token = cfg.token, opts = cfg.opts, api = cfg.api;
    const canEdit = !!cfg.canEdit;
    const blocks = cfg.blocks;
    const nextBid = makeIdGen();
    let mode = 'preview';
    let dirty = false;
    let busy = false;
    let paperBuilt = false;

    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-doc-bar></div>' +
      '<div class="doc-studio">' +
        '<div class="doc-preview-pane pv-scroll" data-doc-pv>' +
          '<div class="docx-host pv-anim" data-doc-preview></div>' +
          '<div class="doc-status hidden" data-doc-status><div class="spinner"></div><span>正在排版预览…</span></div>' +
        '</div>' +
        '<div class="doc-edit-pane pv-scroll hidden" data-doc-edit>' +
          '<div class="ed-paper-note"><span>' + cfg.editNote + '<span class="ed-paper-tip">提示：在版式预览里双击任意一段文字，可直接跳到对应的编辑块。</span></span></div>' +
          '<div class="doc-edit-paper pv-anim" data-doc-paper></div>' +
        '</div>' +
      '</div>';

    const barEl = body.querySelector('[data-doc-bar]');
    const previewPane = body.querySelector('[data-doc-pv]');
    const previewHost = body.querySelector('[data-doc-preview]');
    const statusEl = body.querySelector('[data-doc-status]');
    const editPane = body.querySelector('[data-doc-edit]');
    const paperEl = body.querySelector('[data-doc-paper]');

    function setStatus(on, text) {
      statusEl.classList.toggle('hidden', !on);
      const sp = statusEl.querySelector('span'); if (sp && text) sp.textContent = text;
    }
    function updateCount() {
      const el = barEl.querySelector('[data-doc-count]'); if (el) el.textContent = String(blocks.length);
      const ec = barEl.querySelector('[data-doc-heading]');
      opts.setExtra && opts.setExtra(cfg.extraPrefix + ' · ' + blocks.length + ' 段' + (canEdit ? ' · 可编辑' : ''));
    }
    function refreshDirty() {
      api.dirtyChip(dirty);
      const sb = barEl.querySelector('[data-save]'); if (sb) sb.disabled = !dirty;
      api.setDirtyState(dirty, doSave);
    }
    function paintBar() {
      barEl.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + cfg.color + '"></i><b>' + api.esc(cfg.label) + '</b></span>' +
        '<span class="chip"><b data-doc-count>' + blocks.length + '</b> 段</span>' +
        '<span class="chip">' + api.esc(cfg.chipText || '保留原版式与图片') + '</span>' +
        '<span class="strip-spacer"></span>' +
        (mode === 'edit' && canEdit ? '<button class="ed-tool-btn" data-doc-add title="在文稿末尾追加一个段落">＋ 添加段落</button>' : '') +
        (canEdit ?
          '<span class="edit-seg"><button class="mini-btn' + (mode === 'preview' ? ' on' : '') + '" data-doc-mode="preview">版式预览</button><button class="mini-btn' + (mode === 'edit' ? ' on' : '') + '" data-doc-mode="edit">编辑文稿</button></span>' :
          '<span class="chip warn">' + api.esc(cfg.blocked || '只读') + '</span>') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        (canEdit ? '<button class="mini-btn save-btn" data-save disabled>保存</button>' : '');
      barEl.querySelectorAll('[data-doc-mode]').forEach(function (b) {
        b.addEventListener('click', function () { switchMode(b.getAttribute('data-doc-mode')); });
      });
      const addBtn = barEl.querySelector('[data-doc-add]');
      if (addBtn) addBtn.addEventListener('click', function () { appendParagraph(); });
      const sb = barEl.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
      refreshDirty();
      updateCount();
    }
    function applyMode() {
      previewPane.classList.toggle('hidden', mode !== 'preview');
      editPane.classList.toggle('hidden', mode !== 'edit');
    }
    function syncChanges() {
      let any = false;
      for (let i = 0; i < blocks.length; i++) {
        const b = blocks[i];
        if (b.changed) { try { cfg.applyBlock(b); } catch (e) { console.warn('write block failed', e); } b.changed = false; any = true; }
      }
      return any;
    }
    function onBlockInput(block) {
      block.text = (block.el.textContent || '').replace(/\u00a0/g, ' ');
      block.changed = true;
      dirty = true;
      refreshDirty();
    }
    function makeWrap(block) {
      const wrap = createEl('div', 'doc-block-wrap');
      wrap.setAttribute('data-bid', block.bid);
      const tag = createEl('span', 'doc-block-tag', block.label || '正文');
      const el = createEl('div', 'doc-block ' + (block.cls || 'doc-p'));
      el.setAttribute('contenteditable', canEdit ? 'true' : 'false');
      el.setAttribute('spellcheck', 'false');
      el.setAttribute('data-doc-block', '');
      el.setAttribute('data-empty', block.emptyLabel || '（空白段落）');
      if (block.text) el.textContent = block.text;
      wrap.appendChild(tag); wrap.appendChild(el);
      if (canEdit) {
        const del = createEl('button', 'doc-block-del', '×');
        del.type = 'button'; del.title = '删除这一段'; del.setAttribute('aria-label', '删除这一段');
        del.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); deleteBlock(block); });
        wrap.appendChild(del);
      }
      block.el = el; block.wrapEl = wrap;
      if (canEdit) {
        el.addEventListener('input', function () { onBlockInput(block); });
        el.addEventListener('keydown', function (e) {
          if (e.isComposing || e.keyCode === 229) return;
          if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
            e.preventDefault();
            addParagraphAfter(block);
          } else if (e.key === 'Backspace' && !e.ctrlKey && !e.metaKey && (el.textContent || '') === '' && blocks.length > 1) {
            e.preventDefault();
            const prev = blocks[blocks.indexOf(block) - 1];
            deleteBlock(block);
            if (prev && prev.el) focusAtEnd(prev.el);
          }
        });
        el.addEventListener('paste', function (e) {
          e.preventDefault();
          const txt = (e.clipboardData || window.clipboardData).getData('text/plain') || '';
          let ok = false;
          try { ok = document.execCommand('insertText', false, txt); } catch (e2) {}
          if (!ok) {
            const sel = window.getSelection();
            if (sel && sel.rangeCount) {
              const r = sel.getRangeAt(0); r.deleteContents();
              const tn = document.createTextNode(txt); r.insertNode(tn);
              r.setStartAfter(tn); r.collapse(true);
              sel.removeAllRanges(); sel.addRange(r);
            }
            onBlockInput(block);
          }
        });
      }
      return wrap;
    }
    function buildPaper() {
      if (paperBuilt) return;
      paperEl.innerHTML = '';
      blocks.forEach(function (b) { b.el = null; paperEl.appendChild(makeWrap(b)); });
      paperBuilt = true;
    }
    function ensureXmlParagraphAfter(prevBlock, nb) {
      const el = cfg.insertXmlParagraph(prevBlock, '');
      nb.elRef = el;
      nb.changed = true;
    }
    function addParagraphAfter(block) {
      if (!canEdit) return;
      const idx = blocks.indexOf(block);
      const nb = { bid: nextBid(), text: '', cls: 'doc-p', label: cfg.defaultLabel || '正文', elRef: null, changed: true, isNew: true };
      ensureXmlParagraphAfter(block, nb);
      blocks.splice(idx + 1, 0, nb);
      const wrap = makeWrap(nb);
      block.wrapEl.parentNode.insertBefore(wrap, block.wrapEl.nextSibling);
      dirty = true; refreshDirty(); updateCount();
      focusAtEnd(nb.el, true);
      try { wrap.scrollIntoView({ block: 'nearest' }); } catch (e) {}
    }
    function appendParagraph() {
      if (!canEdit) return;
      if (!blocks.length) return;
      const last = blocks[blocks.length - 1];
      buildPaperIfNeeded();
      addParagraphAfter(last);
    }
    function buildPaperIfNeeded() { if (!paperBuilt) buildPaper(); if (!blocks.length) return; }
    function deleteBlock(block) {
      if (!canEdit || blocks.length <= 1) return;
      const idx = blocks.indexOf(block);
      if (idx < 0) return;
      blocks.splice(idx, 1);
      if (block.elRef && block.elRef.parentNode) block.elRef.parentNode.removeChild(block.elRef);
      if (block.wrapEl && block.wrapEl.parentNode) block.wrapEl.parentNode.removeChild(block.wrapEl);
      dirty = true; refreshDirty(); updateCount();
    }
    async function switchMode(next) {
      if (!canEdit || busy || next === mode) return;
      busy = true;
      try {
        if (next === 'preview') {
          syncChanges();
          mode = 'preview'; applyMode(); paintBar();
          await cfg.renderPreview(previewHost, token, setStatus);
        } else {
          mode = 'edit';
          buildPaperIfNeeded();
          applyMode(); paintBar();
        }
      } catch (e) {
        api.toast('切换失败：' + ((e && e.message) || e));
      } finally { busy = false; }
    }
    async function save() {
      if (!canEdit) return true;
      syncChanges();
      const data = await cfg.buildOutput();
      const r = await omni.writeBuffer(entry.path, data);
      if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      dirty = false;
      refreshDirty();
      if (opts.refreshMeta) opts.refreshMeta();
      if (cfg.afterSave) { try { cfg.afterSave(); } catch (e) {} }
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok) api.toast('已保存，已写回 ' + entry.name); }
      catch (e) { api.toast('保存失败：' + ((e && e.message) || e)); }
    }

    function normTxt(x) { return String(x || '').replace(/\s+/g, ''); }
    previewPane.addEventListener('dblclick', async function (ev) {
      if (!canEdit || mode !== 'preview' || busy) return;
      let node = ev.target;
      while (node && node !== previewPane && !((node.textContent || '').trim())) node = node.parentElement;
      const clicked = normTxt(node && node.textContent);
      if (!clicked) return;
      let target = null, bestLen = 0;
      blocks.forEach(function (b) {
        const bt = normTxt(b.text);
        if (!bt) return;
        if ((clicked.indexOf(bt) >= 0 || bt.indexOf(clicked) >= 0) && bt.length > bestLen) { target = b; bestLen = bt.length; }
      });
      if (!target) return;
      ev.preventDefault();
      await switchMode('edit');
      if (mode === 'edit' && target.el) {
        try { target.el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {}
        setTimeout(function () { focusAtEnd(target.el); }, 60);
      }
    });

    paintBar();
    applyMode();
    return cfg.renderPreview(previewHost, token, setStatus);
  }

  async function E_renderDocx(entry, body, token, opts, api) {
    const res = await omni.readBuffer(entry.path);
    api.check(token);
    const zip = await JSZip.loadAsync(api.toAB ? api.toAB(res.data) : res.data);
    const f = zip.file('word/document.xml');
    if (!f) throw new Error('DOCX 中缺少 word/document.xml');
    const xml = await f.async('string');
    api.check(token);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const W_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const allP = Array.prototype.filter.call(doc.getElementsByTagName('*'), function (e) {
      return e.localName === 'p' && ((e.namespaceURI || '').indexOf('wordprocessingml') >= 0 || !e.namespaceURI);
    });
    if (!allP.length) throw new Error('文档中没有可编辑的段落');
    function paraText(p) {
      let out = '';
      (function walk(node) {
        const kids = node.childNodes || [];
        for (let i = 0; i < kids.length; i++) {
          const ch = kids[i];
          if (ch.nodeType === 1) {
            const ln = ch.localName;
            if (ln === 't') out += ch.textContent || '';
            else if (ln === 'tab') out += '\t';
            else if (ln === 'br' || ln === 'cr') out += '\n';
            else walk(ch);
          }
        }
      })(p);
      return out;
    }
    function styleOf(p) {
      const pPr = firstDesc(p, 'pPr');
      const ps = pPr ? firstDesc(pPr, 'pStyle') : null;
      const val = String(attrByLocal(ps, 'val') || '').toLowerCase();
      if (val === 'title') return { cls: 'doc-title', label: '标题' };
      if (val === 'subtitle') return { cls: 'doc-subtitle', label: '副标题' };
      const hm = val.match(/^heading(\d+)$/);
      if (hm) { const n = Math.min(6, Math.max(1, parseInt(hm[1], 10))); return { cls: 'doc-h' + n, label: '标题 ' + n }; }
      if (val.indexOf('quote') >= 0) return { cls: 'doc-quote', label: '引用' };
      if (val.indexOf('listbullet') >= 0) return { cls: 'doc-li', label: '项目符号' };
      if (val.indexOf('listnumber') >= 0) return { cls: 'doc-li doc-ol', label: '编号列表' };
      return { cls: 'doc-p', label: '正文' };
    }
    const nextBid = (function () { let n = 0; return function () { return ++n; }; })();
    const blocks = allP.map(function (p) {
      const st = styleOf(p);
      return { bid: nextBid(), text: paraText(p), cls: st.cls, label: st.label, elRef: p, changed: false };
    });
    const nsOf = function (el) { return (el && el.lookupNamespaceURI && el.lookupNamespaceURI('w')) || W_NS; };
    function makeRun(doc, ns, text, rPr) {
      const r = doc.createElementNS(ns, 'w:r');
      if (rPr) r.appendChild(rPr.cloneNode(true));
      text.split('\n').forEach(function (line, i) {
        if (i > 0) r.appendChild(doc.createElementNS(ns, 'w:br'));
        if (line !== '') {
          const t = doc.createElementNS(ns, 'w:t');
          t.setAttribute('xml:space', 'preserve');
          t.textContent = line;
          r.appendChild(t);
        }
      });
      return r;
    }
    function applyDocxBlock(block) {
      const p = block.elRef; if (!p) return;
      const ns = nsOf(p);
      const doc2 = p.ownerDocument;
      // 记录首个带样式的 run 的 rPr 作为模板
      let rPrTpl = null;
      const runs = descAll(p, 'r');
      for (let i = 0; i < runs.length; i++) { const rp = firstDesc(runs[i], 'rPr'); if (rp) { rPrTpl = rp; break; } }
      // 保留段落属性、图片/对象/域代码 run
      const kept = [];
      const kids = Array.prototype.slice.call(p.childNodes);
      for (let i = 0; i < kids.length; i++) {
        const ch = kids[i];
        if (ch.nodeType !== 1) continue;
        const ln = ch.localName;
        if (ln === 'pPr') { kept.push(ch); continue; }
        if (ln === 'r' && (firstDesc(ch, 'drawing') || firstDesc(ch, 'pict') || firstDesc(ch, 'object') || firstDesc(ch, 'fldChar') || firstDesc(ch, 'instrText'))) { kept.push(ch); continue; }
      }
      while (p.firstChild) p.removeChild(p.firstChild);
      kept.forEach(function (k) { p.appendChild(k); });
      if (block.text !== '') p.appendChild(makeRun(doc2, ns, block.text, rPrTpl));
    }
    const apiColor = (window.Kinds && window.Kinds.META.docx && window.Kinds.META.docx.grad[0]) || '#1d4ed8';
    const canEdit = !entry._virtual && !res.truncated && res.size < 64 * 1024 * 1024;
    const blocked = api.editBlockReason(entry, res, 64 * 1024 * 1024) || (!canEdit ? '只读' : '');
    const optsRender = {
      className: 'docx', inWrapper: true, ignoreWidth: false, ignoreHeight: false,
      breakPages: true, renderHeaders: true, renderFooters: true, renderFootnotes: true,
      renderEndnotes: false, useBase64URL: true, ignoreLastRenderedPageBreak: true
    };
    function serializeDocx() {
      let s = new XMLSerializer().serializeToString(doc);
      if (!/^\s*<\?xml/.test(s)) s = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n' + s;
      return s;
    }
    async function makeDocxBuffer() {
      zip.file('word/document.xml', serializeDocx());
      const ab = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
      return new Uint8Array(ab);
    }
    return mountBlockEditor({
      entry: entry, body: body, token: token, opts: opts, api: api,
      label: String(entry.ext || '').toLowerCase() === 'wps' ? 'WPS 文字 (.wps)' : 'Word 文稿', color: apiColor, chipText: '保留版式 / 图片 / 页眉页脚', extraPrefix: String(entry.ext || '').toLowerCase() === 'wps' ? ' · WPS 文字（OOXML）' : ' · DOCX 文稿',
      canEdit: canEdit, blocked: blocked, blocks: blocks,
      editNote: '<b>纸面编辑</b> · 点击任意段落直接修改，Enter 新建下一段，段落左侧显示样式标签；保存时只重写改动过的段落，原文档的版式、图片、表格与页眉页脚保持不变。',
      defaultLabel: '正文', emptyLabel: '（空白段落 / 图片）',
      applyBlock: applyDocxBlock,
      insertXmlParagraph: function (prevBlock) {
        const ref = prevBlock.elRef;
        const ns = nsOf(ref);
        const p = ref.ownerDocument.createElementNS(ns, 'w:p');
        if (ref.parentNode) ref.parentNode.insertBefore(p, ref.nextSibling);
        else ref.appendChild(p);
        return p;
      },
      buildOutput: makeDocxBuffer,
      renderPreview: async function (host, tk, setStatus) {
        setStatus && setStatus(true, '正在排版预览…');
        host.innerHTML = '';
        try {
          const data = await makeDocxBuffer();
          if (!window.docx || !window.docx.renderAsync) throw new Error('docx-preview 未加载');
          await window.docx.renderAsync(data.buffer, host, null, optsRender);
          if (tk !== token) return;
        } catch (e) {
          if (tk !== token) return;
          console.warn('docx-preview failed, fallback:', e);
          const warn = createEl('div', 'notice info');
          warn.style.cssText = 'width:min(840px,100%);margin:0 auto 16px';
          warn.innerHTML = '<svg class="ic"><use href="#i-info"/></svg><span>版式渲染失败，已回退为文本预览；仍可切换到「编辑文稿」修改文字。</span>';
          const box = createEl('div', 'docx-fallback rich');
          blocks.forEach(function (b) {
            const p = createEl('p', b.cls);
            p.textContent = b.text;
            if (b.text) box.appendChild(p);
          });
          host.innerHTML = ''; host.appendChild(warn); host.appendChild(box);
        }
        setStatus && setStatus(false);
      }
    });
  }
  E.renderDocx = E_renderDocx;

  /* -------- ODT -------- */
  async function E_renderOdt(entry, body, token, opts, api) {
    const res = await omni.readBuffer(entry.path, { maxBytes: 60 * 1024 * 1024 });
    api.check(token);
    const zip = await JSZip.loadAsync(res.data instanceof Uint8Array ? res.data.buffer.slice(res.data.byteOffset, res.data.byteOffset + res.data.byteLength) : res.data);
    const f = zip.file('content.xml');
    if (!f) throw new Error('ODT 文件中缺少 content.xml');
    const xml = await f.async('string');
    api.check(token);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const T_NS = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
    const isTextDoc = function (n) {
      return (n.localName === 'p' || n.localName === 'h') && ((n.namespaceURI || '') === T_NS || (!n.namespaceURI && String(n.nodeName || '').indexOf('text:') === 0));
    };
    const allNodes = Array.prototype.filter.call(doc.getElementsByTagName('*'), isTextDoc);
    if (!allNodes.length) throw new Error('ODT 文档中没有可编辑的段落');
    function odtText(el) {
      let out = '';
      (function walk(node) {
        const kids = node.childNodes || [];
        for (let i = 0; i < kids.length; i++) {
          const ch = kids[i];
          if (ch.nodeType === 3 || ch.nodeType === 4) out += ch.nodeValue || '';
          else if (ch.nodeType === 1) {
            const ln = ch.localName;
            if (ln === 's') { const c = parseInt(attrByLocal(ch, 'c') || '1', 10); out += new Array(Math.max(1, isNaN(c) ? 1 : c) + 1).join(' '); }
            else if (ln === 'tab') out += '\t';
            else if (ln === 'line-break') out += '\n';
            else walk(ch);
          }
        }
      })(el);
      return out;
    }
    function styleOfOdt(el) {
      if (el.localName === 'h') {
        const lv = parseInt(attrByLocal(el, 'outline-level') || '1', 10) || 1;
        if (lv <= 1) return { cls: 'doc-title', label: '标题' };
        const n = Math.min(6, lv);
        return { cls: 'doc-h' + Math.min(4, n - 1), label: '标题 ' + lv };
      }
      const sn = String(attrByLocal(el, 'style-name') || '').toLowerCase();
      if (sn.indexOf('quote') >= 0) return { cls: 'doc-quote', label: '引用' };
      if (sn.indexOf('list') >= 0) return { cls: 'doc-li', label: '列表' };
      return { cls: 'doc-p', label: '正文' };
    }
    const nextBid = (function () { let n = 0; return function () { return ++n; }; })();
    const blocks = allNodes.map(function (el) {
      const st = styleOfOdt(el);
      return { bid: nextBid(), text: odtText(el), cls: st.cls, label: st.label, elRef: el, changed: false };
    });
    const canEdit = !entry._virtual && !res.truncated && res.size < 64 * 1024 * 1024;
    const blocked = api.editBlockReason(entry, res, 60 * 1024 * 1024) || (!canEdit ? '只读' : '');
    function serializeContent() {
      let s = new XMLSerializer().serializeToString(doc);
      if (!/^\s*<\?xml/.test(s)) s = '<?xml version="1.0" encoding="UTF-8"?>\n' + s;
      return s;
    }
    async function makeOdtBuffer() {
      zip.file('content.xml', serializeContent());
      const ab = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
      return new Uint8Array(ab);
    }
    function applyOdtBlock(block) {
      const el = block.elRef; if (!el) return;
      while (el.firstChild) el.removeChild(el.firstChild);
      if (block.text !== '') el.appendChild(el.ownerDocument.createTextNode(block.text));
    }
    function makeParagraph(doc2, prev) {
      const ns = prev.namespaceURI || T_NS;
      let prefix = 'text';
      try { prefix = (prev.lookupPrefix && prev.lookupPrefix(ns)) || (doc2.documentElement.lookupPrefix && doc2.documentElement.lookupPrefix(ns)) || 'text'; } catch (e) {}
      return doc2.createElementNS(ns, prefix + ':p');
    }
    const apiColor = (window.Kinds && window.Kinds.META.odt && window.Kinds.META.odt.grad[0]) || '#0f766e';
    return mountBlockEditor({
      entry: entry, body: body, token: token, opts: opts, api: api,
      label: 'OpenDocument 文本', color: apiColor, chipText: '简化还原版式', extraPrefix: ' · ODT 文稿',
      canEdit: canEdit, blocked: blocked, blocks: blocks,
      editNote: '<b>纸面编辑</b> · 点击段落直接修改文字，Enter 新建下一段；保存时写回 content.xml，保留未修改段落的原有结构与样式。',
      defaultLabel: '正文', emptyLabel: '（空白段落）',
      applyBlock: applyOdtBlock,
      insertXmlParagraph: function (prevBlock) {
        const ref = prevBlock.elRef;
        const p = makeParagraph(ref.ownerDocument, ref);
        if (ref.parentNode) ref.parentNode.insertBefore(p, ref.nextSibling);
        return p;
      },
      buildOutput: makeOdtBuffer,
      renderPreview: async function (host, tk, setStatus) {
        setStatus && setStatus(true, '正在还原版式…');
        const html = api.odtToHtml(serializeContent());
        if (tk !== token) return;
        host.innerHTML = '<div class="doc-preview-paper odt-paper pv-anim">' + html + '</div>';
        setStatus && setStatus(false);
      }
    });
  }
  E.renderOdt = E_renderOdt;

  /* ============================================================
   * 3. ODP 演示文稿：逐页文字编辑
   * ============================================================ */
  E.renderOdp = async function (entry, body, token, opts, api) {
    const res = await omni.readBuffer(entry.path);
    api.check(token);
    const zip = await JSZip.loadAsync(res.data);
    const f = zip.file('content.xml');
    if (!f) throw new Error('ODP 文件中缺少 content.xml');
    const xml = await f.async('string');
    api.check(token);
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const DRAW_NS = 'urn:oasis:names:tc:opendocument:xmlns:drawing:1.0';
    const T_NS = 'urn:oasis:names:tc:opendocument:xmlns:text:1.0';
    let pages = Array.prototype.slice.call(doc.getElementsByTagNameNS(DRAW_NS, 'page'));
    if (!pages.length) pages = Array.prototype.slice.call(doc.getElementsByTagNameNS(T_NS, 'page'));
    if (!pages.length) throw new Error('ODP 中没有可解析的幻灯片');
    function textOf(el) {
      let out = '';
      (function walk(node) {
        const kids = node.childNodes || [];
        for (let i = 0; i < kids.length; i++) {
          const ch = kids[i];
          if (ch.nodeType === 3 || ch.nodeType === 4) out += ch.nodeValue || '';
          else if (ch.nodeType === 1) {
            const ln = ch.localName;
            if (ln === 's') { const c = parseInt(attrByLocal(ch, 'c') || '1', 10); out += new Array(Math.max(1, isNaN(c) ? 1 : c) + 1).join(' '); }
            else if (ln === 'tab') out += '\t';
            else if (ln === 'line-break') out += '\n';
            else walk(ch);
          }
        }
      })(el);
      return out;
    }
    const slides = pages.map(function (pg, i) {
      let ps = Array.prototype.slice.call(pg.getElementsByTagNameNS(T_NS, 'p'));
      if (!ps.length) ps = Array.prototype.slice.call(pg.getElementsByTagName('*')).filter(function (n) { return n.localName === 'p'; });
      const paras = ps.map(function (pEl) { return { el: pEl, text: textOf(pEl) }; });
      return { idx: i + 1, paras: paras };
    });
    const canEdit = !entry._virtual && !res.truncated && res.size < 64 * 1024 * 1024;
    const blocked = api.editBlockReason(entry, res, 64 * 1024 * 1024) || (!canEdit ? '只读' : '');
    let mode = 'preview';
    let dirty = false;
    let busy = false;
    const color = (window.Kinds && window.Kinds.META.odp && window.Kinds.META.odp.grad[0]) || '#ea580c';

    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-odp-bar></div>' +
      '<div class="pptx-scroll pv-scroll" data-odp-pv><div class="pptx-host pv-anim" data-odp-preview></div></div>' +
      '<div class="pptx-scroll pv-scroll hidden" data-odp-edit><div class="pptx-edit-card">' +
        '<div class="ed-paper-note"><span><b>文字大纲编辑</b> · 逐页修改文字，保留原幻灯片的页面顺序与其它对象；保存后写回 content.xml，可用 LibreOffice / WPS 打开继续调整版式。</span></div>' +
        '<div class="pptx-edit-cards" data-odp-cards></div>' +
      '</div></div>';
    const barEl = body.querySelector('[data-odp-bar]');
    const pvPane = body.querySelector('[data-odp-pv]');
    const editPane = body.querySelector('[data-odp-edit]');
    const previewEl = body.querySelector('[data-odp-preview]');
    const cardsEl = body.querySelector('[data-odp-cards]');

    function previewHtml() {
      return '<div class="ed-paper-note"><span>ODP 演示文稿 · 按幻灯片提取的文字大纲（共 ' + slides.length + ' 页）</span></div>' +
        '<div class="odp-cards">' + slides.map(function (sl) {
          const lines = sl.paras.map(function (p) { return p.text.trim(); }).filter(Boolean);
          const first = lines.length ? lines[0] : '';
          const rest = lines.slice(1);
          return '<div class="odp-card"><div class="odp-card-no">' + String(sl.idx).padStart(2, '0') + '</div>' +
            '<div class="odp-card-body"><div class="odp-card-title' + (first ? '' : ' empty') + '">' + api.esc(first || '（本页没有可提取的文字）') + '</div>' +
            (rest.length ? '<div class="odp-card-lines">' + rest.map(function (l) { return '<p>' + api.esc(l) + '</p>'; }).join('') + '</div>' : '') +
            '</div></div>';
        }).join('') + '</div>';
    }
    function refreshDirty() {
      api.dirtyChip(dirty);
      const sb = barEl.querySelector('[data-save]'); if (sb) sb.disabled = !dirty;
      api.setDirtyState(dirty, save);
    }
    function paintBar() {
      barEl.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + color + '"></i><b>OpenDocument 演示</b></span>' +
        '<span class="chip">共 <b>' + slides.length + '</b> 页</span>' +
        '<span class="chip">文字大纲</span>' +
        '<span class="strip-spacer"></span>' +
        (canEdit ?
          '<span class="edit-seg"><button class="mini-btn' + (mode === 'preview' ? ' on' : '') + '" data-odp-mode="preview">幻灯片大纲</button><button class="mini-btn' + (mode === 'edit' ? ' on' : '') + '" data-odp-mode="edit">编辑文字</button></span>' :
          '<span class="chip warn">' + api.esc(blocked || '只读') + '</span>') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        (canEdit ? '<button class="mini-btn save-btn" data-save disabled>保存</button>' : '');
      barEl.querySelectorAll('[data-odp-mode]').forEach(function (b) {
        b.addEventListener('click', function () { switchMode(b.getAttribute('data-odp-mode')); });
      });
      const sb = barEl.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
      refreshDirty();
    }
    function autoGrow(el) { el.style.height = 'auto'; el.style.height = Math.max(34, el.scrollHeight) + 'px'; }
    function buildEditCards() {
      cardsEl.innerHTML = '';
      slides.forEach(function (sl, si) {
        const card = createEl('div', 'pptx-edit-slide');
        const head = createEl('div', 'pptx-edit-slide-h');
        head.innerHTML = '<span>幻灯片 ' + (si + 1) + '</span><span class="pptx-edit-count">' + sl.paras.length + ' 段文字</span>';
        card.appendChild(head);
        if (!sl.paras.length) { card.appendChild(createEl('div', 'pptx-edit-empty', '这一页没有可编辑的文字')); }
        sl.paras.forEach(function (p) {
          const ta = createEl('textarea', 'ppt-text-input');
          ta.rows = 1; ta.spellcheck = false;
          ta.value = p.text; ta.placeholder = '（空文本）';
          ta.addEventListener('input', function () {
            p.el.textContent = ta.value;
            dirty = true; refreshDirty(); autoGrow(ta);
          });
          card.appendChild(ta);
          setTimeout(function () { autoGrow(ta); }, 0);
        });
        cardsEl.appendChild(card);
      });
    }
    function switchMode(next) {
      if (busy || next === mode) return;
      if (next === 'preview') {
        previewEl.innerHTML = previewHtml();
        mode = 'preview'; pvPane.classList.remove('hidden'); editPane.classList.add('hidden'); paintBar();
      } else {
        mode = 'edit'; pvPane.classList.add('hidden'); editPane.classList.remove('hidden'); paintBar();
      }
    }
    async function save() {
      if (!canEdit) return true;
      const s = new XMLSerializer().serializeToString(doc);
      zip.file('content.xml', /^\s*<\?xml/.test(s) ? s : ('<?xml version="1.0" encoding="UTF-8"?>\n' + s));
      const ab = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
      const r = await omni.writeBuffer(entry.path, new Uint8Array(ab));
      if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      dirty = false; refreshDirty();
      if (opts.refreshMeta) opts.refreshMeta();
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok) api.toast('已保存，已写回 ' + entry.name); }
      catch (e) { api.toast('保存失败：' + ((e && e.message) || e)); }
    }

    opts.setExtra(' · OpenDocument 演示 · ' + slides.length + ' 页' + (canEdit ? ' · 可编辑文字' : ''));
    previewEl.innerHTML = previewHtml();
    paintBar();
    if (canEdit) buildEditCards();
  };

  /* ============================================================
   * 4. SVG 矢量图：实时预览 + 源码编辑
   * ============================================================ */
  E.renderSvg = async function (entry, body, token, opts, api) {
    const res = await omni.readText(entry.path, { maxBytes: 16 * 1024 * 1024 });
    api.check(token);
    const eol = api.detectEol(res.text);
    let savedSource = api.toLf(res.text);
    let source = savedSource;
    let dirty = false;
    let mode = 'preview';
    const blocked = api.editBlockReason(entry, res, 16 * 1024 * 1024);
    const canEdit = !blocked;
    let blobUrl = '';
    let debounce = null;
    const color = (window.Kinds && window.Kinds.META.image && window.Kinds.META.image.grad[0]) || '#f97316';

    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-svg-bar></div>' +
      '<div class="svg-shell">' +
        '<div class="svg-preview-pane pv-scroll" data-svg-pv>' +
          '<div class="svg-stage" data-svg-stage><img data-svg-img alt="SVG 预览" draggable="false"><div class="svg-error hidden" data-svg-err>SVG 源码存在错误，暂时无法渲染预览</div></div>' +
        '</div>' +
        '<div class="svg-code-pane hidden" data-svg-code>' +
          '<div class="ed-code-wrap"><pre class="ed-gutter" data-svg-gutter aria-hidden="true">1</pre><textarea class="ed-code-ta" data-svg-src spellcheck="false" wrap="off"' + (canEdit ? '' : ' readonly') + '></textarea></div>' +
        '</div>' +
      '</div>';
    const barEl = body.querySelector('[data-svg-bar]');
    const pvPane = body.querySelector('[data-svg-pv]');
    const codePane = body.querySelector('[data-svg-code]');
    const imgEl = body.querySelector('[data-svg-img]');
    const stageEl = body.querySelector('[data-svg-stage]');
    const errEl = body.querySelector('[data-svg-err]');
    const ta = body.querySelector('[data-svg-src]');
    const gutter = body.querySelector('[data-svg-gutter]');
    ta.value = source;

    function updateGutter() {
      const n = ta.value.split('\n').length;
      let out = '';
      for (let i = 1; i <= n; i++) out += i + '\n';
      gutter.textContent = out;
      gutter.scrollTop = ta.scrollTop;
    }
    function setPreview(src) {
      errEl.classList.add('hidden'); imgEl.classList.remove('hidden');
      const old = blobUrl;
      blobUrl = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml;charset=utf-8' }));
      imgEl.src = blobUrl;
      if (old) setTimeout(function () { try { URL.revokeObjectURL(old); } catch (e) {} }, 500);
    }
    imgEl.addEventListener('load', function () {
      errEl.classList.add('hidden'); imgEl.classList.remove('hidden');
      const dim = imgEl.naturalWidth + ' × ' + imgEl.naturalHeight + ' px';
      const dEl = barEl.querySelector('[data-svg-dims]'); if (dEl) dEl.textContent = dim;
    });
    imgEl.addEventListener('error', function () {
      imgEl.classList.add('hidden'); errEl.classList.remove('hidden');
    });
    if (api.onCleanup) api.onCleanup(function () { if (blobUrl) { try { URL.revokeObjectURL(blobUrl); } catch (e) {} } clearTimeout(debounce); });

    function refreshDirty() {
      api.dirtyChip(dirty);
      const sb = barEl.querySelector('[data-save]'); if (sb) sb.disabled = !dirty;
      api.setDirtyState(dirty, save);
    }
    function paintBar() {
      barEl.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + color + '"></i><b>SVG 矢量图</b></span>' +
        '<span class="chip" data-svg-dims>—</span>' +
        '<span class="chip">编码 <b>' + api.esc(res.encoding) + '</b></span>' +
        '<span class="chip">共 <b data-svg-lines>' + ta.value.split('\n').length.toLocaleString() + '</b> 行</span>' +
        '<span class="strip-spacer"></span>' +
        '<span class="edit-seg"><button class="mini-btn' + (mode === 'preview' ? ' on' : '') + '" data-svg-mode="preview">图形预览</button><button class="mini-btn' + (mode === 'edit' ? ' on' : '') + '" data-svg-mode="edit">源码编辑</button></span>' +
        (!canEdit ? '<span class="chip warn">' + api.esc(blocked) + '</span>' : '') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        (canEdit ? '<button class="mini-btn save-btn" data-save disabled>保存</button>' : '');
      barEl.querySelectorAll('[data-svg-mode]').forEach(function (b) {
        b.addEventListener('click', function () { setMode(b.getAttribute('data-svg-mode')); });
      });
      const sb = barEl.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
      refreshDirty();
    }
    function setMode(next) {
      if (next === mode) return;
      if (next === 'edit') { ta.value = source; updateGutter(); }
      mode = next;
      pvPane.classList.toggle('hidden', mode !== 'preview');
      codePane.classList.toggle('hidden', mode !== 'edit');
      paintBar();
      if (mode === 'preview') setPreview(source);
    }
    async function save() {
      if (!canEdit) return true;
      const out = api.fromLf(source, eol);
      const r = await omni.writeText(entry.path, out, { encoding: res.encoding });
      if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      savedSource = source;
      dirty = false;
      refreshDirty();
      if (opts.refreshMeta) opts.refreshMeta();
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok) api.toast('已保存'); }
      catch (e) { api.toast('保存失败：' + ((e && e.message) || e)); }
    }
    ta.addEventListener('input', function () {
      source = ta.value;
      updateGutter();
      dirty = source !== savedSource;
      refreshDirty();
      const lEl = barEl.querySelector('[data-svg-lines]'); if (lEl) lEl.textContent = source.split('\n').length.toLocaleString();
      clearTimeout(debounce);
      debounce = setTimeout(function () { if (mode === 'preview') setPreview(source); }, 260);
    });
    ta.addEventListener('scroll', function () { gutter.scrollTop = ta.scrollTop; });
    ta.addEventListener('keydown', function (e) {
      if (e.key === 'Tab' && canEdit) {
        e.preventDefault();
        const st = ta.selectionStart, en = ta.selectionEnd;
        ta.setRangeText('  ', st, en, 'end');
        source = ta.value; updateGutter(); dirty = source !== savedSource; refreshDirty();
      }
    });
    setPreview(source);
    updateGutter();
    paintBar();
    opts.setExtra(' · SVG 矢量图 · ' + (canEdit ? '可编辑源码' : '只读'));
  };

  /* ============================================================
   * 5. 图片编辑器：旋转 / 翻转 / 光色调整 / 预设滤镜
   * ============================================================ */
  const IMG_EDIT_FORMATS = {
    jpg: { mime: 'image/jpeg', q: 0.92, label: 'JPEG' }, jpeg: { mime: 'image/jpeg', q: 0.92, label: 'JPEG' },
    jfif: { mime: 'image/jpeg', q: 0.92, label: 'JPEG' }, pjpeg: { mime: 'image/jpeg', q: 0.92, label: 'JPEG' },
    pjp: { mime: 'image/jpeg', q: 0.92, label: 'JPEG' }, png: { mime: 'image/png', label: 'PNG' },
    webp: { mime: 'image/webp', q: 0.92, label: 'WebP' }, bmp: { mime: 'image/bmp', label: 'BMP' }
  };
  E.canEditImage = function (entry) {
    if (!entry || entry._virtual) return false;
    return !!IMG_EDIT_FORMATS[String(entry.ext || '').toLowerCase()];
  };
  function encodeBmp(canvas) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    const data = ctx.getImageData(0, 0, w, h).data;
    const rowSize = Math.floor((24 * w + 31) / 32) * 4;
    const size = 54 + rowSize * h;
    const out = new Uint8Array(size);
    const dv = new DataView(out.buffer);
    out[0] = 0x42; out[1] = 0x4D;
    dv.setUint32(2, size, true); dv.setUint32(10, 54, true); dv.setUint32(14, 40, true);
    dv.setInt32(18, w, true); dv.setInt32(22, h, true);
    dv.setUint16(26, 1, true); dv.setUint16(28, 24, true);
    dv.setUint32(34, rowSize * h, true);
    for (let y = 0; y < h; y++) {
      const srcY = h - 1 - y;
      const rowOff = 54 + y * rowSize;
      for (let x = 0; x < w; x++) {
        const i = (srcY * w + x) * 4;
        const o = rowOff + x * 3;
        out[o] = data[i + 2]; out[o + 1] = data[i + 1]; out[o + 2] = data[i];
      }
    }
    return out;
  }

  E.openImageEditor = async function (entry, body, token, opts, api) {
    const ext = String(entry.ext || '').toLowerCase();
    const fmt = IMG_EDIT_FORMATS[ext];
    if (!fmt) throw new Error('当前图片格式暂不支持写回编辑');
    if (!entry.url) throw new Error('图片尚未准备就绪');
    const img = new Image();
    img.decoding = 'async';
    const loaded = new Promise(function (resolve, reject) {
      img.onload = resolve;
      img.onerror = function () { reject(new Error('图片解码失败，可能文件已损坏')); };
    });
    img.src = entry.url;
    await loaded;
    api.check(token);
    const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
    if (!W || !H) throw new Error('无法读取图片尺寸');
    let rot = 0, flipH = false, flipV = false;
    let adj = { brightness: 100, contrast: 100, saturation: 100 };
    let baseline = JSON.stringify({ rot: 0, flipH: false, flipV: false, adj: adj });
    const PRESETS = [
      { id: 'orig', name: '原图', v: { brightness: 100, contrast: 100, saturation: 100 } },
      { id: 'vivid', name: '明快', v: { brightness: 106, contrast: 108, saturation: 118 } },
      { id: 'soft', name: '柔和', v: { brightness: 104, contrast: 94, saturation: 108 } },
      { id: 'bw', name: '黑白', v: { brightness: 102, contrast: 110, saturation: 0 } },
      { id: 'film', name: '胶片', v: { brightness: 97, contrast: 105, saturation: 86 } }
    ];
    const color = (window.Kinds && window.Kinds.META.image && window.Kinds.META.image.grad[0]) || '#f97316';

    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-im-bar></div>' +
      '<div class="imged-layout">' +
        '<div class="imged-stage pv-scroll">' +
          '<div class="imged-paper"><canvas data-im-preview></canvas></div>' +
        '</div>' +
        '<aside class="imged-panel">' +
          '<div class="imged-sec">' +
            '<div class="imged-sec-h">滤镜预设</div>' +
            '<div class="imged-presets">' + PRESETS.map(function (p) { return '<button class="imged-preset" data-im-preset="' + p.id + '">' + p.name + '</button>'; }).join('') + '</div>' +
          '</div>' +
          '<div class="imged-sec">' +
            '<div class="imged-sec-h">方向与翻转</div>' +
            '<div class="imged-btnrow">' +
              '<button class="ed-tool-btn" data-im-rot="-90" title="逆时针旋转 90°">↺ 左转</button>' +
              '<button class="ed-tool-btn" data-im-rot="90" title="顺时针旋转 90°">↻ 右转</button>' +
              '<button class="ed-tool-btn" data-im-fliph title="水平翻转">⇋ 水平</button>' +
              '<button class="ed-tool-btn" data-im-flipv title="垂直翻转">⇅ 垂直</button>' +
            '</div>' +
          '</div>' +
          '<div class="imged-sec">' +
            '<div class="imged-sec-h">光色调整</div>' +
            '<div class="imged-slider"><div class="imged-slider-head"><span>亮度</span><b data-im-val="brightness">100</b></div><input type="range" min="50" max="150" step="1" value="100" data-im-range="brightness"></div>' +
            '<div class="imged-slider"><div class="imged-slider-head"><span>对比度</span><b data-im-val="contrast">100</b></div><input type="range" min="50" max="150" step="1" value="100" data-im-range="contrast"></div>' +
            '<div class="imged-slider"><div class="imged-slider-head"><span>饱和度</span><b data-im-val="saturation">100</b></div><input type="range" min="0" max="200" step="1" value="100" data-im-range="saturation"></div>' +
          '</div>' +
          '<div class="imged-sec imged-foot-sec">' +
            '<button class="ed-tool-btn" data-im-reset>恢复默认参数</button>' +
            '<div class="imged-save-note">保存将写回原文件，重新编码为 ' + fmt.label + (fmt.q ? '（质量 ' + Math.round(fmt.q * 100) + '%）' : '（无损）') + '</div>' +
          '</div>' +
        '</aside>' +
      '</div>';

    const barEl = body.querySelector('[data-im-bar]');
    const previewCanvas = body.querySelector('[data-im-preview]');
    const panel = body.querySelector('.imged-panel');
    function filterStr(a) { return 'brightness(' + a.brightness + '%) contrast(' + a.contrast + '%) saturate(' + a.saturation + '%)'; }
    function snapshot() { return JSON.stringify({ rot: rot, flipH: flipH, flipV: flipV, adj: adj }); }
    function isDirty() { return snapshot() !== baseline; }
    function drawTo(canvas, maxDim) {
      const swap = (rot % 180) !== 0;
      const outW = swap ? H : W, outH = swap ? W : H;
      const scale = maxDim ? Math.min(1, maxDim / Math.max(outW, outH)) : 1;
      canvas.width = Math.max(1, Math.round(outW * scale));
      canvas.height = Math.max(1, Math.round(outH * scale));
      const ctx = canvas.getContext('2d');
      ctx.save();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rot * Math.PI / 180);
      ctx.scale((flipH ? -1 : 1) * scale, (flipV ? -1 : 1) * scale);
      ctx.filter = filterStr(adj);
      ctx.drawImage(img, -W / 2, -H / 2, W, H);
      ctx.restore();
    }
    function refreshDirty() {
      const d = isDirty();
      api.dirtyChip(d);
      const sb = barEl.querySelector('[data-save]'); if (sb) sb.disabled = !d;
      api.setDirtyState(d, save);
    }
    function syncControls() {
      panel.querySelectorAll('[data-im-range]').forEach(function (inp) {
        const k = inp.getAttribute('data-im-range');
        inp.value = adj[k];
        const vEl = panel.querySelector('[data-im-val="' + k + '"]'); if (vEl) vEl.textContent = String(adj[k]);
      });
      panel.querySelectorAll('[data-im-preset]').forEach(function (b) {
        const p = PRESETS.filter(function (x) { return x.id === b.getAttribute('data-im-preset'); })[0];
        const on = p && p.v.brightness === adj.brightness && p.v.contrast === adj.contrast && p.v.saturation === adj.saturation;
        b.classList.toggle('on', !!on);
      });
      const rotChip = barEl.querySelector('[data-im-rotinfo]');
      if (rotChip) rotChip.textContent = '旋转 ' + ((rot % 360 + 360) % 360) + '°' + (flipH ? ' · 水平翻转' : '') + (flipV ? ' · 垂直翻转' : '');
    }
    function repaint() {
      drawTo(previewCanvas, 1500);
      syncControls();
      refreshDirty();
    }
    function paintBar() {
      barEl.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + color + '"></i><b>图片编辑</b></span>' +
        '<span class="chip"><b>' + W + ' × ' + H + '</b> px</span>' +
        '<span class="chip">' + fmt.label + '</span>' +
        '<span class="chip" data-im-rotinfo>旋转 0°</span>' +
        '<span class="strip-spacer"></span>' +
        '<button class="mini-btn" data-im-exit title="返回预览（Esc）">← 返回预览</button>' +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        '<button class="mini-btn save-btn" data-save disabled>保存</button>';
      const sb = barEl.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
      const eb = barEl.querySelector('[data-im-exit]');
      if (eb) eb.addEventListener('click', function () { requestExit(); });
      refreshDirty();
    }
    async function save() {
      const outCanvas = document.createElement('canvas');
      drawTo(outCanvas, 0);
      let bytes;
      if (fmt.mime === 'image/bmp') bytes = encodeBmp(outCanvas);
      else {
        const blob = await new Promise(function (resolve) { outCanvas.toBlob(resolve, fmt.mime, fmt.q); });
        if (!blob) throw new Error('当前环境无法把图片编码为 ' + fmt.label);
        bytes = new Uint8Array(await blob.arrayBuffer());
      }
      const r = await omni.writeBuffer(entry.path, bytes);
      if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      baseline = snapshot();
      refreshDirty();
      // 避免 Chromium 复用旧的 file:// 图片缓存：写入后追加缓存标记（直接保存和退出时保存都生效）
      if (entry.url) entry.url = String(entry.url).split('?')[0] + '?v=' + Date.now();
      if (opts.refreshMeta) opts.refreshMeta();
      return true;
    }
    async function doSave() {
      try {
        const ok = await save();
        if (ok) {
          api.toast('已保存，已写回 ' + entry.name);
          if (opts.reloadCurrent) setTimeout(function () { try { opts.reloadCurrent(); } catch (e) {} }, 120);
        }
      } catch (e) { api.toast('保存失败：' + ((e && e.message) || e)); }
    }
    let exiting = false;
    async function requestExit() {
      if (exiting) return;
      exiting = true;
      try {
        if (isDirty()) {
          let proceed = false;
          if (typeof opts.askDirty === 'function') proceed = await opts.askDirty();
          else proceed = window.confirm('有未保存的修改，确定放弃修改并返回预览吗？');
          if (!proceed) return;
        }
        if (opts.reloadCurrent) opts.reloadCurrent();
        else { api.setDirtyState(false, null); if (opts.render) opts.render(); }
      } finally { exiting = false; }
    }
    function onImKey(e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('.confirm-modal:not(.hidden), .pop-menu:not(.hidden), #ctxMenu:not(.hidden)')) return;
      const lb = document.getElementById('lightbox'); if (lb && !lb.classList.contains('hidden')) return;
      e.preventDefault(); e.stopPropagation();
      requestExit();
    }
    document.addEventListener('keydown', onImKey, true);
    if (api.onCleanup) api.onCleanup(function () { document.removeEventListener('keydown', onImKey, true); });

    panel.addEventListener('click', function (e) {
      const presetBtn = e.target.closest('[data-im-preset]');
      if (presetBtn) {
        const p = PRESETS.filter(function (x) { return x.id === presetBtn.getAttribute('data-im-preset'); })[0];
        if (p) { adj = { brightness: p.v.brightness, contrast: p.v.contrast, saturation: p.v.saturation }; repaint(); }
        return;
      }
      const rotBtn = e.target.closest('[data-im-rot]');
      if (rotBtn) { rot = (rot + parseInt(rotBtn.getAttribute('data-im-rot'), 10)) % 360; repaint(); return; }
      if (e.target.closest('[data-im-fliph]')) { flipH = !flipH; repaint(); return; }
      if (e.target.closest('[data-im-flipv]')) { flipV = !flipV; repaint(); return; }
      if (e.target.closest('[data-im-reset]')) {
        rot = 0; flipH = false; flipV = false; adj = { brightness: 100, contrast: 100, saturation: 100 };
        repaint();
      }
    });
    panel.addEventListener('input', function (e) {
      const inp = e.target.closest('[data-im-range]');
      if (!inp) return;
      const k = inp.getAttribute('data-im-range');
      adj[k] = parseInt(inp.value, 10) || 0;
      const vEl = panel.querySelector('[data-im-val="' + k + '"]'); if (vEl) vEl.textContent = String(adj[k]);
      drawTo(previewCanvas, 1500);
      panel.querySelectorAll('[data-im-preset]').forEach(function (b) {
        const p = PRESETS.filter(function (x) { return x.id === b.getAttribute('data-im-preset'); })[0];
        const on = p && p.v.brightness === adj.brightness && p.v.contrast === adj.contrast && p.v.saturation === adj.saturation;
        b.classList.toggle('on', !!on);
      });
      refreshDirty();
    });

    paintBar();
    repaint();
    opts.setExtra(' · ' + W + ' × ' + H + ' px · 可编辑图片');
  };

  /* ============================================================
   * 6. PDF 页面整理：排序 / 旋转 / 删除 / 复制 / 追加空白页
   * ============================================================ */
  E.openPdfOrganizer = async function (entry, body, token, opts, api, ctx) {
    if (!window.PDFLib) throw new Error('PDF 编辑组件未加载');
    const pageCount = ctx.pageCount;
    let uid = 0;
    let pages = [];
    for (let i = 0; i < pageCount; i++) pages.push({ id: ++uid, src: i, rot: 0, blank: false });
    const initialSig = function () { return JSON.stringify(pages.map(function (p) { return { src: p.src, rot: p.rot, blank: p.blank }; })); };
    let baseline = initialSig();
    let saving = false;
    const thumbCache = new Map();

    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-pof-bar></div>' +
      '<div class="pof-shell pv-scroll">' +
        '<div class="ed-paper-note pof-note"><span><b>页面整理</b> · 拖动卡片或用 ← → 调整页面顺序，可旋转、复制、删除或追加空白页；点击「保存并预览」会生成新的 PDF 写回原文件，原有文字与矢量内容保持不变。</span></div>' +
        '<div class="pof-grid" data-pof-grid></div>' +
      '</div>';
    const barEl = body.querySelector('[data-pof-bar]');
    const gridEl = body.querySelector('[data-pof-grid]');

    function isDirty() { return initialSig() !== baseline; }
    function refreshDirty() {
      const d = isDirty();
      api.dirtyChip(d);
      const sb = barEl.querySelector('[data-save]'); if (sb) sb.disabled = !d || saving;
      const cnt = barEl.querySelector('[data-pof-count]'); if (cnt) cnt.textContent = String(pages.length);
      api.setDirtyState(d, save);
    }
    function paintBar() {
      barEl.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:#dc2626"></i><b>PDF 页面整理</b></span>' +
        '<span class="chip">共 <b data-pof-count>' + pages.length + '</b> 页</span>' +
        '<span class="chip">拖动卡片排序</span>' +
        '<span class="strip-spacer"></span>' +
        '<button class="ed-tool-btn" data-pof-addblank title="在末尾追加一张 A4 空白页">＋ 空白页</button>' +
        '<button class="ed-tool-btn" data-pof-reset title="还原到打开时的页面顺序">还原</button>' +
        '<button class="ed-tool-btn" data-pof-exit title="返回预览（Esc）">← 返回预览</button>' +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        '<button class="mini-btn save-btn" data-save disabled>保存并预览</button>';
      barEl.querySelector('[data-pof-addblank]').addEventListener('click', function () {
        pages.push({ id: ++uid, src: null, rot: 0, blank: true });
        renderGrid();
      });
      barEl.querySelector('[data-pof-reset]').addEventListener('click', function () {
        // 还原为初始页序（保留原页数）
        pages = []; uid = 0;
        for (let i = 0; i < pageCount; i++) pages.push({ id: ++uid, src: i, rot: 0, blank: false });
        renderGrid();
      });
      barEl.querySelector('[data-save]').addEventListener('click', function () { doSave(); });
      const eb = barEl.querySelector('[data-pof-exit]');
      if (eb) eb.addEventListener('click', function () { requestExit(); });
      refreshDirty();
    }

    function getThumb(srcIdx) {
      if (!thumbCache.has(srcIdx)) {
        const p = (async function () {
          const page = await ctx.pdf.getPage(srcIdx + 1);
          const vp1 = page.getViewport({ scale: 1 });
          const scale = Math.min(3.2, 460 / Math.max(1, vp1.width));
          const vp = page.getViewport({ scale: scale });
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
          try { await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise; } catch (e) {}
          return c;
        })();
        thumbCache.set(srcIdx, p);
      }
      return thumbCache.get(srcIdx);
    }
    function drawCardThumb(card, item) {
      const canvas = card.querySelector('canvas');
      if (!canvas) return;
      if (item.blank) { card.classList.add('is-blank'); return; }
      card.classList.remove('is-blank');
      getThumb(item.src).then(function (srcCanvas) {
        if (!card.isConnected) return;
        const r = ((item.rot % 360) + 360) % 360;
        const swap = r === 90 || r === 270;
        const ow = srcCanvas.width, oh = srcCanvas.height;
        const outW = swap ? oh : ow, outH = swap ? ow : oh;
        const maxW = 206, maxH = 152;
        const sc = Math.min(maxW / outW, maxH / outH, 1);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cw = Math.max(1, Math.round(outW * sc)), chh = Math.max(1, Math.round(outH * sc));
        canvas.width = Math.round(cw * dpr); canvas.height = Math.round(chh * dpr);
        canvas.style.width = cw + 'px'; canvas.style.height = chh + 'px';
        const c2 = canvas.getContext('2d');
        c2.save();
        c2.scale(dpr, dpr);
        c2.translate(cw / 2, chh / 2);
        c2.rotate(r * Math.PI / 180);
        const dw = ow * sc, dh = oh * sc;
        c2.drawImage(srcCanvas, -dw / 2, -dh / 2, dw, dh);
        c2.restore();
      }).catch(function () {});
    }
    function buildCard(item, idx) {
      const card = createEl('div', 'pof-card' + (item.blank ? ' is-blank' : ''));
      card.draggable = true;
      card.setAttribute('data-pof-id', String(item.id));
      const top = createEl('div', 'pof-card-top');
      const no = createEl('span', 'pof-no', '第 ' + (idx + 1) + ' 页');
      const src = createEl('span', 'pof-src', item.blank ? '空白页' : ('原第 ' + (item.src + 1) + ' 页'));
      top.appendChild(no); top.appendChild(src);
      const thumb = createEl('div', 'pof-thumb');
      const canvas = document.createElement('canvas');
      thumb.appendChild(canvas);
      if (item.blank) thumb.appendChild(createEl('span', 'pof-blank-mark', 'A4 空白页'));
      const rotLabel = createEl('span', 'pof-rot');
      rotLabel.textContent = ((item.rot % 360) + 360) % 360 ? ('旋转 ' + (((item.rot % 360) + 360) % 360) + '°') : '';
      thumb.appendChild(rotLabel);
      const acts = createEl('div', 'pof-actions');
      const mkBtn = function (act, title, icon, extraCls) {
        const b = createEl('button', 'pof-act ' + (extraCls || ''));
        b.type = 'button'; b.title = title; b.setAttribute('data-pof-act', act);
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'ic');
        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); use.setAttribute('href', icon);
        svg.appendChild(use); b.appendChild(svg);
        return b;
      };
      acts.appendChild(mkBtn('left', '前移一位', '#i-back'));
      acts.appendChild(mkBtn('right', '后移一位', '#i-fwd'));
      const sep1 = createEl('span', 'pof-sep'); acts.appendChild(sep1);
      acts.appendChild(mkBtn('rotl', '逆时针旋转 90°', '#i-rotate'));
      acts.appendChild(mkBtn('rotr', '顺时针旋转 90°', '#i-rotate', 'flipx'));
      const sep2 = createEl('span', 'pof-sep'); acts.appendChild(sep2);
      acts.appendChild(mkBtn('dup', '复制此页', '#i-copy'));
      acts.appendChild(mkBtn('del', '删除此页', '#i-x', 'danger'));
      card.appendChild(top); card.appendChild(thumb); card.appendChild(acts);

      card.addEventListener('click', function (e) {
        const btn = e.target.closest('[data-pof-act]');
        if (!btn) return;
        e.preventDefault(); e.stopPropagation();
        const curIdx = pages.indexOf(item);
        if (curIdx < 0) return;
        const act = btn.getAttribute('data-pof-act');
        if (act === 'left') { if (curIdx > 0) { moveItem(curIdx, curIdx - 1); } }
        else if (act === 'right') { if (curIdx < pages.length - 1) { moveItem(curIdx, curIdx + 1); } }
        else if (act === 'rotl' || act === 'rotr') {
          item.rot = (item.rot + (act === 'rotr' ? 90 : -90)) % 360;
          drawCardThumb(card, item);
          rotLabel.textContent = ((item.rot % 360) + 360) % 360 ? ('旋转 ' + (((item.rot % 360) + 360) % 360) + '°') : '';
          refreshDirty();
        }
        else if (act === 'dup') {
          pages.splice(curIdx + 1, 0, { id: ++uid, src: item.src, rot: item.rot, blank: item.blank });
          renderGrid();
        }
        else if (act === 'del') {
          if (pages.length <= 1) { api.toast('至少保留一页'); return; }
          pages.splice(curIdx, 1); renderGrid();
        }
      });
      card.addEventListener('dragstart', function (e) {
        card.classList.add('dragging');
        try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(item.id)); } catch (err) {}
      });
      card.addEventListener('dragend', function () { card.classList.remove('dragging'); gridEl.querySelectorAll('.drop-before,.drop-after').forEach(function (c) { c.classList.remove('drop-before', 'drop-after'); }); });
      card.addEventListener('dragover', function (e) {
        const dragCard = gridEl.querySelector('.pof-card.dragging');
        if (!dragCard || dragCard === card) return;
        e.preventDefault();
        const rect = card.getBoundingClientRect();
        const before = (e.clientX - rect.left) < rect.width / 2;
        gridEl.querySelectorAll('.drop-before,.drop-after').forEach(function (c) { c.classList.remove('drop-before', 'drop-after'); });
        card.classList.add(before ? 'drop-before' : 'drop-after');
      });
      card.addEventListener('drop', function (e) {
        e.preventDefault();
        const dragCard = gridEl.querySelector('.pof-card.dragging');
        gridEl.querySelectorAll('.drop-before,.drop-after').forEach(function (c) { c.classList.remove('drop-before', 'drop-after'); });
        if (!dragCard) return;
        const fromId = parseInt(dragCard.getAttribute('data-pof-id'), 10);
        const fromIdx = pages.findIndex(function (p) { return p.id === fromId; });
        const toIdxRaw = pages.indexOf(item);
        if (fromIdx < 0 || toIdxRaw < 0 || fromIdx === toIdxRaw) return;
        const rect = card.getBoundingClientRect();
        const after = (e.clientX - rect.left) >= rect.width / 2;
        let insertAt = toIdxRaw + (after ? 1 : 0);
        if (fromIdx < insertAt) insertAt--;
        insertAt = Math.max(0, Math.min(pages.length - 1, insertAt));
        moveItem(fromIdx, insertAt);
      });
      drawCardThumb(card, item);
      return card;
    }
    function moveItem(fromIdx, toIdx) {
      const last = pages.length - 1;
      toIdx = Math.max(0, Math.min(last, toIdx));
      if (fromIdx === toIdx) return;
      const it = pages.splice(fromIdx, 1)[0];
      pages.splice(toIdx, 0, it);
      renderGrid();
    }
    function renderGrid() {
      gridEl.innerHTML = '';
      pages.forEach(function (item, idx) { gridEl.appendChild(buildCard(item, idx)); });
      refreshDirty();
    }
    async function save() {
      if (saving) return false;
      saving = true; refreshDirty();
      try {
        const PDFLib = window.PDFLib;
        const outDoc = await PDFLib.PDFDocument.create();
        let srcDoc = null;
        if (pages.some(function (p) { return !p.blank; })) {
          try { srcDoc = await PDFLib.PDFDocument.load(ctx.ab); }
          catch (e) { srcDoc = await PDFLib.PDFDocument.load(ctx.ab, { ignoreEncryption: true }); }
        }
        for (let i = 0; i < pages.length; i++) {
          const item = pages[i];
          if (item.blank) {
            const pg = outDoc.addPage([595.28, 841.89]);
            if (item.rot) pg.setRotation(PDFLib.degrees((((item.rot % 360) + 360) % 360)));
            continue;
          }
          const copied = await outDoc.copyPages(srcDoc, [item.src]);
          const pg = copied[0];
          if (item.rot) {
            const baseRot = pg.getRotation().angle || 0;
            pg.setRotation(PDFLib.degrees((((baseRot + item.rot) % 360) + 360) % 360));
          }
          outDoc.addPage(pg);
        }
        const bytes = await outDoc.save({ useObjectStreams: false });
        const r = await omni.writeBuffer(entry.path, bytes);
        if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
        baseline = initialSig();
        if (entry.url) entry.url = String(entry.url).split('?')[0] + '?v=' + Date.now();
        if (opts.refreshMeta) opts.refreshMeta();
        return true;
      } finally {
        saving = false;
        refreshDirty();
      }
    }
    async function doSave() {
      try {
        const ok = await save();
        if (ok) {
          api.toast('已保存，已写回 ' + entry.name);
          if (opts.reloadCurrent) setTimeout(function () { try { opts.reloadCurrent(); } catch (e) {} }, 150);
        }
      } catch (e) { api.toast('保存失败：' + ((e && e.message) || e)); }
    }
    let exiting = false;
    async function requestExit() {
      if (exiting) return;
      exiting = true;
      try {
        if (isDirty()) {
          let proceed = false;
          if (typeof opts.askDirty === 'function') proceed = await opts.askDirty();
          else proceed = window.confirm('有未保存的修改，确定放弃修改并返回预览吗？');
          if (!proceed) return;
        }
        if (opts.reloadCurrent) opts.reloadCurrent();
        else { api.setDirtyState(false, null); if (opts.render) opts.render(); }
      } finally { exiting = false; }
    }
    function onPofKey(e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.querySelector('.confirm-modal:not(.hidden), .pop-menu:not(.hidden), #ctxMenu:not(.hidden)')) return;
      const lb = document.getElementById('lightbox'); if (lb && !lb.classList.contains('hidden')) return;
      e.preventDefault(); e.stopPropagation();
      requestExit();
    }
    document.addEventListener('keydown', onPofKey, true);
    if (api.onCleanup) api.onCleanup(function () { document.removeEventListener('keydown', onPofKey, true); });

    paintBar();
    renderGrid();
    opts.setExtra(' · 共 ' + pageCount + ' 页 · 页面整理');
  };

  /* ============================================================
   * 7. RTF 富文本：纸面富文本编辑（加粗 / 斜体 / 下划线），规范化写回
   * ============================================================ */
  E.renderRtf = async function (entry, body, token, opts, api) {
    const res = await omni.readBuffer(entry.path, { maxBytes: 24 * 1024 * 1024 });
    api.check(token);
    const html = api.rtfToHtml(res.data);
    const canEdit = !entry._virtual && !res.truncated && res.size < 24 * 1024 * 1024;
    const blocked = api.editBlockReason(entry, res, 24 * 1024 * 1024) || (!canEdit ? '只读' : '');
    const color = '#7c3aed';

    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-rtf-bar></div>' +
      '<div class="doc-edit-pane pv-scroll">' +
        '<div class="ed-paper-note"><span><b>富文本编辑</b> · 可直接修改文字，使用工具条或 Ctrl+B / Ctrl+I / Ctrl+U 设置加粗、斜体、下划线。保存会生成规范化的基础 RTF 并写回原文件；如原文含复杂表格、图片或嵌入对象，另存后可能被简化。</span></div>' +
        '<div class="doc-edit-paper rtf-paper"><div class="rtf-wys rich pv-anim" contenteditable="' + (canEdit ? 'true' : 'false') + '" spellcheck="false" data-rtf-wys></div></div>' +
      '</div>';
    const barEl = body.querySelector('[data-rtf-bar]');
    const root = body.querySelector('[data-rtf-wys]');
    root.innerHTML = html;
    let savedHtml = root.innerHTML;
    let savedRange = null;
    let rtfMode = canEdit ? 'edit' : 'read';

    function plainLen() { return (root.textContent || '').replace(/\s+/g, '').length; }
    function isDirty() { return root.innerHTML !== savedHtml; }
    function refreshDirty() {
      const d = isDirty();
      api.dirtyChip(d);
      const sb = barEl.querySelector('[data-save]'); if (sb) sb.disabled = !d;
      const cEl = barEl.querySelector('[data-rtf-chars]'); if (cEl) cEl.textContent = plainLen().toLocaleString();
      api.setDirtyState(d, save);
    }
    function paintBar() {
      barEl.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + color + '"></i><b>RTF 富文本</b></span>' +
        '<span class="chip"><b data-rtf-chars>' + plainLen().toLocaleString() + '</b> 字</span>' +
        '<span class="chip">基础富文本</span>' +
        '<span class="strip-spacer"></span>' +
        (canEdit ? '<span class="edit-seg"><button class="mini-btn' + (rtfMode === 'read' ? ' on' : '') + '" data-rtf-mode="read">阅读</button><button class="mini-btn' + (rtfMode === 'edit' ? ' on' : '') + '" data-rtf-mode="edit">编辑</button></span>' : '') +
        (canEdit ?
          '<span class="md-tools' + (rtfMode === 'edit' ? '' : ' hidden') + '">' +
            '<button class="tool-btn" data-rtf-cmd="bold" title="加粗 (Ctrl+B)"><b>B</b></button>' +
            '<button class="tool-btn" data-rtf-cmd="italic" title="斜体 (Ctrl+I)"><i>I</i></button>' +
            '<button class="tool-btn" data-rtf-cmd="underline" title="下划线 (Ctrl+U)"><u>U</u></button>' +
          '</span>' : '<span class="chip warn">' + api.esc(blocked) + '</span>') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        (canEdit ? '<button class="mini-btn save-btn" data-save disabled>保存</button>' : '');
      barEl.querySelectorAll('[data-rtf-mode]').forEach(function (b) {
        b.addEventListener('click', function () { setRtfMode(b.getAttribute('data-rtf-mode')); });
      });
      barEl.querySelectorAll('[data-rtf-cmd]').forEach(function (b) {
        b.addEventListener('mousedown', function (e) { e.preventDefault(); saveSel(); });
        b.addEventListener('click', function (e) { e.preventDefault(); runCmd(b.getAttribute('data-rtf-cmd')); });
      });
      const sb = barEl.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', function () { doSave(); });
      refreshDirty();
    }
    function applyRtfMode() {
      const editing = canEdit && rtfMode === 'edit';
      root.setAttribute('contenteditable', editing ? 'true' : 'false');
      const note = body.querySelector('.ed-paper-note'); if (note) note.classList.toggle('hidden', !editing);
      body.classList.toggle('rtf-reading', !editing);
      if (!editing) { try { window.getSelection().removeAllRanges(); savedRange = null; } catch (e) {} }
    }
    function setRtfMode(next) {
      if (!canEdit || (next !== 'edit' && next !== 'read') || next === rtfMode) return;
      rtfMode = next;
      applyRtfMode();
      paintBar();
    }
    function saveSel() {
      try {
        const sel = window.getSelection();
        if (sel && sel.rangeCount && root.contains(sel.getRangeAt(0).commonAncestorContainer)) savedRange = sel.getRangeAt(0).cloneRange();
      } catch (e) {}
    }
    function restoreSel() {
      try {
        if (!savedRange) return;
        const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(savedRange);
      } catch (e) {}
    }
    function runCmd(cmd) {
      if (!canEdit || rtfMode !== 'edit') return;
      restoreSel(); root.focus();
      try { document.execCommand(cmd, false, null); } catch (e) {}
      saveSel(); refreshDirty();
    }
    function rtfEscape(s) {
      let out = '';
      for (let i = 0; i < s.length; i++) {
        const ch = s.charAt(i), code = s.charCodeAt(i);
        if (ch === '\\' || ch === '{' || ch === '}') out += '\\' + ch;
        else if (ch === '\n') out += '\\line ';
        else if (ch === '\r') continue;
        else if (code >= 32 && code < 127) out += ch;
        else if (code === 9) out += '\\tab ';
        else { const signed = code > 32767 ? code - 65536 : code; out += '\\u' + signed + '?'; }
      }
      return out;
    }
    function collectRuns(node, fmt, out) {
      const kids = node.childNodes || [];
      for (let i = 0; i < kids.length; i++) {
        const ch = kids[i];
        if (ch.nodeType === 3) { if (ch.nodeValue) out.push({ text: ch.nodeValue, b: fmt.b, i: fmt.i, u: fmt.u }); }
        else if (ch.nodeType === 1) {
          const ln = ch.localName;
          if (ln === 'br') { out.push({ text: '\n', b: fmt.b, i: fmt.i, u: fmt.u }); continue; }
          collectRuns(ch, {
            b: fmt.b || ln === 'b' || ln === 'strong',
            i: fmt.i || ln === 'i' || ln === 'em',
            u: fmt.u || ln === 'u' || ln === 'ins'
          }, out);
        }
      }
    }
    function buildRtf() {
      const blocks = Array.prototype.slice.call(root.children).filter(function (el) {
        return ['p', 'div', 'h1', 'h2', 'h3', 'h4', 'li', 'blockquote'].indexOf(el.localName) >= 0;
      });
      const list = blocks.length ? blocks : [root];
      let out = '';
      list.forEach(function (blk) {
        const runs = [];
        collectRuns(blk, { b: false, i: false, u: false }, runs);
        let line = '';
        runs.forEach(function (r) {
          if (!r.text) return;
          const t = rtfEscape(r.text);
          let flags = '';
          if (r.b) flags += '\\b ';
          if (r.i) flags += '\\i ';
          if (r.u) flags += '\\ul ';
          line += flags ? ('{' + flags + t + '}') : t;
        });
        out += '\\pard ' + line + '\\par\n';
      });
      return '{\\rtf1\\ansi\\ansicpg65001\\deff0{\\fonttbl{\\f0\\fnil\\fcharset0 Microsoft YaHei;}}\\viewkind4\\uc1\n' + out + '}\n';
    }
    async function save() {
      if (!canEdit) return true;
      const rtf = buildRtf();
      const bytes = new TextEncoder().encode(rtf);
      const r = await omni.writeBuffer(entry.path, bytes);
      if (r) { if (r.size) entry.size = r.size; if (r.mtimeMs) entry.mtimeMs = r.mtimeMs; }
      savedHtml = root.innerHTML;
      refreshDirty();
      if (opts.refreshMeta) opts.refreshMeta();
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok) api.toast('已保存，已写回 ' + entry.name); }
      catch (e) { api.toast('保存失败：' + ((e && e.message) || e)); }
    }

    root.addEventListener('input', refreshDirty);
    root.addEventListener('mouseup', saveSel);
    root.addEventListener('keyup', saveSel);
    root.addEventListener('paste', function (e) {
      if (!canEdit || rtfMode !== 'edit') { e.preventDefault(); return; }
      e.preventDefault();
      const txt = (e.clipboardData || window.clipboardData).getData('text/plain') || '';
      try { document.execCommand('insertText', false, txt); } catch (e2) {}
      refreshDirty();
    });
    root.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && ['b', 'i', 'u'].indexOf(e.key.toLowerCase()) >= 0 && canEdit && rtfMode === 'edit') {
        e.preventDefault();
        const map = { b: 'bold', i: 'italic', u: 'underline' };
        runCmd(map[e.key.toLowerCase()]);
      }
    });
    function onRtfKey(e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (!canEdit || rtfMode !== 'edit') return;
      if (document.querySelector('.confirm-modal:not(.hidden), .pop-menu:not(.hidden), #ctxMenu:not(.hidden)')) return;
      const lb = document.getElementById('lightbox'); if (lb && !lb.classList.contains('hidden')) return;
      e.preventDefault(); e.stopPropagation();
      setRtfMode('read');
    }
    document.addEventListener('keydown', onRtfKey, true);
    if (api.onCleanup) api.onCleanup(function () { document.removeEventListener('keydown', onRtfKey, true); });
    paintBar();
    applyRtfMode();
    opts.setExtra(' · RTF 富文本' + (canEdit ? ' · 可编辑' : ' · 只读'));
  };

  /* ============================================================
   * 8. 旧版 Office / WPS 二进制：可编辑文字 + 另存为现代副本
   * ============================================================ */
  function xmlEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c];
    });
  }
  function nowW3c() { return new Date().toISOString().replace(/\.\d+Z$/, 'Z'); }
  function baseNameOf(p) { return String(p || '').split(/[\\/]/).pop() || String(p || ''); }
  function cleanLegacyLines(lines) {
    const out = String(lines || '').replace(/\r\n?/g, '\n').split('\n').map(function (l) { return l.replace(/\u00a0/g, ' ').replace(/\s+$/, ''); });
    while (out.length && !out[0].trim()) out.shift();
    while (out.length && !out[out.length - 1].trim()) out.pop();
    const collapsed = [];
    let blanks = 0;
    out.forEach(function (l) {
      if (!l.trim()) { blanks++; if (blanks <= 1) collapsed.push(''); }
      else { blanks = 0; collapsed.push(l); }
    });
    return collapsed;
  }
  async function buildDocxBytes(paragraphs, title) {
    if (!window.JSZip) throw new Error('JSZip 未加载');
    const paras = (paragraphs || []).map(function (t) { return String(t == null ? '' : t); });
    if (!paras.length) paras.push('');
    const bodyXml = paras.map(function (text) {
      const lines = text.split('\n');
      let runs = '';
      lines.forEach(function (line, i) {
        if (i > 0) runs += '<w:r><w:br/></w:r>';
        if (line !== '') runs += '<w:r><w:t xml:space="preserve">' + xmlEsc(line) + '</w:t></w:r>';
      });
      return '<w:p><w:pPr><w:spacing w:after="160" w:line="360" w:lineRule="auto"/></w:pPr>' + (runs || '<w:r><w:t></w:t></w:r>') + '</w:p>';
    }).join('');
    const docXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' +
      bodyXml +
      '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="851" w:footer="992" w:gutter="0"/></w:sectPr></w:body></w:document>';
    const now = nowW3c();
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      '</Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      '</Relationships>');
    zip.file('word/document.xml', docXml);
    zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>' + xmlEsc(title || '文档副本') + '</dc:title><dc:creator>星阅 AstroRead</dc:creator><cp:lastModifiedBy>星阅 AstroRead</cp:lastModifiedBy>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified>' +
      '</cp:coreProperties>');
    zip.file('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>星阅 AstroRead</Application></Properties>');
    return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  const THEME_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office Theme"><a:themeElements>' +
    '<a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1>' +
    '<a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2>' +
    '<a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3>' +
    '<a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6>' +
    '<a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme>' +
    '<a:fontScheme name="Office"><a:majorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/><a:font script="Hans" typeface="微软雅黑"/></a:majorFont>' +
    '<a:minorFont><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface=""/><a:font script="Hans" typeface="微软雅黑"/></a:minorFont></a:fontScheme>' +
    '<a:fmtScheme name="Office"><a:fillStyleLst>' +
    '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:tint val="50000"/></a:schemeClr></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:shade val="50000"/></a:schemeClr></a:solidFill>' +
    '</a:fillStyleLst><a:lnStyleLst>' +
    '<a:ln w="6350" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>' +
    '<a:ln w="12700" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>' +
    '<a:ln w="19050" cap="flat" cmpd="sng" algn="ctr"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>' +
    '</a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst>' +
    '<a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:tint val="95000"/></a:schemeClr></a:solidFill><a:solidFill><a:schemeClr val="phClr"><a:shade val="90000"/></a:schemeClr></a:solidFill></a:bgFillStyleLst>' +
    '</a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>';

  const PPT_GRP_XML = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

  function pptSpXml(id, name, x, y, cx, cy, lines, opt) {
    opt = opt || {};
    const sz = opt.sz || 1800, color = opt.color || '1F2937', bold = opt.bold ? ' b="1"' : '';
    const paras = (lines || []).map(function (line) {
      return '<a:p><a:pPr algn="' + (opt.align || 'l') + '"/><a:r><a:rPr lang="zh-CN" sz="' + sz + '"' + bold + ' dirty="0"><a:solidFill><a:srgbClr val="' + color + '"/></a:solidFill><a:latin typeface="Microsoft YaHei"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Microsoft YaHei"/></a:rPr><a:t>' + xmlEsc(line) + '</a:t></a:r></a:p>';
    }).join('');
    return '<p:sp><p:nvSpPr><p:cNvPr id="' + id + '" name="' + xmlEsc(name) + '"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
      '<p:spPr><a:xfrm><a:off x="' + x + '" y="' + y + '"/><a:ext cx="' + cx + '" cy="' + cy + '"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>' +
      '<p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" anchor="' + (opt.anchor || 't') + '"><a:normAutofit/></a:bodyPr><a:lstStyle/>' + paras + '</p:txBody></p:sp>';
  }

  function slidesFromLegacyLines(lines) {
    const clean = (lines || []).map(function (l) { return String(l == null ? '' : l).trim(); }).filter(Boolean);
    if (!clean.length) return [{ title: '演示文稿副本', lines: ['（无文字内容）'] }];
    const slides = [];
    let i = 0;
    while (i < clean.length) {
      const title = clean[i++];
      const body = [];
      for (let k = 0; k < 6 && i < clean.length; k++) body.push(clean[i++]);
      slides.push({ title: title, lines: body });
    }
    return slides;
  }

  async function buildPptxBytes(slideList) {
    if (!window.JSZip) throw new Error('JSZip 未加载');
    const slides = (slideList && slideList.length) ? slideList : [{ title: '演示文稿副本', lines: ['（无文字内容）'] }];
    const n = slides.length;
    const zip = new JSZip();
    const overrides = [];
    overrides.push('<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>');
    overrides.push('<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>');
    overrides.push('<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>');
    overrides.push('<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>');
    overrides.push('<Override PartName="/ppt/presProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presProps+xml"/>');
    overrides.push('<Override PartName="/ppt/viewProps.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.viewProps+xml"/>');
    overrides.push('<Override PartName="/ppt/tableStyles.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.tableStyles+xml"/>');
    overrides.push('<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>');
    overrides.push('<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>');
    for (let i = 1; i <= n; i++) overrides.push('<Override PartName="/ppt/slides/slide' + i + '.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>');
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      overrides.join('') + '</Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      '</Relationships>');

    const slideIdsXml = slides.map(function (_, i) { return '<p:sldId id="' + (256 + i) + '" r:id="rId' + (2 + i) + '"/>'; }).join('');
    zip.file('ppt/presentation.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" saveSubsetFonts="1">' +
      '<p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>' +
      '<p:sldIdLst>' + slideIdsXml + '</p:sldIdLst>' +
      '<p:sldSz cx="9144000" cy="6858000"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>');
    const presRels = ['<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>'];
    for (let i = 1; i <= n; i++) presRels.push('<Relationship Id="rId' + (1 + i) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide' + i + '.xml"/>');
    presRels.push('<Relationship Id="rId' + (n + 2) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/presProps" Target="presProps.xml"/>');
    presRels.push('<Relationship Id="rId' + (n + 3) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/viewProps" Target="viewProps.xml"/>');
    presRels.push('<Relationship Id="rId' + (n + 4) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/tableStyles" Target="tableStyles.xml"/>');
    zip.file('ppt/_rels/presentation.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + presRels.join('') + '</Relationships>');
    zip.file('ppt/presProps.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:presentationPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"/>');
    zip.file('ppt/viewProps.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:viewPr xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:normalViewPr><p:restoredLeft sz="15620"/><p:restoredTop sz="94660"/></p:normalViewPr><p:gridSpacing cx="76200" cy="76200"/></p:viewPr>');
    zip.file('ppt/tableStyles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><a:tblStyleLst xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" def="{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}"/>');
    zip.file('ppt/theme/theme1.xml', THEME_XML);
    zip.file('ppt/slideMasters/slideMaster1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
      '<p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>' + PPT_GRP_XML + '</p:spTree></p:cSld>' +
      '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>' +
      '<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>' +
      '<p:txStyles><p:titleStyle><a:lvl1pPr algn="l"><a:defRPr sz="3200" b="1"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr algn="l"><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:defPPr><a:defRPr lang="zh-CN"/></a:defPPr></p:otherStyle></p:txStyles>' +
      '</p:sldMaster>');
    zip.file('ppt/slideMasters/_rels/slideMaster1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme" Target="../theme/theme1.xml"/></Relationships>');
    zip.file('ppt/slideLayouts/slideLayout1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank" preserve="1">' +
      '<p:cSld name="空白"><p:spTree>' + PPT_GRP_XML + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>');
    zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/></Relationships>');

    slides.forEach(function (sl, i) {
      const titleLines = String(sl.title || '').split('\n').filter(function (l) { return l.trim() !== ''; });
      const bodyLines = (sl.lines || []).map(function (l) { return String(l || ''); }).filter(function (l) { return l.trim() !== ''; }).slice(0, 6);
      let shapes = pptSpXml(2, 'Title', 685800, 520000, 7772400, 1150000, titleLines.length ? titleLines : ['（无标题）'], { sz: 3000, bold: true, color: '111827' });
      if (bodyLines.length) shapes += pptSpXml(3, 'Content', 685800, 1900000, 7772400, 4100000, bodyLines, { sz: 1900, color: '374151' });
      const slideXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">' +
        '<p:cSld><p:spTree>' + PPT_GRP_XML + shapes + '</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>';
      zip.file('ppt/slides/slide' + (i + 1) + '.xml', slideXml);
      zip.file('ppt/slides/_rels/slide' + (i + 1) + '.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/></Relationships>');
    });
    const now = nowW3c();
    zip.file('docProps/core.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      '<dc:title>演示文稿副本</dc:title><dc:creator>星阅 AstroRead</dc:creator><cp:lastModifiedBy>星阅 AstroRead</cp:lastModifiedBy>' +
      '<dcterms:created xsi:type="dcterms:W3CDTF">' + now + '</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">' + now + '</dcterms:modified></cp:coreProperties>');
    zip.file('docProps/app.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes"><Application>星阅 AstroRead</Application><PresentationFormat>On-screen Show (4:3)</PresentationFormat><Slides>' + n + '</Slides></Properties>');
    return await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  }

  async function renderLegacyCopy(cfg) {
    const entry = cfg.entry, body = cfg.body, token = cfg.token, opts = cfg.opts, api = cfg.api;
    let initialLines = cfg.lines && cfg.lines.length ? cfg.lines.slice() : [''];
    let baselineText = initialLines.join('\n');
    let dirty = false;
    let savedPath = '';
    let legacyMode = 'edit';
    body.innerHTML =
      '<div class="pv-strip edit-strip ed-strip" data-legacy-bar></div>' +
      '<div class="doc-edit-pane pv-scroll">' +
        '<div class="ed-paper-note"><span><b>' + api.esc(cfg.label) + '</b> · ' + cfg.noteHtml + '<span class="ed-paper-tip">' + cfg.tip + '</span></span></div>' +
        '<div class="doc-edit-paper legacy-paper" contenteditable="true" spellcheck="false" data-legacy-paper></div>' +
      '</div>';
    const barEl = body.querySelector('[data-legacy-bar]');
    const paper = body.querySelector('[data-legacy-paper]');

    function initialHtml() {
      return initialLines.map(function (line) {
        return '<p>' + (line ? api.esc(line) : '<br>') + '</p>';
      }).join('');
    }
    paper.innerHTML = initialHtml();

    function collectLines() {
      const out = [];
      function pushText(t) {
        String(t == null ? '' : t).replace(/\u00a0/g, ' ').split(/\n/).forEach(function (line) {
          out.push(line.replace(/\s+$/, ''));
        });
      }
      const kids = Array.prototype.slice.call(paper.childNodes);
      for (let i = 0; i < kids.length; i++) {
        const node = kids[i];
        if (node.nodeType === 3) pushText(node.nodeValue);
        else if (node.nodeType === 1) {
          const tag = node.tagName.toLowerCase();
          if (tag === 'br') out.push('');
          else pushText(node.innerText != null ? node.innerText : (node.textContent || ''));
        }
      }
      while (out.length && !out[out.length - 1].trim()) out.pop();
      while (out.length && !out[0].trim()) out.shift();
      return out.length ? out : [''];
    }
    function currentText() { return collectLines().join('\n'); }
    function refreshDirty() {
      dirty = currentText() !== baselineText;
      api.dirtyChip(dirty);
      const sb = barEl.querySelector('[data-save]'); if (sb) sb.disabled = !dirty;
      api.setDirtyState(dirty, save);
    }
    function paintBar() {
      barEl.innerHTML =
        '<span class="ed-kind"><i class="ed-kind-dot" style="--kc:' + cfg.color + '"></i><b>' + api.esc(cfg.label) + '</b></span>' +
        '<span class="chip">旧版二进制 · 提取文字</span>' +
        '<span class="chip">原文件不会改动</span>' +
        '<span class="strip-spacer"></span>' +
        '<span class="edit-seg"><button class="mini-btn' + (legacyMode === 'read' ? ' on' : '') + '" data-legacy-mode="read">阅读</button><button class="mini-btn' + (legacyMode === 'edit' ? ' on' : '') + '" data-legacy-mode="edit">编辑</button></span>' +
        (savedPath ? '<button type="button" class="legacy-saved" data-legacy-saved="' + api.escAttr(savedPath) + '" title="点击打开所在文件夹">已另存为 ' + api.esc(baseNameOf(savedPath)) + '</button>' : '') +
        '<span class="edit-dirty hidden" data-dirty>● 未保存</span>' +
        '<button type="button" class="mini-btn' + (legacyMode === 'edit' ? '' : ' hidden') + '" data-legacy-add title="在末尾追加一段">＋ 段落</button>' +
        '<button type="button" class="mini-btn save-btn" data-save disabled>另存为 ' + cfg.targetExt + '</button>';
      barEl.querySelectorAll('[data-legacy-mode]').forEach(function (b) {
        b.addEventListener('click', function () { setLegacyMode(b.getAttribute('data-legacy-mode')); });
      });
      const addBtn = barEl.querySelector('[data-legacy-add]');
      if (addBtn) addBtn.addEventListener('click', function () {
        const p = document.createElement('p'); p.innerHTML = '<br>';
        paper.appendChild(p);
        try {
          const range = document.createRange(); range.selectNodeContents(p); range.collapse(true);
          const sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(range);
          paper.focus();
        } catch (e) {}
        refreshDirty();
      });
      const sb = barEl.querySelector('[data-save]');
      if (sb) sb.addEventListener('click', doSave);
      const savedBtn = barEl.querySelector('[data-legacy-saved]');
      if (savedBtn) savedBtn.addEventListener('click', function () { try { omni.showInFolder(savedPath); } catch (e) {} });
      refreshDirty();
    }
    function applyLegacyMode() {
      const editing = legacyMode === 'edit';
      paper.setAttribute('contenteditable', editing ? 'true' : 'false');
      const note = body.querySelector('.ed-paper-note'); if (note) note.classList.toggle('hidden', !editing);
      body.classList.toggle('legacy-reading', !editing);
      if (!editing) { try { window.getSelection().removeAllRanges(); } catch (e) {} }
    }
    function setLegacyMode(next) {
      if ((next !== 'edit' && next !== 'read') || next === legacyMode) return;
      legacyMode = next;
      applyLegacyMode();
      paintBar();
    }
    async function save() {
      const lines = collectLines();
      if (!lines.join('').trim()) { api.toast('内容为空，未保存'); return false; }
      const bytes = await cfg.buildBytes(lines);
      const outPath = await omni.uniqueSibling(entry.path, cfg.targetExt, ' (编辑版)');
      const r = await (omni.writeNewBuffer ? omni.writeNewBuffer(outPath, bytes) : omni.writeBuffer(outPath, bytes));
      savedPath = outPath;
      baselineText = lines.join('\n');
      dirty = false;
      paintBar();
      api.toast('已另存为 ' + baseNameOf(outPath) + '（原文件未改动）');
      return true;
    }
    async function doSave() {
      try { const ok = await save(); if (ok && opts.refreshMeta) opts.refreshMeta(); }
      catch (e) { api.toast('另存失败：' + ((e && e.message) || e)); }
    }
    paper.addEventListener('input', refreshDirty);
    paper.addEventListener('paste', function (e) {
      e.preventDefault();
      if (legacyMode !== 'edit') return;
      const txt = (e.clipboardData || window.clipboardData).getData('text/plain') || '';
      let ok = false;
      try { ok = document.execCommand('insertText', false, txt); } catch (e2) {}
      if (!ok) paper.textContent += txt;
      refreshDirty();
    });
    function onLegacyKey(e) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (legacyMode !== 'edit') return;
      if (document.querySelector('.confirm-modal:not(.hidden), .pop-menu:not(.hidden), #ctxMenu:not(.hidden)')) return;
      const lb = document.getElementById('lightbox'); if (lb && !lb.classList.contains('hidden')) return;
      e.preventDefault(); e.stopPropagation();
      setLegacyMode('read');
    }
    document.addEventListener('keydown', onLegacyKey, true);
    if (api.onCleanup) api.onCleanup(function () { document.removeEventListener('keydown', onLegacyKey, true); });
    baselineText = collectLines().join('\n');
    dirty = false;
    paintBar();
    applyLegacyMode();
    opts.setExtra(' · ' + cfg.label + ' · 可编辑文字并另存 ' + cfg.targetExt + ' 副本');
  }

  E.renderLegacyDoc = async function (entry, body, token, opts, api) {
    let text = '';
    try {
      const r = await omni.extractDoc(entry.path);
      text = String(r && r.text || '');
    } catch (e) {
      throw new Error('旧版 Word / WPS 文档解析失败（' + ((e && e.message) || e) + '）');
    }
    api.check(token);
    const lines = cleanLegacyLines(text);
    if (!lines.length) throw new Error('没有从这份旧版文档中提取到可编辑文字');
    const ext = String(entry.ext || '').toLowerCase();
    const label = ext === 'wps' ? 'WPS 文字 (.wps)' : ((ext === 'dot' ? 'Word 模板 (.dot)' : 'Word 文档 (.doc)'));
    await renderLegacyCopy({
      entry: entry, body: body, token: token, opts: opts, api: api, lines: lines,
      label: label, color: '#1d4ed8', targetExt: '.docx',
      noteHtml: '旧版 .doc / .wps 二进制不能原地写回而不破坏原排版；下面是可以直接修改的提取文字。',
      tip: '修改后点击「另存为 .docx」，会生成一份可继续在 Word / WPS 中编辑的新文档，原文件保持不变。',
      buildBytes: function (paras) { return buildDocxBytes(paras, entry.name.replace(/\.[^.]+$/, '')); }
    });
  };

  function extractLegacyPptStrings(u) {
    const COMMON = new Set(('的一是在不了有和人这中大为上个国我以要他时来用们生到作地于出就分对成会可主发年动同工也能下过子说产种面而方后多定行学法所民得经十三之进着等部度家电力里如水化高自二理起小物现实加量都两体制机当使点从业本去把性好应开它合还因由其些然前外天政四日那社义事平形相全表间样与关各重新线内数正心反你明看原又么利比或但质气第向道命此变条只没结解问意建月公无系军很情者最立代想已通并提直题党程展五果料象员革位入常文总次品式活设及管特件长求老头基资边流路级少图山统接知较将组见计别她手角期根论运农指几九区强放决西被干做必战先回则任取据处队南给色光门即保治北造百规热领七海口东导器压志世金增争济阶油思术极交受联什认六共权收证改清己美再采转更单风切打白教速花带安场身车例真务具万每目至达走积示议声报斗完类八离华名确才科张信马节话米整空元况今集温传土许步群广石记需段研界拉林律叫且究观越织装影算低持音众书布复容儿须际商非验连断深难近矿千周委素技备半办青省列习响约支般史感劳便团往酸历市克何除消构府称太准精值号率族维划选标写存候毛亲快效斯院查江型眼王按格养易置派层片始却专状育厂京识适属圆包火住调满县局照参红细引听该铁价严龙飞星阅晨光稿纸图表页标题段').split(''));
    const SKIP = /^(powerpoint document|microsoft office|times new roman|office theme|current user|root entry|summaryinformation|documentsummaryinformation|compobj|encryptedpackage|arial|calibri|cambria|segoe ui|wingdings|symbol|ms gothic|simsun|microsoft yahei|slide\d*|master|title|notes|theme|font\d*|revision|author|lastauthor|company|application name|windows|macintosh)$/i;
    const allowed = function (code) {
      return (code >= 0x20 && code <= 0x7e) || (code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3000 && code <= 0x303f) || (code >= 0xff00 && code <= 0xffef) || code === 9 || code === 10 || code === 13;
    };
    const collapseRepeat = function (t) {
      if (t.length < 24) return t;
      for (let p = 2; p <= 48 && p * 3 <= t.length; p++) {
        let ok = true;
        for (let i = p; i < t.length; i++) { if (t[i] !== t[i % p]) { ok = false; break; } }
        if (ok) return t.slice(0, p);
      }
      return t;
    };
    const plausible = function (t) {
      const s = t.replace(/\s+/g, ' ').trim();
      if (s.length < 2) return false;
      if (SKIP.test(s)) return false;
      const chars = [...s];
      const cjk = chars.filter(function (c) { return /[\u4e00-\u9fff]/.test(c); });
      if (cjk.length) {
        let common = 0;
        for (const c of cjk) if (COMMON.has(c)) common++;
        if (common / cjk.length < 0.24) return false;
        /* 排除二进制按双字节误读出来的超长无标点串 */
        if (s.length > 80 && !/[\s，。、；：！？,.!?;:]/.test(s)) return false;
        return true;
      }
      /* 纯英文：至少像一段短句，且不是字体/流名称 */
      if (s.length < 10 || !/[A-Za-z]{3,}/.test(s)) return false;
      const words = s.split(' ').filter(Boolean);
      if (words.length < 3) return false;
      if (words.every(function (w) { return w.length <= 3; })) return false;
      return true;
    };
    const items = [];
    const addAt = function (text, idx) {
      const t = collapseRepeat(String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ').replace(/\s+/g, ' ').trim());
      if (t.length < 2 || !plausible(t)) return;
      items.push({ t: t, i: idx });
    };
    /* 1) 旧版 PowerPoint 的 ANSI 文本原子：连续可打印 ASCII */
    let cur = '', startAt = 0;
    for (let i = 0; i <= u.length; i++) {
      const b = i < u.length ? u[i] : 0;
      if (b >= 32 && b < 127) { if (!cur) startAt = i; cur += String.fromCharCode(b); }
      else {
        if (cur.length >= 4 && cur.length <= 200000) {
          const c = collapseRepeat(cur);
          if (c.length >= 4 && /[A-Za-z]{2,}/.test(c)) addAt(c, startAt);
        }
        cur = '';
      }
    }
    /* 2) UTF-16LE 文本原子（中英文）：按 0/1 两种对齐各扫一遍，再滤掉二进制误读 */
    for (const off of [0, 1]) {
      let s = '', pos = 0;
      const flush = function () {
        if (s.length >= 2 && plausible(s)) {
          const cjk = /[\u4e00-\u9fff]/.test(s);
          /* 纯 ASCII 的 UTF-16 串只接受带标点/空格的整句，避免把字体名当正文 */
          if (cjk || s.length >= 12) addAt(s, pos);
        }
        s = '';
      };
      for (let i = off; i + 1 < u.length; i += 2) {
        const code = u[i] | (u[i + 1] << 8);
        if (allowed(code)) { if (!s) pos = i; s += String.fromCharCode(code); }
        else flush();
      }
      flush();
    }
    items.sort(function (a, b) { return a.i - b.i; });
    const seen = new Set(); const res = [];
    for (let i = 0; i < items.length && res.length < 200; i++) {
      const t = items[i].t;
      const key = t.toLowerCase();
      if (seen.has(key)) continue;
      /* 跳过被更长句子包含的碎片 */
      if (res.some(function (r) { return r.indexOf(t) >= 0; })) continue;
      seen.add(key); res.push(t);
    }
    return res;
  }

  E.renderLegacyPpt = async function (entry, body, token, opts, api) {
    let lines = [];
    try {
      const res = await omni.readBuffer(entry.path, { maxBytes: 32 * 1024 * 1024 });
      api.check(token);
      const raw = res.data instanceof Uint8Array ? res.data : new Uint8Array(res.data);
      lines = extractLegacyPptStrings(raw);
    } catch (e) {
      throw new Error('旧版 PowerPoint / WPS 演示解析失败（' + ((e && e.message) || e) + '）');
    }
    api.check(token);
    if (!lines.length) throw new Error('没有从这份旧版演示文稿中提取到可编辑文字');
    const ext = String(entry.ext || '').toLowerCase();
    const label = ext === 'dps' ? 'WPS 演示 (.dps)' : ((ext === 'pps' ? 'PowerPoint 放映 (.pps)' : 'PowerPoint 演示 (.ppt)'));
    await renderLegacyCopy({
      entry: entry, body: body, token: token, opts: opts, api: api, lines: lines,
      label: label, color: '#d24726', targetExt: '.pptx',
      noteHtml: '旧版 .ppt / .dps 二进制不能原地写回；下面是从文件中提取并去重后的文字大纲，可直接编辑。',
      tip: '保存时会按每页 1 个标题 + 最多 6 行正文重排成一份简洁的 .pptx 副本（原文件保持不变），可在 PowerPoint / WPS 中继续调整版式。',
      buildBytes: function (paras) { return buildPptxBytes(slidesFromLegacyLines(paras)); }
    });
  };

  /* 占位：后续编辑器在后续段落中实现 */
})();
