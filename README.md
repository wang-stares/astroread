# 星阅 AstroRead

一个窗口，读懂所有文件。本地离线的 Windows 万能文件阅读器（v0.4.0 预览版），基于 Electron + 原生 HTML/CSS/JS（无打包器），识别 300+ 种扩展名。

作者：**望满天星辰**（[wang-stares](https://github.com/wang-stares)） · 许可证：[MITNC-1.1](LICENSE)

## 下载

> 当前版本为 **v0.4.0 预览版**（Pre-release）。预览阶段版本号使用 0.x，正式版本从 v1.0.0 起。

前往 [Releases](https://github.com/wang-stares/astroread/releases/tag/v0.4.0) 下载：

- **`AstroRead-0.4.0-Windows-x64-Setup.exe`**：Windows 10 / 11 x64 安装程序。按当前用户安装（无需管理员权限），自动创建桌面与开始菜单快捷方式，可在「设置 → 应用」中卸载。
- **`AstroRead-0.4.0-Windows-x64.zip`**：绿色免安装版，解压后双击 `星阅.exe` 即可运行。
- **`AstroRead-0.4.0-User-Guide.txt`**：格式支持、快捷键与已知边界说明。

> 安装程序与可执行文件均未做代码签名，首次运行可能触发 SmartScreen 提示，选择「更多信息 → 仍要运行」即可。

![星阅 AstroRead 主界面](docs/screenshots/main-grid.png)

| OFD 版式文档 | FB2 电子书 |
| --- | --- |
| ![OFD](docs/screenshots/ofd.png) | ![FB2](docs/screenshots/fb2.png) |
| 安卓动态照片 | 7Z 压缩包列表 |
| ![动态照片](docs/screenshots/motion-photo.png) | ![7Z](docs/screenshots/archive-7z.png) |
| Apple ICNS 图标 | TGA 图片 |
| ![ICNS](docs/screenshots/icns.png) | ![TGA](docs/screenshots/tga.png) |

## 功能一览

- **文档**：DOCX / DOCM / DOTX（完整渲染）、DOC / DOT / WPS（提取文字）、RTF、ODT / OTT、PDF、EPUB（章节与插图）、FB2 电子书、OFD 版式文档（文字与图片）、Markdown、纯文本（自动编码识别）、vCard / EML / MHT、各语言代码语法高亮
- **表格**：XLSX / XLSM / XLSB / XLS / XLT / ET、ODS、CSV / TSV（多工作表、合并单元格）
- **演示**：PPTX / PPTM / PPSX（HTML 幻灯片渲染）、PPT / PPS / DPS（文字提取）、ODP
- **图片**：JPG / PNG / GIF / WebP / BMP / SVG / ICO / AVIF、HEIC / HEIF（内置 heic2any 解码）、TIFF 多页、PSD / PSB 合成图、相机 RAW（CR2 / CR3 / NEF / ARW / DNG / ORF 等）、TGA、Netpbm（PPM / PGM / PBM / PNM）、Apple ICNS 图标
- **实况 / 动态照片**：iPhone 实况照片（同名 HEIC 或 JPG + MOV，可直接播放）；Android 动态照片（JPEG 末尾内嵌 MP4，自动识别并播放动态部分）
- **影音**：MP4 / MOV / WebM / MKV 等视频；MP3 / WAV / FLAC / M4A 等音频（读取 ID3 封面与标签）
- **压缩包**：ZIP / APK（JSZip 列表 + APK 图标）；RAR / 7Z / TAR / GZ / BZ2 / XZ / ZSTD / CAB / ISO 等由内置 `7za` 列出目录，`.tar.gz` / `.tar.bz2` / `.tar.xz` 自动展开列出内部文件
- **其他**：字体预览（TTF / OTF / TTC / WOFF / WOFF2）、PE 文件头、iWork（Pages / Numbers / Keynote）信息与文字提取、未知二进制十六进制查看
- **扩展名智能识别**：`.ts / .mts / .cts` 按文件头区分 TypeScript 代码与 MPEG-TS 视频；非 ZIP 压缩包不再是「解析失败」
- **版本更新**：启动时自动检查更新（可关闭），发现新版本后从国内镜像源加速下载、失败自动切换官方源，并通过 SHA-256 校验；支持自动安装并重启，也可关闭自动下载/自动安装或手动检查；应用内「设置与更新」展示更新公告、进度与速度
- **体验**：支持从 Windows 资源管理器 / 命令行直接打开文件或文件夹（已运行时复用窗口并立即切换预览）；无边框自绘标题栏、左侧胶囊导航轨、墨纸设计语言、深/浅双主题、网格/列表视图、筛选排序、多选打开、拖放、右键菜单、全屏灯箱、预览历史前进后退

## 目录结构

```
src/main/main.js        Electron 主进程（窗口、文件读取、编码检测、7za 压缩包、IPC）
src/main/preload.js     contextBridge 暴露 window.omni
src/main/updater.js     版本更新（GitHub Release / 更新清单、镜像探测下载、SHA-256 校验、静默安装）
src/shared/kinds.js     扩展名 → 类型识别（主进程与渲染进程共用）
src/renderer/index.html 界面骨架 + UMD 库脚本
src/renderer/styles.css + extra-langs.css  深/浅双主题样式
src/renderer/preview.js 各格式渲染器
src/renderer/app.js     应用状态、列表、主题、灯箱、快捷键
src/renderer/test.js    仅 OMNI_TEST=1 时运行的自动化验收脚本
scripts/make_samples.py 生成多格式测试样本（test-files/）
scripts/make_psd.js     用 ag-psd 生成 PSD 样本
scripts/pack-win.js     打包 Windows 64 位绿色版（@electron/packager + resedit + zip + 内置 7za）
scripts/installer.nsi   NSIS 安装程序脚本（按用户安装、快捷方式、卸载项）
scripts/pack-installer.js 用 makensis 把绿色版封装为 Setup.exe（需先运行 pack-win）
scripts/make-update-manifest.js 生成更新清单（dist、上级目录与 update/AstroRead-update.json 静态 feed）
```

## 开发与测试

```bash
npm install
# 需要 Electron 国内镜像时：
ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/ node node_modules/electron/install.js

# 生成测试样本（需 python3 + python-docx/pptx/openpyxl/reportlab/PIL/pymupdf 等；可选 ffmpeg 生成 MPEG-TS 样本）
python3 scripts/make_samples.py
node scripts/make_psd.js test-files/设计稿.psd
# 旧版 .doc/.ppt/.xls 样本用 LibreOffice 转换：soffice --headless --convert-to doc ...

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

# 生成应用内更新清单（参数为发布公告 Markdown 文件）
npm run pack:manifest -- /path/to/release-notes.md
```

发布时把 `update/AstroRead-update.json` 提交并推送到 main，再把 `dist/AstroRead-update.json` 作为附件一并上传到 Release。应用首选 `https://raw.githubusercontent.com/wang-stares/astroread/main/update/AstroRead-update.json` 及其国内镜像检查更新（全部为 Pre-release 时也可用），GitHub API 列表作为备用。

Linux / macOS 下运行 `pack:installer` 需要可用的 `makensis`（NSIS 3），若工具链放在自定义目录，可设置 `NSISDIR` 指向包含 `Stubs` 与 `Include` 的目录。生成的 `AstroRead-<版本>-Windows-x64-Setup.exe` 会同时复制到项目上级目录。

## 已知边界

- 旧版二进制 `.doc` / `.ppt` / `.wps` / `.et` / `.dps`：只提取文字，不还原版式；`.docx` / `.pptx` 完整渲染（复杂版式失败时回退文字大纲）。
- OFD：渲染页面中的 `TextObject` 与 `ImageObject`；复杂矢量路径（如部分发票表格线）暂不绘制。加密 PDF 暂不支持输入密码。
- 电子书：EPUB / FB2 完整排版；MOBI / AZW3 / DJVU / CBZ / CBR 目前展示文件信息与可提取文字。
- 压缩包：加密压缩包只提示加密；`7za` 仅用于列出内容，不在界面内解压文件；解压后大于 512MB 的 `.tar.gz` 不会展开内部列表。
- 影音：视频 / 音频是否可播放取决于 Electron 内置 Chromium 与系统解码器。MP4 / H.264 / WebM 等可直接播放；MOV / HEVC 依赖系统解码；AVI / WMV / FLV / RMVB / MPEG-TS 等无法解码时提示「用系统播放器打开」。WMA / APE / AMR / MIDI 等音频编码无法解码时同样给提示卡。
- 其他：AI / EPS / Sketch / XD / DMG / VHD 等设计、磁盘映像目前仅展示文件信息卡；iWork 仅文件信息与启发式文字提取。
- 安装包未做代码签名，首次运行可能触发 SmartScreen 提示。

## 许可证与作者

- **作者 / 版权人**：望满天星辰（[github.com/wang-stares](https://github.com/wang-stares)）
- **许可证**：[MIT + No Capture License (MITNC-1.1)](LICENSE) · SPDX：`LicenseRef-MITNC-1.1`
- 以 MIT 为基础，附加针对「非对称限制公共研究 / VIP 门槛」类主体的第 2 条排除条款；属于 **source-available**，不是 OSI 开源许可证，GitHub 会显示为 `Other`。
- 完整条款以仓库根目录 [`LICENSE`](LICENSE) 为准。
