#!/usr/bin/env python3
"""生成行业格式自动化验收样本（写入 test-files/，不纳入版本库）。

覆盖 11 个行业 kind：金融对账（OFX/QIF/MT940）、医疗（HL7/DICOM）、科研影像（NIfTI/FITS）、
化学与结构生物（SDF/PDB）、制造（G-code）、电子（Gerber/Excellon）、建筑（IFC）、
机械（STEP）、网络（pcap/pcapng）、供应链（X12/EDIFACT）。

依赖：numpy（已有）。PDB 样本优先下载真实 1CRN，失败时使用内置合成多肽。
"""
import gzip
import math
import os
import struct
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'test-files'
OUT.mkdir(parents=True, exist_ok=True)


def log(*a):
    print(*a)


# ------------------------------------------------------------------ 金融
def make_ofx():
    txns = [
        ('20261201', 'DEBIT', '-28.50', '早餐铺', '早餐 豆浆油条', '餐饮'),
        ('20261202', 'DEBIT', '-6.00', '福州地铁', '地铁 1 号线', '交通'),
        ('20261205', 'CREDIT', '320.00', '星阅科技有限公司', '稿费结算', '收入'),
        ('20261207', 'DEBIT', '-59.90', '中国电信', '手机话费充值', '通讯'),
        ('20261209', 'DEBIT', '-38.00', '朴朴超市', '生鲜日用品', '购物'),
        ('20261212', 'DEBIT', '-128.00', '星阅书店', '测绘学教程', '学习'),
        ('20261215', 'CREDIT', '1500.00', '星阅科技有限公司', '兼职设计报酬', '收入'),
        ('20261218', 'DEBIT', '-22.80', '瑞幸咖啡', '生椰拿铁 ×2', '餐饮'),
        ('20261221', 'DEBIT', '-1800.00', '星辰公寓', '12 月房租', '居住'),
        ('20261224', 'DEBIT', '-46.00', '美团外卖', '晚餐', '餐饮'),
        ('20261227', 'DEBIT', '-99.00', '中国移动', '校园宽带', '通讯'),
        ('20261230', 'DEBIT', '-12.00', '菜鸟驿站', '寄件', '生活'),
    ]
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           '<?OFX OFXHEADER="200" VERSION="220" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>',
           '<OFX>',
           '  <SIGNONMSGSRSV1><SONRS><STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>',
           '    <DTSERVER>20270101090000</DTSERVER><LANGUAGE>CHI</LANGUAGE>',
           '    <FI><ORG>招商银行</ORG><FID>CMB</FID></FI></SONRS></SIGNONMSGSRSV1>',
           '  <BANKMSGSRSV1><STMTTRNRS><TRNUID>20261231001</TRNUID>',
           '    <STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>',
           '    <STMTRS><CURDEF>CNY</CURDEF>',
           '      <BANKACCTFROM><BANKID>308584000013</BANKID><ACCTID>6225****8821</ACCTID><ACCTTYPE>CHECKING</ACCTTYPE></BANKACCTFROM>',
           '      <BANKTRANLIST><DTSTART>20261201</DTSTART><DTEND>20261231</DTEND>']
    for i, (d, typ, amt, name, memo, cat) in enumerate(txns, 1):
        out += ['        <STMTTRN>',
                f'          <TRNTYPE>{typ}</TRNTYPE><DTPOSTED>{d}120000</DTPOSTED><TRNAMT>{amt}</TRNAMT>',
                f'          <FITID>CMB2026{i:04d}</FITID><NAME>{name}</NAME><MEMO>{memo}</MEMO><CATEGORY>{cat}</CATEGORY>',
                '        </STMTTRN>']
    out += ['      </BANKTRANLIST>',
            '      <LEDGERBAL><BALAMT>12850.60</BALAMT><DTASOF>20261231</DTASOF></LEDGERBAL>',
            '      <AVAILBAL><BALAMT>12850.60</BALAMT><DTASOF>20261231</DTASOF></AVAILBAL>',
            '    </STMTRS></STMTTRNRS></BANKMSGSRSV1>',
            '</OFX>', '']
    (OUT / '招行对账单.ofx').write_text('\n'.join(out), encoding='utf-8')


def make_qif():
    lines = ['!Account', 'N招商银行储蓄卡', 'TBank', 'D日常收支记账（示例）', '^', '!Type:Bank']
    rows = [
        ('12/03/2026', -18.00, '食堂午餐', '餐饮'),
        ('12/04/2026', -4.00, '公交', '交通'),
        ('12/06/2026', 200.00, '设计外包', '兼职收入'),
        ('12/08/2026', -45.50, '超市采购', '日用品'),
        ('12/11/2026', -32.00, '打印测绘图纸', '学习'),
        ('12/13/2026', 80.00, '二手教材转让', '其他收入'),
        ('12/16/2026', -25.00, '电影票', '娱乐'),
        ('12/19/2026', -12.00, '水果', '餐饮'),
        ('12/22/2026', -68.00, '充电宝', '数码'),
        ('12/26/2026', -9.90, '视频会员', '娱乐'),
    ]
    for d, amt, payee, cat in rows:
        lines += [f'D{d}', f'T{amt:.2f}', f'P{payee}', f'L{cat}', '^']
    (OUT / '日常记账.qif').write_text('\n'.join(lines) + '\n', encoding='utf-8')


def make_mt940():
    text = """:20:STAR20261231001
:25:62284800123456789
:28C:00012/001
:60F:C261201CNY50000,00
:61:2612031203C28000,00NTRFNONREF//TRF20261203001
:86:?00工资 ?32星阅科技有限公司 ?20 12月兼职工资 ?301203
:61:2612051205D1280,50NTRFNONREF//POS20261205001
:86:?00消费 ?32福州朴朴超市 ?20 生鲜与日用品
:61:2612081208D3600,00NTRFNONREF//POS20261208001
:86:?00转账 ?32星辰公寓管理有限公司 ?20 12月房租
:61:2612121212D268,40NMSCNONREF//POS20261212001
:86:?00消费 ?32星阅书店 ?20 测绘学教程与笔记本
:61:2612151215C1500,00NTRFNONREF//TRF20261215001
:86:?00报酬 ?32星阅科技有限公司 ?20 设计外包尾款
:61:2612201220D89,90NTRFNONREF//POS20261220001
:86:?00消费 ?32中国电信 ?20 宽带续费
:61:2612281228D420,20NTRFNONREF//POS20261228001
:86:?00消费 ?32海底捞火锅 ?20 同学聚餐
:62F:C261231CNY63841,00
:64:C261231CNY63841,00
-
"""
    (OUT / '企业流水.mt940').write_text(text, encoding='utf-8')


# ------------------------------------------------------------------ 医疗 HL7
def make_hl7():
    segs = [
        r'MSH|^~\&|HIS|星阅市中心医院|LIS|中心检验科|20270101093000||ORU^R01|MSG20270101001|P|2.5.1|||AL|NE|CHN|UNICODE UTF-8',
        r'PID|1||P20261230001^^^HIS^MR||张^伟||19900512|M|||鼓楼区示例路 88 号^^福州^福建^350000||13800001234|||汉族|已婚|||P20261230001',
        r'PV1|1|O|门诊楼^3 层^内科诊室 2|||||||||||||||||||||||||||||||||||||||||||||||||20261230',
        r'ORC|RE|ORD20261230001|LAB20270101001||||||||20270101092000',
        r'OBR|1|ORD20261230001|LAB20270101001|CBC^血常规检查^L||20261230143000|20261230143000|||||||||静脉血||李^医生||||||20270101092000||||||F',
        r'OBX|1|NM|WBC^白细胞计数^L||6.8|10*9/L|3.5-9.5|N|||F|||20270101092500',
        r'OBX|2|NM|RBC^红细胞计数^L||4.65|10*12/L|4.3-5.8|N|||F|||20270101092500',
        r'OBX|3|NM|HGB^血红蛋白^L||135|g/L|130-175|N|||F|||20270101092500',
        r'OBX|4|NM|PLT^血小板计数^L||210|10*9/L|125-350|N|||F|||20270101092500',
        r'OBX|5|NM|LYM%^淋巴细胞百分比^L||31.2|%|20-50|N|||F|||20270101092500',
        r'OBX|6|NM|CRP^C反应蛋白^L||18.6|mg/L|0-5|H|||F|||20270101092500',
        r'OBX|7|ST|NOTE^检验备注^L||样本轻度溶血，建议复查 CRP|||N|||F|||20270101092600',
    ]
    (OUT / '检验报告.hl7').write_bytes(('\r'.join(segs) + '\r').encode('utf-8'))


# ------------------------------------------------------------------ DICOM
def _dcm_elem(group, elem, vr, value):
    if isinstance(value, str):
        raw = value.encode('utf-8')
        pad = b'\x00' if vr == 'UI' else b' '
        if len(raw) % 2:
            raw += pad
        value = raw
    long_vr = vr in ('OB', 'OW', 'OF', 'SQ', 'UT', 'UN', 'OD', 'OL', 'UC', 'UR')
    if long_vr:
        return struct.pack('<HH2sHI', group, elem, vr.encode('ascii'), 0, len(value)) + value
    return struct.pack('<HH2sH', group, elem, vr.encode('ascii'), len(value)) + value


def _dcm_u16(group, elem, vr, v):
    return _dcm_elem(group, elem, vr, struct.pack('<H', v))


def _dcm_str_u16(group, elem, vr, vals):
    return _dcm_elem(group, elem, vr, '\\'.join(str(v) for v in vals))


