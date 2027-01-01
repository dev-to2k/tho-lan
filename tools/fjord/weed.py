"""weed.glb: rung tao be nuoc lanh (Laminaria hyperborea), tao duong (Saccharina), rong do (Delesseria).
Chay: /home/user/bl/bin/python tools/fjord/weed.py [build] [shot] [check]   (khong tham so = lam ca ba)
Tu dung 100% bang numpy, tu ghi GLB. Goc o chan cay, Y len, met.
COLOR_0: RGB = 1, A = do lac (0 re, ~0.3 dinh than, 1 ngon la). Mot vat lieu MASK, hai mat, mot atlas."""
import sys, os, io, json, math, struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '../../public/assets/fjord/weed.glb')
PRE = os.path.join(HERE, 'previews/')
TMP = '/home/user/bake/weed/'
S = 1024
PALM_N, PALM_W = 5, 112                     # 5 ngon tao be, moi ngon 112 px, lat guong cho nua kia
SUG = (562, 172); STIPE = (738, 60); RED = (802, 222)     # (x0, rong)
TAU = 2 * math.pi

# ---------- tien ich ----------
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def unit(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)
def fnoise(h, w, lo, hi, seed, ax=1., ay=1.):
    """nhieu tuan hoan, loc dai tan (chu ky / 1024 px); ax, ay keo dai theo truc"""
    r = np.random.default_rng(seed); fy = np.fft.fftfreq(h) * S * ay; fx = np.fft.rfftfreq(w) * S * ax
    f = np.hypot(fx[None], fy[:, None]); k = np.exp(-(f / hi) ** 2) * (1 - np.exp(-(f / lo) ** 2)) / np.maximum(f, 1) ** .8
    n = np.fft.irfft2(np.fft.rfft2(r.standard_normal((h, w))) * k, (h, w)); return (n / n.std()).astype(np.float32)
def blur(a, s):
    h, w = a.shape; fy = np.fft.fftfreq(h)[:, None]; fx = np.fft.rfftfreq(w)[None]
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (math.pi * s) ** 2 * (fx ** 2 + fy ** 2)), (h, w)).astype(np.float32)
def col(*c): return np.array(c, np.float32)
def mix(a, b, f): return a + (b - a) * np.asarray(f)[..., None]

# ---------- atlas ----------
def rooted(al):
    """bo cac manh la roi ra, chi giu phan con dinh vao goc (hang duoi cung)"""
    im = Image.fromarray(((al > .5) * 255).astype('uint8')).copy(); h, w = al.shape; px = im.load()
    for x in range(0, w, 4):
        if px[x, h - 40] == 255: ImageDraw.floodfill(im, (x, h - 40), 128)
    return np.where((np.asarray(im) == 128) | (al <= .5), np.minimum(al, 1), 0)
def lace(h, w, seed, n, rr, vmin=.3):
    """mang dong vat reu Membranipora: mang trang hinh tron, vien rang, o luoi"""
    r = np.random.default_rng(seed); Y, X = np.mgrid[0:h, 0:w].astype(np.float32); wob = fnoise(h, w, 8, 40, seed + 1); m = np.zeros((h, w), np.float32)
    for _ in range(n):
        cx, cy, R = r.uniform(0, w), (1 - r.uniform(vmin, 1)) * h, r.uniform(*rr)
        m = np.maximum(m, ss(R * 1.06, R * .94, np.hypot(X - cx, (Y - cy) * .75) + wob * R * .16))
    cell = np.abs(np.sin(X * 1.15 + .6 * wob) * np.sin(Y * .8 + .5 * X)); return m, m * (.45 + .55 * cell)

def palm_tex():
    h, w = S, PALM_N * PALM_W; Y, X = np.mgrid[0:h, 0:w].astype(np.float32); v = 1 - Y / h; U = X / PALM_W; k = np.floor(U); u = (U - k) * 2 - 1
    big, mid, fine = fnoise(h, w, 2, 9, 1, 1, 2), fnoise(h, w, 9, 45, 2, 1, 1.8), fnoise(h, w, 60, 400, 3, 1, 2.5)
    streak = fnoise(h, w, 20, 220, 4, 1, 14); wr = fnoise(h, w, 14, 60, 5, 1.6, .8)
    c = mix(np.broadcast_to(col(.235, .150, .050), (h, w, 3)), np.broadcast_to(col(.47, .315, .105), (h, w, 3)), np.clip(.5 + .20 * big + .14 * mid + .12 * streak, 0, 1))
    free = ss(.30, .50, v); edge = ss(.62, .98, np.abs(u) + .05 * mid) * free
    c = mix(c, np.broadcast_to(col(.62, .42, .17), (h, w, 3)), edge * .38)                            # mep mong, sang xuyen
    c = mix(c, np.broadcast_to(col(.57, .40, .15), (h, w, 3)), ss(.22, .0, v) * .55)                    # mo non gan cuong
    c = mix(c, np.broadcast_to(col(.20, .165, .060), (h, w, 3)), ss(.6, 1.6, big + .5 * mid) * .5)      # loang o-liu sam
    c = mix(c, c * col(.72, .58, .50), ss(.72, 1., v) * .6)                                             # ngon gia, ung
    hgt = wr * .55 * (.5 + free) + streak * .8 + fine * .25 + mid * 1.2
    spot = ss(2.5, 2.9, fnoise(h, w, 50, 120, 7) + .25 * big); c = mix(c, np.broadcast_to(col(.13, .085, .035), (h, w, 3)), spot * .7)
    m, l = lace(h, w, 11, 13, (6, 22), .42); c = mix(c, np.broadcast_to(col(.56, .52, .42), (h, w, 3)), l * .55); hgt = hgt + l * 2.2
    dots = ss(2.5, 2.8, fnoise(h, w, 90, 200, 8)) * ss(.3, .6, v); c = mix(c, np.broadcast_to(col(.62, .57, .46), (h, w, 3)), dots * .8); hgt += dots * 2
    c = c * (col(77, 56, 28) / 255 / c.mean((0, 1)))                                                  # la that rat sam: giu trung binh 75,58,25
    # alpha: ngon thuon rach, mep so, vai lo thung
    r = np.random.default_rng(21); al = np.ones((h, w), np.float32); jag = fnoise(h, w, 20, 90, 9, 1, 1.4)
    for i in range(PALM_N):
        q = k == i; tip = r.uniform(.93, .995); sk = r.uniform(-.5, .5); W = 1.04 * np.sqrt(np.clip((tip - v + .035 * jag - .10 * sk * u) / .22, 0, 1)) ** 1.1
        W = np.where(v < .5, 1.2, W - .05 * np.clip(jag, 0, 3) * ss(.5, .75, v))
        if i in (1, 3): W = np.where(np.abs(u - .25 * sk - .1 * np.sin(v * 30)) < .11 * ss(.80, .97, v), -1, W)   # ngon che doi
        al[q] = np.clip((W - np.abs(u)) * PALM_W / 3 + .5, 0, 1)[q]
    hole = ss(2.35, 2.5, fnoise(h, w, 12, 40, 10) + .25 * big) * ss(.45, .6, v); rim = ss(1.95, 2.3, fnoise(h, w, 12, 40, 10) + .25 * big) * ss(.45, .6, v)
    c = mix(c, c * .55, rim); return c, rooted(al * (1 - hole)), hgt, np.clip(.52 + .07 * mid + .04 * fine + .05 * streak + .25 * l + .2 * dots, .3, .95)

