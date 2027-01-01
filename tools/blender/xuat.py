"""Xuất một món ra một GLB dùng chung cho máy tính và điện thoại. Cần bpy 5.x, numpy, scipy, pillow.

python3 xuat.py <nguồn .blend hoặc .glb> <file ra .glb> --loai da [--ten ...] [--lod 4000,1200,320] [--anh 1024]
  --chon "ten*,khac"  chỉ lấy các lưới có tên khớp (mặc định lấy hết, trừ node _LOD1, _LOD2)
  --goc 50            cạnh gập hơn 50 độ thì giữ sắc (đồ kim loại, hộp); mặc định làm mượt hết
  --uv-moi            trải lại UV dù nguồn đã có
  --chung-uv          LOD1, LOD2 dùng chung UV và ảnh của LOD0 (món đơn giản, ít mảnh UV); mặc định mỗi bản
                      có UV riêng, nướng lại từ bản chi tiết cao vào một tấm chung --anh-xa 512
  --chat-luong 84     mức nén WebP cao nhất; vật tĩnh tự giảm dần tới 66 để vừa ngân sách KB
  --giu tank=2,belt=2 (có xương) node này giữ nhiều tam giác gấp mấy lần mức chung ở LOD1, LOD2; dùng cho dây, đai mảnh
  --sai 1.1,body=0    (có xương) bớt tam giác LOD0 chừng nào bề mặt còn lệch dưới 1,1 mm, riêng body giữ nguyên; không nướng lại ảnh
  --co-anh body=1024/1152/512  (có xương) cỡ ảnh màu/normal/ORM theo tên vật liệu, bỏ bớt số sau thì giữ nguyên
  --kb-anh 88         (có xương) hạ mức nén từng ảnh tới khi dưới ngần này KB (shrink.ts thu đôi ảnh trên 90 KB cho điện thoại)
  --chi body,suit     (có xương) node mặc cùng lúc, để tính ngân sách và chụp; --clip swim: tư thế khi chụp
  --cao 1.8           kích thước dùng để tính khoảng đổi LOD, mét
  --tach-lod0         LOD0 ra file riêng <tên>-lod0.glb để nạp ngầm sau; file chính còn LOD1, LOD2
  --ktx2              ảnh KTX2 thay WebP, cần lệnh toktx; mặc định tắt
  --chup <thư mục>    chụp ảnh so LOD đúng khoảng đổi, 1920x1080 và 844x390 (gọi so-lod.cjs)

Vật tĩnh: gộp nguồn thành bản chi tiết cao, giảm lưới, nướng màu, normal, AO, nhám, kim loại. Node ra: <tên>_LOD0, _LOD1, _LOD2.
Có xương: giữ nguyên xương, skin, clip, tên node; LOD1, LOD2 luôn dùng chung UV và ảnh với LOD0. Node cũ là LOD0; <node>_LOD1, <node>_LOD2 nằm ngoài cảnh,
chỉ số của chúng ghi ở extras.lod của node cũ. Code chưa biết LOD vẫn chạy đúng như trước.
"""
import argparse, copy, fnmatch, io, json, math, os, re, shutil, struct, subprocess, sys, tempfile
import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kiem

FOV = 68                 # game.ts: fov dọc khi màn hình nằm ngang
DOI = (.40, .12)         # cao hơn 40% khung hình: LOD0; 12-40%: LOD1; dưới nữa: LOD2
TI_LE = (1, .30, .08)
AO_THAP = .35            # 05-quy-trinh-blender.md


# ---------- ghi GLB ----------
class Ghi:
    """Gom dữ liệu nhị phân mới; chỉ thứ nào được thêm vào mới có trong file ra."""
    def __init__(self, j):
        self.j, self.b, self.le = copy.deepcopy(j), bytearray(), bytearray()
        self.co = {}
        self.j['bufferViews'], self.j['accessors'] = [], []

    def vung(self, data, target=None):
        self.b += b'\0' * (-len(self.b) % 4)
        v = dict(buffer=0, byteOffset=len(self.b), byteLength=len(data))
        if target:
            v['target'] = target
        self.b += data
        self.j['bufferViews'].append(v)
        return len(self.j['bufferViews']) - 1

    def so(self, a, loai, target=None, chuan=False, gioi_han=False):
        ma = {'f': 5126, 'H': 5123, 'h': 5122, 'I': 5125, 'B': 5121}[a.dtype.char]
        d = dict(componentType=ma, count=len(a), type=loai)
        if target:
            d['bufferView'] = self.vung(a.tobytes(), target)
        else:  # clip, bind: gom chung một vùng cuối file, đường chuyển động giống nhau chỉ ghi một lần
            khoa = (a.tobytes(), ma, loai, chuan)
            if khoa in self.co:
                return self.co[khoa]
            self.co[khoa] = len(self.j['accessors'])
            self.le += b'\0' * (-len(self.le) % 4)
            d.update(bufferView=-1, byteOffset=len(self.le))
            self.le += a.tobytes()
        if chuan:
            d['normalized'] = True
        if gioi_han:
            d['min'], d['max'] = np.atleast_1d(a.min(0)).tolist(), np.atleast_1d(a.max(0)).tolist()
        self.j['accessors'].append(d)
        return len(self.j['accessors']) - 1

    def luoi(self, L, vat_lieu=None):
        V, n = 34962, len(L['P'])
        at = dict(POSITION=self.so(L['P'].astype('f'), 'VEC3', V, gioi_han=True), NORMAL=self.so(L['N'].astype('f'), 'VEC3', V))
        uv = L['UV']
        if uv.min() >= 0 and uv.max() <= 1:  # 16 bit: sai 0,03 điểm ảnh ở ảnh 2K
            at['TEXCOORD_0'] = self.so(np.round(uv * 65535).astype('H'), 'VEC2', V, chuan=True)
        else:
            at['TEXCOORD_0'] = self.so(uv.astype('f'), 'VEC2', V)
        if 'J' in L:
            w = np.round(L['W'] * 255).astype(int)
            w[np.arange(n), w.argmax(1)] += 255 - w.sum(1)  # tổng đúng bằng 1
            at['JOINTS_0'], at['WEIGHTS_0'] = self.so(L['J'].astype('B'), 'VEC4', V), self.so(w.astype('B'), 'VEC4', V, chuan=True)
        if 'C' in L:
            at['COLOR_0'] = self.so(np.round(np.clip(L['C'], 0, 1) * 65535).astype('H'), 'VEC4', V, chuan=True)
        p = dict(attributes=at, indices=self.so(L['F'].reshape(-1).astype('H' if n < 65536 else 'I'), 'SCALAR', 34963))
        return p if vat_lieu is None else dict(p, material=vat_lieu)

    def luu(self, path):
        j = self.j
        if self.le:
            chung = self.vung(bytes(self.le))
            for a in j['accessors']:
                if a['bufferView'] == -1:
                    a['bufferView'] = chung
            self.le = bytearray()
        self.b += b'\0' * (-len(self.b) % 4)
        j['buffers'] = [dict(byteLength=len(self.b))]
        anh = j.get('images', [])
        ext = {'image/webp': kiem.WEBP, 'image/ktx2': kiem.BASISU}
        dung = sorted({ext[i['mimeType']] for i in anh if i['mimeType'] in ext})
        for k in ('extensionsUsed', 'extensionsRequired'):
            j.pop(k, None)
            if dung:
                j[k] = dung
        j = {k: v for k, v in j.items() if v != []}
        h = json.dumps(j, separators=(',', ':'), ensure_ascii=False).encode()
        h += b' ' * (-len(h) % 4)
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(h) + len(self.b)) + struct.pack('<II', len(h), 0x4E4F534A) + h)
            f.write(struct.pack('<II', len(self.b), 0x004E4942) + self.b)