def make_dicom():
    import zlib  # noqa: F401  (仅确认标准库可用)
    H = W = 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    cx, cy = (W - 1) / 2.0, (H - 1) / 2.0
    img = np.full((H, W), -1000.0, np.float32)

    def ellipse(px, py, rx, ry, val, weight=1.0, soft=1.5):
        d = np.sqrt(((xx - px) / rx) ** 2 + ((yy - py) / ry) ** 2)
        m = np.clip((1.0 - d) / max(1e-6, soft / max(rx, ry)), 0.0, 1.0) * weight
        img[:] = img * (1 - m) + val * m

    # 躯干软组织与体表轮廓（CT 值约 +40 HU）
    ellipse(cx, cy + 8, 188, 150, 35, 1.0, 4.0)
    # 皮下脂肪层稍暗
    ellipse(cx, cy + 8, 172, 134, -95, 0.9, 3.0)
    ellipse(cx, cy + 8, 154, 116, 42, 1.0, 3.0)
    # 双肺野（含气低密度）
    ellipse(cx - 70, cy + 4, 62, 98, -820, 1.0, 3.0)
    ellipse(cx + 70, cy + 4, 62, 98, -820, 1.0, 3.0)
    # 肺纹理与支气管血管束（不规则网状中密度影）
    rng = np.random.default_rng(20261231)
    for side in (-1, 1):
        for k in range(16):
            ang = rng.uniform(0, math.pi * 2)
            t = rng.uniform(0.15, 0.9)
            bx = cx + side * 70 + math.cos(ang) * 52 * t
            by = cy + 4 + math.sin(ang) * 86 * t
            r = rng.uniform(2.0, 5.5)
            d = np.sqrt((xx - bx) ** 2 + (yy - by) ** 2)
            m = np.clip((r - d) / 1.6, 0, 1) * rng.uniform(0.25, 0.65)
            img[:] = img * (1 - m) + (-160) * m
        # 少数磨玻璃小结节（模拟需随访的淡薄影）
        for nx, ny, nr in [(cx + side * 58 + 6, cy - 34, 7.5), (cx + side * 76 - 4, cy + 38, 6.0)]:
            d = np.sqrt((xx - nx) ** 2 + (yy - ny) ** 2)
            img[:] = np.where(d < nr, img + 90 * np.clip(1 - d / nr, 0, 1), img)
    # 纵隔与心脏大血管（软组织密度）
    ellipse(cx, cy + 6, 34, 42, 44, 1.0, 4.0)
    ellipse(cx + 14, cy + 16, 36, 46, 48, 1.0, 4.0)
    ellipse(cx - 10, cy - 28, 15, 17, 52, 1.0, 3.0)
    # 胸椎椎体与椎弓（高密度骨皮质 + 骨松质）
    ellipse(cx, cy + 92, 30, 26, 920, 1.0, 3.0)
    ellipse(cx, cy + 92, 20, 16, 380, 1.0, 3.0)
    ellipse(cx, cy + 72, 16, 12, 850, 1.0, 3.0)
    # 椎管（低密度）
    ellipse(cx, cy + 102, 9, 8, 25, 1.0, 2.0)
    # 肋骨横断面（环绕胸壁的多个高密度椭圆）
    for k in range(10):
        ang = -math.pi * 0.86 + k * (math.pi * 1.72 / 9)
        rx0, ry0 = 158, 120
        bx = cx + math.cos(ang) * rx0
        by = cy + 8 + math.sin(ang) * ry0
        for side in (-1, 1) if abs(math.cos(ang)) < 0.35 else (0,):
            px = cx + side * abs(bx - cx) * (1 if side else 1) if False else (bx if side == 0 else 2 * cx - bx)
            ellipse(px, by, 8.5, 5.5, 780, 1.0, 3.0)
            ellipse(px, by, 4.0, 2.4, 260, 1.0, 3.0)
    # 胸骨与锁骨端
    ellipse(cx, cy - 122, 30, 9, 700, 1.0, 3.0)
    ellipse(cx - 165, cy - 82, 13, 9, 760, 1.0, 3.0)
    ellipse(cx + 165, cy - 82, 13, 9, 760, 1.0, 3.0)
    # 胃泡与膈下气体
    ellipse(cx - 116, cy + 62, 22, 16, -640, 1.0, 3.0)
    # 图像噪声与重建平滑
    noise = rng.normal(0, 9.0, (H, W)).astype(np.float32)
    img += noise * np.where(img < -900, 0.15, 1.0)
    for _ in range(2):
        img[1:-1, 1:-1] = (img[1:-1, 1:-1] * 4 + img[:-2, 1:-1] + img[2:, 1:-1] + img[1:-1, :-2] + img[1:-1, 2:]) / 8.0
    px = np.clip(np.rint(img), -1024, 3071).astype('<i2')
    pixel_bytes = px.tobytes()

    sop_class = '1.2.840.10008.5.1.4.1.1.2'
    sop_inst = '1.2.826.0.1.3680043.8.498.2027010100000001'
    ts_uid = '1.2.840.10008.1.2.1'
    ds = b''.join([
        _dcm_elem(0x0008, 0x0005, 'CS', 'ISO_IR 192'),
        _dcm_elem(0x0008, 0x0008, 'CS', 'ORIGINAL\\PRIMARY\\AXIAL'),
        _dcm_elem(0x0008, 0x0016, 'UI', sop_class),
        _dcm_elem(0x0008, 0x0018, 'UI', sop_inst),
        _dcm_elem(0x0008, 0x0020, 'DA', '20261231'),
        _dcm_elem(0x0008, 0x0030, 'TM', '093000'),
        _dcm_elem(0x0008, 0x0060, 'CS', 'CT'),
        _dcm_elem(0x0008, 0x0070, 'LO', 'Astro Medical Systems'),
        _dcm_elem(0x0008, 0x0080, 'LO', '星阅市中心医院'),
        _dcm_elem(0x0008, 0x1030, 'LO', '胸部 CT 平扫（合成教学样例）'),
        _dcm_elem(0x0008, 0x103E, 'LO', '轴位肺窗'),
        _dcm_elem(0x0010, 0x0010, 'PN', 'ZHANG^WEI'),
        _dcm_elem(0x0010, 0x0020, 'LO', 'P20261230001'),
        _dcm_elem(0x0010, 0x0030, 'DA', '19900512'),
        _dcm_elem(0x0010, 0x0040, 'CS', 'M'),
        _dcm_elem(0x0010, 0x1010, 'AS', '036Y'),
        _dcm_elem(0x0018, 0x0015, 'CS', 'CHEST'),
        _dcm_elem(0x0018, 0x0050, 'DS', '5.0'),
        _dcm_elem(0x0018, 0x0060, 'DS', '120'),
        _dcm_elem(0x0018, 0x0088, 'DS', '0\\0'),
        _dcm_elem(0x0018, 0x1030, 'LO', '胸部平扫'),
        _dcm_elem(0x0018, 0x5100, 'CS', 'FFS'),
        _dcm_elem(0x0020, 0x000D, 'UI', '1.2.826.0.1.3680043.8.498.1001'),
        _dcm_elem(0x0020, 0x000E, 'UI', '1.2.826.0.1.3680043.8.498.2001'),
        _dcm_elem(0x0020, 0x0010, 'SH', 'STUDY20261231001'),
        _dcm_elem(0x0020, 0x0011, 'IS', '1'),
        _dcm_elem(0x0020, 0x0013, 'IS', '12'),
        _dcm_elem(0x0020, 0x0032, 'DS', '-250\\-250\\-120.0'),
        _dcm_elem(0x0020, 0x0037, 'DS', '1\\0\\0\\0\\1\\0'),
        _dcm_elem(0x0020, 0x0052, 'UI', '1.2.826.0.1.3680043.8.498.3001'),
        _dcm_elem(0x0020, 0x1041, 'DS', '-120.0'),
        _dcm_u16(0x0028, 0x0002, 'US', 1),
        _dcm_elem(0x0028, 0x0004, 'CS', 'MONOCHROME2'),
        _dcm_u16(0x0028, 0x0010, 'US', H),
        _dcm_u16(0x0028, 0x0011, 'US', W),
        _dcm_elem(0x0028, 0x0030, 'DS', '0.68\\0.68'),
        _dcm_u16(0x0028, 0x0100, 'US', 16),
        _dcm_u16(0x0028, 0x0101, 'US', 16),
        _dcm_u16(0x0028, 0x0102, 'US', 15),
        _dcm_u16(0x0028, 0x0103, 'US', 1),
        _dcm_elem(0x0028, 0x1050, 'DS', '40'),
        _dcm_elem(0x0028, 0x1051, 'DS', '400'),
        _dcm_elem(0x0028, 0x1052, 'DS', '0'),
        _dcm_elem(0x0028, 0x1053, 'DS', '1'),
        _dcm_elem(0x0028, 0x1054, 'LO', 'HU'),
        _dcm_elem(0x7FE0, 0x0010, 'OW', pixel_bytes),
    ])
    meta = b''.join([
        _dcm_elem(0x0002, 0x0001, 'OB', b'\x00\x01'),
        _dcm_elem(0x0002, 0x0002, 'UI', sop_class),
        _dcm_elem(0x0002, 0x0003, 'UI', sop_inst),
        _dcm_elem(0x0002, 0x0010, 'UI', ts_uid),
        _dcm_elem(0x0002, 0x0012, 'UI', '1.2.826.0.1.3680043.8.498.9'),
        _dcm_elem(0x0002, 0x0013, 'SH', 'ASTRO_1.0'),
    ])
    meta_len = _dcm_u16(0x0002, 0x0000, 'UL', len(meta)) if False else _dcm_elem(0x0002, 0x0000, 'UL', struct.pack('<I', len(meta)))
    (OUT / '胸部CT.dcm').write_bytes(b'\x00' * 128 + b'DICM' + meta_len + meta + ds)
    log('DICOM HU range', int(px.min()), int(px.max()))


