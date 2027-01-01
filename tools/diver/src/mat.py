"""Dáng đầu, mí, lông mi, lông mày và ráp đầu. Dùng lại cho mọi người: mọi khác biệt nằm trong mh/nguoi/<tên>.json.

Chia việc: mat.py (dáng, mí, mi, mày, ráp), toc.py (tóc), da_mat.py (da mặt), mat_cau.py (nhãn cầu).
Lưới gốc: MakeHuman base.obj, giữ thứ tự đỉnh. Đầu có tên khoảng 5.000 tam giác (Bảy tới 7.000), dân làng 2.000, tóc tính riêng.
Hệ trục: mét, Y lên, mặt nhìn +Z, bên trái người là +X; EYE = tâm nhãn cầu trái. Kích thước trong JSON tính bằng dm.
Node trong GLB: 'body' (đầu, tóc, mắt; luôn hiện), dùng chung ảnh với 'skin' và 'hands'. Tóc, mày, mi là tam giác đặc.
hero.py gọi, `nguoi` là nội dung JSON:
  toc.zones(P, nguoi['toc']) -> hair, top, cap      0..1 theo đỉnh: có tóc, tóc dài, độ nâng khối nền
  toc.volume(P) -> mét                              độ bồng; khối nền da đầu nâng lên cap * volume * .85
  toc.hair(P, N, strips, nguoi['toc']) -> [(P, N, UV, F, W, True), ...]   P, N là da đầu chưa nâng; xem toc.piece()
  the_toc.py (đang làm) sẽ thay toc.hair và mat.brows: nhận da đầu dày, trả node con 'toc' của 'body', vật liệu MASK, ảnh 1K riêng
  da_mat.paint(p, mau, nham, cao, at, fine, nguoi) -> mau, nham, cao      mỗi hàng một điểm ảnh; màu tuyến tính, cao mm
  mat_cau.paint(p, at, nguoi) -> mau, nham, cao
Thuộc tính at[...] (n,1): hair, top, cap, lip (môi), lash (viền mí trên), slit (khe miệng), ao, headw (1 ở đầu), crease.
at['goc'] (n,3): vị trí trên base.obj gốc, mét, tính từ giữa hai mắt. Vẽ theo cái này chứ đừng theo p hay UV thì mặt nào cũng đúng chỗ.
Nhãn cầu có at['eye'] (n,3): hướng từ tâm nhãn cầu, +Z ra trước. strips.T là các ô ảnh của lọn tóc (body.hair_strips).
Thử nhanh một cái đầu: thu_mat.py <ra.glb>, khoảng 30 giây.
"""
import json, os
import numpy as np
from scipy.interpolate import PchipInterpolator
from scipy.spatial import cKDTree
import body as B
from bakelib import lin, mix, ss
from toc import piece

EYE, unit = B.J_EYE, B.unit
MH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'mh')


def person(name):
    return json.load(open(os.path.join(MH, 'nguoi', name + '.json')))


def group_faces(*names):
    group, faces = None, []
    for line in open(os.path.join(MH, 'base.obj')):
        if line.startswith('g '):
            group = line.split()[1]
        elif line.startswith('f ') and group in names:
            f = [int(x.split('/')[0]) - 1 for x in line.split()[1:]]
            faces.append(f if len(f) == 4 else f + [f[-1]])
    return np.array(faces)


def soft(P):
    """Chỗ vuốt phẳng cho trẻ: bọng dưới mắt, rãnh cạnh mũi"""
    x, y, z = np.abs(P[:, 0]), P[:, 1] - EYE[1], P[:, 2] - EYE[2]
    g = lambda cx, cy, rx, ry: np.exp(-((x - cx) / rx) ** 4 - ((y - cy) / ry) ** 4) * (z > -.05)
    return np.clip(g(.032, -.026, .026, .012) + g(.039, -.050, .012, .020), 0, 1)


def wings(m, k):
    """Cánh mũi: rãnh vòng trên cánh và phần cánh phồng nhẹ, vẽ theo mặt gốc. Trả độ nhô (mét) dọc pháp tuyến."""
    g3 = m.A['goc'] * 1e3
    x, y = np.abs(g3[:, 0]), g3[:, 1]
    near, side = np.full(len(x), 99.), np.array([(11.5, -32), (15, -29.8), (18.8, -32.5), (20.6, -38), (19.8, -44)])
    for a, b in zip(side[:-1], side[1:]):
        d = b - a
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / (d @ d), 0, 1)
        near = np.minimum(near, np.hypot(x - a[0] - t * d[0], y - a[1] - t * d[1]))
    front = ss(14, 19, g3[:, 2])
    bump = np.exp(-((x - 15.5) / 3.4) ** 2 - ((y + 38) / 5) ** 2)
    return m.smooth((bump * .0009 - np.exp(-(near / 1.7) ** 2) * .0011) * front * k, 1)


