"""Chọn người trước khi nạp bộ dựng của thợ lặn. Gọi use('tu') TRƯỚC khi import skeleton, body, clips."""
import importlib, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'diver', 'src')]


def use(name):
    """Thay hình dáng của skeleton.py bằng hình dáng người này. -> cấu hình trong chars/<name>.py"""
    import mhload
    load = mhload.original = mhload.load
    import hands

    def relaxed():
        loaded = load(((f'../../npc/mh/{name}.target', 1.),))
        hands.relax(loaded[0], *loaded[4:])                # khép và cong sẵn ngón tay
        return loaded
    mhload.load = relaxed
    import skeleton
    import rig
    to_bone = skeleton.mh_to_bone
    # ngón cái đi theo bàn tay, không theo xương bốn ngón: nắm tay chặt hơn mà da không rách
    skeleton.mh_to_bone = lambda n: 'hand_' + n[-1].lower() if n.startswith('finger1') else to_bone(n)
    rig.CURL_MAX = 60
    return importlib.import_module('chars.' + name)
