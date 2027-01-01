/* 星阅 AstroRead — 医疗与科研影像：DICOM / NIfTI / FITS */
(function () {
  'use strict';
  const I = window.AstroIndustry;
  if (!I) return;
  const H = I.helpers;
  const esc = H.esc;

  function pctWindow(arr) {
    let mn = Infinity, mx = -Infinity;
    const step = Math.max(1, Math.floor(arr.length / 60000));
    for (let i = 0; i < arr.length; i += step) {
      const v = arr[i]; if (Number.isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; }
    }
    if (!Number.isFinite(mn)) return { wc: 0, ww: 1, min: 0, max: 1 };
    if (mx <= mn) mx = mn + 1;
    return { wc: (mn + mx) / 2, ww: mx - mn, min: mn, max: mx };
  }
  function niceWin(arr) {
    // 采样后取 2%–98% 分位，避免极端噪点把窗宽拉得过大
    const vals = [];
    const step = Math.max(1, Math.floor(arr.length / 30000));
    for (let i = 0; i < arr.length; i += step) if (Number.isFinite(arr[i])) vals.push(arr[i]);
    if (!vals.length) return { wc: 0, ww: 1, min: 0, max: 1 };
    vals.sort(function (a, b) { return a - b; });
    const lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.floor(vals.length * 0.98)];
    const mn = vals[0], mx = vals[vals.length - 1];
    const ww = Math.max(hi - lo, (mx - mn) * 0.05, 1e-3);
    return { wc: (lo + hi) / 2, ww: ww, min: mn, max: mx };
  }
  function niceWinVolume(slices, skipZero) {
    // 按整个体数据采样（而不是只看第 1 层）：第 1 层往往位于颅顶边缘，几乎全黑，
    // 用它的分位算窗会导致中间层脑实质严重过曝。
    const vals = [];
    const per = Math.max(2000, Math.floor(60000 / Math.max(1, slices.length)));
    for (let s = 0; s < slices.length; s++) {
      const arr = slices[s];
      const step = Math.max(1, Math.floor(arr.length / per));
      for (let i = 0; i < arr.length; i += step) {
        const v = arr[i];
        if (!Number.isFinite(v)) continue;
        if (skipZero && v === 0) continue;
        vals.push(v);
      }
    }
    if (!vals.length) {
      const a = slices[0] || [];
      let mn = Infinity, mx = -Infinity;
      for (let i = 0; i < a.length; i++) { if (a[i] < mn) mn = a[i]; if (a[i] > mx) mx = a[i]; }
      if (!Number.isFinite(mn)) return { wc: 0, ww: 1, min: 0, max: 1 };
      return { wc: (mn + mx) / 2, ww: Math.max(mx - mn, 1e-3), min: mn, max: mx };
    }
    vals.sort(function (x, y) { return x - y; });
    const lo = vals[Math.floor(vals.length * 0.02)], hi = vals[Math.floor(vals.length * 0.98)];
    const mn = vals[0], mx = vals[vals.length - 1];
    const ww = Math.max(hi - lo, (mx - mn) * 0.05, 1e-3);
    return { wc: (lo + hi) / 2, ww: ww, min: mn, max: mx };
  }
  function fmtVal(v, digits) {
    if (!Number.isFinite(v)) return '—';
    if (Math.abs(v) >= 1000) return H.fmtNum(v, 0);
    return H.fmtNum(v, digits == null ? 2 : digits);
  }

  /* ====================== DICOM Part 10 ====================== */
  const DCM_TAGS = {
    '0002,0000': ['FileMetaInformationGroupLength', 'UL'], '0002,0001': ['FileMetaInformationVersion', 'OB'],
    '0002,0002': ['MediaStorageSOPClassUID', 'UI'], '0002,0003': ['MediaStorageSOPInstanceUID', 'UI'],
    '0002,0010': ['TransferSyntaxUID', 'UI'], '0002,0012': ['ImplementationClassUID', 'UI'],
    '0002,0013': ['ImplementationVersionName', 'SH'],
    '0008,0005': ['SpecificCharacterSet', 'CS'], '0008,0008': ['ImageType', 'CS'], '0008,0016': ['SOPClassUID', 'UI'],
    '0008,0018': ['SOPInstanceUID', 'UI'], '0008,0020': ['StudyDate', 'DA'], '0008,0021': ['SeriesDate', 'DA'],
    '0008,0022': ['AcquisitionDate', 'DA'], '0008,0023': ['ContentDate', 'DA'], '0008,0030': ['StudyTime', 'TM'],
    '0008,0060': ['Modality', 'CS'], '0008,0070': ['Manufacturer', 'LO'], '0008,0080': ['InstitutionName', 'LO'],
    '0008,1030': ['StudyDescription', 'LO'], '0008,103E': ['SeriesDescription', 'LO'], '0008,1090': ['ManufacturerModelName', 'LO'],
    '0010,0010': ['PatientName', 'PN'], '0010,0020': ['PatientID', 'LO'], '0010,0030': ['PatientBirthDate', 'DA'],
    '0010,0040': ['PatientSex', 'CS'], '0010,1010': ['PatientAge', 'AS'], '0018,0050': ['SliceThickness', 'DS'],
    '0018,0088': ['SpacingBetweenSlices', 'DS'], '0018,5100': ['PatientPosition', 'CS'],
    '0020,000D': ['StudyInstanceUID', 'UI'], '0020,000E': ['SeriesInstanceUID', 'UI'], '0020,0010': ['StudyID', 'SH'],
    '0020,0011': ['SeriesNumber', 'IS'], '0020,0013': ['InstanceNumber', 'IS'], '0020,0032': ['ImagePositionPatient', 'DS'],
    '0020,0037': ['ImageOrientationPatient', 'DS'], '0020,1041': ['SliceLocation', 'DS'],
    '0028,0002': ['SamplesPerPixel', 'US'], '0028,0004': ['PhotometricInterpretation', 'CS'], '0028,0006': ['PlanarConfiguration', 'US'],
    '0028,0008': ['NumberOfFrames', 'IS'], '0028,0010': ['Rows', 'US'], '0028,0011': ['Columns', 'US'],
    '0028,0030': ['PixelSpacing', 'DS'], '0028,0100': ['BitsAllocated', 'US'], '0028,0101': ['BitsStored', 'US'],
    '0028,0102': ['HighBit', 'US'], '0028,0103': ['PixelRepresentation', 'US'], '0028,1050': ['WindowCenter', 'DS'],
    '0028,1051': ['WindowWidth', 'DS'], '0028,1052': ['RescaleIntercept', 'DS'], '0028,1053': ['RescaleSlope', 'DS'],
    '0028,1054': ['RescaleType', 'LO'], '0028,2110': ['LossyImageCompression', 'CS'], '7FE0,0010': ['PixelData', 'OW']
  };
  const DCM_LONG_VR = { OB: 1, OD: 1, OF: 1, OL: 1, OV: 1, OW: 1, SQ: 1, SV: 1, UC: 1, UN: 1, UR: 1, UT: 1, UV: 1 };
  const DCM_NUM_VR = { US: 1, SS: 1, UL: 1, SL: 1, FL: 1, FD: 1 };
  const DCM_STR_VR = { AE: 1, AS: 1, CS: 1, DA: 1, DS: 1, DT: 1, IS: 1, LO: 1, LT: 1, PN: 1, SH: 1, ST: 1, TM: 1, UI: 1, UC: 1, UR: 1, UT: 1 };
  function tagKey(g, e) { return g.toString(16).toUpperCase().padStart(4, '0') + ',' + e.toString(16).toUpperCase().padStart(4, '0'); }

  function parseDicom(bytes) {
    if (bytes.length < 132) return { error: '文件过短，不是完整的 DICOM Part 10 文件' };
    const magic = String.fromCharCode(bytes[128], bytes[129], bytes[130], bytes[131]);
    if (magic !== 'DICM') return { error: '缺少 128 字节前导码后的 DICM 标记，可能不是 DICOM Part 10 文件或为原始数据集封装' };
    const len = bytes.length;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tags = [];
    let transferUid = '';
    let transferName = '';
    let off = 132;
    let explicit = true, little = true, deflated = false, compressed = false;

    function decodeString(dataOff, dataLen) {
      const raw = bytes.subarray(dataOff, Math.min(len, dataOff + dataLen));
      let text;
      try { text = new TextDecoder('utf-8').decode(raw); } catch (e) { text = ''; for (let i = 0; i < raw.length; i++) text += String.fromCharCode(raw[i]); }
      return text.replace(/\0+$/g, '').replace(/^\s+|\s+$/g, '');
    }
    function readHeader(o, explicit, little) {
      if (o + 8 > len) return null;
      const g = dv.getUint16(o, little), e = dv.getUint16(o + 2, little);
      const key = tagKey(g, e);
      const info = DCM_TAGS[key];
      let vr = info ? info[1] : '', hdrLen = 8, l;
      if (explicit) {
        const c0 = bytes[o + 4], c1 = bytes[o + 5];
        const vrStr = String.fromCharCode(c0, c1);
        if (/^[A-Z]{2}$/.test(vrStr) && (DCM_LONG_VR[vrStr] || DCM_STR_VR[vrStr] || DCM_NUM_VR[vrStr] || vrStr === 'AT' || vrStr === 'UI')) {
          vr = vrStr;
          if (DCM_LONG_VR[vrStr]) {
            if (o + 12 > len) return null;
            l = dv.getUint32(o + 8, little); hdrLen = 12;
          } else { l = dv.getUint16(o + 6, little); hdrLen = 8; }
        } else {
          // 容错：显式 VR 字段异常时按隐式 VR 读取
          vr = info ? info[1] : '';
          l = dv.getUint32(o + 4, little); hdrLen = 8;
        }
      } else {
        l = dv.getUint32(o + 4, little); hdrLen = 8;
      }
      return { g: g, e: e, key: key, vr: vr, len: l, hdrLen: hdrLen, dataOff: o + hdrLen };
    }
    function skipSeq(o, explicit, little, stopElem) {
      let guard = 0;
      while (o + 8 <= len && guard++ < 500000) {
        const g = dv.getUint16(o, little), e = dv.getUint16(o + 2, little);
        if (g === 0xFFFE) {
          if (e === stopElem) return o + 8;
          if (e === 0xE000) {
            const itemLen = dv.getUint32(o + 4, little);
            o += 8;
            if (itemLen === 0xFFFFFFFF) o = skipSeq(o, explicit, little, 0xE00D);
            else o += itemLen;
            continue;
          }
          if (e === 0xE00D || e === 0xE0DD) { o += 8; continue; }
        }
        const h = readHeader(o, explicit, little);
        if (!h) return len;
        if (h.len === 0xFFFFFFFF) o = skipSeq(h.dataOff, explicit, little, 0xE0DD);
        else o = h.dataOff + h.len;
      }
      return len;
    }
    function decodeVal(h) {
      const rawLen = Math.min(h.len, Math.max(0, len - h.dataOff));
      if (h.vr === 'SQ') return '[序列 / ' + h.len + ' 字节]';
      if (DCM_NUM_VR[h.vr]) {
        const vals = [];
        const size = { US: 2, SS: 2, UL: 4, SL: 4, FL: 4, FD: 8 }[h.vr];
        const cnt = Math.min(Math.floor(rawLen / size), 16);
        for (let i = 0; i < cnt; i++) {
          const p = h.dataOff + i * size;
          if (h.vr === 'US') vals.push(dv.getUint16(p, little));
          else if (h.vr === 'SS') vals.push(dv.getInt16(p, little));
          else if (h.vr === 'UL') vals.push(dv.getUint32(p, little));
          else if (h.vr === 'SL') vals.push(dv.getInt32(p, little));
          else if (h.vr === 'FL') vals.push(Math.round(dv.getFloat32(p, little) * 1e6) / 1e6);
          else vals.push(Math.round(dv.getFloat64(p, little) * 1e6) / 1e6);
        }
        return cnt <= 1 ? (vals[0] != null ? vals[0] : '') : vals.map(function (v) { return String(v); }).join('\\');
      }
      if (h.vr === 'AT') return tagKey(dv.getUint16(h.dataOff, little), dv.getUint16(h.dataOff + 2, little));
      if (h.vr === 'OB' || h.vr === 'OW' || h.vr === 'UN' || h.vr === 'OD' || h.vr === 'OF' || h.vr === 'OL') {
        if (h.g === 0x7FE0) return '[' + h.len + ' 字节像素数据]';
        if (h.len <= 32) {
          const arr = [];
          for (let i = 0; i < h.len; i++) arr.push(bytes[h.dataOff + i].toString(16).padStart(2, '0'));
          return arr.join(' ');
        }
        return '[' + h.len + ' 字节二进制]';
      }
      return decodeString(h.dataOff, h.len);
    }
    function parseDataset(startOff, explicit, little, limit) {
      const end = Math.min(len, limit || len);
      let o = startOff;
      let h1 = null;
      const outTags = [];
      let pixel = null;
      let guard = 0;
      while (o + 8 <= end && guard++ < 60000) {
        const h = readHeader(o, explicit, little);
        if (!h) break;
        if (h.g === 0x7FE0 && h.e === 0x0010) {
          pixel = { dataOff: h.dataOff, len: h.len, vr: h.vr, encapsulated: h.len === 0xFFFFFFFF };
          break;
        }
        if (h.len === 0xFFFFFFFF) {
          // 未定义长度：优先按 SQ / 封装序列跳过
          if (h.g === 0xFFFE) { o += 8; continue; }
          o = skipSeq(h.dataOff, explicit, little, 0xE0DD);
          continue;
        }
        if (h.dataOff + h.len > end) {
          outTags.push({ key: h.key, name: (DCM_TAGS[h.key] || ['未知标签'])[0], vr: h.vr || '—', value: '[数据被截断]' });
          break;
        }
        if (h.vr === 'SQ') {
          outTags.push({ key: h.key, name: (DCM_TAGS[h.key] || ['序列'])[0], vr: 'SQ', value: '[序列 / ' + h.len + ' 字节]' });
        } else {
          if (!h1) h1 = { off: o, h: h };
          outTags.push({ key: h.key, name: (DCM_TAGS[h.key] || ['未知标签'])[0], vr: h.vr || '—', value: decodeVal(h) });
        }
        o = h.dataOff + h.len;
      }
      return { tags: outTags, pixel: pixel, nextOff: o };
    }

    // 1) 文件元信息组（始终显式 VR 小端）
    while (off + 8 <= len) {
      if (dv.getUint16(off, true) !== 0x0002) break;
      const h = readHeader(off, true, true);
      if (!h || h.len === 0xFFFFFFFF || h.dataOff + h.len > len) break;
      const isTS = h.g === 0x0002 && h.e === 0x0010;
      const val = decodeVal(h);
      tags.push({ key: h.key, name: (DCM_TAGS[h.key] || ['元信息'])[0], vr: h.vr || '—', value: val });
      if (isTS) transferUid = String(val).replace(/\0/g, '').replace(/\s+/g, '');
      off = h.dataOff + h.len;
    }
    if (!transferUid || transferUid === '1.2.840.10008.1.2.1') { transferName = 'Explicit VR Little Endian'; }
    else if (transferUid === '1.2.840.10008.1.2') { explicit = false; little = true; transferName = 'Implicit VR Little Endian'; }
    else if (transferUid === '1.2.840.10008.1.2.2') { explicit = true; little = false; transferName = 'Explicit VR Big Endian'; }
    else if (transferUid === '1.2.840.10008.1.2.1.99') { deflated = true; transferName = 'Deflated Explicit VR Little Endian'; }
    else if (/^1\.2\.840\.10008\.1\.2\.(4\.|5$)/.test(transferUid)) { compressed = true; transferName = '压缩传输语法 (' + transferUid + ')'; }
    else { transferName = '传输语法 ' + transferUid; }

    let ds = { tags: [], pixel: null };
    if (deflated) {
      try {
        if (!window.pako) return { error: '缺少解压组件，无法展开 Deflated DICOM 数据集', tags: tags, transferName: transferName, transferUid: transferUid };
        const inflated = window.pako.inflate(bytes.subarray(off));
        ds = parseDicomDatasetStandalone(inflated, true, true);
        ds.tags = tags.concat(ds.tags);
      } catch (e) {
        return { error: 'Deflated DICOM 数据集解压失败：' + (e && e.message || e), tags: tags, transferName: transferName, transferUid: transferUid };
      }
    } else {
      ds = parseDataset(off, explicit, little, len);
      ds.tags = tags.concat(ds.tags);
    }
    const allTags = ds.tags;
    const pixel = ds.pixel;
    if (!pixel) {
      return { tags: allTags, transferUid: transferUid, transferName: transferName, compressed: compressed, error: compressed ? '图像使用压缩传输语法，当前仅支持未压缩像素数据' : '未找到 PixelData (7FE0,0010) 像素数据' };
    }
    if (compressed || pixel.encapsulated) {
      return { tags: allTags, transferUid: transferUid, transferName: transferName, compressed: true, error: '图像使用压缩传输语法或封装像素数据（' + transferName + '），当前仅支持未压缩的 8/16/32 位灰度与 8 位 RGB 像素' };
    }
    return { tags: allTags, transferUid: transferUid, transferName: transferName, pixel: pixel, little: little, compressed: false };

    function parseDicomDatasetStandalone(buf, exp, lit) {
      const bdv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      const saveBytes = bytes;
      // 用独立小解析器读取 Deflated 数据集：复用外部闭包中的 bytes/dv 成本高，改为最小实现
      const out = [];
      let o = 0, pixel = null, guard = 0;
      while (o + 8 <= buf.length && guard++ < 60000) {
        const g = bdv.getUint16(o, lit), e = bdv.getUint16(o + 2, lit);
        const key = tagKey(g, e);
        let vr = '', l = 0, hdrLen = 8;
        if (exp) {
          const c0 = buf[o + 4], c1 = buf[o + 5];
          const vrStr = String.fromCharCode(c0, c1);
          if (/^[A-Z]{2}$/.test(vrStr) && (DCM_LONG_VR[vrStr] || DCM_STR_VR[vrStr] || DCM_NUM_VR[vrStr] || vrStr === 'AT' || vrStr === 'UI')) {
            vr = vrStr;
            if (DCM_LONG_VR[vrStr]) { l = bdv.getUint32(o + 8, lit); hdrLen = 12; } else { l = bdv.getUint16(o + 6, lit); hdrLen = 8; }
          } else { vr = (DCM_TAGS[key] || ['', ''])[1] || ''; l = bdv.getUint32(o + 4, lit); hdrLen = 8; }
        } else { l = bdv.getUint32(o + 4, lit); }
        if (g === 0x7FE0 && e === 0x0010) { pixel = { dataOff: o + hdrLen, len: l, encapsulated: l === 0xFFFFFFFF }; break; }
        if (l === 0xFFFFFFFF) break;
        if (o + hdrLen + l > buf.length) break;
        const raw = buf.subarray(o + hdrLen, o + hdrLen + l);
        let text;
        try { text = new TextDecoder('utf-8').decode(raw); } catch (er) { text = ''; for (let i = 0; i < raw.length; i++) text += String.fromCharCode(raw[i]); }
        text = text.replace(/\0+$/g, '').replace(/^\s+|\s+$/g, '');
        out.push({ key: key, name: (DCM_TAGS[key] || ['未知标签'])[0], vr: vr || '—', value: text });
        o += hdrLen + l;
      }
      return { tags: out, pixel: pixel, little: lit };
    }
  }

  function dcmTag(tags, key) {
    let f = null;
    for (let i = 0; i < tags.length; i++) if (tags[i].key === key) { f = tags[i]; break; }
    if (!f) return '';
    return f.value == null ? '' : String(f.value);
  }
  function dcmNum(tags, key, def) {
    const s = dcmTag(tags, key).split(/[\\,]/)[0].trim();
    if (!s) return def;
    const v = parseFloat(s);
    return Number.isFinite(v) ? v : def;
  }
  function dcmInt(tags, key, def) {
    const v = dcmNum(tags, key, NaN);
    return Number.isFinite(v) ? Math.round(v) : def;
  }

  I.register('dicom', async function (entry, body, token, opts, api) {
    const rb = await I.readBytes(entry, api, token, 360 * 1024 * 1024);
    api.check(token);
    const bytes = rb.bytes;
    const d = parseDicom(bytes);
    if (d.error && !d.tags) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'DICOM 医学影像', message: esc(d.error), tone: 'warn' });
      return;
    }
    const tags = d.tags || [];
    const modality = dcmTag(tags, '0008,0060') || '—';
    const modalityNames = { CT: '计算机断层扫描 CT', MR: '磁共振 MR', US: '超声 US', CR: '计算机放射 CR', DX: '数字化 X 线 DX', XA: '血管造影 XA', PT: 'PET', NM: '核医学 NM', MG: '乳腺摄影 MG', RTIMAGE: '放疗影像', OT: '其他 OT' };
    const rows = dcmInt(tags, '0028,0010', 0), cols = dcmInt(tags, '0028,0011', 0);
    const bitsAlloc = dcmInt(tags, '0028,0100', 16), bitsStored = dcmInt(tags, '0028,0101', bitsAlloc);
    const pixelRep = dcmInt(tags, '0028,0103', 0), samples = dcmInt(tags, '0028,0002', 1);
    let framesDeclared = dcmInt(tags, '0028,0008', 1);
    const photo = dcmTag(tags, '0028,0004') || '';
    const slope = dcmNum(tags, '0028,1053', 1), intercept = dcmNum(tags, '0028,1052', 0);
    const wcTag = dcmNum(tags, '0028,1050', NaN), wwTag = dcmNum(tags, '0028,1051', NaN);
    opts.setExtra(' · DICOM ' + modality + (rows && cols ? ' · ' + cols + '×' + rows : ''));
    const patientRaw = dcmTag(tags, '0010,0010');
    const patient = patientRaw.replace(/\^+/g, ' ').replace(/\s+/g, ' ').trim() || '匿名患者';
    const patientId = dcmTag(tags, '0010,0020') || '—';
    const sexMap = { M: '男', F: '女', O: '其他' };
    const modChips = [{ text: 'DICOM ' + modality, tone: 'accent' }, modalityNames[modality] || '医学影像', (d.transferName || 'Part 10 封装'), rb.bytes.length < bytes.length ? '文件被截断' : ''];
    const metaRows = [
      ['患者', patient + (dcmTag(tags, '0010,0040') ? ' · ' + (sexMap[dcmTag(tags, '0010,0040')] || dcmTag(tags, '0010,0040')) : '') + (dcmTag(tags, '0010,1010') ? ' · ' + dcmTag(tags, '0010,1010') : '')],
      ['患者 ID', patientId],
      ['检查日期', dcmTag(tags, '0008,0020') || '—'],
      ['检查描述', dcmTag(tags, '0008,1030') || '—'],
      ['序列描述', dcmTag(tags, '0008,103E') || '—'],
      ['设备厂商', [dcmTag(tags, '0008,0070'), dcmTag(tags, '0008,1090')].filter(Boolean).join(' · ') || '—'],
      ['图像尺寸', rows && cols ? cols + ' × ' + rows + ' 像素' : '—'],
      ['像素间距', dcmTag(tags, '0028,0030') ? dcmTag(tags, '0028,0030').replace(/\\/g, ' × ') + ' mm' : '—'],
      ['层厚', dcmTag(tags, '0018,0050') ? dcmTag(tags, '0018,0050') + ' mm' : '—'],
      ['位深 / 像素', bitsAlloc + ' bit · 存储 ' + bitsStored + ' bit' + (pixelRep ? ' · 有符号' : ' · 无符号') + ' · ' + samples + ' 通道'],
      ['窗宽 / 窗位', (dcmTag(tags, '0028,1051') || '—') + ' / ' + (dcmTag(tags, '0028,1050') || '—')],
      ['传输语法', d.transferName + (d.transferUid ? ' · ' + d.transferUid : '')],
      ['帧数', String(framesDeclared)]
    ];
    const tagTableHtml = I.table(['标签', '名称', 'VR', '值'], tags.map(function (t) {
      return [{ text: '(' + t.key + ')', cls: 'mono' }, t.name, { text: t.vr, cls: 'mono' }, { text: H.truncate(t.value, 160), cls: 'mono' }];
    }), { cls: 'full' });
    const tagsHtml = '<details class="ind-details"><summary>全部 DICOM 标签（' + tags.length + ' 项）</summary><div class="ind-panel-b flush">' + tagTableHtml + '</div></details>';

    // 边界：压缩 / 无像素
    if (d.error || !d.pixel) {
      body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
        I.hero({ mark: (window.Kinds.META.dicom || {}).mark, grad: 'linear-gradient(140deg,#0f766e,#5eead4)', eyebrow: '医疗行业 · 医学影像', title: entry.name, sub: 'DICOM Part 10 医学影像文件：已解析文件头与标签元数据。', chips: modChips }) +
        I.notice(esc(d.error || '未找到可显示的像素数据') + '。已保留完整元数据浏览，不伪造影像预览。', 'warn') +
        I.panel('检查与影像信息', I.metaGrid(metaRows)) +
        '<section class="ind-panel"><div class="ind-panel-b">' + tagsHtml + '</div></section>' +
        '</div></div>';
      return;
    }

    // 提取像素
    const rgb = samples === 3 && bitsAlloc === 8 && photo === 'RGB';
    const bytesPer = bitsAlloc / 8;
    const sampleCount = bitsAlloc === 8 ? 1 : (bitsAlloc === 32 ? 4 : 2);
    const frameBytes = rows * cols * samples * bytesPer;
    const pxOff = d.pixel.dataOff, pxLen = Math.min(d.pixel.len, bytes.length - pxOff);
    const framesAvail = Math.floor(pxLen / frameBytes);
    const maxVoxels = 24 * 1000 * 1000;
    const maxFrames = framesAvail < 1 ? 0 : Math.max(1, Math.min(framesAvail, Math.max(1, Math.floor(maxVoxels / (rows * cols))), 400));
    framesDeclared = Math.max(1, Math.min(framesDeclared || framesAvail, framesAvail));
    const frames = Math.min(framesDeclared, maxFrames);
    if (!rows || !cols || frames < 1 || !frameBytes || bitsAlloc % 8 !== 0) {
      body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
        I.hero({ mark: (window.Kinds.META.dicom || {}).mark, grad: 'linear-gradient(140deg,#0f766e,#5eead4)', eyebrow: '医疗行业 · 医学影像', title: entry.name, sub: 'DICOM Part 10 医学影像文件', chips: modChips }) +
        I.notice('像素数据长度不足或尺寸与文件头不一致，无法生成预览（需 ' + frameBytes + ' 字节，实际 ' + Math.max(0, bytes.length - pxOff) + ' 字节）。', 'warn') +
        I.panel('检查与影像信息', I.metaGrid(metaRows)) +
        '<section class="ind-panel"><div class="ind-panel-b">' + tagsHtml + '</div></section></div></div>';
      return;
    }
    let slices = null, rgbaSlices = null;
    const pv = new DataView(bytes.buffer, bytes.byteOffset + pxOff, pxLen);
    const bitsStoredSafe = Math.min(Math.max(bitsStored, 1), bitsAlloc);
    const powStore = Math.pow(2, bitsStoredSafe), signBit = Math.pow(2, bitsStoredSafe - 1), mask = powStore - 1;
    if (rgb) {
      rgbaSlices = [];
      for (let f = 0; f < frames; f++) {
        const base = f * frameBytes, rgba = new Uint8ClampedArray(rows * cols * 4);
        for (let i = 0, p = 0; i < rows * cols; i++, p += 4) {
          rgba[p] = pv.getUint8(base + i * 3); rgba[p + 1] = pv.getUint8(base + i * 3 + 1); rgba[p + 2] = pv.getUint8(base + i * 3 + 2); rgba[p + 3] = 255;
        }
        rgbaSlices.push(rgba);
      }
    } else {
      slices = [];
      const count = rows * cols;
      for (let f = 0; f < frames; f++) {
        const arr = new Float32Array(count), base = f * frameBytes;
        for (let i = 0; i < count; i++) {
          let raw;
          if (bitsAlloc === 8) raw = pv.getUint8(base + i);
          else if (bitsAlloc === 16) raw = d.little ? pv.getUint16(base + i * 2, true) : pv.getUint16(base + i * 2, false);
          else raw = d.little ? pv.getUint32(base + i * 4, true) : pv.getUint32(base + i * 4, false);
          let val = raw & mask;
          if (pixelRep === 1 && val >= signBit) val -= powStore;
          arr[i] = val * slope + intercept;
        }
        slices.push(arr);
      }
    }
    let wc = wcTag, ww = wwTag;
    if (!Number.isFinite(wc) || !Number.isFinite(ww) || ww <= 0) {
      const w = niceWin(slices ? slices[0] : rgbaSlices[0].map(function (v, i) { return (i % 4 === 0) ? v : 0; }));
      wc = w.wc; ww = w.ww;
    }
    const presets = [];
    if (modality === 'CT') {
      presets.push({ label: '软组织窗', wc: 40, ww: 400 }, { label: '肺窗', wc: -600, ww: 1500 }, { label: '骨窗', wc: 300, ww: 2000 });
    } else if (modality === 'MR') {
      presets.push({ label: '脑实质', wc: 40, ww: 80 });
    }
    const sideHtml = I.panel('影像信息', I.metaGrid(metaRows.slice(0, 10))) +
      I.panel('操作说明', '<div class="ind-note" style="background:var(--surface-soft);border-color:var(--line)"><svg class="ic"><use href="#i-info"/></svg><span>拖动旋转/平移：在影像上拖拽平移，滚轮缩放，双击复位。窗宽/窗位与切片滑杆可实时调整显示。</span></div>');
    const viewerCfg = {
      width: cols, height: rows, slices: slices || [], rgbaSlices: rgbaSlices,
      initialWC: slices ? wc : 0, initialWW: slices ? ww : 1,
      presets: presets, stageLabel: 'DICOM · ' + modality + ' · ' + cols + '×' + rows + (frames > 1 ? ' · ' + frames + ' 帧' : ''),
      unit: slices ? 'HU' : ''
    };
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({ mark: (window.Kinds.META.dicom || {}).mark, grad: 'linear-gradient(140deg,#0f766e,#5eead4)', eyebrow: '医疗行业 · 医学影像', title: entry.name, sub: 'DICOM Part 10 影像：离线解析元数据、窗宽窗位与逐帧像素预览，仅在本地渲染。', chips: modChips }) +
      I.stats([
        { label: '模态 Modality', value: modality, hint: modalityNames[modality] || 'DICOM 影像' },
        { label: '图像尺寸', value: cols + '×' + rows, hint: frames > 1 ? frames + ' 帧' : '单帧' },
        { label: '位深 / 像素', value: bitsAlloc + ' bit', hint: bitsStored + ' bit 存储 · ' + (pixelRep ? '有符号' : '无符号') + (samples === 3 ? ' · RGB' : '') },
        { label: '传输语法', value: d.transferName.indexOf('Explicit') >= 0 ? 'Explicit LE' : (d.transferName.indexOf('Implicit') >= 0 ? 'Implicit LE' : H.truncate(d.transferName, 14)), hint: d.transferUid || '未压缩像素' }
      ]) +
      I.scalarViewerHtml(viewerCfg) +
      (frames < framesDeclared ? I.notice('帧数较多，仅加载前 ' + frames + ' 帧用于预览（原文件声明 ' + framesDeclared + ' 帧）。', 'warn') : '') +
      '<section class="ind-panel">' + tagsHtml + '</section>' +
      '</div></div>';
    // 将侧栏 HTML 注入到查看器右侧
    const side = body.querySelector('.ind-side');
    if (side) side.innerHTML = sideHtml;
    I.mountScalarViewer(body, viewerCfg, api, token);
  });

  /* ====================== NIfTI ====================== */
  I.register('nifti', async function (entry, body, token, opts, api) {
    const rb = await I.readBytes(entry, api, token, 360 * 1024 * 1024);
    api.check(token);
    let raw = rb.bytes;
    let gz = false;
    if (raw.length > 2 && raw[0] === 0x1f && raw[1] === 0x8b) {
      gz = true;
      if (!window.pako) {
        I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'NIfTI 脑影像（gzip 压缩）', message: '缺少 gzip 解压组件，无法展开 .nii.gz 文件。', tone: 'warn' });
        return;
      }
      try { raw = window.pako.inflate(raw); } catch (e) {
        I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'NIfTI 脑影像（gzip 压缩）', message: 'gzip 解压失败：' + esc(e && e.message || e), tone: 'err' });
        return;
      }
    }
    if (raw.length < 348) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'NIfTI 脑影像', message: '文件少于 348 字节，不是有效的 NIfTI-1 头。', tone: 'warn' });
      return;
    }
    const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    let little = true;
    if (dv.getInt32(0, true) === 348) little = true;
    else if (dv.getInt32(0, false) === 348) little = false;
    else {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'NIfTI 脑影像', message: 'NIfTI 头中的 sizeof_hdr 不是 348，无法识别（可能是 NIfTI-2 或非 NIfTI 文件）。', tone: 'warn' });
      return;
    }
    const dim = []; for (let i = 0; i < 8; i++) dim.push(dv.getInt16(40 + i * 2, little));
    const datatype = dv.getInt16(70, little);
    const pixdim = []; for (let i = 0; i < 8; i++) pixdim.push(Math.round(dv.getFloat32(76 + i * 4, little) * 1e4) / 1e4);
    const voxOffset = Math.max(0, Math.round(dv.getFloat32(108, little)));
    const slope = dv.getFloat32(112, little), inter = dv.getFloat32(116, little);
    const unitByte = raw[123] || 0;
    const spatialBits = unitByte & 7;
    const spatialUnit = spatialBits === 1 ? 'm' : spatialBits === 2 ? 'mm' : spatialBits === 3 ? 'μm' : '';
    const spatialScale = spatialBits === 1 ? 1000 : spatialBits === 3 ? 0.001 : 1;
    const descripRaw = raw.subarray(148, 228);
    let descrip = '';
    for (let i = 0; i < descripRaw.length && descripRaw[i]; i++) descrip += String.fromCharCode(descripRaw[i]);
    descrip = descrip.trim();
    const qform = dv.getInt16(252, little), sform = dv.getInt16(254, little);
    const magicRaw = raw.subarray(344, 348);
    const magic = String.fromCharCode(magicRaw[0], magicRaw[1], magicRaw[2], magicRaw[3]).replace(/\0/g, '');
    const DT = {
      2: ['UINT8', 1, 'uint8'], 4: ['INT16', 2, 'int16'], 8: ['INT32', 4, 'int32'], 16: ['FLOAT32', 4, 'float32'],
      64: ['FLOAT64', 8, 'float64'], 256: ['INT8', 1, 'int8'], 512: ['UINT16', 2, 'uint16'], 768: ['UINT32', 4, 'uint32']
    };
    const dt = DT[datatype];
    if (!dt) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'NIfTI 脑影像', message: '暂不支持的 NIfTI 数据类型（datatype=' + datatype + '），当前支持 UINT8 / INT8 / INT16 / UINT16 / INT32 / UINT32 / FLOAT32 / FLOAT64。', tone: 'warn' });
      return;
    }
    const nx = dim[1], ny = dim[2], nz = dim[3] || 1, nt = dim[4] || 1;
    if (!(nx > 0 && ny > 0 && nz > 0)) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'NIfTI 脑影像', message: 'NIfTI 维度信息无效（dim = ' + dim.slice(0, 5).join(' × ') + '）。', tone: 'warn' });
      return;
    }
    const dataStart = voxOffset >= 348 ? voxOffset : (magic.indexOf('+1') >= 0 ? 352 : 348);
    const voxels = nx * ny * nz;
    const maxVoxels = 24 * 1000 * 1000;
    const nzLoad = Math.min(nz, Math.max(1, Math.floor(maxVoxels / (nx * ny))), 400);
    const need = dataStart + Math.min(nz, nzLoad) * nx * ny * dt[1];
    if (need > raw.length) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'NIfTI 脑影像', message: 'NIfTI 数据区不足：需要 ' + need + ' 字节，实际解压后 ' + raw.length + ' 字节。', tone: 'warn' });
      return;
    }
    const s = (slope && Number.isFinite(slope)) ? slope : 1, b = Number.isFinite(inter) ? inter : 0;
    const slices = [];
    const dvData = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    for (let z = 0; z < nzLoad; z++) {
      const arr = new Float32Array(nx * ny);
      let off = dataStart + z * nx * ny * dt[1];
      for (let i = 0; i < nx * ny; i++, off += dt[1]) {
        let v;
        if (datatype === 2) v = dvData.getUint8(off);
        else if (datatype === 256) v = dvData.getInt8(off);
        else if (datatype === 4) v = dvData.getInt16(off, little);
        else if (datatype === 512) v = dvData.getUint16(off, little);
        else if (datatype === 8) v = dvData.getInt32(off, little);
        else if (datatype === 768) v = dvData.getUint32(off, little);
        else if (datatype === 16) v = Math.round(dvData.getFloat32(off, little) * 1e5) / 1e5;
        else v = Math.round(dvData.getFloat64(off, little) * 1e5) / 1e5;
        arr[i] = v * s + b;
      }
      slices.push(arr);
    }
    const win = niceWinVolume(slices, true);
    const dz = Math.abs(pixdim[3] || 1) * spatialScale;
    opts.setExtra(' · NIfTI · ' + nx + '×' + ny + '×' + nz);
    const qName = { 0: '未知 (0)', 1: '扫描仪解剖 (1)', 2: '对齐解剖 (2)', 3: 'Talairach (3)', 4: 'MNI (4)' };
    const pixelSize = [pixdim[1], pixdim[2], pixdim[3]].map(function (v) { return H.fmtNum(Math.abs(v || 0) * spatialScale, 2); }).join(' × ') + (spatialUnit ? ' ' + spatialUnit : '');
    const metaRows = [
      ['维度', nx + ' × ' + ny + ' × ' + nz + (nt > 1 ? ' × ' + nt + '（时间点）' : '')],
      ['体素总数', H.fmtInt(voxels * (nt > 1 ? nt : 1))],
      ['数据类型', dt[0] + ' (' + datatype + ', ' + dt[1] + ' 字节)'],
      ['体素尺寸', pixelSize],
      ['体素间距', [1, 2, 3].map(function (i) { return H.fmtNum(Math.abs(pixdim[i] || 0) * spatialScale, 2); }).join(' × ') + (spatialUnit ? ' ' + spatialUnit : '')],
      ['缩放', 'scl_slope=' + H.fmtNum(s, 4) + ' · scl_inter=' + H.fmtNum(b, 4)],
      ['显示范围', H.fmtNum(win.min, 2) + ' ~ ' + H.fmtNum(win.max, 2)],
      ['数据偏移', dataStart + ' 字节'],
      ['qform / sform', (qName[qform] || ('code ' + qform)) + ' / ' + (qName[sform] || ('code ' + sform))],
      ['描述', descrip || '—'],
      ['压缩', gz ? 'gzip (.nii.gz) 已解压' : '未压缩 .nii'],
      ['魔数', magic || '—']
    ];
    const sideHtml = I.panel('体数据信息', I.metaGrid(metaRows)) +
      I.panel('当前切片', '<div class="ind-kv"><dt>Z 轴位置</dt><dd class="ind-zpos"><b>—</b></dd><dt>显示窗</dt><dd>窗宽/窗位可调，支持自动窗与复位</dd></div>' +
        '<div class="ind-note" style="margin-top:10px;background:var(--surface-soft);border-color:var(--line)"><svg class="ic"><use href="#i-info"/></svg><span>仅展示三维体数据的轴位（XY）切片；不做配准、分割、病灶检测或三维重建。</span></div>');
    const cfg = {
      width: nx, height: ny, slices: slices, initialWC: win.wc, initialWW: win.ww,
      stageLabel: 'NIfTI · 轴位切片' + (nt > 1 ? ' · 第 1 时相' : ''),
      wwLabel: '窗宽', wcLabel: '窗位',
      onSliceChange: function (idx) {
        const el = body.querySelector('.ind-zpos b');
        if (el) el.textContent = (idx + 1) + ' / ' + nzLoad + '（Z ≈ ' + H.fmtNum(idx * dz, 1) + (spatialUnit ? ' ' + spatialUnit : '') + '）';
      }
    };
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({ mark: (window.Kinds.META.nifti || {}).mark, grad: 'linear-gradient(140deg,#1d4ed8,#93c5fd)', eyebrow: '医疗与科研 · 神经影像', title: entry.name, sub: '离线解析 NIfTI-1 体数据（含 .nii.gz 解压），按轴位切片浏览并支持窗宽窗位调节。', chips: [{ text: 'NIfTI-1', tone: 'accent' }, nx + '×' + ny + '×' + nz, dt[0], gz ? 'gzip' : '未压缩'] }) +
      I.stats([
        { label: '体素尺寸', value: nx + '×' + ny, hint: nz + ' 层 · ' + pixelSize },
        { label: '数据类型', value: dt[0], hint: dt[1] + ' 字节 / 体素' },
        { label: '数据范围', value: fmtVal(win.min, 1) + ' ~ ' + fmtVal(win.max, 1), hint: '原始物理值' },
        { label: '体素总数', value: H.fmtInt(voxels), hint: nt > 1 ? nt + ' 个时间点（仅展示第 1 个）' : '三维体数据' }
      ]) +
      I.scalarViewerHtml(cfg) +
      (nzLoad < nz ? I.notice('体数据较大，仅加载前 ' + nzLoad + ' 层（共 ' + nz + ' 层）用于预览。', 'warn') : '') +
      I.notice('支持 NIfTI-1 单文件（.nii / .nii.gz）的基础体素查看；暂不支持 NIfTI-2、双文件 .hdr/.img 对、复杂仿射重采样与压缩数据类型（RGB/复数）。', 'warn') +
      '</div></div>';
    const side = body.querySelector('.ind-side');
    if (side) side.innerHTML = sideHtml;
    I.mountScalarViewer(body, cfg, api, token);
  });

  /* ====================== FITS ====================== */
  function parseFitsHeader(bytes) {
    const cards = [];
    const total = bytes.length;
    let off = 0, ended = false, headerEnd = 0;
    function parseCard(str) {
      const key = str.slice(0, 8).trim();
      if (!key) return null;
      if (key === 'END') return { key: 'END', value: '', comment: '', end: true };
      if (key === 'COMMENT' || key === 'HISTORY') return { key: key, value: str.slice(8).trim(), comment: '', commentOnly: true };
      if (str[8] !== '=') return { key: key, value: str.slice(8).trim(), comment: '', commentOnly: true };
      let rest = str.slice(10).replace(/^\s+/, '');
      let value = '', comment = '';
      if (rest[0] === "'") {
        let i = 1, buf = '';
        while (i < rest.length) {
          if (rest[i] === "'") {
            if (rest[i + 1] === "'") { buf += "'"; i += 2; continue; }
            i++; break;
          }
          buf += rest[i++];
        }
        value = buf.replace(/\s+$/, '');
        const slash = rest.indexOf('/', i);
        if (slash >= 0) comment = rest.slice(slash + 1).trim();
      } else {
        const slash = rest.indexOf('/');
        if (slash >= 0) { value = rest.slice(0, slash).trim(); comment = rest.slice(slash + 1).trim(); }
        else value = rest.trim();
      }
      return { key: key, value: value, comment: comment };
    }
    while (off + 80 <= total) {
      const blockEnd = Math.min(total, off + 2880);
      for (let p = off; p + 80 <= blockEnd; p += 80) {
        let str = '';
        for (let i = 0; i < 80; i++) str += String.fromCharCode(bytes[p + i]);
        if (str.trim().slice(0, 8).trim() === 'END') { ended = true; headerEnd = off + 2880; break; }
        const c = parseCard(str);
        if (c) cards.push(c);
      }
      if (ended) break;
      off += 2880;
      headerEnd = off;
    }
    return { cards: cards, dataStart: headerEnd, ended: ended };
  }
  function fitsGet(cards, key) {
    for (let i = 0; i < cards.length; i++) if (cards[i].key === key) return cards[i].value;
    return '';
  }

  I.register('fits', async function (entry, body, token, opts, api) {
    const rb = await I.readBytes(entry, api, token, 360 * 1024 * 1024);
    api.check(token);
    const bytes = rb.bytes;
    if (bytes.length < 2880) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'FITS 科学数据', message: '文件短于一个 2880 字节的 FITS 头块。', tone: 'warn' });
      return;
    }
    const first = String.fromCharCode.apply(null, Array.from(bytes.subarray(0, 8)));
    if (!/^SIMPLE/.test(first)) {
      I.boundary(entry, body, token, opts, api, { title: entry.name, sub: 'FITS 科学数据', message: '文件头不以 SIMPLE 卡开头，不是 FITS 主 HDU 文件。', tone: 'warn' });
      return;
    }
    const hd = parseFitsHeader(bytes);
    const cards = hd.cards;
    const BITPIX = parseInt(fitsGet(cards, 'BITPIX'), 10);
    const NAXIS = parseInt(fitsGet(cards, 'NAXIS'), 10);
    const nx = parseInt(fitsGet(cards, 'NAXIS1'), 10) || 0;
    const ny = parseInt(fitsGet(cards, 'NAXIS2'), 10) || 0;
    const nz = NAXIS >= 3 ? (parseInt(fitsGet(cards, 'NAXIS3'), 10) || 1) : 1;
    const BSCALE = parseFloat(fitsGet(cards, 'BSCALE')) || 1;
    const BZERO = parseFloat(fitsGet(cards, 'BZERO')) || 0;
    const BUNIT = fitsGet(cards, 'BUNIT') || '';
    const object = fitsGet(cards, 'OBJECT') || fitsGet(cards, 'OBJNAME') || 'FITS 科学数据';
    const telescope = fitsGet(cards, 'TELESCOP') || '';
    const instrument = fitsGet(cards, 'INSTRUME') || '';
    const exptime = fitsGet(cards, 'EXPTIME') || '';
    const dateObs = fitsGet(cards, 'DATE-OBS') || '';
    const origin = fitsGet(cards, 'ORIGIN') || '';
    const chips = [{ text: 'FITS 主 HDU', tone: 'accent' }, object, telescope, exptime ? '曝光 ' + exptime + ' s' : '', BUNIT ? '单位 ' + BUNIT : '', 'ASCII 头卡'];
    const headerRows = [
      ['目标 OBJECT', object], ['望远镜 TELESCOP', telescope || '—'], ['仪器 INSTRUME', instrument || '—'],
      ['观测时间', dateObs || '—'], ['曝光时间', exptime ? exptime + ' 秒' : '—'], ['来源 ORIGIN', origin || '—'],
      ['BITPIX', String(BITPIX)], ['NAXIS', String(NAXIS)],
      ['图像维度', NAXIS >= 2 ? (nx + ' × ' + ny + (nz > 1 ? ' × ' + nz : '')) : '—'],
      ['BSCALE / BZERO', H.fmtNum(BSCALE, 6) + ' / ' + H.fmtNum(BZERO, 6)],
      ['BUNIT', BUNIT || '—'],
      ['头卡数量', cards.length + ' 张'],
      ['说明', (hd.cards.filter(function (c) { return c.key === 'COMMENT' || c.key === 'HISTORY'; }).map(function (c) { return c.value; }).join(' ').slice(0, 120)) || '—']
    ];
    const headerTableHtml = I.table(['键', '值', '注释'], cards.map(function (c) {
      return [{ text: c.key, cls: 'mono strong' }, { text: c.value, cls: 'mono' }, { text: c.comment || '', cls: 'ind-muted' }];
    }), { cls: 'full' });
    const headerDetails = '<details class="ind-details"><summary>完整 FITS 头卡（' + cards.length + ' 张）</summary><div class="ind-panel-b flush">' + headerTableHtml + '</div></details>';
    let err = '';
    if (!(NAXIS >= 2) || !nx || !ny) err = '主 HDU 没有二维图像数据（NAXIS=' + (NAXIS || '?') + '），可能是空主 HDU、表格或扩展 HDU 文件。';
    else if ([8, 16, 32, 64, -32, -64].indexOf(BITPIX) < 0) err = '不支持的 BITPIX=' + BITPIX + '（支持 8 / 16 / 32 / 64 / -32 / -64）。';
    const bpp = Math.abs(BITPIX) / 8;
    const dataStart = hd.dataStart;
    const frameBytes = nx * ny * bpp;
    if (!err && dataStart + frameBytes > bytes.length) err = '数据区不足：二维图像需要 ' + frameBytes + ' 字节，文件剩余 ' + Math.max(0, bytes.length - dataStart) + ' 字节。';
    if (err) {
      body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
        I.hero({ mark: (window.Kinds.META.fits || {}).mark, grad: 'linear-gradient(140deg,#4c1d95,#c4b5fd)', eyebrow: '科研行业 · 天文与科学数据', title: entry.name, sub: 'FITS 天文学与科学图像文件：已解析头卡元数据。', chips: chips }) +
        I.notice(esc(err) + '。已保留头卡信息，不生成图像预览。', 'warn') +
        I.panel('观测与数据信息', I.metaGrid(headerRows)) +
        '<section class="ind-panel"><div class="ind-panel-b">' + headerDetails + '</div></section></div></div>';
      return;
    }
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = nx * ny;
    const slice = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const off = dataStart + i * bpp;
      let v;
      if (BITPIX === 8) v = bytes[off];
      else if (BITPIX === 16) v = dv.getInt16(off, false);
      else if (BITPIX === 32) v = dv.getInt32(off, false);
      else if (BITPIX === 64) v = Number(dv.getBigInt64(off, false));
      else if (BITPIX === -32) v = dv.getFloat32(off, false);
      else v = dv.getFloat64(off, false);
      slice[i] = v * BSCALE + BZERO;
    }
    const win = niceWin(slice);
    opts.setExtra(' · FITS · ' + nx + '×' + ny);
    const sideHtml = I.panel('观测信息', I.metaGrid(headerRows.slice(0, 10))) +
      I.panel('操作说明', '<div class="ind-note" style="background:var(--surface-soft);border-color:var(--line)"><svg class="ic"><use href="#i-info"/></svg><span>拖动平移、滚轮缩放、双击复位；默认使用星云伪彩，可在工具条切回灰度，或点击「自动」重新计算显示窗。</span></div>');
    const cfg = {
      width: nx, height: ny, slices: [slice], initialWC: win.wc, initialWW: win.ww,
      colormap: 'astro', colormapToggle: 'gray',
      stageLabel: 'FITS · ' + object + ' · ' + nx + '×' + ny + (nz > 1 ? ' · 第 1 平面 / 共 ' + nz : ''),
      unit: BUNIT
    };
    body.innerHTML = '<div class="ind-shell"><div class="ind-page">' +
      I.hero({ mark: (window.Kinds.META.fits || {}).mark, grad: 'linear-gradient(140deg,#4c1d95,#c4b5fd)', eyebrow: '科研行业 · 天文与科学数据', title: entry.name, sub: '离线读取 FITS 头卡与主 HDU 二维图像，按 BITPIX / BSCALE / BZERO 还原物理值并用伪彩显示。', chips: chips }) +
      I.stats([
        { label: '图像尺寸', value: nx + '×' + ny, hint: nz > 1 ? nz + ' 个平面（仅展示第 1 个）' : (object || '二维图像') },
        { label: '位深 BITPIX', value: String(BITPIX), hint: bpp + ' 字节 / 像素 · ' + (BITPIX < 0 ? '浮点' : '整数') },
        { label: '数值范围', value: fmtVal(win.min, 2) + ' ~ ' + fmtVal(win.max, 2), hint: BUNIT || '物理值（已应用 BSCALE/BZERO）' },
        { label: '曝光 / 观测', value: exptime ? exptime + ' s' : '—', hint: dateObs || telescope || 'FITS 主 HDU' }
      ]) +
      I.scalarViewerHtml(cfg) +
      (nz > 1 ? I.notice('主 HDU 包含 ' + nz + ' 个数据平面，当前仅显示第 1 个二维平面；多 NIfTI 风格的立方体数据不在 FITS 查看范围内。', 'warn') : '') +
      I.notice('仅解析 FITS 主 HDU（第一个 HDU）的二维图像；暂不解析 BINTABLE、随机组（Random Groups）、扩展 HDU 与 WCS 天球坐标投影。', 'warn') +
      '<section class="ind-panel"><div class="ind-panel-b">' + headerDetails + '</div></section>' +
      '</div></div>';
    const side = body.querySelector('.ind-side');
    if (side) side.innerHTML = sideHtml;
    I.mountScalarViewer(body, cfg, api, token);
  });
})();