def nostrils(m, k):
    """Lỗ mũi thật: lõm lên trong đáy mũi, hơi chếch ra sau. Trả độ dời (mét)."""
    g3 = m.A['goc'] * 1e3
    x, y, z = np.abs(g3[:, 0]), g3[:, 1], g3[:, 2]
    hole = np.exp(-(((x - 9.2) / 3.1) ** 2 + ((z - 31.5) / 4.2) ** 2) ** 1.5) * ss(-39.5, -41, y) * ss(-50, -47.5, y)
    m.A['lo_mui'] = hole
    return hole[:, None] * np.stack([0 * x, 0 * x + .0062, 0 * x - .0015], 1) * k


def calm(m):
    """Pháp tuyến da, trừ gờ mi, mép môi, rãnh cánh mũi: gờ mảnh ở đó lấy pháp tuyến của da liền bên, để sáng tối cùng da quanh nó.
    Từng ép chúng nhìn thẳng ra trước: bên má khuất nắng thì riêng bờ môi vẫn bắt nắng, thành chấm trắng ở khoé miệng và cánh mũi."""
    n, x, y, z = m.normals(), np.abs(m.A['goc'][:, 0]), m.A['goc'][:, 1], m.A['goc'][:, 2]
    wing = np.exp(-((x - .020) / .007) ** 2 - ((y + .036) / .011) ** 2) * ss(-.055, -.025, z)
    rim = np.clip(np.maximum.reduce([m.A['bo_mi'], m.A['slit'], wing * 1.3]), 0, 1)
    own = (1 - rim) ** 4 + 1e-5
    skin = m.smooth(np.column_stack([n * own[:, None], own]), 40)            # trung bình của da ngoài gờ, lan vào trong gờ
    return unit(n + (unit(skin[:, :3]) - n) * (.92 * rim)[:, None])


