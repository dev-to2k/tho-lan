"""Hai món đựng hàng đắt tiền, treo trên một đai lưng riêng: bag_crate (rổ nhựa đỏ bên hông trái), bag_lift (túi phao vàng sau lưng).

Theo hình mẫu studio/art/icons/bag_crate.webp, bag_lift.webp. Túi lưới cũ `bag` ở hông phải nên ba món không giống nhau từ xa.
Lúc bơi sấp, lưng quay lên trời: túi phao nổi về phía sau lưng, hơi ngả lên đầu để lúc thả nổi cũng còn đúng chiều.
"""
import numpy as np
import gear as G
from bakelib import fbm, lin, mix, noise, ss

A, spline, tube = np.array, G.spline, G.tube
HIPS = G.rigid('hips')
ROPE = ('cfc6a8', 'f0ead6')


# ---------- chất liệu ----------
def plastic(base='b3200e', seed=401, worn=.16):
    """Nhựa đúc đỏ: cạnh bạc trắng, xước, bùn cát đọng chỗ thấp."""
    def f(c):
        P = c['P']
        n, fine = fbm(P * 22, 3, seed), fbm(P * 160, 2, seed + 1)
        col = lin(base) * (.82 + .36 * n)[..., None]
        col = mix(col, lin('e49a82'), c['edge'] * worn * (.2 + .8 * ss(.4, .7, fine)))
        s = G.scratches(c, 200, .12, seed + 2)
        col = mix(col, lin('dc8d78'), s * .5)
        col = mix(col, lin('6d5b45'), ss(.55, .75, fbm(P * 35, 3, seed + 3)) * .30)
        return col, .00010 * fine - .00005 * s, .42 + .18 * n + .15 * s, 0 * n
    return f


def chrome(seed=405):
    def f(c):
        n = fbm(c['P'] * 30, 3, seed)
        return lin('c8ced1') * (.85 + .2 * n)[..., None], 0 * n, .20 + .14 * n, .8 + 0 * n
    return f


def webbing(c):
    """Dây dệt đen, chỉ sáng hai mép."""
    u, v = c['u'] * 1000, c['v'] * 1000
    weave = np.sin(v * np.pi / 2.4 + (np.floor(u / 2.4) % 2) * np.pi) * .5 + .5
    x = np.abs(c['U'] - .5)
    col = mix(lin('24292c'), lin('8b9192'), np.exp(-((x - .40) / .014) ** 2) * (np.sin(v * 1.9) > -.3) * .5)
    return col * (.7 + .4 * weave)[..., None] * (.85 + .3 * fbm(c['P'] * 40, 2, 411))[..., None], .0003 * weave, .74 + .08 * weave, 0 * u


GORES = 8


def canvas(c):
    """Vải bạt tráng nhựa vàng: tám múi may, bốn dải chịu lực đen chạy dọc, một dải ngang bụng, nhăn dồn về miệng."""
    P, U, V = c['P'], c['U'], c['V']
    k = U * GORES
    seam = np.abs(k - np.round(k)) * 2 * np.pi / GORES * .1                    # khoảng tới đường may, mét (ước theo bán kính 0,1)
    strap = (np.round(k).astype(int) % 2 == 0)
    half = .0085
    tape = np.maximum(ss(half, half - .0012, seam) * strap, ss(.030, .026, np.abs(V - .60)))
    tape = np.maximum(tape, ss(.952, .958, V))
    weave = noise(P * 900, 421)
    n = fbm(P * 16, 3, 422)
    wr = fbm(np.stack([U * 34, V * 5, 0 * U], -1), 3, 423) - .5
    tug = .25 + .75 * ss(.45, .95, V) + .4 * ss(.12, .0, V)
    col = mix(lin('e0a010'), lin('f3bd24'), n)
    col = mix(col, lin('9a7422'), ss(.56, .80, fbm(P * 26, 3, 424)) * .35)
    col = mix(col, lin('a8760c'), np.exp(-(seam / .0015) ** 2) * ~strap * .8)
    col = col * (1 + .35 * np.clip(wr, -.5, .5) * tug)[..., None]
    col = mix(col, lin('1e2226') * (.8 + .5 * weave)[..., None], tape)
    h = .0030 * wr * tug * (1 - tape) + .0007 * tape - .0006 * np.exp(-(seam / .002) ** 2) * ~strap + .00008 * weave
    return col, h, .40 + .14 * n + .28 * tape, 0 * n


