# Creature sources
- Every creature file is original work made for this project, modelled and baked in Blender by the scripts here: no third-party meshes, textures or photos.
- `top_shell.glb` is not made by these scripts.
- `green_turtle`, `lionfish`, `barracuda`, `tuna`, `octopus`, `long_spine_urchin`, `blue_starfish`, `sea_cucumber`, `trevally`, `napoleon_wrasse`, `porcupinefish_calm`, `porcupinefish`, `moray`, `king_crab`, `manta`, `blue_spotted_ray`, `reef_squid` and `hermit_crab` are also original Blender work for this project, made by the sea-life team; their sources are in the shared project folder `studio/bien`, not here.

Rebuild (each writes the main GLB, the `_lod1` GLB and a .blend):
- `python3 lobster.py blue_lobster`, `python3 ornate_lobster.py`, `python3 crab.py king_crab`, `python3 blue_crab.py`
- `python3 reef_fish.py <species|all>`: small reef fish listed in `reef_species.py`
- `python3 big_fish.py <species|all>`: shark, grouper, cod, saithe and others listed in `big_species.py`

Do not run `more_fish.py all`, `fish.py fish_a` or `fish.py grouper`: they are the older versions and overwrite the Blender ones.
`reef.py` writes to public/; sea_urchin and starfish are parked in `out/`.
