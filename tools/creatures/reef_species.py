"""Số liệu và màu từng loài cá rạn cho reef_fish.py. Tọa độ: z dọc thân (mũi .5, đuôi -.5), y lên trên.

Màu viết bằng node của Blender: k.z, k.rel (bụng -1, lưng 1), k.head... là thuộc tính đỉnh; sm, bell, mix thêm node.
Nước hút đỏ cam nên màu ấm cố ý rực hơn ngoài không khí.
"""
import sys
import numpy as np
from scipy.interpolate import splev, splprep
sys.modules.setdefault('reef_fish', sys.modules['__main__'])  # chạy reef_fish.py trực tiếp thì dùng chính nó
from reef_fish import bell, clamp, curve, gain, hi, inside, lo, mag, mix, ramp, sm, sstep

SMALL = dict(grid=(12, 7), eyegrid=(2, 8), pectgrid=(2, 3))  # cá đàn: dưới 600 tam giác
BIG = dict(grid=(22, 10), eyegrid=(4, 12), pectgrid=(3, 5))  # cá lẻ: khoảng 1.500
DEFAULT = dict(film='d8f0ec', power=1.9, belt=.5, lodgrid=(10, 6), scale=.006, relief=1., rough=.46, lip=.010, gilltall=.8, pelvicdrop=-.55, lateral=lambda z: .55 - .35 * sstep(.15, -.2, z), quality=(92, 90, 86), lodquality=(84, 84, 62))
flat = lambda value: (lambda z: 0 * z + value)
tint = lambda a, b: (lambda k: mix(a, b, k.u))
side = lambda k: lo(k.v, 1. - k.v)  # 0 ở hai mép trước sau của vây


# ---------- Cá mú cờ cam hồng (Pseudanthias squamipinnis) ----------
def anthias_color(k):
    rel, z, y = k.rel, k.z, k.y; c = ramp(rel + .6 * (k.n - .5), (-1, 'ffd0c0'), (-.55, 'ff9a80'), (-.05, 'ff6e34'), (.45, 'ff6408'), (1, 'e04400'))
    c = mix(c, 'ff3f66', bell(rel + .25, .35) * sm(-.25, .15, z) * .40); c = mix(c, 'ffae1e', k.scaly * sm(.35, .8, k.lap) * (1. - k.seam) * sm(-.7, 0., rel) * .35)
    # vệt tím viền cam chạy từ mắt tới gốc vây ngực
    d = y - .020 + (.43 - z) * .42; on = sm(.235, .26, z) * sm(.425, .405, z); c = mix(c, 'ffb050', bell(mag(d) - .0105, .0035) * on * .75); c = mix(c, 'a038d8', bell(d, .0066) * on * .9)
    c = mix(c, 'ffc890', sm(0., -.6, rel) * k.head * .35); c = mix(c, 'ff7a10', sm(-.17, -.235, z) * .9); return mix(c, 'ff8408', sm(.455, .49, z) * .5), .18 * sm(.5, -.4, rel)
def anthias_fins(f):
    tail = lambda k: mix(mix('ff6208', 'ffa51c', sm(.1, .6, k.u)), 'c440e0', clamp(sm(.09, .02, side(k)) * .8 + sm(.72, 1., k.u) * sm(.25, .1, side(k)) * .6))
    f.fin('caud', curve((0, .038, -.195), (0, .016, -.215), (0, 0, -.218), (0, -.016, -.215), (0, -.036, -.195)), curve((0, .178, -.5), (0, .104, -.400), (0, .052, -.338), (0, .02, -.318), (0, 0, -.314), (0, -.02, -.318), (0, -.050, -.338), (0, -.100, -.395), (0, -.165, -.488)), (3, 12), tail, 17, film='ffd890', notch=.03, foot=.9, lod=(2, 8), res=.9)
    dors = lambda k: mix(mix('ff5408', 'ff9628', k.u), 'b846e6', sm(.80, .92, k.u) * .85)
    f.fin('dors', f.along(f.top, .245, -.165, -.010), curve((0, .175, .235), (0, .262, .165), (0, .205, .12), (0, .196, .04), (0, .190, -.04), (0, .186, -.12), (0, .150, -.215), (0, .075, -.225)), (2, 14), dors, 25, film='ffb060', spines=.48, notch=.055, lod=(1, 9))
    f.fin('anal', f.along(f.bottom, -.005, -.155, .010), curve((0, -.140, -.03), (0, -.205, -.095), (0, -.190, -.155), (0, -.125, -.215), (0, -.066, -.210)), (2, 6), dors, 11, film='ffb060', spines=.2, lod=(1, 5))

