"""Tôm hùm xanh bản nhìn gần: giữ lưới, xương và cử động của blue_lobster.glb, làm lại màu cho giống con sống.
Con thật (Panulirus homarus) lưng xanh ô liu ngả nâu, chân xanh xám, gốc râu tím nâu; bản cũ xanh lơ đều như nhựa.
python3 tools/hero/lobster_near.py"""
import io, json, struct
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(__file__).resolve().parents[2] / 'public/assets'
SOURCE, OUT = ROOT / 'creatures/blue_lobster.glb', ROOT / 'hero/lobster.glb'
OLIVE, BROWN, SLATE = np.array([.30, .31, .17]), np.array([.36, .24, .13]), np.array([.17, .27, .28])


def read(path):
    data = path.read_bytes()
    size = struct.unpack('<I', data[12:16])[0]
    return json.loads(data[20:20 + size]), data[28 + size:]


def noise(size, sigma, seed):
    """nhiễu mềm 0..1"""
    n = gaussian_filter(np.random.default_rng(seed).standard_normal((size, size)), sigma, mode='wrap')
    return np.clip(n / n.std() * .22 + .5, 0, 1)


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def recolor(image):
    c = np.asarray(image.convert('RGB'), np.float32) / 255
    size = c.shape[0]
    lum = c @ np.array([.3, .5, .2])
    teal = smooth(.01, .10, c[..., 2] - c[..., 0])
    # lưng ô liu xen mảng nâu, chỗ trũng ngả xanh xám
    patch = noise(size, 26, 1) * .6 + noise(size, 7, 2) * .4
    base = OLIVE + (BROWN - OLIVE) * smooth(.5, .72, patch)[..., None]
    base = base + (SLATE - base) * smooth(.52, .3, patch)[..., None]
    detail = lum / np.maximum(gaussian_filter(lum, 9), .02)
    natural = base * np.clip(detail, .35, 2.6)[..., None] * (.72 + .5 * noise(size, 1.3, 3))[..., None]
    out = c + (natural * .8 + c * .2 - c) * teal[..., None]
    # bớt trắng ở chấm: con thật chấm ngà, không đều
    pale = smooth(.5, .8, lum) * (.35 + .4 * noise(size, 12, 4))
    out = out * (1 - pale[..., None] * np.array([.25, .33, .5]))
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))


def encode(image, quality):
    buffer = io.BytesIO()
    image.save(buffer, 'WEBP', quality=quality, method=6)
    return buffer.getvalue()


def main():
    g, blob = read(SOURCE)
    views = g['bufferViews']
    bytes_of = lambda i: blob[views[i].get('byteOffset', 0):][:views[i]['byteLength']]
    replaced = {}
    for i, image in enumerate(g['images']):
        picture = Image.open(io.BytesIO(bytes_of(image['bufferView'])))
        picture = recolor(picture) if i == 0 else picture.convert('RGB')
        replaced[image['bufferView']] = encode(picture, 86 if i < 2 else 80)
        image['mimeType'] = 'image/webp'
    for texture in g['textures']:
        source = texture.pop('source', None)
        if source is not None:
            texture['extensions'] = {'EXT_texture_webp': {'source': source}}
    body = bytearray()
    for i, view in enumerate(views):
        body += b'\0' * (-len(body) % 4)
        part = replaced.get(i, bytes_of(i))
        view['byteOffset'], view['byteLength'] = len(body), len(part)
        body += part
    body += b'\0' * (-len(body) % 4)
    g['buffers'] = [{'byteLength': len(body)}]
    head = json.dumps(g, separators=(',', ':')).encode()
    head += b' ' * (-len(head) % 4)
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_bytes(struct.pack('<4sII', b'glTF', 2, 28 + len(head) + len(body)) + struct.pack('<I4s', len(head), b'JSON') + head + struct.pack('<I4s', len(body), b'BIN\0') + body)
    print(OUT, round(OUT.stat().st_size / 1e6, 2), 'MB')


main()
