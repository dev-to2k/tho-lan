"""Tạc cơ cho Bảy: độ cao (mm) cộng theo pháp tuyến lên lưới dày. Trả về cả độ "khe" để tô màu.

Mốc giải phẫu đo trên lưới, toạ độ chuẩn hoá: cổ ở y = 0,61, vai ở x = 0,221 (mét, gốc ở hông).
"""
import numpy as np
import skeleton as S
from bakelib import fbm, ss

J = dict(zip(S.NAMES, S.JOINTS))
KY, KX = .61 / J['neck'][1], .221 / J['upperarm_l'][0]
g = lambda d, w: np.exp(-(d / w) ** 2)


def curve(t, xs, ys):
    """nội suy mượt (Catmull-Rom trên lưới dày)"""
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(xs, ys, extrapolate=True)(np.clip(t, xs[0], xs[-1]))


def pillow(x, y, x0, x1, y0, y1, r=.3):
    """gối tròn 0..1 trong hình chữ nhật"""
    u, v = np.abs(2 * (x - x0) / (x1 - x0) - 1), np.abs(2 * (y - y0) / (y1 - y0) - 1)
    d = (np.clip(u, 0, 2) ** 3.2 + np.clip(v, 0, 2) ** 3.2) ** (1 / 3.2)
    return np.clip(1 - np.clip(d, 0, 1) ** 2.6, 0, 1) ** .75


def front(x, y):
    h = 0
    # cơ thẳng bụng: ba hàng rõ, một hàng dài dưới rốn; hàng hơi lệch trái phải cho thật
    side = curve(y, [-.03, .06, .14, .25, .34], [.030, .048, .062, .068, .066])
    for a, b, amp in ((.300, .352, 5.2), (.236, .297, 6.6), (.168, .233, 6.4), (.030, .164, 3.6)):
        h = h + amp * pillow(x, y - .10 * x, .0035, side, a - .002, b + .002)
    fade = ss(.0, .07, y) * ss(.385, .345, y)
    h = h - 1.9 * g(x, .0075) * ss(-.02, .10, y) * ss(.37, .34, y)
    h = h - 3.4 * g(x - side - .004, .0075) * fade                              # đường bán nguyệt
    # cơ chéo ngoài và rãnh chữ V
    h = h + 4.2 * g(x - .108, .026) * ss(.07, .12, y) * ss(.27, .20, y)
    vline = curve(x, [.03, .07, .11, .15], [-.035, .010, .062, .115])
    h = h + (3.2 * g(y - vline - .020, .018) - 3.2 * g(y - vline, .013)) * ss(.028, .05, x) * ss(.165, .14, x)
    # răng cưa (cơ răng trước) và cung sườn
    for k, (cx, cy) in enumerate(((.150, .348), (.140, .309), (.128, .270))):
        a, b = (x - cx) * .8 + (y - cy) * .6, -(x - cx) * .6 + (y - cy) * .8
        h = h + (3.4 - .5 * k) * np.exp(-(a / .024) ** 2 - (b / .0105) ** 2)
    arch = curve(x, [0, .04, .08, .12, .15], [.368, .345, .300, .245, .215])
    h = h + 1.6 * g(y - arch, .010) * ss(.05, .075, x) * ss(.15, .12, x)
    # cơ ngực: mép dưới cong lên nách, khối dày ở dưới ngoài, rãnh xương ức
    low = curve(x, [0, .03, .07, .11, .15, .185], [.392, .372, .362, .366, .386, .425])
    inside = ss(.004, .022, x) * ss(.200, .165, x)
    h = h + (7.0 * ss(-.002, .020, y - low) * ss(.155, .03, y - low) - 3.8 * g(y - low + .004, .0060)) * inside
    h = h - 1.5 * g(x, .015) * ss(.37, .40, y) * ss(.525, .49, y)
    h = h - 1.7 * g((x - .176) + (y - .50) * .45, .016) * ss(.43, .46, y) * ss(.545, .51, y)     # rãnh ngực - vai
    # xương đòn và hõm trên
    cl = curve(x, [.02, .06, .11, .16, .20], [.528, .536, .548, .556, .552])
    span = ss(.008, .055, x) * ss(.205, .17, x)
    h = h + .6 * (4.4 * g(y - cl, .0056) - 2.4 * g(y - cl + .017, .010) - 3.2 * g(y - cl - .018, .011) * ss(.15, .09, x)) * span
    return h - 2.0 * np.exp(-(x / .012) ** 2 - ((y - .535) / .012) ** 2)


def back(x, y):
    h = -2.1 * g(x, .013) * ss(.05, .13, y) * ss(.56, .50, y)                   # rãnh sống lưng
    h = h + 5.4 * g(x - .034, .020) * ss(.015, .08, y) * ss(.36, .22, y)         # cơ dựng sống
    h = h - 2.2 * np.exp(-((x - .040) / .011) ** 2 - ((y - .035) / .012) ** 2)
    # xương bả vai
    med = curve(y, [.33, .38, .44, .50], [.083, .077, .073, .070])
    blade = ss(.325, .35, y) * ss(.515, .48, y)
    h = h + (3.4 * g(x - med - .022, .020) - 2.0 * g(x - med + .006, .015)) * blade
    spine = curve(x, [.07, .12, .18, .21], [.475, .492, .516, .524])
    h = h + (1.8 * g(y - spine, .014) - 1.5 * g(y - spine + .026, .017)) * ss(.06, .09, x) * ss(.215, .19, x)
    h = h + 3.6 * np.exp(-((x - .130) / .034) ** 2 - ((y - .425) / .030) ** 2)   # cơ dưới gai
    h = h + 2.8 * np.exp(-((x - .150) / .026) ** 2 - ((y - .360) / .022) ** 2)   # cơ tròn lớn
    # cơ lưng rộng: mép trong chạy chéo xuống thắt lưng
    lat = curve(y, [.07, .15, .24, .33], [.045, .062, .078, .092])
    h = h + (4.2 * g(x - lat - .030, .028) - 2.6 * g(x - lat, .010)) * ss(.07, .13, y) * ss(.35, .29, y)
    # cơ thang: hình thoi từ gáy xuống giữa lưng
    trap = curve(y, [.27, .36, .45, .53], [.006, .030, .052, .090])
    h = h + 2.4 * ss(.010, -.012, x - trap) * ss(.27, .36, y) * ss(.60, .54, y) - 1.5 * g(x - trap - .004, .008) * ss(.29, .34, y) * ss(.47, .42, y)
    return h