def spread(points, smooth=True):
    """Hàm khoảng cách có dấu (âm ở trong) tới một mảng màu khép kín trên mặt bên (z, y)"""
    a = np.array(points, float)
    if smooth: t, _ = splprep(np.vstack([a, a[:1]]).T, s=0, per=True); a = np.stack(splev(np.linspace(0, 1, 90, endpoint=False), t), -1)
    def f(z, y):
        d, odd = np.full(z.shape, 9.), np.zeros(z.shape, bool)
        for (ax, ay), (bx, by) in zip(a, np.roll(a, -1, 0)):
            ex, ey = bx - ax, by - ay; px, py = z - ax, y - ay; t = np.clip((px * ex + py * ey) / (ex * ex + ey * ey + 1e-12), 0, 1); d = np.minimum(d, np.hypot(px - t * ex, py - t * ey)); odd ^= ((ay > y) != (by > y)) & (px < ex * py / (ey if abs(ey) > 1e-9 else 1e-9))
        return np.where(odd, -d, d)
    return f


# ---------- Cá thia sọc (Abudefduf vaigiensis) ----------
def sergeant_masks(z, y):
    """Năm sọc đen, trên rộng dưới hẹp: (z ở lưng, z ở bụng, nửa bề rộng)"""
    t = np.clip((y + .20) / .42, 0, 1); bars = ((.232, .238, .027), (.118, .108, .029), (-.005, -.018, .028), (-.118, -.124, .023), (-.214, -.212, .017)); return dict(bar=np.min([np.abs(z - (b + (a - b) * t)) - w * (.50 + .55 * t) for a, b, w in bars], 0))
def sergeant_color(k):
    rel, z, y = k.rel, k.z, k.y; c = ramp(rel, (-1, 'ffffff'), (-.45, 'eaf8fc'), (.05, 'c4e6f4'), (.45, 'a8d4dc'), (1, 'a8b440')); black = inside(k.bar + .012 * (k.n - .5), .004) * sm(-.98, -.55, rel + .5 * (k.n - .5))
    c = mix(c, 'ffbe00', sm(.12, .60, rel + .5 * (k.n - .5)) * sm(-.25, -.12, z) * sm(.40, .24, z)); c = mix(c, '86b4c4', k.head * sm(-.2, .7, rel) * .6); c = mix(c, '3c5c68', sm(.35, 1., rel) * sm(.28, .36, z) * .75); c = mix(c, '78c4ea', k.scaly * sm(.55, .7, k.cell) * sm(.5, 0., mag(rel)) * .25)
    c = mix(c, 'a4c8d0', sm(-.245, -.30, z) * .9); return mix(c, '080a12', black * .97), .36 * sm(.45, -.1, rel) * (1. - black)
def sergeant_fins(f):
    f.fin('caud', curve((0, .056, -.262), (0, .02, -.280), (0, 0, -.283), (0, -.02, -.280), (0, -.054, -.262)), curve((0, .178, -.5), (0, .130, -.462), (0, .060, -.408), (0, 0, -.385), (0, -.058, -.408), (0, -.126, -.460), (0, -.170, -.496)), (3, 10), lambda k: mix(mix('8fb4bc', 'd8eef0', k.u), '1c2a34', sm(.20, .05, side(k)) * .85), 18, clear=.6, lod=(1, 6), foot=.9, res=.9)
    dors = lambda k: mix(mix('f4b808', 'a8b890', sm(.3, .9, k.u) * .7 + .3 * k.v), '080a12', clamp(inside(k.bar, .004) * sm(1., .6, k.u) + sm(.86, .97, k.u) * .5) * .95)
    f.fin('dors', f.along(f.top, .230, -.215, -.012), curve((0, .262, .215), (0, .292, .13), (0, .302, .03), (0, .290, -.06), (0, .310, -.15), (0, .285, -.255), (0, .110, -.268)), (2, 12), dors, 26, spines=.60, notch=.035, lod=(1, 8), extra=sergeant_masks)
    f.fin('anal', f.along(f.bottom, -.035, -.215, .012), curve((0, -.255, -.06), (0, -.300, -.14), (0, -.272, -.245), (0, -.105, -.268)), (2, 6), lambda k: mix(mix('90aab0', '40545e', k.u), '080a12', inside(k.bar, .005) * sm(.9, .4, k.u) * .85), 14, spines=.14, lod=(1, 5), extra=lambda z, y: sergeant_masks(z, 0 * y - .1))


