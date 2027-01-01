"""Số liệu và màu cá mú, cá mập, cá tuyết, cá saithe, fish_b cho big_fish.py. Tọa độ: z dọc thân (mũi .5, đuôi -.5), y lên trên.

Nước hút đỏ cam nên màu ấm rực hơn ngoài không khí; lưng sẫm, bụng sáng.
"""
import numpy as np
import reef_fish as rf
from reef_fish import V, bell, clamp, curve, dist, gain, gauss, hi, inside, lo, mag, mix, noise, ramp, sm, sstep
import reef_species as rs

tint, flat, side = rs.tint, rs.flat, rs.side
BASE = {**rs.DEFAULT, 'film': 'd8ccb0', 'squeeze': 2, 'ormsize': .5, 'pairednotch': .35}


def spots(freq, seed, size, jitter=.95, warp=.006):
    """Đốm tròn méo, to nhỏ không đều: 1 trong đốm. Trả về (đốm, quầng nhạt quanh đốm)"""
    T = rf.T; d, r = T.cells(float(freq), T.warp(warp, 55., seed), seed, jitter); rad = size * (.45 + .75 * r); return sm(.0016, -.0016, d - rad), bell(d - rad - .0035, .0035) * sm(.1, .25, r)


# ---------- Cá mú chấm cam (Epinephelus coioides) ----------
def grouper_form(x, y, z):
    jaw = np.exp(-((z - .445) / .055) ** 2 - ((y + .052) / .020) ** 2) * .0055  # hàm dưới dày
    cheek = np.exp(-((z - .335) / .050) ** 2 - ((y + .010) / .050) ** 2) * .0065  # cơ má
    brow = np.exp(-((z - .400) / .030) ** 2 - ((y - .068) / .012) ** 2) * .0035
    lid = sstep(.172, .200, z - .05 * np.abs(y)) * sstep(.30, .215, z) * sstep(.125, .07, np.abs(y)) * .0060  # nắp mang gồ rồi hụt xuống sau mép
    return jaw + cheek + brow + lid
def grouper_carve(x, y, z):
    line_y = -.016 - (.5 - z) * .36; plate = np.exp(-((z - .385) / .016) ** 2 - ((y - line_y - .012) / .010) ** 2) * .0045  # xương hàm trên loe ở góc miệng
    furrow = -np.exp(-((z - .366) / .0035) ** 2) * sstep(.030, .010, np.abs(y - line_y - .010)) * .0022
    return plate + furrow
def grouper_fields(x, y, z, f):
    return dict(skin=np.maximum(f['skin'], .60 * f['head'] * sstep(1.3, 1.8, f['re']) * sstep(.440, .405, z) * (1 - f['mouth']) * (1 - f['lips'])))  # cá mú có vảy cả trên má
def grouper_color(k):
    rel, z, y = k.rel, k.z, k.y; n = k.n; r = rel + .55 * (n - .5); big = noise(4.2, 4, 21); mid = noise(13, 4, 22)
    c = ramp(r, (-1, 'f6ead2'), (-.68, 'ecd0a4'), (-.32, 'c98a4c'), (.10, '9a5626'), (.50, '6a3617'), (1, '38190b'))
    c = mix(c, 'f0cfa0', sm(.54, .72, mid) * sm(.9, .1, rel) * .50)  # mảng nhạt loang
    q = z - y * .42 + .030 * (mid - .5); bars = bell(q - .135, .024) + bell(q - .035, .026) + bell(q + .065, .025) + bell(q + .155, .022) + bell(q + .235, .018)
    c = mix(c, '3a2014', clamp(bars * sm(.22, .52, big + .18 * rel) * sm(-.80, .0, rel)) * .88); saddle = bell(q - .125, .026) + bell(q + .030, .028) + bell(q + .215, .020)
    c = mix(c, '1e110c', clamp(saddle * sm(.45, .92, rel + .35 * (mid - .5))) * .75)
    a, ha = spots(42., 3, .0070); b, hb = spots(62., 8, .0036); fade = sm(-1.05, -.55, rel + .5 * (n - .5)); small = sm(.34, .40, z)
    c = mix(c, 'f2c184', (ha * (1. - small) + hb * .5) * fade * .13); c = mix(c, mix('b23a0e', '4a1405', sm(-.3, .5, rel)), clamp(a * (1. - small * .6) + b * (.55 + .45 * small)) * fade * .90)
    c = mix(c, 'c8763c', sm(.43, .49, z) * sm(.2, .9, rel) * .45); c = mix(c, 'd89a68', k.lips * sm(.1, -.3, rel) * .5); c = mix(c, '5a2a14', k.lips * sm(-.3, .1, rel) * .5); c = mix(c, 'e8c8a0', bell(k.re - 1.28, .10) * .14)
    return c, 0.
