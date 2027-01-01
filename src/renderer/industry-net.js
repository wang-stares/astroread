/* 星阅 AstroRead — 网络与工程：PCAP 抓包 / STEP 与 IFC 模型 */
(function () {
  'use strict';
  const I = window.AstroIndustry;
  if (!I) return;
  const H = I.helpers;
  const esc = H.esc;

  /* ====================== PCAP / PCAPNG ====================== */
  const LINK_NAMES = { 0: 'BSD loopback', 1: 'Ethernet', 101: 'Raw IP', 108: 'Loopback', 113: 'Linux cooked (SLL)', 228: 'Raw IPv4', 229: 'Raw IPv6', 276: 'Linux cooked v2 (SLL2)' };
  function linkName(n) { return LINK_NAMES[n] || ('链路类型 ' + n); }
  function u16be(u, p) { return ((u[p] << 8) | u[p + 1]) >>> 0; }
  function u32be(u, p) { return ((u[p] << 24) >>> 0) + ((u[p + 1] << 16) >>> 0) + (u[p + 2] << 8) + u[p + 3]; }
  function macStr(u, p) {
    const a = [];
    for (let i = 0; i < 6; i++) a.push((u[p + i] || 0).toString(16).padStart(2, '0'));
    return a.join(':');
  }
  function ip4Str(u, p) { return u[p] + '.' + u[p + 1] + '.' + u[p + 2] + '.' + u[p + 3]; }
  function ip6Str(u, p) {
    const g = [];
    for (let i = 0; i < 8; i++) g.push(u16be(u, p + i * 2).toString(16));
    let best = -1, bestLen = 0;
    for (let i = 0; i < 8;) {
      if (g[i] !== '0') { i++; continue; }
      let j = i; while (j < 8 && g[j] === '0') j++;
      if (j - i > bestLen) { best = i; bestLen = j - i; }
      i = j;
    }
    if (bestLen < 2) return g.join(':');
    const left = g.slice(0, best).join(':'), right = g.slice(best + bestLen).join(':');
    return left + '::' + right;
  }
  function readDnsName(u, start) {
    const labels = [];
    let off = start, endOff = start, jumped = false, guard = 0;
    while (guard++ < 64 && off < u.length) {
      const len = u[off];
      if (len === 0) { off++; if (!jumped) endOff = off; break; }
      if ((len & 0xC0) === 0xC0) {
        if (off + 1 >= u.length) break;
        const ptr = ((len & 0x3F) << 8) | u[off + 1];
        if (!jumped) { endOff = off + 2; jumped = true; }
        if (ptr >= u.length || ptr === off) break;
        off = ptr; continue;
      }
      if (off + 1 + len > u.length) break;
      let s = '';
      for (let i = 0; i < len; i++) s += String.fromCharCode(u[off + 1 + i]);
      labels.push(s);
      off += 1 + len;
      if (!jumped) endOff = off;
    }
    return { name: labels.join('.'), next: endOff };
  }
  const DNS_TYPES = { 1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 12: 'PTR', 15: 'MX', 16: 'TXT', 28: 'AAAA', 33: 'SRV', 255: 'ANY' };
  function parseDns(u, p) {
    if (u.length < p + 12) return null;
    const id = u16be(u, p), flags = u16be(u, p + 2), qd = u16be(u, p + 4), an = u16be(u, p + 6);
    let off = p + 12;
    const q = readDnsName(u, off); off = q.next;
    if (off + 4 > u.length) return { id: id, flags: flags, isResponse: !!(flags & 0x8000), question: { name: q.name, type: '?' }, answers: [], an: an, rcode: flags & 0xF, qd: qd };
    const qtype = DNS_TYPES[u16be(u, off)] || ('TYPE' + u16be(u, off));
    off += 4;
    const answers = [];
    for (let i = 0; i < Math.min(an, 16) && off < u.length; i++) {
      const nm = readDnsName(u, off); off = nm.next;
      if (off + 10 > u.length) break;
      const type = u16be(u, off), ttl = u32be(u, off + 4), rdlen = u16be(u, off + 8);
      off += 10;
      if (off + rdlen > u.length) break;
      let val = '';
      if (type === 1 && rdlen === 4) val = ip4Str(u, off);
      else if (type === 28 && rdlen === 16) val = ip6Str(u, off);
      else if (type === 5 || type === 2 || type === 12) val = readDnsName(u, off).name;
      else if (type === 16 && rdlen > 0) { const n = u[off]; val = '"' + String.fromCharCode.apply(null, Array.from(u.subarray(off + 1, off + 1 + Math.min(n, rdlen - 1)))) + '"'; }
      else if (type === 15 && rdlen >= 3) val = u16be(u, off) + ' ' + readDnsName(u, off + 2).name;
      else { val = rdlen + ' 字节'; }
      answers.push({ name: nm.name, type: DNS_TYPES[type] || ('TYPE' + type), ttl: ttl, value: val });
      off += rdlen;
    }
    const rcode = flags & 0xF;
    const rcodeNames = { 0: 'NOERROR', 1: 'FORMERR', 2: 'SERVFAIL', 3: 'NXDOMAIN', 5: 'REFUSED' };
    const isResp = !!(flags & 0x8000);
    let info;
    if (!isResp) info = 'Standard query 0x' + id.toString(16).padStart(4, '0') + ' ' + qtype + ' ' + q.name;
    else info = 'Standard query response 0x' + id.toString(16).padStart(4, '0') + ' ' + (rcodeNames[rcode] || ('RCODE ' + rcode)) + (answers.length ? ' ' + answers[0].type + ' ' + answers[0].value : '');
    return { id: id, flags: flags, isResponse: isResp, qd: qd, question: { name: q.name, type: qtype }, answers: answers, an: an, rcode: rcode, info: info };
  }
  function parseHttp(u) {
    if (u.length < 8) return null;
    const n = Math.min(u.length, 8192);
    let text = '';
    for (let i = 0; i < n; i++) {
      const c = u[i];
      text += (c >= 32 && c < 127) ? String.fromCharCode(c) : (c === 9 ? ' ' : ((c === 10 || c === 13) ? '\n' : ''));
    }
    const lines = text.split(/\n+/);
    const first = (lines[0] || '').trim();
    if (!/^(GET|POST|HEAD|PUT|DELETE|OPTIONS|PATCH|TRACE|CONNECT)\s+\S+\s+HTTP\/1\.[01]$/.test(first) && !/^HTTP\/1\.[01]\s+\d{3}/.test(first)) return null;
    const headers = [];
    for (let i = 1; i < lines.length && i < 30; i++) {
      if (!lines[i].trim()) break;
      const idx = lines[i].indexOf(':');
      if (idx > 0) headers.push([lines[i].slice(0, idx).trim(), lines[i].slice(idx + 1).trim()]);
    }
    return { firstLine: first, headers: headers };
  }
  function parseTls(u) {
    if (u.length < 5) return null;
    const type = u[0], major = u[1], minor = u[2];
    if ([20, 21, 22, 23].indexOf(type) < 0 || major !== 3 || minor > 4) return null;
    const rlen = u16be(u, 3);
    if (rlen === 0 || rlen > 18432) return null;
    const ver = 'TLS 1.' + minor;
    const recNames = { 20: 'Change Cipher Spec', 21: 'Alert', 22: 'Handshake', 23: 'Application Data' };
    let hs = '';
    if (type === 22 && u.length > 5) {
      hs = { 1: 'Client Hello', 2: 'Server Hello', 4: 'New Session Ticket', 8: 'Server Key Exchange', 11: 'Certificate', 12: 'Server Hello Done', 14: 'Server Hello Done', 16: 'Client Key Exchange', 20: 'Finished' }[u[5]] || ('Handshake #' + u[5]);
    }
    return {
      type: type, version: ver, recName: recNames[type], hs: hs, len: rlen,
      info: 'TLS ' + (hs ? hs + ' (' : '(') + ver + (hs ? ')' : '') + ' · ' + recNames[type] + ' ' + rlen + ' 字节',
      fields: [['记录类型', recNames[type] + ' (' + type + ')'], ['协议版本', ver], ['握手类型', hs || '—'], ['记录长度', rlen + ' 字节']]
    };
  }
  function decodePacket(pkt, idx) {
    const u = pkt.data || new Uint8Array(0);
    const d = {
      idx: idx, timeMs: pkt.timeMs, origLen: pkt.origLen || u.length, capLen: pkt.capLen || u.length,
      link: linkName(pkt.linktype), srcMac: '', dstMac: '', l3: '', proto: '其他', app: '',
      src: '', dst: '', srcPort: 0, dstPort: 0, info: '', fields: [], bytes: u, tcpFlags: [], dns: null, http: null, tls: null
    };
    function addField(k, v) { d.fields.push([k, String(v)]); }
    if (pkt.linktype === 1) {
      if (u.length < 14) { d.info = '截断的以太网帧'; return d; }
      d.dstMac = macStr(u, 0); d.srcMac = macStr(u, 6);
      let et = u16be(u, 12), off = 14;
      if (et === 0x8100 && u.length >= 18) { addField('VLAN', String(u16be(u, 14) & 0xFFF)); et = u16be(u, 16); off = 18; }
      d.l2 = 'Ethernet II';
      addField('源 MAC', d.srcMac); addField('目的 MAC', d.dstMac);
      if (et === 0x0800) return decodeIp(u, off, d, 4, addField);
      if (et === 0x86DD) return decodeIp(u, off, d, 6, addField);
      if (et === 0x0806) return decodeArp(u, off, d, addField);
      d.proto = '其他'; d.info = 'EtherType 0x' + et.toString(16).padStart(4, '0'); return d;
    }
    if (pkt.linktype === 113) {
      if (u.length < 16) { d.info = '截断的 Linux cooked 帧'; return d; }
      d.dstMac = macStr(u, 0);
      let proto = u16be(u, 14), off = 16;
      d.l2 = 'Linux cooked capture';
      addField('链路层', 'Linux SLL'); addField('协议类型', '0x' + proto.toString(16).padStart(4, '0'));
      if (proto === 0x0800) return decodeIp(u, off, d, 4, addField);
      if (proto === 0x86DD) return decodeIp(u, off, d, 6, addField);
      if (proto === 0x0806) return decodeArp(u, off, d, addField);
      if (u.length >= 4 && (u[0] >> 4) === 4) return decodeIp(u, 0, d, 4, addField);
      if (u.length >= 4 && (u[0] >> 4) === 6) return decodeIp(u, 0, d, 6, addField);
      d.info = '未识别的 SLL 协议'; return d;
    }
    if (pkt.linktype === 101 || pkt.linktype === 228) return decodeIp(u, 0, d, 4, addField);
    if (pkt.linktype === 229) return decodeIp(u, 0, d, 6, addField);
    if (pkt.linktype === 0 || pkt.linktype === 108) {
      if (u.length < 4) { d.info = '截断的 Loopback 帧'; return d; }
      let fam = u16be(u, 0), off = 4;
      if (pkt.linktype === 0) fam = (u[0] === 2 || u[1] === 2) ? 2 : ((u[3] === 2) ? 2 : (u[3] === 24 || u[3] === 28 || u[3] === 30 || u[0] === 24 || u[0] === 28 || u[0] === 30 ? 6 : fam));
      if (fam === 2) return decodeIp(u, off, d, 4, addField);
      if (fam === 24 || fam === 28 || fam === 30) return decodeIp(u, off, d, 6, addField);
      d.info = 'Loopback 协议族 ' + fam; return d;
    }
    // 未知链路类型：尝试按以太网 / 裸 IP 启发式解析
    if (u.length >= 14 && ((u[12] === 0x08 && (u[13] === 0x00 || u[13] === 0x06 || u[13] === 0xDD)))) {
      const origLink = pkt.linktype;
      pkt.linktype = 1; try { return decodePacket(pkt, idx); } finally { pkt.linktype = origLink; }
    }
    if (u.length >= 1 && (u[0] >> 4) === 4) return decodeIp(u, 0, d, 4, addField);
    if (u.length >= 1 && (u[0] >> 4) === 6) return decodeIp(u, 0, d, 6, addField);
    d.info = '不支持的链路类型（' + pkt.linktype + '）'; return d;
  }
  function decodeArp(u, off, d, addField) {
    if (off + 28 > u.length) { d.info = '截断的 ARP 报文'; return d; }
    const op = u16be(u, off + 6);
    const sha = macStr(u, off + 8), spa = ip4Str(u, off + 14), tha = macStr(u, off + 18), tpa = ip4Str(u, off + 24);
    d.proto = 'ARP'; d.l3 = 'ARP'; d.src = spa; d.dst = tpa;
    d.info = op === 1 ? ('Who has ' + tpa + '? Tell ' + spa) : (op === 2 ? (tpa + ' is at ' + sha) : ('ARP op=' + op));
    addField('ARP 操作', op === 1 ? '请求 (1)' : op === 2 ? '应答 (2)' : String(op));
    addField('发送方 MAC', sha); addField('发送方 IP', spa); addField('目标 MAC', tha); addField('目标 IP', tpa);
    return d;
  }
  function decodeIp(u, off, d, ver, addField) {
    if (ver === 4) {
      if (off + 20 > u.length) { d.info = '截断的 IPv4 报文'; return d; }
      const vihl = u[off], ihl = (vihl & 15) * 4;
      if ((vihl >> 4) !== 4 || ihl < 20 || off + ihl > u.length) { d.info = '无效的 IPv4 头'; return d; }
      const totalLen = u16be(u, off + 2), id = u16be(u, off + 4), ff = u16be(u, off + 6), ttl = u[off + 8], pnum = u[off + 9];
      const src = ip4Str(u, off + 12), dst = ip4Str(u, off + 16);
      d.l3 = 'IPv4'; d.src = src; d.dst = dst;
      addField('版本 / 头长', 'IPv4 · ' + ihl + ' 字节');
      addField('源 IP', src); addField('目的 IP', dst);
      addField('TTL', String(ttl)); addField('IP 标识', '0x' + id.toString(16).padStart(4, '0'));
      addField('总长度', totalLen + ' 字节');
      if (ff & 0x2000) addField('分片标记', 'MF' + ((ff & 0x1FFF) ? ' 偏移 ' + (ff & 0x1FFF) * 8 : ''));
      const end = Math.min(u.length, off + (totalLen >= ihl ? totalLen : u.length - off));
      const payload = u.subarray(off + ihl, end);
      return decodeL4(u, off + ihl, off + ihl + payload.length, payload, pnum, d, addField, src, dst, 'IPv4');
    }
    if (off + 40 > u.length) { d.info = '截断的 IPv6 报文'; return d; }
    let next = u[off + 6], hop = u[off + 7];
    const src = ip6Str(u, off + 8), dst = ip6Str(u, off + 24);
    d.l3 = 'IPv6'; d.src = src; d.dst = dst;
    addField('版本', 'IPv6'); addField('源 IP', src); addField('目的 IP', dst); addField('跳数限制', String(hop));
    let p = off + 40;
    let guard = 0;
    while (guard++ < 6) {
      if (next === 0 || next === 43 || next === 60) {
        if (p + 8 > u.length) { d.info = '截断的 IPv6 扩展头'; return d; }
        const nh = u[p]; const extLen = (u[p + 1] + 1) * 8;
        addField('IPv6 扩展头', (next === 0 ? 'Hop-by-Hop' : next === 43 ? 'Routing' : 'Destination Options') + ' → 下一头 ' + nh);
        next = nh; p += extLen; continue;
      }
      if (next === 44) {
        if (p + 8 > u.length) { d.info = '截断的 IPv6 分片头'; return d; }
        const nh = u[p]; addField('IPv6 分片头', '下一头 ' + nh); next = nh; p += 8; continue;
      }
      break;
    }
    return decodeL4(u, p, u.length, u.subarray(p), next, d, addField, src, dst, 'IPv6');
  }
  function decodeL4(u, start, end, payload, pnum, d, addField, src, dst, l3) {
    if (pnum === 6) {
      if (payload.length < 20) { d.proto = 'TCP'; d.info = '截断的 TCP 段'; return d; }
      const sport = u16be(payload, 0), dport = u16be(payload, 2), seq = u32be(payload, 4), ack = u32be(payload, 8);
      const doff = ((payload[12] >> 4) & 15) * 4, fl = payload[13], win = u16be(payload, 14), csum = u16be(payload, 16), urg = u16be(payload, 18);
      if (doff < 20 || doff > payload.length) { d.proto = 'TCP'; d.info = '无效的 TCP 头'; return d; }
      const data = payload.subarray(doff);
      d.proto = 'TCP'; d.srcPort = sport; d.dstPort = dport; d.tcpFlags = fl;
      const flags = [];
      if (fl & 0x01) flags.push('FIN'); if (fl & 0x02) flags.push('SYN'); if (fl & 0x04) flags.push('RST');
      if (fl & 0x08) flags.push('PSH'); if (fl & 0x10) flags.push('ACK'); if (fl & 0x20) flags.push('URG');
      if (fl & 0x40) flags.push('ECE'); if (fl & 0x80) flags.push('CWR');
      addField('TCP 源端口', String(sport)); addField('TCP 目的端口', String(dport));
      addField('Seq / Ack', seq + ' / ' + ack);
      addField('标志位', flags.join(', ') || '无');
      addField('窗口大小', String(win)); addField('校验和', '0x' + csum.toString(16).padStart(4, '0'));
      addField('载荷长度', data.length + ' 字节');
      d.seq = seq; d.ack = ack; d.win = win; d.flags = flags; d.payloadLen = data.length;
      // 先判 TLS：应用数据记录的首字节是控制字符，但其长度字节可能是可打印字符，
      // 若先按 HTTP 解析，TLS 记录会被去掉控制字符后误认成以 GET 开头的明文请求。
      const tls = parseTls(data);
      if (tls && (sport === 443 || dport === 443 || tls.hs)) {
        d.app = 'TLS'; d.tls = tls; d.info = tls.info;
        tls.fields.forEach(function (f) { addField(f[0], f[1]); });
        return d;
      }
      const http = parseHttp(data);
      if (http) {
        d.app = 'HTTP'; d.http = http; d.info = 'HTTP ' + http.firstLine;
        addField('HTTP 请求/响应', http.firstLine);
        http.headers.slice(0, 8).forEach(function (h) { addField('Header: ' + h[0], H.truncate(h[1], 120)); });
        return d;
      }
      if (sport === 53 || dport === 53) {
        const dns = parseDns(data, 0);
        if (dns) {
          d.app = 'DNS'; d.dns = dns; d.info = 'TCP DNS · ' + dns.info;
          dns.fields = [['DNS 事务 ID', '0x' + dns.id.toString(16).padStart(4, '0')], ['问题', dns.question.type + ' ' + dns.question.name], ['应答数', dns.answers.map(function (a) { return a.type + ' ' + a.value; }).join(', ') || '0']];
          dns.fields.forEach(function (f) { addField(f[0], f[1]); });
          return d;
        }
      }
      d.info = '[' + flags.join(', ') + '] Seq=' + seq + ' Ack=' + ack + ' Len=' + data.length + (data.length ? ' · ' + dport : '');
      return d;
    }
    if (pnum === 17) {
      if (payload.length < 8) { d.proto = 'UDP'; d.info = '截断的 UDP 数据报'; return d; }
      const sport = u16be(payload, 0), dport = u16be(payload, 2), ulen = u16be(payload, 4), csum = u16be(payload, 6);
      const data = payload.subarray(8);
      d.proto = 'UDP'; d.srcPort = sport; d.dstPort = dport;
      addField('UDP 源端口', String(sport)); addField('UDP 目的端口', String(dport));
      addField('UDP 长度', ulen + ' 字节'); addField('校验和', '0x' + csum.toString(16).padStart(4, '0'));
      addField('载荷长度', data.length + ' 字节');
      if (sport === 53 || dport === 53) {
        const dns = parseDns(data, 0);
        if (dns) {
          d.app = 'DNS'; d.dns = dns; d.info = 'DNS · ' + dns.info;
          addField('DNS 事务 ID', '0x' + dns.id.toString(16).padStart(4, '0'));
          addField('DNS 标志', (dns.isResponse ? 'Response' : 'Query') + ' · RCODE ' + dns.rcode);
          addField('DNS 问题', dns.question.type + ' ' + dns.question.name);
          if (dns.answers.length) addField('DNS 应答', dns.answers.map(function (a) { return a.type + ' ' + a.value + ' (TTL ' + a.ttl + ')'; }).join('；'));
          return d;
        }
      }
      d.info = 'Src Port: ' + sport + '  Dst Port: ' + dport + '  Len=' + data.length;
      if (data.length) addField('载荷预览', H.truncate(Array.from(data.subarray(0, 24)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join(' '), 80));
      return d;
    }
    if (pnum === 1) {
      if (payload.length < 4) { d.proto = 'ICMP'; d.info = '截断的 ICMP 报文'; return d; }
      const type = payload[0], code = payload[1], csum = u16be(payload, 2);
      d.proto = 'ICMP';
      addField('ICMP 类型', type + ' / ' + code); addField('校验和', '0x' + csum.toString(16).padStart(4, '0'));
      if ((type === 8 || type === 0) && payload.length >= 8) {
        const id = u16be(payload, 4), seq = u16be(payload, 6);
        d.info = 'Echo (ping) ' + (type === 8 ? 'request' : 'reply') + ' id=0x' + id.toString(16).padStart(4, '0') + ' seq=' + seq;
        addField('Echo 标识', '0x' + id.toString(16).padStart(4, '0')); addField('Echo 序号', String(seq));
        addField('载荷长度', (payload.length - 8) + ' 字节');
      } else d.info = 'ICMP type=' + type + ' code=' + code;
      return d;
    }
    if (pnum === 58) {
      if (payload.length < 4) { d.proto = 'ICMPv6'; d.info = '截断的 ICMPv6 报文'; return d; }
      const type = payload[0], code = payload[1];
      d.proto = 'ICMPv6';
      addField('ICMPv6 类型', type + ' / ' + code);
      if ((type === 128 || type === 129) && payload.length >= 8) {
        const id = u16be(payload, 4), seq = u16be(payload, 6);
        d.info = 'Echo (ping6) ' + (type === 128 ? 'request' : 'reply') + ' id=0x' + id.toString(16).padStart(4, '0') + ' seq=' + seq;
        addField('Echo 标识', '0x' + id.toString(16).padStart(4, '0')); addField('Echo 序号', String(seq));
      } else d.info = 'ICMPv6 type=' + type + ' code=' + code;
      return d;
    }
    d.proto = 'IPv4/6 其他'; d.info = '上层协议号 ' + pnum;
    addField('上层协议', 'IP 协议号 ' + pnum);
    return d;
  }
  function hexDump(u, maxBytes) {
    const n = Math.min(u.length, maxBytes || 320);
    let out = '';
    for (let off = 0; off < n; off += 16) {
      const row = [];
      let ascii = '';
      for (let i = 0; i < 16; i++) {
        if (off + i < n) { const b = u[off + i]; row.push(b.toString(16).padStart(2, '0')); ascii += (b >= 32 && b < 127) ? String.fromCharCode(b) : '.'; }
        else { row.push('  '); ascii += ' '; }
      }
      out += off.toString(16).padStart(4, '0') + '  ' + row.slice(0, 8).join(' ') + '  ' + row.slice(8).join(' ') + '  |' + ascii + '|\n';
    }
    if (n < u.length) out += '… 仅显示前 ' + n + ' / ' + u.length + ' 字节';
    return out;
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function fmtTimeMs(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '—';
    const d = new Date(ms);
    return pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()) + '.' + String(d.getMilliseconds()).padStart(3, '0');
  }

  function parsePcapng(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const len = bytes.length;
    let off = 0, le = true, haveSection = false;
    const interfaces = [], packets = [];
    let limited = false, truncated = false;
    function detectSection() {
      if (off + 12 > len) return false;
      const b0 = bytes[off + 8], b1 = bytes[off + 9], b2 = bytes[off + 10], b3 = bytes[off + 11];
      let newLe;
      if (b0 === 0x4D && b1 === 0x3C && b2 === 0x2B && b3 === 0x1A) newLe = true;
      else if (b0 === 0x1A && b1 === 0x2B && b2 === 0x3C && b3 === 0x4D) newLe = false;
      else {
        const tryLe = dv.getUint32(off + 4, true), tryBe = dv.getUint32(off + 4, false);
        newLe = (tryLe >= 28 && off + tryLe <= len) ? true : false;
      }
      le = newLe;
      const bl = dv.getUint32(off + 4, le);
      if (bl < 28 || bl % 4 !== 0 || off + bl > len) return false;
      interfaces.length = 0;
      off += bl; haveSection = true; return true;
    }
    if (!(bytes[0] === 0x0A && bytes[1] === 0x0D && bytes[2] === 0x0D && bytes[3] === 0x0A)) return { error: '不是有效的 pcapng 文件（缺少 Section Header Block）' };
    if (!detectSection()) return { error: 'pcapng Section Header Block 无效或损坏' };
    let guard = 0;
    while (off + 12 <= len && guard++ < 200000) {
      const type = dv.getUint32(off, le);
      if (type === 0x0A0D0D0A) { if (!detectSection()) break; continue; }
      const blockLen = dv.getUint32(off + 4, le);
      if (blockLen < 12 || blockLen % 4 !== 0 || off + blockLen > len) { truncated = true; break; }
      const body = off + 8, end = off + blockLen - 4;
      if (type === 1 && body + 8 <= end) { // Interface Description Block
        const lt = dv.getUint16(body, le), snap = dv.getUint32(body + 4, le);
        let tsresol = { base: 10, exp: 6 };
        let o = body + 8;
        while (o + 4 <= end) {
          const code = dv.getUint16(o, le), olen = dv.getUint16(o + 2, le);
          o += 4;
          if (o + olen > end) break;
          if (code === 9 && olen >= 1) {
            const v = bytes[o];
            tsresol = (v & 0x80) ? { base: 2, exp: v & 0x7F } : { base: 10, exp: v };
          }
          o += (olen + 3) & ~3;
        }
        interfaces.push({ linktype: lt, snaplen: snap, tsresol: tsresol });
      } else if (type === 6 && body + 20 <= end) { // Enhanced Packet Block
        if (packets.length >= 5000) { limited = true; if (packets.length > 5000) break; }
        const ifaceId = dv.getUint32(body, le);
        const tsHigh = dv.getUint32(body + 4, le), tsLow = dv.getUint32(body + 8, le);
        const capLen = dv.getUint32(body + 12, le), origLen = dv.getUint32(body + 16, le);
        const dataStart = body + 20;
        const avail = Math.max(0, Math.min(capLen, end - dataStart));
        const iface = interfaces[ifaceId] || interfaces[0] || { linktype: 1, tsresol: { base: 10, exp: 6 } };
        const rawTs = tsHigh * 4294967296 + tsLow;
        const sec = iface.tsresol.base === 2 ? rawTs * Math.pow(2, -iface.tsresol.exp) : rawTs * Math.pow(10, -iface.tsresol.exp);
        if (packets.length < 5000) {
          packets.push({ timeMs: sec * 1000, origLen: origLen, capLen: avail, data: bytes.subarray(dataStart, dataStart + avail), linktype: iface.linktype, ifaceId: ifaceId });
          if (capLen > avail) truncated = true;
        }
      } else if (type === 3 && body + 4 <= end) { // Simple Packet Block
        if (packets.length < 5000) {
          const origLen = dv.getUint32(body, le);
          const avail = Math.max(0, Math.min(origLen, end - body - 4));
          const iface = interfaces[0] || { linktype: 1 };
          packets.push({ timeMs: 0, origLen: origLen, capLen: avail, data: bytes.subarray(body + 4, body + 4 + avail), linktype: iface.linktype, ifaceId: 0 });
        } else limited = true;
      } else if (type === 2 && body + 20 <= end) { // Obsolete Packet Block
        if (packets.length < 5000) {
          const ifaceId = dv.getUint16(body, le);
          const tsHigh = dv.getUint32(body + 4, le), tsLow = dv.getUint32(body + 8, le);
          const capLen = dv.getUint32(body + 12, le), origLen = dv.getUint32(body + 16, le);
          const avail = Math.max(0, Math.min(capLen, end - body - 20));
          const iface = interfaces[ifaceId] || interfaces[0] || { linktype: 1, tsresol: { base: 10, exp: 6 } };
          const rawTs = tsHigh * 4294967296 + tsLow;
          const sec = iface.tsresol.base === 2 ? rawTs * Math.pow(2, -iface.tsresol.exp) : rawTs * Math.pow(10, -iface.tsresol.exp);
          packets.push({ timeMs: sec * 1000, origLen: origLen, capLen: avail, data: bytes.subarray(body + 20, body + 20 + avail), linktype: iface.linktype, ifaceId: ifaceId });
        } else limited = true;
      }
      off += blockLen;
    }
    if (!packets.length) return { error: 'pcapng 中没有数据包记录（可能仅包含接口描述块或过滤为空）' };
    return { format: 'pcapng', packets: packets, interfaces: interfaces, limited: limited, truncated: truncated };
  }
  function parsePcapClassic(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const len = bytes.length;
    if (len < 24) return { error: '文件短于 pcap 全局头（24 字节）' };
    const b0 = bytes[0], b1 = bytes[1], b2 = bytes[2], b3 = bytes[3];
    let le = true, nano = false;
    if (b0 === 0xD4 && b1 === 0xC3 && b2 === 0xB2 && b3 === 0xA1) { le = true; nano = false; }
    else if (b0 === 0xA1 && b1 === 0xB2 && b2 === 0xC3 && b3 === 0xD4) { le = false; nano = false; }
    else if (b0 === 0x4D && b1 === 0x3C && b2 === 0xB2 && b3 === 0xA1) { le = true; nano = true; }
    else if (b0 === 0xA1 && b1 === 0xB2 && b2 === 0x3C && b3 === 0x4D) { le = false; nano = true; }
    else return { error: '未知的 pcap 魔数' };
    const vMajor = dv.getUint16(4, le), vMinor = dv.getUint16(6, le);
    const snaplen = dv.getUint32(16, le), linktype = dv.getUint32(20, le) & 0x0FFFFFFF;
    let off = 24;
    const packets = [];
    let limited = false, truncated = false, totalSeen = 0;
    while (off + 16 <= len) {
      const tsSec = dv.getUint32(off, le), tsFrac = dv.getUint32(off + 4, le), incl = dv.getUint32(off + 8, le), orig = dv.getUint32(off + 12, le);
      off += 16;
      if (incl > len - off) { truncated = true; break; }
      totalSeen++;
      if (packets.length < 5000) {
        packets.push({
          timeMs: tsSec * 1000 + (nano ? tsFrac / 1e6 : tsFrac / 1e3), origLen: orig, capLen: incl,
          data: bytes.subarray(off, off + incl), linktype: linktype
        });
      } else limited = true;
      off += incl;
    }
    if (!packets.length) return { error: 'pcap 中没有数据包记录' };
    return { format: 'pcap', packets: packets, linktype: linktype, snaplen: snaplen, version: vMajor + '.' + vMinor, nano: nano, limited: limited, truncated: truncated, totalSeen: totalSeen };
  }

  I.register('pcap', async function (entry, body, token, opts, api) {
    const rb = await I.readBytes(entry, api, token, 180 * 1024 * 1024);
    api.check(token);
    const bytes = rb.bytes;
    const isNg = bytes.length >= 4 && bytes[0] === 0x0A && bytes[1] === 0x0D && bytes[2] === 0x0D && bytes[3] === 0x0A;
    const cap = isNg ? parsePcapng(bytes) : parsePcapClassic(bytes);
    if (cap.error || !cap.packets || !cap.packets.length) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: '网络抓包文件', message: esc(cap.error || '没有可解析的数据包'), tone: 'warn' });
      return;
    }
    const decoded = cap.packets.map(function (p, i) { return decodePacket(p, i); });
    const totalPackets = decoded.length;
    const totalBytes = decoded.reduce(function (a, b) { return a + (b.origLen || 0); }, 0);
    const times = decoded.map(function (p) { return p.timeMs; }).filter(function (t) { return Number.isFinite(t) && t > 0; });
    const duration = times.length >= 2 ? (Math.max.apply(null, times) - Math.min.apply(null, times)) / 1000 : NaN;
    const protoCounts = {};
    decoded.forEach(function (d) {
      const key = d.app || d.proto || '其他';
      protoCounts[key] = (protoCounts[key] || 0) + 1;
    });
    const protoList = Object.keys(protoCounts).map(function (k) { return { label: k, count: protoCounts[k], pct: protoCounts[k] / totalPackets * 100 }; }).sort(function (a, b) { return b.count - a.count; });
    const protoColors = { HTTP: '#10b981', DNS: '#f59e0b', TLS: '#ec4899', TCP: '#3b82f6', UDP: '#8b5cf6', ICMP: '#06b6d4', ICMPv6: '#0891b2', ARP: '#94a3b8', 'IPv4/6 其他': '#64748b', '其他': '#64748b' };
    function pcolor(k) { return protoColors[k] || '#64748b'; }
    const flowMap = {};
    decoded.forEach(function (d) {
      const proto = d.app || d.proto || '其他';
      const src = d.srcPort ? (d.src + ':' + d.srcPort) : (d.src || d.srcMac || '—');
      const dst = d.dstPort ? (d.dst + ':' + d.dstPort) : (d.dst || d.dstMac || '—');
      const key = proto + '\u0001' + src + '\u0002' + dst;
      if (!flowMap[key]) flowMap[key] = { proto: proto, src: src, dst: dst, packets: 0, bytes: 0 };
      flowMap[key].packets++; flowMap[key].bytes += d.origLen || 0;
    });
    const flows = Object.keys(flowMap).map(function (k) { return flowMap[k]; }).sort(function (a, b) { return b.packets - a.packets || b.bytes - a.bytes; }).slice(0, 8);
    const linkSummary = isNg && cap.interfaces && cap.interfaces.length ? cap.interfaces.map(function (f) { return linkName(f.linktype); }).filter(function (v, i, a) { return a.indexOf(v) === i; }).join(' / ') : linkName(cap.linktype || (cap.interfaces && cap.interfaces[0] && cap.interfaces[0].linktype) || 1);
    opts.setExtra(' · ' + (isNg ? 'pcapng' : 'pcap') + ' · ' + totalPackets + ' 个数据包');
    const chips = [
      { text: isNg ? 'PCAPNG' : 'PCAP', tone: 'accent' }, linkSummary,
      cap.nano ? '纳秒时间戳' : (isNg ? 'pcapng 时间戳' : '微秒时间戳'),
      cap.limited ? '仅解析前 5000 个包' : (totalPackets + ' 包'),
      cap.truncated ? '文件尾部截断' : ''
    ];
    const limitNote = (cap.limited || cap.truncated) ? I.notice((cap.limited ? '数据包数量超过 5000，仅解析并展示前 5000 个数据包。' : '') + (cap.truncated ? (cap.limited ? ' ' : '') + '抓包记录在文件末尾被截断，已解析可读部分。' : ''), 'warn') : '';
    const statItems = [
      { label: '数据包', value: H.fmtInt(totalPackets), hint: isNg ? 'pcapng 块记录' : 'pcap 记录' },
      { label: '总字节数', value: H.fmtBytes(totalBytes), hint: H.fmtInt(totalBytes) + ' 字节（原始长度）' },
      { label: '会话 / 流', value: H.fmtInt(Object.keys(flowMap).length), hint: '按协议 + 地址端口聚合' },
      { label: '捕获时长', value: Number.isFinite(duration) ? H.fmtNum(duration, 3) + ' 秒' : '—', hint: times.length ? fmtTimeMs(Math.min.apply(null, times)) + ' 起' : '无有效时间戳' }
    ];
    const protoBars = protoList.map(function (p) { return { label: p.label, pct: p.pct, value: p.count + ' 包 · ' + p.pct.toFixed(0) + '%', color: pcolor(p.label) }; });
    const flowRowsHtml = flows.map(function (f) {
      return '<div class="ind-flow-row">' +
        '<span class="ind-proto-dot" style="background:' + pcolor(f.proto) + '"></span>' +
        '<span class="ind-badge">' + esc(f.proto) + '</span>' +
        '<div class="ind-flow-main"><div class="ind-flow-ep"><span class="ind-mono">' + esc(f.src) + '</span><span class="ind-flow-arrow"> →</span></div>' +
        '<div class="ind-flow-ep"><span class="ind-mono">' + esc(f.dst) + '</span></div>' +
        '<div class="ind-flow-meta">' + H.fmtInt(f.packets) + ' 包 · ' + H.fmtBytes(f.bytes) + '</div></div></div>';
    }).join('');
    const filterDefs = [
      { key: 'all', label: '全部' }, { key: 'TCP', label: 'TCP' }, { key: 'UDP', label: 'UDP' }, { key: 'DNS', label: 'DNS' },
      { key: 'HTTP', label: 'HTTP' }, { key: 'TLS', label: 'TLS' }, { key: 'ICMP', label: 'ICMP' }, { key: 'ARP', label: 'ARP' }, { key: 'other', label: '其他' }
    ];
    function matchFilter(d, f) {
      const disp = d.app || d.proto;
      if (f === 'all') return true;
      if (f === 'TCP') return d.proto === 'TCP' && !d.app;
      if (f === 'UDP') return d.proto === 'UDP' && !d.app;
      if (f === 'DNS') return d.app === 'DNS';
      if (f === 'HTTP') return d.app === 'HTTP';
      if (f === 'TLS') return d.app === 'TLS';
      if (f === 'ICMP') return d.proto === 'ICMP' || d.proto === 'ICMPv6';
      if (f === 'ARP') return d.proto === 'ARP';
      return disp === '其他' || disp === 'IPv4/6 其他';
    }
    function rowHtml(d) {
      const disp = d.app || d.proto;
      const src = d.srcPort ? d.src + ':' + d.srcPort : (d.src || d.srcMac || '—');
      const dst = d.dstPort ? d.dst + ':' + d.dstPort : (d.dst || d.dstMac || '—');
      return '<tr class="ind-packet-row" data-p="' + d.idx + '">' +
        '<td class="mono num">' + (d.idx + 1) + '</td>' +
        '<td class="mono">' + esc(fmtTimeMs(d.timeMs)) + '</td>' +
        '<td class="mono">' + esc(H.truncate(src, 26)) + ' <span class="ind-muted">→</span> ' + esc(H.truncate(dst, 26)) + '</td>' +
        '<td><span class="ind-badge" style="background:' + pcolor(disp) + '1f;border-color:transparent;color:' + pcolor(disp) + '">' + esc(disp) + '</span></td>' +
        '<td class="num">' + H.fmtInt(d.origLen || d.capLen) + '</td>' +
        '<td>' + esc(H.truncate(d.info, 120)) + '</td></tr>';
    }
    const layoutHtml = '<div class="ind-pcap-layout">' +
      '<section class="ind-panel"><div class="ind-panel-h"><b>数据包列表</b><span class="sub ind-pkt-count">' + totalPackets + ' 个数据包</span></div>' +
        '<div class="ind-panel-b" style="padding-bottom:10px"><div class="ind-toolbar ind-pkt-filters"></div></div>' +
        '<div class="ind-panel-b flush"><div class="ind-table-wrap" style="max-height:560px"><table class="ind-table"><thead><tr><th class="num">#</th><th>时间</th><th>源 → 目的</th><th>协议</th><th class="num">长度</th><th>摘要</th></tr></thead><tbody class="ind-pkt-body"></tbody></table></div></div></section>' +
      '<section class="ind-panel"><div class="ind-panel-h"><b>数据包详情</b><span class="sub ind-pkt-sub"></span></div><div class="ind-panel-b ind-pkt-detail"></div></section>' +
      '</div>';
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({ mark: (window.Kinds.META.pcap || {}).mark, grad: 'linear-gradient(140deg,#7c3aed,#c4b5fd)', eyebrow: '网络与信息 · 抓包分析', title: entry.name, sub: '离线解码 pcap / pcapng 数据包：以太网、IPv4/IPv6、TCP/UDP/ICMP、ARP 以及 DNS / HTTP / TLS 摘要。', chips: chips }) +
      I.stats(statItems) +
      '<div class="ind-grid-2">' +
        I.panel('协议分布', I.barList(protoBars)) +
        I.panel('主要会话 / 流', flows.length ? '<div class="ind-flow-list">' + flowRowsHtml + '</div>' : '<div class="ind-empty">没有会话信息</div>') +
      '</div>' +
      limitNote +
      layoutHtml +
      I.notice('支持未加密与摘要层面的协议识别；不解析 TLS 加密载荷，不做 TCP 流重组、文件提取或 IDS 检测。', 'warn') +
      '</div></div>';
    const bodyEl = body.querySelector('.ind-pkt-body');
    const filterBox = body.querySelector('.ind-pkt-filters');
    const detailBox = body.querySelector('.ind-pkt-detail');
    const detailSub = body.querySelector('.ind-pkt-sub');
    const countEl = body.querySelector('.ind-pkt-count');
    let curFilter = 'all';
    filterBox.innerHTML = filterDefs.map(function (f, i) {
      const count = f.key === 'all' ? totalPackets : decoded.filter(function (d) { return matchFilter(d, f.key); }).length;
      return '<button class="ind-pill' + (i === 0 ? ' active' : '') + '" data-f="' + f.key + '">' + f.label + '<span class="ind-muted" style="font-weight:600">' + count + '</span></button>';
    }).join('');
    function renderDetail(d) {
      if (!d) { detailBox.innerHTML = '<div class="ind-empty">未选择数据包</div>'; return; }
      const disp = d.app || d.proto;
      const rows = [
        ['序号 / 时间', '#' + (d.idx + 1) + ' · ' + fmtTimeMs(d.timeMs)],
        ['长度', (d.origLen || d.capLen) + ' 字节（捕获 ' + d.capLen + ' 字节）'],
        ['协议栈', [d.l2, d.l3, d.app ? d.proto + ' / ' + d.app : d.proto].filter(Boolean).join(' → ')],
        ['源', d.srcPort ? d.src + ':' + d.srcPort : (d.src || d.srcMac || '—')],
        ['目的', d.dstPort ? d.dst + ':' + d.dstPort : (d.dst || d.dstMac || '—')],
        ['摘要', d.info || '—']
      ].concat(d.fields.filter(function (f) { return !/^(源 IP|目的 IP|源 MAC|目的 MAC|TCP 源端口|TCP 目的端口|UDP 源端口|UDP 目的端口)$/.test(f[0]); }).map(function (f) { return [f[0], f[1]]; }));
      detailBox.innerHTML =
        '<div class="ind-chips" style="margin:0 0 10px"><span class="ind-badge" style="background:' + pcolor(disp) + '1f;border-color:transparent;color:' + pcolor(disp) + '">' + esc(disp) + '</span><span class="ind-chip">#' + (d.idx + 1) + '</span><span class="ind-chip">' + H.fmtInt(d.capLen) + ' 字节</span></div>' +
        '<div class="ind-note" style="margin-bottom:10px;background:var(--surface-soft);border-color:var(--line)"><svg class="ic"><use href="#i-info"/></svg><span>' + esc(d.info || '—') + '</span></div>' +
        I.metaGrid(rows) +
        '<div style="margin-top:12px;font-size:11px;font-weight:700;color:var(--text2);letter-spacing:.03em">十六进制（前 320 字节）</div>' +
        '<div class="ind-hex" style="margin-top:6px">' + esc(hexDump(d.bytes, 320)) + '</div>';
      detailSub.textContent = '#' + (d.idx + 1) + ' · ' + disp;
    }
    function selectPacket(idx, scroll) {
      const d = decoded[idx]; if (!d) return;
      bodyEl.querySelectorAll('tr.selected').forEach(function (tr) { tr.classList.remove('selected'); });
      const tr = bodyEl.querySelector('tr[data-p="' + idx + '"]');
      if (tr) tr.classList.add('selected');
      renderDetail(d);
    }
    function renderList() {
      const list = decoded.filter(function (d) { return matchFilter(d, curFilter); });
      const shown = list.slice(0, 500);
      bodyEl.innerHTML = shown.length ? shown.map(rowHtml).join('') : '<tr><td colspan="6"><div class="ind-empty">该筛选条件下没有数据包</div></td></tr>';
      countEl.textContent = list.length + ' / ' + totalPackets + ' 个数据包' + (list.length > shown.length ? '（仅展示前 500）' : '');
      if (shown.length) selectPacket(shown[0].idx);
      else { detailBox.innerHTML = '<div class="ind-empty">未选择数据包</div>'; detailSub.textContent = ''; }
    }
    filterBox.querySelectorAll('[data-f]').forEach(function (b) {
      b.addEventListener('click', function () {
        curFilter = b.getAttribute('data-f');
        filterBox.querySelectorAll('[data-f]').forEach(function (x) { x.classList.toggle('active', x === b); });
        renderList();
      });
    });
    bodyEl.addEventListener('click', function (e) {
      const tr = e.target.closest ? e.target.closest('tr[data-p]') : null;
      if (!tr) return;
      selectPacket(parseInt(tr.getAttribute('data-p'), 10));
    });
    renderList();
  });

  /* ====================== STEP / IFC ====================== */
  function splitArgsInner(inner) {
    const out = [];
    let buf = '', depth = 0, inStr = false;
    for (let i = 0; i < inner.length; i++) {
      const ch = inner[i];
      if (inStr) {
        buf += ch;
        if (ch === "'") {
          if (inner[i + 1] === "'") { buf += "'"; i++; } else inStr = false;
        }
        continue;
      }
      if (ch === "'") { inStr = true; buf += ch; continue; }
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(buf.trim()); buf = ''; continue; }
      buf += ch;
    }
    if (buf.trim() !== '' || inner.trim() === '') out.push(buf.trim());
    return out;
  }
  function parseStepArg(s) {
    s = String(s == null ? '' : s).trim();
    if (s === '') return { raw: '' };
    if (/^#\d+$/.test(s)) return { ref: parseInt(s.slice(1), 10) };
    if (/^'[\s\S]*'$/.test(s)) return { str: s.slice(1, -1).replace(/''/g, "'") };
    if (/^[+-]?(\d+\.?\d*|\.\d+)([Ee][+-]?\d+)?$/.test(s)) return { num: parseFloat(s) };
    if (s[0] === '(' && s[s.length - 1] === ')') {
      const items = splitArgsInner(s.slice(1, -1));
      return { list: items.map(parseStepArg) };
    }
    return { raw: s };
  }
  function parseStepArgs(inner) {
    if (String(inner).trim() === '') return [];
    return splitArgsInner(inner).map(parseStepArg);
  }
  function argText(a) {
    if (a == null) return '';
    if (a.str != null) return a.str;
    if (a.num != null) return String(a.num);
    if (a.ref != null) return '#' + a.ref;
    if (a.list) return '(' + a.list.map(argText).join(', ') + ')';
    if (a.raw != null) {
      const m = a.raw.match(/^[A-Za-z0-9_]+\(([\s\S]*)\)$/);
      if (m) return argText(parseStepArg(m[1]));
      return a.raw;
    }
    return '';
  }
  function argNum(a) {
    if (a == null) return NaN;
    if (a.num != null) return a.num;
    if (a.raw != null) {
      const m = a.raw.match(/^[A-Za-z0-9_]+\(([\s\S]*)\)$/);
      if (m) return parseFloat(m[1]);
      const v = parseFloat(a.raw); return Number.isFinite(v) ? v : NaN;
    }
    return NaN;
  }
  function argRefs(a, out) {
    out = out || [];
    if (!a) return out;
    if (a.ref != null) out.push(a.ref);
    else if (a.list) a.list.forEach(function (x) { argRefs(x, out); });
    return out;
  }
  function stepSchemaLabel(s) {
    const t = String(s || '').replace(/\{[\s\S]*\}$/, '').trim();
    if (!t) return '';
    const ap = /AUTOMOTIVE_DESIGN/i.test(t) ? 'AP214' : /CONFIG_CONTROL_DESIGN/i.test(t) ? 'AP203' : /(?:AP242|MANAGED_MODEL_BASED)/i.test(t) ? 'AP242' : '';
    return ap ? ap + ' · ' + H.truncate(t, 26) : H.truncate(t, 32);
  }
  function collectStrings(a, out) {
    out = out || [];
    if (!a) return out;
    if (Array.isArray(a)) { a.forEach(function (x) { collectStrings(x, out); }); return out; }
    if (a.str != null) out.push(a.str);
    else if (a.list) a.list.forEach(function (x) { collectStrings(x, out); });
    return out;
  }
  function splitStatements(txt) {
    const out = [];
    let buf = '', inStr = false;
    for (let i = 0; i < txt.length; i++) {
      const ch = txt[i];
      if (inStr) {
        buf += ch;
        if (ch === "'") {
          if (txt[i + 1] === "'") { buf += "'"; i++; } else inStr = false;
        }
        continue;
      }
      if (ch === "'") { inStr = true; buf += ch; continue; }
      if (ch === ';') { if (buf.trim()) out.push(buf.trim()); buf = ''; continue; }
      buf += ch;
    }
    if (buf.trim()) out.push(buf.trim());
    return out;
  }
  function parseStepFile(text) {
    const clean = String(text || '').replace(/\/\*[\s\S]*?\*\//g, '');
    let headerText = '';
    let dataChunks = [];
    const hm = clean.match(/HEADER\s*;([\s\S]*?)ENDSEC\s*;/i);
    if (hm) headerText = hm[1];
    const reData = /DATA\s*;([\s\S]*?)ENDSEC\s*;/gi;
    let dm;
    while ((dm = reData.exec(clean))) dataChunks.push(dm[1]);
    const header = {};
    splitStatements(headerText).forEach(function (stmt) {
      const m = stmt.match(/^([A-Za-z0-9_]+)\s*\(([\s\S]*)\)\s*$/);
      if (!m) return;
      header[m[1].toUpperCase()] = parseStepArgs(m[2]);
    });
    const entities = new Map();
    const ids = [];
    dataChunks.forEach(function (chunk) {
      splitStatements(chunk).forEach(function (stmt) {
        const m = stmt.match(/^#(\d+)\s*=\s*([A-Za-z0-9_]+)\s*\(([\s\S]*)\)\s*$/);
        if (!m) return;
        const id = parseInt(m[1], 10);
        if (entities.has(id)) return;
        entities.set(id, { id: id, type: m[2].toUpperCase(), args: parseStepArgs(m[3]) });
        ids.push(id);
      });
    });
    return { header: header, entities: entities, ids: ids };
  }
  function entityTypes(entities) {
    const counts = {};
    entities.forEach(function (e) { counts[e.type] = (counts[e.type] || 0) + 1; });
    return Object.keys(counts).map(function (k) { return { type: k, count: counts[k] }; }).sort(function (a, b) { return b.count - a.count; });
  }
  function ifcCategory(type) {
    if (!type || type.charAt(0) !== 'I' || type.indexOf('IFC') !== 0) return null;
    if (/TYPE$/.test(type)) return null;
    if (/^IFC(REL|PROPERTY|QUANTITY|MATERIAL|UNIT|MEASURE|DIMENSIONAL|SIUNIT|CONVERSION|MONETARY|APPLICATION|PERSON|ORGANIZATION|OWNERHISTORY|ACTOR|ROLE|TELECOM|ADDRESS|CARTESIAN|DIRECTION|AXIS|PLACEMENT|LOCAL|REPRESENTATION|SHAPE|PRODUCTDEFINITION|GEOMETRIC|SURFACE|CURVE|EDGE|FACE|CLOSED|OPEN|SHELL|POLYLOOP|FACETED|MAPPED|STYLED|COLOUR|VERTEX|BOUNDING|BOX|TRIMMED|LINE|CIRCLE|POLYLINE|COMPOSITE|INDEXED|TEXT|ANNOTATION|CLASSIFICATION|DOCUMENT|COORDINATE|PARAMETER|COMPLEX|IRREGULAR|RECTANGULAR|VECTOR|POINT|PROFILE|SWEPT|EXTRUDED|REVOLVED|BLOCK|CYLINDER|SPHERE|CONE|PYRAMID|TORUS|SECTIONED|SOLID|BREP|HALFSPACE|BOOLEAN|CSG|TESSELLATED|TRIANGULATED|NGEOMETRY|GRID|TABLE|FILL|TEXTURE|STYLE|PRESENTATION|MATERIAL|MAP|DERIVED|ASSIGNMENT|OBJECTIVE|REFERENCE|EXTERNAL|LIBRARY|IRRIGATION|TESSELLATEDITEM|FACE|CURVE|CARTESIAN)/.test(type)) return null;
    if (/(WALL|SLAB|COLUMN|BEAM|DOOR|WINDOW|ROOF|STAIR|RAMP|RAILING|CURTAINWALL|PLATE|MEMBER|COVERING|FOOTING|PILE|PILASTER|SHADING|BUILDINGELEMENT|BUILDINGELEMENTPROXY|CHIMNEY|FOUNDATION)/.test(type)) return '建筑与结构';
    if (/(PIPE|DUCT|CABLE|FLOW|LIGHT|LAMP|OUTLET|SWITCH|VALVE|PUMP|FAN|BOILER|CHILLER|SANITARY|AIRTERMINAL|DISTRIBUTION|ELECTRIC|TRANSFORMER|SENSOR|ACTUATOR|CONTROLLER|TANK|SPACEHEATER|COIL|DAMPER|FILTER|CONVEYOR|MOTOR|VIBRATION|IGNITION)/.test(type)) return '机电与管线 MEP';
    if (/(FURNITURE|CHAIR|TABLE|DESK|EQUIPMENT|APPLIANCE|SHELF|CABINET|SCREEN|SEAT|BED)/.test(type)) return '家具与设备';
    return null;
  }
  function formatIfcValue(args) {
    if (!args || args.length < 3) return '—';
    const v = args[2];
    if (v.raw != null) {
      const m = v.raw.match(/^[A-Za-z0-9_]+\(([\s\S]*)\)$/);
      if (m) {
        const inner = m[1].trim();
        if (inner === '.T.') return '是';
        if (inner === '.F.') return '否';
        const a = parseStepArg(inner);
        return argText(a) || inner;
      }
      if (v.raw === '.T.') return '是';
      if (v.raw === '.F.') return '否';
      return v.raw;
    }
    const t = argText(v);
    return t === '' ? '—' : t;
  }

  I.register('step', async function (entry, body, token, opts, api) {
    const rt = await I.readText(entry, api, token, 80 * 1024 * 1024);
    api.check(token);
    const text = rt.text || '';
    if (!/ISO-10303-21/i.test(text) && !/HEADER\s*;/i.test(text)) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'STEP / IFC 工程模型', message: '文件缺少 ISO-10303-21 / HEADER 标记，不是 STEP 物理文件或 IFC 模型。', tone: 'warn' });
      return;
    }
    const file = parseStepFile(text);
    if (!file.entities.size) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'STEP / IFC 工程模型', message: '未在 DATA 段中找到可解析的实体实例（#id = TYPE(...)）。', tone: 'warn' });
      return;
    }
    const fileName = (collectStrings(file.header.FILE_NAME) || [])[0] || entry.name;
    const schema = (collectStrings(file.header.FILE_SCHEMA) || [])[0] || '';
    const description = (collectStrings(file.header.FILE_DESCRIPTION) || [])[0] || '';
    const author = file.header.FILE_NAME && file.header.FILE_NAME[2] ? collectStrings(file.header.FILE_NAME[2]).join(', ') : '';
    const org = file.header.FILE_NAME && file.header.FILE_NAME[3] ? collectStrings(file.header.FILE_NAME[3]).join(', ') : '';
    const timestamp = file.header.FILE_NAME && file.header.FILE_NAME[1] ? argText(file.header.FILE_NAME[1]) : '';
    const allTypes = entityTypes(file.entities);
    const hasIfc = /IFC/i.test(schema) || allTypes.some(function (t) { return t.type.indexOf('IFC') === 0; });
    const typeCount = function (t) { const f = allTypes.find(function (x) { return x.type === t; }); return f ? f.count : 0; };
    const total = file.entities.size;

    if (hasIfc) {
      const project = Array.from(file.entities.values()).find(function (e) { return e.type === 'IFCPROJECT'; });
      const projectName = project ? (argText(project.args[2]) || argText(project.args[5]) || '未命名项目') : 'IFC 模型';
      const storeys = Array.from(file.entities.values()).filter(function (e) { return e.type === 'IFCBUILDINGSTOREY'; });
      const storeyList = storeys.map(function (e) {
        let elev = NaN;
        for (let i = e.args.length - 1; i >= 8; i--) { const n = argNum(e.args[i]); if (Number.isFinite(n)) { elev = n; break; } }
        return { name: argText(e.args[2]) || argText(e.args[7]) || '未命名楼层', elevation: elev };
      }).sort(function (a, b) { return (Number.isFinite(a.elevation) ? a.elevation : 0) - (Number.isFinite(b.elevation) ? b.elevation : 0); });
      const categories = { '建筑与结构': [], '机电与管线 MEP': [], '家具与设备': [], '其他构件': [] };
      const typeCounts = {};
      let spaceCount = 0;
      file.entities.forEach(function (e) {
        if (e.type === 'IFCSPACE') spaceCount++;
        if (e.type.indexOf('IFC') !== 0) return;
        const cat = ifcCategory(e.type);
        if (cat) { categories[cat].push(e.type); typeCounts[e.type] = (typeCounts[e.type] || 0) + 1; }
      });
      let elementTotal = 0;
      Object.keys(categories).forEach(function (k) { elementTotal += categories[k].length; });
      const catBars = Object.keys(categories).filter(function (k) { return categories[k].length > 0; }).map(function (k) {
        return { label: k, pct: elementTotal ? categories[k].length / elementTotal * 100 : 0, value: categories[k].length + ' 个', color: k === '建筑与结构' ? '#3b82f6' : k === '机电与管线 MEP' ? '#f59e0b' : k === '家具与设备' ? '#10b981' : '#94a3b8' };
      });
      const topEls = Object.keys(typeCounts).map(function (k) { return { type: k, count: typeCounts[k] }; }).sort(function (a, b) { return b.count - a.count; }).slice(0, 10);
      // 属性集
      const props = [];
      const propTypes = { IFCPROPERTYSINGLEVALUE: 1, IFCPROPERTYENUMERATEDVALUE: 1, IFCPROPERTYBOUNDEDVALUE: 1, IFCPROPERTYLISTVALUE: 1 };
      file.entities.forEach(function (ps) {
        if (ps.type !== 'IFCPROPERTYSET') return;
        const pname = argText(ps.args[2]) || '未命名属性集';
        const refs = argRefs(ps.args[4]);
        refs.forEach(function (rid) {
          const p = file.entities.get(rid);
          if (!p || !propTypes[p.type]) return;
          props.push({ pset: pname, prop: argText(p.args[0]) || '—', value: formatIfcValue(p.args), type: p.type });
        });
      });
      const nameCounts = {};
      Object.keys(typeCounts).forEach(function (k) { nameCounts[k] = typeCounts[k]; });
      const maxElev = storeyList.reduce(function (m, s) { return Number.isFinite(s.elevation) ? Math.max(m, s.elevation) : m; }, -Infinity);
      const minElev = storeyList.reduce(function (m, s) { return Number.isFinite(s.elevation) ? Math.min(m, s.elevation) : m; }, Infinity);
      const elevSpan = (Number.isFinite(maxElev) && Number.isFinite(minElev)) ? Math.max(0.001, maxElev - minElev) : 1;
      const storeyHtml = storeyList.length ? storeyList.map(function (s) {
        const pct = Number.isFinite(s.elevation) ? Math.max(4, (s.elevation - minElev) / elevSpan * 88 + 6) : 50;
        return '<div class="ind-storey-row"><span class="ind-storey-name">' + esc(s.name) + '</span><span class="ind-storey-bar"><i style="width:' + pct.toFixed(1) + '%"></i></span><span class="ind-storey-elev">' + (Number.isFinite(s.elevation) ? H.fmtNum(s.elevation, 2) + ' m' : '—') + '</span></div>';
      }).join('') : '<div class="ind-empty">未找到 IFCBUILDINGSTOREY 楼层实体</div>';
      const building = Array.from(file.entities.values()).find(function (e) { return e.type === 'IFCBUILDING'; });
      const site = Array.from(file.entities.values()).find(function (e) { return e.type === 'IFCSITE'; });
      const headerRows = [
        ['模式', 'IFC (Industry Foundation Classes)'], ['Schema', schema || '—'],
        ['项目', projectName], ['建筑', building ? (argText(building.args[2]) || '—') : '—'],
        ['场地', site ? (argText(site.args[2]) || '—') : '—'], ['文件描述', description || '—'],
        ['作者 / 组织', [author, org].filter(Boolean).join(' · ') || '—'], ['导出时间', timestamp || '—'], ['实体总数', H.fmtInt(total)]
      ];
      const propRows = props.slice(0, 80).map(function (p) { return [{ text: p.pset, cls: 'strong' }, p.prop, { text: p.value, cls: 'mono' }]; });
      const typeRows = topEls.map(function (t) { return [{ text: t.type, cls: 'mono' }, { text: H.fmtInt(t.count), cls: 'num' }]; });
      opts.setExtra(' · IFC · ' + storeyList.length + ' 层 · ' + elementTotal + ' 个构件');
      body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
        I.hero({ mark: (window.Kinds.META.step || {}).mark, grad: 'linear-gradient(140deg,#1e40af,#60a5fa)', eyebrow: '建筑与工程 · BIM / IFC', title: projectName, sub: '离线解析 IFC 模型结构：项目 / 场地 / 楼层、空间与构件分类统计、属性集和实体类型分布。不做 B-Rep 曲面重建。', chips: [{ text: 'IFC', tone: 'accent' }, schema || 'IFC', fileName, elementTotal + ' 个构件实例', rt.encoding] }) +
        I.stats([
          { label: '实体总数', value: H.fmtInt(total), hint: 'DATA 段实例' },
          { label: '楼层', value: H.fmtInt(storeyList.length), hint: storeyList.length ? '含标高信息' : '未包含楼层' },
          { label: '空间', value: H.fmtInt(spaceCount), hint: 'IFCSPACE 房间' },
          { label: '构件实例', value: H.fmtInt(elementTotal), hint: '建筑 · 机电 · 家具设备' }
        ]) +
        '<div class="ind-grid-2">' +
          I.panel('楼层与标高', storeyHtml) +
          I.panel('构件分类', catBars.length ? I.barList(catBars) + '<div style="margin-top:10px" class="ind-metaGrid">' + I.metaGrid([['构件类型数', String(Object.keys(typeCounts).length)], ['属性条目', String(props.length)]]) + '</div>' : '<div class="ind-empty">未识别到常见建筑 / 机电 / 家具构件实例</div>') +
        '</div>' +
        '<div class="ind-grid-2">' +
          I.panel('项目与文件信息', I.metaGrid(headerRows)) +
          I.panel('实体类型 Top 10', I.table(['实体类型', { label: '数量', cls: 'num' }], typeRows)) +
        '</div>' +
        I.panel('属性集（Property Sets）', props.length ? I.table(['属性集', '属性', '值'], propRows, { cls: 'full', foot: props.length > 80 ? '共 ' + props.length + ' 条属性，仅展示前 80 条' : ('共 ' + props.length + ' 条属性') }) : '<div class="ind-empty">未找到 IFCPROPERTYSET 属性集</div>') +
        I.notice('当前展示 IFC 的空间层级、构件分类、属性集与类型计数；不重建三维 B-Rep 几何（IFCWALL / IFCSLAB 等几何表达、IFCCARTESIANPOINT 坐标变换未做三维渲染）。', 'warn') +
        '</div></div>';
      return;
    }

    // STEP（制造业 / 机械 CAD 交换）
    const products = Array.from(file.entities.values()).filter(function (e) { return e.type === 'PRODUCT'; }).map(function (e) {
      return { id: argText(e.args[0]) || '—', name: argText(e.args[1]) || '—', desc: argText(e.args[2]) || '' };
    });
    const points = Array.from(file.entities.values()).filter(function (e) { return e.type === 'CARTESIAN_POINT'; });
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity], ptCount = 0;
    points.forEach(function (p) {
      const a = p.args[1];
      if (!a || !a.list) return;
      const nums = a.list.slice(0, 3).map(argNum);
      if (nums.some(function (n) { return !Number.isFinite(n); })) return;
      ptCount++;
      for (let i = 0; i < 3; i++) { if (nums[i] < mn[i]) mn[i] = nums[i]; if (nums[i] > mx[i]) mx[i] = nums[i]; }
    });
    const hasBox = ptCount > 0;
    const boxSize = hasBox ? [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]] : [0, 0, 0];
    const topTypes = allTypes.slice(0, 12).map(function (t) { return { label: t.type, pct: t.count / total * 100, value: H.fmtInt(t.count), color: /FACE|SHELL|SOLID|EDGE|VERTEX|CURVE|POINT/.test(t.type) ? '#3b82f6' : '#94a3b8' }; });
    const topRows = allTypes.slice(0, 12).map(function (t) { return [{ text: t.type, cls: 'mono' }, { text: H.fmtInt(t.count), cls: 'num' }, { text: (t.count / total * 100).toFixed(1) + '%', cls: 'num' }]; });
    const productRows = products.slice(0, 30).map(function (p) { return [{ text: p.id, cls: 'mono' }, { text: p.name, cls: 'strong' }, p.desc || '—']; });
    const headerRows = [
      ['模式', 'STEP (ISO 10303-21)'], ['应用协议 / Schema', stepSchemaLabel(schema) || '—'], ['文件名', fileName],
      ['文件描述', description || '—'], ['作者 / 组织', [author, org].filter(Boolean).join(' · ') || '—'], ['导出时间', timestamp || '—'],
      ['实体总数', H.fmtInt(total)], ['实体类型数', String(allTypes.length)]
    ];
    const geoRows = [
      ['产品 PRODUCT', H.fmtInt(products.length)],
      ['几何点 CARTESIAN_POINT', H.fmtInt(points.length)],
      ['面 ADVANCED_FACE / FACE_SURFACE', H.fmtInt(typeCount('ADVANCED_FACE') + typeCount('FACE_SURFACE'))],
      ['壳 CLOSED_SHELL', H.fmtInt(typeCount('CLOSED_SHELL'))],
      ['实体 MANIFOLD_SOLID_BREP', H.fmtInt(typeCount('MANIFOLD_SOLID_BREP'))],
      ['边 EDGE_CURVE', H.fmtInt(typeCount('EDGE_CURVE'))],
      ['顶点 VERTEX_POINT', H.fmtInt(typeCount('VERTEX_POINT'))],
      ['点包围盒尺寸', hasBox ? boxSize.map(function (v) { return H.fmtNum(v, 2); }).join(' × ') : '—']
    ];
    opts.setExtra(' · STEP · ' + total + ' 个实体');
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({ mark: (window.Kinds.META.step || {}).mark, grad: 'linear-gradient(140deg,#1e40af,#60a5fa)', eyebrow: '制造业与建筑 · STEP 模型', title: fileName, sub: '离线解析 STEP ISO-10303-21 实体结构：文件头、产品列表、几何实体计数与 CARTESIAN_POINT 包围盒。', chips: [{ text: 'STEP AP', tone: 'accent' }, stepSchemaLabel(schema) || 'ISO-10303-21', products.length + ' 个产品', total + ' 个实体', rt.encoding] }) +
      I.stats([
        { label: '实体总数', value: H.fmtInt(total), hint: allTypes.length + ' 种实体类型' },
        { label: '产品 PRODUCT', value: H.fmtInt(products.length), hint: products[0] ? products[0].name : '—' },
        { label: '几何点', value: H.fmtInt(points.length), hint: 'CARTESIAN_POINT' },
        { label: '包围盒尺寸', value: hasBox ? boxSize.map(function (v) { return H.fmtNum(v, 0); }).join('×') : '—', hint: '按文件原始数值（未做单位换算）' }
      ]) +
      '<div class="ind-grid-2">' +
        I.panel('文件头信息', I.metaGrid(headerRows)) +
        I.panel('几何与拓扑统计', I.metaGrid(geoRows)) +
      '</div>' +
      '<div class="ind-grid-2">' +
        I.panel('实体类型 Top 12', I.barList(topTypes)) +
        I.panel('实体类型计数', I.table(['实体类型', { label: '数量', cls: 'num' }, { label: '占比', cls: 'num' }], topRows)) +
      '</div>' +
      I.panel('产品列表（PRODUCT）', productRows.length ? I.table(['编号', '名称', '描述'], productRows, { cls: 'full', foot: products.length > 30 ? '共 ' + products.length + ' 个产品，仅展示前 30 个' : ('共 ' + products.length + ' 个产品') }) : '<div class="ind-empty">数据段中没有 PRODUCT 实体</div>') +
      I.notice('当前展示 STEP 头信息、实体类型、产品与几何点包围盒；不重建 B-Rep 曲面、不做三角化渲染，也未解析单位与装配变换矩阵（包围盒仅按原始坐标数值计算）。', 'warn') +
      '</div></div>';
  });
})();