def sugar_tex():
    h, w = S, SUG[1]; Y, X = np.mgrid[0:h, 0:w].astype(np.float32); v = 1 - Y / h; u = X / w * 2 - 1; a = np.abs(u)
    big, mid, fine = fnoise(h, w, 2, 9, 31, 1, 2), fnoise(h, w, 9, 45, 32, 1, 1.4), fnoise(h, w, 60, 400, 33)
    ph = v * 34 + .55 * mid + .35 * big + np.sign(u) * .25; blis = (.5 + .5 * np.cos(ph * TAU)) * np.exp(-((a - .36) / .17) ** 2)   # hai hang bong phong hai ben giai giua
    ruf = (.5 + .5 * np.cos((v * 52 + .5 * mid) * TAU + a * 4)) * ss(.55, .95, a)
    c = mix(np.broadcast_to(col(.30, .195, .055), (h, w, 3)), np.broadcast_to(col(.60, .425, .135), (h, w, 3)), np.clip(.42 + .16 * big + .10 * mid + .30 * blis + .12 * ruf - .12, 0, 1))
    c = mix(c, np.broadcast_to(col(.72, .54, .20), (h, w, 3)), ss(.60, .97, a) * .55); c = mix(c, c * .72, np.exp(-(a / .10) ** 2) * .35)
    c = mix(c, c * col(.70, .60, .55), ss(.78, 1, v) * .7); m, l = lace(h, w, 41, 7, (7, 20), .45); c = mix(c, np.broadcast_to(col(.66, .63, .54), (h, w, 3)), l * .7)
    spot = ss(2.5, 2.85, fnoise(h, w, 50, 120, 37) + .3 * big); c = mix(c, np.broadcast_to(col(.14, .09, .035), (h, w, 3)), spot * .7)
    c = c * (col(92, 66, 30) / 255 / c.mean((0, 1)))
    jag = fnoise(h, w, 20, 90, 39, 1, 1.3); W = (.93 + .03 * np.sin(v * 52 * TAU * .5 + mid)) * np.sqrt(ss(-.03, .13, v)) * np.sqrt(np.clip((.985 - v + .03 * jag) / .20, 0, 1)) - .05 * np.clip(jag, 0, 3) * ss(.4, .8, v)
    al = np.clip((W - a) * w / 3 + .5, 0, 1) * (1 - ss(2.4, 2.55, fnoise(h, w, 12, 40, 40) + .2 * big) * ss(.4, .6, v))
    return c, rooted(al), blis * 5 + ruf * 3 + mid * .9 + fine * .25 + l * 2, np.clip(.47 + .06 * mid + .03 * fine + .28 * l, .25, .95)

def stipe_tex():
    h, w = S, STIPE[1]; Y, X = np.mgrid[0:h, 0:w].astype(np.float32); v = 1 - Y / h
    big, mid, fine = fnoise(h, w, 3, 18, 51), fnoise(h, w, 18, 70, 52, 1.2, .8), fnoise(h, w, 70, 400, 53)
    c = mix(np.broadcast_to(col(.155, .095, .045), (h, w, 3)), np.broadcast_to(col(.37, .235, .115), (h, w, 3)), np.clip(.45 + .2 * big + .2 * mid + .1 * fine, 0, 1))
    c = mix(c, np.broadcast_to(col(.47, .27, .26), (h, w, 3)) * (1 + .12 * fine[..., None]), ss(.55, 1.2, big + .5 * mid) * ss(.55, .1, v) * .5)        # tao san ho hong
    c = mix(c, np.broadcast_to(col(.26, .07, .06), (h, w, 3)), ss(.5, 1.3, mid - .5 * big + .3 * fine) * .55); c = mix(c, np.broadcast_to(col(.55, .51, .42), (h, w, 3)), ss(2., 2.3, fnoise(h, w, 40, 110, 54)) * .7)
    c = c * (col(62, 43, 31) / 255 / c.mean((0, 1)))
    return c, np.ones((h, w), np.float32), mid * 3.2 + fine * 1.1 + big, np.clip(.74 + .07 * mid, .5, .95)

