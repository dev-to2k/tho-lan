// Chọn khoảng cách đổi mức chi tiết theo sai số MẮT NHÌN THẤY, không chỉ theo cỡ trên màn hình.
//
// sai số nhìn thấy = (sai số hình học chiếu ra điểm ảnh) x (tương phản còn lại sau lớp nước)
//
// Căn cứ:
// - Tương phản giảm theo e^(-c.d) (Koschmieder, Duntley). Ở đây tính từ đúng công thức của water.js, gồm màu nước, độ sâu, đèn lặn.
// - Định luật Weber: mảng đủ lớn phải chênh khoảng 2% độ sáng so với xung quanh thì mắt mới nhận ra.
// - Định luật Ricco: chi tiết nhỏ hơn một cỡ nhất định thì mắt cộng dồn, nhỏ đi n lần phải chênh gấp n lần. Lấy cỡ đó là
//   8 điểm ảnh, tức khoảng 8 phút góc với màn 1080p nhìn ở tầm ngồi máy.
// - Hệ số an toàn 2: chỉ cho phép lệch bằng nửa ngưỡng. Bù cho cảnh động và đường cong màu lúc hậu kỳ.
import { clamp } from './math.js';
import { WATER_ZONES, waterAt } from './water.js';

export const EYE = { weber: 0.02, patch: 8, safety: 2 };

/** Điều kiện nhìn. Thay phần nào thì truyền phần đó. */
export const DEFAULT_VIEW = {
  zone: WATER_ZONES.zone_reef,
  depth: [2, 8], // mét: một số, hoặc danh sách thì lấy trường hợp nhìn rõ nhất
  lamp: { intensity: 60, range: 18 }, // null khi tắt đèn
  fov: 70, height: 1080, // camera và số điểm ảnh theo chiều dọc
  sun: [6.5, 5.83, 4.65], sky: [0.43, 0.46, 0.46], // nắng và trời ngay dưới mặt nước, như renderer
  albedo: [0.02, 0.6], // vật tối nhất và sáng nhất có thể gặp
  tolerance: 1, // 1: đặt hai ảnh cạnh nhau hầu như không thấy khác. Máy yếu dùng 3 đến 4: đổi mức sớm hơn, soi kỹ mới thấy
  near: 0.5, far: 60,
};
const LAMP = [1, 0.96, 0.88], LUMA = [0.2126, 0.7152, 0.0722];

/**
 * Tương phản lớn nhất (0..1) còn lại ở cách mắt `d` mét: vật sáng hoặc tối so với nền nước, hoặc vật sáng cạnh vật tối.
 * Tính theo độ sáng, vì chi tiết nhỏ mắt nhận bằng độ sáng chứ không bằng sắc màu.
 */
export function contrastAt(d, view = DEFAULT_VIEW) {
  const v = { ...DEFAULT_VIEW, ...view };
  let worst = 0;
  for (const depth of [v.depth].flat()) {
    const water = waterAt(v.zone, depth);
    let veil = 0, back = 0, dark = 0, bright = 0;
    for (let k = 0; k < 3; k++) {
      const c = water.c[k], T = Math.exp(-c * d * d / (d + (k ? 4 : 9))); // như objectTransmit
      const down = Math.exp(-water.kd[k] * (k ? 1 : 0.35) * depth); // như depthLight
      const inscatter = 0.78 * water.color[k] * Math.exp(-water.kd[k] * depth); // màu nước khi nhìn ngang
      let light = (v.sun[k] / Math.PI + v.sky[k]) * down;
      if (v.lamp && d < v.lamp.range) {
        const r = 1 - (d / v.lamp.range) ** 4;
        light += v.lamp.intensity * LAMP[k] * T * r * r / (d * d + 0.15) / Math.PI;
      }
      back += LUMA[k] * inscatter;
      veil += LUMA[k] * inscatter * (1 - Math.exp(-c * d * d / (d + 2.6)));
      dark += LUMA[k] * v.albedo[0] * light * T;
      bright += LUMA[k] * v.albedo[1] * light * T;
    }
    dark += veil;
    bright += veil;
    const pair = (a, b) => Math.abs(a - b) / Math.max(a, b, 1e-9);
    worst = Math.max(worst, pair(dark, back), pair(bright, back), pair(dark, bright));
  }
  return worst;
}

/** Sai số `meters` ở cách mắt `d` mét dài bao nhiêu điểm ảnh. */
export const projectedPixels = (meters, d, { fov = DEFAULT_VIEW.fov, height = DEFAULT_VIEW.height } = {}) =>
  meters * height / (2 * Math.tan(fov * Math.PI / 360) * Math.max(d, 1e-3));

