# Ranh giới giữa Rust (WebAssembly) và phần vẽ

Nguyên tắc: Rust tính, card đồ họa vẽ, JavaScript chỉ nối với trình duyệt. Mỗi khung chỉ một, nhiều nhất hai lần gọi từ JavaScript sang Rust (theo quyết định của CTO), cấm gọi theo từng vật; kết quả nằm sẵn trong bộ nhớ chung, JavaScript đọc bằng Float32Array và Uint32Array, không chép từng vật.
Không dùng crate ngoài (không wasm-bindgen), đúng luật "không thư viện".

| Phần | Chủ | Ở đâu |
|---|---|---|
| Shader GLSL, màu nước, hậu kỳ, nén hình lúc nạp, tạo và khôi phục WebGL | Engine riêng | JS + GLSL, giữ nguyên |
| Đọc danh sách vẽ và gọi WebGL | Engine riêng | JS, khoảng vài trăm dòng |
| Phím, chuột, chạm, âm thanh (trình duyệt chỉ cho gọi từ JS) | Engine riêng | JS, gửi số liệu vào bộ nhớ chung |
| Toán, cây vật thể, khung xương, lọc vật ngoài tầm nhìn, chọn mức chi tiết, sắp thứ tự vẽ | Rust | thay math, scene, animation, lod và phần lọc trong renderer |
| Va chạm, bơi, đàn cá, dòng chảy, hạt và bong bóng | Rust | thay collision, swimmer, particles, flow, school |
| Luật chơi, bản lưu | Rust | thay src/game |
| Đọc GLB | JS trước, Rust sau | chỉ chạy lúc nạp nên không ảnh hưởng độ mượt |

Bản JavaScript của các phần chuyển đi là **đáp án chuẩn**: bài kiểm trong test/ có số, bản Rust phải ra cùng số (sai khác f32).

## Lúc nạp (JS gọi Rust)
    alloc(bytes) -> ptr
    add_geometry(ptr) -> id   // tâm khối bao xyz, bán kính; rồi id lưới từng mức. Ngưỡng đổi mức đặt theo từng vật (gần, giữa, xa nhất), đo tới tâm vật
    add_material(ptr) -> id   // khóa sắp xếp (cờ shader), cờ: trong suốt, hai mặt, đổ bóng; sway
    add_skeleton / add_clip   // dữ liệu key frame nguyên khối, ma trận inverse bind

## Mỗi khung
    frame() -> ptr            // dt, thời gian, camera nằm sẵn trong vùng INPUT; ghi vùng FRAME

Vùng FRAME (u32, rồi tới các mảng f32 mà nó trỏ tới, địa chỉ tính theo byte):

| Ô | Nội dung |
|---|---|
| 0..1 | con trỏ, số lệnh vẽ của lượt hình |
| 2..3 | con trỏ, số lệnh vẽ của lượt bóng |
| 4..5 | con trỏ, số ma trận world (16 f32, xếp cột) |
| 6..7 | con trỏ, số ma trận xương (16 f32), chép thẳng lên một texture chung |
| 8..9 | con trỏ, số instance (16 f32), chép thẳng lên một buffer chung |
| 10 | con trỏ camera: view 16, projection 16, vị trí 3, thời gian, near, far |
| 11 | con trỏ đèn: hướng nắng, ma trận bóng, đèn lặn |
| 12..13 | con trỏ, số nhóm hạt (con trỏ dữ liệu, số hạt, loại) |
| 15 | con trỏ mảng phụ, 4 f32 cho mỗi instance, cùng thứ tự mảng instance: cá là nhịp đuôi và độ uốn (x, y), san hô là màu nhuộm (rgb) |
| 14 | phiên bản bố cục (hiện 1), sai thì JS báo lỗi ngay |

Một lệnh vẽ = 8 u32: lưới, vật liệu, vị trí ma trận world, vị trí xương đầu (0xFFFFFFFF là không), instance đầu, số instance (0 là vẽ đơn), cờ (1 = soi gương), dành riêng.
Rust sắp sẵn: vật đục theo vật liệu rồi lưới rồi gần tới xa, vật trong suốt xa tới gần.

Bộ nhớ wasm có thể đổi địa chỉ khi nở ra: JS phải tạo lại các mảng xem khi `memory.buffer` đổi. Cấp phát đủ lúc nạp, không cấp phát trong `frame`.

## Cần thử sớm
- WebAssembly có chạy trong trang artifact của claude.ai không (chính sách bảo mật của trang). Nếu bị chặn thì bản Rust chỉ xem được ở nơi đặt web thật.
- `wasm32-unknown-unknown` với SIMD (`-C target-feature=+simd128`); Safari cần 16.4 trở lên.