def red(c):
    n = fbm(c['P'] * 60, 2, 431)
    return lin('c8281e') * (.85 + .3 * n)[..., None], 0 * n, .35 + .1 * n, 0 * n


# ---------- phần chung ----------
def waist(*degs):
    """Đai lưng vải dệt, khoá nhựa trước bụng, mỗi góc trong degs một bản thép để treo đồ. -> các mảnh, chỗ treo, hướng ra"""
    soft = lambda p: G.skin_near(p, ('hips', 'spine'))
    wide = lambda a: G.CLEAR + .0100 - .0070 * ss(-.45, -.75, np.cos(a))      # lọt đồ khô; sát lại sau lưng, chỗ áp đáy bình
    a = np.linspace(-np.pi, np.pi, 31)
    path, out = G.belt_ring(a, wide(a))
    path[-1] = path[0]
    parts = [G.strap(path, out, .038, .0034, webbing, soft, density=.9, key='bag_belt')]
    p, n = G.belt_ring(A([0.]), G.CLEAR + .0150)
    parts.append(G.box(p[0], [(1, 0, 0), (0, 1, 0), (0, 0, 1)], (.030, .023, .0055), G.rubber('1d2124', '4e5458', 441, .5), soft, key='bag_buckle'))
    hooks, outs = G.belt_ring(np.radians(degs), G.CLEAR + .0160)
    for k, (hook, n) in enumerate(zip(hooks, outs)):
        parts.append(G.box(hook, [(0, 1, 0), np.cross((0, 1, 0), n), n], (.024, .012, .0035), chrome(), HIPS, small=True, key='bag_plate'))
    return parts, hooks, outs


def loop(center, x, y, r, thick, mat, n=11, sides=5, **kw):
    a = np.linspace(0, 2 * np.pi, n)
    P = center + r * (np.cos(a)[:, None] * x + np.sin(a)[:, None] * y)
    c = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    out = (P - center) / r
    axis = np.cross(x, y)
    P = P[:, None] + thick * (np.cos(c)[:, None] * out[:, None] + np.sin(c)[:, None] * axis)
    return G.Patch(G.close(P), mat, HIPS, **kw)


