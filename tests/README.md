# Kiểm thử tự động

    npm run build
    node --test tests/*.test.ts tests/e2e/*.test.ts

- Khoảng 8 tới 12 phút, trên GitHub chia ba máy. Cần Playwright và Chromium trên máy (chưa nằm trong `package.json`).
- `tests/*.test.ts`: luật và tiền, không cần trình duyệt. `tests/e2e`: máy tự chơi trên bản `dist` bằng phím, chuột và ngón tay giả lập.
- `GAME_URL=<link>` để chạy trên một bản đã đăng. Ảnh chụp nằm ở `tests/.shots`.
- `GAME_ENGINE=rust` để chạy cả bộ với lõi Rust; lõi không nạp được thì bài báo hỏng.
- Bài có `todo` là lỗi đang mở: vẫn chạy, hỏng thì in ra nhưng không làm đỏ cả bộ. Sửa xong thì gỡ `todo`.
- Muốn tự lái game để xem hay chụp: lệnh `game`, xem `tools/game/README.md`.
- Trần tạm trong `budget.test.ts` chặn cảnh nặng thêm. Cảnh nhẹ đi thì hạ trần xuống.
- Máy không có card đồ họa vẫn chạy được vì thời gian trong game do bài kiểm điều khiển. Không dùng kết quả này để nói game có mượt hay không.
