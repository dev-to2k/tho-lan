"""Cá rạn và cá nước lạnh. python3 more_fish.py <loài|all> [texture]. Xuất <loài>.glb và <loài>_lod1.glb"""
import sys
from pathlib import Path
from fishlib import *
from lite import build_lod1
OUT = Path(__file__).resolve().parents[2] / 'public/assets/creatures'
flat = lambda value: (lambda z: 0 * z + value)
tint = lambda a, b: (lambda u, v, P, n: mix(H(a), H(b), u))


# ---------- Cá bướm vàng vằn mắt (Chaetodon), rạn ----------
def butterfly_color(f, k):
    rel, z = k['rel'], k['z']; c = mix(H('e9e4cf'), H('e2b21c'), sstep(.30, -.22, z + .10 * rel)); d = (z * .75 + k['y'] * 1.15) * 30; d2 = (z * .75 - k['y'] * 1.15) * 30
    chevron = np.where(k['y'] > .055 - z * .25, gauss(np.mod(d, 1) - .5, .13), gauss(np.mod(d2, 1) - .5, .13)) * sstep(.30, .24, z) * sstep(-.25, -.08, z); c = mix(c, H('49483f'), chevron * .62)
    band = sstep(.030, .020, np.abs(z - f.spec['eye'][0] + .10 * k['y'] + .004)) * sstep(-1.05, -.6, rel); c = mix(c, H('0d0f12'), band * .96); return mix(c, H('e8c23a'), sstep(.45, .5, z) * .5)
def butterfly_fins(f):
    yel = lambda u, v, P, n: mix(mix(H('e3b01a'), H('f0c83a'), u), H('1b1a16'), gauss(u - .90, .03) * .8)
    f.fin('caud', curve((0, .050, -.315), (0, 0, -.325), (0, -.046, -.315)), curve((0, .118, -.47), (0, .06, -.495), (0, 0, -.5), (0, -.055, -.495), (0, -.112, -.47)), 5, 12, lambda u, v, P, n: mix(H('e3b01a'), H('d9d6c4'), sstep(.72, .85, u)), 16)
    f.fin('dors', f.along(f.top, .20, -.29, -.01), spiny(curve((0, .315, .19), (0, .395, .08), (0, .410, -.06), (0, .400, -.20), (0, .300, -.345), (0, .120, -.335)), 22, .03, .5), 5, 24, yel, 24)
    f.fin('anal', f.along(f.bottom, .0, -.29, .01), curve((0, -.33, -.03), (0, -.385, -.15), (0, -.300, -.325), (0, -.110, -.335)), 5, 14, yel, 16)


# ---------- Cá thia xanh lục (Chromis viridis), rạn ----------
def chromis_color(f, k):
    c = mix(H('a9d6cf'), H('3fa79a'), sstep(-.5, .5, k['rel'])); c = mix(c, H('1f7f86'), sstep(.55, 1., k['rel'])); c = mix(c, H('d5e8dc'), sstep(-.45, -.95, k['rel']) * .8)
    return mix(c, H('3b86ad'), k['head'] * gauss(k['y'] - .03 - (k['z'] - .42) * .5, .010) * .6)
def chromis_fins(f):
    pale = tint('6fb9ae', 'a9cfc8')
    f.fin('caud', curve((0, .052, -.265), (0, 0, -.28), (0, -.050, -.265)), curve((0, .175, -.5), (0, .075, -.43), (0, 0, -.375), (0, -.072, -.43), (0, -.168, -.498)), 5, 12, pale, 16)
    f.fin('dors', f.along(f.top, .17, -.23, -.008), spiny(curve((0, .215, .15), (0, .262, .05), (0, .248, -.07), (0, .245, -.16), (0, .120, -.28)), 20, .025), 4, 18, pale, 20)
    f.fin('anal', f.along(f.bottom, -.05, -.23, .008), curve((0, -.215, -.08), (0, -.245, -.15), (0, -.115, -.275)), 4, 10, pale, 12)


