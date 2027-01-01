# Thợ lặn

`src/build.py <file ra>` ráp `body.py` + `gear.py` + `clips.py` thành một GLB. Cần Python có numpy, scipy, pillow, bpy. Lần đầu khoảng 80 giây, lần sau khoảng 8 giây.
`skeleton.py` là hợp đồng: tên xương, vị trí nghỉ, hệ trục. Giải phẫu gốc lấy từ MakeHuman hm08 (CC0, `mh/`).

Node `diver.ts` bật tắt theo tên: `tank`, `snorkel`, `fins`. Clip: `idle`, `swim`, `sprint`, `surface`.

## Còn thiếu để cởi trần
- Dưới áo và găng không có da: cần thêm lại ngực, lưng, tay, đùi trên từ lưới MakeHuman. Sáu múi phải tự nặn.
- UV thân của MakeHuman có đường nối giữa lưng, camera nhìn thấy: trải lại với đường nối hai bên như `unwrap()` trong `body.py`.
- `SHORTS_TOP` đang -0,012 vì áo che; nâng lên 0,03 tới 0,05 và thêm cạp quần.
- `gear.py`: `CLEAR` đang 0,0145 cho áo; da trần cần khoảng 0,004 (chưa thử). Dây đeo bình (`loose`) cần khoảng 6 mm.

## Lỗi đã biết
- Mặt: viền tóc và lông mày còn cứng ở cự ly 0,8 m vì cắt theo MASK.
- Áo chọc qua đai chì ở thắt lưng khi bơi; tay phải đi sát túi lưới.
- Chân vịt: cao su mờ khi nhìn gần, hai bên xước giống hệt nhau.
- Mép tay áo cụt, chân nhìn gần còn góc cạnh.

## Khuôn mặt
Mỗi người một file `mh/nguoi/<tên>.json`: dáng mặt, tóc, mày, mí, màu, tuổi da. Đổi mục `dang` thì chạy `src/target_bay.py <thư mục target MakeHuman>`.
1. `src/xam.py <ra.png>`: ảnh xám chưa có da, 40 giây. Khối chưa đẹp thì da cũng không cứu được; cộng nhiều target mũi, miệng là hỏng khối.
2. `src/thu_mat.py <ra.glb>`: riêng cái đầu có da và tóc, 50 giây.
3. `tools/blender/shot.cjs` góc `mat08truoc`, `mat08cheo`, `mat08nghieng`, `mat25...`: chụp trong game ở 0,8 m và 2,5 m; `KHUNG=844x390` cho khung điện thoại.

## Cách làm hiệu quả
- Mô phỏng vải trong Blender với hình nghỉ rộng hơn cho nếp gấp thật, khoảng 35 giây.
- Lưới dày và lưới thưa dùng chung UV nên bake normal thẳng trong UV.
- Đai và dây: ép sát vào lớp ngoài cùng rồi chép trọng số của lớp đó, không lấy của thân.
- Tóc: nâng da đầu rồi thêm khoảng 190 lọn tỏa từ đỉnh, dùng lại được.
