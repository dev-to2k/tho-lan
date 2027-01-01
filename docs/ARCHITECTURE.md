# Thợ Lặn: kiến trúc POC

Stack: Vite + React + TypeScript (UI), three.js 0.188 WebGL2 (engine), không dùng thư viện state ngoài.
Chạy trên desktop và điện thoại Android tầm trung, mở bằng một đường link (artifact claude.ai):
mọi đường dẫn asset phải tương đối (`./assets/...`), không gọi host ngoài, không wasm decoder (Draco/KTX2/Meshopt bị cấm).

## Chia phần và ranh giới file
Mỗi phần một người giữ. Chỉ sửa file của phần mình; cần đổi file phần khác thì nhắn người giữ phần đó.

| Phần | File | Giao tiếp với phần khác |
| --- | --- | --- |
| Ráp nối (CTO) | `src/engine/{game,hunt,hands,player,assets}.ts`, `src/world/{world,boat}.ts`, `src/main.tsx`, cấu hình | Gọi mọi phần khác |
| Nước và hậu kỳ | `src/engine/{water,post}.ts`, `src/world/{surface,particles}.ts`, `tools/water` | Giữ nguyên `underwater(material, options)`, `PostPipeline`, `waveHeight` |
| Cảnh rạn | `src/world/{scatter,terrain,noise}.ts`, `public/assets/env` | Giữ nguyên `createScenery()`, `createSite()` |
| Vịnh Sương | `src/world/fjord.ts` (mới), `public/assets/fjord` | Xuất `createFjordScenery(site, quality, dens)` cùng kiểu trả về với `createScenery()` |
| Con vật | `src/world/{prey,creatures,fish}.ts`, `public/assets/creatures` | `prey.ts` không được import three; giữ nguyên `updatePrey`, `grabPrey`, `pokePrey` |
| Góc nhìn thứ ba | `src/engine/{view,diver}.ts` (mới), `public/assets/diver` | Đọc `Player` (position, yaw, pitch, speed), xuất `View.update(dt, player, nearestPreyDistance)` để đặt camera |
| Bến và ngày chơi | `src/game/day.ts`, `src/engine/shore.ts`, `src/world/shore/`, `src/ui/day/` (mới), `public/assets/shore`, `tools/shore` | Xuất `Shore.create(quality)`, `group`, `update(dt, camera)`, `dispose()`; `game.ts` do CTO nối; phase mới `shore`, `voyage` |
| Lõi Rust | `rust/`, `src/rust/` (mới) | Không sửa file phần khác; đổi bản bằng `#rust` |
| Kinh tế và giao diện | `src/game`, `src/ui`, `src/input` | `types.ts` là hợp đồng chung: chỉ thêm, không đổi tên |
| Âm thanh | `src/audio`, `public/assets/audio` | Chỉ nghe `on(event)` và `subscribe` từ `src/game/store.ts` |
| Kiểm thử | `tests` | Điều khiển game qua `window.__qa` (`?qa=1`) |
| Engine riêng | `engine/` | Không import gì từ `src/`, không thư viện ngoài |

## Đưa code lên
- Tách nhánh từ `poc`, tên `<phần>/<việc>`; mở pull request vào `poc`. Việc nhỏ, gộp trong ngày.
- Trước khi mở: `npm run build` sạch và chạy thử `?qa=1`.

## Quy ước 3D
- Mét, Y hướng lên, mặt nước y = 0, đáy âm. Sun từ trên.
- Model hướng về +Z (glTF), gốc ở chính giữa dưới chân (sinh vật bơi: gốc ở tâm thân).
- glTF binary (.glb), metallic-roughness, texture nhúng WebP hoặc JPG. Normal map OpenGL (Y+).
- Mỗi asset kèm render xem thử (PNG) trong `tools/<nhóm>/previews/` (không vào bundle).
- Chỉ dùng nguồn CC0 hoặc tự dựng. Ghi nguồn vào `tools/<nhóm>/CREDITS.md`.

## Ngân sách (toàn bộ tải về dưới ~35 MB)
- creatures: 9 MB, env + textures: 20 MB, audio: 2 MB, code: 1 MB
- Điện thoại: tải lần đầu dưới 8 MB. `tools/assets/shrink.ts` tự sinh `public/assets-phone` từ `public/assets` mỗi lần dev hoặc build; chỉ sửa file trong `public/assets`, đừng sửa bản sinh ra.
- Máy tính: tải lần đầu dưới 18 MB. Lúc build, cùng script đó nén lại `dist/assets`, giữ nguyên độ phân giải và số tam giác.

## Code
- Không useMemo, không useCallback; hạn chế tối đa useEffect, đặt logic trong event handler.
- Không ternary nhiều cấp. KISS, mỗi function một việc.

## Đổi qua lại giữa three.js và engine riêng
- Engine riêng xuất module cùng tên, cùng cách gọi với phần three.js mà game dùng. Vite đổi `three` bằng alias, code game giữ nguyên.
- Luật chơi (`src/game`, `src/ui`, `src/input`, `src/audio`, `src/world/prey.ts`) không được import three.
- Muốn dùng thêm một class hay addon của three chưa có trong `src`: báo CTO trước, vì engine riêng cũng phải làm theo.
- Vật liệu nào cũng đi qua `underwater()`. Không gọi `onBeforeCompile` ở chỗ khác.
