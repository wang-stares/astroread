#!/usr/bin/env python3
"""生成星阅 v1.0 扩展格式真实样本：漫画 / MOBI/AZW3 / 设计稿 / QOI / HDR / 3D 模型。"""
import base64
import io
import json
import math
import os
import random
import struct
import subprocess
import tempfile
import zipfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont
import reportlab
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.lib.colors import Color, HexColor

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "test-files"
FONT = str(OUT / "NotoSansSC.otf")
if not os.path.exists(FONT):
    FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"

def font(sz, bold=False):
    try:
        return ImageFont.truetype(FONT, sz)
    except Exception:
        return ImageFont.load_default()

def zh(sz, bold=False):
    return font(sz, bold)

def vgrad(w, h, top, bottom):
    img = Image.new("RGB", (w, h), top)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        c = tuple(int(top[k] * (1 - t) + bottom[k] * t) for k in range(3))
        d.line([(0, y), (w, y)], fill=c)
    return img

def rounded(d, box, r, fill=None, outline=None, width=1):
    d.rounded_rectangle(box, radius=r, fill=fill, outline=outline, width=width)

# --------------------------------------------------------------------------
# 1. 漫画页（CBZ / CB7）
# --------------------------------------------------------------------------
def make_comic_pages(tmp):
    W, H = 720, 1040
    # 第 1 页：封面
    im = vgrad(W, H, (16, 20, 48), (62, 28, 92))
    d = ImageDraw.Draw(im)
    rnd = random.Random(7)
    for _ in range(130):
        x, y = rnd.randint(0, W), rnd.randint(0, H - 200)
        r = rnd.choice([1, 1, 1, 2])
        c = rnd.choice([(255, 255, 255), (190, 210, 255), (255, 230, 180)])
        d.ellipse([x, y, x + r, y + r], fill=c)
    # 大月亮
    d.ellipse([430, 110, 650, 330], fill=(255, 240, 205))
    d.ellipse([470, 105, 680, 315], fill=(26, 24, 65))
    d.ellipse([140, 240, 230, 330], fill=(120, 170, 255))
    d.ellipse([110, 250, 260, 330], fill=(22, 26, 62))
    # 海面
    for y in range(700, H):
        t = (y - 700) / (H - 700)
        c = (int(30 - 15 * t), int(58 + 30 * t), int(128 + 50 * t))
        d.line([(0, y), (W, y)], fill=c)
    for i in range(15):
        yy = 740 + i * 20
        xx = (i * 97) % W
        d.arc([xx - 70, yy - 8, xx + 70, yy + 8], 200, 340, fill=(140, 190, 255), width=2)
    # 标题
    rounded(d, (58, 70, 360, 142), 20, fill=(255, 255, 255))
    d.text((82, 80), "星海漫游", font=zh(44), fill=(24, 30, 68))
    d.text((60, 172), "第一话 · 出发", font=zh(28), fill=(224, 232, 255))
    d.text((58, 892), "ASTRO COMICS", font=zh(22), fill=(255, 255, 255))
    d.text((58, 930), "在星图尽头，海开始发光。", font=zh(25), fill=(214, 228, 255))
    rounded(d, (58, 982, 360, 1002), 8, fill=(255, 190, 90))
    im.save(tmp / "page_01.png")
    # 第 2 页：四格
    im = Image.new("RGB", (W, H), (245, 241, 232))
    d = ImageDraw.Draw(im)
    panels = [(42, 48, 678, 300), (42, 326, 348, 620), (372, 326, 678, 620), (42, 646, 678, 992)]
    for idx, box in enumerate(panels):
        rounded(d, box, 10, fill=(255, 255, 255), outline=(28, 30, 40), width=4)
    # 第一格：星空
    rounded(d, (48, 54, 672, 294), 7, fill=(20, 26, 62))
    for i in range(40):
        x = 70 + (i * 131) % 580
        y = 70 + (i * 71) % 200
        d.ellipse([x, y, x + 3, y + 3], fill=(255, 255, 255))
    d.ellipse([250, 100, 470, 250], fill=(255, 214, 130))
    d.text((78, 76), "很久以前，夜空是一张没有标注的海图。", font=zh(23), fill=(234, 240, 255))
    # 第二格：山
    rounded(d, (48, 332, 342, 614), 7, fill=(191, 224, 246))
    d.polygon([(48, 560), (150, 420), (230, 520), (300, 440), (342, 560), (342, 614), (48, 614)], fill=(58, 108, 150))
    d.polygon([(48, 590), (130, 500), (220, 590), (290, 530), (342, 590), (342, 614), (48, 614)], fill=(33, 69, 104))
    d.ellipse([218, 356, 278, 416], fill=(255, 236, 180))
    d.text((66, 350), "山脊把风折成了两半。", font=zh(19), fill=(24, 48, 74))
    # 第三格：小船
    rounded(d, (378, 332, 672, 614), 7, fill=(49, 91, 138))
    d.polygon([(440, 548), (610, 548), (585, 588), (465, 588)], fill=(255, 204, 128))
    d.line([(525, 548), (525, 420)], fill=(255, 255, 255), width=4)
    d.polygon([(529, 428), (588, 520), (529, 520)], fill=(245, 248, 255))
    d.text((396, 350), "他把名字写在了船头。", font=zh(19), fill=(232, 242, 255))
    # 第四格：下方文字
    d.text((74, 690), "“如果星星也会迷路，”", font=zh(34), fill=(30, 34, 44))
    d.text((442, 742), "“那就让海替它们记得回家的方向。”", font=zh(29), fill=(30, 34, 44))
    d.text((560, 920), "— 02 —", font=zh(20), fill=(130, 124, 112))
    im.save(tmp / "page_02.png")
    # 第 10 页：结尾
    im = vgrad(W, H, (248, 232, 208), (206, 222, 243))
    d = ImageDraw.Draw(im)
    d.ellipse([140, 760, 580, 980], fill=(255, 246, 220))
    d.polygon([(0, 760), (160, 620), (300, 760)], fill=(112, 142, 176))
    d.polygon([(240, 780), (450, 580), (720, 780)], fill=(78, 112, 150))
    d.text((80, 120), "下一站，未知海域。", font=zh(46), fill=(48, 44, 58))
    d.text((82, 196), "感谢阅读《星海漫游》第一话", font=zh(25), fill=(100, 96, 104))
    rounded(d, (80, 270, 640, 282), 6, fill=(74, 106, 152))
    d.text((82, 310), "PAGE 10 · END OF CHAPTER ONE", font=zh(20), fill=(104, 100, 110))
    d.text((310, 930), "— 10 —", font=zh(22), fill=(90, 86, 88))
    im.save(tmp / "page_10.png")
    return tmp