def leafy(seed, K=3):
    """Delesseria: la mong co gan giua, mep luon, moc tu cuong phan nhanh"""
    w, h = RED[1] * K, 256 * K; r = np.random.default_rng(seed); Y, X = np.mgrid[0:h, 0:w].astype(np.float32); x, y = (X - w / 2) / h, 1 - Y / h
    c = np.zeros((h, w, 3), np.float32); c[:] = (.30, .03, .045); al = np.zeros((h, w), np.float32); H = np.zeros((h, w), np.float32); L = []
    def grow(px, py, a, ln, d):
        L.append((px, py, a, ln, ln * r.uniform(.115, .165)))
        if d == 0: return
        for s in (-1, 1, -1, 1)[:3 if d == 2 else 2]: f = r.uniform(.12, .55); grow(px + math.sin(a) * ln * f, py + math.cos(a) * ln * f, a + s * r.uniform(.45, .95), ln * r.uniform(.52, .74), d - 1)
    for a in (-.36, .03, .38): grow(a * .05, .01, a + r.uniform(-.1, .1), r.uniform(.66, .78) if abs(a) < .2 else r.uniform(.56, .66), 2)
    for px, py, a, ln, W in sorted(L, key=lambda q: -q[3] + r.uniform(0, .15)):
        t = ((x - px) * math.sin(a) + (y - py) * math.cos(a)) / ln; b = (x - px) * math.cos(a) - (y - py) * math.sin(a) + .03 * ln * np.sin(t * 5 + a * 9); p = r.uniform(0, 6)
        hw = W * np.clip(np.sin(math.pi * np.clip(t, 0, 1) ** .75), 0, 1) ** .8 * (1 + .10 * np.sin(t * 38 + p) + .05 * np.sin(t * 71 + p)) + .005 * ((t > 0) & (t < 1)); m = np.clip((hw - np.abs(b)) * h / 2 + .5, 0, 1) * ((t > 0) & (t < 1))
        e = np.abs(b) / np.maximum(hw, 1e-4); rib = np.exp(-(b / .0055) ** 2); vein = np.clip(np.cos((t * 9 - np.abs(b) / W * .9) * TAU), 0, 1) ** 4 * (e < .95)
        sh = r.uniform(.7, 1.15); q = mix(np.broadcast_to(col(.21, .036, .045) * sh, c.shape), np.broadcast_to(col(.37, .095, .090) * sh, c.shape), np.clip(ss(.3, 1, e) * .55 + .18 * vein + .12 * t, 0, 1)); q = mix(q, np.broadcast_to(col(.28, .025, .04), c.shape), rib * .75)
        c = mix(c * (1 - .45 * np.clip(blur(m, 5 * K), 0, 1) * (1 - m))[..., None], q, m); H = H * (1 - m) + m * (rib * 3 + vein * 1.3 + 2 * np.sin(t * 20 + p) * e); al = np.maximum(al, m)
    return c, al, H, K