# ---------- Cá nàng đào (Zanclus cornutus) ----------
IDOL_FRONT = spread([(.318, .36), (.305, .20), (.350, .10), (.350, .02), (.305, -.06), (.235, -.17), (.20, -.36), (.045, -.36), (.075, -.22), (.120, -.10), (.150, .02), (.165, .14), (.185, .24), (.235, .38)])
IDOL_BACK = spread([(-.055, .62), (-.085, .30), (-.120, .12), (-.128, 0), (-.118, -.12), (-.080, -.30), (-.06, -.62), (-.30, -.62), (-.245, -.20), (-.235, 0), (-.245, .20), (-.32, .62)])
IDOL_SADDLE = spread([(.452, .050), (.420, .060), (.385, .075), (.362, .070), (.372, .038), (.405, .024), (.438, .018)])
def idol_masks(z, y): return dict(front=IDOL_FRONT(z, y), back=IDOL_BACK(z, y), saddle=IDOL_SADDLE(z, y))
def idol_bands(k, base, z): c = mix(base, 'ffbc00', sm(.07, -.09, z)); c = mix(c, '06070c', clamp(inside(k.front, .003) + inside(k.back, .003))); return mix(c, 'f6faf6', bell(k.z + .232, .0042) * .95)
def idol_color(k):
    z, y, rel = k.z, k.y, k.rel; c = idol_bands(k, mix('fffff8', 'fff0a0', sm(.20, .02, z + .10 * (k.n - .5))), z); c = mix(c, 'ffb800', sm(-.240, -.250, z)); c = mix(c, '06070c', sm(-.283, -.290, z))
    c = mix(c, '06070c', inside(k.saddle - .007, .002)); c = mix(c, 'ff8800', inside(k.saddle, .002)); c = mix(c, '06070c', sm(-.25, -.6, rel) * sm(.30, .34, z) * sm(.47, .44, z) * .95); c = mix(c, '1c1612', sm(.476, .488, z) * .9)
    return mix(c, '9fd4ee', bell(y - .135 + (z - .25) * .5, .003) * sm(.20, .22, z) * sm(.325, .30, z) * .7), 0.
def idol_fins(f):
    lean = lambda z, y: z + np.maximum(y - .25, 0) * .55
    dors = lambda k: mix(idol_bands(k, mix('fffff8', 'fff2b0', sm(.20, .05, k.lean)), k.lean), 'fcfcf8', sm(.45, .56, k.y) * sm(.52, .46, k.v))
    anal = lambda k: idol_bands(k, mix('fffff8', 'fff2b0', .5), k.z)
    f.fin('dors', f.along(f.top, .205, -.225, -.014), curve((0, .33, .190), (0, .47, .125), (0, .585, .035), (0, .520, -.045), (0, .405, -.110), (0, .315, -.165), (0, .245, -.215), (0, .17, -.262), (0, .085, -.262)), (4, 18), dors, 34, notch=.012, clear=.15, tone=.18, lod=(2, 8), res=.7, film='ffffff', thin=.6, extra=lambda z, y: dict(idol_masks(lean(z, y), np.minimum(y, .30)), lean=lean(z, y)))
    # sợi vây lưng: dải thon dần, cong về sau tới ngang đuôi
    t = np.linspace(0, 1, 40)[:, None]; A = np.array([0, .560, .045]) * (1 - t) ** 2 + 2 * np.array([0, .86, -.05]) * t * (1 - t) + np.array([0, .80, -.497]) * t * t; g = curve(*A); thick = lambda w: .026 * (1 - w) ** 1.1 + .0045
    rim = lambda q: (lambda w: g(w) - np.stack([0 * w, q * thick(w) * (1 - .55 * w), q * thick(w) * .6], -1)); f.fin('sợi', rim(-.15), rim(1.), (1, 14), lambda k: mix('fffffa', 'e8f2f4', k.v), 1, notch=0, clear=0, wave=.004, tone=0, lod=(1, 6), res=.8, thin=.5)
    f.fin('anal', f.along(f.bottom, .03, -.225, .014), curve((0, -.335, .02), (0, -.445, -.055), (0, -.505, -.155), (0, -.400, -.185), (0, -.275, -.215), (0, -.17, -.262), (0, -.082, -.262)), (4, 14), anal, 26, notch=.012, clear=.15, tone=.18, lod=(2, 6), res=.7, film='ffffff', thin=.6, extra=lambda z, y: idol_masks(z - np.maximum(-.25 - y, 0) * .1, np.maximum(y, -.30)))
    f.fin('caud', curve((0, .046, -.285), (0, 0, -.298), (0, -.044, -.285)), curve((0, .135, -.452), (0, .075, -.425), (0, 0, -.415), (0, -.072, -.425), (0, -.130, -.450)), (3, 8), lambda k: mix(mix('06070c', '8fc6dc', bell(k.u - .78, .035)), 'f8faf6', sm(.86, .90, k.u)), 16, notch=.02, clear=.05, foot=.9, lod=(1, 4), thin=.6)


