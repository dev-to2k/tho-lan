"""Chuyển động của người ở bến, cửa vào cho npc.py. Đồ nghề ở tools/diver/src/rig.py; đứng, đi, chạy, bưng ở land.py bên đó.

clips = for_person(c, names) lấy đúng những clip một người cần, theo nét MOTION trong chars/<tên>.py.
anchors(names) cho biết món đồ của từng clip gắn vào đâu (xem PROPS).
"""
from dataclasses import replace
import numpy as np
import land
from land import RUN, WALK, contrapposto, locomote
from rig import (ARM_LENGTH, BUTTOCK, GROUND, HIP, J, LEG_LENGTH, MH, R, SIDES, STYLE, TAU, body, bump, cos, flesh, foot, gaze, grab, grip, hang, legs,
                 reach, rx, ry, rz, settle, sin, to_model, track, trunk, world)

YOKE_SPEED, PLAY_SPEED = 1.1, 2.0                          # m/s
# độ cao tính từ đất, mét
SEAT_HEIGHT, WASH_HEIGHT, BASKET_HEIGHT, RACK_HEIGHT, COUNTER_HEIGHT = .35, .45, .75, .90, .85
MOUTH = to_model(MH['oris05'][0]) - J['head']
above = lambda x, height, z: np.array([x, GROUND + height, z])


def hold(u, a, b, c, d):
    """0 -> 1 trong [a, b], giữ tới c, về 0 ở d."""
    ease = lambda x: x * x * (3 - 2 * x)
    return ease(np.clip((u - a) / (b - a), 0, 1)) * (1 - ease(np.clip((u - c) / (d - c), 0, 1)))


def look_at(o, C, target, share=.85, tilt=0.):
    """Nhìn vào một điểm; share < 1 vì mắt liếc thêm phần còn lại."""
    x, y, z = target - world(o, 'neck')[0] - C.apply(J['head'] - J['neck'])
    gaze(o, C, share * np.degrees(np.arctan2(-y, np.hypot(x, z))), share * np.degrees(np.arctan2(x, np.hypot(y, z))), tilt)


def talk(u):
    t, e = TAU * u, STYLE['energy']
    breath = sin(t + 1)
    o = contrapposto(u, -1, .010 * sin(t - .5), (1.25 * HIP, .055, 16), 3 + sin(t - .5))
    lean = 1.5 + 2 * sin(t - .9)
    C = trunk(o, rz(2.2) * rx(lean), rz(2.5) * ry(3.5 * sin(t - .6)) * rx(lean - 1 - .8 * breath))
    # gật nhẹ theo nhịp nói, mặt giữ về phía người nghe
    nod = 4.5 * bump(u, .10, .26) + 3.5 * bump(u, .28, .42) + 5 * bump(u, .62, .80)
    gaze(o, C, 1 + e * nod, 4 * sin(t - .4) + 2 * sin(2 * t), 3 * sin(t + .6))
    # tay phải: đưa lên, nhấn hai nhịp, mở lòng bàn tay ra ngoài rồi hạ; tính theo chiều dài tay từ khớp vai
    times = (0, .13, .22, .31, .41, .56, .70, .86)
    wrist = track(u, times, [(.08, -.72, .34), (-.10, -.47, .50), (-.07, -.57, .52), (-.10, -.48, .52), (-.02, -.54, .53), (.17, -.50, .50), (.19, -.55, .48), (.11, -.72, .36)])
    fingers = track(u, times, [(-.25, -.5, 1), (-.45, .45, 1), (-.35, .05, 1), (-.4, .4, 1), (-.2, .15, 1), (.35, .30, 1), (.4, .12, 1), (0, -.35, 1)])
    palm = track(u, times, [(-1, .1, 0), (-1, .25, .1), (-1, .2, 0), (-1, .3, .1), (-.9, .6, 0), (-.55, 1, -.2), (-.5, 1, -.1), (-.9, .5, 0)])
    low = np.array([.08, -.88, .22])
    reach(o, 'r', C, ARM_LENGTH * (low + (wrist - low) * min(1, .45 + .55 * e)), (.30, -.7, -.9), fingers, palm, 1 + 2 * bump(u, .45, .75), 36 + 8 * sin(t + 2))
    # tay trái gần như buông, chỉ nhấc theo lúc mở tay
    join = e * bump(u, .38, .86)
    hang(o, 'l', C, 4 + 5 * join + 1.5 * sin(t), 24 + 42 * join, 2 * join, 1 + breath, 8 + 2 * join)
    return o


