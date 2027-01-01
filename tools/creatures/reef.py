"""Sea urchin (Diadema, long black spines) and knobbed sea star. python3 reef.py sea_urchin|starfish [tex]"""
import sys, numpy as np
from critlib import *
NAME = sys.argv[1]; SIZE = int(sys.argv[2]) if len(sys.argv) > 2 else 512; C = Creature(NAME); C.static = True; H = hexc; TAU = 2 * np.pi; rng = np.random.default_rng(8); lp = lambda f: dict(ulist=f.uu)
if NAME == 'sea_urchin':
    R, yc = .040, .036; t = np.linspace(0, np.pi, 12); test = loft([(0, yc + .027 * np.cos(a), .0, max(R * np.sin(a) ** .9, .0003)) for a in t], up=(0, 0, 1))
    def dirs(n, top):  # golden spiral, sparse underneath
        i = np.arange(n) + .5; y = 1 - i / n * (1 + top); ph = i * 2.39996 + rng.normal(size=n) * .12; r = np.sqrt(1 - y * y); return np.stack([r * np.cos(ph), y, r * np.sin(ph)], -1)
    D = dirs(185, .55); BP = V(0, yc, 0) + D * V(R, .027, R)
    def ts(u, v, P, N):
        d, _ = cells(P, BP); b = np.clip(1 - d / .0040, 0, 1); n = fbm(P, 300, 4, 2); ph = np.mod(5 * v, 1); amb = gauss(ph - .5, .10) * sstep(1.1, .3, u)
        c = mix(H('0b090d'), H('2a1c2e'), sstep(.4, .7, n)); c = mix(c, H('27478a'), gauss(np.abs(ph - .5) - .15, .018) * sstep(.6, .1, u) * (np.mod(u * 46, 1) > .45) * .9); c = mix(c, H('d8d4c8'), gauss(np.hypot(ph - .5, (u - .17) * 6), .09) * .8)
        an = np.linalg.norm(P - V(0, yc + .027, 0), axis=-1); c = mix(c, H('b0561e'), gauss(an - .0058, .0013) * .9); return b ** .5 * .0022 + micro_(P) - .0006 * amb, c * (.7 + .6 * n)[..., None], .5 + .2 * (n - .5)
    micro_ = lambda P: (fbm(P, 700, 2, 3) - .5) * .0005
    C.add('test', test, 0, 20, shade=ts, res=1.3, **lp(test))
    L0 = [0]
    def ss(k):
        def f(u, v, P, N):
            n = fbm(np.stack([np.cos(TAU*v), np.sin(TAU*v), u * 20 + k * 7], -1), 1.5, 3, 3); w = .5 + .5 * np.cos(u * 64 * np.pi); ba = sstep(.55, .8, vnoise(np.stack([u * 9 + k * 3, u * 0, u * 0], -1), 1, 5)) * (k == 1)
            c = mix(H('0a090c'), H('241a2b'), n); c = mix(c, H('8d8474'), ba * .55); c = mix(c, H('3a3348'), sstep(.80, 1, u) * .5); return .00022 * w + .00012 * np.cos(v * TAU * 6), c * (.75 + .5 * w)[..., None], .34 + .2 * n
        return f
    for i, (d, p) in enumerate(zip(D, BP)):
        long = rng.random() < .72; L = (rng.uniform(.085, .125) if long else rng.uniform(.030, .055)) * (1 if d[1] > -.1 else .55); q = unit(d * V(1, 1.1, 1) + rng.normal(size=3) * .10)
        if d[1] < .15: L = min(L, max(.018, (p[1] - .001) / max(-q[1], 1e-3))) if q[1] < -.01 else L
        r = .00125 if long else .00095; bd = np.cross(q, rng.normal(size=3)) * L * .05
        f = loft([(*(p + q * L * a + bd * a * a), r * m) for a, m in ((0, 1.7), (.05, 1.0), (.55, .72), (1, .06))], up=(.9, .3, .1) if abs(q[0]) < .85 else (0, .2, 1)); k = i % 2; C.add(f'sp{i}', f, 0, 4 if long else 3, uvkey=f's{k}' if long else 's2', shade=ss(k if long else 2), res=3., **lp(f))
    aod = .03
