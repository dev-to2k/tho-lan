"""Gói hình kết xuất thành webp cho game: làm mờ bóng ở mép, thu nhỏ, gộp nút tròn vào một tấm.
Chạy: python tools/ui/pack.py <thư mục hình png>"""
import os
import sys

from PIL import Image, ImageChops

SOURCE = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/assets/ui/khung')
KNOBS = ['den', 'nhin', 'dung', 'nhanh', 'len', 'xuong']
ACTIONS = ['bat-cho', 'bat', 'bat-nhan', 'choc', 'choc-nhan']

# tên: (số px mỗi 100 px màn hình lúc dựng, số px khi xuất, các mép cần làm mờ bóng)
PICTURES = {name: (200, 150, 'ltrb') for name in ('nut-do', 'nut-do-nhan', 'nut-nau', 'nut-nau-nhan', 'nut-khoa', 'the-vang', 'the-vang-nhan', 'the-khoa', 'o-chim')}
PICTURES |= {name: (130, 130, 'ltrb') for name in ('bang-xanh', 'tu-hang')}
PICTURES |= {'giay': (150, 130, 'ltrb'), 'ke': (150, 130, 'ltrb'), 'dau-trang': (110, 110, '')}
PICTURES |= {name: (168, 168, 'ltrb') for name in ('dong-ho', 'dong-ho-do')} | {name: (168, 168, '') for name in ('cung', 'kim', 'mui-ten')}
PICTURES |= {'bang-hieu': (170, 170, 'lrb'), 'day': (170, 170, ''), 'can-vanh': (180, 150, 'ltrb'), 'can-num': (200, 150, 'ltrb')}


def soften(image, sides, width):
    """Bóng đổ nhạt dần về 0 trước khi chạm mép hình, không để lộ khung vuông."""
    w, h = image.size
    mask = Image.new('L', (w, h), 255)
    for i in range(width):
        level = round(255 * i / width)
        box = {'l': (i, 0, i + 1, h), 'r': (w - 1 - i, 0, w - i, h), 't': (0, i, w, i + 1), 'b': (0, h - 1 - i, w, h - i)}
        for side in sides:
            strip = mask.crop(box[side])
            mask.paste(strip.point(lambda v, level=level: min(v, level)), box[side])
    image.putalpha(ImageChops.multiply(image.getchannel('A'), mask))
    return image


def load(name, ppu, target, sides):
    image = Image.open(os.path.join(SOURCE, name + '.png')).convert('RGBA')
    image = soften(image, sides, round(ppu * 0.1))
    size = [round(edge * target / ppu) for edge in image.size]
    return image.resize(size, Image.LANCZOS)


def store(image, name):
    path = os.path.join(OUT, name + '.webp')
    if image.getextrema()[3][0] == 255:
        image = image.convert('RGB')
    image.save(path, quality=80, alpha_quality=70, method=6)
    return os.path.getsize(path)


os.makedirs(OUT, exist_ok=True)
sizes = {name: store(load(name, *spec), name) for name, spec in PICTURES.items()}

sheet = Image.new('RGBA', (140 * len(KNOBS), 280))
for column, name in enumerate(KNOBS):
    sheet.paste(load(f'tron-{name}', 200, 175, 'ltrb'), (140 * column, 0))
    sheet.paste(load(f'tron-{name}-nhan', 200, 175, 'ltrb'), (140 * column, 140))
sizes['nut-tron'] = store(sheet, 'nut-tron')

sheet = Image.new('RGBA', (234 * len(ACTIONS), 234))
for column, name in enumerate(ACTIONS):
    sheet.paste(load(name, 200, 180, 'ltrb'), (234 * column, 0))
sizes['nut-bat'] = store(sheet, 'nut-bat')

for name, size in sizes.items():
    print(f'{size / 1024:7.1f} KB  {name}')
print(f'{sum(sizes.values()) / 1024:7.1f} KB  tổng')