# ------------------------------------------------------------------ NIfTI
def make_nifti():
    X, Y, Z = 64, 64, 24
    cube = np.zeros((Z, Y, X), np.float32)
    zz, yy, xx = np.mgrid[0:Z, 0:Y, 0:X].astype(np.float32)
    cx, cy, cz = (X - 1) / 2.0, (Y - 1) / 2.0, (Z - 1) / 2.0
    # 颅脑轮廓椭球
    brain = ((xx - cx) / 25.0) ** 2 + ((yy - cy) / 27.0) ** 2 + ((zz - cz) / 10.5) ** 2
    inside = brain < 1.0
    cube[inside] = 520.0
    # 灰白质分层
    wm = ((xx - cx) / 16.0) ** 2 + ((yy - cy - 1) / 18.0) ** 2 + ((zz - cz) / 6.5) ** 2 < 1.0
    cube[wm] = 760.0
    # 脑室系统（低信号）
    for sx in (-1, 1):
        vent = ((xx - (cx + sx * 5.5)) / 3.2) ** 2 + ((yy - (cy - 1.5)) / 10.5) ** 2 + ((zz - cz) / 4.2) ** 2 < 1.0
        cube[vent] = 190.0
    # 第三脑室与中脑导水管
    cube[((xx - cx) / 1.4) ** 2 + ((yy - 0.5) / 7.0) ** 2 + ((zz - cz) / 3.0) ** 2 < 1.0] = 170.0
    # 皮层脑沟纹理（径向起伏）
    ang = np.arctan2(yy - cy, xx - cx)
    gyrus = 0.5 + 0.5 * np.sin(ang * 9 + zz * 0.6)
    cortex = inside & ~wm & (brain > 0.72)
    cube[cortex] = 530.0 + 110.0 * gyrus[cortex]
    # 小脑与脑干
    cube[((xx - cx) / 13.0) ** 2 + ((yy - 43) / 12.0) ** 2 + ((zz - cz + 2) / 5.0) ** 2 < 1.0] = 650.0
    cube[((xx - cx) / 4.2) ** 2 + ((yy - 40) / 12.0) ** 2 + ((zz - cz + 1) / 4.0) ** 2 < 1.0] = 610.0
    # 头皮与皮下脂肪高信号
    scalp = (brain >= 1.0) & (brain < 1.16)
    cube[scalp] = 860.0
    cube[(brain >= 1.16) & (brain < 1.23)] = 120.0
    rng = np.random.default_rng(20261231)
    cube = cube + rng.normal(0, 18, cube.shape).astype(np.float32) * inside
    cube = np.clip(cube, 0, 1400)
    data = np.rint(cube).astype('<i2')

    hdr = bytearray(348)
    struct.pack_into('<i', hdr, 0, 348)          # sizeof_hdr
    struct.pack_into('<8h', hdr, 40, 3, X, Y, Z, 1, 1, 1, 1)  # dim
    struct.pack_into('<h', hdr, 70, 4)            # datatype INT16
    struct.pack_into('<h', hdr, 72, 16)           # bitpix
    struct.pack_into('<8f', hdr, 76, 1.0, 1.0, 1.0, 2.0, 0.0, 0.0, 0.0, 0.0)  # pixdim
    struct.pack_into('<f', hdr, 108, 352.0)       # vox_offset
    struct.pack_into('<f', hdr, 112, 1.0)         # scl_slope
    struct.pack_into('<f', hdr, 116, 0.0)         # scl_inter
    struct.pack_into('<h', hdr, 120, 0)           # slice_end
    hdr[123] = 2                                  # xyzt_units = mm
    struct.pack_into('<f', hdr, 124, 1400.0)      # cal_max
    struct.pack_into('<f', hdr, 128, 0.0)         # cal_min
    descrip = b'AstroRead synthetic brain MRI phantom (T1-like)'
    hdr[148:148 + len(descrip)] = descrip
    struct.pack_into('<h', hdr, 252, 1)           # qform_code
    struct.pack_into('<h', hdr, 254, 1)           # sform_code
    struct.pack_into('<4f', hdr, 280, 1.0, 0.0, 0.0, -32.0)   # srow_x
    struct.pack_into('<4f', hdr, 296, 0.0, 1.0, 0.0, -32.0)   # srow_y
    struct.pack_into('<4f', hdr, 312, 0.0, 0.0, 2.0, -24.0)   # srow_z
    hdr[344:348] = b'n+1\x00'
    blob = bytes(hdr) + b'\x00\x00\x00\x00' + data.tobytes()
    (OUT / '脑部核磁.nii').write_bytes(blob)
    with open(OUT / '脑部核磁.nii.gz', 'wb') as rawf:
        with gzip.GzipFile(filename='', mode='wb', fileobj=rawf, mtime=0) as gz:
            gz.write(blob)
    log('NIfTI voxels', X, Y, Z, 'min/max', int(data.min()), int(data.max()))


# ------------------------------------------------------------------ FITS
def _fits_card(key, value=None, comment=None):
    if value is None:
        s = key
    elif isinstance(value, str):
        v = "'" + value.replace("'", "''") + "'"
        s = f'{key:<8}= {v:<20}'
    elif isinstance(value, bool):
        s = f'{key:<8}= {("T" if value else "F"):>20}'
    else:
        s = f'{key:<8}= {value:>20}'
    if comment:
        s += ' / ' + comment
    return s[:80].ljust(80).encode('ascii')


def make_fits():
    H = W = 256
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    cx, cy = 128.0, 132.0
    rng = np.random.default_rng(20261220)
    # 猎户座大星云合成图像：弥散云气 + 明亮核心 + 暗尘埃带 + 恒星
    img = np.zeros((H, W), np.float32)
    img += 18.0 * np.exp(-(((xx - 115) / 78) ** 2 + ((yy - 120) / 62) ** 2))
    img += 42.0 * np.exp(-(((xx - 138) / 36) ** 2 + ((yy - 142) / 28) ** 2))
    img += 95.0 * np.exp(-(((xx - 132) / 14) ** 2 + ((yy - 136) / 10) ** 2))
    # 倾斜的“鱼嘴”暗尘埃带
    band = (yy - 130) - 0.55 * (xx - 128)
    img *= 1.0 - 0.78 * np.exp(-(band / 9.5) ** 2) * np.exp(-(((xx - 120) / 68) ** 2))
    # 丝状结构
    for k in range(8):
        a = rng.uniform(0, math.pi * 2)
        ex, ey = rng.uniform(85, 175), rng.uniform(85, 180)
        dx, dy = xx - ex, yy - ey
        u = dx * math.cos(a) + dy * math.sin(a)
        v = -dx * math.sin(a) + dy * math.cos(a)
        img += rng.uniform(6, 22) * np.exp(-(v / 2.2) ** 2) * np.exp(-(u / rng.uniform(18, 42)) ** 2)
    # 恒星点源
    stars = [(52, 48, 260), (72, 180, 210), (190, 64, 340), (206, 170, 180), (150, 206, 240), (36, 112, 150), (132, 136, 900)]
    for sx, sy, amp in stars:
        img += amp * np.exp(-(((xx - sx) ** 2 + (yy - sy) ** 2) / (2 * 1.25 ** 2)))
        img += amp * 0.10 * np.exp(-(((xx - sx) ** 2 + (yy - sy) ** 2) / (2 * 5.5 ** 2)))
    img += rng.normal(0, 1.8, (H, W)).astype(np.float32) + 3.0
    img = np.clip(img, 0, 65535).astype('>f4')

    cards = [
        _fits_card('SIMPLE', True, 'conforms to FITS standard'),
        _fits_card('BITPIX', -32, '32-bit IEEE float'),
        _fits_card('NAXIS', 2, 'number of data axes'),
        _fits_card('NAXIS1', W, 'width in pixels'),
        _fits_card('NAXIS2', H, 'height in pixels'),
        _fits_card('EXTEND', True, 'may contain extensions'),
        _fits_card('BUNIT', 'MJy/sr', 'surface brightness unit'),
        _fits_card('BSCALE', 1.0, 'physical = BZERO + BSCALE * array'),
        _fits_card('BZERO', 0.0, 'offset'),
        _fits_card('OBJECT', 'M42 Orion Nebula', 'target object'),
        _fits_card('TELESCOP', 'AstroRead Sim 0.6m', 'simulated telescope'),
        _fits_card('INSTRUME', 'SYNTH-CAM', 'synthetic wide-field imager'),
        _fits_card('OBSERVER', 'AstroRead Sample Generator', 'creator'),
        _fits_card('EXPTIME', 120.0, 'exposure time in seconds'),
        _fits_card('DATE-OBS', '2026-12-20T21:30:00', 'UTC observation start'),
        _fits_card('FILTER', 'H-alpha + [SII]', 'composite narrowband'),
        _fits_card('RA', 83.82208, 'right ascension (deg, J2000)'),
        _fits_card('DEC', -5.39111, 'declination (deg, J2000)'),
        _fits_card('EQUINOX', 2000.0, 'equinox of coordinates'),
        _fits_card('ORIGIN', 'AstroRead', 'institution'),
        _fits_card('COMMENT', None),
    ]
    cards[20] = b'COMMENT Synthetic Orion Nebula image for AstroRead offline FITS viewer'.ljust(80)
    cards.append(b'HISTORY Generated 2026-12-31 by scripts/make_industry_samples.py'.ljust(80))
    cards.append(b'END'.ljust(80))
    hdr = b''.join(cards)
    hdr += b' ' * ((2880 - len(hdr) % 2880) % 2880)
    data = img.tobytes()
    data += b'\x00' * ((2880 - len(data) % 2880) % 2880)
    (OUT / '猎户星云.fits').write_bytes(hdr + data)
    log('FITS max', float(img.max()))


# ------------------------------------------------------------------ 分子 SDF
def _sdf_record(title, atoms, bonds, props, comment='AstroRead 3D'):
    lines = [title, '  AstroRead 3D', comment or '', f'{len(atoms):3d}{len(bonds):3d}  0  0  0  0  0  0  0  0999 V2000']
    for (el, x, y, z) in atoms:
        lines.append(f'{x:10.4f}{y:10.4f}{z:10.4f} {el:<3} 0  0  0  0  0  0  0  0  0  0  0  0')
    for (a, b, order) in bonds:
        lines.append(f'{a + 1:3d}{b + 1:3d}{order:3d}  0  0  0  0')
    lines.append('M  END')
    for k, v in props:
        lines.append(f'> <{k}>')
        lines.append(str(v))
        lines.append('')
    lines.append('$$$$')
    return '\n'.join(lines)


def _ring_atoms(cx=0.0, cy=0.0, r=1.4, z=0.0):
    return [(el, cx + r * math.cos(math.radians(60 * i)), cy + r * math.sin(math.radians(60 * i)), z)
            for i, el in enumerate(['C'] * 6)]


