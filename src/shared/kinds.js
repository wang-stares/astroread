/* 星阅 AstroRead — 文件类型识别（主进程与渲染进程共用） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Kinds = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const EXT = {};
  function add(kind, exts) {
    exts.split(/\s+/).forEach(function (e) { if (e) EXT[e] = kind; });
  }

  add('markdown', 'md markdown mdx mkd mdown');
  add('text', 'txt text log nfo me lst note srt vtt ass ssa ics vcf vcard eml mht mhtml url pem crt cer');
  add('code', 'js mjs cjs jsx ts tsx mts cts json jsonc json5 xml xsl xslt yaml yml toml ini cfg conf env properties html htm xhtml css scss sass less styl vue svelte astro py pyw pyi c h cpp cc cxx hpp hh hxx cs go rs rb php pl pm lua r sql graphql gql proto sh bash zsh fish bat cmd ps1 psm1 vbs asm s nasm kt kts scala sc groovy gradle dart swift m mm tex bib dockerfile makefile cmake mk tf tfvars hcl nix vim el clj cljs ex exs erl hrl hs lhs ml mli fs fsx f90 f95 pas pp d nim zig wast wat coffee sol move gitignore editorconfig gitattributes npmrc yarnrc browserslistrc babelrc eslintrc prettierrc');
  add('docx', 'docx docm dotx dotm');
  add('doc', 'doc dot wps');
  add('rtf', 'rtf');
  add('ofd', 'ofd');
  add('odt', 'odt ott sxw');
  add('pptx', 'pptx pptm ppsx ppsm potx potm');
  add('ppt', 'ppt pps pot dps');
  add('odp', 'odp otp');
  add('xlsx', 'xlsx xlsm xlsb xltx xltm');
  add('xls', 'xls xlt et');
  add('ods', 'ods ots');
  add('csv', 'csv tsv tab');
  add('pdf', 'pdf');
  add('epub', 'epub');
  add('fb2', 'fb2');
  add('ebook', 'djvu');
  add('mobi', 'mobi azw azw3 prc');
  add('comic', 'cbz cbr cb7 cbt');
  add('image', 'jpg jpeg jfif pjpeg pjp png apng gif webp bmp dib svg ico cur avif');
  add('qoi', 'qoi');
  add('hdr', 'hdr pic');
  add('tga', 'tga icb vda vst');
  add('netpbm', 'ppm pgm pbm pnm');
  add('icns', 'icns');
  add('heic', 'heic heif hif heics heifs avci');
  add('livp', 'livp');
  add('tiff', 'tif tiff');
  add('psd', 'psd psb');
  add('raw', 'cr2 cr3 crw nef nrw arw srf sr2 dng orf raf rw2 pef x3f 3fr iiq erf mef mos mrw rwl rwz kdc dcr');
  add('video', 'mp4 m4v mov qt webm mkv avi wmv flv f4v mpg mpeg mpe m2v m2ts 3gp 3g2 ogv rm rmvb vob asf mxf divx');
  add('audio', 'mp3 wav wave flac aac m4a m4b m4r ogg oga opus wma ape aiff aif aifc amr mid midi mka au caf dsf dff');
  add('font', 'ttf otf ttc woff woff2 eot');
  add('archive', 'zip rar 7z tar gz tgz bz2 tbz2 xz txz iso cab zst lz4 lzma lz');
  add('apk', 'apk xapk apks aab apkm');
  add('exe', 'exe dll msi sys com ocx cpl scr');
  add('iwork', 'pages numbers key');
  add('disk', 'dmg img vhd vhdx vmdk');
  add('design', 'ai eps sketch fig xd');
  add('model', 'obj stl ply 3mf gltf glb');
  add('cad', 'dwg dxf dwf dwfx dws dwt sfc p21 sfz p2z jww jwc dgn');
  add('geodata', 'shp shx dbf prj qpj wkt cpg kml kmz gpx geojson gml');
  add('pointcloud', 'las laz pts xyz');
  add('survey', 'dat');
  /* 行业专用格式：金融 / 医疗 / 科研 / 化学与生物 / 制造 / 建筑 / 网络 / 供应链 */
  add('finance', 'ofx qfx qif mt940 mt942');
  add('hl7', 'hl7');
  add('dicom', 'dcm dicom');
  add('nifti', 'nii');
  add('fits', 'fits fit fts');
  add('molecule', 'pdb ent mol sdf sd');
  add('gcode', 'gcode nc ngc gco tap');
  add('pcb', 'gbr ger gbx gtl gbl gts gbs gto gbo gtp gbp gko gm1 drl xln excellon');
  add('step', 'ifc step stp');
  add('pcap', 'pcap pcapng cap');
  add('edi', 'edi x12 edifact');
  add('binary', '');

  const META = {
    folder:   { label: '文件夹',              grad: ['#4f7dff', '#7aa2ff'], mark: 'folder' },
    markdown: { label: 'Markdown',           grad: ['#586274', '#94a3b8'], mark: 'MD' },
    text:     { label: '文本文件',            grad: ['#5b6678', '#94a3b8'], mark: 'TXT' },
    code:     { label: '源代码',              grad: ['#0369a1', '#38bdf8'], mark: '</>' },
    docx:     { label: 'Word 文档',           grad: ['#1d4ed8', '#60a5fa'], mark: 'W' },
    doc:      { label: 'Word 文档 (.doc)',    grad: ['#1d4ed8', '#60a5fa'], mark: 'W' },
    rtf:      { label: 'RTF 富文本',          grad: ['#4338ca', '#818cf8'], mark: 'RTF' },
    odt:      { label: 'ODT 文档',            grad: ['#6d28d9', '#a78bfa'], mark: 'ODT' },
    ofd:      { label: 'OFD 版式文档',        grad: ['#b91c1c', '#fb7185'], mark: 'OFD' },
    pptx:     { label: 'PowerPoint 演示',     grad: ['#c2410c', '#fb8a5a'], mark: 'P' },
    ppt:      { label: 'PowerPoint (.ppt)',   grad: ['#c2410c', '#fb8a5a'], mark: 'P' },
    odp:      { label: 'ODP 演示',            grad: ['#c2410c', '#fdba74'], mark: 'ODP' },
    xlsx:     { label: 'Excel 表格',          grad: ['#15803d', '#4ade80'], mark: 'X' },
    xls:      { label: 'Excel 表格 (.xls)',   grad: ['#15803d', '#4ade80'], mark: 'X' },
    ods:      { label: 'ODS 表格',            grad: ['#15803d', '#86efac'], mark: 'ODS' },
    csv:      { label: 'CSV 表格',            grad: ['#0f766e', '#2dd4bf'], mark: 'CSV' },
    pdf:      { label: 'PDF 文档',            grad: ['#b91c1c', '#fb7185'], mark: 'PDF' },
    epub:     { label: 'EPUB 电子书',         grad: ['#6d28d9', '#c084fc'], mark: 'EPUB' },
    fb2:      { label: 'FB2 电子书',          grad: ['#6d28d9', '#c084fc'], mark: 'FB2' },
    ebook:    { label: '电子书',              grad: ['#6d28d9', '#c084fc'], mark: 'BOOK' },
    mobi:     { label: 'Kindle 电子书',       grad: ['#6d28d9', '#c084fc'], mark: 'MOBI' },
    comic:    { label: '漫画压缩包',          grad: ['#b45309', '#fb923c'], mark: 'CBR' },
    image:    { label: '图片',                grad: ['#0e7490', '#22d3ee'], mark: 'IMG' },
    qoi:      { label: 'QOI 图片',            grad: ['#0e7490', '#22d3ee'], mark: 'QOI' },
    hdr:      { label: 'HDR 高动态图片',      grad: ['#0f766e', '#2dd4bf'], mark: 'HDR' },
    tga:      { label: 'TGA 图片',            grad: ['#0e7490', '#22d3ee'], mark: 'TGA' },
    netpbm:   { label: 'Netpbm 图片',         grad: ['#0e7490', '#22d3ee'], mark: 'PPM' },
    icns:     { label: 'Apple 图标',          grad: ['#0e7490', '#67e8f9'], mark: 'ICNS' },
    heic:     { label: 'HEIF 图片',           grad: ['#0e7490', '#67e8f9'], mark: 'HEIC' },
    livp:     { label: 'Apple Live Photo 包',  grad: ['#0f766e', '#34d399'], mark: 'LIVP' },
    tiff:     { label: 'TIFF 图片',           grad: ['#0e7490', '#2dd4bf'], mark: 'TIFF' },
    psd:      { label: 'Photoshop 文档',      grad: ['#1d4ed8', '#3b82f6'], mark: 'PSD' },
    raw:      { label: '相机 RAW',            grad: ['#3f4a5c', '#94a3b8'], mark: 'RAW' },
    video:    { label: '视频',                grad: ['#5b21b6', '#a78bfa'], mark: '▶' },
    audio:    { label: '音频',                grad: ['#92400e', '#fbbf24'], mark: '♪' },
    font:     { label: '字体',                grad: ['#9d174d', '#f472b6'], mark: 'Aa' },
    archive:  { label: '压缩包',              grad: ['#854d0e', '#facc15'], mark: 'ZIP' },
    apk:      { label: 'Android 应用包',      grad: ['#065f46', '#34d399'], mark: 'APK' },
    exe:      { label: 'Windows 程序',        grad: ['#334155', '#64748b'], mark: 'EXE' },
    iwork:    { label: 'iWork 文档',          grad: ['#1e40af', '#93c5fd'], mark: 'iWork' },
    disk:     { label: '磁盘映像',            grad: ['#334155', '#64748b'], mark: 'IMG' },
    design:   { label: '设计文件',            grad: ['#9d174d', '#f472b6'], mark: 'AI' },
    model:    { label: '3D 模型',             grad: ['#4338ca', '#818cf8'], mark: '3D' },
    cad:      { label: 'CAD 图纸',            grad: ['#b45309', '#fbbf24'], mark: 'CAD' },
    geodata:  { label: '地理信息数据',        grad: ['#0f766e', '#34d399'], mark: 'GIS' },
    pointcloud: { label: '点云 / 坐标点',     grad: ['#4c1d95', '#a78bfa'], mark: 'XYZ' },
    survey:   { label: '测绘观测数据',        grad: ['#9a3412', '#fb923c'], mark: 'SUR' },
    finance:  { label: '金融对账单',          grad: ['#15803d', '#86efac'], mark: 'FIN' },
    hl7:      { label: 'HL7 医疗消息',        grad: ['#0e7490', '#67e8f9'], mark: 'HL7' },
    dicom:    { label: 'DICOM 医学影像',      grad: ['#0f766e', '#5eead4'], mark: 'DCM' },
    nifti:    { label: 'NIfTI 脑影像',        grad: ['#1d4ed8', '#93c5fd'], mark: 'NII' },
    fits:     { label: 'FITS 科学数据',       grad: ['#4c1d95', '#c4b5fd'], mark: 'FITS' },
    molecule: { label: '分子与蛋白结构',      grad: ['#be185d', '#f9a8d4'], mark: 'MOL' },
    gcode:    { label: 'G-code 加工路径',     grad: ['#b45309', '#fcd34d'], mark: 'G' },
    pcb:      { label: 'PCB 制造文件',        grad: ['#047857', '#6ee7b7'], mark: 'PCB' },
    step:     { label: 'BIM / STEP 模型',     grad: ['#1e40af', '#60a5fa'], mark: 'BIM' },
    pcap:     { label: '网络抓包',            grad: ['#7c3aed', '#c4b5fd'], mark: 'NET' },
    edi:      { label: 'EDI 业务报文',        grad: ['#9a3412', '#fdba74'], mark: 'EDI' },
    binary:   { label: '文件',                grad: ['#334155', '#64748b'], mark: '?' }
  };

  const SPECIAL = {
    dockerfile: 'dockerfile', makefile: 'makefile', 'cmakelists.txt': 'cmake',
    license: 'text', licence: 'text', readme: 'text', changelog: 'text',
    authors: 'text', notice: 'text', 'package.json': 'json', '.gitignore': 'gitignore',
    '.env': 'env', '.npmrc': 'npmrc', '.editorconfig': 'editorconfig'
  };

  function classify(name) {
    if (!name) return 'binary';
    const low = String(name).toLowerCase();
    if (SPECIAL[low]) return low === 'json' ? 'code' : 'code';
    if (/\.nii\.gz$/.test(low)) return 'nifti';
    const i = low.lastIndexOf('.');
    let ext = '';
    if (i > 0) ext = low.slice(i + 1);
    else if (i === 0) ext = low.slice(1); // 例如 .gitignore
    if (SPECIAL[ext]) return 'code';
    return EXT[ext] || 'binary';
  }

  function extOf(name) {
    const low = String(name || '').toLowerCase();
    if (/\.nii\.gz$/.test(low)) return 'nii.gz';
    const i = low.lastIndexOf('.');
    if (i > 0) return low.slice(i + 1);
    if (i === 0) return low.slice(1);
    return '';
  }

  const LANG = {
    js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript',
    ts: 'typescript', tsx: 'typescript', mts: 'typescript', cts: 'typescript', json: 'json', jsonc: 'json', json5: 'json',
    xml: 'xml', xsl: 'xml', xslt: 'xml', html: 'xml', htm: 'xml', xhtml: 'xml', svg: 'xml',
    css: 'css', scss: 'scss', less: 'less', vue: 'xml', svelte: 'xml',
    py: 'python', pyw: 'python', pyi: 'python', java: 'java', c: 'c', h: 'c',
    cpp: 'cpp', cc: 'cpp', cxx: 'cpp', hpp: 'cpp', hh: 'cpp', cs: 'csharp',
    go: 'go', rs: 'rust', rb: 'ruby', php: 'php', swift: 'swift', kt: 'kotlin', kts: 'kotlin',
    dart: 'dart', lua: 'lua', r: 'r', sql: 'sql', sh: 'bash', bash: 'bash', zsh: 'bash',
    bat: 'dos', cmd: 'dos', ps1: 'powershell', psm1: 'powershell', vbs: 'vbnet',
    yml: 'yaml', yaml: 'yaml', toml: 'ini', ini: 'ini', cfg: 'ini', conf: 'ini', env: 'ini',
    properties: 'properties', tex: 'latex', bib: 'latex',
    kt_: 'kotlin', scala: 'scala', sc: 'scala', groovy: 'groovy', gradle: 'groovy',
    m: 'objectivec', mm: 'objectivec', asm: 'x86asm', s: 'x86asm', nasm: 'x86asm',
    perl: 'perl', pl: 'perl', pm: 'perl', el: 'lisp', clj: 'clojure', cljs: 'clojure',
    ex: 'elixir', exs: 'elixir', erl: 'erlang', hs: 'haskell', ml: 'ocaml',
    fs: 'fsharp', f90: 'fortran', pas: 'delphi', d: 'd', nim: 'nim',
    graphql: 'graphql', gql: 'graphql', proto: 'protobuf', mk: 'makefile', cmake: 'cmake',
    dockerfile: 'dockerfile', makefile: 'makefile', tf: 'ini', hcl: 'ini', nix: 'nix',
    md: 'markdown', markdown: 'markdown', mdx: 'markdown', mkd: 'markdown',
    srt: 'plaintext', vtt: 'plaintext', log: 'plaintext', txt: 'plaintext',
    gitignore: 'plaintext', editorconfig: 'ini', npmrc: 'ini'
  };

  function languageFor(ext) {
    return LANG[(ext || '').toLowerCase()] || '';
  }

  const IMAGE_PLAIN = ['jpg', 'jpeg', 'jfif', 'pjpeg', 'pjp', 'png', 'apng', 'gif', 'webp', 'bmp', 'dib', 'svg', 'ico', 'cur', 'avif'];
  const IMAGE_LIKE = ['image', 'heic', 'tiff', 'psd', 'raw'];
  const TEXT_LIKE = ['markdown', 'text', 'code'];

  function mimeFor(name) {
    const ext = extOf(name);
    const m = {
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp',
      bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/x-icon', avif: 'image/avif',
      heic: 'image/heic', heif: 'image/heif', livp: 'application/x-apple-live-photo', tif: 'image/tiff', tiff: 'image/tiff', psd: 'image/vnd.adobe.photoshop',
      pdf: 'application/pdf', zip: 'application/zip', rar: 'application/vnd.rar', '7z': 'application/x-7z-compressed',
      mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg',
      mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
      doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      md: 'text/markdown', txt: 'text/plain', json: 'application/json', html: 'text/html', xml: 'application/xml',
      csv: 'text/csv', epub: 'application/epub+zip', rtf: 'application/rtf', odt: 'application/vnd.oasis.opendocument.text',
      ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', apk: 'application/vnd.android.package-archive',
      exe: 'application/vnd.microsoft.portable-executable',
      ofd: 'application/ofd', fb2: 'application/x-fictionbook+xml', icns: 'image/icns',
      dwg: 'image/vnd.dwg', dxf: 'image/vnd.dxf', dwf: 'model/vnd.dwf', dwfx: 'model/vnd.dwfx+xps',
      kml: 'application/vnd.google-earth.kml+xml', kmz: 'application/vnd.google-earth.kmz',
      gpx: 'application/gpx+xml', geojson: 'application/geo+json', gml: 'application/gml+xml',
      shp: 'application/x-esri-shape', shx: 'application/x-esri-shape-index', dbf: 'application/x-dbf',
      prj: 'text/plain', wkt: 'text/plain', las: 'application/vnd.las', laz: 'application/vnd.laszip',
      dat: 'text/plain', xyz: 'text/plain', pts: 'text/plain',
      tga: 'image/x-tga', ppm: 'image/x-portable-pixmap', pgm: 'image/x-portable-graymap', pbm: 'image/x-portable-bitmap',
      qoi: 'image/qoi', hdr: 'image/vnd.radiance', pic: 'image/vnd.radiance',
      mobi: 'application/x-mobipocket-ebook', azw: 'application/x-mobipocket-ebook', azw3: 'application/x-mobipocket-ebook', prc: 'application/x-mobipocket-ebook',
      cbz: 'application/vnd.comicbook+zip', cbr: 'application/vnd.comicbook-rar', cb7: 'application/x-cb7', cbt: 'application/x-cbt',
      sketch: 'application/x-sketch', fig: 'application/figma', xd: 'application/vnd.adobe.xd', ai: 'application/postscript', eps: 'application/postscript',
      obj: 'model/obj', stl: 'model/stl', ply: 'model/ply', '3mf': 'model/3mf', gltf: 'model/gltf+json', glb: 'model/gltf-binary',
      eml: 'message/rfc822', mht: 'multipart/related', mhtml: 'multipart/related',
      wps: 'application/vnd.ms-works', et: 'application/vnd.ms-excel', dps: 'application/vnd.ms-powerpoint',
      pages: 'application/vnd.apple.pages', numbers: 'application/vnd.apple.numbers', key: 'application/vnd.apple.keynote',
      ofx: 'application/x-ofx', qfx: 'application/x-ofx', qif: 'application/x-qif', mt940: 'text/plain', mt942: 'text/plain',
      hl7: 'application/hl7-v2', dcm: 'application/dicom', dicom: 'application/dicom',
      nii: 'application/x-nifti', 'nii.gz': 'application/x-nifti', fits: 'image/fits', fit: 'image/fits', fts: 'image/fits',
      pdb: 'chemical/x-pdb', ent: 'chemical/x-pdb', mol: 'chemical/x-mdl-molfile', sdf: 'chemical/x-mdl-sdfile', sd: 'chemical/x-mdl-sdfile',
      gcode: 'text/x-gcode', nc: 'text/x-gcode', ngc: 'text/x-gcode', gco: 'text/x-gcode', tap: 'text/x-gcode',
      gbr: 'application/vnd.gerber', ger: 'application/vnd.gerber', gbx: 'application/vnd.gerber',
      gtl: 'application/vnd.gerber', gbl: 'application/vnd.gerber', gts: 'application/vnd.gerber', gbs: 'application/vnd.gerber',
      gto: 'application/vnd.gerber', gbo: 'application/vnd.gerber', gtp: 'application/vnd.gerber', gbp: 'application/vnd.gerber',
      gko: 'application/vnd.gerber', gm1: 'application/vnd.gerber', drl: 'text/x-excellon', xln: 'text/x-excellon', excellon: 'text/x-excellon',
      ifc: 'application/x-step', step: 'model/step', stp: 'model/step',
      pcap: 'application/vnd.tcpdump.pcap', pcapng: 'application/x-pcapng', cap: 'application/vnd.tcpdump.pcap',
      edi: 'application/edi', x12: 'application/edi-x12', edifact: 'application/edifact',
      '7z': 'application/x-7z-compressed', tar: 'application/x-tar', gz: 'application/gzip', xz: 'application/x-xz', bz2: 'application/x-bzip2'
    };
    return m[ext] || 'application/octet-stream';
  }

  return {
    EXT: EXT, META: META, classify: classify, extOf: extOf, languageFor: languageFor,
    mimeFor: mimeFor, IMAGE_PLAIN: IMAGE_PLAIN, IMAGE_LIKE: IMAGE_LIKE, TEXT_LIKE: TEXT_LIKE
  };
});