"""Đồ nghề dựng tư thế: IK tay chân, đặt lưng, nhìn, cầm nắm. clips.py (bơi), land.py (trên bờ) và tools/npc cùng dùng.

Mọi số đo suy từ bộ xương đang nạp nên một bộ chuyển động dùng được cho mọi dáng người. Mặt đất là đáy bàn chân lúc nghỉ (GROUND).
Dấu góc quanh +X: cúi người +, gập gối +, mũi chân chúi xuống +, đưa tay hay đùi ra trước -. Quanh +Y: quay sang trái +. Quanh +Z: nhấc bên trái +.
"""
from types import SimpleNamespace as NS
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.spatial import ConvexHull
from scipy.spatial.transform import Rotation as R
from skeleton import FACES, FIN_DIR, JOINTS, MH, NAMES, PARENT, body_vertices, skin_weights, to_model

TAU = 2 * np.pi
sin, cos = np.sin, np.cos
SIDES = (('l', 1), ('r', -1))
J = dict(zip(NAMES, JOINTS))
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
rot = lambda axis, deg: R.from_rotvec(np.asarray(axis, float) * np.radians(deg))
rx, ry, rz = (lambda d, a=a: rot(a, d) for a in np.eye(3))
FIN_HINGE = {s: unit(np.cross((0, 1, 0), FIN_DIR[s])) for s in 'lr'}


def frame(a, b):
    """Ma trận cột: a, phần của b vuông góc a, tích có hướng."""
    a = unit(a)
    b = unit(b - a * (a @ b))
    return np.stack([a, b, np.cross(a, b)], 1)


def palm_rest(s):
    i, p = (to_model(MH[f'finger{k}-1.{s.upper()}'][0]) - J['hand_' + s] for k in (2, 5))
    return unit(np.cross(p, i) if s == 'l' else np.cross(i, p))


ARM = {}
for _s, _ in SIDES:
    _u, _f, _h = J['forearm_' + _s] - J['upperarm_' + _s], J['hand_' + _s] - J['forearm_' + _s], J['fingers_' + _s] - J['hand_' + _s]
    _hinge, _palm = np.cross(_u, _f), palm_rest(_s)
    ARM[_s] = dict(lu=np.linalg.norm(_u), lf=np.linalg.norm(_f), U=frame(_u, _hinge), F=frame(_f, _hinge), H=frame(_h, _palm), f=unit(_f), curl=unit(np.cross(_h, _palm)))


def arm(out, s, wrist, pole, fingers, palm, clavicle=R.identity(), curl=14., share=.55):
    """wrist/pole/fingers/palm viết cho tay TRÁI (+X ra ngoài), tay phải tự lật gương."""
    a, k = ARM[s], np.array([1 if s == 'l' else -1, 1, 1])
    wrist, pole, fingers, palm = (np.asarray(v, float) * k for v in (wrist, pole, fingers, palm))
    sh = J['shoulder_' + s] + clavicle.apply(J['upperarm_' + s] - J['shoulder_' + s])
    to = wrist - sh
    d = min(np.linalg.norm(to), .992 * (a['lu'] + a['lf']))
    to = unit(to)
    along = (a['lu'] ** 2 - a['lf'] ** 2 + d * d) / (2 * d)
    side = unit(pole - to * (to @ pole))
    u = to * along + side * np.sqrt(a['lu'] ** 2 - along ** 2)
    f = to * d - u
    hinge = np.cross(u, f)
    Ru = R.from_matrix(frame(u, hinge) @ a['U'].T)
    Rf = R.from_matrix(frame(f, hinge) @ a['F'].T)
    Rh = R.from_matrix(frame(fingers, palm) @ a['H'].T)
    # chia phần vặn (sấp/ngửa) của bàn tay cho cẳng tay, cổ tay đỡ bị xoắn
    q = (Rf.inv() * Rh).as_quat()
    q = q if q[3] >= 0 else -q
    Rf = Rf * R.from_rotvec(a['f'] * 2 * np.arctan2(q[:3] @ a['f'], q[3]) * share)
    for bone, r in (('shoulder', clavicle), ('upperarm', clavicle.inv() * Ru), ('forearm', Ru.inv() * Rf), ('hand', Rf.inv() * Rh), ('fingers', rot(a['curl'], curl))):
        out[f'{bone}_{s}'] = r.as_rotvec()


def leg(out, s, flex, knee, ankle, fin1, fin2, abd=0., twist=0.):
    k = 1 if s == 'l' else -1
    for bone, r in (('thigh', rz(k * abd) * rx(-flex) * ry(k * twist)), ('shin', rx(knee)), ('foot', rot(FIN_HINGE[s], ankle)),
                    ('fin1', rot(FIN_HINGE[s], fin1)), ('fin2', rot(FIN_HINGE[s], fin2))):
        out[f'{bone}_{s}'] = r.as_rotvec()


def body(out, **rotations):
    out.update({bone: r.as_rotvec() for bone, r in rotations.items()})


