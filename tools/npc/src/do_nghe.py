"""Đồ nghề người ở bến cầm trên tay, mọi món chung một atlas 1024 và một vật liệu. Chạy: do_nghe.py <thư mục ra>

Ghi ra:
- do_nghe.glb: mỗi món một node, gốc toạ độ đúng chỗ tay cầm, +Y lên, +Z ra trước. Node con (ca_truoc, ca_sau, ca_trong_ro) bật tắt tuỳ ý.
- src/world/npc/do_nghe.json (public/assets chỉ nhận ảnh và .glb, thêm .json vào đó là hỏng bản build): {người: {clip: {node: {bone, position, quaternion, from, to, scale?}}}}. Cỡ người khác nhau nên số khác nhau theo người.
  Gắn node làm con của bone; bone null là đặt trên đất ngay dưới gốc người. Món chỉ hiện khi pha clip nằm trong [from, to]. Clip '*' là luôn mang.
"""
import json, os, subprocess, sys
import numpy as np
import person                                              # để thấy thư mục của thợ lặn

HERE = os.path.dirname(os.path.abspath(__file__))
if __name__ == '__main__' and sys.argv[1] == 'neo':
    who = person.use(sys.argv[2])
    import clips
    clips.for_person(who, ())
    print(json.dumps(clips.anchors([*who.CLIPS, *(['*'] if 'play' in who.CLIPS else [])])))
    sys.exit()

from PIL import Image
from bakelib import GLB, fbm, img, lin, mix, noise, ss, webp, worley
from gear import ATLAS, Patch, PAD, bake, box, close, cord, occlusion, patch_uv, salt, scratches, spline, steel, strap, tube

A, TAU = np.array, 2 * np.pi
NO = lambda p: p[..., :1]                                  # đồ nghề không có xương


# ---------- chất liệu: c -> màu tuyến tính, cao (m), nhám, kim loại ----------
grey = lambda x: np.asarray(x)[..., None]