# ---------- Cá đuôi gai xanh (Paracanthurus hepatus) ----------
TANG_MARK = spread([(.372, .070), (.330, .104), (.27, .150), (.16, .205), (.02, .222), (-.10, .190), (-.20, .120), (-.262, .060), (-.30, .046), (-.30, -.040), (-.262, -.050), (-.20, -.072), (-.12, -.060), (-.02, -.038), (.06, -.022), (.13, .010), (.185, .062), (.245, .068), (.310, .052), (.352, .050)])
TANG_HOLE = spread([(.150, .098), (.090, .128), (.00, .126), (-.075, .092), (-.105, .052), (-.070, .022), (.00, .016), (.080, .034), (.135, .062)])
TANG_TAIL = spread([(-.56, .100), (-.33, .034), (-.262, .012), (-.215, 0), (-.262, -.012), (-.33, -.034), (-.56, -.100)], smooth=False)
def tang_masks(z, y): return dict(mark=np.maximum(TANG_MARK(z, y), -TANG_HOLE(z, y)), wedge=TANG_TAIL(z, y))
def tang_color(k):
    rel = k.rel; c = ramp(rel + .5 * (k.n - .5), (-1, '4a9cff'), (-.5, '2478ff'), (.1, '0f54fa'), (.7, '083fe0'), (1, '052ca8')); c = mix(c, '48a4ff', bell(k.o - .01, .03) * .25); black = inside(k.mark + .006 * (k.n2 - .5), .003)
    c = mix(c, '04060e', black * .97); return mix(c, 'ffbe00', inside(k.wedge, .002)), .10 * (1. - black)
def tang_fins(f):
    f.fin('caud', curve((0, .050, -.285), (0, 0, -.305), (0, -.048, -.285)), curve((0, .168, -.5), (0, .100, -.482), (0, 0, -.462), (0, -.098, -.482), (0, -.162, -.5)), (3, 12), lambda k: mix('05060c', 'ffbe00', inside(k.wedge, .002)), 18, film='fff0a0', notch=.015, foot=.9, clear=.15, lod=(1, 6), res=.9, extra=lambda z, y: tang_masks(z, y * .92))
    edge = lambda k: mix(mix('0c42ec', '3088ff', k.u), '04060e', clamp(sm(.80, .88, k.u) + sm(.12, .02, k.u) * .7)); own = dict(film='60b0ff', notch=.02, clear=.2)
    f.fin('dors', f.along(f.top, .255, -.262, -.010), curve((0, .215, .235), (0, .283, .14), (0, .308, .02), (0, .290, -.10), (0, .226, -.21), (0, .145, -.300), (0, .060, -.290)), (2, 18), edge, 30, spines=.30, lod=(1, 8), **own)
    f.fin('anal', f.along(f.bottom, .03, -.262, .010), curve((0, -.265, .005), (0, -.290, -.07), (0, -.245, -.18), (0, -.150, -.295), (0, -.058, -.290)), (2, 12), edge, 24, spines=.12, lod=(1, 6), **own)

# ---------- Cá bướm vàng vằn xiên (Chaetodon auriga / vagabundus) ----------
def butterfly_masks(z, y):
    """Hai nhóm sọc mảnh vuông góc nhau, như dấu xương cá"""
    split = y - (.10 - z * .55); wave = lambda q, f: np.abs(np.mod(q * f, 1) - .5) / f
    return dict(stripe=np.where(split > 0, wave(z * .62 + y * .78, 19), wave(z * .62 - y * .78, 23)) - .0052, join=split, band=np.abs(z - .385 - .05 * np.clip(y - .03, -.1, .3) + .12 * np.clip(-.03 - y, 0, .2)) - .0235 + .02 * np.clip(-y, 0, .2))
def butterfly_color(k):
    z, y, rel = k.z, k.y, k.rel; c = mix('fffdf4', 'ffb400', sm(.06, -.20, z + .22 * y + .10 * (k.n - .5))); c = mix(c, 'f4f8fa', sm(.30, .36, z) * .6); c = mix(c, '57606a', inside(k.stripe, .0022) * sm(.004, .012, mag(k.join)) * sm(.31, .27, z) * sm(-.20, -.10, z) * sm(.97, .85, mag(rel)) * .8)
    c = mix(c, '0a0b10', inside(k.band, .003) * sm(1.05, .8, rel) * .97); c = mix(c, 'ffb820', sm(.45, .485, z) * .45); return mix(c, 'ffb400', sm(-.26, -.31, z)), .10 * sm(.1, .3, z)
def butterfly_fins(f):
    f.fin('caud', curve((0, .050, -.315), (0, 0, -.325), (0, -.046, -.315)), curve((0, .118, -.475), (0, .06, -.495), (0, 0, -.5), (0, -.055, -.495), (0, -.112, -.475)), (2, 10), lambda k: mix(mix('ffb400', '14151a', bell(k.u - .74, .035) * .9), 'f2f6f4', sm(.78, .84, k.u)), 16, film='ffe890', foot=.9, notch=.02, clear=.3, lod=(1, 5))
    yel = lambda k: mix(mix(mix('fff4d0', 'ffb400', sm(.15, .5, k.v)), 'ffc020', k.u), '121318', clamp(bell(k.u - .88, .035) * sm(.3, .5, k.v) + inside(k.spot, .004)) * .95)
    f.fin('dors', f.along(f.top, .20, -.29, -.01), curve((0, .315, .19), (0, .395, .08), (0, .410, -.06), (0, .405, -.20), (0, .300, -.345), (0, .120, -.335)), (3, 20), yel, 26, film='ffe890', spines=.5, notch=.03, lod=(1, 9), extra=lambda z, y: dict(spot=np.hypot(z + .25, (y - .265) * .8) - .032))
    f.fin('anal', f.along(f.bottom, .0, -.29, .01), curve((0, -.33, -.03), (0, -.385, -.15), (0, -.300, -.325), (0, -.110, -.335)), (3, 12), yel, 18, film='ffe890', spines=.15, notch=.02, lod=(1, 6), extra=lambda z, y: dict(spot=0 * z + 1))