def nen(im, q, ktx2=False, mau=False):
    """Ảnh PIL -> (dữ liệu, mimeType)."""
    if not ktx2:
        o = io.BytesIO()
        im.save(o, 'WEBP', quality=q, method=6)
        return o.getvalue(), 'image/webp'
    if not shutil.which('toktx'):
        sys.exit('--ktx2 cần lệnh toktx (KTX-Software), máy này không có')
    with tempfile.TemporaryDirectory() as d:
        im.save(d + '/a.png')
        kieu = ['--encode', 'etc1s', '--clevel', '4', '--qlevel', '192', '--assign_oetf', 'srgb'] if mau else ['--encode', 'uastc', '--uastc_rdo_l', '1', '--zcmp', '18', '--assign_oetf', 'linear']
        subprocess.run(['toktx', '--t2', '--genmipmap', *kieu, d + '/a.ktx2', d + '/a.png'], check=True)
        return open(d + '/a.ktx2', 'rb').read(), 'image/ktx2'


def texture(k, mime):
    return dict(sampler=0, extensions={kiem.WEBP if mime == 'image/webp' else kiem.BASISU: dict(source=k)})


# ---------- hình học, mọi mảng theo trục glTF (Y lên) ----------
def dung(ten, P, F, UV=None, N=None, vat_lieu=None, sac=None):
    """Mảng -> object Blender. UV, N tính theo góc tam giác (3m hàng)."""
    me = bpy.data.meshes.new(ten)
    me.from_pydata(P.tolist(), [], F.tolist())
    if UV is not None:
        me.uv_layers.new(name='UV').data.foreach_set('uv', UV.astype('f').ravel())
    me.polygons.foreach_set('use_smooth', np.ones(len(F), bool))
    if sac:
        me.set_sharp_from_angle(angle=math.radians(sac))
    if N is not None:
        me.normals_split_custom_set(N.tolist())
    if vat_lieu:
        me.materials.append(vat_lieu)
    o = bpy.data.objects.new(ten, me)
    bpy.context.scene.collection.objects.link(o)
    return o


def doc_luoi(o):
    """Object -> P, F, UV theo góc (hoặc None), normal theo góc; đã tính modifier, chưa nhân ma trận."""
    ev = o.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = ev.to_mesh()
    me.calc_loop_triangles()
    m = len(me.loop_triangles)
    P, F, L, N = np.zeros(len(me.vertices) * 3, 'f'), np.zeros(m * 3, 'i'), np.zeros(m * 3, 'i'), np.zeros(len(me.loops) * 3, 'f')
    me.vertices.foreach_get('co', P)
    me.loop_triangles.foreach_get('vertices', F)
    me.loop_triangles.foreach_get('loops', L)
    me.corner_normals.foreach_get('vector', N)
    UV = None
    if me.uv_layers:
        UV = np.zeros(len(me.loops) * 2, 'f')
        (me.uv_layers.active or me.uv_layers[0]).uv.foreach_get('vector', UV)
        UV = UV.reshape(-1, 2)[L]
    ev.to_mesh_clear()
    return P.reshape(-1, 3), F.reshape(-1, 3), UV, N.reshape(-1, 3)[L]


def han(P, F):
    """Gộp đỉnh trùng chỗ, bỏ tam giác hỏng. Trả về P, F, mặt nào được giữ."""
    _, dau, nguoc = np.unique(np.round(P / (np.ptp(P, 0).max() * 1e-6)).astype('i8'), axis=0, return_index=True, return_inverse=True)
    f = nguoc.ravel()[F]
    P = P[dau]
    return P, f, lanh(P, f)


def lanh(P, F):
    c = P[F].astype('f8')
    e = np.stack([c[:, 1] - c[:, 0], c[:, 2] - c[:, 1], c[:, 0] - c[:, 2]], 1)
    return np.linalg.norm(np.cross(e[:, 0], e[:, 1]), axis=1) > 2e-6 * (e ** 2).sum(-1).max(1) + 1e-20


def o_toa(P):
    """Ô toạ độ 0,01 mm để so hai đỉnh có trùng chỗ không."""
    return np.round(np.asarray(P) * 1e5).astype('i8')


def giam(P, F, UV, muc, khoa=frozenset()):
    """Giảm lưới còn khoảng `muc` tam giác, UV theo góc đi cùng. `khoa`: các ô toạ độ phải giữ nguyên đỉnh."""
    P, F, giu = han(P, F)
    F, UV = F[giu], None if UV is None else UV.reshape(-1, 3, 2)[giu].reshape(-1, 2)
    if len(F) <= muc:
        return P, F, UV
    o = dung('giam', P, F, UV)
    d = o.modifiers.new('d', 'DECIMATE')
    d.use_collapse_triangulate = True
    if khoa:  # cạnh giữa hai đỉnh trọng số 0 không bị gộp, cạnh nối ra ngoài đắt tới mức gộp sau cùng
        giu_dinh = np.array([tuple(x) in khoa for x in o_toa(P).tolist()])
        o.vertex_groups.new(name='g').add(np.nonzero(~giu_dinh)[0].tolist(), 1, 'REPLACE')
        d.vertex_group, d.vertex_group_factor = 'g', 1000
    ti = muc / len(F)
    for _ in range(6):
        d.ratio = ti
        p, f, uv, _n = doc_luoi(o)
        if .97 * muc <= len(f) <= muc:
            break
        ti *= .985 * muc / len(f)
    bpy.data.objects.remove(o)
    giu = lanh(p, f)
    return p, f[giu], None if uv is None else uv.reshape(-1, 3, 2)[giu].reshape(-1, 2)