def zip_dir(folder, out_zip, files):
    with zipfile.ZipFile(out_zip, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("ComicInfo.xml", '<?xml version="1.0" encoding="utf-8"?><ComicInfo><Title>星海漫游</Title><Series>星海漫游</Series><Number>1</Number><Writer>Astro Studio</Writer><PageCount>3</PageCount><Summary>星海漫游第一话测试样本</Summary></ComicInfo>')
        for f in files:
            z.write(folder / f, f)

# --------------------------------------------------------------------------
# 2. MOBI / AZW3
# --------------------------------------------------------------------------
def palmdoc_compress(data):
    out = bytearray()
    i = 0
    n = len(data)
    lit = bytearray()
    def flush():
        nonlocal lit
        p = 0
        while p < len(lit):
            chunk = lit[p:p + 8]
            out.append(len(chunk))
            out.extend(chunk)
            p += len(chunk)
        lit = bytearray()
    def find(i):
        maxl = min(10, n - i)
        if maxl < 3:
            return None
        best = None
        for dist in range(1, min(i, 2047) + 1):
            j = i - dist
            if data[j] == data[i] and data[j + 1] == data[i + 1] and data[j + 2] == data[i + 2]:
                l = 3
                while l < maxl and data[j + l] == data[i + l]:
                    l += 1
                if best is None or l > best[0]:
                    best = (l, dist)
                    if l == maxl:
                        break
        return best if best and best[0] >= 3 else None
    while i < n:
        m = find(i)
        if m:
            flush()
            l, dist = m
            pair = (dist << 3) | (l - 3)
            out.append(0x80 | ((pair >> 8) & 0x3F))
            out.append(pair & 0xFF)
            i += l
        else:
            lit.append(data[i])
            i += 1
    flush()
    return bytes(out)

def encode_vwi_backward(n):
    # 反向变宽整数：高位字节带 0x80 结束标记，文件顺序为 高->低
    parts = []
    parts.append(n & 0x7F)
    n >>= 7
    while n > 0:
        parts.append(n & 0x7F)
        n >>= 7
    # parts currently LSB first; reverse to MSB first, mark MSB with 0x80
    parts = parts[::-1]
    parts[0] |= 0x80
    return bytes(parts)

def build_mobi(path, title, author, desc, html, cover_jpg, inline_png, kf8_only=False):
    raw = html.encode("utf-8")
    chunks = []
    cur = b""
    for ch in html:
        b = ch.encode("utf-8")
        if len(cur) + len(b) > 1500:
            chunks.append(cur); cur = b""
        else:
            cur += b
    if cur:
        chunks.append(cur)
    text_records = []
    for ci, ch in enumerate(chunks):
        comp = palmdoc_compress(ch)
        # 附加 bit1 尾部条目：5 字节数据 + 反向变宽整数长度 6（单字节 0x86）
        trailing = b"\xAA\xBB\xCC\xDD\xEE" + encode_vwi_backward(6)
        text_records.append(comp + trailing)
    first_image = 1 + len(text_records)
    num_records = 1 + len(text_records) + 2
    # EXTH
    def exth_rec(t, data):
        if isinstance(data, str):
            data = data.encode("utf-8")
        return struct.pack(">II", t, 8 + len(data)) + data
    er = b""
    er += exth_rec(100, author)
    er += exth_rec(101, "星阅测试出版社")
    er += exth_rec(103, desc)
    er += exth_rec(106, "2027-01-01")
    er += exth_rec(201, struct.pack(">I", 1))  # 封面 = firstImage + 1
    er += exth_rec(503, title)
    exth = b"EXTH" + struct.pack(">II", 12 + len(er), 6) + er
    exth += b"\x00" * ((4 - len(exth) % 4) % 4)
    header_len = 232
    body = bytearray(16 + header_len)
    struct.pack_into(">HHIHHH", body, 0, 2, 0, len(raw), len(text_records), 4096, 0)
    body[12:16] = struct.pack(">HH", 0, 0)
    body[16:20] = b"MOBI"
    struct.pack_into(">I", body, 20, header_len)
    struct.pack_into(">I", body, 24, 2 if not kf8_only else 2)
    struct.pack_into(">I", body, 28, 65001)
    struct.pack_into(">I", body, 32, 20270101)
    struct.pack_into(">I", body, 36, 8 if kf8_only else 6)
    body[40:80] = b"\xff" * 40
    struct.pack_into(">I", body, 80, 0xFFFFFFFF)
    struct.pack_into(">I", body, 92, 9)
    struct.pack_into(">I", body, 104, 8 if kf8_only else 6)
    struct.pack_into(">I", body, 108, first_image)
    struct.pack_into(">I", body, 112, 0)
    struct.pack_into(">I", body, 116, 0)
    struct.pack_into(">I", body, 128, 0x40)
    struct.pack_into(">I", body, 168, 0xFFFFFFFF)
    # Extra Data Flags at record0 offset 242
    struct.pack_into(">H", body, 242, 0x02 if not kf8_only else 0x00)
    full_name = title.encode("utf-8")
    rec0 = bytearray(body)
    rec0.extend(exth)
    name_off = len(rec0)
    rec0.extend(full_name)
    struct.pack_into(">I", rec0, 84, name_off)
    struct.pack_into(">I", rec0, 88, len(full_name))
    records = [bytes(rec0)] + text_records + [inline_png, cover_jpg]
    assert len(records) == num_records
    # PDB header
    pdb = bytearray(78 + num_records * 8)
    nm = title.encode("utf-8")[:31]
    pdb[0:len(nm)] = nm
    pdb[60:64] = b"BOOK"
    pdb[64:68] = b"MOBI"
    struct.pack_into(">H", pdb, 76, num_records)
    data_off = len(pdb)
    off = data_off
    for i, rec in enumerate(records):
        struct.pack_into(">I", pdb, 78 + i * 8, off)
        pdb[78 + i * 8 + 4] = 0
        pdb[78 + i * 8 + 5:78 + i * 8 + 8] = struct.pack(">I", i + 1)[1:]
        off += len(rec)
    with open(path, "wb") as f:
        f.write(pdb)
        for rec in records:
            f.write(rec)

# --------------------------------------------------------------------------
# 3. 设计稿：AI / EPS / Sketch / FIG / XD
# --------------------------------------------------------------------------
def make_ai(path, tmp):
    W, H = 960, 640
    c = rl_canvas.Canvas(str(path), pagesize=(W, H))
    c.setTitle("星海海报 · Astro Poster")
    c.setAuthor("Astro Studio")
    c.setCreator("Adobe Illustrator 28.0 (compatible sample)")
    # 背景渐变
    c.saveState()
    p = c.beginPath(); p.rect(0, 0, W, H); c.clipPath(p, stroke=0)
    c.linearGradient(0, 0, W, H, [HexColor("#0c1226"), HexColor("#243a7a"), HexColor("#9a4b7a")], [0, 0.55, 1])
    # 星星
    import random as _r
    rr = random.Random(21)
    for _ in range(90):
        x, y = rr.uniform(20, W - 20), rr.uniform(20, H - 20)
        rw = rr.uniform(0.6, 2.2)
        c.setFillColor(Color(1, 1, 1, alpha=rr.uniform(0.35, 0.95)))
        c.circle(x, y, rw, stroke=0, fill=1)
    # 行星
    c.setFillColor(HexColor("#ffd58a"))
    c.circle(690, 410, 118, stroke=0, fill=1)
    c.setFillColor(HexColor("#f4a261"))
    c.circle(652, 438, 92, stroke=0, fill=1)
    c.setFillColor(HexColor("#e76f51"))
    c.circle(748, 380, 56, stroke=0, fill=1)
    # 行星环
    c.setStrokeColor(Color(1, 0.93, 0.78, alpha=0.72))
    c.setLineWidth(7)
    c.ellipse(548, 330, 832, 470, stroke=1, fill=0)
    c.setFillColor(HexColor("#0f1736")); c.rect(0, 0, W, 250, stroke=0, fill=1)
    # 山峦
    def poly(pts, col):
        c.setFillColor(HexColor(col))
        pth = c.beginPath(); pth.moveTo(*pts[0])
        for pt in pts[1:]:
            pth.lineTo(*pt)
        pth.close(); c.drawPath(pth, stroke=0, fill=1)
    poly([(0, 0), (330, 0), (240, 150), (120, 90), (0, 190)], "#18264a")
    poly([(250, 0), (700, 0), (590, 210), (470, 120), (380, 180), (300, 110)], "#243766")
    poly([(560, 0), (960, 0), (960, 130), (820, 215), (700, 120)], "#31497e")
    poly([(0, 0), (960, 0), (960, 58), (760, 96), (500, 52), (220, 108), (0, 70)], "#0b1022")
    # 水面反光
    for i in range(18):
        y = 70 + i * 9
        w = 200 - i * 8
        c.setFillColor(Color(1, 0.82, 0.55, alpha=0.12 + i * 0.02))
        c.roundRect(690 - w / 2, y, w, 3.5, 2, stroke=0, fill=1)
    c.restoreState()
    # 排版
    c.setFillColor(HexColor("#ffffff"))
    c.setFont("Helvetica-Bold", 64)
    c.drawString(62, 452, "ASTRO")
    c.setFillColor(HexColor("#9fc0ff"))
    c.setFont("Helvetica-Bold", 30)
    c.drawString(66, 408, "VOYAGE BEYOND THE STARS")
    c.setFillColor(HexColor("#dbe6ff"))
    c.setFont("Helvetica", 15)
    c.drawString(66, 368, "VECTOR ILLUSTRATION  /  PDF-COMPATIBLE AI SAMPLE")
    c.setStrokeColor(HexColor("#ffbe6b")); c.setLineWidth(4)
    c.line(66, 346, 188, 346)
    c.setFillColor(HexColor("#ffcf8a")); c.setFont("Helvetica-Bold", 18)
    c.drawString(66, 312, "01 — 星海航图")
    c.setFont("Helvetica", 12)
    c.drawString(66, 286, "A quiet sea beneath a loud sky.")
    c.showPage(); c.save()

def make_eps(path):
    W, H = 520, 340
    im = vgrad(W, H, (250, 241, 226), (194, 221, 244))
    d = ImageDraw.Draw(im)
    d.ellipse([340, 48, 440, 148], fill=(255, 202, 116))
    d.polygon([(0, 340), (0, 240), (120, 150), (230, 260), (330, 180), (520, 300), (520, 340)], fill=(58, 102, 146))
    d.polygon([(0, 340), (0, 282), (150, 214), (280, 300), (420, 238), (520, 302), (520, 340)], fill=(35, 68, 104))
    for i in range(5):
        d.arc([50 + i * 42, 286 + i * 5, 320 - i * 12, 332 + i * 3], 200, 340, fill=(240, 248, 255), width=2)
    d.text((30, 26), "山峦 · EPS PREVIEW", font=zh(26), fill=(36, 52, 78))
    d.text((30, 66), "Dos EPS with embedded TIFF preview", font=zh(15), fill=(80, 102, 128))
    buf = io.BytesIO()
    im.save(buf, format="TIFF", compression="raw")
    tiff = buf.getvalue()
    ps = (
        "%!PS-Adobe-3.0 EPSF-3.0\n"
        "%%Title: 山峦插画\n"
        "%%Creator: Astro Studio EPS Sample\n"
        "%%CreationDate: 2027-01-01\n"
        "%%BoundingBox: 0 0 520 340\n"
        "%%HiResBoundingBox: 0 0 520 340\n"
        "%%Pages: 1\n"
        "%%DocumentProcessColors: Cyan Magenta Yellow Black\n"
        "%%EndComments\n"
        "%%Page: 1 1\n"
        "gsave\n0.12 0.22 0.40 setrgbcolor 0 0 520 340 rectfill\ngrestore\n"
        "showpage\n%%EOF\n"
    ).encode("utf-8")
    ps_off = 30
    tiff_off = ps_off + len(ps)
    hdr = bytearray(30)
    hdr[0:4] = bytes([0xC5, 0xD0, 0xD3, 0xC6])
    struct.pack_into("<IIIIII", hdr, 4, ps_off, len(ps), 0, 0, tiff_off, len(tiff))
    struct.pack_into("<H", hdr, 28, 0)
    with open(path, "wb") as f:
        f.write(hdr); f.write(ps); f.write(tiff)

def make_sketch_preview():
    W, H = 840, 560
    im = vgrad(W, H, (15, 18, 32), (27, 33, 62))
    d = ImageDraw.Draw(im)
    # 顶栏
    rounded(d, (24, 22, W - 24, 74), 14, fill=(28, 34, 60))
    d.text((48, 34), "AstroRead · 设计系统", font=zh(20), fill=(238, 242, 255))
    for i, label in enumerate(["概览", "阅读", "书签", "设置"]):
        d.text((420 + i * 88, 38), label, font=zh(14), fill=(170, 186, 224) if i else (255, 255, 255))
    # 左卡
    rounded(d, (24, 96, 460, 310), 20, fill=(38, 48, 86))
    d.text((52, 122), "今天，也要读点好东西", font=zh(28), fill=(255, 255, 255))
    d.text((52, 172), "继续上次的阅读 ·《山海之间》", font=zh(15), fill=(172, 190, 232))
    rounded(d, (52, 218, 178, 264), 12, fill=(74, 120, 255))
    d.text((86, 230), "继续阅读", font=zh(16), fill=(255, 255, 255))
    d.ellipse([320, 124, 430, 234], fill=(255, 190, 110))
    d.ellipse([346, 150, 456, 260], fill=(38, 48, 86))
    # 右卡
    rounded(d, (484, 96, W - 24, 310), 20, fill=(250, 249, 246))
    d.text((510, 120), "阅读统计", font=zh(18), fill=(28, 32, 46))
    for i, (lab, val, col) in enumerate([("今日", "36 分钟", (46, 107, 255)), ("本周", "4.2 小时", (12, 122, 72)), ("连续", "12 天", (180, 83, 9))]):
        y = 164 + i * 44
        d.ellipse([512, y + 5, 526, y + 19], fill=col)
        d.text((538, y), lab, font=zh(14), fill=(84, 88, 102))
        d.text((636, y), val, font=zh(16), fill=(24, 28, 40))
    # 下排三卡
    cards = [("书架", "128 本", (124, 92, 255)), ("文档", "64 个", (15, 145, 130)), ("批注", "312 条", (219, 102, 140))]
    for i, (t, v, col) in enumerate(cards):
        x = 24 + i * 268
        rounded(d, (x, 332, x + 248, 528), 20, fill=(255, 255, 255))
        rounded(d, (x + 22, 356, x + 72, 406), 14, fill=col)
        d.text((x + 22, 426), t, font=zh(15), fill=(90, 94, 108))
        d.text((x + 22, 456), v, font=zh(26), fill=(24, 28, 40))
        d.line([(x + 22, 500), (x + 226, 500)], fill=(232, 232, 228), width=2)
    return im

def make_fig_preview():
    W, H = 640, 480
    im = vgrad(W, H, (244, 240, 250), (228, 238, 252))
    d = ImageDraw.Draw(im)
    rounded(d, (40, 36, W - 40, H - 36), 24, fill=(255, 255, 255), outline=(226, 226, 232), width=2)
    rounded(d, (66, 62, 160, 156), 22, fill=(124, 58, 237))
    d.text((92, 86), "Fig", font=zh(26), fill=(255, 255, 255))
    d.text((184, 72), "星阅 · 产品界面", font=zh(28), fill=(28, 24, 42))
    d.text((184, 116), "Figma 本地文件预览测试", font=zh(16), fill=(120, 112, 138))
    d.line([(66, 178), (W - 66, 178)], fill=(234, 228, 242), width=2)
    for i, col in enumerate([(124, 58, 237), (59, 130, 246), (236, 72, 153), (16, 185, 129)]):
        rounded(d, (66 + i * 124, 206, 166 + i * 124, 316), 16, fill=col)
        d.text((82 + i * 124, 246), ["Aa", "▤", "✦", "◉"][i], font=zh(28), fill=(255, 255, 255))
    d.text((66, 352), "组件 / 颜色 / 字体", font=zh(18), fill=(72, 62, 92))
    rounded(d, (66, 392, 300, 420), 10, fill=(234, 224, 252))
    return im

def make_xd_preview():
    W, H = 860, 560
    im = vgrad(W, H, (245, 246, 250), (226, 232, 246))
    d = ImageDraw.Draw(im)
    d.text((44, 36), "Adobe XD · 移动端阅读原型", font=zh(24), fill=(32, 36, 52))
    # 两部手机
    for k, (x, title) in enumerate([(160, "阅读首页"), (500, "阅读详情")]):
        rounded(d, (x - 14, 98, x + 264, 520), 34, fill=(26, 29, 40))
        rounded(d, (x, 112, x + 250, 506), 22, fill=(255, 255, 255))
        rounded(d, (x + 86, 122, x + 164, 132), 5, fill=(30, 32, 42))
        if k == 0:
            rounded(d, (x + 18, 150, x + 232, 280), 16, fill=(45, 78, 170))
            d.text((x + 34, 166), "今日推荐", font=zh(20), fill=(255, 255, 255))
            d.text((x + 34, 206), "山海之间", font=zh(26), fill=(255, 255, 255))
            for j in range(3):
                rounded(d, (x + 18, 296 + j * 60, x + 232, 344 + j * 60), 12, fill=(244, 245, 249))
                rounded(d, (x + 30, 308 + j * 60, x + 66, 332 + j * 60), 8, fill=[(124, 92, 255), (15, 145, 130), (219, 102, 140)][j])
        else:
            d.text((x + 22, 154), "山海之间", font=zh(24), fill=(24, 28, 42))
            d.text((x + 22, 194), "第一章 · 潮声", font=zh(15), fill=(120, 124, 140))
            for j in range(6):
                d.line([(x + 22, 236 + j * 26), (x + 228 - (j % 3) * 34, 236 + j * 26)], fill=(176, 182, 196), width=4)
            rounded(d, (x + 22, 440, x + 228, 480), 12, fill=(46, 107, 255))
            d.text((x + 86, 450), "继续阅读", font=zh(15), fill=(255, 255, 255))
    return im

# --------------------------------------------------------------------------
# 4. 3D 模型
# --------------------------------------------------------------------------
def write_obj_landmark(path):
    verts = []
    faces = []
    def add_v(x, y, z, c):
        verts.append((x, y, z, c[0], c[1], c[2]))
        return len(verts) - 1
    def add_box(cx, cy, z0, z1, size, c0, c1):
        s = size / 2
        pts = [(-s, -s), (s, -s), (s, s), (-s, s)]
        b = [add_v(cx + dx, cy + dy, z0, c0) for dx, dy in pts]
        t = [add_v(cx + dx, cy + dy, z1, c1) for dx, dy in pts]
        faces.extend([(b[0], b[3], b[2], b[1]), (t[0], t[1], t[2], t[3]),
                      (b[0], b[1], t[1], t[0]), (b[1], b[2], t[2], t[1]),
                      (b[2], b[3], t[3], t[2]), (b[3], b[0], t[0], t[3])])
    # 五层退台塔身
    tiers = [(2.2, 0.0, 0.42), (1.86, 0.42, 0.84), (1.52, 0.84, 1.26), (1.18, 1.26, 1.68), (0.84, 1.68, 2.10)]
    for i, (size, z0, z1) in enumerate(tiers):
        t = i / (len(tiers) - 1)
        c0 = (0.22 + 0.08 * t, 0.55 + 0.10 * t, 0.95 - 0.05 * t)
        c1 = (0.30 + 0.12 * t, 0.72 + 0.08 * t, 0.98)
        add_box(0, 0, z0, z1, size, c0, c1)
    # 四棱锥塔尖
    apex = add_v(0, 0, 3.25, (0.98, 0.74, 0.34))
    s = 0.58 / 2
    base = [add_v(dx, dy, 2.10, (0.28, 0.66, 0.96)) for dx, dy in [(-s, -s), (s, -s), (s, s), (-s, s)]]
    faces.extend([(base[0], base[1], apex), (base[1], base[2], apex), (base[2], base[3], apex), (base[3], base[0], apex)])
    with open(path, "w", encoding="utf-8") as f:
        f.write("# AstroRead 地标模型 · 星塔\n")
        f.write("o AstroTower\n")
        for x, y, z, r, g, b in verts:
            f.write(f"v {x:.4f} {y:.4f} {z:.4f} {r:.3f} {g:.3f} {b:.3f}\n")
        for fc in faces:
            f.write("f " + " ".join(str(i + 1) for i in fc) + "\n")

def make_gear_mesh(teeth=22, r_out=1.0, r_root=0.8, thick=0.34):
    pts = []
    for i in range(teeth):
        a0 = 2 * math.pi * i / teeth
        step = 2 * math.pi / teeth
        for frac, rad in [(0.0, r_root), (0.18, r_out), (0.42, r_out), (0.60, r_root)]:
            a = a0 + frac * step
            pts.append((math.cos(a) * rad, math.sin(a) * rad))
    n = len(pts)
    verts = []
    for x, y in pts:
        verts.append((x, y, thick / 2))
    for x, y in pts:
        verts.append((x, y, -thick / 2))
    tris = []
    ct = len(verts); verts.append((0, 0, thick / 2))
    cb = len(verts); verts.append((0, 0, -thick / 2))
    for i in range(n):
        j = (i + 1) % n
        tris.append((ct, i, j))
        tris.append((cb, n + j, n + i))
        tris.append((i, n + i, n + j))
        tris.append((i, n + j, j))
    return verts, tris

def write_stl_binary(path):
    verts, tris = make_gear_mesh()
    with open(path, "wb") as f:
        hdr = b"AstroRead gear sample binary STL".ljust(80, b"\x00")
        f.write(hdr)
        f.write(struct.pack("<I", len(tris)))
        for a, b, c in tris:
            va, vb, vc = verts[a], verts[b], verts[c]
            ux, uy, uz = vb[0] - va[0], vb[1] - va[1], vb[2] - va[2]
            vx, vy, vz = vc[0] - va[0], vc[1] - va[1], vc[2] - va[2]
            nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
            ln = math.sqrt(nx * nx + ny * ny + nz * nz) or 1
            f.write(struct.pack("<12fH", nx / ln, ny / ln, nz / ln, *va, *vb, *vc, 0))

def write_ply_terrain(path):
    N = 44
    verts = []
    for iy in range(N):
        for ix in range(N):
            x = (ix / (N - 1) - 0.5) * 4.2
            y = (iy / (N - 1) - 0.5) * 4.2
            r = math.hypot(x, y)
            z = 0.42 * math.sin(x * 1.5) * math.cos(y * 1.3) + 0.38 * math.exp(-((x - 0.4) ** 2 + (y + 0.2) ** 2) * 1.4)
            z += 0.20 * math.exp(-((x + 1.0) ** 2 + (y - 0.9) ** 2) * 2.2) - 0.10
            if z < 0.08:
                t = max(0.0, min(1.0, z / 0.35 + 0.2))
                col = (int(34 + 40 * t), int(92 + 48 * t), int(72 + 20 * t))
            elif z < 0.42:
                t = (z - 0.08) / 0.34
                col = (int(74 + 56 * t), int(140 + 30 * t), int(92 - 12 * t))
            else:
                t = min(1.0, (z - 0.42) / 0.35)
                col = (int(130 + 115 * t), int(170 + 80 * t), int(80 + 165 * t))
            verts.append((x, y, z, col))
    faces = []
    for iy in range(N - 1):
        for ix in range(N - 1):
            a = iy * N + ix; b = a + 1; c = a + N + 1; d = a + N
            faces.append((a, b, c, d))
    with open(path, "w", encoding="utf-8") as f:
        f.write("ply\nformat ascii 1.0\ncomment AstroRead terrain sample\n")
        f.write(f"element vertex {len(verts)}\nproperty float x\nproperty float y\nproperty float z\n")
        f.write("property uchar red\nproperty uchar green\nproperty uchar blue\n")
        f.write(f"element face {len(faces)}\nproperty list uchar int vertex_indices\nend_header\n")
        for x, y, z, (r, g, b) in verts:
            f.write(f"{x:.5f} {y:.5f} {z:.5f} {r} {g} {b}\n")
        for q in faces:
            f.write("4 " + " ".join(str(i) for i in q) + "\n")

def make_star_prism_xml():
    n = 5
    outer, inner, half = 1.0, 0.46, 0.28
    ring = []
    for i in range(n * 2):
        a = math.pi / 2 + i * math.pi / n
        rad = outer if i % 2 == 0 else inner
        ring.append((math.cos(a) * rad, math.sin(a) * rad))
    verts = [(x, z, y) for x, y in ring for z in (half, -half)]  # (x, y=z, z=y)
    verts.append((0, half, 0)); ct = len(verts) - 1
    verts.append((0, -half, 0)); cb = len(verts) - 1
    tris = []
    m = len(ring)
    for i in range(m):
        j = (i + 1) % m
        ti, tj = i * 2, j * 2
        bi, bj = i * 2 + 1, j * 2 + 1
        tris.append((ct, ti, tj))
        tris.append((cb, bj, bi))
        tris.append((ti, bi, bj))
        tris.append((ti, bj, tj))
    vs = "".join(f'<vertex x="{x:.4f}" y="{y:.4f}" z="{z:.4f}"/>' for x, y, z in verts)
    ts = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in tris)
    return ('<?xml version="1.0" encoding="UTF-8"?>'
            '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
            '<metadata name="Title">星形徽章</metadata><resources>'
            '<object id="1" type="model" name="StarBadge"><mesh>'
            f'<vertices>{vs}</vertices><triangles>{ts}</triangles>'
            '</mesh></object></resources><build><item objectid="1"/></build></model>')

