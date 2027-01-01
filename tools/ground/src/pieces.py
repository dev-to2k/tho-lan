"""Thư viện vật rải (dựng bằng mét), nhiễu cho đá và cách đặt vật, dùng chung cho mọi ô nền"""
from lib import *

N = 2048  # lưới tính màu và chi tiết mịn
X, Y = pixel_grid(N)
rng = np.random.default_rng(11)


# ---------- thư viện vật rải, dựng bằng mét ----------
def branch(seed, stub=True):
    """mẩu san hô cành gãy đã mòn, dài khoảng 1 đơn vị"""
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, 9)
    bend = r.uniform(-.16, .16, 2)
    path = np.stack([t - .5, bend[0] * np.sin(t * 3) + .03 * np.sin(t * 9 + seed), bend[1] * np.sin(t * 2.6)], -1)
    thick = r.uniform(.085, .15)
    radii = thick * (1.1 - .45 * t) * np.array([.55, .92, 1, 1, 1, 1, .98, .85, .5])
    worn = lambda a, v: 1 + .10 * np.sin(a * 2 + v * 7 + seed) + .07 * np.sin(a * 5 + v * 23 + seed * 2) + .05 * np.sin(a * 3 - v * 41)
    parts = [tube(path, radii, 12, worn)]
    for _ in range(r.integers(0, 3) if stub else 0):
        k = r.integers(2, 7)
        angle = r.uniform(0, TAU)
        out = np.array([.55, np.cos(angle), np.sin(angle) * .7]) * r.uniform(.16, .34)
        s = np.linspace(0, 1, 5)[:, None]
        parts.append(tube(path[k] + out * s, thick * .72 * np.array([1, .95, .88, .75, .4]), 9, worn))
    return make_mesh(f'canh_{seed}', *join(parts))


def shell_bit(seed):
    """mảnh vỏ hai mảnh, cong, có gờ tia, mép vỡ"""
    r = np.random.default_rng(seed)
    rows, cols = 9, 15
    spread = r.uniform(.5, 1.25)
    a = np.linspace(-spread, spread, cols)
    edge = 1 - .25 * np.abs(a / spread) ** 2.5 - .22 * r.random() * (np.sin(a * 7 + seed) > .3) - .05 * r.random(cols)
    v, u = np.meshgrid(np.linspace(.02, 1, rows), np.arange(cols), indexing='ij')
    radius = v * edge[u]
    x, y = radius * np.sin(a[u]), radius * np.cos(a[u]) - .5
    dome = .34 * (1 - (v - .25) ** 2 * 1.25) * np.cos(a[u] * .9) + .018 * np.cos(a[u] * 26) * v
    top = np.stack([x, y, dome], -1).reshape(-1, 3)
    low = np.stack([x, y, dome - .05], -1).reshape(-1, 3)
    i, j = np.meshgrid(np.arange(rows - 1), np.arange(cols - 1), indexing='ij')
    i, j = i.ravel(), j.ravel()
    quad = np.stack([i * cols + j, (i + 1) * cols + j, (i + 1) * cols + j + 1, i * cols + j + 1], -1)
    return make_mesh(f'vo_{seed}', np.concatenate([top, low]), np.concatenate([quad, quad[:, ::-1] + rows * cols]))


def snail(seed):
    """ốc xoắn nhỏ"""
    t = np.linspace(0, 1, 46)
    turn = t * TAU * 4.3
    size = .30 * (1 - t) ** 1.25 + .012
    path = np.stack([np.cos(turn) * size * .8, np.sin(turn) * size * .8, t ** .85 * 1.05], -1)
    return make_mesh(f'oc_{seed}', *tube(path, size * .95, 8))


def pebble(seed, rough=.22, flat=.6):
    return make_mesh(f'soi_{seed}', *blob(3, seed, rough, (1, .78, flat)))


