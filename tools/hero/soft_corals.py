"""san-ho-mem.glb: san hô mềm (hai dáng), hải miên ống, quạt biển, mỗi loài ba mức _LOD0/_LOD1/_LOD2.
Chạy: python3 tools/hero/soft_corals.py

San hô mềm và hải miên là các mặt tham số (t dọc theo mặt, a vòng quanh) dựng thật dày rồi chạm polyp, gân, lỗ.
Mọi mức lấy đỉnh từ cùng một mặt nên chung UV, chung ảnh; pháp tuyến đỉnh luôn lấy từ mặt trơn, chi tiết nằm trong
ảnh pháp tuyến, nhờ vậy mức ít tam giác vẫn lên sáng tròn. AO dò tia bằng Cycles trên bản chạm.
Quạt biển là tấm cong cắt alpha, mạng nhánh mọc bằng thuật toán chiếm chỗ."""
import math
import tempfile
from pathlib import Path

import bpy
import numpy as np
from PIL import Image
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates
from scipy.spatial import cKDTree

OUT = Path(__file__).resolve().parents[2] / 'public/assets/hero/san-ho-mem.glb'
WORK = Path(tempfile.mkdtemp())
SIZE = 512
OVER = 3
THREADS = 2
TAU = 2 * math.pi


def smooth(x, low, high):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def noise(points, freq, seed):
    """Nhiễu trơn -1..1 lặp lại theo ô 24"""
    grid = np.random.default_rng(seed).uniform(-1, 1, (24, 24, 24))
    spots = np.moveaxis(np.asarray(points) * freq + 7.3, -1, 0)
    return np.clip(map_coordinates(grid, spots.reshape(3, -1), order=3, mode='grid-wrap').reshape(spots.shape[1:]) * 1.5, -1, 1)


def waves(angle, seed, orders):
    """Hàm tuần hoàn quanh vòng, trộn vài bậc với biên độ và pha ngẫu nhiên"""
    rng = np.random.default_rng(seed)
    total = sum(rng.uniform(0.6, 1) * np.sin(k * angle + rng.uniform(0, TAU)) for k in orders)
    return total / len(orders) ** 0.5


# ---------- mặt tham số ----------

class Disc:
    """Mảnh UV tròn, cực ở tâm"""

    def __init__(self, box, start, end, hole=0.0):
        self.x, self.y, self.size = box
        self.start, self.end, self.hole = start, end, hole

    def fit(self, arc):
        low, high = arc[0], arc[-1]
        ts = np.linspace(0, 1, len(arc))
        lengths = np.interp([self.start, self.end], ts, arc)
        span = abs(lengths[1] - lengths[0])
        self.far = lambda t: self.hole + (1 - self.hole) * abs(np.interp(t, ts, arc) - lengths[0]) / span
        order = np.linspace(self.start, self.end, 400)
        self.back = lambda rho: np.interp(rho, self.far(order), order)

    def uv(self, t, a):
        rho, half = self.far(t) * (self.size / 2 - 0.006), self.size / 2
        return np.stack([self.x + half + rho * np.cos(a * TAU), self.y + half + rho * np.sin(a * TAU)], -1)

    def inverse(self, u, v):
        inside = (u >= self.x) & (u < self.x + self.size) & (v >= self.y) & (v < self.y + self.size)
        dx, dy = u[inside] - self.x - self.size / 2, v[inside] - self.y - self.size / 2
        rho = np.hypot(dx, dy) / (self.size / 2 - 0.006)
        return inside, self.back(rho), (np.arctan2(dy, dx) / TAU) % 1


class Strip:
    """Mảnh UV chữ nhật cho ống, một đường nối dọc"""
    pad = 0.006

    def __init__(self, box):
        self.x, self.y, self.w, self.h = box
        self.start, self.end = 0, 1

    def fit(self, arc):
        self.ts, self.arc = np.linspace(0, 1, len(arc)), (arc - arc[0]) / (arc[-1] - arc[0])

    def uv(self, t, a):
        p = self.pad
        return np.stack([self.x + p + a * (self.w - 2 * p), self.y + p + np.interp(t, self.ts, self.arc) * (self.h - 2 * p)], -1)

    def inverse(self, u, v):
        inside = (u >= self.x) & (u < self.x + self.w) & (v >= self.y) & (v < self.y + self.h)
        a = (u[inside] - self.x - self.pad) / (self.w - 2 * self.pad)
        s = (v[inside] - self.y - self.pad) / (self.h - 2 * self.pad)
        return inside, np.interp(s, self.arc, self.ts), a % 1


def grid_normals(points, flip):
    along = np.gradient(points, axis=0)
    around = (np.roll(points, -1, 1) - np.roll(points, 1, 1)) / 2
    normal = unit(np.cross(around, along))
    for row, ring in ((0, 2), (-1, -3)):
        if np.ptp(points[row], axis=0).max() < 1e-5:
            normal[row] = unit(normal[ring].mean(0))
    return -normal if flip else normal


class Surface:
    """base: mặt trơn cho pháp tuyến đỉnh. form: mặt có u cục, lưới các mức bám theo. carved: bản chạm chi tiết"""

    def __init__(self, base, charts, flip=False):
        self.base, self.charts = base, charts
        self.normal = grid_normals(base, flip)
        self.flip = flip
        self.form = base
        self.arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(base, axis=0), axis=-1).mean(1))])
        for chart in charts:
            chart.fit(self.arc)

    def swell(self, height):
        self.form = self.form + self.normal * height[..., None]

    def carve(self, height, paint, rough):
        self.carved = self.form + self.normal * height[..., None]
        self.paint, self.rough = paint, rough

    def sample(self, field, t, a):
        rows, cols = field.shape[:2]
        spots = np.stack([np.clip(t, 0, 1) * (rows - 1), (np.asarray(a) % 1) * cols])
        # vòng quanh nối liền, dọc thì chặn ở hai đầu
        low = np.floor(spots).astype(int)
        frac = spots - low
        pick = lambda i, j: field[np.clip(low[0] + i, 0, rows - 1), (low[1] + j) % cols]
        fr, fc = (f.reshape(f.shape + (1,) * (field.ndim - 2)) for f in frac)
        return (pick(0, 0) * (1 - fr) + pick(1, 0) * fr) * (1 - fc) + (pick(0, 1) * (1 - fr) + pick(1, 1) * fr) * fc

    def tangent_normal(self, chart):
        """Pháp tuyến bản chạm viết trong hệ tiếp tuyến của mặt trơn, theo UV của mảnh"""
        rows, cols = self.base.shape[:2]
        t, a = np.meshgrid(np.linspace(0, 1, rows), np.arange(cols) / cols, indexing='ij')
        step_t, step_a = 1 / (rows - 1), 1 / cols
        uv_t = (chart.uv(np.minimum(t + step_t / 2, 1), a) - chart.uv(np.maximum(t - step_t / 2, 0), a))
        uv_a = (chart.uv(t, a + step_a / 2) - chart.uv(t, a - step_a / 2))
        p_t = np.gradient(self.base, axis=0)
        p_a = (np.roll(self.base, -1, 1) - np.roll(self.base, 1, 1)) / 2
        det = uv_a[..., 0] * uv_t[..., 1] - uv_t[..., 0] * uv_a[..., 1]
        side = np.sign(det)[..., None]
        tangent = side * (p_a * uv_t[..., 1:2] - p_t * uv_a[..., 1:2])
        upward = side * (p_t * uv_a[..., 0:1] - p_a * uv_t[..., 0:1])
        n = self.normal
        tangent = unit(tangent - n * (tangent * n).sum(-1, keepdims=True))
        other = np.cross(n, tangent)
        other *= np.sign((other * upward).sum(-1, keepdims=True))
        fine = grid_normals(self.carved, self.flip)
        return np.stack([(fine * tangent).sum(-1), (fine * other).sum(-1), np.maximum((fine * n).sum(-1), 0.15)], -1)