def lower(hi, target, up):
    """Lưới nhẹ: đầu giữ nguyên các vòng lưới MakeHuman (mí, miệng, tai gọn), chỉ thân giảm tam giác. Cùng một lưới nên cổ không hở."""
    Q, n = hi.cage
    face, corner = np.nonzero(hi.Q < n)                      # đỉnh gốc đứng đầu, mỗi mặt gốc chia thành một cụm mặt liền nhau
    owner, T = face * len(Q) // len(hi.Q), np.zeros((len(Q), 4, 2))
    for k in range(4):
        on = Q[owner, k] == hi.Q[face, corner]
        T[owner[on], k] = hi.T[face[on], corner[on]]
    assert (T.reshape(-1, 2).any(1)).all()
    low = B.Mesh(hi.P[:n], Q, T, N=hi.N[:n], W=hi.A['W'][:n])
    o = B.to_bpy(low)
    mod = o.modifiers.new('d', 'DECIMATE')
    mod.ratio = min(1, target / len(low.tri()[0]))
    free = o.vertex_groups.new(name='free')                  # trọng số 0 là không đụng tới
    up = up[::len(hi.Q) // len(Q)]
    ring = np.intersect1d(Q[up], Q[~up])                     # vòng cổ nơi hai bộ ảnh gặp nhau: khoá cứng, không thì hở hoặc lệch hình
    k = 1 - ss(.0, .5, hi.A['headw'][:n])
    k[ring] = 0
    for i, k in enumerate(k):
        free.add([i], float(k), 'REPLACE')
    mod.vertex_group, mod.vertex_group_factor = 'free', .1
    lo = B.from_bpy(o)
    B.drop(o)
    A = B.transfer(lo.P, low)
    ix, uv, f = B.weld_split(lo)
    return [(lo.P[ix], unit(A['N'][ix]), uv, f, A['W'][ix], False)]


def eyeballs():
    """Nửa trước hai nhãn cầu, mịn và tròn đều. Thuộc tính eye: hướng trên nhãn cầu, trục z là hướng nhìn."""
    Q = group_faces('helper-l-eye', 'helper-r-eye')
    P = B.BP.copy()
    Q = Q[P[Q].mean(1)[:, 2] > EYE[2] + .0]
    m = B.Mesh(P, Q, P[Q][..., :2], W=B.head_only(len(P))).take(np.arange(len(Q)))
    m = B.subdivide(m, 1)
    dirs, r = np.zeros_like(m.P), None
    for s in (1, -1):
        on = m.P[:, 0] * s > 0
        c = np.array([s * EYE[0], EYE[1], EYE[2]])
        d = unit(m.P[on] - c)
        r = np.linalg.norm(m.P[on] - c, axis=1).mean() * 1.012
        m.P[on] = c + d * r
        dirs[on] = d
    m.A['eye'] = dirs
    return m


def lid_rims(m):
    """Mép mí trên nhìn từ trước của hai mắt, 24 điểm từ khoé trong ra khoé ngoài: nơi da mí vừa hết, tròng mắt bắt đầu lộ"""
    near = np.flatnonzero((np.abs(m.P[m.Q].mean(1) - EYE * [0, 1, 1]) < [.06, .03, .05]).all(1))
    eye, skin = m.take(near), eyeballs()
    lid, ball = B.bvh(eye.P, eye.tri()[0]), B.bvh(skin.P, skin.tri()[0])
    depth = lambda tree, x, y: (lambda hit: -1. if hit is None else hit[2])(tree.ray_cast((x, y, 1.), (0, 0, -1))[0])
    out = []
    for s in (1, -1):
        rim = []
        for x in np.linspace(EYE[0] - .022, EYE[0] + .024, 70):
            ys = np.arange(EYE[1] + .014, EYE[1] - .012, -.00025)
            z = np.array([(depth(lid, s * x, y), depth(ball, s * x, y)) for y in ys])
            bare = np.flatnonzero(z[:, 1] > z[:, 0])
            if len(bare) and bare[0]:
                rim.append([s * x, ys[bare[0] - 1], z[bare[0] - 1, 0]])
        rim = np.array(rim)
        out.append(np.stack([np.interp(np.linspace(0, 1, 24), np.linspace(0, 1, len(rim)), c) for c in rim.T], 1))
    return out


def over_rim(P, rims):
    """Độ cao trên mép mí (mm) và vị trí ngang 0..1 từ khoé trong; ngoài vùng mí trả 99"""
    up, u = np.where(P[:, 1] > EYE[1], 99., -99.), np.full(len(P), -1.)
    for rim in rims:
        x, r = P[:, 0] * np.sign(rim[0, 0]), np.abs(rim[:, 0])
        t = (x - r[0]) / (r[-1] - r[0])
        on = (t > -.25) & (t < 1.4) & (P[:, 2] > EYE[2] - .01) & (np.abs(P[:, 1] - EYE[1]) < .03)
        y = np.interp(x, r, rim[:, 1]) - .0016 * np.clip((t - 1) / .4, 0, 1)
        up[on], u[on] = (P[on, 1] - y[on]) * 1e3, t[on]
    return up, u


def margins(m, eyes):
    """Gờ mi trên và dưới. Trên da: 'bo_mi' 1 ở sát nhãn cầu; trên nhãn cầu: 'mep' là quãng cách tới da (mm) để nướng bóng mi."""
    r = np.linalg.norm(eyes.P[eyes.P[:, 0] > 0] - EYE, axis=1).mean()
    d = np.linalg.norm(np.stack([np.abs(m.P[:, 0]), m.P[:, 1], m.P[:, 2]], 1) - EYE, axis=1) - r
    m.A['bo_mi'] = ss(.0042, .0013, d) * (m.P[:, 2] > EYE[2])
    eyes.A['mep'] = np.minimum(cKDTree(m.P).query(eyes.P)[0] * 1e3, 20)


def double_lid(c, h, at, mi):
    """Nếp mí đôi: khe mảnh chạy song song mép mí, da phía trên gờ nhẹ xuống. Vẽ ở từng điểm ảnh nên nét gọn."""
    up, u = at['mi'][:, 0] * 10, at['mi'][:, 1]
    high = mi['cao'] * np.interp(u, [-.2, .1, .5, 1, 1.35], [.45, .72, 1, .95, .8])
    edge = ss(-.18, .12, u) * ss(1.2, .96, u)
    d = up - high
    fold = np.exp(-(d / .55) ** 2) * edge
    shade = np.exp(-(np.minimum(d, 0) / 1.1) ** 2 - (np.maximum(d, 0) / .5) ** 2) * edge
    c = mix(c, c * lin('a8705c'), np.clip(shade * .55 + fold * .55, 0, .9) * mi['dam'])
    return c, h + mi['dam'] * (.25 * np.exp(-((d - 1.3) / .9) ** 2) * edge - 1.0 * fold)


def lashes(rims, strips, mi):
    """Mi trên: viền đen liền bám mép mí, mép ngoài tách thành cụm nhọn cong lên, dài dần ra đuôi mắt"""
    out, n, rng = [], 41, np.random.default_rng(8)
    for rim in rims:
        x, u, s = np.linspace(0, 1, len(rim)), np.linspace(0, 1, n), np.sign(rim[0, 0])
        rim = np.stack([np.convolve(np.pad(c, 2, 'edge'), np.ones(5) / 5, 'valid') for c in rim.T], 1)
        root = np.stack([np.interp(np.linspace(.05, 1, n), x, c) for c in rim.T], 1) + [0, 0, .0010]
        low, top = root - [0, .0003, 0], root + np.array([0, 1, .15]) * (.0003 + .0006 * u * ss(1, .9, u))[:, None]
        way = unit(np.stack([s * (-.35 + 1.5 * u + rng.normal(0, .22, n)), .75 + 0 * u, .9 - .4 * u], 1))
        tip = root + way * ((mi['dai'] * (.5 + .7 * u)) * np.where(np.arange(n) % 2, rng.uniform(.65, 1.1, n), .10) * ss(-.08, .15, u))[:, None]
        P, F = np.concatenate([low, top, tip]), []
        for k in range(n - 1):
            for a in (0, n):
                F += [[a + k, a + k + 1, a + n + k + 1], [a + k, a + n + k + 1, a + n + k]]
        out.append(piece(P, np.tile([0, -.6, .8], (3 * n, 1)), F, strips.T[0], np.tile(u * .2 + .4, 3), np.r_[np.full(2 * n, .5), np.full(n, .6)]))
    return out


def mouth_plug(skin, strips):
    """Lòng miệng tối, dính liền vào mép môi của lưới nhẹ: khoang miệng đã bỏ, hở một chút ở khoé là nhìn xuyên qua đầu ra nước."""
    Q, n = skin.cage
    e = np.sort(np.concatenate([Q[:, [k, (k + 1) % 4]] for k in range(4)]), 1)
    e, c = np.unique(e[e[:, 0] != e[:, 1]], axis=0, return_counts=True)
    e = e[(c == 1) & skin.A['mep_moi'][e].min(1).astype(bool)]
    a, b = skin.P[e[:, 0]], skin.P[e[:, 1]]
    ring, k = np.concatenate([a, b]), len(e)
    P = np.concatenate([ring, [[0, ring[:, 1].mean(), ring[:, 2].min() - .004]]])      # mọi cạnh về một điểm sau răng: kín theo cách dựng
    F = np.stack([np.arange(k), np.arange(k) + k, np.full(k, 2 * k)], 1)
    F = np.concatenate([F, F[:, ::-1]])                                     # vật liệu một mặt: dựng cả hai chiều
    return [piece(P, np.tile([0, -.9, .44], (len(P), 1)), F, strips.T[0], np.full(len(P), .5), np.full(len(P), .5))]


def brow_mask(P, may):
    """Nền mờ dưới lông mày"""
    x, d = np.abs(P[:, 0]) * 10, (P[:, 1] - EYE[1]) * 10
    c = np.clip(x, may['x'][0], may['x'][-1])
    mid, w = PchipInterpolator(may['x'], may['cao'])(c), PchipInterpolator(may['x'], may['rong'])(c)
    return np.exp(-np.abs((d - mid) / (w * 1.25)) ** 2.6) * ss(may['x'][0] - .04, may['x'][0] + .07, x) * ss(may['x'][-1] + .095, may['x'][-1] - .015, x) * (P[:, 2] > EYE[2] - .04)


def brows(tree, strips, may):
    """Từng sợi lông mày: tam giác mảnh, đầu mày dựng lên, đuôi mày xuôi ra."""
    rng = np.random.default_rng(5)
    mid, wid = PchipInterpolator(may['x'], may['cao']), PchipInterpolator(may['x'], may['rong'])
    P, N, F = [], [], []
    for s in (1, -1):
        for x in rng.beta(1.15, 1.25, may['so_soi']) * (may['x'][-1] - may['x'][0]) + may['x'][0]:
            t = (x - may['x'][0]) / (may['x'][-1] - may['x'][0])
            r = np.clip(rng.normal(0, .48), -1, 1)
            at = lambda x, d: np.array([s * x * .1, EYE[1] + d * .1])
            slope = float(mid.derivative()(x))
            lean = np.array([s, max(0, .9 * (1 - t / .25)) + slope - r * .5 * min(1, 3 * t) + rng.normal(0, .12)])
            lean /= np.linalg.norm(lean)
            a = at(x, float(mid(x) + r * wid(x) * .9))
            L = rng.uniform(.0055, .0095) * (1 - .3 * t)
            side, w = np.array([-lean[1], lean[0]]), rng.uniform(.00030, .00042)
            ring = []
            for q, lift in ((a - side * w, .0002), (a + side * w, .0002), (a + lean * L, .0011)):
                hit = tree.ray_cast((q[0], q[1], 1.), (0, 0, -1))
                ring.append(np.array(hit[0]) + np.array(hit[1]) * lift)
                N.append(np.array(hit[1]))
            F.append([len(P), len(P) + 1, len(P) + 2])
            P += ring
    n = len(P)
    return [piece(P, N, F, strips.T[1], np.tile([.45, .55, .5], n // 3), np.tile([.5, .5, .55], n // 3))]
