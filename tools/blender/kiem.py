"""Kiểm một file GLB theo quy trình Blender. Chỉ cần numpy và pillow. Thoát mã 1 khi có lỗi.

python3 kiem.py file.glb [file2.glb ...] [--loai nhan-vat|tay|sinh-vat|hang|da|san-ho|vat-bam|do-vat]
                [--tam-giac 4000] [--kb 250] [--anh 1024] [--chi body,suit,mask] [--ktx2]
--chi: chỉ cộng tam giác LOD0 của các node này (nhân vật không mặc hết mọi món cùng lúc).
Không có --loai, --tam-giac, --kb, --anh thì chỉ kiểm lỗi kỹ thuật, không xét ngân sách.
"""
import argparse, io, json, re, struct, sys
import numpy as np
from PIL import Image

# loại: (tam giác LOD0, KB cả file, cạnh ảnh lớn nhất).
# Tam giác theo 05-quy-trinh-blender.md và 01-thong-so-ky-thuat.md; KB theo 08-chuan-hinh.md (vật chính 600, vừa 250, nhỏ 80);
# ảnh theo CTO: 1K cho vật gần, 512 cho vật nhỏ hoặc xa, 2K chỉ cho nhân vật chính và thứ luôn sát mắt
LOAI = {
    'nhan-vat': (25000, 600, 2048),
    'tay': (12000, 600, 2048),
    'sinh-vat': (15000, 600, 1024),
    'hang': (12000, 600, 1024),
    'da': (4000, 250, 1024),
    'san-ho': (8000, 250, 1024),
    'vat-bam': (900, 80, 512),
    'do-vat': (4000, 250, 1024),  # tam giác đồ vật: tài liệu chưa ghi, tạm lấy bằng đá
}
CONG_DON = {'nhan-vat', 'tay', 'hang'}  # cộng mọi node; loại khác: file có nhiều món thì xét từng món
KIEU = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}
SO = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT2': 4, 'MAT3': 9, 'MAT4': 16}
WEBP = 'EXT_texture_webp'
BASISU = 'KHR_texture_basisu'


def doc(path):
    """Đọc GLB, trả về (json, phần nhị phân)."""
    raw = open(path, 'rb').read()
    if raw[:4] != b'glTF' or struct.unpack_from('<I', raw, 8)[0] != len(raw):
        raise ValueError('không phải GLB hoặc file bị cụt')
    at, parts = 12, {}
    while at < len(raw):
        size, kind = struct.unpack_from('<II', raw, at)
        parts[kind] = raw[at + 8:at + 8 + size]
        at += 8 + size
    return json.loads(parts[0x4E4F534A]), parts.get(0x004E4942, b'')


def khuc(j, b, i):
    v = j['bufferViews'][i]
    return b[v.get('byteOffset', 0):][:v['byteLength']]


def mang(j, b, i, thuc=True):
    """Đọc accessor thành mảng (số phần tử, số kênh); thuc=True thì đổi số nguyên chuẩn hoá về 0..1."""
    a = j['accessors'][i]
    if 'sparse' in a or 'bufferView' not in a:
        raise ValueError(f'accessor {i}: kiểu thưa hoặc đã nén, không đọc được')
    kind, n = np.dtype(KIEU[a['componentType']]), SO[a['type']]
    data, off = khuc(j, b, a['bufferView']), a.get('byteOffset', 0)
    step = j['bufferViews'][a['bufferView']].get('byteStride') or kind.itemsize * n
    if off + step * (a['count'] - 1) + kind.itemsize * n > len(data):
        raise ValueError(f'accessor {i}: dài hơn vùng dữ liệu')
    out = np.ndarray((a['count'], n), kind, data, off, (step, kind.itemsize)).copy()
    return np.maximum(out / np.iinfo(kind).max, -1).astype('f4') if thuc and a.get('normalized') else out


def lod_cua(ten):
    m = re.search(r'_LOD(\d)$', ten)
    return int(m[1]) if m else 0


def keo_gian(s):
    """Phần trăm tam giác có (diện tích UV / diện tích thật) lệch quá 3 lần so với mức giữa của node; và phần diện tích của chúng."""
    s = s[s[:, 0] > 1e-14]
    if not len(s):
        return 0, 0
    ti, thu = s[:, 1] / s[:, 0], np.argsort(s[:, 1] / s[:, 0])
    don = np.cumsum(s[thu, 0])
    giua = ti[thu][np.searchsorted(don, don[-1] / 2)]  # mức giữa tính theo diện tích
    xau = (ti > giua * 3) | (ti < giua / 3)
    return 100 * xau.mean(), 100 * s[xau, 0].sum() / s[:, 0].sum()


def goc(ten):
    return re.sub(r'_LOD\d$', '', ten)