# ---------- Cá thia xanh lục (Chromis viridis) ----------
def chromis_color(k):
    c = ramp(k.rel + .5 * (k.n - .5), (-1, 'e8fff4'), (-.5, 'a4f4e0'), (0, '4ce0cc'), (.5, '1cc0c4'), (1, '1496b4')); c = mix(c, '48b8ff', k.scaly * sm(.5, .75, k.cell) * .45); c = mix(c, '90ffd0', k.scaly * sm(.35, .1, k.cell) * .30); d = k.y - .030 - (k.z - .42) * .45
    return mix(mix(c, '2c8cf0', k.head * bell(d, .007) * sm(.42, .44, k.z) * .8), '78d8d0', sm(-.22, -.29, k.z) * .8), .30 * sm(.9, .0, mag(k.rel))
def chromis_fins(f):
    pale = lambda k: mix('58ccc4', 'b4f0e8', k.u); own = dict(film='d0fff4', clear=.7)
    f.fin('caud', curve((0, .052, -.265), (0, 0, -.28), (0, -.050, -.265)), curve((0, .175, -.5), (0, .120, -.455), (0, .055, -.400), (0, 0, -.375), (0, -.053, -.400), (0, -.116, -.455), (0, -.168, -.498)), (3, 10), pale, 17, foot=.9, lod=(1, 6), res=.9, **own)
    f.fin('dors', f.along(f.top, .17, -.23, -.008), curve((0, .205, .155), (0, .258, .06), (0, .252, -.05), (0, .252, -.15), (0, .195, -.25), (0, .085, -.265)), (2, 12), pale, 22, spines=.6, notch=.04, lod=(1, 8), **own)
    f.fin('anal', f.along(f.bottom, -.05, -.23, .008), curve((0, -.205, -.08), (0, -.245, -.15), (0, -.190, -.25), (0, -.085, -.265)), (2, 6), pale, 13, spines=.15, lod=(1, 5), **own)


# ---------- Cá mó (Scarus) ----------
def parrot_masks(z, y):
    """Các vạch hồng uốn quanh mắt và miệng"""
    w = .004 * np.sin(z * 75); a = [(.018 + .26 * (z - .42) + w, .0042, .33, .50), (.066 + .05 * (z - .42) + w, .0036, .33, .435), (-.030 - .30 * (z - .42) - w, .0046, .30, .485), (.040 - .35 * (z - .39), .0036, .28, .385)]; return dict(lines=np.min([np.maximum(np.abs(y - c) - h, np.maximum(l - z, z - r)) for c, h, l, r in a], 0))
def parrot_color(k):
    rel, z, y = k.rel, k.z, k.y; c = ramp(rel + .5 * (k.n - .5), (-1, '60f0d0'), (-.45, '30d4c4'), (.1, '18a8b8'), (.6, '1484b4'), (1, '145c94')); flank = sm(.95, .3, mag(rel)) * (1. - k.head); c = mix(c, 'ff7c9a', clamp(k.scaly * 1.4) * flank * sm(.15, .7, k.lap) * (1. - k.seam) * .80); c = mix(c, 'ffb04a', bell(rel + .35, .22) * sm(-.30, -.05, z) * flank * .55)
    c = mix(c, '14a4b0', k.head * .75); c = mix(c, 'ff6a78', inside(k.lines, .0022) * .92); c = mix(c, 'f2f4dc', sm(.468, .476, z) * sm(.020, .012, y) * .92); return mix(c, '20a8b8', sm(-.27, -.34, z) * .7), .14 * sm(.9, .3, mag(rel))
def parrot_fins(f):
    edge = lambda k: mix(mix('ff6a80', 'f05c88', k.u), '0898d0', clamp(sm(.84, .91, k.u) + sm(.18, .08, k.u))); own = dict(film='ffb0c0', clear=.35, notch=.015)
    f.fin('caud', curve((0, .066, -.325), (0, 0, -.34), (0, -.062, -.325)), curve((0, .150, -.5), (0, .100, -.475), (0, 0, -.455), (0, -.096, -.475), (0, -.145, -.498)), (3, 12), lambda k: mix(mix('28b0c0', 'ff6a80', sm(.15, .4, k.u)), '0898d0', clamp(sm(.82, .9, k.u) + sm(.10, .04, side(k)))), 15, foot=.9, lod=(1, 6), **own)
    f.fin('dors', f.along(f.top, .22, -.26, -.008), curve((0, .175, .20), (0, .205, .12), (0, .206, -.05), (0, .190, -.20), (0, .105, -.305)), (2, 18), edge, 22, lod=(1, 7), **own)
    f.fin('anal', f.along(f.bottom, -.04, -.26, .008), curve((0, -.170, -.06), (0, -.190, -.13), (0, -.170, -.22), (0, -.090, -.30)), (2, 10), edge, 12, lod=(1, 5), **own)


