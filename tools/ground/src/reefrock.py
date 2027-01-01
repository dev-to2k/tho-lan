"""Đá nền rạn: viên đá cạnh vỡ to nhỏ cắm trong nền vôi lẫn bùn, khe nứt tối quanh viên, mảng tảo vỏ hồng tím"""
from pieces import *

LENGTH = 1 / .72  # bề ngang thật của ô, mét; khớp tỉ lệ trong src/world/terrain.ts
SIZE = 1024
PALETTE = ('bfae8f', 'cdc0a7', 'a89a7e', 'bda38f', 'a98f83', 'b5ab98', '94886a')


def shifted(field, seed):
    """dời và xoay một ô nhiễu có sẵn thành ô khác, đỡ phải tính lại; vẫn lặp kín"""
    r = np.random.default_rng(seed)
    return np.rot90(np.roll(field, tuple(r.integers(0, N, 2)), (0, 1)), r.integers(1, 4))


def stones(x, y, count, seed, keep, size):
    """viên đá đa giác, mỗi viên một hình, một độ nghiêng. Trả về độ sâu tính từ mép vào (0 ở ngoài), số thứ tự, độ nghiêng; đơn vị mét"""
    _, cell, points = worley(x, y, count, seed, 5)
    r = np.random.default_rng(seed + 1)
    sides = 7
    angle = (np.arange(sides) + r.uniform(-.38, .38, (count, sides))) / sides * TAU + r.uniform(0, TAU, (count, 1))
    wide = size * np.exp(r.normal(0, .46, (count, 1))) * (r.random((count, 1)) < keep)
    reach = wide * r.uniform(.62, 1.15, (count, sides)) - 1e-3
    lean = r.normal(0, .24, (count, 2))
    best, who, slope = np.full(x.shape, -1., np.float32), np.zeros(x.shape, int), np.zeros(x.shape, np.float32)
    for k in range(5):
        i = cell[..., k]
        px, py = ((x - points[i, 0] + .5) % 1 - .5) * LENGTH, ((y - points[i, 1] + .5) % 1 - .5) * LENGTH
        inside = np.full(x.shape, 9., np.float32)
        for s in range(sides):
            inside = np.minimum(inside, reach[i, s] - px * np.cos(angle[i, s]) - py * np.sin(angle[i, s]))
        win = inside > best
        best, who = np.where(win, inside, best), np.where(win, i, who)
        slope = np.where(win, px * lean[i, 0] + py * lean[i, 1], slope)
    return np.maximum(best, 0), who, slope


def cracks(seed, freq, width):
    """đường nứt ngoằn ngoèo: chỗ nhiễu đi ngang qua mức giữa"""
    field = fbm(N, freq, 7, seed, .56)
    gy, gx = np.gradient(field)
    return step(width, width * .25, np.abs(field - np.median(field)) / (np.hypot(gx, gy) + .25 * np.hypot(gx, gy).mean()) * LENGTH / N)