# ---------- ngồi ----------
def seated(u, lean, left, right):
    """Ngồi trên mặt ghế cao SEAT_HEIGHT; left, right: (x, z, xoè) của bàn chân."""
    o = {'root': np.array([.004 * sin(TAU * u), GROUND + SEAT_HEIGHT + .62 * BUTTOCK, 0])}
    body(o, hips=rx(lean + .6 * sin(TAU * u)) * rz(.6 * sin(TAU * u)))
    legs(o, [foot(s, x * HIP, z * LEG_LENGTH, yaw=yaw) for (s, _), (x, z, yaw) in zip(SIDES, (left, right))], 20)
    return o


def mend(u):
    t, e = TAU * u, STYLE['energy']
    o = seated(u, 4, (1.9, .47, 14), (1.6, .36, 18))
    pull = bump(u, .22, .50) + .8 * bump(u, .72, .98)     # hai mũi vá mỗi vòng
    C = trunk(o, rx(15 + .6 * sin(t)) * rz(-1.5 * pull), rx(15 - .9 * sin(t)) * ry(-4 * pull))
    gaze(o, C, 42 - 4 * pull, 3 - 7 * pull, 3)
    chest = world(o, 'chest')[0]
    lap = o['root'] + np.array([0, .10, .40]) * LEG_LENGTH

    def hand(s, at, *rest):
        k = 1 if s == 'l' else -1
        shoulder = chest + C.apply(J['upperarm_' + s] - J['chest'])
        reach(o, s, C, (lap + np.asarray(at) * ARM_LENGTH * [k, 1, 1] - shoulder) * [k, 1, 1], *rest)
    hand('l', (.17, .16 + .015 * sin(2 * t), .03), (1, -.35, -.35), (-.75, -.1, .75), (-.5, -.5, -.7), 1, 46)
    at = track(u, (0, .12, .22, .36, .50, .62, .72, .85), [(.14, .20, .04), (.08, .14, .10), (.10, .15, .08), (.36, .42, .06), (.15, .21, .03), (.08, .14, .10), (.10, .15, .08), (.32, .38, .08)])
    hand('r', np.array([.14, .2, .04]) + (at - [.14, .2, .04]) * (.5 + .5 * e), (1, -.45, -.35), (-.8 + .5 * pull, -.25 + .3 * pull, .8), (-.5, -.8, -.3 - .3 * pull), 2 * pull, 52)
    return o


def on_thigh(o, s, share, up):
    """Điểm nằm trên mặt đùi, share phần đường từ hông tới gối."""
    hip, knee = world(o, 'thigh_' + s)[0], world(o, 'shin_' + s)[0]
    return hip + share * (knee - hip) + [0, up, 0]


