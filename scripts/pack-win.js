#!/usr/bin/env node
/* 打包 Windows 64 位绿色版：@electron/packager + resedit 校验收尾 + zip */
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const pkg = require(path.join(ROOT, 'package.json'));
const APP_NAME = '星阅';
const PRODUCT = '星阅 AstroRead';
const VERSION = pkg.version;
const FINAL_DIR_NAME = `星阅-AstroRead-${VERSION}-Windows-x64`;

const IGNORE = [
  /^\/dist($|\/)/,
  /^\/scripts($|\/)/,
  /^\/test-files($|\/)/,
  /^\/docs($|\/)/,
  /^\/assets\/icon_raw\.png$/,
  /^\/\.git($|\/)/,
  // 以下依赖只服务于 Node 端或渲染端未用到的文件，浏览器端已用打包好的 UMD / 单文件
  /^\/node_modules\/(echarts|zrender|lodash|tslib|uuid|highlight\.js|@types|codepage|canvas|path2d-polyfill|@mapbox|word|wmf|cfb|ssf|adler-32|frac|prettier)(\/|$)/,
  /^\/node_modules\/7zip-bin(\/|$)/,
  /^\/node_modules\/pdfjs-dist\/(legacy|web|types|image_decoders)(\/|$)/,
  /^\/node_modules\/pdfjs-dist\/build\/(pdf\.js|pdf\.worker\.js|pdf\.sandbox\.js|pdf\.sandbox\.min\.js|pdf\.worker\.entry\.js)$/,
  /^\/node_modules\/@highlightjs\/cdn-assets\/(styles|es)(\/|$)/,
  /^\/node_modules\/@highlightjs\/cdn-assets\/highlight\.js$/,
  /^\/node_modules\/ag-psd\/(?!dist(\/bundle\.js)?$)/,
  /^\/node_modules\/heic2any\/(?!dist(\/|$))/,
  /^\/node_modules\/docx-preview\/(?!dist(\/docx-preview\.min\.js)?$)/,
  /^\/node_modules\/pptx-preview\/(?!dist(\/pptx-preview\.umd\.js)?$)/,
  /^\/node_modules\/marked\/(?!marked\.min\.js$)/,
  /^\/node_modules\/dompurify\/(?!dist(\/purify\.min\.js)?$)/,
  /^\/node_modules\/jszip\/(?!dist(\/jszip\.min\.js)?$)/,
  /^\/node_modules\/utif\/(?!UTIF\.js$)/,
  /^\/node_modules\/turndown\/(?!dist(\/turndown\.js)?$)/,
  /^\/node_modules\/turndown-plugin-gfm\/(?!dist(\/turndown-plugin-gfm\.js)?$)/,
  /\.map$/,
  /\.d\.ts$/,
  /\.tsbuildinfo$/,
  /^\/node_modules\/[^/]+\/(README|CHANGELOG|HISTORY)[^/]*$/i,
];