else:
    # oreaster-like star: one closed disc surface, radius and height functions of angle
    A, h0 = .105, .030
    rad = lambda th: 1 / (np.abs(np.cos(((th / TAU * 5) % 1 - .5) * TAU / 5 * 2.05 * .5 * 2 * .5)) * 0 + 1)
    def arm(W): a = (W * 5) % 1 - .5; return a  # 0 at arm axis
    wob = np.array([1., .95, 1.04, .97, 1.02])
    def outline(W):
        k = np.floor(W * 5).astype(int) % 5; a = np.abs(arm(W)) * TAU / 5; w = .0245  # half-width of arm near tip
        base = .036 / np.maximum(np.cos(np.pi / 5 - a), .2); g = A * wob[k] * np.exp(-(np.abs(a) / .235) ** 1.25); return np.maximum(base, g) ** 1 + 0 * W
    from scipy.ndimage import gaussian_filter1d
    wt = np.linspace(0, 1, 2001); ow = gaussian_filter1d(outline(wt % 1), 9, mode='wrap'); O = lambda W: np.interp(W % 1, wt, ow)
    def star(U, W):  # u 0 top centre .. .72 rim .. 1 bottom centre
        top = U < .72; s = np.where(top, U / .72, (1 - U) / .28); r = O(W) * np.where(top, s, s); th = W * TAU + .25 * np.sin(W * TAU) * 0; a = arm(W)
        rr = r / A; prof = np.clip(1 - s ** 2.6, 0, 1) ** .55; hh = (h0 * (1 - rr * .62) + .006 * gauss(a, .10) * sstep(.25, .5, rr)) * prof; y = np.where(top, .008 + hh, .008 * (1 - np.clip((1 - s) * 7, 0, 1)) ** 2 + .0005)
        lift = .010 * sstep(.75, 1.02, rr) * np.array([.9, .2, .1, .5, 0])[np.floor(W * 5).astype(int) % 5]; return np.stack([r * np.cos(th), y + lift, r * np.sin(th)], -1)
    star.length, star.circ = A * 1.5, TAU * A * .62
    sf = C.add('star', star, 0, 60, ulist=np.r_[0.001, .06, .14, .22, .31, .40, .49, .57, .635, .68, .705, .72, .735, .78, .87, .999], flip=None); U, W = np.meshgrid(np.linspace(.01, .71, 300), np.linspace(0, 1, 500, endpoint=False), indexing='ij'); SP = sf.pos(U, W); SN = sf.normals(U, W)
    K = scatter(SP, 130, .0115, 2, lambda P: P[:, 1] > .008); K2 = scatter(SP, 900, .0038, 4)
    def sh(u, v, P, N):
        up = sstep(.74, .70, u); b, t = bumps(P, K, .0062, .0052, 3, 1.); b = .0052 * sstep(0, 1, t) * 1.; b2, t2 = bumps(P, K2, .0024, .0011, 5, 1.); n = fbm(P, 60, 4, 1); n2 = fbm(P, 420, 3, 2); d, _ = cells(P, K, 2); net = gauss(d[..., 1] - d[..., 0], .0022)
        c = mix(H('8e3a1c'), H('c0622b'), sstep(.35, .65, n)); c = mix(c, H('d99a5c'), net * .35); c = mix(c, H('4a1712'), sstep(.25, .7, t) * .85); c = mix(c, H('d8b084'), sstep(.5, .9, t2) * .4 * (1 - t)); r = np.hypot(P[..., 0], P[..., 2]); amb = gauss(arm(v) * r * 1.25, .0022) * (1 - up)
        low = mix(H('c9a878'), H('a87c4e'), n); c = mix(low, c, up); c = mix(c, c * .4, amb); return (b + b2) * up + (1 - up) * b2 - amb * .0015 + (n2 - .5) * .0005, c * (.7 + .6 * n2)[..., None], .62 + .2 * (n - .5)
    sf.shade = sh; big_ = lambda u, v, P: .0046 * sstep(0, 1, np.clip(1 - cells(P, K)[0] / .0068, 0, 1)) * sstep(.74, .70, u) * .0; aod = .03
if __name__ == '__main__': C.build(f'/root/w/tho-lan/public/assets/creatures/{NAME}.glb', SIZE, aod=aod, aosize=512, aomul=.45, qn=86)
