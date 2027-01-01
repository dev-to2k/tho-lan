"""Cát trắng ngà có gợn sóng, mảnh vỏ và vụn san hô"""
from pieces import *

LENGTH = 1 / .42  # bề ngang thật của ô, mét; khớp tỉ lệ trong src/world/terrain.ts
SIZE = 2048


def ripples(waves, seed):
    """đường gợn: nhiễu được lọc quanh một bước sóng rồi siết dần như gợn cát tự lớn lên, chỗ gãy tự khâu thành nhánh chữ Y.
    Trả về pha (0 là đỉnh gợn) và độ rõ của gợn"""
    n = 512
    f = np.fft.fftfreq(n, 1 / n)
    fx, fy = np.meshgrid(f, f)
    wave, heading = np.hypot(fx, fy), np.arctan(fx / np.where(fy == 0, 1e-6, fy))
    band = np.exp(-((wave - waves) / 4.2) ** 2 - (heading / .55) ** 2)
    field = np.random.default_rng(seed).normal(size=(n, n))
    for _ in range(4):
        field = np.fft.ifft2(np.fft.fft2(field) * band).real
        field = np.tanh(1.6 * field / field.std())
    field = np.fft.ifft2(np.fft.fft2(field) * band * (fy > 0))
    # uốn lượn rộng, rồi run nhẹ cỡ vài phân cho đỉnh gợn khỏi trơn
    at = [(axis + .095 * (fbm(N, 3, 3, seed + k) - .5) + .012 * (fbm(N, 22, 4, seed + k + 5) - .5)) * n - .5 for k, axis in enumerate((Y, X))]
    field = sum(unit * ndi.map_coordinates(part, at, order=3, mode='grid-wrap') for unit, part in ((1, field.real), (1j, field.imag)))
    size = np.abs(field)
    return np.angle(field), step(.05, .8, size / size.mean())


def coarse(count, seed, chance):
    """hạt thô cỡ vài milimet, chỗ nào chance cao thì dày. Trả về độ vồng từng hạt và số ngẫu nhiên riêng của hạt"""
    dist, cell, _ = worley(X, Y, count, seed, 1)
    lot, hue, wide = np.random.default_rng(seed + 1).random((3, count))
    first = cell.reshape(N, N)
    dome = np.sqrt(np.clip(1 - (dist.reshape(N, N) / (.30 + .25 * wide[first])) ** 2, 0, 1))
    return dome * (lot[first] < chance), hue[first]


def shard(seed):
    """mảnh vỡ dẹt nhiều góc: vụn vỏ, vảy tảo vôi, san hô tấm"""
    r = np.random.default_rng(seed)
    sides = r.integers(5, 9)
    a = np.sort((np.arange(sides) + r.uniform(-.38, .38, sides)) / sides * TAU)
    out = np.stack([np.cos(a), np.sin(a) * r.uniform(.45, .9)], -1) * r.uniform(.32, .58, (sides, 1))
    bow, thick = r.uniform(-.5, .5), r.uniform(.05, .12)
    rings = [np.column_stack([out * k, bow * (out[:, 0] * k) ** 2 + h]) for k, h in ((1, -thick), (1, .4 * thick), (.86, thick))]
    verts = np.concatenate([*rings, [[0, 0, thick]]])
    i, j = (v.ravel() for v in np.meshgrid(np.arange(2), np.arange(sides), indexing='ij'))
    k = (j + 1) % sides
    low, low2, up, up2 = i * sides + j, i * sides + k, (i + 1) * sides + j, (i + 1) * sides + k
    rim = np.arange(sides)
    cap = np.stack([2 * sides + rim, 2 * sides + (rim + 1) % sides, np.full(sides, 3 * sides)], -1)
    return make_mesh(f'manh_{seed}', verts, np.concatenate([np.stack([low, low2, up2], -1), np.stack([low, up2, up], -1), cap]), smooth=False)