def build(tile):
    wide, patch, fine = ragged(4, 85), ragged(11, 63), ragged(34, 62)
    bend = fbm(N, 10, 6, 51, .6) - .5
    worn = ndi.gaussian_filter(patch, 7, mode='wrap')                          # mép đá mòn tròn, không răng cưa
    wx, wy = X + .075 * bend + .0024 * worn + .0004 * patch, Y + .075 * shifted(bend, 1) + .0024 * shifted(worn, 2) + .0004 * shifted(patch, 2)
    height = .010 * shifted(wide, 6) + .0050 * shifted(worn, 9) + .0012 * shifted(patch, 9) + .0007 * fine
    stone_color, stone = np.zeros((N, N, 3), np.float32), np.zeros((N, N), np.float32)
    gap, stone_top = np.zeros((N, N), np.float32), np.zeros((N, N), np.float32)
    bases = np.stack([lin(c) for c in PALETTE])
    for count, seed, keep, size, tall in ((34, 5, .75, .098, .046), (170, 9, .85, .038, .024), (1000, 7, .75, .0150, .011), (5200, 13, .6, .0062, .0046)):
        deep, who, lean = stones(wx, wy, count, seed, keep, size)
        r = np.random.default_rng(seed + 2)
        if count > 15:                                                                  # viên nhỏ nằm trong khe, chỉ vài viên leo lên mặt phiến
            deep = np.where((stone_top < .25) | (r.random(count) < .45)[who], deep, 0)
        on = step(.0002, .0011, deep)
        stone_top = np.where(on > 0, step(0, .010, deep) * (count < 200), stone_top)
        bury = r.uniform(.25, 1, count)[who]                                            # viên lộ nhiều, viên chôn gần hết
        edge = min(size * .36, .020)
        rise = tall * bury * (1 - np.exp(-deep / edge)) + lean * bury + .10 * tall * (.35 * shifted(patch, seed) + 1.3 * shifted(wide, seed)) * step(0, edge, deep)
        around = ndi.gaussian_filter(on, 1.6 + min(size, .11) * 90, mode='wrap')
        ditch = np.clip(around * 2.2, 0, 1) * (1 - on) * step(-.5, 1.2, shifted(patch, seed + 1) + .5 * shifted(wide, seed + 1))   # rãnh tối ôm quanh viên, chỗ bị bùn lấp
        floor = ndi.gaussian_filter(height, 3 + min(size, .09) * 260, mode='wrap')
        height = np.where(on > 0, height * (1 - on) + on * (.55 * floor + .45 * height + rise), height) - .010 * ditch * (tall / .024)
        gap = np.maximum(gap * (1 - on), ditch)
        tone = bases[r.integers(0, len(bases), count)] * r.uniform(.72, 1.22, (count, 1))
        clean = on * np.clip(r.uniform(.05, 1.05, count)[who] + .34 * shifted(patch, seed + 3) + .20 * shifted(fine, seed), 0, 1)   # tảo phủ nhiều ít
        stone_color = mix(stone_color, tone[who], on)
        stone = stone * (1 - on) + clean
    split = cracks(31, 3, .0042) * step(.0, 1.1, shifted(patch, 21) + .4 * shifted(wide, 12))   # ít mà rõ, đứt quãng
    px, py = X + .03 * bend + .0013 * patch, Y + .03 * shifted(bend, 1) + .0013 * shifted(patch, 2)
    pits = np.maximum(holes(px, py, 900, 71, .16, .36), holes(px, py, 6000, 73, .36, .46)) * step(-.5, .6, shifted(patch, 4))
    height = height - .0065 * split - .0045 * pits

    mud = mix(np.broadcast_to(lin('756a45'), (N, N, 3)), lin('514829'), step(-.7, 1.1, shifted(fine, 12) + .5 * shifted(patch, 13)))
    mud = mix(mud, lin('8b8068'), step(-.1, 1.0, shifted(wide, 14) + .35 * shifted(fine, 3)) * .6)            # vôi xám trơ
    mud = mix(mud, lin('8f8468'), step(.2, 1.4, shifted(patch, 16) + .4 * fine) * .6)
    color = mix(mud, stone_color, stone * .92)
    near_gap = ndi.gaussian_filter(gap, 26, mode='wrap')
    near_gap = near_gap / near_gap.max()
    moss = step(-.15, .75, .75 * shifted(patch, 41) + .45 * shifted(fine, 42) + 1.5 * near_gap - .35 * relief(height, 22))   # rêu bò từ khe lên, phủ nửa mặt phiến
    weed = mix(np.broadcast_to(lin('6f6a3e'), (N, N, 3)), lin('46431f'), step(-.8, .9, shifted(fine, 43)))
    color = mix(color, weed, moss * .72)
    height = height + .0016 * moss
    crumbs = np.maximum(holes(wx, wy, 2600, 81, .55, .55), holes(wx, wy, 9000, 83, .55, .5)) * step(-1.1, .2, shifted(patch, 45))   # vụn đá vãi trên mặt phiến
    color = mix(color, bases[np.random.default_rng(46).integers(0, len(bases), 9000)][worley(wx, wy, 9000, 83)[1][..., 0]] * 1.15, crumbs * .75)
    height = height + .0042 * crumbs
    rosy = .55 * shifted(wide, 8) + .60 * shifted(patch, 8) + .30 * shifted(fine, 9) + 1.3 * near_gap
    crust = step(.45, 1.5, rosy) * (1 - pits) * (1 - .55 * gap)                                              # tảo vỏ hồng tím phủ cả viên lẫn nền
    tint = mix(np.broadcast_to(lin('93706a'), (N, N, 3)), lin('776468'), step(-.8, .8, shifted(patch, 24)))
    color = mix(color, tint * (.65 + .9 * (color.mean(-1) / color.mean())[..., None] * .5), crust * (.66 + .25 * step(-1, 1, shifted(fine, 16))))
    sponge = step(2.0, 2.4, shifted(patch, 10) + .35 * shifted(fine, 10))
    color = mix(color, lin('94694a'), sponge * .5)
    lime = step(.55, 1.5, shifted(patch, 30) + .5 * shifted(fine, 31)) * (1 - pits) * (1 - gap)          # chỗ trơ vôi trắng, tảo bị gặm
    color = mix(color, lin('d6cbb4'), lime * .55)
    chips = holes(wx, wy, 9000, 77, .35, .45) * step(.3, 1.1, shifted(patch, 11))
    color = mix(color, lin('dcd4c2'), chips * .6)
    height = height + .0010 * crust + .0012 * sponge + .0012 * chips
    color = color * np.exp(np.clip(.16 * relief(height, 4) + .20 * relief(height, 22), -1.0, .34))[..., None]
    color = color * (1 - .62 * np.clip(gap * .95 + split + pits * .7, 0, 1))[..., None]                       # khe tối
    grit = fbm(N, 220, 3, 8, .8)
    color = color * (.70 + .60 * grit[..., None]) * np.exp(.10 * shifted(fine, 20))[..., None]
    rough = np.clip(.92 - .10 * crust - .12 * sponge - .06 * stone, 0, 1)
    tile.ground(height, 1400, color, rough, .6 * grit + .4 * np.random.default_rng(3).random((N, N)).astype(np.float32), .0008)
    grow(tile, height, LENGTH, dict(lumps=stone, pits=pits), tufts=700, tubes=12, cones=22, balls=12)
    return dict(ao=.012, mean=(117, 105, 86), height=(.56, .20), normal=1.0)
