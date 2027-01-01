"""Bảy, 24 tuổi: thân trần sáu múi, tóc, quần đùi, găng len. build() trả về các node rời để bật tắt theo đồ đã mua:
body (đầu, tóc), skin (da thân và chân), hands (tay trần), shorts, gloves, suit (đồ lặn bó, có sẵn găng và giày).

Dùng lại công cụ của body.py. Lưới dày có cơ tạc bằng muscle.py, nướng sang lưới nhẹ chung UV.
"""
from dataclasses import replace
import numpy as np, bpy
from scipy.spatial import cKDTree
import body as B
import da_mat
import mat
import mat_cau
import muscle
import skeleton as S
import suit
import the_toc
import toc
from bakelib import fbm, lin, mix, noise, ss

J, EYE, unit, lerp = B.J, B.J_EYE, B.unit, B.lerp
SKIN = 2048
NGUOI = mat.person('bay')
KY = muscle.KY
ARMPIT = np.array([.155 / muscle.KX, .395 / KY])


def skin_region():
    """Da nhìn thấy: bỏ phần nằm sâu trong quần, hốc mắt trong và khoang miệng."""
    u, c = S.VT[B.BUV].mean(1), B.CEN
    inner = (u[:, 0] < .16) & (u[:, 1] > .54) & (u[:, 1] < .64) | (u[:, 0] > .755) & (u[:, 1] < .142)
    inner &= B.W_HEAD[B.BF].mean(1) > .5
    in_shorts = (c[:, 1] < B.SHORTS_TOP - .03) & (c[:, 1] > B.SHORTS_HEM + .09) & (B.ON_ARM < .3)
    return ~(inner | in_shorts)


def make_skin(where=True):
    m = B.region(skin_region() & where)
    dent = ss(.05, .02, np.abs(m.P[:, 0])) * ss(-.0, -.02, m.P[:, 2]) * ss(.09, .12, m.P[:, 1]) * ss(.27, .23, m.P[:, 1])
    m.P = lerp(m.P, m.smooth(m.P, 10), dent[:, None])                     # target cơ để lại một hố ở thắt lưng
    m.P = lerp(m.P, m.smooth(m.P, 16), mat.soft(m.P)[:, None])
    cage = m
    m = B.subdivide(m, 2)
    n = unit(m.smooth(m.normals(), 6))
    m.P = m.P + n * mat.wings(m, NGUOI['canh_mui'])[:, None] + mat.nostrils(m, NGUOI.get('lo_mui', 1.))
    h = m.smooth(muscle.sculpt(m.P, n, m.A['W'], 1.3), 1)
    m.A['crease'] = np.clip((m.smooth(h, 14) - h) / 3, -1, 1)           # dương: khe, âm: gồ
    tuck = ss(B.SHORTS_TOP + .012, B.SHORTS_TOP - .006, m.P[:, 1]) * (m.P[:, 1] > B.SHORTS_TOP - .2) * ss(.5, .3, m.A['arm'].max(1))
    m.P = m.P + n * (h * .001 * (1 - tuck) - .010 * tuck)[:, None]         # da chui vào trong cạp quần
    m.A['hair'], m.A['top'], m.A['cap'] = (m.smooth(k, 1) for k in toc.zones(m.P, NGUOI['toc']))
    rims = mat.lid_rims(m)
    m.A['lash'] = ss(.0034, .0010, cKDTree(np.concatenate(rims)).query(m.P)[0])
    up, u = mat.over_rim(m.P, rims)
    m.A['mi'] = np.stack([np.clip(up / 10, -2, 3), u], 1)
    mouth = m.border() & (np.abs(m.P[:, 0]) < .026) & (np.abs(m.P[:, 1] - EYE[1] + .066) < .02) & (m.P[:, 2] > EYE[2] - .02)
    far = m.distance(mouth)
    end = ss(.014, .018, np.abs(m.P[:, 0]))                                  # khoé miệng: thềm môi ngửa lên nắng, để tối và mang màu môi
    m.A['slit'] = ss(.0034 + .0014 * end, .0008 + .0010 * end, far)
    m.A['bo_moi'] = ss(.0048, .0026, far)
    print('khe miệng', mouth.sum())
    m.A['mep_moi'] = mouth * 1.
    m.rims, m.cage = rims, (cage.Q, len(cage.P))
    m.A['scalp'], m.A['scalp_n'] = m.P.copy(), m.smooth(m.normals(), 4)
    m.P = m.P + m.normals() * (m.A['cap'] * toc.volume(m.P) * the_toc.NEN + .0006 * m.A['hair'])[:, None]   # khối nền dưới lọn tóc
    return m