const USAGE_TEXT = `星阅 AstroRead ${VERSION} · 使用说明
========================================

一个窗口，读懂所有文件。

【启动】
· 安装版：运行安装程序，按提示安装后从桌面或开始菜单启动「星阅 AstroRead」，可在「设置 → 应用」中卸载。
· 绿色版：解压后双击「星阅.exe」即可运行，免安装。
不需要安装 Office / WPS，也不需要联网。首次打开若 Windows 弹出「已保护你的电脑」提示，点「更多信息 → 仍要运行」即可。

【性能优化（v0.10.17 新增 / 优化）】
· 启动：Markdown 渲染与 HTML 净化组件改为首次预览 / 打开更新公告时再加载，启动解析量更小；
  启动时不再同时探测磁盘盘符，先显示主页与上次文件夹，空闲时再补齐盘符。
· 大目录：文件列表先画出前 140 项，其余自动分片补齐；数千个文件的目录打开和切换更顺畅。
· 搜索：输入时合并连续按键并在中文输入法选词结束后再筛选，清空搜索立即恢复。
· 大图：普通大体积 JPEG / AVIF 先读首尾小块判断是否内嵌动态照片，不再为了扫描整张读入。
· 大文本编辑：超大文本输入时字数 / 行号与行号栏合并更新，长文本编辑不再因行号栏卡顿。
· 界面：灯箱、设置 / 更新与确认弹窗、拖放蒙层及 3D / 漫画 / 行业 HUD 移除多余模糊效果，
  鼠标移动、滚动与切换更跟手。

【更详细的文件属性与属性页流畅度（v0.10.16 新增 / 修复）】
· 基础信息更完整：新增完整路径、所在文件夹、文件索引号、硬链接数、占用磁盘空间、存储块大小、
  只读 / 可读写与权限信息；文件夹额外显示项目数、子项总大小与常见子项类型。
· 图片：解析 JPEG / PNG / GIF / WebP / BMP / SVG / ICO / PSD / TIFF / HEIF / AVIF / QOI / HDR / TGA 等
  编码细节（位深、颜色通道、渐进/基线、帧数、动画、透明度、DPI、色彩配置、EXIF、XMP 等）。
· 文本与代码：编码、BOM、行数、字符数、汉字数、词数、空行、最长/平均行、换行符；CSV 另显示
  分隔符、列数、表头与数据行；Markdown / 代码 / HTML / JSON 分别统计结构信息。
· 文档与表格：Office / WPS / ODF / EPUB / RTF / PDF 读取段落、标题、图片、表格、幻灯片、工作表、
  批注、页眉页脚、字体、页数、页面尺寸、文档属性等结构与元数据。
· 音视频：显示容器、编码、时长、画面尺寸、码率与 ID3 / Vorbis 等标签；压缩包显示条目数、压缩率、
  加密条目与主要文件类型；字体、3D 模型、CAD / GIS / 点云、科研与行业格式显示对应结构摘要。
· 属性打开时先立即显示基础信息，再在后台补全详细分区；属性弹窗改为纯色面板并移除全屏模糊，
  修复打开属性页时鼠标发飘、明显卡顿的问题。
· 深层解析全部在本机离线完成；容器展开与大型文件按边界限制读取，不会卡住界面。

【编辑退出与文件属性（v0.10.15 新增 / 修复）】
· 图片编辑：工具条新增「← 返回预览」，按 Esc 也能退出。有未保存的旋转 / 翻转 / 滤镜修改时，
  会弹出「保存并继续 / 不保存 / 取消」：保存会写回原文件并刷新预览，不保存则不改动原文件；没有修改时直接返回。
· PDF 页面整理：工具条新增「← 返回预览」并支持 Esc，同样先询问未保存修改。
· 源码编辑（KML / DXF / PDB 等）：点「返回预览」或按 Esc 时，如果修改还没保存会先询问，不再直接丢弃修改。
· Markdown / RTF / 旧版 .doc·.ppt：新增「阅读 / 编辑」切换（Markdown 为「阅读 / 所见即所得 / 源码」），
  按 Esc 可从编辑态退回阅读态；切换阅读模式会保留未保存内容与未保存标记，不会丢改动。
· 文件属性：在文件列表右键菜单、预览区右上角「⋯」菜单或全屏灯箱工具条点「属性」，
  也可以按 Alt+Enter 打开。文件夹、文本、代码、图片、文档、表格、演示、PDF、音视频、压缩包内条目都能查看。
  - 基础信息：名称、类型（含 MIME）、大小（可读与精确字节）、扩展名、所在文件夹、修改 / 创建 / 访问时间、隐藏属性。
  - 图片：格式、尺寸、宽高比、总像素、EXIF 拍摄信息（相机、镜头、拍摄时间、快门、光圈、ISO、焦距、曝光补偿、
    白平衡、方向、GPS 坐标等）；没有 EXIF 时会明确说明。
  - 文本 / 代码 / Markdown / CSV：编码、行数、字符数、换行符类型；Markdown 另显示标题数。
  - 音视频：时长、视频画面尺寸与宽高比（取决于系统解码器，无法读取时会提示）。
  - PDF：PDF 版本；文件夹：包含项目数（文件夹 / 文件）；实况照片：厂商、配对视频或内嵌说明。
· 属性弹窗支持一键「复制属性」为纯文本和「在文件夹中显示」，按 Esc、点「关闭」或点击遮罩关闭。
  压缩包内虚拟条目为只读属性，「在文件夹中显示」不可用；所有属性读取都在本机完成，不上传任何内容。

【文件管理：重命名 / 移动到 / 删除（v0.10.14 新增）】
· 入口：文件列表右键菜单、预览区右上角「⋯」文件操作菜单；快捷键 F2 重命名、Delete 删除。文件和文件夹都支持。
· 重命名：弹窗默认只选中主文件名（扩展名保留在选区外）；名称不能为空、不能含 / \ : * ? " < > | 等字符，
  不能以空格或句点结尾，也不能使用 CON / PRN / AUX / NUL / COM1–9 / LPT1–9 等系统保留名。
  非法名称与同名冲突会在弹窗内直接提示，绝不覆盖已有项目。
· 移动到…：先选系统文件夹（可选任意磁盘或新建文件夹）再移动；不会覆盖目标同名项目，
  也不允许把文件夹移动到它自己或子文件夹内；跨磁盘移动会先复制再移除原项目。
· 删除：确认后默认移到系统回收站，可在回收站还原；回收站不可用时会再次询问是否永久删除（无法撤销）。
  删除当前预览项目后会清空预览和选中状态；删除文件夹会连同内部内容一起处理。
· 实况照片的配对视频不会随静态图自动改名、移动或删除，界面会给出提示，请按同样方式单独处理。
· 边界：仅支持当前文件夹内单个项目，不提供批量多选、同名覆盖或应用内撤销；
  压缩包内虚拟条目与「多文件列表」不显示文件操作。

【全平台实况 / 动态照片（v0.10.13 新增）】
· Apple Live Photo：
        · 同名静态图 + 视频配对：.HEIC / .JPG / .JPEG 搭配 .MOV / .MP4 / .M4V；
          编辑版 IMG_E1234.JPG 也能自动配到 IMG_1234.MOV（反向同理）。
        · 支持 .livp 压缩包：直接解包其中的静态图与 MOV，在应用内播放。
· Android Motion Photo 1.0 / MicroVideo：
        · 支持 JPEG、HEIC、AVIF 主图尾部内嵌 MP4，读取 MotionPhoto / Container Directory / MicroVideoOffset，
          自动裁掉视频末尾的厂商附加数据。
        · 逐家适配：小米 / Redmi（MVIMG_*、MicroVideo、HyperOS 3 标准 Motion Photo）、Google Pixel、
          OPPO / 一加 / realme（OpCamera、OLIVE_*、cameralbum! 尾标）、vivo / iQOO（IMG_LP_* 同名 JPG+MP4、VCamera）、
          三星（MotionPhoto_Data、SEFH / SEFT 目录尾标）、华为 / 荣耀（v6_f / LIVE_ 60 字节尾标）、
          魅族（MZCamera）、努比亚（nubiaVpfile 尾标）。
· 播放方式：图片左上角出现厂商按钮（苹果实况 / 小米动态照片 / Pixel 动态照片 / OPPO 实况 / 三星动态照片 等）
  与格式标签（如 HEIC + MOV、JPG 内嵌 MP4）；点击「播放」开始，点击「停止」或视频画面回到静态图，播完自动停止。
  视频播放时下方缩放 / 旋转 / 全屏工具条仍可正常使用。
· 性能与边界：JPG 先显示静态画面，后台扫描到内嵌视频后再出现播放按钮；
  视频编码由系统 Chromium 解码，H.264 可直接播放，部分 HEVC 需要系统已安装 HEVC 解码扩展，否则会提示并保留静态图。

【HTML 元素检查与专业格式源码编辑（v0.10.12 新增）】
· HTML 预览工具栏选择「元素检查」：鼠标悬停页面元素会高亮并显示标签，点击即可在右侧查看
  标签名、id/class、DOM 路径（可点击切换祖先）、盒模型、HTML 属性、40+ 计算样式（含 ::before/::after）、
  文本内容与 HTML 片段；支持复制选择器、复制全部信息，以及一键切换到「源码」修改页面。
· KML / GPX / GeoJSON / DXF / PDB / SDF / OFX / HL7 / G-code / Gerber / IFC / STEP / EDI / OBJ / glTF / STL / PLY / FB2
  等文本型专业格式，预览顶部会出现「编辑源码」按钮：带行号、保留编码、未保存标记，保存后自动刷新预览；
  二进制内容会被识别并拒绝进入源码编辑，避免误损坏文件。

【Office 与 WPS 直接编辑增强（v0.10.12 新增）】
· .wps / .dps / .et 改按文件内容识别：现代 WPS 文件可直接编辑、保存原地写回；
  双击 DOCX / PPTX / WPS 演示中的文字可直接跳到对应编辑框。
· .xls / .et 表格按文件头判断格式并保留原格式保存；CSV / XLSX / XLS / ODS / DOCX / PPTX / ODT / ODP / RTF / TXT / 代码默认支持编辑。
· 旧版二进制 .doc / .wps / .ppt / .dps 不能原地重写：打开后可编辑提取出的文字或大纲，
  点击「另存为 .docx / .pptx」会在同一文件夹生成「(编辑版)」副本，原文件保持不变；
  旧版 .ppt / .dps 按每页 1 个标题 + 最多 6 行正文重排为简洁副本。
· 边界：PDF 为页面整理（旋转 / 排序 / 删除另存），图片支持旋转 / 翻转 / 滤镜；
  DWG / SHP / LAS / LAZ / EPUB / MOBI / 压缩包 / 音视频等二进制格式以预览为主，不能直接编辑。

【启动与打开更快（v0.10.11 新增）】
· 预览引擎、ZIP 组件与 Markdown 转换库改为按需加载，启动只同步加载界面必需的小体积脚本；
  首屏显示后利用空闲时间预取预览引擎与常用小依赖，首次打开文件与压缩包依然即时。
· 上次文件夹的缓存列表直接显示；后台扫描回来内容没变化时不再重写本地缓存，界面响应更快。
· 文件很多的文件夹：屏幕外的卡片与列表行跳过多余排版绘制；大目录扫描分批更高效。

【启动更快（v0.10.10 新增）】
· 启动时一次同步取回存档、主题、布局与基础路径，首屏不再排队等待多次进程通信；
  首帧前就套用深色/浅色主题与云母底纹，不会先闪一下默认界面。
· 创建窗口的同时后台预热磁盘列表和上次打开的文件夹，网络盘暂时连不上也不会卡住启动。
· 下次启动会先直接显示上次文件夹的文件列表（本地轻量快照），后台扫描完成后再静默刷新，
  目录没有变化时不会闪烁或回到顶部。
· 文件列表排序复用同一个中文排序器，进入文件夹和切换排序更快。

【超窄文件栏的「打开」菜单（v0.10.9 修复）】
· 「打开」下拉菜单不再向左溢出被文件列表裁掉：无论文件列表拖到多窄（包括 121px 超窄模式），
  菜单都会完整显示在按钮下方；贴近窗口边缘时自动收回到可见范围内。

【文件列表可拖得更窄（v0.10.8 新增）】
· 文件列表收起阈值从 200px 降到 120px：展开状态下可从默认 412px 连续拖窄到 121px，
  再向左拖到底才自动收起；左侧导航与文件列表都展开时，预览区最多再多出 80px 宽度。
· 宽度低于 176px 自动进入超窄模式：隐藏统计副标题，打开 / 刷新 / 收起按钮图标化，
  路径、搜索、排序与视图切换各占一行；列表只保留图标与文件名，隐藏类型、大小和日期，
  网格视图变为紧凑单列卡片；文件名、搜索框与收起入口仍完整可用，不会横向溢出。

【导航轨更窄（v0.10.7 新增）】
· 左侧导航轨默认宽度从 68px 收窄到 56px，图标按钮与分组仍居中；顶部 logo 与「收起」
  按钮改为上下排列，不再并排挤满整行，宽导航模式（拖宽到 136px 以上）保持横向布局。
· 旧版保存的默认 68px 导航轨宽度会在升级后自动变为 56px，手动拖宽的自定义宽度保留。
· 导航轨可拖窄到 49px，继续向左拖到底仍会自动收起；默认三栏布局下右侧预览多出 12px 宽度。

【折叠空隙收紧（v0.10.6 新增）】
· 有面板折叠时，折叠条之间、折叠条与相邻面板及窗口左右边缘的间距同步收紧：
  面板间距从 10px 减到 4px，窗口左右边距从 14px 减到 8px。
· 左侧导航与文件列表同时折叠时，折叠条之前的空隙从 34px 减到 16px，预览区再多出
  18px 可用宽度；折叠条仍保持 34px 宽，可点击展开或拖出调宽。
· 面板全部展开后恢复原来的 10px / 14px 间距，不影响正常三栏布局。

【折叠条更窄（v0.10.5 新增）】
· 导航栏、文件列表与预览面板折叠后的「展开导航 / 展开列表 / 展开预览」竖条宽度
  从 46px 收窄到 34px，图标、文字字号与间距同步收紧，仍有足够大的点击与拖出区域。
· 左侧两栏同时折叠时合计少占 24px 宽度，预览区更宽；展开后的面板宽度不变。

【窄栏显示修复（v0.10.4 新增）】
· 文件列表拖窄、小窗口或高缩放下，文件面板的标题、统计信息和操作按钮会自动换行，
  路径栏、搜索框各占一行，排序与视图切换保持完整宽度，不再挤压或截断。
· 窄面板的列表改为两行条目：第一行是文件名与大小，第二行是类型与修改日期，
  文件名始终完整显示（过长时以省略号收尾）；表头不会竖排，日期列不会被裁切。
· 面板宽度小于 300px 时自动隐藏修改日期、只保留当前文件夹路径，优先把文件名、
  类型和大小显示清楚；面板拖宽后恢复原来的表格列表。

【更新更稳更快（v0.10.3 新增）】
· 镜像源扩充：内置更新线路从 3 个增加到 6 个（gh.nxnow.top、gh-proxy.com、gh.monlor.com、
  github.ednovas.xyz、gh-proxy.org、ghproxy.net 兜底），jsDelivr 清单节点从 2 个增加到 5 个，
  GitHub API 镜像也同步增加；检查更新和下载会自动选择当前网络下可用的最快线路。
· 高速直连：新版更新清单附带自有 CDN 安装包直链，单线程和 4 路并发实测都比 GitHub 代理快很多；
  文件仍会校验大小、PE 文件头和 SHA-256，校验不通过会自动清除并换源重下。
· 多线程分段：8 MB 以上的安装包支持 4 路并发、每块 2 MB 的分段下载；暂停、断线或换源后
  已完成分块会保留，继续下载只补缺失部分；轻量文件仍使用原来的 2 MB 顺序断点续传。
· 说明：从 v0.10.2 及更早版本升级到本版时，旧客户端还不认识 CDN 直链，但能读取清单里新增的
  可用代理镜像完成升级；安装 v0.10.3 后，后续版本更新会自动启用 CDN 直链和多线程下载。

【支持的主要格式】
· 文档：Word（.docx / .docm / .dotx 完整渲染）、旧版 Word（.doc / .dot / .wps，提取文字）、
        RTF、OpenDocument（.odt / .ott）、PDF、EPUB 电子书、FB2 电子书、OFD 版式文档（文本与图片）、
        Markdown（.md）、纯文本（自动识别 UTF-8 / GBK / UTF-16 等编码）、vCard / EML / MHT、各语言源代码
· 表格：Excel（.xlsx / .xlsm / .xlsb / .xls / .et）、OpenDocument 表格（.ods）、CSV / TSV
· 演示：PowerPoint（.pptx / .pptm / .ppsx）、旧版 PowerPoint（.ppt / .dps，提取文字）、OpenDocument 演示（.odp）
· 图片：JPG、PNG、GIF、WebP、BMP、SVG、ICO、AVIF、TGA、Netpbm（PPM / PGM / PBM / PNM）、Apple ICNS 图标、
        苹果 HEIC / HEIF 照片（内置解码）、TIFF 多页、Photoshop PSD / PSB、QOI 无损图像、
        Radiance HDR / PIC 高动态范围图像（自动曝光 + Reinhard 色调映射）、
        相机 RAW（CR2 / CR3 / NEF / ARW / DNG / ORF 等，提取内嵌预览图）
· 实况 / 动态照片：
        · Apple Live Photo：同名 .HEIC / .JPG / .JPEG + .MOV / .MP4 / .M4V，编辑版 IMG_E*.JPG 自动配对，支持 .livp 压缩包；
          左上角显示「苹果实况」按钮与格式标签，可直接播放
        · Android Motion Photo 1.0 / MicroVideo：JPEG / HEIC / AVIF 内嵌 MP4，识别小米 / Redmi、Google Pixel、
          OPPO / 一加 / realme、vivo / iQOO、三星、华为 / 荣耀、魅族、努比亚等厂商布局并自动裁掉尾标后播放
· 影音：MP4、MOV、WebM、MKV、AVI、M4V、3GP 等视频；MP3、WAV、FLAC、AAC、M4A、OGG 等音频（带封面显示）
· 压缩包：ZIP 与 Android APK（查看内含文件与图标，点击条目直接预览）；RAR、7Z、TAR、GZ、BZ2、XZ、ZSTD、CAB、ISO 等
        由内置 7za 组件列出压缩包内容；.tar.gz / .tar.bz2 / .tar.xz 会自动展开列出内部文件
· 其他：字体（TTF / OTF / TTC / WOFF / WOFF2，直接预览字形）、Windows 程序（PE 头信息）、
        iOS / macOS Pages · Numbers · Keynote（提取可读文字与文件信息）、未知二进制十六进制查看
· 漫画、Kindle、设计稿与 3D（v0.9.3 新增）：
        · 漫画：CBZ / CBR / CB7 / CBT，自然排序，翻页 / 页码跳转 / 缩放 / 旋转 / 拖动 / 缩略图目录 / 键盘快捷键
        · Kindle：MOBI / AZW / PRC 正文、封面、EXTH 作者与简介、插图；纯 KF8（AZW3）当前显示封面与书籍信息并提示边界
        · 设计稿：AI（PDF 兼容层第 1 页）、EPS（DOS EPS 内嵌 TIFF 预览）、Sketch、FIG、XD 的内嵌预览与图层 / 文本 / 文档信息
        · 3D 模型：OBJ / STL / PLY / 3MF / glTF / GLB，透视渲染、真实三维光照，拖动旋转 / 滚轮缩放 / 双击复位 / 线框 / 自动旋转
· CAD 与地理测绘（v0.8.0 新增）：
        · CAD 图纸：DWG（R12–2018+）、DXF、DWFx、SXF、Jw_cad，支持图层开关、多图纸切换与缩放平移
        · 地理信息：Shapefile（SHP/DBF/SHX/PRJ/CPG，可单独打开 DBF / PRJ）、KML、KMZ、GPX、GeoJSON、GML
        · 点云与测绘：LAS 点云（高程 / 分类着色）、CASS 坐标数据 .dat、XYZ、PTS 坐标点；LAZ 提示转 LAS
· 行业专业格式（v0.10.0 新增）：
        · 金融对账单：OFX / QFX / QIF / MT940 / MT942，账户概览、收支统计、交易筛选与搜索
        · 医疗健康：HL7 v2 检验 / 就诊消息（患者信息、检验结果与异常标记、全部段）；DICOM Part 10 医学影像
          （未压缩 8 / 16 / 32 位灰度与 8 位 RGB、窗宽窗位、软组织窗 / 肺窗 / 骨窗等预设）；NIfTI-1 神经影像
          （.nii 与 .nii.gz，轴位切片、窗宽窗位、自动窗）
        · 科研数据：FITS 天文与科学图像（主 HDU 二维图像、BITPIX 8–64 与浮点、BSCALE/BZERO、星云伪彩 / 灰度、完整头卡）；
          SDF / MOL V2000 多记录分子（分子式、相对分子质量、属性字段、三维球棍 / 空间填充）；PDB 蛋白质结构
          （1CRN 等真实结构，ATOM / HETATM、残基与链、自动成键、三维旋转 / 缩放 / 自动旋转）
        · 制造与电子：G-code（G0/G1/G2/G3、G20/G21、G90/G91、G92、F/E，按 Z 分层三维路径、层数滑杆、空程显隐）；
          Gerber RS-274X（C/R/O/P 孔径、G01/G02/G03 圆弧、G36/G37 区域）自动叠加同目录同主文件名多层光绘（GTL / GBL /
          GTS / GBS / GTO / GBO / GTP / GBP / GKO / GM1 / GBR 等）与 Excellon 钻孔（DRL / XLN），可逐层开关与缩放
        · 建筑与机械：IFC4 项目 / 场地 / 楼层标高、空间、构件分类、属性集与实体类型分布；STEP AP 文件头、产品列表、
          实体类型计数、几何拓扑统计与 CARTESIAN_POINT 包围盒
        · 网络与供应链：pcap（经典）与 pcapng 抓包解码（Ethernet / SLL / Loopback / Raw IP、IPv4/IPv6、TCP/UDP/ICMP/ARP、
          DNS / HTTP / TLS 摘要、协议分布、主要会话、数据包详情与十六进制）；X12（850 / 810 / 856 等）与 EDIFACT
          （ORDERS / INVOIC 等）单据头、往来方、行项目与全部段表
        · 边界：行业格式均为只读离线预览；DICOM 压缩传输语法（JPEG 等）与封装像素、NIfTI 仅展示第 1 时相轴位切片、
          FITS 仅解析主 HDU 二维图像、SDF 仅 V2000（V3000 提示边界）、PDB 超过 2200 个原子不做距离成键推断、
          IFC / STEP 不重建 B-Rep 曲面与装配变换、抓包最多解析 5000 个包且每筛选仅展示前 500 行、EDI 不校验业务规则

【操作方式】
· 打开文件 / 文件夹：首页点「打开文件」多选文件或「打开文件夹」；浏览文件夹时，文件列表顶部始终有「打开」下拉菜单
  （Ctrl + O 打开文件，Ctrl + Shift + O 打开文件夹），不用先回首页；也可以把文件 / 文件夹直接拖进窗口。
· 外部打开默认沉浸看文件（v0.8.1 新增）：从桌面、资源管理器、命令行、开始菜单二次启动或拖放文件进窗口时，
  左侧导航栏和文件列表默认收起为两条展开条，预览区铺满窗口；点左侧「展开导航」「展开列表」即可恢复浏览，
  这次折叠不会改写你已保存的布局偏好。从外部打开文件夹时仍按常规展开文件列表。
· 单击与双击：单击任意文件即在右侧预览；双击文件夹进入，双击图片打开全屏灯箱；其它文件双击不会启动外部程序。
  需要调用系统默认程序时，请用预览区右上角「外部打开」或右键菜单「用系统默认程序打开」。
· 切换文件：↑ / ↓ 方向键；Shift + ← / → 上一个 / 下一个文件；Alt + ← / → 后退 / 前进；
  Backspace 返回上一级；F5 刷新；Ctrl + F 搜索筛选；Enter 进入文件夹或全屏查看图片；
  F2 重命名当前项目，Delete 移入回收站（确认后）。
· 看图：滚轮缩放、按住拖动、双击放大 / 还原，工具栏可旋转 90°、1:1 原始尺寸、全屏灯箱（空格键）。
· 漫画与 3D 模型：漫画阅读器支持 ← / → / PageUp / PageDown / 空格翻页，双击画面适应窗口，点「目录」展开页面缩略图；
  3D 模型可拖动旋转、滚轮缩放、双击复位，右上角可切换线框叠加与自动旋转。
· 右上角可切换深色 / 浅色主题，列表区可切换网格 / 列表视图与排序方式。
· 右键文件可「重命名」「移动到…」「删除」「在文件夹中显示」「用系统默认程序打开」「复制文件路径」。
· 预览区右上角的按钮：上一个 / 下一个、在文件夹中显示、「外部打开」（用系统默认程序打开，不改变当前预览）、
  「⋯」文件操作（重命名 / 移动到… / 复制文件路径 / 删除）。

【开机自启动（v0.9.2 新增）】
· 设置 → 系统与托盘新增「开机自动启动」开关，默认开启；登录 Windows 后自动打开星阅。
· 关闭后立即从当前用户启动项移除（Run 与 StartupApproved），仍可随时从桌面或开始菜单打开；
  开启时写入当前程序路径（星阅.exe）；绿色版移动目录后下次启动会自动更新启动项路径。
· 启动时若发现启动项已被 Windows「任务管理器 → 启动应用」手动禁用，会保留禁用状态并在设置页提示；
  只有重新打开开关或启动项缺失时才写入，不覆盖你在系统里的选择。
· 写入或移除启动项失败会在设置页显示原因；安装版卸载时会同步清理「星阅 AstroRead」启动项。

【云母材质（v0.9.1 新增）】
· 设置 → 外观 → 窗口材质：可选「纯色 / 云母」。Windows 11 22H2（build 22621）及以上首次启动默认启用云母，其它系统默认保持纯色。
· 云母（Mica）使用 Windows 11 原生窗口材质，把桌面壁纸的柔和色调透入标题栏、导航轨、文件列表、预览区与弹窗；
  浅色 / 深色主题各自适配半透明面板、描边与薄高光，首页使用磨砂覆盖层避免透出重叠内容，正文与编辑区保持清晰可读。
· 切换明暗模式（浅色 / 深色 / 跟随系统）会同步系统主题源，云母色调随之变化。
· 若 Windows 关闭了「透明效果」，设置页会提示并暂时回退纯色，可点「打开 Windows 设置」开启；回到星阅后自动恢复云母。
· 非 Windows 或低于 Windows 11 22H2 的系统会保存云母偏好但保持纯色背景，升级到支持的系统后自动生效。

【统一编辑工作台（v0.9.0 全新升级）】
· 统一的编辑界面：所有可编辑格式共用一套编辑工具条（类型标识、状态信息、模式切换、未保存提示、蓝色「保存」按钮）
  与纸面 / 卡片排版；浅色与深色主题下保持一致的深色墨线、圆角描边与克制留白。
· 文本与代码：TXT 与各语言代码支持直接编辑，带行号栏，保留原编码（UTF-8 / UTF-8 BOM / UTF-16 / GB18030 / Big5 等）
  和换行符（CRLF / LF）；点「保存」或 Ctrl + S 写回原文件，可随时在「阅读视图 / 编辑」间切换。
· Markdown：默认所见即所得，标题、正文、表格、任务列表与代码块直接排版编辑；工具栏支持加粗、斜体、二级标题、
  引用、列表、插入链接 / 图片 / 分割线；可切到「源码」模式，保存时保留图片与本地链接的相对路径和 frontmatter。
· HTML：默认在沙箱 iframe 中互动预览（按钮、脚本、表单可用，相对资源自动解析）；切到「源码」即可修改并保存，
  保存后回到「互动预览」查看效果，支持「刷新预览」重新载入。
· 表格（CSV / TSV / XLSX / XLS / ODS）：新增表格编辑工作台。支持多工作表切换、双击单元格直接输入、
  以「=」开头的公式、方向键 / Enter / Tab 移动、公式栏编辑、追加行列、撤销 / 重做；点「编辑表格」进入编辑，
  保存时保留 CSV / TSV 的分隔符与换行，XLSX / XLS / ODS 写回原工作簿并保留其它工作表。
· Word 文稿（DOCX / ODT）与 RTF：新增纸面段落编辑。段落左侧可切换样式（标题 / 副标题 / 正文 / 列表 / 引用），
  Enter 新建段落、空段 Backspace 合并删除、悬停可删除段落、底部可追加段落；RTF 富文本支持加粗 / 斜体 / 下划线
  （工具栏或 Ctrl+B / I / U），保存写回规范化 RTF。DOCX 只重写改动段落，尽量保留原段落格式、图片、表格与域；
  ODT 替换改动段落的文字并重新打包，不改动其它文档部件。
· 演示文稿（PPTX / ODP）：PPTX 可逐页修改文字并写回原文件，版式、图片、表格结构保持不变；
  ODP 新增逐页文字编辑（每页标题与正文文本），保存写回 content.xml 并刷新版式预览。
· SVG 矢量图：左侧图形预览随源码编辑实时刷新（防抖）；右侧源码编辑带行号与 Tab 缩进，可同时对照图形修改标签、
  属性与样式，保存写回原 SVG 文本。
· 图片（JPG / PNG / WebP / BMP）：图片查看器工具栏新增「编辑图片」，支持向左 / 向右旋转 90°、水平 / 垂直翻转、
  亮度 / 对比度 / 饱和度滑杆以及「原图 / 明快 / 柔和 / 黑白 / 胶片」预设；保存后按原格式写回（JPEG / WebP 92% 质量、
  PNG 无损，BMP 原格式写出），并刷新当前预览。GIF / HEIC / TIFF / PSD / RAW 等格式仍为只读查看。
· PDF 页面整理：PDF 工具栏新增「整理页面」，以缩略图卡片展示所有页面：拖动或按钮调整顺序、左右旋转 90°、
  复制、删除（至少保留一页）、追加 A4 空白页与「还原」；点「保存并预览」后重建 PDF 并写回原文件，
  原有文字与矢量内容不变。PDF 不支持直接编辑正文文字。
· 压缩包内文件仍为只读预览，不修改原压缩包；打开后点列表里的文件即可预览，顶部「返回压缩包」返回列表。
· 未保存保护：有未保存修改时，切换文件 / 文件夹、返回首页、历史前进后退都会弹出「保存并继续 / 不保存 / 取消」确认框；
  关闭窗口时也会提示未保存修改。超过 8MB 或被截断的文本、压缩包内文件以及只读格式保持只读。
· 编辑能力边界：旧版二进制 .doc / .ppt、OFD、EPUB / FB2 / MOBI 电子书，GIF / HEIC / TIFF / PSD / RAW / ICNS / TGA / Netpbm / QOI / HDR
  图片、漫画、设计稿、3D 模型，以及音视频、字体、压缩包、安装包与 CAD / GIS / 点云等专业格式目前为只读查看。

【安装更新修复（v0.9.4 修复终端问题）】
· 修复应用内升级时显示终端而不是安装程序的问题：旧版由计划任务启动 PowerShell 隐藏助手，
  Windows 的计划任务宿主与隐藏参数会让控制台窗口闪现，并且安装程序以 /S 静默运行，看不到 NSIS 安装向导。
· v0.9.4 起改由 Windows GUI 子系统的 wscript.exe 启动 VBScript 安装助手（无控制台窗口）：
  助手先写就绪标记并等待旧进程退出，然后以普通窗口启动 NSIS 安装向导，按「下一步」完成安装；
  安装成功或取消后都会重新打开星阅，过程写入用户数据目录的 updates/install.log。
· 升级按钮与提示文案同步改为「启动安装程序」；下载并校验完成后可自动启动安装程序（有未保存文件时会暂缓）。
· 如果计划任务或助手 12 秒内没有就绪，星阅会留在当前界面并提示错误，同时在「设置 → 更新」显示「运行安装程序」兜底。
· 重要：v0.9.2 / v0.9.3 内置的仍是旧 PowerShell 助手，需先手动下载并安装一次 v0.9.4 安装程序；
  从 v0.9.4 起，后续版本的应用内升级都会显示正常安装向导。

【设置页重做（v0.7.9 新增）】
· 左侧导航点「设置」打开设置弹窗，顶部分为「外观 / 系统与托盘 / 更新 / 关于」四页，所有更改即时保存到本机。
· 外观：明暗模式可选「跟随系统 / 浅色 / 深色」，跟随系统会自动响应 Windows 主题切换；窗口材质可选纯色 / 云母（v0.9.1，需 Windows 11 22H2 及以上）；默认视图可选缩略图或详细列表。
· 系统与托盘：控制开机自动启动（v0.9.2 新增，默认开启）以及关闭窗口、最小化窗口时是否收进系统托盘；可查看本机数据目录，并点底部的「打开数据目录」在资源管理器中打开。
· 更新：查看当前版本、检查更新、更新公告、下载进度与三项自动更新开关；有新版本时「更新」页签会显示小圆点。
· 关于：查看品牌、版本、支持格式与本地离线说明，以及打开发布页面与更新日志。

【系统托盘（v0.7.2 新增，v0.7.5 增强）】
· 应用启动后常驻系统托盘：左键单击托盘图标显示或隐藏窗口，右键菜单可「显示星阅 / 隐藏到系统托盘」「检查更新」或「退出星阅」。
· 关闭窗口时默认最小化到系统托盘；点击最小化按钮时也默认隐藏到系统托盘（可在「设置 → 系统与托盘」分别关闭），
  应用继续在后台运行（第一次隐藏会弹出托盘提示）；关闭后点击关闭按钮将直接退出应用。
· 图标加载更稳：安装版把托盘图标放在程序 resources/bin 目录（不依赖 asar 内读取），优先加载 Windows 原生 ICO，
  失败时自动改用 32px PNG 或从内存解码；仍失败会在 1.2 秒 / 4 秒 / 10 秒后自动重试。
· Windows 11 新安装时托盘图标可能默认收在任务栏右下角「^」里，点「^」就能看到，也可以把星阅图标拖到任务栏上常驻。
· 窗口隐藏、最小化或不在前台时，发现新版本会弹出系统托盘通知，点击通知可打开更新公告；新版本下载并校验通过后也会从托盘提醒。
· 托盘右键菜单和悬停提示会同步显示「查看新版本 / 正在下载百分比 / 继续下载 / 查看安装 / 下载失败重试」等状态。

【新版本提示（v0.7.1 新增）】
· 启动自动检查发现新版本后，窗口右下角会弹出持续显示的提示卡；自动下载时实时显示百分比和进度条，
  下载完成后提示「启动安装程序」，也可以从提示卡直接下载、继续下载、运行安装程序或查看更新公告。
· 点提示卡右上角 × 关闭后，本次运行不再重复弹出；下次启动如果仍有新版本会再次提示。

【版本更新（v0.7.0 重做）】
· 自动检查：默认每次启动在后台检查更新；检查失败会自动退避重试最多 2 次，也可以在「设置 → 更新」里手动检查。
· 多源下载：自动探测官方源与多个国内镜像的可用性和速度，按 2 MB 分块下载，失败或过慢自动切换并重试；支持暂停下载、继续下载与断点续传，
  退出应用后下次启动也会接着已保存的进度继续；下载源返回网页或错误内容会自动跳过。
· 完整性校验：下载完成后校验文件大小与 SHA-256，校验失败的坏进度会自动清除并重新下载；只有校验通过的安装包才会被安装。
· 自动更新：安装版会在下载校验完成后自动启动安装程序；如果当前有未保存的文件，会自动暂缓，保存后再点「启动安装程序」。
  绿色版不会自动覆盖，点击「运行安装程序」即可安装新版本。
· 下载失败：「设置 → 更新」面板会保留已下载进度并显示原因，点击「继续下载」可断点续传；多次失败时可点「浏览器下载安装包」用浏览器直接下载。
· 安装日志：取消或安装异常时会自动重新打开星阅，并在用户数据目录的 updates/install.log 记录原因。

【首页重做（v0.7.4）】
· 首页只保留有用的入口：打开文件 / 打开文件夹、最近打开（最多 8 个，显示时间与所在文件夹）和常用位置（主文件夹、桌面、文档、下载、图片、音乐、视频与磁盘）。
· 原来的大段宣传语、格式列表、统计数字和页脚全部移除；想查看版本、支持格式与本地离线说明，请到「设置 → 关于」。
· 拖放提示收成一行，点击也可以直接打开文件；左侧导航轨保持不变（v0.7.6 起可折叠、可拖动调宽）。

【三栏布局：折叠与无级缩放（v0.7.6 新增）】
· 三个板块都能折叠：左侧导航轨顶部有折叠按钮，文件列表右上角有「折叠文件列表」按钮，预览区右上角有「折叠预览面板」按钮。
  折叠后在原位置显示一条竖向展开条，点一下即可恢复；不再需要先腾出空间才能看内容。
· 无级调节大小：分隔线中间的小竖条可以按住拖动，连续改变宽度，没有固定档位。
  · 拖动导航栏右侧分隔条：调节导航栏宽度；缩到约 136px 以下保持紧凑图标轨，拖宽到 136px 以上自动显示「首页 / 主文件夹 / 文档 / 设置」等文字导航。
  · 拖动文件列表右侧分隔条：连续调节文件列表与预览区的宽度（向右拉宽文件列表、向左拉宽预览）。
  · 双击分隔条恢复默认宽度；用 Tab 聚焦分隔条后，← / → 每次调节 12px，按住 Shift 每次 32px。
· 宽度与折叠状态自动保存，下次启动保持；窗口缩小时自动收缩，优先保证预览区（或文件列表）至少有一块可用的最小宽度。
· 如果预览已折叠，再折叠文件列表会自动展开预览；如果文件列表已折叠，再折叠预览会自动展开文件列表，避免主内容区同时为空。
· 选中文件会自动展开预览；打开文件夹或多文件会自动展开文件列表；折叠状态只影响当前面板，不会改动文件。

【三栏拖到底自动收起与展开条拖出（v0.7.7 新增）】
· 拖动分隔条不再有“最小宽度”卡住：
  · 把导航栏分隔条向左拖到底、松开即自动收起为「展开导航」竖条。
  · 把文件列表分隔条向左拖到底、松开即自动收起为「展开列表」竖条。
  · 把文件列表分隔条向右拖到底时，预览缩到临界会收起为右侧「展开预览」竖条。
· 拖动接近收起位置时，对应面板会变淡，顶部出现「松开即可隐藏…」提示，松手立刻切换为隐藏条。
· 收起后的展开条文字更明确（「展开导航 / 展开列表 / 展开预览」），点击恢复原宽度；
  也可以直接按住展开条向外拖：导航 / 文件列表向右拖、预览向左拖，面板跟着鼠标连续展开到任意宽度。
· 文件列表与预览之间取消 760px 的最大宽度限制：分隔条可以一直向左或向右拖动，直到把另一侧收到隐藏条；
  窗口再小也会保留另一侧至少一块可用区域。
· 顶部的收起按钮补了「收起」文字，鼠标悬停和读屏都会说清楚含义；折叠时底部会提示从哪条展开条恢复。
· 旧版存档如果文件列表宽度停留在 320px 最小宽度，升级后自动恢复为默认 412px。

【收起 / 展开按钮统一（v0.7.8 修复）】
· 文件列表和预览面板顶部的「收起」按钮统一为同一套外观：同样的描边圆角按钮、同一枚向内收起箭头图标、同样高度和文字间距，并都在右侧用分隔线与其它操作区隔开。
· 导航栏顶部收起按钮也改为同一枚收起图标与同一套按钮样式（窄导航轨只显示图标，拖宽后显示「收起」文字）。
· 三个竖向展开条也统一使用同一枚向外展开箭头和同样的圆角底色，不再各不相同。

【更新可靠性增强（v0.7.3）】
· 双网络栈：更新检查、下载源探测与安装包下载同时用 Chromium 网络栈（跟随 Windows 系统代理与证书）和 Node 网络栈竞速，一个通道失败会自动切换另一个。
· 多清单源：同时查询 GitHub raw、github.com raw、gh-proxy.org、gh-proxy.com、ghproxy.net 与 GitHub API；jsDelivr 只作缓存兜底，旧缓存不会遮蔽新版本。
· 分块续传：安装包按 2 MB 分块下载，连接超时 7 秒、9 秒无数据即切换，线路过慢自动换源，已下载部分全部保留，暂停后或退出应用后仍可继续。
· 离线缓存：检查更新时网络完全不可用会自动使用上次成功结果或内置清单，不再直接显示检查失败；仍可继续下载或点击「浏览器下载安装包」。
· 从 v0.4.0 或 v0.7.7–v0.7.9 升级：请先手动安装一次 v0.7.10 或更新版本的安装程序（旧版内置更新器线路已失效或安装启动逻辑有缺陷），之后的自动更新会使用新版下载器。

【小提示】
· Apple 实况照片支持同名配对（如 IMG_2048.HEIC + IMG_2048.MOV、IMG_2048.JPG + IMG_2048.MOV），也支持编辑版
  IMG_E2048.JPG 自动配到 IMG_2048.MOV，以及包含静态图和 MOV 的 .livp 压缩包；若系统缺少 HEVC 解码扩展，会保留静态画面并提示。
· Android 动态照片会在图片左上角标注识别出的厂商与格式（如「小米动态照片 · JPG 内嵌 MP4」）；
  HEIC / AVIF 主图内嵌视频会先裁出主图再解码，不影响静态画质。
· 旧版二进制 .doc / .ppt 的版式非常复杂，星阅会提取全部文字供快速阅读；需要完整版式请用 Office / WPS 打开。
· OFD 会渲染页面中的文字与图片；复杂矢量路径（如部分电子发票的表格线）暂不绘制。
· 漫画、设计稿与 3D 边界：AI 只渲染 PDF 兼容层第 1 页，EPS 仅显示内嵌 TIFF；Sketch / FIG / XD 显示文件内嵌预览与可提取结构；
  AZW3（纯 KF8）、HUFF 压缩 MOBI 与 DRM 电子书暂不还原正文；3D 只读取三角面与顶点色 / 材质底色，不加载贴图与动画，
  超过 16 万面只解析前 16 万、绘制前 3.2 万面；3MF 不应用 build item 变换。
· 遇到内置内核无法解码的视频 / 音频编码（如部分 AVI、WMV、RMVB、HEVC），会给出「用系统播放器打开」的入口；
  加密的 ZIP / RAR / 7Z 压缩包只提示加密，不会尝试破解。
· Markdown 从所见即所得保存时会规范化列表空格、空行等；图片与本地链接保持原始相对路径。
· PPTX 仅支持文字编辑，不提供版式 / 图片 / 动画编辑；PDF 仅支持页面整理，不支持正文改写；HTML 预览运行在隔离沙箱中，不能访问应用本身。
· RTF 保存时会生成规范化基础 RTF，原文中的复杂表格、图片或嵌入对象可能被简化；DOCX / ODT / ODP 中无法用文字表达的复杂版式建议保留原文件副本后再编辑。
· 所有文件的解析都在本机完成，不会上传任何文件；最近打开记录只保存在本机。
`;

