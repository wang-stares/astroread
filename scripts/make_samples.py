#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成用于测试 星阅 AstroRead 的各种格式样本文件（不随应用发布）"""
import os, sys, io, json, math, random, shutil, zipfile, csv, textwrap, struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'test-files'
OUT.mkdir(exist_ok=True)
DL = Path('/tmp/omni-dl')
random.seed(42)

from PIL import Image, ImageDraw, ImageFilter, ImageFont

def log(*a): print('[samples]', *a, flush=True)

# ------------------------------------------------------------------ 图片
def scenery(w, h, hue=0):
    """生成一张有天空渐变、太阳、山峦的风景图"""
    import numpy as np
    y = np.linspace(0, 1, h)[:, None]
    x = np.linspace(0, 1, w)[None, :]
    r = 20 + 215 * (y ** 2.1) + 25 * np.sin(x * 2.4 + hue)
    g = 30 + 118 * (y ** 1.7) + 18 * np.sin(x * 3.1)
    b = 92 + 70 * np.cos(y * 1.9) - 40 * y + 30 * (hue // 200) + 0.0 * x
    arr = np.stack([r, g, b], -1).clip(0, 255).astype(np.uint8)
    img = Image.fromarray(arr, 'RGB')
    d = ImageDraw.Draw(img, 'RGBA')
    # 太阳
    cx, cy, rad = w * 0.72, h * 0.34, w * 0.075
    for k in range(5, 0, -1):
        d.ellipse([cx - rad * (1 + k * .28), cy - rad * (1 + k * .28), cx + rad * (1 + k * .28), cy + rad * (1 + k * .28)], fill=(255, 190, 120, 14))
    d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], fill=(255, 228, 170, 250))
    # 远山
    for layer, (base, amp, col) in enumerate([(0.62, 0.10, (44, 48, 100, 220)), (0.72, 0.13, (30, 34, 76, 235)), (0.84, 0.15, (16, 20, 46, 250))]):
        pts = [(0, h)]
        n = 9 + layer * 2
        for i in range(n + 1):
            fx = i / n
            fy = base - amp * (0.5 + 0.5 * math.sin(i * 1.9 + layer * 2.3 + hue))
            pts.append((fx * w, fy * h))
        pts.append((w, h))
        d.polygon(pts, fill=col)
    # 飞鸟
    for i in range(5):
        bx, by = w * (0.18 + 0.07 * i), h * (0.2 + 0.05 * math.sin(i * 1.3))
        d.arc([bx - 12, by - 6, bx, by + 6], 200, 340, fill=(245, 248, 255, 200), width=2)
        d.arc([bx, by - 6, bx + 12, by + 6], 200, 340, fill=(245, 248, 255, 200), width=2)
    return img

log('生成图片…')
scene = scenery(1600, 1000)
scene.save(OUT / 'photo.jpg', quality=92)
scene.save(OUT / 'photo.png')
scenery(2400, 900, hue=120).save(OUT / 'wide.jpg', quality=90)      # 全景
scenery(1200, 900, hue=260).save(OUT / 'IMG_2048.JPG', quality=92)  # Live Photo 静帧

# 透明 PNG
rgba = Image.new('RGBA', (800, 800), (0, 0, 0, 0))
mask = Image.new('L', (800, 800), 0)
ImageDraw.Draw(mask).ellipse([90, 90, 710, 710], fill=255)
grad = scenery(800, 800, hue=60).convert('RGBA')
rgba.paste(grad, (0, 0), mask)
rgba.save(OUT / 'alpha.png')

# 动图 GIF
frames = []
for i in range(6):
    f = scenery(480, 320, hue=i * 55).resize((480, 320))
    d = ImageDraw.Draw(f)
    d.ellipse([40 + i * 55, 210, 120 + i * 55, 290], fill=(255, 240, 200))
    frames.append(f.convert('P', palette=Image.ADAPTIVE))
frames[0].save(OUT / 'anim.gif', save_all=True, append_images=frames[1:], duration=140, loop=0)

scenery(1280, 800, hue=180).save(OUT / 'pic.webp', quality=88)

# TGA 与 Netpbm (PPM)
scenery(900, 600, hue=45).save(OUT / '山峦.tga')
scenery(720, 480, hue=225).save(OUT / '像素画.ppm')

# Apple ICNS（把 PNG 包进 ic08 块）
icns_png = (ROOT / 'assets' / 'icon-256.png').read_bytes()
icns_chunk = b'ic08' + struct.pack('>I', len(icns_png) + 8) + icns_png
(OUT / 'icon.icns').write_bytes(b'icns' + struct.pack('>I', len(icns_chunk) + 8) + icns_chunk)

# 多页 TIFF
tiff_pages = [scenery(1000, 700, hue=0), scenery(1000, 700, hue=300), scenery(1000, 700, hue=160)]
tiff_pages[0].save(OUT / 'scan.tiff', save_all=True, append_images=tiff_pages[1:], compression='tiff_lzw')

# SVG
svg = '''<svg xmlns="http://www.w3.org/2000/svg" width="900" height="560" viewBox="0 0 900 560">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#111a33"/><stop offset="1" stop-color="#3a2468"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.5" cy="0.5" r="0.5">
      <stop offset="0" stop-color="#8aa0ff" stop-opacity="0.9"/><stop offset="1" stop-color="#8aa0ff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="900" height="560" rx="36" fill="url(#bg)"/>
  <circle cx="450" cy="250" r="210" fill="url(#glow)"/>
  <circle cx="450" cy="250" r="120" fill="none" stroke="#a9b8ff" stroke-width="10" opacity="0.9"/>
  <circle cx="450" cy="250" r="52" fill="#eaf0ff" opacity="0.95"/>
  <text x="450" y="470" text-anchor="middle" font-family="Noto Sans SC, sans-serif" font-size="64" fill="#e9eef7" letter-spacing="10">星阅 AstroRead</text>
  <text x="450" y="520" text-anchor="middle" font-family="Noto Sans SC, sans-serif" font-size="22" fill="#9fb0d8" letter-spacing="4">一个窗口，读懂所有文件</text>
</svg>'''
(OUT / 'vector.svg').write_text(svg, encoding='utf-8')

# HEIC 样例
heic_src = DL / 'example.heic'
if heic_src.exists() and heic_src.stat().st_size > 100000:
    shutil.copy(heic_src, OUT / '风景.heic')