def feathery(seed, K=3):
    """Ptilota / Plocamium: nhanh long chim nho, bam than tao be"""
    w, h = RED[1] * K, 256 * K; r = np.random.default_rng(seed); ia = Image.new('L', (w, h)); ih = Image.new('L', (w, h)); da, dh = ImageDraw.Draw(ia), ImageDraw.Draw(ih)
    def br(x, y, a, ln, wd, d):
        n = max(3, int(ln / ((11 if d == 3 else 7) * K))); bend = r.uniform(-.5, .5)
        for i in range(n):
            x2, y2 = x + math.sin(a) * ln / n, y - math.cos(a) * ln / n; W = max(2, int(wd * (1 - .5 * i / n))); da.line((x, y, x2, y2), 255, W + 1); dh.line((x, y, x2, y2), 90 + 50 * (3 - d), max(1, W // 2)); x, y = x2, y2; a += bend / n + r.uniform(-.09, .09)
            if d and i: 
                for s in ((-1, 1) if d < 3 else ((-1,), (1,))[i % 2]): br(x, y, a + s * r.uniform(.6, .95), ln * (.42 if d == 3 else .25) * (1 - .6 * i / n) * r.uniform(.75, 1.15), wd * .72, d - 1)
    for a in (-.40, -.02, .36): br(w / 2 + a * 20 * K, h - 1, a, h * r.uniform(.74, .90) * (1 - .25 * abs(a)), 2.9 * K, 3)
    al = np.asarray(ia, np.float32) / 255; H = np.asarray(ih, np.float32) / 40; y = np.linspace(1, 0, h)[:, None] * np.ones((1, w)); n = fnoise(h, w, 4, 20, seed)
    c = mix(np.broadcast_to(col(.125, .050, .042), (h, w, 3)), np.broadcast_to(col(.315, .135, .105), (h, w, 3)), np.clip(y * .7 + .14 * n + .05 * H, 0, 1)); return c, al, H, K

def atlas():
    c = np.zeros((S, S, 3), np.float32); c[:] = (.3, .2, .08); al = np.zeros((S, S), np.float32); nn = np.zeros((S, S, 3), np.float32); nn[..., 2] = 1; ro = np.full((S, S), .5, np.float32); ao = np.ones((S, S), np.float32)
    def nrm(h, k): gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * k; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * k; return unit(np.dstack([-gx, gy, np.ones_like(h)]))
    for x0, (cc, a, h, r), k in ((0, palm_tex(), .17), (SUG[0], sugar_tex(), .16), (STIPE[0], stipe_tex(), .22)):
        w = h.shape[1]; q = np.s_[:, x0:x0 + w]; c[q], al[q], ro[q] = cc, a, r; h = blur(h, .7); nn[q] = nrm(h, k); ao[q] = np.clip(.96 + .09 * (h - blur(h, 7)), .6, 1)
    for i, f in enumerate((leafy(61), leafy(67), feathery(71), feathery(73))):
        cc, a, h, K = f; dn = lambda x: np.asarray(Image.fromarray(x.astype(np.float32)).resize((RED[1], 256), Image.BOX)); q = np.s_[i * 256:(i + 1) * 256, RED[0]:RED[0] + RED[1]]
        w = dn(a); c[q] = np.dstack([dn(cc[..., j] * a) for j in range(3)]) / np.maximum(w, 1e-3)[..., None] * (w > .03)[..., None]; al[q] = np.clip(w * 1.15, 0, 1); al[i * 256, RED[0]:] = 0; nn[q] = nrm(blur(dn(h * a), .6), .28); ro[q] = .55
    # loang mau ra ngoai vien de mip khong bi vien den
    known = (al > .35).astype(np.float32); cc = c * known[..., None]; W = known.copy(); out = c.copy(); done = known > 0
    for s in (1.5, 4, 12, 40):
        b = blur(known, s); f = np.dstack([blur(cc[..., j], s) for j in range(3)]) / np.maximum(b, 1e-4)[..., None]; q = (~done) & (b > .02); out[q] = f[q]; done |= q
    return np.clip(out, 0, 1), al, nn, ro, ao
def save_atlas():
    c, al, nn, ro, ao = atlas(); B = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype('uint8'); R = {}
    for k, im, q in (('color', Image.fromarray(B(np.dstack([c, al]))), 93), ('normal', Image.fromarray(B(nn * .5 + .5)), 93), ('orm', Image.fromarray(B(np.dstack([ao, ro, ro * 0]))).resize((512, 512), Image.LANCZOS), 78)):
        im.save(TMP + f'weed_{k}.png'); b = io.BytesIO(); im.save(b, 'WEBP', quality=q, method=6, exact=True, alpha_quality=90); R[k] = b.getvalue(); print(k, im.size, len(b.getvalue()) // 1024, 'KB')
    return R

# ---------- luoi (Z len khi dung, doi sang Y len khi ghi) ----------
class Mesh:
    def __init__(s): s.P, s.N, s.T, s.A, s.F, s.n = [], [], [], [], [], 0
    def add(s, P, T, A, F):
        P = np.asarray(P, np.float64).reshape(-1, 3); F = np.asarray(F, int).reshape(-1, 3); fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); F = F[np.linalg.norm(fn, axis=1) > 1e-10]
        fn = np.cross(P[F[:, 1]] - P[F[:, 0]], P[F[:, 2]] - P[F[:, 0]]); _, w = np.unique(np.round(P, 5), axis=0, return_inverse=True); w = w.ravel(); N = np.zeros((w.max() + 1, 3))
        for j in range(3): np.add.at(N, w[F[:, j]], fn)
        s.P.append(P); s.N.append(unit(N)[w]); s.T.append(np.asarray(T, float).reshape(-1, 2)); s.A.append(np.asarray(A, float).ravel()); s.F.append(F + s.n); s.n += len(P)
    def grid(s, P, T, A):
        R, K = P.shape[:2]; i = np.arange(R * K).reshape(R, K); a, b, c, d = i[:-1, :-1].ravel(), i[:-1, 1:].ravel(), i[1:, 1:].ravel(), i[1:, :-1].ravel(); s.add(P, T, A, np.r_[np.c_[a, b, c], np.c_[a, c, d]])
    def data(s):
        P, N, T, A, F = map(np.concatenate, (s.P, s.N, s.T, s.A, s.F)); use = np.unique(F); m = np.zeros(len(P), int); m[use] = np.arange(len(use)); Q = lambda a: np.c_[a[:, 0], a[:, 2], -a[:, 1]]
        bad = np.linalg.norm(N, axis=1) < .5; N[bad] = (0, 0, 1); return Q(P)[use], Q(N)[use], T[use], A[use], m[F]
def tube(m, P, rad, sides, v, A, seed=0, rough=0.):
    """ong theo duong P; sides canh, UV o o than"""
    P = np.asarray(P, float); n = len(P); D = unit(np.gradient(P, axis=0)); ref = np.array((0, 1., 0)) if abs(D[:, 1]).mean() < .8 else np.array((1., 0, 0)); X = unit(np.cross(D, ref)); Z = np.cross(X, D); a = np.linspace(0, TAU, sides + 1)
    r = np.random.default_rng(seed); w = 1 + rough * r.standard_normal((n, sides)); w = np.c_[w, w[:, :1]]; rr = np.asarray(rad)[:, None] * w
    G = P[:, None] + X[:, None] * (np.cos(a) * rr)[..., None] + Z[:, None] * (np.sin(a) * rr)[..., None]; T = np.dstack([np.tile((STIPE[0] + 1 + np.linspace(0, 1, sides + 1) * (STIPE[1] - 2)) / S, (n, 1)), 1 - np.tile(np.asarray(v)[:, None], (1, sides + 1))]); m.grid(G, T, np.tile(np.asarray(A)[:, None], (1, sides + 1)))
def holdfast(m, R, h, n, seed, rs, forks=True, sides=3, segs=4):
    """re bam: nhieu chan cong nhu vuot, tach nhanh, om mat da"""
    r = np.random.default_rng(seed)
    for i in range(n):
        up = i % 2; a = i / n * TAU + r.uniform(-.2, .2); q = R * r.uniform(.75, 1.05) * (1 - .25 * up); h0 = h * (.55 + .45 * up); t = np.linspace(0, 1, segs + 1); tw = r.uniform(-.5, .5)
        ang = a + tw * t ** 2; rho = .010 + (q - .010) * t ** .9; z = h0 * (1 - t ** 2.1) + .012 * np.sin(t * 9 + i) * t * (1 - t) * 4 - .028 * t ** 3; P = np.c_[np.cos(ang) * rho, np.sin(ang) * rho, z]; rad = rs * (1 - .62 * t); tube(m, P, rad, sides, .02 + .2 * t + .01 * i, t * 0)
        if forks:
            k = segs // 2; b = P[k]; s = r.choice((-1, 1)); e = np.array((math.cos(ang[-1] + s * .42) * q, math.sin(ang[-1] + s * .42) * q, -.025)); mid = (b + e) / 2 + (0, 0, .018); tube(m, [b, mid, e], rad[k] * np.array((.8, .65, .35)), sides, (.1, .18, .25), (0, 0, 0))
def card(m, p, d, side, ln, w, cell, rows, cols, droop, a0, a1, cup=.25, flip=False):
    """the la cong long mang, o rong do trong atlas"""
    d = unit(np.asarray(d, float)); side = unit(np.asarray(side, float) - d * np.dot(side, d)); p = np.array(p, float); u = np.linspace(-1, 1, cols + 1); G = []
    for i in range(rows + 1):
        n = np.cross(side, d); G.append(p + side * u[:, None] * w / 2 - n * ((u ** 2 * cup * w * (.3 + i / rows))[:, None])); d = unit(d - n * droop / rows); p = p + d * ln / rows
    uu = -u if flip else u; T = np.dstack(np.broadcast_arrays((RED[0] + 1 + (uu * .5 + .5) * (RED[1] - 2)) / S, ((cell + 1) * 256 - 1 - np.linspace(0, 1, rows + 1)[:, None] * 253) / S)); m.grid(np.array(G), T, np.tile(np.linspace(a0, a1, rows + 1)[:, None], (1, cols + 1)))

# ---------- tao be ----------
def tangle(cfg, lod):
    r = np.random.default_rng(cfg['seed']); m = Mesh(); H = cfg['stipe']; hi = lod == 0
    # than: cung, nham, hoi cong, thon dan len tren
    path = lambda t: np.c_[cfg['lean'][0] * t ** 1.6 + .025 * np.sin(t * 5 + cfg['seed']) * t, cfg['lean'][1] * t ** 1.6 + .02 * np.sin(t * 4) * t, .06 + t * (H - .06)]
    t = np.linspace(0, 1, 15 if hi else 5); rad = (.0215 - .009 * t) * cfg['thick'] * (1 + .10 * np.sin(t * 23 + cfg['seed']) * (1 if hi else 0)); rad[0] *= 1.25; sway = lambda t: .3 * t ** 1.5
    tube(m, path(t), rad, 7 if hi else 4, .03 + .95 * t, sway(t), 3, .07 if hi else 0)
    holdfast(m, .19, .15, 13 if hi else 5, cfg['seed'] + 1, .0135 if hi else .024, hi, 3, 4 if hi else 2)
    # phien la: N ngon, moi ngon mot duong tam; chung mep truoc cho tach
    N = cfg['n']; L0 = cfg['len']; F = np.array((math.cos(cfg['yaw']), math.sin(cfg['yaw']), 0)); Sd = np.array((-F[1], F[0], 0)); K = 80; top = path(np.array([1.]))[0]; q = (np.arange(N) + .5) / N * 2 - 1
    ln = L0 * (1 - .28 * q ** 2) * r.uniform(.88, 1.10, N); split = r.uniform(.20, .40, N + 1); wd = r.uniform(.80, 1.2, N) * cfg['w']; fine = np.linspace(0, 1, K + 1)
    C, SD, NR = [], [], []
    el = cfg['ell'] * r.uniform(.7, 1.2, N)
    for i in range(N):
        s = fine * ln[i]; free = ss(.25, .6, fine); th = q[i] * (cfg['fan'] * np.exp(-s / .13) + cfg['spread'] * (1 - np.exp(-s / .13))) + free * (r.uniform(-.35, .35) + .45 * np.sin(fine * r.uniform(4, 8) + r.uniform(0, 6)))
        ph = cfg['phi'] - (cfg['droop'] + .25 * q[i] ** 2 + free * r.uniform(-.22, .30)) * (1 - np.exp(-s / (cfg['ell'] + (el[i] - cfg['ell']) * ss(.1, .4, fine)))) + ss(.62, 1., fine) * r.choice((-.6, .3, .7, 1.4)) * r.uniform(.5, 1) + free * .22 * np.sin(fine * 15 + r.uniform(0, 6))
        d = (np.cos(ph) * np.cos(th))[:, None] * F + (np.cos(ph) * np.sin(th))[:, None] * Sd + np.sin(ph)[:, None] * np.array((0, 0, 1.)); side = -np.sin(th)[:, None] * F + np.cos(th)[:, None] * Sd; roll = free * (r.uniform(-.9, .9) * fine + r.uniform(-.8, .8) * ss(.5, 1, fine))
        nn = np.cross(d, side); side = side * np.cos(roll)[:, None] + nn * np.sin(roll)[:, None]; nn = np.cross(d, side); p = top + np.cumsum(d, 0) * ln[i] / K - d[0] * ln[i] / K
        p += nn * (.016 * np.sin(i * 2.1 + s * 9) * ss(0, .2, fine))[:, None]; C.append(p); SD.append(side); NR.append(nn)
    C, SD, NR = map(np.array, (C, SD, NR)); rows = np.linspace(0, 1, 14) ** .9 if hi else np.array((0, .17, .38, .6, .8, 1.)); cols = 4 if hi else 2; u = np.linspace(-1, 1, cols + 1); G, TT, AA = [], [], []; iv = np.clip((rows * K).round().astype(int), 0, K)
    def own(i, s):
        w = wd[i] * (1 - .45 * ss(.55, 1, fine)) * .5; e = (-.20 * wd[i] + .011 * np.sin(fine * ln[i] * TAU / .24 + s * 1.3 + i * 2)) * ss(.05, .3, fine); return C[i] + s * SD[i] * w[:, None] + NR[i] * e[:, None]
    def bound(k):
        if k == 0: return C[0] - (C[1] - C[0]) * .5
        return C[N - 1] + (C[N - 1] - C[N - 2]) * .5 if k == N else (C[k - 1] + C[k]) / 2
    for i in range(N):
        E = [bound(j) + (own(i, s) - bound(j)) * ss(split[j], split[j] + .16, fine)[:, None] if 0 < j < N else bound(j) + (own(i, s) - bound(j)) * ss(.1, .4, fine)[:, None] for j, s in ((i, -1), (i + 1, 1))]; l, rr, c = E[0][iv], E[1][iv], C[i][iv]
        P = c[:, None] + u[None, :, None] * ((rr - l) / 2)[:, None] + (u ** 2)[None, :, None] * ((l + rr) / 2 - c)[:, None]
        U = (i + cfg['off'] + (u + 1) / 2) % (2 * PALM_N); U = np.where(np.isclose(U, 0) & (u > 0), 2 * PALM_N, U); x = PALM_N - np.abs(U - PALM_N); T = np.dstack(np.broadcast_arrays(np.clip(x * PALM_W, 1, PALM_N * PALM_W - 1) / S, .998 - rows[:, None] * .996)); m.grid(P, T, np.tile((.3 + .7 * rows ** 1.1)[:, None], (1, cols + 1)))
    # rong do bam than: tung dam lech ben, cho tro cho ram, day dan len dinh, xep doc than nhu long chim
    n = (36 if N > 10 else 40) if hi else 9; cl = np.array(cfg['tufts']); wt = cl[:, 2] / cl[:, 2].sum()
    for i in range(n):
        k = int(np.searchsorted(np.cumsum(wt), (i + .5) / n)); t = float(np.clip(cl[k, 0] + r.normal() * cl[k, 1], .12, .97)); p = path(np.array([t]))[0]; a = k * 2.1 + r.normal() * 1.15; o = np.array((math.cos(a), math.sin(a), 0)); sz = r.uniform(.09, .18) * (1 if hi else 1.25) * (.7 + .5 * t); tw = r.uniform(-.6, .6)
        card(m, p + o * .010, o * r.uniform(.45, 1.) + (0, 0, r.choice((-.9, .7, 1.)) * r.uniform(.5, 1.)), np.array((-o[1], o[0], 0)) * math.cos(tw) + np.array((0, 0, 1)) * math.sin(tw), sz, sz * r.uniform(.6, .9), int(r.choice((2, 3))), 3 if hi else 1, 2, r.uniform(-.3, 1.), sway(t), sway(t) + .08, flip=i % 2 == 0)
    return m

# ---------- tao duong ----------
def sugar(lod):
    m = Mesh(); hi = lod == 0; holdfast(m, .085, .06, 9 if hi else 4, 5, .007 if hi else .011, False, 3, 3 if hi else 1); r = np.random.default_rng(8); K = 160
    B = [dict(yaw=.10, ln=1.50, w=.185, phi=1.25, drop=1.62, ell=.17, nw=11, rows=44, cols=6), dict(yaw=.95, ln=1.12, w=.15, phi=1.35, drop=1.75, ell=.15, nw=9, rows=32, cols=6), dict(yaw=-1.25, ln=.62, w=.10, phi=1.2, drop=1.75, ell=.12, nw=6, rows=16, cols=4)]
    for b, g in enumerate(B):
        a = b * 2.1; st = .17 - .03 * b; tt = np.linspace(0, 1, 5 if hi else 2); e = np.array((math.cos(g['yaw']), math.sin(g['yaw']), 0)); sp = np.c_[np.outer(tt ** 2, e[:2]) * .05 + np.outer(1 - tt, (math.cos(a), math.sin(a))) * .012, .035 + tt * st]
        tube(m, sp, .0062 - .002 * tt, 5 if hi else 3, .5 + .12 * tt, .22 * tt, b, .05 if hi else 0)
        f = np.linspace(0, 1, K + 1); s = f * g['ln']; yaw = g['yaw'] + .45 * np.sin(f * 4.2 + b) * f + .15 * np.sin(f * 9 + b); ph = g['phi'] - g['drop'] * (1 - np.exp(-(s / g['ell']) ** 1.5)) + .42 * np.sin(s * 9.5 + b * 1.7) * ss(.12, .35, f)
        d = np.c_[np.cos(ph) * np.cos(yaw), np.cos(ph) * np.sin(yaw), np.sin(ph)]; side = np.c_[-np.sin(yaw), np.cos(yaw), yaw * 0]; roll = (.65 * np.sin(s * 4.1 + b * 2) + .2) * ss(.1, .4, f); nn = np.cross(d, side); side = side * np.cos(roll)[:, None] + nn * np.sin(roll)[:, None]; nn = np.cross(d, side); p = sp[-1] + np.cumsum(d, 0) * g['ln'] / K
        low = .055 + .03 * np.sin(s * 6 + b); p[:, 2] = np.where(p[:, 2] < low + .15, low + .15 * np.exp(np.clip((p[:, 2] - low - .15) / .15, -9, 0)), p[:, 2])     # nam xap tren day, khong xuyen xuong
        R = g['rows'] if hi else (16, 11, 6)[b]; cc = g['cols'] if hi else 4 if b == 0 else 2; u = np.array((-1, -.66, -.3, 0, .3, .66, 1.)) if cc == 6 else np.linspace(-1, 1, cc + 1); iv = np.linspace(0, K, R + 1).round().astype(int); fr = f[iv]; W = g['w'] / 2 * np.sqrt(ss(-.02, .18, fr)) * (1 - .12 * ss(.7, 1, fr)); au = np.abs(u); am = (1. if hi else .5) * ss(.03, .2, fr) * (1 - .65 * ss(.6, 1, fr))
        pa = fr[:, None] * g['nw'] * TAU + np.where(u > 0, 1.9, 0) + 1.1 * np.sin(fr * 17 + b)[:, None]; wav = np.sin(pa) * au ** 1.8 * .030 * am[:, None] + .010 * np.sin(pa * .5 + 1) * (1 - au) * am[:, None] - .012 * (au ** 2); lat = np.cos(pa) * np.sign(u) * au ** 2 * .010 * am[:, None]
        P = p[iv][:, None] + side[iv][:, None] * (W[:, None] * u + lat)[..., None] + nn[iv][:, None] * wav[..., None]; P[..., 2] = np.maximum(P[..., 2], .012 + .012 * au)
        T = np.dstack(np.broadcast_arrays((SUG[0] + 1 + (u * (1 if b != 1 else -1) * .5 + .5) * (SUG[1] - 2)) / S, .998 - fr[:, None] * .996)); m.grid(P, T, np.tile((.22 + .78 * fr)[:, None], (1, len(u))))
    if hi:
        for i in range(5): a = i * 1.25 + .4; o = np.array((math.cos(a), math.sin(a), 0)); card(m, o * .03 + (0, 0, .02), o * .6 + (0, 0, 1), (-o[1], o[0], 0), .09, .08, 2 + i % 2, 2, 2, .7, 0, .25)
    return m

# ---------- rong do ----------
def redweed(lod):
    m = Mesh(); r = np.random.default_rng(12); hi = lod == 0; n = 16 if hi else 10
    for i in range(n):
        a = i * 2.4 + r.uniform(-.3, .3); k = (i + .5) / n; o = np.array((math.cos(a), math.sin(a), 0)); tl = .12 + .95 * k; tw = r.uniform(-.75, .75); ln = r.uniform(.175, .225) * (1 - .12 * k)
        card(m, o * .035 * k - (0, 0, .008), o * math.sin(tl) + np.array((0, 0, math.cos(tl))), np.array((-o[1], o[0], 0)) * math.cos(tw) + o * math.sin(tw), ln, ln * r.uniform(.78, .98), i % 2 if i % 5 else 2, 4 if hi else 2, 3 if hi else 2, r.uniform(-.2, 1.1), 0, 1, cup=r.uniform(-.25, .35), flip=i % 3 == 0)
    return m

A_ = dict(seed=3, stipe=1.62, lean=(.06, .03), thick=1.0, n=10, len=1.02, yaw=.3, fan=2.5, spread=2.15, phi=1.54, droop=2.95, ell=.29, w=.088, off=0, tufts=((.93, .05, 5), (.74, .05, 4), (.55, .03, 1.6), (.33, .04, 1)))      # dung thang, tan xoa deu quanh than
B_ = dict(seed=9, stipe=1.36, lean=(-.36, .16), thick=1.15, n=11, len=1.18, yaw=2.6, fan=1.7, spread=.95, phi=1.25, droop=2.65, ell=.34, w=.080, off=3, tufts=((.90, .07, 6), (.62, .03, 1.5), (.44, .05, 2.5)))     # than nghieng, la do ve mot ben nhu toc uot

# ---------- ghi GLB ----------
MATS = ['tangle', 'sugar', 'redweed']     # chung atlas; tach vat lieu de game dat do lac rieng tung loai
def write_glb(nodes, tex):
    blob = bytearray(); views, acc, meshes, nd = [], [], [], []
    def view(b, target=None):
        while len(blob) % 4: blob.append(0)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(b), **({'target': target} if target else {})}); blob.extend(b); return len(views) - 1
    def ac(a, ct, ty, tg=34962, **k): acc.append({'bufferView': view(a.tobytes(), tg), 'componentType': ct, 'count': len(a), 'type': ty, **k}); return len(acc) - 1
    for name, m in nodes:
        P, N, T, A, F = m.data(); P = P.astype('<f4'); c = np.full((len(P), 4), 255, 'u1'); c[:, 3] = np.clip(A * 255 + .5, 0, 255)
        at = {'POSITION': ac(P, 5126, 'VEC3', min=P.min(0).tolist(), max=P.max(0).tolist()), 'NORMAL': ac(N.astype('<f4'), 5126, 'VEC3'), 'TEXCOORD_0': ac(T.astype('<f4'), 5126, 'VEC2'), 'COLOR_0': ac(c, 5121, 'VEC4', normalized=True)}
        meshes.append({'name': name, 'primitives': [{'attributes': at, 'indices': ac(F.astype('<u2').ravel(), 5123, 'SCALAR', 34963), 'material': MATS.index(name.split('_')[0])}]}); nd.append({'name': name, 'mesh': len(meshes) - 1})
    im = [{'name': 'weed_' + k, 'mimeType': 'image/webp', 'bufferView': view(tex[k])} for k in ('color', 'normal', 'orm')]; tx = lambda i: {'index': i}
    J = {'asset': {'version': '2.0', 'generator': 'tho-lan weed.py'}, 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nd)))}], 'nodes': nd, 'meshes': meshes,
         'materials': [{'name': 'weed_' + mt, 'doubleSided': True, 'alphaMode': 'MASK', 'alphaCutoff': .5, 'pbrMetallicRoughness': {'baseColorTexture': tx(0), 'metallicRoughnessTexture': tx(2), 'metallicFactor': 0., 'roughnessFactor': 1.}, 'normalTexture': tx(1), 'occlusionTexture': tx(2)} for mt in MATS],
         'textures': [{'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': i}}} for i in range(3)], 'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}], 'images': im, 'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': 0}]}
    while len(blob) % 4: blob.append(0)
    J['buffers'][0]['byteLength'] = len(blob); j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); tmp = OUT + '.tmp'
    with open(tmp, 'wb') as f: f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(blob)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(blob), 0x004E4942) + blob)
    os.replace(tmp, OUT)
