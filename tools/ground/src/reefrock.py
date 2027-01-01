"""Đá vôi san hô chết: cục to nhỏ gắn vào nhau, rỗ, chỗ trơ trắng xám, chỗ tảo sợi và tảo vỏ phủ"""
from pieces import *

LENGTH = 1 / .72  # bề ngang thật của ô, mét; khớp tỉ lệ trong src/world/terrain.ts
SIZE = 1024


def shifted(field, seed):
    """dời và xoay một ô nhiễu có sẵn thành ô khác, đỡ phải tính lại; vẫn lặp kín"""
    r = np.random.default_rng(seed)
    return np.rot90(np.roll(field, tuple(r.integers(0, N, 2)), (0, 1)), r.integers(1, 4))


def per_stone(cell, count, seed):
    """mỗi cục đá một số ngẫu nhiên, độ lệch chuẩn bằng 1"""
    return np.random.default_rng(seed).normal(0, 1, count)[cell]


def build(tile):
    length = LENGTH
    wide_noise, patch, fine = ragged(5, 85), ragged(11, 63), ragged(30, 62)   # wide_noise trùng chỗ grow() trồng tảo sợi
    bend = fbm(N, 9, 5, 51, .55) - .5                                         # méo vừa phải, mạnh quá thì đá thành lông
    wx, wy = X + .07 * bend + .0028 * patch, Y + .07 * shifted(bend, 1) + .0028 * shifted(patch, 2)
    stone, stone_gap = facets(wx, wy, 85, 5, .20, .020, length)               # cục san hô chết gắn vào nhau
    chunk, chunk_gap = facets(wx, wy, 420, 9, .24, .010, length)
    crumb, crumb_gap = facets(wx, wy, 2600, 7, .25, .004, length)
    cell = worley(wx, wy, 85, 5)[1][..., 0]
    seam = step(.10, 0, stone_gap + .02 * shifted(fine, 2))                    # khe giữa các cục, đứt quãng
    round_off = lambda gap, wide: np.sqrt(step(0, wide, gap))
    show = step(.1, 1.3, shifted(wide_noise, 3) + .5 * shifted(patch, 3))                                   # chỗ thấy cục rõ, chỗ bị bồi lấp
    lumps = 1 - (.22 + .50 * show) * (1 - round_off(stone_gap, .32))
    clump = step(-.1, .9, shifted(patch, 4))                                  # lỗ rỗ mọc thành đám
    pits = np.maximum(holes(wx, wy, 900, 71, .30, .40), holes(wx, wy, 4200, 73, .55, .46)) * clump
    pores = holes(wx, wy, 15000, 75, .6, .5) * step(-.4, .5, shifted(patch, 5))
    height = (stone + .014) * lumps + (chunk + .008) * (1 - (.25 + .45 * show) * (1 - round_off(chunk_gap, .35))) + (crumb + .003) * round_off(crumb_gap, .5) * .7
    seam = seam * show
    height += .0050 * shifted(wide_noise, 6) + .0042 * patch + .0019 * fine - .009 * pits - .0022 * pores - .004 * seam

    rise = relief(height, 22)
    cover = .50 * per_stone(cell, 85, 21) + .80 * shifted(patch, 7) + .30 * rise         # cao: đá trơ, thấp: tảo phủ
    bare = step(.15, .75, cover + .25 * fine) * (1 - pits)
    pink = .45 * per_stone(cell, 85, 22) + .95 * shifted(patch, 8) + .25 * shifted(fine, 9)
    crust = step(.85, 1.6, pink) * (1 - pits)                                          # tảo vỏ, mép dày lên
    rim = np.exp(-((pink - 1.05) / .14) ** 2) * (1 - pits)
    sponge = step(1.75, 2.1, shifted(patch, 10) + .45 * shifted(fine, 10))
    chips = holes(wx, wy, 9000, 77, .5, .6) * step(.0, .9, shifted(patch, 11)) * (1 - pits)   # vụn vôi trắng dính trên mặt
    height += .0012 * crust + .0009 * rim + .0016 * sponge + .0016 * chips

    weed = mix(np.broadcast_to(lin('7f7452'), (N, N, 3)), lin('565137'), step(-.6, 1.2, shifted(fine, 12) + .5 * shifted(patch, 13)))
    weed = mix(weed, lin('93806a'), step(-.2, 1.3, shifted(patch, 14)) * .75)               # tảo lẫn bùn mịn
    stone_color = mix(np.broadcast_to(lin('9c917b'), (N, N, 3)), lin('d6ccb8'), step(-.6, 1.1, shifted(fine, 15) + .6 * rise))
    stone_color = mix(stone_color, lin('b99a8c'), step(-.3, 1.5, shifted(patch, 18) + .4 * shifted(fine, 19)) * .55)   # đá ngả hồng đất
    color = mix(weed, stone_color, bare * (.80 + .12 * step(-.5, .5, shifted(patch, 17))))
    color = mix(color, lin('93706f'), crust * (.40 + .35 * step(-1, 1, shifted(fine, 16))))
    color = mix(color, lin('c9aaa3'), rim * .40)
    color = mix(color, lin('a5643f'), sponge * .55)
    color = mix(color, lin('dad2c0'), chips * .4)
    rust = holes(wx, wy, 7000, 79, .5, .6) * step(.5, 1.4, shifted(patch, 20))             # đốm bọt biển li ti
    color = mix(color, lin('a5643f'), rust * .6)
    color = color * np.exp(np.clip(.20 * relief(height, 5) + .10 * rise, -1.1, .26))[..., None]   # khe tối vì bùn, gờ mòn sáng
    color = mix(color, lin('332e22'), np.clip(pits * .6 + pores * .4 + seam * .4, 0, 1))
    grit = fbm(N, 220, 3, 8, .8)
    color = color * (.58 + .84 * grit[..., None])
    rough = np.clip(.90 - .12 * crust - .14 * sponge, 0, 1)
    tile.ground(height, 1400, color, rough, .6 * grit + .4 * np.random.default_rng(3).random((N, N)).astype(np.float32), .0012)
    grow(tile, height, length, dict(lumps=bare, pits=pits), tufts=1300, tubes=26, cones=34, balls=12)
    return dict(ao=.025, mean=(118, 106, 87), height=(.56, .18), normal=.54)