def sit(u):
    t, e = TAU * u, STYLE['energy']
    breath = sin(2 * t)
    o = seated(u, -4, (1.75, .50, 16), (1.55, .40, 20))
    drink, sip = hold(u, .30, .44, .60, .76), bump(u, .42, .62)
    C = trunk(o, rx(11 - 3 * drink) * rz(1.5), rx(9 - .9 * breath - 3 * drink) * ry(3 - 3 * drink) * rz(1.5))
    far = bump(u, .74, 1.02) + bump(u, -.02, .26)              # ngó ra biển lúc không uống
    gaze(o, C, 5 - 5 * far - 12 * sip, 6 * (1 - drink) + 14 * e * far, 2)
    grab(o, 'l', on_thigh(o, 'l', .70, .085), (.45, -.5, -1), (-.35, -.25, 1), (-.15, -1, -.2), 1, 34)
    # ly luôn đứng thẳng, chỉ nghiêng về miệng lúc hớp
    at, face = world(o, 'head')
    rest, lips = on_thigh(o, 'r', .70, .125), at + face.apply(MOUTH + [0, -.040, .046])
    turn = rx(-32 * sip) * ry(-25 - 40 * drink)
    grab(o, 'r', rest + (lips - rest) * drink + np.array([-.04, 0, .07]) * sin(np.pi * drink), (.55, -.8, -.3), turn.apply([0, 0, 1]), turn.apply([-1, 0, 0]), 1 + 4 * drink, 52)
    return o


# ---------- đi gánh, chạy chơi ----------
YOKE = replace(WALK, speed=YOKE_SPEED, beat=.92, bob=.027, width=.45, reach=.996)
PLAY = replace(RUN, speed=PLAY_SPEED, beat=.66, stance=.36, width=.55, yaw=6)
# đòn gánh nằm trên vai phải, giữa cổ và khớp vai
_x, _z = -.62 * J['upperarm_l'][0], J['upperarm_l'][2]
_vai = flesh('chest', 'shoulder_r', 'upperarm_r')
POLE = np.array([_x, _vai[np.hypot(_vai[:, 0] - _x, _vai[:, 2] - _z) < .03][:, 1].max() + .018, _z])


def pole(o):
    at, C = world(o, 'chest')
    return at + C.apply(POLE - J['chest'])


def yoke(u):
    t, e = TAU * u, STYLE['energy']
    o = locomote(YOKE, u, 4)
    # ngực không xoay theo hông để đòn gánh giữ hướng
    C = trunk(o, ry(2.7 * cos(t)) * rz(-1.8 * sin(t - .25)), ry(2.8 * cos(t)) * rz(2 - 1.6 * sin(t - .25)) * rx(1.5))
    gaze(o, C, 4 + 1.2 * sin(2 * t), 3, 3)
    grab(o, 'r', pole(o) + [0, .012, .62 * ARM_LENGTH], (.55, -1, .1), (-.85, .5, .25), (-.45, -.9, 0), 5, 58)
    ahead = -cos(t - .15)
    hang(o, 'l', C, 20 * e * ahead, 24 + 8 * ahead, 7, 0, 3)
    return o


def play(u):
    """Trẻ con chạy: tay thả lỏng dang ra, người lắc lư, mặt ngửa."""
    t, e = TAU * u, STYLE['energy']
    o = locomote(PLAY, u, 4)
    C = trunk(o, ry(6 * cos(t)) * rz(-3 * sin(t)) * rx(2), ry(9 * cos(t - .1)) * rz(-4 * sin(t - .2)) * rx(2))
    gaze(o, C, -3 + 2 * sin(2 * t), 4 * cos(t - .5), 5 * sin(t - .4))
    for s, k in SIDES:
        ahead = -k * cos(t - .1)
        hang(o, s, C, -4 + 30 * e * ahead, 48 + 16 * -k * cos(t - .6), 24 + 7 * sin(2 * t - .6), 3 + 2 * ahead, -4, 30)
    return o


# ---------- việc đứng ----------
def working(lean, left, right, reach, shift=0.):
    """Đứng làm việc, người cúi lean độ từ hông; left, right: (x, z, xoè) của bàn chân."""
    o = {'root': np.array([shift, 0, -.0022 * lean])}
    body(o, hips=rx(lean) * rz(-40 * shift))
    settle(o, [foot(s, x * HIP, z * LEG_LENGTH, yaw=yaw) for (s, _), (x, z, yaw) in zip(SIDES, (left, right))], reach, 12)
    return o


