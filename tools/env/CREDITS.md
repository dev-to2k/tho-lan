# Nguồn (tất cả CC0)
Tải qua bản sao GitHub `zuujis-cc0` của Poly Haven và ambientCG.

| File | Nguồn |
|---|---|
| textures/sand | Poly Haven `sandy_gravel`, `shell_floor_01`; gợn sóng và mảnh vỏ tự tính (`textures.py`) |
| textures/rubble | Poly Haven `coast_sand_03`; mảnh san hô gãy tự tính |
| textures/reefrock | Poly Haven `coral_fort_wall_02`; lớp tảo tự tính |
| textures/darkrock | Poly Haven `dark_rock_02`; lớp tảo tự tính |
| env/seagrass.glb | Tự dựng bằng Blender (`tools/ground/src/grass.py`) |
| textures/sky.jpg | Poly Haven HDRI `kloofendal_48d_partly_cloudy_puresky` |
| env/rocks.glb | Poly Haven `boulder_01`, `coast_rocks_05`, `namaqualand_boulder_02`, `namaqualand_cliff_01`, `rock_moss_set_01`, `rock_moss_set_02`, `moon_rock_01`, `moon_rock_06`, `moon_rock_07`, `rock_09`, texture `coral_fort_wall_02` |
| env/boat.glb | Tự dựng (`boat.py`); Poly Haven `old_tyre`, `lifebuoy`, texture `brown_planks_03`; ambientCG `Rope001` |
| env/kelp.glb | Tự dựng, tự vẽ (`kelp.py`) |
| env/coral/{staghorn,table_coral,plate_coral,brain_coral,seaweed,soft_coral,tube_sponge}.glb | Tự dựng bằng mã trong Blender, ảnh bề mặt tự tính |
| wreck (chưa xuất) | Tự dựng (`wreck.py`); Poly Haven `rusty_metal_04`, `rust_coarse_01`, `rock_moss_set_01`, `moon_rock_02` |

Dựng lại: `textures.py`; `rocks.py <tên khối>`, `boat.py`, `kelp.py`; cuối cùng `pack.py rocks boat kelp` (nén cho web).