# ---------- trên bờ ----------
# Nét riêng từng người, đặt trước khi lấy pose. stoop: độ gù; sway: hệ số lắc hông; energy: hệ số tay vung và cử chỉ
STYLE = dict(stoop=0., sway=1., energy=1.)

_used = np.unique(FACES)
_P, _W = body_vertices()[_used], skin_weights()[_used]
# các đỉnh bám chủ yếu vào những xương này
flesh = lambda *bones: _P[_W[:, [NAMES.index(b) for b in bones]].sum(1) > .5]
GROUND = flesh('foot_l')[:, 1].min()
HIP = J['thigh_l'][0]
HIP_WIDTH = flesh('hips', 'thigh_l', 'thigh_r')[:, 0].max()
_seat = flesh('hips', 'thigh_l', 'thigh_r')
BUTTOCK = -_seat[abs(_seat[:, 1]) < .06][:, 2].min()       # bề dày mông sau khớp hông, ngồi xuống thì bẹp bớt
ARM_LENGTH = ARM['l']['lu'] + ARM['l']['lf']


def _leg_shape(s):
    thigh, shin = J['shin_' + s] - J['thigh_' + s], J['foot_' + s] - J['shin_' + s]
    along = unit((J['fin1_' + s] - J['foot_' + s]) * [1, 0, 1])
    p = flesh('foot_' + s) - J['foot_' + s]
    side = np.stack([p @ along, p[:, 1]], 1)               # nhìn ngang: (dọc bàn chân, cao)
    hull = side[ConvexHull(side).vertices]                 # ngược chiều kim đồng hồ: gót -> đáy -> mũi
    hull = np.roll(hull, -hull[:, 0].argmin(), 0)
    hull = hull[:hull[:, 0].argmax() + 1]
    arc = np.r_[0, np.cumsum(np.linalg.norm(np.diff(hull, axis=0), axis=1))]
    flat = hull[:, 1].argmin()
    return NS(lt=np.linalg.norm(thigh), ls=np.linalg.norm(shin), T=frame(thigh, np.eye(3)[0]), S=frame(shin, np.eye(3)[0]),
              along=along, hull=hull, arc=arc - arc[flat] + hull[flat, 0])


LEG = {s: _leg_shape(s) for s, _ in SIDES}
LEG_LENGTH = LEG['l'].lt + LEG['l'].ls


def foot(s, x, z, pitch=0., yaw=0., lift=0.):
    """Bàn chân lăn không trượt trên đất: góc pitch nào thì điểm thấp nhất của đế cũng chạm đúng đất.
    x ra ngoài; yaw xoè mũi chân. Trả về (cổ chân, phép xoay bàn chân)."""
    k, a = (1 if s == 'l' else -1), LEG[s]
    c, n = cos(np.radians(pitch)), sin(np.radians(pitch))
    h = a.hull @ [[c, -n], [n, c]]
    i = h[:, 1].argmin()
    turn = ry(k * yaw)
    ankle = np.array([k * x, GROUND + lift - h[i, 1], z]) + turn.apply(a.along) * (a.arc[i] - h[i, 0])
    return ankle, turn * rot(np.cross((0, 1, 0), a.along), pitch)


def world(o, bone):
    """(vị trí khớp, phép xoay) của xương trong hệ thế giới. Chỉ cần các xương từ nó lên hông đã có trong o."""
    i = NAMES.index(bone)
    if PARENT[i] < 0:
        return np.asarray(o['root'], float), R.from_rotvec(o[bone])
    at, turn = world(o, NAMES[PARENT[i]])
    return at + turn.apply(JOINTS[i] - JOINTS[PARENT[i]]), turn * R.from_rotvec(o.get(bone, np.zeros(3)))


def room(o, feet, reach):
    """Hông còn nâng được bao nhiêu để không chân nào duỗi quá reach."""
    gaps = []
    for (s, _), (ankle, _) in zip(SIDES, feet):
        d = world(o, 'thigh_' + s)[0] - ankle
        gaps.append(np.sqrt((reach * LEG_LENGTH) ** 2 - d[0] ** 2 - d[2] ** 2) - d[1])
    return min(gaps)


def legs(o, feet, knee_out=6.):
    """IK hai khúc trong hệ thế giới: o đã có root và hips, gối hướng theo mũi chân."""
    H = R.from_rotvec(o['hips'])
    for (s, k), (ankle, Rf) in zip(SIDES, feet):
        a = LEG[s]
        to = ankle - world(o, 'thigh_' + s)[0]
        d = min(np.linalg.norm(to), .9995 * (a.lt + a.ls))
        to = unit(to)
        pole = ry(k * knee_out).apply([0, 0, 1])
        hinge = np.cross(pole, to)
        up = (a.lt ** 2 - a.ls ** 2 + d * d) / (2 * d)
        thigh = to * up + unit(pole - to * (to @ pole)) * np.sqrt(a.lt ** 2 - up ** 2)
        Rt = R.from_matrix(frame(thigh, hinge) @ a.T.T)
        Rs = R.from_matrix(frame(to * d - thigh, hinge) @ a.S.T)
        body(o, **{f'thigh_{s}': H.inv() * Rt, f'shin_{s}': Rt.inv() * Rs, f'foot_{s}': Rs.inv() * Rf})