def make_sdf():
    # 阿司匹林（乙酰水杨酸）C9H8O4：21 个原子（9 C / 4 O / 8 H），22 条键
    ring = [(1.4, 0.0), (0.7, 1.212), (-0.7, 1.212), (-1.4, 0.0), (-0.7, -1.212), (0.7, -1.212)]
    at = [('C', x, y, 0.0) for x, y in ring]
    at += [
        ('C', 2.75, 0.00, 0.04),    # 6 羧基 C（连 C1）
        ('O', 3.42, 1.04, -0.05),   # 7 羧基 =O
        ('O', 3.48, -1.04, 0.06),   # 8 羧基 -OH
        ('H', 4.42, -1.04, 0.12),   # 9 羧基 H
        ('O', 1.48, 2.36, 0.02),    # 10 酚氧（连 C2）
        ('C', 0.68, 3.38, -0.06),   # 11 乙酰基羰基 C
        ('O', -0.52, 3.34, -0.12),  # 12 乙酰基 =O
        ('C', 1.38, 4.56, -0.02),   # 13 甲基 C
        ('H', 0.86, 5.42, 0.18),    # 14 甲基 H
        ('H', 2.36, 4.48, 0.26),    # 15 甲基 H
        ('H', 1.58, 4.72, -1.04),   # 16 甲基 H
        ('H', -1.22, 2.14, 0.03),   # 17 C3-H
        ('H', -2.46, 0.00, 0.03),   # 18 C4-H
        ('H', -1.22, -2.14, 0.03),  # 19 C5-H
        ('H', 1.22, -2.14, 0.03),   # 20 C6-H
    ]
    bonds = [(0, 1, 2), (1, 2, 1), (2, 3, 2), (3, 4, 1), (4, 5, 2), (5, 0, 1),
             (0, 6, 1), (6, 7, 2), (6, 8, 1), (8, 9, 1),
             (1, 10, 1), (10, 11, 1), (11, 12, 2), (11, 13, 1),
             (13, 14, 1), (13, 15, 1), (13, 16, 1),
             (2, 17, 1), (3, 18, 1), (4, 19, 1), (5, 20, 1)]
    aspirin = _sdf_record('Aspirin (Acetylsalicylic acid)', at, bonds,
                          [('NAME', '阿司匹林（乙酰水杨酸）'), ('FORMULA', 'C9H8O4'), ('MW', '180.16'),
                           ('CAS', '50-78-2'), ('CATEGORY', '解热镇痛 / 抗血小板')])

    # 对乙酰氨基酚（扑热息痛）C8H9NO2：20 个原子（8 C / 2 O / 1 N / 9 H），20 条键
    at2 = [('C', x, y, 0.0) for x, y in ring]
    at2 += [
        ('O', 2.72, 0.16, 0.02),    # 6 酚氧（连 C1）
        ('H', 3.60, 0.76, 0.08),    # 7 酚羟基 H
        ('N', -2.42, 0.06, 0.0),    # 8 酰胺 N（连 C4）
        ('H', -2.92, 0.94, 0.06),   # 9 N-H
        ('C', -3.06, -1.04, 0.0),   # 10 乙酰基羰基 C
        ('O', -4.26, -1.04, -0.04), # 11 羰基 =O
        ('C', -2.30, -2.26, 0.04),  # 12 甲基 C
        ('H', -2.94, -3.10, 0.14),  # 13 甲基 H
        ('H', -1.32, -2.40, 0.08),  # 14 甲基 H
        ('H', -2.36, -2.18, -0.92), # 15 甲基 H
        ('H', 1.22, 2.14, 0.03),    # 16 C2-H
        ('H', -1.22, 2.14, 0.03),   # 17 C3-H
        ('H', -1.22, -2.14, 0.03),  # 18 C5-H
        ('H', 1.22, -2.14, 0.03),   # 19 C6-H
    ]
    bonds2 = [(0, 1, 2), (1, 2, 1), (2, 3, 2), (3, 4, 1), (4, 5, 2), (5, 0, 1),
              (0, 6, 1), (6, 7, 1),
              (3, 8, 1), (8, 9, 1),
              (8, 10, 1), (10, 11, 2), (10, 12, 1),
              (12, 13, 1), (12, 14, 1), (12, 15, 1),
              (1, 16, 1), (2, 17, 1), (4, 18, 1), (5, 19, 1)]
    paracetamol = _sdf_record('Paracetamol (Acetaminophen)', at2, bonds2,
                              [('NAME', '对乙酰氨基酚（扑热息痛）'), ('FORMULA', 'C8H9NO2'), ('MW', '151.16'),
                               ('CAS', '103-90-2'), ('CATEGORY', '解热镇痛')])
    (OUT / '常用药物.sdf').write_text(aspirin + '\n' + paracetamol + '\n', encoding='utf-8')
    log('SDF atoms/bonds', len(at), len(bonds), '|', len(at2), len(bonds2))


# ------------------------------------------------------------------ PDB
def make_pdb():
    dest = OUT / '蛋白质示例.pdb'
    # 优先使用真实 1CRN 结构（crambin，46 残基，327 个原子，1.5 Å）
    for url in ('https://files.rcsb.org/download/1CRN.pdb',):
        try:
            req = urllib.request.Request(url, headers={'User-Agent': 'AstroRead sample generator'})
            with urllib.request.urlopen(req, timeout=15) as r:
                raw = r.read()
            if b'ATOM' in raw and len(raw) > 10000:
                dest.write_bytes(raw)
                log('PDB 使用真实 1CRN：', len(raw), 'bytes')
                return
        except Exception as e:
            log('PDB 下载失败：', e)
    # 回退：合成一段理想 α 螺旋多肽（10 个丙氨酸残基，骨架 + CB）
    lines = ['HEADER    SYNTHETIC PEPTIDE ALPHA HELIX              31-DEC-26   ASTRO1',
             'TITLE     ASTRODEAD SYNTHETIC ALANINE HELIX SAMPLE',
             'REMARK   2 RESOLUTION.    1.60 ANGSTROMS.']
    atom_no = 1
    for res in range(1, 11):
        t = (res - 1) * 100.0
        rad = math.radians(t)
        base_x = 2.3 * math.cos(rad)
        base_y = 2.3 * math.sin(rad)
        base_z = 1.5 * res
        atoms = [
            ('N', base_x - 0.9 * math.cos(rad), base_y - 0.9 * math.sin(rad), base_z - 0.35, 'N'),
            ('CA', base_x, base_y, base_z, 'C'),
            ('C', base_x + 0.9 * math.cos(rad + 0.5), base_y + 0.9 * math.sin(rad + 0.5), base_z + 0.35, 'C'),
            ('O', base_x + 1.2 * math.cos(rad + 0.5), base_y + 1.2 * math.sin(rad + 0.5), base_z + 0.95, 'O'),
            ('CB', base_x + 1.1 * math.cos(rad), base_y + 1.1 * math.sin(rad), base_z - 0.6, 'C'),
        ]
        for name, x, y, z, el in atoms:
            lines.append(f'ATOM  {atom_no:5d}  {name:<3} ALA A{res:4d}    {x:8.3f}{y:8.3f}{z:8.3f}  1.00 18.50           {el}')
            atom_no += 1
    lines += ['TER', 'END']
    dest.write_text('\n'.join(lines) + '\n', encoding='utf-8')
    log('PDB 使用合成多肽')


# ------------------------------------------------------------------ G-code
def make_gcode():
    lines = [
        '; AstroRead G-code sample: five-point star badge',
        '; Units: mm, absolute positioning, 12 layers × 0.2 mm',
        '; Generated 2026-12-31 for offline preview verification',
        'G21 ; millimeters',
        'G90 ; absolute coordinates',
        'M82 ; absolute extruder',
        'G28 ; home all axes (preview only)',
    ]
    cx, cy = 50.0, 50.0
    layers = 12
    outer_r, inner_r = 18.0, 7.6
    inner_outer_r, inner_inner_r = 10.5, 4.4
    centers = [(cx + 0.0, cy + 0.0)]

    def star_points(c, r_out, r_in):
        pts = []
        for i in range(10):
            a = -math.pi / 2 + i * math.pi / 5
            r = r_out if i % 2 == 0 else r_in
            pts.append((c[0] + r * math.cos(a), c[1] + r * math.sin(a)))
        return pts

    outer = star_points((cx, cy), outer_r, inner_r)
    inner = star_points((cx, cy), inner_outer_r, inner_inner_r)
    for li in range(layers):
        z = round(0.2 + li * 0.2, 2)
        lines.append(f';LAYER:{li} Z={z:.2f}')
        lines.append('G0 Z5.0 F3000 ; safe height')
        # 外五角星轮廓
        x0, y0 = outer[0]
        lines.append(f'G0 X{x0:.3f} Y{y0:.3f} F6000')
        lines.append(f'G0 Z{z:.2f} F1200')
        for (x, y) in outer[1:] + outer[:1]:
            lines.append(f'G1 X{x:.3f} Y{y:.3f} F1200')
        lines.append('G0 Z5.0 F3000')
        # 内五角星镂空
        x0, y0 = inner[0]
        lines.append(f'G0 X{x0:.3f} Y{y0:.3f} F6000')
        lines.append(f'G0 Z{z:.2f} F1200')
        for (x, y) in inner[1:] + inner[:1]:
            lines.append(f'G1 X{x:.3f} Y{y:.3f} F900')
        lines.append('G0 Z5.0 F3000')
        # 每两层加一圈小圆孔描边（G2 整圆）与一段 G3 半圆，验证圆弧插补
        if li % 2 == 0:
            lines.append('G0 X53.500 Y45.000 F6000')
            lines.append(f'G0 Z{z:.2f} F1200')
            lines.append('G2 X53.500 Y45.000 I-1.500 J0.000 F1200 ; clockwise full circle r=1.5')
            lines.append('G0 Z5.0 F3000')
        if li == 3:
            lines.append('G0 X30.000 Y20.000 F6000')
            lines.append(f'G0 Z{z:.2f} F1200')
            lines.append('G3 X40.000 Y20.000 I5.000 J0.000 F1000 ; ccw semicircle r=5')
            lines.append('G0 Z5.0 F3000')
    lines += ['G0 Z20.0 F3000 ; lift nozzle', 'M84 ; disable motors', '; end of sample', '']
    (OUT / '星形徽章.gcode').write_text('\n'.join(lines), encoding='utf-8')
    log('G-code lines', len(lines))