def grouper_finpaint(pale, dark):
    def f(k):
        a, _ = spots(40., 5, .0062); m = noise(16, 4, 31); c = mix(mix(pale, dark, sm(.35, .68, m + .25 * (k.u - .4))), dark, sm(.70, .95, k.u) * .75); c = mix(c, 'a83a12', a * sm(1., .75, k.u) * .88); c = mix(c, 'a06232', sm(.22, .0, k.u) * .75)
        return mix(c, 'f0e2c4', sm(.962, .985, k.u) * .55)
    return f
def grouper_fins(f):
    warm = grouper_finpaint('c98a50', '5c3018'); own = dict(film='e8c890', clear=.22, tone=.34)
    f.fin('caud', curve((0, .053, -.315), (0, .02, -.330), (0, 0, -.334), (0, -.02, -.330), (0, -.049, -.315)), curve((0, .112, -.428), (0, .088, -.472), (0, .046, -.494), (0, 0, -.5), (0, -.044, -.494), (0, -.084, -.472), (0, -.106, -.428)), (5, 18), warm, 17, notch=.012, lod=(2, 8), res=1., **own)
    # 11 gai cứng rồi tia mềm
    f.fin('dors', f.along(f.top, .190, -.045, -.012), curve((0, .172, .176), (0, .212, .140), (0, .222, .095), (0, .217, .045), (0, .206, 0), (0, .190, -.058)), (3, 33), warm, 11, spines=1.1, notch=.11, lod=(1, 11), res=1., **own)
    f.fin('dors2', f.along(f.top, -.035, -.262, -.010), curve((0, .188, -.050), (0, .208, -.105), (0, .212, -.170), (0, .196, -.232), (0, .146, -.288), (0, .078, -.290)), (4, 16), warm, 15, notch=.014, lod=(2, 7), res=1., **own)
    f.fin('anal', f.along(f.bottom, -.095, -.255, .010), curve((0, -.128, -.125), (0, -.172, -.160), (0, -.186, -.205), (0, -.170, -.255), (0, -.122, -.298), (0, -.072, -.285)), (4, 12), warm, 11, spines=.16, notch=.014, lod=(2, 6), res=1., **own)


# ---------- Cá mập rạn vây đen (Carcharhinus melanopterus) ----------
GILLS = (.318, .306, .294, .283, .273)
def shark_mid(z): return .003 + .010 * sstep(.2, -.2, z)
def shark_form(x, y, z):
    return .0030 * np.exp(-((z - .295) / .035) ** 2 - ((y + .002) / .035) ** 2) + .0028 * np.exp(-((z - .438) / .030) ** 2 - ((y - .026) / .010) ** 2)
def shark_mouth(x, y, z):
    """Miệng hình cung dưới bụng mõm: khoảng cách có dấu và mặt nạ"""
    front, K, half = .462, 27., .0435; d = (z - (front - K * x * x)) / np.sqrt(1 + (2 * K * x) ** 2); on = sstep(half, half - .006, x) * sstep(.004, -.006, y); return d, on
def shark_carve(x, y, z):
    d, on = shark_mouth(x, y, z); g = 0 * x
    for i, gz in enumerate(GILLS): at = z - gz - .006 * np.cos((y - .002) / .028) + .006; span = sstep(.036 - .002 * i, .024, np.abs(y + .002)); g = g - gauss(at, .0017) * span * .0042 + gauss(at - .0042, .0030) * span * .0016
    fold = gauss(np.hypot((z - .424) * .7, x - .0415), .0035) * (y < 0) * .0022; nostril = gauss(np.hypot((z - .472) * 1.6, (x - .0235) * .75), .0034) * (y < .004) * .0042
    return g - gauss(d, .0017) * on * .0060 + gauss(d - .0050, .0036) * on * .0016 + gauss(d + .0060, .0045) * on * .0022 - fold - nostril
def shark_fields(x, y, z, f):
    d, on = shark_mouth(x, y, z); g = 0 * x
    for i, gz in enumerate(GILLS): at = z - gz - .006 * np.cos((y - .002) / .028) + .006; g = np.maximum(g, gauss(at + .0006, .0017) * sstep(.036 - .002 * i, .024, np.abs(y + .002)))
    zero = 0 * x; nostril = gauss(np.hypot((z - .472) * 1.6, (x - .0235) * .75), .0034) * (y < .004)
    return dict(slit=g, maw=gauss(d, .0017) * on, jaw=sstep(.001, -.004, d) * on, nostril=nostril, gill=zero, gedge=zero, pre=zero, mouth=zero, lips=zero, nos=zero, o=zero - 1, head=zero, skin=zero, hgt=y - shark_mid(z), xx=x)
