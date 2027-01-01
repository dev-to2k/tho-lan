# Thợ Lặn

Game lặn biển 3D chạy trên trình duyệt: lặn xuống, dụ và bắt tôm hùm, cua hoàng đế, đem bán rồi sắm đồ nghề, đi từ tay trắng thành tỷ phú.

## Chạy thử

```bash
npm install
npm run dev       # mở link Vite in ra
npm run build     # bản phát hành nằm ở dist/
```

Thêm `?qa=1` vào địa chỉ để hiện FPS, số tam giác và mở `window.__qa` (getState, setState, stats, place). Thêm `&quality=low|medium|high` để ép mức hình ảnh.

## Thư mục

| Thư mục | Nội dung |
| --- | --- |
| `src/engine` | Nước, hậu kỳ, camera, tay, vòng lặp game |
| `src/world` | Đáy biển, san hô, đá, thuyền, con vật, cá |
| `src/game` | Luật chơi, số liệu, lưu game (không phụ thuộc three.js) |
| `src/ui`, `src/input`, `src/audio` | Giao diện, điều khiển, âm thanh |
| `public/assets` | Model, texture, âm thanh dùng trong game |
| `tools` | Script dựng asset và ghi công nguồn |
| `engine/` | Chỗ dành cho engine 3D riêng, độc lập với `src/` |

Quy ước chi tiết và ranh giới từng phần: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