# ------------------------------------------------------------------ PCB
def _gxy(x, y):
    return f'X{int(round(x * 1e6))}Y{int(round(y * 1e6))}'


def make_pcb():
    # 开发板 60 × 40 mm，原点在左下角
    # ---- 顶层铜箔 GTL
    g = ['G04 AstroRead dev board - Top Copper (mm) *',
         '%FSLAX46Y46*%', '%MOMM*%',
         '%ADD10C,0.800000*%', '%ADD11C,1.600000*%', '%ADD12R,2.400000X1.600000*%',
         '%ADD13C,0.350000*%', '%ADD14R,3.200000X2.400000*%',
         'D10*', 'G01*']
    # 铜皮铺设区域（G36/G37）
    g += ['G36*',
          f'{_gxy(2, 31)}D02*', f'{_gxy(16, 31)}D01*', f'{_gxy(16, 37)}D01*', f'{_gxy(2, 37)}D01*', f'{_gxy(2, 31)}D01*',
          'G37*']
    # 走线：主控到排针/模块
    traces = [
        [(10, 10), (22, 10), (26, 14), (36, 14), (40, 10), (50, 10)],
        [(10, 14), (20, 14), (24, 18), (36, 18), (42, 22), (52, 22)],
        [(10, 18), (18, 18), (18, 26), (30, 26)],
        [(10, 22), (16, 22), (16, 30), (24, 30)],
        [(22, 10), (22, 4), (46, 4), (50, 8)],
        [(36, 14), (36, 8), (40, 8), (40, 4)],
        [(30, 26), (44, 26), (46, 24), (54, 24)],
        [(24, 30), (40, 30), (44, 26)],
        [(46, 34), (54, 34), (56, 32), (56, 26)],
        [(6, 34), (12, 34), (16, 30)],
    ]
    for tr in traces:
        g.append(f'{_gxy(*tr[0])}D02*')
        for (x, y) in tr[1:]:
            g.append(f'{_gxy(x, y)}D01*')
    # 一段顺时针圆弧走线（G02）
    g += ['G75*',
          f'{_gxy(50, 16)}D02*',
          f'G02 {_gxy(56, 10)}I0.000000J-6000000D01*',
          f'G01*']
    # 贴片焊盘（主控芯片 U1 四周 8 个引脚焊盘）
    g.append('D12*')
    for i in range(8):
        x = 31.0 + (i % 4) * 3.2
        y = 13.0 if i < 4 else 27.0
        g.append(f'{_gxy(x, y)}D03*')
        g.append(f'{_gxy(x, y + 1.8 if i < 4 else y - 1.8)}D03*')
    # 通孔焊盘与测试点
    g.append('D11*')
    for (x, y) in [(10, 10), (10, 14), (10, 18), (10, 22), (50, 10), (52, 22), (54, 24),
                   (30, 26), (40, 30), (56, 26), (56, 32), (6, 34), (12, 34), (22, 22), (26, 32), (44, 6)]:
        g.append(f'{_gxy(x, y)}D03*')
    # 定位孔焊盘（大矩形）
    g.append('D14*')
    g.append(f'{_gxy(30, 20)}D03*')
    # 过孔
    g.append('D13*')
    for (x, y) in [(18, 12), (28, 16), (38, 20), (44, 12), (26, 24), (48, 18), (34, 28), (20, 28)]:
        g.append(f'{_gxy(x, y)}D03*')
    g.append('M02*')
    (OUT / '开发板.gtl').write_text('\n'.join(g) + '\n', encoding='utf-8')

    # ---- 底层铜箔 GBL
    b = ['G04 AstroRead dev board - Bottom Copper *', '%FSLAX46Y46*%', '%MOMM*%',
         '%ADD20C,0.700000*%', '%ADD21C,1.500000*%', '%ADD22C,0.400000*%',
         'D20*', 'G01*']
    for y in (6, 10, 34):
        b += [f'{_gxy(4, y)}D02*', f'{_gxy(54, y)}D01*']
    for x in (8, 24, 42, 52):
        b += [f'{_gxy(x, 4)}D02*', f'{_gxy(x, 36)}D01*']
    b += ['D21*']
    for (x, y) in [(8, 6), (52, 6), (8, 34), (54, 34), (4, 20), (52, 10), (40, 4), (24, 34), (16, 4), (44, 36)]:
        b.append(f'{_gxy(x, y)}D03*')
    b += ['D22*']
    for (x, y) in [(12, 6), (16, 6), (20, 6), (28, 10), (36, 10), (46, 34), (50, 34), (20, 34), (30, 34)]:
        b.append(f'{_gxy(x, y)}D03*')
    b.append('M02*')
    (OUT / '开发板.gbl').write_text('\n'.join(b) + '\n', encoding='utf-8')

    # ---- 顶层阻焊 GTS
    s = ['G04 AstroRead dev board - Top Solder Mask *', '%FSLAX46Y46*%', '%MOMM*%',
         '%ADD30C,1.800000*%', '%ADD31R,2.600000X1.800000*%', '%ADD32R,3.400000X2.600000*%',
         'D31*']
    for i in range(8):
        x = 33.5 + (i % 4) * 3.2
        y = 13.0 if i < 4 else 27.0
        s.append(f'{_gxy(x, y)}D03*')
    s += ['D30*']
    for (x, y) in [(10, 10), (10, 14), (10, 18), (10, 22), (50, 10), (52, 22), (54, 24),
                   (30, 26), (40, 30), (56, 26), (56, 32), (6, 34), (12, 34)]:
        s.append(f'{_gxy(x, y)}D03*')
    s += ['D32*', f'{_gxy(30, 20)}D03*', 'M02*']
    (OUT / '开发板.gts').write_text('\n'.join(s) + '\n', encoding='utf-8')

    # ---- 顶层丝印 GTO
    t = ['G04 AstroRead dev board - Top Silkscreen *', '%FSLAX46Y46*%', '%MOMM*%',
         '%ADD40C,0.250000*%', '%ADD41C,1.200000*%', 'D40*', 'G01*']
    def rect(x0, y0, x1, y1):
        return [f'{_gxy(x0, y0)}D02*', f'{_gxy(x1, y0)}D01*', f'{_gxy(x1, y1)}D01*', f'{_gxy(x0, y1)}D01*', f'{_gxy(x0, y0)}D01*']
    # 主控芯片外框、电源模块外框、USB 接口外框
    t += rect(30.2, 12.2, 31.0, 28.8)
    t += rect(42.2, 12.0, 45.8, 28.0)
    t += rect(50.5, 8.5, 58.0, 11.5)
    t += rect(2.5, 31.0, 15.5, 37.0)
    # 板名标识线（简化“A”形）
    t += [f'{_gxy(5, 26.0)}D02*', f'{_gxy(7.5, 29.0)}D01*', f'{_gxy(10, 26.0)}D01*',
          f'{_gxy(6.2, 27.5)}D02*', f'{_gxy(8.8, 27.5)}D01*']
    # 排针丝印分隔线
    for x in (12.0, 16.0, 20.0, 24.0):
        t += [f'{_gxy(x, 2.6)}D02*', f'{_gxy(x, 3.4)}D01*']
    # 安装孔标识圆（用粗线圆弧模拟）
    t += ['D41*', f'{_gxy(3.0, 3.0)}D03*', f'{_gxy(57.0, 3.0)}D03*', f'{_gxy(57.0, 37.0)}D03*', f'{_gxy(3.0, 37.0)}D03*']
    t.append('M02*')
    (OUT / '开发板.gto').write_text('\n'.join(t) + '\n', encoding='utf-8')

    # ---- 板框 GKO（圆角矩形，四角圆弧 G02）
    k = ['G04 AstroRead dev board - Board Outline / Keepout *', '%FSLAX46Y46*%', '%MOMM*%',
         '%ADD50C,0.200000*%', 'D50*', 'G75*', 'G01*']
    r = 2.0
    k += [f'{_gxy(r, 0)}D02*',
          f'{_gxy(60 - r, 0)}D01*',
          f'G02 {_gxy(60, r)}I0.000000J2000000D01*',
          f'G01 {_gxy(60, 40 - r)}D01*',
          f'G02 {_gxy(60 - r, 40)}I-2000000J0.000000D01*',
          f'G01 {_gxy(r, 40)}D01*',
          f'G02 {_gxy(0, 40 - r)}I0.000000J-2000000D01*',
          f'G01 {_gxy(0, r)}D01*',
          f'G02 {_gxy(r, 0)}I2000000J0.000000D01*',
          'G01*', 'M02*']
    (OUT / '开发板.gko').write_text('\n'.join(k) + '\n', encoding='utf-8')

    # ---- Excellon 钻孔
    d = ['M48', '; EXCELLON DRILL FILE - AstroRead dev board', 'METRIC,TZ', 'FMAT,2',
         'T1C0.800', 'T2C1.200', 'T3C2.000', 'T4C3.200', '%', 'G90', 'G05', 'T1']
    holes1 = [(10, 10), (10, 14), (10, 18), (10, 22), (50, 10), (52, 22), (54, 24), (30, 26), (40, 30), (56, 26), (56, 32), (6, 34), (12, 34)]
    for x, y in holes1:
        d.append(f'X{x:.3f}Y{y:.3f}')
    d.append('T2')
    for x, y in [(8, 6), (52, 6), (8, 34), (54, 34), (4, 20), (52, 10), (40, 4), (24, 34), (16, 4), (44, 36)]:
        d.append(f'X{x:.3f}Y{y:.3f}')
    d.append('T3')
    for x, y in [(3, 3), (57, 3), (57, 37), (3, 37)]:
        d.append(f'X{x:.3f}Y{y:.3f}')
    d.append('T4')
    d.append('X30.000Y20.000')
    d.append('M30')
    (OUT / '开发板.drl').write_text('\n'.join(d) + '\n', encoding='utf-8')
    log('PCB layers', 6)