/** Mức nhìn thấy, tính bằng số lần ngưỡng của mắt. Dưới 1 là không thấy, engine chỉ nhận tới 1/EYE.safety. */
export function visibility(meters, d, view) {
  return contrastAt(d, view) / EYE.weber * Math.min(projectedPixels(meters, d, view) / EYE.patch, 1);
}

/** Khoảng cách gần nhất mà từ đó trở ra sai số này không nhìn thấy nữa. */
export function switchDistance(meters, view) {
  const { near, far, tolerance } = { ...DEFAULT_VIEW, ...view }, ok = (d) => visibility(meters, d, view) <= tolerance / EYE.safety;
  if (!ok(far)) return Infinity;
  let d = far;
  while (d > near && ok(d - 0.1)) d -= 0.1; // đi từ xa vào, vì gần đèn lặn độ sáng không giảm đều
  return Math.round(clamp(d, near, far) * 100) / 100;
}

/**
 * Bảng khoảng cách cho một mesh. errors: sai số (mét) từng mức LOD; size: đường kính vật (mét).
 * Trả { distances, maxDistance }. Khoảng cách đo tới mép cầu bao của vật, đúng như renderer.
 */
export function lodTable(errors, size, view) {
  const maxDistance = switchDistance(size, { ...view, tolerance: 1 }); // biến mất thì dễ thấy, không nới
  let last = 0;
  const distances = errors.map((e) => (last = Math.max(last, switchDistance(e, view))));
  return { distances, maxDistance };
}

const maxScale = (m, o = 0) => Math.max(...[0, 4, 8].map((k) => Math.hypot(m[o + k], m[o + k + 1], m[o + k + 2])));

/** Tính lại khoảng cách của mesh đã có lods. Gọi lại khi đổi vùng nước, đổi độ sâu nhiều, bật tắt đèn hoặc đổi cỡ màn hình. */
export function updateLods(mesh, view) {
  let scale = maxScale(mesh.world);
  if (mesh.instances) {
    let most = 0;
    for (let i = 0; i < mesh.instances.count; i++) most = Math.max(most, maxScale(mesh.instances.matrices, i * 16));
    scale *= most;
  }
  const lods = mesh.lods ?? [];
  const { distances, maxDistance } = lodTable(lods.map((l) => l.error * scale), mesh.geometry.radius * 2 * scale, view);
  lods.forEach((l, i) => { l.distance = distances[i]; });
  mesh.maxDistance = maxDistance;
  return mesh;
}

/**
 * Gom các node đuôi _LOD1, _LOD2 (do tools/simplify.mjs tạo) vào mesh.lods của bản gốc và gỡ chúng khỏi cảnh.
 * Gọi ngay sau loadGLB, trước cloneModel.
 */
export function attachLods(model, view) {
  model.root.updateWorld();
  const partsOf = (node) => (node.geometry ? [node] : node.children.filter((c) => c.geometry));
  const found = [], small = new Map();
  model.root.traverse((node) => {
    const m = /^(.*)_lod([1-9])$/i.exec(node.name);
    if (m && node.extras?.saiSo !== undefined) found.push({ node, base: model.root.find(m[1]), level: +m[2] });
  });
  found.sort((a, b) => a.level - b.level);
  for (const { node, base } of found) {
    if (!base) continue;
    const targets = partsOf(base);
    partsOf(node).forEach((mesh, i) => {
      if (!small.has(mesh.geometry)) small.set(mesh.geometry, compact(mesh.geometry));
      // saiSo trong file đã nhân tỉ lệ của node, đưa về đơn vị của lưới
      (targets[i].lods ??= []).push({ distance: Infinity, geometry: small.get(mesh.geometry), error: node.extras.saiSo / maxScale(mesh.world) });
      model.meshes.splice(model.meshes.indexOf(mesh), 1);
    });
    node.parent.remove(node);
  }
  for (const mesh of model.meshes) updateLods(mesh, view);
  return model;
}

/** Bỏ các đỉnh mà lưới không dùng. File cho các mức dùng chung bộ đỉnh, còn card đồ họa thì nên có bộ đỉnh gọn riêng. */
function compact(g) {
  if (!g.indices) return g;
  const total = g.positions.length / 3, map = new Int32Array(total).fill(-1), used = [];
  const indices = g.indices.map((i) => { if (map[i] < 0) map[i] = used.push(i) - 1; return map[i]; });
  const arrays = { indices };
  for (const key of ['positions', 'normals', 'uvs', 'tangents', 'colors', 'joints', 'weights']) {
    const a = g[key];
    if (!a) continue;
    const size = a.length / total, out = (arrays[key] = new a.constructor(used.length * size));
    used.forEach((v, i) => { for (let k = 0; k < size; k++) out[i * size + k] = a[v * size + k]; });
  }
  return new g.constructor(arrays);
}