def bamboo(seed=3, polish=()):
    """Tre già: mắt tre, thớ dọc, chỗ vai và tay cọ thì lên nước bóng. polish: các quãng (giữa, nửa rộng) theo V."""
    def f(c):
        y = c['v'] / .23 + .35 * noise(np.full_like(c['v'], seed)[..., None] * [1, 1, 1], 1)
        joint = np.abs(y - np.round(y)) * .23
        ring, scar = np.exp(-(joint / .0028) ** 2), ss(.016, .004, joint)
        fibre = fbm(np.stack([c['U'] * 46, c['v'] * 7, c['U'] * 0 + seed], -1), 4, seed)
        blotch = fbm(c['P'] * [30, 30, 9], 4, seed + 1)
        rub = sum((np.exp(-((c['V'] - m) / w) ** 2) for m, w in polish), 0 * y)
        col = mix(mix(lin('a88a50'), lin('6f5a35'), ss(.35, .75, blotch)), lin('8d8f6a'), .35 * ss(.5, .8, fbm(c['P'] * 14, 3, seed + 2)))
        col = mix(col, lin('5b3c1c'), np.clip(rub, 0, 1) * .55) * grey(.66 + .6 * fibre)
        col = mix(col, lin('3b2a18'), np.clip(.75 * scar * (1 - ring) + .4 * ss(.62, .8, noise(c['P'] * 160, seed)), 0, 1))
        crack = ss(.03, .0, np.abs(c['U'] * 3 % 1 - .5 - .08 * noise(c['P'] * 20, 4))) * ss(.6, .75, noise(np.stack([c['U'] * 3 // 1, c['v'] * 3, 0 * y], -1), seed + 5))
        return col * grey(1 - .7 * crack), .0017 * ring - .0009 * scar * (1 - ring) + .0004 * fibre - .0006 * crack, .72 - .34 * np.clip(rub, 0, 1) + .12 * blotch, 0 * y
    return f


def wicker(stakes, strand=.0075, seed=5, base='a07c46', old='6a4f2e', wet=.25):
    """Nan đan lóng một: nan ngang luồn trên, dưới nan đứng; khe tối, nan gãy, đáy ngấm nước cá."""
    def f(c):
        row, a = c['v'] / strand, c['U'] * stakes
        r, k = np.floor(row), np.round(a)
        x, s = row - r - .5, a - k
        over = np.cos(np.pi * (k + r)) * np.cos(np.pi * s)
        flat = np.sqrt(np.clip(1 - (2.15 * x) ** 2, 0, 1)) * (.62 + .38 * over)
        stake = np.sqrt(np.clip(1 - (3.4 * s) ** 2, 0, 1)) * (.62 - .38 * over)
        top = flat >= stake
        h = np.maximum(flat, stake)
        ident = np.where(top, r * 7.1 + np.floor(a / 5 + r * .37) * 3.3, 91 + k * 5.7)
        tint = noise(np.stack([ident, 0 * r + seed, 0 * r], -1), seed)
        grain = fbm(np.where(top[..., None], np.stack([a * 1.2, x * 9, r], -1), np.stack([s * 22, row * .5, k], -1)), 3, seed)
        col = mix(lin(base), lin(old), .75 * tint) * grey((.55 + .7 * grain) * (.16 + .84 * ss(.15, .75, h)))
        col = mix(col, lin('c0a878'), .5 * ss(.7, 1., h) * ss(.45, .7, fbm(c['P'] * 25, 3, seed + 3)))
        damp = ss(wet + .12, wet - .12, c['V'] + .2 * (fbm(c['P'] * 30, 3, seed + 6) - .5))
        col = mix(col * grey(1 - .45 * damp), lin('c9c9bd'), .35 * salt(c, seed + 7, .45) * (1 - damp))
        return col, .0026 * h + .0003 * grain, .86 - .42 * damp - .1 * grain, 0 * h
    return f


def wound(base='8a6a3c', dark='4a3520', pitch=.009, seed=8):
    """Cạp rổ quấn nan hoặc dây, vòng quấn xiên đều."""
    def f(c):
        t = (c['v'] / pitch + c['U']) % 1
        h = np.sqrt(np.clip(1 - (2.1 * (t - .5)) ** 2, 0, 1))
        n = fbm(np.stack([c['U'] * 9, c['v'] * 60, 0 * t], -1), 3, seed)
        return mix(lin(base), lin(dark), .2 + .7 * n) * grey(.25 + .85 * h), .0018 * h, .78 - .15 * h * n, 0 * t
    return f


def netting(mesh=.022, layers=4, seed=12):
    """Lưới dồn đống: nhiều lớp mắt thoi chồng nhau, lớp dưới tối dần, nút ở mỗi mắt, rong khô mắc lại."""
    def f(c):
        u, v = c['u'], c['v']
        col, h, warp = np.broadcast_to(lin('0d1513'), (*u.shape, 3)) * 1., 0 * u, fbm(c['P'] * 16, 3, seed)
        for k in range(layers):
            near = (k + 1) / layers
            s = mesh * (1 + .12 * np.sin(k * 2.4))
            x, y = u + .05 * warp + k * .0083, v + .06 * fbm(c['P'] * 13 + k, 3, seed + k) + k * .0057
            p, q = x / s + y / s * .62, x / s - y / s * .62
            dp, dq = np.abs(p - np.round(p)), np.abs(q - np.round(q))
            thread = np.maximum(ss(.085, .035, dp), ss(.085, .035, dq))
            knot = ss(.19, .09, np.hypot(dp, dq))
            twist = .75 + .25 * np.sin((p + q) * 34)
            tint = mix(lin('3f7f74'), lin('8fa594'), ss(.35, .7, fbm(c['P'] * 22 + k * 5, 3, seed + 20)))
            on = np.maximum(thread, knot)
            col = mix(col * grey(1 - .35 * ss(.3, .0, np.minimum(dp, dq))), tint * grey((.25 + .85 * near ** 1.4) * twist), on)
            h = np.maximum(h, on * (.0010 * near + .0007 * knot))
        weed = ss(.66, .74, fbm(c['P'] * [60, 60, 22], 4, seed + 30)) * ss(.5, .7, noise(c['P'] * 14, seed + 31))
        return mix(col, lin('4b4220'), weed * .85), h + .0008 * weed, .8 + .1 * warp - .1 * weed, 0 * u
    return f


def horn(c):
    """Kim vá bằng nhựa sừng cũ, chỉ quấn ở lõi."""
    s = scratches(c, 320, .22, 15)
    core = ss(.20, .23, c['V']) * ss(.74, .70, c['V']) * ss(.16, .22, c['U'] * 2 % 1) * ss(.84, .78, c['U'] * 2 % 1)
    line = np.sqrt(np.clip(1 - (2.1 * ((c['U'] * 2 % 1) * 11 % 1 - .5)) ** 2, 0, 1))
    col = mix(mix(lin('7c4a1c'), lin('c08a46'), fbm(c['P'] * 60, 3, 16)), lin('d9c39a'), np.clip(s * .5 + c['edge'] * .5, 0, 1))
    return mix(col, lin('4f8f7e') * grey(.3 + .8 * line), core), .0011 * core * line - .0001 * s, .34 + .2 * s + .5 * core, 0 * s


def coffee(c):
    """Ly cà phê sữa đá nhìn qua kính: sữa đặc ở đáy, cà phê loang, đá áp vào thành, hơi nước đọng giọt."""
    t = c['V']
    swirl = fbm(c['P'] * [55, 26, 55], 4, 21)
    col = mix(lin('d9b98a'), lin('7a4a26'), ss(.10, .34, t + .24 * (swirl - .5)))
    col = mix(col, lin('2e1509'), ss(.45, .80, t + .35 * (swirl - .5)))
    d1, d2, ident = worley(np.stack([c['U'] * 7, t * 4.2, 0 * t], -1), 22)
    ice = ss(.40, .58, t) * ss(.95, .90, t) * ss(.03, .12, d2 - d1) * ss(.35, .5, ident)
    col = mix(col, lin('c9a982'), ice * (.30 + .35 * ss(.5, .1, d1)))
    lip = ss(.945, .955, t)
    col = mix(col, mix(lin('6f7f7b'), lin('d5dedb'), ss(.96, 1., t)), lip * .85)
    drop, _, big = worley(c['P'] * 210, 23)
    bead = ss(.42, .2, drop) * ss(.45, .6, big) * (1 - lip)
    run = ss(.05, .0, np.abs((c['U'] * 9) % 1 - .5)) * ss(.55, .7, noise(np.stack([np.floor(c['U'] * 9), t * 2, 0 * t], -1), 24)) * (1 - lip)
    haze = (1 - lip) * ss(.35, .7, fbm(c['P'] * 60, 3, 25)) * (1 - run)
    col = mix(mix(col, lin('cfd2cc'), haze * .16), lin('efe9dd'), bead * .22)
    return col, .0007 * bead + .0003 * run, .10 + .28 * haze - .05 * bead, 0 * t


def foam(c):
    r = np.hypot(c['P'][..., 0], c['P'][..., 2])
    d, _, ident = worley(c['P'] * 300, 27)
    bubble = ss(.45, .3, d) * ss(.4, .6, fbm(c['P'] * 70, 3, 28) + .4 * ss(.02, .032, r))
    col = mix(mix(lin('4a2712'), lin('b98a5a'), .25 + .75 * bubble), mix(lin('5a4434'), lin('aab5b1'), ss(.039, .046, c['P'][..., 1])), ss(.0335, .0340, r))
    return col, .0006 * bubble, .22 + .2 * bubble, 0 * r


def ice(c):
    n = fbm(c['P'] * 90, 4, 29)
    return mix(lin('b7a48c'), lin('e9ece8'), ss(.3, .7, n)), .0008 * n, .12 + .25 * n, 0 * n


def aluminium(c):
    """Nhôm cũ: vệt đánh tròn, móp, oxy hoá xám, đít ấm ám khói, cà phê chảy khô."""
    y = c['P'][..., 1]
    brush = noise(np.stack([c['U'] * 5, c['v'] * 2600, 0 * y], -1), 31)
    dull, soot = ss(.35, .7, fbm(c['P'] * 32, 4, 32)), ss(-.035, -.085, y + .035 * (fbm(c['P'] * 40, 4, 33) - .5))
    dent = ss(.55, .85, noise(c['P'] * 34, 34))
    s = scratches(c, 260, .2, 35)
    drip = ss(.62, .74, fbm(np.stack([c['U'] * 26, y * 9, 0 * y], -1), 3, 36)) * ss(-.07, .0, y)
    col = mix(lin('b4b7b6'), lin('7e8280'), dull) * grey(.86 + .2 * brush)
    col = mix(mix(mix(col, lin('dfe1df'), np.clip(s * .3 + c['edge'] * .5, 0, 1)), lin('15120f'), soot * .93), lin('3a2212'), drip * .6)
    return col, -.0014 * dent - .0002 * s + .00005 * brush, .30 + .26 * dull + .3 * soot + .18 * drip, np.clip(1 - .35 * dull - soot - .8 * drip, 0, 1)


def bakelite(c):
    s = scratches(c, 200, .3, 38)
    wear = c['edge'] * ss(.2, .6, fbm(c['P'] * 70, 3, 39))
    return mix(lin('1b1411'), lin('6a5648'), np.clip(.15 * fbm(c['P'] * 50, 3, 37) + .5 * s + .6 * wear, 0, 1)), -.0002 * s, .36 + .25 * s + .2 * wear, 0 * s


def wood_block(c):
    """Lưng cọ: gỗ ngấm nước, sơn xanh tróc ở cạnh, thớ nổi."""
    fibre = fbm(np.stack([c['U'] * 30, c['v'] * 12, 0 * c['U']], -1), 4, 41)
    paint = ss(.44, .50, fbm(c['P'] * 42, 4, 42) + .22 * (1 - c['edge']) - .12)
    bare = mix(lin('a98d62'), lin('5d452c'), ss(.3, .7, fibre))
    col = mix(bare, mix(lin('2a5a6a'), lin('587e84'), fbm(c['P'] * 30, 3, 43)) * grey(.8 + .3 * fibre), paint)
    return col, .0005 * paint + .0005 * fibre * (1 - paint), .82 - .3 * paint + .1 * fibre, 0 * fibre


def bristle(c):
    """Lông cọ từng chùm, ngọn toè và ố."""
    tuft = np.abs((c['u'] / .0085) % 1 - .5) * 2
    hair = noise(np.stack([c['u'] * 2600, c['V'] * 2.5, 0 * tuft], -1), 45)
    h = ss(1., .4, tuft)
    return mix(lin('c9b183'), lin('5e4a2c'), np.clip(1.1 * (1 - c['V']) + .3 * (hair - .5), 0, 1)) * grey((.35 + .7 * h) * (.6 + .6 * hair)), .0018 * h + .0006 * hair, .85 + 0 * h, 0 * h


def mackerel(c):
    """Cá bạc má: lưng xanh thép vằn sẫm, bụng bạc ánh, vảy nhỏ, mắt, nắp mang. U = 0 sống lưng, .5 bụng; V = 0 đuôi, 1 mõm."""
    side, t = 1 - np.abs(c['U'] * 2 - 1), c['V']
    n = fbm(c['P'] * 90, 3, 51)
    back = ss(.47, .33, side + .05 * (n - .5))
    wave = np.sin(t * 74 + 3.2 * np.sin(side * 15 + 9 * t) + 2 * n)
    d1, d2, ident = worley(np.stack([side * 34, t * 92, 0 * t], -1), 52)
    scale = ss(.0, .25, d2 - d1)
    col = mix(mix(lin('b9c2c4'), lin('e3e0d6'), ss(.5, .95, side)), lin('27505c'), back) * grey(.82 + .2 * scale + .16 * (ident - .5))
    col = mix(col, lin('0f2129'), .8 * back * ss(.1, .6, wave) * ss(.84, .80, t))
    col = mix(col, lin('c9a86a'), .35 * np.exp(-((side - .46) / .035) ** 2) * ss(.85, .7, t))
    gill = np.exp(-((t - .775 + .10 * (side - .5) ** 2) / .006) ** 2) * ss(.2, .32, side) * ss(.97, .9, side)
    mouth = ss(.018, .006, np.abs(side - .55)) * ss(.955, .965, t)
    col = mix(mix(col, lin('5a2320'), .75 * gill), lin('2a1a18'), mouth)
    eye = np.hypot((t - .895) / .024, (side - .40) / .082)
    col = mix(mix(col, lin('d8cf9e'), ss(1.05, .95, eye)), lin('0a0c0d'), ss(.62, .52, eye))
    skin = ss(1.1, 1., eye)
    return col, .0004 * scale * (1 - skin) - .0012 * gill - .001 * mouth + .0016 * ss(1.15, .5, eye), mix(.24 + .22 * n, .06, skin), np.clip(.5 * (1 - skin) * (1 - .6 * back), 0, 1)


def fin(c):
    ray = np.sin(c['U'] * 60) * .5 + .5
    return mix(lin('4b5b57'), lin('a59a6c'), .3 + .5 * ray * c['V']) * grey(.7 + .4 * ray), .0004 * ray, .4 + 0 * ray, .1 + 0 * ray


def crushed_ice(c):
    d1, d2, ident = worley(c['P'] * 62, 55)
    face = noise(np.stack([ident * 50, 0 * ident, 0 * ident], -1), 56)
    wet = ss(.45, .7, fbm(c['P'] * 18, 3, 57))
    col = mix(lin('c6d6da'), lin('f0f3f0'), face) * grey(.45 + .55 * ss(.0, .16, d2 - d1))
    return mix(col, lin('9b6a5c'), .22 * wet), .006 * ss(.55, .05, d1) * (.5 + face), .12 + .35 * face, 0 * d1


def canvas(base='23406b', worn='7f8fa3', seed=61, pocket=False):
    """Vải bố cặp: sợi dệt, bạc ở cạnh và mặt trên, đường may đôi, vệt bùn khô dưới đáy."""
    def f(c):
        u, v = c['u'] * 1000, c['v'] * 1000
        weave = .6 * noise(np.stack([u * .45, v * .06, 0 * u], -1), seed) + .4 * noise(np.stack([u * .06, v * .45, 0 * u], -1), seed + 1)
        fold = fbm(c['P'] * [26, 14, 26], 4, seed)
        fade = np.clip(.55 * ss(.3, .75, fold) + .6 * c['edge'], 0, 1)
        col = mix(lin(base), lin(worn), fade * .7) * grey(.7 + .45 * weave)
        h = .0002 * weave + .0035 * fold
        for off in (.006, .0095):
            seam = np.exp(-((c['P'][..., 1] - SEAM - off) / .0007) ** 2) * ss(.1, .3, np.sin(c['u'] * TAU / .006))
            col, h = mix(col, lin('c9c2ac'), .8 * seam), h + .0005 * seam
        mud = ss(.02, -.05, c['P'][..., 1] + .05 + .05 * fbm(c['P'] * 35, 4, seed + 2))
        return mix(col, lin('7a6547'), .6 * mud), h, .84 + .1 * mud, 0 * fold
    return f


SEAM = .145                                                # đường may miệng cặp, tính từ gốc món


# ---------- dựng hình ----------
def lathe(profile, sides, mat, center=(0, 0, 0), **kw):
    """Khối tròn xoay quanh trục Y; profile: (bán kính, cao) từ dưới lên."""
    a = np.linspace(0, TAU, sides, endpoint=False)
    rows = [np.stack([r * np.sin(a), 0 * a + y, r * np.cos(a)], -1) + center for r, y in profile]
    return Patch(close(A(rows)), mat, NO, **kw)


def rod(path, radius, mat, sides, n=None, **kw):
    return tube(spline(path, n) if n else path, radius, mat, NO, sides=max(3, round(sides)), **kw)


def fish(center, heading, size, detail, key='ca', tilt=0.):
    """Cá nằm nghiêng dài size mét; heading: góc đầu cá quanh trục Y; tilt: chúi đầu."""
    t = A([0, .07, .16, .32, .52, .72, .86, .96, 1]) if detail > .7 else A([0, .12, .35, .65, .88, 1])
    tall = np.interp(t, [0, .07, .16, .32, .52, .72, .86, .96, 1], [.026, .030, .055, .098, .122, .114, .088, .056, .020])
    fat = np.interp(t, [0, .07, .16, .5, .72, .9, 1], [.012, .016, .034, .072, .070, .046, .010])
    a = np.linspace(0, TAU, max(6, round(12 * detail)), endpoint=False)
    cy, sy = np.cos(heading), np.sin(heading)
    cx, sx = np.cos(tilt), np.sin(tilt)
    turn = A([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ A([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    place = lambda p: (p * size) @ turn.T + center
    rows = [np.stack([h * np.cos(a), w * np.sin(a), 0 * a + z - .47], -1) for z, h, w in zip(t, tall, fat)]
    out = [Patch(close(place(A(rows))), mackerel, NO, density=2.6, key=key)]

    def web(root, edge, name):
        p = place(np.stack([A(root, float), A(edge, float)]))
        out.append(Patch(p, fin, NO, outward=turn @ [0, 1, 0], key=key + name))
    web([(.022, 0, -.465), (.008, .002, -.475), (-.008, .002, -.475), (-.022, 0, -.465)], [(.105, .004, -.60), (.030, .008, -.535), (-.030, .008, -.535), (-.105, .004, -.60)], '_duoi')
    if detail > .7:
        web([(.108, 0, .16), (.118, 0, .08), (.110, 0, -.02)], [(.150, .002, .10), (.140, .002, .04), (.118, .002, -.03)], '_vay')
        web([(.0, .068, .20), (-.02, .069, .21), (-.035, .064, .20)], [(.012, .080, .07), (-.02, .084, .06), (-.045, .074, .08)], '_bung')
    return out


def basket(radius, foot, height, stakes, seed, detail, key, density=1.):
    """Rổ đan một lớp nan, hai mặt thấy được; cạp quấn tròn, đế vòng."""
    k = lambda n: max(6, round(n * detail))
    r = lambda t: foot + (radius - foot) * np.sin(t * np.pi / 2) ** .8
    wall = [(foot * .02, .004), (foot * .7, .003), (foot, .008)] + [(r(t), .008 + (height - .008) * t) for t in ((.2, .45, .72, 1.) if detail > .7 else (.4, 1.))]
    a = np.linspace(0, TAU, k(18) + 1)
    hoop = lambda q, y: np.stack([q * np.sin(a), 0 * a + y, q * np.cos(a)], -1)
    return [lathe(wall, k(18), wicker(stakes, seed=seed), key=key + '_nan', density=density),
            rod(hoop(radius + .002, height), .0085, wound(seed=seed), round(5 * detail), caps=False, key=key + '_cap', density=.9),
            rod(hoop(foot + .002, .007), .006, wound('6d5230', '33241a', seed=seed + 1), 3, caps=False, key=key + '_de', density=.6)]


def catch(radius, height, seed, detail, key='ca_da'):
    """Mặt đá xay phủ đầy rổ, vài con cá vùi nửa thân."""
    dome = lambda q: height + .030 * (1 - (q / radius) ** 2)
    rng = np.random.default_rng(seed)
    n = max(8, round(14 * detail))
    rows = []
    for q in (0, .45, .8, 1.):
        a = np.linspace(0, TAU, n, endpoint=False)
        rows.append(np.stack([q * radius * np.sin(a), dome(q * radius) + (.012 * rng.random(n) if 0 < q < 1 else 0 * a), q * radius * np.cos(a)], -1))
    out = [Patch(close(A(rows)), crushed_ice, NO, outward=(0, 1, 0), key=key, density=.8)]
    for i, (x, z, turn) in enumerate([(-.045, .01, .25), (.035, .03, -.35), (.0, -.05, 1.3), (.06, -.05, 2.7), (-.07, -.04, 3.6)][:5 if detail > .7 else 3]):
        s = radius / .17
        out += fish(A([x * s, dome(0) - .002 + .007 * (i % 3), z * s]), turn, .20 * s, .55, tilt=.10 * (-1) ** i)
    return out


POLE_HALF, HANG = .74, .80                                 # nửa dài đòn gánh, từ đòn xuống miệng rổ


def don_ganh(d):
    z = np.linspace(-POLE_HALF, POLE_HALF, 15 if d > .7 else 7)
    bow = -.045 * (z / POLE_HALF) ** 2                       # oằn vì nặng
    path = np.stack([0 * z, bow, z], -1)
    pole = tube(path, .0125 + .0055 * (1 - (z / POLE_HALF) ** 2), bamboo(3, ((.5, .09), (.71, .05))), NO, sides=max(5, round(8 * d)), flat=.72, key='don', density=1.5)
    peg = [rod([(-.016, bow[0] + .010, s * (POLE_HALF - .028)), (.016, bow[0] + .010, s * (POLE_HALF - .028))], .004, bamboo(7), 4, caps=False, key='chot') for s in (1, -1)]
    return [pole, *peg]


def ro_ganh(d):
    """Rổ treo, gốc ở chỗ dây vắt qua đòn để game cho đung đưa."""
    R, H, top = .185, .155, -HANG
    out = [p for p in basket(R, .125, H, 34, 5, d, 'ro_ganh')]
    for p in out:
        p.P = p.P + [0, top - H, 0]
    knot = A([0, -.16, 0])
    rope = cord('8c7a55', 'c9bb93', 71)
    for i in range(4):
        a = TAU * (i + .5) / 4
        rim = A([R * np.sin(a), top, R * np.cos(a)])
        out.append(rod([knot + [.003 * np.sin(a), 0, .003 * np.cos(a)], (knot + rim) / 2 * [.94, 1, .94], rim + [0, .004, 0]], .0034, rope, 3, 4 if d > .7 else None, caps=False, key='day'))
        if d > .7:
            out.append(rod([rim + [0, .012, 0], rim + [0, -.014, 0]], .0085, wound('b3a47c', '6b5c3c', .005), 5, caps=False, key='mau_buoc'))
    loop = [knot, (.020, -.07, 0), (.021, -.01, 0), (0, .021, 0), (-.021, -.01, 0), (-.020, -.07, 0), knot]
    out.append(rod(loop, .0042, rope, 3, 10 if d > .7 else 7, caps=False, key='quai'))
    out.append(rod([knot + [0, .014, 0], knot, knot + [0, -.018, 0]], A([.008, .011, .007]), wound('b3a47c', '6b5c3c', .006), 6 * d, key='nut'))
    return out


def ca_ganh(d):
    return [moved(p, [0, -HANG - .155, 0]) for p in catch(.160, .115, 4, d)]


def moved(p, by):
    p.P = p.P + by
    return p


def ro_ca(d):
    """Thúng ôm trước bụng: hai bàn tay đỡ dưới đáy, hai quai dây."""
    out = basket(.172, .135, .150, 30, 9, d, 'ro_ca', 1.15)
    for s in (1, -1):
        out.append(rod([(s * .172, .135, -.045), (s * .196, .150, -.025), (s * .200, .153, .025), (s * .172, .135, .045)], .006, wound('7d8f6a', '40512f', .007), 5 * d, 6 if d > .7 else 4, caps=False, key='quai_ro'))
    return out


def ca_trong_ro(d):
    return catch(.155, .118, 8, d)


def luoi(d):
    """Lưới phủ hai đùi, võng giữa, mép trước đổ xuống giữa hai gối. Gốc ở giữa lòng."""
    n, m = (16, 14) if d > .7 else (9, 8)
    x, z = np.meshgrid(np.linspace(-1, 1, n), np.linspace(-1, 1, m))
    X, Z = .285 * x * (1 - .10 * z ** 2), .045 + .245 * z
    thigh = .188 + .38 * Z
    off = np.abs(X) - thigh
    lap = .18 * Z + np.where(off < 0, -.040 * ss(0, -.15, off), -1.1 * np.clip(off - .035, 0, 1) - 3 * np.clip(off, 0, .1) ** 2)
    front = np.clip(Z - .032 * x ** 4 * ss(.2, 1, z) - .188, 0, 1)     # mép võng giữa, hai góc bo lên
    hang = ss(0, .07, front)                                      # 0 trên đùi, 1 ở phần buông
    folds = .030 * (fbm(np.stack([X * 17, Z * 6, 0 * X], -1), 3, 13) - .5) + .018 * np.sin(X * 46 + 9 * Z + 4 * fbm(np.stack([X * 6, Z * 6, 0 * X + 5], -1), 2, 14))
    folds = folds * (1 - hang) + .012 * np.cos(X * 19 + .6) * hang  # phần buông chỉ võng mấy nhịp dài
    heap = .050 * np.exp(-((X + .02) / .12) ** 2 - ((Z - .03) / .10) ** 2)
    P = np.stack([X, lap - 2.2 * front + folds + heap + .022, Z - .28 * front + .020 * np.sin(X * 19 + 1.5) * hang], -1)
    out = [Patch(P, netting(), NO, outward=(0, 1, 0), key='luoi', density=1.25)]
    # giềng phao ở mép trái và trước: dây, phao xốp, chì kẹp
    edge = np.concatenate([P[:, -1], P[-1, ::-1][1:]]) + [0, .004, 0]
    out.append(rod(edge, .0036, cord('3a6f8c', 'a9bcc0', 75), 3, caps=False, key='gieng'))
    for i in range(1, len(edge) - 1, 5):
        t = edge[i + 1] - edge[i - 1]
        t /= np.linalg.norm(t)
        out.append(rod([edge[i] - t * .021, edge[i] - t * .012, edge[i] + t * .012, edge[i] + t * .021], A([.006, .0145, .0145, .006]), float_foam, 6 * d, caps=False, key='phao', density=1.2))
    return out


def float_foam(c):
    n, pit = fbm(c['P'] * 70, 4, 76), worley(c['P'] * 260, 77)[0]
    return mix(mix(lin('b5512c'), lin('d6a27c'), ss(.35, .7, n)), lin('4a3a2c'), .6 * ss(.62, .75, n)) * grey(.75 + .4 * pit), .0006 * pit, .85 + 0 * n, 0 * n


def luoi_tay():
    """Chùm mắt lưới tay trái túm lên: gốc ở lòng bàn tay, đuôi vùi vào đống lưới."""
    a = np.linspace(0, TAU, 10, endpoint=False)
    rows = []
    for t in ((0, .03, .14, .35, .65, 1.)):
        r = np.interp(t, [0, .03, .14, .35, .65, 1], [0, .010, .017, .024, .040, .050]) * (1 + .22 * np.sin(5 * a + 3 * t) * t)
        rows.append(np.stack([r * np.sin(a) + .02 * t, 0 * a + .030 - .115 * t, .8 * r * np.cos(a) - .01 * t], -1))
    return [Patch(close(A(rows)), netting(.020, 3, 17), NO, key='luoi_tay', density=1.3)]


def kim_va():
    """Kim vá dẹt dài 19 cm, chỉ quấn lõi và một đoạn chỉ về phía lưới."""
    t = A([0, .03, .16, .5, .8, .93, 1.])
    half = A([.006, .0105, .0115, .0115, .0105, .006, .0008])
    along, side, up = A([.93, -.10, .35]), A([-.35, 0, .93]), A([.05, .99, .1])
    along, side = along / np.linalg.norm(along), side / np.linalg.norm(side)
    ring = A([(-1, 0), (-.75, 1), (.75, 1), (1, 0), (.75, -1), (-.75, -1)])
    rows = [along * (.19 * q - .07) + side * (ring[:, :1] * w) + up * (ring[:, 1:] * (.0035 if .1 < q < .8 else .0018)) for q, w in zip(t, half)]
    tail = along * -.066
    thread = rod([tail, tail + [.02, -.035, .03], tail + [.075, -.055, .035], tail + [.13, -.075, .0]], .0011, cord('4f8f7e', '9fbfae', 78), 3, 7, caps=False, key='chi', density=.6)
    return [Patch(close(A(rows)), horn, NO, key='kim', density=3.2), thread]


def ly_ca_phe():
    k = 16
    outer = [(0, -.050), (.026, -.050), (.0285, -.047), (.0335, .0), (.0365, .046), (.0368, .050)]
    inner = [(.0368, .050), (.0345, .050), (.0338, .037), (0, .038)]
    out = [lathe(outer, k, coffee, key='ly', density=3.), lathe(inner, k, foam, outward=(0, 1, 0), key='ly_mat', density=2.)]
    for i, (x, z, a) in enumerate([(-.013, .006, .4), (.012, -.008, 1.1), (.008, .016, 2.)]):
        u, w = A([np.cos(a), .25, np.sin(a)]), A([-np.sin(a), .1 * i, np.cos(a)])
        u, w = u / np.linalg.norm(u), w - u * (w @ u) / (u @ u)
        w /= np.linalg.norm(w)
        out.append(box(A([x, .038 + .002 * i, z]), [u, np.cross(w, u), w], (.0095, .0085, .009), ice, NO, bevel=.002, small=True, key='da_vien', density=2.))
    return out


POT = A([.088, -.012, 0])                                  # thân ấm so với tay cầm


def am():
    """Ấm nhôm: gốc ở quai, vòi hướng +X (bên trái người cầm tay phải)."""
    k = 16
    body = [(0, -.078), (.050, -.078), (.055, -.073), (.058, -.045), (.055, -.005), (.046, .040), (.043, .052), (.0455, .056)]
    lid = [(.0455, .056), (.043, .060), (.030, .070), (.012, .075), (0, .0755)]
    knob = [(.004, .074), (.0045, .080), (.0095, .086), (.009, .093), (0, .096)]
    spout = [(.046, -.040, 0), (.072, -.022, 0), (.088, .016, 0), (.103, .046, 0), (.112, .052, 0)]
    grip = [(-.044, .040, 0), (-.066, .050, 0), (-.090, .036, 0), (-.088, -.020, 0), (-.070, -.046, 0), (-.052, -.050, 0)]
    out = [lathe(body, k, aluminium, POT, key='am', density=2.), lathe(lid, k, aluminium, POT, key='nap', density=1.8), lathe(knob, 8, bakelite, POT, key='num', density=1.5),
           rod(A(spout) + POT, A([.017, .0125, .0095, .008, .0085]), aluminium, 9, caps=False, key='voi', density=1.8),
           rod(A(grip) + POT, .0068, bakelite, 6, 11, key='quai_am', density=1.5)]
    return out


def co_cha():
    """Cọ chà: lòng bàn tay úp trên lưng gỗ, lông dài 2,2 cm."""
    along, side = A([-.45, 0, .89]), A([.89, 0, .45])
    up = A([0, 1, 0])
    block = box(A([0, -.014, .012]), [along, side, up], (.082, .027, .012), wood_block, NO, bevel=.006, bend=.004, key='co', density=2.4)
    a = np.linspace(0, TAU, 18, endpoint=False)
    oval = lambda w, l, y: A([0, y, .012]) + np.outer(np.sign(np.cos(a)) * np.abs(np.cos(a)) ** .6 * l, along) + np.outer(np.sign(np.sin(a)) * np.abs(np.sin(a)) ** .6 * w, side)
    hair = Patch(close(A([oval(.0, .0, -.046), oval(.020, .068, -.047), oval(.027, .078, -.045), oval(.022, .070, -.025)])), bristle, NO, key='long', density=1.8)
    return [block, hair]


def ca_tay():
    return fish(A([0, 0, .01]), -.5, .25, 1.3)


def cap_hoc():
    """Cặp học đeo lưng cho trẻ cao chừng 1,1 m. Gốc ở giữa lưng, sau áo."""
    x, y, z = np.eye(3)
    blue, flap = canvas(), canvas('1d3558', '71839a', 63)
    out = [box(A([0, .055, -.052]), [y, x, z], (.128, .108, .046), blue, NO, bevel=.016, key='cap', density=1.),
           box(A([0, .012, -.108]), [y, x, z], (.062, .078, .016), flap, NO, bevel=.011, key='tui', density=1.)]
    lid = A([[(s * w, h, q) for s in np.linspace(-1, 1, 5)] for w, h, q in ((.104, .176, -.004), (.107, .190, -.030), (.107, .186, -.075), (.106, .165, -.104), (.104, .110, -.108), (.100, .085, -.107))])
    lid[:, [0, -1], 1] -= .006
    out.append(Patch(lid, flap, NO, outward=(0, .6, -.8), key='nap_cap', density=1.))
    for s in (1, -1):
        web = spline([(s * .050, .176, -.012), (s * .064, .202, .030), (s * .070, .192, .095), (s * .076, .130, .150), (s * .088, .055, .150), (s * .112, -.010, .080), (s * .098, -.050, -.020)], 12)
        middle = A([s * .03, .07, .065])
        out.append(strap(web, web - middle, .030, .005, canvas('2b2f38', '7d828a', 65), NO, back=False, key='quai_cap', density=.8))
        out.append(box(A([s * .055, .092, -.113]), [y, x, z], (.016, .010, .004), steel('a8a49a', 66, .5), NO, small=True, key='khoa', density=2.))
    return out


# node treo ở hai đầu đòn
END = POLE_HALF - .045
BOW = -.045 * (END / POLE_HALF) ** 2
TWO_LEVELS = (don_ganh, ro_ganh, ca_ganh, ro_ca, ca_trong_ro, luoi)          # hàm nhận độ chi tiết: 1 và .5 (_LOD1)
ONE_LEVEL = (luoi_tay, kim_va, ly_ca_phe, am, co_cha, ca_tay, cap_hoc)
NODES = dict(don_ganh=dict(mesh='don_ganh', children=dict(ro_truoc=([0, BOW, END], dict(mesh='ro_ganh', children=dict(ca_truoc=([0, 0, 0], dict(mesh='ca_ganh'))))),
                                                          ro_sau=([0, BOW, -END], dict(mesh='ro_ganh', children=dict(ca_sau=([0, 0, 0], dict(mesh='ca_ganh'))))))),
             ro_ca=dict(mesh='ro_ca', children=dict(ca_trong_ro=([0, 0, 0], dict(mesh='ca_trong_ro')))),
             **{f.__name__: dict(mesh=f.__name__) for f in (luoi, *ONE_LEVEL)})


def pack(items):
    """Xếp ô vào atlas theo đường chân trời, tìm tỉ lệ px/m lớn nhất còn vừa. -> {key: (x, y, w, h, xoay)}"""
    def attempt(scale):
        rects = []
        for p in items:
            w, h = (min(ATLAS - 2 * PAD, max(6, round(s * p.density * scale))) for s in p.size)
            rects.append((p.key, *((h, w, True) if h > w else (w, h, False))))
        sky, out = np.zeros(ATLAS, int), {}
        for key, w, h, turn in sorted(rects, key=lambda r: -r[2]):
            W, H = w + 2 * PAD, h + 2 * PAD
            spots = [0, *(np.flatnonzero(np.diff(sky)) + 1)]
            spots = [x for x in {*spots, *(x - W for x in [*spots, ATLAS])} if 0 <= x <= ATLAS - W]
            y, x = min((sky[x:x + W].max(), x) for x in spots)
            if y + H > ATLAS:
                return None
            sky[x:x + W] = y + H
            out[key] = (x + PAD, y + PAD, w, h, turn)
        return out
    lo, hi = 100., 4000.
    for _ in range(14):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if attempt(mid) else (lo, mid)
    return attempt(lo)


def build():
    """-> {tên lưới: (P, N, UV, F)}, ba ảnh."""
    import bpy  # noqa: F401  (bpy mang theo mathutils)
    from mathutils.bvhtree import BVHTree
    sets = {f.__name__ + tail: f(d) for tail, d in (('', 1.), ('_LOD1', .5)) for f in TWO_LEVELS} | {f.__name__: f() for f in ONE_LEVEL}
    unique = {}
    for ps in sets.values():                                # bản đầy đủ đứng trước nên được nướng, bản nhẹ dùng ké ô ảnh
        for p in ps:
            unique.setdefault(p.key, p)
    rects = pack(list(unique.values()))
    color, normal, orm = np.full((ATLAS, ATLAS, 3), .12), np.tile([.5, .5, 1.], (ATLAS, ATLAS, 1)), np.tile([1., .8, 0.], (ATLAS, ATLAS, 1))
    done, out = set(), {}
    for name, ps in sets.items():
        off = np.cumsum([0] + [p.P.shape[0] * p.P.shape[1] for p in ps])
        P, F = np.vstack([p.P.reshape(-1, 3) for p in ps]), np.vstack([p.F + k for p, k in zip(ps, off)])
        tree = BVHTree.FromPolygons(P.tolist(), F.tolist())
        for p in ps:
            if p.key not in done:
                done.add(p.key)
                bake(p, rects[p.key], occlusion(p, tree), color, normal, orm)
        out[name] = P, np.vstack([p.N.reshape(-1, 3) for p in ps]), np.vstack([patch_uv(p, rects[p.key]).reshape(-1, 2) for p in ps]), F
        print(f'{name:18} {len(F):5} tam giác')
    return out, (img(color), img(normal), img(orm).resize((ATLAS // 2, ATLAS // 2), Image.BOX))


def write(path, meshes, images):
    g = GLB('do nghe - tools/npc/src/do_nghe.py')
    j = g.j
    t = [g.tex(webp(im, q)) for im, q in zip(images, (76, 62, 66))]
    j['materials'] = [dict(name='do_nghe', doubleSided=True, pbrMetallicRoughness=dict(baseColorTexture=dict(index=t[0]), metallicRoughnessTexture=dict(index=t[2]), metallicFactor=1, roughnessFactor=1),
                           normalTexture=dict(index=t[1]), occlusionTexture=dict(index=t[2]))]
    index = {}
    for name, (P, N, UV, F) in meshes.items():
        index[name] = len(j['meshes'])
        j['meshes'].append(dict(name=name, primitives=[g.prim(P, N, UV, F, 0)]))

    def add(name, spec, tail, at=(0, 0, 0)):
        node = dict(name=name + tail, mesh=index[spec['mesh'] + tail], translation=[round(float(x), 4) for x in at])
        kids = [add(k, s, tail, a) for k, (a, s) in spec.get('children', {}).items()]
        if kids:
            node['children'] = kids
        j['nodes'].append(node)
        return len(j['nodes']) - 1
    j['scenes'][0]['nodes'] = [add(k, s, tail) for k, s in NODES.items() for tail in ('', '_LOD1') if s['mesh'] + tail in index]
    g.save(path)
    print(path, os.path.getsize(path) // 1024, 'KB')


def write_anchors(path):
    """Mỗi người một tiến trình, vì bộ xương nạp một lần lúc import."""
    people = sorted(f[:-3] for f in os.listdir(os.path.join(HERE, 'chars')) if f.endswith('.py') and os.path.exists(os.path.join(HERE, '../mh', f[:-3] + '.target')) and f != 'ref.py')
    table = {n: json.loads(subprocess.run([sys.executable, __file__, 'neo', n], capture_output=True, text=True, check=True).stdout) for n in people}
    with open(path, 'w') as f:
        json.dump(table, f, separators=(',', ':'))
    print(path, os.path.getsize(path) // 1024, 'KB,', len(people), 'người')


if __name__ == '__main__':
    folder = sys.argv[1]
    os.makedirs(folder, exist_ok=True)
    write(os.path.join(folder, 'do_nghe.glb'), *build())
    write_anchors(os.path.join(HERE, '../../../src/world/npc/do_nghe.json'))