class Be:
    """Mặt nguồn để chép normal, trọng số, màu đỉnh sang bản giảm theo điểm gần nhất."""
    def __init__(self, L):
        self.L, self.c = L, L['P'][L['F']].astype('f8')
        self.cay = BVHTree.FromPolygons(L['P'].tolist(), L['F'].tolist())

    def tim(self, Q):
        kq = [self.cay.find_nearest(q) for q in Q.tolist()]
        t, q = np.array([k[2] for k in kq]), np.array([k[0] for k in kq])
        a, b, c = self.c[t].transpose(1, 0, 2)
        v0, v1, v2 = b - a, c - a, q - a
        d = lambda x, y: (x * y).sum(1)
        m = d(v0, v0) * d(v1, v1) - d(v0, v1) ** 2 + 1e-30
        v, w = (d(v1, v1) * d(v2, v0) - d(v0, v1) * d(v2, v1)) / m, (d(v0, v0) * d(v2, v1) - d(v0, v1) * d(v2, v0)) / m
        h = np.clip(np.stack([1 - v - w, v, w], 1), 0, 1)
        return self.L['F'][t], h / h.sum(1, keepdims=True), np.array([k[3] for k in kq])

    def lay(self, ten, i, h):
        return (self.L[ten][i] * h[..., None]).sum(1)

    def chep(self, P, F, UV, xa=False):
        """Bản giảm -> lưới có đủ normal, xương, màu, đã tách đỉnh ở đường nối."""
        goc = P[F].reshape(-1, 3)
        tam = np.repeat(P[F].mean(1), 3, 0)
        i, h, _ = self.tim(P)
        N = don_vi(self.lay('N', i, h))[F.reshape(-1)]
        # cạnh sắc: điểm nhích vào trong mặt cho normal khác hẳn thì lấy normal đó
        i2, h2, _ = self.tim(goc * .85 + tam * .15)
        trong = don_vi(self.lay('N', i2, h2))
        mat = np.repeat(don_vi(np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]])), 3, 0)
        sac = ((N * trong).sum(1) < math.cos(math.radians(40))) & ((trong * mat).sum(1) > (N * mat).sum(1) + .25)
        N[sac] = trong[sac]
        v = F.reshape(-1)
        ra = dict(P=P[v], N=N, UV=UV)
        if 'J' in self.L:
            n, k = len(P), max(int(self.L['J'].max()) + 1, 4)
            day = np.zeros((n, k))
            np.add.at(day, (np.arange(n)[:, None, None], self.L['J'][i]), self.L['W'][i] * h[..., None])
            J = np.argsort(-day, 1)[:, :4]
            W = np.take_along_axis(day, J, 1)
            J[W < .004] = 0
            W[W < .004] = 0
            ra.update(J=J[v], W=(W / W.sum(1, keepdims=True))[v])
        if 'C' in self.L:
            ra['C'] = self.lay('C', i, h)[v]
        return gon(ra, v, 700, 12) if xa else gon(ra, v)


def don_vi(n):
    return n / (np.linalg.norm(n, axis=1, keepdims=True) + 1e-20)


def gon(ra, v, buoc_uv=65535, buoc_n=200):
    """Góc tam giác -> đỉnh dùng chung. Bản nhìn từ xa dùng bước thô hơn cho đỡ tách đỉnh."""
    c = ra['P'].reshape(-1, 3, 3)
    mat = np.repeat(don_vi(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])), 3, 0)
    ra['N'] = don_vi(np.where(np.linalg.norm(ra['N'], axis=1, keepdims=True) < .5, mat, ra['N']))
    khoa = np.concatenate([v[:, None], np.round(ra['UV'] * buoc_uv).astype('i8'), np.round(ra['N'] * buoc_n).astype('i8')], 1)
    _, dau, nguoc = np.unique(khoa, axis=0, return_index=True, return_inverse=True)
    thu = np.argsort(np.argsort(dau))  # giữ thứ tự gặp trước để bộ đệm đỉnh GPU trúng nhiều
    L = {k: a[np.sort(dau)] for k, a in ra.items()}
    L['F'] = thu[nguoc.ravel()].reshape(-1, 3)
    return L


def manh_uv(L):
    """Số hiệu mảnh UV của từng tam giác (tam giác chung đỉnh đã tách thì cùng mảnh)."""
    _, v = np.unique(np.concatenate([np.round(L['P'] * 1e5), np.round(L['UV'] * 65535)], 1).astype('i8'), axis=0, return_inverse=True)
    f = v.ravel()[L['F']]
    _, so = connected_components(coo_matrix((np.ones(len(f) * 2), (f[:, [0, 1]].ravel(), f[:, [1, 2]].ravel())), (f.max() + 1,) * 2), directed=False)
    return so[f[:, 0]]


def chinh_uv(L0, P, F, UV, trai=False):
    """Lệnh giảm lưới kéo UV trượt ở đường nối. Chiếu lại: mỗi tam giác chọn một mảnh UV của LOD0
    rồi lấy UV tại điểm gần nhất trên đúng mảnh đó. Chỉ thay khi khớp bề mặt hơn bản cũ."""
    so = manh_uv(L0)
    be = Be(L0)
    c, cu = P[F], UV.reshape(-1, 3, 2)
    # bảy điểm trong mỗi tam giác để bầu mảnh và chấm điểm
    h = np.array([[1, 1, 1], [4, 1, 1], [1, 4, 1], [1, 1, 4], [3, 3, 1], [3, 1, 3], [1, 3, 3]], float)
    h /= h.sum(1, keepdims=True)
    q = np.einsum('kc,fcx->fkx', h, c).reshape(-1, 3)
    mat = np.array([be.cay.find_nearest(x)[2] for x in q.tolist()]).reshape(-1, 7)
    i, w, _ = be.tim(q)
    dich = be.lay('UV', i, w).reshape(-1, 7, 2)
    diem = lambda uv: np.median(np.linalg.norm(np.einsum('kc,fcx->fkx', h, uv) - dich, axis=-1), 1)
    tot, sai = cu.copy(), diem(cu)
    e, u = L0['P'][L0['F'][:, 1]] - L0['P'][L0['F'][:, 0]], L0['UV'][L0['F'][:, 1]] - L0['UV'][L0['F'][:, 0]]
    mat_do = np.median(np.linalg.norm(u, axis=1) / (np.linalg.norm(e, axis=1) + 1e-12))  # UV trên mỗi mét
    canh = np.linalg.norm(c - np.roll(c, 1, 1), axis=2).mean(1)
    ung = so[mat]
    for m in np.unique(ung):
        t = np.nonzero((ung == m).sum(1) >= 2)[0]
        if not len(t):
            continue
        b = Be(dict(L0, F=L0['F'][so == m]))
        i, w, _ = b.tim(c[t].reshape(-1, 3))
        uv = b.lay('UV', i, w).reshape(-1, 3, 2)
        d = np.median(np.linalg.norm(np.einsum('kc,fcx->fkx', h, uv) - dich[t], axis=-1), 1)
        hon = (d < .6 * sai[t]) & (sai[t] > .05 * canh[t] * mat_do)  # lệch ít thì để yên cho đỡ tách đỉnh
        tot[t[hon]], sai[t[hon]] = uv[hon], d[hon]
    if trai:
        trai_phang(L0, so, c, ung, tot, np.nonzero(sai > .12 * canh * mat_do)[0], mat_do)
    return tot.reshape(-1, 2)


