"""Tóc thẻ sợi của đội Blender (the_toc.py, toc.py, soi.png) ráp vào npc.py thành Part 'toc', vật liệu MASK tên "toc". Bật bằng c.MANE trong chars/<tên>.py."""
import io
import numpy as np
from PIL import Image
import body as B, build, head as H
import the_toc


def part(c, head):
    """head: lưới đầu dày của head.make_head. part.far là bản thưa cho lod.py."""
    a, z = H.cyl(head.A['ref'])
    h = H.hair_line(a, z, c.HAIR)
    h = np.where((head.A['hair'] < .02) & (h > .1), -9, h)                     # vành tai: tóc vòng qua
    h = np.where((np.abs(a) > 125) & (h > -.2) & (h < .09), -.1, h)             # gáy: lông tơ cắt theo MASK thành chấm đen, để chân tóc nướng lo
    N, tie, toc = head.smooth(head.normals(), 4), H.tie_point(c.HAIR), c.MANE

    crop = c.HAIR['style'] == 'crop'             # tóc ngắn vuốt ngược, hai bên cạo
    skull = None if crop else the_toc.Skull(head.P, N, h)

    def flat(P, N_, UV, F):                      # ép thẻ sát đầu và cho bắt sáng như một khối, không xếp lớp như ngói
        up, n = skull.near(P)
        return P - n * (.32 * np.clip(up + .0008, 0, None))[:, None], B.unit(N_ * .45 + n * .55), UV, F

    def ragged(P, N_, UV, F, each=8):
        """Lông tơ chân tóc (mỗi thẻ 8 đỉnh): bỏ bớt, dài ngắn lẫn lộn, hẹp lại, để mép trán không thành hàng tua đều"""
        rng, m = np.random.default_rng(12), len(P) // each
        q = P.reshape(m, 4, 2, 3)
        mid = q.mean(2, keepdims=True)
        q = mid + (q - mid) * rng.uniform(.3, .75, m)[:, None, None, None]
        q = q[:, :1].mean(2, keepdims=True) + (q - q[:, :1].mean(2, keepdims=True)) * rng.choice([.35, .55, .8, 1.25], m, p=[.3, .3, .25, .15])[:, None, None, None]
        keep = rng.random(m) < .6
        return q.reshape(-1, 3), N_, UV, F[keep[F[:, 0] // each]]

    def tail(many, rng):
        """Đuôi tóc buộc: thẻ bọc quanh đường giữa, lớp trong dày, lớp ngoài tách ngọn"""
        path, r = H.tail_path(c.HAIR)
        u, out = np.linspace(0, 1, len(path)), []
        for count, deep, boxes, width in ((many // 2, .45, the_toc.O['nen'], .024), (many, 1., the_toc.O['nen'] + the_toc.O['lon'], .019)):
            a = (np.arange(count) + rng.uniform(-.3, .3, count)) * 2 * np.pi / count
            t = np.linspace(0, 1, 9)[None] * rng.uniform(.82, 1.08, count)[:, None]
            at = lambda v: np.interp(np.clip(t, 0, 1), u, v)
            mid = np.stack([at(path[:, k]) for k in range(3)], -1) - np.clip(t - 1, 0, 1)[..., None] * [0, .26, 0]
            side = np.stack([np.cos(a), .2 * np.sin(a), np.sin(a)], 1)[:, None]
            sway = np.sin(t * 3.1 + a[:, None])[..., None] * rng.normal(0, .004, (count, 1, 3)) * [1, 0, 1] * t[..., None]
            out.append(the_toc.cards(mid + side * (at(r[:, 1]) * deep)[..., None] + sway, B.unit(side + 0 * mid), width, boxes, rng, taper=(.5, 1, 1, .6), soft=.7))
        return out

    def mesh(toc, pick=None):
        sets = the_toc.hair(head.P, N, toc) if crop else the_toc.tied(head.P - N * .0008, N, h, tie, toc)      # lưới mặt thưa lõm hơn lưới dày: hạ thẻ cho khỏi hở viền
        sets = sets if crop else [flat(*(ragged(*k) if i > 3 else k)) for i, k in enumerate(sets[:-3])] + (sets[-3:] if c.HAIR['style'] == 'bun' else tail(toc.get('duoi', 18), np.random.default_rng(6)))
        sets = [sets[i] for i in pick] if pick else sets
        off = np.cumsum([0] + [len(k[0]) for k in sets])
        P, N_, UV = (np.concatenate([k[i] for k in sets]) for i in range(3))
        W = B.head_only(len(P))
        J = np.argsort(-W, 1)[:, :4]
        return dict(P=P, N=N_, UV=UV, F=np.concatenate([k[3] + o for k, o in zip(sets, off)]), J=J, W=np.take_along_axis(W, J, 1))
    color, normal, orm = the_toc.paint(dict(toc=toc, mau={}))
    ao, rough, metal = orm.split()
    orm = Image.merge('RGB', (ao, rough.point(lambda v: int(v * .55 + 105)), metal))      # bớt bóng: nắng vàng trên tóc đen bóng ra viền xanh ô liu
    near = build.Part('toc', **mesh(toc), color=color, normal=normal, orm=orm, double=True)
    near.far = mesh({**toc, 'day': toc.get('day', 1) * .22, 'bui': {**toc.get('bui', {}), 'so': 5}, 'duoi': 8}, None if crop else (0, -3, -1) if c.HAIR['style'] == 'bun' else (0, -1))            # chỉ lớp lọn dày, lõi búi và xoáy búi
    print('tóc thẻ:', len(near.F), 'tam giác, nhìn xa', len(near.far['F']))
    return near


def masked(material):
    """build.py chưa biết ảnh có alpha: vật liệu của các Part tóc đổi sang MASK, game nhận ra qua tên "toc" để bật alphaToCoverage."""
    def make(g, part, seen):
        m = material(g, part, seen)
        return {**m, 'name': 'toc', 'alphaMode': 'MASK', 'alphaCutoff': .5} if '_toc_' in part.name else m
    return make


build.material = masked(build.material)
plain = build.webp


def webp(image, quality):
    """Ảnh có alpha: giữ đúng màu cả ở chỗ trong suốt, nếu không thì rìa sợi ngả xanh."""
    if image.mode != 'RGBA':
        return plain(image, quality)
    out = io.BytesIO()
    image.save(out, 'WEBP', quality=96, method=6, exact=True)
    return out.getvalue()


build.webp = webp