def scatter(surface, gap, seed, keep=None):
    """Điểm rải trên mặt, khoảng cách tối thiểu gap(điểm), không thành hàng"""
    rng = np.random.default_rng(seed)
    points = surface.form.reshape(-1, 3)
    area = np.linalg.norm(np.cross(np.gradient(surface.form, axis=0), np.gradient(surface.form, axis=1)), axis=-1).ravel()
    if keep is not None:
        area = area * keep.ravel()
    picks = rng.choice(len(points), min(60000, int((area > 0).sum())), replace=False, p=area / area.sum())
    spots = points[picks]
    gaps = gap(spots)
    near = cKDTree(spots).query_ball_point(spots, gaps)
    dead = np.zeros(len(spots), bool)
    for i, others in enumerate(near):
        if not dead[i]:
            dead[others] = True
            dead[i] = False
    return spots[~dead], gaps[~dead]


# ---------- san hô mềm ----------

def polyps(surface, seed, gap, bare):
    """Polyp li ti: búp tròn có miệng sẫm, to nhỏ thưa dày khác nhau"""
    rng = np.random.default_rng(seed + 50)
    points = surface.form
    size = lambda p: gap * (1 + 0.38 * noise(p, 22, seed + 1) + 0.25 * noise(p, 90, seed + 2))
    spots, gaps = scatter(surface, size, seed)
    dist, index = cKDTree(spots).query(points.reshape(-1, 3))
    dist, index = dist.reshape(points.shape[:2]), index.reshape(points.shape[:2])
    d = dist / (gaps[index] * 0.62)
    lively = rng.uniform(0.35, 1, len(spots))[index] * (1 - 0.85 * bare)
    bud = np.clip(1 - d * d, 0, 1) ** 0.7
    mouth = np.exp(-(d / 0.28) ** 2)
    height = lively * gap * (0.34 * bud - 0.1 * mouth)
    tone = 1 + lively * (0.3 * bud - 0.2 * mouth - 0.17) + (rng.uniform(-0.07, 0.07, len(spots))[index] * bud)
    return height, tone


def leather_cap(t_count=420, a_count=900):
    """Nấm da: cuống mập, tán dày gấp nếp sâu, mép cuộn tròn"""
    a = np.arange(a_count) / a_count * TAU
    bend = a + 0.28 * np.sin(a + 0.6) + 0.16 * np.sin(2 * a + 2.0)
    fold = np.sin(5 * bend) * (0.8 + 0.34 * np.sin(a + 1.0)) + 0.3 * np.sin(3 * a + 0.5) + 0.22 * np.sin(8 * bend + 1.2)
    shove = np.roll(fold, a_count // 44)
    reach = 0.178 * (1 + 0.07 * np.sin(2 * a + 0.4) + 0.05 * np.sin(3 * a + 2.2))

    def mid(rho):
        rho = np.asarray(rho)[:, None]
        grow = rho ** 1.9
        radius = reach * rho * (1 - 0.15 * grow * fold)
        turn = a + 0.15 * rho ** 2.4 * shove
        tall = 0.098 + 0.03 * smooth(rho, 0, 0.75) - 0.045 * rho ** 3 + 0.05 * grow * fold
        return np.stack([radius * np.cos(turn), radius * np.sin(turn), tall * np.ones_like(radius)], -1)

    rho = np.linspace(0, 1, 260)
    sheet = mid(rho)
    up = grid_normals(sheet, False)
    up *= np.sign(up[130, :, 2].mean())
    thick = (0.016 + 0.009 * smooth(rho, 0.55, 1))[:, None, None]
    top = sheet + up * thick
    # mép: nửa vòng tròn quanh đường rìa
    out = unit(sheet[-1] - sheet[-6])
    turn = np.linspace(0, math.pi, 60)[1:-1, None, None]
    lip = sheet[-1] + thick[-1] * (np.cos(turn) * up[-1] + np.sin(turn) * out)
    below = sheet - up * thick
    below = below[::-1][:190]
    # từ mặt dưới tán chuyển dần sang cuống
    rows = np.linspace(0, 1, 260)
    under = np.stack([np.interp(rows, np.linspace(0, 1, 190), below.reshape(190, -1)[:, k]) for k in range(a_count * 3)], -1).reshape(260, a_count, 3)
    trunk = 0.062 * (1 + 0.1 * np.sin(3 * a + 1) + 0.05 * np.sin(5 * a))
    drop = rows[:, None]
    wide = trunk * (1 + 0.35 * (1 - drop) ** 3 + 0.28 * smooth(drop, 0.72, 1))
    stalk = np.stack([wide * np.cos(a), wide * np.sin(a), np.broadcast_to(0.088 - 0.133 * drop, wide.shape)], -1)
    mix = smooth(drop, 0.22, 0.72)[..., None]
    under = under * (1 - mix) + stalk * mix
    whole = np.concatenate([top, lip, under])
    for _ in range(2):
        whole = gaussian_filter(whole, (5, 0, 0), mode='nearest')
        whole = gaussian_filter(whole, (0, 5, 0), mode='wrap')
    whole[0] = whole[0].mean(0)
    # chia lại đều theo chiều dài
    arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(whole, axis=0), axis=-1).mean(1))])
    even = np.interp(np.linspace(0, arc[-1], t_count), arc, np.arange(len(arc)))
    low = np.minimum(even.astype(int), len(arc) - 2)
    part = (even - low)[:, None, None]
    whole = whole[low] * (1 - part) + whole[low + 1] * part
    rim = np.interp(np.interp(len(top) + 34, np.arange(len(arc)), arc), np.linspace(0, arc[-1], t_count), np.linspace(0, 1, t_count))
    return whole, rim, fold