def shark_back(z, y, n, m):
    """1 ở lưng, 0 ở bụng; ranh giới lượn, có dải trắng chạy xiên lên sườn"""
    edge = .003 + .003 * sm(.28, .44, z) - .014 * sm(.455, .498, z) - .030 * sm(-.12, -.27, z) + .030 * (n - .5) + .010 * (m - .5); wedge = .046 * sm(-.085, -.010, z) * sm(.16, .0, z)
    return sm(-.009, .011, y - edge - wedge * .55), y - edge
def shark_skin(s, k):
    T = rf.T; z, y, x = k.z, k.hgt, k.xx; n, m, f, g = noise(5, 4, 1), noise(24, 4, 2), noise(110, 3, 3), noise(420, 2, 4); back, h = shark_back(z, y, n, m)
    c = mix(mix('96785a', '64503e', sm(.0, .026, h + .03 * (m - .5))), '30261f', sm(.022, .066, h + .035 * (n - .5))); belly = mix('fbf5e8', 'efdcc4', sm(.45, .75, m) * .6); c = mix(belly, c, back)
    c = gain(c, 1. + .34 * (m - .5) + .30 * (n - .5) + .26 * (f - .5) + .16 * (g - .5)); fleck = T.cells(70., T.warp(.01, 40., 6), 6, 1.)[0]; c = mix(c, '4a3326', sm(.0032, .0018, fleck) * sm(.50, .62, n) * back * .30)
    c = mix(c, 'd8b892', bell(k.hgt - .006 - .012 * sm(.3, -.3, z), .0008) * sm(.27, .22, z) * sm(.35, .6, T.math('FRACT', z / .009)) * .10)  # đường bên
    scar = bell(noise(26, 2, 44) - .5, .006) * sm(.58, .66, noise(4, 2, 45)); c = mix(c, 'e6d0b4', scar * back * .12)
    c = mix(c, '120c0b', k.slit * .92); c = mix(c, '3a1c18', k.maw * .96); c = mix(c, 'd8a898', bell(k.maw - .45, .22) * .35); c = mix(c, '1a1210', k.nostril * .9)
    c = gain(c, 1. - .45 * bell(k.re - 1.22, .16)); c = mix(c, rf.eye_paint(k, s.sp['iris']), sm(1.02, .98, k.re)); rough = .50 + .16 * (m - .5) + .12 * (g - .5) - .08 * (1. - back)
    return c, rough, 0., 1., .0004 * (f - .5) + .0006 * (g - .5) + .0005 * (m - .5) - .0005 * scar
def shark_fin(top, under, tip, band=0., tipwidth=.05):
    """tip(k): 1 ở chót đen. band: vệt nhạt ngay dưới chót đen"""
    def paint(k):
        n, m, f, g = noise(6, 4, 1), noise(26, 4, 2), noise(110, 3, 3), noise(420, 2, 4); ray = .5 + .5 * rf.T.math('SINE', k.v * 150. + 5. * m); w = tip(k) + .14 * (m - .5) + .16 * (n - .5); c = mix(under, top, k.top) if under else top(k) if callable(top) else mix(top, top, 0.)
        c = gain(c, 1. + .30 * (m - .5) + .26 * (f - .5) + .14 * (g - .5) + .10 * (ray - .5) * sm(.3, .8, k.u)); c = gain(c, 1. + .22 * sm(.15, 0., k.u)); c = mix(c, 'f2e2ca', band * sm(-.26, -.10, w) * sm(.10, .0, w)); c = mix(c, gain('0d0a0b', .8 + .6 * f), sm(-.03, .05, w))
        return c, .52 + .12 * (g - .5), 0., 1., .0007 * (f - .5) + .0008 * (g - .5) + .0009 * ray * sm(.25, .7, k.u)
    return paint