# ---------- màu da ----------
def paint_skin(p, n, at):
    x, y = np.abs(p[:, 0]), p[:, 1] * KY
    big, mid, fine = fbm(p * 9, 4, 41), fbm(p * 52, 4, 42), fbm(p * 330, 3, 43)
    ao, crease = at['ao'][:, 0], at['crease'][:, 0]
    sun = ss(-.35, .95, n[:, 1] * .75 - n[:, 2] * .25 + .35 * (big - .5))                     # vai, lưng, gáy hơi bắt nắng
    sun = np.maximum(sun, .62 * ss(.555, .60, y))                                              # cổ bắt nắng như vai, không nhạt hơn ngực
    c = mix(lin(NGUOI['mau']['da']), lin(NGUOI['mau']['da_nang']), sun * .62)
    c = mix(c, lin('c47a5e'), (.5 * ss(.45, .75, mid) + .3 * ss(.4, .7, big)) * .22)          # máu dưới da
    c = c * .97                                                                                # da vẫn trắng, chỉ hạ một chút cho khỏi cháy dưới nắng
    fore = np.maximum(*[ss(.7, 1.5, B.arm_t(p, s)) * ss(2.1, 1.9, B.arm_t(p, s)) * (p[:, 0] * k > J['upperarm_l'][0]) for s, k in (('l', 1), ('r', -1))])
    nape = ss(.53, .58, y) * ss(.3, -.4, n[:, 2])
    warm = np.maximum.reduce([.75 * ss(.05, 1., n[:, 1]) * ss(.38, .52, y), .8 * nape, .55 * fore])         # vai, gáy, cẳng tay
    c = mix(c, lin('cf7f69'), warm * (.12 + .13 * mid) * (.7 + .6 * big))
    c = mix(c, c * [.84, .93, 1.03], (1 - ao) * .55 + .30 * ss(.05, -.55, n[:, 1]))             # khuất, úp xuống: mát hơn
    c = c * (1 - .07 * ss(-.05, -.6, n[:, 2]) * ss(.6, .5, y))[:, None]                         # lưng lúc bơi ngửa thẳng lên nắng
    c = mix(c, lin('c08468'), np.clip(crease, 0, 1) * .42)
    c = c * (1 + .14 * np.clip(-crease, 0, 1))[:, None]
    c = c * (.93 + .14 * mid)[:, None] * (.95 + .10 * fine)[:, None] * (.80 + .20 * ao)[:, None]
    belly = ss(.12, .02, x) * ss(.34, .20, y) * ss(.2, .6, n[:, 2])                            # bụng ít nắng, nhạt hơn
    c = mix(c, lin('efcfb8'), belly * .35)
    # quầng ngực
    d = np.hypot((x * muscle.KX - .104), (y - .398)) * (1 + .5 * (mid - .5))
    front = ss(.2, .5, n[:, 2])
    c = mix(c, lin('a8655a'), ss(.0125, .0095, d) * front * .8)
    # tàn nhang trên vai và lưng
    spot = noise(p * 210, 91)
    c = mix(c, lin('b07a5c'), ss(.84, .9, spot) * ss(.4, .9, sun) * .15)
    for k in ('forearm', 'hand', 'fingers', 'shin', 'foot', 'upperarm'):                        # ửng hồng ở khớp
        for s in 'lr':
            if f'{k}_{s}' in J:
                c = mix(c, lin('c9745c'), np.exp(-((p - J[f'{k}_{s}']) ** 2).sum(1) / .062 ** 2) * (.27 + .17 * mid))
    wet = .30 + .24 * ss(.35, .75, mid) + .08 * (fine - .5)                                     # da ướt: bóng loang, không đều
    wet = wet + .24 * ss(.45, -.15, n[:, 1])                                                    # chỗ không ngửa lên thì ráo: bóng quá nó soi trời thành vệt tím
    wet = np.maximum(wet, .68 * np.maximum(*[np.exp(-((p - J[f'forearm_{s}']) ** 2).sum(1) / .075 ** 2) for s in 'lr']))      # khuỷu tay không loé thành mảng
    fore = np.maximum(*[ss(.2, .6, B.arm_t(p, s)) * ss(2.1, 1.9, B.arm_t(p, s)) * (p[:, 0] * k > J['upperarm_l'][0]) for s, k in (('l', 1), ('r', -1))])
    vein = ss(.045, .012, np.abs(fbm(p * [26, 14, 26], 2, 88) - .5)) * ss(.45, .62, fbm(p * 11, 2, 89)) * fore
    c = mix(c, lin('a9908c'), vein * .22)                                                       # gân tay
    pore = ss(.60, .82, noise(p * 1150, 93))
    c = c * (1 - .07 * pore)[:, None]
    h = .55 * vein - .16 * pore + (fine - .5) * .16 + (mid - .5) * .30 + (noise(p * 760, 5) - .5) * .10
    h = h + 1.1 * ss(.0055, .003, d) * front
    low = ss(.0, -.1, p[:, 1]) * ss(.5, .7, at['leg'][:, 0])
    legs, rl, hl = B.paint_legs(p * [1, 1 / (-J['foot_l'][1] / .857), 1], n, c, wet, h)
    c, wet, h = mix(c, legs, low), lerp(wet, rl, low), lerp(h, hl, low)
    face = at['headw'][:, 0]
    fc, fr, fh = da_mat.paint(p, c * (1.02 + .05 * (big - .5))[:, None], wet + .04, h * .5, at, fine, NGUOI)   # da mặt mịn hơn da thân
    fc, fh = mat.double_lid(fc, fh, at, NGUOI['mi'])
    return mix(c, fc, face), lerp(wet, fr, face), lerp(h, fh, face)


