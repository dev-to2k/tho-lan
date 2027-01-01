"""Da mặt: màu theo vùng, lỗ chân lông, nếp nhăn, độ nhám, AO mềm; cùng môi, viền mi, chân tóc.

Vùng vẽ theo at['goc'] (mặt gốc của base.obj) nên mặt ai cũng đúng chỗ. Mọi thứ đổi theo người nằm ở mh/nguoi/<tên>.json:
mau.da, da_nang (phải khớp thân), ma, moi, quanh_mat, rau; da_mat: nhan 0..1, tan_nhang 0..1, rau 0..1, lo_chan_long 0..2, dom_nau 0..1, not_ruoi.
Thiếu mục nào thì lấy MAC_DINH; không ghi nhan thì suy từ tuổi.
"""
import numpy as np
from scipy.interpolate import PchipInterpolator
import body as B
import mat
import toc
from bakelib import fbm, lin, mix, noise, ss, worley

lerp = B.lerp
MAC_DINH = dict(tan_nhang=.15, rau=.35, lo_chan_long=1., dom_nau=0.)
MAU = dict(ma='d98872', moi='b9695d', quanh_mat='b07f6c', rau='8d8582')


def line(x, y, pts, width):
    """Độ gần với một đường gấp khúc, 1 ở giữa đường; hai đầu mờ dần"""
    best, pts = np.zeros(len(x)), np.asarray(pts, float)
    at = np.r_[0, np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]
    for (a, b), s0 in zip(zip(pts[:-1], pts[1:]), at):
        d = b - a
        n = np.hypot(*d)
        t = np.clip(((x - a[0]) * d[0] + (y - a[1]) * d[1]) / n ** 2, 0, 1)
        s = (s0 + t * n) / at[-1]
        k = np.exp(-(np.hypot(x - a[0] - t * d[0], y - a[1] - t * d[1]) / width) ** 2) * ss(0, .18, s) * ss(1, .75, s)
        best = np.maximum(best, k)
    return best


LIP_X = [0, .003, .006, .010, .015, .020, .0238, .03]                                       # đường viền môi trên mặt gốc, mét
LIP_UP = PchipInterpolator(LIP_X, [-.0592, -.0587, -.0576, -.0567, -.0584, -.0624, -.0664, -.072])
LIP_LOW = PchipInterpolator(LIP_X, [-.0790, -.0790, -.0789, -.0782, -.0756, -.0712, -.0674, -.060])


def lips(x, y):
    q = np.clip(x, 0, .03)
    return ss(-.0008, .0008, np.minimum(LIP_UP(q) - y, y - LIP_LOW(q)))


def wrinkles(x, y, front, wob, wide):
    """-> nếp nhăn 0..1: trán, đuôi mắt, rãnh mũi má, khoé miệng, bọng mắt, cau mày. wide: độ mở của nếp"""
    w = np.zeros(len(x))
    y = y + .0016 * (wob - .5)
    for h, reach, k in ((.0355, .030, .6), (.0425, .042, 1.), (.0500, .040, .9), (.0570, .032, .6)):
        w = np.maximum(w, np.exp(-((y - h - .0022 * np.cos(x * 75 + h * 900)) / (.0010 * wide)) ** 2) * ss(reach, reach * .45, x) * k)
    for k, pts, width in ((.55, [(.0515, .003), (.0575, .0085), (.0620, .0125)], .0008), (.65, [(.0520, -.001), (.0590, .001), (.0650, .0025)], .0008),
                          (.55, [(.0515, -.005), (.0580, -.0085), (.0630, -.0125)], .0008),
                          (1., [(.0245, -.034), (.0285, -.043), (.0325, -.053), (.0345, -.063)], .0019), (.6, [(.0285, -.071), (.0305, -.079), (.0300, -.088)], .0015),
                          (.7, [(.0190, -.0105), (.0260, -.0150), (.0345, -.0160), (.0420, -.0125)], .0012), (.5, [(.0060, .016), (.0068, .023), (.0066, .030)], .0010)):
        w = np.maximum(w, line(x, y, pts, width * wide) * k)
    return w * front


def paint(p, skin, r, h, at, fine, nguoi):
    """skin, r, h: màu, nhám, cao (mm) của da thân tại đó; trả cùng bộ cho mặt"""
    out = skin.copy(), r.copy(), h.copy()
    on = np.flatnonzero(at['headw'][:, 0] > 0)
    if len(on):
        sub = {k: v[on] for k, v in at.items()}
        for a, b in zip(out, face(p[on], skin[on], r[on], h[on], sub, fine[on], nguoi)):
            a[on] = b
        w = at['headw'][on]
        at['ao'][on] = lerp(at['ao'][on], sub['ao'], w)                  # bake() đọc lại at['ao'] sau khi vẽ
    return out


