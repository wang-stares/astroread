/* 星阅 AstroRead — 第三方解析库按需加载
 * 首屏只常驻体积很小的基础库（Markdown、净化、JSZip），
 * PDF / Office / 图片等较大的解析库在真正打开对应格式时再加载，
 * 避免启动时同步解析 50 个脚本、约 6MB 代码拖慢窗口出现。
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
    docx: { files: ['../../node_modules/docx-preview/dist/docx-preview.min.js'] },
    pptx: { files: ['../../node_modules/pptx-preview/dist/pptx-preview.umd.js'] },
    xlsx: { files: ['../../node_modules/xlsx/dist/xlsx.full.min.js'] },
    heic2any: { files: ['../../node_modules/heic2any/dist/heic2any.min.js'] },
    utif: { files: ['../../node_modules/utif/UTIF.js'] },
    agpsd: { files: ['../../node_modules/ag-psd/dist/bundle.js'] },
    pako: { files: ['../../node_modules/pako/dist/pako.min.js'] }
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
    var p;
    if (g.core) {
      p = inject(g.core).then(function () {
        return Promise.all(g.files.map(inject));
      });
    } else {
      p = Promise.all(g.files.map(inject));
    }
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
      case 'code':
        add('hljs');
        break;
      case 'text':
        add('hljs');
        break;
      case 'docx':
        add('docx');
        break;
      case 'pptx':
        add('pptx');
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
      case 'design':
        add('pdfjs');
        add('utif');
        break;
      case 'heic':
        add('heic2any');
        break;
      case 'tiff':
        add('utif');
        break;
      case 'psd':
        add('agpsd');
        break;
      case 'dicom':
        add('pako');
        break;
      default:
        if (e === 'heic' || e === 'heif') add('heic2any');
        else if (e === 'tif' || e === 'tiff') add('utif');
        else if (e === 'psd') add('agpsd');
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