else:
    log('!! 缺少 HEIC 样例')

# ------------------------------------------------------------------ 文本 / 代码
log('生成文本与代码…')
(OUT / '说明.md').write_text(textwrap.dedent('''\
    # 星阅 AstroRead 使用指南

    > 一个窗口，读懂所有文件。

    **星阅**是一款本地离线的 Windows 万能文件阅读器：不用安装 Office，也不用上传文件，把文件拖进窗口就能看。

    ## 支持的格式

    | 类别 | 格式 |
    | --- | --- |
    | 文档 | Word、DOCX、PDF、RTF、ODT、EPUB |
    | 表格 | Excel、XLSX、CSV、ODS |
    | 演示 | PowerPoint、PPTX、ODP |
    | 图片 | JPG、PNG、GIF、WebP、HEIC、TIFF、PSD、RAW |
    | 其他 | 音视频、字体、压缩包、代码、Markdown |

    ## 快速开始

    1. 点击「打开文件夹」，选择任意文件夹
    2. 在列表中点击文件，右侧立即预览
    3. 按 `空格` 全屏查看图片，按 `Esc` 关闭

    ### 代码示例

    ```python
    def hello(name: str) -> str:
        """打个招呼"""
        return f"你好，{name}！欢迎使用星阅。"
    ```

    ### 本地图片

    ![风景](photo.jpg)

    - [x] 支持 Markdown 渲染
    - [x] 支持表格与任务列表
    - [ ] 支持导出为 PDF（开发中）

    更多信息请访问 [示例链接](https://example.com)。
'''), encoding='utf-8')

(OUT / '笔记.txt').write_text(textwrap.dedent('''\
    深夜读书笔记

    一、关于阅读
    我们读一本书，往往不是为了记住多少知识，而是为了在某个瞬间，
    与作者的想法产生共鸣。工具也是如此：好的工具应该安静、顺手，
    在你需要的时候恰好出现。

    二、关于文件
    电脑里保存着各种各样的文件：Word、PDF、表格、演示文稿、照片……
    它们散落在不同的文件夹里，被不同的软件绑定着。
    如果有一个窗口能把它们都读懂，生活大概会轻松一点。
'''), encoding='utf-8')

(OUT / 'GBK编码.txt').write_bytes('这是 GBK 编码的文本文件。\n如果你能看到这句话，说明编码自动识别工作正常。\n'.encode('gbk'))

(OUT / '数据.json').write_text(json.dumps({
    "name": "星阅 AstroRead", "version": "1.2.0", "platform": "Windows",
    "formats": {"documents": ["docx", "pdf", "md"], "images": ["jpg", "png", "heic"]},
    "offline": True, "features": ["预览", "编码识别", "实况照片", "全屏灯箱"],
    "stats": {"supported": 120, "price": 0}
}, ensure_ascii=False, indent=2), encoding='utf-8')

(OUT / 'server.py').write_text(textwrap.dedent('''\
    #!/usr/bin/env python3
    """一个用于演示语法高亮的小型 HTTP 服务"""
    import http.server, socketserver, json

    PORT = 8080

    class Handler(http.server.SimpleHTTPRequestHandler):
        def do_GET(self):
            if self.path == "/api/ping":
                body = json.dumps({"ok": True, "app": "AstroRead"}).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(body)
            else:
                super().do_GET()

    if __name__ == "__main__":
        with socketserver.TCPServer(("", PORT), Handler) as httpd:
            print(f"Serving at http://localhost:{PORT}")
            httpd.serve_forever()
'''), encoding='utf-8')

(OUT / 'Dockerfile').write_text('FROM node:22-alpine\nWORKDIR /app\nCOPY . .\nRUN npm ci --omit=dev\nCMD ["node", "server.js"]\n', encoding='utf-8')

(OUT / '脚本.ts').write_text('''// TypeScript 样本：验证 .ts 不会被误判为 MPEG-TS 视频
export interface DocumentItem {
  id: number;
  title: string;
  formats: string[];
}

export function describe(doc: DocumentItem): string {
  const list = doc.formats.map((f) => "." + f).join(" / ");
  return `#${doc.id} ${doc.title} 支持 ${list}`;
}

const sample: DocumentItem = { id: 1, title: "星阅 AstroRead", formats: ["pdf", "docx", "ofd"] };
console.log(describe(sample));
''', encoding='utf-8')

# 真正的 MPEG-TS 视频（扩展名同为 .ts，验证按内容识别而不是一律当代码）
try:
    import shutil, subprocess
    if shutil.which('ffmpeg'):
        subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=15',
                        '-t', '2', '-c:v', 'mpeg2video', '-b:v', '600k', '-f', 'mpegts', str(OUT / '录制片段.ts')],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
except Exception as e:
    log('MPEG-TS 样本生成跳过:', e)

(OUT / 'employees.csv').write_text('姓名,部门,职位,入职年份,月薪\n张明,产品部,产品经理,2022,18000\n李思,研发部,前端工程师,2023,22000\n王雪,设计部,"UI 设计师, 资深",2021,19500\n赵岩,研发部,后端工程师,2020,24500\n陈曦,市场部,市场专员,2024,12000\n', encoding='utf-8')

# ------------------------------------------------------------------ DOCX
log('生成 DOCX / PPTX / XLSX / PDF…')
from docx import Document
from docx.shared import Inches as DInches, Pt as DPt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
doc = Document()
doc.add_heading('星阅 AstroRead 产品周报', 0)
p = doc.add_paragraph('本周是星阅 1.2 正式发布的第 1 周。我们完成了全新星阅图标的换装与界面打磨，并收到了第一批用户反馈。')
doc.add_heading('一、本周进展', level=1)
for t in ['完成 120+ 种文件格式的预览支持，包括 DOCX、PPTX、XLSX、PDF 与 EPUB。',
          '新增 HEIC / HEIF 解码，并支持苹果 Live Photo 实况照片播放。',
          '界面重做：墨纸设计语言 + 浅色 / 深色双主题，支持无边框自绘标题栏。']:
    doc.add_paragraph(t, style='List Bullet')
doc.add_paragraph('')
doc.add_heading('二、关键数据', level=1)
tbl = doc.add_table(rows=1, cols=4)
tbl.style = 'Table Grid'
hdr = tbl.rows[0].cells
for i, h in enumerate(['指标', '目标', '实际', '完成率']):
    hdr[i].text = h