def make_3mf(path):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
        z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        z.writestr("3D/3dmodel.model", make_star_prism_xml())

def make_gltf_gem(path):
    # 宝石（八面体）+ 底座节点平移缩放
    gv = [(0, 1.35, 0), (0.92, 0.1, 0), (0, 0.1, 0.92), (-0.92, 0.1, 0), (0, 0.1, -0.92), (0, -1.15, 0)]
    gt = [(0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1), (5, 2, 1), (5, 3, 2), (5, 4, 3), (5, 1, 4)]
    bv = [(-1, 1, -1), (1, 1, -1), (1, 1, 1), (-1, 1, 1), (-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)]
    bt = [(0, 1, 2), (0, 2, 3), (4, 6, 5), (4, 7, 6), (0, 4, 5), (0, 5, 1), (1, 5, 6), (1, 6, 2), (2, 6, 7), (2, 7, 3), (3, 7, 4), (3, 4, 0)]
    buf = bytearray()
    def add_floats(vals, align=4):
        while len(buf) % align:
            buf.append(0)
        off = len(buf)
        for v in vals:
            buf.extend(struct.pack("<f", v))
        return off, len(vals) * 4
    def add_u16(vals):
        while len(buf) % 4:
            buf.append(0)
        off = len(buf)
        for v in vals:
            buf.extend(struct.pack("<H", v))
        return off, len(vals) * 2
    gpos_off, gpos_len = add_floats([c for p in gv for c in p])
    gidx_off, gidx_len = add_u16([i for t in gt for i in t])
    bpos_off, bpos_len = add_floats([c for p in bv for c in p])
    bidx_off, bidx_len = add_u16([i for t in bt for i in t])
    b64 = base64.b64encode(bytes(buf)).decode("ascii")
    gltf = {
        "asset": {"version": "2.0", "generator": "AstroRead sample generator"},
        "scene": 0,
        "scenes": [{"nodes": [0, 1]}],
        "nodes": [
            {"name": "Gem", "mesh": 0},
            {"name": "Pedestal", "mesh": 1, "translation": [0, -1.34, 0], "scale": [0.85, 0.16, 0.85]}
        ],
        "meshes": [
            {"name": "GemMesh", "primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "material": 0, "mode": 4}]},
            {"name": "BaseMesh", "primitives": [{"attributes": {"POSITION": 2}, "indices": 3, "material": 1, "mode": 4}]}
        ],
        "materials": [
            {"name": "GemBlue", "pbrMetallicRoughness": {"baseColorFactor": [0.24, 0.58, 1.0, 1.0]}},
            {"name": "BaseWarm", "pbrMetallicRoughness": {"baseColorFactor": [0.98, 0.66, 0.32, 1.0]}}
        ],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(gv), "type": "VEC3"},
            {"bufferView": 1, "componentType": 5123, "count": len(gt) * 3, "type": "SCALAR"},
            {"bufferView": 2, "componentType": 5126, "count": len(bv), "type": "VEC3"},
            {"bufferView": 3, "componentType": 5123, "count": len(bt) * 3, "type": "SCALAR"}
        ],
        "bufferViews": [
            {"buffer": 0, "byteOffset": gpos_off, "byteLength": gpos_len},
            {"buffer": 0, "byteOffset": gidx_off, "byteLength": gidx_len},
            {"buffer": 0, "byteOffset": bpos_off, "byteLength": bpos_len},
            {"buffer": 0, "byteOffset": bidx_off, "byteLength": bidx_len}
        ],
        "buffers": [{"byteLength": len(buf), "uri": "data:application/octet-stream;base64," + b64}]
    }
    with open(path, "w", encoding="utf-8") as f:
        json.dump(gltf, f, ensure_ascii=False, indent=2)