def skin(surface, seed, gap, pale, bare):
    """Chạm polyp và pha màu cho một mặt san hô mềm. pale: chỗ nhạt màu, bare: chỗ trơn không polyp"""
    points = surface.form
    height, tone = polyps(surface, seed, gap, bare)
    wrinkle = noise(points * [1, 1, 0.35], 95, seed + 9) * 0.0011 * bare
    blotch = 1 + 0.1 * noise(points, 16, seed + 4) + 0.07 * noise(points, 45, seed + 5)
    value = 0.6 * tone * blotch * (1 + 0.42 * pale)
    warm = (0.05 * noise(points, 12, seed + 6) + 0.05 * pale)[..., None]
    paint = value[..., None] * (1 + warm * [-0.3, 0.6, 0.5]) * [1.02, 0.985, 0.97]
    surface.carve(height + wrinkle, paint, 0.78 - 0.12 * bare)


def soft_coral():
    points, rim, _ = leather_cap()
    surface = Surface(points, [Disc((0, 0.44, 0.56), 0, rim), Disc((0.56, 0.58, 0.42), 1, rim, 0.14)])
    if surface.normal[3, :, 2].mean() < 0:
        surface = Surface(points, surface.charts, flip=True)
    t = np.linspace(0, 1, len(points))[:, None]
    surface.swell(0.0045 * noise(points, 24, 3) + 0.0025 * noise(points, 50, 4))
    edge = np.exp(-((t - rim * 0.97) / 0.085) ** 2) * np.ones(points.shape[1])
    bare = smooth(t, rim + 0.07, rim + 0.2) * np.ones(points.shape[1])
    skin(surface, 11, 0.0078, edge, bare)
    bend = np.linalg.norm(np.gradient(np.gradient(points[int(rim * len(points))], axis=0), axis=0), axis=-1)
    surface.rim, surface.bend = rim, gaussian_filter1d(bend, 6, mode='wrap')
    return [surface]


# hướng vòng, độ ngả, dài, bán kính đầu
LOBES = [
    (0.3, 0.1, 0.212, 0.058), (1.1, 0.72, 0.198, 0.052), (2.45, 0.8, 0.19, 0.055), (3.6, 0.66, 0.205, 0.05),
    (4.75, 0.82, 0.186, 0.053), (5.75, 0.7, 0.2, 0.049), (1.8, 1.22, 0.178, 0.038), (4.15, 1.25, 0.18, 0.04),
]


