"""Chọn người trước khi nạp bộ dựng của thợ lặn. Gọi use('tu') TRƯỚC khi import skeleton, body, clips."""
import importlib, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, '..', '..', 'diver', 'src')]


def use(name):
    """Thay hình dáng của skeleton.py bằng hình dáng người này. -> cấu hình trong chars/<name>.py"""
    import mhload
    load = mhload.original = mhload.load
    mhload.load = lambda: load(((f'../../npc/mh/{name}.target', 1.),))
    return importlib.import_module('chars.' + name)