def shark_fins(f):
    brown = lambda k: mix(mix('80654c', '4c3c30', sm(-.02, .09, k.y)), '42342a', sm(.3, 1., k.v) * .5)
    # lưng thứ nhất: mép trước cong ngả sau, mép sau lõm, góc sau thõng
    f.foil('dors', curve((0, .060, .212), (0, .104, .168), (0, .146, .124), (0, .177, .082), (0, .190, .050)), curve((0, .060, .070), (0, .096, .070), (0, .136, .058), (0, .168, .045), (0, .189, .044)), (10, 8), shark_fin(brown, None, lambda k: (k.v - .60) * 1.1 + .05 * (k.u - .5), .9), .055, (5, 3), fillet=1.6)
    f.foil('dorsgoc', curve((0, .066, .100), (0, .071, .060), (0, .0735, .036)), curve((0, .055, .078), (0, .064, .050), (0, .0725, .034)), (3, 3), shark_fin(brown, None, lambda k: k.v * 0. - 1.), .10, None, fillet=.3, hi_grid=(30, 30), res=.8)
    f.foil('dors2', curve((0, .040, -.118), (0, .060, -.139), (0, .078, -.160), (0, .083, -.172)), curve((0, .040, -.176), (0, .056, -.179), (0, .072, -.179), (0, .082, -.177)), (5, 5), shark_fin(brown, None, lambda k: (k.v - .55) * 1.1, .3), .07, (3, 2), fillet=1.2, hi_grid=(50, 60))
    f.foil('anal', curve((0, -.018, -.120), (0, -.044, -.142), (0, -.066, -.166), (0, -.074, -.182)), curve((0, -.018, -.178), (0, -.040, -.180), (0, -.060, -.184), (0, -.073, -.186)), (5, 5), shark_fin('e2cdb0', None, lambda k: (k.v - .55) * 1.1), .07, (3, 2), fillet=1.2, hi_grid=(50, 60))
    # đuôi lệch: v từ chót thùy dưới lên chót thùy trên
    lead = curve((0, -.116, -.372), (0, -.078, -.330), (0, -.036, -.283), (0, -.010, -.254), (0, .018, -.246), (0, .040, -.262), (0, .074, -.302), (0, .112, -.352), (0, .150, -.405), (0, .186, -.462), (0, .207, -.497))
    trail = curve((0, -.117, -.376), (0, -.086, -.376), (0, -.046, -.364), (0, -.012, -.354), (0, .012, -.358), (0, .036, -.370), (0, .064, -.396), (0, .098, -.434), (0, .132, -.472), (0, .158, -.473), (0, .206, -.5))
    f.foil('caud', lead, trail, (26, 7), shark_fin(lambda k: mix(mix('e8d8c0', '6e5644', sm(-.060, -.005, k.y)), '3e322a', sm(.02, .12, k.y)), None, lambda k: hi(hi((k.u - .80) * 1.2 + .05 * sm(.05, .2, k.y), (.20 - k.v) * 1.3), (k.v - .90) * 1.6)), .085, (13, 3), fillet=0., hi_grid=(160, 90), res=.95)
    down = V(.80, -.44, -.42); down = down / np.linalg.norm(down); root = V(.034, -.030, .262)
    f.foil('pect', curve(root, root + down * .060 + V(0, 0, .008), root + down * .122 + V(0, .001, .002), root + down * .176 + V(0, .003, -.018), root + down * .206 + V(0, .005, -.044)),
           curve(root + V(0, 0, -.080), root + down * .040 + V(0, 0, -.064), root + down * .092 + V(0, .001, -.056), root + down * .150 + V(0, .003, -.053), root + down * .204 + V(0, .005, -.049)), (11, 14), shark_fin('504036', 'f4e6d0', lambda k: (k.v - .78) * 1.2 + .09 * (k.u - .5)), .055, (5, 8), paired=True, normal=(.44, .88, .05), fillet=1.0)
    d2 = V(.62, -.66, -.44); d2 = d2 / np.linalg.norm(d2); r2 = V(.018, -.034, .018)
    f.foil('pelv', curve(r2, r2 + d2 * .030 + V(0, 0, -.004), r2 + d2 * .054 + V(0, 0, -.022), r2 + d2 * .062 + V(0, 0, -.036)), curve(r2 + V(0, 0, -.060), r2 + d2 * .022 + V(0, 0, -.058), r2 + d2 * .046 + V(0, 0, -.048), r2 + d2 * .061 + V(0, 0, -.038)), (5, 8), shark_fin('604c3e', 'f4e6d0', lambda k: (k.v - .74) * 1.0), .07, (3, 4), paired=True, normal=(.66, .72, .05), fillet=.8, hi_grid=(50, 80))


# ---------- Họ cá tuyết ----------
def cod_form(x, y, z):
    return np.exp(-((z - .345) / .05) ** 2 - ((y + .004) / .045) ** 2) * .0045 + sstep(.205, .235, z) * sstep(.33, .245, z) * sstep(.095, .05, np.abs(y)) * .0045