# ---------- Cá miền đuôi vàng (Caesio) ----------
def fusilier_masks(z, y): return dict(gold=.085 - y - .36 * (.02 - z))  # trên đường chéo từ vây lưng xuống cuống đuôi là vàng
def fusilier_color(k):
    rel, z = k.rel, k.z; c = ramp(rel + .25 * (k.n - .5), (-1, 'fff4f4'), (-.45, 'e4f4ff'), (.0, '8cd0fa'), (.45, '2c94e4'), (1, '1260b0')); c = mix(c, '28a8ff', k.scaly * sm(.55, .8, k.cell) * sm(-.3, .2, rel) * .4)
    c = mix(c, 'ffb800', sm(.012, -.012, k.gold + .012 * (k.n2 - .5)) * sm(.17, .09, z)); return mix(c, 'ffb800', sm(-.20, -.27, z)), .42 * sm(.55, -.1, rel)
def fusilier_fins(f):
    gold = lambda k: mix('ffb000', 'ffcc30', k.u)
    f.fin('caud', curve((0, .029, -.345), (0, 0, -.357), (0, -.027, -.345)), curve((0, .145, -.5), (0, .100, -.462), (0, .045, -.420), (0, 0, -.402), (0, -.043, -.420), (0, -.096, -.462), (0, -.140, -.498)), (3, 10), gold, 17, film='ffec90', foot=.95, lod=(1, 6), res=.95)
    f.fin('dors', f.along(f.top, .175, -.235, -.006), curve((0, .130, .15), (0, .158, .09), (0, .150, .0), (0, .124, -.12), (0, .088, -.215), (0, .058, -.275)), (2, 12), lambda k: mix(mix('58a8dc', 'a8d8f0', k.u), gold(k), sm(.12, .4, k.v)), 23, film='fff0b0', spines=.5, notch=.04, lod=(1, 7))
    f.fin('anal', f.along(f.bottom, -.055, -.245, .006), curve((0, -.115, -.075), (0, -.140, -.110), (0, -.102, -.185), (0, -.056, -.285)), (2, 6), lambda k: mix('f4e4e4', 'e8f4fc', k.u), 12, film='ffffff', clear=.6, lod=(1, 4))