def limb(P, a, b, fwd):
    """-> (t dọc khúc xương, góc quanh: 0 là phía trước, dương về phía ngoài)"""
    ax = (b - a) / np.linalg.norm(b - a)
    f = fwd - ax * (fwd @ ax)
    f /= np.linalg.norm(f)
    o = np.cross(f, ax) * np.sign(a[0])
    o *= np.sign(o[0] * np.sign(a[0]) + 1e-9)
    d = P - a
    return d @ ax / np.linalg.norm(b - a), np.degrees(np.arctan2(d @ o, d @ f))


wrap = lambda d: (d + 180) % 360 - 180
blob = lambda t, a, ct, ca, rt, ra: np.exp(-((t - ct) / rt) ** 2 - (wrap(a - ca) / ra) ** 2)


def upper_arm(t, a):
    h = 4.0 * blob(t, a, .20, 75, .17, 62) - 2.8 * blob(t, a, .43, 88, .045, 40)        # cơ đen-ta và chỗ bám
    h += 5.0 * blob(t, a, .62, 5, .20, 40) + 4.0 * blob(t, a, .52, 140, .20, 30) + 2.8 * blob(t, a, .55, -150, .20, 26)
    return h - 2.6 * np.exp(-((t - .60) / .22) ** 2) * (g(wrap(a - 62), 11) + g(wrap(a + 62), 12)) - 1.8 * blob(t, a, .72, 172, .16, 12)


def fore_arm(t, a):
    h = 3.6 * blob(t, a, .20, 62, .17, 32) + 2.6 * blob(t, a, .28, 130, .2, 30) + 3.0 * blob(t, a, .24, -60, .2, 38)
    return h - 1.8 * np.exp(-((t - .30) / .2) ** 2) * (g(wrap(a - 98), 9) + g(wrap(a - 20), 10))


def thigh(t, a):
    h = 4.2 * blob(t, a, .80, -42, .10, 26) + 3.6 * blob(t, a, .72, 42, .14, 26) + 2.6 * blob(t, a, .55, 0, .2, 20)
    return h - 2.2 * blob(t, a, .88, 0, .06, 18) - 2.4 * np.exp(-((t - .65) / .2) ** 2) * g(wrap(a - 86), 9)


def shin(t, a):
    h = 5.0 * blob(t, a, .27, 155, .13, 30) + 5.4 * blob(t, a, .30, -150, .14, 30) - 2.6 * blob(t, a, .27, -178, .14, 8)
    h += 2.0 * blob(t, a, .30, 35, .2, 20) - 2.4 * np.exp(-((t - .50) / .035) ** 2) * g(wrap(a - 180), 45)
    return h + 2.6 * blob(t, a, .02, 0, .045, 32) - 1.6 * blob(t, a, .02, 48, .05, 16) - 1.6 * blob(t, a, .02, -48, .05, 16)


def sculpt(P, N, W, amount=1.):
    """P, N (đã làm mượt), W trọng số xương -> độ cao mm."""
    w = lambda *names: W[:, [S.NAMES.index(n) for n in names]].sum(1)
    warp = [(fbm(P * 9 + k, 2, 90 + k) - .5) * .020 for k in (0, 7)]                         # cơ thật không đối xứng tuyệt đối
    x, y = np.abs(P[:, 0] + warp[0] * ss(0, .03, np.abs(P[:, 0]))) * KX, (P[:, 1] + warp[1]) * KY
    torso = ss(.15, .6, w('hips', 'spine', 'chest', 'shoulder_l', 'shoulder_r') + .55 * w('upperarm_l', 'upperarm_r', 'neck')) * ss(.64, .58, y)
    h = (front(x, y) * ss(-.02, .30, N[:, 2]) + 1.55 * back(x, y) * ss(.02, -.30, N[:, 2])) * torso
    for s in 'lr':
        arm, fore = J['forearm_' + s], J['hand_' + s]
        fwd = np.array([.25 * np.sign(arm[0]), .55, .8])
        t, a = limb(P, J['upperarm_' + s], arm, fwd)
        h = h + upper_arm(t, a) * ss(.2, .7, w('upperarm_' + s) + .4 * w('forearm_' + s))
        t, a = limb(P, arm, fore, np.array([0, .9, .1]))
        h = h + fore_arm(t, a) * ss(.3, .8, w('forearm_' + s))
        t, a = limb(P, J['thigh_' + s], J['shin_' + s], np.array([0, 0, 1.]))
        h = h + thigh(t, a) * ss(.4, .8, w('thigh_' + s) + .6 * w('shin_' + s))
        t, a = limb(P, J['shin_' + s], J['foot_' + s], np.array([0, 0, 1.]))
        h = h + shin(t, a) * ss(.3, .8, w('shin_' + s) + .5 * w('thigh_' + s)) * ss(.98, .85, t)
    return h * amount
