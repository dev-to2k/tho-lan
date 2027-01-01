"""Đá tối vùng nước lạnh: gneiss nứt theo vỉa nằm ngang, bậc vỡ từng lớp, tảo vỏ hồng và hà mọc đám"""
from pieces import *

LENGTH = 1.4  # bề ngang thật của ô, mét; khớp tỉ lệ trong src/world/terrain.ts
SIZE = 1024


def along(across, up, seed, octaves=1, order=1, slip=0):
    """nhiễu kéo dài theo vỉa; order=1 nội suy thẳng nên đường mức gãy góc; slip = các khối trượt so le nhau cho mép vỡ vuông"""
    total = 0
    for k in range(octaves):
        grid = np.random.default_rng(seed + k).random((up * 2 ** k, across * 2 ** k))
        rows, cols = (WY + slip) * grid.shape[0] - .5, WX * grid.shape[1] - .5
        total = total + .5 ** k * ndi.map_coordinates(grid, [rows, cols], order=order, mode='grid-wrap').astype(np.float32)
    return (total - total.mean()) / total.std()


def fbm_unit(freq, seed):
    field = fbm(N, freq, 4, seed)
    return (field - field.mean()) / field.std()


def ledges(field, levels, tall, seed):
    """bậc vỡ: qua mỗi mức là một vách dựng, cao thấp đổi dọc theo bậc và có chỗ tắt hẳn"""
    total = 0
    for k, level in enumerate(levels):
        rise = np.clip(.6 + .6 * fbm_unit(4, seed + 7 * k), 0, 1.7)
        total = total + tall * rise * ndi.gaussian_filter((field > level).astype(np.float32), 1.0, mode='wrap')
    return total - tall * .55 * field  # mặt bậc ngả ngược lại nên đá không dồn cao mãi


def cracks(count, heading, reach, wide, seed):
    """vết nứt: đường gấp khúc theo một hướng chính, giữa rộng hai đầu nhọn. Trả về độ sâu 0..1"""
    r = np.random.default_rng(seed)
    lines, widths = [], []
    for _ in range(count):
        long = r.uniform(*reach)
        knots = max(4, int(long * 40))
        turn = heading + r.normal(0, .13) + r.normal(0, .38, knots)
        t = np.linspace(0, knots - 1, int(long * N))
        way = np.cumsum(np.stack([np.cos(turn), np.sin(turn)], -1), 0) * long / knots + r.random(2)
        lines.append(np.stack([np.interp(t, np.arange(knots), way[:, a]) for a in (0, 1)], -1))
        taper = np.abs(np.sin(np.pi * t / (knots - 1))) ** .6
        widths.append(wide * r.uniform(.4, 1) * taper * (.6 + .8 * np.interp(t, np.arange(knots), r.random(knots))))
    points, widths = np.concatenate(lines) % 1, np.concatenate(widths) / LENGTH + 1e-6
    query = np.stack([WX % 1, WY % 1], -1).reshape(-1, 2)
    far, near = cKDTree(points, boxsize=1).query(query, distance_upper_bound=.01, workers=-1)
    depth = 1 - far / np.append(widths, 1)[near]
    return np.clip(depth, 0, 1).reshape(N, N).astype(np.float32)


# vỉa lượn nhẹ, mép vỡ lởm chởm tới từng milimet
WX = X + .030 * (fbm(N, 4, 3, 1) - .5) + .012 * (fbm(N, 24, 6, 21, .65) - .5)
WY = Y + .060 * (fbm(N, 2, 3, 2) - .5) + .012 * (fbm(N, 24, 6, 22, .65) - .5)


def barnacle_patches(tile, height, hide):
    """hà mọc đám: con to ở giữa, con nhỏ lan ra rìa"""
    hats = kinds(barnacle, 5, piece_material('ha', .75, 3, .3, .0004))
    for middle, count, wide in zip(rng.random((6, 2)), (90, 55, 36, 22, 12, 8), (.034, .028, .022, .016, .012, .010)):
        for shift in rng.normal(0, 1, (count, 2)) * (1.5, .7):
            x, y = (middle + shift * wide) % 1
            if sample(hide, x, y)[0] > .3:
                continue
            size = rng.uniform(.0035, .0085) * np.exp(-.25 * np.hypot(*shift))
            tile.put(hats[rng.integers(5)], x, y, sample(height, x, y)[0] - size * .15, (*rng.uniform(-.25, .25, 2), rng.uniform(0, TAU)), size,
                     lin(['a89f8f', '8f8474', '9a847c'][rng.integers(3)]))


def build(tile):
    slip = along(13, 7, 33, 2, 0)
    slab, flake = along(2, 5, 31, 2, 1, .010 * slip), along(5, 14, 51, 3, 1, .007 * slip)
    height = ledges(slab, (-.9, .9), .038, 300) + ledges(flake, (-1.2, -.3, .5, 1.3), .0055, 400)
    bedding, joints = cracks(13, 0, (.25, .8), .0030, 71), cracks(15, 1.45, (.05, .2), .0022, 72)
    hair = np.maximum(cracks(45, 0, (.04, .2), .0010, 73), cracks(40, 1.3, (.03, .1), .0009, 74))
    crack = np.maximum(np.maximum(bedding, joints), .5 * hair)
    rough = ragged(5, 9)
    chips = ragged(26, 10)
    height += .0035 * ndi.gaussian_filter(rough, 1.5, mode='wrap') + .0021 * np.abs(ndi.gaussian_filter(chips, 2.2, mode='wrap')) + .0006 * along(8, 60, 91, 3) - .008 * crack

    growth = ragged(7, 81)
    crust = step(.8, 1.3, growth + .45 * chips) * (1 - crack)
    film = step(-.8, 1.8, ragged(9, 12) + .3 * relief(height, 30))
    height += .0007 * crust

    color = mix(np.broadcast_to(lin('5f5850'), (N, N, 3)), lin('736a5f'), step(-1.2, 1.5, ragged(11, 89)))
    color = mix(color, lin('8b8378'), step(.5, 1.8, along(3, 34, 95, 3, 3)) * .45)  # dải khoáng sáng của gneiss
    color = mix(color, lin('3f3b37'), step(.6, 1.9, along(4, 46, 96, 3, 3)) * .45)
    speck = np.random.default_rng(5).random((N // 2, N // 2)).repeat(2, 0).repeat(2, 1)[..., None]
    color = np.where(speck > .95, color * 1.3, np.where(speck < .08, color * .7, color))
    color = mix(color, lin('564b38'), film * .55)
    color = mix(color, lin('7d5f63'), crust * (.24 + .22 * step(-1, 1, ragged(16, 87))))
    color = mix(color, lin('97908a'), step(1.3, 1.6, fbm_unit(24, 88) + .2 * chips) * .35)  # đốm tảo vôi bạc
    color = mix(color, lin('7a5238'), step(1.2, 2.4, ragged(8, 97) + .5 * crack) * .2)  # ố sắt
    color = color * np.exp(np.clip(.09 * relief(height, 4) + .07 * relief(height, 18), -.7, .35))[..., None]
    color = mix(color, lin('24211d'), crack * .7)
    grit = fbm(N, 220, 3, 8, .8)
    color = color * (.80 + .4 * grit[..., None])
    tile.ground(height, 1400, color, np.clip(.85 - .10 * crust, 0, 1), grit, .0002)
    grow(tile, height, LENGTH, dict(lumps=np.ones((N, N)), pits=crack), tufts=160, tubes=0, cones=0, balls=0)
    barnacle_patches(tile, height, crack)
    return dict(ao=.06, mean=(104, 93, 82), height=(.54, .15), normal=.9)