for row in [('支持格式数', '100', '126', '126%'), ('启动耗时', '< 1.5s', '0.9s', '166%'), ('崩溃率', '< 0.1%', '0.02%', '500%')]:
    cells = tbl.add_row().cells
    for i, v in enumerate(row):
        cells[i].text = v
doc.add_paragraph('')
doc.add_heading('三、界面截图', level=1)
doc.add_picture(str(OUT / 'photo.jpg'), width=DInches(4.6))
cap = doc.add_paragraph('图 1：内置示例风景图')
cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
doc.add_heading('四、下周计划', level=1)
doc.add_paragraph('优化大文件预览性能，探索批量导出与打印能力；同步准备 macOS 版本的技术预研。')
doc.save(OUT / '项目周报.docx')

# ------------------------------------------------------------------ PPTX
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor as PRGB
from pptx.enum.text import PP_ALIGN
prs = Presentation()
s = prs.slides.add_slide(prs.slide_layouts[0])
s.shapes.title.text = '星阅 AstroRead'
s.placeholders[1].text = '一个窗口，读懂所有文件  ·  产品发布会'
s = prs.slides.add_slide(prs.slide_layouts[1])
s.shapes.title.text = '核心能力'
tf = s.placeholders[1].text_frame
tf.text = '120+ 种格式：文档、表格、演示、PDF、电子书'
for line in ['苹果 HEIC / Live Photo 实况照片支持', '浅色 / 深色双主题，清爽墨纸界面', '全屏灯箱、缩放旋转、编码自动识别', '完全本地离线，文件不上传']:
    p = tf.add_paragraph(); p.text = line; p.level = 0
s = prs.slides.add_slide(prs.slide_layouts[5])
s.shapes.title.text = '界面一览'
s.shapes.add_picture(str(OUT / 'photo.jpg'), Inches(0.9), Inches(1.55), width=Inches(7.6))
s = prs.slides.add_slide(prs.slide_layouts[5])
s.shapes.title.text = '格式支持一览'
tblshape = s.shapes.add_table(4, 3, Inches(0.8), Inches(1.6), Inches(8.4), Inches(3.2))
t = tblshape.table
data = [['类别', '代表格式', '说明'], ['文档', 'DOCX / PDF / EPUB', '版式还原 + 文本提取'], ['表格', 'XLSX / CSV / ODS', '多工作表、合并单元格'], ['图片', 'HEIC / TIFF / PSD / RAW', '实况照片、合成图预览']]
for r in range(4):
    for c in range(3):
        t.cell(r, c).text = data[r][c]
prs.save(OUT / '产品发布会.pptx')

# ------------------------------------------------------------------ XLSX
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
wb = Workbook(); ws = wb.active; ws.title = '销售明细'
ws.merge_cells('A1:F1'); ws['A1'] = '2026 年度销售明细表'
ws['A1'].font = Font(size=16, bold=True, color='1F3A93'); ws['A1'].alignment = Alignment(horizontal='center')
headers = ['日期', '产品', '区域', '数量', '单价（元）', '销售额（元）']
ws.append([]); ws.append(headers)
fill = PatternFill('solid', fgColor='DCE6F7')
for c in range(1, 7):
    cell = ws.cell(row=3, column=c); cell.font = Font(bold=True); cell.fill = fill; cell.alignment = Alignment(horizontal='center')
products = [('便携阅读器', 399), ('墨水屏平板', 1299), ('机械键盘', 469), ('无线耳机', 599), ('桌面台灯', 229)]
regions = ['华东', '华南', '华北', '西南']
for i in range(20):
    p, price = products[i % 5]; qty = 12 + (i * 7) % 40
    ws.append([f'2026-{(i % 12) + 1:02d}-{10 + i % 15:02d}', p, regions[i % 4], qty, price, qty * price])
for r in range(4, 24):
    ws.cell(row=r, column=6).number_format = '#,##0'
    ws.cell(row=r, column=5).number_format = '#,##0'
for c, wd in zip('ABCDEF', [14, 16, 10, 8, 13, 15]):
    ws.column_dimensions[c].width = wd
ws.freeze_panes = 'A4'
ws2 = wb.create_sheet('区域汇总')
ws2.append(['区域', '销售额', '订单数'])
summary = {}
for r in range(4, 24):
    reg = ws.cell(row=r, column=3).value
    summary[reg] = summary.get(reg, 0) + ws.cell(row=r, column=6).value
for reg, v in summary.items():
    ws2.append([reg, v, 5])
wb.save(OUT / '销售数据.xlsx')

# ------------------------------------------------------------------ PDF
from reportlab.pdfgen import canvas
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.cidfonts import UnicodeCIDFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib import colors
pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light'))
pdf_path = OUT / '使用手册.pdf'
docpdf = SimpleDocTemplate(str(pdf_path), pagesize=A4, title='星阅 AstroRead 使用手册', author='AstroRead')
styles = {
    'title': ParagraphStyle('t', fontName='STSong-Light', fontSize=26, leading=36, spaceAfter=18, textColor=colors.HexColor('#1b2a63')),
    'h': ParagraphStyle('h', fontName='STSong-Light', fontSize=15, leading=24, spaceBefore=14, spaceAfter=6, textColor=colors.HexColor('#2b4bc0')),
    'p': ParagraphStyle('p', fontName='STSong-Light', fontSize=11, leading=20, spaceAfter=8),
}
story = [Paragraph('星阅 AstroRead 使用手册', styles['title']),
         Paragraph('版本 1.2 · 2026 年 12 月', styles['p']),
         Paragraph('一、快速开始', styles['h']),
         Paragraph('星阅是一款本地离线的万能文件阅读器。启动后，你可以点击“打开文件夹”浏览电脑中的任意目录，也可以把文件或文件夹直接拖进窗口。在左侧列表中选择文件，右侧立即显示预览。', styles['p']),
         Paragraph('二、支持的主要格式', styles['h'])]
tdata = [['类别', '格式', '预览方式'], ['文档', 'DOCX / DOC / RTF / ODT', '版式还原或文字提取'],
         ['表格', 'XLSX / XLS / CSV / ODS', '多工作表表格'], ['演示', 'PPTX / PPT / ODP', '幻灯片渲染或大纲'],
         ['图片', 'JPG / PNG / HEIC / TIFF / PSD / RAW', '图片查看器 + 缩放'], ['其他', 'PDF / EPUB / 音视频 / 字体', '原生渲染']]