function log() { console.log('[pack-win]', ...arguments); }

async function patchExe(exePath) {
  const { load } = require('resedit/cjs');
  const RE = await load();
  const icoPath = path.join(ROOT, 'assets', 'icon.ico');
  const data = fs.readFileSync(exePath);
  const exe = RE.NtExecutable.from(data, { ignoreCert: true });
  const res = RE.NtExecutableResource.from(exe);
  let changed = false;

  // 图标
  const iconFile = RE.Data.IconFile.from(fs.readFileSync(icoPath));
  const groups = RE.Resource.IconGroupEntry.fromEntries(res.entries);
  let icoStats = groups.map(function (g) { return g.id + ':' + g.icons.length; });
  const needIcon = !groups.length || groups.some(function (g) { return g.icons.length < 5; });
  if (needIcon) {
    for (const g of groups) {
      RE.Resource.IconGroupEntry.replaceIconsForResource(res.entries, g.id, 1033, iconFile.icons.map(function (i) { return i.data; }));
    }
    if (!groups.length) {
      RE.Resource.IconGroupEntry.replaceIconsForResource(res.entries, 1, 1033, iconFile.icons.map(function (i) { return i.data; }));
    }
    changed = true;
  }

  // 版本信息
  const viList = RE.Resource.VersionInfo.fromEntries(res.entries);
  if (!viList || !viList.length) throw new Error('exe 中未找到 VersionInfo');
  const vi = viList[0];
  const cur = vi.getStringValues({ lang: 1033, codepage: 1200 });
  log('exe 当前版本信息:', JSON.stringify({ ProductName: cur.ProductName, FileDescription: cur.FileDescription, OriginalFilename: cur.OriginalFilename, CompanyName: cur.CompanyName, FileVersion: cur.FileVersion }));
  const want = {
    CompanyName: 'AstroRead',
    FileDescription: '星阅 AstroRead — 万能文件阅读器',
    ProductName: PRODUCT,
    OriginalFilename: APP_NAME + '.exe',
    InternalName: 'AstroRead',
    FileVersion: VERSION + '.0',
    ProductVersion: VERSION + '.0',
    LegalCopyright: 'Copyright © 2026 AstroRead',
  };
  let needVer = false;
  for (const k of Object.keys(want)) { if (cur[k] !== want[k]) { needVer = true; break; } }
  if (needVer) {
    const vParts = String(VERSION).split('.').map(function (n) { return parseInt(n, 10) || 0; });
    vi.setFileVersion(vParts[0] || 0, vParts[1] || 0, vParts[2] || 0, 0, 1033);
    vi.setProductVersion(vParts[0] || 0, vParts[1] || 0, vParts[2] || 0, 0, 1033);
    vi.setStringValues({ lang: 1033, codepage: 1200 }, want);
    vi.outputToResourceEntries(res.entries);
    changed = true;
  }
  if (changed) {
    res.outputResource(exe);
    const out = Buffer.from(exe.generate());
    fs.writeFileSync(exePath, out);
  }
  log('exe 图标组:', icoStats.join(', ') || '(无)', '| 修改:', changed);
  return changed;
}