def soft_coral_b(t_count=260, a_count=360):
    """Bụi bông: các múi mập đầu tròn lổn nhổn như súp lơ, chụm về một gốc"""
    shape_r = [0, 0.38, 0.7, 0.93, 1.0, 0.9, 0.7, 0.6, 0.62]
    shape_z = [1, 0.985, 0.93, 0.82, 0.68, 0.52, 0.34, 0.15, 0]
    chord = np.concatenate([[0], np.cumsum(np.hypot(np.diff(shape_r) * 0.28, np.diff(shape_z)))])
    made = []
    for i, (turn, lean, length, radius) in enumerate(LOBES):
        s = np.linspace(0, chord[-1], t_count)
        # đầu múi tròn hẳn: nội suy bán kính theo căn để tiếp tuyến ở chỏm nằm ngang
        r = np.sqrt(np.maximum(PchipInterpolator(chord, np.square(shape_r))(s), 0)) * radius
        z = PchipInterpolator(chord, shape_z)(s)
        a = np.arange(a_count) / a_count * TAU
        side = np.array([math.cos(turn), math.sin(turn), 0])
        # múi vươn ra rồi ngóc lên
        angle = lean * (1.12 - 0.42 * z)
        axis = np.stack([np.sin(angle) * z * length, np.cos(angle) * z * length], -1)
        centre = axis[:, :1] * side + axis[:, 1:] * [0, 0, 1] + [0, 0, -0.045]
        forward = unit(-np.gradient(centre, axis=0))
        across = unit(np.cross(forward, np.cross(side, [0, 0, 1.0])))
        third = np.cross(forward, across)
        oval = 1 + 0.08 * np.sin(2 * a + i * 2.1) + 0.05 * np.sin(3 * a + i)
        ring = across[:, None] * np.cos(a)[:, None] + third[:, None] * np.sin(a)[:, None]
        points = centre[:, None] + ring * (r[:, None] * oval)[..., None]
        surface = Surface(points, [None])if False else None
        box = (0.0 + 0.25 * (i % 4), 0.2 - 0.21 * (i // 4), 0.2)
        surface = Surface(points, [Disc((0.01 + 0.245 * (i % 4), 0.22 * (1 - i // 4), 0.22), 0, 1)])
        if (surface.normal[100] * (points[100] - centre[100])).sum() < 0:
            surface = Surface(points, surface.charts, flip=True)
        head = np.clip((z[:, None] - 0.3) / 0.25, 0, 1) * np.ones(a_count)
        knobs, gaps = scatter(surface, lambda p: 0.03 * (1 + 0.3 * noise(p, 20, i)), 70 + i, head)
        dist, index = cKDTree(knobs).query(points.reshape(-1, 3))
        knob = np.clip(1 - (dist / (gaps[index] * 0.72)) ** 2, 0, 1).reshape(points.shape[:2])
        knob = gaussian_filter(knob, (2, 3), mode=('nearest', 'wrap'))
        surface.swell(head * 0.0125 * (knob - 0.45) + 0.003 * noise(points, 30, 20 + i))
        pale = 0.75 * knob * smooth(z, 0.45, 0.85)[:, None]
        skin(surface, 30 + i, 0.0068, pale, 1 - smooth(z, 0.2, 0.48)[:, None] * np.ones(a_count))
        surface.paint = surface.paint * (0.86 + 0.2 * knob)[..., None]
        surface.rank = i
        made.append(surface)
    return made


# ---------- hải miên ống ----------

# chân x y, ngọn x y, cao, bán kính
PIPES = [
    (-0.02, 0.01, -0.035, 0.025, 0.452, 0.043), (0.045, -0.03, 0.125, -0.06, 0.375, 0.041), (-0.05, -0.03, -0.125, -0.085, 0.315, 0.04),
    (0.035, 0.05, 0.075, 0.13, 0.29, 0.035), (-0.06, 0.045, -0.14, 0.105, 0.205, 0.034), (0.02, -0.075, 0.03, -0.145, 0.17, 0.032),
]
LIP = (0.6, 0.74)


def tube_sponge(t_count=340, a_count=300):
    """Ống mập hơi cong, thành dày, miệng bo tròn rồi hõm sâu"""
    made = []
    for i, (x0, y0, x1, y1, tall, radius) in enumerate(PIPES):
        a = np.arange(a_count) / a_count * TAU
        low = -0.048
        wall = radius * 0.4
        n_out, n_lip = int(t_count * LIP[0]), int(t_count * (LIP[1] - LIP[0]))
        n_in = t_count - n_out - n_lip
        up = np.linspace(0, 1, n_out)
        belly = PchipInterpolator([0, 0.12, 0.35, 0.7, 0.9, 1], [1.12, 0.84, 0.86, 1.04, 1.05, 0.97])
        arc = np.linspace(0, math.pi, n_lip + 2)[1:-1]
        deep = np.linspace(0, 1, n_in)
        full = tall - low
        top = 1 - wall / 2 / full
        mouth = radius * 0.97 - wall
        r = np.concatenate([radius * belly(up), radius * 0.97 - wall / 2 + wall / 2 * np.cos(arc), mouth * np.sqrt(np.maximum(1 - deep ** 2.6, 0)) * (1 - 0.12 * np.sin(deep * 3))])
        h = np.concatenate([up * top, top + wall / 2 / full * np.sin(arc), top - deep * min(0.6, 0.15 / full)])
        r[-1] = 0
        # chân gần thẳng đứng, lên cao uốn dần, thêm một khúc lượn
        sway = np.array([y0 - y1, x1 - x0]) * 0.3 * (1 if i % 2 else -1)
        path = np.stack([x0 + (x1 - x0) * h ** 1.5 + sway[0] * np.sin(h * 3.3) * h, y0 + (y1 - y0) * h ** 1.5 + sway[1] * np.sin(h * 3.3) * h, low + h * full], -1)
        slope = lambda v: np.array([(x1 - x0) * 1.5 * v ** 0.5 + sway[0] * (np.sin(v * 3.3) + 3.3 * v * np.cos(v * 3.3)), (y1 - y0) * 1.5 * v ** 0.5 + sway[1] * (np.sin(v * 3.3) + 3.3 * v * np.cos(v * 3.3)), full + 0 * v]).T
        forward = unit(slope(h))
        across = unit(np.array([1.0, 0, 0]) - forward * forward[:, :1])
        third = np.cross(forward, across)
        oval = 1 + 0.06 * np.sin(2 * a + i * 1.7) + 0.035 * np.sin(3 * a + i * 2.9)
        ring = across[:, None] * np.cos(a)[:, None] + third[:, None] * np.sin(a)[:, None]
        points = path[:, None] + ring * (r[:, None] * oval)[..., None]
        # miệng vểnh không đều
        lift = (0.13 * np.sin(a + i * 2.3) + 0.06 * np.sin(2 * a + i) + 0.04 * np.sin(5 * a + i * 3)) * radius
        points += forward[:, None] * (smooth(h, 0.6, 1)[:, None] * lift)[..., None]
        points = gaussian_filter(gaussian_filter(points, (3, 0, 0), mode='nearest'), (0, 3, 0), mode='wrap')
        points[-1] = points[-1].mean(0)
        surface = Surface(points, [Strip(PIPE_BOXES[i])])
        if (surface.normal[100] * (points[100] - path[100])).sum() < 0:
            surface = Surface(points, surface.charts, flip=True)
        t = np.linspace(0, 1, t_count)[:, None] * np.ones(a_count)
        inner = smooth(t, LIP[1] - 0.03, LIP[1] + 0.08)
        lump = 0.0045 * noise(points * [1, 1, 0.6], 26, 90 + i) + 0.003 * noise(points, 48, 96 + i)
        surface.swell(lump * (1 - inner))
        # gân dọc lượn, nối đứt quãng
        twist = np.stack([np.cos(a + 0 * t) * 1.25, np.sin(a + 0 * t) * 1.25, t * 2.6], -1)
        ribs = 1 - np.abs(noise(twist, 2.6, 110 + i)) * 2.4
        ribs = np.clip(ribs, -0.4, 1)
        pits, gaps = scatter(surface, lambda p: 0.0088 * (1 + 0.5 * noise(p, 40, 120 + i)), 130 + i)
        dist, index = cKDTree(pits).query(surface.form.reshape(-1, 3))
        dist, index = dist.reshape(t.shape), index.reshape(t.shape)
        wide = np.random.default_rng(i).uniform(0.16, 0.42, len(pits))[index] * gaps[index]
        pit = np.exp(-(dist / wide) ** 2)
        grain = noise(points, 210, 140 + i)
        lip = np.exp(-((t - (LIP[0] + LIP[1]) / 2) / 0.07) ** 2)
        height = (0.0024 * ribs * (1 - 0.6 * lip) + 0.0005 * grain - 0.0026 * pit) * (1 - 0.6 * inner)
        value = 0.62 * (1 + 0.16 * ribs + 0.07 * grain - 0.42 * pit) * (1 + 0.1 * noise(points, 15, 150 + i)) * (1 + 0.34 * lip)
        value *= (0.72 + 0.28 * smooth(t, 0, 0.3)) * (1 - 0.72 * smooth(t, LIP[1], 0.97))
        warm = (0.06 * noise(points, 11, 160 + i) + 0.04 * lip)[..., None]
        surface.carve(height, value[..., None] * (1 + warm * [0.6, 0.2, -0.5]) * [1.01, 0.99, 0.99], 0.85 + 0 * t)
        surface.rank = i
        made.append(surface)
    return made


PIPE_BOXES = [(0, 0, 0.36, 0.62), (0.36, 0, 0.33, 0.62), (0.69, 0, 0.31, 0.62), (0, 0.62, 0.34, 0.38), (0.34, 0.62, 0.34, 0.38), (0.68, 0.62, 0.32, 0.38)]


# ---------- chụp ảnh từ bản chạm ----------

def dense_mesh(surface):
    rows, cols = surface.carved.shape[:2]
    index = np.arange(rows * cols).reshape(rows, cols)
    quads = np.stack([index[:-1], np.roll(index, -1, 1)[:-1], np.roll(index, -1, 1)[1:], index[1:]], -1).reshape(-1, 4)
    if surface.flip:
        quads = quads[:, ::-1]
    return surface.carved.reshape(-1, 3), quads


def occlusion(surfaces, reach):
    """AO dò tia trên bản chạm, mọi múi che lẫn nhau"""
    parts = [dense_mesh(s) for s in surfaces]
    starts = np.cumsum([0] + [len(p) for p, _ in parts])
    points = np.concatenate([p for p, _ in parts])
    quads = np.concatenate([q + s for (_, q), s in zip(parts, starts)])
    mesh = bpy.data.meshes.new('cham')
    mesh.vertices.add(len(points))
    mesh.vertices.foreach_set('co', points.ravel())
    mesh.loops.add(quads.size)
    mesh.loops.foreach_set('vertex_index', quads.ravel())
    mesh.polygons.add(len(quads))
    mesh.polygons.foreach_set('loop_start', np.arange(0, quads.size, 4))
    mesh.update()
    layer = mesh.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT')
    mesh.color_attributes.active_color = layer
    mesh.materials.append(bpy.data.materials.new('cham'))
    obj = bpy.data.objects.new('cham', mesh)
    scene = bpy.context.scene
    scene.collection.objects.link(obj)
    scene.render.engine = 'CYCLES'
    scene.render.threads_mode, scene.render.threads = 'FIXED', THREADS
    scene.cycles.samples = 24
    scene.world = scene.world or bpy.data.worlds.new('nuoc')
    scene.world.light_settings.distance = reach
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    values = np.empty(len(points) * 4, 'f4')
    obj.data.color_attributes['AO'].data.foreach_get('color', values)
    bpy.data.objects.remove(obj)
    values = values.reshape(-1, 4)[:, 0]
    for s, start in zip(surfaces, starts):
        shape = s.carved.shape[:2]
        s.ao = gaussian_filter(values[start:start + shape[0] * shape[1]].reshape(shape), (1.2, 1.6), mode=('nearest', 'wrap'))


def to_srgb(linear):
    return np.clip(linear, 0, 1) ** (1 / 2.2)


def shrink(image):
    return image.reshape(SIZE, OVER, SIZE, OVER, -1).mean((1, 3))


def save(name, picture, quality):
    path = WORK / f'{name}.webp'
    data = (np.clip(picture, 0, 1) * 255).round().astype('uint8')
    Image.fromarray(data).save(path, quality=quality, alpha_quality=100, method=6, exact=True)
    return path


def atlas(name, surfaces):
    """Ba ảnh: màu, pháp tuyến, che khuất kèm độ nhám"""
    full = SIZE * OVER
    v, u = np.meshgrid(1 - (np.arange(full) + 0.5) / full, (np.arange(full) + 0.5) / full, indexing='ij')
    color, bump, packed = np.full((full, full, 3), 0.5), np.zeros((full, full, 3)) + [0, 0, 1], np.zeros((full, full, 3)) + [1, 0.8, 0]
    for s in surfaces:
        # kẽ sâu sẫm màu thêm một chút ngay trong ảnh màu, phòng khi máy yếu bỏ ảnh AO
        shade = s.paint * (0.42 + 0.58 * s.ao ** 0.8)[..., None]
        rough = np.broadcast_to(s.rough, s.ao.shape)
        for chart in s.charts:
            inside, t, a = chart.inverse(u, v)
            color[inside] = s.sample(shade, t, a)
            bump[inside] = s.sample(s.tangent_normal(chart), t, a)
            packed[inside] = np.stack([s.sample(s.ao, t, a), s.sample(rough, t, a), 0 * t], -1)
    color, bump, packed = shrink(color), unit(shrink(bump)), shrink(packed)
    small = packed.reshape(SIZE // 2, 2, SIZE // 2, 2, 3).mean((1, 3))
    print(name, 'màu trung bình (tuyến tính)', color.mean((0, 1)).round(3))
    return save(f'{name}_mau', to_srgb(color), 84), save(f'{name}_phap', bump * 0.5 + 0.5, 84), save(f'{name}_ao', small, 80)


# ---------- lưới các mức ----------

def zip_rings(first, second):
    """Khâu hai vòng đỉnh có số đỉnh khác nhau. Mỗi vòng: [(a, chỉ số)], a chạy từ 0 tới 1"""
    i, j, faces = 0, 0, []
    while i < len(first) - 1 or j < len(second) - 1:
        step_first = j == len(second) - 1 or (i < len(first) - 1 and first[i + 1][0] + first[i][0] <= second[j + 1][0] + second[j][0])
        if step_first:
            faces.append((first[i][1], first[i + 1][1], second[j][1]))
            i += 1
        else:
            faces.append((first[i][1], second[j + 1][1], second[j][1]))
            j += 1
    return faces


class Draft:
    """Gom đỉnh và tam giác của một mức"""

    def __init__(self):
        self.pos, self.nrm, self.uv, self.faces = [], [], [], []

    def add(self, pos, nrm, uv):
        start = len(self.pos)
        self.pos += list(pos)
        self.nrm += list(nrm)
        self.uv += list(uv)
        return range(start, len(self.pos))

    def skin(self, surface, chart, rings, puff=1.0):
        """rings: [(t, các góc a từ 0 tới 1 hoặc None nếu là cực)]"""
        made = []
        for t, angles in rings:
            pole = angles is None
            angles = np.array([0.0]) if pole else np.asarray(angles, float)
            ts = np.full(len(angles), t)
            pos, nrm = surface.sample(surface.form, ts, angles), unit(surface.sample(surface.normal, ts, angles))
            if not pole:
                # đa giác nội tiếp bị gầy đi, nới ra cho thể tích bằng vòng thật
                middle = surface.sample(surface.form, np.full(60, t), np.arange(60) / 60).mean(0)
                grow = 1 + puff * (2 / (1 + math.cos(math.pi / (len(angles) - 1))) - 1)
                pos = middle + (pos - middle) * grow
            ids = self.add(pos, nrm, chart.uv(ts, angles))
            made.append([(0.5, ids[0])] if pole else list(zip(angles, ids)))
        for near, far in zip(made, made[1:]):
            self.faces += zip_rings(near, far)

    def strip_pole(self):
        pass

    def finish(self):
        """Gộp đỉnh trùng, bỏ tam giác dẹt, quay mặt theo pháp tuyến"""
        pos, nrm, uv = (np.array(x, float) for x in (self.pos, self.nrm, self.uv))
        _, first, index = np.unique(np.concatenate([pos, uv], 1).round(6), axis=0, return_index=True, return_inverse=True)
        faces = index.reshape(-1)[np.array(self.faces)]
        pos, nrm, uv = pos[first], nrm[first], uv[first]
        faces = faces[(faces[:, 0] != faces[:, 1]) & (faces[:, 1] != faces[:, 2]) & (faces[:, 0] != faces[:, 2])]
        tri = pos[faces]
        wrong = (np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]) * nrm[faces].mean(1)).sum(-1) < 0
        faces[wrong] = faces[wrong][:, ::-1]
        return pos, nrm, uv, faces


def even(count):
    return np.linspace(0, 1, count + 1)


def cap_level(surface, level):
    """Nấm da: góc lấy dày ở chỗ mép gấp, thưa ở chỗ thoải"""
    rim = surface.rim
    count, top, under = [
        (80, [(0.12, 4), (0.27, 2), (0.42, 2), (0.56, 1), (0.69, 1), (0.8, 1), (0.89, 1), (0.95, 1)], [(0.05, 1), (0.13, 1), (0.25, 1), (0.42, 2), (0.6, 2), (0.8, 4), (1, 4)]),
        (40, [(0.25, 4), (0.5, 2), (0.72, 1), (0.9, 1)], [(0.1, 1), (0.34, 2), (0.66, 4), (1, 4)]),
        (20, [(0.45, 2), (0.84, 1)], [(0.16, 1), (0.62, 4), (1, 4)]),
    ][level]
    speed = np.linalg.norm(np.diff(surface.base[int(rim * (len(surface.base) - 1))], axis=0, append=surface.base[int(rim * (len(surface.base) - 1))][:1]), axis=-1)
    dense = speed / speed.mean() + 0.8 * surface.bend / surface.bend.mean()
    run = np.concatenate([[0], np.cumsum(dense)]) / dense.sum()
    angles = np.interp(even(count), run, np.linspace(0, 1, len(run)))
    draft = Draft()
    puff = 0.5
    draft.skin(surface, surface.charts[0], [(0, None)] + [(f * rim, angles[::k]) for f, k in top] + [(rim, angles)], puff)
    draft.skin(surface, surface.charts[1], [(rim, angles)] + [(rim + f * (1 - rim), angles[::k]) for f, k in under], puff)
    return draft.finish()


def lobes_level(surfaces, level):
    draft = Draft()
    for s in surfaces:
        big = s.rank < 6
        sides, ts = [
            (16 if big else 12, [0.07, 0.15, 0.24, 0.33, 0.42, 0.52, 0.63, 0.76, 0.9]),
            (9 if big else 7, [0.12, 0.27, 0.42, 0.6, 0.85]),
            (6 if big else 5, [0.19, 0.45] if not big else [0.17, 0.45]),
        ][level]
        rings = [(0, None)] + [(t, even(sides)) for t in ts]
        if level == 2:
            rings.append((0.85, even(3)))
        draft.skin(s, s.charts[0], rings)
    return draft.finish()


def pipes_level(surfaces, level):
    draft = Draft()
    for s in surfaces:
        big = s.rank < 3
        a, b = LIP
        sides, ts = [
            (20 if big else 16, [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.58, a + 0.03, a + 0.06, a + 0.09, b - 0.01, 0.83, 0.94] if big else [0, 0.16, 0.32, 0.46, 0.57, a + 0.03, a + 0.07, b - 0.02, 0.86]),
            (11 if big else 9, [0, 0.2, 0.42, a, (a + b) / 2, b, 0.9] if big else [0, 0.3, a, (a + b) / 2, b, 0.9]),
            (7 if big else 6, [0, 0.36, a + 0.01, b - 0.035] if big else [0, a + 0.01, b - 0.035]),
        ][level]
        draft.skin(s, s.charts[0], [(t, even(sides)) for t in ts] + [(1, None)])
    return draft.finish()


# ---------- quạt biển ----------

FAN_BOX = (-0.395, -0.04, 0.8)
BARK = 0.085


def fan_edge(angle):
    """Viền quạt nhìn từ tâm (0, 0.4): hơi lệch, có vài khuyết"""
    base = 0.345 + 0.028 * np.sin(3 * angle + 0.7) + 0.02 * np.sin(5 * angle + 2.1) + 0.014 * np.sin(8 * angle + 0.4)
    for where, deep, wide in ((1.05, 0.085, 0.13), (2.35, 0.06, 0.11), (0.15, 0.05, 0.12)):
        base = base - deep * np.exp(-((angle - where) / wide) ** 2)
    return base


def grow_fan(seed=5):
    """Nhánh mọc về phía chỗ còn trống, nên toả đều, cong mềm và không cắt nhau"""
    rng = np.random.default_rng(seed)
    cloud = rng.uniform([-0.4, 0.05], [0.4, 0.8], (14000, 2))
    off = cloud - [0, 0.4]
    angle = np.arctan2(off[:, 1], off[:, 0]) % TAU
    near_root = (np.abs(cloud[:, 0]) < 0.06 + (cloud[:, 1] - 0.05) * 1.25) & (cloud[:, 1] > 0.1)
    cloud = cloud[(np.hypot(*off.T) < fan_edge(angle)) & near_root]
    nodes = [np.array([0.0, y]) for y in np.arange(-0.04, 0.09, 0.006)]
    parent = [-1] + list(range(len(nodes) - 1))
    step, kill, reach = 0.006, 0.0125, 0.085
    for _ in range(400):
        tree = cKDTree(np.array(nodes))
        dist, index = tree.query(cloud)
        cloud, index, dist = cloud[dist > kill], index[dist > kill], dist[dist > kill]
        pull = dist < reach
        if not pull.any():
            break
        grown = False
        spots = np.array(nodes)
        for k in np.unique(index[pull]):
            way = unit(cloud[pull][index[pull] == k] - spots[k]).sum(0)
            # giữ đà cũ cho cong mềm
            way = unit(unit(way) + 0.9 * unit(spots[k] - spots[parent[k]]) + rng.normal(0, 0.12, 2))
            fresh = spots[k] + way * step
            if tree.query(fresh)[0] > step * 0.5:
                nodes.append(fresh)
                parent.append(int(k))
                grown = True
        if not grown:
            break
    nodes, parent = np.array(nodes), np.array(parent)
    children = [[] for _ in nodes]
    for k, p in enumerate(parent):
        if p >= 0:
            children[p].append(k)
    weight = np.ones(len(nodes))
    for k in range(len(nodes) - 1, 0, -1):
        if not children[k]:
            weight[k] = 1
        weight[parent[k]] += weight[k]
    for _ in range(10):
        target = nodes.copy()
        for k in range(1, len(nodes)):
            if children[k]:
                heir = max(children[k], key=lambda c: weight[c])
                target[k] = (nodes[parent[k]] + nodes[heir]) / 2
        nodes = nodes * 0.4 + target * 0.6
    radius = np.clip(0.00155 * (weight / 6) ** 0.36, 0.00165, 0.0135)
    strokes = [(nodes[parent[k]], nodes[k], radius[max(parent[k], 0)] if len(children[parent[k]]) < 2 else min(radius[parent[k]], radius[k] * 1.35), radius[k]) for k in range(1, len(nodes))]
    # vài chỗ ngọn bắc cầu sang nhánh bên như lưới quạt thật
    tree = cKDTree(nodes)
    for k in range(len(nodes)):
        if children[k] or rng.random() > 0.5:
            continue
        family, up = {k}, k
        for _ in range(14):
            up = max(parent[up], 0)
            family.add(up)
        for other in tree.query_ball_point(nodes[k], 0.022):
            if other not in family and nodes[other][1] > 0.1:
                strokes.append((nodes[k], nodes[other], 0.0016, 0.0016))
                break
    return strokes


def fan_atlas():
    rng = np.random.default_rng(8)
    spots, radii = [], []
    for a, b, ra, rb in grow_fan():
        n = max(2, int(np.linalg.norm(b - a) / 0.0009))
        f = np.linspace(0, 1, n)[:, None]
        spots.append(a + (b - a) * f)
        radii.append((ra + (rb - ra) * f)[:, 0])
    spots, radii = np.concatenate(spots), np.concatenate(radii)
    # polyp nhú hai bên nhánh làm mép sần nhẹ
    picks = rng.choice(len(spots), len(spots) // 7)
    bumps = spots[picks] + unit(rng.normal(size=(len(picks), 2))) * radii[picks, None] * 0.85
    spots, radii = np.concatenate([spots, bumps]), np.concatenate([radii, np.full(len(bumps), 0.0012)])
    full = SIZE * OVER
    x0, y0, span = FAN_BOX
    y, x = np.meshgrid(y0 + span * (1 - (np.arange(full) + 0.5) / full), x0 + span * (np.arange(full) + 0.5) / full, indexing='ij')
    at = np.stack([x, y], -1).reshape(-1, 2)
    # nhánh uốn nhẹ toàn cục
    at3 = np.column_stack([at, 0 * at[:, 0]])
    at = at + np.stack([noise(at3, 9, 1), noise(at3, 9, 2)], -1) * 0.007 * smooth(at[:, 1:], 0.05, 0.3)
    dist, index = cKDTree(spots).query(at, k=10, workers=THREADS)
    inside = radii[index] - dist
    best = inside.argmax(1)
    take = np.arange(len(at))
    edge = inside[take, best].reshape(full, full)
    thick = radii[index][take, best].reshape(full, full)
    tall = np.sqrt(np.maximum((np.square(radii[index]) - np.square(dist)).max(1), 0)).reshape(full, full)
    texel = span / SIZE
    alpha = np.clip(0.5 + edge / texel, 0, 1)
    dots = noise(at3, 330, 4).reshape(full, full)
    tone = 0.7 * (1 - 0.3 * smooth(thick, 0.002, 0.012)) * (1 + 0.16 * dots + 0.12 * noise(at3, 14, 5).reshape(full, full))
    tone *= 0.62 + 0.38 * np.clip(tall / np.maximum(thick, 1e-5), 0, 1)
    height = tall + 0.0005 * dots
    gy, gx = np.gradient(height, span / full)
    bump = np.stack([-gx, gy, np.ones_like(gx)], -1)
    bump[edge <= 0] = [0, 0, 1]
    bump = unit(bump * [0.8, 0.8, 1])
    # ô vỏ cây đặc ở góc dưới trái cho thân tròn
    bark = (x - x0 < BARK * span) & (y - y0 < BARK * span)
    grooves = noise(np.stack([x * 1.0, y * 0.25, 0 * x], -1), 260, 6)
    alpha[bark], tone[bark] = 1, 0.5 * (1 + 0.25 * grooves[bark])
    bump[bark] = unit(np.stack([0.5 * noise(np.stack([x * 1.0, y * 0.25, 0 * x], -1), 260, 7)[bark], 0 * x[bark], 1 + 0 * x[bark]], -1))
    small = shrink(alpha[..., None])
    solid = np.maximum(alpha, 0.02)[..., None]
    color = shrink(tone[..., None] * solid) / shrink(solid) * [1.02, 0.98, 0.97]
    bump = unit(shrink(bump))
    ao = 0.72 + 0.28 * shrink(np.clip(tall / np.maximum(thick, 1e-5), 0, 1)[..., None])
    packed = np.concatenate([ao, 0 * ao + 0.85, 0 * ao], -1).reshape(SIZE // 2, 2, SIZE // 2, 2, 3).mean((1, 3))
    print('sea_fan độ phủ', float((small > 0.4).mean()).__round__(3))
    picture = np.concatenate([to_srgb(color), small], -1)
    return (save('sea_fan_mau', picture, 82), save('sea_fan_phap', bump * 0.5 + 0.5, 82), save('sea_fan_ao', packed, 75)), small[..., 0]


def fan_sheet(x, y):
    """Mặt quạt cong nhiều múi: lòng chảo nông cộng gợn dọc"""
    depth = 0.1 * (x / 0.39) ** 2 * smooth(y, 0, 0.35) + 0.035 * np.sin(x * 13 + y * 3) * smooth(y, 0.1, 0.5) + 0.05 * np.sin(y * 5.2 + 0.5) * smooth(y, 0.05, 0.4) - 0.045 * smooth(y, 0.05, 0.4)
    return np.stack([x, depth, y], -1)


def fan_level(alpha, level):
    x0, y0, span = FAN_BOX
    main, left, right, trunk = [((16, 13), (8, 8), (6, 6), (6, 3)), ((7, 6), (3, 4), (2, 3), (4, 2)), ((4, 3), (2, 2), (2, 2), None)][level]
    mask = alpha > 0.3
    mask[:, :] = mask
    corner = int(SIZE * BARK) + 1
    mask[-corner:, :corner] = False
    rows = np.flatnonzero(mask.any(1))
    top = y0 + span * (1 - rows[0] / SIZE) + 0.002
    left_side = np.array([np.flatnonzero(mask[r])[0] if mask[r].any() else SIZE for r in range(SIZE)]) / SIZE * span + x0
    right_side = np.array([np.flatnonzero(mask[r])[-1] + 1 if mask[r].any() else 0 for r in range(SIZE)]) / SIZE * span + x0
    row_of = lambda y: np.clip(((1 - (y - y0) / span) * SIZE).astype(int), 0, SIZE - 1)
    draft = Draft()

    def card(grid, place):
        nx, ny = grid
        heights = -0.035 + (top + 0.035) * np.linspace(0, 1, ny + 1) ** 0.9
        edges = []
        for k, y in enumerate(heights):
            # viền chọn rộng nhất trong hai nửa khoảng kề để dây cung không cắt mất ngọn
            low, high = heights[max(k - 1, 0)], heights[min(k + 1, ny)]
            band = row_of(np.linspace(y + (low - y) * 0.6, y + (high - y) * 0.6, 40))
            edges.append((left_side[band].min() - 0.004, right_side[band].max() + 0.004))
        x = np.array([np.linspace(a, b, nx + 1) for a, b in edges])
        y = np.repeat(heights[:, None], nx + 1, 1)
        spot, e = fan_sheet(x, y), 1e-3
        normal = unit(np.cross(fan_sheet(x + e, y) - spot, fan_sheet(x, y + e) - spot))
        pos, normal = place(spot), place(normal, True)
        uv = np.stack([(x - x0) / span, (y - y0) / span], -1)
        ids = np.array(draft.add(pos.reshape(-1, 3), normal.reshape(-1, 3), uv.reshape(-1, 2))).reshape(ny + 1, nx + 1)
        for j in range(ny):
            for i in range(nx):
                a, b, c, d = ids[j, i], ids[j, i + 1], ids[j + 1, i + 1], ids[j + 1, i]
                draft.faces += [(a, b, c), (a, c, d)] if (i + j) % 2 else [(a, b, d), (b, c, d)]

    def placer(yaw, lean, scale, mirror, lift):
        cy, sy, cl, sl = math.cos(yaw), math.sin(yaw), math.cos(lean), math.sin(lean)
        spin = np.array([[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]]) @ np.array([[1, 0, 0], [0, cl, -sl], [0, sl, cl]])

        def place(v, direction=False):
            v = v * [mirror, 1, 1]
            # gương lật chiều pháp tuyến đã tự đúng vì chỉ đổi dấu x
            return v @ spin.T if direction else v @ spin.T * scale + [0, 0, lift]
        return place

    card(main, placer(0, 0, 1, 1, 0))
    card(left, placer(0.62, 0.2, 0.62, -1, 0.0))
    card(right, placer(-0.75, -0.24, 0.5, 1, 0.0))
    if trunk:
        sides, steps = trunk
        t = np.linspace(0, 1, steps + 1)
        ring = even(sides)
        wide = 0.0125 + 0.022 * (1 - t) ** 3
        height = -0.035 + 0.125 * t
        ids = []
        for k in range(steps + 1):
            centre = fan_sheet(np.array(0.0), np.array(height[k])) * [1, 1, 1]
            out = np.stack([np.cos(ring * TAU), np.sin(ring * TAU), 0 * ring], -1)
            uv = np.stack([0.008 + ring * (BARK - 0.02), np.full(len(ring), 0.008 + t[k] * (BARK - 0.02))], -1)
            ids.append(list(zip(ring, draft.add(centre + out * wide[k], unit(out + [0, 0, 0.3]), uv))))
        for a, b in zip(ids, ids[1:]):
            draft.faces += zip_rings(a, b)
    return draft.finish()


# ---------- đóng gói ----------

def occlusion_socket():
    """Nhóm node mà bộ xuất glTF đọc để ghi ảnh che khuất"""
    group = bpy.data.node_groups.get('glTF Material Output')
    if not group:
        group = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        group.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    return group


def material(name, paths, cut=False):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    made.use_backface_culling = not cut
    nodes, links = made.node_tree.nodes, made.node_tree.links
    surface = nodes['Principled BSDF']
    surface.inputs['Metallic'].default_value = 0
    color, bump, packed = (nodes.new('ShaderNodeTexImage') for _ in range(3))
    for node, path in zip((color, bump, packed), paths):
        node.image = bpy.data.images.load(str(path))
    bump.image.colorspace_settings.name = packed.image.colorspace_settings.name = 'Non-Color'
    links.new(color.outputs['Color'], surface.inputs['Base Color'])
    turn = nodes.new('ShaderNodeNormalMap')
    links.new(bump.outputs['Color'], turn.inputs['Color'])
    links.new(turn.outputs['Normal'], surface.inputs['Normal'])
    split, extra = nodes.new('ShaderNodeSeparateColor'), nodes.new('ShaderNodeGroup')
    extra.node_tree = occlusion_socket()
    links.new(packed.outputs['Color'], split.inputs['Color'])
    links.new(split.outputs['Green'], surface.inputs['Roughness'])
    links.new(split.outputs['Blue'], surface.inputs['Metallic'])
    links.new(split.outputs['Red'], extra.inputs['Occlusion'])
    if cut:
        test = nodes.new('ShaderNodeMath')
        test.operation = 'GREATER_THAN'
        test.inputs[1].default_value = 0.4
        links.new(color.outputs['Alpha'], test.inputs[0])
        links.new(test.outputs[0], surface.inputs['Alpha'])
    return made


def node(name, data, sway, look):
    pos, nrm, uv, faces = data
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(pos.tolist(), [], faces.tolist())
    mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', uv[faces.ravel()].ravel())
    mesh.attributes.new('_SWAY', 'FLOAT', 'POINT').data.foreach_set('value', np.clip(sway(pos), 0, 1))
    mesh.shade_smooth()
    mesh.normals_split_custom_set_from_vertices(nrm.tolist())
    mesh.materials.append(look)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    print(name, len(mesh.polygons), 'tam giác', pos.min(0).round(3), pos.max(0).round(3))
    return obj


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cap, lobes, pipes = soft_coral(), soft_coral_b(), tube_sponge()
    for group, reach in ((cap, 0.12), (lobes, 0.12), (pipes, 0.15)):
        occlusion(group, reach)
    soft = material('soft_coral', atlas('soft_coral', cap + lobes))
    sponge = material('tube_sponge', atlas('tube_sponge', pipes))
    images, alpha = fan_atlas()
    fan = material('sea_fan', images, cut=True)
    # ngọn đong đưa bằng bản cũ: san hô mềm 0.8, ống cứng 0.25, quạt 1
    soft_sway = lambda p: 0.8 * smooth(p[:, 2] + 0.35 * np.hypot(p[:, 0], p[:, 1]), 0, 0.2)
    sponge_sway = lambda p: 0.25 * np.clip(p[:, 2] / 0.45, 0, 1) ** 1.2
    fan_sway = lambda p: np.clip(p[:, 2] / 0.755, 0, 1) ** 1.5
    made = []
    for level in range(3):
        made.append(node(f'soft_coral_LOD{level}', cap_level(cap[0], level), soft_sway, soft))
        made.append(node(f'soft_coral_b_LOD{level}', lobes_level(lobes, level), soft_sway, soft))
        made.append(node(f'tube_sponge_LOD{level}', pipes_level(pipes, level), sponge_sway, sponge))
        made.append(node(f'sea_fan_LOD{level}', fan_level(alpha, level), fan_sway, fan))
    bpy.ops.object.select_all(action='DESELECT')
    for obj in made:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(OUT), use_selection=True, export_format='GLB', export_image_format='AUTO', export_yup=True,
                              export_attributes=True, export_vertex_color='NONE', export_animations=False)
    print(OUT, OUT.stat().st_size, {p.name: p.stat().st_size for p in sorted(WORK.iterdir())})


if __name__ == '__main__':
    main()
