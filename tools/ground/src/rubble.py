"""Nền vụn san hô: nhiều lớp cành gãy tựa lên nhau, chừa khe tối thật ở giữa"""
from pieces import *

LENGTH = 1 / .756  # bề ngang thật của ô, mét; khớp tỉ lệ trong src/world/terrain.ts
SIZE = 1024
PORE = .0042  # khoảng cách hai lỗ san hô, mét

BONE = [lin(c) for c in ('cbc2b0', 'c4b9a5', 'd2cabb')]
CREAM = [lin(c) for c in ('c2b498', 'b5a68a', 'c9bda3')]
GREY = [lin(c) for c in ('a39c8f', '8d877b', 'b4ac9e')]
CRUST = [lin(c) for c in ('b39c92', 'a28b84', 'bda79c')]  # tảo vỏ
ALGAE = [lin(c) for c in ('877b5f', '736a52', '978c70')]  # tảo nâu
COATS = [BONE, CREAM, GREY, CRUST, ALGAE]
SHARE = [.22, .27, .24, .11, .16]


def stick(seed):
    """cành gãy dài 1 đơn vị: gốc gãy cụt, ngọn tròn, mấu và nhánh cụt xoè gần như nằm ngang"""
    r = np.random.default_rng(seed)
    t = np.linspace(0, 1, 30)
    bend = r.uniform(-.13, .13, 2)
    wave = bend[0] * np.sin(t * 3.1) + .02 * np.sin(t * 8 + seed)
    path = np.stack([t - .5, wave, .5 * bend[1] * np.sin(t * 2.8)], -1)
    thick = r.uniform(.085, .145)
    swell = 1 + .09 * np.sin(t * r.uniform(7, 13) + seed) + .05 * np.sin(t * 29 + seed)
    tip = np.sqrt(np.clip(1 - ((t - .9) / .1) ** 2, .04, 1))
    shape = np.where(t > .9, tip, 1) * np.where(t < .02, .78, 1)
    phase = r.uniform(0, TAU, 4)

    def worn(a, v):
        rough = .07 * np.sin(a * 2 + v * 9 + phase[0]) + .06 * np.sin(a * 3 - v * 21 + phase[1])
        return 1 + rough + .05 * np.sin(a * 5 + v * 37 + phase[2]) + .04 * np.sin(a * 4 - v * 58 + phase[3])

    parts = [tube(path, thick * (1.1 - .38 * t) * swell * shape, 16, worn)]
    for _ in range(r.integers(0, 4)):
        k = r.integers(5, 24)
        angle = r.choice((0, np.pi)) + r.uniform(-.6, .6)
        out = np.array([r.uniform(.3, .9), np.cos(angle), np.sin(angle)]) * r.uniform(.13, .30)
        s = np.linspace(0, 1, 9)
        arm = path[k] + out * s[:, None] + np.array([.07, 0, 0]) * s[:, None] ** 2
        parts.append(tube(arm, thick * r.uniform(.6, .85) * np.array([1, 1, .97, .95, .92, .88, .78, .6, .25]), 12, worn))
    return make_mesh(f'canh_{seed}', *join(parts))


def weather(material):
    """bám bẩn loang lổ theo từng mẩu, khe kẹt giữa các mẩu tối hẳn"""
    tree = material.node_tree
    links, nodes = tree.links, tree.nodes
    target = next(n for n in nodes if n.type == 'BSDF_DIFFUSE').inputs['Color']
    clean = target.links[0].from_socket
    info, coords = nodes.new('ShaderNodeObjectInfo'), nodes.new('ShaderNodeTexCoord')
    shift = nodes.new('ShaderNodeVectorMath')  # lệch theo màu: bản sao ở mép đối diện vẫn giống hệt
    shift.operation = 'MULTIPLY_ADD'
    shift.inputs[1].default_value = (90, 130, 170)
    links.new(info.outputs['Color'], shift.inputs[0])
    links.new(coords.outputs['Object'], shift.inputs[2])
    stain = nodes.new('ShaderNodeTexNoise')
    stain.inputs['Scale'].default_value, stain.inputs['Detail'].default_value = 3.5, 6
    stain.inputs['Roughness'].default_value = .68
    links.new(shift.outputs[0], stain.inputs['Vector'])
    amount = nodes.new('ShaderNodeMapRange')
    amount.inputs['From Min'].default_value, amount.inputs['From Max'].default_value = .42, .66
    amount.inputs['To Max'].default_value = .72
    links.new(stain.outputs[0], amount.inputs[0])
    dirty = nodes.new('ShaderNodeMixRGB')
    dirty.inputs[2].default_value = (*lin('675d48'), 1)
    links.new(amount.outputs[0], dirty.inputs[0])
    links.new(clean, dirty.inputs[1])
    gap = nodes.new('ShaderNodeAmbientOcclusion')
    gap.samples = 1
    gap.inputs['Distance'].default_value = .045
    links.new(dirty.outputs[0], gap.inputs['Color'])
    deep = nodes.new('ShaderNodeVectorMath')  # nhân bóng kẽ thêm lần nữa cho khe sâu hẳn
    deep.operation = 'SCALE'
    links.new(gap.outputs['Color'], deep.inputs[0])
    links.new(gap.outputs['AO'], deep.inputs['Scale'])
    links.new(deep.outputs[0], target)
    return material