# ------------------------------------------------------------------ IFC
def make_ifc():
    L = []
    L.append("ISO-10303-21;")
    L.append("HEADER;")
    L.append("FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');")
    L.append("FILE_NAME('示例办公楼.ifc','2026-12-31T10:00:00',('星阅建筑设计工作室'),('AstroRead Samples'),'IFC4','AstroRead 0.10','');")
    L.append("FILE_SCHEMA(('IFC4'));")
    L.append("ENDSEC;")
    L.append("DATA;")
    eid = 1000

    def add(text):
        nonlocal eid
        eid += 1
        L.append(f'#{eid}={text};')
        return eid

    def gid(n):
        return f'0AstroRead-IFC4-{n:06d}'

    proj = add(f"IFCPROJECT('{gid(1)}',$,'星阅办公楼',$, '办公楼建筑信息模型示例',$, '星阅办公楼',$, ())")
    add("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)")
    add("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)")
    add("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)")
    site = add(f"IFCSITE('{gid(2)}',$,'星阅园区',$,$,$,$,$,$,$)")
    bldg = add(f"IFCBUILDING('{gid(3)}',$,'办公楼 A 座',$,$,$,$,$,$,$)")
    add(f"IFCRELAGGREGATES('{gid(4)}',$,$,$,#{proj},(#{site}))")
    add(f"IFCRELAGGREGATES('{gid(5)}',$,$,$,#{site},(#{bldg}))")
    storeys = []
    for i, (nm, elev) in enumerate([('一层', 0.0), ('二层', 3.6), ('三层', 7.2)]):
        storeys.append(add(f"IFCBUILDINGSTOREY('{gid(10 + i)}',$,'{nm}',$,$,$,$,$,.ELEMENT.,{elev:.1f})"))
        add(f"IFCRELAGGREGATES('{gid(20 + i)}',$,$,$,#{bldg},(#{storeys[-1]}))")
    # 空间（每层 2 间 = 6 间）
    spaces = []
    for i, nm in enumerate(['101 会议室', '102 开放办公区', '201 测绘实训室', '202 智慧教室', '301 研发中心', '302 档案资料室']):
        sp = add(f"IFCSPACE('{gid(30 + i)}',$,'{nm}',$,$,$,$,$,.ELEMENT.,$,$)")
        spaces.append(sp)
        add(f"IFCRELAGGREGATES('{gid(40 + i)}',$,$,$,#{storeys[i // 2]},(#{sp}))")
    # 建筑构件
    walls = ['外墙-北', '外墙-南', '内隔墙-会议区', '内隔墙-办公区', '防火墙-楼梯间', '外墙-东侧', '外墙-西侧']
    for i, nm in enumerate(walls):
        w = add(f"IFCWALL('{gid(50 + i)}',$,'{nm}',$,$,$,$,$,.STANDARD.)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(60 + i)}',$,$,$,(#{w}),#{storeys[i % 3]})")
    slabs = []
    for i, nm in enumerate(['一层楼板', '二层楼板', '三层楼板', '屋面屋面板']):
        slabs.append(add(f"IFCSLAB('{gid(70 + i)}',$,'{nm}',$,$,$,$,.FLOOR.)"))
    for i, nm in enumerate(['结构柱 KZ-1', '结构柱 KZ-2', '结构柱 KZ-3', '结构柱 KZ-4', '结构柱 KZ-5', '结构柱 KZ-6']):
        c = add(f"IFCCOLUMN('{gid(80 + i)}',$,'{nm}',$,$,$,$,$,.COLUMN.)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(90 + i)}',$,$,$,(#{c}),#{storeys[i % 3]})")
    for i, nm in enumerate(['主梁 KL-1', '次梁 L-2', '主梁 KL-3', '连廊钢梁 GL-4']):
        b = add(f"IFCBEAM('{gid(100 + i)}',$,'{nm}',$,$,$,$,$,.BEAM.)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(105 + i)}',$,$,$,(#{b}),#{storeys[i % 3]})")
    for i, nm in enumerate(['一层大厅双开门 M1021', '会议室门 M0921', '实训室门 M1521', '二层办公室门 M0921', '三层研发中心门 M1221', '屋面检修门 M0821']):
        d = add(f"IFCDOOR('{gid(110 + i)}',$,'{nm}',$,$,$,$,$,$,$,$,$,$)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(120 + i)}',$,$,$,(#{d}),#{storeys[i % 3]})")
    for i, nm in enumerate(['一层落地窗 C2424', '一层会议室窗 C1818', '二层办公区窗 C2424', '二层教室窗 C1818', '三层研发中心窗 C2424', '三层走廊高窗 C1516']):
        w = add(f"IFCWINDOW('{gid(130 + i)}',$,'{nm}',$,$,$,$,$,$,$,$,$,$)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(140 + i)}',$,$,$,(#{w}),#{storeys[i % 3]})")
    for i, nm in enumerate(['给水立管 JL-1', '排水立管 WL-1', '消防喷淋管 ZP-1', '空调冷冻水回水管 CHWR-1']):
        p = add(f"IFCPIPESEGMENT('{gid(150 + i)}',$,'{nm}',$,$,$,$,$,$,$)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(155 + i)}',$,$,$,(#{p}),#{storeys[i % 3]})")
    for i, nm in enumerate(['送风干管 SAD-1', '回风干管 RAD-1', '新风支管 FAD-1']):
        du = add(f"IFCDUCTSEGMENT('{gid(160 + i)}',$,'{nm}',$,$,$,$,$,$,$)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(165 + i)}',$,$,$,(#{du}),#{storeys[i % 3]})")
    for i, nm in enumerate(['风机盘管 FCU-101', '风机盘管 FCU-201', '空调机组 AHU-1', '排风机 EF-301']):
        f = add(f"IFCFLOWTERMINAL('{gid(170 + i)}',$,'{nm}',$,$,$,$,$,$,$)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(175 + i)}',$,$,$,(#{f}),#{storeys[i % 3]})")
    for i, nm in enumerate(['LED 平板灯 L-101', 'LED 平板灯 L-102', '应急照明灯 E-201', '吸顶灯 L-301', '筒灯 L-302', '泛光灯 L-303']):
        l = add(f"IFCLIGHTFIXTURE('{gid(180 + i)}',$,'{nm}',$,$,$,$,$,$,$)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(185 + i)}',$,$,$,(#{l}),#{storeys[i % 3]})")
    for i, nm in enumerate(['会议桌 4.2m', '办公工位 ×24', '测绘仪器柜', '智慧讲台', '研发实验台 ×6', '密集档案柜 ×8', '休息区沙发', '前台接待台']):
        fu = add(f"IFCFURNITURE('{gid(190 + i)}',$,'{nm}',$,$,$,$,$,$)")
        add(f"IFCRELCONTAINEDINSPATIALSTRUCTURE('{gid(200 + i)}',$,$,$,(#{fu}),#{storeys[i % 3]})")
    # 属性集：IFCPROPERTYSINGLEVALUE + IFCPROPERTYSET
    props = [
        ('Pset_WallCommon', [('防火等级', "IFCLABEL('A级')"), ('耐火极限', 'IFCLENGTHMEASURE(2.0)'), ('承重墙', 'IFCBOOLEAN(.T.)'), ('隔声量 Rw', 'IFCINTEGER(52)')]),
        ('Pset_SpaceCommon', [('净高', 'IFCLENGTHMEASURE(3.2)'), ('设计人数', 'IFCINTEGER(40)'), ('有空调', 'IFCBOOLEAN(.T.)')]),
        ('Pset_DoorCommon', [('门宽', 'IFCLENGTHMEASURE(1.0)'), ('防火门', 'IFCBOOLEAN(.F.)'), ('开启方式', "IFCLABEL('平开')")]),
        ('Pset_SlabCommon', [('结构厚度', 'IFCLENGTHMEASURE(0.12)'), ('材质', "IFCLABEL('钢筋混凝土')")]),
    ]
    psets = []
    for pname, kv in props:
        refs = []
        for k, v in kv:
            refs.append(add(f"IFCPROPERTYSINGLEVALUE('{k}',$,{v},$)"))
        psets.append(add(f"IFCPROPERTYSET('{gid(len(psets) + 300)}',$,'{pname}',$,({','.join('#' + str(r) for r in refs)}))"))
    add(f"IFCRELDEFINESBYPROPERTIES('{gid(400)}',$,$,$,(#{walls[0]},#{walls[1]},#{walls[2]}),#{psets[0]})")
    add(f"IFCRELDEFINESBYPROPERTIES('{gid(401)}',$,$,$,({','.join('#' + str(s) for s in spaces[:4])}),#{psets[1]})")
    add(f"IFCRELDEFINESBYPROPERTIES('{gid(402)}',$,$,$,({','.join('#' + str(s) for s in spaces[4:])}),#{psets[2]})")
    add(f"IFCRELDEFINESBYPROPERTIES('{gid(403)}',$,$,$,({','.join('#' + str(s) for s in slabs)}),#{psets[3]})")
    # 几何/放置占位实体（不计入构件分类）
    for i in range(24):
        add(f"IFCCARTESIANPOINT(({i * 2.5:.1f},{i * 1.2:.1f},0.0))")
    for i in range(8):
        add(f"IFCDIRECTION((1.0,0.0,0.0))")
    for i in range(12):
        add(f"IFCLOCALPLACEMENT($,#{eid - 1})")
    for i in range(20):
        add(f"IFCSHAPEREPRESENTATION($,'Body','SweptSolid',())")
    L.append("ENDSEC;")
    L.append("END-ISO-10303-21;")
    (OUT / '示例办公楼.ifc').write_text('\n'.join(L) + '\n', encoding='utf-8')
    log('IFC lines', len(L))


