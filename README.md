# 星阅 AstroRead

一个窗口，读懂所有文件。本地离线的 Windows 万能文件阅读器（v0.10.16 预览版），基于 Electron + 原生 HTML/CSS/JS（无打包器），识别 300+ 种扩展名。

作者：**望满天星辰**（[wang-stares](https://github.com/wang-stares)） · 许可证：[MITNC-1.1](LICENSE)

## 下载

> 当前版本为 **v0.10.16 预览版**（Pre-release）。预览阶段版本号使用 0.x，正式版本从 v1.0.0 起。

前往 [Releases](https://github.com/wang-stares/astroread/releases/tag/v0.10.16) 下载：

- **`AstroRead-0.10.16-Windows-x64-Setup.exe`**：Windows 10 / 11 x64 安装程序。按当前用户安装（无需管理员权限），自动创建桌面与开始菜单快捷方式，可在「设置 → 应用」中卸载。
- **`AstroRead-0.10.16-Windows-x64.zip`**：绿色免安装版，解压后双击 `星阅.exe` 即可运行。
- **`AstroRead-0.10.16-User-Guide.txt`**：格式支持、快捷键与已知边界说明。

> 安装程序与可执行文件均未做代码签名，首次运行可能触发 SmartScreen 提示，选择「更多信息 → 仍要运行」即可。

![星阅 AstroRead 主界面](docs/screenshots/main-grid.png)

| 设置页（深色） | 设置页（浅色） |
| --- | --- |
| ![设置页深色](docs/screenshots/settings.png) | ![设置页浅色](docs/screenshots/settings-light.png) |

设置页更新公告（长公告在内容区滚动，底部隐私说明与版本号保持可见）：

![设置页更新](docs/screenshots/settings-update.png)

系统与托盘（v0.9.2）——「开机自动启动」默认开启：

![设置页系统与托盘](docs/screenshots/settings-system.png)

云母材质（v0.9.1 新增）——Windows 11 原生 Mica 窗口底纹，浅色 / 深色主题各自适配：

| 云母材质 · 深色 | 云母材质 · 浅色 |
| --- | --- |
| ![云母材质深色](docs/screenshots/mica-dark.png) | ![云母材质浅色](docs/screenshots/mica-light.png) |

新增格式（v0.9.3）——漫画阅读、Kindle 电子书、设计稿与进阶图像：

| 漫画阅读（CBZ / CBR / CB7 / CBT） | Kindle 电子书（MOBI / AZW / PRC） |
| --- | --- |
| ![漫画阅读](docs/screenshots/formats-comic.png) | ![Kindle 电子书](docs/screenshots/formats-mobi.png) |
| Sketch 设计稿预览 | 3D 模型（STL，立体光照 / 线框 / 旋转） |
| ![Sketch 设计稿](docs/screenshots/formats-sketch.png) | ![3D 模型 STL](docs/screenshots/formats-model-stl.png) |
| QOI 无损图像 | Radiance HDR 高动态范围图像 |
| ![QOI 图像](docs/screenshots/formats-qoi.png) | ![Radiance HDR](docs/screenshots/formats-hdr.png) |

3D 模型支持 OBJ / STL / PLY / 3MF / glTF / GLB——拖动旋转、滚轮缩放、双击复位、线框与自动旋转：

![3D 模型 GLB](docs/screenshots/formats-model-glb.png)

从桌面 / 资源管理器 / 拖放等外部入口打开文件时，左侧导航与文件列表默认收起，预览区铺满窗口（v0.8.1）：

![外部打开文件默认折叠左侧两栏](docs/screenshots/external-open-focused.png)

统一编辑工作台（v0.9.0）——同一套工具条、纸面排版与保存流程：

| 表格编辑（CSV / XLSX / XLS / ODS） | Word 文稿编辑（DOCX / ODT / RTF） |
| --- | --- |
| ![表格编辑](docs/screenshots/editor-table.png) | ![文稿编辑](docs/screenshots/editor-docx.png) |
| 演示文稿编辑（PPTX / ODP） | 图片编辑（旋转 / 翻转 / 滤镜） |
| ![演示编辑](docs/screenshots/editor-odp.png) | ![图片编辑](docs/screenshots/editor-image.png) |
| Markdown 所见即所得 | PDF 页面整理 |
| ![Markdown 编辑](docs/screenshots/editor-markdown.png) | ![PDF 页面整理](docs/screenshots/editor-pdf.png) |

| OFD 版式文档 | FB2 电子书 |
| --- | --- |
| ![OFD](docs/screenshots/ofd.png) | ![FB2](docs/screenshots/fb2.png) |
| 安卓动态照片 | 7Z 压缩包列表 |
| ![动态照片](docs/screenshots/live-photo-android.png) | ![7Z](docs/screenshots/archive-7z.png) |
| Apple ICNS 图标 | TGA 图片 |
| ![ICNS](docs/screenshots/icns.png) | ![TGA](docs/screenshots/tga.png) |

| CAD 图纸（DXF） | GeoJSON 地图 |
| --- | --- |
| ![CAD](docs/screenshots/geo-cad.png) | ![GeoJSON](docs/screenshots/geo-geojson.png) |
| Shapefile 矢量与属性表 | LAS 点云（按分类着色） |
| ![Shapefile](docs/screenshots/geo-shapefile.png) | ![LAS](docs/screenshots/geo-las.png) |

行业专业格式（v0.10.0）——金融对账单、医疗与科研影像、分子与蛋白质、数控加工、PCB 光绘、BIM / STEP、抓包分析与 EDI 商务报文：

| 金融对账单（OFX / QIF / MT940） | HL7 v2 检验报告 |
| --- | --- |
| ![金融对账单](docs/screenshots/industry-fin-ofx.png) | ![HL7 检验报告](docs/screenshots/industry-hl7.png) |
| DICOM 医学影像（窗宽窗位 / 预设窗） | NIfTI 神经影像（轴位切片 / 自动窗） |
| ![DICOM 医学影像](docs/screenshots/industry-dicom.png) | ![NIfTI 神经影像](docs/screenshots/industry-nifti.png) |
| FITS 天文图像与头卡（伪彩 / 灰度） | SDF / MOL 多记录分子（球棍 / 空间填充） |
| ![FITS 天文图像](docs/screenshots/industry-fits.png) | ![SDF 分子模型](docs/screenshots/industry-sdf.png) |
| PDB 蛋白质三维结构（1CRN） | G-code 分层三维加工路径 |
| ![PDB 蛋白质结构](docs/screenshots/industry-pdb.png) | ![G-code 加工路径](docs/screenshots/industry-gcode.png) |
| Gerber / Excellon 多层 PCB 光绘 | IFC4 BIM 楼层 / 构件 / 属性集 |
| ![Gerber PCB](docs/screenshots/industry-pcb.png) | ![IFC BIM 模型](docs/screenshots/industry-ifc.png) |
| pcap / pcapng 抓包协议分析 | X12 / EDIFACT 商务报文 |
| ![PCAP 抓包分析](docs/screenshots/industry-pcap.png) | ![X12 EDI 报文](docs/screenshots/industry-edi.png) |

## v0.10.16 新能力截图

文件属性大幅增强——基础信息补充路径、时间、属性、磁盘占用与索引等文件系统字段，各格式按类型解析更深层的结构、编码与元数据；采用先显示基础信息、再渐进补齐详细分区的加载方式，属性弹窗改为纯色面板并移除全屏模糊，滚动与鼠标更跟手：

| 图片详细属性 | 文件夹详细属性 |
| --- | --- |
| ![图片详细属性](docs/screenshots/props-detail-image.png) | ![文件夹详细属性](docs/screenshots/props-folder.png) |

![视频详细属性](docs/screenshots/props-detail-video.png)

## v0.10.15 新能力截图

编辑退出与未保存确认——图片编辑新增「返回预览」按钮与 Esc 退出，修改未保存时统一弹出「保存并继续 / 不保存 / 取消」；PDF 页面整理、源码编辑与 Markdown / RTF / 旧版 Office 也都有明确的退出路径：

| 图片编辑退出确认 | Markdown 阅读模式 |
| --- | --- |
| ![图片编辑退出确认](docs/screenshots/editor-exit-confirm.png) | ![Markdown 阅读模式](docs/screenshots/md-read-mode.png) |

文件属性——右键菜单、预览区「⋯」菜单、全屏灯箱信息按钮或 `Alt+Enter` 打开，所有格式都能查看基础信息；图片显示尺寸 / 宽高比 / EXIF，文本显示编码 / 行数 / 字符数，音视频显示时长与画面尺寸，PDF 显示版本，文件夹统计条目：

| 图片属性（尺寸 / EXIF） | 文件夹属性（条目统计） |
| --- | --- |
| ![图片属性](docs/screenshots/props-image.png) | ![文件夹属性](docs/screenshots/props-folder.png) |

![视频属性](docs/screenshots/props-video.png)

## v0.10.14 新能力截图

文件管理——右键、预览区「⋯」菜单或快捷键 `F2` / `Delete` 即可重命名、移动到、删除文件与文件夹：

| 右键菜单 | 预览页「⋯」文件操作 |
| --- | --- |
| ![右键文件操作](docs/screenshots/fileops-context-menu.png) | ![文件操作菜单](docs/screenshots/fileops-menu.png) |
| 重命名弹窗（默认选中主文件名） | 删除确认（默认移到系统回收站） |
| ![重命名弹窗](docs/screenshots/fileops-rename.png) | ![删除确认](docs/screenshots/fileops-delete.png) |

## v0.10.13 新能力截图

苹果 / 小米 / Google Pixel / OPPO / vivo / 三星 / 荣耀 / 魅族 / 努比亚等手机的实况与动态照片，现在都能在星阅里直接播放：

| Apple 实况（HEIC / JPG + MOV、编辑版配对、LIVP 包） | 小米 / Redmi 动态照片（内嵌 MP4） |
| --- | --- |
| ![Apple 实况](docs/screenshots/live-photo-apple.png) | ![小米动态照片](docs/screenshots/live-photo-android.png) |

## v0.10.12 新能力截图

HTML 元素检查——悬停高亮、点击查看标签 / DOM 路径 / 盒模型 / 计算样式，并可一键切到源码：

![HTML 元素检查](docs/screenshots/html-inspector.png)

WPS 演示（.dps）直接编辑——双击预览文字跳转编辑框，保存原地写回：

![WPS 演示直接编辑](docs/screenshots/wps-edit.png)

CAD / GIS 等文本型专业格式源码编辑——带行号、保留编码、保存后即刷新预览：

![KML 源码编辑](docs/screenshots/source-edit.png)

## 功能一览

- **文件属性更详细 + 属性页流畅度优化（v0.10.16 增强）**：
  - **基础信息补全**：除名称、类型与 MIME、大小（可读与精确字节）、扩展名、时间与属性外，新增完整路径、所在文件夹、文件索引号、硬链接数、占用磁盘空间、存储块大小、只读/可读写与 POSIX 权限（非 Windows）；文件夹额外显示项目数、直接子项大小与常见子项类型统计
  - **图片与设计稿**：解析 JPEG（JFIF DPI、渐进/基线、通道、EXIF/XMP/ICC）、PNG（位深、颜色类型、透明、APNG、文本块）、GIF（帧数、循环、调色板、透明）、WebP（VP8/VP8L/VP8X、动画、Alpha）、BMP、SVG（viewBox、图形/文本/脚本统计）、ICO/CUR、PSD/PSB、TIFF（字节序、页数、压缩、通道、位深、DPI）、HEIF/AVIF（品牌与 `ispe` 尺寸）、QOI、HDR、Netpbm、TGA、ICNS；EXIF 仍完整保留。AI/EPS 显示 PDF 兼容层、PostScript 版本与画板信息，Sketch / FIG / XD 显示容器结构与资源统计
  - **文本 / 代码 / 结构化数据**：编码、BOM、行数、字符数、汉字数、词数、空行、最长行/平均行、换行符；CSV 显示分隔符、列数、数据行与表头；Markdown 统计各级标题、图片、链接、代码块、表格、列表、引用与阅读时间；代码显示语言、注释与代码行；HTML 统计标题、语言与元素；JSON 校验格式、顶层结构与嵌套深度
  - **Office / PDF / RTF / EPUB**：DOCX 显示段落、标题、表格、图片、节、超链接、页眉页脚、批注、脚注、修订与 VBA 等结构统计；PPTX 显示幻灯片、备注、媒体、图表、母版版式、形状、表格、隐藏页与尺寸；XLSX 显示工作表名称及隐藏状态、定义名称、计算模式、保护、共享字符串、表格/图表/图片；ODT/ODS/ODP 读取元数据与文档统计；EPUB 显示元数据、spine 与资源；RTF 显示字体表、颜色表、分页、段落、图片与正文字数估算；PDF 显示页数、首页尺寸（pt / mm 与 A4/Letter 判定）、加密提示与 Info 元数据
  - **音视频**：除时长与画面尺寸外，MP4/MOV 读取 ftyp 品牌并扫描 `mvhd`/`tkhd` 估算时长尺寸与编码；WebM/MKV、AVI、Ogg、MP3（ID3v2 标签 + MPEG 帧头）、WAV、FLAC（STREAMINFO + Vorbis Comment）分别解析容器与编码信息
  - **压缩包 / 字体 / 3D / 专业格式**：压缩包与 APK 统计条目数、文件/文件夹数、解压后大小、压缩后大小、压缩率、加密条目、最大文件与主要扩展名，APK 另显示 Manifest、dex 与 ABI；字体读取 SFNT/TTC 名称、字形数、字重、厂商与嵌入许可；OBJ/PLY/STL/glTF/GLB/3MF 统计对象、三角面与顶点；DWG/DXF/DWF、SHP/SHX/DBF/PRJ、KML/KMZ、GPX、GeoJSON、GML、LAS/LAZ 与点云文本读取版本、图层、记录数、范围与字段；FITS、NIfTI、DICOM、G-code、STEP/IFC、PDB/MOL/SDF、pcap/pcapng、HL7、金融对账单与 X12/EDIFACT 也显示结构化摘要；未知格式显示文件签名十六进制与 PE/ELF 头信息
  - **渐进加载与界面流畅度**：打开属性先立即显示基础信息，文件夹统计与深层格式解析在后台补上并原地刷新，不再等待全部读完才弹窗；属性弹窗移除全屏 `backdrop-filter` 模糊与半透明云母叠层，改为纯色面板、独立滚动并暂停底层动画，修复属性页打开时鼠标指针发飘、明显卡顿的问题
  - **边界**：深层解析均在本机离线完成；Office/ODF/EPUB 容器展开限 150MB 内，PDF 轻量解析限 96MB 内并有 7 秒超时，压缩包目录限前 3000 项与 8 秒超时；HEIC 尺寸优先读取容器 `ispe`、必要时才解码；旧版二进制 Office 仅标注 OLE 复合文档与读取边界；音视频编码标识按文件头扫描，非完整解码

- **编辑模式可退出 + 未保存确认（v0.10.15 修复）**：
  - **图片编辑**：工具条新增「← 返回预览」，按 `Esc` 也能退出；有未保存的旋转 / 翻转 / 滤镜修改时统一弹出「保存并继续 / 不保存 / 取消」，选择保存会写回原文件并刷新预览，选择不保存则保持原文件一字节不变；没有修改时直接返回预览
  - **PDF 页面整理**：工具条新增「← 返回预览」并支持 `Esc`，同样走未保存确认；源码编辑（KML / DXF / PDB 等）的「返回预览」与 `Esc` 也会在正文未保存时先询问，不再直接丢失修改
  - **Markdown / RTF / 旧版 .doc·.ppt**：新增明确的「阅读 / 编辑」切换（Markdown 为「阅读 / 所见即所得 / 源码」三模式），`Esc` 可从编辑态退回阅读态；切换阅读模式保留当前未保存内容与未保存标记，不会丢改动，需要再次编辑点回「编辑 / 所见即所得」即可
- **所有格式的「文件属性」（v0.10.15 新增）**：
  - **统一入口**：文件列表右键菜单「属性」、预览区右上角「⋯」菜单「属性」、全屏灯箱工具条信息按钮，以及快捷键 `Alt+Enter`；文件夹、文本、代码、图片、文档、表格、演示、PDF、音视频、压缩包内虚拟条目与未知格式都能打开
  - **按格式展示**：基础信息包含名称、类型（含 MIME）、大小（可读与精确字节）、扩展名、所在文件夹、修改 / 创建 / 访问时间与隐藏属性；文件夹统计包含项目数；图片显示格式、MIME、像素尺寸、宽高比、总像素与 EXIF 拍摄信息（相机、镜头、拍摄时间、快门、光圈、ISO、焦距、曝光补偿、白平衡、方向、GPS 坐标等，无 EXIF 时明确说明）；文本 / 代码 / Markdown / CSV 显示编码、行数、字符数、换行符类型（Markdown 另计标题数）；音视频显示时长、视频画面尺寸与宽高比；PDF 显示版本；实况照片显示厂商、配对视频或内嵌说明；压缩包内虚拟项标注只读且禁用「在文件夹中显示」
  - **操作**：属性弹窗支持滚动查看、一键「复制属性」为纯文本与「在文件夹中显示」；`Esc`、点击遮罩、关闭按钮均可关闭
  - **边界**：属性读取全部在本机离线完成；EXIF 只解析常见 JPEG / TIFF / PNG 标准字段，不显示厂商私有 MakerNote；音视频时长与画面尺寸取决于系统解码器，无法解码时会给出明确提示；HEIC 尺寸需先经内置解码组件解码，超大文件可能回退为提示文字

- **文件管理：重命名 / 移动到 / 删除（v0.10.14 新增）**：
  - **三个入口**：文件列表右键菜单、预览区右上角「⋯」文件操作菜单，以及快捷键 `F2`（重命名）/ `Delete`（删除）；文件和文件夹都可以操作，只对当前文件夹列表里真实存在的项目开放，压缩包内虚拟条目与多文件列表不会误显示
  - **重命名**：弹窗默认只选中主文件名（扩展名保留在选区外，直接输入即可改名），支持中文、空格与多层后缀；名称不能为空、不能含 `/ \ : * ? " < > |` 等字符、不能是 `.` / `..` 或 Windows 保留名（CON / PRN / AUX / NUL / COM1–9 / LPT1–9）；非法名称与同文件夹同名冲突都在弹窗内直接提示，**绝不覆盖**已有文件；改名成功后列表、当前预览、最近打开记录与缓存一起同步
  - **移动到…**：调用系统文件夹选择器（可选择任意磁盘与新建文件夹），拒绝覆盖目标处同名项目、拒绝把文件夹移到它自己或子文件夹内；跨磁盘移动会自动「复制后移除原项目」，复制成功但原文件无法移除时如实提示并保留源文件；成功后刷新当前文件夹并清空已移动项目的预览
  - **删除**：先弹出确认框，默认调用系统回收站（可在 Windows 回收站中还原）；如果回收站不可用，会再次说明并询问是否改为**永久删除**，不会静默强删；文件夹会连同其中内容一起删除；删除当前预览文件后会清空预览与选中状态，并清理最近打开记录；磁盘根目录受保护
  - **实况照片提示**：重命名、移动或删除带配对视频的实况照片时，弹窗 / 提示会说明配对视频不会自动跟随改名、移动或删除，避免误以为会一并处理
  - **边界**：星阅的删除 / 移动到只针对当前选中的单个项目，不提供批量多选、同名覆盖或应用内撤销；需要还原已删除项目请到系统回收站操作

- **全平台 Live Photo / 动态照片播放（v0.10.13 新增）**：
  - **Apple Live Photo**：支持同名 `.HEIC / .JPG / JPEG` + `.MOV / .MP4 / .M4V` 配对；编辑版 `IMG_E1234.JPG` 也能自动配到 `IMG_1234.MOV`（反之亦然）；新增 `.livp` 压缩包预览——直接解包其中的静态图与 MOV 并在应用内播放
  - **Android Motion Photo 1.0 与旧 MicroVideo**：解析 XMP 的 `MotionPhoto / MicroVideoOffset / Container:Directory(Item:Length)`，自动定位并裁出尾部内嵌 MP4；支持 **JPEG、HEIC、AVIF** 主图（HEIC 内嵌视频会先裁出主图再解码，避免尾部视频数据干扰）
  - **主流厂商布局逐家适配**：小米 / Redmi（`MVIMG_*`、`MicroVideo` 与 HyperOS 3 标准 Motion Photo）、Google Pixel、OPPO / 一加 / realme（`OpCamera`、`OLIVE_*`、`cameralbum!` 尾标）、vivo / iQOO（`IMG_LP_*` 同名 JPG+MP4 与 `VCamera`）、三星（`MotionPhoto_Data` 与 `SEFH / SEFT` 目录尾标）、华为 / 荣耀（`v6_f` / `LIVE_` 60 字节尾标）、魅族（`MZCamera`）、努比亚（`nubiaVpfile` 尾标）；按 ISO BMFF 顶层盒链裁剪厂商尾标，不会把尾标或目录数据播进视频
  - **播放界面更清楚**：图片左上角显示厂商按钮（苹果实况 / 小米动态照片 / Pixel 动态照片 / OPPO 实况 / 三星动态照片 等）与格式标签（如 `HEIC + MOV`、`JPG 内嵌 MP4`），点击播放 / 停止，点击视频画面也能停止，播完自动回到静态图；视频覆盖在图片上方时底部缩放 / 旋转 / 全屏工具条和顶部按钮仍保持可见可用
  - **打开更快**：JPG 先显示静态画面，后台异步扫描内嵌视频后再出现播放按钮，不再为了检测动态照片阻塞首屏；遇到系统缺少 HEVC 解码能力时保留静态画面并给出提示
  - **边界如实说明**：动态视频能否播放取决于系统 / Chromium 的编码支持（H.264 正常，部分 HEVC 需系统解码扩展）；图片编辑仍只作用于静态主图，不会重编码实况视频

- **HTML 元素检查与专业格式源码编辑（v0.10.12 新增）**：
  - **HTML 元素检查**：HTML 预览工具栏改为「互动预览 / 元素检查 / 源码 / 刷新预览」；切到「元素检查」后，鼠标悬停页面元素会即时高亮并显示标签，点击即可在右侧面板查看标签名、id / class、可点击的 DOM 路径面包屑、盒模型（margin / border / padding / content）、HTML 属性、40+ 项计算样式（含 `::before` / `::after` 内容）、文本内容、HTML 片段与布局滚动信息；支持「复制选择器」「复制全部信息」，也可直接点「编辑源码」修改页面并保存
  - **WPS / Office 直接编辑增强**：`.wps / .dps / .et` 不再只按扩展名判断，改为读取文件头自动识别现代 OOXML 与旧版二进制；现代 `.wps / .dps / .et` 可直接编辑并原地写回，`.xls / .et` 表格按文件头保留原格式保存；DOCX / PPTX / WPS 演示支持双击预览文字直接跳到对应编辑框
  - **旧版二进制 Office 可编辑提取**：旧版 `.doc / .wps / .ppt / .dps` 打开后进入可编辑纸张 / 大纲，修改后一键「另存为 .docx / .pptx」生成不冲突的「(编辑版)」副本（原文件不变）；旧版 `.ppt / .dps` 提取文字时过滤二进制误读，按每页 1 标题 + 最多 6 行正文重排为简洁副本
  - **行业与 CAD / GIS 文本格式源码编辑**：KML / GPX / GeoJSON / GML / WKT / PRJ / DXF / SFZ 等测绘 GIS，PTS / XYZ 点云，PDB / MOL / SDF 分子结构，OFX / QFX / QIF / MT940 / MT942 金融，HL7 医疗，G-code、Gerber / Excellon PCB、IFC / STEP、OBJ / glTF / STL / PLY、FB2、EDI / X12 / EDIFACT 等文本型专业格式预览顶部新增「编辑源码」入口，带行号、编码保留与未保存标记，保存后自动刷新预览；对二进制内容做文件头 / NUL 嗅探后拒绝进入源码编辑器，避免误保存损坏文件
  - **编辑边界如实说明**：PDF 仍为页面整理（旋转 / 排序 / 删除另存），图片支持旋转翻转滤镜；DWG、SHP、LAS / LAZ、EPUB / MOBI、压缩包与音视频等二进制格式保持预览，不做伪造的“直接编辑”

- **预览引擎按需加载与首屏再提速（v0.10.11 新增）**：
  - **首屏脚本瘦身**：`preview.js`（约 158 KB）、JSZip（约 98 KB）、Turndown + GFM（约 31 KB）不再随首屏同步加载，启动时少解析约 287 KB 脚本；打开文件或压缩包时按需加载，首屏显示后的空闲时段再预取预览引擎与常用小依赖，首次预览不额外等待
  - **初始化流程精简**：启动快照的常用位置齐全时只补磁盘列表、不重建整个侧栏；缓存列表命中时不重复绘制欢迎页；后台刷新的目录内容未变化时不再重写整目录 localStorage 快照；「渲染进程就绪」不再阻塞上次文件夹刷新，主进程收尾与目录刷新并行
  - **大目录更流畅**：文件网格卡片与列表行在离屏时跳过布局与绘制（`content-visibility`）；主进程目录扫描批处理从 96 提到 512，仅对 `.ts/.mts/.cts` 做内容探测，减少逐项微任务与读文件开销
  - **按需依赖顺序修正**：docx-preview / pptx-preview 依赖全局 JSZip，改为在 JSZip 加载完成后再注入，避免懒加载后首次打开 Office 文档回退为纯文本

- **启动与首屏加载提速（v0.10.10 新增）**：
  - **启动快照直达首屏**：预加载阶段一次取回存档（主题、布局、上次文件夹、最近文件）、基础路径、云母材质与开机自启动状态，首屏渲染前不再串行等待 `getStore` → `materialInfo` / `launchInfo` → `paths` → `listDir` 多次 IPC；并在首帧前提前套用主题与云母底纹，避免明暗/材质闪烁
  - **启动时并行预热**：主进程在创建窗口的同时异步探测磁盘列表，并提前扫描上次打开的文件夹（`warmStartupDir`），渲染进程请求目录时直接复用已完成的扫描结果；磁盘探测从同步 `fs.accessSync` 改为异步并发 + 200ms 超时，网络盘暂不可达也不会卡住启动
  - **上次文件夹秒开**：最近访问文件夹的列表会在本地保存轻量快照（最多 8 个文件夹 × 600 项），再次启动时首帧先画出上次的文件列表，后台扫描完成后若无变化则原地静默更新、不重绘闪烁
  - **目录排序复用排序器**：文件列表排序复用同一个 `Intl.Collator`，避免每次刷新/切换目录重复初始化；新增启动探针（`OMNI_STARTUP_PROBE=1`）便于后续回归启动耗时

- **超窄文件栏的「打开」菜单修复（v0.10.9 新增）**：
  - 「打开」下拉菜单改为 `position: fixed` 并按视口钳制坐标：文件列表拖窄到 260 / 170 / 121px 时，菜单会完整显示在按钮下方，不再从左侧溢出面板而被裁掉，只露出右侧快捷键
  - 菜单贴近窗口右 / 下边缘时自动回退到可见范围内，窗口缩放时同步重新定位；同时补上 `max-width: calc(100vw - 16px)` 防止极窄窗口溢出
  - 补充 260 / 170 / 121px 下拉菜单可见性、视口内位置与两项文字完整显示的自动化断言

- **文件列表可拖到约 121px（v0.10.8 新增）**：
  - 文件列表收起阈值从 200px 降到 120px：展开状态下可从默认 412px 连续拖窄到 121px，再向左拖到底才自动收起；左侧导航与文件列表都展开时，预览区最多再多出 80px 宽度
  - 宽度低于 176px 自动进入超窄模式：隐藏统计副标题，打开、刷新、收起按钮图标化，路径、搜索、排序与视图切换各占一行；列表只保留图标与文件名，隐藏类型、大小和日期，网格视图缩为紧凑单列卡片，文件名、搜索与收起入口仍完整可用且无横向溢出
  - 补充 170 / 140 / 121px 列表与网格视图自动化布局回归

- **展开态导航轨瘦身（v0.10.7 新增）**：
  - 左侧导航轨默认宽度从 68px 收窄到 56px，图标按钮保持 38px 点击区域；顶部 logo 与「收起」按钮改为上下排列，不再并排挤满整行，宽导航模式（≥136px）保持原有横向布局
  - 布局版本升级为 3：旧版保存的默认 68px 导航轨宽度会自动迁移为 56px，手动拖宽的自定义宽度保留
  - 导航轨收起阈值从 64px 调整为 48px，可拖到 49px 后再继续拖到底收起；默认三栏布局下右侧预览相应多出 12px 宽度（1480px 窗口下默认预览 964px）

- **折叠状态空隙收紧（v0.10.6 新增）**：
  - 有面板折叠时，折叠条之间、折叠条与相邻预览面板及窗口左右边缘的间距同步收紧：面板间距（含折叠条之间的空隙）从 10px 减到 4px，窗口左右边距从 14px 减到 8px
  - 左侧导航与文件列表同时折叠时，折叠条之前的空隙从 34px 减到 16px，预览区再多出 18px 可用宽度；折叠条本身仍保持 34px 宽、可点击展开和拖出调宽
  - 面板全部展开后恢复原有 10px / 14px 间距，不影响正常三栏布局

- **折叠侧栏更窄更轻（v0.10.5 新增）**：
  - 导航栏、文件列表与预览面板折叠后的「展开导航 / 展开列表 / 展开预览」竖条宽度从 46px 收窄到 34px，图标由 18px 调整为 16px，文字字号与间距同步收紧，仍保留完整点击与向右拖出展开区域
  - 左侧两栏同时折叠时合计少占 24px 宽度，预览区相应变宽；展开后的面板宽度与默认布局不变

- **窄文件列表面板显示修复（v0.10.4 新增）**：
  - 文件列表拖窄、小窗口或高缩放下，标题、统计信息与操作按钮自动换行，不再互相挤压截断；路径栏独占一行（极窄时只显示当前文件夹），搜索框独占一行，排序与视图切换均保留完整宽度
  - 窄面板下列表改为两行条目：第一行显示文件名与大小，第二行显示类型与修改日期，文件名始终完整可见（过长时以省略号收尾），不再出现表头挤成竖排、文件名消失或日期被裁切
  - 面板极窄（小于 300px）时自动隐藏修改日期并收起路径中的上级目录，优先保证文件名、类型、大小可读；面板拖回宽屏后恢复原有表格布局
  - 补充窄栏 360 / 256 / 220px 自动化布局回归（文件名可见、无横向溢出、表头隐藏、日期按宽度显示或隐藏）

- **更新更稳更快：镜像扩充 + 自建 CDN 直链 + 多线程下载（v0.10.3 新增）**：
  - **内置镜像源从 3 个扩充到 6 个（按 2027-01-02 用户 Windows 网络实测排序）**：首选 `gh.nxnow.top`（清单约 0.7 秒、安装包分块实测约 0.84 MB/s），新增 `gh.monlor.com`、`github.ednovas.xyz`，保留 `gh-proxy.com`、`gh-proxy.org` 与 `ghproxy.net` 兜底；移除了已失效或拒绝访问的线路
  - **清单 CDN 与 API 镜像同步扩充**：jsDelivr 静态清单从 2 个节点增至 5 个（quantil / fastly / testingcf / gcore / cdn），GitHub API 镜像增至 5 个，并行请求取版本号最高且信息完整的结果，旧缓存不会遮蔽新版本
  - **发布清单新增高速直连备用地址 `asset.altUrls`**：优先使用上传到自有 CDN（`aka.doubaocdn.com`）的安装包直链，在用户网络实测单线程约 2.66 MB/s、4 路并发约 6.2 MB/s；仅信任 GitHub Release 地址、自有 CDN 域名与本地测试地址，仍统一校验文件大小、PE 文件头与 SHA-256
  - **4 路并发分段下载**：8 MB 以上的安装包且线路支持 Range 时，按 2 MB 分块并发下载；暂停、断线或换源时已完成分块保存在 `.chunks` 目录，继续下载只补缺失分块；小文件仍走原有 2 MB 顺序断点续传
  - **探测与换源更快**：源探测提前收尾时间从 900ms 缩短到 500ms，线路过慢判定从 6 秒 / 96KB 调整为 5 秒 / 64KB，卡住不动的线路更早被跳过
  - **兼容旧版客户端**：更新清单的 `mirrors` 字段保持最多 6 个且 `asset.url` 仍为 GitHub Release 地址，v0.9.4–v0.10.2 可以直接读取新增的可用镜像完成升级；安装 v0.10.3 后，后续更新才会启用 CDN 直链与 4 线程并发
  - **实测（用户 Windows 网络 curl，2MB Range）**：`gh.nxnow.top` 2.50s / 0.84 MB/s、`gh.monlor.com` 6.80s / 0.31 MB/s、`github.ednovas.xyz` 11.02s / 0.19 MB/s、`gh-proxy.org` 11.16s / 0.19 MB/s、`gh-proxy.com` 清单 0.20s 但安装包 2MB 15s 无数据（保留为检查与候选源）；自有 CDN 2MB 0.79s / 2.66 MB/s，4×4MB 并发 2.71s / 约 6.2 MB/s

- **进一步启动提速与首开修复（v0.10.2 新增）**：
  - **业务模块也按需加载**：编辑工作台（表格 / 文稿 / 演示 / PDF 整理 / 图片编辑）、设计稿与漫画解析、CAD 与地理测绘、金融 / 医疗 / 科研 / 制造 / 电子 / 网络 / 供应链等行业模块，全部改为打开对应文件时才加载；首屏外部脚本进一步从 19 个 / 约 1.0MB 降到 9 个 / 约 0.47MB（较 v0.10.0 的 50 个 / 6.4MB 缩小约 13 倍）
  - **按具体行业只加载所需子模块**：如打开 pcap 只加载行业核心 + 网络模块，打开 NIfTI 只加载行业核心 + 医学科研模块，不再一次性解析全部行业解析器
  - **修复首次单独打开 `.nii.gz` 可能提示缺少解压组件的问题**：NIfTI 现在与 DICOM 一样会按需加载 pako，正常模式冷启动直接打开 `.nii.gz` 已验证可解压并渲染轴位切片
  - **实测（Linux xvfb，同机探针）**：首屏外部脚本 9 个 / 约 0.48MB，DOMContentLoaded 约 225ms，首次内容绘制约 240ms；启动后 `AstroEdit / AstroFormats / GeoPreview / AstroIndustry` 均未加载，首次打开对应格式时按需加载

- **启动速度优化（v0.10.1 新增）**：
  - **解析库按需加载**：首屏不再同步解析 50 个脚本、约 6.4MB 代码；只常驻轻量的 Markdown / 净化 / JSZip 基础库，PDF、xlsx、PPTX、HEIC、PSD、TIFF、Word、代码高亮等大库改为打开对应格式时再加载，加载时显示「正在解析…」并不阻塞界面
  - **正式启动不再加载测试脚本**：约 100KB 的自动化测试脚本仅在 `?test=1` 时注入
  - **主进程减负**：文本编码检测、文件类型识别、.doc 解析改为首次使用时才 require；Windows 透明效果改为异步探测并缓存，不再在创建窗口前同步查询注册表；窗口图标改用小体积 ico；托盘图标延迟到首帧显示后创建；启动时的压缩包缓存清理改为异步
  - **实测（Linux xvfb，同机同环境）**：首屏 DOMContentLoaded 从约 682ms 降到 252ms，首次内容绘制从约 472ms 降到 280ms，首屏脚本从 50 个 / 6.4MB 降到 19 个 / 约 1.0MB

- **行业专业格式：金融 / 医疗 / 科研 / 制造 / 建筑 / 网络 / 供应链（v0.10.0 新增）**：
  - **金融对账单**：OFX / QFX、QIF、MT940 / MT942；解析账户、币种、账单周期与起止余额，展示收入 / 支出 / 净变动概览、分类占比与可搜索 / 按收支筛选的交易明细；支持 OFX 2.0 XML 与 SGML 1.x 常见写法、QIF 多账户与拆分行、MT940 的 `:60F: / :61: / :86: / :62F:` 字段
  - **医疗健康**：HL7 v2 管道分隔消息（MSH / PID / PV1 / OBR / OBX 等）展示患者卡片、就诊信息、检验项目结果与异常标记（H / L）及全部段；DICOM Part 10 医学影像支持未压缩 8 / 16 / 32 位灰度与 8 位 RGB，画布实时调窗宽窗位、自动窗与软组织窗 / 肺窗 / 骨窗预设，附完整标签表；NIfTI-1（`.nii` 与 `.nii.gz`，内置 pako 解压）轴位切片、切片滑杆、窗宽窗位与自动窗
  - **科研数据**：FITS 天文与科学图像读取主 HDU 二维图像（BITPIX 8 / 16 / 32 / 64 / -32 / -64，BSCALE / BZERO 缩放），提供星云伪彩与灰度、拉伸范围、自动拉伸与完整头卡表；SDF / MOL V2000 多记录分子列表（名称、分子式、相对分子质量、CAS、类别等属性），三维球棍 / 空间填充模型、元素着色与图例；PDB 蛋白质结构（读取 ATOM / HETATM、链、残基，CONECT 或距离推断成键，三维旋转 / 缩放 / 自动旋转与元素图例）
  - **制造与电子**：G-code 解析 G0 / G1 / G2 / G3、G20 / G21、G90 / G91、G92 与 F / E，按 Z 高度自动分层并生成分层三维路径，层数滑杆、空程虚线显隐、自动旋转与复位视角、分层列表；Gerber RS-274X 解析 C / R / O / P 孔径、G01 / G02 / G03 圆弧与 G36 / G37 区域，自动叠加同目录同主文件名最多 10 个兄弟层（GTL / GBL / GTS / GBS / GTO / GBO / GTP / GBP / GKO / GM1 / GBR 等）与 Excellon 钻孔，逐层开关、缩放平移与孔径 / 钻孔统计
  - **建筑与机械**：IFC4 解析项目 / 场地 / 楼层标高 / 空间层级，构件按类别汇总并列出全部实体（墙、楼板、门窗、家具、MEP 等），读取并展示属性集；STEP（AP203 / AP214 / AP242）读取文件头（Schema / 文件名 / 描述 / 作者）、产品列表、实体类型计数与几何拓扑统计、CARTESIAN_POINT 包围盒
  - **网络与供应链**：pcap（经典，微秒 / 纳秒）与 pcapng（SHB / IDB / EPB，支持 if_tsresol）解码 Ethernet / SLL / Loopback / Raw IP、IPv4 / IPv6、TCP / UDP / ICMP / ARP，识别 DNS 查询 / 响应、HTTP 请求行 / 状态行与头部、TLS ClientHello SNI；协议分布、主要会话、数据包列表、分层详情与十六进制；X12（850 / 810 / 856 等，ISA / GS / ST / SE / GE / IEA 信封）与 EDIFACT（UNA / UNB / UNH / BGM / DTM / NAD / LIN / QTY / PRI / MOA / UNT / UNZ）展示单据头、往来方、行项目、金额合计与全部段表
  - **诚实边界**：行业格式均为离线只读预览；DICOM 压缩传输语法（JPEG / JPEG2000 / RLE）与封装像素只展示元数据与提示；NIfTI 仅 NIfTI-1 与轴位第 1 时相；FITS 仅主 HDU 二维图像，不解析 BINTABLE 与 WCS；SDF 仅 V2000，V3000 给边界提示；PDB 超过 2200 原子不做距离成键推断；IFC / STEP 不重建 B-Rep、不三角化、不解析单位与装配矩阵；抓包最多解析 5000 包、每筛选仅展示前 500 行、hex 仅前 320 字节；EDI 不校验业务规则；金融仅做结构解析与统计，不做记账 / 税务 / 投资分析

- **安装更新修复：显示正常安装向导，不再弹出终端（v0.9.4 修复）**：
  - **问题根因**：v0.7.10–v0.9.3 的应用内更新由计划任务启动隐藏的 PowerShell 助手，再以 `/S /D=…` 静默运行 NSIS 安装程序；计划任务宿主与隐藏参数会让 PowerShell 控制台窗口被看到，同时静默参数跳过了安装向导，表现为“点升级出现终端而不是安装程序”
  - **无终端助手**：改用 Windows GUI 子系统的 `wscript.exe //B //Nologo` 启动 VBScript 助手（带 UTF-16LE BOM，支持中文用户名与路径），任务计划程序仍负责让助手脱离 Electron 的 Windows Job Object；助手先写就绪标记，星阅收到后才退出，助手等待旧进程退出后再启动安装
  - **正常安装向导**：去掉 `/S /D=` 静默参数，以普通可见窗口启动 `AstroRead-…-Setup.exe`，走 NSIS 欢迎 → 安装目录 → 安装 → 完成页面（默认勾选立即运行星阅）；安装退出码为 0 或用户取消后助手都会重新打开星阅，旧版本仍在时由安装程序写到原安装目录
  - **按钮与提示同步**：更新提示卡和设置 → 更新的主按钮由「立即安装并重启」改为「启动安装程序」，自动更新开关改为「自动启动安装程序」；下载校验完成、有未保存文件暂缓、错误回退等文案同步更新
  - **升级前提（重要）**：旧版 v0.9.2 / v0.9.3 内置的仍是旧 PowerShell 助手，需要先手动下载安装一次 v0.9.4 安装程序；从 v0.9.4 起，后续版本的应用内升级才使用无终端的可见安装向导
- **更多格式：漫画、Kindle、设计稿、HDR 与 3D 模型（v0.9.3 新增）**：
  - **漫画阅读器**：CBZ / CBR / CB7 / CBT；按文件名自然排序，单页阅读、上一页 / 下一页、页码输入跳转、缩放 / 旋转 / 拖动、键盘快捷键与页面缩略图抽屉；ZIP 漫画由 JSZip 读取，其它压缩格式由内置 7za 取图
  - **Kindle 电子书**：MOBI / AZW / PRC 读取 PalmDOC 正文、EXTH 作者 / 出版社 / 日期 / 简介、封面与 recindex 插图，按纸面排版显示；纯 KF8 的 AZW3 当前展示封面与元数据并明确提示边界，DRM 加密书给出说明
  - **设计稿**：AI（PDF 兼容层渲染第 1 页）、EPS（DOS EPS 内嵌 TIFF 兼容预览）、Sketch（内嵌预览 + 画板 / 文本图层 / 文档信息）、FIG（内嵌缩略图 + 容器结构）、XD（内嵌渲染图 + 画板 / 文本提取）
  - **进阶图像**：QOI 无损图像手写解码；Radiance HDR / PIC 手写 RGBE + RLE 解码，自动曝光与 Reinhard 色调映射
  - **3D 模型**：OBJ、STL（ASCII / 二进制）、PLY（ASCII / 二进制）、3MF、glTF / GLB（内嵌或外部缓冲、节点平移 / 旋转 / 缩放）；Canvas 透视渲染，真实三维法线光照与双面着色，支持拖动旋转、滚轮缩放、双击复位、线框叠加与自动旋转；Z 轴向上的 OBJ / STL / PLY / 3MF 自动转为 Y 轴向上
  - **诚实边界**：AZW3 纯 KF8 正文、HUFF 压缩 MOBI 与 DRM 电子书暂不还原；AI 只渲染 PDF 兼容页第 1 页，旧版 PostScript AI 只给信息卡；EPS 仅在含 DOS EPS 内嵌 TIFF 时显示预览；Sketch / FIG / XD 读取内嵌预览与可提取结构，不是完整设计编辑器；3D 只绘制三角面并读取顶点色 / 材质底色，不加载贴图与动画，超过 16 万面只解析前 16 万、绘制前 3.2 万面，3MF 不应用 build item 变换
- **开机自启动（v0.9.2 新增）**：
  - **默认开启**：设置 → 系统与托盘新增「开机自动启动」开关，默认开启；Windows 登录后自动打开星阅，无需每次手动启动
  - **开关即时生效**：关闭后立即从系统启动项移除（当前用户 `Run` 与 `StartupApproved`），仍可随时从桌面或开始菜单打开；开启时写入当前程序路径（`星阅.exe`），绿色版移动目录后下次启动会自动更新启动项路径
  - **不覆盖 Windows 设置**：启动时若发现启动项已被「任务管理器 → 启动应用」手动禁用，会保留禁用状态并在设置页提示去重新启用；只有重新打开开关或启动项缺失时才写入
  - **失败有提示**：写入或移除启动项失败会在设置页显示具体原因；卸载程序会同步清理「星阅 AstroRead」启动项
- **云母材质（v0.9.1 新增）**：
  - **原生 Windows 11 云母（Mica）**：在「设置 → 外观 → 窗口材质」新增「纯色 / 云母」切换。Windows 11 22H2（build 22621）及以上首次启动默认启用云母，把桌面壁纸的柔和色调透入标题栏、导航轨、文件列表、预览区与弹窗；Windows 10、旧版 Windows 11 与其它系统默认保持纯色
  - **浅深双主题配套**：云母模式下为浅色 / 深色分别配置半透明面板、描边与薄高光；首页使用磨砂覆盖层遮住下方界面，避免透出重叠内容，正文、表格、设置卡片与编辑区保持清晰可读
  - **主题与系统透明效果联动**：切换浅色 / 深色 / 跟随系统时同步应用系统主题源，云母色调随之变化；Windows 关闭「透明效果」时自动回退纯色并在设置页提示，可一键打开 Windows 个性化设置，重新开启后自动恢复云母；不支持的系统会保存偏好但保持纯色，升级系统后自动生效
- **统一编辑工作台（v0.9.0 新增）**：
  - **家族式编辑界面**：所有可编辑格式统一使用同一套编辑工具条（类型色点、状态信息、胶囊模式切换、未保存提示与蓝色「保存」按钮）、纸面 / 卡片排版与深浅双主题；工具条操作分区清楚，编辑区留白更干净
  - **表格**：新增 CSV / TSV / XLSX / XLS / ODS 编辑工作台——双击单元格或公式栏输入，支持以 `=` 开头的公式、键盘导航、撤销 / 重做、追加行列、多工作表切换；保存时保留原分隔符、换行与其它工作表（基于 SheetJS 写回）
  - **文稿**：新增 DOCX / ODT / RTF 纸面编辑——段落左侧识别标题 / 副标题 / 正文 / 列表 / 引用，Enter 新建段落、空段 Backspace 删除、悬停删除段落、底部追加段落；DOCX 只重写改动段落并尽量保留图片、表格与域，ODT 替换改动段落文字并重新打包，RTF 支持加粗 / 斜体 / 下划线并写回规范化 RTF
  - **演示**：PPTX 保持逐页文字编辑；新增 ODP 逐页提取标题与正文文字编辑，保存写回 `content.xml` 并刷新版式预览
  - **矢量与图片**：SVG 支持带行号源码编辑与防抖实时图形预览；JPG / PNG / WebP / BMP 图片查看器新增「编辑图片」——左右旋转 90°、水平 / 垂直翻转、亮度 / 对比度 / 饱和度滑杆与 4 套预设滤镜，保存按原格式写回并刷新预览
  - **PDF 页面整理**：缩略图卡片网格，可拖动 / 按钮调整顺序、左右旋转 90°、复制、删除（至少保留一页）、追加 A4 空白页、还原；保存用 pdf-lib 重建 PDF 并写回原文件，原有文字与矢量内容保持
  - **文本 / Markdown / HTML**：TXT / 代码新增行号栏与「阅读视图 / 编辑」分段切换；Markdown 与 HTML 沿用所见即所得 / 源码双模式并使用统一工具条；修复 HTML 互动预览在沙箱下空白的问题（改为 Blob URL 加载，按钮 / 脚本 / 表单可正常交互）
  - **诚实边界**：旧版二进制 `.doc` / `.ppt`、OFD、EPUB / FB2 电子书，GIF / HEIC / TIFF / PSD / RAW / ICNS / TGA / Netpbm 图片，以及音视频、字体、压缩包、安装包、CAD / GIS / 点云等专业格式仍为只读查看；PDF 只做页面整理，不改写正文；RTF 保存会将复杂表格 / 图片 / 嵌入对象简化为规范化基础 RTF；编辑前建议保留原文件备份
- **CAD 与地理测绘专业格式（v0.8.0 新增）**：
  - **CAD 图纸**：DWG（R12–2018+）、DXF（ASCII / 二进制）、DWFx、SXF（SFC / P21 / SFZ / P2Z）、Jw_cad（JWW / JWC）离线预览；按图纸布局展示，支持图层开关、多图纸切换、滚轮缩放与拖动平移；对带离群实体的 DWG 自动裁剪空白视口，大范围地形图自动保证线宽可见。旧版 DWF、加密图纸、三维模型与 DGN 给出明确说明卡
  - **GIS 矢量数据**：Shapefile（.shp 自动读取同名 .shx 索引、.dbf 属性表、.prj 坐标系与 .cpg 编码）、DBF 独立属性表、SHX 索引、PRJ / QPJ / WKT / CPG 坐标系卡片；KML、KMZ（取 doc.kml）、GPX（航点 / 轨迹 / 路线）、GeoJSON（点 / 线 / 面 / Multi*）、GML
  - **地图画布**：全离线 Canvas 绘制，自动坐标网格（经纬度 / 米制）、图层开关、要素列表、点击要素高亮与属性查看、底部属性表、拖动平移 / 滚轮缩放 / 双击适应窗口，支持浅色与深色主题
  - **点云与测绘观测数据**：LAS 点云（1.0–1.4，点格式 0–3 / 6–7，超量自动抽样，高程渐变或分类着色、分类统计与点信息）；CASS 坐标数据 `.dat`（点号, 编码, Y 东坐标, X 北坐标, 高程）、XYZ 与 PTS 坐标点，附点号 / 编码 / 坐标 / 高程属性表；LAZ 给出转 LAS 提示卡
- **安装更新链路修复（v0.7.10 修复启动丢失，v0.9.4 改为可见安装向导）**：
  - **v0.7.10–v0.9.3 的修复与遗留**：旧版 `detached` PowerShell 会随 Electron 主进程的 Job Object 一起结束，v0.7.10 改由任务计划程序启动独立助手解决“应用消失但安装程序没启动”；但该助手使用 PowerShell 并以 `/S` 静默安装，v0.9.4 前会看到终端且看不到安装向导
  - **v0.9.4 起**：改为 `wscript.exe //B //Nologo` 运行 VBScript 助手（无控制台），收到助手就绪标记后应用退出，助手等待旧进程结束再以可见窗口启动 NSIS 安装向导；安装完成或取消后重新打开星阅，过程写入 `updates/install.log`
  - **启动失败不会让应用消失**：计划任务创建 / 运行失败或助手 12 秒内未就绪时，星阅会恢复为已下载状态并提示错误，不会提前退出；「设置 → 更新」同时显示「运行安装程序」兜底按钮
  - **升级提示**：v0.9.2 / v0.9.3 内置的仍是旧 PowerShell 助手，请先手动安装一次 v0.9.4 安装程序；从 v0.9.4 起，后续版本的应用内升级可通过可见安装向导完成

- **设置页重做：星坞 / 启点家族式设计（v0.7.9 新增）**：
  - **四页分类清楚**：设置弹窗改为顶部胶囊分类「外观 / 系统与托盘 / 更新 / 关于」，左侧导航按钮文案统一收为「设置」；只保留星阅真正用得上的选项，不塞入星坞的模型推理 / 显卡或启点的分类扫描等无关设置（窗口材质在 v0.9.1 单独加入「外观」页）
  - **外观与文件列表**：明暗模式支持浅色、深色与跟随系统（自动响应 Windows 主题切换）；窗口材质可选纯色 / 云母（v0.9.1 新增，仅 Windows 11 22H2 及以上生效）；默认视图可设缩略图或详细列表，与文件列表工具栏实时同步
  - **系统与托盘**：开机自动启动（v0.9.2 新增，默认开启）、关闭窗口最小化到托盘、最小化隐藏到托盘、数据目录路径与「打开数据目录」入口集中管理
  - **更新与关于**：更新检查、下载进度、更新公告与三项自动更新开关统一收进「更新」页；关于星阅收进「关于」页，保留品牌、版本、300+ 格式与本地离线说明，不再弹二级窗口
  - **家族式视觉**：PREFERENCES 眉题 + 大标题、分组白卡片行式布局、圆角胶囊分段控件、底部「数据仅保存在本机 · 文件不上传 · 无遥测」与版本号；浅色 / 深色主题保持一致，长公告与最小窗口（1120×700）下内容区可滚动
- **三栏布局：可折叠 + 拖到底自动收起 + 展开条拖出（v0.7.7 增强，v0.7.8 统一按钮）**：
  - **拖到底自动收起**：导航栏、文件列表的分隔条向左拖到底不再被最小宽度卡住，松手即收起为竖向展开条；文件列表分隔条向右拖到底时，预览也会自动收起为右侧展开条
  - **拖动时有明确提示**：接近收起位置时对应面板变淡、顶部出现「松开即可隐藏…」提示；松手立即切换成隐藏条
  - **展开条清楚可读、可点击可拖出**：竖向展开条写明「展开导航 / 展开列表 / 展开预览」，点击恢复原宽度；也可按住展开条向外拖（导航与列表向右拖、预览向左拖），面板跟着鼠标连续展开
  - **连续调宽无固定档位**：拖动分隔条在收起阈值与可用空间之间连续调节，文件列表不再有 760px 上限；导航轨拖宽到约 136px 以上自动切换文字导航；双击分隔条恢复默认宽度，也支持 Tab 聚焦后用 ← / → 微调（Shift 每次 32px）
  - **顶部按钮统一（v0.7.8 修复）**：文件列表和预览面板顶部的「收起」按钮统一为同一套描边圆角样式、同一枚向内收起箭头图标和同样的「收起」文字，并都用分隔线与其它操作区隔开；导航栏顶部收起按钮使用同一枚图标与同样的按钮语言，拖宽后也显示「收起」；三个「展开」竖条统一为同一枚向外展开箭头与同样的圆角底色。窄窗口下仍自动收成图标
  - **布局会记住**：三栏宽度与折叠状态自动保存，下次启动保持；旧版 320px 最小宽度存档升级后恢复为默认 412px；窗口缩小时自动收缩并保证至少一侧可用
  - **外部打开默认折叠两侧栏（v0.8.1 新增）**：从桌面、资源管理器、命令行、二次启动或拖放把文件交给星阅时，导航栏与文件列表默认收起为展开条，预览区直接铺满窗口；这次折叠只在当前会话生效，不会覆盖你已保存的布局偏好，手动展开后即可继续浏览文件夹（外部打开文件夹时仍自动展开文件列表）
  - **避免主内容区同时为空**：预览折叠后再折叠文件列表会自动展开预览，反之亦然；在列表中选择文件会自动展开预览，打开文件夹会自动展开文件列表
- **系统托盘增强（v0.7.5 新增）**：
  - **托盘图标加载更稳**：安装版把 `tray.ico` / `tray-32.png` 放到程序目录 `resources/bin`（物理文件，不依赖 asar 内读取），优先加载 Windows 原生 ICO，失败自动改用 32px PNG 或从内存解码；仍失败会在 1.2 秒 / 4 秒 / 10 秒后自动重试创建
  - **最小化也能收进托盘**：新增「最小化时隐藏到系统托盘」开关（默认开启），点击最小化按钮后不在任务栏保留按钮，点击托盘图标即可恢复；可在「设置 → 系统与托盘」单独关闭
  - **托盘提示更清楚**：设置页明确提示 Windows 11 新安装时托盘图标可能默认收在任务栏右下角「^」里，可拖到任务栏常驻；托盘图标创建成功会写入运行日志方便排查
- **首页重做（v0.7.4 新增）**：
  - **只留有用途的入口**：首页只保留「打开文件 / 打开文件夹」、最近打开（最多 8 个，显示打开时间与所在文件夹）和常用位置（主文件夹、桌面、文档、下载、图片、音乐、视频与各磁盘），点一下就能继续阅读或进入文件夹
  - **宣传与统计收进二级**：首页原来的大标题、格式列表、300+ / 100% / 0 统计数字与页脚全部移除，统一收进「设置 → 关于」；拖放提示压缩为一行，也可点击直接打开文件
- **文档**：DOCX / DOCM / DOTX（完整渲染）、DOC / DOT / WPS（提取文字）、RTF、ODT / OTT、PDF、EPUB（章节与插图）、FB2 电子书、Kindle（MOBI / AZW / PRC 正文、封面与插图；AZW3 封面与元数据）、漫画（CBZ / CBR / CB7 / CBT）、OFD 版式文档（文字与图片）、Markdown、纯文本（自动编码识别）、vCard / EML / MHT、各语言代码语法高亮
- **表格**：XLSX / XLSM / XLSB / XLS / XLT / ET、ODS、CSV / TSV（多工作表、合并单元格）
- **演示**：PPTX / PPTM / PPSX（HTML 幻灯片渲染）、PPT / PPS / DPS（文字提取）、ODP
- **图片**：JPG / PNG / GIF / WebP / BMP / SVG / ICO / AVIF、HEIC / HEIF（内置 heic2any 解码）、TIFF 多页、PSD / PSB 合成图、相机 RAW（CR2 / CR3 / NEF / ARW / DNG / ORF 等）、TGA、Netpbm（PPM / PGM / PBM / PNM）、Apple ICNS 图标、QOI、Radiance HDR / PIC
- **实况 / 动态照片**：Apple Live Photo（HEIC / JPG + MOV 配对、`IMG_E` 编辑版配对、`.livp` 压缩包）；Android Motion Photo 1.0 / MicroVideo（JPEG / HEIC / AVIF 内嵌 MP4，支持小米 / Redmi、Google Pixel、OPPO / 一加 / realme、vivo / iQOO、三星、华为 / 荣耀、魅族、努比亚等厂商布局），在图片查看器内直接播放并自动裁掉厂商尾标
- **影音**：MP4 / MOV / WebM / MKV 等视频；MP3 / WAV / FLAC / M4A 等音频（读取 ID3 封面与标签）
- **压缩包**：ZIP / APK（JSZip 列表 + APK 图标）；RAR / 7Z / TAR / GZ / BZ2 / XZ / ZSTD / CAB / ISO 等由内置 `7za` 列出目录，`.tar.gz` / `.tar.bz2` / `.tar.xz` 自动展开列出内部文件
- **设计稿与 3D**：AI / EPS / Sketch / FIG / XD 预览与结构信息；OBJ / STL / PLY / 3MF / glTF / GLB 三维预览
- **其他**：字体预览（TTF / OTF / TTC / WOFF / WOFF2）、PE 文件头、iWork（Pages / Numbers / Keynote）信息与文字提取、未知二进制十六进制查看
- **扩展名智能识别**：`.ts / .mts / .cts` 按文件头区分 TypeScript 代码与 MPEG-TS 视频；非 ZIP 压缩包不再是「解析失败」
- **操作流程统一（v0.6.0 新增）**：
  - **随时可打开**：浏览文件夹时，文件列表顶部始终有「打开」下拉菜单，可直接「打开文件…」或「打开文件夹…」，不用先回首页；对应快捷键 `Ctrl + O`（文件）与 `Ctrl + Shift + O`（文件夹），欢迎页按钮与菜单共用同一套流程
  - **双击行为统一**：双击文件夹进入、双击图片打开全屏灯箱，其余文件双击不再突然启动外部程序；单击文件就在右侧预览，需要外部打开时请用预览区「外部打开」或右键菜单
  - **未保存三选一**：有未保存修改时，切换文件、切换文件夹、返回首页、历史前进/后退、多文件打开都会弹出统一确认框，可选择「保存并继续」「不保存」或「取消」，不再只能保存或卡在原处
  - **预览按钮更明确**：原预览区「打开」更名为「外部打开」，避免与左侧打开入口混淆；查看压缩包内条目或多文件列表时，不可用的上/下一个按钮会正确置灰
  - **界面清理**：移除侧栏隐藏的重复最近列表，最近打开只在首页展示
- **只读预览与未保存保护**：
  - 压缩包内文件保持只读预览，点击列表条目即可在应用内查看，顶部提供「返回压缩包」导航
  - 有未保存修改时，切换文件 / 文件夹、返回首页、历史前进后退都会弹出「保存并继续 / 不保存 / 取消」确认框，关闭窗口时也会提示；支持 Ctrl / Cmd + S 保存
  - 超过 8MB、读取时被截断的文本文件与压缩包内文件保持只读
- **自动更新可靠性（v0.7.3 增强）**：
  - **双网络栈**：更新检查、下载源探测与安装包下载同时使用 Chromium `net.fetch`（跟随系统代理 / 系统证书）与 Node `fetch` 竞速，自动接管失败通道，避免 Windows 代理 / VPN 环境下集体 `fetch failed`
  - **多清单源与旧缓存保护**：并行请求 GitHub raw / github.com raw、gh-proxy.org、gh-proxy.com、ghproxy.net 与 GitHub API；jsDelivr 仅作为缓存兜底，旧版本缓存不会遮蔽更新版本
  - **2 MB 分块断点续传**：安装包按 2 MB Range 分块下载，连接超时 7 秒、9 秒无数据即切换，过慢（6 秒不足 96 KB）自动换线路，已写入字节全部保留，支持暂停 / 继续；所有来源完成后统一校验文件大小、PE 头和 SHA-256
  - **检查失败不再直接报错**：网络完全不可用时回退读取上次成功检查的缓存（或安装包内置清单），继续显示可下载的新版本或上次结果，并标注「离线缓存」
  - **浏览器下载兜底**：更新面板新增「浏览器下载安装包」按钮，自动选择最快镜像在系统浏览器中打开下载，作为网络受限时的最终兜底
- **系统托盘（v0.7.2 新增）**：
  - **托盘图标与菜单**：应用启动后在系统托盘常驻图标，右键菜单提供「显示星阅 / 隐藏到系统托盘」「检查更新 / 查看新版本 / 在新版本下载中显示进度」「退出星阅」；左键单击托盘图标可显示或隐藏窗口（Windows）
  - **关闭窗口最小化到托盘**：默认点击关闭按钮后隐藏到系统托盘，应用继续在后台运行，并在第一次隐藏时弹出托盘提示；可在「设置 → 系统与托盘」关闭该行为，关闭后点击关闭按钮将直接退出应用
  - **托盘更新提醒**：窗口隐藏、最小化或不在前台时，发现新版本会弹出系统托盘通知，点击通知可直接打开星阅的更新公告；新版本下载并校验通过后也会从托盘提醒
  - **托盘更新菜单**：有新版本时右键菜单直接显示当前版本状态（查看新版本 / 正在下载百分比 / 继续下载 / 查看安装 / 下载失败重试），托盘悬停提示同步显示版本与更新进度
- **新版本提示（v0.7.1 新增）**：
  - **发现新版本自动弹出提示卡**：启动自动检查发现新版本后，窗口右下角会弹出持续显示的提示卡（不再只是 2.4 秒的小提示文字），显示新版本号与当前状态；自动下载时实时显示下载百分比和进度条，下载完成后提示「启动安装程序」；在「设置 → 更新」面板里手动检查时，新版本信息直接显示在该面板中
  - **提示卡可直接操作**：根据状态提供「立即下载」「继续下载」「查看进度」「启动安装程序」「运行安装程序」或「打开发布页面」按钮，也可以打开更新公告或点 × 关闭；关闭后本次运行不再重复弹出，下次启动若仍有新版本会再次提示
  - **状态切换不丢提示**：下载中、暂停、失败、校验完成等每个阶段提示卡都会同步更新标题、说明与按钮；打开「设置 → 更新」面板或更新公告后会自动收起提示卡，避免两个窗口重复打扰
- **版本更新（v0.7.0 重做下载可靠性）**：
  - **不会卡在单一源**：并行查询 GitHub 原始清单、jsDelivr 与多个国内镜像，基于版本号选最新结果；下载前探测各源可用性与速度，自动跳过返回网页、超时或 5xx 的坏源，失败时自动切换并重试
  - **断点续传与暂停**：支持 HTTP Range 断点续传，同一源重试或切换到另一个镜像都能接着已下载的进度继续；支持「暂停下载」「继续下载」，退出应用后下次启动仍可从已保存的 `.part` 续传
  - **完整性保护**：下载完成校验文件大小与 SHA-256，损坏的分段文件会被清除并重下；只有校验通过的安装包才会进入安装流程
  - **自动安装更稳**：检测到当前有未保存文件时暂缓启动安装程序，避免突然退出丢改动；安装取消或异常会自动重新打开星阅并写入 `updates/install.log`；绿色版仍提供「运行安装程序」一键手动更新
  - **状态更清楚**：启动自动检查失败后自动退避重试最多 2 次；「设置 → 更新」展示当前下载源、已下载大小、速度、暂停/失败后的已保存进度与明确错误原因；失败或暂停时支持一键继续下载，也可直接打开发布页面用浏览器下载
- **体验**：支持从 Windows 资源管理器 / 命令行直接打开文件或文件夹（已运行时复用窗口并立即切换预览；外部传入文件时默认折叠左侧两栏、铺满预览）；无边框自绘标题栏、左侧胶囊导航轨、墨纸设计语言、深/浅双主题、网格/列表视图、筛选排序、多选打开、拖放、右键菜单、全屏灯箱、预览历史前进后退

## 目录结构

```
src/main/main.js        Electron 主进程（窗口、开机自启动、文件读取、编码检测、7za 压缩包、IPC）
src/main/fileops.js     本地文件操作（重命名 / 移动 / 跨磁盘复制后移除 / 回收站与永久删除，含名称与路径校验）
src/main/preload.js     contextBridge 暴露 window.omni
src/main/updater.js     版本更新（多源清单 / 镜像探测 / 断点续传 / 自动重试 / SHA-256 校验 / 可见安装向导）
src/shared/kinds.js     扩展名 → 类型识别（主进程与渲染进程共用）
src/renderer/index.html 界面骨架 + UMD 库脚本
src/renderer/styles.css + extra-langs.css  深/浅双主题样式
src/renderer/material.css  云母材质界面层（半透明面板、磨砂首页与浮层适配，v0.9.1）
src/renderer/preview.js 各格式渲染器
src/renderer/props.js  文件属性入口与基础信息（文件系统字段、文件夹统计、EXIF 兼容，按需加载）
src/renderer/props-detail.js  文件属性详细解析（图片 / 文本 / Office / PDF / 音视频 / 压缩包 / 字体 / 通用文件头）
src/renderer/props-extra.js  文件属性扩展解析（3D / CAD / GIS / 点云 / 设计稿 / 行业专业格式）
src/renderer/editor.js + editor.css  统一编辑工作台（表格 / 文稿 / 演示 / SVG / 图片 / PDF / RTF）
src/renderer/geo.js    CAD 图纸与地理测绘格式渲染（DWG/DXF、Shapefile/KML/GPX/GeoJSON/GML、LAS/测绘点）
src/renderer/industry*.js  行业专业格式渲染（金融对账单、HL7/DICOM/NIfTI/FITS、SDF/PDB、G-code、Gerber/Excellon、IFC/STEP、pcap、X12/EDIFACT）
scripts/make_industry_samples.py 生成行业格式测试样本（OFX/QIF/MT940、HL7、DICOM、NIfTI、FITS、SDF、PDB、G-code、Gerber、IFC、STEP、pcap、EDI）
src/renderer/formats.js + formats.css  漫画 / Kindle / 设计稿 / QOI·HDR / 3D 模型渲染器（v0.9.3）
src/renderer/app.js     应用状态、列表、主题、灯箱、快捷键
src/renderer/test.js    仅 OMNI_TEST=1 时运行的自动化验收脚本
scripts/make_samples.py 生成多格式测试样本（test-files/）
scripts/make_geo_samples.py 生成 CAD 与地理测绘测试样本（DXF/DWG、GIS、LAS、CASS DAT 等）
scripts/make_formats_samples.py 生成漫画 / Kindle / 设计稿 / QOI·HDR / 3D 模型测试样本（17 个真实文件）
scripts/make_psd.js     用 ag-psd 生成 PSD 样本
scripts/pack-win.js     打包 Windows 64 位绿色版（@electron/packager + resedit + zip + 内置 7za）
scripts/installer.nsi   NSIS 安装程序脚本（按用户安装、快捷方式、卸载项）
scripts/pack-installer.js 用 makensis 把绿色版封装为 Setup.exe（需先运行 pack-win）
scripts/make-update-manifest.js 生成更新清单（dist、上级目录与 update/AstroRead-update.json 静态 feed）
scripts/test-updater.js  本地模拟更新服务器：分块续传、切源、暂停恢复、坏源、校验失败、双网络通道与缓存回退集成测试（19 项）
scripts/test-fileops.js  文件操作核心单元测试（名称校验、重命名 / 移动冲突、文件夹递归、跨磁盘回退、回收站与永久删除）
scripts/test-props.js  文件属性解析单元测试（基础与全格式详细解析器，23 项）
scripts/make-fileops-fixture.sh  重建 test-files/_fileops 文件操作集成测试夹具
```

## 开发与测试

```bash
npm install
# 需要 Electron 国内镜像时：
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js

# 生成测试样本（需 python3 + python-docx/pptx/openpyxl/reportlab/PIL/pymupdf 等；可选 ffmpeg 生成 MPEG-TS 样本）
python3 scripts/make_samples.py
python3 scripts/make_geo_samples.py   # 需 ezdxf、pyshp；DWG 样本取自 LibreDWG test-data
python3 scripts/make_formats_samples.py  # 需 Pillow、reportlab、PyMuPDF 与项目内 7za
node scripts/make_psd.js test-files/设计稿.psd
# 旧版 .doc/.ppt/.xls 样本用 LibreOffice 转换：soffice --headless --convert-to doc ...

# 文件操作核心单元测试，并重建集成测试夹具 test-files/_fileops
node scripts/test-fileops.js
./scripts/make-fileops-fixture.sh

# 文件属性解析单元测试
node scripts/test-props.js

# 运行自动化验收（Linux 下需 xvfb-run），逐格式截图 + 输出 RESULT / FAILED_LIST
OMNI_TEST=1 OMNI_TEST_DIR="$PWD/test-files" OMNI_SHOT_DIR=/tmp/omni-shots \
  xvfb-run -a ./node_modules/.bin/electron . --no-sandbox --disable-gpu

# 正常启动
npm start

# 打包 Windows 绿色版 → dist/ 并复制 zip 到上级目录
npm run pack:win

# 生成 Windows 安装程序 Setup.exe（需要 NSIS 3 的 makensis；可用 MAKENSIS 环境变量指定路径）
npm run pack:installer

# 一次生成绿色版 + 安装程序
npm run pack:all

# 更新器集成测试（本地模拟断线、镜像切换、暂停续传、校验失败等）
node scripts/test-updater.js

# 生成应用内更新清单（参数为发布公告 Markdown 文件、发布时间、可选 CDN 备用直链）
npm run pack:manifest -- /path/to/release-notes.md
# 或带 CDN 直链（也可用环境变量 ASTRO_CDN_ASSET_URLS，多个用英文逗号分隔）
node scripts/make-update-manifest.js /path/to/release-notes.md 2027-01-02T00:00:00Z https://aka.doubaocdn.com/s/xxxx
```

发布时把 `update/AstroRead-update.json` 提交并推送到 main，再把 `dist/AstroRead-update.json` 作为附件一并上传到 Release。应用并行查询 `https://raw.githubusercontent.com/wang-stares/astroread/main/update/AstroRead-update.json`、多个 jsDelivr CDN 节点、6 个国内镜像与 GitHub API 列表（全部为 Pre-release 时也可用），取版本号最新的成功结果；清单里的 `asset.altUrls` 可附带自有 CDN 直链，新版客户端会优先用它做 4 线程并发下载。

Linux / macOS 下运行 `pack:installer` 需要可用的 `makensis`（NSIS 3），若工具链放在自定义目录，可设置 `NSISDIR` 指向包含 `Stubs` 与 `Include` 的目录。生成的 `AstroRead-<版本>-Windows-x64-Setup.exe` 会同时复制到项目上级目录。

## 已知边界

- 旧版二进制 `.doc` / `.ppt` / `.wps` / `.et` / `.dps`：只提取文字，不还原版式；`.docx` / `.pptx` 完整渲染（复杂版式失败时回退文字大纲）。
- OFD：渲染页面中的 `TextObject` 与 `ImageObject`；复杂矢量路径（如部分发票表格线）暂不绘制。加密 PDF 暂不支持输入密码。
- CAD：使用 MIT 许可的 `ezpzfile-cad` 解析二维图纸；旧版经典 DWF、加密图纸、需要密码的图纸、三维模型与 MicroStation DGN 只显示说明卡；图纸超过 120 MB 不解析；不还原 CAD 的线宽样式表（按屏幕可读性统一最小线宽）；SXF / JWW 等格式由同一 CAD 引擎按支持范围解析。
- 地理信息：SHP 自动关联同目录同名 .dbf / .prj / .cpg，属性表最多展示前 300 条、要素最多 20,000 个 / 节点 60 万个，超出会提示截断；KML 的样式 / 图标与三维模型不渲染；DEM / 栅格（GeoTIFF 等）不作为 GIS 图层绘制；GML 解析常见要素与点 / 线 / 面几何。
- 点云 / 测绘：LAS 支持未压缩的点格式 0–3、6–7，超过 30 万点自动等间隔抽样，未读取颜色 / 法线等附加字段；LAZ 暂不解压，会提示先转 .las；CASS `.dat` 按常见「点号,编码,Y(东),X(北),高程」五列解析，其他列顺序作为通用 XYZ 尝试，无法解析时可作为文本打开。
- 行业专业格式：金融 OFX / QFX / QIF / MT940 / MT942 仅做结构解析与收支统计，不做记账、税务或投资分析；HL7 仅管道分隔 v2 基础消息段；DICOM 仅未压缩 8 / 16 / 32 位灰度与 8 位 RGB，压缩传输语法或封装像素只显示元数据与边界提示；NIfTI 仅 NIfTI-1 轴位切片与第 1 时相，不做配准、分割或三维重建；FITS 仅主 HDU 二维图像与头卡，不解析多 HDU、BINTABLE 与 WCS；SDF / MOL 仅 V2000，V3000 跳过并给边界说明；PDB 超过 2200 原子不做距离成键推断；G-code 仅 G0 / G1 / G2 / G3 与常用模态，不做碰撞、支撑或固件专有指令；Gerber 自动加载同目录同 stem 最多 10 个兄弟层，不完整支持 AM 宏与 SR 步进；IFC / STEP 只读结构与统计，不重建 B-Rep、不三角化、不解析单位与装配变换；pcap / pcapng 最多解析 5000 包、每类筛选前 500 行、hex 仅前 320 字节，协议解读止于 DNS / HTTP / TLS 摘要；X12 / EDIFACT 仅解析基础分段，不校验收发方业务规则。
- 电子书与漫画：EPUB / FB2 完整排版；MOBI / AZW / PRC 支持 PalmDOC 正文、封面、EXTH 元数据与插图；纯 KF8（AZW3）与 DJVU 目前只显示封面 / 文件信息与边界说明，HUFF 压缩 MOBI 与 DRM 加密电子书不还原正文；CBZ / CBR / CB7 / CBT 支持 JPG / PNG / WebP / GIF / BMP / AVIF 页面，加密压缩包不支持。
- 设计稿：AI 仅渲染含 PDF 兼容层的第 1 页；EPS 仅显示 DOS EPS 内嵌 TIFF；Sketch / FIG / XD 读取内嵌预览图与可提取的画板 / 文本 / 容器结构，不还原完整设计效果、符号实例或交互原型。
- 3D 模型：OBJ / STL / PLY / 3MF / glTF / GLB 只解析三角网格并读取顶点色 / 材质底色与节点变换，不加载贴图、骨骼动画与相机；glTF 仅绘制 mode=4 三角面，3MF 不应用 build item 变换；超过 16 万三角面只解析前 16 万、绘制前 3.2 万面，超大模型会提示抽样；HDR 预览为自动曝光 + Reinhard 色调映射。
- 压缩包：加密压缩包只提示加密，无法直接预览；`7za` 会将点击的单个条目提取到系统临时目录用于只读预览（应用启动时清空临时缓存），不修改原压缩包；解压后大于 512MB 的 `.tar.gz` 不会展开内部列表；个别嵌套压缩格式（如部分 TAR.GZ 条目）若无法单条提取会提示错误。
- 交互编辑：仅支持直接保存 TXT / 代码 / Markdown / HTML / PPTX，压缩包内文件、超过 8MB 或被截断的文本文件为只读；PPTX 仅支持文字编辑，不提供版式 / 图片 / 动画编辑；旧版二进制 `.ppt` 只读；Markdown 从所见即所得切回源码或保存时会进行规范化（列表空格、空行等可能略作整理）；HTML 预览在沙箱 iframe 中运行，不能访问应用本身与本地文件系统。
- 影音：视频 / 音频是否可播放取决于 Electron 内置 Chromium 与系统解码器。MP4 / H.264 / WebM 等可直接播放；MOV / HEVC 依赖系统解码；AVI / WMV / FLV / RMVB / MPEG-TS 等无法解码时提示「用系统播放器打开」。WMA / APE / AMR / MIDI 等音频编码无法解码时同样给提示卡。
- 其他：DMG / VHD 等磁盘映像目前仅展示文件信息卡；iWork 仅文件信息与启发式文字提取。
- 窗口材质（云母 Mica）：依赖 Windows 11 22H2（build 22621）及以上与系统「透明效果」；Windows 10、旧版 Windows 11 或关闭透明效果时自动保持纯色并在设置页提示，偏好仍会保存，在支持的系统或开启透明效果后生效；非 Windows 系统始终为纯色。
- 编辑退出与属性（v0.10.15）：图片编辑只提供旋转 / 翻转 / 滤镜并写回原格式；PDF 页面整理不改写正文；旧版二进制 .doc / .ppt / .wps / .dps 编辑的是提取出的文字并另存为现代副本，原文件保持不变；音视频属性依赖系统解码器，无法解码时会明确提示；
- 详细属性（v0.10.16）：Office / ODF / EPUB 容器展开限 150MB 内，PDF 轻量解析限 96MB 内并带 7 秒超时，压缩包目录限前 3000 项并带 8 秒超时；音视频编码标识按文件头扫描，并非完整解码；旧版二进制 Office 仅标注 OLE 复合文档边界；DWG 等二进制专业格式只读取文件头与版本，不展开完整结构；
- 文件管理：仅对当前文件夹列表里真实存在的单个文件或文件夹提供重命名 / 移动到 / 删除；压缩包内虚拟条目与多文件列表不提供这些操作。重命名 / 移动到不会覆盖同名项目，也不提供应用内撤销或批量多选；删除默认进系统回收站，回收站不可用时需再次确认才会永久删除。实况照片的配对视频不会随静态图自动改名、移动或删除。
- 开机自启动：仅 Windows 支持，通过 `app.setLoginItemSettings` 写入当前用户启动项（名称「星阅 AstroRead」）；非 Windows 系统只保存偏好、不写启动项。若在 Windows「任务管理器 → 启动应用」或「设置 → 应用 → 启动」中禁用星阅，启动时不会强行改回，设置页会提示手动重新启用；卸载安装版会清理启动项；绿色版请先关闭开关再删除目录，或手动清理残留启动项。
- 自动更新（Windows）：v0.9.2 / v0.9.3 内置的仍是旧 PowerShell 助手，需先手动安装一次 v0.9.4 安装程序；v0.9.4 起应用内升级通过 `wscript.exe` + VBScript 助手启动可见的 NSIS 安装向导（不再静默安装），依赖 Windows Script Host 与任务计划程序可用，若 12 秒内未就绪会提示错误并提供「运行安装程序」兜底；自动化验收环境为 Linux，VBS 助手与任务计划实机拉起由用户在本机测试确认。
- 安装包未做代码签名，首次运行可能触发 SmartScreen 提示。

## 许可证与作者

- **作者 / 版权人**：望满天星辰（[github.com/wang-stares](https://github.com/wang-stares)）
- **许可证**：[MIT + No Capture License (MITNC-1.1)](LICENSE) · SPDX：`LicenseRef-MITNC-1.1`
- 以 MIT 为基础，附加针对「非对称限制公共研究 / VIP 门槛」类主体的第 2 条排除条款；属于 **source-available**，不是 OSI 开源许可证，GitHub 会显示为 `Other`。
- 完整条款以仓库根目录 [`LICENSE`](LICENSE) 为准。