# ---------- rổ nhựa ----------
def bag_crate():
    """Rổ 32 x 19 x 18 cm, thành và đáy đục ô thật, bốn dây thừng chụm lên khoen đai."""
    parts, (hook,), _ = waist(84)
    red_, thin, rope = plastic(), plastic(seed=406, worn=.10), G.cord(*ROPE, 451)
    L, D, H = .160, .094, .180                                                # nửa dài (dọc người: trước sau), nửa rộng, cao
    tilt = np.radians(7)                                                      # miệng rổ hơi ngả ra ngoài
    ex, ey = A([np.cos(tilt), np.sin(tilt), 0]), A([-np.sin(tilt), np.cos(tilt), 0])
    o = A([.384, -.318, .010])
    at = lambda x, y, z: o + np.multiply.outer(x, ex) + np.multiply.outer(y, ey) + np.multiply.outer(z, A([0, 0, 1.]))
    grow = lambda y: .86 + .14 * y / H

    def ring(y, extra=0., r=.026):
        """Chữ nhật bo góc ở độ cao y."""
        a, b = D * grow(y) + extra, L * grow(y) + extra
        t = np.radians([0, 45, 90])
        q = [(sx * (a - r) + r * np.cos(u), sz * (b - r) + r * np.sin(u)) for sx, sz, t0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for u in t + np.radians(t0)]
        return A(q)

    def band(prof, key, mat=red_):
        """Dải đúc chạy quanh rổ: prof = [(ra ngoài, cao)], khép kín."""
        rows = [at(q[:, 0], np.full(len(q), y), q[:, 1]) for q, y in ((ring(y, e), y) for e, y in prof)]
        P = G.close(A(rows + rows[:1]))
        mid = P[:-1].mean(0)
        return G.Patch(P, mat, HIPS, outward=P - mid, key=key, density=.9)
    parts.append(band([(-.004, H - .030), (.0045, H - .030), (.0075, H - .006), (.0095, H), (-.004, H), (-.005, H - .008)], 'crate_rim'))
    parts.append(band([(-.003, 0), (.004, 0), (.004, .020), (-.003, .020)], 'crate_foot'))
    for k in (1, 2, 3):
        y = .020 + k * (H - .050) / 4
        parts.append(band([(-.0018, y - .0035), (.0018, y - .0035), (.0018, y + .0035), (-.0018, y + .0035)], 'crate_rail', thin))

    def bar(p, q, up, half=.0032):
        return tube([p, q], half * 1.4, thin, HIPS, sides=4, caps=False, flat=.55, up=up, key='crate_bar', density=.8)
    y0, y1 = .012, H - .020
    wall = lambda sx, sz, y: at(sx * D * grow(y), y, sz * L * grow(y))
    for s in (1, -1):
        for z in np.linspace(-.80, .80, 11):
            parts.append(bar(wall(s, z, y0), wall(s, z, y1), (0, 0, 1)))
        for x in np.linspace(-.70, .70, 6):
            parts.append(bar(wall(x, s, y0), wall(x, s, y1), ex))
    k = .86 * .97
    for z in np.linspace(-.82, .82, 9):
        parts.append(bar(at(-D * k, .006, z * L * k), at(D * k, .006, z * L * k), ey))
    for x in np.linspace(-.66, .66, 5):
        parts.append(bar(at(x * D * k, .006, -L * k), at(x * D * k, .006, L * k), ey))
    # khoen thép móc vào đai, bốn dây thừng buộc ở góc
    knot = hook + [.042, -.034, 0]
    parts.append(loop(hook + [.023, -.014, 0], A([.60, -.80, 0]), A([0, 0, 1.]), .020, .0032, chrome(), key='bag_ring'))
    for sx in (1, -1):
        for sz in (1, -1):
            c = at(sx * (D - .012), H + .003, sz * (L - .012))
            parts.append(tube(spline([c + [0, -.030, 0], c + [0, .004, 0], (c + knot) / 2 + [0, -.006, 0], knot], 6), .0040, rope, HIPS, sides=5, caps=False, key='crate_rope', density=1.1))
            parts.append(tube([c + [0, -.008, 0], c, c + [0, .010, 0]], A([.007, .0095, .006]), rope, HIPS, sides=5, key='crate_knot'))
    parts.append(tube([knot + [0, -.013, 0], knot, knot + [0, .012, 0]], A([.008, .0125, .008]), rope, HIPS, sides=7, key='crate_top'))
    return parts