SPECIES = dict(
    anthias=dict(SMALL,
        top=[(.5, .000), (.485, .024), (.455, .048), (.41, .075), (.34, .106), (.25, .128), (.15, .134), (.04, .121), (-.07, .092), (-.15, .062), (-.20, .047), (-.245, .045)],
        bottom=[(.5, .000), (.487, -.020), (.455, -.044), (.41, -.066), (.34, -.092), (.25, -.110), (.15, -.113), (.04, -.101), (-.07, -.077), (-.15, -.054), (-.20, -.044), (-.245, -.043)],
        wide=[(.5, .0), (.485, .019), (.45, .035), (.40, .049), (.32, .061), (.22, .065), (.12, .061), (.0, .047), (-.10, .030), (-.18, .016), (-.245, .009)],
        eye=(.412, .028, .0235), iris=('ff9a3c', '9a3ac0', 'ffd070'), gill=(.345, -.005, .095), mouth=(.445, -.004, .14), lip=.009, film='ffc078', lateral=lambda z: .62 - .5 * sstep(0, -.2, z), color=anthias_color, fins=anthias_fins,
        pectoral=(.238, -.030, .165, .036), pelvic=(.205, .165, .026), pectcolor=tint('ff8030', 'ffb868'), pelviccolor=tint('ff7420', 'd860d8')),
    sergeant_major=dict(SMALL,
        top=[(.5, -.006), (.485, .022), (.455, .058), (.41, .108), (.34, .170), (.25, .218), (.14, .238), (.03, .225), (-.08, .182), (-.17, .120), (-.225, .077), (-.27, .063), (-.31, .062)],
        bottom=[(.5, -.006), (.486, -.030), (.455, -.060), (.41, -.098), (.34, -.148), (.25, -.192), (.14, -.216), (.03, -.208), (-.08, -.168), (-.17, -.110), (-.225, -.073), (-.27, -.061), (-.31, -.060)],
        wide=[(.5, .0), (.485, .022), (.45, .042), (.40, .058), (.32, .072), (.22, .078), (.12, .074), (.0, .059), (-.10, .039), (-.19, .020), (-.26, .012), (-.31, .008)],
        eye=(.400, .038, .0265), iris=('efe8c0', '6c7c80', 'ffe9a0'), gill=(.325, -.005, .098), gilltall=.62, mouth=(.463, -.010, .10), lip=.011, scale=.0075, lateral=flat(.55), masks=sergeant_masks, color=sergeant_color, fins=sergeant_fins,
        pectoral=(.232, -.030, .175, .046), pelvic=(.195, .145, .024), pectcolor=tint('a8c0c4', 'e0eeee'), pelviccolor=tint('c9d8d8', '70868e')),
    moorish_idol=dict(BIG,
        top=[(.5, -.004), (.49, .010), (.465, .021), (.43, .038), (.39, .066), (.35, .112), (.30, .175), (.23, .232), (.13, .268), (.02, .262), (-.08, .220), (-.16, .152), (-.215, .090), (-.255, .060), (-.29, .051), (-.32, .050)],
        bottom=[(.5, -.004), (.49, -.014), (.465, -.022), (.43, -.034), (.39, -.056), (.35, -.096), (.30, -.150), (.23, -.204), (.13, -.246), (.02, -.248), (-.08, -.212), (-.16, -.146), (-.215, -.086), (-.255, -.058), (-.29, -.049), (-.32, -.048)],
        wide=[(.5, .0), (.49, .010), (.46, .016), (.42, .024), (.37, .038), (.30, .052), (.20, .061), (.08, .060), (-.04, .047), (-.14, .030), (-.22, .016), (-.28, .010), (-.32, .007)],
        eye=(.318, .066, .0190), iris=('5a3014', '140c08', 'b06a28'), gill=(.255, .0, .088), gilltall=.5, mouth=(.480, -.006, .05), lip=.007, scale=.0045, relief=.6, rough=.5, lateral=flat(.6), masks=idol_masks, color=idol_color, fins=idol_fins, power=1.8,
        pectoral=(.175, -.028, .120, .036), pelvic=(.17, .150, .018), pelvicdrop=-.9, pectcolor=tint('1c1c20', '8e9490'), pelviccolor=tint('06070c', '101116')),
    blue_tang=dict(BIG,
        top=[(.5, -.030), (.49, -.006), (.465, .022), (.425, .060), (.37, .112), (.29, .170), (.18, .218), (.06, .234), (-.06, .208), (-.16, .150), (-.23, .088), (-.275, .060), (-.31, .052), (-.335, .052)],
        bottom=[(.5, -.030), (.49, -.050), (.465, -.066), (.425, -.090), (.37, -.126), (.29, -.168), (.18, -.208), (.06, -.220), (-.06, -.194), (-.16, -.138), (-.23, -.082), (-.275, -.056), (-.31, -.050), (-.335, -.050)],
        wide=[(.5, .0), (.485, .018), (.45, .032), (.40, .046), (.32, .060), (.20, .070), (.08, .068), (-.04, .054), (-.14, .036), (-.22, .020), (-.28, .0125), (-.335, .008)],
        eye=(.382, .062, .0175), iris=('a0702c', '0a1c50', 'd8a040'), gill=(.290, -.005, .070), gilltall=.5, mouth=(.474, -.032, .10), lip=.009, scale=.0040, relief=.6, rough=.52, lateral=flat(.6), masks=tang_masks, color=tang_color, fins=tang_fins, film='c8e0ff',
        pectoral=(.215, -.020, .165, .046), pelvic=(.21, .125, .020), pectcolor=lambda k: mix('1a5cf0', 'ffbe00', sm(.40, .62, k.u)), pelviccolor=tint('1a5cf0', '0a1a50')),
    butterflyfish=dict(BIG,
        top=[(.5, -.050), (.49, -.038), (.465, -.022), (.43, .022), (.385, .100), (.33, .184), (.26, .252), (.17, .298), (.06, .318), (-.05, .305), (-.14, .258), (-.21, .185), (-.26, .110), (-.295, .066), (-.325, .056), (-.35, .054)],
        bottom=[(.5, -.050), (.49, -.061), (.465, -.071), (.43, -.080), (.385, -.108), (.33, -.160), (.26, -.226), (.17, -.276), (.06, -.300), (-.05, -.290), (-.14, -.248), (-.21, -.178), (-.26, -.107), (-.295, -.064), (-.325, -.054), (-.35, -.052)],
        wide=[(.5, .0), (.49, .009), (.46, .017), (.425, .026), (.385, .036), (.33, .047), (.26, .056), (.17, .061), (.06, .059), (-.05, .051), (-.14, .040), (-.21, .029), (-.26, .020), (-.30, .013), (-.35, .008)],
        eye=(.388, .030, .0235), iris=('3a2410', '140c08', 'c07830'), gill=(.300, -.01, .075), gilltall=.4, mouth=(.485, -.050, .04), lip=.007, scale=.0065, relief=.8, lateral=flat(.6), masks=butterfly_masks, color=butterfly_color, fins=butterfly_fins, film='fff4d0',
        pectoral=(.225, -.040, .150, .044), pelvic=(.19, .145, .022), pectcolor=tint('f0dca0', 'f8f4e0'), pelviccolor=tint('ffffff', 'f4e8c0')),
    chromis=dict(SMALL,
        top=[(.5, -.006), (.485, .020), (.455, .060), (.40, .112), (.33, .152), (.24, .182), (.14, .192), (.04, .180), (-.05, .150), (-.13, .110), (-.19, .078), (-.235, .060), (-.27, .055), (-.305, .053)],
        bottom=[(.5, -.006), (.485, -.028), (.455, -.054), (.40, -.096), (.33, -.134), (.24, -.166), (.14, -.180), (.04, -.172), (-.05, -.144), (-.13, -.106), (-.19, -.075), (-.235, -.057), (-.27, -.053), (-.305, -.051)],
        wide=[(.5, .0), (.485, .021), (.45, .040), (.40, .056), (.33, .068), (.24, .075), (.14, .075), (.04, .068), (-.05, .055), (-.13, .039), (-.19, .027), (-.24, .017), (-.305, .009)],
        eye=(.412, .028, .0300), iris=('d8f4d8', '48a0b0', 'f4ffe0'), gill=(.330, -.005, .088), gilltall=.7, mouth=(.468, -.006, .0), lip=.010, scale=.0080, lateral=flat(.55), color=chromis_color, fins=chromis_fins, rough=.40, film='e0fff8',
        pectoral=(.240, -.030, .160, .040), pelvic=(.19, .130, .022), pectcolor=tint('90dcd4', 'd8f8f0'), pelviccolor=tint('90e0d4', 'd0fff0')),
    parrotfish=dict(BIG,
        top=[(.5, -.006), (.485, .022), (.455, .058), (.40, .100), (.33, .130), (.24, .150), (.13, .158), (.02, .152), (-.08, .134), (-.17, .108), (-.24, .084), (-.29, .071), (-.33, .067), (-.365, .065)],
        bottom=[(.5, -.006), (.485, -.032), (.455, -.056), (.40, -.088), (.33, -.116), (.24, -.138), (.13, -.146), (.02, -.140), (-.08, -.124), (-.17, -.100), (-.24, -.078), (-.29, -.066), (-.33, -.063), (-.365, -.061)],
        wide=[(.5, .0), (.485, .026), (.45, .044), (.40, .061), (.33, .075), (.24, .083), (.13, .083), (.02, .076), (-.08, .063), (-.17, .047), (-.24, .033), (-.29, .023), (-.365, .011)],
        eye=(.398, .047, .0165), iris=('ffb040', 'c04838', 'ffd880'), gill=(.325, -.005, .090), gilltall=.8, mouth=(.470, -.008, .02), lip=.009, scale=.0110, relief=1.2, rough=.42, power=2.05, lateral=flat(.48), masks=parrot_masks, color=parrot_color, fins=parrot_fins, film='ffd0d8',
        pectoral=(.215, -.010, .170, .045), pelvic=(.19, .115, .020), pectcolor=tint('ff7888', '40c0d0'), pelviccolor=tint('ff7888', '20a8d8')),
    fish_a=dict(SMALL,
        top=[(.5, -.006), (.485, .012), (.45, .042), (.40, .068), (.34, .089), (.26, .106), (.16, .115), (.06, .114), (-.04, .104), (-.13, .085), (-.21, .061), (-.27, .041), (-.315, .031), (-.35, .030), (-.385, .029)],
        bottom=[(.5, -.006), (.485, -.018), (.45, -.036), (.40, -.060), (.34, -.081), (.26, -.099), (.16, -.110), (.06, -.110), (-.04, -.099), (-.13, -.080), (-.21, -.056), (-.27, -.037), (-.315, -.028), (-.35, -.028), (-.385, -.027)],
        wide=[(.5, .0), (.485, .014), (.45, .030), (.40, .045), (.34, .056), (.26, .065), (.16, .068), (.06, .066), (-.04, .058), (-.13, .046), (-.21, .032), (-.27, .0205), (-.32, .0145), (-.385, .008)],
        eye=(.425, .016, .0190), iris=('e8f0f0', '6890a8', 'fff0c0'), gill=(.385, -.005, .082), mouth=(.462, -.010, .06), lip=.007, scale=.0055, lateral=flat(.35), masks=fusilier_masks, color=fusilier_color, fins=fusilier_fins, rough=.38, film='ffffff',
        pectoral=(.275, -.020, .150, .024), pelvic=(.19, .100, .018), pectcolor=tint('f4dcd8', 'f0f8ff'), pelviccolor=tint('f8e8e8', 'ffffff')),
)
SPECIES = {k: dict(DEFAULT, **v) for k, v in SPECIES.items()}