def face(p, skin, r, h, at, fine, nguoi):
    mau, tt = {**MAU, **nguoi['mau']}, {**MAC_DINH, **nguoi.get('da_mat', {})}
    nhan = tt.get('nhan', float(ss(28, 75, nguoi.get('tuoi', 30))))
    g3 = at['goc']
    x, y, z = np.abs(g3[:, 0]), g3[:, 1], g3[:, 2]
    front = ss(-.055, -.025, z)
    g = lambda cx, cy, rx, ry: np.exp(-((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2) * front
    hair, top = at['hair'][:, 0], at['top'][:, 0]
    lip, slit, lash = np.maximum(lips(x, y) * front, .9 * at['bo_moi'][:, 0]), at['slit'][:, 0], at['lash'][:, 0]
    big, mid = fbm(g3 * 38, 3, 11), fbm(g3 * 150, 3, 12)

    # AO mềm: hốc mắt, cánh mũi, khe miệng chỉ sậm ấm, không thành vệt đen
    ao = np.clip(at['ao'][:, 0], 0, 1)
    soft = 1 - .50 * (1 - ao)
    at['ao'] = soft[:, None]

    # nền: gần cổ là da thân, ra giữa mặt là màu da gốc
    nen = mix(lin(mau['da']), lin(mau['da_nang']), .46 + .12 * (big - .5) + .08 * g(0, .060, .045, .022))     # mặt cũng bắt nắng như vai, ngực
    c = mix(skin, nen * (.87 + .05 * big)[:, None], front * ss(-.118, -.085, y) * .70)
    c = c * (1 - .12 * ss(.040, .066, x) * ss(-.100, -.080, y))[:, None]      # thái dương, má bên hứng nắng thẳng khi bơi nghiêng
    cheek = np.clip(g(.047, -.030, .021, .017) + .45 * g(.038, -.018, .020, .010), 0, 1)
    nose = np.clip(g(0, -.036, .013, .011) + .8 * g(.018, -.037, .008, .009), 0, 1)
    ear = ss(.071, .077, x) * ss(-.040, -.055, z)
    flush = .75 + .5 * mid
    c = mix(c, lin(mau['ma']), np.clip(cheek * .36 + nose * .46 + ear * .60 + .14 * g(0, -.098, .018, .012), 0, .7) * flush)
    socket = np.clip(g(.034, .004, .026, .018) - .2 * g(.034, .022, .018, .006), 0, 1)
    bag = g(.032, -.014, .015, .006)
    c = mix(c, lin(mau['quanh_mat']), np.clip(socket * .18 + bag * (.16 + .25 * nhan), 0, .6))
    c = mix(c, lin('f6d7b2'), g(0, .060, .045, .022) * .16 + g(0, -.005, .006, .025) * .14)                       # trán, sống mũi sáng vàng hơn
    c = c * (.965 + .07 * mid)[:, None] * (.98 + .04 * fine)[:, None]
    c = c * mix(lin('d8aa98'), np.ones(3), 1 - .9 * np.clip(1 - ao, 0, 1) ** 1.2)

    # râu cạo: quanh miệng, cằm, quai hàm
    jaw = ss(-.040, -.062, y + .18 * np.maximum(x - .03, 0)) * ss(-.065, -.040, z) * ss(-.130, -.112, y)
    beard = jaw * (1 - lip) * (1 - .55 * g(.022, -.062, .010, .020)) * tt['rau']
    stub = noise(g3 * 1100, 31)
    c = mix(c, lin(mau['rau']), beard * (.30 + .35 * ss(.55, .85, stub)))

    # tàn nhang, đồi mồi, nốt ruồi
    f1, _, pick = worley(g3 * 290, 51)
    spot = ss(.40, .16, f1) * ss(.45, .95, pick)
    c = mix(c, lin('a86a48'), spot * np.clip(cheek + nose + .25 * front, 0, 1) * tt['tan_nhang'] * .8)
    f1, _, pick = worley(g3 * 95, 52)
    c = mix(c, lin('9a6244'), ss(.42, .22, f1 + .25 * (mid - .5)) * ss(.55, .8, pick) * tt['dom_nau'] * .55)
    for mx, my, size in tt.get('not_ruoi', ()):                          # [ngang, lên, bán kính] mm, trên mặt gốc
        c = mix(c, lin('5d392b'), ss(1.15, .55, np.hypot(g3[:, 0] * 1e3 - mx, y * 1e3 - my) / size) * front * .7)

    # nếp nhăn
    wob = fbm(g3 * 110, 2, 61)
    fold, sag = wrinkles(x, y, front, wob, 1.), wrinkles(x, y, front, wob, 3.2)
    c = mix(c, c * [.70, .58, .52], (.45 * fold + .30 * sag) * nhan)

    # môi: đậm dần vào khe, viền tan vào da
    inner = ss(.0085, .001, np.abs(y + .0668))
    groove = fbm(g3 * [1100, 90, 90], 2, 21)
    lc = lin(mau['moi']) * (1.14 - .30 * inner + .16 * (groove - .5))[:, None]
    c = mix(c, lc, lip * .68)

    # độ nhám: trán, mũi, môi bóng hơn; má, hàm lì
    tz = np.clip(.35 * g(0, .058, .040, .024) + .8 * g(0, .0, .008, .030) + 1.1 * g(0, -.036, .010, .010), 0, 1)
    rough = .60 - .21 * tz - .05 * g(.034, .010, .020, .008) + .05 * beard + .05 * ear + .07 * g(.046, -.016, .020, .014) + .10 * (mid - .5) + .05 * (big - .5)
    rough = lerp(rough, .40 + .10 * (groove - .5), lip)
    rough = lerp(r, rough, .25 + .75 * ss(-.12, -.095, y))

    # bề mặt: lỗ chân lông dày ở mũi, má trong; nơi khác chỉ là hạt mịn
    f1, f2, _ = worley(g3 * 520, 71)
    zone = np.clip(1.1 * nose + .8 * g(.034, -.030, .022, .022) + .5 * g(0, .055, .040, .022) + .30 * front + .25 * g(0, -.095, .025, .015), 0, 1.2)
    f2, _, _ = worley(g3 * 340, 73)
    pore = np.maximum(ss(.42, .10, f1), .8 * ss(.34, .08, f2)) * zone * (1 - lip) * (1 - .8 * socket)
    grain = (fbm(g3 * 520, 2, 72) - .5) * (.050 + .07 * nhan) + (mid - .5) * .06
    k = tt['lo_chan_long']
    hh = grain * (1 - .5 * socket) - .18 * k * pore - nhan * (.26 * fold + .75 * sag) + .020 * beard * (stub - .5)
    hh = lerp(hh, .11 * (groove - .5), lip)
    c, rough = c * (1 - .24 * k * pore)[:, None], rough + .06 * k * pore

    # lông mày, viền mí, khe miệng: nhám và phẳng để không loé trắng
    c = mix(c, lin(mau['long_may']) * .7, mat.brow_mask(p, nguoi['long_may']) * (.90 + .10 * noise(g3 * [900, 2600, 900], 77)))
    bo = at['bo_mi'][:, 0]                                               # gờ mi ướt ngửa lên trời: hạ sáng, hồng và nhám, không thì thành viền trắng
    c = mix(c, lin('7d4a3e'), bo * .92)
    c = mix(c, lin('2a1a16'), lash * .80)
    c = mix(c, lin('4a201b'), slit * .74)
    rim = np.maximum.reduce([slit, lash * .6, bo])
    rough, hh = lerp(rough, .95, rim), hh * (1 - rim)
    at['ao'] = at['ao'] * (1 - .65 * rim)[:, None]                       # gờ mi, khe miệng không soi trời

    # chân tóc
    s = B.strands(np.arctan2(p[:, 0], .10 + 0 * x), p[:, 2], 71)                                                         # vệt chải dọc từ trán ra sau
    dots = noise(p * 1500, 72)
    over, side = toc.margins(p, nguoi['toc'])                                                                            # dm: quá chân tóc, quá mép cắt
    back = ss(.0, -.03, z)
    fade = .34 + .66 * ss(-.055, .018, y + .25 * (mid - .5) * .02)                                                       # thưa dần xuống tai và gáy
    near = ss(-.34, .04, side + .05 * (mid - .5))                                                                        # tối dần lên mép cắt: 2 cm chuyển từ cạo sang dài
    shave = np.clip(hair * fade * (.92 + .16 * (fine - .5)), 0, 1) * lerp(.35, 1, back)
    c = mix(c, lin('262c35'), np.clip(shave * 1.15, 0, .96))                                                                               # da đầu xám xanh dưới chân tóc ngắn
    c = mix(c, lin('0c0e12'), shave * ss(.25, .60, dots + .30 * (fbm(g3 * 420, 2, 74) - .5)) * .80)
    c = mix(c, lin(nguoi['toc']['mau']) * 1.5, hair * back * np.clip(near * 1.15 + .35 * (dots - .5) * near, 0, 1) * .94)
    ink = lin(nguoi['toc']['mau']) * 2.4
    sift = ss(.95, .15, s) * .5 + .5 * ss(.75, .25, dots)
    c = mix(c, ink[None] * (.8 + .5 * s)[:, None], ss(-.055, .065, over + .035 * (sift - .5)) * (.72 + .25 * ss(.06, .16, over)) * (1 - back))      # chân tóc trán nhạt dần trong 1 cm, nằm dưới thẻ tóc
    c = mix(c, mix(lin(nguoi['toc']['mau']), lin(nguoi['toc'].get('mau_ngon', nguoi['toc']['mau'])), .22) * (.45 + .75 * s)[:, None], ss(.50, 1.0, top + (s - .5) * .8) * ss(.05, .14, over))
    dry = np.maximum(hair * .8, top)
    return c, lerp(rough, .62, dry), lerp(hh, (dots - .5) * .5 * hair + s * 1.6 * top, dry)
