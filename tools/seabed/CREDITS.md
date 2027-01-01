# Nguồn đồ vật đáy biển

Mọi model trong `public/assets/seabed/` do đội tự dựng bằng Blender (bpy), không dùng model, ảnh hay logo của ai.
Hình, màu, rỉ sét, hà biển, rong đều sinh bằng mã trong thư mục này. Kiểu dáng đồ vật là loại phổ thông, không theo hãng nào.

| File | Mã dựng |
| --- | --- |
| trash.glb (lon nước, chai nhựa) | trash.py |
| flipflop.glb | flipflop.py |
| ghost_net.glb, trap.glb | nets.py |
| anchor.glb | anchor.py |
| watch.glb (nắp lưng khắc chữ H) | watch.py |
| wreck_boat.glb | wreck_boat.py |

Dựng lại: `python3 <tên>.py` với Python có bpy 5.3; `xem.py` chụp thử file đã xuất.