# ---------- túi phao ----------
def bag_lift():
    """Túi phao nâng căng hơi, cao 30 cm, rộng 22 cm; bốn dây chụm về móc thép móc vào khoen sau đai."""
    parts, hooks, outs = waist(108, -108)
    R = .112
    axis = A([0, .42, -.91])
    axis /= np.linalg.norm(axis)
    x, y = A([1., 0, 0]), np.cross(axis, (1., 0, 0))
    o = A([0, -.205, -.375])                                                  # chỗ bốn dây chụm lại

    def at(h, r, a):
        h, r, a = (A(v, float)[..., None] for v in np.broadcast_arrays(h, r, a))
        return o + axis * h + r * (np.cos(a) * x + np.sin(a) * y)
    cols = GORES * 3
    a = np.linspace(0, 2 * np.pi, cols + 1)
    lobe = np.abs(np.sin(GORES / 2 * a)) ** .7
    prof = [(1.72, 0), (1.715, .22), (1.67, .48), (1.57, .72), (1.40, .91), (1.18, 1.), (.98, .97), (.78, .84), (.60, .64), (.46, .47), (.34, .385), (.28, .385)]
    rows = []
    for k, (h, r) in enumerate(prof):
        swell = .075 * np.sin(np.pi * min(1, k / 10)) ** .6
        pinch = .05 * np.sin(5 * a + 1.3 * k) * (k > 7)
        rows.append(at((h + .25) * .155, r * R * (1 + swell * (lobe - .6) + pinch), a))
    rows.append(at((.30 + .25) * .155, .36 * R, a))       # gấp mép vào trong miệng
    P = A(rows)
    mid = o + axis * .17
    out = P - mid
    out[-1] = axis - (P[-1] - o)
    shell = G.Patch(P, canvas, HIPS, outward=P - P.mean((0, 1)), key='lift_shell', density=1.15)
    parts.append(shell)
    dark = at(.55 * .155, .37 * R, np.linspace(0, 2 * np.pi, cols // 2 + 1)[None])
    parts.append(G.Patch(np.concatenate([dark, np.broadcast_to(o + axis * .16, dark.shape)]), G.rubber('3a2c0c', '5a4614', 461, .8), HIPS, outward=-axis, key='lift_in', density=.3))
    for k in range(4):                                                        # bốn dây từ miệng túi
        t = k * np.pi / 2
        rim, side = at(.62 * .155, .405 * R, t), at(0, 1, t) - o
        path = A([rim, o + axis * .045 + side * .022, o + axis * .004])
        parts.append(G.strap(path, np.tile(side, (3, 1)), .015, .0024, webbing, HIPS, bevel=.0006, key='lift_leg', density=1.))
    # van xả trên đỉnh, dây giật có hạt đỏ
    v0 = at((1.60 + .25) * .155, .56 * R, -2.2)
    n = v0 - (o + axis * .20)
    n /= np.linalg.norm(n)
    parts.append(tube([v0 + n * h for h in (-.004, .007, .0095)], A([.021, .020, .016]), G.rubber('1d2124', '4e5458', 462, .5), HIPS, sides=10, density=1.1))
    parts.append(tube([v0 + n * h for h in (.008, .015)], .0075, red, HIPS, sides=7))
    down = [v0 + n * .014, at(.25, 1.13 * R, -2.15), at(.17, 1.05 * R, -2.1), at(.10, .62 * R, -2.0), at(.055, .48 * R, -1.9)]
    line = spline(down, 9)
    parts.append(tube(line, .0019, G.cord(*ROPE, 463), HIPS, sides=3, caps=False, key='lift_line'))
    parts.append(tube([line[-1] - axis * h for h in (-.008, 0., .008)], A([.004, .0095, .004]), red, HIPS, sides=7))
    # khoen và móc chữ S, dây nối xuống đai
    steel = chrome()
    parts.append(loop(o - axis * .010, x, axis, .015, .0032, steel, key='lift_ring'))
    bend = lambda p: o - axis * p[0] + y * p[1]
    parts.append(tube(spline([bend(p) for p in ((.020, 0), (.030, .010), (.046, .012), (.056, 0), (.048, -.011), (.038, -.009))], 9), A([.0036] * 7 + [.003, .002]), steel, HIPS, sides=6, key='lift_hook'))
    end = bend((.052, .0))
    for hook, n in zip(hooks, outs):                                          # hai dây chụm dưới đáy bình rồi mới ra túi
        side = np.sign(hook[0])
        lead = spline([hook + n * .002 + [0, -.006, 0], hook + n * .040 + [0, -.080, .005], (.168 * side, -.205, -.160), (.060 * side, -.250, -.285), end + [.004 * side, 0, 0]], 11)
        out = A([n * (1 - t) + A([0, -1., -.35]) * t for t in ss(.1, .6, np.linspace(0, 1, 11))])
        parts.append(G.strap(lead, out, .018, .0026, webbing, HIPS, bevel=.0007, key=f'lift_lead{side}', density=.9))
    return parts