# ------------------------------------------------------------------ STEP
def make_step():
    L = ["ISO-10303-21;", "HEADER;",
         "FILE_DESCRIPTION(('AstroRead mechanical bracket sample'),'2;1');",
         "FILE_NAME('机械支架.step','2026-12-31T10:00:00',('星阅机械设计'),('AstroRead Samples'),'STEP AP214','AstroRead 0.10','');",
         "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));",
         "ENDSEC;", "DATA;"]
    eid = 0

    def add(text):
        nonlocal eid
        eid += 1
        L.append(f'#{eid}={text};')
        return eid

    ac = add("APPLICATION_CONTEXT('automotive design')")
    add(f"APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#{ac})")
    pc = add(f"PRODUCT_CONTEXT('',#{ac},'mechanical')")
    prod = add(f"PRODUCT('BRK-2026-001','机械支架','铝合金 6061-T6 L 型安装支架',(#{pc}))")
    pdf = add(f"PRODUCT_DEFINITION_FORMATION('A','初始设计',#{prod})")
    pdc = add(f"PRODUCT_DEFINITION_CONTEXT('part definition',#{ac},'design')")
    pd = add(f"PRODUCT_DEFINITION('DESIGN','BRK-2026-001 设计模型',#{pdf},#{pdc})")
    prod2 = add(f"PRODUCT('BRK-2026-002','加强筋垫片','304 不锈钢垫片',(#{pc}))")
    pdf2 = add(f"PRODUCT_DEFINITION_FORMATION('A','',#{prod2})")
    add(f"PRODUCT_DEFINITION('DESIGN','BRK-2026-002',#{pdf2},#{pdc})")
    # 几何点：L 型支架包围盒 120 × 80 × 12 mm 的边界关键点
    pts = []
    for x in (0.0, 120.0):
        for y in (0.0, 80.0):
            for z in (0.0, 12.0):
                pts.append((x, y, z))
    for x, y, z in [(20, 20, 0), (100, 20, 0), (20, 60, 0), (100, 60, 0), (20, 20, 12), (100, 20, 12),
                    (20, 60, 12), (100, 60, 12), (60, 40, 0), (60, 40, 12), (0, 40, 6), (120, 40, 6),
                    (40, 0, 6), (80, 0, 6), (40, 80, 6), (80, 80, 6), (60, 10, 6), (60, 70, 6)]:
        pts.append((float(x), float(y), float(z)))
    for p in pts:
        add(f"CARTESIAN_POINT('',({p[0]:.3f},{p[1]:.3f},{p[2]:.3f}))")
    for d in [(1.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0), (-1.0, 0.0, 0.0), (0.0, -1.0, 0.0), (0.7071, 0.7071, 0.0)]:
        add(f"DIRECTION('',({d[0]:.4f},{d[1]:.4f},{d[2]:.4f}))")
    for i in range(6):
        add(f"VECTOR('',#{eid - 5},1.0)")
    for i in range(6):
        add(f"LINE('',#{eid - 11},#{eid - 11})")
    for i in range(4):
        add(f"CIRCLE('',#{eid - 15},4.5)")
    verts = []
    for p in [(0, 0, 0), (120, 0, 0), (120, 80, 0), (0, 80, 0), (0, 0, 12), (120, 0, 12), (120, 80, 12), (0, 80, 12)]:
        verts.append(add(f"VERTEX_POINT('',#{eid + 1})"))
        add(f"CARTESIAN_POINT('',({p[0]:.3f},{p[1]:.3f},{p[2]:.3f}))")
    for i in range(12):
        add(f"EDGE_CURVE('',#{verts[i % 8]},#{verts[(i + 1) % 8]},#{eid},.T.)")
    for i in range(12):
        add(f"ORIENTED_EDGE('',*,*,#{eid - 11},.T.)")
    for i in range(3):
        add(f"EDGE_LOOP('',(#{eid - 3},#{eid - 2},#{eid - 1},#{eid - 4}))")
    for i in range(6):
        add(f"FACE_OUTER_BOUND('',#{eid - 4 + (i % 3)},.T.)")
    for i in range(6):
        add(f"PLANE('',#{eid - 18})")
    faces = []
    for i in range(6):
        faces.append(add(f"ADVANCED_FACE('',(#{eid - 10 + (i % 6)}),#{eid - 6 + (i % 6)},.T.)"))
    shell = add(f"CLOSED_SHELL('',({','.join('#' + str(f) for f in faces)}))")
    add(f"MANIFOLD_SOLID_BREP('支架实体',#{shell})")
    add(f"SHAPE_REPRESENTATION('BRK-2026-001',(),#{eid - 14})")
    L.append("ENDSEC;")
    L.append("END-ISO-10303-21;")
    (OUT / '机械支架.step').write_text('\n'.join(L) + '\n', encoding='utf-8')
    log('STEP lines', len(L))


# ------------------------------------------------------------------ PCAP / PCAPNG
def _mac(s):
    return bytes(int(x, 16) for x in s.split(':'))


def _ip(s):
    return bytes(int(x) for x in s.split('.'))


def _eth(dst, src, etype, payload):
    return _mac(dst) + _mac(src) + struct.pack('!H', etype) + payload


def _ipv4(src, dst, proto, payload, ident=1, ttl=64, flags_frag=0):
    total = 20 + len(payload)
    hdr = struct.pack('!BBHHHBBH4s4s', 0x45, 0, total, ident, flags_frag, ttl, proto, 0, _ip(src), _ip(dst))
    return hdr + payload


def _tcp(sport, dport, seq, ack, flags, payload=b'', win=64240):
    off_flags = (5 << 12) | flags
    hdr = struct.pack('!HHIIHHHH', sport, dport, seq, ack, off_flags, win, 0, 0)
    return hdr + payload


def _udp(sport, dport, payload):
    return struct.pack('!HHHH', sport, dport, 8 + len(payload), 0) + payload


def _dns_name(name):
    out = b''
    for part in name.split('.'):
        out += bytes([len(part)]) + part.encode('ascii')
    return out + b'\x00'


def _dns_query(qid, name, qtype=1):
    return struct.pack('!HHHHHH', qid, 0x0100, 1, 0, 0, 0) + _dns_name(name) + struct.pack('!HH', qtype, 1)


def _dns_response(qid, name, ip='192.168.1.50', ttl=120, qtype=1):
    ans = _dns_name(name) + struct.pack('!HHIH', qtype, 1, ttl, 4) + _ip(ip)
    return (struct.pack('!HHHHHH', qid, 0x8180, 1, 1, 0, 0) + _dns_name(name) +
            struct.pack('!HH', qtype, 1) + ans)


def _tls_record(ctype, ver, handshake_type=None, body=None):
    if handshake_type is not None:
        hs = bytes([handshake_type]) + len(body).to_bytes(3, 'big') + body
        payload = hs
    else:
        payload = body or b''
    return bytes([ctype]) + ver + struct.pack('!H', len(payload)) + payload


def _tls_client_hello():
    body = (b'\x03\x03' + bytes(range(32)) + b'\x20' + bytes(range(32, 64)) +
            b'\x00\x04\x13\x01\x13\x02' + b'\x01\x00' +
            b'\x00\x26' + b'\x00\x00\x00\x16\x00\x14' + b'astroread.local:443'.ljust(20, b'\x00')[0:20] +
            b'\x00\x0b\x00\x02\x01\x00' + b'\x00\x0a\x00\x04\x00\x02\x00\x17')
    return _tls_record(22, b'\x03\x01', 1, body)


def _tls_server_hello():
    body = b'\x03\x03' + bytes(range(100, 132)) + b'\x00' + b'\x13\x01' + b'\x00' + b'\x00\x05' + b'\xff\x01\x00\x01\x00'
    return _tls_record(22, b'\x03\x03', 2, body)


def _http_get(host, path, extra=''):
    return (f'GET {path} HTTP/1.1\r\nHost: {host}\r\nUser-Agent: AstroReadTest/1.0\r\nAccept: */*\r\n{extra}Connection: keep-alive\r\n\r\n').encode('utf-8')


def _http_response(body_len, status='200 OK', ctype='text/html; charset=utf-8'):
    body = '<!doctype html><title>AstroRead LAN</title><h1>OK</h1>'
    return (f'HTTP/1.1 {status}\r\nServer: AstroRead-Test\r\nContent-Type: {ctype}\r\nContent-Length: {len(body)}\r\nConnection: keep-alive\r\n\r\n{body}').encode('utf-8')