# ---------- Cá mó (Scarus), rạn ----------
def parrot_color(f, k):
    rel, z, rid = k['rel'], k['z'], k['rid']; c = mix(H('2f9a93'), H('1f6f8a'), sstep(-.1, .8, rel)); c = mix(c, H('c98a86'), (.28 + .45 * (k['h'] > .62)) * sstep(.95, .2, np.abs(rel)) * (1 - k['head'])); c = mix(c, H('5fb7a4'), sstep(-.35, -.9, rel) * .8)
    wave = lambda y0, a, w: gauss(k['y'] - y0 - a * (z - .42) - .006 * np.sin(z * 90), w); c = mix(c, H('2a8f9f'), k['head'] * .7); c = mix(c, H('e07f72'), k['head'] * np.clip(wave(.012, .25, .006) + wave(.048, .1, .005) + wave(-.03, -.35, .006), 0, 1) * .85)
    beak = sstep(.468, .478, z) * (k['y'] < .012); return mix(c, H('d9dcc6'), beak * .9)
def parrot_fins(f):
    edge = lambda u, v, P, n: mix(mix(H('c77b78'), H('b0656f'), u), H('1e86a6'), np.clip(sstep(.84, .92, u) + sstep(.14, .06, u), 0, 1))
    f.fin('caud', curve((0, .066, -.325), (0, 0, -.34), (0, -.062, -.325)), curve((0, .150, -.5), (0, .062, -.462), (0, 0, -.452), (0, -.060, -.462), (0, -.145, -.498)), 6, 14, edge, 14)
    f.fin('dors', f.along(f.top, .22, -.26, -.008), curve((0, .175, .20), (0, .205, .12), (0, .206, -.05), (0, .190, -.20), (0, .105, -.305)), 4, 22, edge, 22)
    f.fin('anal', f.along(f.bottom, -.04, -.26, .008), curve((0, -.170, -.06), (0, -.190, -.13), (0, -.170, -.22), (0, -.090, -.30)), 4, 12, edge, 12)


# ---------- Họ cá tuyết: ba vây lưng, hai vây hậu môn ----------
def cod_fins(tone, caudal):
    def fins(f):
        f.fin('caud', curve((0, .030, -.385), (0, 0, -.395), (0, -.030, -.385)), caudal, 6, 14, tone, 24)
        for i, (z0, z1, tall) in enumerate(((.205, .075, .085), (.045, -.125, .070), (-.155, -.300, .050))):
            base = f.top(np.array([z0 - .02, (z0 + z1) / 2, z1])); f.fin(f'dors{i}', f.along(f.top, z0, z1, -.006), curve((0, base[0] + tall, z0 - .035), (0, base[1] + tall * .78, (z0 + z1) / 2 - .03), (0, base[2] + tall * .18, z1 - .03)), 4, 10, tone, 14)
        for i, (z0, z1, tall) in enumerate(((.040, -.140, .070), (-.165, -.300, .045))):
            base = f.bottom(np.array([z0 - .02, (z0 + z1) / 2, z1])); f.fin(f'anal{i}', f.along(f.bottom, z0, z1, .006), curve((0, base[0] - tall, z0 - .035), (0, base[1] - tall * .75, (z0 + z1) / 2 - .03), (0, base[2] - tall * .18, z1 - .03)), 4, 9, tone, 14)
    return fins
def saithe_color(f, k):
    rel = k['rel']; c = mix(H('c9cdc9'), H('7d8a8b'), sstep(-.35, .15, rel)); c = mix(c, H('2c3a38'), sstep(.10, .55, rel)); c = mix(c, H('161f20'), sstep(.6, 1., rel)); c = mix(c, H('dcdedb'), sstep(-.4, -.9, rel) * .7)
    return mix(c, H('dfe3dd'), k['lat'] * .85)