def make_glb_satellite(path):
    major, minor = 28, 10
    R, r = 1.15, 0.32
    verts = []
    for i in range(major):
        a = 2 * math.pi * i / major
        for j in range(minor):
            b = 2 * math.pi * j / minor
            x = (R + r * math.cos(b)) * math.cos(a)
            y = r * math.sin(b)
            z = (R + r * math.cos(b)) * math.sin(a)
            verts.append((x, y, z))
    idx = []
    for i in range(major):
        for j in range(minor):
            a = i * minor + j
            b = ((i + 1) % major) * minor + j
            c = ((i + 1) % major) * minor + (j + 1) % minor
            d = i * minor + (j + 1) % minor
            idx.extend([a, b, c, a, c, d])
    binbuf = bytearray()
    pos_off = 0
    for p in verts:
        binbuf.extend(struct.pack("<fff", *p))
    idx_off = len(binbuf)
    for i in idx:
        binbuf.extend(struct.pack("<H", i))
    while len(binbuf) % 4:
        binbuf.append(0)
    gltf = {
        "asset": {"version": "2.0", "generator": "AstroRead sample generator"},
        "scene": 0, "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "StarRing", "mesh": 0, "rotation": [0.4226, 0, 0, 0.9063]}],
        "meshes": [{"name": "TorusSatellite", "primitives": [{"attributes": {"POSITION": 0}, "indices": 1, "material": 0, "mode": 4}]}],
        "materials": [{"name": "RingTeal", "pbrMetallicRoughness": {"baseColorFactor": [0.22, 0.76, 0.92, 1.0]}}],
        "accessors": [
            {"bufferView": 0, "componentType": 5126, "count": len(verts), "type": "VEC3"},
            {"bufferView": 1, "componentType": 5123, "count": len(idx), "type": "SCALAR"}
        ],
        "bufferViews": [
            {"buffer": 0, "byteOffset": pos_off, "byteLength": len(verts) * 12},
            {"buffer": 0, "byteOffset": idx_off, "byteLength": len(idx) * 2}
        ],
        "buffers": [{"byteLength": len(binbuf)}]
    }
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    js += b" " * ((4 - len(js) % 4) % 4)
    total = 12 + 8 + len(js) + 8 + len(binbuf)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(js), b"JSON")); f.write(js)
        f.write(struct.pack("<I4s", len(binbuf), b"BIN\x00")); f.write(binbuf)

