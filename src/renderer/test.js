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
    ['unknown.bin', 700]
  ];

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
      dataPath: (document.querySelector('#setDataPath') || {}).textContent,
      footVersion: (document.querySelector('#setFootVersion') || {}).textContent,
      hasOpenDataDir: !!document.querySelector('#setOpenDataDir')
    }));
    await shot('u10-settings-system');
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
      currentVersion: '0.7.10', latestVersion: '0.7.11', hasUpdate: true, status: 'available',
      title: '星阅 AstroRead v0.7.11（预览版）', publishedAt: '2026-12-31T08:00:00.000Z',
      notes: '## 更新公告\n\n### 安装更新链路验证（v0.7.11）\n\n- 本版与 v0.7.10 功能相同，用于实测应用内安装更新链路。\n- 修复点击安装后应用消失、安装程序没有启动的问题。\n- 改为由任务计划程序启动独立安装助手，助手就绪后才退出应用。\n\n### 全新设置页（v0.7.9）\n\n- 设置页改为「外观 / 系统与托盘 / 更新 / 关于」四页，采用星坞与启点的家族式设计。\n- 外观页支持浅色、深色与跟随系统，以及默认文件视图。\n- 系统托盘、数据目录与更新偏好各自归位，所有偏好仍只保存在本机。\n\n### 更新通道\n\n- 安装包按 2 MB 分块下载并保留断点，网络中断或线路过慢时自动换源续传。\n- 安装包都会通过文件大小、PE 头与 SHA-256 校验后才会被安装。\n\n### 说明\n\n- 这是一段用于界面验证的模拟更新公告，目的只是让公告区域足够长，检查内容区滚动与按钮布局是否正常。\n- 当前版本 v0.7.10，新版 v0.7.11。\n- 更新完成后应用会自动重新打开星阅。\n',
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
      currentVersion: '0.7.10', latestVersion: '0.7.11', hasUpdate: true, status: 'downloaded', canInstall: true, platform: 'win32',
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