def cod_line(k): return bell(k.y - (.040 + .040 * sm(-.02, .17, k.z) * 1. - .030 * sm(-.08, -.30, k.z)), .0027) * sm(.255, .235, k.z) * sm(-.385, -.35, k.z)
def cod_color(k):
    rel, z = k.rel, k.z; m = noise(12, 4, 22); r = rel + .50 * (k.n - .5); c = ramp(r, (-1, 'fffaf0'), (-.56, 'f2e2c2'), (-.20, 'd0a868'), (.25, '8c6430'), (.62, '58401e'), (1, '2e2112'))
    c = mix(c, 'efd498', sm(.50, .64, m) * sm(-.6, .0, rel) * .62); a, ha = spots(46., 3, .0068, warp=.010); b, hb = spots(78., 9, .0036, warp=.006); up = sm(-.55, -.05, r)
    c = mix(c, '4e2c12', clamp(a * .9 + b * .85) * up * .88); c = mix(c, '3a2814', sm(.60, .72, noise(6, 4, 27)) * sm(-.1, .5, rel) * .5); c = mix(c, 'a87c48', sm(.45, .49, z) * sm(.1, .8, rel) * .7); return mix(c, 'f6e6c0', cod_line(k) * (.62 + .5 * (k.n2 - .5))), 0.
def cod_fins(f):
    def warm(k): a, _ = spots(50., 5, .006, warp=.01); m = noise(18, 4, 31); return mix(mix('b08c50', '5e4420', sm(.35, .7, m + .2 * k.u)), '3c2812', a * .6)
    def pale(k): return mix(warm(k), 'e6d4ac', sm(.5, .0, k.u) * .6)
    own = dict(film='e8dcb0', clear=.30, tone=.34, notch=.018)
    f.fin('caud', curve((0, .034, -.392), (0, 0, -.404), (0, -.032, -.392)), curve((0, .100, -.488), (0, .052, -.494), (0, 0, -.492), (0, -.050, -.494), (0, -.096, -.486)), (2, 8), warm, 20, lod=(1, 6), **own)
    f.fin('dors', f.along(f.top, .168, .062, -.010), curve((0, .168, .148), (0, .206, .110), (0, .178, .060), (0, .120, .030), (0, .100, .040)), (2, 7), warm, 13, lod=(1, 5), **own)
    f.fin('dors2', f.along(f.top, .040, -.125, -.010), curve((0, .138, .030), (0, .186, -.020), (0, .158, -.075), (0, .116, -.130), (0, .080, -.142)), (2, 8), warm, 17, lod=(1, 5), **own)
    f.fin('dors3', f.along(f.top, -.155, -.300, -.008), curve((0, .096, -.168), (0, .140, -.205), (0, .118, -.255), (0, .084, -.305), (0, .052, -.315)), (2, 7), warm, 15, lod=(1, 5), **own)
    f.fin('anal', f.along(f.bottom, .012, -.140, .010), curve((0, -.116, .000), (0, -.158, -.045), (0, -.132, -.095), (0, -.096, -.145), (0, -.070, -.155)), (2, 7), pale, 16, lod=(1, 5), **own)
    f.fin('anal2', f.along(f.bottom, -.165, -.300, .008), curve((0, -.074, -.178), (0, -.116, -.212), (0, -.098, -.260), (0, -.070, -.305), (0, -.046, -.315)), (2, 6), pale, 14, lod=(1, 4), **own)
    g = curve((0, -.044, .448), (0, -.066, .443), (0, -.090, .430)); rim = lambda q: (lambda w: g(w) + np.stack([0 * w, 0 * w, q * .0052 * (1 - .8 * w)], -1)); f.fin('rau', rim(-1.), rim(1.), (1, 3), lambda k: mix('c8a468', 'f0e0b8', k.v), 1, notch=0, clear=0, wave=0, tone=0, lod=(1, 2), thin=.3)

def saithe_color(k):
    rel, z = k.rel, k.z; r = rel + .30 * (k.n - .5) + .12 * (noise(20, 4, 22) - .5); c = ramp(r, (-1, 'fffdf6'), (-.45, 'f4f0e0'), (-.08, 'd0c6a4'), (.14, '85805a'), (.38, '3f402a'), (1, '14170f'))
    c = mix(c, 'f6f0da', k.scaly * sm(.4, .8, k.cell) * sm(.45, .0, mag(rel + .15)) * .35); c = mix(c, '2a2c20', sm(.60, .72, noise(9, 4, 27)) * sm(.1, .6, rel) * .5)
    c = mix(c, '6e6c4c', sm(.45, .49, z) * sm(.1, .8, rel) * .7); return mix(c, 'fffbea', bell(k.y - (.022 - .016 * sm(.0, -.3, z)), .0019) * sm(.262, .24, z) * sm(-.395, -.36, z) * .72), .30 * sm(.35, -.15, rel) * (1. - k.head * .5)
