#!/usr/bin/env python3
"""生成 CAD 与地理测绘格式的自动化验收样本（写入 test-files/，不纳入版本库）。

依赖：
  pip install --user ezdxf pyshp
  DWG 样本取自 LibreDWG 测试数据（若 /tmp/libredwg 存在则复制为 测绘示例.dwg）
"""
import json
import math
import os
import shutil
import struct
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'test-files'
OUT.mkdir(parents=True, exist_ok=True)


def log(*a):
    print(*a)


# ------------------------------------------------------------------ DXF
def make_dxf():
    try:
        import ezdxf
    except Exception as e:
        log('跳过 DXF：缺少 ezdxf', e)
        return
    doc = ezdxf.new('R2010', setup=True)
    doc.header['$INSUNITS'] = 6  # 米
    for name, color in [('控制点', 1), ('道路', 3), ('等高线', 4), ('水系', 5), ('文字', 7), ('图框', 8)]:
        if name not in doc.layers:
            doc.layers.add(name, color=color)
    msp = doc.modelspace()
    pts = {
        'K1': (500102.35, 2650010.28, 45.632),
        'K2': (500158.60, 2650058.74, 46.915),
        'K3': (500214.12, 2650002.51, 44.870),
        'K4': (500262.48, 2650066.09, 48.215),
        'K5': (500321.90, 2650031.42, 47.508),
        'K6': (500378.26, 2650095.11, 50.034),
        'K7': (500431.77, 2650044.63, 48.690),
        'K8': (500486.05, 2650104.27, 51.266),
    }
    for name, (x, y, z) in pts.items():
        msp.add_point((x, y, 0), dxfattribs={'layer': '控制点'})
        msp.add_text(name, dxfattribs={'layer': '文字', 'height': 4.0, 'insert': (x + 3, y + 3)})
    # 道路中心线（多段线）与路缘线
    road = [(500080, 2650020), (500180, 2650042), (500280, 2650072), (500400, 2650088), (500520, 2650115)]
    msp.add_lwpolyline(road, dxfattribs={'layer': '道路'})
    msp.add_lwpolyline([(x, y - 6) for x, y in road], dxfattribs={'layer': '道路'})
    msp.add_lwpolyline([(x, y + 6) for x, y in road], dxfattribs={'layer': '道路'})
    # 等高线（样条拟合后的多段线）
    for i in range(4):
        line = []
        for k in range(40):
            x = 500060 + k * 12
            y = 2650010 + i * 30 + 9 * math.sin(k / 5.0 + i * 0.6)
            line.append((x, y))
        msp.add_lwpolyline(line, dxfattribs={'layer': '等高线'})
    # 水系（多边形）
    msp.add_lwpolyline([(500330, 2649990), (500390, 2649998), (500405, 2650035), (500360, 2650042), (500325, 2650020)], close=True, dxfattribs={'layer': '水系'})
    # 图框
    msp.add_lwpolyline([(499990, 2649940), (500560, 2649940), (500560, 2650180), (499990, 2650180)], close=True, dxfattribs={'layer': '图框'})
    msp.add_text('星阅测绘示例图', dxfattribs={'layer': '文字', 'height': 12.0, 'insert': (500085, 2650140)})
    msp.add_circle((500300, 2650120), 18, dxfattribs={'layer': '图框'})
    doc.saveas(OUT / '测绘示例.dxf')
    log('DXF 完成')


# ------------------------------------------------------------------ DWG
def make_dwg():
    candidates = [
        Path('/tmp/libredwg/test/test-data/example_r14.dwg'),
        Path('/tmp/libredwg/test/test-data/2010/circle.dwg'),
    ]
    for src in candidates:
        if src.exists():
            shutil.copy(src, OUT / '测绘示例.dwg')
            log('DWG 完成 ←', src)
            return
    log('跳过 DWG：未找到 LibreDWG 测试样本')


