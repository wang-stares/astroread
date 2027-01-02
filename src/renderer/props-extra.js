/* 星阅 AstroRead — 文件属性扩展解析（按需加载，位于 props-detail.js 之后）
 * 负责 3D 模型、CAD / GIS / 点云、行业格式与设计稿的只读结构统计。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./props.js'));
  else root.AstroPropsExtra = factory(root.AstroProps);
})(typeof self !== 'undefined' ? self : this, function (P) {
  'use strict';

  var pushRow = P.pushRow, section = P.section, trimNum = P.trimNum, fmtSize = P.fmtSize, fmtDateTime = P.fmtDateTime;

  function toU8(d) {
    if (!d) return null;
    if (d instanceof Uint8Array) return d;
    if (d instanceof ArrayBuffer) return new Uint8Array(d);
    if (ArrayBuffer.isView(d)) return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
    try { return new Uint8Array(d); } catch (e) { return null; }
  }
  function toAB(u) { u = toU8(u); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); }
  function ascii(u, o, n) { var s = ''; for (var i = o; i < Math.min(u.length, o + n); i++) { if (u[i] === 0) break; s += String.fromCharCode(u[i]); } return s; }
  function hexBytes(u, o, n) { var a = []; for (var i = o; i < o + n && i < u.length; i++) a.push(('0' + u[i].toString(16)).slice(-2).toUpperCase()); return a.join(' '); }
  function u16le(u, o) { return u[o] | (u[o + 1] << 8); }
  function u32le(u, o) { return (u[o] | (u[o + 1] << 8) | (u[o + 2] << 16) | (u[o + 3] << 24)) >>> 0; }
  function i32le(u, o) { return u[o] | (u[o + 1] << 8) | (u[o + 2] << 16) | (u[o + 3] << 24); }
  function u16be(u, o) { return (u[o] << 8) | u[o + 1]; }
  function u32be(u, o) { return ((u[o] << 24) >>> 0) + (u[o + 1] << 16) + (u[o + 2] << 8) + u[o + 3]; }
  function f32le(u, o) { try { return new DataView(u.buffer, u.byteOffset, u.byteLength).getFloat32(o, true); } catch (e) { return NaN; } }
  function f64le(u, o) { try { return new DataView(u.buffer, u.byteOffset, u.byteLength).getFloat64(o, true); } catch (e) { return NaN; } }
  function decodeXml(s) {
    return String(s == null ? '' : s).replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) { try { return String.fromCodePoint(parseInt(h, 16)); } catch (e) { return m; } })
      .replace(/&#(\d+);/g, function (m, n) { try { return String.fromCodePoint(parseInt(n, 10)); } catch (e) { return m; } })
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  }
  async function readBuf(st, maxBytes, start, end) {
    var omni = P.omniApi(); if (!omni || !st.path) return null;
    try {
      var opts = { maxBytes: maxBytes };
      if (Number.isFinite(start)) opts.start = start;
      if (Number.isFinite(end)) opts.end = end;
      var r = await omni.readBuffer(st.path, opts);
      return r && r.data ? toU8(r.data) : null;
    } catch (e) { return null; }
  }
  async function readText(st, maxBytes) {
    var omni = P.omniApi(); if (!omni || !st.path) return null;
    try { return await omni.readText(st.path, { maxBytes: maxBytes || 4 * 1024 * 1024 }); } catch (e) { return null; }
  }
  function decodeBytes(u) {
    try { return new TextDecoder('utf-8').decode(u); } catch (e) { var s = ''; for (var i = 0; i < Math.min(u.length, 200000); i++) s += String.fromCharCode(u[i]); return s; }
  }
  async function getJSZip() {
    if (typeof window === 'undefined') return null;
    if (!window.JSZip && window.OmniLibs && typeof window.OmniLibs.load === 'function') { try { await window.OmniLibs.load('jszip'); } catch (e) {} }
    return window.JSZip || null;
  }
  async function openZip(st, maxBytes) {
    var omni = P.omniApi(); if (!omni || !st.path) return null;
    if (Number.isFinite(Number(st.size)) && st.size > (maxBytes || 120 * 1024 * 1024)) return null;
    var JSZip = await getJSZip(); if (!JSZip) return null;
    var u = await readBuf(st, maxBytes || 120 * 1024 * 1024); if (!u) return null;
    try { return await JSZip.loadAsync(toAB(u)); } catch (e) { return null; }
  }
  async function zipText(zip, name, maxBytes) {
    try { var f = zip.file(name); if (!f) return ''; if (maxBytes && f._data && f._data.uncompressedSize > maxBytes) return ''; return await f.async('string'); } catch (e) { return ''; }
  }

  /* ============================= 3D 模型 ============================= */
  function parseStlBinary(u) {
    var rows = [], res = { rows: rows, bbox: null };
    if (u.length < 84) return res;
    var tri = u32le(u, 80);
    if (!tri || u.length < 84 + tri * 50 - 4) return res;
    var minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
    var cap = Math.min(tri, 150000);
    for (var i = 0; i < cap; i++) {
      var o = 84 + i * 50 + 12;
      for (var v = 0; v < 3; v++) {
        var x = f32le(u, o + v * 12), y = f32le(u, o + v * 12 + 4), z = f32le(u, o + v * 12 + 8);
        if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
        if (x < minx) minx = x; if (x > maxx) maxx = x;
        if (y < miny) miny = y; if (y > maxy) maxy = y;
        if (z < minz) minz = z; if (z > maxz) maxz = z;
      }
    }
    res.bbox = { x: maxx - minx, y: maxy - miny, z: maxz - minz };
    res.tri = tri;
    return res;
  }
  function parseModelText(ext, text, size) {
    var rows = [];
    ext = String(ext || '').toLowerCase();
    if (ext === 'obj') {
      var lines = text.split(/\r\n|\r|\n/), v = 0, vt = 0, vn = 0, f = 0, o = 0, g = 0, mtl = 0, useMtl = 0;
      var minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i].trim();
        if (ln.indexOf('v ') === 0) {
          v++; var p = ln.split(/\s+/); var x = Number(p[1]), y = Number(p[2]), z = Number(p[3]);
          if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) { if (x < minx) minx = x; if (x > maxx) maxx = x; if (y < miny) miny = y; if (y > maxy) maxy = y; if (z < minz) minz = z; if (z > maxz) maxz = z; }
        }
        else if (ln.indexOf('vt ') === 0) vt++;
        else if (ln.indexOf('vn ') === 0) vn++;
        else if (ln.indexOf('f ') === 0) f++;
        else if (ln.indexOf('o ') === 0) o++;
        else if (ln.indexOf('g ') === 0) g++;
        else if (ln.indexOf('mtllib ') === 0) mtl++;
        else if (ln.indexOf('usemtl ') === 0) useMtl++;
      }
      pushRow(rows, '文件格式', 'Wavefront OBJ（文本）');
      pushRow(rows, '顶点', v.toLocaleString() + ' 个');
      pushRow(rows, '面', f.toLocaleString() + ' 个');
      if (vt) pushRow(rows, 'UV 坐标', vt.toLocaleString() + ' 个');
      if (vn) pushRow(rows, '法线', vn.toLocaleString() + ' 个');
      if (o || g) pushRow(rows, '对象 / 分组', o + ' 个对象 · ' + g + ' 个分组');
      if (mtl || useMtl) pushRow(rows, '材质引用', mtl + ' 个材质库 · ' + useMtl + ' 次材质调用');
      if (Number.isFinite(minx) && Number.isFinite(maxx)) pushRow(rows, '包围盒尺寸', trimNum(maxx - minx, 2) + ' × ' + trimNum(maxy - miny, 2) + ' × ' + trimNum(maxz - minz, 2) + '（模型单位）');
      pushRow(rows, '三角面折算', '约 ' + (f ? Math.max(f, 0) : 0).toLocaleString() + ' 个多边形（按原始面片计）');
      return rows;
    }
    if (ext === 'ply') {
      var headEnd = text.indexOf('end_header');
      var head = headEnd > 0 ? text.slice(0, headEnd) : text.slice(0, 4096);
      var fmt = /format\s+(\S+)/i.exec(head);
      pushRow(rows, '文件格式', 'PLY 多边形网格（' + (fmt ? fmt[1] : '未知') + '）');
      var elems = [];
      var re = /element\s+(\w+)\s+(\d+)/gi, m;
      while ((m = re.exec(head))) elems.push({ name: m[1], count: Number(m[2]) });
      if (elems.length) pushRow(rows, '元素统计', elems.slice(0, 6).map(function (e) { return e.name + ' ' + e.count.toLocaleString(); }).join(' · '));
      var propCount = (head.match(/^property\s+/gm) || []).length; if (propCount) pushRow(rows, '属性定义', propCount + ' 个');
      var comments = head.match(/^comment\s+(.+)$/gm) || []; if (comments.length) pushRow(rows, '注释', comments.slice(0, 3).map(function (x) { return x.replace(/^comment\s+/, '').trim(); }).join(' | ').slice(0, 140));
      return rows;
    }
    return rows;
  }
  function summarizeGltf(json, rows, isGlb) {
    if (!json || typeof json !== 'object') return;
    var a = json.asset || {};
    pushRow(rows, 'glTF 版本', a.version || '');
    if (a.generator) pushRow(rows, '生成工具', a.generator);
    pushRow(rows, '场景', (json.scenes || []).length + ' 个（默认场景 ' + (json.scene != null ? '#' + json.scene : '无') + '）');
    pushRow(rows, '节点', (json.nodes || []).length + ' 个');
    pushRow(rows, '网格', (json.meshes || []).length + ' 个');
    pushRow(rows, '材质', (json.materials || []).length + ' 个');
    if ((json.textures || []).length) pushRow(rows, '贴图', (json.textures || []).length + ' 个（图像 ' + (json.images || []).length + ' 张）');
    if ((json.animations || []).length) pushRow(rows, '动画', (json.animations || []).length + ' 个');
    if ((json.skins || []).length) pushRow(rows, '蒙皮', (json.skins || []).length + ' 个');
    if ((json.cameras || []).length) pushRow(rows, '相机', (json.cameras || []).length + ' 个');
    if ((json.extensionsUsed || []).length) pushRow(rows, '扩展', json.extensionsUsed.slice(0, 6).join(', '));
    var meshes = json.meshes || [], primCount = 0, vcount = 0, tris = 0;
    meshes.forEach(function (me) { (me.primitives || []).forEach(function (pr) { primCount++; var pa = pr.attributes || {}; if (pa.POSITION != null && json.accessors && json.accessors[pa.POSITION]) vcount += Number(json.accessors[pa.POSITION].count) || 0; if (pr.indices != null && json.accessors && json.accessors[pr.indices]) tris += Math.floor((Number(json.accessors[pr.indices].count) || 0) / 3); }); });
    if (primCount) pushRow(rows, '几何图元', primCount + ' 个 · 顶点 ' + vcount.toLocaleString() + ' · 三角面 ' + tris.toLocaleString());
    if (isGlb) {
      var binSize = 0;
      try { var next = json.__glbBin; if (next) binSize = next; } catch (e) {}
    }
  }
  function parseGlbJson(u) {
    if (u.length < 20 || ascii(u, 0, 4) !== 'glTF') return null;
    var version = u32le(u, 4), total = u32le(u, 8), chunkLen = u32le(u, 12), chunkType = ascii(u, 16, 4);
    if (chunkType !== 'JSON') return null;
    var jsonText = decodeBytes(u.subarray(20, Math.min(u.length, 20 + chunkLen)));
    try {
      var j = JSON.parse(jsonText);
      j.__glb = { version: version, total: total, jsonLen: chunkLen };
      return j;
    } catch (e) { return null; }
  }
  async function collectModel(sections, st, virtual, emit) {
    var ext = String(st.ext || '').toLowerCase(), kind = st.kind, rows = [];
    if (!virtual && st.path) {
      if (ext === 'obj' || ext === 'ply') {
        var res = await readText(st, 8 * 1024 * 1024);
        if (res && res.text) {
          parseModelText(ext, res.text, st.size).forEach(function (r) { rows.push(r); });
          if (res.truncated) pushRow(rows, '统计范围', '仅前 8 MB 内容');
          if (ext === 'ply') {
            var fmtM = /format\s+(\S+)/.exec(res.text.slice(0, 4096));
            if (fmtM && /binary/i.test(fmtM[1])) pushRow(rows, '提示', '二进制 PLY：顶点/面数取自文件头，渲染由 3D 预览完成');
          }
        }
      } else if (ext === 'stl') {
        var b = await readBuf(st, 48 * 1024 * 1024);
        if (b) {
          var bin = (Number(st.size) >= 84 && u32le(b, 80) > 0 && Math.abs(Number(st.size) - (84 + u32le(b, 80) * 50)) <= 4 && !/^\s*solid/i.test(ascii(b, 0, 5)));
          if (bin) {
            var bi = parseStlBinary(b);
            if (bi.tri) {
              pushRow(rows, '文件格式', 'STL 二进制三角网格');
              pushRow(rows, '三角面', bi.tri.toLocaleString() + ' 个');
              pushRow(rows, '顶点（去重前）', (bi.tri * 3).toLocaleString() + ' 个');
              if (bi.bbox) pushRow(rows, '包围盒尺寸', trimNum(bi.bbox.x, 2) + ' × ' + trimNum(bi.bbox.y, 2) + ' × ' + trimNum(bi.bbox.z, 2) + '（模型单位）');
            }
          } else {
            var stlTxt = decodeBytes(b);
            var facets = (stlTxt.match(/facet\s+normal/gi) || []).length;
            pushRow(rows, '文件格式', 'STL ASCII 文本');
            if (facets) pushRow(rows, '三角面', facets.toLocaleString() + ' 个');
            var vx = [], vy = [], vz = [];
            var vre = /vertex\s+([-\d.eE+]+)\s+([-\d.eE+]+)\s+([-\d.eE+]+)/g, vm;
            while ((vm = vre.exec(stlTxt)) && vx.length < 300000) { vx.push(Number(vm[1])); vy.push(Number(vm[2])); vz.push(Number(vm[3])); }
            if (vx.length) {
              pushRow(rows, '顶点', vx.length.toLocaleString() + ' 个' + (vx.length >= 300000 ? '（仅统计前 30 万）' : ''));
              var mx = Math.max.apply(null, vx) - Math.min.apply(null, vx), my = Math.max.apply(null, vy) - Math.min.apply(null, vy), mz = Math.max.apply(null, vz) - Math.min.apply(null, vz);
              pushRow(rows, '包围盒尺寸', trimNum(mx, 2) + ' × ' + trimNum(my, 2) + ' × ' + trimNum(mz, 2) + '（模型单位）');
            }
          }
        }
      } else if (ext === 'gltf') {
        var gt = await readText(st, 12 * 1024 * 1024);
        if (gt && gt.text) {
          try {
            var gj = JSON.parse(gt.text);
            pushRow(rows, '文件格式', 'glTF 2.0（JSON + 外部/内嵌资源）');
            summarizeGltf(gj, rows, false);
          } catch (e) { pushRow(rows, '提示', 'glTF JSON 解析失败'); }
        }
      } else if (ext === 'glb') {
        var gb = await readBuf(st, 32 * 1024 * 1024);
        if (gb) {
          var gl = parseGlbJson(gb);
          pushRow(rows, '文件格式', 'glTF Binary（GLB）');
          if (gl) {
            if (gl.__glb) {
              pushRow(rows, '容器版本', 'glTF ' + gl.__glb.version + ' · 总长 ' + gl.__glb.total.toLocaleString() + ' 字节');
              pushRow(rows, 'JSON 块', fmtSize(gl.__glb.jsonLen));
              var nextChunk = 20 + gl.__glb.jsonLen;
              if (nextChunk + 8 <= gb.length) {
                var binLen = u32le(gb, nextChunk), binType = ascii(gb, nextChunk + 4, 4);
                if (binLen && binType === 'BIN') pushRow(rows, 'BIN 数据块', fmtSize(binLen));
              }
            }
            summarizeGltf(gl, rows, true);
          } else pushRow(rows, '提示', 'GLB 内嵌 JSON 解析失败');
        }
      } else if (ext === '3mf') {
        var zip = await openZip(st, 120 * 1024 * 1024);
        pushRow(rows, '文件格式', '3MF（3D Manufacturing Format，ZIP + XML）');
        if (zip) {
          var names = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; });
          var modelName = names.find(function (n) { return /\.model$/i.test(n); }) || '';
          var xml = modelName ? await zipText(zip, modelName, 60 * 1024 * 1024) : '';
          pushRow(rows, '包内条目', names.length + ' 个');
          if (xml) {
            var objects = (xml.match(/<object\b/g) || []).length;
            var triangles = (xml.match(/<triangle\b/g) || []).length;
            var vertices = (xml.match(/<vertex\b/g) || []).length;
            pushRow(rows, '对象', objects + ' 个');
            if (triangles) pushRow(rows, '三角面', triangles.toLocaleString() + ' 个');
            if (vertices) pushRow(rows, '顶点', vertices.toLocaleString() + ' 个');
            var title = /<metadata[^>]*name="Title"[^>]*>([^<]+)</i.exec(xml); if (title) pushRow(rows, '标题', decodeXml(title[1]).trim());
          }
        }
      }
    }
    if (!rows.length) return false;
    section(sections, 'model', '模型属性', 'i-model', rows);
    if (typeof emit === 'function') emit();
    return true;
  }

  /* ============================= CAD / GIS / 点云 ============================= */
  var DWG_VERSIONS = { AC1032: 'AutoCAD 2018–2024（R2018）', AC1027: 'AutoCAD 2013–2017（R2013）', AC1024: 'AutoCAD 2010–2012（R2010）', AC1021: 'AutoCAD 2007–2009（R2007）', AC1018: 'AutoCAD 2004–2006（R2004）', AC1015: 'AutoCAD 2000–2002（R2000）', AC1014: 'AutoCAD R14（R14）', AC1012: 'AutoCAD R13（R13）', AC1009: 'AutoCAD R11 / R12', AC1006: 'AutoCAD R10', AC1004: 'AutoCAD R9', AC1002: 'AutoCAD R2.5' };
  var DXF_UNITS = { 0: '未指定', 1: '英寸', 2: '英尺', 3: '英里', 4: '毫米', 5: '厘米', 6: '米', 7: '千米', 8: '微英寸', 9: '密耳', 10: '码', 11: '埃', 12: '纳米', 13: '微米', 14: '分米', 15: '十米', 16: '百米', 17: '吉米', 18: '天文单位', 19: '光年', 20: '秒差距' };
  var SHP_TYPES = { 0: '空图形', 1: '点', 3: '折线', 5: '多边形', 8: '多点', 11: '点 Z', 13: '折线 Z', 15: '多边形 Z', 18: '多点 Z', 21: '点 M', 23: '折线 M', 25: '多边形 M', 28: '多点 M', 31: '多面体' };
  function parseDxfText(text) {
    var rows = [];
    var lines = String(text || '').split(/\r\n|\r|\n/);
    var pairs = [];
    for (var i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i].trim(), lines[i + 1].trim()]);
    if (!pairs.length) return rows;
    var version = '', units = null;
    for (var j = 0; j < pairs.length; j++) {
      if (pairs[j][1] === '$ACADVER' && j + 1 < pairs.length) version = pairs[j + 1][1];
      else if (pairs[j][1] === '$INSUNITS' && j + 1 < pairs.length) units = pairs[j + 1][1];
    }
    var vNames = { AC1009: 'AutoCAD R11/R12', AC1012: 'AutoCAD R13', AC1014: 'AutoCAD R14', AC1015: 'AutoCAD 2000', AC1018: 'AutoCAD 2004', AC1021: 'AutoCAD 2007', AC1024: 'AutoCAD 2010', AC1027: 'AutoCAD 2013', AC1032: 'AutoCAD 2018' };
    pushRow(rows, 'DXF 版本', version ? (version + (vNames[version] ? '（' + vNames[version] + '）' : '')) : '未声明');
    if (units != null) pushRow(rows, '图形单位', DXF_UNITS[units] || String(units));
    var entitySet = { LINE: 1, LWPOLYLINE: 1, POLYLINE: 1, CIRCLE: 1, ARC: 1, ELLIPSE: 1, SPLINE: 1, TEXT: 1, MTEXT: 1, INSERT: 1, HATCH: 1, POINT: 1, DIMENSION: 1, SOLID: 1, TRACE: 1, '3DFACE': 1, '3DSOLID': 1, MESH: 1, REGION: 1, ATTDEF: 1, ATTRIB: 1, IMAGE: 1, WIPEOUT: 1, XLINE: 1, RAY: 1, LEADER: 1, MULTILEADER: 1, TOLERANCE: 1, VIEWPORT: 1 };
    var ents = {}, entTotal = 0, layers = 0, blocks = 0, inBlock = false, layerSeen = {};
    for (var k = 0; k < pairs.length; k++) {
      if (pairs[k][0] === '0') {
        var v = pairs[k][1];
        if (v === 'LAYER') layers++;
        else if (v === 'BLOCK') blocks++;
        else if (entitySet[v]) { ents[v] = (ents[v] || 0) + 1; entTotal++; }
      }
    }
    if (layers) pushRow(rows, '图层数', layers + ' 个');
    if (blocks) pushRow(rows, '块定义', blocks + ' 个');
    if (entTotal) {
      var top = Object.keys(ents).sort(function (a, b) { return ents[b] - ents[a]; }).slice(0, 8).map(function (x) { return x + ' ×' + ents[x]; });
      pushRow(rows, '实体总数', entTotal.toLocaleString() + ' 个');
      pushRow(rows, '实体组成', top.join(' · '));
      var has3d = (ents['3DFACE'] || 0) + (ents['3DSOLID'] || 0) + (ents['MESH'] || 0) + (ents['REGION'] || 0);
      pushRow(rows, '图形类型', has3d ? '含三维实体 / 曲面' : '二维图形为主');
    }
    return rows;
  }
  function parseShpHeader(u) {
    var rows = [];
    if (!u || u.length < 100) return rows;
    var code = ((u[0] << 24) | (u[1] << 16) | (u[2] << 8) | u[3]) >>> 0;
    if (code !== 9994) return rows;
    var flen = ((u[24] << 24) | (u[25] << 16) | (u[26] << 8) | u[27]) >>> 0;
    var ver = u32le(u, 28), stype = u32le(u, 32);
    var xmin = f64le(u, 36), ymin = f64le(u, 44), xmax = f64le(u, 52), ymax = f64le(u, 60);
    pushRow(rows, 'Shapefile 版本', ver === 1000 ? '1.0（ESRI Shapefile）' : String(ver));
    pushRow(rows, '图形类型', SHP_TYPES[stype] || ('类型 ' + stype));
    if (flen) pushRow(rows, '文件长度', (flen * 2).toLocaleString() + ' 字节');
    if (Number.isFinite(xmin) && xmax > xmin) {
      pushRow(rows, '空间范围', trimNum(xmin, 2) + ', ' + trimNum(ymin, 2) + ' ～ ' + trimNum(xmax, 2) + ', ' + trimNum(ymax, 2));
      pushRow(rows, '跨度', trimNum(xmax - xmin, 2) + ' × ' + trimNum(ymax - ymin, 2) + '（图层单位）');
    }
    return rows;
  }
  function parseDbfHeader(u) {
    var rows = [];
    if (!u || u.length < 32) return rows;
    var ver = u[0], recs = u32le(u, 4), headerLen = u16le(u, 8), recLen = u16le(u, 10);
    var fields = Math.max(0, Math.floor((headerLen - 33) / 32));
    var names = [];
    for (var i = 0; i < fields && 32 + i * 32 + 11 <= u.length && i < 60; i++) {
      var nm = ascii(u, 32 + i * 32, 11).replace(/\0.*$/, '').trim();
      if (nm) names.push(nm);
    }
    pushRow(rows, 'DBF 版本', '0x' + ver.toString(16).toUpperCase());
    if (recs) pushRow(rows, '记录数', recs.toLocaleString() + ' 条');
    pushRow(rows, '字段数', fields + ' 个');
    if (names.length) pushRow(rows, '字段名', names.join('、').slice(0, 220));
    if (recLen) pushRow(rows, '记录长度', recLen + ' 字节');
    if (headerLen) pushRow(rows, '表头长度', headerLen + ' 字节');
    var ldid = u[29], encMap = { 0x03: 'Windows-1252', 0x57: 'Windows-1252', 0x4d: 'GBK（936）', 0x4e: 'GBK（936）', 0x7a: 'GBK（936）', 0x4f: 'GBK（936）', 0xc8: 'Windows-1250', 0xc9: 'Windows-1251', 0x7b: 'Shift_JIS' };
    if (encMap[ldid]) pushRow(rows, '语言驱动 / 编码', encMap[ldid]);
    return rows;
  }
  function parseKmlText(text) {
    var rows = [];
    var s = String(text || '');
    var nm = /<name[^>]*>([\s\S]*?)<\/name>/i.exec(s);
    if (nm) { var t = decodeXml(nm[1].replace(/<[^>]+>/g, '')).trim(); if (t) pushRow(rows, '文档名称', t.slice(0, 100)); }
    var cnt = function (tag) { return (s.match(new RegExp('<' + tag + '(?:\\s|>|/)', 'gi')) || []).length; };
    pushRow(rows, '地标 / 要素', cnt('Placemark') + ' 个');
    var geoms = [];
    if (cnt('Point')) geoms.push('点 ' + cnt('Point'));
    if (cnt('LineString')) geoms.push('线 ' + cnt('LineString'));
    if (cnt('Polygon')) geoms.push('面 ' + cnt('Polygon'));
    if (cnt('Model')) geoms.push('3D 模型 ' + cnt('Model'));
    if (geoms.length) pushRow(rows, '几何类型', geoms.join(' · '));
    if (cnt('MultiGeometry')) pushRow(rows, '多几何组合', cnt('MultiGeometry') + ' 个');
    if (cnt('Folder')) pushRow(rows, '文件夹分组', cnt('Folder') + ' 个');
    var styles = cnt('Style') + cnt('StyleMap'); if (styles) pushRow(rows, '样式定义', styles + ' 个');
    var coordBlocks = s.match(/<coordinates>([\s\S]*?)<\/coordinates>/gi) || [];
    var pts = 0;
    coordBlocks.forEach(function (b) { var inner = b.replace(/<[^>]+>/g, '').trim(); if (inner) pts += inner.split(/\s+/).filter(Boolean).length; });
    if (pts) pushRow(rows, '坐标点数', pts.toLocaleString() + ' 个');
    if (cnt('gx:Track')) pushRow(rows, '轨迹', cnt('gx:Track') + ' 条');
    return rows;
  }
  function parseGpxText(text) {
    var rows = [];
    var s = String(text || '');
    var ver = /<gpx\b[^>]*\bversion\s*=\s*["']([^"']+)["']/i.exec(s);
    var cre = /<gpx\b[^>]*\bcreator\s*=\s*["']([^"']+)["']/i.exec(s);
    if (ver) pushRow(rows, 'GPX 版本', ver[1]);
    if (cre) pushRow(rows, '记录设备 / 软件', cre[1]);
    var cnt = function (tag) { return (s.match(new RegExp('<' + tag + '(?:\\s|>|/)', 'gi')) || []).length; };
    pushRow(rows, '航点', cnt('wpt') + ' 个');
    pushRow(rows, '轨迹', cnt('trk') + ' 条');
    pushRow(rows, '轨迹点', cnt('trkpt').toLocaleString() + ' 个');
    if (cnt('rte')) pushRow(rows, '路线', cnt('rte') + ' 条（路线点 ' + cnt('rtept') + ' 个）');
    var re = /\b(lat|lon)\s*=\s*["'](-?\d+(?:\.\d+)?)["']/gi, m, minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
    while ((m = re.exec(s))) {
      var val = Number(m[2]); if (!Number.isFinite(val)) continue;
      if (m[1].toLowerCase() === 'lat') { if (val < minLat) minLat = val; if (val > maxLat) maxLat = val; }
      else { if (val < minLon) minLon = val; if (val > maxLon) maxLon = val; }
    }
    if (Number.isFinite(minLat) && Number.isFinite(maxLat)) pushRow(rows, '地理范围', '纬度 ' + trimNum(minLat, 5) + ' ～ ' + trimNum(maxLat, 5) + '，经度 ' + trimNum(minLon, 5) + ' ～ ' + trimNum(maxLon, 5));
    var nm = /<metadata>[\s\S]*?<name>([\s\S]*?)<\/name>/i.exec(s) || /<gpx[\s\S]*?<name>([\s\S]*?)<\/name>/i.exec(s);
    if (nm) { var name = decodeXml(nm[1]).trim(); if (name) pushRow(rows, '名称', name.slice(0, 100)); }
    return rows;
  }
  function parseGeoJsonText(text) {
    var rows = [];
    var obj;
    try { obj = JSON.parse(text); } catch (e) { pushRow(rows, '解析状态', 'GeoJSON 不是有效的 JSON'); return rows; }
    var types = {}, coords = 0, propKeys = {};
    function walkCoords(c) {
      if (!Array.isArray(c)) return;
      if (c.length >= 2 && typeof c[0] === 'number' && typeof c[1] === 'number') { coords++; return; }
      for (var i = 0; i < c.length && coords < 500000; i++) walkCoords(c[i]);
    }
    function addGeom(g) { if (!g) return; var t = g.type || 'Unknown'; types[t] = (types[t] || 0) + 1; if (g.coordinates) walkCoords(g.coordinates); if (g.geometries) g.geometries.forEach(addGeom); }
    var features = [];
    if (obj.type === 'FeatureCollection') { features = obj.features || []; }
    else if (obj.type === 'Feature') features = [obj];
    else { addGeom(obj); }
    features.forEach(function (f) { addGeom(f && f.geometry); if (f && f.properties) Object.keys(f.properties).forEach(function (k) { propKeys[k] = 1; }); });
    pushRow(rows, 'GeoJSON 类型', obj.type || '未知');
    if (features.length) pushRow(rows, '要素数量', features.length.toLocaleString() + ' 个');
    var gt = Object.keys(types).map(function (k) { return k + ' ×' + types[k]; });
    if (gt.length) pushRow(rows, '几何类型', gt.join(' · '));
    if (coords) pushRow(rows, '坐标点位数', coords.toLocaleString() + ' 个' + (coords >= 500000 ? '（已截断统计）' : ''));
    if (obj.bbox && obj.bbox.length >= 4) pushRow(rows, '声明范围 bbox', obj.bbox.join(', '));
    var pk = Object.keys(propKeys);
    if (pk.length) pushRow(rows, '属性字段', pk.length + ' 个（' + pk.slice(0, 12).join('、') + (pk.length > 12 ? '…' : '') + '）');
    return rows;
  }
  function parseLasInfo(u) {
    var rows = [];
    if (!u || u.length < 227 || ascii(u, 0, 4) !== 'LASF') return rows;
    var major = u[24], minor = u[25];
    var sys = ascii(u, 26, 32).replace(/\0.*$/, '').trim();
    var soft = ascii(u, 58, 32).replace(/\0.*$/, '').trim();
    var day = u16le(u, 90), year = u16le(u, 92);
    var hs = u16le(u, 94), off = u32le(u, 96);
    var fmt = u[104], fmtId = fmt & 0x3f, compressed = !!(fmt & 0x80);
    var recLen = u16le(u, 105);
    var count = u32le(u, 107);
    if (major === 1 && minor >= 4 && u.length >= 255 && count === 0) {
      var lo = u32le(u, 247), hi = u32le(u, 251);
      count = hi * 4294967296 + lo;
    }
    var sx = f64le(u, 131), sy = f64le(u, 139), sz = f64le(u, 147);
    var maxx = f64le(u, 179), minx = f64le(u, 187), maxy = f64le(u, 195), miny = f64le(u, 203), maxz = f64le(u, 211), minz = f64le(u, 219);
    var fmap = { 0: '格式 0（XYZ 强度）', 1: '格式 1（XYZ + 强度 + GPS 时间）', 2: '格式 2（XYZ + RGB）', 3: '格式 3（XYZ + GPS 时间 + RGB）', 6: '格式 6（LAS 1.4 扩展）', 7: '格式 7（LAS 1.4 扩展 + RGB）' };
    pushRow(rows, 'LAS 版本', major + '.' + minor);
    pushRow(rows, '点记录格式', (fmap[fmtId] || ('格式 ' + fmtId)) + (compressed ? ' · LAZ 压缩' : ''));
    pushRow(rows, '点数量', count.toLocaleString() + ' 个');
    if (recLen) pushRow(rows, '点记录长度', recLen + ' 字节');
    if (sys) pushRow(rows, '系统标识', sys);
    if (soft) pushRow(rows, '生成软件', soft);
    if (year) pushRow(rows, '创建日期', year + '-' + String(day).padStart(2, '0') + '-' + '01（年内第 ' + day + ' 天）');
    if (Number.isFinite(sx) && sx > 0) pushRow(rows, '坐标精度（Scale）', sx + ', ' + sy + ', ' + sz);
    if (Number.isFinite(minx) && maxx > minx) {
      pushRow(rows, '点云范围 X', trimNum(minx, 2) + ' ～ ' + trimNum(maxx, 2) + '（跨度 ' + trimNum(maxx - minx, 2) + '）');
      pushRow(rows, '点云范围 Y', trimNum(miny, 2) + ' ～ ' + trimNum(maxy, 2) + '（跨度 ' + trimNum(maxy - miny, 2) + '）');
      pushRow(rows, '点云范围 Z', trimNum(minz, 2) + ' ～ ' + trimNum(maxz, 2) + '（高差 ' + trimNum(maxz - minz, 2) + '）');
    }
    if (hs) pushRow(rows, '头大小 / 点数据偏移', hs + ' / ' + off + ' 字节');
    return rows;
  }
  function analyzePointsText(text, ext) {
    var rows = [];
    var lines = String(text || '').split(/\r\n|\r|\n/).map(function (x) { return x.trim(); }).filter(function (x) { return x && x[0] !== '#' && x.indexOf('//') !== 0 && x[0] !== ';'; });
    var headerNote = '';
    if (lines.length && /^\d+$/.test(lines[0])) { headerNote = '首行声明 ' + lines[0] + ' 个点'; lines.shift(); }
    if (!lines.length) return rows;
    var sample = lines[0].split(/[,\s;]+/);
    var cols = sample.length;
    var isDat = ext === 'dat' && cols >= 5 && Number.isNaN(Number(sample[1]));
    var xi = isDat ? 2 : 0, yi = isDat ? 3 : 1, zi = isDat ? 4 : 2;
    var minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity, valid = 0;
    var limit = Math.min(lines.length, 300000);
    for (var i = 0; i < limit; i++) {
      var p = lines[i].split(/[,\s;]+/);
      var x = Number(p[xi]), y = Number(p[yi]), z = Number(p[zi]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      valid++;
      if (x < minx) minx = x; if (x > maxx) maxx = x;
      if (y < miny) miny = y; if (y > maxy) maxy = y;
      if (Number.isFinite(z)) { if (z < minz) minz = z; if (z > maxz) maxz = z; }
    }
    pushRow(rows, '坐标格式', isDat ? 'CASS 风格（点号, 编码, Y, X, 高程）' : (ext === 'pts' ? 'PTS（X Y Z [强度] [颜色]）' : (ext === 'xyz' ? 'XYZ 坐标文本' : ext.toUpperCase() + ' 文本')));
    pushRow(rows, '数据行 / 点数', lines.length.toLocaleString() + ' 个' + (lines.length > limit ? '（仅解析前 30 万）' : ''));
    if (cols) pushRow(rows, '列数', cols + ' 列');
    if (headerNote) pushRow(rows, '文件头', headerNote);
    if (valid && Number.isFinite(minx)) {
      var xr = isDat ? [miny, maxy] : [minx, maxx];
      var yr = isDat ? [minx, maxx] : [miny, maxy];
      pushRow(rows, 'X / 东方向范围', trimNum(xr[0], 3) + ' ～ ' + trimNum(xr[1], 3));
      pushRow(rows, 'Y / 北方向范围', trimNum(yr[0], 3) + ' ～ ' + trimNum(yr[1], 3));
      if (Number.isFinite(minz)) pushRow(rows, '高程 Z 范围', trimNum(minz, 3) + ' ～ ' + trimNum(maxz, 3) + '（高差 ' + trimNum(maxz - minz, 3) + '）');
    }
    return rows;
  }
  async function collectGeo(sections, st, virtual, emit) {
    var ext = String(st.ext || '').toLowerCase(), kind = st.kind || '', rows = [], title = '地理信息属性', icon = 'i-geo';
    if (!virtual && st.path) {
      if (ext === 'dwg') {
        var hb = await readBuf(st, 32);
        if (hb) {
          var code = ascii(hb, 0, 6);
          rows.push({ label: '文件格式', value: 'AutoCAD DWG 二进制图纸' });
          rows.push({ label: 'DWG 版本', value: code + (DWG_VERSIONS[code] ? '（' + DWG_VERSIONS[code] + '）' : '（未识别的版本标识）') });
          pushRow(rows, '文件大小', fmtSize(st.size));
        }
        title = 'CAD 图纸属性'; icon = 'i-cad';
      } else if (ext === 'dxf') {
        var dx = await readText(st, 8 * 1024 * 1024);
        rows.push({ label: '文件格式', value: 'DXF 矢量交换图纸' });
        if (dx && dx.text) { parseDxfText(dx.text).forEach(function (r) { rows.push(r); }); if (dx.truncated) pushRow(rows, '统计范围', '仅前 8 MB 内容'); }
        title = 'CAD 图纸属性'; icon = 'i-cad';
      } else if (ext === 'dwf' || ext === 'dwfx' || ext === 'sfc' || ext === 'p21' || ext === 'sfz' || ext === 'p2z' || ext === 'jww' || ext === 'jwc' || ext === 'dgn') {
        var hd = await readBuf(st, 32);
        var fmt = { dwf: 'Autodesk DWF', dwfx: 'Autodesk DWFx（XPS 打包）', sfc: '南方 CASS SFC 图纸', p21: '南方 CASS P21 图纸', sfz: '南方 CASS SFZ 图纸', p2z: '南方 CASS P2Z 图纸', jww: 'Jw_cad JWW 图纸', jwc: 'Jw_cad JWC 图纸', dgn: 'MicroStation DGN 图纸' }[ext];
        rows.push({ label: '文件格式', value: fmt || ext.toUpperCase() });
        if (hd) pushRow(rows, '文件签名', hexBytes(hd, 0, Math.min(12, hd.length)));
        title = 'CAD 图纸属性'; icon = 'i-cad';
      } else if (ext === 'shp') {
        var sb = await readBuf(st, 256); rows.push({ label: '文件格式', value: 'ESRI Shapefile 主文件' });
        if (sb) parseShpHeader(sb).forEach(function (r) { rows.push(r); });
      } else if (ext === 'shx') {
        var hx = await readBuf(st, 128);
        rows.push({ label: '文件格式', value: 'Shapefile 索引文件（.shx）' });
        if (hx && hx.length >= 28) { var n = ((hx[24] << 24) | (hx[25] << 16) | (hx[26] << 8) | hx[27]) >>> 0; pushRow(rows, '记录数（估算）', Math.max(0, Math.floor(n * 2 / 8) - 1) + ' 条'); }
      } else if (ext === 'dbf') {
        var db = await readBuf(st, 4096); rows.push({ label: '文件格式', value: 'dBASE 属性表（.dbf）' });
        if (db) parseDbfHeader(db).forEach(function (r) { rows.push(r); });
      } else if (ext === 'prj' || ext === 'qpj' || ext === 'wkt') {
        var pt = await readText(st, 256 * 1024);
        rows.push({ label: '文件格式', value: ext === 'qpj' ? 'QGIS 坐标系文件（.qpj）' : (ext === 'prj' ? '坐标系投影文件（.prj）' : 'WKT 坐标系定义') });
        if (pt && pt.text) {
          var w = pt.text.trim();
          var nm = /^(?:PROJCS|GEOGCS|PROJCRS|GEOGCRS)\s*\[\s*"([^"]+)"/i.exec(w);
          if (nm) pushRow(rows, '坐标系名称', nm[1]);
          var auth = /AUTHORITY\s*\[\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\]/i.exec(w) || /ID\s*\[\s*"([^"]+)"\s*,\s*([^,\]]+)/i.exec(w);
          if (auth) pushRow(rows, '权威编码', auth[1] + ':' + auth[2].replace(/"/g, '').trim());
          pushRow(rows, '定义文本（WKT）', w.length > 260 ? w.slice(0, 260) + '…' : w);
        }
      } else if (ext === 'cpg') {
        var cp = await readText(st, 8192);
        rows.push({ label: '文件格式', value: 'Shapefile 编码声明（.cpg）' });
        if (cp && cp.text) pushRow(rows, '字符编码', cp.text.trim());
      } else if (ext === 'kml') {
        var kt = await readText(st, 12 * 1024 * 1024);
        rows.push({ label: '文件格式', value: 'Keyhole Markup Language（KML）' });
        if (kt && kt.text) { parseKmlText(kt.text).forEach(function (r) { rows.push(r); }); if (kt.truncated) pushRow(rows, '统计范围', '仅前 12 MB 内容'); }
      } else if (ext === 'kmz') {
        rows.push({ label: '文件格式', value: 'KML 压缩包（KMZ）' });
        var kz = await openZip(st, 120 * 1024 * 1024);
        if (kz) {
          var kn = Object.keys(kz.files).filter(function (n) { return !kz.files[n].dir; });
          pushRow(rows, '包内条目', kn.length + ' 个');
          var kname = kn.find(function (n) { return /(^|\/)doc\.kml$/i.test(n); }) || kn.find(function (n) { return /\.kml$/i.test(n); });
          if (kname) { var kxml = await zipText(kz, kname, 12 * 1024 * 1024); parseKmlText(kxml).forEach(function (r) { rows.push(r); }); pushRow(rows, '主文档', kname); }
          var imgs = kn.filter(function (n) { return /\.(png|jpe?g|gif|webp|svg)$/i.test(n); }).length; if (imgs) pushRow(rows, '图标 / 图片', imgs + ' 个');
        }
      } else if (ext === 'gpx') {
        var gx = await readText(st, 8 * 1024 * 1024);
        rows.push({ label: '文件格式', value: 'GPS Exchange Format（GPX）' });
        if (gx && gx.text) parseGpxText(gx.text).forEach(function (r) { rows.push(r); });
      } else if (ext === 'geojson') {
        var gj = await readText(st, 8 * 1024 * 1024);
        rows.push({ label: '文件格式', value: 'GeoJSON 矢量数据' });
        if (gj && gj.text) { parseGeoJsonText(gj.text).forEach(function (r) { rows.push(r); }); if (gj.truncated) pushRow(rows, '统计范围', '仅前 8 MB 内容'); }
      } else if (ext === 'gml') {
        var gm = await readText(st, 8 * 1024 * 1024);
        rows.push({ label: '文件格式', value: 'Geography Markup Language（GML）' });
        if (gm && gm.text) {
          var gs = gm.text;
          var fm = (gs.match(/<(?:\w+:)?featureMember\b/gi) || []).length + (gs.match(/<(?:\w+:)?member\b/gi) || []).length;
          if (fm) pushRow(rows, '要素成员', fm.toLocaleString() + ' 个');
          var srs = /srsName\s*=\s*["']([^"']+)["']/i.exec(gs); if (srs) pushRow(rows, '坐标参考系', srs[1]);
          var pts = (gs.match(/<(?:\w+:)?pos\b/gi) || []).length + (gs.match(/<(?:\w+:)?coordinates\b/gi) || []).length; if (pts) pushRow(rows, '坐标节点', pts.toLocaleString() + ' 个');
          pushRow(rows, 'XML 元素', (gs.match(/<([A-Za-z_][\w:.-]*)\b/g) || []).length.toLocaleString() + ' 个');
        }
      } else if (ext === 'las' || ext === 'laz') {
        var lh = await readBuf(st, 4096);
        rows.push({ label: '文件格式', value: ext === 'laz' ? 'LASzip 压缩点云（LAZ）' : 'LAS 激光雷达点云' });
        if (lh) parseLasInfo(lh).forEach(function (r) { rows.push(r); });
        if (ext === 'laz') pushRow(rows, '读取说明', 'LAZ 预览需先解压；以上为未压缩 LAS 头信息');
        title = '点云属性'; icon = 'i-cad'; kind = 'pointcloud';
      } else if (ext === 'pts' || ext === 'xyz' || ext === 'dat') {
        var tx = await readText(st, 4 * 1024 * 1024);
        rows.push({ label: '文件格式', value: ext === 'dat' ? 'CASS 坐标数据（.dat）' : (ext === 'pts' ? '点云坐标文本（.pts）' : 'XYZ 坐标文本（.xyz）') });
        if (tx && tx.text) { analyzePointsText(tx.text, ext).forEach(function (r) { rows.push(r); }); if (tx.truncated) pushRow(rows, '统计范围', '文件较大，以上为前 4 MB 的统计结果'); }
        title = kind === 'survey' || ext === 'dat' ? '测绘观测属性' : '点云属性'; icon = 'i-cad';
      }
    }
    if (!rows.length) return false;
    section(sections, kind === 'cad' ? 'cad' : (kind === 'pointcloud' || kind === 'survey' ? 'points' : 'geo'), title, icon, rows);
    if (typeof emit === 'function') emit();
    return true;
  }

  /* ============================= 设计与行业格式 ============================= */
  async function collectDesign(sections, st, virtual, emit) {
    var ext = String(st.ext || '').toLowerCase(), rows = [];
    if (!virtual && st.path) {
      if (ext === 'ai' || ext === 'eps') {
        var u = await readBuf(st, 8192);
        if (u) {
          var txt = decodeBytes(u);
          var pdf = /%PDF-(\d\.\d)/.exec(txt);
          if (pdf) {
            rows.push({ label: '文件格式', value: ext === 'ai' ? 'Adobe Illustrator（PDF 兼容）' : 'Encapsulated PostScript（PDF 兼容）' });
            pushRow(rows, '兼容 PDF 版本', 'PDF ' + pdf[1]);
            var aiVer = /%AI(\d+)_?([A-Za-z0-9]*)/.exec(txt); if (aiVer) pushRow(rows, 'Illustrator 版本标识', aiVer[0]);
          } else if (/^%!PS/.test(txt)) {
            rows.push({ label: '文件格式', value: ext === 'ai' ? 'Adobe Illustrator（旧版 PostScript）' : 'Encapsulated PostScript（EPS）' });
            var ps = /%!PS-Adobe-([\d.]+)/.exec(txt); if (ps) pushRow(rows, 'PostScript 版本', ps[1]);
          }
          var bb = /%%BoundingBox:\s*(-?\d+)\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)/.exec(txt);
          if (bb) {
            var bw = Number(bb[3]) - Number(bb[1]), bh = Number(bb[4]) - Number(bb[2]);
            pushRow(rows, '画板边界框', bb[1] + ' ' + bb[2] + ' ' + bb[3] + ' ' + bb[4] + ' pt（' + trimNum(bw * 25.4 / 72, 1) + ' × ' + trimNum(bh * 25.4 / 72, 1) + ' mm）');
          }
          var cre = /%%Creator:\s*(.+)/.exec(txt); if (cre) pushRow(rows, '创建工具', cre[1].trim().slice(0, 80));
          var tit = /%%Title:\s*(.+)/.exec(txt); if (tit) pushRow(rows, '标题', tit[1].trim().slice(0, 100));
        }
      } else if (ext === 'sketch' || ext === 'fig' || ext === 'xd') {
        var zip = await openZip(st, 120 * 1024 * 1024);
        var tool = { sketch: 'Sketch', fig: 'Figma（.fig）', xd: 'Adobe XD' }[ext];
        rows.push({ label: '设计工具', value: tool });
        if (zip) {
          var names = Object.keys(zip.files).filter(function (n) { return !zip.files[n].dir; });
          pushRow(rows, '容器结构', 'ZIP 设计文档，共 ' + names.length + ' 个条目');
          if (ext === 'sketch') {
            var meta = await zipText(zip, 'meta.json', 8 * 1024 * 1024);
            if (meta) {
              try {
                var mj = JSON.parse(meta);
                if (mj.app) pushRow(rows, '应用标识', mj.app);
                if (mj.appVersion) pushRow(rows, '应用版本', mj.appVersion + (mj.build ? '（' + mj.build + '）' : ''));
                if (mj.version) pushRow(rows, '文档格式版本', String(mj.version));
                if (mj.pagesAndArtboards) {
                  var pages = Object.keys(mj.pagesAndArtboards);
                  var arts = 0; pages.forEach(function (p) { var a = mj.pagesAndArtboards[p] && mj.pagesAndArtboards[p].artboards; arts += a ? Object.keys(a).length : 0; });
                  pushRow(rows, '页面 / 画板', pages.length + ' 个页面 · ' + arts + ' 个画板');
                }
              } catch (e) {}
            }
          } else if (ext === 'fig') {
            pushRow(rows, '包内资源', 'canvas.fig ' + (zip.file('canvas.fig') ? '有' : '无') + ' · 缩略图 ' + (zip.file('thumbnail.png') ? '有' : '无') + ' · 元数据 ' + (zip.file('meta.json') ? '有' : '无'));
          } else if (ext === 'xd') {
            var man = await zipText(zip, 'manifest.json', 4 * 1024 * 1024);
            if (man) { var mv = /"version"\s*:\s*"([^"]+)"/.exec(man); if (mv) pushRow(rows, 'XD 清单版本', mv[1]); }
            pushRow(rows, '包内资源', '内嵌预览图 ' + names.filter(function (n) { return /\.(png|jpe?g)$/i.test(n); }).length + ' 张');
          }
        } else pushRow(rows, '容器结构', '未读取到 ZIP 目录（可能不是标准打包设计稿）');
      }
    }
    if (!rows.length) return false;
    section(sections, 'design', '设计稿属性', 'i-image', rows);
    if (typeof emit === 'function') emit();
    return true;
  }
  function parseFitsHeader(u) {
    var rows = [], cards = [];
    if (!u) return rows;
    var first = decodeBytes(u.subarray(0, 80)).trim();
    if (first.indexOf('SIMPLE') !== 0) return rows;
    for (var off = 0; off + 80 <= u.length && cards.length < 400; off += 80) {
      var card = decodeBytes(u.subarray(off, off + 80));
      if (/^END\s*$/.test(card.slice(0, 8))) break;
      cards.push(card);
    }
    var map = {};
    cards.forEach(function (c) {
      var m = /^([A-Z0-9_-]{1,8})\s*=\s*(.*?)(?:\s*\/.*)?$/.exec(c.trim());
      if (!m) return;
      var val = m[2].trim().replace(/^'|'$/g, '').trim();
      if (val !== '' && map[m[1]] == null) map[m[1]] = val;
    });
    var gain = function (k, label) { if (map[k] != null) pushRow(rows, label, map[k]); };
    gain('BITPIX', '位深 BITPIX'); gain('NAXIS', '维度数量');
    if (map.NAXIS1 && map.NAXIS2) pushRow(rows, '图像尺寸', map.NAXIS1 + ' × ' + map.NAXIS2 + ' 像素');
    gain('BSCALE', '像素缩放 BSCALE'); gain('BZERO', '零点 BZERO');
    gain('OBJECT', '观测对象'); gain('INSTRUME', '仪器'); gain('TELESCOP', '望远镜'); gain('OBSERVER', '观测者');
    gain('DATE-OBS', '观测时间'); gain('EXPTIME', '曝光时间（秒）'); gain('ORIGIN', '数据来源'); gain('FILTER', '滤镜');
    pushRow(rows, '头卡数量', cards.length + ' 张');
    return rows;
  }
  function parseNiftiHeader(u) {
    var rows = [];
    if (!u || u.length < 348) return rows;
    var le = u[0] === 0x5c && u[1] === 0x01;
    var dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    var hdr = dv.getInt32(0, le);
    if (hdr !== 348) { le = !le; hdr = dv.getInt32(0, le); }
    if (hdr !== 348) return rows;
    var dim0 = dv.getInt16(40, le), dim = [];
    for (var i = 1; i <= Math.min(4, dim0); i++) dim.push(dv.getInt16(40 + i * 2, le));
    var dt = dv.getInt16(70, le), bp = dv.getInt16(72, le);
    var pix = []; for (var j = 1; j <= Math.min(3, dim0); j++) pix.push(dv.getFloat32(76 + j * 4, le));
    var dmap = { 2: 'uint8', 4: 'int16', 8: 'int32', 16: 'float32', 64: 'float64', 256: 'int8', 512: 'uint16', 768: 'uint32', 1024: 'int64', 1280: 'uint64' };
    pushRow(rows, 'NIfTI 版本', 'NIfTI-1');
    pushRow(rows, '存储字节序', le ? '小端' : '大端');
    if (dim.length) pushRow(rows, '矩阵维度', dim.join(' × ') + (dim.length === 3 ? '（空间三维）' : (dim.length === 4 ? '（三维 + 时间/时相）' : '')));
    pushRow(rows, '数据类型', (dmap[dt] || ('类型 ' + dt)) + (bp ? ' · ' + bp + ' bit' : ''));
    if (pix.length >= 3 && pix[0]) pushRow(rows, '体素大小', trimNum(pix[0], 3) + ' × ' + trimNum(pix[1], 3) + ' × ' + trimNum(pix[2], 3) + ' mm');
    var desc = ascii(u, 148, 80).replace(/\0.*$/, '').trim(); if (desc) pushRow(rows, '描述', desc);
    var slope = dv.getFloat32(112, le), inter = dv.getFloat32(116, le);
    if (slope && (slope !== 1 || inter !== 0)) pushRow(rows, '强度缩放', 'slope ' + slope + ' · inter ' + inter);
    return rows;
  }
  function analyzeGcode(text) {
    var rows = [];
    var lines = String(text || '').split(/\r\n|\r|\n/);
    var g0 = 0, g1 = 0, g2 = 0, g3 = 0, tool = 0, mcount = 0, cmdLines = 0;
    var minx = Infinity, miny = Infinity, minz = Infinity, maxx = -Infinity, maxy = -Infinity, maxz = -Infinity;
    var zs = {}, zCount = 0;
    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].replace(/;.*$/, '').replace(/\(.*?\)/g, '').trim();
      if (!raw) continue;
      if (/\bG0?[01]\b/i.test(raw) || /\bG[23]\b/i.test(raw) || /\bM\d+/i.test(raw) || /\bT\d+/i.test(raw)) cmdLines++;
      if (/\bG0?0\b/i.test(raw)) g0++;
      if (/\bG0?1\b/i.test(raw)) g1++;
      if (/\bG0?2\b/i.test(raw)) g2++;
      if (/\bG0?3\b/i.test(raw)) g3++;
      if (/\bT\d+/i.test(raw)) tool++;
      if (/\bM\d+/i.test(raw)) mcount++;
      var xm = /\bX(-?\d+(?:\.\d+)?)/i.exec(raw), ym = /\bY(-?\d+(?:\.\d+)?)/i.exec(raw), zm = /\bZ(-?\d+(?:\.\d+)?)/i.exec(raw);
      if (xm) { var x = Number(xm[1]); if (x < minx) minx = x; if (x > maxx) maxx = x; }
      if (ym) { var y = Number(ym[1]); if (y < miny) miny = y; if (y > maxy) maxy = y; }
      if (zm) { var z = Number(zm[1]); if (z < minz) minz = z; if (z > maxz) maxz = z; var zk = z.toFixed(3); if (!zs[zk]) { zs[zk] = 1; zCount++; } }
    }
    pushRow(rows, '指令行数', cmdLines.toLocaleString() + ' 行（共 ' + lines.length.toLocaleString() + ' 行）');
    pushRow(rows, '运动指令', 'G0 快速 ' + g0.toLocaleString() + ' · G1 直线 ' + g1.toLocaleString() + ' · G2/G3 圆弧 ' + (g2 + g3).toLocaleString());
    if (tool) pushRow(rows, '换刀指令', tool + ' 次');
    if (mcount) pushRow(rows, 'M 辅助指令', mcount + ' 条');
    if (zCount) pushRow(rows, '加工层高（Z 层数）', zCount + ' 层');
    if (Number.isFinite(minx) && Number.isFinite(maxx)) pushRow(rows, '加工范围 X / Y / Z', trimNum(maxx - minx, 2) + ' × ' + trimNum(maxy - miny, 2) + ' × ' + trimNum(maxz - minz, 2) + '（G-code 单位）');
    return rows;
  }
  function analyzeStepText(text) {
    var rows = [];
    var s = String(text || '');
    var sch = /FILE_SCHEMA\s*\(\s*\(\s*'([^']+)'/i.exec(s);
    if (sch) pushRow(rows, '数据模式', sch[1]);
    var desc = /FILE_DESCRIPTION\s*\(\s*\(\s*'([^']*)'/i.exec(s); if (desc && desc[1].trim()) pushRow(rows, '文件描述', desc[1].trim().slice(0, 100));
    var ents = s.match(/#\d+\s*=\s*[A-Z][A-Z0-9_]*\s*\(/g) || [];
    if (ents.length) {
      var types = {};
      ents.forEach(function (x) { var m = /=\s*([A-Z][A-Z0-9_]*)\s*\(/.exec(x); if (m) types[m[1]] = (types[m[1]] || 0) + 1; });
      pushRow(rows, '实体总数', ents.length.toLocaleString() + ' 个');
      var top = Object.keys(types).sort(function (a, b) { return types[b] - types[a]; }).slice(0, 6).map(function (k) { return k + ' ×' + types[k]; });
      pushRow(rows, '主要实体', top.join(' · '));
    }
    return rows;
  }
  function analyzePdbText(text) {
    var rows = [];
    var s = String(text || '');
    var title = '';
    var tl = s.match(/^TITLE\s+(.+)$/m); if (tl) title = tl[1].trim();
    if (title) pushRow(rows, '结构标题', title.slice(0, 120));
    var atoms = (s.match(/^(?:ATOM|HETATM)\s/gm) || []).length;
    var models = (s.match(/^MODEL\s/gm) || []).length;
    var chains = {}, res = {}, het = 0;
    s.split(/\r?\n/).forEach(function (ln) {
      if (ln.indexOf('HETATM') === 0) het++;
      if (ln.indexOf('ATOM') === 0 || ln.indexOf('HETATM') === 0) {
        var ch = ln.charAt(21).trim() || '-'; chains[ch] = 1;
        var rs = ln.slice(17, 20).trim(); var seq = ln.slice(22, 26).trim(); if (rs || seq) res[ch + ':' + rs + ':' + seq] = 1;
      }
    });
    if (atoms) pushRow(rows, '原子坐标记录', atoms.toLocaleString() + ' 个' + (het ? '（其中 HETATM ' + het + ' 个）' : ''));
    if (Object.keys(res).length) pushRow(rows, '残基', Object.keys(res).length.toLocaleString() + ' 个 · 链 ' + Object.keys(chains).length + ' 条' + (Object.keys(chains).length <= 12 ? '（' + Object.keys(chains).join(', ') + '）' : ''));
    if (models) pushRow(rows, '模型数', models + ' 个');
    var conn = (s.match(/^CONECT\s/gm) || []).length; if (conn) pushRow(rows, '显式化学键', conn.toLocaleString() + ' 条');
    var reso = /^REMARK\s+2\s+RESOLUTION\.\s+([\d.]+)\s+ANGSTROMS/m.exec(s); if (reso) pushRow(rows, '分辨率', reso[1] + ' Å');
    return rows;
  }
  function analyzeMolText(text) {
    var rows = [];
    var s = String(text || '');
    if (s.indexOf('M  END') >= 0) {
      var records = (s.match(/\$\$\$\$/g) || []).length || 1;
      pushRow(rows, '结构格式', 'SDF / MOL（V2000 文本）');
      pushRow(rows, '记录数', records + ' 个分子');
      var v2 = s.indexOf('V2000'), lineStart = s.lastIndexOf('\n', v2) + 1, prevStart = s.lastIndexOf('\n', lineStart - 2) + 1;
      var counts = s.slice(prevStart, lineStart).trim();
      var cm = /^(\d+)\s+(\d+)/.exec(counts);
      if (cm) { pushRow(rows, '首个分子原子 / 键', cm[1] + ' 个原子 · ' + cm[2] + ' 条键'); }
      var nm = (s.split(/\r?\n/)[0] || '').trim(); if (nm && nm.indexOf('M  ') !== 0) pushRow(rows, '首条分子名称', nm.slice(0, 80));
    }
    return rows;
  }
  function parsePcapHeader(u, ext) {
    var rows = [];
    if (!u || u.length < 24) return rows;
    if (ext === 'pcapng' || (u[0] === 0x0a && u[1] === 0x0d && u[2] === 0x0d && u[3] === 0x0a)) {
      pushRow(rows, '抓包格式', 'pcapng（下一代抓包格式）');
      pushRow(rows, '首个数据块', 'SHB 节头（' + hexBytes(u, 0, 4) + '）');
      return rows;
    }
    var magic = hexBytes(u, 0, 4).replace(/ /g, '');
    var le = magic === 'D4C3B2A1' || magic === '4D3CB2A1';
    if (magic !== 'D4C3B2A1' && magic !== 'A1B2C3D4' && magic !== '4D3CB2A1' && magic !== 'A1B23C4D') return rows;
    var dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    var major = dv.getUint16(4, le), minor = dv.getUint16(6, le), snaplen = dv.getUint32(16, le), link = dv.getUint32(20, le);
    var lmap = { 0: 'BSD loopback', 1: 'Ethernet', 101: 'Raw IP', 113: 'Linux cooked (SLL)', 276: 'Linux cooked v2', 105: 'IEEE 802.11' };
    pushRow(rows, '抓包格式', 'pcap（经典格式）');
    pushRow(rows, '格式版本', major + '.' + minor);
    pushRow(rows, '快照长度', snaplen.toLocaleString() + ' 字节');
    pushRow(rows, '链路类型', (lmap[link] || ('类型 ' + link)));
    return rows;
  }
  function collectDomain(ext, kind, text) {
    var rows = [];
    var s = String(text || '');
    if (kind === 'hl7') {
      var segs = s.split(/\r\n|\r|\n/).filter(function (x) { return x.trim(); });
      pushRow(rows, '消息格式', 'HL7 v2 管道分隔消息');
      pushRow(rows, '段数量', segs.length + ' 段');
      var msh = segs.find(function (x) { return x.indexOf('MSH') === 0; });
      if (msh) {
        var f = msh.split('|');
        if (f[8]) pushRow(rows, '消息类型', f[8]);
        if (f[9]) pushRow(rows, '控制 ID', f[9]);
        if (f[10]) pushRow(rows, '处理 ID', f[10]);
        if (f[11]) pushRow(rows, '版本', f[11]);
      }
      var segTypes = {}; segs.forEach(function (x) { var t = x.slice(0, 3); segTypes[t] = (segTypes[t] || 0) + 1; });
      pushRow(rows, '段组成', Object.keys(segTypes).slice(0, 12).map(function (k) { return k + ' ×' + segTypes[k]; }).join(' · '));
      return rows;
    }
    if (kind === 'finance') {
      if (/^OFX|OFXHEADER|<\?OFX/i.test(s) || ext === 'qfx') {
        pushRow(rows, '对账单格式', 'OFX / QFX 金融对账单');
        var tx = (s.match(/<STMTTRN>/gi) || []).length; if (tx) pushRow(rows, '交易笔数', tx.toLocaleString() + ' 笔');
        var cur = /<CURDEF>([^<\r\n]+)/i.exec(s); if (cur) pushRow(rows, '默认币种', cur[1].trim());
        var acct = /<ACCTID>([^<\r\n]+)/i.exec(s); if (acct) pushRow(rows, '账户标识', acct[1].trim().slice(0, 40));
      } else if (ext === 'qif' || /^!Type:/m.test(s)) {
        pushRow(rows, '对账单格式', 'QIF 财务数据');
        var n = (s.match(/^\^/gm) || []).length; if (n) pushRow(rows, '记录数', n.toLocaleString() + ' 条');
        var types = (s.match(/^!Type:(\w+)/gm) || []).slice(0, 5).map(function (x) { return x.replace('!Type:', ''); }); if (types.length) pushRow(rows, '账户类型', types.join(', '));
      } else {
        pushRow(rows, '对账单格式', ext === 'mt942' ? 'SWIFT MT942 日间对账单' : 'SWIFT MT940 客户对账单');
        var stmts = (s.match(/:61:/g) || []).length; if (stmts) pushRow(rows, '交易笔数', stmts.toLocaleString() + ' 笔');
        var acc = /:25:([^\r\n]+)/.exec(s); if (acc) pushRow(rows, '账户标识', acc[1].trim());
        var curm = /:60F:([A-Z])/.exec(s); if (curm) pushRow(rows, '币种', curm[1]);
      }
      return rows;
    }
    if (kind === 'edi') {
      pushRow(rows, '报文格式', /ISA\*/.test(s) ? 'ANSI X12 EDI' : (/UNA|UNB\+/.test(s) ? 'UN/EDIFACT' : 'EDI 业务报文'));
      if (/ISA\*/.test(s)) {
        var isa = /ISA\*([^*]*)\*([^*]*)\*([^*]*)\*([^*]*)\*([^*]*)\*([^*]*)\*([^*]*)\*([^*]*)\*/.exec(s);
        if (isa && isa[8]) pushRow(rows, '发送方 / 接收方', isa[6].trim() + ' → ' + isa[8].trim());
        pushRow(rows, '报文段', ((s.match(/~/g) || []).length || s.split(/\r?\n/).filter(Boolean).length) + ' 段（约）');
      } else if (/UNB\+/.test(s)) {
        var unb = /UNB\+([^+]+)\+([^+]+)/.exec(s); if (unb) pushRow(rows, '发送方 / 接收方', unb[1] + ' → ' + unb[2]);
        pushRow(rows, '报文段', ((s.match(/'/g) || []).length || s.split(/\r?\n/).filter(Boolean).length) + ' 段（约）');
      }
      return rows;
    }
    return rows;
  }
  async function collectSpecial(sections, st, virtual, emit) {
    var ext = String(st.ext || '').toLowerCase(), kind = st.kind || '', rows = [], title = '格式属性', icon = 'i-info';
    if (!virtual && st.path) {
      if (kind === 'fits') {
        var fu = await readBuf(st, 2880 * 6); rows.push({ label: '文件格式', value: 'FITS 科学数据（Flexible Image Transport System）' });
        if (fu) parseFitsHeader(fu).forEach(function (r) { rows.push(r); });
        title = '科学数据属性';
      } else if (kind === 'nifti') {
        rows.push({ label: '文件格式', value: ext === 'nii.gz' || /gz$/.test(ext) ? 'NIfTI-1 压缩脑影像（.nii.gz）' : 'NIfTI-1 脑影像（.nii）' });
        if (ext === 'nii') { var nu = await readBuf(st, 2048); if (nu) parseNiftiHeader(nu).forEach(function (r) { rows.push(r); }); }
        else pushRow(rows, '读取说明', 'gzip 压缩头未在属性页展开；打开预览后由 NIfTI 解析器解压显示');
        title = '影像数据属性';
      } else if (kind === 'dicom') {
        var du = await readBuf(st, 4096);
        rows.push({ label: '文件格式', value: 'DICOM 医学影像（Part 10）' });
        if (du) {
          var hasDim = ascii(du, 128, 4) === 'DICM'; pushRow(rows, 'DICOM 文件头', hasDim ? '包含 128 字节前导 + DICM 标识' : '未发现标准 DICM 标识（可能是原始数据集）');
          var rawLatin = '';
          for (var di = 0; di < du.length; di++) { var db = du[di]; rawLatin += (db >= 32 && db < 127) ? String.fromCharCode(db) : ' '; }
          var ts = /1\.2\.840\.10008\.1\.2(?:\.\d+)*/.exec(rawLatin);
          if (ts) { var tsm = { '1.2.840.10008.1.2': '隐式 VR 小端（未压缩）', '1.2.840.10008.1.2.1': '显式 VR 小端（未压缩）', '1.2.840.10008.1.2.1.99': '显式 VR 小端（Deflate）', '1.2.840.10008.1.2.2': '显式 VR 大端', '1.2.840.10008.1.2.4.50': 'JPEG Baseline', '1.2.840.10008.1.2.4.70': 'JPEG Lossless', '1.2.840.10008.1.2.4.90': 'JPEG 2000 Lossless', '1.2.840.10008.1.2.4.91': 'JPEG 2000' }; pushRow(rows, '传输语法', tsm[ts[0]] || ts[0]); }
        }
        title = '医学影像属性';
      } else if (kind === 'gcode') {
        var gt = await readText(st, 4 * 1024 * 1024); rows.push({ label: '文件格式', value: 'G-code 数控加工路径' });
        if (gt && gt.text) { analyzeGcode(gt.text).forEach(function (r) { rows.push(r); }); if (gt.truncated) pushRow(rows, '统计范围', '仅前 4 MB 内容'); }
        title = '加工路径属性';
      } else if (kind === 'step') {
        var stt = await readText(st, 6 * 1024 * 1024); rows.push({ label: '文件格式', value: ext === 'ifc' ? 'IFC 建筑信息模型（ISO 10303-21）' : 'STEP 产品数据交换（ISO 10303-21）' });
        if (stt && stt.text) { analyzeStepText(stt.text).forEach(function (r) { rows.push(r); }); if (stt.truncated) pushRow(rows, '统计范围', '仅前 6 MB 内容'); }
        title = ext === 'ifc' ? 'BIM 模型属性' : 'STEP 模型属性';
      } else if (kind === 'molecule') {
        var mt = await readText(st, 4 * 1024 * 1024);
        if (ext === 'pdb' || ext === 'ent') { rows.push({ label: '文件格式', value: 'PDB 蛋白质结构数据库文件' }); if (mt && mt.text) analyzePdbText(mt.text).forEach(function (r) { rows.push(r); }); }
        else { if (mt && mt.text) analyzeMolText(mt.text).forEach(function (r) { rows.push(r); }); if (!rows.length) { rows.push({ label: '文件格式', value: 'MOL / SDF 分子结构文本' }); pushRow(rows, '分子记录', ((String(mt && mt.text || '').match(/\$\$\$\$/g) || []).length || 1) + ' 个'); } }
        title = '分子结构属性';
      } else if (kind === 'pcap') {
        var pu = await readBuf(st, 4 * 1024 * 1024); if (pu) parsePcapHeader(pu, ext).forEach(function (r) { rows.push(r); });
        title = '抓包属性';
      } else if (kind === 'hl7' || kind === 'finance' || kind === 'edi') {
        var dt = await readText(st, 3 * 1024 * 1024);
        if (dt && dt.text) { collectDomain(ext, kind, dt.text).forEach(function (r) { rows.push(r); }); if (dt.truncated) pushRow(rows, '统计范围', '仅前 3 MB 内容'); }
        title = kind === 'hl7' ? '医疗消息属性' : (kind === 'finance' ? '金融数据属性' : 'EDI 报文属性');
      }
    }
    if (!rows.length) return false;
    section(sections, kind, title, icon, rows);
    if (typeof emit === 'function') emit();
    return true;
  }

  async function collect(sections, st, virtual, emit) {
    var kind = st.kind || '', ext = String(st.ext || '').toLowerCase();
    if (kind === 'model') return await collectModel(sections, st, virtual, emit);
    if (kind === 'cad' || kind === 'geodata' || kind === 'pointcloud' || kind === 'survey') return await collectGeo(sections, st, virtual, emit);
    if (kind === 'design') return await collectDesign(sections, st, virtual, emit);
    if (kind === 'fits' || kind === 'nifti' || kind === 'dicom' || kind === 'gcode' || kind === 'step' || kind === 'molecule' || kind === 'pcap' || kind === 'hl7' || kind === 'finance' || kind === 'edi') return await collectSpecial(sections, st, virtual, emit);
    return false;
  }

  return {
    collect: collect,
    collectModel: collectModel,
    collectGeo: collectGeo,
    collectDesign: collectDesign,
    collectSpecial: collectSpecial,
    parseDxfText: parseDxfText,
    parseShpHeader: parseShpHeader,
    parseDbfHeader: parseDbfHeader,
    parseKmlText: parseKmlText,
    parseGpxText: parseGpxText,
    parseGeoJsonText: parseGeoJsonText,
    parseLasInfo: parseLasInfo,
    analyzePointsText: analyzePointsText,
    parseModelText: parseModelText,
    parseStlBinary: parseStlBinary,
    parseFitsHeader: parseFitsHeader,
    parseNiftiHeader: parseNiftiHeader,
    analyzeGcode: analyzeGcode,
    analyzeStepText: analyzeStepText,
    parsePcapHeader: parsePcapHeader
  };
});