def kiem(path, tam_giac=None, kb=None, anh=None, chi=None, ktx2=False, tung_mon=False):
    """Trả về (lỗi, cảnh báo, bảng các node, bảng ảnh)."""
    loi, canh, bang, hinh = [], [], [], []
    try:
        j, b = doc(path)
    except (ValueError, KeyError, struct.error) as e:
        return [str(e)], canh, bang, hinh
    mon = {goc(n['name']) for n in j.get('nodes', []) if 'mesh' in n and 'name' in n}
    if kb and tung_mon:
        kb *= max(1, len(mon))
    nang = (len(b) + len(json.dumps(j, separators=(',', ':')))) / 1024
    if kb and nang > kb:
        loi.append(f'nặng {nang:.0f} KB, ngân sách {kb:.0f} KB' + (f' cho {len(mon)} món' if tung_mon and len(mon) > 1 else ''))
    for e in sorted(set(j.get('extensionsUsed', [])) | set(j.get('extensionsRequired', []))):
        if e != WEBP and not (ktx2 and e == BASISU):
            loi.append(f'extension cấm: {e}')

    for k, im in enumerate(j.get('images', [])):
        ten = im.get('name', f'ảnh {k}')
        if 'bufferView' not in im:
            loi.append(f'{ten}: ảnh không nhúng trong file')
            continue
        data = khuc(j, b, im['bufferView'])
        if ktx2 and im.get('mimeType') == 'image/ktx2':
            size = struct.unpack_from('<II', data, 20)
        else:
            try:
                with Image.open(io.BytesIO(data)) as opened:
                    opened.load()
                    size = opened.size
            except Exception as e:
                loi.append(f'{ten}: ảnh hỏng hoặc không đọc được ({e})')
                continue
            if im.get('mimeType') != 'image/webp':
                loi.append(f'{ten}: {im.get("mimeType")}, phải là WebP')
        hinh.append((ten, size, len(data) / 1024))
        if anh and max(size) > anh:
            loi.append(f'{ten}: {size[0]}x{size[1]}, tối đa {anh}')
    for m in j.get('materials', []):
        if m.get('alphaMode') == 'BLEND' and not m.get('name', '').endswith('kinh'):      # chỉ mặt kính được trong suốt
            loi.append(f'vật liệu {m.get("name")}: alphaMode BLEND')

    hong_so = []
    for i, a in enumerate(j.get('accessors', [])):
        if a['componentType'] != 5126:
            continue
        try:
            if not np.isfinite(mang(j, b, i)).all():
                hong_so.append(i)
        except ValueError as e:
            loi.append(str(e))
    if hong_so:
        loi.append(f'NaN hoặc vô cực ở accessor {hong_so}')

    xuong = {i for s in j.get('skins', []) for i in s['joints']}
    xoay = [j['nodes'][i].get('name') for i in xuong if abs(abs(j['nodes'][i].get('rotation', (0, 0, 0, 1))[3]) - 1) > 1e-4]
    if xoay:
        canh.append(f'{len(xoay)} xương có góc nghỉ khác 0 ({", ".join(map(str, xoay[:3]))}...)')
    ten_node = [n.get('name') for n in j.get('nodes', []) if 'mesh' in n]
    for t in {t for t in ten_node if ten_node.count(t) > 1}:
        loi.append(f'trùng tên node: {t}')

    for n in j.get('nodes', []):
        if 'mesh' not in n:
            continue
        ten, tong, dinh, hong, det, lech, gian = n.get('name', '?'), 0, 0, 0, 0, 0, []
        for p in j['meshes'][n['mesh']]['primitives']:
            at = p['attributes']
            if p.get('mode', 4) != 4 or 'indices' not in p:
                loi.append(f'{ten}: không phải lưới tam giác có chỉ số')
                continue
            try:
                P, F = mang(j, b, at['POSITION']).astype('f8'), mang(j, b, p['indices']).reshape(-1, 3).astype('i8')
                tong, dinh = tong + len(F), dinh + len(P)
                if F.size and F.max() >= len(P):
                    loi.append(f'{ten}: chỉ số vượt quá số đỉnh')
                    continue
                c = P[F]
                e = np.stack([c[:, 1] - c[:, 0], c[:, 2] - c[:, 1], c[:, 0] - c[:, 2]], 1)
                dai = (e ** 2).sum(-1).max(-1)
                # bề cao so với cạnh dài nhất: 0 là hỏng hẳn, dưới 1/1000 là mảnh như sợi chỉ
                ti = np.linalg.norm(np.cross(e[:, 0], e[:, 1]), axis=-1) / np.maximum(dai, 1e-30)
                hong, det = hong + int((ti < 1e-6).sum()), det + int(((ti >= 1e-6) & (ti < 1e-3)).sum())
                if 'NORMAL' in at:
                    xau = int((abs(np.linalg.norm(mang(j, b, at['NORMAL']), axis=1) - 1) > .02).sum())
                    if xau:
                        loi.append(f'{ten}: {xau} normal không dài bằng 1')
                else:
                    loi.append(f'{ten}: thiếu NORMAL')
                if 'TEXCOORD_0' not in at:
                    loi.append(f'{ten}: thiếu UV')
                else:
                    u = mang(j, b, at['TEXCOORD_0']).astype('f8')[F]
                    d1, d2 = u[:, 1] - u[:, 0], u[:, 2] - u[:, 0]
                    gian.append(np.stack([np.linalg.norm(np.cross(e[:, 0], e[:, 1]), axis=-1), abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0])], 1))
                if 'JOINTS_1' in at:
                    loi.append(f'{ten}: hơn 4 xương mỗi đỉnh')
                if 'WEIGHTS_0' in at:
                    W, J = mang(j, b, at['WEIGHTS_0']), mang(j, b, at['JOINTS_0'], False)
                    lech += int(((abs(W.sum(1) - 1) > .005) | (W < 0).any(1)).sum())
                    if 'skin' not in n:
                        loi.append(f'{ten}: có trọng số mà không gắn skin')
                    elif J[W > 0].size and J[W > 0].max() >= len(j['skins'][n['skin']]['joints']):
                        loi.append(f'{ten}: trỏ tới xương không tồn tại')
                elif 'skin' in n:
                    loi.append(f'{ten}: gắn skin mà thiếu trọng số')
            except (ValueError, KeyError) as e:
                loi.append(f'{ten}: {e}')
        if hong:
            loi.append(f'{ten}: {hong} tam giác suy biến')
        if det:
            canh.append(f'{ten}: {det} tam giác mảnh như sợi chỉ')
        if lech:
            loi.append(f'{ten}: {lech} đỉnh có tổng trọng số khác 1')
        keo, dt_keo = keo_gian(np.concatenate(gian)) if gian else (0, 0)
        if keo > 10:
            canh.append(f'{ten}: {keo:.0f}% tam giác bị kéo giãn UV quá 3 lần ({dt_keo:.0f}% diện tích)')
        bang.append((ten, lod_cua(ten), tong, dinh, keo))
    thieu = set(chi or ()) - {t for t, *_ in bang}
    if thieu:
        loi.append(f'--chi có tên không tồn tại: {", ".join(sorted(thieu))}')
    muc0 = [(ten, t) for ten, l, t, *_ in bang if l == 0 and (not chi or ten in chi)]
    for ten, t in muc0 if tung_mon else [('LOD0', sum(t for _, t in muc0))]:
        if tam_giac and t > tam_giac:
            loi.append(f'{ten}: {t} tam giác, ngân sách {tam_giac}')
    return loi, canh, bang, hinh


