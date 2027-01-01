/* 星阅 AstroRead — 行业数据格式：金融对账单 / HL7 医疗消息 / EDI 商务报文 */
(function () {
  'use strict';
  const I = window.AstroIndustry;
  if (!I) return;
  const TRN_TYPE_CN = { DEBIT: '支出', CREDIT: '收入', INT: '利息', FEE: '手续费', POS: '消费', ATM: '取现', XFER: '转账', CHECK: '支票', DEP: '存入', DIRECTDEBIT: '代扣', DIRECTDEP: '代发', REPEATPMT: '定期付款', CASH: '现金', OTHER: '其他' };
  const H = I.helpers;
  const esc = H.esc;

  function decodeEntities(s) {
    return String(s || '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
      .replace(/&#x([0-9a-f]+);/gi, function (_, x) { try { return String.fromCodePoint(parseInt(x, 16)); } catch (e) { return ''; } })
      .replace(/&#(\d+);/g, function (_, x) { try { return String.fromCodePoint(parseInt(x, 10)); } catch (e) { return ''; } });
  }
  function parseDateLoose(s) {
    const t = String(s || '').trim();
    let m = t.match(/^(\d{4})(\d{2})(\d{2})/);
    if (m) return m[1] + '-' + m[2] + '-' + m[3];
    m = t.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
    if (m) {
      let y = m[3]; if (y.length === 2) y = (parseInt(y, 10) >= 70 ? '19' : '20') + y;
      return y + '-' + String(m[1]).padStart(2, '0') + '-' + String(m[2]).padStart(2, '0');
    }
    m = t.match(/^(\d{2})(\d{2})(\d{2})$/);
    if (m) return '20' + m[1] + '-' + m[2] + '-' + m[3];
    return t;
  }
  function parseAmount(s) {
    let t = String(s == null ? '' : s).trim();
    if (!t) return NaN;
    // MT940 风格：1.234,56 / 1234,56
    if (/^-?[\d.]+,\d{1,3}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else t = t.replace(/,/g, '');
    const v = parseFloat(t);
    return Number.isFinite(v) ? v : NaN;
  }
  function money(v, digits) {
    if (!Number.isFinite(v)) return '—';
    return v.toLocaleString('en-US', { minimumFractionDigits: digits == null ? 2 : digits, maximumFractionDigits: digits == null ? 2 : digits });
  }

  /* ====================== 金融对账单 ====================== */
  function parseOfx(text) {
    const pick = function (tag, src) {
      const m = String(src || '').match(new RegExp('<' + tag + '\\s*>([^<\\r\\n]*)', 'i'));
      return m ? decodeEntities(m[1].trim()) : '';
    };
    const block = function (tag) {
      const m = text.match(new RegExp('<' + tag + '>([\\s\\S]*?)<\\/' + tag + '>', 'i'));
      return m ? m[1] : '';
    };
    let trnBlocks = [];
    const re = /<STMTTRN\s*>([\s\S]*?)<\/STMTTRN\s*>/gi;
    let mm;
    while ((mm = re.exec(text))) trnBlocks.push(mm[1]);
    if (!trnBlocks.length) {
      const parts = text.split(/<STMTTRN\s*>/i).slice(1);
      trnBlocks = parts.map(function (x) { return x.split(/<\/STMTTRN\s*>/i)[0]; }).filter(function (x) { return /<TRNAMT>/i.test(x); });
    }
    const trns = trnBlocks.map(function (b) {
      return {
        date: parseDateLoose(pick('DTPOSTED', b)),
        amount: parseAmount(pick('TRNAMT', b)),
        payee: pick('NAME', b) || pick('PAYEE', b) || pick('MEMO', b) || '—',
        memo: pick('MEMO', b),
        type: pick('TRNTYPE', b) || '',
        id: pick('FITID', b) || '',
        category: pick('CATEGORY', b) || ''
      };
    }).filter(function (t) { return Number.isFinite(t.amount) || t.payee !== '—'; });
    const stm = block('STMTRS') || block('CCSTMTRS') || text;
    const led = (stm.match(/<LEDGERBAL\s*>([\s\S]*?)<\/LEDGERBAL\s*>/i) || [])[1] || stm;
    const avail = (stm.match(/<AVAILBAL\s*>([\s\S]*?)<\/AVAILBAL\s*>/i) || [])[1] || '';
    const bank = block('SONRS') || text;
    return {
      format: /<CCSTMTRS/i.test(text) ? 'OFX 信用卡账单' : 'OFX 银行对账单',
      org: pick('ORG', bank), fid: pick('FID', bank), account: pick('ACCTID', stm) || '—',
      acctType: pick('ACCTTYPE', stm), currency: pick('CURDEF', stm) || 'CNY',
      ledger: parseAmount(pick('BALAMT', led)), ledgerDate: parseDateLoose(pick('DTASOF', led)),
      avail: parseAmount(pick('BALAMT', avail)),
      start: pick('DTSTART', stm), end: pick('DTEND', stm), trns: trns
    };
  }

  function parseQif(text) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    let account = '', type = 'Bank', cur = null;
    const trns = [];
    let inAccount = false;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      if (/^!Type:/i.test(line)) { type = line.slice(6); cur = null; continue; }
      if (/^!Account$/i.test(line)) { inAccount = true; cur = null; continue; }
      if (line === '^') {
        if (inAccount) { if (cur && cur.name) account = cur.name; inAccount = false; cur = null; continue; }
        if (cur && (cur.date || cur.amount || cur.payee)) trns.push(cur);
        cur = null; continue;
      }
      const code = line[0], val = line.slice(1).trim();
      if (inAccount) {
        if (!cur) cur = {};
        if (code === 'N') cur.name = val;
        continue;
      }
      if (!cur) cur = { date: '', amount: NaN, payee: '', memo: '', category: '', num: '', type: type, cleared: '' };
      if (code === 'D') cur.date = parseDateLoose(val);
      else if (code === 'T' || code === 'U') cur.amount = parseAmount(val);
      else if (code === 'P') cur.payee = val;
      else if (code === 'M') cur.memo = val;
      else if (code === 'L') cur.category = val.replace(/^\[|\]$/g, '').split('/').pop();
      else if (code === 'N') cur.num = val;
      else if (code === 'C') cur.cleared = val;
    }
    if (cur && (cur.date || cur.payee)) trns.push(cur);
    return {
      format: 'QIF 记账文件', org: account || 'QIF 账户', fid: '', account: account || (type + ' 账户'),
      acctType: type, currency: 'CNY', ledger: NaN, ledgerDate: '', avail: NaN,
      start: '', end: '', trns: trns
    };
  }

  function parseMt940(text, ext) {
    const lines = text.replace(/\r\n?/g, '\n').split('\n');
    const tags = [];
    let cur = null;
    for (let i = 0; i < lines.length; i++) {
      const raw = lines[i].replace(/\s+$/, '');
      const m = raw.match(/^:(\d{2}[A-Z]?):(.*)$/);
      if (m) { cur = { tag: m[1], value: m[2] }; tags.push(cur); }
      else if (cur) cur.value += '\n' + raw;
    }
    const values = function (tag) { return tags.filter(function (t) { return t.tag === tag; }).map(function (t) { return t.value.trim(); }); };
    const first = function (tag) { const v = values(tag); return v.length ? v[0] : ''; };
    const parseBal = function (v) {
      const m = String(v || '').match(/^([CD])(\d{6})([A-Z]{3})([\d.,]+)/);
      if (!m) return null;
      const val = parseAmount(m[4]);
      return { date: parseDateLoose(m[2]), currency: m[3], amount: m[1] === 'D' ? -val : val, dc: m[1] };
    };
    const opening = parseBal(first('60F')) || parseBal(first('60M'));
    const closing = parseBal(first('62F')) || parseBal(first('62M'));
    const avail = parseBal(first('64'));
    const trns = [];
    for (let i = 0; i < tags.length; i++) {
      if (tags[i].tag !== '61') continue;
      const line = tags[i].value.trim();
      const m = line.match(/^(\d{6})(\d{4})?(RC|RD|C|D)([A-Z])?([\d.,]+)([A-Z0-9]{4})?(.*)$/);
      if (!m) continue;
      const date = parseDateLoose(m[1]);
      const dc = m[3].charAt(m[3].length - 1);
      let amt = parseAmount(m[5]);
      if (dc === 'D') amt = -amt;
      const extra = (m[7] || '').trim();
      const infoLines = [];
      for (let j = i + 1; j < tags.length && tags[j].tag === '86'; j++) infoLines.push(tags[j].value);
      let info = infoLines.join(' ').replace(/\s+/g, ' ').trim();
      // 常见结构化 :86: 字段：?00 业务类型 ?20 附言 ?32 对方户名
      const nameM = info.match(/\?32([^?]+)/) || info.match(/\/NAME\/([^/]+)/i) || info.match(/\?20([^?]+)/);
      const payee = nameM ? nameM[1].trim() : (info ? info.slice(0, 60) : (extra || '银行流水'));
      const memo = info.replace(/\?3[0-9]/g, ' ').replace(/\?[0-9]{2}/g, ' ').replace(/\s+/g, ' ').trim();
      trns.push({
        date: date, amount: amt, payee: payee, memo: memo, type: extra || '', id: '',
        category: m[6] || '', currency: opening ? opening.currency : ''
      });
    }
    return {
      format: ext === 'mt942' ? 'MT942 银行报文' : 'MT940 银行对账单',
      org: 'SWIFT MT940', fid: '', account: first('25') || '—',
      acctType: 'Bank', currency: (opening && opening.currency) || (closing && closing.currency) || '',
      ledger: closing ? closing.amount : NaN, ledgerDate: closing ? closing.date : '',
      avail: avail ? avail.amount : NaN, opening: opening ? opening.amount : NaN, openingDate: opening ? opening.date : '',
      ref: first('20'), stmtNo: first('28C'), start: opening ? opening.date : '', end: closing ? closing.date : '', trns: trns
    };
  }

  I.register('finance', async function (entry, body, token, opts, api) {
    const rt = await I.readText(entry, api, token, 18 * 1024 * 1024);
    api.check(token);
    const ext = String(entry.ext || H.extOf(entry.name)).toLowerCase();
    const text = rt.text || '';
    let st;
    if (ext === 'qif') st = parseQif(text);
    else if (ext === 'mt940' || ext === 'mt942') st = parseMt940(text, ext);
    else if (/<OFX|<SONRS|<STMTTRN/i.test(text) || ext === 'ofx' || ext === 'qfx') st = parseOfx(text);
    else st = parseOfx(text);
    const trns = st.trns || [];
    if (!trns.length && !/<OFX|<QIF|^!Type:|^:\d{2}/im.test(text)) {
      I.boundary(entry, body, token, opts, api, {
        title: entry.name, sub: '未能识别为 OFX / QIF / MT940 结构',
        message: '文件内容不符合 OFX / QFX、QIF 或 MT940/MT942 对账单结构，可能不是有效对账单文件。',
        tone: 'warn'
      });
      return;
    }
    let income = 0, expense = 0;
    trns.forEach(function (t) { if (t.amount > 0) income += t.amount; else if (t.amount < 0) expense += -t.amount; });
    const net = income - expense;
    const closing = Number.isFinite(st.ledger) ? st.ledger : ((Number.isFinite(st.opening) ? st.opening : 0) + net);
    const cur = st.currency || 'CNY';
    const dates = trns.map(function (t) { return t.date; }).filter(Boolean).sort();
    const period = (st.start || dates[0] || '') + (st.end || dates[dates.length - 1] ? ' 至 ' + (st.end || dates[dates.length - 1]) : '');
    opts.setExtra(' · ' + st.format + ' · ' + trns.length + ' 笔交易');
    const chips = [
      { text: st.format, tone: 'accent' },
      st.account && st.account !== '—' ? '账户 ' + st.account : '',
      cur ? '币种 ' + cur : '',
      period ? '期间 ' + period : '',
      rt.encoding ? rt.encoding : ''
    ];
    const infoRows = [
      ['机构 / 来源', st.org || '—'],
      ['账户', st.account || '—'],
      ['账户类型', st.acctType || '—'],
      ['币种', cur],
      ['期初余额', Number.isFinite(st.opening) ? money(st.opening) + ' ' + cur : '—'],
      ['期末余额', Number.isFinite(closing) ? money(closing) + ' ' + cur : '—'],
      ['可用余额', Number.isFinite(st.avail) ? money(st.avail) + ' ' + cur : '—'],
      ['账单日期', st.ledgerDate || st.end || '—'],
      ['报文编号', st.stmtNo || st.ref || '—']
    ];
    const maxAbs = Math.max(1, income, expense);
    const overview = I.barList([
      { label: '收入 / 存入', pct: income / maxAbs * 100, value: money(income) + ' ' + cur, color: 'var(--success)' },
      { label: '支出 / 扣款', pct: expense / maxAbs * 100, value: money(expense) + ' ' + cur, color: 'var(--danger)' },
      { label: '净变动', pct: Math.abs(net) / maxAbs * 100, value: (net >= 0 ? '+' : '') + money(net) + ' ' + cur, color: net >= 0 ? 'var(--accent)' : '#f59e0b' }
    ]);
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({
        mark: (window.Kinds.META.finance || {}).mark, grad: 'linear-gradient(140deg,#15803d,#4ade80)',
        eyebrow: '金融行业 · 对账单', title: entry.name,
        sub: '离线解析银行与记账对账单，展示账户概览、收支统计与逐笔交易明细。',
        chips: chips
      }) +
      I.stats([
        { label: '交易笔数', value: H.fmtInt(trns.length), hint: period || rt.encoding },
        { label: '收入 / 存入', value: '+' + money(income), hint: cur },
        { label: '支出 / 扣款', value: '-' + money(expense), hint: cur },
        { label: '期末余额', value: money(closing), hint: cur + (Number.isFinite(st.ledger) ? ' · 账单余额' : ' · 按期初+净额计算') }
      ]) +
      '<div class="ind-grid-2">' +
        I.panel('账户信息', I.metaGrid(infoRows)) +
        I.panel('收支概览', overview + '<div class="ind-note" style="margin-top:12px"><svg class="ic"><use href="#i-info"/></svg><span>金额按文件原始记录统计； OFX 的 LEDGERBAL / MT940 的 :62F: 优先作为账单余额，缺失时按期初余额加净变动估算。</span></div>') +
      '</div>' +
      '<section class="ind-panel"><div class="ind-panel-h"><b>交易明细</b>' +
        '<div class="ind-toolbar"><input class="ind-search" placeholder="搜索摘要 / 对方 / 分类"><span class="ind-toolbar-filters"></span></div></div>' +
        '<div class="ind-panel-b flush"><div class="ind-fin-table"></div></div></section>' +
      '</div></div>';
    const wrap = body.querySelector('.ind-fin-table');
    function renderTable(filter, query) {
      const q = String(query || '').trim().toLowerCase();
      const list = trns.filter(function (t) {
        if (filter === 'in' && !(t.amount > 0)) return false;
        if (filter === 'out' && !(t.amount < 0)) return false;
        if (q && (String(t.payee || '') + ' ' + t.memo + ' ' + t.category + ' ' + t.date).toLowerCase().indexOf(q) < 0) return false;
        return true;
      });
      const shown = list.slice(0, 600);
      const rows = shown.map(function (t) {
        const amtCls = t.amount >= 0 ? 'num ind-pos' : 'num ind-neg';
        return [
          { text: t.date || '—', cls: 'mono' },
          { html: '<b>' + esc(t.payee || '—') + '</b>' + (t.memo && t.memo !== t.payee ? '<div class="ind-muted" style="font-size:10.5px;margin-top:1px">' + esc(H.truncate(t.memo, 80)) + '</div>' : ''), cls: 'strong' },
          t.category || '—',
          t.type ? { html: '<span class="ind-badge" title="' + esc(t.type) + '">' + esc(TRN_TYPE_CN[t.type] || t.type) + '</span>' } : '',
          { text: (t.amount >= 0 ? '+' : '') + money(t.amount), cls: amtCls }
        ];
      });
      wrap.innerHTML = shown.length ? I.table(
        ['日期', '摘要 / 对方', '分类', '类型', { label: '金额 (' + cur + ')', cls: 'num' }], rows,
        { cls: 'full', foot: list.length > shown.length ? ('共 ' + list.length + ' 笔，仅显示前 ' + shown.length + ' 笔') : ('共 ' + list.length + ' 笔交易') }
      ) : '<div class="ind-empty">没有匹配的交易记录</div>';
    }
    const filters = [{ key: 'all', label: '全部' }, { key: 'in', label: '收入' }, { key: 'out', label: '支出' }];
    let curFilter = 'all';
    const fbox = body.querySelector('.ind-toolbar-filters');
    fbox.innerHTML = '<div class="ind-toolbar">' + filters.map(function (f, i) {
      return '<button class="ind-pill' + (i === 0 ? ' active' : '') + '" data-f="' + f.key + '">' + f.label + '</button>';
    }).join('') + '</div>';
    const search = body.querySelector('.ind-search');
    function refresh() { renderTable(curFilter, search ? search.value : ''); }
    fbox.querySelectorAll('[data-f]').forEach(function (b) {
      b.addEventListener('click', function () {
        curFilter = b.getAttribute('data-f');
        fbox.querySelectorAll('[data-f]').forEach(function (x) { x.classList.toggle('active', x === b); });
        refresh();
      });
    });
    if (search) search.addEventListener('input', refresh);
    refresh();
  });

  /* ====================== HL7 v2 医疗消息 ====================== */
  function parseHL7(text) {
    const raw = String(text || '').replace(/\r\n/g, '\r').replace(/\n/g, '\r');
    const segStrs = raw.split(/\r/).map(function (s) { return s.trim(); }).filter(function (s) { return s.length >= 3; });
    const segs = segStrs.map(function (s) {
      const f = s.split('|');
      return { id: f[0].trim().toUpperCase(), fields: f, raw: s };
    });
    const msh = segs.find(function (s) { return s.id === 'MSH'; });
    const meta = {};
    if (msh) {
      const f = msh.fields;
      meta.encodingChars = f[1] || '^~\\&';
      meta.sendApp = (f[2] || '').split('^')[0];
      meta.sendFac = f[3] || '';
      meta.recvApp = (f[4] || '').split('^')[0];
      meta.recvFac = f[5] || '';
      meta.time = f[6] || '';
      meta.type = f[8] || '';
      meta.controlId = f[9] || '';
      meta.version = f[11] || '';
      meta.charset = f[17] || '';
    }
    const comp = function (val, idx) { return String(val || '').split('^')[idx || 0] || ''; };
    const pidSeg = segs.find(function (s) { return s.id === 'PID'; });
    let patient = null;
    if (pidSeg) {
      const f = pidSeg.fields;
      const nameRaw = f[5] || '';
      const parts = nameRaw.split('^').filter(Boolean);
      const name = parts.length > 1 ? parts.join(' ') : (parts[0] || '—');
      patient = {
        id: comp(f[3], 0) || '—', name: name, sex: f[8] || '', dob: parseDateLoose(f[7] || ''),
        address: (f[11] || '').split('^').filter(Boolean).join(' '),
        phone: (f[13] || '').split('^')[0] || '', marital: f[16] || ''
      };
    }
    const obr = segs.find(function (s) { return s.id === 'OBR'; });
    let order = null;
    if (obr) {
      const f = obr.fields;
      const sid = String(f[4] || '').split('^');
      order = {
        id: f[2] || '', testCode: sid[0] || '', testName: sid[1] || sid[0] || '检验项目',
        time: f[7] || '', provider: (f[16] || '').split('^').filter(Boolean).join(' '),
        specimen: f[15] || '', priority: f[5] || ''
      };
    }
    const results = [];
    segs.forEach(function (s) {
      if (s.id !== 'OBX') return;
      const f = s.fields;
      const obs = String(f[3] || '').split('^');
      results.push({
        setId: f[1] || '', valueType: f[2] || '', code: obs[0] || '', name: obs[1] || obs[0] || '—',
        value: f[5] || '', units: f[6] || '', range: f[7] || '', flag: f[8] || '', status: f[11] || '',
        time: f[14] || '', method: f[17] || ''
      });
    });
    return { segs: segs, meta: meta, patient: patient, order: order, results: results };
  }

  I.register('hl7', async function (entry, body, token, opts, api) {
    const rt = await I.readText(entry, api, token, 16 * 1024 * 1024);
    api.check(token);
    const m = parseHL7(rt.text);
    if (!m.segs.length || !m.meta.type) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: '未能识别为 HL7 v2 消息', message: '文件不是以 MSH 段开头的 HL7 v2 管道分隔消息。', tone: 'warn' });
      return;
    }
    const segCount = m.segs.length;
    const abnormal = m.results.filter(function (r) { return r.flag && /^(H|L|HH|LL|A|AA|AB|\+|-)$/i.test(r.flag.trim()) && r.flag.trim().toUpperCase() !== 'N'; }).length;
    const typeText = String(m.meta.type || '').split('^').slice(0, 2).join('^');
    const typeNames = { 'ORU^R01': '检验结果报告', 'ADT^A01': '住院登记', 'ADT^A04': '门诊登记', 'ORU^R02': '检验结果（无订单）', 'MDM^T02': '医疗文档' };
    const typeLabel = typeNames[typeText] || 'HL7 消息';
    opts.setExtra(' · HL7 ' + typeText + ' · ' + segCount + ' 段');
    const sexMap = { M: '男', F: '女', O: '其他', U: '未知' };
    const statusMap = { F: '最终结果', P: '初步结果', C: '更正结果', X: '无法获取', I: '仅作参考' };
    const patientHtml = m.patient ? '<div class="ind-patient-card"><div class="ind-avatar">' + esc((m.patient.name || '?').slice(0, 1)) + '</div><div style="min-width:0;flex:1"><div style="font-size:15px;font-weight:720;color:var(--text)">' + esc(m.patient.name) + '</div>' +
      '<div style="font-size:11.5px;color:var(--text2);margin-top:3px">' + [m.patient.id ? '患者号 ' + m.patient.id : '', sexMap[m.patient.sex] || m.patient.sex || '', m.patient.dob && m.patient.dob !== '—' ? m.patient.dob : ''].filter(Boolean).map(function (x) { return '<span style="white-space:nowrap">' + esc(x) + '</span>'; }).join(' · ') + '</div></div>' +
      '<div style="text-align:right"><span class="ind-badge proto">' + esc(typeText) + '</span><div style="font-size:10.5px;color:var(--text3);margin-top:4px">' + esc(typeLabel) + '</div></div></div>' : '';
    const rows = m.results.map(function (r) {
      const ab = r.flag && r.flag.trim() && r.flag.trim().toUpperCase() !== 'N';
      return [
        { html: '<b>' + esc(r.name) + '</b><div class="ind-muted" style="font-size:10.5px;margin-top:1px">' + esc(r.code) + '</div>', cls: 'strong' },
        { html: '<b>' + esc(r.value || '—') + '</b>' + (r.flag ? ' <span class="ind-badge ' + (ab ? 'err' : 'ok') + '">' + esc(r.flag) + '</span>' : ''), cls: ab ? 'ind-abn' : '' },
        r.units || '—', r.range || '—',
        { html: '<span class="ind-badge ' + (r.status === 'F' ? 'ok' : '') + '">' + esc(statusMap[r.status] || r.status || '—') + '</span>' }
      ];
    });
    const segRows = m.segs.map(function (s, i) {
      return [{ text: String(i + 1), cls: 'mono num' }, { html: '<span class="ind-badge proto">' + esc(s.id) + '</span>' }, { text: s.raw, cls: 'mono' }];
    });
    const headerRows = [
      ['消息类型', typeText + ' · ' + typeLabel],
      ['版本', m.meta.version || '—'],
      ['发送方', [m.meta.sendApp, m.meta.sendFac].filter(Boolean).join(' @ ') || '—'],
      ['接收方', [m.meta.recvApp, m.meta.recvFac].filter(Boolean).join(' @ ') || '—'],
      ['消息时间', m.meta.time || '—'],
      ['控制号', m.meta.controlId || '—'],
      ['字符集', m.meta.charset || '默认 (ASCII / UTF-8)'],
      ['检验项目', m.order ? m.order.testName + (m.order.testCode ? ' (' + m.order.testCode + ')' : '') : '—'],
      ['标本 / 优先级', m.order ? [m.order.specimen, m.order.priority].filter(Boolean).join(' · ') || '—' : '—']
    ];
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({
        mark: (window.Kinds.META.hl7 || {}).mark, grad: 'linear-gradient(140deg,#0e7490,#67e8f9)',
        eyebrow: '医疗行业 · HL7 v2', title: entry.name,
        sub: '解析 HL7 v2 管道分隔消息，提取患者信息、检验申请与观察结果。',
        chips: [{ text: typeText, tone: 'accent' }, typeLabel, '发送 ' + (m.meta.sendApp || '—') + ' → 接收 ' + (m.meta.recvApp || '—'), rt.encoding]
      }) +
      I.stats([
        { label: '段（Segment）', value: H.fmtInt(segCount), hint: H.truncate(m.segs.map(function (s) { return s.id; }).join(' '), 34) },
        { label: '检验结果', value: H.fmtInt(m.results.length), hint: m.order ? m.order.testName : 'OBX 观察值' },
        { label: '异常指标', value: H.fmtInt(abnormal), hint: abnormal ? '带异常标记的结果' : '无异常标记' },
        { label: '消息版本', value: m.meta.version || '—', hint: 'HL7 v2 管道消息' }
      ]) +
      (patientHtml ? '<div class="ind-split"><div class="ind-viewer">' + patientHtml + '</div><aside class="ind-side">' + I.panel('消息头', I.metaGrid(headerRows.slice(0, 6))) + '</aside></div>' : I.panel('消息头', I.metaGrid(headerRows))) +
      I.panel('检验 / 观察结果', rows.length ? I.table(['项目', '结果', '单位', '参考区间', '状态'], rows) : '<div class="ind-empty">消息中没有 OBX 观察结果段</div>') +
      I.panel('消息头与申请信息', I.metaGrid(headerRows.slice(6))) +
      I.panel('消息分段', '<div style="padding:10px 14px">' + I.table(['#', '段', '原始内容'], segRows, { cls: 'full' }) + '</div>') +
      '</div></div>';
  });

  /* ====================== EDI 商务报文（X12 / EDIFACT） ====================== */
  const X12_DESC = {
    ISA: '交换控制头', GS: '功能组头', ST: '事务集头', BEG: '单据开始', REF: '参考信息', DTM: '日期/时间',
    N1: '当事人', N2: '附加名称', N3: '地址', N4: '城市/州/邮编', PO1: '采购订单行', IT1: '发票行',
    PID: '产品描述', CTT: '行项目计数', TXI: '税务信息', AMT: '金额汇总', CAD: '承运人', SAC: '费用/补贴',
    SE: '事务集尾', GE: '功能组尾', IEA: '交换控制尾', HL: '层级', TD1: '包装', TD5: '承运信息',
    PRF: '采购订单参考', LIN: '行项目', QTY: '数量', PRI: '单价', MOA: '金额', UNS: '节分隔', SDQ: '数量明细', PKG: '包装'
  };
  const EDIFACT_DESC = {
    UNA: '服务字符串建议', UNB: '交换头', UNH: '消息头', BGM: '单据开始', DTM: '日期/时间', RFF: '参考',
    NAD: '当事人', CTA: '联系人', LIN: '行项目', IMD: '项目描述', QTY: '数量', PRI: '价格', MOA: '金额',
    FTX: '自由文本', TAX: '税', UNS: '节控制', UNT: '消息尾', UNZ: '交换尾', CUX: '货币', PAT: '付款条款'
  };
  const X12_TX = { '850': '采购订单 Purchase Order', '855': '订单确认 PO Acknowledgment', '856': '提前发货通知 ASN', '810': '发票 Invoice', '820': '付款通知 Payment Order', '997': '功能确认 Functional Ack', '860': '订单变更 Order Change', '846': '库存查询 Inventory Inquiry' };
  const EDIFACT_TX = { ORDERS: '采购订单 ORDERS', ORDCHG: '订单变更 ORDCHG', INVOIC: '发票 INVOIC', DESADV: '发货通知 DESADV', ORDRSP: '订单回复 ORDRSP', APERAK: '应用确认 APERAK', INVRPT: '库存报告 INVRPT' };

  function splitX12(raw) {
    let txt = String(raw || '').replace(/\r/g, '').replace(/\n+/g, '');
    let sep = '*', term = '~';
    if (txt.slice(0, 3).toUpperCase() === 'ISA') {
      sep = txt[3] || '*';
      const idx = txt.indexOf('~');
      term = idx >= 0 ? '~' : '\n';
    }
    let parts = txt.split(term).map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length < 2) parts = String(raw || '').split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length || !/^ISA/i.test(parts[0])) return null;
    return parts.map(function (s) {
      const f = s.split(sep);
      return { id: String(f[0] || '').trim().toUpperCase(), fields: f, raw: s };
    });
  }
  function splitEdi(raw) {
    let txt = String(raw || '').replace(/\r\n?/g, '\n');
    let component = ':', element = '+', release = '?', term = "'";
    if (/^UNA/.test(txt) && txt.length >= 9) {
      component = txt[3]; element = txt[4]; release = txt[6]; term = txt[8];
      txt = txt.slice(9);
    }
    const segs = []; let cur = '';
    for (let i = 0; i < txt.length; i++) {
      const ch = txt[i];
      if (ch === release && i + 1 < txt.length) { cur += ch + txt[++i]; continue; }
      if (ch === term) {
        if (cur.trim()) segs.push(cur.trim());
        cur = ''; continue;
      }
      if (ch === '\n' || ch === '\r') { cur += ' '; continue; }
      cur += ch;
    }
    if (cur.trim()) segs.push(cur.trim());
    if (!segs.length || !/^(UNB|UNH|UNA)/.test(segs[0])) return null;
    function unesc(s) { return String(s || '').split(release + release).join(release); }
    function splitNotEsc(s, d) {
      const out = []; let buf = '';
      for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (ch === release && i + 1 < s.length) { buf += s[++i]; continue; }
        if (ch === d) { out.push(buf); buf = ''; continue; }
        buf += ch;
      }
      out.push(buf); return out;
    }
    return segs.map(function (s) {
      const f = splitNotEsc(s, element).map(function (x) { return splitNotEsc(x, component); });
      return { id: String(f[0][0] || '').trim().toUpperCase(), fields: f, raw: s };
    });
  }
  function x12DocType(code) { return X12_TX[code] || ('X12 ' + code); }
  function ediDocType(code) { return EDIFACT_TX[code] || ('EDIFACT ' + code); }

  async function renderEdi(entry, body, token, opts, api) {
    const rt = await I.readText(entry, api, token, 22 * 1024 * 1024);
    api.check(token);
    const raw = rt.text || '';
    const isX12 = /^\s*ISA/.test(raw);
    const segs = isX12 ? splitX12(raw) : splitEdi(raw);
    if (!segs || !segs.length) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: '未能识别为 X12 或 EDIFACT', message: '文件不以 X12 的 ISA 段或 EDIFACT 的 UNA/UNB/UNH 段开头，无法按 EDI 商务报文解析。', tone: 'warn' });
      return;
    }
    const seg = function (id) { return segs.find(function (s) { return s.id === id; }); };
    const all = function (id) { return segs.filter(function (s) { return s.id === id; }); };
    let docCode = '', docTypeLabel = '', sender = '', receiver = '', docNo = '', docDate = '', controlId = '', version = '';
    const parties = [];
    const items = [];
    const totals = {};
    let totalQty = 0, totalAmount = 0, computed = false;

    if (isX12) {
      const f = function (s, i) { return s && s.fields[i] != null ? String(s.fields[i]).trim() : ''; };
      const isa = seg('ISA'), gs = seg('GS'), st = seg('ST');
      sender = f(gs, 2) || f(isa, 6); receiver = f(gs, 3) || f(isa, 8);
      version = f(gs, 8) || f(isa, 12); controlId = f(st, 2) || f(isa, 13);
      docCode = f(st, 1) || '—'; docTypeLabel = x12DocType(docCode);
      const beg = seg('BEG');
      if (beg) { docNo = f(beg, 3) || f(beg, 2) || '—'; docDate = parseDateLoose(f(beg, 5)); }
      if (!docDate) { const dtm = all('DTM').find(function (s) { return f(s, 1) === '002' || f(s, 1) === '009' || f(s, 1) === '003'; }); if (dtm) docDate = parseDateLoose(f(dtm, 2)); }
      all('N1').forEach(function (s) {
        const roles = { BY: '采购方', SU: '供应商', SH: '收货方', ST: '发货方', SE: '卖方', RE: '收票方', BT: '账单方' };
        const addr = [f(s, 2), f(s, 4)].filter(Boolean).join(' · ');
        parties.push({ role: roles[f(s, 1)] || f(s, 1) || '当事人', name: f(s, 2) || '—', id: f(s, 4) || '', extra: '' });
      });
      // 把紧随 N1 的 N3/N4 附到最后一个当事人
      for (let i = 0; i < segs.length; i++) {
        if (segs[i].id === 'N3' && parties.length) parties[parties.length - 1].addr = f(segs[i], 1);
        if (segs[i].id === 'N4' && parties.length) parties[parties.length - 1].city = [f(segs[i], 1), f(segs[i], 2), f(segs[i], 3)].filter(Boolean).join(' ');
      }
      let curItem = null;
      segs.forEach(function (s) {
        if (s.id === 'PO1' || s.id === 'IT1') {
          curItem = { line: f(s, 1) || String(items.length + 1), product: f(s, 7) || f(s, 9) || '—', desc: '', qty: parseFloat(f(s, 2)) || 0, unit: f(s, 3) || '', price: parseAmount(f(s, 4)) };
          items.push(curItem);
        } else if (s.id === 'PID' && curItem) {
          curItem.desc = f(s, 5) || f(s, 2) || curItem.desc;
        } else if (s.id === 'QTY') {
          if (curItem && !curItem.qty) curItem.qty = parseFloat(f(s, 2)) || 0;
        } else if (s.id === 'AMT') {
          const q = f(s, 1); if (q === 'TT' || q === '1' || q === 'IV' || q === 'T') totals['amount_' + q] = parseAmount(f(s, 2));
        } else if (s.id === 'CTT') totals.ctt = f(s, 1);
      });
      const amtKey = Object.keys(totals).find(function (k) { return k.indexOf('amount_') === 0; });
      if (amtKey && Number.isFinite(totals[amtKey])) { totalAmount = totals[amtKey]; computed = false; }
    } else {
      const segOf = function (id) { return segs.find(function (s) { return s.id === id; }); };
      const f = function (s, i) { const v = s && s.fields[i] ? s.fields[i] : []; return String(v[0] == null ? '' : v[0]).trim(); };
      const c = function (s, i, j) { const v = s && s.fields[i] ? s.fields[i] : []; return String(v[j || 0] == null ? '' : v[j || 0]).trim(); };
      const unb = segOf('UNB'), unh = segOf('UNH');
      sender = [c(unb, 2, 0), c(unb, 2, 1)].filter(Boolean).join(' · ');
      receiver = [c(unb, 3, 0), c(unb, 3, 1)].filter(Boolean).join(' · ');
      controlId = f(unb, 5); version = f(unb, 1);
      docCode = c(unh, 2, 0) || '—'; docTypeLabel = ediDocType(docCode);
      const bgm = segOf('BGM');
      if (bgm) { docNo = f(bgm, 2) || f(bgm, 1) || '—'; }
      const dtm = all('DTM').find(function (s) { return c(s, 1, 0) === '137' || c(s, 1, 0) === '163' || c(s, 1, 0) === '9'; }) || segOf('DTM');
      if (dtm) docDate = parseDateLoose(c(dtm, 1, 1));
      all('NAD').forEach(function (s) {
        const roles = { BY: '采购方', SU: '供应商', SH: '收货方', ST: '发货方', SE: '卖方', RE: '收票方', BT: '账单方' };
        parties.push({ role: roles[f(s, 1)] || f(s, 1) || '当事人', name: f(s, 2) || '—', id: f(s, 3) || '', extra: '' });
      });
      let curItem = null;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        if (s.id === 'UNS') { curItem = null; continue; }
        if (s.id === 'LIN') {
          curItem = { line: f(s, 1) || String(items.length + 1), product: c(s, 3, 0) || c(s, 3, 1) || '—', desc: c(s, 4, 0) || '', qty: 0, unit: '', price: NaN };
          items.push(curItem);
        } else if (s.id === 'IMD' && curItem) {
          const vals = s.fields.slice(1).map(function (x) { return x.filter(Boolean).join(' '); }).filter(Boolean);
          curItem.desc = vals[vals.length - 1] || curItem.desc;
        } else if (s.id === 'QTY' && curItem && c(s, 1, 0) === '21') {
          curItem.qty = parseFloat(c(s, 1, 1)) || 0; curItem.unit = c(s, 1, 2) || '';
        } else if (s.id === 'PRI' && curItem) {
          curItem.price = parseAmount(c(s, 1, 1));
        } else if (s.id === 'MOA') {
          const q = c(s, 1, 0), val = parseAmount(c(s, 1, 1));
          if (curItem && q !== '79' && q !== '203' && q !== '86') curItem.amount = val;
          else if (q === '79' || q === '203' || q === '86') totals['amount_' + q] = val;
        }
      }
      const amtKey = Object.keys(totals).find(function (k) { return k.indexOf('amount_') === 0; });
      if (amtKey && Number.isFinite(totals[amtKey])) { totalAmount = totals[amtKey]; computed = false; }
    }
    items.forEach(function (it) {
      totalQty += it.qty || 0;
      if (!Number.isFinite(it.amount)) {
        if (Number.isFinite(it.price)) it.amount = it.price * (it.qty || 0);
        else it.amount = NaN;
      }
    });
    if (!Number.isFinite(totalAmount) || totalAmount === 0) {
      const sum = items.reduce(function (a, b) { return a + (Number.isFinite(b.amount) ? b.amount : 0); }, 0);
      if (sum) { totalAmount = sum; computed = true; }
    }
    const currency = (function () {
      if (!isX12) { const cux = seg('CUX'); if (cux && cux.fields[1] && cux.fields[1][1]) return cux.fields[1][1]; return 'CNY'; }
      return 'CNY';
    })();
    opts.setExtra(' · ' + (isX12 ? 'X12 ' + docCode : 'EDIFACT ' + docCode) + ' · ' + segs.length + ' 段');
    const segDesc = isX12 ? X12_DESC : EDIFACT_DESC;
    const itemRows = items.map(function (it) {
      return [
        { text: it.line, cls: 'mono num' },
        { html: '<b>' + esc(it.product) + '</b>' + (it.desc ? '<div class="ind-muted" style="font-size:10.5px;margin-top:1px">' + esc(it.desc) + '</div>' : ''), cls: 'strong' },
        { text: Number.isFinite(it.qty) ? H.fmtNum(it.qty, 0) : '—', cls: 'num' },
        it.unit || '—',
        { text: Number.isFinite(it.price) ? money(it.price) : '—', cls: 'num' },
        { text: Number.isFinite(it.amount) ? money(it.amount) : '—', cls: 'num strong' }
      ];
    });
    const partyHtml = parties.length ? '<div class="ind-grid-2">' + parties.map(function (p) {
      return '<div class="ind-patient-card"><div class="ind-avatar" style="background:linear-gradient(140deg,#9a3412,#fdba74);font-size:12px">' + esc(p.role) + '</div><div style="min-width:0"><div style="font-size:13px;font-weight:700;color:var(--text)">' + esc(p.name) + '</div><div style="font-size:11px;color:var(--text2);margin-top:2px">' + esc([p.id && '编号 ' + p.id, p.addr, p.city].filter(Boolean).join(' · ') || '—') + '</div></div></div>';
    }).join('') + '</div>' : '<div class="ind-empty">报文中没有 N1 / NAD 当事人段</div>';
    const segRows = segs.map(function (s, i) {
      return [{ text: String(i + 1), cls: 'mono num' }, { html: '<span class="ind-badge proto">' + esc(s.id) + '</span>' }, segDesc[s.id] || '—', { text: s.raw, cls: 'ind-seg' }];
    });
    const chips = [
      { text: isX12 ? 'ANSI X12' : 'UN/EDIFACT', tone: 'accent' }, docTypeLabel,
      sender ? '发送 ' + sender : '', receiver ? '接收 ' + receiver : '',
      docNo ? '单号 ' + docNo : '', docDate ? '日期 ' + docDate : '', rt.encoding
    ];
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({
        mark: (window.Kinds.META.edi || {}).mark, grad: 'linear-gradient(140deg,#9a3412,#fdba74)',
        eyebrow: '商务与供应链 · EDI 报文', title: entry.name,
        sub: '解析 X12 与 EDIFACT 分段结构，整理单据头、往来方、行项目与完整分段表。',
        chips: chips
      }) +
      I.stats([
        { label: '单据类型', value: docCode, hint: docTypeLabel },
        { label: '单据编号', value: docNo || '—', hint: docDate || '日期未提供' },
        { label: '行项目', value: H.fmtInt(items.length), hint: totalQty ? '合计数量 ' + H.fmtNum(totalQty, 0) : '明细行' },
        { label: '金额合计', value: money(totalAmount), hint: currency + (computed ? ' · 按行计算' : ' · 报文金额') }
      ]) +
      (itemRows.length ? I.panel('行项目明细', I.table(['行号', '物料 / 描述', { label: '数量', cls: 'num' }, '单位', { label: '单价', cls: 'num' }, { label: '金额', cls: 'num' }], itemRows, { cls: 'full' })) : '') +
      I.panel('单据与往来方', I.metaGrid([
        ['格式', isX12 ? 'ANSI X12' : 'UN/EDIFACT'],
        ['单据类型', docCode + ' · ' + docTypeLabel],
        ['单据编号', docNo || '—'], ['单据日期', docDate || '—'],
        ['发送方', sender || '—'], ['接收方', receiver || '—'],
        ['控制号', controlId || '—'], ['版本 / 语法', version || '—'], ['币种', currency]
      ]) + '<div style="height:12px"></div>' + partyHtml) +
      I.panel('全部 EDI 分段（' + segs.length + '）', I.table(['#', '段', '说明', '原始内容'], segRows, { cls: 'full' })) +
      '</div></div>';
  }
  I.register('edi', renderEdi);
})();