def trai_phang(L0, so, c, ung, tot, xau, mat_do):
    """Tam giác vắt qua nhiều mảnh UV thì ảnh bị kéo thành sọc. Với vật tĩnh, trải phẳng vân của mảnh chính qua cả
    tam giác: có thể lấn sang mảnh bên cạnh nhưng vân giữ đúng cỡ, không thành sọc. Không dùng cho nhân vật."""
    p0, u0 = L0['P'][L0['F']].mean(1), L0['UV'][L0['F']].mean(1)
    for t in xau:
        m = np.bincount(ung[t]).argmax()
        k = np.nonzero(so == m)[0]
        tam = c[t].mean(0)
        k = k[np.argsort(((p0[k] - tam) ** 2).sum(1))[:24]]
        if len(k) < 6:
            continue
        x = (c[t][1] - c[t][0]) / np.linalg.norm(c[t][1] - c[t][0])
        y = np.cross(np.cross(c[t][1] - c[t][0], c[t][2] - c[t][0]), x)
        y /= np.linalg.norm(y)
        phang = lambda q: np.stack([(q - tam) @ x, (q - tam) @ y], 1)
        a, b = phang(p0[k]), u0[k]
        H = (a - a.mean(0)).T @ (b - b.mean(0))
        U, _, V = np.linalg.svd(H)
        R = U @ V  # chỉ xoay (có thể lật), cỡ vân lấy theo mật độ chung nên không bao giờ giãn
        uv = (phang(c[t]) - a.mean(0)) @ R * mat_do + b.mean(0)
        day = np.clip(uv, 0, 1) - uv
        tot[t] = np.clip(uv + day[np.abs(day).argmax(0), [0, 1]], 0, 1)


def bac(L, muc, trai=False, khoa=frozenset()):
    """Các bản nhẹ dần từ LOD0 L; mỗi bản giảm từ bản ngay trước."""
    be, ra = Be(L), []
    P, F, UV = L['P'], L['F'], L['UV'][L['F']].reshape(-1, 2)
    for m in muc:
        P, F, UV = giam(P, F, UV, max(m, 24), khoa)
        ra.append(be.chep(P, F, chinh_uv(L, P, F, UV, trai), xa=True))
    return ra


def lech(L0, Lk):
    """Bản nhẹ lệch khỏi LOD0: (lệch mặt lớn nhất 99%, lệch ảnh trung vị), mét."""
    r = np.random.default_rng(1)
    c = Lk['P'][Lk['F']]
    dt = np.linalg.norm(np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0]), axis=1)
    t, h = r.choice(len(dt), 3000, p=dt / dt.sum()), r.dirichlet((1, 1, 1), 3000)
    q, uv = (c[t] * h[..., None]).sum(1), (Lk['UV'][Lk['F'][t]] * h[..., None]).sum(1)
    be = Be(L0)
    i, w, xa = be.tim(q)
    # một đơn vị UV dài bao nhiêu mét trên vật
    e, u = L0['P'][L0['F'][:, 1]] - L0['P'][L0['F'][:, 0]], L0['UV'][L0['F'][:, 1]] - L0['UV'][L0['F'][:, 0]]
    met = np.median(np.linalg.norm(e, axis=1) / (np.linalg.norm(u, axis=1) + 1e-9))
    return np.percentile(xa, 99), np.median(np.linalg.norm(uv - be.lay('UV', i, w), axis=1)) * met


# ---------- nướng ảnh ----------
def uv_dung_duoc(UV, F):
    """UV nằm trong ô 0..1 và không chồng lên nhau thì mới nướng được."""
    if UV is None or UV.min() < -1e-4 or UV.max() > 1.0001:
        return False
    s, dem = 512, np.zeros((512, 512), 'i')
    for a, b, c in UV.reshape(-1, 3, 2) * s:
        x0, y0 = np.maximum(np.floor(np.minimum(np.minimum(a, b), c)), 0).astype(int)
        x1, y1 = np.minimum(np.ceil(np.maximum(np.maximum(a, b), c)), s).astype(int)
        y, x = np.mgrid[y0:y1, x0:x1] + .5
        d = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
        if abs(d) < 1e-9 or not x.size:
            continue
        v = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / d
        w = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / d
        dem[y0:y1, x0:x1] += (v > 0) & (w > 0) & (v + w < 1)
    return (dem > 1).sum() < .02 * max((dem > 0).sum(), 1)


def keo_sau_giam(P, F, UV):
    d = lambda c: np.cross(c[:, 1] - c[:, 0], c[:, 2] - c[:, 0])
    return kiem.keo_gian(np.stack([np.linalg.norm(d(P[F].astype('f8')), axis=1), np.abs(d(np.pad(UV.reshape(-1, 3, 2).astype('f8'), ((0, 0), (0, 0), (0, 1)))))[:, 2]], 1))[0]


def trai_uv(P, F, size, sac):
    o = dung('uv', P, F, np.zeros((len(F) * 3, 2)), sac=sac)
    chon([o], o)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=6 / size, margin_method='ADD')
    bpy.ops.object.mode_set(mode='OBJECT')
    _, _, UV, _ = doc_luoi(o)
    bpy.data.objects.remove(o)
    return np.clip(UV, 0, 1)


def trai_chung(xa, size, sac):
    """UV riêng cho các bản nhẹ, xếp chung một tấm. Bản sau nhìn từ xa gấp ba nên chỉ lấy nửa cỡ ảnh."""
    P = np.concatenate([p for p, _ in xa])
    dau = np.cumsum([0] + [len(p) for p, _ in xa])
    F = np.concatenate([f + d for (_, f), d in zip(xa, dau)])
    het = np.cumsum([0] + [len(f) for _, f in xa])
    uv = trai_uv(P, F, size, sac)
    for k in range(1, len(xa)):
        uv[het[k] * 3:] *= .5
    o = dung('xep', P, F, uv)
    chon([o], o)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=3 / size)
    bpy.ops.object.mode_set(mode='OBJECT')
    _, _, uv, _ = doc_luoi(o)
    bpy.data.objects.remove(o)
    return [np.clip(uv[i * 3:k * 3], 0, 1) for i, k in zip(het, het[1:])]


def chon(ds, chinh):
    bpy.ops.object.select_all(action='DESELECT')
    for o in ds:
        o.select_set(True)
    bpy.context.view_layer.objects.active = chinh


def bsdf(m):
    return next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None) if m and m.node_tree else None


def phat(m, kenh):
    """Cho vật liệu phát ra đúng một kênh của Principled. Trả về hàm trả lại như cũ."""
    nt, b = m.node_tree, bsdf(m)
    ra = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output)
    cu = ra.inputs['Surface'].links[0].from_socket
    if kenh == 'Occlusion':
        nhom = next((n for n in nt.nodes if n.type == 'GROUP' and 'Occlusion' in n.inputs), None)
        o = nhom.inputs['Occlusion'] if nhom and nhom.inputs['Occlusion'].links else None
    else:
        o = b.inputs[kenh]
    e = nt.nodes.new('ShaderNodeEmission')
    if o is None:
        e.inputs['Color'].default_value = (1, 1, 1, 1)
    elif o.links:
        nt.links.new(o.links[0].from_socket, e.inputs['Color'])
    else:
        v = o.default_value
        e.inputs['Color'].default_value = tuple(v) if hasattr(v, '__len__') else (v, v, v, 1)
    nt.links.new(e.outputs[0], ra.inputs['Surface'])

    def tra():
        nt.links.new(cu, ra.inputs['Surface'])
        nt.nodes.remove(e)
    return tra