def cod_color(f, k):
    rel, P = k['rel'], k['P']; blot = sstep(.46, .60, fbm(P * V(1, 1.1, .9), 24, 4, 4)); fine = sstep(.50, .64, fbm(P, 60, 3, 8)); c = mix(H('a39a78'), H('75714f'), sstep(-.1, .7, rel)); c = mix(c, H('453e27'), np.clip(blot * .7 + fine * .35, 0, .85) * sstep(-.6, .05, rel))
    c = mix(c, H('d9d4c0'), sstep(-.25, -.75, rel)); return mix(c, H('e2dcc2'), k['lat'] * .9)


SPECIES = dict(
    butterflyfish=dict(
        body=[(.5, .0008, .001, .001, -.050), (.497, .007, .008, .008, -.050), (.48, .013, .018, .017, -.048), (.455, .018, .028, .027, -.043), (.425, .026, .055, .050, -.030), (.385, .036, .112, .095, -.010), (.33, .046, .185, .160, 0), (.26, .054, .252, .228, 0),
              (.17, .058, .298, .278, 0), (.06, .056, .318, .302, 0), (-.05, .049, .305, .292, 0), (-.14, .039, .258, .250, 0), (-.21, .029, .185, .180, 0), (-.26, .020, .110, .107, 0), (-.295, .0145, .064, .062, 0), (-.325, .011, .056, .054, 0), (-.345, .004, .052, .050, 0), (-.35, .001, .04, .04, 0)],
        eye=(.392, .030, .024), iris='3a2c12', rows=30, scale=.027, gill=.275, gillbow=.35, mouth=(.5, .485, -.050), mouthslope=.05, line=lambda z: .55 - .5 * sstep(.05, -.25, z), color=butterfly_color, fins=butterfly_fins, pectoral=(.235, -.05, .17, .045), pelvic=(.19, .15),
        fincolor=tint('e3c95a', 'ded9bb'), shine=.05),
    chromis=dict(
        body=[(.5, .0008, .001, .001, -.006), (.497, .009, .010, .010, -.006), (.48, .024, .034, .030, -.003), (.45, .040, .068, .058, 0), (.40, .056, .112, .096, 0), (.33, .068, .152, .134, 0), (.24, .075, .182, .166, 0), (.14, .075, .192, .180, 0), (.04, .068, .180, .172, 0),
              (-.05, .055, .150, .144, 0), (-.13, .039, .110, .106, 0), (-.19, .027, .078, .075, 0), (-.235, .018, .060, .057, 0), (-.27, .013, .055, .053, 0), (-.295, .005, .052, .05, 0), (-.305, .001, .04, .04, 0)],
        eye=(.418, .028, .029), iris='b8c8b0', rows=24, scale=.034, gill=.27, mouth=(.5, .47, -.008), line=flat(.55), color=chromis_color, fins=chromis_fins, pectoral=(.245, -.03, .16, .040), pelvic=(.19, .12), fincolor=tint('9fcfc4', 'c3dcd6'), shine=.14, rough=.30),
    parrotfish=dict(
        body=[(.5, .0008, .001, .001, -.006), (.497, .013, .013, .014, -.006), (.48, .027, .034, .034, -.003), (.45, .043, .064, .060, 0), (.40, .061, .100, .090, 0), (.33, .075, .130, .118, 0), (.24, .083, .150, .138, 0), (.13, .083, .158, .146, 0), (.02, .076, .152, .140, 0),
              (-.08, .063, .134, .124, 0), (-.17, .047, .108, .100, 0), (-.24, .033, .084, .078, 0), (-.29, .023, .071, .066, 0), (-.33, .017, .067, .063, 0), (-.355, .006, .064, .06, 0), (-.365, .001, .05, .05, 0)],
        eye=(.405, .046, .0155), iris='c98a3a', rows=18, scale=.043, gill=.265, mouth=(.5, .462, -.006), mouthw=.003, line=flat(.48), color=parrot_color, fins=parrot_fins, pectoral=(.215, -.01, .17, .045), pelvic=(.19, .11), fincolor=tint('c98a86', '4fa5a8'), shine=.10, rough=.38, power=2.05),
    saithe=dict(
        body=[(.5, .0008, .001, .001, -.016), (.497, .007, .007, .008, -.016), (.48, .018, .021, .020, -.010), (.45, .029, .038, .035, -.004), (.40, .041, .058, .052, 0), (.33, .051, .077, .071, 0), (.24, .058, .090, .087, 0), (.14, .059, .094, .094, 0), (.03, .053, .088, .087, 0),
              (-.08, .043, .073, .070, 0), (-.18, .031, .055, .052, 0), (-.26, .021, .040, .038, 0), (-.32, .0145, .031, .030, 0), (-.365, .0105, .028, .027, 0), (-.39, .008, .029, .028, 0), (-.405, .003, .029, .028, 0), (-.41, .001, .02, .02, 0)],
        eye=(.415, .016, .0165), iris='b9bdb0', rows=60, scale=.0105, gill=.285, mouth=(.5, .435, -.016), mouthslope=.10, line=lambda z: .24 - .22 * sstep(.25, -.05, z), color=saithe_color, pectoral=(.255, .0, .12, .020), pelvic=(.235, .06), fincolor=tint('39474a', '55615f'),
        fins=cod_fins(tint('263234', '3d4a4a'), curve((0, .105, -.5), (0, .050, -.462), (0, 0, -.437), (0, -.050, -.462), (0, -.105, -.5))), shine=.10, rough=.33),
    cod=dict(
        body=[(.5, .0015, .002, .002, -.018), (.497, .013, .010, .012, -.018), (.48, .030, .028, .028, -.012), (.45, .045, .048, .046, -.006), (.40, .060, .072, .070, 0), (.33, .071, .092, .092, 0), (.24, .076, .104, .110, 0), (.14, .073, .104, .114, 0), (.03, .062, .092, .100, 0),
              (-.08, .047, .073, .076, 0), (-.18, .033, .053, .053, 0), (-.26, .022, .039, .038, 0), (-.32, .015, .030, .029, 0), (-.365, .011, .027, .026, 0), (-.39, .008, .028, .027, 0), (-.405, .003, .028, .027, 0), (-.41, .001, .02, .02, 0)],
        eye=(.405, .030, .0165), iris='9a8a55', rows=56, scale=.0115, gill=.255, mouth=(.5, .415, -.020), mouthslope=.16, mouthw=.004, line=lambda z: .56 - .48 * sstep(.14, -.05, z), color=cod_color, pectoral=(.215, -.01, .14, .032), pelvic=(.245, .085), fincolor=tint('7a7150', '9a9272'),
        fins=cod_fins(tint('5d573c', '8a8262'), curve((0, .085, -.478), (0, .045, -.494), (0, 0, -.492), (0, -.045, -.494), (0, -.085, -.478))), shine=.04, rough=.44, around=14))


def barbel(f):
    """Râu cằm của cá tuyết"""
    b = bez(V(0, -.040, .462), V(0, -.060, .458), V(0, -.078, .440), 6); g = loft([(*p, .0032 * (1 - i / 6)) for i, p in enumerate(b)], up=(1, 0, 0))
    f.C.add('barbel', g, 0, 5, shade=lambda u, v, P, N: (0 * u, mix(H('c9c0a0'), H('8a8262'), u), .5 + 0 * u), ulist=g.uu)


def build(name, size):
    f = Fish(name, SPECIES[name])
    if name == 'cod': barbel(f)
    opts = dict(aomul=.3, qn=84, q=84)
    f.C.build(str(OUT / f'{name}.glb'), size, aod=.12, aosize=256, **opts)
    build_lod1(f.C, str(OUT / f'{name}_lod1.glb'), tris=700, size=256, drop=('pelv',), keep_every=99, aod=.12, **opts)


if __name__ == '__main__':
    for one in (SPECIES if sys.argv[1] == 'all' else [sys.argv[1]]): build(one, int(sys.argv[2]) if len(sys.argv) > 2 else 512)