# --------------------------------------------------------------------------
# 5. QOI / HDR 图片
# --------------------------------------------------------------------------
def make_qoi(path):
    W, H = 460, 300
    im = Image.new("RGB", (W, H))
    px = im.load()
    for y in range(H):
        for x in range(W):
            fx, fy = x / W, y / H
            r = int(40 + 150 * fx + 50 * math.sin(fy * 6 + fx * 3))
            g = int(20 + 60 * fy + 70 * math.sin(fx * 5) ** 2 + 35 * (1 - abs(fx - 0.5) * 2))
            b = int(105 + 115 * (1 - fx) + 30 * math.cos(fy * 4 + fx * 5))
            # 星云亮斑
            d1 = math.hypot(fx - 0.68, fy - 0.36)
            d2 = math.hypot(fx - 0.30, fy - 0.66)
            if d1 < 0.22:
                k = (1 - d1 / 0.22) ** 2
                r = min(255, r + int(120 * k)); g = min(255, g + int(95 * k)); b = min(255, b + int(35 * k))
            if d2 < 0.16:
                k = (1 - d2 / 0.16) ** 2
                r = min(255, r + int(20 * k)); g = min(255, g + int(90 * k)); b = min(255, b + int(130 * k))
            px[x, y] = (min(255, max(0, r)), min(255, max(0, g)), min(255, max(0, b)))
    d = ImageDraw.Draw(im)
    # 环形行星
    d.ellipse([312, 58, 392, 138], fill=(255, 232, 184))
    d.ellipse([330, 80, 404, 150], fill=(96, 54, 138))
    d.ellipse([250, 300, 660, 380], outline=(255, 214, 160), width=0)  # no-op
    out = bytearray(b"qoif") + struct.pack(">IIBB", W, H, 3, 0)
    raw = im.tobytes()
    for i in range(0, len(raw), 3):
        out.extend(b"\xfe" + raw[i:i + 3])
    out.extend(b"\x00" * 7 + b"\x01")
    with open(path, "wb") as f:
        f.write(out)