def scrub(u):
    t, e = TAU * u, STYLE['energy']
    a, rinse = 5 * t, hold(u, .66, .74, .90, .98)              # năm vòng chà, cuối clip nhấc lên vẩy nước
    scrubbing = e * (1 - rinse)
    o = working(46, (1.6, .17, 16), (1.5, .03, 20), .955, .008 * scrubbing * sin(a))
    C = trunk(o, rx(20 - 4 * rinse) * ry(2 * scrubbing * sin(a)), rx(15 - 4 * rinse) * ry(3 * scrubbing * sin(a)))
    work = above(0, WASH_HEIGHT, .60 * LEG_LENGTH)
    gaze(o, C, 62 - 8 * rinse, 3 * scrubbing * sin(a))
    shake = np.array([.016 * sin(9 * t), .10 + .02 * sin(9 * t + 1), -.03]) * rinse
    grab(o, 'r', work + [-.07, .03, 0] + np.array([.075 * sin(a), 0, .085 * cos(a)]) * scrubbing + shake, (1, .1, -.5), (-.35, -.55, 1), (-.25, -1, -.45), 0, 40)
    grab(o, 'l', work + [.15, .04, .01 * scrubbing * cos(a)] + shake, (1, .1, -.5), (-.5, -.6, .9), (-.8, -.6, -.4), 0, 52)
    return o


FISH_BASKET, RACK = above(-.38, BASKET_HEIGHT, .24), above(0, RACK_HEIGHT, .49)


def dry(u):
    t = TAU * u
    down = bump(u, -.20, .20) + bump(u, .80, 1.20)             # khom lấy cá trong rổ bên phải
    lay = hold(u, .22, .38, .52, .66)                          # chồm tới trải cá lên giàn
    o = working(5 + 9 * down + 9 * lay, (1.15, .02, 10), (1.25, -.04, 16), .992 - .012 * down, .012 - .035 * down)
    C = trunk(o, rx(3 + 6 * down + 3 * lay) * ry(-9 * down) * rz(-4 * down), rx(3 + 4 * down + 4 * lay - sin(2 * t)) * ry(-13 * down + 3 * lay) * rz(-3 * down))
    right = track(u, (0, .12, .24, .37, .50, .62, .84), [FISH_BASKET, RACK + [-.27, .12, -.10], RACK + [-.13, .14, -.03], RACK + [-.11, .035, .04],
                                                         RACK + [-.05, .035, .07], RACK + [-.16, .09, -.03], FISH_BASKET + [.02, .15, .03]])
    left = track(u, (0, .24, .37, .50, .72), [RACK + [.16, .05, -.03], RACK + [.07, .13, -.02], RACK + [.08, .035, .04], RACK + [.15, .035, .07], RACK + [.18, .045, 0]])
    look_at(o, C, right, .75)
    grab(o, 'r', right, (.8, -.7, -.6), (-.15 - .2 * lay, -.45, 1), (-.25, -1, -.45), 1, 50 - 22 * bump(u, .40, .60))
    grab(o, 'l', left, (.8, -.7, -.6), (-.3, -.35, 1), (-.25, -1, -.35), 1, 40)
    return o


GLASS, POT = above(.07, COUNTER_HEIGHT + .05, .40), above(-.20, COUNTER_HEIGHT + .09, .36)


def pour(u):
    t = TAU * u
    flow = hold(u, .24, .34, .52, .60)
    serve = bump(u, .66, 1.0)                                  # đẩy ly cho khách, ngẩng lên
    o = working(5 + 2 * flow + 2 * serve, (1.1, -.02, 12), (1.2, .03, 14), .994, .010 * sin(t))
    C = trunk(o, rx(5 + 3 * flow), rx(5 + 3 * flow - sin(2 * t)) * ry(3 * flow - 3 * serve) * rz(-2 * flow))
    right = track(u, (0, .12, .30, .44, .54, .66, .78, .90), [POT, POT + [0, .11, .02], GLASS + [-.17, .17, .01], GLASS + [-.17, .25, .01],
                                                              GLASS + [-.17, .19, .01], POT + [.01, .12, .02], POT, POT])
    glass = GLASS + [0, 0, .07 * serve]
    customer = above(.25, 1.45, 1.6)
    look_at(o, C, glass + serve * (customer - glass), .8, 2 * sin(t))
    # ấm nghiêng về phía ly: cổ tay sấp lại
    turn = rz(58 * flow) * ry(-8)
    grab(o, 'r', right, (.9, -.5 + .5 * flow, -.6), turn.apply([0, 0, 1]), turn.apply([-1, 0, 0]), 1 + 4 * flow, 62)
    grab(o, 'l', glass + [.035, 0, 0], (.7, -.8, -.5), (-.3, 0, 1), (-1, 0, -.3), 0, 48)
    return o