def nuong(cap, size):
    """cap: [(object chi tiết cao, object nhẹ)], các object nhẹ dùng chung ô UV. Trả về ba ảnh màu, normal, ORM."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device, sc.render.threads_mode, sc.render.threads = 'CPU', 'FIXED', 3
    sc.render.bake.margin, sc.render.bake.use_clear = 0, False
    vl = [m for cao, _ in cap for m in cao.data.materials]
    for m in vl:
        if not bsdf(m):
            sys.exit(f'vật liệu {m and m.name}: cần node Principled BSDF để nướng')
        if bsdf(m).inputs['Alpha'].links:
            sys.exit(f'vật liệu {m.name}: có lỗ trong suốt (lá, rong). Loại này không nướng từ bản cao được, bỏ ra bằng --chon')

    def chay(kieu, canh, mau, kenh=None):
        im = bpy.data.images.new('nuong', canh, canh, alpha=True, float_buffer=True, is_data=True)
        im.pixels.foreach_set(np.zeros(canh * canh * 4, 'f'))
        sc.cycles.samples = mau
        tra = [phat(m, kenh) for m in {m.name: m for m in vl}.values()] if kenh else []
        for cao, nhe in cap:
            m = bpy.data.materials.new('dich')
            n = m.node_tree.nodes.new('ShaderNodeTexImage')
            n.image = im
            m.node_tree.nodes.active = n
            nhe.data.materials.clear()
            nhe.data.materials.append(m)
            # tia phải vượt qua chỗ hai bề mặt lệch nhau nhiều nhất, nhưng không tới được mặt bên kia
            P, F, _, _ = doc_luoi(cao)
            p, f, _, _ = doc_luoi(nhe)
            xa = max(Be(dict(P=p, F=f)).tim(P[:: max(1, len(P) // 4000)])[2].max(), Be(dict(P=P, F=F)).tim(p)[2].max())
            dai = np.ptp(P, 0).max()
            for khac in list(bpy.data.objects):
                khac.hide_render = khac not in (cao, nhe)
            chon([cao, nhe], nhe)
            bpy.ops.object.bake(type=kieu, use_selected_to_active=True, cage_extrusion=xa * 1.1 + dai * 5e-4,
                                max_ray_distance=xa * 2.5 + dai * 2e-3, normal_space='TANGENT', use_clear=False, margin=0)
            bpy.data.materials.remove(m)
        for t in tra:
            t()
        a = np.zeros(canh * canh * 4, 'f')
        im.pixels.foreach_get(a)
        bpy.data.images.remove(im)
        return a.reshape(canh, canh, 4)[::-1]

    nua = size // 2
    mau, nor = chay('EMIT', size, 4, 'Base Color'), chay('NORMAL', size, 8)
    nham, kim, kin = (chay('EMIT', nua, 4, k) for k in ('Roughness', 'Metallic', 'Occlusion'))
    ao = chay('AO', nua, 48)
    coc = nor[..., 3] > .5
    trung = coc & (np.linalg.norm(nor[..., :3], axis=-1) > .3)
    print(f'  nướng: {100 * (1 - trung.sum() / max(coc.sum(), 1)):.2f}% điểm ảnh bắn trượt (đã lấp bằng điểm gần nhất)')

    def lap(a, co):
        i = ndimage.distance_transform_edt(~co, return_distances=False, return_indices=True)
        return a[i[0], i[1]]
    nho = trung[::2, ::2] if nua * 2 == size else np.array(Image.fromarray(trung).resize((nua, nua))) > 0
    nho = nho & (ao[..., 3] > .5)
    c = np.clip(lap(mau[..., :3], trung), 0, 1)
    c = np.where(c <= .0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - .055)
    n = lap(nor[..., :3], trung)
    n = n * 2 - 1
    n = n / (np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9) * .5 + .5
    o = np.minimum(ndimage.median_filter(lap(ao[..., 0], nho), 3), lap(kin[..., 0], nho))
    orm = np.stack([AO_THAP + (1 - AO_THAP) * o, lap(nham[..., 0], nho), lap(kim[..., 0], nho)], -1)
    return [Image.fromarray(np.round(np.clip(x, 0, 1) * 255).astype('u1')) for x in (c, n, orm)]


# ---------- hai đường xuất ----------
def nhap(src):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    if src.endswith('.blend'):
        bpy.ops.wm.open_mainfile(filepath=os.path.abspath(src))
    else:
        bpy.ops.import_scene.gltf(filepath=src)


def khop(ten, mau):
    return any(fnmatch.fnmatchcase(ten, m) for m in mau) if mau else kiem.lod_cua(ten) == 0


def vat_tinh(a):
    dt = [o for o in bpy.context.scene.objects if o.type == 'MESH' and not o.hide_render and khop(o.name, a.chon)]
    if not dt:
        sys.exit('không có lưới nào khớp --chon')
    print('  nguồn:', ', '.join(o.name for o in dt))
    truc = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], 'f')  # Blender Z lên -> glTF Y lên
    for o in dt:
        M = np.array(o.matrix_world)
        if np.linalg.det(M[:3, :3]) < 0:
            sys.exit(f'{o.name}: tỉ lệ âm, hãy Apply Scale trong Blender trước')
    # gộp nguyên cả vật liệu và UV thành một bản chi tiết cao theo trục glTF
    ban = []
    for o in dt:
        me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get())
        M = np.eye(4)
        M[:3, :3] = truc
        me.transform(Matrix((M @ np.array(o.matrix_world)).tolist()))
        if not me.materials or None in list(me.materials):
            sys.exit(f'{o.name}: chưa có vật liệu')
        ban.append(bpy.data.objects.new(o.name + '_cao', me))
        bpy.context.scene.collection.objects.link(ban[-1])
    chon(ban, ban[0])
    if len(ban) > 1:
        bpy.ops.object.join()
    cao = ban[0]
    P, F, UV, _ = doc_luoi(cao)
    muc = a.lod or [round(a.tam_giac * t) for t in TI_LE]
    print(f'  bản chi tiết cao: {len(F)} tam giác')
    if len(F) <= muc[0]:
        print('  CẢNH BÁO nguồn không dày hơn LOD0, nướng normal không thêm được chi tiết')
    giu = not a.uv_moi and uv_dung_duoc(UV, F)
    p, f, uv = giam(P, F, UV if giu else None, muc[0])
    if not giu or not uv_dung_duoc(uv, f) or keo_sau_giam(p, f, uv) > 10:
        print('  trải UV mới cho LOD0' + (' (UV nguồn chồng nhau hoặc bị kéo giãn)' if UV is not None and not a.uv_moi else ''))
        uv = trai_uv(p, f, a.anh, a.goc)
    nhe = dung('nhe', p, f, uv, sac=a.goc)
    anh = nuong([(cao, nhe)], a.anh)
    def lay(o):
        p, f, uv, n = doc_luoi(o)
        return gon(dict(P=p[f.reshape(-1)], N=n, UV=uv), f.reshape(-1))
    lod = [lay(nhe)]
    if a.chung_uv:
        lod += bac(lod[0], muc[1:], trai=True)
    else:
        xa, p, f = [], lod[0]['P'], lod[0]['F']
        for m in muc[1:]:
            p, f, _ = giam(p, f, None, max(m, 24))
            xa.append((p, f))
        canh_xa = min(a.anh_xa, a.anh)
        nhe_xa = [dung('nhe', p, f, uv, sac=a.goc) for (p, f), uv in zip(xa, trai_chung(xa, canh_xa, a.goc))]
        anh_xa = nuong([(cao, o) for o in nhe_xa], canh_xa)
        lod += [lay(o) for o in nhe_xa]
    for L in lod:  # glTF: v hướng xuống
        L['UV'] = np.stack([L['UV'][:, 0], 1 - L['UV'][:, 1]], 1)

    def file(q, chi):
        g = Ghi(dict(asset=dict(version='2.0', generator='tools/blender/xuat.py'), scene=0, scenes=[dict(nodes=list(range(len(chi))))],
                     nodes=[dict(name=f'{a.ten}_LOD{k}', mesh=i) for i, k in enumerate(chi)], meshes=[], images=[], textures=[], materials=[],
                     samplers=[dict(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497)]))

        def vat_lieu(ten, bo):
            n = len(g.j['images'])
            for im, bot, t in zip(bo, (0, 0, 8), ('mau', 'normal', 'orm')):
                d, mm = nen(im, max(q - bot, 50), a.ktx2, t == 'mau')
                g.j['images'].append(dict(name=f'{ten}_{t}', mimeType=mm, bufferView=g.vung(d)))
                g.j['textures'].append(texture(len(g.j['images']) - 1, mm))
            g.j['materials'].append(dict(name=ten, pbrMetallicRoughness=dict(baseColorTexture=dict(index=n), metallicRoughnessTexture=dict(index=n + 2), metallicFactor=1, roughnessFactor=1),
                                         normalTexture=dict(index=n + 1), occlusionTexture=dict(index=n + 2)))
            return len(g.j['materials']) - 1
        gan = vat_lieu(a.ten, anh) if 0 in chi or a.chung_uv else None
        xa = gan if a.chung_uv else vat_lieu(a.ten + '_xa', anh_xa) if max(chi) else None
        for k in chi:
            g.j['meshes'].append(dict(name=f'{a.ten}_LOD{k}', primitives=[g.luoi(lod[k], xa if k else gan)]))
        return g

    het, q = list(range(len(lod))), a.chat_luong
    while True:
        g = file(q, het)
        if len(g.b) / 1024 < a.kb - 4 or q <= 66 or a.ktx2:
            break
        q = max(q - 4, 66)
    print(f'  WebP mức {q}')
    if a.tach_lod0:
        file(q, het[1:]).luu(a.ra)
        file(q, [0]).luu(a.ra_lod0)
    else:
        g.luu(a.ra)
    for k, L in enumerate(lod[1:], 1):
        x, y = lech(lod[0], L)
        print(f'  LOD{k} so với LOD0: mặt lệch tối đa {x * 1000:.1f} mm' + (f', ảnh trượt {y * 1000:.1f} mm' if a.chung_uv else ''))
    return np.ptp(lod[0]['P'], 0)[1], sum(len(L['F']) for L in lod[:1]), dung_luong(lod)


def dung_luong(lod):
    nang = [L['F'].size * 2 + len(L['P']) * (36 if 'J' in L else 28) for L in lod]
    return nang[0] / sum(nang)


def co_xuong(a, src):
    j, b = kiem.doc(src)
    if any('targets' in p for m in j['meshes'] for p in m['primitives']):
        sys.exit('model có shape key (morph), lệnh này chưa giữ được')
    node = [(i, n) for i, n in enumerate(j['nodes']) if 'mesh' in n and khop(n.get('name', ''), a.chon)]
    bo = [i for i, n in enumerate(j['nodes']) if 'mesh' in n and not khop(n.get('name', ''), a.chon)]
    luoi = {}
    for i, n in node:
        for k, p in enumerate(j['meshes'][n['mesh']]['primitives']):
            at = p['attributes']
            L = dict(P=kiem.mang(j, b, at['POSITION']).astype('f8'), N=kiem.mang(j, b, at['NORMAL']), UV=kiem.mang(j, b, at['TEXCOORD_0']).astype('f8'), F=kiem.mang(j, b, p['indices']).reshape(-1, 3).astype(int))
            if 'JOINTS_0' in at:
                W = kiem.mang(j, b, at['WEIGHTS_0']).astype('f8')
                L.update(J=kiem.mang(j, b, at['JOINTS_0'], False).astype(int), W=W / W.sum(1, keepdims=True))
            if 'COLOR_0' in at:
                C = kiem.mang(j, b, at['COLOR_0'])
                L['C'] = np.concatenate([C, np.ones((len(C), 4 - C.shape[1]))], 1)
            luoi[i, k] = L
    tong = sum(len(L['F']) for L in luoi.values())
    muc = a.lod or [0, round(tong * TI_LE[1]), round(tong * TI_LE[2])]
    if muc[0] and a.sai:
        sys.exit('chọn một: --sai hoặc số LOD0 khác 0 trong --lod')
    nuong_lai = 0 < muc[0] < tong
    print(f'  {len(node)} node, {tong} tam giác, {len(j.get("animations", []))} clip; LOD0 ' + (f'giảm còn {muc[0]} và nướng lại ảnh' if nuong_lai else 'giữ nguyên lưới gốc'))
    lod, moi, cao_nhe = {}, {}, {}
    vl = {m.name.split('.')[0]: m for m in bpy.data.materials}
    # cổ, cổ tay: hai node ráp mép với nhau, mép phải giữ y nguyên ở cả hai bên, không thì hở
    o_node = {k: set(map(tuple, o_toa(L['P']).tolist())) for k, L in luoi.items()}
    for khoa, L in luoi.items():
        goc = L
        mep = o_node[khoa] & set().union(*(o for k, o in o_node.items() if k != khoa))
        if nuong_lai:
            P, F, UV = giam(L['P'], L['F'], L['UV'][L['F']].reshape(-1, 2), max(32, round(len(L['F']) * muc[0] / tong)), mep)
            L = Be(L).chep(P, F, UV)
            k = j['meshes'][j['nodes'][khoa[0]]['mesh']]['primitives'][khoa[1]]['material']
            lat = lambda x: np.stack([x['UV'][:, 0], 1 - x['UV'][:, 1]], 1)[x['F']].reshape(-1, 2)
            m = vl.get(j['materials'][k]['name'])
            o1 = dung('cao', goc['P'], goc['F'], lat(goc), goc['N'][goc['F']].reshape(-1, 3), m)
            o2 = dung('nhe', L['P'], L['F'], lat(L), L['N'][L['F']].reshape(-1, 3))
            cao_nhe.setdefault(anh_cua(j, k), []).append((o1, o2))
        elif sai := a.sai.get(j['nodes'][khoa[0]]['name'], a.sai.get('', 0)):
            L, xa = got(L, sai / 1000, mep)
            print(f'    {j["nodes"][khoa[0]]["name"]:<12}{len(goc["F"]):>6} -> {len(L["F"]):>5} tam giác, {len(goc["P"]):>5} -> {len(L["P"]):>5} đỉnh, lệch {xa * 1000:.2f} mm')
        if mep:
            print(f'    {j["nodes"][khoa[0]]["name"]}: khoá {len(mep)} đỉnh mép ráp với node khác')
        lod[khoa] = [L] + bac(L, [round(len(goc['F']) * min(m / tong * a.giu.get(j['nodes'][khoa[0]]['name'], 1), 1)) for m in muc[1:]], khoa=mep)
    for bo_anh, cap in cao_nhe.items():
        canh = min(a.anh, max(Image.open(io.BytesIO(kiem.khuc(j, b, j['images'][k]['bufferView']))).size[0] for k in bo_anh if k is not None))
        for k, im in zip(bo_anh, nuong(cap, canh)):
            if k is not None:
                moi[k] = im

    def file(muc_chi):
        """muc_chi: các mức có trong file; mức đầu nằm ở node gốc, còn lại là node ngoài cảnh."""
        g = Ghi(j)
        g.j['meshes'] = []
        g.j['asset'] = dict(version='2.0', generator=f'{j["asset"].get("generator", "")} + tools/blender/xuat.py'.strip(' +'))
        doi = {}

        def chep(i, quay=False):
            if i not in doi:
                A, t = j['accessors'][i], kiem.mang(j, b, i, False)
                if quay and t.dtype == np.float32:  # góc quay 16 bit: sai dưới 0,003 độ
                    doi[i] = g.so(np.round(np.clip(t, -1, 1) * 32767).astype('h'), A['type'], chuan=True)
                else:
                    doi[i] = g.so(t, A['type'])
                    g.j['accessors'][doi[i]].update({k: A[k] for k in ('min', 'max', 'normalized') if k in A})
            return doi[i]
        for s in g.j.get('skins', []):
            if 'inverseBindMatrices' in s:
                s['inverseBindMatrices'] = chep(s['inverseBindMatrices'])
        if muc_chi == [0] and a.tach_lod0:
            for k in ('images', 'textures', 'samplers', 'materials', 'animations'):
                g.j.pop(k, None)
        for an in g.j.get('animations', []):
            quay = {c['sampler'] for c in an['channels'] if c['target']['path'] == 'rotation'}
            for k, s in enumerate(an['samplers']):
                if s.get('interpolation') == 'LINEAR':  # mặc định của glTF
                    s.pop('interpolation')
                s['input'], s['output'] = chep(s['input']), chep(s['output'], k in quay)
        bo_anh = [anh_cua(j, k) for k in range(len(j.get('materials', [])))]
        mau, la_normal = {x[0] for x in bo_anh}, {x[1] for x in bo_anh}
        co_anh_rieng = {i: c for m, x in zip(j.get('materials', []), bo_anh) for i, c in zip(x, a.co_anh.get(m['name'], ()))}
        for k, im in enumerate(g.j.get('images', [])):
            d, mm = kiem.khuc(j, b, im['bufferView']), im.get('mimeType')
            pil = moi.get(k) or Image.open(io.BytesIO(d))
            canh = min(a.anh, co_anh_rieng.get(k, a.anh))
            q = a.chat_luong
            if k in moi or mm != 'image/webp' or max(pil.size) > canh or a.ktx2:
                if max(pil.size) > canh:
                    pil = thu_normal(pil, canh) if k in la_normal else pil.resize([round(x * canh / max(pil.size)) for x in pil.size], Image.LANCZOS)
                d, mm = nen(mo_mau(pil), q, a.ktx2, k in mau)
            while a.kb_anh and len(d) > a.kb_anh * 1024 and q > 50 and not a.ktx2:
                q -= 4
                d, mm = nen(mo_mau(pil), q)
            im.update(mimeType=mm, bufferView=g.vung(d))
        for t in g.j.get('textures', []):
            k = nguon_anh(t)
            t.pop('source', None)
            t['extensions'] = texture(k, g.j['images'][k]['mimeType'])['extensions']
        for i in bo:
            g.j['nodes'][i].pop('mesh')
        for i, n in node:
            goc, them = g.j['nodes'][i], []
            for vt, l in enumerate(muc_chi):
                ps = []
                for k, p in enumerate(j['meshes'][n['mesh']]['primitives']):
                    ps.append(g.luoi(lod[i, k][l], p.get('material') if 'materials' in g.j else None))
                g.j['meshes'].append(dict(name=n['name'] + (f'_LOD{l}' if l else ''), primitives=ps))
                if vt == 0:
                    goc['mesh'] = len(g.j['meshes']) - 1
                else:
                    giong = {k: copy.deepcopy(n[k]) for k in ('skin', 'translation', 'rotation', 'scale', 'matrix') if k in n}
                    g.j['nodes'].append(dict(giong, name=f'{n["name"]}_LOD{l}', mesh=len(g.j['meshes']) - 1))
                    them.append(len(g.j['nodes']) - 1)
            if them:
                goc['extras'] = dict(goc.get('extras') or {}, lod=them)
        return g
    het = list(range(len(muc)))
    if a.tach_lod0:
        file(het[1:]).luu(a.ra)
        file([0]).luu(a.ra_lod0)
    else:
        file(het).luu(a.ra)
    for k in het[1:]:
        do = [(*lech(v[0], v[k]), j['nodes'][i]['name']) for (i, _), v in lod.items()]
        x, y = max(do), max((d[1], d[2]) for d in do)
        print(f'  LOD{k} so với LOD0: mặt lệch tối đa {x[0] * 1000:.1f} mm ({x[2]}), ảnh trượt tối đa {y[0] * 1000:.1f} mm ({y[1]})')
    het_dinh = np.concatenate([L['P'] for L in luoi.values()])
    # con vật, người đổi tư thế nên tính theo chiều dài nhất
    return np.ptp(het_dinh, 0).max(), tong, sum(dung_luong(v) * v[0]['F'].size for v in lod.values()) / sum(v[0]['F'].size for v in lod.values())


def mo_mau(im):
    return im.convert('RGBA' if im.mode in ('RGBA', 'P', 'LA') else 'RGB')


def thu_normal(im, canh):
    """Thu nhỏ ảnh normal rồi kéo vector về dài bằng 1, không thì gờ bị bẹt."""
    n = np.asarray(im.convert('RGB'), 'f') / 127.5 - 1
    n = np.stack([np.asarray(Image.fromarray(n[..., k]).resize((canh, canh), Image.BOX if im.size[0] % canh == 0 else Image.LANCZOS)) for k in range(3)], -1)
    n /= np.linalg.norm(n, axis=-1, keepdims=True) + 1e-9
    return Image.fromarray(np.round(n * 127.5 + 127.5).clip(0, 255).astype('u1'))


def got(L, sai, khoa=frozenset()):
    """Bớt tam giác của LOD0 tới khi bề mặt lệch `sai` mét hoặc ảnh trượt quá nửa chừng đó. Trả về (lưới, lệch)."""
    be = Be(L)
    for ti in np.arange(.5, .96, .05):
        P, F, UV = giam(L['P'], L['F'], L['UV'][L['F']].reshape(-1, 2), round(len(L['F']) * ti), khoa)
        m = be.chep(P, F, chinh_uv(L, P, F, UV))
        xa = max(be.tim(m['P'])[2].max(), np.percentile(Be(m).tim(L['P'])[2], 99.5))
        if xa <= sai and lech(L, m)[1] <= sai / 2 and len(m['P']) < len(L['P']):
            return m, xa
    return L, 0


def nguon_anh(t):
    for e in t.get('extensions', {}).values():
        if 'source' in e:
            return e['source']
    return t['source']


def anh_cua(j, k):
    """Chỉ số ảnh (màu, normal, ORM) của vật liệu k."""
    m = j['materials'][k]
    p = m.get('pbrMetallicRoughness', {})
    return tuple(nguon_anh(j['textures'][t['index']]) if t else None for t in (p.get('baseColorTexture'), m.get('normalTexture'), p.get('metallicRoughnessTexture')))


def blend_co_xuong(src):
    """File .blend có xương: cho Blender xuất GLB tạm rồi đi chung một đường."""
    for o in bpy.context.scene.objects:
        for m in (s.material for s in o.material_slots if o.type == 'MESH'):
            b = bsdf(m)
            for k in ('Base Color', 'Roughness', 'Metallic'):
                if b and b.inputs[k].links and not co_anh(b.inputs[k].links[0].from_node):
                    sys.exit(f'vật liệu {m.name}: {k} là node tính toán. Model có xương cần nướng ra ảnh trước khi xuất')
    tam = os.path.join(tempfile.mkdtemp(), 'tam.glb')
    bpy.ops.export_scene.gltf(filepath=tam, export_format='GLB', export_image_format='AUTO', export_animation_mode='ACTIONS')
    return tam


def co_anh(n, sau=0):
    return n.type == 'TEX_IMAGE' or sau < 6 and any(co_anh(l.from_node, sau + 1) for i in n.inputs for l in i.links)


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('nguon')
    a.add_argument('ra')
    a.add_argument('--loai', choices=kiem.LOAI, required=True)
    a.add_argument('--ten')
    a.add_argument('--lod', type=lambda s: [int(x) for x in s.split(',')])
    a.add_argument('--anh', type=int)
    a.add_argument('--kb', type=float)
    a.add_argument('--chon', type=lambda s: s.split(','))
    a.add_argument('--chi', type=lambda s: s.split(','), help='node mặc cùng lúc, để tính tam giác và chụp')
    a.add_argument('--goc', type=float)
    a.add_argument('--uv-moi', action='store_true')
    a.add_argument('--chung-uv', action='store_true')
    a.add_argument('--anh-xa', type=int, default=512)
    a.add_argument('--chat-luong', type=int, default=84)
    a.add_argument('--cao', type=float)
    a.add_argument('--tach-lod0', action='store_true')
    a.add_argument('--ktx2', action='store_true')
    a.add_argument('--chup')
    a.add_argument('--giu', type=lambda s: {k: float(v) for k, v in (x.split('=') for x in s.split(','))}, default={})
    a.add_argument('--sai', type=lambda s: {k: float(v) for k, _, v in (x.rpartition('=') for x in s.split(','))}, default={})
    a.add_argument('--co-anh', type=lambda s: {k: [int(c) for c in v.split('/')] for k, v in (x.split('=') for x in s.split(','))}, default={})
    a.add_argument('--kb-anh', type=float)
    a.add_argument('--clip', default='')
    a = a.parse_args()
    a.tam_giac, kb, anh = kiem.LOAI[a.loai]
    a.kb, a.anh = a.kb or kb, a.anh or anh
    if any(x % 4 for x in (a.anh, a.anh_xa, *(c for v in a.co_anh.values() for c in v))):
        sys.exit('cỡ ảnh phải chia hết cho 4')
    if a.lod and a.lod != [0] and (len(a.lod) < 2 or sorted(a.lod[1:], reverse=True) != a.lod[1:]):
        sys.exit('--lod cần ít nhất hai số giảm dần, ví dụ 4000,1200,320; model có xương chỉ cần LOD0 thì ghi 0')
    a.ra = os.path.abspath(a.ra)
    if a.ra == os.path.abspath(a.nguon):
        sys.exit('file ra trùng file nguồn')
    a.ten = a.ten or os.path.splitext(os.path.basename(a.ra))[0]
    a.ra_lod0 = re.sub(r'\.glb$', '', a.ra) + '-lod0.glb'
    os.makedirs(os.path.dirname(a.ra), exist_ok=True)
    print(f'{a.nguon} -> {a.ra}')
    nhap(a.nguon)
    if a.nguon.endswith('.blend'):
        xuong = any(m.type == 'ARMATURE' for o in bpy.context.scene.objects for m in o.modifiers)
        src = blend_co_xuong(a.nguon) if xuong else a.nguon
    else:
        src, xuong = a.nguon, bool(kiem.doc(a.nguon)[0].get('skins'))
    if a.lod == [0] and (not xuong or a.tach_lod0):
        sys.exit('--lod 0 chỉ dùng cho model có xương, không đi cùng --tach-lod0')
    cao, _, phan = co_xuong(a, src) if xuong else vat_tinh(a)
    cao = a.cao or float(cao)
    xa = [cao / (2 * t * math.tan(math.radians(FOV / 2))) for t in DOI]
    if a.lod != [0]:
        print(f'  đổi LOD (vật {cao:.2f} m, fov dọc {FOV}): LOD1 từ {xa[0]:.2f} m, LOD2 từ {xa[1]:.2f} m')
    if phan > .5 and not a.tach_lod0 and a.lod != [0]:
        print(f'  LOD0 chiếm {phan:.0%} dung lượng lưới: cân nhắc --tach-lod0 để nạp ngầm')
    hong = False
    for f in [a.ra] + ([a.ra_lod0] if a.tach_lod0 else []):
        ket = kiem.kiem(f, a.lod[0] if a.lod and a.lod[0] else a.tam_giac, a.kb, a.anh, a.chi, a.ktx2, a.loai not in kiem.CONG_DON)
        kiem.in_bang(f, ket)
        hong |= bool(ket[0])
    if a.chup:
        if a.tach_lod0:
            print('  --chup không đi cùng --tach-lod0, bỏ qua')
        else:
            lenh = ['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'so-lod.cjs'), a.ra, a.chup, *map(str, xa), ','.join(a.chi or []), a.clip]
            hong |= subprocess.run(lenh).returncode != 0
    sys.exit(hong)


if __name__ == '__main__':
    import bpy
    from mathutils import Matrix
    from mathutils.bvhtree import BVHTree
    main()
