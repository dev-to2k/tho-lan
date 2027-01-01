# Nguồn
| File | Nguồn |
|---|---|
| env/ghe-tu.glb | Tự dựng bằng mã (`ghe_tu.py`, `kit.py`). Không dùng ảnh hay model tải về |

Dựng lại: `pip install bpy==5.3.1`, rồi `python3 ghe_tu.py glb a`. Kết quả ở `out/ghe_tu.glb`, chép vào `public/assets/env/ghe-tu.glb`.
Ghe đổi hình thì chạy thêm `node tools/boats/shadow.ts` để sinh lại `env/ghe-tu-bong.glb`, lưới thô chỉ dùng vẽ bóng.
Tên node giữ như `boat.glb`: `boat`, `ladder`, `anchor_line`.