tblpdf = Table(tdata, colWidths=[60, 240, 150])
tblpdf.setStyle(TableStyle([('FONTNAME', (0, 0), (-1, -1), 'STSong-Light'), ('FONTSIZE', (0, 0), (-1, -1), 10),
                            ('BACKGROUND', (0, 0), (-1, 0), colors.HexColor('#dbe4ff')), ('GRID', (0, 0), (-1, -1), 0.5, colors.HexColor('#9fb0dd')),
                            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'), ('TOPPADDING', (0, 0), (-1, -1), 5), ('BOTTOMPADDING', (0, 0), (-1, -1), 5)]))
story += [tblpdf, Spacer(1, 14), Paragraph('三、快捷键', styles['h']),
          Paragraph('↑ / ↓：切换文件　　Enter：打开文件夹或全屏查看图片　　空格：全屏查看图片　　Esc：关闭全屏　　Ctrl + F：筛选文件　　Alt + ← / →：后退与前进　　Backspace：返回上一级', styles['p']),
          Paragraph('四、隐私说明', styles['h']),
          Paragraph('所有文件的解析都在你自己的电脑上完成，星阅不会上传任何文件，也不需要联网。你打开过的文件记录只保存在本机的应用数据目录中，可随时清除。', styles['p']),
          Spacer(1, 28), Paragraph('五、常见问题', styles['h']),
          Paragraph('问：旧版 .doc 文件为什么只显示文字？答：旧版二进制 Word 文档的版式非常复杂，星阅会提取全部文字供你快速阅读，如需完整版式可用 Office / WPS 打开。', styles['p']),
          Paragraph('问：HEIC 实况照片怎么播放？答：在图片预览左上角点击“实况照片”按钮即可播放对应的 MOV 视频；如果系统缺少 HEVC 解码器，会保留静态画面。', styles['p']),
          Spacer(1, 40), Paragraph('—— 星阅 AstroRead，一个窗口，读懂所有文件。', styles['p'])]
docpdf.build(story)

# ------------------------------------------------------------------ EPUB
log('生成 EPUB / ODT / RTF …')
def make_epub(path):
    container = '<?xml version="1.0" encoding="UTF-8"?>\n<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>'
    opf = '''<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
 <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
  <dc:identifier id="uid">urn:uuid:astroread-sample-0001</dc:identifier>
  <dc:title>山海之间</dc:title><dc:creator>望舒</dc:creator><dc:language>zh-CN</dc:language>
 </metadata>
 <manifest>
  <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
  <item id="css" href="style.css" media-type="text/css"/>
  <item id="c1" href="text/ch1.xhtml" media-type="application/xhtml+xml"/>
  <item id="c2" href="text/ch2.xhtml" media-type="application/xhtml+xml"/>
  <item id="c3" href="text/ch3.xhtml" media-type="application/xhtml+xml"/>
  <item id="img" href="images/photo.jpg" media-type="image/jpeg"/>
 </manifest>
 <spine><itemref idref="c1"/><itemref idref="c2"/><itemref idref="c3"/></spine>
</package>'''
    css = 'body{font-family:serif;line-height:1.8}h1{color:#2b4bc0}blockquote{border-left:3px solid #8aa0ff;padding-left:12px;color:#555}'
    ch1 = '''<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>第一章 潮声</title><link rel="stylesheet" type="text/css" href="../style.css"/></head><body>
<h1>第一章　潮声</h1>
<p>海是清晨五点醒来的。潮水退去以后，沙滩上留下一道弯弯的银边，像谁随手画下的一笔。</p>
<p>阿遥沿着堤岸往前走，风把她的衣角吹得鼓起来。远处的灯塔还亮着，光柱慢慢扫过海面。</p>
<blockquote>“如果你一直往东走，会不会走到天的尽头？”她想起小时候问过爷爷的话。</blockquote>
<p>爷爷当时笑了笑，说：“天没有尽头，海也没有。可人总要有个地方，愿意回去。”</p>
</body></html>'''
    ch2 = '''<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>第二章 山色</title><link rel="stylesheet" type="text/css" href="../style.css"/></head><body>
<h1>第二章　山色</h1>
<p>午后，他们沿着石阶往山上走。两边的树影被阳光剪得碎碎的，落在青石板上，一步一步地往后退。</p>
<p><img src="../images/photo.jpg" alt="山色"/></p>
<p>山顶有一座废弃的气象站。铁门锈得厉害，窗台上却摆着一盆开得正好的小花。</p>
</body></html>'''
    ch3 = '''<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>第三章 归途</title><link rel="stylesheet" type="text/css" href="../style.css"/></head><body>
<h1>第三章　归途</h1>
<p>下山的时候，天色已经暗了。远远近近的灯火一盏一盏亮起来，像是有人在山谷里撒了一把星星。</p>
<p>“下次还来吗？”阿遥问。</p>
<p>“来。”他说，“等山上的花再开一次。”</p>
</body></html>'''
    nav = '''<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>目录</title></head><body><nav epub:type="toc"><ol><li><a href="text/ch1.xhtml">第一章 潮声</a></li><li><a href="text/ch2.xhtml">第二章 山色</a></li><li><a href="text/ch3.xhtml">第三章 归途</a></li></ol></nav></body></html>'''
    with zipfile.ZipFile(path, 'w') as z:
        z.writestr('mimetype', 'application/epub+zip', compress_type=zipfile.ZIP_STORED)
        z.writestr('META-INF/container.xml', container)
        z.writestr('OEBPS/content.opf', opf)
        z.writestr('OEBPS/nav.xhtml', nav)
        z.writestr('OEBPS/style.css', css)
        z.writestr('OEBPS/text/ch1.xhtml', ch1)
        z.writestr('OEBPS/text/ch2.xhtml', ch2)
        z.writestr('OEBPS/text/ch3.xhtml', ch3)
        z.write(OUT / 'photo.jpg', 'OEBPS/images/photo.jpg')
make_epub(OUT / '山海之间.epub')

# ------------------------------------------------------------------ FB2 电子书
(OUT / '书摘.fb2').write_text('''<?xml version="1.0" encoding="utf-8"?>
<FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0" xmlns:l="http://www.w3.org/1999/xlink">
 <description><title-info><genre>prose</genre>
  <author><first-name>望</first-name><last-name>舒</last-name></author>
  <book-title>星夜书摘</book-title><lang>zh-CN</lang>
 </title-info></description>
 <body>
  <title><p>星夜书摘</p></title>
  <section><title><p>一、夜航</p></title>
   <p>夜里十一点，城市的灯一盏一盏暗下去，只剩远处的塔吊还亮着一颗小小的红灯。</p>
   <p><emphasis>“如果一本书能装下一整片夜空，它大概就是这样的。”</emphasis></p>
   <p>风从窗缝里钻进来，翻动了桌上摊开的书页。纸页发出很轻的响声，像有人在很远的地方回应。</p>
  </section>
  <section><title><p>二、短诗</p></title>
   <poem><stanza><v>纸上的字迹很轻，</v><v>像雪落在屋顶；</v><v>读到最后一行，</v><v>窗外的天已经亮了。</v></stanza><text-author>望舒</text-author></poem>
  </section>
 </body>
</FictionBook>''', encoding='utf-8')

# ------------------------------------------------------------------ OFD 版式文档（电子发票样例）
def make_ofd(path):
    ofd_xml = '''<?xml version="1.0" encoding="UTF-8"?>
<ofd:OFD xmlns:ofd="http://www.ofdspec.org/2016" DocType="OFD" Version="1.0">
 <ofd:DocBody><ofd:DocInfo><ofd:DocID>astroread-ofd-0001</ofd:DocID><ofd:Title>电子发票样例</ofd:Title></ofd:DocInfo>
 <ofd:DocRoot>Doc_0/Document.xml</ofd:DocRoot></ofd:DocBody>
</ofd:OFD>'''
    doc_xml = '''<?xml version="1.0" encoding="UTF-8"?>
<ofd:Document xmlns:ofd="http://www.ofdspec.org/2016">
 <ofd:CommonData><ofd:PageArea><ofd:PhysicalBox>0 0 210 297</ofd:PhysicalBox></ofd:PageArea></ofd:CommonData>
 <ofd:Pages><ofd:Page ID="1" BaseLoc="Pages/Page_0/Content.xml"/></ofd:Pages>
</ofd:Document>'''
    res_xml = '''<?xml version="1.0" encoding="UTF-8"?>
<ofd:Res xmlns:ofd="http://www.ofdspec.org/2016"><ofd:MultiMedias>
 <ofd:MultiMedia ID="100" Type="Image" Format="JPG" MediaFile="Res/image_0.jpg"/>
</ofd:MultiMedias></ofd:Res>'''
    def tobj(tid, x, y, size, text, color=None, weight=None):
        attrs = f' ID="{tid}" Boundary="{x} {y} 150 {size + 3}" Font="1" Size="{size}"'
        if color: attrs += f' Color="{color}"'
        if weight: attrs += f' FontWeight="{weight}"'
        return f'<ofd:TextObject{attrs}><ofd:TextCode X="{x}" Y="{y + size * 0.86:.1f}">{text}</ofd:TextCode></ofd:TextObject>'
    items = [
        tobj(10, 63, 22, 7.6, '星阅电子发票（样例）', '0.72 0.10 0.10', 700),
        tobj(11, 18, 43, 4.2, '发票号码：ASTRO-2026-0001'),
        tobj(12, 126, 43, 4.0, '开票日期：2026 年 12 月 30 日'),
        tobj(13, 18, 58, 4.4, '购买方：星阅工作室'),
        tobj(14, 118, 58, 4.4, '销售方：星阅科技'),
        tobj(15, 18, 82, 4.8, '项目名称', '0.25 0.25 0.25', 700),
        tobj(16, 106, 82, 4.8, '数量', '0.25 0.25 0.25', 700),
        tobj(17, 152, 82, 4.8, '金额', '0.25 0.25 0.25', 700),
        tobj(18, 18, 94, 4.8, '版式文档格式适配服务'),
        tobj(19, 106, 94, 4.8, '1 项'),
        tobj(20, 152, 94, 4.8, '¥ 120.00'),
        tobj(21, 18, 106, 4.8, '图片与电子书预览服务'),
        tobj(22, 106, 106, 4.8, '1 项'),
        tobj(23, 152, 106, 4.8, '¥ 80.00'),
        tobj(24, 18, 122, 5.0, '价税合计（大写）：贰佰元整', '0.72 0.10 0.10', 700),
        tobj(25, 146, 122, 5.2, '¥ 200.00', '0.72 0.10 0.10', 700),
        tobj(26, 18, 140, 4.2, '备注：本文件为 OFD 版式文档测试样例，仅用于预览验收。', '0.35 0.35 0.35'),
        tobj(27, 18, 240, 4.2, '开票人：星阅　　复核人：星阅'),
        tobj(28, 18, 258, 3.8, 'OFD · Open Fixed-layout Document · 固定版式文档', '0.45 0.45 0.45'),
    ]
    content_xml = ('<?xml version="1.0" encoding="UTF-8"?>\n'
        '<ofd:Page xmlns:ofd="http://www.ofdspec.org/2016"><ofd:Area><ofd:PhysicalBox>0 0 210 297</ofd:PhysicalBox></ofd:Area>'
        '<ofd:Content><ofd:Layer ID="1">' + ''.join(items) +
        '<ofd:ImageObject ID="1000" Boundary="18 160 56 35" ResourceID="100"/></ofd:Layer></ofd:Content></ofd:Page>')
    with zipfile.ZipFile(path, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('OFD.xml', ofd_xml)
        z.writestr('Doc_0/Document.xml', doc_xml)
        z.writestr('Doc_0/DocumentRes.xml', res_xml)
        z.writestr('Doc_0/Pages/Page_0/Content.xml', content_xml)
        z.write(OUT / 'wide.jpg', 'Doc_0/Res/image_0.jpg')
make_ofd(OUT / '电子发票样例.ofd')

# ------------------------------------------------------------------ ODT
odt_content = '''<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" office:version="1.2">
<office:body><office:text>
<text:h text:outline-level="1">项目会议纪要</text:h>
<text:p>时间：2026 年 12 月 29 日（周二）下午 14:00</text:p>
<text:p>地点：线上会议室　　记录人：望舒</text:p>
<text:h text:outline-level="2">一、会议议题</text:h>
<text:list>
 <text:list-item><text:p>确认星阅 1.2 的发布范围与时间节点</text:p></text:list-item>
 <text:list-item><text:p>评审 HEIC 与实况照片功能的验收结果</text:p></text:list-item>
 <text:list-item><text:p>讨论下一阶段的性能优化计划</text:p></text:list-item>
</text:list>
<text:h text:outline-level="2">二、行动项</text:h>
<text:table table:name="ActionItems"><table:table-row><table:table-cell><text:p>负责人</text:p></table:table-cell><table:table-cell><text:p>事项</text:p></table:table-cell><table:table-cell><text:p>截止日期</text:p></table:table-cell></table:table-row>
<table:table-row><table:table-cell><text:p>张明</text:p></table:table-cell><table:table-cell><text:p>整理发布说明</text:p></table:table-cell><table:table-cell><text:p>12 月 31 日</text:p></table:table-cell></table:table-row>
<table:table-row><table:table-cell><text:p>李思</text:p></table:table-cell><table:table-cell><text:p>优化大文件读取性能</text:p></table:table-cell><table:table-cell><text:p>1 月 5 日</text:p></table:table-cell></table:table-row>
<table:table-row><table:table-cell><text:p>王雪</text:p></table:table-cell><table:table-cell><text:p>补充浅色主题细节</text:p></table:table-cell><table:table-cell><text:p>1 月 3 日</text:p></table:table-cell></table:table-row>
</text:table>
</office:text></office:body></office:document-content>'''
with zipfile.ZipFile(OUT / '会议纪要.odt', 'w') as z:
    z.writestr('mimetype', 'application/vnd.oasis.opendocument.text', compress_type=zipfile.ZIP_STORED)
    z.writestr('META-INF/manifest.xml', '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>')
    z.writestr('content.xml', odt_content)

# ------------------------------------------------------------------ RTF
def rtf_u(s):
    out = ''
    for ch in s:
        o = ord(ch)
        if o < 128:
            if ch in '\\{}': out += '\\' + ch
            else: out += ch
        else:
            v = o if o < 32768 else o - 65536
            out += '\\u%d?' % v
    return out
rtf = ('{\\rtf1\\ansi\\ansicpg936\\deff0{\\fonttbl{\\f0\\fnil\\fcharset134 SimSun;}}\\viewkind4\\uc1\\pard\\lang2052 '
       '\\b\\fs40 ' + rtf_u('项目简报') + '\\b0\\fs22\\par\\par '
       + rtf_u('一、本周完成了万能预览引擎的核心开发，支持文档、表格、演示、图片等 120 多种格式。') + '\\par '
       + rtf_u('二、下周将重点优化启动速度，并补充浅色主题的细节。') + '\\par\\par '
       + '\\i ' + rtf_u('“把每一次阅读，都变成一种享受。”') + '\\i0\\par }')
(OUT / '简报.rtf').write_text(rtf, encoding='ascii', errors='ignore')

# ------------------------------------------------------------------ 旧版 PPT（启发式文本提取用）
legacy_lines = ['年度产品规划', '一、核心目标：打造最好用的本地文件阅读器', '二、关键指标：支持 120 种格式，启动小于 1 秒', '三、里程碑：第一季度发布 1.0 版本']
buf = b'\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1' + b'\x00' * 512 + 'PowerPoint Document'.encode('utf-16le') + b'\x00\x00'
for i, line in enumerate(legacy_lines):
    buf += line.encode('utf-16le') + b'\x00\x00' + b'\x00' * 32
(OUT / '旧版演示.ppt').write_bytes(buf + b'PPT-SAMPLE' * 40)

# ------------------------------------------------------------------ 压缩包 / APK / 其他
log('生成压缩包 / APK / 二进制…')
with zipfile.ZipFile(OUT / '资料包.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(OUT / '说明.md', '说明.md')
    z.write(OUT / 'photo.jpg', '图片/photo.jpg')
    z.write(OUT / 'server.py', '代码/server.py')
    z.writestr('配置/参数.txt', 'theme=dark\nlanguage=zh-CN\n')

with zipfile.ZipFile(OUT / '示例应用.apk', 'w', zipfile.ZIP_DEFLATED) as z:
    z.writestr('AndroidManifest.xml', b'\x03\x00\x08\x00' + 'astroread.sample'.encode('utf-16le'))
    z.writestr('classes.dex', b'dex\n035\x00' + b'\x00' * 4096)
    z.writestr('resources.arsc', b'\x02\x00\x0c\x00' + b'\x00' * 2048)
    z.writestr('META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\nCreated-By: AstroRead\n')
    icon = Image.open(ROOT / 'assets' / 'icon-128.png').resize((144, 144))
    b = io.BytesIO(); icon.save(b, 'PNG')
    z.writestr('res/mipmap-xxhdpi/ic_launcher.png', b.getvalue())

# 伪 RAW（内嵌 JPEG）
jpeg = (OUT / 'photo.jpg').read_bytes()
(OUT / 'DSC_0001.cr2').write_bytes(b'II*\x00\x10\x00\x00\x00' + b'\x00' * 4096 + jpeg + b'\x00' * 2048)

# 伪 iWork / 未知二进制
(OUT / '年度总结.pages').write_bytes(b'PK\x03\x04' + b'\x00' * 200 + 'index.xml'.encode('utf-16le') + b'\x00' * 50 + '年度总结：这一年我们做了很多事情。'.encode('utf-16le') + b'\x00' * 300)
(OUT / 'unknown.bin').write_bytes(bytes(random.getrandbits(8) for _ in range(2048)))

# 字体
font_src = DL / 'NotoSansSC-Regular.otf'
if font_src.exists():
    shutil.copy(font_src, OUT / 'NotoSansSC.otf')
else:
    shutil.copy('/usr/share/fonts/truetype/lato/Lato-Medium.ttf', OUT / 'Lato-Medium.ttf')


# 7z / tar.gz 压缩包样本
import tarfile, subprocess, platform
with tarfile.open(OUT / '资料包.tar.gz', 'w:gz') as tf:
    tf.add(OUT / '说明.md', arcname='说明.md')
    tf.add(OUT / 'photo.jpg', arcname='图片/photo.jpg')
    tf.add(OUT / '脚本.ts', arcname='代码/脚本.ts')
z7_candidates = [ROOT / 'node_modules' / '7zip-bin' / 'linux' / 'x64' / '7za',
                 ROOT / 'node_modules' / '7zip-bin' / 'win' / 'x64' / '7za.exe']
z7 = next((p for p in z7_candidates if p.exists() and (platform.system() != 'Linux' or p.suffix != '.exe')), None)
if z7 and platform.system() == 'Linux':
    try:
        os.chmod(z7, 0o755)
        out7 = OUT / '资料包.7z'
        if out7.exists(): out7.unlink()
        subprocess.run([str(z7), 'a', '-bd', '-bso0', '-bsp0', str(out7), '说明.md', 'photo.jpg', '脚本.ts'],
                       cwd=OUT, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except Exception as e:
        log('7z 样本生成跳过:', e)

# 动态照片 / Live Photo 样本：Apple 配对与 LIVP、Android Motion Photo / MicroVideo 及主流厂商单文件布局
mp4_src = OUT / '演示视频.mp4'
mov_src = OUT / 'IMG_2048.MOV'
heic_src = OUT / '风景.heic'
if mp4_src.exists() and mp4_src.stat().st_size < 60 * 1024 * 1024:
    photo_b = (OUT / 'photo.jpg').read_bytes()
    mp4_b = mp4_src.read_bytes()
    L = len(mp4_b)
    (OUT / '动态照片.jpg').write_bytes(photo_b + mp4_b)

    def _inject_xmp(jpg, xml):
        payload = b'http://ns.adobe.com/xap/1.0/\x00' + xml.encode('utf-8')
        seg = b'\xff\xe1' + struct.pack('>H', len(payload) + 2) + payload
        return jpg[:2] + seg + jpg[2:]

    def _xmp(wrap_body, extra_ns=''):
        return ('<?xpacket begin="\ufeff"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
                '<rdf:Description rdf:about="" xmlns:GCamera="http://ns.google.com/photos/1.0/camera/" '
                'xmlns:Container="http://ns.google.com/photos/1.0/container/" '
                'xmlns:Item="http://ns.google.com/photos/1.0/container/item/" ' + extra_ns + '>'
                + wrap_body + '</rdf:Description></rdf:RDF></x:xmpmeta><?xpacket end="w"?>')

    # 小米 / Redmi 旧款 MicroVideo
    xm = _xmp(f'<GCamera:MicroVideo>1</GCamera:MicroVideo><GCamera:MicroVideoOffset>{L}</GCamera:MicroVideoOffset>')
    (OUT / 'MVIMG_20260101_120000.jpg').write_bytes(_inject_xmp(photo_b, xm) + mp4_b)

    # Google Pixel 标准 Motion Photo 1.0（Container:Directory + Item:Length）
    xml = ('<?xpacket begin="\ufeff"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
           '<rdf:Description rdf:about="" xmlns:GCamera="http://ns.google.com/photos/1.0/camera/" xmlns:Container="http://ns.google.com/photos/1.0/container/" xmlns:Item="http://ns.google.com/photos/1.0/container/item/">'
           f'<GCamera:MotionPhoto>1</GCamera:MotionPhoto><GCamera:MotionPhotoVersion>1</GCamera:MotionPhotoVersion>'
           f'<Container:Directory><rdf:Seq>'
           f'<rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="image/jpeg" Item:Semantic="Primary" Item:Length="{len(photo_b)}"/></rdf:li>'
           f'<rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="video/mp4" Item:Semantic="MotionPhoto" Item:Length="{L}"/></rdf:li>'
           f'</rdf:Seq></Container:Directory></rdf:Description></rdf:RDF></x:xmpmeta>')
    (OUT / 'PXL_20260101_120000.MP.jpg').write_bytes(_inject_xmp(photo_b, xml) + mp4_b)

    # OPPO / 一加 / realme：OpCamera + cameralbum! 尾标
    xm = _xmp(f'<GCamera:MotionPhoto>1</GCamera:MotionPhoto><OpCamera:VideoLength>{L}</OpCamera:VideoLength><OpCamera:MotionPhotoOwner>oplus</OpCamera:MotionPhotoOwner>',
              'xmlns:OpCamera="http://ns.oplus.com/photos/1.0/camera/" ')
    (OUT / 'OPPO_20260101_120000.jpg').write_bytes(_inject_xmp(photo_b, xm) + mp4_b + b'cameralbum!')

    # Samsung：JPEG + MP4 + SEFH/SEFT 目录尾标
    trailer = bytearray(60)
    trailer[0:4] = b'SEFH'
    struct.pack_into('<I', trailer, 4, 101)
    struct.pack_into('<I', trailer, 8, 1)
    struct.pack_into('<I', trailer, 20, 32)
    struct.pack_into('<I', trailer, len(trailer) - 8, len(trailer) - 8)
    trailer[-4:] = b'SEFT'
    xm = ('<?xpacket begin="\ufeff"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
          '<rdf:Description rdf:about="" xmlns:GCamera="http://ns.google.com/photos/1.0/camera/" xmlns:Container="http://ns.google.com/photos/1.0/container/" xmlns:Item="http://ns.google.com/photos/1.0/container/item/">'
          f'<GCamera:MotionPhoto>1</GCamera:MotionPhoto><GCamera:MotionPhotoVersion>1</GCamera:MotionPhotoVersion>'
          f'<Container:Directory><rdf:Seq><rdf:li rdf:parseType="Resource"><Container:Item Item:Mime="video/mp4" Item:Semantic="MotionPhoto" Item:Length="{L}"/></rdf:li></rdf:Seq></Container:Directory>'
          '</rdf:Description></rdf:RDF></x:xmpmeta>')
    (OUT / 'Samsung_20260101_120000.jpg').write_bytes(_inject_xmp(photo_b, xm) + mp4_b + bytes(trailer))

    # 华为 / 荣耀：60 字节 LIVE_ 尾标
    tail = bytearray(60)
    tail[0:20] = b'v6_f_vendor_tail_000'
    live_tag = f'LIVE_{L}'.encode()
    tail[40:60] = live_tag + b' ' * (20 - len(live_tag))
    xm = _xmp('<GCamera:MotionPhoto>1</GCamera:MotionPhoto>')
    (OUT / 'HONOR_20260101_120000.jpg').write_bytes(_inject_xmp(photo_b, xm) + mp4_b + bytes(tail))

    # 努比亚：64 位 JPEG 长度 + UTF-16BE nubiaVpfile 尾标
    (OUT / 'nubia_20260101_120000.jpg').write_bytes(photo_b + mp4_b + struct.pack('<Q', len(photo_b)) + 'nubiaVpfile'.encode('utf-16-be'))

    # 魅族：MZCamera XMP 单文件
    xm = _xmp(f'<MZCamera:MotionPhoto>1</MZCamera:MotionPhoto><MZCamera:VideoLength>{L}</MZCamera:VideoLength>',
              'xmlns:MZCamera="http://ns.meizu.com/photos/1.0/camera/" ')
    (OUT / 'Meizu_20260101_120000.jpg').write_bytes(_inject_xmp(photo_b, xm) + mp4_b)

    # vivo / iQOO：同名 IMG_LP_*.jpg + *.mp4 双文件
    xm = _xmp('<GCamera:MotionPhoto>1</GCamera:MotionPhoto><VCamera:VideoLength>1</VCamera:VideoLength>',
              'xmlns:VCamera="http://ns.vivo.com/photos/1.0/camera/" ')
    (OUT / 'IMG_LP_20260101_120000.jpg').write_bytes(_inject_xmp(photo_b, xm))
    (OUT / 'IMG_LP_20260101_120000.mp4').write_bytes(mp4_b)

    # Apple 编辑版命名（IMG_E1234.JPG 配 IMG_1234.MOV）
    (OUT / 'IMG_E2048.JPG').write_bytes(photo_b)

    # Apple HEIC + MOV 配对
    if heic_src.exists() and mov_src.exists():
        (OUT / 'IMG_3000.HEIC').write_bytes(heic_src.read_bytes())
        (OUT / 'IMG_3000.MOV').write_bytes(mov_src.read_bytes())
        # Apple .livp 压缩包（metadata.plist + 静态图 + MOV）
        with zipfile.ZipFile(OUT / 'IMG_4000.livp', 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('metadata.plist', '<plist><dict><key>format</key><string>livp</string></dict></plist>')
            z.writestr('IMG_4000.jpg', photo_b)
            z.writestr('IMG_4000.mov', mov_src.read_bytes())
        # 典型的 Apple LIVP：HEIC 主图 + MOV
        with zipfile.ZipFile(OUT / 'IMG_4001.livp', 'w', zipfile.ZIP_DEFLATED) as z:
            z.writestr('metadata.plist', '<plist><dict><key>format</key><string>livp</string></dict></plist>')
            z.writestr('IMG_4001.HEIC', heic_src.read_bytes())
            z.writestr('IMG_4001.mov', mov_src.read_bytes())

    # HEIC 主图尾部内嵌 MP4（Android 12+ 标准 Motion Photo；文件名使用 Pixel 的 *_MP.heic）
    if heic_src.exists():
        (OUT / 'PXL_20260101_MP.heic').write_bytes(heic_src.read_bytes() + mp4_b)


# HTML 互动预览与源码编辑样本
(OUT / '晨光小站.html').write_text("""<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>晨光小站 · 星阅 HTML 示例</title>
<style>
  :root{--ink:#1f2937;--muted:#64748b;--brand:#3b6ef5;--bg:#f6f8fc}
  *{box-sizing:border-box} body{margin:0;font-family:"Segoe UI","Microsoft YaHei",sans-serif;color:var(--ink);background:radial-gradient(900px 420px at 15% 0%,#e0eaff 0%,transparent 60%),var(--bg);min-height:100vh;display:grid;place-items:center;padding:32px}
  .card{width:min(620px,100%);background:#fff;border:1px solid #e5eaf3;border-radius:18px;padding:34px 36px;box-shadow:0 18px 50px rgba(30,58,138,.10)}
  .tag{display:inline-block;font-size:12px;letter-spacing:.12em;color:var(--brand);background:#eef4ff;border-radius:999px;padding:5px 12px;font-weight:700}
  h1{margin:16px 0 8px;font-size:28px;letter-spacing:.01em} p{margin:0 0 18px;color:var(--muted);line-height:1.8}
  button{appearance:none;border:0;border-radius:10px;background:var(--brand);color:#fff;font-size:14px;font-weight:600;padding:10px 18px;cursor:pointer;transition:.18s}
  button:hover{filter:brightness(1.06);transform:translateY(-1px)} button:active{transform:none}
  #msg{margin-top:18px;font-size:14px;color:#0f766e;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;padding:10px 14px}
</style></head>
<body>
  <main class="card">
    <span class="tag">ASTROREAD · HTML 互动预览</span>
    <h1>晨光小站</h1>
    <p>这是一份可以直接在星阅里预览和编辑源码的网页样例。保存后，改动会写回原文件。</p>
    <button id="hello" type="button">点我试试互动</button>
    <div id="msg" hidden>脚本运行正常：按钮点击成功。</div>
  </main>
  <script>
    document.getElementById('hello').addEventListener('click', function () {
      document.getElementById('msg').hidden = false;
    });
  </script>
</body></html>
""", encoding='utf-8')
log('HTML 样本已生成')

log('完成基础样本 →', OUT)
# OpenDocument 演示文稿（ODP）可编辑测试样本
try:
    odp_content = '''<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.2">
<office:body><office:presentation>
<draw:page draw:name="page1"><draw:frame svg:width="20cm" svg:height="10cm"><draw:text-box><text:p>星阅 ODP 示例标题</text:p><text:p>第一页正文：可编辑的演示文字</text:p></draw:text-box></draw:frame></draw:page>
<draw:page draw:name="page2"><draw:frame svg:width="20cm" svg:height="10cm"><draw:text-box><text:p>第二页：目录与摘要</text:p><text:p>支持逐页编辑并写回 content.xml</text:p></draw:text-box></draw:frame></draw:page>
</office:presentation></office:body></office:document-content>'''
    with zipfile.ZipFile(OUT / '演示文稿样例.odp', 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('mimetype', 'application/vnd.oasis.opendocument.presentation', compress_type=zipfile.ZIP_STORED)
        z.writestr('content.xml', odp_content)
        z.writestr('META-INF/manifest.xml', '<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.presentation"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>')
    log('ODP 样本已生成')
except Exception as e:
    log('ODP 样本生成跳过:', e)