CLIPS = {**land.CLIPS, 'talk': (4.0, 49, talk), 'mend': (4.0, 41, mend), 'sit': (6.0, 61, sit), 'yoke': (YOKE.seconds, 41, yoke), 'play': (PLAY.seconds, 41, play),
         'scrub': (4.0, 81, scrub), 'dry': (5.0, 61, dry), 'pour': (6.0, 61, pour)}

# {clip: {món đồ: (xương hoặc None, pha lúc món đồ đứng thẳng, điểm đặt trong hệ thế giới lúc đó)}}. None: để yên trên mặt đất.
# Điểm đặt: tâm món đồ cầm tay, giữa đòn gánh, giữa đáy thúng, giữa mặt ghế, mặt bàn, mặt giàn. Cá ở clip dry chỉ nằm trong tay khi u < .40.
PROPS = {
    'carry': {'basket': ('chest', 0., lambda o: (grip(o, 'l') + grip(o, 'r')) / 2)},
    'mend': {'seat': (None, 0., lambda o: above(0, SEAT_HEIGHT, -.02)), 'needle': ('hand_r', 0., lambda o: grip(o, 'r')), 'net': ('hand_l', 0., lambda o: grip(o, 'l'))},
    'sit': {'seat': (None, 0., lambda o: above(0, SEAT_HEIGHT, -.02)), 'cup': ('hand_r', 0., lambda o: grip(o, 'r'))},
    'yoke': {'pole': ('chest', 0., pole)},
    'scrub': {'work': (None, 0., lambda o: above(0, WASH_HEIGHT, .60 * LEG_LENGTH)), 'brush': ('hand_r', 0., lambda o: grip(o, 'r'))},
    'dry': {'basket': (None, 0., lambda o: FISH_BASKET), 'rack': (None, 0., lambda o: RACK), 'fish': ('hand_r', .30, lambda o: grip(o, 'r'))},
    'pour': {'counter': (None, 0., lambda o: above(0, COUNTER_HEIGHT, .40)), 'pot': ('hand_r', 0., lambda o: grip(o, 'r')), 'glass': ('hand_l', 0., lambda o: grip(o, 'l'))},
}


def anchors(names):
    """{clip: {món: dict(bone, offset, turn)}} cho người đang nạp, ghi được ra JSON. offset (mét) và turn (quaternion xyzw) trong hệ của xương,
    gắn thẳng vào node con; món đồ dựng với +Y lên, +Z ra trước. bone None thì offset tính từ điểm trên đất ngay dưới gốc người."""
    out = {}
    for clip in names:
        out[clip] = {}
        for prop, (bone, u, point) in PROPS.get(clip, {}).items():
            o = CLIPS[clip][2](u)
            at, turn = world(o, bone) if bone else (above(0, 0, 0), R.identity())
            out[clip][prop] = dict(bone=bone, offset=turn.inv().apply(point(o) - at).round(4).tolist(), turn=turn.inv().as_quat().round(4).tolist())
    return out


def for_person(c, names):
    """Các clip trong names, theo nét MOTION của người c. STYLE dùng chung nên mỗi lần chạy chỉ dựng một người."""
    STYLE.update(dict(stoop=0., sway=1., energy=1.), **getattr(c, 'MOTION', {}))
    return {name: CLIPS[name] for name in names}