def build(tile):
    length = LENGTH
    phase, strength = ripples(16, 4)
    phase = phase + 1.1 * (fbm(N, 40, 4, 5) - .5)
    # sườn thoải một bên, sườn đổ dốc một bên, đỉnh gọn
    crest = np.exp(1.1 * np.cos(phase + .75 * np.sin(phase + .5)))
    crest = (crest - crest.min()) / (crest.max() - crest.min())
    calm = .45 + .55 * step(.34, .62, fbm(N, 7, 4, 9))
    ridge = crest * strength * calm
    swell, lumps = fbm(N, 2, 3, 1) - .5, fbm(N, 24, 5, 2, .6) - .5
    height = .0165 * ridge + .022 * swell + .0080 * lumps + .0030 * (fbm(N, 90, 4, 3, .7) - .5)
    # ụ giun đùn và hố cá đào
    for _ in range(9):
        px, py = rng.random(2)
        d = np.hypot((X - px + .5) % 1 - .5, (Y - py + .5) % 1 - .5) * length
        r = rng.uniform(.018, .04)
        height += r * .34 * np.exp(-(d / r) ** 2) - r * .30 * np.exp(-(d / (r * .22)) ** 2)
    for _ in range(7):
        px, py = rng.random(2)
        d = np.hypot((X - px + .5) % 1 - .5, (Y - py + .5) % 1 - .5) * length
        r = rng.uniform(.04, .09)
        height += -r * .16 * np.exp(-(d / r) ** 2) + r * .05 * np.exp(-((d - r * 1.35) / (r * .35)) ** 2)

    trough = np.clip(1 - ridge * 1.7, 0, 1)
    # vụn thô dồn trong rãnh, thành từng dải chứ không rải đều
    drift = trough ** 2 * step(.34, .66, fbm(N, 9, 5, 21, .65))
    fine = fbm(N, 760, 1, 7)
    grit = fbm(N, 300, 3, 8)
    color = mix(np.broadcast_to(lin('cabda3'), (N, N, 3)), lin('e2d8c3'), .45 * np.clip(ridge * 1.1, 0, 1))
    color = mix(color, lin('9c8e74'), step(.3, 1, trough) * .4 * fbm(N, 9, 5, 12, .6))
    color = mix(color, lin('93876d'), step(.50, .78, fbm(N, 6, 6, 14, .6)) * .35)  # màng tảo mỏng
    color = color * (.60 + .52 * grit + .28 * fbm(N, 600, 1, 77))[..., None]
    color = np.where((fine > .90)[..., None], color * .6, color)   # hạt sẫm
    color = np.where((fine < .09)[..., None], color * 1.22, color)    # hạt vỏ sáng
    micro = .9 * fbm(N, 560, 1, 3) + .6 * grit
    hues = np.stack([lin(c) for c in ('f1eadb', 'e2d6c0', 'd3c4aa', 'b7a58a', 'c4a893', '8f806a', 'eee6d6', 'a08f78')])
    for count, seed, most in ((260000, 51, .42), (60000, 54, .26)):
        dome, hue = coarse(count, seed, .05 + most * drift)
        color = mix(color, hues[(hue * 8).astype(int)] * (.55 + .45 * dome[..., None]), step(0, .35, dome) * .85)
        micro = micro + 1.6 * dome
        height = height + .0011 * dome
    rough = np.clip(.90 - .06 * grit + .03 * trough, 0, 1)
    tile.ground(height, 1400, color, rough, micro, .0011)

    chance = np.clip(.05 + drift * 1.2, 0, 1)
    ivory = [lin(c) for c in ('e4dac6', 'd3c5ab', 'bfa591', '9a8970', 'ddd0b8', 'b5a486')]
    bits = kinds(shell_bit, 10, piece_material('vo', .55, 9, .18, .0002))
    sticks = kinds(branch, 10, piece_material('vun', .85, 7, .25, .0005))
    shards = kinds(shard, 16, piece_material('manh', .7, 4, .3, .0005))
    stones = kinds(pebble, 8, piece_material('soi', .85, 4, .3, .0006), rough=.5, flat=.45)
    shells = kinds(snail, 2, piece_material('oc', .5, 12, .3, .0001))

    def scatter(count, meshes, small, big, sink, tilt, tints):
        """rải vật nằm bẹt, nhỏ nhiều to ít, chìm một phần trong cát"""
        for x, y in spots(count, chance):
            size = small + (big - small) * rng.random() ** 2.2
            tile.put(meshes[rng.integers(len(meshes))], x, y, sample(height, x, y)[0] + size * sink, rng.uniform((-tilt, -tilt, 0), (tilt, tilt, TAU)), size, tints[rng.integers(len(tints))])

    scatter(3000, shards, .004, .020, .05, .45, ivory)
    scatter(700, stones, .002, .006, .0, .5, ivory)
    scatter(1500, bits, .004, .022, .0, .6, ivory)
    scatter(60, shells, .005, .011, .1, 1.5, [lin(c) for c in ('d8c3a0', 'a8865f', 'efe5d0')])
    tints = [*ivory, *CORAL_TINTS[:4], lin('bd9a8d')]
    for x, y in spots(1000, chance):
        size = .009 + .030 * rng.random() ** 2
        yaw = rng.uniform(0, TAU)
        z, pitch = lay(height, x, y, yaw, size / 2, length)
        tile.put(sticks[rng.integers(10)], x, y, z + size * .02, (rng.uniform(0, TAU), pitch, yaw), size, tints[rng.integers(len(tints))])
    return dict(ao=.12, mean=(180, 167, 145), height=(.42, .18), normal=1.)