def saithe_fins(f):
    dark = lambda k: mix(mix('6a6648', '2a2c20', sm(.1, .9, k.u)), '14160f', sm(.35, .7, noise(18, 4, 31)) * .4); pale = lambda k: mix('ddd4b8', '77735a', sm(.1, .9, k.u)); own = dict(film='d8dcc0', clear=.28, tone=.34, notch=.016)
    f.fin('caud', curve((0, .030, -.382), (0, .008, -.398), (0, 0, -.400), (0, -.008, -.398), (0, -.028, -.382)), curve((0, .118, -.5), (0, .070, -.464), (0, .020, -.442), (0, 0, -.438), (0, -.020, -.442), (0, -.068, -.462), (0, -.112, -.497)), (2, 10), dark, 20, lod=(1, 6), **own)
    f.fin('dors', f.along(f.top, .165, .070, -.010), curve((0, .150, .142), (0, .178, .106), (0, .148, .060), (0, .104, .034), (0, .086, .044)), (2, 7), dark, 13, lod=(1, 5), **own)
    f.fin('dors2', f.along(f.top, .045, -.125, -.010), curve((0, .118, .030), (0, .154, -.018), (0, .126, -.075), (0, .092, -.132), (0, .066, -.142)), (2, 8), dark, 19, lod=(1, 5), **own)
    f.fin('dors3', f.along(f.top, -.155, -.300, -.008), curve((0, .078, -.170), (0, .114, -.205), (0, .094, -.255), (0, .068, -.308), (0, .042, -.316)), (2, 7), dark, 17, lod=(1, 5), **own)
    f.fin('anal', f.along(f.bottom, .030, -.140, .010), curve((0, -.114, .018), (0, -.152, -.030), (0, -.126, -.090), (0, -.090, -.148), (0, -.064, -.156)), (2, 8), pale, 21, lod=(1, 5), **own)
    f.fin('anal2', f.along(f.bottom, -.165, -.300, .008), curve((0, -.068, -.180), (0, -.104, -.212), (0, -.086, -.260), (0, -.062, -.308), (0, -.040, -.316)), (2, 6), pale, 17, lod=(1, 4), **own)


# ---------- fish_b: cá thia đuôi kéo (Abudefduf sexfasciatus) ----------
def scissor_masks(z, y):
    """Năm sọc đen, rộng ở lưng, thon xuống bụng: (z ở lưng, z ở bụng, nửa bề rộng)"""
    t = np.clip((y + .18) / .38, 0, 1); bars = ((.262, .250, .030), (.142, .128, .031), (.018, .012, .031), (-.098, -.096, .027), (-.212, -.214, .026)); return dict(bar=np.min([np.abs(z - (b + (a - b) * t)) - w * (.30 + .75 * t) for a, b, w in bars], 0))
def scissor_color(k):
    rel, z = k.rel, k.z; r = rel + .35 * (k.n - .5); c = ramp(r, (-1, 'fffdf6'), (-.45, 'fbf6e6'), (.0, 'e2efd8'), (.45, 'a6d2b0'), (1, '4f9a80')); black = inside(k.bar + .014 * (k.n - .5) + .006 * (k.n2 - .5), .005) * sm(-.95, -.45, r)
    c = mix(c, '6aa890', k.head * sm(-.1, .7, rel) * .6); c = mix(c, 'f0d060', bell(rel - .30, .22) * sm(-.25, -.05, z) * sm(.36, .22, z) * .35); c = mix(c, '36463f', sm(.2, .95, rel) * sm(.30, .40, z) * .75); c = mix(c, 'fff8d8', k.scaly * sm(.5, .8, k.cell) * sm(.7, .0, mag(rel)) * .30); return mix(c, '0b0a0e', black * .97), .28 * sm(.4, -.1, rel) * (1. - black)
def scissor_fins(f):
    lobes = lambda k: mix(mix('b9c8b8', 'e8ecd8', k.u), '0b0a0e', clamp(sm(.30, .22, side(k)) * sm(.02, .09, side(k)) + sm(.045, .02, side(k)) * .5) * .95)
    f.fin('caud', curve((0, .052, -.262), (0, .02, -.280), (0, 0, -.283), (0, -.02, -.280), (0, -.050, -.262)), curve((0, .176, -.5), (0, .122, -.452), (0, .056, -.392), (0, 0, -.366), (0, -.054, -.392), (0, -.118, -.450), (0, -.168, -.496)), (3, 12), lobes, 18, clear=.45, notch=.018, lod=(1, 8), res=.95, film='e4ecd8')
    dors = lambda k: mix(mix('8a9a80', 'c0c8a8', sm(.2, .9, k.u)), '0b0a0e', clamp(inside(k.bar, .005) * sm(1., .55, k.u) + sm(.86, .97, k.u) * .5) * .95)
    f.fin('dors', f.along(f.top, .225, -.215, -.012), curve((0, .232, .205), (0, .258, .13), (0, .266, .03), (0, .258, -.06), (0, .282, -.15), (0, .256, -.262), (0, .100, -.268)), (2, 14), dors, 26, spines=.58, notch=.028, lod=(1, 9), extra=scissor_masks, film='dfe6cc')
    f.fin('anal', f.along(f.bottom, -.035, -.215, .012), curve((0, -.222, -.06), (0, -.272, -.14), (0, -.246, -.250), (0, -.095, -.268)), (2, 7), lambda k: mix(mix('a8b8a8', '5a6a5e', k.u), '0b0a0e', inside(k.bar, .005) * .8), 14, spines=.14, notch=.022, lod=(1, 5), extra=lambda z, y: scissor_masks(z, 0 * y - .1), film='dfe6cc')