def build():
    os.makedirs(TMP, exist_ok=True); os.makedirs(os.path.dirname(OUT), exist_ok=True); nodes = []
    for name, f in (('tangle', lambda l: tangle(A_, l)), ('tangle_b', lambda l: tangle(B_, l)), ('sugar', sugar), ('redweed', redweed)): nodes += [(name, f(0)), (name + '_lod1', f(1))]
    write_glb(nodes, save_atlas())
def check():
    b = open(OUT, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); B = b[28 + n:]; assert struct.unpack('<I', b[8:12])[0] == len(b); print('file', round(len(b) / 1e6, 3), 'MB', [(x['name'], x['alphaMode'], x['doubleSided']) for x in j['materials']])
    def rd(i): a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t, w = {5126: ('<f4', 4), 5121: ('u1', 1), 5123: ('<u2', 2)}[a['componentType']]; k = {'VEC4': 4, 'VEC3': 3, 'VEC2': 2, 'SCALAR': 1}[a['type']]; return np.frombuffer(B, t, a['count'] * k, v['byteOffset']).reshape(-1, k)
    for q in j['nodes']:
        p = j['meshes'][q['mesh']]['primitives'][0]; P, N, T, C, I = [rd(p['attributes'][k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0', 'COLOR_0')] + [rd(p['indices'])]; a = C[:, 3] / 255; lo, hi = P.min(0), P.max(0)
        print(f"{q['name']:14s} tris {len(I) // 3:5d} verts {len(P):5d} min {lo.round(2)} max {hi.round(2)} rgb {C[:, :3].min()} a {a.min():.2f}-{a.max():.2f} a@day {a[P[:, 1] < .03].max():.2f} |N| {np.linalg.norm(N, axis=1).min():.3f} uv {T.min():.3f}-{T.max():.3f} nan {np.isnan(P).any() or np.isnan(N).any()}")
    for i in j['images']: v = j['bufferViews'][i['bufferView']]; im = Image.open(io.BytesIO(B[v['byteOffset']:v['byteOffset'] + v['byteLength']])); print(i['name'], im.format, im.mode, im.size, v['byteLength'] // 1024, 'KB')

# ---------- anh xem thu (doc lai chinh file GLB) ----------
def shots(which):
    import bpy; from mathutils import Vector
    bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene; D = bpy.data; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; Q = float(os.environ.get('Q', 1)); sc.cycles.samples = int(28 * Q); sc.cycles.use_denoising = True; sc.cycles.max_bounces = 3; sc.cycles.transparent_max_bounces = 24
    sc.render.threads_mode = 'FIXED'; sc.render.threads = 2; sc.view_settings.view_transform = 'AgX'; sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 88; FOG = (.0035, .018, .022)
    w = D.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (*FOG, 1)
    bpy.ops.import_scene.gltf(filepath=OUT); O = {o.name: o for o in D.objects if o.type == 'MESH'}
    def fog(mt, k=.20):
        t = mt.node_tree; out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL' and n.is_active_output); src = out.inputs[0].links[0].from_socket; N = t.nodes.new; cd, mu, ex, mx, em, lp, an = N('ShaderNodeCameraData'), N('ShaderNodeMath'), N('ShaderNodeMath'), N('ShaderNodeMixShader'), N('ShaderNodeEmission'), N('ShaderNodeLightPath'), N('ShaderNodeMath')
        mu.operation = 'MULTIPLY'; mu.inputs[1].default_value = -k; ex.operation = 'EXPONENT'; an.operation = 'SUBTRACT'; an.inputs[0].default_value = 1; em.inputs[0].default_value = (*FOG, 1); L = t.links.new; L(cd.outputs['View Distance'], mu.inputs[0]); L(mu.outputs[0], ex.inputs[0]); L(ex.outputs[0], an.inputs[1]); return t, src, out, an.outputs[0], em, mx, lp
    for mt in D.materials:
        if not mt.node_tree: continue
        t, src, out, f, em, mx, lp = fog(mt); bs = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); al = bs.inputs['Alpha']; L = t.links.new; cam = t.nodes.new('ShaderNodeMath'); cam.operation = 'MULTIPLY'; L(f, cam.inputs[0]); L(lp.outputs['Is Camera Ray'], cam.inputs[1]); L(cam.outputs[0], mx.inputs[0]); L(src, mx.inputs[1]); L(em.outputs[0], mx.inputs[2])
        if al.links:
            im = next(n for n in t.nodes if n.type == 'TEX_IMAGE' and n.image.size[0] == 1024 and n.image.colorspace_settings.name == 'sRGB'); gt = t.nodes.new('ShaderNodeMath'); gt.operation = 'GREATER_THAN'; gt.inputs[1].default_value = .5; L(im.outputs[1], gt.inputs[0]); a = gt.outputs[0]     # COLOR_0.a la do lac, khong phai do trong
            for l in list(al.links): t.links.remove(l)
            al.default_value = 1; tp, m2 = t.nodes.new('ShaderNodeBsdfTransparent'), t.nodes.new('ShaderNodeMixShader'); L(a, m2.inputs[0]); L(tp.outputs[0], m2.inputs[1]); L(mx.outputs[0], m2.inputs[2]); L(m2.outputs[0], out.inputs[0])
        else: L(mx.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=60); fl = bpy.context.object; fm = D.materials.new('floor'); fm.use_nodes = True; fl.data.materials.append(fm); t = fm.node_tree; bs = t.nodes['Principled BSDF']; tc, no, bp, rm = t.nodes.new('ShaderNodeTexCoord'), t.nodes.new('ShaderNodeTexNoise'), t.nodes.new('ShaderNodeBump'), t.nodes.new('ShaderNodeValToRGB')
    no.inputs['Scale'].default_value = 5; no.inputs['Detail'].default_value = 9; L = t.links.new; L(tc.outputs['Object'], no.inputs[0]); L(no.outputs[0], bp.inputs['Height']); bp.inputs['Distance'].default_value = .12; L(bp.outputs[0], bs.inputs['Normal']); L(no.outputs[0], rm.inputs[0]); rm.color_ramp.elements[0].color = (.03, .028, .024, 1); rm.color_ramp.elements[1].color = (.20, .18, .15, 1); L(rm.outputs[0], bs.inputs[0])
    _, src, out, f, em, mx, lp = fog(fm); L(f, mx.inputs[0]); L(src, mx.inputs[1]); L(em.outputs[0], mx.inputs[2]); L(mx.outputs[0], out.inputs[0])
    sun = D.objects.new('amb', D.lights.new('amb', 'SUN')); sun.data.energy = .035; sun.data.color = (.25, .8, .9); sun.data.angle = 1.; sc.collection.objects.link(sun)
    sp = D.objects.new('torch', D.lights.new('torch', 'SPOT')); sp.data.color = (1, .95, .86); sp.data.shadow_soft_size = .025; sp.data.spot_blend = .7; sc.collection.objects.link(sp); cam = D.objects.new('cam', D.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.clip_start = .01
    for o in O.values(): o.hide_render = True
    made = []
    def put(name, x, y, a=0., s=1.):
        o = O[name].copy(); o.rotation_mode = 'XYZ'; base = O[name].matrix_world.copy(); sc.collection.objects.link(o); o.hide_render = False; o.location = (x, y, 0); o.rotation_euler = (base.to_euler()[0], 0, a); o.scale = (s,) * 3; made.append(o)
    def shot(name, loc, tgt, lens, power, res=(900, 900), cone=62, off=(.35, 0, .25)):
        aim = lambda o, a: setattr(o, 'rotation_euler', (Vector(tgt) - Vector(a)).to_track_quat('-Z', 'Y').to_euler())
        cam.location = loc; aim(cam, loc); cam.data.lens = lens; q = tuple(np.add(loc, off)); sp.location = q; aim(sp, q); sp.data.energy = power; sp.data.spot_size = math.radians(cone); sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100 if Q >= 1 else 62; sc.render.filepath = PRE + f'weed_{name}.jpg'; bpy.ops.render.render(write_still=True)
        for o in made: D.objects.remove(o)
        made.clear()
    for k in which:
        if k == 'single': put('tangle', 0, 0); shot(k, (.35, -2.7, 1.25), (0, 0, .93), 33, 900, (760, 960))
        if k == 'single_b': put('tangle_b', 0, 0); shot(k, (.3, -2.7, 1.25), (-.45, 0, .85), 33, 900, (760, 960))
        if k == 'blade': put('tangle', 0, 0); shot(k, (.75, -.95, 1.62), (.25, 0, 1.55), 30, 130)
        if k == 'stipe': put('tangle', 0, 0); shot(k, (.35, -.95, 1.35), (.02, 0, 1.4), 34, 110)
        if k == 'base': put('tangle', 0, 0); shot(k, (.3, -.85, .5), (0, 0, .28), 30, 90)
        if k == 'sugar': put('sugar', 0, 0); shot(k, (.5, -1.5, .95), (.5, .15, .12), 32, 300, (1000, 700))
        if k == 'red': put('redweed', 0, 0); shot(k, (.12, -.42, .28), (0, 0, .09), 35, 22, (800, 700))
        if k == 'lod': [put(n, x, 0) for n, x in (('tangle', -2.2), ('tangle_lod1', -.7), ('tangle_b', .9), ('tangle_b_lod1', 2.3))]; put('sugar', -1.9, -1.6); put('sugar_lod1', .4, -1.6); put('redweed', -.5, -1.8); put('redweed_lod1', -.1, -1.8); shot(k, (0, -6.2, 1.5), (0, 0, .9), 38, 5000, (1200, 760), 75)
        if k == 'grove':
            r = np.random.default_rng(4); P = []
            while len(P) < 12:
                p = np.array((r.uniform(-2.6, 2.6), r.uniform(-.6, 5.5)))
                if all(np.hypot(*(p - q)) > .8 for q in P) and abs(p[0]) > .25 - .0 * p[1]: P.append(p)
            for i, p in enumerate(P): put(('tangle', 'tangle_b')[i % 2], *p, r.uniform(0, 6.28), r.uniform(.78, 1.12))
            for i in range(3): put('sugar', r.uniform(-1.8, 1.), r.uniform(-1, 1.5), r.uniform(0, 6), r.uniform(.7, 1))
            for i in range(16): put('redweed', r.uniform(-2, 2), r.uniform(-1.6, 2), r.uniform(0, 6), r.uniform(.7, 1.2))
            shot(k, (0, -3.1, 1.45), (.1, 1.5, 1.15), 26, 1600, (1200, 760), 70)

if __name__ == '__main__':
    a = sys.argv[1:] or ['build', 'check', 'shot']
    if 'build' in a: build()
    if 'check' in a: check()
    if 'shot' in a: shots(a[a.index('shot') + 1:] or ['single', 'single_b', 'blade', 'stipe', 'base', 'sugar', 'red', 'lod', 'grove'])