def worm_tube(seed):
    """ống giun vôi bò ngoằn ngoèo trên đá"""
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, 26)
    heading = np.cumsum(r.normal(0, .36, 26))
    path = np.stack([np.cumsum(np.cos(heading)), np.cumsum(np.sin(heading)), np.zeros(26)], -1) / 22
    path[:, 2] = .015 + .12 * step(.75, 1, t)
    rings = lambda a, v: 1 + .10 * np.sin(v * 150)
    return make_mesh(f'giun_{seed}', *tube(path, .042 * (.45 + .6 * t), 9, rings))


def barnacle(seed):
    """con hà: nón cụt có khía, lỗ lõm ở đỉnh"""
    sides = 24
    a = np.arange(sides) / sides * TAU
    ridge = 1 + .13 * np.abs(np.sin(a * 3 + seed)) + .05 * np.sin(a * 11 + seed)
    rings = [(1.02, 0), (.9, .22), (.72, .5), (.52, .74), (.42, .78), (.34, .6), (.16, .42), (.01, .40)]
    verts = np.concatenate([np.stack([np.cos(a) * r * ridge, np.sin(a) * r * ridge, np.full(sides, h)], -1) for r, h in rings])
    i, j = np.meshgrid(np.arange(len(rings) - 1), np.arange(sides), indexing='ij')
    i, j = i.ravel(), j.ravel()
    k = (j + 1) % sides
    return make_mesh(f'ha_{seed}', verts, np.stack([i * sides + j, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + j], -1))


def turf(seed):
    """búi tảo sợi thấp: nhiều sợi cong mảnh"""
    r = np.random.default_rng(seed)
    parts = []
    for _ in range(26):
        a, lean = r.uniform(0, TAU), r.uniform(.2, 1.1)
        root = r.normal(0, .34, 2)
        s = np.linspace(0, 1, 5)
        way = np.stack([root[0] + np.cos(a) * lean * s ** 1.5, root[1] + np.sin(a) * lean * s ** 1.5, .75 * r.uniform(.5, 1.1) * s], -1)
        parts.append(tube(way, .045 * np.array([1, .95, .8, .6, .25]), 4))
    return make_mesh(f'tao_{seed}', *join(parts))


def kinds(make, count, material, **options):
    meshes = [make(seed + 1, **options) for seed in range(count)]
    for mesh in meshes:
        mesh.materials.append(material)
    return meshes


def spots(count, chance):
    """điểm ngẫu nhiên, dày theo bản đồ chance"""
    at = rng.random((count * 12, 2))
    keep = rng.random(len(at)) < sample(chance, at[:, 0], at[:, 1])
    return at[keep][:count]


def lay(height, x, y, yaw, half, length):
    """đặt vật dài nằm tựa lên mặt đang có: hai đầu chạm mặt"""
    dx, dy = np.cos(yaw) * half / length, np.sin(yaw) * half / length
    a, b = sample(height, x - dx * .7, y - dy * .7)[0], sample(height, x + dx * .7, y + dy * .7)[0]
    middle = sample(height, x, y)[0]
    return max((a + b) / 2, middle), np.arctan2(a - b, 1.4 * half)


def stamp(height, x, y, yaw, half, radius, top, length):
    """ghi vật vừa đặt vào bản đồ cao để vật sau chồng lên"""
    n = height.shape[0]
    reach = int((half + radius) / length * n) + 1
    ix, iy = np.meshgrid(np.arange(-reach, reach + 1), np.arange(-reach, reach + 1))
    px, py = ix / n * length, iy / n * length
    along = np.clip(px * np.cos(yaw) + py * np.sin(yaw), -half, half)
    away = np.hypot(px - along * np.cos(yaw), py - along * np.sin(yaw))
    inside = away < radius
    rise = top - radius + np.sqrt(np.clip(radius ** 2 - away ** 2, 0, None))
    row, col = (int(y * n) + iy[inside]) % n, (int(x * n) + ix[inside]) % n
    height[row, col] = np.maximum(height[row, col], rise[inside])


CORAL_TINTS = [lin(c) for c in ('d8d0be', 'cfc4ae', 'e6dfd0', 'b9a98c', 'c79f9a', 'b9848c', '9d8f70', '8a7f63')]