SPECIES = dict(
    grouper=dict(size=1280, lodsize=640, quality=(92, 90, 84), lodquality=(74, 68, 62), grid=(54, 20), eyegrid=(5, 20), pectgrid=(5, 9), lodgrid=(22, 9),
        top=[(.5, -.019), (.491, .004), (.465, .030), (.43, .056), (.38, .086), (.31, .117), (.22, .138), (.12, .151), (.02, .146), (-.08, .125), (-.17, .092), (-.24, .068), (-.29, .057), (-.345, .055)],
        bottom=[(.5, -.019), (.495, -.036), (.475, -.055), (.44, -.076), (.39, -.092), (.32, -.112), (.23, -.127), (.12, -.132), (.02, -.126), (-.08, -.107), (-.17, -.080), (-.24, -.059), (-.29, -.052), (-.345, -.051)],
        wide=[(.5, .0), (.490, .022), (.465, .037), (.43, .050), (.38, .063), (.31, .075), (.22, .081), (.12, .077), (.02, .067), (-.08, .052), (-.17, .035), (-.24, .022), (-.29, .0145), (-.345, .010)], power=2.05,
        eye=(.400, .040, .0190), iris=('c8862c', '4a2a14', 'f0c050', .46), gill=(.300, .002, .125), gilltall=.72, mouth=(.376, -.012, .36), lip=.011, scale=.0068, relief=1.15, rough=.48, lateral=lambda z: .50 - .42 * sstep(.05, -.25, z),
        form=grouper_form, carve=grouper_carve, fields=grouper_fields, color=grouper_color, fins=grouper_fins, film='e8c890', pectoral=(.185, -.042, .155, .046), pelvic=(.180, .125, .026), pectcolor=lambda k: mix(mix('c87c3c', 'e0a860', k.u), 'a83a12', spots(44., 5, .005)[0] * .8), pelviccolor=grouper_finpaint('c98a50', '6a3a1c')),
    shark=dict(length=2., size=1280, lodsize=640, quality=(92, 90, 84), lodquality=(86, 84, 76), grid=(48, 18), eyegrid=(3, 14), lodgrid=(24, 9), belt=.5, power=2.0,
        top=[(.5, .003), (.492, .016), (.475, .026), (.445, .037), (.40, .050), (.34, .064), (.26, .078), (.17, .084), (.08, .080), (-.01, .069), (-.10, .053), (-.18, .039), (-.235, .033), (-.262, .031), (-.285, .032)],
        bottom=[(.5, .003), (.492, -.008), (.475, -.016), (.452, -.026), (.42, -.036), (.37, -.048), (.30, -.060), (.20, -.070), (.10, -.070), (0, -.060), (-.10, -.040), (-.18, -.021), (-.235, -.011), (-.262, -.009), (-.285, -.008)],
        wide=[(.5, .0), (.492, .021), (.475, .034), (.445, .047), (.40, .058), (.34, .064), (.26, .069), (.17, .068), (.08, .060), (-.01, .049), (-.10, .035), (-.18, .024), (-.235, .019), (-.262, .0175), (-.285, .012)],
        eye=(.435, .0165, .0080), eyeflat=.16, socketbulge=.5, iris=('54482f', '1a1510', '6a5a3a', .66, 'slit'), gill=(.3, 0, .05), mouth=(.9, 0, 0), lip=.01, form=shark_form, carve=shark_carve, fields=shark_fields, skin=shark_skin, fins=shark_fins),
    cod=dict(size=960, lodsize=512, quality=(90, 88, 82), lodquality=(70, 64, 60), grid=(18, 8), eyegrid=(2, 11), pectgrid=(2, 3), socketbulge=.25, lodgrid=(13, 6),
        top=[(.5, -.006), (.490, .013), (.465, .030), (.42, .052), (.36, .077), (.28, .100), (.19, .112), (.09, .106), (-.02, .088), (-.13, .064), (-.24, .042), (-.33, .031), (-.38, .0305), (-.402, .026), (-.415, .015)],
        bottom=[(.5, -.006), (.492, -.022), (.470, -.040), (.43, -.061), (.37, -.084), (.28, -.107), (.19, -.119), (.09, -.114), (-.02, -.092), (-.13, -.061), (-.24, -.037), (-.33, -.029), (-.38, -.0285), (-.402, -.024), (-.415, -.013)],
        wide=[(.5, .0), (.490, .020), (.465, .034), (.42, .052), (.36, .066), (.28, .076), (.19, .077), (.09, .068), (-.02, .052), (-.13, .032), (-.24, .020), (-.33, .012), (-.38, .0085), (-.415, .006)], power=1.95,
        eye=(.403, .030, .0200), iris=('b89a5c', '5c4826', 'f0dc9c', .52), gill=(.315, -.004, .095), gilltall=.70, mouth=(.408, -.022, .34), lip=.009, scale=.0062, relief=1.1, rough=.46, lateral=flat(2.), form=cod_form, color=cod_color, fins=cod_fins, film='e8dcb0',
        pectoral=(.205, -.006, .130, .034), pelvic=(.235, .095, .016), pectcolor=tint('8a6630', 'c8a868'), pelviccolor=tint('c8ac78', 'f0e4c4')),
    saithe=dict(size=960, lodsize=512, quality=(90, 88, 82), lodquality=(70, 64, 60), grid=(18, 8), eyegrid=(2, 11), pectgrid=(2, 3), socketbulge=.25, lodgrid=(13, 6),
        top=[(.5, -.004), (.490, .008), (.465, .020), (.42, .037), (.36, .056), (.28, .075), (.19, .086), (.09, .083), (-.02, .069), (-.13, .050), (-.24, .034), (-.33, .025), (-.38, .0245), (-.398, .021), (-.41, .012)],
        bottom=[(.5, -.004), (.494, -.018), (.470, -.033), (.42, -.052), (.36, -.068), (.28, -.083), (.19, -.091), (.09, -.088), (-.02, -.073), (-.13, -.050), (-.24, -.032), (-.33, -.023), (-.38, -.0225), (-.398, -.019), (-.41, -.010)],
        wide=[(.5, .0), (.490, .016), (.465, .028), (.42, .041), (.36, .052), (.28, .060), (.19, .060), (.09, .053), (-.02, .042), (-.13, .028), (-.24, .017), (-.33, .010), (-.38, .0075), (-.41, .006)], power=1.95,
        eye=(.405, .016, .0195), iris=('dcd4b4', '77765e', 'f4ecc8', .54), gill=(.318, -.006, .088), gilltall=.72, mouth=(.418, -.016, .26), lip=.008, scale=.0062, relief=.95, rough=.40, lateral=flat(2.), form=cod_form, color=saithe_color, fins=saithe_fins, film='d8dcc0',
        pectoral=(.215, -.008, .120, .028), pelvic=(.235, .070, .013), pectcolor=tint('3c3e2c', '8a8868'), pelviccolor=tint('d0c8a8', 'f0ecd8')),
    fish_b=dict(size=960, lodsize=512, quality=(90, 88, 82), lodquality=(70, 66, 60), grid=(18, 8), eyegrid=(2, 11), pectgrid=(2, 3), socketbulge=.25, lodgrid=(12, 6),
        top=[(.5, -.008), (.487, .014), (.46, .042), (.415, .084), (.345, .137), (.25, .180), (.14, .199), (.03, .190), (-.08, .156), (-.17, .108), (-.225, .074), (-.27, .060), (-.305, .058)],
        bottom=[(.5, -.008), (.488, -.030), (.46, -.056), (.415, -.088), (.345, -.130), (.25, -.168), (.14, -.187), (.03, -.180), (-.08, -.146), (-.17, -.098), (-.225, -.068), (-.27, -.057), (-.305, -.056)],
        wide=[(.5, .0), (.487, .020), (.455, .038), (.405, .054), (.33, .068), (.23, .075), (.12, .071), (.0, .057), (-.10, .038), (-.19, .020), (-.26, .012), (-.305, .008)],
        eye=(.404, .032, .0270), iris=('c8c8a8', '5a6054', 'f4ecc0', .52), gill=(.325, -.005, .095), gilltall=.66, mouth=(.463, -.010, .12), lip=.009, scale=.0115, relief=1.45, lateral=flat(.55), masks=scissor_masks, color=scissor_color, fins=scissor_fins, film='e4ecd8',
        pectoral=(.232, -.026, .175, .044), pelvic=(.200, .140, .022), pectcolor=tint('b0c0b0', 'eef2e4'), pelviccolor=tint('d8dccc', '90a090')),
)
SPECIES = {k: {**BASE, **v} for k, v in SPECIES.items()}
