"""Chuyển động trên bờ mà ai cũng dùng: đứng, đi, đi nhanh, chạy, bưng. Việc riêng của dân bến ở tools/npc/src/clips.py.

Clip đi, đi nhanh, chạy đứng tại chỗ: bàn chân chạm đất lùi đều đúng tốc độ *_SPEED. Muốn đi tốc độ khác thì đổi nhịp phát theo tỉ lệ.
Thúng của clip carry gắn vào xương chest, vì hai tay đứng yên so với ngực.
"""
from dataclasses import dataclass
from functools import lru_cache
import numpy as np
from scipy.interpolate import PchipInterpolator
from rig import ARM_LENGTH, HIP, LEG_LENGTH, R, SIDES, STYLE, TAU, body, bump, cos, foot, gaze, hang, legs, reach, room, rx, ry, rz, settle, sin, trunk

WALK_SPEED, STRIDE_SPEED, RUN_SPEED, CARRY_SPEED = 1.3, 2.2, 3.0, 1.0          # m/s


def contrapposto(u, side, shift, free, tilt):
    """Dồn trọng lượng lên chân `side` (1 trái, -1 phải); free: (x, z, xoè) của chân thả lỏng, x theo bề rộng hông."""
    sway = STYLE['sway']
    o = {'root': np.array([side * (.24 * HIP + shift), 0, -.0012 * STYLE['stoop']])}
    body(o, hips=rx(2) * ry(side * 5) * rz(side * sway * tilt))
    loaded = (.95 * HIP, -.03, 6)
    feet = [foot(s, (loaded if k == side else free)[0], (loaded if k == side else free)[1], yaw=(loaded if k == side else free)[2]) for s, k in SIDES]
    settle(o, feet, .998)
    return o


def stand(u):
    t, e = TAU * u, STYLE['energy']
    breath, look = sin(t), bump(u, .30, .88)
    o = contrapposto(u, 1, .006 * sin(t - .8), (1.25 * HIP, .09, 24), 6 + .5 * sin(t - .8))
    C = trunk(o, rz(-4.5) * rx(-1 - .5 * breath), rz(-5 - .4 * sin(t - .8)) * ry(-3 - 2 * look) * rx(-.5 - 1.1 * breath))
    gaze(o, C, 3 + .8 * sin(t - .7) - 2 * look, 3 - 24 * e * look, 1.5 - 3 * look)
    for s, k in SIDES:
        lag = sin(t - .9 - .3 * k)
        hang(o, s, C, -3 + 2 * k + 1.1 * lag, 15 - 4 * k + 1.5 * lag, 1 - 2 * k, .4 + .9 * breath)
    return o


@dataclass(eq=False)
class Gait:
    speed: float
    beat: float          # giây, một chu kỳ hai bước, ứng với chân dài 0,86 m; người chân ngắn bước nhanh hơn
    stance: float        # phần chu kỳ bàn chân chạm đất
    front: float         # lúc chạm đất bàn chân ở trước hông mấy phần sải chống
    width: float         # khoảng dang chân theo bề rộng hông
    pitch: dict          # {pha: góc bàn chân}
    lift: float          # mét, nhấc thêm khi đưa chân
    reach: float         # chân duỗi tối đa
    bob: float           # mét, hông nhún
    low: float           # pha hông thấp nhất
    yaw: float           # độ xoè mũi chân

    def __post_init__(self):
        self.seconds = self.beat * np.sqrt(LEG_LENGTH / .86)
        p, a = np.array(sorted(self.pitch.items())).T
        self.angle = PchipInterpolator(np.r_[p - 1, p, p + 1], np.tile(a, 3))


WALK = Gait(WALK_SPEED, 1.03, .62, .40, .55, {0: -20, .09: 0, .36: 0, .50: 13, .62: 50, .70: 60, .84: 10, .94: -18}, .035, .997, .023, .03, 7)
STRIDE = Gait(STRIDE_SPEED, .80, .54, .40, .48, {0: -26, .08: 0, .24: 0, .40: 24, .54: 62, .63: 70, .80: 12, .93: -24}, .045, .998, .024, .05, 5)
CARRY = Gait(CARRY_SPEED, 1.08, .66, .40, .80, {0: -12, .09: 0, .38: 0, .54: 13, .66: 42, .73: 48, .87: 6, .95: -11}, .025, .99, .014, .04, 11)
RUN = Gait(RUN_SPEED, .68, .33, .35, .42, {0: -7, .05: 0, .13: 0, .24: 22, .33: 58, .41: 80, .52: 95, .68: 62, .86: 2, .95: -8}, .13, .988, .030, .14, 4)