def build(tile):
    length = LENGTH
    height = .022 * (fbm(N, 4, 4, 1) - .5) + .003 * (fbm(N, 60, 4, 2) - .5)
    grit = fbm(N, 200, 3, 8)
    grain = np.random.default_rng(7).random((N, N)).astype(np.float32)
    color = mix(np.broadcast_to(lin('6b604b'), (N, N, 3)), lin('3f392c'), fbm(N, 14, 4, 4)) * (.5 + grit[..., None])
    tile.ground(height, 700, color, np.full((N, N), .92), .5 * grain + .5 * grit, .002)
    piled = height[::4, ::4].copy()

    def coat(name, size):
        return weather(piece_material(name, .86, 5, .2, .0017, cells=size / PORE))

    bits = kinds(shell_bit, 10, weather(piece_material('vo', .6, 9, .2, .0003)))
    stones = kinds(pebble, 12, coat('cuc', .03), rough=.4, flat=.7)
    for x, y in rng.random((6500, 2)):  # sạn lót đáy
        wide = .003 + .007 * rng.random() ** 2
        shades = COATS[rng.integers(3)]
        tile.put(stones[rng.integers(12)], x, y, sample(height, x, y)[0] + wide * .2, rng.uniform(0, TAU, 3), wide, shades[rng.integers(3)] * rng.uniform(.35, .8))
    # mỗi lớp: số mẩu, dài từ, dài tới, độ sáng (lớp dưới sẫm vì phủ cặn)
    layers = [(3000, .022, .050, .46), (1100, .050, .090, .58), (330, .090, .145, .80),
              (850, .045, .085, 1), (150, .095, .150, .95), (1000, .020, .045, 1.05)]
    for index, (count, low, high, bright) in enumerate(layers):
        sticks = kinds(lambda seed: stick(seed + index * 50), 18, coat(f'canh_{index}', (low + high) / 2))
        for x, y in rng.random((count, 2)):
            size = low + (high - low) * rng.random() ** 1.5
            yaw, pick = rng.uniform(0, TAU), rng.random()
            shades = COATS[rng.choice(5, p=SHARE)]
            tint = shades[rng.integers(3)] * rng.uniform(.74, 1.04) * bright
            if pick < .86:
                z, pitch = lay(piled, x, y, yaw, size / 2, length)
                radius = size * .1
                roll = rng.choice((0, np.pi)) + rng.uniform(-.5, .5)
                tile.put(sticks[rng.integers(18)], x, y, z + radius * .8, (roll, np.clip(pitch, -.5, .5), yaw), size, tint)
                stamp(piled, x, y, yaw, size * .44, radius, z + radius * 1.7, length)
                continue
            z = sample(piled, x, y)[0]
            if pick < .91:
                wide = rng.uniform(.012, .026)
                tile.put(bits[rng.integers(10)], x, y, z + wide * .1, rng.uniform((-.5, -.5, 0), (.5, .5, TAU)), wide, tint)
                continue
            wide = min(size * .24, .022)
            tile.put(stones[rng.integers(12)], x, y, z + wide * .4, rng.uniform((-.4, -.4, 0), (.4, .4, TAU)), wide, tint)
            stamp(piled, x, y, 0, 0, wide * .85, z + wide, length)
    return dict(ao=.05, mean=(132, 117, 99), height=(.40, .24), normal=.9)