async function main() {
  const t0 = Date.now();
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  process.env.ELECTRON_MIRROR = process.env.ELECTRON_MIRROR || 'https://npmmirror.com/mirrors/electron/';
  process.env.ELECTRON_CUSTOM_DIR = process.env.ELECTRON_CUSTOM_DIR || '{{ version }}';

  const packager = require('@electron/packager');
  const electronVersion = require(path.join(ROOT, 'node_modules/electron/package.json')).version;
  log('electron', electronVersion, '→ win32 x64');

  const appPaths = await packager({
    dir: ROOT,
    out: DIST,
    name: APP_NAME,
    executableName: APP_NAME,
    platform: 'win32',
    arch: 'x64',
    electronVersion,
    asar: true,
    prune: true,
    overwrite: true,
    icon: path.join(ROOT, 'assets', 'icon.ico'),
    appVersion: VERSION,
    buildVersion: VERSION,
    appCopyright: 'Copyright © 2026 AstroRead',
    win32metadata: {
      CompanyName: 'AstroRead',
      FileDescription: '星阅 AstroRead — 万能文件阅读器',
      ProductName: PRODUCT,
      OriginalFilename: APP_NAME + '.exe',
      InternalName: 'AstroRead',
      ShortcutName: PRODUCT,
      LegalCopyright: 'Copyright © 2026 AstroRead',
    },
    ignore: IGNORE,
    quiet: true,
  });
  log('packager 输出:', appPaths);

  let appDir = appPaths[0];
  const exePath = path.join(appDir, APP_NAME + '.exe');
  if (!fs.existsSync(exePath)) throw new Error('未找到 exe: ' + exePath);
  const exeSize = fs.statSync(exePath).size;
  log('exe 大小:', (exeSize / 1024 / 1024).toFixed(1) + ' MB');

  // 内置 7za.exe：RAR / 7Z / TAR / ISO 等压缩包的目录读取（运行时从 resources/bin 加载）
  const z7src = path.join(ROOT, 'node_modules', '7zip-bin', 'win', 'x64', '7za.exe');
  if (!fs.existsSync(z7src)) throw new Error('缺少 7zip-bin/win/x64/7za.exe，请先执行 npm install');
  const z7dstDir = path.join(appDir, 'resources', 'bin');
  fs.mkdirSync(z7dstDir, { recursive: true });
  const z7dst = path.join(z7dstDir, '7za.exe');
  fs.copyFileSync(z7src, z7dst);
  log('内置 7za.exe:', (fs.statSync(z7dst).size / 1024 / 1024).toFixed(2) + ' MB');

  // 托盘图标放到 resources/bin（物理文件，不依赖 asar 读取；Windows 优先用 ICO，其余平台用 PNG）
  const trayIcoSrc = path.join(ROOT, 'assets', 'icon.ico');
  const trayPngSrc = path.join(ROOT, 'assets', 'icon-32.png');
  if (fs.existsSync(trayIcoSrc)) fs.copyFileSync(trayIcoSrc, path.join(z7dstDir, 'tray.ico'));
  if (fs.existsSync(trayPngSrc)) fs.copyFileSync(trayPngSrc, path.join(z7dstDir, 'tray-32.png'));
  log('内置托盘图标:', fs.readdirSync(z7dstDir).filter(function (f) { return /^tray/i.test(f); }).join(', '));

  // 补充/校验图标与版本信息
  await patchExe(exePath);

  // 清理多余语言包
  const locDir = path.join(appDir, 'locales');
  const keep = new Set(['zh-CN.pak', 'zh-TW.pak', 'en-US.pak']);
  if (fs.existsSync(locDir)) {
    for (const f of fs.readdirSync(locDir)) {
      if (!keep.has(f)) fs.rmSync(path.join(locDir, f), { force: true });
    }
    log('locales:', fs.readdirSync(locDir).join(', '));
  }
  // 删除默认 app 残留
  const defAsar = path.join(appDir, 'resources', 'default_app.asar');
  if (fs.existsSync(defAsar)) fs.rmSync(defAsar, { force: true });
  const asar = path.join(appDir, 'resources', 'app.asar');
  const asarBytes = fs.statSync(asar).size;
  log('app.asar 大小:', (asarBytes / 1024 / 1024).toFixed(1) + ' MB');

  // 使用说明
  fs.writeFileSync(path.join(appDir, '使用说明.txt'), '\ufeff' + USAGE_TEXT, 'utf8');
  fs.copyFileSync(path.join(ROOT, 'LICENSE'), path.join(appDir, 'LICENSE.txt'));

  // 重命名并压缩
  const finalDir = path.join(DIST, FINAL_DIR_NAME);
  fs.renameSync(appDir, finalDir);
  const zipName = FINAL_DIR_NAME + '.zip';
  const zipPath = path.join(DIST, zipName);
  log('压缩中…');
  execFileSync('zip', ['-r', '-9', '-q', zipPath, FINAL_DIR_NAME], { cwd: DIST, stdio: 'inherit' });
  const zipSize = fs.statSync(zipPath).size;
  log('zip:', zipPath, (zipSize / 1024 / 1024).toFixed(1) + ' MB');

  // 复制到主项目目录
  const mainDir = path.resolve(ROOT, '..');
  const mainZip = path.join(mainDir, zipName);
  fs.copyFileSync(zipPath, mainZip);
  fs.writeFileSync(path.join(mainDir, '星阅-AstroRead-使用说明.txt'), '\ufeff' + USAGE_TEXT, 'utf8');
  log('已复制到主项目目录:', mainZip);

  // 生成构建信息
  const info = {
    name: PRODUCT, version: VERSION, platform: 'win32-x64', electron: electronVersion,
    zip: zipName, zipBytes: zipSize, exeBytes: exeSize, asarBytes: asarBytes,
    builtAt: new Date().toISOString(), dir: finalDir,
  };
  fs.writeFileSync(path.join(DIST, 'build-info.json'), JSON.stringify(info, null, 2));
  log('完成，用时', ((Date.now() - t0) / 1000).toFixed(0) + 's');
}

main().catch(function (e) { console.error(e); process.exit(1); });