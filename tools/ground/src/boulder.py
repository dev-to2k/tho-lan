"""Đá tảng tròn của rạn, dựng bản chi tiết cao rồi lưu .blend: python boulder.py <ra.blend> [mức lưới 8|9]
Sau đó chạy xuat.py và tools/ground/boulder.cjs, xem tools/ground/README.md. Khung bao giữ như tảng cũ để chỗ đứng trong game không đổi."""
import sys
import bpy
import numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree

OUT, LEVEL = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 9
LOW, HIGH = np.array([-.64, -.35, -.01]), np.array([.73, .40, .53])
GRID = 48


def noise(p, freq, seed):
    """nhiễu trơn ba chiều, khoảng -1 tới 1"""
    grid = np.random.default_rng(seed).random((GRID,) * 3).astype(np.float32)
    return ndi.map_coordinates(grid, (p * freq + 11.3).T, order=2, mode='grid-wrap') * 2 - 1


def fbm(p, freq, octaves, seed, gain=.5):
    amps = gain ** np.arange(octaves)
    return sum(a * noise(p, freq * 2 ** k, seed + k) for k, a in enumerate(amps)) / np.sqrt((amps ** 2).sum()) * 2.2


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    return a + (b - a) * np.asarray(t)[:, None]


def lin(code):
    c = np.array([int(code[i:i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def normals(mesh):
    out = np.empty(len(mesh.vertices) * 3, np.float32)
    mesh.vertices.foreach_get('co', out)
    mesh.update()
    mesh.vertex_normals.foreach_get('vector', out)
    return out.reshape(-1, 3).astype(float)


def put(mesh, p):
    mesh.vertices.foreach_set('co', p.astype(np.float32).ravel())


def holes(p, count, seed, radius):
    """lỗ tròn to nhỏ khác nhau rải đều trên mặt, 1 ở giữa lỗ"""
    r = np.random.default_rng(seed)
    at = p[r.integers(0, len(p), count)]
    size = radius * r.uniform(.45, 1.3, count)
    dist, i = cKDTree(at).query(p, workers=-1)
    return step(1, .35, dist / size[i])


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=LEVEL, radius=1)
rock = bpy.context.object
rock.name = rock.data.name = 'boulder'
mesh = rock.data
mesh.shade_smooth()
d = np.empty(len(mesh.vertices) * 3, np.float32)
mesh.vertices.foreach_get('co', d)
d = d.reshape(-1, 3).astype(float)
d /= np.linalg.norm(d, axis=1)[:, None]

# thân: nhiều khối tròn chồng nhau, bị sóng mài nhẵn; ghép mềm nên không có cạnh thẳng
rng = np.random.default_rng(14)
body = np.exp(7 * (1 + .10 * fbm(d, 1.1, 2, 3)))
for _ in range(11):
    way = rng.normal(0, 1, 3)
    way /= np.linalg.norm(way)
    wide, tall = rng.uniform(.55, .95), rng.uniform(.82, 1.16)
    body += np.exp(7 * tall * np.exp(-((1 - d @ way) / wide) ** 2 * 2.2))
p = d * (np.log(body) / 7)[:, None]
p = (p - p.min(0)) / np.ptp(p, axis=0) * (HIGH - LOW) + LOW
p[:, 2] = np.maximum(p[:, 2], LOW[2] + .03 * (p[:, 2] - LOW[2]))
put(mesh, p)

# khối vừa: bướu, gờ lở, khe sâu chạy ngoằn ngoèo
n = normals(mesh)
bent = p + .05 * np.stack([fbm(p, 4, 3, s) for s in (20, 30, 40)], 1)
bumps = fbm(bent, 5, 3, 50)
crack = np.abs(noise(bent, 3.4, 61)) + .25 * np.abs(noise(bent, 9, 62))
crack = step(.13, .0, crack) * step(-.5, .4, noise(p, 3, 63))
shelf = 1 - np.abs(fbm(bent * [1, 1, 2.2], 5.5, 2, 64))            # gờ lớp đá vôi nằm ngang, đã mòn
p = p + n * (.020 * bumps + .012 * shelf - .030 * crack)[:, None]
p = (p - p.min(0)) / np.ptp(p, axis=0) * (HIGH - LOW) + LOW
put(mesh, p)

# khối nhỏ: cục san hô cũ, lỗ rỗ, mặt sần
n = normals(mesh)
bent = p + .012 * np.stack([fbm(p, 16, 3, s) for s in (70, 75, 80)], 1)
knobs = fbm(bent, 17, 3, 85, .6)
rough = fbm(p, 62, 3, 90, .65)
grit = fbm(p, 210, 2, 93, .7)
clump = step(-.1, .7, fbm(p, 5, 2, 95))
pits = np.maximum(holes(bent, 420, 1, .013) * clump, holes(bent, 3200, 2, .0055) * step(-.6, .5, fbm(p, 8, 2, 97)))
patch = fbm(bent, 6.5, 4, 100, .6)
pink = fbm(bent, 7, 4, 110, .6) + .25 * knobs
crust = step(.45, .75, pink) * (1 - pits)
p = p + n * (.0050 * knobs + .0022 * rough + .0008 * grit - .0075 * pits + .0016 * crust)[:, None]
p[:, 2] = np.maximum(p[:, 2], LOW[2])
put(mesh, p)

# màu: đá vôi trơ, tảo sợi ở mặt ngửa, tảo vỏ hồng, khe có bùn
n = normals(mesh)
# mép mỗi mảng bị mặt sần xé vụn, màu trong mảng cũng lốm đốm, để không thành hình loang phẳng
torn = .45 * rough + .25 * grit + .35 * knobs
bare = step(-.9, 1.1, patch + torn - .5 * n[:, 2] - .05)
weed = mix(np.broadcast_to(lin('6b6446'), p.shape), lin('4b4732'), step(-1, 1.2, rough + patch))
weed = mix(weed, lin('857660'), step(-.2, 1.4, fbm(p, 24, 3, 130)) * .7)
stone = mix(np.broadcast_to(lin('84796a'), p.shape), lin('b8ac98'), step(-1.1, 1.3, knobs + .8 * rough))
stone = mix(stone, lin('a08476'), step(-.2, 1.6, fbm(p, 9, 4, 135, .6)) * .5)
color = mix(weed, stone, bare * .85)
crust = step(.7, 1.9, pink + .6 * torn) * (1 - pits)
color = mix(color, lin('93686a'), crust * .5)
color = mix(color, lin('97603c'), step(1.3, 2.3, fbm(bent, 15, 3, 120, .6) + .5 * torn) * .45)
color = mix(color, lin('3a3528'), np.clip(.5 * pits + .5 * crack + .3 * step(.3, 1.6, -knobs), 0, .8))
color = color * np.exp(np.clip(.16 * rough + .15 * grit, -.7, .5))[:, None]
layer = mesh.color_attributes.new('mau', 'FLOAT_COLOR', 'POINT')
layer.data.foreach_set('color', np.c_[np.clip(color, 0, 1), np.ones(len(p))].astype(np.float32).ravel())

material = bpy.data.materials.new('boulder')
material.use_nodes = True
tree = material.node_tree
shader = tree.nodes['Principled BSDF']
shader.inputs['Roughness'].default_value = .9
source = tree.nodes.new('ShaderNodeVertexColor')
source.layer_name = 'mau'
tree.links.new(source.outputs['Color'], shader.inputs['Base Color'])
mesh.materials.append(material)
print(len(mesh.polygons), 'tam giác', p.min(0).round(2), p.max(0).round(2))
bpy.ops.wm.save_as_mainfile(filepath=OUT)
