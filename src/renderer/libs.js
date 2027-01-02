/* 星阅 AstroRead — 第三方解析库按需加载
 * 首屏只同步加载体积很小的界面脚本（Markdown、净化、分类表、应用框架），
 * preview.js、JSZip、Turndown 以及 PDF / Office / 图片等解析库全部在真正需要时再加载，
 * 避免启动时同步解析大量脚本拖慢窗口出现。
 */
(function () {
  'use strict';

  var HLJS_BASE = '../../node_modules/@highlightjs/cdn-assets/';
  var HLJS_LANGS = [
    'powershell', 'dockerfile', 'dart', 'protobuf', 'nix', 'elixir', 'haskell', 'scala', 'groovy',
    'x86asm', 'latex', 'properties', 'dos', 'ocaml', 'fsharp', 'clojure', 'erlang', 'lisp',
    'delphi', 'fortran', 'nim'
  ];

  var GROUPS = {
    /* Markdown 渲染与 HTML 净化只在真正预览或打开更新公告时使用，不再阻塞启动脚本解析 */
    markup: { files: ['../../node_modules/marked/marked.min.js', '../../node_modules/dompurify/dist/purify.min.js'] },
    hljs: { core: HLJS_BASE + 'highlight.min.js', files: HLJS_LANGS.map(function (n) { return HLJS_BASE + 'languages/' + n + '.min.js'; }) },
    pdfjs: {
      files: ['../../node_modules/pdfjs-dist/build/pdf.min.js'],
      after: function () {
        if (window.pdfjsLib) {
          try {
            window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('../../node_modules/pdfjs-dist/build/pdf.worker.min.js', document.baseURI).href;
          } catch (e) {}
        }
      }
    },
    pdflib: { files: ['../../node_modules/pdf-lib/dist/pdf-lib.min.js'] },
    /* docx-preview / pptx-preview 在脚本执行时就会读取全局 JSZip，必须先加载 JSZip */
    docx: { files: ['../../node_modules/docx-preview/dist/docx-preview.min.js'], deps: ['jszip'] },
    pptx: { files: ['../../node_modules/pptx-preview/dist/pptx-preview.umd.js'], deps: ['jszip'] },
    xlsx: { files: ['../../node_modules/xlsx/dist/xlsx.full.min.js'] },
    heic2any: { files: ['../../node_modules/heic2any/dist/heic2any.min.js'] },
    utif: { files: ['../../node_modules/utif/UTIF.js'] },
    agpsd: { files: ['../../node_modules/ag-psd/dist/bundle.js'] },
    pako: { files: ['../../node_modules/pako/dist/pako.min.js'] },
    /* 体积较大的基础库也改为按需加载：写回 Markdown、ZIP 容器分析、预览引擎本身 */
    jszip: { files: ['../../node_modules/jszip/dist/jszip.min.js'] },
    turndown: { files: ['../../node_modules/turndown/dist/turndown.js', '../../node_modules/turndown-plugin-gfm/dist/turndown-plugin-gfm.js'] },
    livephoto: { files: ['../shared/livephoto.js'] },
    preview: { files: ['preview.js'], deps: ['livephoto', 'markup'] },

    /* 应用自身的业务模块也改为按需加载：首屏只留界面框架（app.js） */
    editor: { files: ['editor.js'] },
    props: { files: ['props.js', 'props-detail.js', 'props-extra.js'] },
    formats: { files: ['formats.js'], deps: ['markup'] },
    geo: { files: ['geo.js'] },
    'industry-core': { files: ['industry.js'] },
    'industry-data': { files: ['industry-data.js'], deps: ['industry-core'] },
    'industry-med': { files: ['industry-med.js'], deps: ['industry-core'] },
    'industry-mol': { files: ['industry-mol.js'], deps: ['industry-core'] },
    'industry-gcode': { files: ['industry-gcode.js'], deps: ['industry-core'] },
    'industry-net': { files: ['industry-net.js'], deps: ['industry-core'] },
    'industry-pcb': { files: ['industry-pcb.js'], deps: ['industry-core'] }
  };

  var loaded = {};
  var pending = {};

  function inject(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.async = false;
      s.onload = function () { resolve(); };
      s.onerror = function () { reject(new Error('解析组件加载失败：' + src)); };
      document.head.appendChild(s);
    });
  }

  function load(name) {
    if (loaded[name]) return Promise.resolve();
    if (pending[name]) return pending[name];
    var g = GROUPS[name];
    if (!g) return Promise.resolve();
    var deps = g.deps ? Promise.all(g.deps.map(load)) : Promise.resolve();
    var p = deps.then(function () {
      if (g.core) {
        return inject(g.core).then(function () {
          return Promise.all(g.files.map(inject));
        });
      }
      // 按书写顺序依次注入，保证同一模块组内的脚本执行顺序（如行业核心 → 子模块）
      return g.files.reduce(function (chain, src) {
        return chain.then(function () { return inject(src); });
      }, Promise.resolve());
    });
    p = p.then(function () {
      loaded[name] = true;
      delete pending[name];
      if (g.after) { try { g.after(); } catch (e) {} }
    }, function (err) {
      delete pending[name];
      throw err;
    });
    pending[name] = p;
    return p;
  }

  /* 按文件类别给出需要按需加载的库；不在此表内的类型不需要额外解析库 */
  function libsForPreview(kind, ext) {
    var e = String(ext || '').toLowerCase();
    var out = [];
    function add(n) { if (out.indexOf(n) < 0) out.push(n); }
    switch (kind) {
      case 'markdown':
        add('hljs');
        add('turndown');
        break;
      case 'code':
        add('hljs');
        break;
      case 'text':
        add('hljs');
        break;
      case 'docx':
        add('docx');
        add('jszip');
        break;
      case 'doc':
        add('docx');
        add('jszip');
        break;
      case 'odt':
      case 'odp':
        add('jszip');
        break;
      case 'pptx':
        add('pptx');
        add('jszip');
        break;
      case 'ppt':
        add('pptx');
        add('jszip');
        break;
      case 'xlsx':
      case 'xls':
      case 'ods':
      case 'csv':
        add('xlsx');
        break;
      case 'pdf':
        add('pdfjs');
        add('pdflib');
        break;
      case 'epub':
      case 'ofd':
      case 'archive':
      case 'apk':
        add('jszip');
        break;
      case 'comic':
        if (e === 'cbz') add('jszip');
        break;
      case 'model':
        if (e === '3mf') add('jszip');
        break;
      case 'design':
        add('pdfjs');
        add('utif');
        add('jszip');
        break;
      case 'heic':
        add('heic2any');
        break;
      case 'livp':
        add('jszip');
        add('heic2any');
        break;
      case 'tiff':
        add('utif');
        break;
      case 'psd':
        add('agpsd');
        break;
      case 'dicom':
      case 'nifti':
        add('pako');
        break;
      default:
        if (e === 'heic' || e === 'heif') add('heic2any');
        else if (e === 'tif' || e === 'tiff') add('utif');
        else if (e === 'psd') add('agpsd');
        break;
    }
    if (e === 'kmz') add('jszip');
    /* 应用业务模块：打开对应类型时才加载，减少启动解析量 */
    switch (kind) {
      case 'docx': case 'doc': case 'rtf': case 'odt': case 'odp':
      case 'ppt': case 'xlsx': case 'xls': case 'ods': case 'csv':
      case 'pdf': case 'image':
        add('editor');
        break;
      case 'mobi': case 'comic': case 'qoi': case 'hdr': case 'model': case 'design':
        add('formats');
        break;
      case 'cad': case 'geodata': case 'pointcloud': case 'survey':
        add('geo');
        break;
      case 'finance': case 'hl7': case 'edi':
        add('industry-data');
        break;
      case 'dicom': case 'nifti': case 'fits':
        add('industry-med');
        break;
      case 'molecule':
        add('industry-mol');
        break;
      case 'gcode':
        add('industry-gcode');
        break;
      case 'pcap': case 'step':
        add('industry-net');
        break;
      case 'pcb':
        add('industry-pcb');
        break;
      default:
        break;
    }
    return out;
  }

  function ensureForPreview(kind, ext) {
    var names = libsForPreview(kind, ext);
    if (!names.length) return Promise.resolve();
    return Promise.all(names.map(load)).then(function () {});
  }

  window.OmniLibs = {
    load: load,
    ensureForPreview: ensureForPreview,
    libsForPreview: libsForPreview
  };
})();