def step(g, s, u):
    """Bàn chân ở pha u của chu kỳ; pha 0 là lúc chân trái chạm đất."""
    p = (u + (0 if s == 'l' else .5)) % 1
    travel, lift = g.speed * g.seconds, 0.
    if p < g.stance:
        z = -p
    else:
        # Hermite: rời đất khớp tốc độ lùi của mặt đất, sắp chạm đất thì lùi về chậm hơn cho khỏi với chân quá xa
        q, v = (p - g.stance) / (1 - g.stance), -(1 - g.stance)
        z = -g.stance + g.stance * q * q * (3 - 2 * q) + v * (q * (1 - q) ** 2 - .5 * q * q * (1 - q))
        lift = g.lift * sin(np.pi * q) ** 2
    return foot(s, g.width * HIP, (z + g.front * g.stance) * travel, float(g.angle(p)), g.yaw, lift)


def pelvis(g, u, lean):
    t, sway = TAU * u, STYLE['sway']
    o = {'root': np.array([.016 * sway * sin(t - .35), -g.bob * cos(2 * (t - TAU * g.low)), 0])}
    body(o, hips=ry(-5.5 * cos(t)) * rx(lean) * rz(sway * 3.6 * sin(t - .25)))
    return o, [step(g, s, u) for s, _ in SIDES]


@lru_cache
def ride(g, lean, sway):
    """Độ cao hông cho cả chu kỳ: cao nhất có thể mà không chân nào bị duỗi quá."""
    return min(room(*pelvis(g, u, lean), g.reach) for u in np.linspace(0, 1, 96, endpoint=False))


def locomote(g, u, lean):
    o, feet = pelvis(g, u, lean)
    o['root'][1] += ride(g, lean, STYLE['sway'])
    legs(o, feet, g.yaw)
    return o


def walk(u):
    t, e, sway = TAU * u, STYLE['energy'], STYLE['sway']
    o = locomote(WALK, u, 3)
    C = trunk(o, ry(5 * cos(t - .1)) * rz(-2 * sway * sin(t - .25)), ry(6.5 * cos(t - .2)) * rz(-2.2 * sway * sin(t - .3)) * rx(-1 + .8 * cos(2 * t)))
    gaze(o, C, 3 + .8 * sin(2 * t), 1.5 * cos(t - .5), .8 * sin(t))
    for s, k in SIDES:
        ahead = -k * cos(t - .15)                          # tay đưa ngược với chân cùng bên
        late = -k * cos(t - .55)
        hang(o, s, C, -2 + 18 * e * ahead, 19 + 9 * e * late, 0, .6 * ahead, 4 + 4 * ahead)
    return o


def stride(u):
    t, e, sway = TAU * u, STYLE['energy'], STYLE['sway']
    o = locomote(STRIDE, u, 4)
    C = trunk(o, ry(6.5 * cos(t - .1)) * rz(-2 * sway * sin(t - .25)), ry(8.5 * cos(t - .2)) * rz(-2 * sway * sin(t - .3)) * rx(-1 + cos(2 * t)))
    gaze(o, C, 2 + sin(2 * t), 1.5 * cos(t - .5), .8 * sin(t))
    for s, k in SIDES:
        ahead, late = -k * cos(t - .12), -k * cos(t - .5)
        hang(o, s, C, -3 + 25 * e * ahead, 30 + 14 * e * late, 1, .8 * ahead, 5 + 5 * ahead)
    return o


def run(u):
    t, e, sway = TAU * u, STYLE['energy'], STYLE['sway']
    o = locomote(RUN, u, 4)
    C = trunk(o, ry(6 * cos(t + .1)) * rz(-1.8 * sway * sin(t - .25)) * rx(3.5), ry(9 * cos(t)) * rz(-1.8 * sway * sin(t - .25)) * rx(3 + 1.5 * cos(2 * t - 1)))
    gaze(o, C, 4 + 1.2 * sin(2 * t), 2 * cos(t - .5))
    for s, k in SIDES:
        ahead = -k * cos(t + .1)
        hang(o, s, C, -10 + 27 * e * ahead, 82 + 8 * -k * cos(t - .4), 3, 1 + ahead, 16 + 9 * ahead, 62)
    return o


def carry(u):
    t, sway = TAU * u, STYLE['sway']
    o = locomote(CARRY, u, 1)
    C = trunk(o, ry(3 * cos(t - .1)) * rz(-1.8 * sway * sin(t - .25)) * rx(-4), ry(2.5 * cos(t - .2)) * rz(-1.6 * sway * sin(t - .3)) * rx(-4))
    gaze(o, C, 2 + 1.2 * sin(2 * t), 2 * cos(t - .5))
    # thúng đứng yên so với ngực (gắn vào xương chest), hai cẳng tay đỡ dưới đáy
    for s, _ in SIDES:
        reach(o, s, R.identity(), ARM_LENGTH * np.array([0, -.66, .50]), (.35, -.6, -1), (-.45, .12, 1), (-.75, .8, 0), -2, 40)
    return o


CLIPS = {'stand': (4.0, 33, stand), 'walk': (WALK.seconds, 41, walk), 'stride': (STRIDE.seconds, 41, stride), 'run': (RUN.seconds, 41, run), 'carry': (CARRY.seconds, 41, carry)}
