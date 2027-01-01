/* 仅在 OMNI_TEST=1 的自动化验收中运行：逐格式打开样本并截图，日志打到主进程 stdout */
(function () {
  const $ = function (s) { return document.querySelector(s); };
  const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function log() {
    try { omni.test.log.apply(null, Array.prototype.map.call(arguments, function (x) { return typeof x === 'string' ? x : JSON.stringify(x); })); } catch (e) {}
  }
  async function shot(name) {
    try { const r = await omni.test.shot(name); if (typeof r === 'string' && r.indexOf('Error') >= 0) log('SHOT_FAIL ' + name + ' ' + r); } catch (e) { log('SHOT_FAIL ' + name + ' ' + e); }
  }

  // 文件 → 等待时间(ms)；顺序经过安排（大致按界面顶栏分类的直观顺序）
  const FILES = [
    ['说明.md', 1100],
    ['笔记.txt', 550],
    ['GBK编码.txt', 550],
    ['数据.json', 550],
    ['server.py', 550],
    ['Dockerfile', 450],
    ['脚本.ts', 600],
    ['录制片段.ts', 1300],
    ['项目周报.docx', 2200],
    ['项目周报.doc', 1500],
    ['简报.rtf', 700],
    ['会议纪要.odt', 900],
    ['产品发布会.pptx', 3200],
    ['产品发布会.ppt', 1000],
    ['销售数据.xlsx', 1500],
    ['销售数据.xls', 900],
    ['employees.csv', 1000],
    ['使用手册.pdf', 3200],
    ['山海之间.epub', 1600],
    ['电子发票样例.ofd', 1500],
    ['书摘.fb2', 950],
    ['photo.jpg', 900],
    ['wide.jpg', 700],
    ['alpha.png', 700],
    ['anim.gif', 700],
    ['pic.webp', 700],
    ['山峦.tga', 850],
    ['像素画.ppm', 850],
    ['动态照片.jpg', 1200],
    ['风景.heic', 3800],
    ['scan.tiff', 1600],
    ['vector.svg', 800],
    ['设计稿.psd', 1600],
    ['DSC_0001.cr2', 1200],
    ['icon.icns', 850],
    ['年度总结.pages', 800],
    ['演示视频.mp4', 1100],
    ['演示视频.webm', 1100],
    ['夜色温柔.mp3', 1200],
    ['NotoSansSC.otf', 1800],
    ['资料包.zip', 1100],
    ['资料包.7z', 1200],
    ['资料包.tar.gz', 1200],
    ['示例应用.apk', 1100],
    ['unknown.bin', 700],
    ['测绘示例.dwg', 2400],
    ['测绘示例.dxf', 1800],
    ['测绘示例.kml', 1400],
    ['测绘示例.kmz', 1400],
    ['轨迹记录.gpx', 1200],
    ['校园地理.geojson', 1200],
    ['规划地块.gml', 1200],
    ['行政区划.shp', 1400],
    ['测量控制点.shp', 1300],
    ['属性表样例.dbf', 1100],
    ['规划范围.prj', 1000],
    ['地形点.dat', 1300],
    ['点云坐标.xyz', 1200],
    ['扫描点云.pts', 1200],
    ['点云样例.las', 1900],
    ['压缩点云.laz', 1000],
    ['漫画示例.cbz', 1600],
    ['漫画示例.cb7', 1800],
    ['山居秋暝.mobi', 1600],
    ['星海漫游.azw3', 1200],
    ['设计稿示例.sketch', 1600],
    ['产品界面.fig', 1400],
    ['移动端原型.xd', 1600],
    ['矢量插画.ai', 2600],
    ['山峦插画.eps', 1600],
    ['星云渐变.qoi', 1200],
    ['落日山峦.hdr', 1500],
    ['地标模型.obj', 1700],
    ['机械零件.stl', 1900],
    ['地形网格.ply', 1900],
    ['徽章模型.3mf', 1800],
    ['宝石模型.gltf', 1800],
    ['星环卫星.glb', 1800]
  ];

  function imgStats(sel) {
    const c = document.querySelector(sel);
    if (!c) return null;
    let ink = -1;
    try {
      const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
      ink = 0;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] > 10 && (d[i] < 242 || d[i + 1] < 242 || d[i + 2] < 242)) ink++;
      }
    } catch (e) { ink = String(e); }
    return { w: c.width, h: c.height, ink: ink };
  }

  async function inspect(name, idx) {
    const body = $('#pvBody');
    const ta = body && body.querySelector('textarea.edit-ta');
    const txt = (((body && body.innerText) || '') + ' ' + (ta ? ta.value : '')).replace(/\s+/g, ' ').trim();
    const loading = !!(body && body.querySelector('.veil'));
    const failed = txt.indexOf('解析失败') >= 0;
    const empty = !!(body && body.children.length === 0);
    log('RESULT ' + (idx != null ? '#' + idx + ' ' : '') + name + ' | chars=' + txt.length + ' | loading=' + loading + ' | failed=' + failed + ' | empty=' + empty + ' | ' + txt.slice(0, 96));
    return { txt: txt, loading: loading, failed: failed, empty: empty };
  }

  async function run() {
    window.addEventListener('error', function (e) { log('WINDOW_ERROR: ' + e.message + ' @' + (e.filename || '') + ':' + e.lineno); });
    window.addEventListener('unhandledrejection', function (e) {
      const r = e.reason;
      if (r && r.cancelled) return;
      log('UNHANDLED_REJECTION: ' + ((r && (r.stack || r.message)) || String(r)));
    });
    const origErr = console.error, origWarn = console.warn;
    console.error = function () { try { log('CONSOLE_ERROR: ' + Array.prototype.map.call(arguments, function (a) { return (a && a.stack) || String(a); }).join(' ')); } catch (e) {} origErr.apply(console, arguments); };
    console.warn = function () { try { log('CONSOLE_WARN: ' + Array.prototype.map.call(arguments, function (a) { return (a && a.stack) || String(a); }).join(' ')); } catch (e) {} origWarn.apply(console, arguments); };

    const qs = new URLSearchParams(location.search);
    const dir = qs.get('dir') || '/home/user/Doubao/chats/38413048027238437/wanyue/test-files';
    log('TEST_START dir=' + dir, 'size=' + JSON.stringify(await omni.test.size()));

    // 1. 目录网格视图
    await OmniUI.navigate(dir);
    await wait(1000);
    await shot('01-folder-grid');
    await inspect('目录');

    // 2. 逐个打开样本文件
    let i = 0;
    const results = [];
    for (const [name, ms] of FILES) {
      i++;
      const tag = String(i).padStart(2, '0');
      await OmniUI.openFileInFolder(dir + '/' + name);
      await wait(ms);
      const r = await inspect(name, i);
      results.push({ name: name, ok: !r.failed && !r.loading && !r.empty && r.txt.length > 0 });
      await shot('f' + tag);
    }
    log('SUMMARY ' + JSON.stringify(results));

    // 2b. 滚动检查：Markdown 底部图片/代码、EPUB 章节插图、PDF 第 2 页
    await OmniUI.openFileInFolder(dir + '/说明.md');
    await wait(900);
    {
      const imgs = Array.prototype.slice.call(document.querySelectorAll('#pvBody img'));
      log('MD_IMGS ' + JSON.stringify(imgs.map(function (im) { return { src: (im.getAttribute('src') || '').slice(0, 40), w: im.naturalWidth, h: im.naturalHeight }; })));
      const sc = document.querySelector('#pvBody .md-wys-wrap, #pvBody .pv-scroll'); if (sc) sc.scrollTop = sc.scrollHeight;
      await wait(500);
      await shot('x01-md-bottom');
    }
    await OmniUI.openFileInFolder(dir + '/山海之间.epub');
    await wait(1200);
    {
      const ch = document.getElementById('epub-ch-1');
      if (ch) ch.scrollIntoView({ block: 'start' });
      await wait(600);
      const imgs = Array.prototype.slice.call(document.querySelectorAll('#pvBody img'));
      log('EPUB_IMGS ' + JSON.stringify(imgs.map(function (im) { return { src: (im.getAttribute('src') || '').slice(0, 30), w: im.naturalWidth, h: im.naturalHeight }; })));
      await shot('x02-epub-image');
    }
    await OmniUI.openFileInFolder(dir + '/使用手册.pdf');
    await wait(2200);
    {
      const p2 = document.querySelector('#pvBody .pdf-page[data-idx="1"]');
      if (p2) p2.scrollIntoView({ block: 'start' }); else { const sc = document.querySelector('#pvBody .pv-scroll'); if (sc) sc.scrollTop = sc.scrollHeight; }
      await wait(1800);
      const stats = Array.prototype.map.call(document.querySelectorAll('#pvBody canvas'), function (c) {
        let dark = -1;
        try {
          const d = c.getContext('2d').getImageData(0, 0, Math.min(c.width, 500), Math.min(c.height, 500)).data;
          dark = 0; for (let i = 0; i < d.length; i += 4) { if (d[i] < 200) dark++; }
        } catch (e) { dark = String(e); }
        return { w: c.width, h: c.height, dark: dark, rendered: c.parentNode ? c.parentNode.dataset.rendered : '', busy: c.parentNode ? c.parentNode.dataset.busy : '' };
      });
      log('PDF_CANVAS_STATS ' + JSON.stringify(stats));
      await wait(1500);
      log('PDF_CANVASES ' + document.querySelectorAll('#pvBody canvas').length);
      await shot('x03-pdf-page2');
    }

    // 3. Live Photo：打开后点击「实况照片」
    await OmniUI.openFileInFolder(dir + '/IMG_2048.JPG');
    await wait(900);
    await inspect('IMG_2048.JPG');
    await shot('l01-live-image');
    const liveBtn = document.querySelector('.live-btn');
    log('LIVE_BTN ' + !!liveBtn);
    if (liveBtn) {
      liveBtn.click();
      await wait(1600);
      const v = document.querySelector('.live-video');
      log('LIVE_VIDEO ' + JSON.stringify(v ? { readyState: v.readyState, duration: v.duration, paused: v.paused, err: v.error ? v.error.code : null, w: v.videoWidth, h: v.videoHeight } : null));
      await shot('l02-live-playing');
      if (v) liveBtn.click();
      await wait(300);
    }

    // 3b. 安卓动态照片：JPEG 尾部内嵌 MP4
    await OmniUI.openFileInFolder(dir + '/动态照片.jpg');
    await wait(1300);
    await inspect('动态照片.jpg');
    const mBtn = document.querySelector('.live-btn');
    log('MOTION_BTN ' + (mBtn ? mBtn.textContent.trim() : 'none'));
    await shot('l03-motion-image');
    if (mBtn) {
      mBtn.click();
      await wait(1600);
      const mv = document.querySelector('.live-video');
      log('MOTION_VIDEO ' + JSON.stringify(mv ? { readyState: mv.readyState, duration: mv.duration, paused: mv.paused, err: mv.error ? mv.error.code : null, w: mv.videoWidth, h: mv.videoHeight } : null));
      await shot('l04-motion-playing');
      if (mv) mBtn.click();
      await wait(300);
    }

    // 3c. 新格式结构检查：OFD / FB2 / 7za 压缩包列表
    await OmniUI.openFileInFolder(dir + '/电子发票样例.ofd');
    await wait(1400);
    log('OFD_CHECK ' + JSON.stringify({
      pages: document.querySelectorAll('#pvBody .ofd-page').length,
      texts: document.querySelectorAll('#pvBody .ofd-text').length,
      imgs: Array.prototype.filter.call(document.querySelectorAll('#pvBody .ofd-img'), function (im) { return im.naturalWidth > 0; }).length,
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await shot('x04-ofd-pages');
    await OmniUI.openFileInFolder(dir + '/书摘.fb2');
    await wait(800);
    log('FB2_CHECK ' + JSON.stringify({
      sections: document.querySelectorAll('#pvBody .fb2-body section').length,
      poems: document.querySelectorAll('#pvBody .fb2-poem').length,
      chars: ((document.querySelector('#pvBody .fb2-body') || {}).innerText || '').length
    }));
    await shot('x05-fb2');
    await OmniUI.openFileInFolder(dir + '/资料包.tar.gz');
    await wait(1200);
    log('TAR_GZ_CHECK ' + JSON.stringify({
      rows: document.querySelectorAll('#pvBody .arch-row:not(.head)').length,
      head: ((document.querySelector('#pvBody') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 180)
    }));
    await OmniUI.openFileInFolder(dir + '/脚本.ts');
    await wait(700);
    log('TS_KIND ' + JSON.stringify((function () {
      const list = OmniUI.state.entries || [];
      const pick = function (n) { const e = list.find(function (x) { return x.name === n; }); return e ? { kind: e.kind, ext: e.ext } : null; };
      return { code: pick('脚本.ts'), video: pick('录制片段.ts') };
    })()));

    // 3d. CAD 与地理测绘格式结构检查
    await OmniUI.openFileInFolder(dir + '/测绘示例.dxf');
    await wait(1500);
    {
      const img = document.querySelector('#pvBody .cad-svg');
      log('CAD_DXF_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .cad-shell'),
        img: !!img,
        imgW: img ? img.naturalWidth : 0,
        imgH: img ? img.naturalHeight : 0,
        layers: document.querySelectorAll('#pvBody .geo-layer').length,
        layerNames: Array.prototype.map.call(document.querySelectorAll('#pvBody .geo-layer-name'), function (e) { return e.textContent; }).slice(0, 8),
        chips: ((document.querySelector('#pvBody .geo-strip') || {}).innerText || '').replace(/\s+/g, ' ').trim().slice(0, 120),
        meta: (document.querySelector('#pvBody .geo-info') || {}).innerText || ''
      }));
      // 切换一个图层，确认 SVG 重新生成
      const cb = document.querySelector('#pvBody [data-cad-layer="0"]');
      if (cb) { cb.click(); await wait(600); }
      log('CAD_DXF_LAYER_TOGGLE ' + JSON.stringify({ checked: cb ? cb.checked : null }));
      await shot('x30-cad-dxf');
    }
    await OmniUI.openFileInFolder(dir + '/测绘示例.dwg');
    await wait(2000);
    {
      const img = document.querySelector('#pvBody .cad-svg');
      const tabs = document.querySelectorAll('#pvBody [data-cad-sheet]');
      log('CAD_DWG_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .cad-shell'),
        imgW: img ? img.naturalWidth : 0,
        imgH: img ? img.naturalHeight : 0,
        tabs: tabs.length,
        layers: document.querySelectorAll('#pvBody .geo-layer').length,
        chips: ((document.querySelector('#pvBody .geo-strip') || {}).innerText || '').replace(/\s+/g, ' ').trim().slice(0, 140)
      }));
      await shot('x31-cad-dwg');
    }
    await OmniUI.openFileInFolder(dir + '/测绘示例.kml');
    await wait(1200);
    log('KML_CHECK ' + JSON.stringify({
      features: document.querySelectorAll('#pvBody .geo-feat-item').length,
      layers: document.querySelectorAll('#pvBody .geo-layer').length,
      hasCanvas: !!document.querySelector('#pvBody .geo-canvas'),
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await shot('x32-kml');
    await OmniUI.openFileInFolder(dir + '/测绘示例.kmz');
    await wait(1200);
    log('KMZ_CHECK ' + JSON.stringify({
      features: document.querySelectorAll('#pvBody .geo-feat-item').length,
      layers: document.querySelectorAll('#pvBody .geo-layer').length,
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await OmniUI.openFileInFolder(dir + '/轨迹记录.gpx');
    await wait(1000);
    log('GPX_CHECK ' + JSON.stringify({
      features: document.querySelectorAll('#pvBody .geo-feat-item').length,
      layers: Array.prototype.map.call(document.querySelectorAll('#pvBody .geo-layer-name'), function (e) { return e.textContent; }),
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await OmniUI.openFileInFolder(dir + '/校园地理.geojson');
    await wait(1000);
    log('GEOJSON_CHECK ' + JSON.stringify({
      features: document.querySelectorAll('#pvBody .geo-feat-item').length,
      layers: Array.prototype.map.call(document.querySelectorAll('#pvBody .geo-layer-name'), function (e) { return e.textContent; }),
      rows: document.querySelectorAll('#pvBody .geo-table tbody tr').length,
      tableHead: ((document.querySelector('#pvBody .geo-table thead') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    {
      const first = document.querySelector('#pvBody .geo-feat-item');
      if (first) { first.click(); await wait(400); }
      log('GEOJSON_SELECT ' + JSON.stringify({
        active: document.querySelectorAll('#pvBody .geo-feat-item.active').length,
        info: ((document.querySelector('#pvBody [data-geo-sel]') || {}).innerText || '').replace(/\s+/g, ' ').trim().slice(0, 160)
      }));
    }
    await shot('x33-geojson');
    await OmniUI.openFileInFolder(dir + '/规划地块.gml');
    await wait(1000);
    log('GML_CHECK ' + JSON.stringify({
      features: document.querySelectorAll('#pvBody .geo-feat-item').length,
      layers: Array.prototype.map.call(document.querySelectorAll('#pvBody .geo-layer-name'), function (e) { return e.textContent; }),
      tableHead: ((document.querySelector('#pvBody .geo-table thead') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await OmniUI.openFileInFolder(dir + '/行政区划.shp');
    await wait(1300);
    log('SHP_CHECK ' + JSON.stringify({
      features: document.querySelectorAll('#pvBody .geo-feat-item').length,
      layerNames: Array.prototype.filter.call(document.querySelectorAll('#pvBody .geo-feat-name'), function (e) { return /A 区|B 区|C 区/.test(e.textContent); }).map(function (e) { return e.textContent; }),
      rows: document.querySelectorAll('#pvBody .geo-table tbody tr').length,
      tableHead: ((document.querySelector('#pvBody .geo-table thead') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await shot('x34-shapefile');
    await OmniUI.openFileInFolder(dir + '/测量控制点.shp');
    await wait(1200);
    log('SHP_POINT_CHECK ' + JSON.stringify({
      features: document.querySelectorAll('#pvBody .geo-feat-item').length,
      first: (document.querySelector('#pvBody .geo-feat-name') || {}).textContent || '',
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await OmniUI.openFileInFolder(dir + '/属性表样例.dbf');
    await wait(1000);
    log('DBF_CHECK ' + JSON.stringify({
      rows: document.querySelectorAll('#pvBody .geo-table tbody tr').length,
      head: ((document.querySelector('#pvBody .geo-table thead') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await OmniUI.openFileInFolder(dir + '/规划范围.prj');
    await wait(900);
    log('PRJ_CHECK ' + JSON.stringify({
      hasCrs: !!document.querySelector('#pvBody .geo-crs-name'),
      name: (document.querySelector('#pvBody .geo-crs-name') || {}).textContent || '',
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await OmniUI.openFileInFolder(dir + '/地形点.dat');
    await wait(1200);
    log('DAT_CHECK ' + JSON.stringify({
      hasCanvas: !!document.querySelector('#pvBody .geo-canvas'),
      rows: document.querySelectorAll('#pvBody .geo-table tbody tr').length,
      firstRow: ((document.querySelector('#pvBody .geo-table tbody tr') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      tableHead: ((document.querySelector('#pvBody .geo-table thead') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await shot('x35-dat');
    await OmniUI.openFileInFolder(dir + '/点云样例.las');
    await wait(1800);
    {
      log('LAS_CHECK ' + JSON.stringify({
        hasCanvas: !!document.querySelector('#pvBody .geo-canvas'),
        classRows: document.querySelectorAll('#pvBody .geo-class-row').length,
        toggle: !!document.querySelector('#pvBody [data-pc-color]'),
        extra: (document.querySelector('#pvExtra') || {}).textContent || '',
        info: (document.querySelector('#pvBody .geo-info') || {}).innerText || ''
      }));
      const tb = document.querySelector('#pvBody [data-pc-color]');
      if (tb) { tb.click(); await wait(500); }
      log('LAS_TOGGLE ' + JSON.stringify({ text: tb ? tb.textContent : '' }));
      await shot('x36-las-class');
    }
    await OmniUI.openFileInFolder(dir + '/压缩点云.laz');
    await wait(900);
    log('LAZ_CARD ' + JSON.stringify({
      hasCard: !!document.querySelector('#pvBody .fb-card'),
      text: ((document.querySelector('#pvBody') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 80)
    }));

    // 3e. 扩展格式：漫画 / Kindle / 设计稿 / QOI / HDR / 3D 模型
    await OmniUI.openFileInFolder(dir + '/漫画示例.cbz');
    await wait(1300);
    {
      const im = document.querySelector('#pvBody .comic-page');
      const firstOk = !!(im && !im.hidden && im.naturalWidth > 0);
      const nb = document.querySelector('#pvBody [data-comic="next"]');
      if (nb) nb.click();
      await wait(900);
      const pageAfter = (document.querySelector('#pvBody .comic-page-input') || {}).value;
      const tb = document.querySelector('#pvBody .comic-hud.tr [data-comic="thumbs"]');
      if (tb) tb.click();
      await wait(700);
      log('COMIC_CBZ_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .comic-shell'),
        firstOk: firstOk, pageAfter: pageAfter,
        thumbs: document.querySelectorAll('#pvBody .comic-thumb').length,
        drawer: !!(document.querySelector('#pvBody .comic-thumbs') || {}).classList && document.querySelector('#pvBody .comic-thumbs').classList.contains('open'),
        img: document.querySelector('#pvBody .comic-page') ? { w: document.querySelector('#pvBody .comic-page').naturalWidth, h: document.querySelector('#pvBody .comic-page').naturalHeight } : null,
        extra: (document.querySelector('#pvExtra') || {}).textContent || ''
      }));
      await shot('x40-comic-cbz');
    }
    await OmniUI.openFileInFolder(dir + '/漫画示例.cb7');
    await wait(1600);
    {
      const im = document.querySelector('#pvBody .comic-page');
      log('COMIC_CB7_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .comic-shell'),
        img: im ? { hidden: im.hidden, w: im.naturalWidth, h: im.naturalHeight } : null,
        total: (document.querySelector('#pvBody .comic-pagetotal') || {}).textContent || '',
        extra: (document.querySelector('#pvExtra') || {}).textContent || ''
      }));
      await shot('x41-comic-cb7');
    }
    await OmniUI.openFileInFolder(dir + '/山居秋暝.mobi');
    await wait(1700);
    {
      const ci = document.querySelector('#pvBody .mobi-cover img');
      const bi = document.querySelector('#pvBody .mobi-body img');
      log('MOBI_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .mobi-shell'),
        title: (document.querySelector('#pvBody .mobi-title') || {}).textContent || '',
        author: (document.querySelector('#pvBody .mobi-author') || {}).textContent || '',
        cover: ci ? { w: ci.naturalWidth, h: ci.naturalHeight } : null,
        bodyImg: bi ? { w: bi.naturalWidth, h: bi.naturalHeight, src: (bi.getAttribute('src') || '').slice(0, 5) } : null,
        bodyChars: ((document.querySelector('#pvBody .mobi-body') || {}).innerText || '').length,
        breakHr: document.querySelectorAll('#pvBody .mobi-break').length,
        paragraphs: document.querySelectorAll('#pvBody .mobi-body p').length,
        extra: (document.querySelector('#pvExtra') || {}).textContent || ''
      }));
      await shot('x42-mobi');
    }
    await OmniUI.openFileInFolder(dir + '/星海漫游.azw3');
    await wait(1200);
    log('AZW3_CHECK ' + JSON.stringify({
      notice: !!document.querySelector('#pvBody .mobi-notice'),
      cover: (function () { const c = document.querySelector('#pvBody .mobi-cover img'); return c ? { w: c.naturalWidth, h: c.naturalHeight } : null; })(),
      text: ((document.querySelector('#pvBody .mobi-notice') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 100)
    }));
    await shot('x43-azw3');

    await OmniUI.openFileInFolder(dir + '/设计稿示例.sketch');
    await wait(1500);
    {
      const pv = document.querySelector('#pvBody .design-canvas img');
      log('SKETCH_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .design-shell'),
        preview: pv ? { w: pv.naturalWidth, h: pv.naturalHeight } : null,
        boards: document.querySelectorAll('#pvBody .design-list-row').length,
        texts: document.querySelectorAll('#pvBody .design-textitem').length,
        sideText: ((document.querySelector('#pvBody .design-side') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 160)
      }));
      await shot('x44-sketch');
    }
    await OmniUI.openFileInFolder(dir + '/产品界面.fig');
    await wait(1300);
    {
      const pv = document.querySelector('#pvBody .design-canvas img');
      log('FIG_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .design-shell'),
        preview: pv ? { w: pv.naturalWidth, h: pv.naturalHeight } : null,
        sideText: ((document.querySelector('#pvBody .design-side') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 130)
      }));
      await shot('x45-fig');
    }
    await OmniUI.openFileInFolder(dir + '/移动端原型.xd');
    await wait(1500);
    {
      const pv = document.querySelector('#pvBody .design-canvas img');
      log('XD_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .design-shell'),
        preview: pv ? { w: pv.naturalWidth, h: pv.naturalHeight } : null,
        boards: document.querySelectorAll('#pvBody .design-list-row').length,
        texts: document.querySelectorAll('#pvBody .design-textitem').length,
        sideText: ((document.querySelector('#pvBody .design-side') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 150)
      }));
      await shot('x46-xd');
    }
    await OmniUI.openFileInFolder(dir + '/矢量插画.ai');
    await wait(2400);
    {
      log('AI_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .design-shell'),
        canvas: imgStats('#pvBody .design-canvas canvas'),
        sideText: ((document.querySelector('#pvBody .design-side') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 150)
      }));
      await shot('x47-ai');
    }
    await OmniUI.openFileInFolder(dir + '/山峦插画.eps');
    await wait(1500);
    {
      log('EPS_CHECK ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .design-shell'),
        canvas: imgStats('#pvBody .design-canvas canvas'),
        sideText: ((document.querySelector('#pvBody .design-side') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 150)
      }));
      await shot('x48-eps');
    }
    await OmniUI.openFileInFolder(dir + '/星云渐变.qoi');
    await wait(1100);
    log('QOI_CHECK ' + JSON.stringify({
      shell: !!document.querySelector('#pvBody .img-stage'),
      canvas: imgStats('#pvBody .img-canvas canvas'),
      chip: ((document.querySelector('#pvBody .img-top-left') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await shot('x49-qoi');
    await OmniUI.openFileInFolder(dir + '/落日山峦.hdr');
    await wait(1400);
    log('HDR_CHECK ' + JSON.stringify({
      shell: !!document.querySelector('#pvBody .img-stage'),
      canvas: imgStats('#pvBody .img-canvas canvas'),
      chips: ((document.querySelector('#pvBody .img-top-left') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
      extra: (document.querySelector('#pvExtra') || {}).textContent || ''
    }));
    await shot('x50-hdr');

    async function modelCheck(name, shotName) {
      await OmniUI.openFileInFolder(dir + '/' + name);
      await wait(1600);
      const c = document.querySelector('#pvBody .model-canvas');
      log('MODEL_CHECK ' + name + ' ' + JSON.stringify({
        shell: !!document.querySelector('#pvBody .model-shell'),
        canvas: imgStats('#pvBody .model-canvas'),
        chips: ((document.querySelector('#pvBody .model-hud.tl') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
        hint: ((document.querySelector('#pvBody .model-hint') || {}).innerText || '').replace(/\s+/g, ' ').trim(),
        extra: (document.querySelector('#pvExtra') || {}).textContent || ''
      }));
      await shot(shotName);
      return c;
    }
    const mcObj = await modelCheck('地标模型.obj', 'x51-model-obj');
    if (mcObj) {
      const wire = document.querySelector('#pvBody [data-m="wire"]');
      if (wire) { wire.click(); await wait(500); log('MODEL_WIRE ' + JSON.stringify({ active: wire.classList.contains('active'), canvas: imgStats('#pvBody .model-canvas') })); }
      await shot('x51b-model-obj-wire');
      const spin = document.querySelector('#pvBody [data-m="spin"]');
      if (spin) { spin.click(); await wait(550); const on = spin.classList.contains('active'); spin.click(); await wait(200); log('MODEL_SPIN ' + JSON.stringify({ spun: on, stopped: !spin.classList.contains('active') })); }
    }
    await modelCheck('机械零件.stl', 'x52-model-stl');
    await modelCheck('地形网格.ply', 'x53-model-ply');
    await modelCheck('徽章模型.3mf', 'x54-model-3mf');
    await modelCheck('宝石模型.gltf', 'x55-model-gltf');
    await modelCheck('星环卫星.glb', 'x56-model-glb');

    // 4. 全屏灯箱
    const st = OmniUI.state;
    const pe = (st.filtered || []).find(function (e) { return e.name === 'photo.jpg'; });
    if (pe) {
      OmniUI.openLightbox(pe);
      await wait(900);
      await shot('u01-lightbox');
      OmniUI.closeLightbox();
      await wait(300);
    } else { log('LIGHTBOX entry not found'); }

    // 5. 列表视图 + 搜索 + 排序
    OmniUI.setView('list');
    await wait(500);
    await shot('u02-list-view');
    OmniUI.setSearch('周报');
    await wait(500);
    await shot('u03-search');
    log('SEARCH_COUNT ' + (st.filtered || []).length);
    OmniUI.setSearch('');
    OmniUI.setView('grid');
    await wait(300);

    // 6. 浅色主题（Markdown + DOCX）
    OmniUI.setTheme('light');
    OmniUI.setSort('name', 'asc');
    await OmniUI.openFileInFolder(dir + '/说明.md');
    await wait(900);
    await shot('u04-light-md');
    await OmniUI.openFileInFolder(dir + '/项目周报.docx');
    await wait(1800);
    await shot('u05-light-docx');
    OmniUI.setTheme('dark');
    await wait(300);

    // 7. 小窗口布局
    omni.test.resize(1120, 700);
    await wait(800);
    await OmniUI.openFileInFolder(dir + '/销售数据.xlsx');
    await wait(1300);
    await shot('u06-small-window');
    omni.test.resize(1480, 940);
    await wait(600);

    // 8b. 多文件打开（虚拟列表）与右键菜单
    await OmniUI.openPaths([dir + '/说明.md', dir + '/photo.jpg', dir + '/项目周报.docx']);
    await wait(1000);
    log('VIRTUAL_COUNT ' + (OmniUI.state.entries || []).length + ' location=' + (OmniUI.state.location && OmniUI.state.location.type));
    await shot('u08-multi-files');
    {
      const it = document.querySelector('#fileList [data-path]');
      if (it) {
        it.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 320, clientY: 320 }));
        await wait(450);
        log('CTX_MENU ' + !document.querySelector('#ctxMenu').classList.contains('hidden'));
        await shot('u09-context-menu');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await wait(250);
      }
    }

    // 8. 首页（最近打开 + 常用位置）与二级「关于星阅」弹窗
    OmniUI.showWelcome(false);
    await wait(700);
    await shot('u07-welcome');
    log('WELCOME_UI ' + JSON.stringify({
      recent: document.querySelectorAll('#wcRecent .wc-file').length,
      places: document.querySelectorAll('#wcPlaces .wc-place').length,
      hasPromo: !!document.querySelector('.wc-stats, .wc-foot, .wc-eyebrow'),
      drop: !!document.querySelector('#wcDrop'),
      emptyHidden: document.querySelector('#wcRecentEmpty').classList.contains('hidden')
    }));
    document.querySelector('#btnUpdates').click();
    await wait(350);
    const setModal = document.querySelector('#updateModal');
    const setTabs = Array.from(document.querySelectorAll('.set-tab[data-set-tab]'));
    log('SETTINGS_MODAL ' + JSON.stringify({
      open: !setModal.classList.contains('hidden'),
      title: (document.querySelector('#updTitle') || {}).textContent,
      tabs: setTabs.map(function (b) { return b.textContent.trim().replace(/\s+/g, ' '); }),
      active: (document.querySelector('.set-tab.active') || {}).dataset,
      height: Math.round(document.querySelector('.set-dialog').getBoundingClientRect().height),
      theme: document.documentElement.getAttribute('data-theme'),
      themeActive: (document.querySelector('#themeSeg button.active') || {}).dataset,
      viewActive: (document.querySelector('#viewSeg button.active') || {}).dataset,
      hasAboutModal: !!document.querySelector('#aboutModal')
    }));
    await shot('u10-settings-appearance');
    document.querySelector('[data-set-tab="system"]').click();
    await wait(600);
    log('SETTINGS_SYSTEM ' + JSON.stringify({
      visible: !document.querySelector('[data-set-page="system"]').classList.contains('hidden'),
      activeTab: (document.querySelector('.set-tab.active') || {}).dataset,
      traySwitches: document.querySelectorAll('[data-tray-setting]').length,
      launchSwitches: document.querySelectorAll('[data-launch-setting]').length,
      launchChecked: (document.querySelector('[data-launch-setting]') || {}).getAttribute ? document.querySelector('[data-launch-setting]').getAttribute('aria-checked') : null,
      dataPath: (document.querySelector('#setDataPath') || {}).textContent,
      footVersion: (document.querySelector('#setFootVersion') || {}).textContent,
      hasOpenDataDir: !!document.querySelector('#setOpenDataDir')
    }));
    // 开机自启动：默认开启；测试环境（Linux）不支持系统启动项时仍保存偏好并提示，再模拟 Windows 支持核对开关与提示
    {
      const lb = document.querySelector('[data-launch-setting]');
      const ln = document.querySelector('#launchNote');
      const st0 = window.OmniUI.launchState();
      log('LAUNCH_DEFAULT ' + JSON.stringify({
        count: document.querySelectorAll('[data-launch-setting]').length,
        aria: lb && lb.getAttribute('aria-checked'),
        pref: st0.pref,
        enabled: st0.enabled,
        supported: st0.supported,
        store: (window.OmniUI.state.store || {}).launchAtLogin,
        noteVisible: !!ln && !ln.classList.contains('hidden'),
        noteText: ((document.querySelector('#launchNoteText') || {}).textContent || '').slice(0, 46)
      }));
      lb.click();
      await wait(360);
      const st1 = window.OmniUI.launchState();
      log('LAUNCH_TOGGLE_OFF ' + JSON.stringify({
        aria: lb.getAttribute('aria-checked'), pref: st1.pref, enabled: st1.enabled,
        store: (window.OmniUI.state.store || {}).launchAtLogin, noteVisible: !ln.classList.contains('hidden')
      }));
      lb.click();
      await wait(360);
      const st2 = window.OmniUI.launchState();
      log('LAUNCH_TOGGLE_ON ' + JSON.stringify({
        aria: lb.getAttribute('aria-checked'), pref: st2.pref, enabled: st2.enabled,
        store: (window.OmniUI.state.store || {}).launchAtLogin
      }));
      const simOn = window.OmniUI.previewLaunchSupport(true, true, true);
      log('LAUNCH_SIM_ON ' + JSON.stringify({
        supported: simOn.supported, pref: simOn.pref, aria: lb.getAttribute('aria-checked'),
        noteVisible: !ln.classList.contains('hidden')
      }));
      await wait(2450);
      await shot('u10-settings-system');
      const simBlocked = window.OmniUI.previewLaunchSupport(true, true, false);
      log('LAUNCH_BLOCKED ' + JSON.stringify({
        noteVisible: !ln.classList.contains('hidden'),
        noteText: ((document.querySelector('#launchNoteText') || {}).textContent || '').slice(0, 48)
      }));
      const simOff = window.OmniUI.previewLaunchSupport(true, true, true);
      await window.OmniUI.refreshLaunchInfo();
      await wait(260);
      log('LAUNCH_RESET ' + JSON.stringify({
        supported: window.OmniUI.launchState().supported,
        pref: window.OmniUI.launchState().pref,
        store: (window.OmniUI.state.store || {}).launchAtLogin,
        aria: lb.getAttribute('aria-checked')
      }));
    }
    document.querySelector('[data-set-tab="update"]').click();
    await wait(280);
    log('SETTINGS_UPDATE ' + JSON.stringify({
      visible: !document.querySelector('[data-set-page="update"]').classList.contains('hidden'),
      currentVer: (document.querySelector('#updCurrentVer') || {}).textContent,
      status: (document.querySelector('#updStatus') || {}).textContent,
      updateSwitches: document.querySelectorAll('[data-upd-setting]').length,
      footerPrivate: (document.querySelector('.set-foot-privacy') || {}).textContent.trim()
    }));
    await shot('u10-settings-update');
    // 模拟长更新公告，验证弹窗撑到上限后内容区可滚动、更新页红点可见
    const restoreUpdate = window.OmniUI.previewUpdate({
      currentVersion: '0.8.1', latestVersion: '0.9.4', hasUpdate: true, status: 'available',
      title: '星阅 AstroRead v0.9.4（预览版）', publishedAt: '2027-01-01T16:00:00.000Z',
      notes: '## 更新公告\n\n### 修复升级显示终端而不是安装程序（v0.9.4）\n\n- 应用内升级改用无终端的 VBScript 计划任务助手，不再弹出 PowerShell 终端窗口。\n- 升级时显示标准 Windows 安装向导，按步骤完成安装后可重新打开星阅；取消安装会恢复旧版本。\n- 云母材质、开机自启动与统一编辑工作台等能力保持不变。\n\n### 说明\n\n- 这是一段用于界面验证的模拟更新公告，目的只是让公告区域足够长，检查内容区滚动与按钮布局是否正常。\n- 当前版本 v0.8.1，新版 v0.9.4。\n- 更新完成后应用会自动重新打开星阅。\n',
      settings: { autoCheck: true, autoDownload: true, autoInstall: true }, platform: 'win32', canInstall: false
    });
    await wait(650);
    {
      const sd = document.querySelector('.set-dialog').getBoundingClientRect();
      const sc = document.querySelector('.set-content');
      log('SETTINGS_UPDATE_AVAILABLE ' + JSON.stringify({
        height: Math.round(sd.height),
        contentClient: sc.clientHeight,
        contentScroll: sc.scrollHeight,
        scrollable: sc.scrollHeight > sc.clientHeight + 1,
        badgeVisible: !document.querySelector('#setUpdateBadge').classList.contains('hidden'),
        newBoxVisible: !document.querySelector('#updNewBox').classList.contains('hidden'),
        downloadVisible: !document.querySelector('#updDownloadBtn').classList.contains('hidden')
      }));
      await shot('u10-settings-update-available');
    }
    restoreUpdate();
    await wait(300);
    // 模拟安装助手未启动的错误态：保留已下载状态并显示「运行安装程序」兜底
    const restoreInstallError = window.OmniUI.previewUpdate({
      currentVersion: '0.8.1', latestVersion: '0.9.4', hasUpdate: true, status: 'downloaded', canInstall: true, platform: 'win32',
      error: '后台安装任务没有启动，已取消本次安装；请重试或点击「运行安装程序」。',
      settings: { autoCheck: true, autoDownload: true, autoInstall: true }
    });
    await wait(300);
    log('UPDATE_INSTALL_FALLBACK ' + JSON.stringify({
      manualInstallerVisible: !document.querySelector('#updInstallerBtn').classList.contains('hidden'),
      hint: (document.querySelector('#updHint') || {}).textContent || ''
    }));
    restoreInstallError();
    await wait(250);
    document.querySelector('[data-set-tab="about"]').click();
    await wait(250);
    log('ABOUT_MODAL ' + JSON.stringify({
      open: !document.querySelector('[data-set-page="about"]').classList.contains('hidden'),
      version: (document.querySelector('#aboutVersion') || {}).textContent
    }));
    await shot('u10-about');
    // 外观页主题联动：切到浅色再切回深色，验证即时生效与选中态
    document.querySelector('[data-set-tab="appearance"]').click();
    await wait(150);
    document.querySelector('#themeSeg [data-theme-choice="light"]').click();
    await wait(260);
    log('SETTINGS_THEME_LIGHT ' + JSON.stringify({
      theme: document.documentElement.getAttribute('data-theme'),
      active: (document.querySelector('#themeSeg button.active') || {}).dataset,
      storeTheme: (window.OmniUI.state.store || {}).theme
    }));
    await shot('u10-settings-appearance-light');
    document.querySelector('#themeSeg [data-theme-choice="system"]').click();
    await wait(220);
    log('SETTINGS_THEME_SYSTEM ' + JSON.stringify({
      theme: document.documentElement.getAttribute('data-theme'),
      active: (document.querySelector('#themeSeg button.active') || {}).dataset,
      storeTheme: (window.OmniUI.state.store || {}).theme
    }));
    document.querySelector('#viewSeg [data-view-choice="list"]').click();
    await wait(220);
    log('SETTINGS_VIEW_LIST ' + JSON.stringify({
      view: window.OmniUI.state.view,
      active: (document.querySelector('#viewSeg button.active') || {}).dataset,
      storeView: (window.OmniUI.state.store || {}).view
    }));
    document.querySelector('#viewSeg [data-view-choice="grid"]').click();
    await wait(220);
    log('SETTINGS_VIEW_GRID ' + JSON.stringify({
      view: window.OmniUI.state.view,
      active: (document.querySelector('#viewSeg button.active') || {}).dataset
    }));
    document.querySelector('#themeSeg [data-theme-choice="dark"]').click();
    await wait(220);
    log('SETTINGS_THEME_DARK ' + JSON.stringify({
      theme: document.documentElement.getAttribute('data-theme'),
      active: (document.querySelector('#themeSeg button.active') || {}).dataset
    }));
    // 最小窗口（1120×700）下打开更新页：弹窗不溢出，内容区可滚动
    omni.test.resize(1120, 700);
    await wait(550);
    document.querySelector('[data-set-tab="update"]').click();
    await wait(550);
    {
      const sd = document.querySelector('.set-dialog').getBoundingClientRect();
      const sc = document.querySelector('.set-content');
      log('SETTINGS_SMALL_WINDOW ' + JSON.stringify({
        dialog: { x: Math.round(sd.x), y: Math.round(sd.y), w: Math.round(sd.width), h: Math.round(sd.height) },
        inViewport: sd.x >= 0 && sd.y >= 0 && sd.right <= window.innerWidth && sd.bottom <= window.innerHeight,
        contentClient: sc.clientHeight,
        contentScroll: sc.scrollHeight,
        scrollable: sc.scrollHeight > sc.clientHeight + 1,
        overflowX: sc.scrollWidth > sc.clientWidth + 1
      }));
      await shot('u10-settings-small-window');
    }
    omni.test.resize(1480, 940);
    await wait(500);
    document.querySelector('#updClose').click();
    await wait(200);

    // 8c2. 窗口材质（云母 Mica）：Linux 测试环境不支持原生云母，断言设置项 / 回退提示，
    // 并模拟支持状态 + 壁纸底图检查浅深两套半透明界面与设置弹窗效果。
    document.querySelector('#btnUpdates').click();
    await wait(320);
    document.querySelector('[data-set-tab="appearance"]').click();
    await wait(220);
    {
      const choices = Array.from(document.querySelectorAll('#materialSeg [data-material-choice]'));
      const micaBtn = document.querySelector('#materialSeg [data-material-choice="mica"]');
      if (micaBtn) micaBtn.click();
      await wait(280);
      const st = window.OmniUI.materialState();
      const note = document.querySelector('#micaNote');
      log('MATERIAL_UNSUPPORTED ' + JSON.stringify({
        count: choices.length,
        labels: choices.map(function (b) { return b.textContent.trim(); }),
        pref: st.pref,
        active: st.active,
        supported: st.supported,
        attr: document.documentElement.getAttribute('data-material'),
        storePref: (window.OmniUI.state.store || {}).windowMaterial,
        noteVisible: !!note && !note.classList.contains('hidden'),
        noteText: ((document.querySelector('#micaNoteText') || {}).textContent || '').slice(0, 60)
      }));
      const noTrans = window.OmniUI.previewMaterialSupport(true, false);
      const noteNoTrans = document.querySelector('#micaNote');
      log('MATERIAL_NO_TRANSPARENCY ' + JSON.stringify({
        active: noTrans.active,
        attr: document.documentElement.getAttribute('data-material'),
        noteVisible: !noteNoTrans.classList.contains('hidden'),
        linkVisible: !document.querySelector('#micaOpenSettings').classList.contains('hidden'),
        noteText: ((document.querySelector('#micaNoteText') || {}).textContent || '').slice(0, 40)
      }));
      window.OmniUI.previewMaterialSupport(true, true);
      const wall = document.createElement('div');
      wall.id = 'micaMockWallpaper';
      const wallDark = 'radial-gradient(900px 620px at 14% 18%,#3346a8 0%,transparent 62%),radial-gradient(980px 680px at 82% 22%,#8b3c9a 0%,transparent 58%),radial-gradient(820px 560px at 56% 92%,#1c7d8f 0%,transparent 62%),linear-gradient(135deg,#101735 0%,#1e2450 44%,#3d1d4f 100%)';
      const wallLight = 'radial-gradient(900px 620px at 14% 18%,#b7d4ff 0%,transparent 62%),radial-gradient(980px 680px at 82% 22%,#ffd3ea 0%,transparent 58%),radial-gradient(820px 560px at 56% 92%,#b7f2e8 0%,transparent 62%),linear-gradient(135deg,#eaf2ff 0%,#f6e9ff 50%,#eafaf5 100%)';
      wall.style.cssText = 'position:fixed;inset:0;z-index:0;pointer-events:none;background:' + wallDark;
      document.body.appendChild(wall);
      document.getElementById('app').style.zIndex = '1';
      await wait(420);
      log('MATERIAL_SIMULATED ' + JSON.stringify({
        active: window.OmniUI.materialState().active,
        attr: document.documentElement.getAttribute('data-material'),
        noteHidden: note.classList.contains('hidden'),
        bodyBg: getComputedStyle(document.body).backgroundColor,
        appBg: getComputedStyle(document.getElementById('app')).backgroundColor,
        panelBg: getComputedStyle(document.querySelector('.panel')).backgroundColor
      }));
      await shot('m01-settings-mica-dark');
      document.documentElement.setAttribute('data-theme', 'light');
      wall.style.background = wallLight;
      await wait(320);
      await shot('m02-settings-mica-light');
      document.documentElement.setAttribute('data-theme', 'dark');
      wall.style.background = wallDark;
      document.querySelector('#updClose').click();
      await wait(280);
      await OmniUI.openFileInFolder(dir + '/说明.md');
      await wait(700);
      await shot('m03-main-mica-dark');
      document.documentElement.setAttribute('data-theme', 'light');
      wall.style.background = wallLight;
      await wait(320);
      await shot('m04-main-mica-light');
      document.documentElement.setAttribute('data-theme', 'dark');
      wall.style.background = wallDark;
      wall.remove();
      document.getElementById('app').style.zIndex = '';
      const solidBtn = document.querySelector('#materialSeg [data-material-choice="solid"]');
      if (solidBtn) solidBtn.click();
      window.OmniUI.previewMaterialSupport(false, true);
      await wait(260);
      log('MATERIAL_RESTORE ' + JSON.stringify({
        pref: window.OmniUI.materialState().pref,
        active: window.OmniUI.materialState().active,
        attr: document.documentElement.getAttribute('data-material'),
        storePref: (window.OmniUI.state.store || {}).windowMaterial
      }));
    }

    // 8d. 编辑与保存回归：文本 / 表格 / 文稿 / 演示 / SVG / 图片 / PDF / ODP（统一使用 _edit/ 副本，避免改动原样本）
    await OmniUI.navigate(dir + '/_edit');
    await wait(450);
    {
      const editFails = [];
      const echeck = function (name, cond) {
        if (!cond) editFails.push(name);
        log('EDIT_CHECK ' + name + ' ' + (cond ? 'ok' : 'FAIL'));
      };
      const openEditFile = async function (name, ms) {
        await OmniUI.openFileInFolder(dir + '/_edit/' + name);
        await wait(ms);
      };
      const fireInput = function (el) { el.dispatchEvent(new Event('input', { bubbles: true })); };
      const readTextFile = async function (rel) { const r = await omni.readText(dir + '/_edit/' + rel); return (r && r.text) || ''; };
      const readZipEntry = async function (rel, entryName) {
        const r = await omni.readBuffer(dir + '/_edit/' + rel);
        const z = await JSZip.loadAsync(new Uint8Array(r.data));
        const f = z.file(entryName);
        return f ? await f.async('string') : '';
      };
      const dirtyVisible = function () {
        const d = document.querySelector('#pvBody [data-dirty]');
        return !!d && !d.classList.contains('hidden');
      };

      // (1) 纯文本
      await openEditFile('笔记.txt', 800);
      {
        const ta = document.querySelector('#pvBody textarea.edit-ta');
        let ok = false;
        if (ta) {
          ta.value = (ta.value || '') + '\n星阅编辑回归 TXT';
          fireInput(ta);
          await wait(150);
          const dv = dirtyVisible();
          await shot('e00-txt-edit');
          const sb = document.querySelector('#pvBody [data-save]');
          if (sb) sb.click();
          await wait(550);
          const txt = await readTextFile('笔记.txt');
          ok = dv && txt.includes('星阅编辑回归 TXT') && sb && sb.disabled;
        }
        echeck('txt-edit-save', ok);
      }

      // (1b) Markdown 所见即所得编辑
      await openEditFile('说明.md', 850);
      {
        let ok = false, detail = {};
        const wys = document.querySelector('#pvBody [data-md-wys]');
        if (wys) {
          const p = document.createElement('p');
          p.textContent = '星阅编辑回归 Markdown';
          wys.appendChild(p);
          fireInput(wys);
          await wait(180);
          const dv = dirtyVisible();
          await shot('e00a-md-edit');
          const sb = document.querySelector('#pvBody [data-save]');
          if (dv && sb) sb.click();
          await wait(600);
          const txt = await readTextFile('说明.md');
          detail = { dirty: dv, hit: txt.includes('星阅编辑回归 Markdown'), disabled: sb && sb.disabled };
          ok = dv && detail.hit && sb && sb.disabled;
        }
        echeck('md-edit-save', ok);
        log('EDIT_DETAIL md ' + JSON.stringify(detail));
      }

      // (1c) HTML 互动预览与源码编辑
      await openEditFile('晨光小站.html', 950);
      {
        let ok = false, detail = {};
        const src = document.querySelector('#pvBody [data-html-src]');
        if (src) {
          const modeBtn = document.querySelector('#pvBody [data-html-mode="source"]');
          if (modeBtn) modeBtn.click();
          await wait(220);
          src.value = src.value.replace('</body>', '    <p id="edited-mark">星阅编辑回归 HTML</p>\n</body>');
          fireInput(src);
          await wait(650);
          const dv = dirtyVisible();
          await shot('e00b-html-edit');
          const sb = document.querySelector('#pvBody [data-save]');
          if (dv && sb) sb.click();
          await wait(650);
          const txt = await readTextFile('晨光小站.html');
          const pvBtn = document.querySelector('#pvBody [data-html-mode="preview"]');
          if (pvBtn) pvBtn.click();
          await wait(700);
          const frame = document.querySelector('#pvBody [data-html-frame]');
          await wait(1100);
          const previewHit = !!(frame && ((frame.dataset && frame.dataset.htmlSource === 'blob' && /^blob:/.test(frame.getAttribute('src') || '')) || String(frame.getAttribute('srcdoc') || frame.srcdoc || '').indexOf('星阅编辑回归 HTML') >= 0));
          await shot('e00c-html-preview');
          detail = { dirty: dv, hit: txt.includes('星阅编辑回归 HTML'), previewHit: previewHit, disabled: sb && sb.disabled };
          ok = dv && detail.hit && previewHit && sb && sb.disabled;
        }
        echeck('html-edit-save', ok);
        log('EDIT_DETAIL html ' + JSON.stringify(detail));
      }

      // (2) CSV 内联表格编辑
      await openEditFile('employees.csv', 1000);
      {
        const editBtn = document.querySelector('#pvBody [data-sh-mode="edit"]');
        if (editBtn) editBtn.click();
        await wait(420);
        const cell = document.querySelector('#pvBody td[data-r="1"][data-c="1"]');
        let ok = false, msg = '';
        if (cell) {
          cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
          await wait(220);
          const inp = document.querySelector('#pvBody [data-sh-cell-input]');
          if (inp && !inp.classList.contains('hidden')) {
            inp.value = '增长部';
            inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
            await wait(380);
          }
          const after = document.querySelector('#pvBody td[data-r="1"][data-c="1"]');
          msg = after ? after.textContent : 'no-cell';
          const dv = dirtyVisible();
          await shot('e01-csv-edit');
          document.documentElement.setAttribute('data-theme', 'light');
          await wait(280);
          await shot('e01b-csv-edit-light');
          document.documentElement.setAttribute('data-theme', 'dark');
          await wait(180);
          const sb = document.querySelector('#pvBody [data-save]');
          if (dv && sb) sb.click();
          await wait(650);
          const txt = await readTextFile('employees.csv');
          ok = !!after && after.textContent === '增长部' && dv && txt.includes('张明,增长部') && txt.includes('UI 设计师, 资深') && sb && sb.disabled;
        }
        echeck('csv-edit-save', ok);
        log('EDIT_DETAIL csv ' + JSON.stringify({ cell: msg }));
      }

      // (3) XLSX 单元格编辑与写回
      await openEditFile('销售数据.xlsx', 1500);
      {
        const eb = document.querySelector('#pvBody [data-sh-mode="edit"]');
        let ok = false, detail = {};
        if (eb) {
          eb.click(); await wait(500);
          const td = document.querySelector('#pvBody td[data-r="3"][data-c="1"]') || document.querySelector('#pvBody td[data-r="2"][data-c="1"]') || document.querySelector('#pvBody td[data-r="1"][data-c="1"]');
          if (td) {
            const r = +td.getAttribute('data-r'), c = +td.getAttribute('data-c');
            td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
            await wait(240);
            const inp = document.querySelector('#pvBody [data-sh-cell-input]');
            if (inp && !inp.classList.contains('hidden')) {
              inp.value = '星阅表格测试';
              inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
              await wait(420);
            }
            const dv = dirtyVisible();
            await shot('e02-xlsx-edit');
            const sb = document.querySelector('#pvBody [data-save]');
            if (dv && sb) sb.click();
            await wait(1100);
            const res = await omni.readBuffer(dir + '/_edit/销售数据.xlsx');
            const wb = XLSX.read(new Uint8Array(res.data), { type: 'array' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            const cell = ws[XLSX.utils.encode_cell({ r: r, c: c })];
            detail = { r: r, c: c, val: cell && cell.v, sheets: wb.SheetNames.length, dirty: dv, disabled: sb && sb.disabled };
            ok = !!cell && String(cell.v) === '星阅表格测试' && dv && sb && sb.disabled === true;
          }
        }
        echeck('xlsx-edit-save', ok);
        log('EDIT_DETAIL xlsx ' + JSON.stringify(detail));
      }

      // (4) DOCX 段落编辑、新增段落、写回与预览
      await openEditFile('项目周报.docx', 2300);
      {
        let ok = false, detail = {};
        const eb = document.querySelector('#pvBody [data-doc-mode="edit"]');
        if (eb) {
          eb.click(); await wait(500);
          let blocks = document.querySelectorAll('#pvBody .doc-block');
          if (blocks.length > 2) {
            blocks[1].textContent = blocks[1].textContent + '（星阅DOCX编辑）';
            fireInput(blocks[1]); await wait(140);
            const addBtn = document.querySelector('#pvBody [data-doc-add]');
            if (addBtn) addBtn.click();
            await wait(280);
            blocks = document.querySelectorAll('#pvBody .doc-block');
            const last = blocks[blocks.length - 1];
            last.textContent = '星阅DOCX新增段落';
            fireInput(last); await wait(180);
            const dv = dirtyVisible();
            await shot('e03-docx-edit');
            const sb = document.querySelector('#pvBody [data-save]');
            if (dv && sb) sb.click();
            await wait(1000);
            const xml = await readZipEntry('项目周报.docx', 'word/document.xml');
            const doc = new DOMParser().parseFromString(xml, 'application/xml');
            const parseErr = doc.getElementsByTagName('parsererror').length > 0;
            const pe = document.querySelector('#pvBody [data-doc-mode="preview"]');
            if (pe) pe.click();
            await wait(1700);
            const pvText = (document.querySelector('#pvBody [data-doc-pv]') || {}).innerText || '';
            detail = { xmlLen: xml.length, parseErr: parseErr, edited: xml.includes('星阅DOCX编辑'), added: xml.includes('星阅DOCX新增段落'), pv: pvText.includes('星阅DOCX新增段落'), dirty: dv, disabled: sb && sb.disabled };
            ok = dv && !parseErr && detail.edited && detail.added && detail.pv && sb && sb.disabled;
          }
        }
        echeck('docx-edit-save', ok);
        log('EDIT_DETAIL docx ' + JSON.stringify(detail));
      }

      // (5) ODT 段落编辑、删除、新增、写回与预览
      await openEditFile('会议纪要.odt', 950);
      {
        let ok = false, detail = {};
        const eb = document.querySelector('#pvBody [data-doc-mode="edit"]');
        if (eb) {
          eb.click(); await wait(420);
          let blocks = document.querySelectorAll('#pvBody .doc-block');
          if (blocks.length > 3) {
            blocks[1].textContent = blocks[1].textContent + '（星阅ODT编辑）';
            fireInput(blocks[1]); await wait(140);
            const delBtn = blocks[0].parentNode.querySelector('.doc-block-del');
            if (delBtn) delBtn.click();
            await wait(220);
            const addBtn = document.querySelector('#pvBody [data-doc-add]');
            if (addBtn) addBtn.click();
            await wait(260);
            blocks = document.querySelectorAll('#pvBody .doc-block');
            const last = blocks[blocks.length - 1];
            last.textContent = '星阅ODT新增段落';
            fireInput(last); await wait(160);
            const dv = dirtyVisible();
            await shot('e04-odt-edit');
            const sb = document.querySelector('#pvBody [data-save]');
            if (dv && sb) sb.click();
            await wait(800);
            const xml = await readZipEntry('会议纪要.odt', 'content.xml');
            const doc = new DOMParser().parseFromString(xml, 'application/xml');
            const parseErr = doc.getElementsByTagName('parsererror').length > 0;
            const pe = document.querySelector('#pvBody [data-doc-mode="preview"]');
            if (pe) pe.click();
            await wait(700);
            const pvText = (document.querySelector('#pvBody [data-doc-pv]') || {}).innerText || '';
            detail = { parseErr: parseErr, edited: xml.includes('星阅ODT编辑'), added: xml.includes('星阅ODT新增段落'), deleted: !xml.includes('项目会议纪要'), pv: pvText.includes('星阅ODT新增段落'), dirty: dv };
            ok = dv && !parseErr && detail.edited && detail.added && detail.deleted && detail.pv;
          }
        }
        echeck('odt-edit-save', ok);
        log('EDIT_DETAIL odt ' + JSON.stringify(detail));
      }

      // (6) PPTX 文字编辑写回
      await openEditFile('产品发布会.pptx', 3300);
      {
        let ok = false, detail = {};
        const eb = document.querySelector('#pvBody [data-ppt-mode="edit"]');
        if (eb) {
          eb.click(); await wait(480);
          const ta = document.querySelector('#pvBody .ppt-text-input');
          if (ta) {
            ta.value = '星阅PPT编辑测试';
            fireInput(ta);
            await wait(180);
            const dv = dirtyVisible();
            await shot('e05-pptx-edit');
            const sb = document.querySelector('#pvBody [data-save]');
            if (dv && sb) sb.click();
            await wait(1500);
            const xml = await readZipEntry('产品发布会.pptx', 'ppt/slides/slide1.xml');
            detail = { dirty: dv, hit: xml.includes('星阅PPT编辑测试'), disabled: sb && sb.disabled };
            ok = dv && detail.hit && sb && sb.disabled;
          }
        }
        echeck('pptx-edit-save', ok);
        log('EDIT_DETAIL pptx ' + JSON.stringify(detail));
      }

      // (7) ODP 文字编辑写回
      await openEditFile('演示文稿样例.odp', 800);
      {
        let ok = false, detail = {};
        const eb = document.querySelector('#pvBody [data-odp-mode="edit"]');
        if (eb) {
          eb.click(); await wait(350);
          const ta = document.querySelector('#pvBody .ppt-text-input');
          if (ta) {
            ta.value = '星阅ODP编辑测试';
            fireInput(ta);
            await wait(160);
            const dv = dirtyVisible();
            await shot('e06-odp-edit');
            const sb = document.querySelector('#pvBody [data-save]');
            if (dv && sb) sb.click();
            await wait(750);
            const xml = await readZipEntry('演示文稿样例.odp', 'content.xml');
            detail = { dirty: dv, hit: xml.includes('星阅ODP编辑测试'), disabled: sb && sb.disabled };
            ok = dv && detail.hit && sb && sb.disabled;
          }
        }
        echeck('odp-edit-save', ok);
        log('EDIT_DETAIL odp ' + JSON.stringify(detail));
      }

      // (7b) RTF 富文本编辑与规范化写回
      await openEditFile('简报.rtf', 900);
      {
        let ok = false, detail = {};
        const root = document.querySelector('#pvBody [data-rtf-wys]');
        if (root) {
          const firstP = root.querySelector('p') || root;
          firstP.textContent = (firstP.textContent || '') + '（星阅RTF编辑）';
          fireInput(root);
          await wait(180);
          const dv = dirtyVisible();
          await shot('e06b-rtf-edit');
          const sb = document.querySelector('#pvBody [data-save]');
          if (dv && sb) sb.click();
          await wait(700);
          const r = await omni.readBuffer(dir + '/_edit/简报.rtf');
          const raw = new TextDecoder('utf-8').decode(new Uint8Array(r.data));
          const decoded = raw.replace(/\\u(-?\d+)\?/g, function (m, n) { let c = parseInt(n, 10); if (c < 0) c += 65536; return String.fromCharCode(c); });
          detail = { dirty: dv, head: raw.slice(0, 6), hit: decoded.includes('星阅RTF编辑'), disabled: sb && sb.disabled };
          ok = dv && raw.indexOf('{\\rtf1') === 0 && detail.hit && sb && sb.disabled;
        }
        echeck('rtf-edit-save', ok);
        log('EDIT_DETAIL rtf ' + JSON.stringify(detail));
      }

      // (8) SVG 源码编辑与实时预览
      await openEditFile('vector.svg', 1000);
      {
        let ok = false, detail = {};
        const img = document.querySelector('#pvBody [data-svg-img]');
        const imgOk = !!img && img.complete && img.naturalWidth > 0;
        const eb = document.querySelector('#pvBody [data-svg-mode="edit"]');
        if (eb) {
          eb.click(); await wait(280);
          const ta = document.querySelector('#pvBody [data-svg-src]');
          if (ta) {
            ta.value = ta.value.replace('<svg ', '<!-- 星阅SVG编辑测试 -->\n<svg ');
            fireInput(ta);
            await wait(220);
            const dv = dirtyVisible();
            await shot('e07-svg-edit');
            const sb = document.querySelector('#pvBody [data-save]');
            if (dv && sb) sb.click();
            await wait(550);
            const txt = await readTextFile('vector.svg');
            detail = { imgOk: imgOk, dirty: dv, hit: txt.includes('星阅SVG编辑测试'), disabled: sb && sb.disabled };
            ok = imgOk && dv && detail.hit && sb && sb.disabled;
          }
        }
        echeck('svg-edit-save', ok);
        log('EDIT_DETAIL svg ' + JSON.stringify(detail));
      }

      // (9) 图片编辑：旋转 + 预设 + 保存写回并重新载入
      await openEditFile('photo.jpg', 1100);
      {
        let ok = false, detail = {};
        const stageImg = document.querySelector('#pvBody .img-canvas img');
        const beforeW = stageImg ? stageImg.naturalWidth : 0, beforeH = stageImg ? stageImg.naturalHeight : 0;
        const eb = document.querySelector('#pvBody .img-toolbar [data-img="edit"]');
        if (eb) {
          eb.click(); await wait(700);
          const layout = document.querySelector('#pvBody .imged-layout');
          const rotBtn = document.querySelector('#pvBody [data-im-rot="90"]');
          const preset = document.querySelector('#pvBody [data-im-preset="vivid"]');
          if (rotBtn) rotBtn.click();
          if (preset) preset.click();
          await wait(450);
          const dv = dirtyVisible();
          await shot('e08-image-edit');
          if (dv) { const sb = document.querySelector('#pvBody [data-save]'); if (sb) sb.click(); }
          await wait(1900);
          const reloaded = document.querySelector('#pvBody .img-canvas img');
          const afterW = reloaded ? reloaded.naturalWidth : 0, afterH = reloaded ? reloaded.naturalHeight : 0;
          detail = { backToStage: !!reloaded, beforeW: beforeW, beforeH: beforeH, afterW: afterW, afterH: afterH, layout: !!layout, dirty: dv };
          ok = !!layout && dv && !!reloaded && beforeW > 0 && afterW === beforeH && afterH === beforeW;
        }
        echeck('image-edit-save', ok);
        log('EDIT_DETAIL image ' + JSON.stringify(detail));
      }

      // (10) PDF 页面整理：旋转 + 删除 + 保存并预览
      await openEditFile('使用手册.pdf', 2500);
      {
        let ok = false, detail = {};
        const eb = document.querySelector('#pvBody [data-pdf="organize"]');
        if (eb) {
          eb.click(); await wait(1000);
          let cards = document.querySelectorAll('#pvBody .pof-card');
          detail.cards0 = cards.length;
          const rot = cards[0] && cards[0].querySelector('[data-pof-act="rotr"]');
          if (rot) { rot.click(); await wait(350); }
          const rotLabel = cards[0] ? (cards[0].querySelector('.pof-rot') || {}).textContent : '';
          const del = cards[1] && cards[1].querySelector('[data-pof-act="del"]');
          if (del) { del.click(); await wait(380); }
          cards = document.querySelectorAll('#pvBody .pof-card');
          detail.cards1 = cards.length;
          const dv = dirtyVisible();
          await shot('e09-pdf-organize');
          if (dv) { const sb = document.querySelector('#pvBody [data-save]'); if (sb) sb.click(); }
          await wait(2100);
          const res = await omni.readBuffer(dir + '/_edit/使用手册.pdf');
          let pages = -1, rotAngle = -1;
          try {
            const out = await PDFLib.PDFDocument.load(new Uint8Array(res.data));
            pages = out.getPageCount();
            rotAngle = out.getPage(0).getRotation().angle;
          } catch (e) { detail.err = String(e && e.message || e); }
          detail.pages = pages; detail.rot = rotAngle; detail.rotLabel = rotLabel; detail.dirty = dv; detail.back = !!document.querySelector('#pvBody .pdf-pages');
          ok = detail.cards0 === 2 && detail.cards1 === 1 && dv && pages === 1 && rotAngle === 90 && detail.back;
        }
        echeck('pdf-organize-save', ok);
        log('EDIT_DETAIL pdf ' + JSON.stringify(detail));
      }

      log('EDIT_FAILED ' + JSON.stringify(editFails));
      results.push({ name: '编辑保存回归（13 项）', ok: editFails.length === 0 });
      // 恢复浅色主题，供后续布局专项截图使用
      try {
        const seg = document.querySelector('#themeSeg [data-theme-choice="light"]');
        if (seg && omni.getStore) { /* 主题在后续布局测试中不强制 */ }
      } catch (e) {}
    }

    // 8c. 三栏折叠、拖到底自动收起、展开条拖出与无级缩放
    await OmniUI.navigate(dir);
    await OmniUI.openFileInFolder(dir + '/说明.md');
    await wait(800);
    {
      const box = function (sel) {
        const el = document.querySelector(sel); const r = el ? el.getBoundingClientRect() : null;
        return r ? { w: Math.round(r.width), vis: !!el && !el.classList.contains('hidden') && r.width > 0 } : null;
      };
      const metric = function () {
        const hint = document.querySelector('#layoutHint');
        return {
          layout: OmniUI.getLayout(),
          shellW: Math.round(document.querySelector('#shell').getBoundingClientRect().width),
          rail: box('#sidebar'), railStrip: box('#railReopen'),
          browser: box('#browser'), browserStrip: box('#browserReopen'),
          preview: box('#preview'), previewStrip: box('#previewReopen'),
          railWide: document.querySelector('#sidebar').classList.contains('rail-wide'),
          splitRail: box('#splitRail'), splitBrowser: box('#splitBrowser'),
          hintVis: !!hint && !hint.classList.contains('hidden'), hintText: hint ? hint.textContent : '',
          will: (document.body.className.match(/will-hide-(rail|browser|preview)/) || [''])[0]
        };
      };
      const layoutFails = [];
      const check = function (name, cond) {
        if (!cond) layoutFails.push(name);
        log('LAYOUT_CHECK ' + name + ' ' + (cond ? 'ok' : 'FAIL'));
      };
      const dragSplit = async function (sel, fromX, toX, shotName) {
        const sp = document.querySelector(sel);
        sp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: fromX, pointerId: 7, button: 0, pointerType: 'mouse' }));
        sp.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: toX, pointerId: 7, pointerType: 'mouse' }));
        await wait(120);
        const mid = metric();
        if (shotName) await shot(shotName);
        sp.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: toX, pointerId: 7, pointerType: 'mouse' }));
        await wait(240);
        return mid;
      };
      const dragStrip = async function (sel, fromX, toX, shotName) {
        const el = document.querySelector(sel);
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: fromX, pointerId: 9, button: 0, pointerType: 'mouse' }));
        document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: toX, pointerId: 9, pointerType: 'mouse' }));
        await wait(120);
        if (shotName) await shot(shotName);
        document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: toX, pointerId: 9, pointerType: 'mouse' }));
        await wait(260);
      };

      const base = metric();
      log('LAYOUT_BASE ' + JSON.stringify(base));
      check('base-all-visible', base.rail.vis && base.browser.vis && base.preview.vis && base.rail.w === 68 && base.browser.w === 412 && base.preview.w === 952);
      const styleSig = function (el) {
        const s = getComputedStyle(el);
        return [s.height, s.width, s.paddingLeft, s.paddingRight, s.borderTopWidth, s.borderTopStyle, s.borderTopColor, s.borderRadius, s.backgroundColor, s.color, s.fontSize, s.fontWeight, s.gap].join('|');
      };
      const iconHref = function (sel) {
        const u = document.querySelector(sel + ' use');
        return u ? (u.getAttribute('href') || u.getAttribute('xlink:href') || '') : '';
      };
      const cBrowser = document.querySelector('#btnCollapseBrowser');
      const cPreview = document.querySelector('#btnCollapsePreview');
      check('collapse-buttons-unified-style', styleSig(cBrowser) === styleSig(cPreview));
      check('collapse-buttons-unified-content', iconHref('#btnCollapseBrowser') === '#i-collapse' && iconHref('#btnCollapsePreview') === '#i-collapse' && iconHref('#btnCollapseRail') === '#i-collapse' && cBrowser.querySelector('.btn-label').textContent.trim() === '收起' && cPreview.querySelector('.btn-label').textContent.trim() === '收起');
      const stripSig = function (sel) {
        const el = document.querySelector(sel), s = getComputedStyle(el);
        return [s.width, s.borderRadius, s.backgroundColor, s.borderTopColor, iconHref(sel)].join('|');
      };
      check('reopen-strips-unified', stripSig('#railReopen') === stripSig('#browserReopen') && stripSig('#browserReopen') === stripSig('#previewReopen') && iconHref('#railReopen') === '#i-expand');
      await shot('l00-layout-base');

      // 导航轨：向左拖到底自动收起，不卡在最小宽度
      await dragSplit('#splitRail', 300, 220, 'l01a-rail-drag-hint');
      log('LAYOUT_DRAG_RAIL_COLLAPSED ' + JSON.stringify(metric()));
      check('rail-drag-collapse', OmniUI.getLayout().railCollapsed === true && metric().railStrip.vis && metric().railStrip.w === 46);
      check('rail-drag-hint-cleared', metric().hintVis === false && metric().will === '');
      await shot('l01-rail-collapsed');
      document.querySelector('#railReopen').click(); await wait(260);
      check('rail-reopen-restores', OmniUI.getLayout().railCollapsed === false && OmniUI.getLayout().railW === 68);

      // 文件列表：向左拖到底自动收起
      const midBrowser = await dragSplit('#splitBrowser', 500, 250, 'l02a-browser-drag-hint');
      log('LAYOUT_DRAG_BROWSER_MID ' + JSON.stringify(midBrowser));
      log('LAYOUT_DRAG_BROWSER_COLLAPSED ' + JSON.stringify(metric()));
      check('browser-drag-hint', midBrowser.hintVis === true && midBrowser.will === 'will-hide-browser' && /隐藏文件列表/.test(midBrowser.hintText));
      check('browser-drag-collapse', OmniUI.getLayout().browserCollapsed === true && metric().browserStrip.vis && metric().browserStrip.w === 46);
      await shot('l02-browser-collapsed');
      document.querySelector('#browserReopen').click(); await wait(260);
      check('browser-reopen-restores', OmniUI.getLayout().browserCollapsed === false && OmniUI.getLayout().browserW === 412);

      // 文件列表右侧分隔条向右拖到底：预览缩到阈值以下自动收起
      const midPreview = await dragSplit('#splitBrowser', 500, 1500, 'l03a-preview-drag-hint');
      log('LAYOUT_DRAG_PREVIEW_MID ' + JSON.stringify(midPreview));
      log('LAYOUT_PREVIEW_COLLAPSED ' + JSON.stringify(metric()));
      check('preview-drag-hint', midPreview.hintVis === true && midPreview.will === 'will-hide-preview' && /隐藏预览/.test(midPreview.hintText));
      check('preview-drag-collapse', OmniUI.getLayout().previewCollapsed === true && metric().previewStrip.vis && metric().previewStrip.w === 46);
      await shot('l03-preview-collapsed');
      document.querySelector('#previewReopen').click(); await wait(300);
      check('preview-reopen-restores', OmniUI.getLayout().previewCollapsed === false && metric().preview.vis && OmniUI.getLayout().browserW === 412);

      // 从右侧隐藏条向左拖出：预览跟着连续展开
      document.querySelector('#btnCollapsePreview').click(); await wait(240);
      await dragStrip('#previewReopen', 1400, 1120, 'l03b-preview-expanded-by-drag');
      const previewDragged = metric();
      log('LAYOUT_PREVIEW_EXPAND_DRAG ' + JSON.stringify(previewDragged));
      check('preview-strip-drag', previewDragged.layout.previewCollapsed === false && previewDragged.preview.vis && previewDragged.preview.w === 326 && previewDragged.layout.browserW === 1038);
      OmniUI.resetPanelWidth('browser'); await wait(260);
      check('browser-reset-after-preview-drag', OmniUI.getLayout().browserW === 412 && metric().preview.w === 952);

      // 从文件列表隐藏条向右拖出
      document.querySelector('#btnCollapseBrowser').click(); await wait(240);
      await dragStrip('#browserReopen', 200, 420, 'l03c-browser-expanded-by-drag');
      const browserDragged = metric();
      log('LAYOUT_BROWSER_EXPAND_DRAG ' + JSON.stringify(browserDragged));
      check('browser-strip-drag', browserDragged.layout.browserCollapsed === false && browserDragged.browser.vis && browserDragged.layout.browserW >= 201 && browserDragged.layout.browserW < 412);
      OmniUI.resetPanelWidth('browser'); await wait(260);

      // 从导航隐藏条向右拖出：拖宽后自动进入文字导航
      document.querySelector('#btnCollapseRail').click(); await wait(240);
      await dragStrip('#railReopen', 200, 310, 'l04-rail-wide');
      const railDragged = metric();
      log('LAYOUT_RAIL_EXPAND_DRAG ' + JSON.stringify(railDragged));
      check('rail-strip-drag', railDragged.layout.railCollapsed === false && railDragged.layout.railW > 68 && railDragged.railWide === true);
      await shot('l04-rail-wide');
      OmniUI.resetPanelWidth('rail'); await wait(260);

      OmniUI.setPanelWidth('rail', 170, { persist: false }); await wait(240);
      log('LAYOUT_RAIL_WIDE ' + JSON.stringify(metric()));
      OmniUI.setPanelWidth('browser', 560, { persist: false }); await wait(240);
      log('LAYOUT_RESIZED ' + JSON.stringify(metric()));
      await shot('l05-resized');
      OmniUI.resetPanelWidth('rail'); OmniUI.resetPanelWidth('browser'); await wait(260);

      // 普通拖动：412 -> 472
      const sp = document.querySelector('#splitBrowser');
      const b0 = Math.round(document.querySelector('#browser').getBoundingClientRect().width);
      sp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 500, pointerId: 7, button: 0, pointerType: 'mouse' }));
      sp.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 560, pointerId: 7, pointerType: 'mouse' }));
      sp.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 560, pointerId: 7, pointerType: 'mouse' }));
      await wait(240);
      log('LAYOUT_DRAG ' + JSON.stringify({ before: b0, after: Math.round(document.querySelector('#browser').getBoundingClientRect().width), layout: OmniUI.getLayout() }));
      check('normal-drag', Math.round(document.querySelector('#browser').getBoundingClientRect().width) === 472);

      // 接口设置到阈值以下也会收起，不再卡在 320
      OmniUI.setPanelWidth('browser', 120, { persist: false }); await wait(240);
      check('api-under-threshold-collapses', OmniUI.getLayout().browserCollapsed === true);
      document.querySelector('#browserReopen').click(); await wait(240);
      OmniUI.resetPanelWidth('browser'); await wait(240);

      OmniUI.setPanelCollapsed('browser', true); await wait(200);
      OmniUI.setPanelCollapsed('preview', true); await wait(200);
      log('LAYOUT_MUTUAL ' + JSON.stringify(metric()));
      check('mutual-exclusion', OmniUI.getLayout().previewCollapsed === true && OmniUI.getLayout().browserCollapsed === false);
      OmniUI.setPanelCollapsed('preview', false); await wait(200);

      omni.test.resize(1120, 700); await wait(700);
      OmniUI.setPanelWidth('rail', 208, { persist: false });
      OmniUI.setPanelWidth('browser', 760, { persist: false }); await wait(300);
      const small = metric();
      log('LAYOUT_SMALL_CLAMP ' + JSON.stringify(small));
      check('small-no-overflow', small.preview.w >= 241 && small.browser.vis && document.querySelector('#shell').scrollWidth <= document.querySelector('#shell').clientWidth + 1);
      await shot('l06-small-resized');
      OmniUI.resetPanelWidth('rail'); OmniUI.resetPanelWidth('browser'); await wait(260);
      omni.test.resize(1480, 940); await wait(500);
      OmniUI.setPanelCollapsed('browser', false); OmniUI.setPanelCollapsed('preview', false); await wait(260);
      log('LAYOUT_RESTORED ' + JSON.stringify(metric()));
      check('restored-default', OmniUI.getLayout().railW === 68 && OmniUI.getLayout().browserW === 412 && metric().preview.w === 952 && metric().rail.vis && metric().browser.vis && metric().preview.vis);

      // 外部入口打开文件（桌面 / 资源管理器 / 二次启动 / 拖放）：左侧导航与文件列表默认折叠，预览铺满；不改写已保存布局
      const storeBeforeExt = await omni.getStore();
      const extOpened = await OmniUI.openPaths([dir + '/说明.md'], { external: true });
      await wait(700);
      const extMetric = metric();
      const storeAfterExt = await omni.getStore();
      log('LAYOUT_EXTERNAL_OPEN ' + JSON.stringify({
        opened: !!extOpened, layout: extMetric.layout, shellW: extMetric.shellW, previewW: extMetric.preview.w,
        railVis: extMetric.rail.vis, browserVis: extMetric.browser.vis, railStrip: extMetric.railStrip, browserStrip: extMetric.browserStrip,
        name: document.querySelector('#pvName').textContent, savedBefore: storeBeforeExt && storeBeforeExt.layout, savedAfter: storeAfterExt && storeAfterExt.layout
      }));
      await shot('l07-external-open-focused');
      check('external-open-file-ok', extOpened === true && document.querySelector('#pvName').textContent === '说明.md' && !!document.querySelector('#pvBody').children.length);
      check('external-open-left-collapsed', extMetric.layout.railCollapsed === true && extMetric.layout.browserCollapsed === true && extMetric.layout.previewCollapsed === false && extMetric.rail.vis === false && extMetric.browser.vis === false && extMetric.railStrip.vis && extMetric.browserStrip.vis);
      check('external-open-preview-fills', extMetric.preview.vis && extMetric.preview.w === extMetric.shellW - 28 - 46 - 46 - 20 && extMetric.preview.w > 1300);
      check('external-open-not-persisted', !!(storeBeforeExt && storeAfterExt) && JSON.stringify(storeBeforeExt.layout) === JSON.stringify(storeAfterExt.layout));
      document.querySelector('#railReopen').click(); await wait(260);
      check('external-open-rail-can-reopen', OmniUI.getLayout().railCollapsed === false && OmniUI.getLayout().browserCollapsed === true && metric().rail.vis && metric().preview.w > 900);
      document.querySelector('#browserReopen').click(); await wait(260);
      check('external-open-browser-can-reopen', OmniUI.getLayout().browserCollapsed === false && metric().browser.vis && metric().preview.vis);
      log('LAYOUT_FAILED ' + JSON.stringify(layoutFails));
      results.push({ name: '三栏布局专项', ok: layoutFails.length === 0 });
    }

    // 9. 汇总行
    log('FAILED_LIST ' + JSON.stringify(results.filter(function (x) { return !x.ok; }).map(function (x) { return x.name; })));
    await wait(200);
    omni.test.done();
  }

  window.OmniTest = { run: run };
})();