def paint(name, p, n, at):
    if name == 'strips':
        return B.paint_strip(at)
    return mat_cau.paint(p, at, NGUOI) if name == 'eyes' else paint_skin(p, n, at)


O_THAN = 2.                       # UV của da thân nằm cách ô mặt chừng này, tới lúc nướng mới kéo về: một lưới, hai bộ ảnh


def face_side(skin):
    """Mặt lưới dày nào thuộc ảnh mặt: đầu và cổ, tới vòng cạnh khuất dưới cổ áo lặn. Cắt theo lưới gốc nên mép là một vòng cạnh gọn."""
    Q, _ = skin.cage
    up = (skin.P[Q].mean(1) - suit.NECK[0]) @ suit.NECK[1] > -.026
    return np.repeat(up, len(skin.Q) // len(Q))


def pack(skin, eyes, strips):
    """Đầu và cổ một tấm ảnh, thân một tấm. Trong tấm mặt thì phần mặt trước được nhiều điểm ảnh nhất: camera tới gần 0,8 m là nhìn mặt."""
    up = face_side(skin)
    face, rest = skin.take(up), skin.take(~up)
    front = (face.A['headw'] > .5)[face.Q].all(1)
    uv, at = face.T[front], face.A['goc'][face.Q[front]]               # nở phần mặt trước, ép da đầu dưới tóc; vẫn một mảnh UV, không gập
    k = np.linalg.norm(at - [0, -.022, .035], axis=2).argmin()
    c = uv.reshape(-1, 2)[k]
    edge = (np.abs(np.abs(at[..., 0]) - .058) < .006) & (np.abs(at[..., 1] + .02) < .03)
    R = np.linalg.norm(uv[edge] - c, axis=1).mean()
    lab = B.islands(face)
    on = np.isin(lab, np.unique(lab[front]))
    d = face.T[on] - c
    face.T[on] = c + d * (1 + 1.3 / (1 + (d ** 2).sum(-1, keepdims=True) / R ** 2))
    B.pack([face, eyes, strips], [.7 + .3 * on, 1.7, .5], 'CONCAVE')
    skin.T[up] = face.T
    if len(rest.Q):
        B.pack([rest], [1.], 'CONCAVE')
        skin.T[~up] = rest.T + [O_THAN, 0]
    mid = strips.T.reshape(-1, 2).mean(0)
    strips.T = mid + (strips.T - mid) * .84                             # chừa lề quanh ô lông mi: ở cỡ điện thoại mép tóc từng lem chấm màu da
    mat_cau.set_lids(skin.rims)
    mat.margins(skin, eyes)
    skin.N = mat.calm(skin)


def make_parts():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    near = B.BP, B.BF[B.W_HEAD[B.BF].mean(1) < .9]
    body_tree = B.bvh(B.BP, B.Mesh(B.BP, B.BF, S.VT[B.BUV]).tri()[0])
    shorts = B.make_shorts(body_tree, [near])
    gloves = [B.make_glove(s) for s in 'lr']
    B.pack([shorts] + gloves, [.9, 1.1, 1.1])
    skin, eyes, strips = make_skin(), mat.eyeballs(), B.hair_strips()
    W = skin.A['W']
    skin.A['leg'] = W[:, [S.NAMES.index(f'{b}_{s}') for b in ('thigh', 'shin', 'foot') for s in 'lr']].sum(1)
    skin.A['headw'] = ss(.5, .9, W[:, S.NAMES.index('head')])
    pack(skin, eyes, strips)
    outfit = [('shorts', shorts), ('glove_l', gloves[0]), ('glove_r', gloves[1])]
    body = [('skin', skin), ('eyes', eyes), ('strips', strips)]
    tree = {id(m): B.bvh(m.P, m.tri()[0]) for m in (shorts, *gloves, skin)}
    B.add_ao(outfit, list(tree.values()), 16000)
    B.add_ao(body, [tree[id(shorts)], tree[id(skin)]], 16000)          # tay trần không bị găng che bóng

    lows = [B.lower(shorts, 1900, True), B.lower(gloves[0], 800, True) + B.lower(gloves[1], 800, True)]
    clothes = B.finish('shorts', lows[0] + lows[1], B.bake(outfit, B.paint_outfit), True)
    is_glove = clothes.F.min(1) >= sum(len(l[0]) for l in lows[0])
    clothes = [cut(clothes, 'shorts', ~is_glove), cut(clothes, 'gloves', is_glove)]
    B.SIZE = SKIN
    return split_head(skin, eyes, strips) + clothes + [neoprene()]


def side(skin, up):
    """Nửa lưới dày để nướng một tấm ảnh. Pháp tuyến lấy từ lưới nguyên: hai tấm khớp nhau ở cổ."""
    m, n = skin.take(up), skin.N[np.unique(skin.Q[up])]
    m.T = m.T % O_THAN
    m.normals = lambda: n
    return m


def split_head(skin, eyes, strips, tris=15000):
    """'body' là đầu, cổ, mắt: luôn hiện, một bộ ảnh riêng. 'skin' là da từ cổ tới cổ tay và chân, tắt khi mặc đồ lặn; 'hands' tắt khi đeo găng: chung bộ ảnh thân."""
    up = face_side(skin)
    tree = B.bvh(skin.P, skin.tri()[0])
    hair = mat.lashes(skin.rims, strips, NGUOI['mi']) + mat.mouth_plug(skin, strips)
    hair = [tuple(np.concatenate([h[k] for h in hair]) if k != 3 else np.concatenate([h[3] + n for h, n in zip(hair, np.cumsum([0] + [len(h[0]) for h in hair]))]) for k in range(5)) + (True,)]
    P, N, UV, F, W, _ = mat.lower(skin, tris, up)[0]
    on = UV[F][..., 0].mean(1) < O_THAN - .5

    def half(faces):
        used, f = np.unique(F[faces], return_inverse=True)
        return P[used], N[used], UV[used] % O_THAN, f.reshape(-1, 3), W[used], False
    baked = B.bake([('skin', side(skin, up)), ('eyes', eyes), ('strips', strips)], paint)
    out = [B.finish('body', [half(on)] + B.lower(eyes, 360) + hair, baked, flat=[strips])]
    head = skin.A['headw'] > .5
    out.append(the_toc.build(skin.A['scalp'][head], skin.A['scalp_n'][head], tree, NGUOI))
    if up.all():
        return out
    part = B.finish('skin', [half(~on)], B.bake([('skin', side(skin, ~up))], paint))
    low = part.P[part.F].mean(1)
    hand = part.W * np.isin(part.J, [S.NAMES.index(f'{b}_{s}') for b in ('hand', 'fingers') for s in 'lr'])
    t = np.where(low[:, 0] > 0, B.arm_t(low, 'l'), B.arm_t(low, 'r'))
    hands = (hand.sum(1)[part.F].mean(1) > .5) | (np.abs(low[:, 0]) > J['forearm_l'][0]) & (t > B.CUFF + .05)
    return out + [cut(part, 'skin', ~hands), cut(part, 'hands', hands)]


def cut(part, name, faces):
    used, f = np.unique(part.F[faces], return_inverse=True)
    return replace(part, name=name, P=part.P[used], N=part.N[used], UV=part.UV[used], J=part.J[used], W=part.W[used], F=f.reshape(-1, 3))


def neoprene():
    m = suit.make_suit()
    gloves = [B.make_glove(s) for s in 'lr']
    for g in gloves:
        g.P = g.P + g.normals() * .0025
    B.unwrap(m, suit.cuts(m))
    B.pack([m] + gloves, [1., .9, .9])
    pieces = [('suit', m), ('glove_l', gloves[0]), ('glove_r', gloves[1])]
    B.add_ao(pieces, [B.bvh(k.P, k.tri()[0]) for _, k in pieces], 12000)
    lows = B.lower(m, 8900, True, m.A['co_ao'] > .5, .0008) + B.lower(gloves[0], 800, True) + B.lower(gloves[1], 800, True)
    return B.finish('suit', lows, B.bake(pieces, suit.paint), True)


def build():
    return make_parts()
