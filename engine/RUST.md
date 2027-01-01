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

Vùng INPUT (địa chỉ byte): 0 thời gian f64, 8 dt f64, 16 mắt 3 f64, 40 view projection 16 f32, 104 nới khi lọc f32, 108 nửa bề rộng vùng bóng f32 (mét, 0 là tắt bóng), 112 ma trận nhìn từ mặt trời 16 f32.
Engine ghi vùng bóng trong `RustCore.step`, lấy từ `renderer.shadow.matrix` của chính khung đó.
Khoảng cách đổi mức (near, middle, reach) đo tới tâm vật, nhiều nhất 3 mức; near âm là không bao giờ dùng mức 0. Cá ngoài khung nhìn bị bỏ.

Vùng FRAME (u32, rồi tới các mảng f32 mà nó trỏ tới, địa chỉ tính theo byte):

| Ô | Nội dung |
|---|---|
| 0..1 | con trỏ, số lệnh vẽ của lượt hình |
| 2..3 | con trỏ, số lệnh vẽ của lượt bóng, dùng chung mảng instance. Con trỏ 0 là lõi cũ chưa ghi (JS tạm cho vật đang thấy đổ bóng); con trỏ khác 0 mà số lệnh 0 là không có bóng |
| 4..5 | con trỏ, số ma trận world (16 f32, xếp cột), cho vật vẽ đơn không xương |
| 6..7 | con trỏ, số ma trận xương (16 f32), **đã ở hệ world** (world của khớp x inverse bind), chép thẳng lên một texture chung. Shader không nhân thêm world của lưới |
| 8..9 | con trỏ, số instance (16 f32), chép thẳng lên một buffer chung |
| 10..13 | để 0: bản này JS giữ camera, đèn, hạt; JS không đọc các ô này |
| 15 | con trỏ mảng phụ, 4 f32 cho mỗi instance, cùng thứ tự mảng instance: cá là nhịp đuôi và độ uốn (x, y), san hô là màu nhuộm (rgb) |
| 14 | phiên bản bố cục (hiện 1), sai thì JS báo lỗi ngay |

Một lệnh vẽ = 8 u32:

| Số | Nội dung |
|---|---|
| 0 | mã lưới = mã lô x 4 + mức chi tiết |
| 1 | mã lô; JS tra ra vật liệu thật, một lô có thể có nhiều mảnh lưới nhiều vật liệu |
| 2 | vị trí ma trận world, chỉ dùng khi vẽ đơn và lưới không xương |
| 3 | vị trí khớp đầu (0xFFFFFFFF là không có xương) |
| 4, 5 | instance đầu, số instance (0 là vẽ đơn) |
| 6 | cờ: 1 = lật gương, với lưới có xương đã tính theo khớp |
| 7 | dành riêng |

Rust sắp sẵn: vật đục theo lưới rồi gần tới xa, vật trong suốt cuối, xa tới gần. JS giữ nguyên thứ tự.
Phần đọc: `src/frame.js`. Kiểm: `node --test test/frame.test.js`, trang `test/frame.html?mode=diff`, thêm `&tom=20&cua=5` (tôm, cua thật) hoặc `&scene=fake`. Lõi dựng sẵn để thử: `test/frame-rust/core.wasm`, đổi lõi thì chép lại cả `flock.js`.

Bộ nhớ wasm có thể đổi địa chỉ khi nở ra: JS phải tạo lại các mảng xem khi `memory.buffer` đổi. Cấp phát đủ lúc nạp, không cấp phát trong `frame`.

## Cần thử sớm
- WebAssembly có chạy trong trang artifact của claude.ai không (chính sách bảo mật của trang). Nếu bị chặn thì bản Rust chỉ xem được ở nơi đặt web thật.
- `wasm32-unknown-unknown` với SIMD (`-C target-feature=+simd128`); Safari cần 16.4 trở lên.

## Vẽ bằng vật liệu của game

`three-compat/frame.js`: `attachFrame(renderer, core, batches)` cho danh sách FRAME vào chung cảnh với cây three, dùng thẳng lưới và vật liệu của game. Mỗi khung gọi `frame.tick(time, dt)` rồi `renderer.render` như cũ; đổi vùng thì `frame.detach()` trước khi dispose cảnh. Ô `world` phải đúng cả với vật có xương: shader râu tôm đọc chỗ đứng từ đó. Ví dụ đủ: `test/compat-frame/main.js`.

Con vật: mỗi khung chép nhịp của game bằng `core.setSpeed(animator, speed)`; vào giữa clip thì `core.setTime(animator, giây)` ngay sau `play`. Gọi `addTree`, `addRig` khi con vật còn ở thế gốc: xương nào clip không động tới thì Rust trả về đúng thế lúc đó. Mỗi lưới của mỗi con một `addModel` riêng, vì game bật tắt `castShadow` theo từng con. Đổi mức chi tiết: `core.setDetailScale(lô, hệ số)`.
