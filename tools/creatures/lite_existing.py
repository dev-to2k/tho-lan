"""Bản nhẹ của các con đã có, chạy lại script gốc mà không sửa nó.
python3 lite_existing.py fish_a|fish_b|grouper|blue_lobster|king_crab ..."""
import runpy
import sys
from pathlib import Path
from lite import build_lod1
HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / 'public/assets/creatures'
JOBS = dict(
    fish_a=('fish.py', dict(tris=560, size=256, drop=('pelv',), keep_every=99)),
    fish_b=('fish.py', dict(tris=600, size=256, drop=('pelv',), keep_every=99)),
    grouper=('fish.py', dict(tris=1400, size=256, drop=('pelv',), keep_every=99)),
    blue_lobster=('lobster.py', dict(tris=5500, size=512)),
    king_crab=('crab.py', dict(tris=5500, size=512)),
)
for name in sys.argv[1:]:
    script, options = JOBS[name]
    sys.argv = [script, name]
    creature = runpy.run_path(str(HERE / script), run_name='lite')['C']
    build_lod1(creature, str(OUT / f'{name}_lod1.glb'), qn=84, q=84, **options)
