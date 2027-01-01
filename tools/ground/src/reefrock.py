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


def domes(x, y, count, seed, flat, length):
    """cục lồi tròn to nhỏ khác nhau, chồng lấn, không có vách hay hướng riêng; cao tính bằng mét"""
    dist, cell, _ = worley(x, y, count, seed, 4)
    wide = np.random.default_rng(seed + 1).uniform(.45, 1.15, count)[cell]
    return (wide * np.clip(1 - (dist / wide) ** 2, 0, 1)).max(-1) * length / count ** .5 * flat


def build(tile):
    length = LENGTH
    wide_noise, patch, fine = ragged(5, 85), ragged(11, 63), ragged(30, 62)   # wide_noise trùng chỗ grow() trồng tảo sợi
    bend = fbm(N, 9, 5, 51, .55) - .5                                         # méo vừa phải, mạnh quá thì đá thành lông
    wx, wy = X + .07 * bend + .0016 * patch, Y + .07 * shifted(bend, 1) + .0016 * shifted(patch, 2)
    big = domes(wx, wy, 70, 5, .50, length)                                   # san hô khối cũ đã mòn
    knob = domes(wx, wy, 520, 9, .46, length) * step(-.9, 1., shifted(patch, 3))
    nub = domes(wx, wy, 3600, 7, .26, length) * step(-.8, .9, shifted(wide_noise, 3) + .4 * shifted(patch, 2))   # cuội kết
    cell = worley(wx, wy, 70, 5)[1][..., 0]
    px, py = X + .03 * bend + .0013 * patch, Y + .03 * shifted(bend, 1) + .0013 * shifted(patch, 2)   # lỗ méo ít thôi
    clump = step(-.1, .9, shifted(patch, 4))                                  # lỗ rỗ mọc thành đám
    pits = np.maximum(holes(px, py, 1300, 71, .16, .34), holes(px, py, 5200, 73, .36, .44)) * clump
    pores = holes(px, py, 15000, 75, .6, .5) * step(-.4, .5, shifted(patch, 5))
    height = big + knob + nub + .0050 * shifted(wide_noise, 6) + .0024 * patch + .0010 * fine - .007 * pits - .0022 * pores

    rise = relief(height, 22)
    crease = step(.5, 2.2, -relief(big + knob, 9)) * (1 - .6 * step(0, 1.5, shifted(patch, 23)))   # kẽ giữa các cục, chỗ rõ chỗ lấp
    cover = .45 * shifted(wide_noise, 7) + .55 * shifted(patch, 7) + .45 * per_stone(cell, 70, 21) + .30 * rise   # mảng trơ 10-25 cm
    bare = step(.10, .80, cover + .25 * fine - .8 * crease) * (1 - pits)
    pink = .70 * shifted(wide_noise, 8) + .60 * shifted(patch, 8) + .25 * per_stone(cell, 70, 22) + .25 * shifted(fine, 9)
    crust = step(.85, 1.6, pink) * (1 - pits)                                          # tảo vỏ, mép dày lên
    rim = np.exp(-((pink - 1.05) / .14) ** 2) * (1 - pits)
    sponge = step(1.75, 2.1, shifted(patch, 10) + .45 * shifted(fine, 10))
    chips = holes(wx, wy, 9000, 77, .5, .6) * step(.0, .9, shifted(patch, 11)) * (1 - pits)   # vụn vôi trắng dính trên mặt
    height += .0012 * crust + .0009 * rim + .0016 * sponge + .0016 * chips

    weed = mix(np.broadcast_to(lin('7b714e'), (N, N, 3)), lin('4f4b32'), step(-.6, 1.2, shifted(fine, 12) + .5 * shifted(patch, 13)))
    weed = mix(weed, lin('857460'), step(-.2, 1.3, shifted(patch, 14)) * .75)               # tảo lẫn bùn mịn
    stone_color = mix(np.broadcast_to(lin('aa9f89'), (N, N, 3)), lin('ddd4c3'), step(-.9, 1.3, .5 * shifted(fine, 15) + .6 * rise + .7 * shifted(patch, 15)))
    stone_color = mix(stone_color, lin('cba99a'), step(-.3, 1.5, shifted(patch, 18) + .4 * shifted(fine, 19)) * .55)   # đá ngả hồng đất
    color = mix(weed, stone_color, bare * (.80 + .12 * step(-.5, .5, shifted(patch, 17))))
    color = mix(color, lin('a27c79'), crust * (.40 + .35 * step(-1, 1, shifted(fine, 16))))
    color = mix(color, lin('c9aaa3'), rim * .40)
    color = mix(color, lin('a5643f'), sponge * .55)
    color = mix(color, lin('dad2c0'), chips * .4)
    rust = holes(wx, wy, 7000, 79, .5, .6) * step(.5, 1.4, shifted(patch, 20))             # đốm bọt biển li ti
    color = mix(color, lin('a5643f'), rust * .6)
    color = color * np.exp(np.clip(.20 * relief(height, 5) + .20 * rise, -1.1, .30))[..., None]   # khe tối vì bùn, gờ mòn sáng
    color = mix(color, lin('332e22'), np.clip(pits * .45 + pores * .3 + crease * .45, 0, 1))
    grit = fbm(N, 220, 3, 8, .8)
    color = color * (.66 + .68 * grit[..., None])
    rough = np.clip(.90 - .12 * crust - .14 * sponge, 0, 1)
    tile.ground(height, 1400, color, rough, .6 * grit + .4 * np.random.default_rng(3).random((N, N)).astype(np.float32), .0012)
    grow(tile, height, length, dict(lumps=bare, pits=pits), tufts=1300, tubes=26, cones=34, balls=12)
    return dict(ao=.0055, mean=(118, 106, 87), height=(.56, .18), normal=.51)