def settle(o, feet, reach, knee_out=8.):
    """Đứng trên hai bàn chân đã đặt: nâng hông tới lúc một chân duỗi tới mức reach."""
    o['root'][1] = room(o, feet, reach)
    legs(o, feet, knee_out)


def trunk(o, spine, chest):
    """Đặt lưng (cộng độ gù), trả về phép xoay của ngực trong hệ thế giới."""
    spine, chest = rx(.4 * STYLE['stoop']) * spine, rx(.6 * STYLE['stoop']) * chest
    body(o, spine=spine, chest=chest)
    return R.from_rotvec(o['hips']) * spine * chest


def gaze(o, C, pitch=0., yaw=0., tilt=0.):
    """Hướng mặt trong hệ thế giới, cổ và đầu chia đôi; thân lắc mà mắt vẫn nhìn yên."""
    half = R.from_rotvec((C.inv() * ry(yaw) * rx(pitch) * rz(tilt)).as_rotvec() / 2)
    body(o, neck=half, head=half)


# skeleton.py cho ngón cái đi theo xương fingers: gập quá mức này thì gốc ngón cái rách. Khi nào ngón cái tách ra thì bỏ chặn
CURL_MAX = 30


def reach(o, s, C, wrist, pole, fingers, palm, shrug=0., curl=38.):
    """Như arm() của thợ lặn nhưng mọi hướng viết trong hệ thế giới; wrist tính từ khớp vai. Viết cho tay trái."""
    k = 1 if s == 'l' else -1
    flip = np.array([k, 1, 1])
    local = lambda v: C.inv().apply(np.asarray(v, float) * flip) * flip
    shoulder = J['shoulder_l'] + rz(shrug).apply(J['upperarm_l'] - J['shoulder_l'])
    arm(o, s, shoulder + local(wrist), local(pole), local(fingers), local(palm), rz(k * shrug), min(curl, CURL_MAX))


# điểm giữa lòng bàn tay khi nắm hờ, tính từ khớp cổ tay
GRIP = {s: .95 * (J['fingers_' + s] - J['hand_' + s]) + .028 * palm_rest(s) for s, _ in SIDES}


def grab(o, s, point, pole, fingers, palm, shrug=0., curl=46.):
    """Đưa lòng bàn tay tới một điểm trong hệ thế giới. Điểm viết đúng bên thật; các hướng viết cho tay trái."""
    k = np.array([1 if s == 'l' else -1, 1, 1])
    at, C = world(o, 'chest')
    shoulder = at + C.apply(J['shoulder_' + s] - J['chest'] + rz(k[0] * shrug).apply(J['upperarm_' + s] - J['shoulder_' + s]))
    Rh = R.from_matrix(frame(np.asarray(fingers, float) * k, np.asarray(palm, float) * k) @ ARM[s]['H'].T)
    reach(o, s, C, (point - Rh.apply(GRIP[s]) - shoulder) * k, pole, fingers, palm, shrug, curl)


def grip(o, s):
    at, turn = world(o, 'hand_' + s)
    return at + turn.apply(GRIP[s])


# tay buông: dang vừa đủ để cổ tay không đụng hông
HANG = np.degrees(np.arcsin(np.clip((HIP_WIDTH + .045 - J['upperarm_l'][0]) / (.8 * ARM_LENGTH), .1, .32)))


def hang(o, s, C, swing=0., bend=16., out=0., shrug=0., turn_in=0., curl=44.):
    """Tay buông theo trọng lực. swing: bắp tay đưa ra trước; bend: gập khuỷu; turn_in: cẳng tay khép vào trong."""
    a = ARM[s]
    upper = (rx(-swing) * rz(HANG + out)).apply([0, -1, 0])
    fore = (rx(-swing - bend) * rz(HANG * .55 + out - turn_in)).apply([0, -1, 0])
    fingers = (rx(-swing - bend + 4) * rz(HANG * .2 - turn_in)).apply([0, -1, 0])
    reach(o, s, C, a['lu'] * upper + a['lf'] * fore, upper - fore + [.05, 0, -.1], fingers, (-1, 0, -.45), shrug, curl)


def track(u, times, keys):
    """Đường cong trơn, khép vòng, đi qua các khoá; times bắt đầu từ 0."""
    return CubicSpline([*times, 1], [*keys, keys[0]], bc_type='periodic')(u % 1)


def bump(u, start, end):
    """0 -> 1 -> 0 thật êm trong khoảng [start, end]."""
    return sin(np.pi * np.clip((u - start) / (end - start), 0, 1)) ** 2