def frexp_exp(v):
    m, e = math.frexp(v)
    return m, e

def make_hdr(path):
    W, H = 520, 300
    rgbe = bytearray(W * H * 4)
    sun_x, sun_y, sun_r = 0.68, 0.36, 0.085
    for y in range(H):
        fy = y / H
        for x in range(W):
            fx = x / W
            # 天空线性 HDR：地平线暖色、上方蓝紫
            base_r = 0.12 + 0.95 * (fy ** 2.2)
            base_g = 0.18 + 0.60 * (fy ** 2.4)
            base_b = 0.52 + 0.35 * (1 - fy) - 0.1 * fy
            # 落日高光（HDR 高亮度）
            dx, dy = (fx - sun_x) * W / H, (fy - sun_y)
            dist = math.hypot(dx, dy)
            if dist < sun_r:
                k = (1 - dist / sun_r) ** 1.5
                r = base_r + 18.0 * k; g = base_g + 9.5 * k; b = base_b + 2.8 * k
            else:
                halo = 0.9 * math.exp(-((dist / 0.28) ** 2))
                r = base_r + halo * 1.8; g = base_g + halo * 0.75; b = base_b + halo * 0.25
            # 山峦剪影（低动态）
            ridge = 0.70 + 0.075 * math.sin(fx * 9.5) + 0.045 * math.sin(fx * 21 + 1.3) + 0.03 * math.sin(fx * 4 + 0.4)
            if fy > ridge:
                depth = min(1.0, (fy - ridge) / 0.24)
                shade = 0.9 - 0.55 * depth
                r = base_r * 0.10 * shade + 0.008
                g = base_g * 0.085 * shade + 0.009
                b = base_b * 0.11 * shade + 0.022
            # 水面反光
            if fy > 0.80:
                ripple = max(0.0, math.sin(fy * 110 + math.sin(fx * 32) * 2))
                cx = sun_x + math.sin(fy * 40) * 0.015
                band = math.exp(-((fx - cx) / (0.045 + (fy - 0.8) * 0.3)) ** 2) * ripple * (1 - (fy - 0.8) / 0.2) ** 1.2
                r += band * 3.6; g += band * 1.9; b += band * 0.7
            mx = max(r, g, b, 1e-6)
            m, e = frexp_exp(mx)
            scale = 256.0 * m / mx
            R = min(255, int(r * scale)); G = min(255, int(g * scale)); B = min(255, int(b * scale))
            E = max(0, min(255, e + 128))
            o = (y * W + x) * 4
            rgbe[o:o + 4] = bytes((R, G, B, E))
    lines = ["#?RADIANCE", "SOFTWARE=AstroRead HDR Sample", "FORMAT=32-bit_rle_rgbe", "EXPOSURE=1.0", "", f"-Y {H} +X {W}"]
    data = bytearray("\n".join(lines).encode("ascii") + b"\n")
    for y in range(H):
        data.extend(bytes((2, 2, (W >> 8) & 0xFF, W & 0xFF)))
        row = rgbe[y * W * 4:(y + 1) * W * 4]
        for c in range(4):
            chan = row[c::4]
            x = 0
            while x < W:
                n = min(128, W - x)
                data.append(n)
                data.extend(chan[x:x + n])
                x += n
    with open(path, "wb") as f:
        f.write(data)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as td:
        tmp = Path(td)
        # 漫画
        make_comic_pages(tmp)
        zip_dir(tmp, OUT / "漫画示例.cbz", ["page_01.png", "page_02.png", "page_10.png"])
        cb7 = OUT / "漫画示例.cb7"
        if cb7.exists():
            cb7.unlink()
        seven = ROOT / "node_modules" / "7zip-bin" / "linux" / "x64" / "7za"
        subprocess.run([str(seven), "a", "-t7z", str(cb7), "page_01.png", "page_02.png", "page_10.png"], cwd=str(tmp), check=True, stdout=subprocess.DEVNULL)
        print("comic ok")

    # MOBI 封面 / 插图
    cover = vgrad(260, 360, (252, 238, 214), (132, 176, 212))
    dc = ImageDraw.Draw(cover)
    dc.ellipse([152, 46, 214, 108], fill=(255, 250, 232))
    dc.polygon([(0, 300), (70, 200), (130, 262), (188, 180), (260, 286), (260, 360), (0, 360)], fill=(55, 96, 128))
    dc.polygon([(0, 330), (90, 262), (170, 330), (260, 274), (260, 360), (0, 360)], fill=(30, 60, 86))
    dc.text((26, 22), "山居秋暝", font=zh(34), fill=(38, 48, 62))
    dc.text((28, 70), "王维 · 诗选", font=zh(14), fill=(70, 86, 100))
    dc.text((26, 330), "ASTRO CLASSICS", font=zh(10), fill=(236, 244, 250))
    cover_jpg = io.BytesIO(); cover.save(cover_jpg, format="JPEG", quality=90)
    inline = vgrad(360, 200, (224, 239, 250), (246, 238, 220))
    di = ImageDraw.Draw(inline)
    di.ellipse([252, 28, 314, 90], fill=(255, 224, 160))
    di.polygon([(0, 200), (0, 140), (86, 86), (166, 158), (244, 104), (360, 176), (360, 200)], fill=(60, 104, 142))
    di.polygon([(0, 200), (0, 168), (100, 128), (190, 182), (280, 140), (360, 186), (360, 200)], fill=(34, 70, 102))
    ascii_art = "山居秋暝 · 空山新雨后，天气晚来秋。明月松间照，清泉石上流。"
    inline_png = io.BytesIO(); inline.save(inline_png, format="PNG")
    html = (
        "<html><head><title>山居秋暝</title></head><body>"
        "<h1>山居秋暝</h1><p class=\"author\">唐 · 王维</p>"
        "<p>空山新雨后，天气晚来秋。<br/>明月松间照，清泉石上流。</p>"
        "<img recindex=\"00001\" alt=\"山居插图\"/>"
        "<mbp:pagebreak/>"
        "<h2>竹喧归浣女</h2>"
        "<p>竹喧归浣女，莲动下渔舟。<br/>随意春芳歇，王孙自可留。</p>"
        "<p>这是一段用于验证 Kindle 电子书正文、内嵌插图与分页渲染的测试文本。星阅 AstroRead 会解析 PalmDOC 压缩记录、EXTH 元数据、封面图与 recindex 插图，并把内容排成干净的书页。</p>"
        "<p>" + ascii_art + "</p>"
        "</body></html>"
    )
    build_mobi(OUT / "山居秋暝.mobi", "山居秋暝", "王维", "王维诗选与山水小品，Kindle 电子书测试样本。", html, cover_jpg.getvalue(), inline_png.getvalue())
    build_mobi(OUT / "星海漫游.azw3", "星海漫游", "Astro Studio", "纯 KF8 (AZW3) 测试样本：用于验证封面、元数据与 KF8 边界提示。", html, cover_jpg.getvalue(), inline_png.getvalue(), kf8_only=True)
    print("mobi/azw3 ok")

    # 设计稿
    make_ai(OUT / "矢量插画.ai", None)
    make_eps(OUT / "山峦插画.eps")
    sketch_prev = make_sketch_preview()
    sp_buf = io.BytesIO(); sketch_prev.save(sp_buf, format="PNG")
    with zipfile.ZipFile(OUT / "设计稿示例.sketch", "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("meta.json", json.dumps({"app": "com.bohemiancoding.sketch3", "version": 99, "appVersion": "99.5", "pagesAndArtboards": {"page-1": {"name": "首页", "artboards": {"art-home": {"name": "Astro 仪表盘"}, "art-detail": {"name": "阅读详情"}}}}, "fonts": ["Noto Sans SC", "Inter"]}, ensure_ascii=False))
        z.writestr("document.json", json.dumps({"_class": "document", "pages": [{"_ref": "pages/page-1.json"}]}))
        z.writestr("pages/page-1.json", json.dumps({
            "_class": "page", "name": "首页", "layers": [
                {"_class": "artboard", "name": "Astro 仪表盘", "frame": {"x": 0, "y": 0, "width": 1440, "height": 1024}, "layers": [
                    {"_class": "text", "name": "标题", "attributedString": {"string": "今天，也要读点好东西"}},
                    {"_class": "text", "name": "副标题", "attributedString": {"string": "继续上次的阅读 ·《山海之间》"}},
                    {"_class": "text", "name": "按钮", "attributedString": {"string": "继续阅读"}}
                ]},
                {"_class": "artboard", "name": "阅读详情", "frame": {"x": 1560, "y": 0, "width": 390, "height": 844}, "layers": [
                    {"_class": "text", "name": "章节", "attributedString": {"string": "第一章 · 潮声"}},
                    {"_class": "text", "name": "正文", "attributedString": {"string": "海风从窗缝里钻进来，带着一点盐的味道。"}}
                ]}
            ]
        }, ensure_ascii=False))
        z.writestr("previews/preview.png", sp_buf.getvalue())
    fig_prev = make_fig_preview()
    fb = io.BytesIO(); fig_prev.save(fb, format="PNG")
    with zipfile.ZipFile(OUT / "产品界面.fig", "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("meta.json", json.dumps({"file_name": "星阅 · 产品界面", "developer_related": True, "version": 1}, ensure_ascii=False))
        z.writestr("thumbnail.png", fb.getvalue())
        z.writestr("images/hero.png", fb.getvalue())
        z.writestr("canvas.fig", b"fig-kiwi sample binary placeholder")
    xd_prev = make_xd_preview()
    xb = io.BytesIO(); xd_prev.save(xb, format="PNG")
    with zipfile.ZipFile(OUT / "移动端原型.xd", "w", zipfile.ZIP_DEFLATED) as z:
        zi = zipfile.ZipInfo("mimetype"); zi.compress_type = zipfile.ZIP_STORED
        z.writestr(zi, "application/vnd.adobe.xd")
        z.writestr("META-INF/metadata.xml", '<?xml version="1.0" encoding="UTF-8"?><x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><rdf:Alt><rdf:li xml:lang="x-default">星阅移动端 · 读书界面</rdf:li></rdf:Alt></dc:title><dc:creator><rdf:Seq><rdf:li>Astro Design</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta>')
        z.writestr("renditions/image-1.png", xb.getvalue())
        z.writestr("artwork/artboard-阅读首页-8f3a1c2b/graphics/graphicContent.agc", json.dumps({"name": "阅读首页", "layers": [{"type": "text", "text": "今日推荐"}, {"type": "text", "text": "山海之间"}, {"type": "name", "name": "继续阅读"}]}, ensure_ascii=False))
        z.writestr("artwork/artboard-阅读详情-4d2e9f1a/graphics/graphicContent.agc", json.dumps({"name": "阅读详情", "layers": [{"type": "text", "text": "第一章 · 潮声"}, {"type": "text", "text": "海风从窗缝里钻进来，带着一点盐的味道。"}]}, ensure_ascii=False))
    print("design ok")

    # QOI / HDR
    make_qoi(OUT / "星云渐变.qoi")
    make_hdr(OUT / "落日山峦.hdr")
    print("qoi/hdr ok")

    # 3D
    write_obj_landmark(OUT / "地标模型.obj")
    write_stl_binary(OUT / "机械零件.stl")
    write_ply_terrain(OUT / "地形网格.ply")
    make_3mf(OUT / "徽章模型.3mf")
    make_gltf_gem(OUT / "宝石模型.gltf")
    make_glb_satellite(OUT / "星环卫星.glb")
    print("3d ok")
    for name in ["漫画示例.cbz", "漫画示例.cb7", "山居秋暝.mobi", "星海漫游.azw3", "设计稿示例.sketch", "产品界面.fig", "移动端原型.xd", "矢量插画.ai", "山峦插画.eps", "星云渐变.qoi", "落日山峦.hdr", "地标模型.obj", "机械零件.stl", "地形网格.ply", "徽章模型.3mf", "宝石模型.gltf", "星环卫星.glb"]:
        p = OUT / name
        print(f"{name}: {p.stat().st_size} B")

if __name__ == "__main__":
    main()
