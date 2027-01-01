# Engine "Thợ lặn": API và hợp đồng giữa các phần

ES module thuần, WebGL2, không thư viện, không bước build. 1 đơn vị = 1 m, +Y lên, mặt nước ở y = 0, độ sâu = -y.
Màu tính ở linear. Camera và đèn rọi nhìn về -Z. Comment trong code bằng tiếng Việt, ngắn.

| File | Chủ | Nội dung |
|---|---|---|
| src/math.js, scene.js, geometry.js | Trưởng nhóm | Toán, Node/Mesh/Material/Texture/Camera/SpotLight, khối cơ bản. Muốn đổi thì báo trưởng nhóm |
| src/gl.js, renderer.js, water.js, shaders/* | Trưởng nhóm | Vẽ: bóng đổ, PBR, nước, tia nắng, mặt nước, hậu kỳ |
| src/engine.js, index.js | Trưởng nhóm | Vòng lặp, đổi kích thước, tự hạ chất lượng, số đo |
| src/glb.js, animation.js | Thợ nạp model | GLB, khung xương, clip |
| src/collision.js, input.js, swimmer.js | Thợ vật lý | Va chạm, bàn phím/chuột/cảm ứng, người bơi |
| src/particles.js, audio.js | Thợ hạt và âm thanh | Hạt phù du, bong bóng, bùn; âm thanh tự tổng hợp |
| demo/reef/* | Thợ dựng cảnh | Cảnh rạn để chứng minh engine |

## Dùng thế nào
    import { Engine, WATER_ZONES } from '../src/index.js';
    const engine = new Engine(canvas, { quality: 'high' });      // 'low' | 'medium' | 'high' | 'auto'
    engine.renderer.water = WATER_ZONES.zone_reef;
    engine.scene.add(mesh);                                      // engine.scene là Node gốc
    engine.camera.position.set([0, -4, 0]);
    engine.onUpdate((dt, time) => { ... });                      // dt giây, tối đa 0.05
    await engine.warmup();                                       // sau khi dựng xong cảnh, lúc còn màn chờ
    engine.start();
    engine.stats  // { fps, cpuMs, drawCalls, triangles, width, height, gpu }

## Tốc độ
- `await engine.warmup()` nạp sẵn shader, texture, lưới, kể cả vật đang ẩn. Thêm loại vật mới vào cảnh thì gọi lại.
- Mesh nhiều instance tự lọc từng bản theo khung nhìn, vùng bóng và khoảng cách (mesh.maxDistance tính cho từng bản). Cứ đưa đủ mọi bản vào
  một mesh; sửa ma trận thì gọi lại setInstances. Mesh di chuyển mỗi khung hình thì khối bao phải tính lại nên đừng để hàng chục nghìn bản.
- Lưới thô theo khoảng cách, chọn riêng từng instance, mesh thường cũng dùng được:
  `mesh.lods = [{ distance: 6, geometry: vừa }, { distance: 14, geometry: thô }]` (mét, xếp gần tới xa, tối đa 14 mức; mesh.geometry là mức mịn nhất).
- `engine.setProfiling(true)` rồi đọc `engine.stats.gpu` = ms từng chặng { shadow, opaque, water, glass, resolve, atmosphere, particles, bloom, composite }.
  Trễ vài khung hình; null khi tắt hoặc máy không hỗ trợ (Safari, một số Android).
- `engine.renderer.dispose(mesh | geometry | texture)` trả bộ nhớ card đồ họa. Geometry và texture hay dùng chung nên phải xóa riêng.
- Texture của vật liệu tự nén trên card. `new Engine(canvas, { compress: false })` để tắt. Không gọi warmup thì mỗi khung nén tối đa 2 ảnh.
- Mất WebGL context thì tự khôi phục; pass tự vẽ cần có `restore(gl)`. Pass có `sources: [vert, frag]` và `shader` thì warmup nạp sẵn được.
- Đo trên máy thật: mở test/bench.html. Kiểm tự động: `node test/engine.cjs`.

## Chỗ cắm cho hệ thống tự vẽ (hạt)
    engine.renderer.addPass({ render(ctx) { ... } });
Gọi sau khi vẽ vật đặc và mặt nước, trước hậu kỳ. Framebuffer HDR đã gắn sẵn, KHÔNG có depth attachment.
ctx dùng lại mỗi khung hình, đừng giữ lại. ctx = { gl, camera, time, dt, water, depthTexture, width, height, caustics, sunDirection, sunColor, spots }
- depthTexture: depth cảnh (DEPTH_COMPONENT24 hoặc 32F), dùng làm hạt mềm và tự so khuất.
- Shader nhúng được `import { WATER_GLSL, setWaterUniforms } from './water.js'` để hạt chìm vào nước đúng màu.
- Hàm tạo shader: `import { createProgram } from './gl.js'` : createProgram(gl, vertSrc, fragSrc) trả { program, uniforms: { ten: location } }.
  Nguồn GLSL bắt đầu bằng `#version 300 es`.
- Pass tự đặt blend/depth/cull và phải tự trả về: blend tắt, depthMask true, VAO null.

## GLB và animation
    const model = await loadGLB(urlHoặcArrayBuffer);   // { root: Node, clips: Clip[], meshes: Mesh[] }
    const copy = cloneModel(model);                    // bản sao chung geometry và material, khung xương riêng
    const anim = new Animator(model.root, model.clips);
    anim.play('Walk', { fade: 0.25, loop: true, speed: 1 });  anim.update(dt);

## Mức chi tiết theo độ đục (src/lod.js, tools/simplify.mjs)
    const model = attachLods(await loadGLB(url), { zone, depth, lamp, fov, height });  // trước cloneModel
    updateLods(mesh, view);   // gọi lại sau setInstances, khi đổi vùng nước hoặc bật tắt đèn
Gom node đuôi _LOD1, _LOD2 thành mesh.lods [{ distance, geometry, error }] và đặt mesh.maxDistance. Cách tạo file: tools/README.md

## Va chạm
    const world = new CollisionWorld();
    world.addMesh(mesh);                // lưới tĩnh, đã updateWorld(), hỗ trợ instances
    world.raycast(origin, dir, maxDist) // null | { distance, point, normal, mesh }
    world.resolveSphere(center, radius) // đẩy tâm ra khỏi lưới, sửa center tại chỗ, trả true nếu chạm
    world.resolveCapsule(a, b, radius)

## Input và người bơi
    const input = new Input(canvas);    // .move [x, y, z] trong -1..1, .look [dx, dy] radian khung này, .sprint .sneak .use .lamp, .endFrame()
    const swimmer = new Swimmer({ camera, input, world });  swimmer.update(dt);

## Hạt và âm thanh
    const snow = new MarineSnow(engine.renderer, { count });
    const bubbles = new Bubbles(engine.renderer, { max }); bubbles.emit(position, count);
    const silt = new Silt(engine.renderer, { max });       silt.emit(position, count);
    (mỗi cái có update(dt))
    const audio = new DiveAudio();  await audio.resume();  audio.setDepth(m);  audio.breathe(rate);  audio.play('grab'|'bubble'|'coin'|'warn'|'splash', { position })

## Camera sau lưng (Trung chốt: có cả góc nhìn thứ nhất lẫn thứ ba)
    swimmer.view = 'first' | 'third';    // chuyển mượt; góc thứ ba lùi camera, raycast/quét cầu để không xuyên đá
    swimmer.body                         // Node nhân vật đặt tại người bơi; góc thứ nhất thì ẩn

## Hàm GLSL dùng chung (src/water.js, WATER_GLSL)
applyWater(color, p), sunAt(p), causticsAt(p), depthLight(y), waterInscatter(dir, số mét), spotAt(i, p, out L) với i < uSpotCount, uAmbient.
setWaterUniforms(gl, uniforms, ctx) gán hết, chiếm texture unit 4. Pass của bạn dùng unit 0-3, 5-7.
ctx.spots: [{ position, direction, color (đã nhân cường độ), cosInner, cosOuter, range }]
