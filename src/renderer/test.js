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
    ['星环卫星.glb', 1800],
    ['招行对账单.ofx', 1100],
    ['日常记账.qif', 1000],
    ['企业流水.mt940', 1000],
    ['检验报告.hl7', 1100],
    ['胸部CT.dcm', 2000],
    ['脑部核磁.nii', 1500],
    ['脑部核磁.nii.gz', 1700],
    ['猎户星云.fits', 1700],
    ['常用药物.sdf', 1700],
    ['蛋白质示例.pdb', 2000],
    ['星形徽章.gcode', 1900],
    ['开发板.gtl', 1700],
    ['示例办公楼.ifc', 1500],
    ['机械支架.step', 1500],
    ['局域网抓包.pcap', 1600],
    ['镜像流量.pcapng', 1600],
    ['采购订单.edi', 1100],
    ['发货通知.edi', 1100]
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
    await wait(1800);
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

    // 3b-2. Live Photo / 动态照片专项：Apple 配对 / HEIC / LIVP，小米、Pixel、OPPO、三星、荣耀、努比亚、魅族、vivo 与内嵌 HEIC
    const liveFails = [];
    async function liveCase(file, c) {
      c = c || {};
      await OmniUI.openFileInFolder(dir + '/' + file);
      const deadline = Date.now() + (c.wait || 2400);
      let btn = null;
      while (Date.now() < deadline) {
        btn = document.querySelector('.live-btn');
        if (btn) break;
        await wait(100);
      }
      await wait(250);
      btn = document.querySelector('.live-btn');
      const labelEl = btn ? btn.querySelector('.live-label') : null;
      const label = labelEl ? labelEl.textContent.trim() : (btn ? btn.textContent.trim() : '');
      const formatEl = document.querySelector('.live-format-chip');
      const format = formatEl ? formatEl.textContent.trim() : '';
      const badge = document.querySelector('#pvBadges .badge.live');
      const badgeText = badge ? badge.textContent.trim() : '';
      let video = null, toolbarOnTop = false, stopped = false;
      if (btn) {
        btn.click();
        await wait(1100);
        const v = document.querySelector('.live-video');
        if (v) {
          video = { readyState: v.readyState, duration: isFinite(v.duration) ? Math.round(v.duration * 100) / 100 : null, paused: v.paused, err: v.error ? v.error.code : null, w: v.videoWidth, h: v.videoHeight };
          const tb = document.querySelector('.img-toolbar');
          if (tb) {
            const r = tb.getBoundingClientRect();
            const topEl = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            toolbarOnTop = !!(topEl && topEl.closest('.img-toolbar'));
          }
          await shot(c.shot || ('live-' + file.replace(/\W+/g, '-').toLowerCase()));
          const v2 = document.querySelector('.live-video');
          if (v2) { v2.click(); await wait(220); }
          stopped = !document.querySelector('.live-video') && !!document.querySelector('.live-btn');
        }
      }
      const ok = !!btn &&
        (!c.label || label.indexOf(c.label) >= 0) &&
        (!c.format || format.indexOf(c.format) >= 0) &&
        !!badge && !!badgeText &&
        (!c.play || !!(video && video.readyState >= 2 && video.err == null && video.w > 0 && toolbarOnTop && stopped));
      const rec = { file: file, label: label, format: format, badge: badgeText, video: video, toolbarOnTop: toolbarOnTop, stopped: stopped, ok: ok };
      log('LIVE_CASE ' + JSON.stringify(rec));
      if (!ok) liveFails.push(rec);
    }
    await liveCase('IMG_E2048.JPG', { label: '苹果实况', format: 'JPG + MOV', play: true, wait: 1600 });
    await liveCase('IMG_3000.HEIC', { label: '苹果实况', format: 'HEIC + MOV', play: true, wait: 5600, shot: 'l05-heic-live-playing' });
    await liveCase('IMG_4000.livp', { label: '苹果实况', format: 'JPG + MOV', play: true, wait: 3200, shot: 'l06-livp-playing' });
    await liveCase('IMG_4001.livp', { label: '苹果实况', format: 'HEIC + MOV', play: true, wait: 5600, shot: 'l06b-livp-heic-playing' });
    await liveCase('动态照片.jpg', { label: 'Android 动态照片', format: 'JPG 内嵌 MP4', play: true });
    await liveCase('MVIMG_20260101_120000.jpg', { label: '小米动态照片', format: 'JPG 内嵌 MP4', play: true, shot: 'l07-xiaomi-playing' });
    await liveCase('PXL_20260101_120000.MP.jpg', { label: 'Pixel 动态照片', format: 'JPG 内嵌 MP4', play: true });
    await liveCase('OPPO_20260101_120000.jpg', { label: 'OPPO 实况', format: 'JPG 内嵌 MP4', play: true, shot: 'l08-oppo-playing' });
    await liveCase('Samsung_20260101_120000.jpg', { label: '三星动态照片', format: 'JPG 内嵌 MP4', play: true, shot: 'l09-samsung-playing' });
    await liveCase('HONOR_20260101_120000.jpg', { label: '荣耀动态照片', format: 'JPG 内嵌 MP4', play: true, shot: 'l10-honor-playing' });
    await liveCase('nubia_20260101_120000.jpg', { label: '努比亚动态照片', format: 'JPG 内嵌 MP4', play: true });
    await liveCase('Meizu_20260101_120000.jpg', { label: '魅族动态照片', format: 'JPG 内嵌 MP4', play: true });
    await liveCase('IMG_LP_20260101_120000.jpg', { label: 'vivo 动态照片', format: 'JPG + MP4', play: true, wait: 1600 });
    await liveCase('PXL_20260101_MP.heic', { label: 'Pixel 动态照片', format: 'HEIC 内嵌 MP4', play: true, wait: 5600, shot: 'l11-heic-embedded-playing' });
    log('LIVE_FAILED ' + JSON.stringify(liveFails.map(function (x) { return x.file; })));
    log('LIVE_FAIL_DETAIL ' + JSON.stringify(liveFails));
    results.push({ name: 'Live Photo 专项', ok: liveFails.length === 0 });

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

    // 3f. 行业格式专项：金融 / 医疗 / 科研影像 / 分子 / 制造 / 电子 / 建筑 / 网络 / 供应链
    const indFails = [];
    const indCheck = function (name, cond, detail) {
      if (!cond) indFails.push(name + (detail ? ': ' + detail : ''));
      log('IND_CHECK ' + name + ' ' + (cond ? 'OK' : 'FAIL') + (detail ? ' ' + detail : ''));
    };
    const iTxt = function () { return ((document.querySelector('#pvBody') || {}).innerText || '').replace(/\s+/g, ' ').trim(); };
    const iExtra = function () { return (document.querySelector('#pvMeta') || {}).textContent || ''; };
    const iShell = function () { return !!document.querySelector('#pvBody .ind-shell'); };

    // 金融对账单 OFX / QIF / MT940
    await OmniUI.openFileInFolder(dir + '/招行对账单.ofx');
    await wait(1100);
    {
      const rowsAll = document.querySelectorAll('#pvBody .ind-fin-table tbody tr').length;
      const txt0 = iTxt();
      indCheck('ofx-shell-rows', iShell() && rowsAll === 12, 'rows=' + rowsAll);
      indCheck('ofx-account', txt0.indexOf('招商银行') >= 0 && txt0.indexOf('12,850.60') >= 0, txt0.slice(0, 80));
      const fb = document.querySelector('#pvBody .ind-toolbar-filters [data-f="in"]');
      if (fb) { fb.click(); await wait(300); }
      const rowsIn = document.querySelectorAll('#pvBody .ind-fin-table tbody tr').length;
      indCheck('ofx-income-filter', rowsIn === 2, 'rowsIn=' + rowsIn);
      log('FIN_OFX_CHECK ' + JSON.stringify({ rowsAll: rowsAll, rowsIn: rowsIn, extra: iExtra(), hero: ((document.querySelector('#pvBody .ind-hero h2') || {}).textContent || '') }));
      await shot('x60-fin-ofx');
    }
    await OmniUI.openFileInFolder(dir + '/日常记账.qif');
    await wait(1000);
    {
      const rowsAll = document.querySelectorAll('#pvBody .ind-fin-table tbody tr').length;
      const txt0 = iTxt();
      const ob = document.querySelector('#pvBody .ind-toolbar-filters [data-f="out"]');
      if (ob) { ob.click(); await wait(300); }
      const rowsOut = document.querySelectorAll('#pvBody .ind-fin-table tbody tr').length;
      indCheck('qif-rows-filter', iShell() && rowsAll === 10 && rowsOut === 8 && txt0.indexOf('食堂午餐') >= 0, 'all=' + rowsAll + ' out=' + rowsOut);
      log('FIN_QIF_CHECK ' + JSON.stringify({ rowsAll: rowsAll, rowsOut: rowsOut, extra: iExtra() }));
      await shot('x61-fin-qif');
    }
    await OmniUI.openFileInFolder(dir + '/企业流水.mt940');
    await wait(1000);
    {
      const rowsAll = document.querySelectorAll('#pvBody .ind-fin-table tbody tr').length;
      const txt0 = iTxt();
      indCheck('mt940-closing', iShell() && rowsAll === 7 && txt0.indexOf('63,841.00') >= 0 && txt0.indexOf('星辰公寓') >= 0, 'rows=' + rowsAll + ' ' + txt0.slice(0, 70));
      log('FIN_MT940_CHECK ' + JSON.stringify({ rowsAll: rowsAll, extra: iExtra() }));
      await shot('x62-fin-mt940');
    }

    // 医疗 HL7 v2 / DICOM
    await OmniUI.openFileInFolder(dir + '/检验报告.hl7');
    await wait(1100);
    {
      const txt0 = iTxt();
      const pat = (document.querySelector('#pvBody .ind-patient-card') || {}).innerText || '';
      const abn = document.querySelectorAll('#pvBody .ind-abn').length;
      indCheck('hl7-patient', iShell() && pat.indexOf('张 伟') >= 0 && pat.indexOf('P20261230001') >= 0, pat.replace(/\s+/g, ' ').slice(0, 80));
      indCheck('hl7-results-charset', txt0.indexOf('C反应蛋白') >= 0 && txt0.indexOf('UNICODE UTF-8') >= 0 && abn === 1, 'abn=' + abn);
      log('HL7_CHECK ' + JSON.stringify({ patient: pat.replace(/\s+/g, ' ').slice(0, 100), abnormal: abn, extra: iExtra() }));
      await shot('x63-hl7');
    }
    await OmniUI.openFileInFolder(dir + '/胸部CT.dcm');
    await wait(2000);
    {
      const st = imgStats('#pvBody .ind-gray-canvas');
      const presets = document.querySelectorAll('#pvBody .ind-preset').length;
      const txt0 = iTxt();
      indCheck('dicom-shell-canvas', iShell() && st && typeof st.ink === 'number' && st.ink > 5000, JSON.stringify(st));
      indCheck('dicom-controls', presets >= 3 && !!document.querySelector('#pvBody .ind-wc') && !!document.querySelector('#pvBody .ind-ww') && !!document.querySelector('#pvBody .ind-auto'), 'presets=' + presets);
      indCheck('dicom-meta', txt0.indexOf('胸部 CT 平扫') >= 0 && txt0.indexOf('512') >= 0 && !!document.querySelector('#pvBody .ind-details'), '');
      // 切到肺窗，画布应重绘
      const lung = document.querySelectorAll('#pvBody .ind-preset')[1];
      if (lung) { lung.click(); await wait(500); }
      log('DICOM_CHECK ' + JSON.stringify({ canvas: st, presets: presets, wc: (document.querySelector('#pvBody .ind-wc-val') || {}).textContent || '', ww: (document.querySelector('#pvBody .ind-ww-val') || {}).textContent || '', extra: iExtra() }));
      await shot('x64-dicom');
    }

    // NIfTI（含 .nii.gz）与 FITS
    async function scanCheck(name, shotName, label, opts) {
      await OmniUI.openFileInFolder(dir + '/' + name);
      await wait(opts.wait || 1600);
      const st0 = imgStats('#pvBody .ind-gray-canvas');
      const sl = document.querySelector('#pvBody .ind-slice');
      const sliceMax = sl ? parseInt(sl.getAttribute('max'), 10) : -1;
      const txt0 = iTxt();
      indCheck(label + '-shell-canvas', iShell() && st0 && typeof st0.ink === 'number' && st0.ink > 3000, JSON.stringify(st0));
      indCheck(label + '-meta-text', txt0.indexOf(opts.expect1) >= 0 && txt0.indexOf(opts.expect2) >= 0, txt0.slice(0, 90));
      let stAfter = null;
      if (sl && sliceMax >= 1) {
        sl.value = Math.floor(sliceMax / 2);
        sl.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(450);
        stAfter = imgStats('#pvBody .ind-gray-canvas');
      }
      if (opts.colormap) {
        const cb = document.querySelector('#pvBody .ind-cmap');
        if (cb) { cb.click(); await wait(400); }
        stAfter = imgStats('#pvBody .ind-gray-canvas');
      }
      indCheck(label + '-slice-count', sliceMax === opts.slices, 'sliceMax=' + sliceMax + ' expect=' + opts.slices);
      indCheck(label + '-interactive', !stAfter || (typeof stAfter.ink === 'number' && stAfter.ink > 1000), JSON.stringify(stAfter));
      log(label.toUpperCase() + '_CHECK ' + JSON.stringify({ canvas: st0, after: stAfter, sliceMax: sliceMax, sliceLabel: (document.querySelector('#pvBody .ind-slice-val') || {}).textContent || '', extra: iExtra() }));
      await shot(shotName);
    }
    await scanCheck('脑部核磁.nii', 'x65-nifti', 'nifti', { slices: 23, expect1: 'NIfTI', expect2: '64×64×24' });
    await scanCheck('脑部核磁.nii.gz', 'x66-nifti-gz', 'niftigz', { slices: 23, expect1: 'gzip', expect2: '脑部核磁.nii.gz' });
    await scanCheck('猎户星云.fits', 'x67-fits', 'fits', { colormap: true, slices: -1, expect1: 'M42 Orion Nebula', expect2: '256×256' });

    // 分子：SDF 多记录 / PDB 真实结构
    await OmniUI.openFileInFolder(dir + '/常用药物.sdf');
    await wait(1700);
    {
      const c0 = imgStats('#pvBody .ind-mol-canvas');
      const recs = document.querySelectorAll('#pvBody .mol-rec').length;
      const hud0 = ((document.querySelector('#pvBody .mol-hud-left') || {}).innerText || '').trim();
      const side0 = ((document.querySelector('#pvBody .ind-mol-side') || {}).innerText || '').replace(/\s+/g, ' ');
      indCheck('sdf-canvas-records', iShell() && c0 && c0.ink > 200 && recs === 2, JSON.stringify(c0) + ' recs=' + recs);
      indCheck('sdf-aspirin', side0.indexOf('C9H8O4') >= 0 && side0.indexOf('阿司匹林') >= 0, side0.slice(0, 90));
      const r2 = document.querySelectorAll('#pvBody .mol-rec')[1];
      if (r2) { r2.click(); await wait(700); }
      const side1 = ((document.querySelector('#pvBody .ind-mol-side') || {}).innerText || '').replace(/\s+/g, ' ');
      const c1 = imgStats('#pvBody .ind-mol-canvas');
      indCheck('sdf-switch-paracetamol', side1.indexOf('C8H9NO2') >= 0 && side1.indexOf('对乙酰氨基酚') >= 0 && c1 && c1.ink > 200, side1.slice(0, 90));
      const sp = document.querySelector('#pvBody .mol-space');
      if (sp) { sp.click(); await wait(450); }
      const spActive = !!(sp && sp.classList.contains('active'));
      const spTxt = ((document.querySelector('#pvBody .mol-hud-mode') || {}).innerText || '').trim();
      log('SDF_CHECK ' + JSON.stringify({ canvas: c0, canvasAfter: c1, records: recs, hud: hud0, spaceActive: spActive, mode: spTxt, extra: iExtra() }));
      await shot('x68-sdf');
    }
    await OmniUI.openFileInFolder(dir + '/蛋白质示例.pdb');
    await wait(2000);
    {
      const c0 = imgStats('#pvBody .ind-mol-canvas');
      const side = ((document.querySelector('#pvBody .ind-mol-side') || {}).innerText || '').replace(/\s+/g, ' ');
      const txt0 = iTxt();
      indCheck('pdb-canvas', iShell() && c0 && c0.ink > 300, JSON.stringify(c0));
      indCheck('pdb-1crn-info', side.indexOf('1CRN') >= 0 && side.indexOf('327') >= 0 && txt0.indexOf('CRAMBIN') >= 0, side.slice(0, 100));
      const sp = document.querySelector('#pvBody .mol-space');
      if (sp) { sp.click(); await wait(500); }
      const c1 = imgStats('#pvBody .ind-mol-canvas');
      log('PDB_CHECK ' + JSON.stringify({ canvas: c0, spaceCanvas: c1, side: side.slice(0, 160), extra: iExtra() }));
      await shot('x69-pdb');
    }

    // G-code 三维路径
    await OmniUI.openFileInFolder(dir + '/星形徽章.gcode');
    await wait(1900);
    {
      const c0 = imgStats('#pvBody .ind-gcode-canvas');
      const rng = document.querySelector('#pvBody .gc-layer-range');
      const rmax = rng ? parseInt(rng.getAttribute('max'), 10) : -1;
      indCheck('gcode-shell-canvas', iShell() && c0 && c0.ink > 500, JSON.stringify(c0));
      indCheck('gcode-layers', rmax === 12, 'max=' + rmax);
      indCheck('gcode-arcs', iTxt().indexOf('G2/G3') >= 0 || iTxt().indexOf('圆弧') >= 0, '');
      let c1 = null, val1 = '';
      if (rng) {
        rng.value = 4;
        rng.dispatchEvent(new Event('input', { bubbles: true }));
        await wait(600);
        c1 = imgStats('#pvBody .ind-gcode-canvas');
        val1 = ((document.querySelector('#pvBody .gc-layer-val') || {}).textContent || '');
      }
      indCheck('gcode-layer-slider', c1 && c1.ink > 100 && c1.ink < c0.ink && val1.indexOf('4 /') === 0, JSON.stringify(c1) + ' ' + val1);
      log('GCODE_CHECK ' + JSON.stringify({ canvas: c0, after: c1, rangeMax: rmax, val1: val1, side: ((document.querySelector('#pvBody .ind-side') || {}).innerText || '').replace(/\s+/g, ' ').slice(0, 140), extra: iExtra() }));
      await shot('x70-gcode');
    }

    // PCB 多层（Gerber + Excellon 同主文件名兄弟加载）
    await OmniUI.openFileInFolder(dir + '/开发板.gtl');
    await wait(1700);
    {
      const c0 = imgStats('#pvBody .ind-pcb-canvas');
      const layerRows = document.querySelectorAll('#pvBody .ind-layer-row').length;
      const names = Array.prototype.map.call(document.querySelectorAll('#pvBody .ind-layer-name'), function (e) { return (e.getAttribute('title') || ''); });
      const checksAll = document.querySelectorAll('#pvBody .pcb-layer-cb:checked').length;
      indCheck('pcb-canvas-layers', iShell() && c0 && c0.ink > 800 && layerRows === 6 && checksAll === 6, JSON.stringify(c0) + ' layers=' + layerRows + ' checked=' + checksAll);
      indCheck('pcb-sibling-names', names.some(function (n) { return /\.gbl$/.test(n); }) && names.some(function (n) { return /\.drl$/.test(n); }) && names.some(function (n) { return /\.gko$/.test(n); }), names.join(','));
      const mainOnly = document.querySelector('#pvBody .pcb-main-only');
      if (mainOnly) { mainOnly.click(); await wait(500); }
      const checksMain = document.querySelectorAll('#pvBody .pcb-layer-cb:checked').length;
      indCheck('pcb-main-only', checksMain === 1, 'checked=' + checksMain);
      const allOn = document.querySelector('#pvBody .pcb-all-on');
      if (allOn) { allOn.click(); await wait(400); }
      const c1 = imgStats('#pvBody .ind-pcb-canvas');
      log('PCB_CHECK ' + JSON.stringify({ canvas: c0, allCanvas: c1, layers: layerRows, names: names, extra: iExtra(), checkedMainOnly: checksMain }));
      await shot('x71-pcb');
    }

    // IFC 建筑 BIM / STEP 机械模型
    await OmniUI.openFileInFolder(dir + '/示例办公楼.ifc');
    await wait(1600);
    {
      const txt0 = iTxt();
      const storeys = document.querySelectorAll('#pvBody .ind-storey-row').length;
      const storeyText = ((document.querySelector('#pvBody .ind-storeys, #pvBody .ind-panel') || {}).innerText || '');
      indCheck('ifc-shell', iShell() && txt0.indexOf('星阅办公楼') >= 0 && txt0.indexOf('IFC4') >= 0, txt0.slice(0, 80));
      indCheck('ifc-storeys', storeys === 3 && txt0.indexOf('一层') >= 0 && txt0.indexOf('7.2 m') >= 0, 'storeys=' + storeys);
      indCheck('ifc-elements-props', txt0.indexOf('58 个构件') >= 0 && txt0.indexOf('Pset_WallCommon') >= 0 && txt0.indexOf('防火等级') >= 0 && txt0.indexOf('A级') >= 0, '');
      indCheck('ifc-mep-furniture', txt0.indexOf('机电与管线 MEP') >= 0 && txt0.indexOf('家具与设备') >= 0 && txt0.indexOf('IFCLIGHTFIXTURE') >= 0, '');
      log('IFC_CHECK ' + JSON.stringify({ storeys: storeys, extra: iExtra(), stats: Array.prototype.map.call(document.querySelectorAll('#pvBody .ind-stat'), function (e) { return e.innerText.replace(/\s+/g, ' '); }) }));
      await shot('x72-ifc');
    }
    await OmniUI.openFileInFolder(dir + '/机械支架.step');
    await wait(1600);
    {
      const txt0 = iTxt();
      indCheck('step-shell', iShell() && txt0.indexOf('BRK-2026-001') >= 0 && txt0.indexOf('机械支架') >= 0, txt0.slice(0, 80));
      indCheck('step-geometry', txt0.indexOf('120 × 80 × 12') >= 0 && txt0.indexOf('ADVANCED_FACE') >= 0 && txt0.indexOf('CARTESIAN_POINT') >= 0, '');
      indCheck('step-boundary-note', txt0.indexOf('不重建 B-Rep') >= 0, '');
      log('STEP_CHECK ' + JSON.stringify({ extra: iExtra(), stats: Array.prototype.map.call(document.querySelectorAll('#pvBody .ind-stat'), function (e) { return e.innerText.replace(/\s+/g, ' '); }) }));
      await shot('x73-step');
    }

    // 网络抓包 pcap / pcapng
    async function pcapCheck(name, shotName, label, expectCount) {
      await OmniUI.openFileInFolder(dir + '/' + name);
      await wait(1600);
      const rows0 = document.querySelectorAll('#pvBody .ind-packet-row').length;
      const protoText = ((document.querySelectorAll('#pvBody .ind-panel')[0] || {}).innerText || '').replace(/\s+/g, ' ');
      const detail0 = ((document.querySelector('#pvBody .ind-pkt-detail') || {}).innerText || '').replace(/\s+/g, ' ');
      indCheck(label + '-packets', iShell() && rows0 === expectCount, 'rows=' + rows0 + ' expect=' + expectCount);
      indCheck(label + '-detail', detail0.length > 40 && detail0.indexOf('Ethernet') >= 0 && detail0.indexOf('ARP') >= 0, detail0.slice(0, 70));
      indCheck(label + '-protocols', protoText.indexOf('DNS') >= 0 && protoText.indexOf('HTTP') >= 0 && protoText.indexOf('TLS') >= 0 && protoText.indexOf('ARP') >= 0, '');
      // 按 HTTP 过滤并选中第一行
      const hf = document.querySelector('#pvBody .ind-pkt-filters [data-f="HTTP"]');
      if (hf) { hf.click(); await wait(450); }
      const rowsHttp = document.querySelectorAll('#pvBody .ind-packet-row').length;
      const detailHttp = ((document.querySelector('#pvBody .ind-pkt-detail') || {}).innerText || '').replace(/\s+/g, ' ');
      indCheck(label + '-http-filter', rowsHttp === 5 && /HTTP|GET|POST/.test(detailHttp), 'rowsHttp=' + rowsHttp + ' ' + detailHttp.slice(0, 50));
      log(label.toUpperCase() + '_CHECK ' + JSON.stringify({ rowsAll: rows0, rowsHttp: rowsHttp, detail: detail0.slice(0, 120), extra: iExtra() }));
      await shot(shotName);
    }
    await pcapCheck('局域网抓包.pcap', 'x74-pcap', 'pcap', 27);
    await pcapCheck('镜像流量.pcapng', 'x75-pcapng', 'pcapng', 27);

    // 供应链 EDI：X12 850 / EDIFACT ORDERS
    await OmniUI.openFileInFolder(dir + '/采购订单.edi');
    await wait(1100);
    {
      const txt0 = iTxt();
      indCheck('edi-x12-shell', iShell() && txt0.indexOf('X12') >= 0 && txt0.indexOf('850') >= 0 && txt0.indexOf('PO20261231001') >= 0, txt0.slice(0, 80));
      indCheck('edi-x12-items', txt0.indexOf('星阅科技有限公司') >= 0 && txt0.indexOf('ASTRO-CHIP-01') >= 0 && txt0.indexOf('4,341.00') >= 0 && txt0.indexOf('35') >= 0, '');
      indCheck('edi-x12-segments', txt0.indexOf('ISA') >= 0 && txt0.indexOf('PO1') >= 0 && txt0.indexOf('CTT') >= 0, '');
      log('EDI_X12_CHECK ' + JSON.stringify({ extra: iExtra(), stats: Array.prototype.map.call(document.querySelectorAll('#pvBody .ind-stat'), function (e) { return e.innerText.replace(/\s+/g, ' '); }) }));
      await shot('x76-edi-x12');
    }
    await OmniUI.openFileInFolder(dir + '/发货通知.edi');
    await wait(1100);
    {
      const txt0 = iTxt();
      indCheck('edi-edifact-shell', iShell() && txt0.indexOf('EDIFACT') >= 0 && txt0.indexOf('ORDERS') >= 0 && txt0.indexOf('PO20261231002') >= 0, txt0.slice(0, 80));
      indCheck('edi-edifact-items', txt0.indexOf('星辰电子元件有限公司') >= 0 && txt0.indexOf('ASTRO-CHIP-02') >= 0 && txt0.indexOf('SENSOR-TEMP-01') >= 0 && txt0.indexOf('2,602.00') >= 0, '');
      indCheck('edi-edifact-segments', txt0.indexOf('UNB') >= 0 && txt0.indexOf('LIN') >= 0 && txt0.indexOf('MOA') >= 0, '');
      log('EDI_EDIFACT_CHECK ' + JSON.stringify({ extra: iExtra(), stats: Array.prototype.map.call(document.querySelectorAll('#pvBody .ind-stat'), function (e) { return e.innerText.replace(/\s+/g, ' '); }) }));
      await shot('x77-edi-edifact');
    }
    results.push({ name: '行业格式专项', ok: indFails.length === 0 });
    log('INDUSTRY_FAILS ' + JSON.stringify(indFails));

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
      currentVersion: '0.8.1', latestVersion: '0.10.0', hasUpdate: true, status: 'available',
      title: '星阅 AstroRead v0.10.0（预览版）', publishedAt: '2027-01-01T16:00:00.000Z',
      notes: '## 更新公告\n\n### 新增 11 个行业文件格式（v0.10.0）\n\n- 金融：OFX / QFX / QIF / MT940 / MT942 对账单，账户信息、收支统计与可筛选交易明细。\n- 医疗：HL7 v2 检验消息、DICOM 医学影像窗宽窗位预览、NIfTI（含 .nii.gz）轴位切片。\n- 科研：FITS 天文图像与头卡、SDF / MOL 分子、PDB 蛋白质三维球棍模型。\n- 制造与电子：G-code 三维路径、Gerber RS-274X 多层 PCB、Excellon 钻孔。\n- 建筑与机械：IFC4 楼层 / 构件 / 属性集、STEP AP 实体与包围盒。\n- 网络与供应链：pcap / pcapng 抓包分析、X12 与 EDIFACT 商务报文。\n\n### 说明\n\n- 这是一段用于界面验证的模拟更新公告，目的只是让公告区域足够长，检查内容区滚动与按钮布局是否正常。\n- 当前版本 v0.8.1，新版 v0.10.0。\n- 更新完成后应用会自动重新打开星阅。\n',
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
      currentVersion: '0.8.1', latestVersion: '0.10.0', hasUpdate: true, status: 'downloaded', canInstall: true, platform: 'win32',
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
        if (window.OmniLibs && !window.JSZip) await window.OmniLibs.load('jszip');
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


      // (13) HTML 元素检查面板：标签、属性、计算样式、盒模型、DOM 路径
      await openEditFile('晨光小站.html', 1000);
      {
        let ok = false, detail = {};
        const inspectBtn = document.querySelector('#pvBody [data-html-mode="inspect"]');
        if (inspectBtn) {
          inspectBtn.click();
          let ready = false;
          for (let k = 0; k < 30 && !ready; k++) {
            await wait(150);
            const sh = document.querySelector('#pvBody .html-edit-shell');
            if (sh && sh.dataset.inspectReady === '1') ready = true;
          }
          const frame = document.querySelector('#pvBody [data-html-frame]');
          try { if (frame) frame.contentWindow.postMessage({ source: 'astro-inspect-host', action: 'selectSelector', selector: 'h1' }, '*'); } catch (e) {}
          await wait(650);
          const tagEl = document.querySelector('#pvBody .insp-tag');
          const panelText = (document.querySelector('#pvBody [data-insp-body]') || {}).innerText || '';
          const bm = document.querySelector('#pvBody .bm-margin');
          const pathBtns = document.querySelectorAll('#pvBody .insp-path button');
          await shot('e00d-html-inspect');
          const shell = document.querySelector('#pvBody .html-edit-shell');
          detail = { ready: ready, tag: tagEl && tagEl.textContent, bm: !!bm, path: pathBtns.length, len: panelText.length };
          ok = ready && !!shell && shell.classList.contains('inspecting') && !!tagEl && /h1/i.test(tagEl.textContent) && !!bm && panelText.indexOf('DOM 路径') >= 0 && panelText.indexOf('display') >= 0 && pathBtns.length >= 2;
          const pvBtn = document.querySelector('#pvBody [data-html-mode="preview"]');
          if (pvBtn) { pvBtn.click(); await wait(500); }
        }
        echeck('html-inspector', ok);
        log('EDIT_DETAIL html-inspector ' + JSON.stringify(detail));
      }

      // (14) 行业文本格式通用源码编辑：KML
      await openEditFile('测绘示例.kml', 1100);
      {
        let ok = false, detail = {};
        const eb = document.querySelector('#pvBody [data-src-edit]');
        if (eb) {
          eb.click();
          await wait(600);
          const ta = document.querySelector('#pvBody .src-edit-host textarea');
          if (ta) {
            const before = ta.value;
            ta.value = before.indexOf('</kml>') >= 0 ? before.replace('</kml>', '<!-- astro-source-edit -->\n</kml>') : (before + '\n<!-- astro-source-edit -->');
            fireInput(ta);
            await wait(180);
            const dv = dirtyVisible();
            await shot('e10-kml-source-edit');
            const sb = document.querySelector('#pvBody [data-save]');
            if (dv && sb) sb.click();
            await wait(1500);
            const txt = await readTextFile('测绘示例.kml');
            const backStrip = document.querySelector('#pvBody .src-edit-strip [data-src-edit]');
            const editorGone = !document.querySelector('#pvBody .src-edit-host');
            detail = { dirty: dv, hit: txt.indexOf('astro-source-edit') >= 0, backStrip: !!backStrip, editorGone: editorGone };
            ok = dv && detail.hit && detail.backStrip && editorGone;
          }
        }
        echeck('kml-source-edit', ok);
        log('EDIT_DETAIL kml-source ' + JSON.stringify(detail));
      }

      // (15) WPS 文字 .wps（OOXML zip）：双击预览段落跳转编辑并原地写回
      await openEditFile('项目周报副本.wps', 1800);
      {
        let ok = false, detail = {};
        const pv = document.querySelector('#pvBody [data-doc-preview]');
        let clicked = false;
        if (pv) {
          const p = Array.prototype.slice.call(pv.querySelectorAll('p')).filter(function (x) { return (x.textContent || '').trim().length >= 6; })[0];
          if (p) { p.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); clicked = true; await wait(700); }
        }
        const editPane = document.querySelector('#pvBody [data-doc-edit]');
        const jumped = !!(editPane && !editPane.classList.contains('hidden'));
        let blk = document.querySelector('#pvBody .doc-block');
        if (!jumped) { const eb = document.querySelector('#pvBody [data-doc-mode="edit"]'); if (eb) { eb.click(); await wait(450); blk = document.querySelector('#pvBody .doc-block'); } }
        if (blk) {
          blk.textContent = (blk.textContent || '') + 'WPS直编';
          blk.dispatchEvent(new Event('input', { bubbles: true }));
          await wait(180);
          const dv = dirtyVisible();
          const sb = document.querySelector('#pvBody [data-save]');
          if (dv && sb) sb.click();
          await wait(850);
          const xml = await readZipEntry('项目周报副本.wps', 'word/document.xml');
          detail = { clicked: clicked, jumped: jumped, dirty: dv, hit: xml.indexOf('WPS直编') >= 0 };
          ok = jumped && dv && detail.hit;
        }
        echeck('wps-docx-direct-edit', ok);
        log('EDIT_DETAIL wps-docx ' + JSON.stringify(detail));
      }

      // (16) WPS 演示 .dps（OOXML zip）：双击预览文字跳转编辑并原地写回
      await openEditFile('产品发布会副本.dps', 1800);
      {
        let ok = false, detail = {};
        const host = document.querySelector('#pvBody .pptx-host');
        if (host) {
          const target = Array.prototype.slice.call(host.querySelectorAll('*')).filter(function (el) {
            return el.children.length === 0 && (el.textContent || '').trim().length >= 2;
          })[0];
          if (target) { target.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); await wait(700); }
        }
        const editPane = document.querySelector('#pvBody [data-ppt-edit]');
        const jumped = !!(editPane && !editPane.classList.contains('hidden'));
        let ta = document.activeElement && document.activeElement.classList && document.activeElement.classList.contains('ppt-text-input') ? document.activeElement : null;
        if (!ta) ta = document.querySelector('#pvBody textarea.ppt-text-input');
        if (ta) {
          ta.value = (ta.value || '') + 'DPS直编';
          fireInput(ta);
          await wait(180);
        }
        const dv = dirtyVisible();
        await shot('e12-dps-edit');
        const sb = document.querySelector('#pvBody [data-save]');
        if (dv && sb) sb.click();
        await wait(950);
        if (window.OmniLibs && !window.JSZip) await window.OmniLibs.load('jszip');
        const res = await omni.readBuffer(dir + '/_edit/产品发布会副本.dps');
        const z = await JSZip.loadAsync(new Uint8Array(res.data));
        let hit = false;
        const names = Object.keys(z.files).filter(function (n) { return /^ppt\/slides\/slide\d+\.xml$/.test(n); });
        for (let i = 0; i < names.length; i++) {
          const x = await z.file(names[i]).async('string');
          if (x.indexOf('DPS直编') >= 0) { hit = true; break; }
        }
        detail = { jumped: jumped, ta: !!ta, dirty: dv, slides: names.length, hit: hit };
        ok = jumped && !!ta && dv && hit;
        echeck('wps-dps-direct-edit', ok);
        log('EDIT_DETAIL wps-dps ' + JSON.stringify(detail));
      }

      // (17) WPS 表格 .et（OOXML zip）与旧版 .xls（OLE）按真实文件头写回
      const editSheetCopy = async function (name, marker) {
        await openEditFile(name, 1200);
        const eb = document.querySelector('#pvBody [data-sh-mode="edit"]');
        let ok = false, detail = {};
        if (eb) {
          eb.click();
          await wait(450);
          const td = document.querySelector('#pvBody td[data-r="3"][data-c="1"]') || document.querySelector('#pvBody td[data-r="2"][data-c="1"]') || document.querySelector('#pvBody td[data-r="1"][data-c="1"]');
          if (td) {
            const r = +td.getAttribute('data-r'), c = +td.getAttribute('data-c');
            td.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
            await wait(220);
            const inp = document.querySelector('#pvBody [data-sh-cell-input]');
            if (inp && !inp.classList.contains('hidden')) {
              inp.value = marker;
              inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
              await wait(380);
            }
            const dv = dirtyVisible();
            const sb = document.querySelector('#pvBody [data-save]');
            if (dv && sb) sb.click();
            await wait(900);
            const res = await omni.readBuffer(dir + '/_edit/' + name);
            const bytes = new Uint8Array(res.data);
            const wb = XLSX.read(bytes, { type: 'array' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            const cell = ws[XLSX.utils.encode_cell({ r: r, c: c })];
            detail = { val: cell && cell.v, dirty: dv, first: bytes[0] };
            ok = !!cell && String(cell.v) === marker && dv;
          }
        }
        return { ok: ok, detail: detail };
      };
      {
        const etRes = await editSheetCopy('销售数据现代.et', 'WPS表格测试');
        echeck('wps-et-xlsx-edit', etRes.ok && etRes.detail.first === 0x50);
        log('EDIT_DETAIL et-modern ' + JSON.stringify(etRes.detail));
        const xlsRes = await editSheetCopy('销售数据旧版.xls', '旧版XLS测试');
        echeck('legacy-xls-edit', xlsRes.ok && xlsRes.detail.first === 0xD0);
        log('EDIT_DETAIL xls-legacy ' + JSON.stringify(xlsRes.detail));
        const etOldRes = await editSheetCopy('销售数据.et', '旧版ET测试');
        echeck('wps-et-legacy-edit', etOldRes.ok && etOldRes.detail.first === 0xD0);
        log('EDIT_DETAIL et-legacy ' + JSON.stringify(etOldRes.detail));
      }

      // (18) 旧版 .doc：提取文字编辑并另存为 .docx 副本
      await openEditFile('项目周报.doc', 1400);
      {
        let ok = false, detail = {};
        const paper = document.querySelector('#pvBody .legacy-paper');
        if (paper) {
          paper.innerText = (paper.innerText || '') + '\n旧版WORD转存测试';
          fireInput(paper);
          await wait(180);
          const dv = dirtyVisible();
          await shot('e11-doc-legacy');
          const sb = document.querySelector('#pvBody [data-save]');
          if (dv && sb) sb.click();
          await wait(1000);
          const savedEl = document.querySelector('#pvBody [data-legacy-saved]');
          const savedPath = savedEl && savedEl.getAttribute('data-legacy-saved');
          if (savedPath) {
            const r = await omni.readBuffer(savedPath);
            if (!window.JSZip) await window.OmniLibs.load('jszip');
            const z = await JSZip.loadAsync(new Uint8Array(r.data));
            const x = await z.file('word/document.xml').async('string');
            detail = { path: savedPath, hit: x.indexOf('旧版WORD转存测试') >= 0, dirty: dv, sz: r.size };
            ok = dv && detail.hit && /\.docx$/.test(savedPath);
          }
        }
        echeck('legacy-doc-save-copy', ok);
        log('EDIT_DETAIL legacy-doc ' + JSON.stringify(detail));
      }

      // (19) 旧版 .ppt：提取文字编辑并另存为 .pptx 副本
      await openEditFile('旧版演示.ppt', 1500);
      {
        let ok = false, detail = {};
        const paper = document.querySelector('#pvBody .legacy-paper');
        if (paper) {
          paper.innerText = (paper.innerText || '') + '\n旧版PPT转存测试';
          fireInput(paper);
          await wait(180);
          const dv = dirtyVisible();
          await shot('e13-ppt-legacy');
          const sb = document.querySelector('#pvBody [data-save]');
          if (dv && sb) sb.click();
          await wait(1100);
          const savedEl = document.querySelector('#pvBody [data-legacy-saved]');
          const savedPath = savedEl && savedEl.getAttribute('data-legacy-saved');
          if (savedPath) {
            const r = await omni.readBuffer(savedPath);
            if (!window.JSZip) await window.OmniLibs.load('jszip');
            const z = await JSZip.loadAsync(new Uint8Array(r.data));
            const pres = z.file('ppt/presentation.xml');
            const slideNames = Object.keys(z.files).filter(function (n) { return /^ppt\/slides\/slide\d+\.xml$/.test(n); });
            let hit = false;
            for (let i = 0; i < slideNames.length; i++) {
              const x = await z.file(slideNames[i]).async('string');
              if (x.indexOf('旧版PPT转存测试') >= 0) { hit = true; break; }
            }
            detail = { path: savedPath, hasPres: !!pres, slides: slideNames.length, hit: hit, dirty: dv, sz: r.size };
            ok = dv && detail.hasPres && slideNames.length >= 1 && hit && /\.pptx$/.test(savedPath);
          }
        }
        echeck('legacy-ppt-save-copy', ok);
        log('EDIT_DETAIL legacy-ppt ' + JSON.stringify(detail));
      }

      log('EDIT_FAILED ' + JSON.stringify(editFails));
      results.push({ name: '编辑保存回归（文本 / Office / 专业格式 / 元素检查）', ok: editFails.length === 0 });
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
      check('base-all-visible', base.rail.vis && base.browser.vis && base.preview.vis && base.rail.w === 56 && base.browser.w === 412 && base.preview.w === 964);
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
      check('rail-drag-collapse', OmniUI.getLayout().railCollapsed === true && metric().railStrip.vis && metric().railStrip.w === 34);
      check('rail-drag-hint-cleared', metric().hintVis === false && metric().will === '');
      await shot('l01-rail-collapsed');
      document.querySelector('#railReopen').click(); await wait(260);
      check('rail-reopen-restores', OmniUI.getLayout().railCollapsed === false && OmniUI.getLayout().railW === 56);

      // 文件列表：向左拖到底自动收起
      const midBrowser = await dragSplit('#splitBrowser', 500, 120, 'l02a-browser-drag-hint');
      log('LAYOUT_DRAG_BROWSER_MID ' + JSON.stringify(midBrowser));
      log('LAYOUT_DRAG_BROWSER_COLLAPSED ' + JSON.stringify(metric()));
      check('browser-drag-hint', midBrowser.hintVis === true && midBrowser.will === 'will-hide-browser' && /隐藏文件列表/.test(midBrowser.hintText));
      check('browser-drag-collapse', OmniUI.getLayout().browserCollapsed === true && metric().browserStrip.vis && metric().browserStrip.w === 34);
      await shot('l02-browser-collapsed');
      document.querySelector('#browserReopen').click(); await wait(260);
      check('browser-reopen-restores', OmniUI.getLayout().browserCollapsed === false && OmniUI.getLayout().browserW === 412);

      // 文件列表右侧分隔条向右拖到底：预览缩到阈值以下自动收起
      const midPreview = await dragSplit('#splitBrowser', 500, 1500, 'l03a-preview-drag-hint');
      log('LAYOUT_DRAG_PREVIEW_MID ' + JSON.stringify(midPreview));
      log('LAYOUT_PREVIEW_COLLAPSED ' + JSON.stringify(metric()));
      check('preview-drag-hint', midPreview.hintVis === true && midPreview.will === 'will-hide-preview' && /隐藏预览/.test(midPreview.hintText));
      check('preview-drag-collapse', OmniUI.getLayout().previewCollapsed === true && metric().previewStrip.vis && metric().previewStrip.w === 34);
      await shot('l03-preview-collapsed');
      document.querySelector('#previewReopen').click(); await wait(300);
      check('preview-reopen-restores', OmniUI.getLayout().previewCollapsed === false && metric().preview.vis && OmniUI.getLayout().browserW === 412);

      // 从右侧隐藏条向左拖出：预览跟着连续展开
      document.querySelector('#btnCollapsePreview').click(); await wait(240);
      await dragStrip('#previewReopen', 1400, 1120, 'l03b-preview-expanded-by-drag');
      const previewDragged = metric();
      log('LAYOUT_PREVIEW_EXPAND_DRAG ' + JSON.stringify(previewDragged));
      check('preview-strip-drag', previewDragged.layout.previewCollapsed === false && previewDragged.preview.vis && previewDragged.preview.w === 314 && previewDragged.layout.browserW === 1062);
      OmniUI.resetPanelWidth('browser'); await wait(260);
      check('browser-reset-after-preview-drag', OmniUI.getLayout().browserW === 412 && metric().preview.w === 964);

      // 从文件列表隐藏条向右拖出
      document.querySelector('#btnCollapseBrowser').click(); await wait(240);
      await dragStrip('#browserReopen', 200, 420, 'l03c-browser-expanded-by-drag');
      const browserDragged = metric();
      log('LAYOUT_BROWSER_EXPAND_DRAG ' + JSON.stringify(browserDragged));
      check('browser-strip-drag', browserDragged.layout.browserCollapsed === false && browserDragged.browser.vis && browserDragged.layout.browserW >= 121 && browserDragged.layout.browserW < 412);
      OmniUI.resetPanelWidth('browser'); await wait(260);

      // 从导航隐藏条向右拖出：拖宽后自动进入文字导航
      document.querySelector('#btnCollapseRail').click(); await wait(240);
      await dragStrip('#railReopen', 200, 310, 'l04-rail-wide');
      const railDragged = metric();
      log('LAYOUT_RAIL_EXPAND_DRAG ' + JSON.stringify(railDragged));
      check('rail-strip-drag', railDragged.layout.railCollapsed === false && railDragged.layout.railW > 56 && railDragged.railWide === true);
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
      check('restored-default', OmniUI.getLayout().railW === 56 && OmniUI.getLayout().browserW === 412 && metric().preview.w === 964 && metric().rail.vis && metric().browser.vis && metric().preview.vis);

      // 窄文件栏（横向拖窄 / 小窗口 / 高缩放）：标题、路径、工具栏与列表不能挤压错位，文件名必须始终可见
      await OmniUI.navigate(dir); await wait(420);
      OmniUI.setView('list'); await wait(220);
      for (const narrowW of [360, 256, 220]) {
        OmniUI.setPanelWidth('browser', narrowW, { persist: false }); await wait(280);
        const bEl = document.querySelector('#browser');
        const bRect = bEl.getBoundingClientRect();
        const rows = Array.from(document.querySelectorAll('#fileList .frow'));
        const first = rows[0];
        const rowRect = first ? first.getBoundingClientRect() : null;
        const nameEl = first ? first.querySelector('.c-name') : null;
        const nameRect = nameEl ? nameEl.getBoundingClientRect() : null;
        const kindEl = first ? first.querySelector('.c-kind') : null;
        const kindRect = kindEl ? kindEl.getBoundingClientRect() : null;
        const sizeEl = first ? first.querySelector('.c-size') : null;
        const sizeRect = sizeEl ? sizeEl.getBoundingClientRect() : null;
        const dateEl = first ? first.querySelector('.c-date') : null;
        const dateRect = dateEl ? dateEl.getBoundingClientRect() : null;
        const titleEl = document.querySelector('#browserTitle');
        const titleRect = titleEl.getBoundingClientRect();
        const searchInput = document.querySelector('#searchInput').getBoundingClientRect();
        const crumbsEl = document.querySelector('#crumbs');
        const crumbsRect = crumbsEl.getBoundingClientRect();
        const headEl = document.querySelector('#browserHead');
        const info = {
          width: Math.round(bRect.width), cls: bEl.className, rows: rows.length,
          nameW: nameRect ? Math.round(nameRect.width) : 0, titleW: Math.round(titleRect.width),
          searchW: Math.round(searchInput.width), crumbsW: Math.round(crumbsRect.width),
          dateDisplay: dateEl ? getComputedStyle(dateEl).display : 'none',
          listHeadDisplay: getComputedStyle(document.querySelector('#listHead')).display,
          headOverflow: headEl.scrollWidth - headEl.clientWidth,
          browserOverflow: bEl.scrollWidth - bEl.clientWidth,
          rowH: rowRect ? Math.round(rowRect.height) : 0
        };
        log('LAYOUT_NARROW ' + narrowW + ' ' + JSON.stringify(info));
        await shot('l08-browser-narrow-' + narrowW);
        check('narrow-' + narrowW + '-classes', bEl.classList.contains('browser-narrow') && bEl.classList.contains('browser-tiny') === (narrowW < 300));
        check('narrow-' + narrowW + '-no-overflow', info.browserOverflow <= 1 && info.headOverflow <= 1);
        check('narrow-' + narrowW + '-name-visible', rows.length > 0 && nameRect && nameRect.width >= 60 && nameRect.left >= bRect.left - 1 && nameRect.right <= bRect.right + 1 && first.querySelector('.c-name').textContent.length > 0);
        check('narrow-' + narrowW + '-row-inside', rowRect && rowRect.left >= bRect.left - 1 && rowRect.right <= bRect.right + 1 && (!dateEl || dateRect.right <= bRect.right + 1) && (!kindRect || kindRect.right <= bRect.right + 1) && (!sizeRect || sizeRect.right <= bRect.right + 1));
        check('narrow-' + narrowW + '-header-controls', titleRect.width >= 100 && searchInput.width >= 100 && crumbsRect.width >= 100 && info.listHeadDisplay === 'none');
        if (narrowW === 256) check('narrow-256-date-hidden', info.dateDisplay === 'none');
        if (narrowW === 360) check('narrow-360-date-visible', info.dateDisplay !== 'none');
      }
      // 超窄文件栏（可拖到 121px）：收起统计与次要列，操作按钮图标化，仍保持文件名可见、无溢出
      for (const ultraW of [170, 140, 121]) {
        OmniUI.setPanelWidth('browser', ultraW, { persist: false }); await wait(280);
        const bEl = document.querySelector('#browser');
        const bRect = bEl.getBoundingClientRect();
        const rows = Array.from(document.querySelectorAll('#fileList .frow'));
        const first = rows[0];
        const nameEl = first ? first.querySelector('.c-name') : null;
        const nameRect = nameEl ? nameEl.getBoundingClientRect() : null;
        const rowRect = first ? first.getBoundingClientRect() : null;
        const headEl = document.querySelector('#browserHead');
        const titleRect = document.querySelector('#browserTitle').getBoundingClientRect();
        const searchInput = document.querySelector('#searchInput').getBoundingClientRect();
        const openLabel = document.querySelector('#btnOpenMenu span');
        const kindEl = first ? first.querySelector('.c-kind') : null;
        const sizeEl = first ? first.querySelector('.c-size') : null;
        const info = {
          width: Math.round(bRect.width), cls: bEl.className,
          nameW: nameRect ? Math.round(nameRect.width) : 0,
          titleW: Math.round(titleRect.width), searchW: Math.round(searchInput.width),
          headOverflow: headEl.scrollWidth - headEl.clientWidth,
          browserOverflow: bEl.scrollWidth - bEl.clientWidth,
          kindDisplay: kindEl ? getComputedStyle(kindEl).display : '',
          sizeDisplay: sizeEl ? getComputedStyle(sizeEl).display : '',
          subDisplay: getComputedStyle(document.querySelector('#browserSub')).display,
          openLabelDisplay: openLabel ? getComputedStyle(openLabel).display : '',
          rowH: rowRect ? Math.round(rowRect.height) : 0
        };
        log('LAYOUT_ULTRA ' + ultraW + ' ' + JSON.stringify(info));
        await shot('l09-browser-ultra-' + ultraW);
        check('ultra-' + ultraW + '-classes', bEl.classList.contains('browser-narrow') && bEl.classList.contains('browser-tiny') && bEl.classList.contains('browser-ultra'));
        check('ultra-' + ultraW + '-no-overflow', info.browserOverflow <= 1 && info.headOverflow <= 1);
        check('ultra-' + ultraW + '-compact', info.subDisplay === 'none' && info.openLabelDisplay === 'none' && info.kindDisplay === 'none' && info.sizeDisplay === 'none' && info.rowH <= 52);
        check('ultra-' + ultraW + '-name-visible', rows.length > 0 && nameRect && nameRect.width >= 55 && nameRect.left >= bRect.left - 1 && nameRect.right <= bRect.right + 1);
        check('ultra-' + ultraW + '-controls-visible', titleRect.width >= 60 && searchInput.width >= 35 && !document.querySelector('#btnOpenMenu').classList.contains('hidden'));
      }
      // 超窄文件栏里的「打开」下拉菜单：不能用 right:0 向左溢出面板被裁掉，菜单与两项文字必须完整可见
      for (const menuW of [260, 170, 121]) {
        OmniUI.setPanelWidth('browser', menuW, { persist: false }); await wait(240);
        document.querySelector('#btnOpenMenu').click(); await wait(180);
        const menuEl = document.querySelector('#openMenu');
        const mr = menuEl.getBoundingClientRect();
        const items = Array.from(menuEl.querySelectorAll('.pop-item'));
        const itemInfo = items.map((it) => {
          const label = it.querySelector('span');
          const lr = label.getBoundingClientRect();
          const ir = it.getBoundingClientRect();
          return { labelW: Math.round(lr.width), labelLeft: Math.round(lr.left), itemLeft: Math.round(ir.left), itemRight: Math.round(ir.right), text: label.textContent };
        });
        const menuInfo = {
          width: menuW, hidden: menuEl.classList.contains('hidden'),
          left: Math.round(mr.left), right: Math.round(mr.right), top: Math.round(mr.top), bottom: Math.round(mr.bottom),
          vw: window.innerWidth, vh: window.innerHeight, items: itemInfo
        };
        log('OPEN_MENU ' + menuW + ' ' + JSON.stringify(menuInfo));
        await shot('l09-open-menu-' + menuW);
        check('open-menu-' + menuW + '-visible', !menuInfo.hidden && mr.width >= 200 && mr.height >= 80);
        check('open-menu-' + menuW + '-inside-viewport', mr.left >= 7 && mr.right <= window.innerWidth - 7 && mr.top >= 7 && mr.bottom <= window.innerHeight - 7);
        check('open-menu-' + menuW + '-labels', items.length === 2 && itemInfo.every((it) => it.labelW >= 60 && it.labelLeft >= mr.left && it.itemRight <= mr.right + 1));
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(120);
        check('open-menu-' + menuW + '-closed', menuEl.classList.contains('hidden'));
      }
      // 超窄网格视图（截图场景）：文件夹卡片与名称也要完整留在栏内，不横向溢出
      OmniUI.setView('grid'); await wait(200);
      for (const ultraW of [170, 140, 121]) {
        OmniUI.setPanelWidth('browser', ultraW, { persist: false }); await wait(280);
        const bEl = document.querySelector('#browser');
        const bRect = bEl.getBoundingClientRect();
        const cards = Array.from(document.querySelectorAll('#fileList .fcard'));
        const first = cards[0];
        const cardRect = first ? first.getBoundingClientRect() : null;
        const nameRect = first ? first.querySelector('.fname').getBoundingClientRect() : null;
        const listEl = document.querySelector('#fileList');
        const info = {
          width: Math.round(bRect.width), cards: cards.length,
          cardW: cardRect ? Math.round(cardRect.width) : 0, nameW: nameRect ? Math.round(nameRect.width) : 0,
          browserOverflow: bEl.scrollWidth - bEl.clientWidth, listOverflow: listEl.scrollWidth - listEl.clientWidth
        };
        log('LAYOUT_ULTRA_GRID ' + ultraW + ' ' + JSON.stringify(info));
        await shot('l09-browser-ultra-grid-' + ultraW);
        check('ultra-grid-' + ultraW + '-no-overflow', info.browserOverflow <= 1 && info.listOverflow <= 1 && info.cards > 0 && info.cardW >= 80 && info.nameW >= 60);
      }
      OmniUI.setView('list'); await wait(200);
      OmniUI.setView('grid');
      OmniUI.resetPanelWidth('browser'); await wait(300);
      check('narrow-reset', OmniUI.getLayout().browserW === 412 && !document.querySelector('#browser').classList.contains('browser-narrow'));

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
      check('external-open-preview-fills', extMetric.preview.vis && extMetric.preview.w === extMetric.shellW - 16 - 34 - 34 - 8 && extMetric.preview.w > 1300);
      check('external-open-not-persisted', !!(storeBeforeExt && storeAfterExt) && JSON.stringify(storeBeforeExt.layout) === JSON.stringify(storeAfterExt.layout));
      document.querySelector('#railReopen').click(); await wait(260);
      check('external-open-rail-can-reopen', OmniUI.getLayout().railCollapsed === false && OmniUI.getLayout().browserCollapsed === true && metric().rail.vis && metric().preview.w > 900);
      document.querySelector('#browserReopen').click(); await wait(260);
      check('external-open-browser-can-reopen', OmniUI.getLayout().browserCollapsed === false && metric().browser.vis && metric().preview.vis);
      log('LAYOUT_FAILED ' + JSON.stringify(layoutFails));
      results.push({ name: '三栏布局专项', ok: layoutFails.length === 0 });
    }

    // 8.9 文件操作专项：重命名 / 移动到 / 删除（独立夹具 test-files/_fileops）
    try {
      const fx = dir + '/_fileops';
      let fxStat = null;
      try { fxStat = await omni.stat(fx); } catch (e) {}
      if (!fxStat) {
        log('FILEOPS_SKIP 缺少夹具 ' + fx + '（先运行 scripts/make-fileops-fixture.sh）');
      } else {
        const fof = [];
        const fcheck = function (name, cond, detail) {
          if (!cond) fof.push(name);
          log('FILEOPS_CHECK ' + name + ' ' + (cond ? 'ok' : 'FAIL') + (detail ? ' | ' + detail : ''));
        };
        const fexists = async function (p) { try { await omni.stat(p); return true; } catch (e) { return false; } };
        const waitFor = async function (fn, ms) {
          const limit = Date.now() + (ms || 2500);
          while (Date.now() < limit) {
            try { if (await fn()) return true; } catch (e) {}
            await wait(70);
          }
          return false;
        };
        const selectByPath = async function (p) {
          const e = OmniUI.state.entries.find(function (x) { return x.path === p; });
          if (!e) return null;
          await OmniUI.selectEntry(e);
          await wait(180);
          return e;
        };
        const nodeByPath = function (p) {
          return Array.from(document.querySelectorAll('#fileList [data-path]')).find(function (el) { return el.dataset.path === p; });
        };
        const pvText = function () {
          const ta = document.querySelector('#pvBody textarea');
          return ta ? ta.value : (document.querySelector('#pvBody').innerText || '');
        };
        const runDeleteFlow = async function (shotPrefix) {
          let settled = null;
          const p = OmniUI.requestDeleteSelected().then(function (r) { settled = r; return r; });
          await waitFor(function () { return !document.querySelector('#fileOpModal').classList.contains('hidden'); }, 1500);
          document.querySelector('#foOk').click();
          let fallbackShot = false;
          const deadline = Date.now() + 8000;
          while (!settled && Date.now() < deadline) {
            await wait(120);
            const modal = document.querySelector('#fileOpModal');
            const title = document.querySelector('#foTitle').textContent;
            if (!modal.classList.contains('hidden') && /无法移到回收站/.test(title)) {
              if (!fallbackShot) {
                fallbackShot = true;
                log('FILEOPS_PERM_FALLBACK ' + JSON.stringify({ title: title, msg: document.querySelector('#foMsg').textContent }));
                await shot(shotPrefix + '-fallback');
              }
              document.querySelector('#foOk').click();
              await wait(220);
            }
          }
          return settled || { ok: false, error: 'delete-flow-timeout' };
        };

        await OmniUI.navigate(fx); await wait(480);
        OmniUI.setView('list'); await wait(220);
        OmniUI.resetPanelWidth('browser'); await wait(220);

        // 1) 选中可管理文件：工具按钮可用，右键菜单与「文件操作」菜单完整
        const fRename = fx + '/rename-me.txt';
        const eRename = await selectByPath(fRename);
        fcheck('selected-manageable', !!eRename && OmniUI.canManageSelected() === true && !document.querySelector('#btnFileOps').disabled);
        const row = nodeByPath(fRename);
        fcheck('row-exists', !!row);
        row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 250, clientY: 410 }));
        await wait(180);
        const ctx = document.querySelector('#ctxMenu');
        const ctxLabels = Array.from(ctx.querySelectorAll('.ctx-item span')).map(function (x) { return x.textContent; });
        const ctxKbd = Array.from(ctx.querySelectorAll('.ctx-item kbd')).map(function (x) { return x.textContent; });
        log('FILEOPS_CTX ' + JSON.stringify({ visible: !ctx.classList.contains('hidden'), labels: ctxLabels, kbd: ctxKbd }));
        fcheck('context-menu-actions', !ctx.classList.contains('hidden') && ctxLabels.indexOf('重命名') >= 0 && ctxLabels.indexOf('移动到…') >= 0 && ctxLabels.indexOf('删除') >= 0 && ctxLabels.indexOf('复制文件路径') >= 0);
        fcheck('context-menu-kbd', ctxKbd.join(',') === 'F2,Alt+Enter,Delete');
        await shot('fo01-context-menu');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(140);
        fcheck('context-menu-escape', ctx.classList.contains('hidden'));

        document.querySelector('#btnFileOps').click(); await wait(180);
        const fom = document.querySelector('#fileOpsMenu');
        const fomRect = fom.getBoundingClientRect();
        const fops = Array.from(fom.querySelectorAll('.pop-item span')).map(function (x) { return x.textContent; });
        log('FILEOPS_MENU ' + JSON.stringify({ hidden: fom.classList.contains('hidden'), left: Math.round(fomRect.left), right: Math.round(fomRect.right), top: Math.round(fomRect.top), bottom: Math.round(fomRect.bottom), vw: window.innerWidth, vh: window.innerHeight, items: fops }));
        fcheck('fileops-menu-visible', !fom.classList.contains('hidden') && fomRect.left >= 7 && fomRect.right <= window.innerWidth - 7 && fomRect.top >= 7 && fomRect.bottom <= window.innerHeight - 7);
        fcheck('fileops-menu-items', fops.join('|') === '属性|重命名|移动到…|复制文件路径|删除');
        fcheck('fileops-menu-expanded', document.querySelector('#btnFileOps').getAttribute('aria-expanded') === 'true');
        await shot('fo01b-fileops-menu');
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await wait(150);
        fcheck('fileops-menu-escape', fom.classList.contains('hidden') && document.querySelector('#btnFileOps').getAttribute('aria-expanded') === 'false');

        // 2) 重命名：F2 打开、默认只选中主文件名、非法字符与同名冲突在弹窗内联提示、成功刷新并保留预览/最近记录
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true })); await wait(240);
        const rm = document.querySelector('#renameModal');
        const ri = document.querySelector('#renameInput');
        fcheck('rename-f2-open', !rm.classList.contains('hidden') && ri.value === 'rename-me.txt');
        fcheck('rename-preselect-basename', ri.selectionStart === 0 && ri.selectionEnd === 'rename-me'.length, JSON.stringify({ s: ri.selectionStart, e: ri.selectionEnd }));
        await shot('fo02-rename-dialog');
        ri.value = 'bad/name.txt';
        document.querySelector('#renameOk').click(); await wait(200);
        const re1 = document.querySelector('#renameError');
        fcheck('rename-invalid-inline', !re1.classList.contains('hidden') && re1.textContent.length > 0 && !rm.classList.contains('hidden') && await fexists(fRename), JSON.stringify(re1.textContent));
        ri.value = 'keep.txt';
        document.querySelector('#renameOk').click();
        await waitFor(function () { return !document.querySelector('#renameError').classList.contains('hidden') && /已存在/.test(document.querySelector('#renameError').textContent); }, 2000);
        const re2 = document.querySelector('#renameError');
        fcheck('rename-conflict-inline', !rm.classList.contains('hidden') && /已存在/.test(re2.textContent) && await fexists(fRename) && (await omni.readText(fx + '/keep.txt')).text.trim() === 'KEEP', JSON.stringify(re2.textContent));
        await shot('fo02b-rename-error');
        const renamedName = '重命名后 文件.txt';
        const renamedPath = fx + '/' + renamedName;
        ri.value = renamedName;
        document.querySelector('#renameOk').click();
        const renameClosed = await waitFor(function () { return rm.classList.contains('hidden'); }, 3500);
        await wait(260);
        fcheck('rename-success-files', renameClosed && await fexists(renamedPath) && !(await fexists(fRename)));
        fcheck('rename-success-content', (await omni.readText(renamedPath)).text.trim() === 'rename target');
        const namesAfterRename = OmniUI.state.entries.map(function (x) { return x.name; });
        fcheck('rename-success-list', namesAfterRename.indexOf(renamedName) >= 0 && namesAfterRename.indexOf('rename-me.txt') < 0);
        fcheck('rename-keeps-preview', OmniUI.state.selectedPath === renamedPath && document.querySelector('#pvName').textContent === renamedName && /rename target/.test(pvText()), document.querySelector('#pvName').textContent);
        const recRenamed = (await omni.getStore()).recentFiles || [];
        fcheck('rename-recent-synced', !!recRenamed.find(function (x) { return x.path === renamedPath; }) && !recRenamed.find(function (x) { return x.path === fRename; }));
        await shot('fo04-renamed');

        // 3) 重命名文件夹 + 路径穿越拦截
        const folderOld = fx + '/folder-to-rename';
        const folderNew = fx + '/改名文件夹';
        await selectByPath(folderOld);
        const rfRes = await OmniUI.renameSelected('改名文件夹');
        await wait(360);
        fcheck('rename-folder-success', !!rfRes && rfRes.ok === true && await fexists(folderNew + '/inside.txt') && !(await fexists(folderOld)), JSON.stringify(rfRes));
        fcheck('rename-folder-preview-name', OmniUI.state.selectedPath === folderNew && document.querySelector('#pvName').textContent === '改名文件夹', document.querySelector('#pvName').textContent);
        await selectByPath(fx + '/keep.txt');
        const badRes = await OmniUI.renameSelected('../逃逸.txt');
        await wait(180);
        fcheck('rename-traversal-blocked', !!badRes && badRes.ok === false && !(await fexists(fx + '/../逃逸.txt')) && await fexists(fx + '/keep.txt'), JSON.stringify(badRes));

        // 4) 移动到 folder picker 后的核心流程：文件、文件夹成功；同名冲突与移入子目录被阻止
        const destDir = fx + '/dest';
        const moveSrc = fx + '/move-me.txt';
        await selectByPath(moveSrc);
        const mvRes = await OmniUI.moveSelectedTo(destDir);
        await wait(380);
        fcheck('move-file-success', !!mvRes && mvRes.ok === true && await fexists(destDir + '/move-me.txt') && !(await fexists(moveSrc)), JSON.stringify(mvRes));
        fcheck('move-file-content', (await omni.readText(destDir + '/move-me.txt')).text.trim() === 'move target');
        fcheck('move-clears-preview', OmniUI.state.selectedEntry === null && !document.querySelector('#pvEmpty').classList.contains('hidden'));
        const namesAfterMove = OmniUI.state.entries.map(function (x) { return x.name; });
        fcheck('move-list-refresh', namesAfterMove.indexOf('move-me.txt') < 0);
        const recMoved = (await omni.getStore()).recentFiles || [];
        fcheck('move-recent-synced', !!recMoved.find(function (x) { return x.path === destDir + '/move-me.txt'; }) && !recMoved.find(function (x) { return x.path === moveSrc; }));
        await shot('fo05-moved');

        const conflictSrc = fx + '/conflict.txt';
        await selectByPath(conflictSrc);
        const cRes = await OmniUI.moveSelectedTo(destDir);
        await wait(360);
        fcheck('move-collision-blocked', !!cRes && cRes.ok === false && cRes.code === 'exists' && await fexists(conflictSrc), JSON.stringify(cRes));
        fcheck('move-collision-preserves-dest', (await omni.readText(destDir + '/conflict.txt')).text.trim() === 'DEST-CONFLICT');
        fcheck('move-collision-restores-preview', OmniUI.state.selectedPath === conflictSrc && document.querySelector('#pvName').textContent === 'conflict.txt' && /conflict source/.test(pvText()));
        fcheck('move-collision-toast', /同名|已存在/.test(document.querySelector('#toast').textContent), document.querySelector('#toast').textContent);
        await shot('fo05b-move-conflict');

        const parentSrc = fx + '/folder-to-move';
        await selectByPath(parentSrc);
        const selfRes = await OmniUI.moveSelectedTo(parentSrc + '/inner');
        await wait(320);
        fcheck('move-into-child-blocked', !!selfRes && selfRes.ok === false && selfRes.code === 'into-self' && await fexists(parentSrc + '/inner/child.txt') && await fexists(parentSrc + '/note.txt'), JSON.stringify(selfRes));
        const dirMvRes = await OmniUI.moveSelectedTo(destDir);
        await wait(420);
        fcheck('move-folder-success', !!dirMvRes && dirMvRes.ok === true && await fexists(destDir + '/folder-to-move/inner/child.txt') && await fexists(destDir + '/folder-to-move/note.txt') && !(await fexists(parentSrc)), JSON.stringify(dirMvRes));

        // 5) 删除：Delete 弹出确认；取消保留；确认后走回收站（不可用时二次确认永久删除）；文件夹整棵删除
        const delFile = fx + '/delete-me.txt';
        await selectByPath(delFile);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }));
        await waitFor(function () { return !document.querySelector('#fileOpModal').classList.contains('hidden'); }, 1500);
        const delModal = document.querySelector('#fileOpModal');
        const delTitle = document.querySelector('#foTitle').textContent;
        const delMsg = document.querySelector('#foMsg').textContent;
        log('FILEOPS_DELETE_MODAL ' + JSON.stringify({ title: delTitle, msg: delMsg }));
        fcheck('delete-confirm-open', !delModal.classList.contains('hidden') && /删除文件/.test(delTitle) && /回收站/.test(delMsg));
        await shot('fo03-delete-confirm');
        document.querySelector('#foCancel').click(); await wait(300);
        fcheck('delete-cancel-keeps', delModal.classList.contains('hidden') && await fexists(delFile) && /delete target/.test(pvText()) && OmniUI.state.selectedPath === delFile);

        await selectByPath(delFile);
        const delRes = await runDeleteFlow('fo03b-perm');
        await wait(340);
        log('FILEOPS_DELETE_RESULT ' + JSON.stringify(delRes));
        fcheck('delete-file-success', !!delRes && delRes.ok === true && !(await fexists(delFile)), JSON.stringify(delRes));
        fcheck('delete-file-list', OmniUI.state.entries.every(function (x) { return x.name !== 'delete-me.txt'; }));
        fcheck('delete-file-clears-preview', OmniUI.state.selectedEntry === null && !document.querySelector('#pvEmpty').classList.contains('hidden'));
        const recDel = (await omni.getStore()).recentFiles || [];
        fcheck('delete-recent-removed', !recDel.find(function (x) { return x.path === delFile; }));
        await shot('fo06-deleted');

        const delDir = fx + '/delete-folder';
        await selectByPath(delDir);
        const dirDelP = OmniUI.requestDeleteSelected();
        await waitFor(function () { return !document.querySelector('#fileOpModal').classList.contains('hidden'); }, 1500);
        const dirDelMsg = document.querySelector('#foMsg').textContent;
        fcheck('delete-folder-confirm-text', /文件夹/.test(dirDelMsg) && /其中所有内容|所有内容/.test(dirDelMsg), dirDelMsg);
        document.querySelector('#foOk').click();
        let dirSettled = null; const dirWrapped = dirDelP.then(function (r) { dirSettled = r; return r; });
        let dirFallback = false;
        const dd = Date.now() + 8000;
        while (!dirSettled && Date.now() < dd) {
          await wait(120);
          const modal = document.querySelector('#fileOpModal');
          if (!modal.classList.contains('hidden') && /无法移到回收站/.test(document.querySelector('#foTitle').textContent)) {
            if (!dirFallback) { dirFallback = true; await shot('fo03c-folder-perm'); }
            document.querySelector('#foOk').click(); await wait(220);
          }
        }
        const dirDelRes = dirSettled || await dirWrapped;
        await wait(320);
        fcheck('delete-folder-success', !!dirDelRes && dirDelRes.ok === true && !(await fexists(delDir)) && !(await fexists(delDir + '/inside.txt')), JSON.stringify(dirDelRes));

        // 6) 虚拟列表 / 压缩包虚拟项不提供文件操作
        fcheck('fixture-still-normal', OmniUI.state.location && OmniUI.state.location.type === 'folder' && OmniUI.canManageSelected() === false);

        log('FILEOPS_FAILED ' + JSON.stringify(fof));
        results.push({ name: '文件操作专项', ok: fof.length === 0 });
      }
    } catch (e) {
      log('FILEOPS_ERROR ' + (e && (e.stack || e.message) || String(e)));
      results.push({ name: '文件操作专项', ok: false });
    }

    // 8.95 编辑退出与文件属性专项
    {
      const exitFails = [], propFails = [];
      const exCheck = function (name, cond, detail) {
        if (!cond) exitFails.push(name);
        log('EXIT_CHECK ' + name + ' ' + (cond ? 'ok' : 'FAIL') + (detail ? ' | ' + detail : ''));
      };
      const prCheck = function (name, cond, detail) {
        if (!cond) propFails.push(name);
        log('PROPS_CHECK ' + name + ' ' + (cond ? 'ok' : 'FAIL') + (detail ? ' | ' + detail : ''));
      };
      const wf = async function (fn, ms) {
        const limit = Date.now() + (ms || 4000);
        while (Date.now() < limit) {
          try { if (await fn()) return true; } catch (e) {}
          await wait(80);
        }
        return false;
      };
      const rb = async function (p) {
        const r = await omni.readBuffer(p, { maxBytes: 48 * 1024 * 1024 });
        return new Uint8Array(r.data);
      };
      const sameBytes = function (a, b) {
        if (!a || !b || a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
      };
      const modalVis = function () { return !document.querySelector('#unsavedModal').classList.contains('hidden'); };
      const propsBodyText = function () { return (document.querySelector('#propsBody') || {}).innerText || ''; };
      const propsReady = async function (ms) {
        await wf(function () {
          const st = OmniUI.propsState();
          return st.open && !st.loading && !!document.querySelector('#propsBody .props-sec, #propsBody .props-error');
        }, ms || 9000);
        return OmniUI.propsState();
      };
      const closeProps = async function () {
        const b = document.querySelector('#propsOk'); if (b) b.click();
        await wait(180);
      };

      // A. 图片编辑：返回按钮 / Esc / 取消 / 不保存 / 保存并继续
      try {
        await OmniUI.openFileInFolder(dir + '/_edit/photo.jpg');
        await wait(1100);
        const imBefore = await rb(dir + '/_edit/photo.jpg');
        const eb = document.querySelector('#pvBody .img-toolbar [data-img="edit"]');
        exCheck('image-edit-entry', !!eb);
        if (eb) {
          eb.click();
          await wf(function () { return !!document.querySelector('#pvBody .imged-layout'); }, 3000);
          const exitBtn = document.querySelector('#pvBody [data-im-exit]');
          exCheck('image-exit-button', !!exitBtn && !!document.querySelector('#pvBody [data-im-bar]'));
          const rot = document.querySelector('#pvBody [data-im-rot="90"]'); if (rot) rot.click();
          await wait(320);
          exCheck('image-exit-dirty', window.Preview && window.Preview.isDirty());
          if (exitBtn) exitBtn.click();
          await wf(modalVis, 1500);
          exCheck('image-exit-asks-unsaved', modalVis() && !!document.querySelector('#pvBody .imged-layout'));
          await wait(320);
          await shot('x10-image-exit-unsaved');
          document.querySelector('#unsavedCancel').click();
          await wait(260);
          exCheck('image-exit-cancel-stays', !modalVis() && !!document.querySelector('#pvBody .imged-layout') && !!document.querySelector('#pvBody [data-im-bar]'));
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await wf(modalVis, 1500);
          exCheck('image-exit-esc-asks', modalVis() && !!document.querySelector('#pvBody .imged-layout'));
          document.querySelector('#unsavedDiscard').click();
          await wf(function () { return !!document.querySelector('#pvBody .img-canvas img') && !document.querySelector('#pvBody .imged-layout'); }, 5000);
          await wait(200);
          exCheck('image-exit-discard-returns', !!document.querySelector('#pvBody .img-canvas img') && !document.querySelector('#pvBody .imged-layout'));
          exCheck('image-exit-discard-clean', window.Preview && !window.Preview.isDirty());
          exCheck('image-exit-discard-keeps-file', sameBytes(imBefore, await rb(dir + '/_edit/photo.jpg')));
          await shot('x11-image-exit-back');

          // 无修改时直接返回，不弹未保存确认
          const eb0 = document.querySelector('#pvBody .img-toolbar [data-img="edit"]');
          if (eb0) {
            eb0.click();
            await wf(function () { return !!document.querySelector('#pvBody .imged-layout'); }, 3000);
            const x0 = document.querySelector('#pvBody [data-im-exit]');
            if (x0) x0.click();
            await wf(function () { return !!document.querySelector('#pvBody .img-canvas img') && !document.querySelector('#pvBody .imged-layout') && !modalVis(); }, 4000);
            exCheck('image-exit-clean-direct', !!document.querySelector('#pvBody .img-canvas img') && !document.querySelector('#pvBody .imged-layout') && !modalVis());
          }
          // 修改后 Esc → 保存并继续
          const eb2 = document.querySelector('#pvBody .img-toolbar [data-img="edit"]');
          if (eb2) {
            eb2.click();
            await wf(function () { return !!document.querySelector('#pvBody .imged-layout'); }, 3000);
            const rot2 = document.querySelector('#pvBody [data-im-rot="90"]'); if (rot2) rot2.click();
            await wait(320);
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await wf(modalVis, 1500);
            exCheck('image-exit-save-modal', modalVis());
            document.querySelector('#unsavedSave').click();
            await wf(function () { return !!document.querySelector('#pvBody .img-canvas img') && !document.querySelector('#pvBody .imged-layout'); }, 7000);
            await wait(300);
            exCheck('image-exit-save-reloads', !!document.querySelector('#pvBody .img-canvas img') && !document.querySelector('#pvBody .imged-layout'));
            exCheck('image-exit-save-clean', window.Preview && !window.Preview.isDirty());
            const imAfter = await rb(dir + '/_edit/photo.jpg');
            exCheck('image-exit-save-wrote-file', !sameBytes(imBefore, imAfter));
            await shot('x12-image-exit-saved');
          }
        }

        // B. PDF 页面整理：返回预览 / 不保存 / 无修改直接返回
        await OmniUI.openFileInFolder(dir + '/_edit/使用手册.pdf');
        await wait(2400);
        const pdfBefore = await rb(dir + '/_edit/使用手册.pdf');
        const po = document.querySelector('#pvBody [data-pdf="organize"]');
        exCheck('pdf-organize-entry', !!po);
        if (po) {
          po.click();
          await wf(function () { return !!document.querySelector('#pvBody .pof-card'); }, 4000);
          const pofExit = document.querySelector('#pvBody [data-pof-exit]');
          exCheck('pdf-exit-button', !!pofExit);
          const pr = document.querySelector('#pvBody .pof-card [data-pof-act="rotr"]'); if (pr) pr.click();
          await wait(400);
          exCheck('pdf-exit-dirty', window.Preview && window.Preview.isDirty());
          if (pofExit) pofExit.click();
          await wf(modalVis, 1500);
          exCheck('pdf-exit-asks-unsaved', modalVis() && !!document.querySelector('#pvBody .pof-shell'));
          await wait(320);
          await shot('x13-pdf-exit-unsaved');
          document.querySelector('#unsavedDiscard').click();
          await wf(function () { return !!document.querySelector('#pvBody .pdf-pages') && !document.querySelector('#pvBody .pof-shell'); }, 7000);
          await wait(250);
          exCheck('pdf-exit-discard-returns', !!document.querySelector('#pvBody .pdf-pages') && !document.querySelector('#pvBody .pof-shell'));
          exCheck('pdf-exit-discard-keeps-file', sameBytes(pdfBefore, await rb(dir + '/_edit/使用手册.pdf')));
          await shot('x14-pdf-exit-back');
          const po2 = document.querySelector('#pvBody [data-pdf="organize"]');
          if (po2) {
            po2.click();
            await wf(function () { return !!document.querySelector('#pvBody .pof-card'); }, 4000);
            const x2 = document.querySelector('#pvBody [data-pof-exit]');
            if (x2) x2.click();
            await wf(function () { return !!document.querySelector('#pvBody .pdf-pages') && !document.querySelector('#pvBody .pof-shell') && !modalVis(); }, 7000);
            exCheck('pdf-exit-clean-direct', !!document.querySelector('#pvBody .pdf-pages') && !document.querySelector('#pvBody .pof-shell') && !modalVis());
          }
        }

        // C. 结构化格式源码编辑：未保存修改退出时确认；取消保留；不保存不改原文件
        await OmniUI.openFileInFolder(dir + '/_edit/测绘示例.kml');
        await wait(1200);
        const kmlBefore = await rb(dir + '/_edit/测绘示例.kml');
        const sEdit = document.querySelector('#pvBody [data-src-edit]');
        exCheck('source-edit-entry', !!sEdit);
        if (sEdit) {
          sEdit.click();
          await wf(function () { return !!document.querySelector('#pvBody textarea.edit-ta'); }, 3000);
          const ta = document.querySelector('#pvBody textarea.edit-ta');
          if (ta) {
            ta.value += '\n<!-- 退出测试未保存 -->\n';
            ta.dispatchEvent(new Event('input', { bubbles: true }));
            await wait(260);
            const back = document.querySelector('#pvBody [data-src-back]');
            exCheck('source-edit-back-button', !!back);
            if (back) back.click();
            await wf(modalVis, 1500);
            exCheck('source-exit-asks-unsaved', modalVis() && !!document.querySelector('#pvBody textarea.edit-ta'));
            await wait(320);
            await shot('x15-source-exit-unsaved');
            document.querySelector('#unsavedCancel').click();
            await wait(260);
            exCheck('source-exit-cancel-stays', !modalVis() && !!document.querySelector('#pvBody textarea.edit-ta'));
            document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            await wf(modalVis, 1500);
            exCheck('source-exit-esc-asks', modalVis());
            document.querySelector('#unsavedDiscard').click();
            await wf(function () { return !!document.querySelector('#pvBody [data-src-edit]') && !document.querySelector('#pvBody textarea.edit-ta'); }, 4000);
            await wait(250);
            exCheck('source-exit-discard-returns', !!document.querySelector('#pvBody [data-src-edit]') && !document.querySelector('#pvBody textarea.edit-ta'));
            exCheck('source-exit-discard-clean', window.Preview && !window.Preview.isDirty());
            exCheck('source-exit-discard-keeps-file', sameBytes(kmlBefore, await rb(dir + '/_edit/测绘示例.kml')));
            await shot('x16-source-exit-back');
          }
        }

        // D. Markdown / RTF / 旧版 Office：可退出到阅读模式，Esc 也能退出编辑
        await OmniUI.openFileInFolder(dir + '/_edit/说明.md');
        await wait(1200);
        {
          const wys = document.querySelector('#pvBody [data-md-wys]');
          const modes = Array.from(document.querySelectorAll('#pvBody [data-md-mode]')).map(function (b) { return b.getAttribute('data-md-mode'); });
          exCheck('md-has-read-mode', modes.indexOf('read') >= 0 && modes.indexOf('wys') >= 0 && modes.indexOf('source') >= 0, modes.join(','));
          exCheck('md-default-editable', !!wys && wys.getAttribute('contenteditable') === 'true');
          const rbBtn = document.querySelector('#pvBody [data-md-mode="read"]');
          if (rbBtn) rbBtn.click();
          await wait(360);
          const wysR = document.querySelector('#pvBody [data-md-wys]');
          exCheck('md-read-mode-non-editable', !!wysR && wysR.getAttribute('contenteditable') === 'false' && !document.querySelector('#pvBody .md-tools'));
          await shot('x17-md-read-mode');
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await wait(200);
          exCheck('md-read-mode-esc-stays', !!document.querySelector('#pvBody [data-md-wys]') && document.querySelector('#pvBody [data-md-wys]').getAttribute('contenteditable') === 'false');
          const wysBtn = document.querySelector('#pvBody [data-md-mode="wys"]');
          if (wysBtn) wysBtn.click();
          await wait(360);
          exCheck('md-back-to-edit', document.querySelector('#pvBody [data-md-wys]').getAttribute('contenteditable') === 'true' && !!document.querySelector('#pvBody .md-tools'));
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await wait(320);
          exCheck('md-esc-exits-edit', !!document.querySelector('#pvBody [data-md-wys]') && document.querySelector('#pvBody [data-md-wys]').getAttribute('contenteditable') === 'false');
        }

        await OmniUI.openFileInFolder(dir + '/_edit/简报.rtf');
        await wait(1200);
        {
          const root = document.querySelector('#pvBody [data-rtf-wys]');
          exCheck('rtf-default-editable', !!root && root.getAttribute('contenteditable') === 'true');
          const rbBtn = document.querySelector('#pvBody [data-rtf-mode="read"]');
          exCheck('rtf-has-read-mode', !!rbBtn);
          if (rbBtn) rbBtn.click();
          await wait(360);
          const rootR = document.querySelector('#pvBody [data-rtf-wys]');
          exCheck('rtf-read-mode-non-editable', !!rootR && rootR.getAttribute('contenteditable') === 'false' && !document.querySelector('#pvBody .md-tools:not(.hidden)') && !!document.querySelector('#pvBody .ed-paper-note.hidden'));
          await shot('x18-rtf-read-mode');
          const edBtn = document.querySelector('#pvBody [data-rtf-mode="edit"]');
          if (edBtn) edBtn.click();
          await wait(360);
          exCheck('rtf-back-to-edit', document.querySelector('#pvBody [data-rtf-wys]').getAttribute('contenteditable') === 'true' && !!document.querySelector('#pvBody .md-tools'));
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await wait(320);
          exCheck('rtf-esc-exits-edit', !!document.querySelector('#pvBody [data-rtf-wys]') && document.querySelector('#pvBody [data-rtf-wys]').getAttribute('contenteditable') === 'false');
        }

        await OmniUI.openFileInFolder(dir + '/_edit/项目周报.doc');
        await wait(1500);
        {
          const paper = document.querySelector('#pvBody [data-legacy-paper]');
          exCheck('legacy-default-editable', !!paper && paper.getAttribute('contenteditable') === 'true');
          const rbBtn = document.querySelector('#pvBody [data-legacy-mode="read"]');
          exCheck('legacy-has-read-mode', !!rbBtn);
          if (rbBtn) rbBtn.click();
          await wait(360);
          const paperR = document.querySelector('#pvBody [data-legacy-paper]');
          exCheck('legacy-read-mode-non-editable', !!paperR && paperR.getAttribute('contenteditable') === 'false' && !!document.querySelector('#pvBody [data-legacy-add].hidden') && !!document.querySelector('#pvBody .ed-paper-note.hidden'));
          await shot('x19-legacy-read-mode');
          const edBtn = document.querySelector('#pvBody [data-legacy-mode="edit"]');
          if (edBtn) edBtn.click();
          await wait(360);
          exCheck('legacy-back-to-edit', document.querySelector('#pvBody [data-legacy-paper]').getAttribute('contenteditable') === 'true' && !!document.querySelector('#pvBody [data-legacy-add]:not(.hidden)'));
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
          await wait(320);
          exCheck('legacy-esc-exits-edit', !!document.querySelector('#pvBody [data-legacy-paper]') && document.querySelector('#pvBody [data-legacy-paper]').getAttribute('contenteditable') === 'false');
        }
      } catch (e) {
        exCheck('exit-suite-error', false, (e && (e.stack || e.message)) || String(e));
      }

      // E. 文件属性：图片 / 文本 / 文件夹 / 虚拟项 / 右键与菜单 / 灯箱 / 视频 / PDF
      try {
        // 图片：Alt+Enter 打开，尺寸、宽高比、EXIF 提示、复制、Esc 关闭
        await OmniUI.openFileInFolder(dir + '/photo.jpg');
        await wait(900);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true }));
        const stImg = await propsReady(9000);
        await wait(200);
        const imgTxt = propsBodyText();
        prCheck('props-image-opens-alt-enter', stImg.open && stImg.hasData && document.querySelector('#propsTitle').textContent === 'photo.jpg', JSON.stringify(stImg));
        prCheck('props-image-sections', imgTxt.indexOf('基本信息') >= 0 && imgTxt.indexOf('图像属性') >= 0 && /尺寸/.test(imgTxt) && /像素/.test(imgTxt) && /宽高比/.test(imgTxt), imgTxt.slice(0, 160));
        prCheck('props-image-exif-note-or-exif', imgTxt.indexOf('EXIF') >= 0 && (/未检测到拍摄信息|拍摄信息 · EXIF/.test(imgTxt)), imgTxt.slice(0, 220));
        prCheck('props-image-not-virtual-locate', document.querySelector('#propsLocate').disabled === false);
        await shot('x20-props-image');
        const copyBtn = document.querySelector('#propsCopy');
        if (copyBtn) copyBtn.click();
        await wait(500);
        prCheck('props-copy-toast', /已复制文件属性/.test(document.querySelector('#toast').textContent), document.querySelector('#toast').textContent);
        document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await wait(220);
        prCheck('props-esc-closes', document.querySelector('#propsModal').classList.contains('hidden') && !OmniUI.propsState().open);

        // 全屏灯箱里的属性按钮
        const pe = OmniUI.state.filtered.find(function (e) { return e.name === 'photo.jpg'; });
        if (pe) {
          OmniUI.openLightbox(pe);
          await wait(700);
          const infoBtn = document.querySelector('#lbInfo');
          prCheck('lightbox-info-button', !!infoBtn);
          if (infoBtn) infoBtn.click();
          const stLb = await propsReady(9000);
          prCheck('props-lightbox-opens', stLb.open && document.querySelector('#propsTitle').textContent === 'photo.jpg' && propsBodyText().indexOf('图像属性') >= 0);
          await shot('x21-props-lightbox');
          await closeProps();
          OmniUI.closeLightbox();
          await wait(300);
        }

        // 右键菜单与预览头部菜单中的「属性」
        const noteEntry = OmniUI.state.entries.find(function (e) { return e.name === '笔记.txt'; });
        if (noteEntry) {
          await OmniUI.selectEntry(noteEntry);
          await wait(500);
          const noteRow = Array.from(document.querySelectorAll('#fileList [data-path]')).find(function (el) { return el.dataset.path === noteEntry.path; });
          if (noteRow) noteRow.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 220, clientY: 300 }));
          await wait(220);
          const ctxItems = Array.from(document.querySelectorAll('#ctxMenu .ctx-item'));
          const propCtx = ctxItems.find(function (el) { return /属性/.test(el.textContent); });
          prCheck('props-in-context-menu', !!propCtx && /Alt\+Enter/.test(propCtx.textContent));
          if (propCtx) propCtx.click();
          const stTxt = await propsReady(6000);
          const txtTxt = propsBodyText();
          prCheck('props-text-opens-context', stTxt.open && stTxt.hasData && txtTxt.indexOf('文本属性') >= 0 && /编码/.test(txtTxt) && /行数/.test(txtTxt) && /字符数/.test(txtTxt) && /换行符/.test(txtTxt), txtTxt.slice(0, 180));
          await shot('x22-props-text');
          await closeProps();
        }

        // 文件夹：非当前文件夹可管理项不显示重命名/移动/删除，但文件操作菜单仍可打开属性
        const folderEntry = OmniUI.state.entries.find(function (e) { return e.isDir; });
        if (folderEntry) {
          await OmniUI.selectEntry(folderEntry);
          await wait(500);
          const opsBtn = document.querySelector('#btnFileOps');
          prCheck('folder-ops-enabled', !!opsBtn && opsBtn.disabled === false);
          if (opsBtn) { opsBtn.click(); await wait(220); }
          const fom = document.querySelector('#fileOpsMenu');
          const visibleItems = Array.from(fom.querySelectorAll('.pop-item')).filter(function (x) { return !x.classList.contains('hidden'); }).map(function (x) { return x.querySelector('span').textContent; });
          prCheck('folder-ops-menu-items', !fom.classList.contains('hidden') && visibleItems.join('|') === '属性|重命名|移动到…|复制文件路径|删除', visibleItems.join('|'));
          const fpropBtn = fom.querySelector('[data-fop="props"]');
          if (fpropBtn) fpropBtn.click();
          const stDir = await propsReady(6000);
          const dirTxt = propsBodyText();
          prCheck('props-folder-opens', stDir.open && stDir.hasData && document.querySelector('#propsTitle').textContent === folderEntry.name && dirTxt.indexOf('包含') >= 0 && /文件夹/.test(dirTxt) && document.querySelector('#propsLocate').disabled === false, dirTxt.slice(0, 200));
          await shot('x23-props-folder');
          await closeProps();
        }

        // 压缩包内虚拟项：只读属性，不能「在文件夹中显示」
        const virtEntry = { name: '包内说明.txt', path: '资料包.zip > 包内说明.txt', _virtual: true, _displayPath: '资料包.zip › 包内说明.txt', ext: 'txt', kind: 'text', size: 12 };
        const virtOk = await OmniUI.openProperties(virtEntry);
        await wait(200);
        prCheck('props-virtual-boundary', virtOk === true && document.querySelector('#propsSub').textContent.indexOf('压缩包内') >= 0 && propsBodyText().indexOf('压缩包内条目') >= 0 && document.querySelector('#propsLocate').disabled === true, propsBodyText().slice(0, 160));
        await shot('x24-props-virtual');
        await closeProps();

        // 视频：时长与画面尺寸（或明确的解码器提示）
        const vidEntry = OmniUI.state.entries.find(function (e) { return e.name === '演示视频.mp4'; });
        if (vidEntry) {
          await OmniUI.selectEntry(vidEntry);
          await wait(800);
          const vidOk = await OmniUI.openProperties(vidEntry);
          await wait(200);
          const vTxt = propsBodyText();
          prCheck('props-video-opens', vidOk === true && vTxt.indexOf('媒体属性') >= 0 && (/时长/.test(vTxt) || /媒体信息/.test(vTxt)), vTxt.slice(0, 240));
          log('PROPS_VIDEO_DETAIL ' + JSON.stringify({ duration: /时长/.test(vTxt), dims: /画面尺寸/.test(vTxt), text: vTxt.slice(0, 220) }));
          await shot('x25-props-video');
          await closeProps();
        }

        // PDF：版本信息
        const pdfEntry = OmniUI.state.entries.find(function (e) { return e.name === '使用手册.pdf'; });
        if (pdfEntry) {
          await OmniUI.selectEntry(pdfEntry);
          await wait(600);
          const pdfOk = await OmniUI.openProperties(pdfEntry);
          await wait(200);
          const pTxt = propsBodyText();
          prCheck('props-pdf-version', pdfOk === true && pTxt.indexOf('文档属性') >= 0 && /PDF 1\./.test(pTxt), pTxt.slice(0, 160));
          await closeProps();
        }
      } catch (e) {
        prCheck('props-suite-error', false, (e && (e.stack || e.message)) || String(e));
      }

      log('EXIT_FAILED ' + JSON.stringify(exitFails));
      log('PROPS_FAILED ' + JSON.stringify(propFails));
      results.push({ name: '编辑退出专项', ok: exitFails.length === 0 });
      results.push({ name: '文件属性专项', ok: propFails.length === 0 });
    }

    // 9. 汇总行
    log('FAILED_LIST ' + JSON.stringify(results.filter(function (x) { return !x.ok; }).map(function (x) { return x.name; })));
    await wait(200);
    omni.test.done();
  }

  window.OmniTest = { run: run };
})();