def _build_packets():
    """返回 [(timestamp_seconds, raw_ethernet_frame)]"""
    client_mac = '3c:52:82:1a:2b:3c'
    router_mac = '00:11:22:33:44:55'
    server_mac = '02:42:ac:11:00:02'
    cli, gw, srv = '192.168.1.20', '192.168.1.1', '192.168.1.50'
    t0 = 1798766400.0  # 2027-01-01 04:00:00 UTC 附近
    pkts = []
    t = 0.0

    def push(frame, dt=0.02):
        nonlocal t
        t += dt
        pkts.append((t0 + t, frame))

    # ARP 请求/应答
    arp_req = struct.pack('!HHBBH6s4s6s4s', 1, 0x0800, 6, 4, 1, _mac(client_mac), _ip(cli), b'\x00' * 6, _ip(gw))
    push(_eth('ff:ff:ff:ff:ff:ff', client_mac, 0x0806, arp_req), 0.01)
    arp_rep = struct.pack('!HHBBH6s4s6s4s', 1, 0x0800, 6, 4, 2, _mac(router_mac), _ip(gw), _mac(client_mac), _ip(cli))
    push(_eth(client_mac, router_mac, 0x0806, arp_rep), 0.005)

    # DNS 查询/应答（A 记录）
    dq = _dns_query(0x1a2b, 'astroread.local')
    push(_eth(router_mac, client_mac, 0x0800, _ipv4(cli, gw, 17, _udp(53000, 53, dq), 10)), 0.05)
    dr = _dns_response(0x1a2b, 'astroread.local', srv)
    push(_eth(client_mac, router_mac, 0x0800, _ipv4(gw, cli, 17, _udp(53, 53000, dr), 11)), 0.04)
    dq2 = _dns_query(0x1a2c, 'www.astroread.local', 28)
    push(_eth(router_mac, client_mac, 0x0800, _ipv4(cli, gw, 17, _udp(53001, 53, dq2), 12)), 0.03)
    # 对 AAAA 问题，答案长度 16 更标准；此处用通用响应重写 rdata
    dr2 = (struct.pack('!HHHHHH', 0x1a2c, 0x8180, 1, 1, 0, 0) + _dns_name('www.astroread.local') +
           struct.pack('!HHIH', 28, 1, 300, 16) + bytes.fromhex('fe800000000000000000000000000050'))
    push(_eth(client_mac, router_mac, 0x0800, _ipv4(gw, cli, 17, _udp(53, 53001, dr2), 13)), 0.04)

    # TCP 三次握手到 80 端口
    cseq, sseq = 1000, 5000
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(51000, 80, cseq, 0, 0x02), 100)), 0.06)
    push(_eth(client_mac, server_mac, 0x0800, _ipv4(srv, cli, 6, _tcp(80, 51000, sseq, cseq + 1, 0x12), 101)), 0.02)
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(51000, 80, cseq + 1, sseq + 1, 0x10), 102)), 0.02)
    cseq += 1
    # HTTP GET /index.html
    req1 = _http_get('astroread.local', '/index.html')
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(51000, 80, cseq, sseq + 1, 0x18, req1), 103)), 0.10)
    cseq += len(req1)
    resp1 = _http_response(41)
    push(_eth(client_mac, server_mac, 0x0800, _ipv4(srv, cli, 6, _tcp(80, 51000, sseq + 1, cseq, 0x18, resp1), 104)), 0.08)
    sseq += len(resp1)
    # HTTP GET /favicon.ico
    req2 = _http_get('astroread.local', '/favicon.ico')
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(51000, 80, cseq, sseq, 0x18, req2), 105)), 0.09)
    cseq += len(req2)
    resp2 = _http_response(41, '404 Not Found', 'text/plain')
    push(_eth(client_mac, server_mac, 0x0800, _ipv4(srv, cli, 6, _tcp(80, 51000, sseq, cseq, 0x18, resp2), 106)), 0.05)
    sseq += len(resp2)
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(51000, 80, cseq, sseq, 0x10), 107)), 0.02)
    # HTTP 到另一台主机的 POST 请求（增加 HTTP 样本）
    post = ('POST /api/upload HTTP/1.1\r\nHost: 192.168.1.50\r\nContent-Type: application/json\r\nContent-Length: 24\r\n\r\n{"device":"astroread-demo"}').encode('utf-8')
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(51001, 8000, 2000, 1, 0x18, post), 108)), 0.04)

    # ICMP echo request / reply
    echo = struct.pack('!BBHHH', 8, 0, 0, 0x1234, 1) + b'astroread-icmp-ping'
    push(_eth(router_mac, client_mac, 0x0800, _ipv4(cli, srv, 1, echo, 200)), 0.11)
    echo_rep = struct.pack('!BBHHH', 0, 0, 0, 0x1234, 1) + b'astroread-icmp-ping'
    push(_eth(client_mac, router_mac, 0x0800, _ipv4(srv, cli, 1, echo_rep, 201)), 0.02)

    # TLS 1.3 握手与应用数据到 443
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(52000, 443, 7000, 0, 0x02), 300)), 0.20)
    push(_eth(client_mac, server_mac, 0x0800, _ipv4(srv, cli, 6, _tcp(443, 52000, 9000, 7001, 0x12), 301)), 0.02)
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(52000, 443, 7001, 9001, 0x10), 302)), 0.02)
    ch = _tls_client_hello()
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(52000, 443, 7001, 9001, 0x18, ch), 303)), 0.08)
    sh = _tls_server_hello()
    push(_eth(client_mac, server_mac, 0x0800, _ipv4(srv, cli, 6, _tcp(443, 52000, 9001, 7001 + len(ch), 0x18, sh), 304)), 0.06)
    app1 = _tls_record(23, b'\x03\x03', body=b'\x17\x03\x03\x00\x1a' + b'GET / HTTP/1.1\r\nHost: a\r\n\r\n'.ljust(26, b' '))
    push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(52000, 443, 7001 + len(ch), 9001 + len(sh), 0x18, app1), 305)), 0.07)
    app2 = _tls_record(23, b'\x03\x03', body=b'\x17\x03\x03\x00\x24' + bytes(range(36)))
    push(_eth(client_mac, server_mac, 0x0800, _ipv4(srv, cli, 6, _tcp(443, 52000, 9001 + len(sh), 7001 + len(ch) + len(app1), 0x18, app2), 306)), 0.05)
    # 更多通用 TCP 流量（8080 端口）
    for i in range(3):
        push(_eth(server_mac, client_mac, 0x0800, _ipv4(cli, srv, 6, _tcp(53000 + i, 8080, 3000 + i * 100, 1, 0x18, b'hello astroread'), 400 + i)), 0.03)
    return pkts


def make_pcap():
    pkts = _build_packets()
    out = [struct.pack('<IHHiIII', 0xa1b2c3d4, 2, 4, 0, 0, 65535, 1)]
    for ts, frame in pkts:
        sec = int(ts)
        usec = int(round((ts - sec) * 1e6))
        out.append(struct.pack('<IIII', sec, usec, len(frame), len(frame)) + frame)
    (OUT / '局域网抓包.pcap').write_bytes(b''.join(out))

    # ---- pcapng（小端，含 SHB + IDB + EPB，idb 选项 if_tsresol=6 微秒）
    def block(btype, body):
        pad = (4 - len(body) % 4) % 4
        body_p = body + b'\x00' * pad
        total = 12 + len(body_p)
        return struct.pack('<II', btype, total) + body_p + struct.pack('<I', total)

    shb = block(0x0A0D0D0A, struct.pack('<IHHq', 0x1A2B3C4D, 1, 0, -1))
    idb_opts = struct.pack('<HHB3x', 9, 1, 6) + struct.pack('<HH', 0, 0)
    idb = block(1, struct.pack('<HHI', 1, 0, 65535) + idb_opts)
    parts = [shb, idb]
    for ts, frame in pkts:
        ts_us = int(round(ts * 1e6))
        hi = (ts_us >> 32) & 0xFFFFFFFF
        lo = ts_us & 0xFFFFFFFF
        body = struct.pack('<IIIII', 0, hi, lo, len(frame), len(frame)) + frame
        parts.append(block(6, body))
    (OUT / '镜像流量.pcapng').write_bytes(b''.join(parts))
    log('PCAP packets', len(pkts), 'pcapng', len(pkts))


# ------------------------------------------------------------------ EDI
def make_x12():
    isa = ('ISA*00*          *00*          *ZZ*ASTROBUYER     *ZZ*SUPPLIER01     *'
           '261231*1030*U*00401*000000123*0*P*>~')
    segs = [
        isa,
        'GS*PO*ASTROBUYER*SUPPLIER01*20261231*1030*123*X*004010~',
        'ST*850*0001~',
        'BEG*00*SA*PO20261231001**20261231~',
        'REF*DP*研发部~',
        'REF*CO*CTR-2026-088~',
        'DTM*002*20261231~',
        'N1*BY*星阅科技有限公司*92*BUYER001~',
        'N3*鼓楼区示例路 88 号~',
        'N4*福州*福建*350000*CN~',
        'N1*SU*星辰电子元件有限公司*92*SUP001~',
        'N3*高新区科技路 12 号~',
        'N4*深圳*广东*518000*CN~',
        'PO1*1*10*EA*128.50**BP*ASTRO-CHIP-01~',
        'PID*F****主控芯片 STM32 系列~',
        'PO1*2*20*EA*12.80**BP*RES-10K-0603~',
        'PID*F****贴片电阻 10KΩ 0603~',
        'PO1*3*5*EA*560.00**BP*PCB-4LAYER-01~',
        'PID*F****四层开发板 PCB~',
        'CTT*3~',
        'SE*14*0001~',
        'GE*1*123~',
        'IEA*1*000000123~',
    ]
    (OUT / '采购订单.edi').write_bytes(('\n'.join(segs) + '\n').encode('utf-8'))


def make_edifact():
    segs = [
        "UNA:+.? '",
        "UNB+UNOC:3+ASTROBUYER:14+SUPPLIER01:14+261231:1030+REF20261231+++ORDERS'",
        "UNH+MSG0001+ORDERS:D:96A:UN'",
        "BGM+220+PO20261231002+9'",
        "DTM+137:20261231:102'",
        "NAD+BY+星阅科技有限公司+BUYER001::91'",
        "NAD+SU+星辰电子元件有限公司+SUP001::92'",
        "LIN+1++ASTRO-CHIP-02:VP'",
        "IMD+F++:::主控芯片 STM32 系列'",
        "QTY+21:20:PCE'",
        "PRI+AAA:98.60:PCE'",
        "LIN+2++SENSOR-TEMP-01:VP'",
        "IMD+F++:::温湿度传感器模块'",
        "QTY+21:15:PCE'",
        "PRI+AAA:42.00:PCE'",
        "UNS+S'",
        "MOA+79:2602.00'",
        "UNT+17+MSG0001'",
        "UNZ+1+REF20261231'",
    ]
    (OUT / '发货通知.edi').write_bytes(('\n'.join(segs) + '\n').encode('utf-8'))


def main():
    make_ofx()
    make_qif()
    make_mt940()
    make_hl7()
    make_dicom()
    make_nifti()
    make_fits()
    make_sdf()
    make_pdb()
    make_gcode()
    make_pcb()
    make_ifc()
    make_step()
    make_pcap()
    make_x12()
    make_edifact()
    names = ['招行对账单.ofx', '日常记账.qif', '企业流水.mt940', '检验报告.hl7', '胸部CT.dcm',
             '脑部核磁.nii', '脑部核磁.nii.gz', '猎户星云.fits', '常用药物.sdf', '蛋白质示例.pdb',
             '星形徽章.gcode', '开发板.gtl', '开发板.gbl', '开发板.gts', '开发板.gto', '开发板.gko',
             '开发板.drl', '示例办公楼.ifc', '机械支架.step', '局域网抓包.pcap', '镜像流量.pcapng',
             '采购订单.edi', '发货通知.edi']
    for n in names:
        p = OUT / n
        log(f'{n:22s} {p.stat().st_size if p.exists() else 0:>9d} bytes')


if __name__ == '__main__':
    main()
