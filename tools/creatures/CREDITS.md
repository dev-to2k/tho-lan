# Creature sources
- `shark.glb`: derived from "Bronze Shark Statue" by Poly Haven (CC0 1.0), fetched from github.com/zuujis-cc0/polyhaven-models-decor-and-art (`bronze_shark_statue`). Stand removed, body straightened, all colour and roughness repainted (`shark.py`).
- All other files written by `lobster.py`, `crab.py`, `fish.py` and `reef.py` are original procedural work made for this project: no third-party meshes, textures or photos.
- `top_shell.glb` is not made by these scripts.

Rebuild: `python3 lobster.py blue_lobster 2048`, `python3 lobster.py spiny_lobster 1024`, `python3 crab.py king_crab 1024`, `python3 fish.py fish_a|fish_b 512`, `python3 fish.py grouper 1024`, `python3 shark.py`. Add `--lod` to lobster.py / crab.py for the `_lod1` files.
`reef.py` writes to public/; sea_urchin and starfish are parked in `out/`.