def in_bang(path, ket):
    loi, canh, bang, hinh = ket
    tong = {l: sum(t for _, x, t, *_ in bang if x == l) for l in sorted({b[1] for b in bang})}
    print(f'\n{path}\n  tam giác: ' + ', '.join(f'LOD{l} {t}' for l, t in tong.items()))
    for ten, _, t, d, g in bang:
        print(f'    {ten:<24}{t:>7} tam giác {d:>7} đỉnh   UV giãn {g:.0f}%')
    gpu = sum(w * h * 4 * 4 / 3 for _, (w, h), _ in hinh) / 2 ** 20
    print(f'  ảnh: {sum(k for *_, k in hinh):.0f} KB tải, {gpu:.0f} MB bộ nhớ GPU khi là WebP')
    for ten, (w, h), k in hinh:
        print(f'    {ten:<24}{w:>5}x{h:<5}{k:>7.0f} KB')
    for c in canh:
        print('  CẢNH BÁO', c)
    for l in loi:
        print('  LỖI', l)
    print('  ' + ('HỎNG' if loi else 'ĐẠT'))


if __name__ == '__main__':
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('file', nargs='+')
    a.add_argument('--loai', choices=LOAI)
    a.add_argument('--tam-giac', type=int)
    a.add_argument('--kb', type=float)
    a.add_argument('--anh', type=int)
    a.add_argument('--chi', type=lambda s: s.split(','))
    a.add_argument('--ktx2', action='store_true', help='cho phép ảnh KTX2')
    x = a.parse_args()
    t, k, s = LOAI.get(x.loai, (None, None, None))
    hong = False
    for f in x.file:
        ket = kiem(f, x.tam_giac or t, x.kb or k, x.anh or s, x.chi, x.ktx2, x.loai not in CONG_DON and x.loai is not None)
        in_bang(f, ket)
        hong |= bool(ket[0])
    sys.exit(hong)