# ---------- đá ----------
def facets(x, y, count, seed, lean, step_height, length):
    """mặt vỡ: mỗi mảnh là một mặt phẳng nghiêng riêng. Trả về độ cao và khoảng cách tới đường nứt"""
    dist, cell, points = worley(x, y, count, seed)
    r = np.random.default_rng(seed + 1)
    first = cell[..., 0]
    px, py = (x - points[first, 0] + .5) % 1 - .5, (y - points[first, 1] + .5) % 1 - .5
    tilt = r.normal(0, lean, (count, 2))
    return (px * tilt[first, 0] + py * tilt[first, 1]) * length + r.random(count)[first] * step_height, dist[..., 1] - dist[..., 0]


def ragged(freq, seed):
    """nhiễu nhiều tầng, gồ ghề tới từng milimet: mép mảng bám ra răng cưa chứ không tròn trịa"""
    field = warp(fbm(N, freq, 8, seed, .68), .05 * (fbm(N, freq * 2, 5, seed + 40) - .5), .05 * (fbm(N, freq * 2, 5, seed + 41) - .5))
    return (field - field.mean()) / field.std()


def holes(x, y, count, seed, keep, size):
    """lỗ rỗ cỡ to nhỏ khác nhau, mọc thành đám"""
    dist, cell, _ = worley(x, y, count, seed)
    r = np.random.default_rng(seed + 1)
    wide = (size * (.35 + .9 * r.random(count) ** 2))[cell[..., 0]]
    return step(1, .35, dist[..., 0] / wide) * (r.random(count) < keep)[cell[..., 0]]


def grow(tile, height, length, mask, tufts, tubes, cones, balls):
    """vật bám thật trên đá"""
    high = np.clip(mask['lumps'] * 1.2 - mask['pits'], 0, 1)
    furry = step(0, 1, ragged(5, 85)) * (1 - mask['pits'])
    green = kinds(turf, 8, piece_material('tao', .8, 3, .35, .0003))
    for x, y in spots(tufts, furry):
        size = rng.uniform(.004, .011)
        tile.put(green[rng.integers(8)], x, y, sample(height, x, y)[0] - size * .1, (rng.uniform(-.3, .3), rng.uniform(-.3, .3), rng.uniform(0, TAU)), size,
                 lin(['8c7f4f', '736a3e', '9a8a5c', '6a6a45'][rng.integers(4)]))
    worms = kinds(worm_tube, 6, piece_material('giun', .7, 8, .2, .0003))
    for x, y in spots(tubes, high):
        size = rng.uniform(.025, .060)
        tile.put(worms[rng.integers(6)], x, y, sample(height, x, y)[0] + size * .02, (0, 0, rng.uniform(0, TAU)), size, lin(['ddd3c0', 'cbb9a4'][rng.integers(2)]))
    hats = kinds(barnacle, 5, piece_material('ha', .7, 3, .25, .0004))
    for x, y in spots(cones, high * step(.52, .60, fbm(N, 5, 3, 61))):
        size = rng.uniform(.0035, .0085)
        tile.put(hats[rng.integers(5)], x, y, sample(height, x, y)[0] - size * .1, (rng.uniform(-.2, .2), rng.uniform(-.2, .2), rng.uniform(0, TAU)), size, lin(['d9d0bf', 'bfb19b', 'c7a7a0'][rng.integers(3)]))
    lumps = kinds(pebble, 6, piece_material('hai_mien', .6, 5, .25, .0010, cells=9), rough=.35, flat=.55)
    for x, y in spots(balls, 1 - high * .8):
        size = .003 + .009 * rng.random() ** 2
        tile.put(lumps[rng.integers(6)], x, y, sample(height, x, y)[0], (0, 0, rng.uniform(0, TAU)), size, lin(['c0703e', 'b98d3c', '9a5f86', 'c9a98f', '8f8a58'][rng.integers(5)]))