# ------------------------------------------------------------------ KML / KMZ
KML = '''<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>星阅测绘示例</name>
    <Folder>
      <name>控制点</name>
      <Placemark>
        <name>K1 控制点</name>
        <description>已知控制点，高程 45.632 m</description>
        <ExtendedData>
          <Data name="点号"><value>K1</value></Data>
          <Data name="等级"><value>四等</value></Data>
        </ExtendedData>
        <Point><coordinates>119.296000,26.081000,45.632</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>K2 控制点</name>
        <ExtendedData><Data name="点号"><value>K2</value></Data></ExtendedData>
        <Point><coordinates>119.298200,26.082100,46.915</coordinates></Point>
      </Placemark>
      <Placemark>
        <name>K3 控制点</name>
        <Point><coordinates>119.300500,26.080800,44.870</coordinates></Point>
      </Placemark>
    </Folder>
    <Folder>
      <name>道路</name>
      <Placemark>
        <name>学府路中线</name>
        <LineString><coordinates>119.294000,26.080500,0 119.297000,26.081200,0 119.300500,26.082000,0 119.304000,26.082600,0</coordinates></LineString>
      </Placemark>
      <Placemark>
        <name>滨江步道</name>
        <LineString><coordinates>119.298000,26.080000,0 119.300000,26.080500,0 119.303000,26.080200,0</coordinates></LineString>
      </Placemark>
    </Folder>
    <Folder>
      <name>地块</name>
      <Placemark>
        <name>规划地块 A</name>
        <description>用地性质：教育科研用地</description>
        <Polygon>
          <outerBoundaryIs><LinearRing><coordinates>119.297000,26.082500,0 119.299000,26.082500,0 119.299000,26.083800,0 119.297000,26.083800,0 119.297000,26.082500,0</coordinates></LinearRing></outerBoundaryIs>
        </Polygon>
      </Placemark>
      <Placemark>
        <name>规划地块 B</name>
        <Polygon>
          <outerBoundaryIs><LinearRing><coordinates>119.300000,26.082200,0 119.302500,26.082400,0 119.302800,26.083600,0 119.300500,26.083500,0 119.300000,26.082200,0</coordinates></LinearRing></outerBoundaryIs>
        </Polygon>
      </Placemark>
    </Folder>
  </Document>
</kml>
'''


