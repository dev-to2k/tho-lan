"""Dựng một ô nền rồi chụp thành ba ảnh bề mặt.
python bake.py sand|rubble|reefrock|darkrock <thư mục ra> [cỡ ảnh] [số mẫu]"""
import importlib
import sys
from PIL import Image
from lib import *


def save(path, look, name, work):
    layers = read_passes(path)
    albedo = np.stack([layers[f'DiffCol.{c}'] if f'DiffCol.{c}' in layers else layers[f'Diffuse Color.{c}'] for c in 'RGB'], -1)
    normal = np.stack([layers[f'Normal.{c}'] for c in 'XYZ'], -1)
    height = layers['Position.Z']
    shade = next(v for k, v in layers.items() if k.startswith(('AO.', 'Ambient Occlusion.')))
    rough = next(v for k, v in layers.items() if k.startswith('nham'))
    goal = lin('%02x%02x%02x' % look['mean'])
    print('màu trước khi cân', albedo.mean((0, 1)), 'đích', goal, 'bóng kẽ', shade.mean(), 'cao', height.min(), height.max())
    albedo = np.clip(albedo * (goal / albedo.mean((0, 1)) * .35 + goal.mean() / albedo.mean() * .65), 0, .92)
    normal[..., :2] *= look['normal']
    normal[..., 2] = np.maximum(normal[..., 2], .2)
    normal /= np.linalg.norm(normal, axis=-1, keepdims=True)
    gamma = np.where(albedo <= .0031308, albedo * 12.92, 1.055 * albedo ** (1 / 2.4) - .055)
    orh = np.stack([np.clip(shade, .35, 1), rough, match(height, *look['height'])], -1)
    for kind, data, quality in (('color', gamma, 86), ('normal', normal * .5 + .5, 88), ('orh', orh, 82)):
        Image.fromarray((np.clip(data, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{work}/{name}_{kind}.webp', quality=quality, method=6)


name, work = sys.argv[1], sys.argv[2]
recipe = importlib.import_module(name)
size = int(sys.argv[3]) if len(sys.argv) > 3 else recipe.SIZE
samples = int(sys.argv[4]) if len(sys.argv) > 4 else 64
tile = Tile(name, recipe.LENGTH)
look = recipe.build(tile)
save(tile.render(size, samples, look['ao'], work), look, name, work)
