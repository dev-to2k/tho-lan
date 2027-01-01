# Lệnh `game`: lái game không cần mò màn hình

    npm run build
    node tools/game.ts go reef
    node tools/game.ts catch den 1
    node tools/game.ts sell

`node tools/game.ts help` in đủ lệnh.

- Lệnh đầu mở trình duyệt (khoảng 5 giây), các lệnh sau dùng lại nó. Build xong thì lệnh kế tự mở bản mới. Nửa giờ không gọi thì tự tắt.
- Giữa hai lệnh game đứng yên. Muốn thời gian trôi thì gọi `wait <giây>`.
- `near`, `catch`, `sell` đưa người chơi tới sát chỗ cần làm, rồi bắt và lên thuyền bằng phím, chuột, ngón tay giả lập. `go` và `ui` đặt thẳng trạng thái, nên đừng dùng để kiểm đường đi của người chơi, việc đó của `tests/e2e`.
- Trả về JSON một dòng. Chỉ có ảnh khi gọi `shot` hoặc `compare`; ảnh bị ghi đè ở lần sau.
- So trước và sau khi sửa: tới chỗ cần xem, `compare save`, sửa, build, tới lại chỗ đó, `compare`.
- `GAME_URL=<link> node tools/game.ts open` lái một bản đã đăng (gọi `close` trước). `open desktop low engine=rust` thêm tham số vào địa chỉ.
- Không có số khung hình/giây: máy của robot không có card đồ họa.

Bản game nào muốn dùng được lệnh này và `tests/e2e`, kể cả bản Rust, cần có `window.__qa` như `src/qa.ts`.
Bảng lệnh nằm ở `commands.ts`, mỗi lệnh một mục: tên, mô tả, tham số, việc làm.