def make_kml():
    (OUT / '测绘示例.kml').write_text(KML, encoding='utf-8')
    with zipfile.ZipFile(OUT / '测绘示例.kmz', 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('doc.kml', KML)
        z.writestr('files/readme.txt', 'KMZ 样本：仅包含 doc.kml')
    log('KML / KMZ 完成')


# ------------------------------------------------------------------ GPX
GPX = '''<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="AstroRead Sample" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>校园踏勘轨迹</name></metadata>
  <wpt lat="26.081000" lon="119.296000"><ele>45.632</ele><name>K1 控制点</name><desc>起点控制点</desc><time>2026-12-30T09:00:00Z</time></wpt>
  <wpt lat="26.082100" lon="119.298200"><ele>46.915</ele><name>K2 控制点</name><time>2026-12-30T09:05:00Z</time></wpt>
  <wpt lat="26.080800" lon="119.300500"><ele>44.870</ele><name>K3 控制点</name><time>2026-12-30T09:12:00Z</time></wpt>
  <trk>
    <name>上午踏勘轨迹</name>
    <trkseg>
      <trkpt lat="26.080500" lon="119.294000"><ele>44.2</ele></trkpt>
      <trkpt lat="26.081200" lon="119.297000"><ele>45.8</ele></trkpt>
      <trkpt lat="26.082000" lon="119.300500"><ele>46.5</ele></trkpt>
      <trkpt lat="26.082600" lon="119.304000"><ele>47.1</ele></trkpt>
    </trkseg>
    <trkseg>
      <trkpt lat="26.082600" lon="119.304000"><ele>47.1</ele></trkpt>
      <trkpt lat="26.082200" lon="119.306000"><ele>46.2</ele></trkpt>
      <trkpt lat="26.081500" lon="119.307500"><ele>45.0</ele></trkpt>
    </trkseg>
  </trk>
  <rte>
    <name>返回路线</name>
    <rtept lat="26.081500" lon="119.307500"><ele>45.0</ele></rtept>
    <rtept lat="26.081200" lon="119.302000"><ele>46.1</ele></rtept>
    <rtept lat="26.081000" lon="119.296000"><ele>45.6</ele></rtept>
  </rte>
</gpx>
'''


# ------------------------------------------------------------------ GeoJSON
GEOJSON = {
    'type': 'FeatureCollection',
    'name': '校园地理示例',
    'features': [
        {'type': 'Feature', 'properties': {'name': '图书馆', 'type': '公共建筑', 'floors': 6}, 'geometry': {'type': 'Point', 'coordinates': [119.2960, 26.0810]}},
        {'type': 'Feature', 'properties': {'name': '东门', 'type': '出入口'}, 'geometry': {'type': 'Point', 'coordinates': [119.3042, 26.0822]}},
        {'type': 'Feature', 'properties': {'name': '学府路', 'level': '主干道', 'width_m': 12}, 'geometry': {'type': 'LineString', 'coordinates': [[119.2940, 26.0805], [119.2970, 26.0812], [119.3005, 26.0820], [119.3040, 26.0826]]}},
        {'type': 'Feature', 'properties': {'name': '人工湖', 'type': '水体', 'area_m2': 3200}, 'geometry': {'type': 'Polygon', 'coordinates': [[[119.2980, 26.0802], [119.3005, 26.0805], [119.3008, 26.0813], [119.2986, 26.0815], [119.2980, 26.0802]]]}},
        {'type': 'Feature', 'properties': {'name': '测绘实训区', 'type': '地块', 'code': 'CH-01'}, 'geometry': {'type': 'MultiPolygon', 'coordinates': [
            [[[119.3010, 26.0825], [119.3025, 26.0825], [119.3025, 26.0835], [119.3010, 26.0835], [119.3010, 26.0825]]],
            [[[119.3030, 26.0828], [119.3040, 26.0828], [119.3040, 26.0836], [119.3030, 26.0836], [119.3030, 26.0828]]]
        ]}},
        {'type': 'Feature', 'properties': {'name': '控制点 K1', 'code': 'K1'}, 'geometry': {'type': 'MultiPoint', 'coordinates': [[119.2960, 26.0810], [119.2982, 26.0821]]}}
    ]
}


# ------------------------------------------------------------------ GML
GML = '''<?xml version="1.0" encoding="UTF-8"?>
<gml:FeatureCollection xmlns:gml="http://www.opengis.net/gml" xmlns:app="http://example.com/app">
  <gml:featureMember>
    <app:ControlPoint gml:id="cp1">
      <app:name>K1 控制点</app:name>
      <app:code>K1</app:code>
      <app:elev>45.632</app:elev>
      <app:geometry>
        <gml:Point srsName="EPSG:4326"><gml:pos>119.2960 26.0810</gml:pos></gml:Point>
      </app:geometry>
    </app:ControlPoint>
  </gml:featureMember>
  <gml:featureMember>
    <app:Road gml:id="rd1">
      <app:name>学府路</app:name>
      <app:level>主干道</app:level>
      <app:geometry>
        <gml:LineString srsName="EPSG:4326"><gml:posList>119.2940 26.0805 119.2970 26.0812 119.3005 26.0820 119.3040 26.0826</gml:posList></gml:LineString>
      </app:geometry>
    </app:Road>
  </gml:featureMember>
  <gml:featureMember>
    <app:Plot gml:id="pl1">
      <app:name>规划地块 A</app:name>
      <app:landuse>教育科研用地</app:landuse>
      <app:geometry>
        <gml:Polygon srsName="EPSG:4326">
          <gml:exterior><gml:LinearRing><gml:posList>119.2970 26.0825 119.2990 26.0825 119.2990 26.0838 119.2970 26.0838 119.2970 26.0825</gml:posList></gml:LinearRing></gml:exterior>
        </gml:Polygon>
      </app:geometry>
    </app:Plot>
  </gml:featureMember>
</gml:FeatureCollection>
'''


def make_xml_samples():
    (OUT / '测绘示例.kml').write_text(KML, encoding='utf-8')
    (OUT / '轨迹记录.gpx').write_text(GPX, encoding='utf-8')
    (OUT / '校园地理.geojson').write_text(json.dumps(GEOJSON, ensure_ascii=False, indent=2), encoding='utf-8')
    (OUT / '规划地块.gml').write_text(GML, encoding='utf-8')
    log('GPX / GeoJSON / GML 完成')


# ------------------------------------------------------------------ Shapefile / DBF / PRJ
PRJ_TEXT = (
    'PROJCS["CGCS2000_3_Degree_GK_CM_120E",'
    'GEOGCS["GCS_China_Geodetic_Coordinate_System_2000",'
    'DATUM["D_China_2000",SPHEROID["CGCS2000",6378137.0,298.257222101]],'
    'PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],'
    'PROJECTION["Gauss_Kruger"],PARAMETER["False_Easting",500000.0],'
    'PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",120.0],'
    'PARAMETER["Scale_Factor",1.0],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]'
)


def make_shapefiles():
    try:
        import shapefile
    except Exception as e:
        log('跳过 Shapefile：缺少 pyshp', e)
        return
    for stem in ['行政区划', '测量控制点']:
        for ext in ['.shp', '.shx', '.dbf', '.prj', '.cpg']:
            f = OUT / (stem + ext)
            if f.exists():
                f.unlink()
    # 面图层：行政区划
    w = shapefile.Writer(str(OUT / '行政区划'), encoding='utf-8')
    w.field('NAME', 'C', 40)
    w.field('CODE', 'C', 12)
    w.field('AREA', 'N', 10, 2)
    polys = [
        {'name': 'A 区（教学区）', 'code': 'A01', 'area': 210000.0, 'pts': [(500000, 2649600), (500420, 2649600), (500420, 2650100), (500000, 2650100), (500000, 2649600)]},
        {'name': 'B 区（生活区）', 'code': 'B02', 'area': 189000.0, 'pts': [(500470, 2649620), (500920, 2649620), (500920, 2650040), (500470, 2650040), (500470, 2649620)]},
        {'name': 'C 区（运动区）', 'code': 'C03', 'area': 129000.0, 'pts': [(500050, 2649100), (500480, 2649100), (500480, 2649400), (500050, 2649400), (500050, 2649100)]}
    ]
    for p in polys:
        w.poly([p['pts']])
        w.record(p['name'], p['code'], p['area'])
    w.close()
    (OUT / '行政区划.prj').write_text(PRJ_TEXT, encoding='utf-8')
    (OUT / '行政区划.cpg').write_text('UTF-8', encoding='utf-8')

    # 点图层：测量控制点
    w2 = shapefile.Writer(str(OUT / '测量控制点'), encoding='utf-8')
    w2.field('NAME', 'C', 40)
    w2.field('GRADE', 'C', 12)
    w2.field('ELEV', 'N', 8, 3)
    cps = [
        ('K1 控制点', '四等', 45.632, 500102.35, 2650010.28),
        ('K2 控制点', '四等', 46.915, 500158.60, 2650058.74),
        ('K3 控制点', '一级', 44.870, 500214.12, 2650002.51),
        ('K4 控制点', '一级', 48.215, 500262.48, 2650066.09),
        ('K5 控制点', '一级', 47.508, 500325.66, 2650074.15),
    ]
    for nm, grade, elev, lon, lat in cps:
        w2.point(lon, lat)
        w2.record(nm, grade, elev)
    w2.close()
    (OUT / '测量控制点.prj').write_text(PRJ_TEXT, encoding='utf-8')
    (OUT / '测量控制点.cpg').write_text('UTF-8', encoding='utf-8')

    # 独立 DBF / PRJ 样本
    shutil.copy(OUT / '行政区划.dbf', OUT / '属性表样例.dbf')
    shutil.copy(OUT / '行政区划.cpg', OUT / '属性表样例.cpg')
    (OUT / '规划范围.prj').write_text(PRJ_TEXT, encoding='utf-8')
    log('Shapefile / DBF / PRJ 完成')


# ------------------------------------------------------------------ CASS .dat / XYZ / PTS
def make_points():
    dat = [
        '1,K1,500102.35,2650010.28,45.632',
        '2,K2,500158.60,2650058.74,46.915',
        '3,K3,500214.12,2650002.51,44.870',
        '4,K4,500262.48,2650066.09,48.215',
        '5,,500295.10,2650038.42,46.780',
        '6,,500325.66,2650074.15,49.130',
        '7,K7,500378.26,2650095.11,50.034',
        '8,K8,500431.77,2650044.63,48.690',
        '9,,500465.20,2650080.30,50.770',
        '10,K10,500510.05,2650062.45,49.520',
    ]
    (OUT / '地形点.dat').write_text('\n'.join(dat) + '\n', encoding='utf-8')
    xyz = []
    for i in range(48):
        ang = i * math.pi * 2 / 48
        r = 20 + 4 * math.sin(i * 0.7)
        x = 500000 + math.cos(ang) * r * 1.4
        y = 2650000 + math.sin(ang) * r
        z = 45 + 3.2 * math.sin(ang * 2) + 0.5 * math.cos(i * 0.4)
        xyz.append(f'{x:.3f} {y:.3f} {z:.3f}')
    (OUT / '点云坐标.xyz').write_text('\n'.join(xyz) + '\n', encoding='utf-8')
    pts = []
    for i in range(540):
        gx, gy = i % 30, i // 30
        x = 500020 + gx * 4.5 + 0.4 * math.sin(i * 0.31)
        y = 2650010 + gy * 4.5 + 0.4 * math.cos(i * 0.27)
        z = 48 + 5 * math.sin(gx * 0.25) * math.cos(gy * 0.24) + 0.15 * math.sin(i)
        pts.append(f'{x:.3f} {y:.3f} {z:.3f} {int(180 + 60 * math.sin(i * 0.1))}')
    (OUT / '扫描点云.pts').write_text('\n'.join(pts) + '\n', encoding='utf-8')
    log('CASS DAT / XYZ / PTS 完成')


# ------------------------------------------------------------------ LAS / LAZ
def make_las():
    # 300×300 小丘点云，LAS 1.2 点格式 1
    nx, ny = 70, 60
    pts = []
    for j in range(ny):
        for i in range(nx):
            x = 500000.0 + i * 2.0 + 0.15 * math.sin((i + j) * 0.3)
            y = 2650000.0 + j * 2.0 + 0.15 * math.cos((i - j) * 0.25)
            z = 40.0 + 12.0 * math.exp(-((i - 38) ** 2 + (j - 28) ** 2) / 380.0) + 0.6 * math.sin(i * 0.4) * math.cos(j * 0.35)
            dx, dy = (i - 38) / 16.0, (j - 28) / 14.0
            if abs(dx) + abs(dy) < 0.28:
                cls = 6  # 建筑物
            elif abs(dx) + abs(dy) < 0.55 and z > 46:
                cls = 5  # 高植被
            else:
                cls = 2  # 地面
            if i < 4 or i > nx - 5 or j < 3 or j > ny - 4:
                cls = 7  # 低噪点
            pts.append((x, y, z, cls))
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; zs = [p[2] for p in pts]
    scale = 0.001
    ox, oy, oz = min(xs), min(ys), min(zs)
    rec_len = 28
    header_size = 227
    offset = 227
    header = bytearray(header_size)
    header[0:4] = b'LASF'
    struct.pack_into('<H', header, 4, 0)          # file source id
    struct.pack_into('<H', header, 6, 0)          # global encoding
    header[24] = 1; header[25] = 2                # version 1.2
    header[26:58] = b'AstroRead Test'.ljust(32, b'\x00')
    header[58:90] = b'AstroRead sample generator'.ljust(32, b'\x00')
    struct.pack_into('<H', header, 90, 365); struct.pack_into('<H', header, 92, 2026)
    struct.pack_into('<H', header, 94, header_size)
    struct.pack_into('<I', header, 96, offset)
    struct.pack_into('<I', header, 100, 0)        # VLR count
    header[104] = 1                               # point format 1
    struct.pack_into('<H', header, 105, rec_len)
    struct.pack_into('<I', header, 107, len(pts))
    struct.pack_into('<I', header, 111, len(pts)) # returns 1
    struct.pack_into('<5I', header, 115, len(pts), 0, 0, 0, 0)
    struct.pack_into('<3d', header, 131, scale, scale, scale)
    struct.pack_into('<3d', header, 155, ox, oy, oz)
    struct.pack_into('<6d', header, 179, max(xs), min(xs), max(ys), min(ys), max(zs), min(zs))
    body = bytearray()
    for x, y, z, cls in pts:
        X = round((x - ox) / scale); Y = round((y - oy) / scale); Z = round((z - oz) / scale)
        rec = struct.pack('<3iHBBbBHd', X, Y, Z, 240, 0, cls, 0, 0, 1, 1000.0)
        assert len(rec) == rec_len
        body += rec
    (OUT / '点云样例.las').write_bytes(bytes(header) + bytes(body))

    # LAZ 压缩声明样本（仅用于验证提示卡）
    laz = bytearray(header)
    laz[104] = 0x81  # 点格式 1 + 压缩位
    (OUT / '压缩点云.laz').write_bytes(bytes(laz) + b'LAZ' * 10)
    log('LAS / LAZ 完成，点数', len(pts))


if __name__ == '__main__':
    make_dxf()
    make_dwg()
    make_kml()
    make_xml_samples()
    make_shapefiles()
    make_points()
    make_las()
    log('CAD / 地理测绘样本全部生成 →', OUT)
