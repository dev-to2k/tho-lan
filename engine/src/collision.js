// Va chạm với lưới tĩnh. Mỗi geometry có một BVH riêng trong không gian của nó (tính một lần, dùng chung),
// mỗi bản đặt trong cảnh có một ma trận, và một BVH nữa xếp các bản đó.
// Tam giác được đổi sang world trước khi đo khoảng cách, nên scale lệch hay scale âm đều đúng.
// Các truy vấn dùng biến tạm của module, không cấp phát; raycast và sphereCast nhận `out` để khỏi tạo kết quả mới.
import { mat4 } from './math.js';

const LEAF = 8, BINS = 12, STACK = 128, MAX_ITERATIONS = 8, SLOP = 1e-6;

const reset = (b, o) => { b[o] = b[o + 1] = b[o + 2] = Infinity; b[o + 3] = b[o + 4] = b[o + 5] = -Infinity; };
const include = (b, o, s, p) => {
  if (s[p] < b[o]) b[o] = s[p];
  if (s[p + 1] < b[o + 1]) b[o + 1] = s[p + 1];
  if (s[p + 2] < b[o + 2]) b[o + 2] = s[p + 2];
  if (s[p + 3] > b[o + 3]) b[o + 3] = s[p + 3];
  if (s[p + 4] > b[o + 4]) b[o + 4] = s[p + 4];
  if (s[p + 5] > b[o + 5]) b[o + 5] = s[p + 5];
};
const area = (b, o) => {
  const x = b[o + 3] - b[o], y = b[o + 4] - b[o + 1], z = b[o + 5] - b[o + 2];
  return x < 0 ? 0 : x * y + y * z + z * x;
};
/** Nới hộp tâm `c` thêm tâm của hộp thứ p. Tâm để nguyên gấp đôi (thấp + cao) cho đỡ phép tính. */
const includeMid = (c, o, s, p) => {
  const x = s[p] + s[p + 3], y = s[p + 1] + s[p + 4], z = s[p + 2] + s[p + 5];
  if (x < c[o]) c[o] = x; if (x > c[o + 3]) c[o + 3] = x;
  if (y < c[o + 1]) c[o + 1] = y; if (y > c[o + 4]) c[o + 4] = y;
  if (z < c[o + 2]) c[o + 2] = z; if (z > c[o + 5]) c[o + 5] = z;
};

/**
 * BVH phẳng từ hộp bao (6 số mỗi phần tử), chia theo SAH xấp xỉ. Mảng `box` bị xếp lại theo thứ tự lá.
 * data mỗi nút: [con trái | phần tử đầu, số phần tử (0 = nút trong)]; con phải nằm ngay sau con trái.
 */
function buildBVH(box, n) {
  const order = new Uint32Array(n), size = Math.max(1, 2 * n);
  const bounds = new Float32Array(size * 6), mids = new Float64Array(size * 6), data = new Uint32Array(size * 2);
  const binBox = new Float64Array(BINS * 6), binCount = new Uint32Array(BINS);
  const rightArea = new Float64Array(BINS), grow = new Float64Array(6);
  reset(bounds, 0); reset(mids, 0);
  for (let i = 0; i < n; i++) {
    order[i] = i;
    include(bounds, 0, box, i * 6);
    includeMid(mids, 0, box, i * 6);
  }

  let used = 1;
  const todo = [0, 0, n, 0]; // nút, đầu, cuối, tầng
  while (todo.length) {
    const depth = todo.pop(), end = todo.pop(), start = todo.pop(), node = todo.pop();
    const count = end - start, o = node * 6;
    if (count <= LEAF) { data[node * 2] = start; data[node * 2 + 1] = count; continue; }

    const left = used * 6, right = left + 6;
    data[node * 2] = used;
    reset(bounds, left); reset(bounds, right); reset(mids, left); reset(mids, right);
    const ex = mids[o + 3] - mids[o], ey = mids[o + 4] - mids[o + 1], ez = mids[o + 5] - mids[o + 2];
    const axis = ex >= ey && ex >= ez ? 0 : ey >= ez ? 1 : 2;
    const lo = mids[o + axis], extent = Math.max(ex, ey, ez);
    let split = start;
    // Quá sâu hoặc mọi tâm trùng nhau thì chia đôi theo số lượng, để ngăn xếp không bao giờ tràn.
    if (extent > 0 && depth < 48) {
      const bins = count < 64 ? 5 : BINS, k = bins / extent; // nhóm nhỏ thì chia thô cho nhanh
      for (let b = 0; b < bins; b++) { binCount[b] = 0; reset(binBox, b * 6); }
      for (let p = start * 6; p < end * 6; p += 6) {
        const b = Math.min(bins - 1, ((box[p + axis] + box[p + 3 + axis] - lo) * k) | 0);
        binCount[b]++;
        include(binBox, b * 6, box, p);
      }
      reset(grow, 0);
      for (let b = bins - 1, c = 0; b > 0; b--) {
        include(grow, 0, binBox, b * 6);
        c += binCount[b];
        rightArea[b] = area(grow, 0) * c;
      }
      reset(grow, 0);
      let bestCost = Infinity, bestBin = 1;
      for (let b = 1, c = 0; b < bins; b++) {
        include(grow, 0, binBox, (b - 1) * 6);
        c += binCount[b - 1];
        const cost = area(grow, 0) * c + rightArea[b];
        if (c > 0 && c < count && cost < bestCost) { bestCost = cost; bestBin = b; }
      }
      for (let b = 0; b < bins; b++) include(bounds, b < bestBin ? left : right, binBox, b * 6);
      let j = end - 1;
      while (split <= j) {
        const p = split * 6;
        if (Math.min(bins - 1, ((box[p + axis] + box[p + 3 + axis] - lo) * k) | 0) < bestBin) {
          includeMid(mids, left, box, p);
          split++;
        } else {
          includeMid(mids, right, box, p);
          const q = j * 6, id = order[split];
          for (let c = 0; c < 6; c++) { const v = box[p + c]; box[p + c] = box[q + c]; box[q + c] = v; }
          order[split] = order[j]; order[j--] = id;
        }
      }
    }
    if (split === start || split === end) {
      split = (start + end) >> 1;
      reset(bounds, left); reset(bounds, right); reset(mids, left); reset(mids, right);
      for (let i = start; i < end; i++) {
        include(bounds, i < split ? left : right, box, i * 6);
        includeMid(mids, i < split ? left : right, box, i * 6);
      }
    }
    todo.push(used, start, split, depth + 1, used + 1, split, end, depth + 1);
    used += 2;
  }
  return {
    bounds: bounds.slice(0, used * 6), data: data.slice(0, used * 2), order, count: n,
    stack: new Int32Array(STACK), near: new Float64Array(STACK),
  };
}

/** BVH của một geometry, kèm đỉnh tam giác đã xếp lại theo thứ tự lá (9 số mỗi tam giác). */
function buildTriangles(g) {
  const p = g.positions, idx = g.indices;
  const total = Math.floor((idx ? idx.length : p.length / 3) / 3);
  const raw = new Float32Array(total * 9), box = new Float32Array(total * 6);
  let n = 0;
  for (let t = 0; t < total; t++) {
    const a = (idx ? idx[t * 3] : t * 3) * 3, b = (idx ? idx[t * 3 + 1] : t * 3 + 1) * 3;
    const c = (idx ? idx[t * 3 + 2] : t * 3 + 2) * 3;
    const ax = p[a], ay = p[a + 1], az = p[a + 2], bx = p[b], by = p[b + 1], bz = p[b + 2];
    const cx = p[c], cy = p[c + 1], cz = p[c + 2];
    const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    if (!(nx * nx + ny * ny + nz * nz > 0)) continue; // tam giác dẹt thành đường, bỏ
    const r = n * 9, o = n * 6;
    raw[r] = ax; raw[r + 1] = ay; raw[r + 2] = az; raw[r + 3] = bx; raw[r + 4] = by; raw[r + 5] = bz;
    raw[r + 6] = cx; raw[r + 7] = cy; raw[r + 8] = cz;
    box[o] = Math.min(ax, bx, cx); box[o + 1] = Math.min(ay, by, cy); box[o + 2] = Math.min(az, bz, cz);
    box[o + 3] = Math.max(ax, bx, cx); box[o + 4] = Math.max(ay, by, cy); box[o + 5] = Math.max(az, bz, cz);
    n++;
  }
  const bvh = buildBVH(box, n);
  const tris = new Float32Array(n * 9);
  for (let i = 0; i < n; i++) {
    const s = bvh.order[i] * 9;
    for (let k = 0; k < 9; k++) tris[i * 9 + k] = raw[s + k];
  }
  bvh.order = null;
  bvh.tris = tris;
  return bvh;
}

const cache = new WeakMap(); // geometry -> { version, bvh }
function bvhOf(geometry) {
  let e = cache.get(geometry);
  if (!e || e.version !== geometry.version) {
    e = { version: geometry.version, bvh: buildTriangles(geometry) };
    cache.set(geometry, e);
  }
  return e.bvh;
}

// ---- Biến tạm dùng chung cho một truy vấn ----
const makeRay = () => ({ ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0, ix: 0, iy: 0, iz: 0, hx: 0, hy: 0, hz: 0 });
const WR = makeRay(), LR = makeRay(); // tia trong world và trong không gian của bản đang xét; h = nới hộp
const WB = new Float64Array(6), LB = new Float64Array(6); // hộp tìm
let placed = null, inst = null; // các bản theo thứ tự lá, và bản đang xét
let best = 0, bestInst = null, bestTri = -1; // raycast/sphereCast: khoảng cách; resolve: độ lún
let nX = 0, nY = 0, nZ = 0, pX = 0, pY = 0, pZ = 0; // pháp tuyến và điểm chạm tốt nhất
let radius = 0, aX = 0, aY = 0, aZ = 0, bX = 0, bY = 0, bZ = 0; // cầu (a) hoặc nang (a, b)
const T = new Float64Array(9); // tam giác đang xét, trong world
let qX = 0, qY = 0, qZ = 0; // điểm gần nhất trên tam giác
let sX = 0, sY = 0, sZ = 0; // điểm gần nhất trên đoạn thẳng

const inverse = (d) => 1 / (Math.abs(d) < 1e-30 ? 1e-30 : d);

/** Quãng đường tới hộp đã nới, hoặc Infinity nếu trượt hay xa hơn kết quả đang có. */
function enterBox(b, o, r) {
  let a = (b[o] - r.hx - r.ox) * r.ix, c = (b[o + 3] + r.hx - r.ox) * r.ix;
  let lo = a < c ? a : c, hi = a < c ? c : a;
  a = (b[o + 1] - r.hy - r.oy) * r.iy; c = (b[o + 4] + r.hy - r.oy) * r.iy;
  if (a > c) { const s = a; a = c; c = s; }
  if (a > lo) lo = a; if (c < hi) hi = c;
  a = (b[o + 2] - r.hz - r.oz) * r.iz; c = (b[o + 5] + r.hz - r.oz) * r.iz;
  if (a > c) { const s = a; a = c; c = s; }
  if (a > lo) lo = a; if (c < hi) hi = c;
  if (lo < 0) lo = 0;
  return lo <= hi && lo <= best ? lo : Infinity;
}

function walkRay(bvh, r, leaf) {
  if (!bvh.count) return;
  const { bounds, data, stack, near } = bvh;
  let t = enterBox(bounds, 0, r), node = 0, top = 0;
  if (t === Infinity) return;
  for (;;) {
    if (t <= best) {
      const first = data[node * 2], count = data[node * 2 + 1];
      if (count) {
        for (let i = first; i < first + count; i++) leaf(i);
      } else {
        const t0 = enterBox(bounds, first * 6, r), t1 = enterBox(bounds, first * 6 + 6, r);
        const swap = t1 < t0, nearT = swap ? t1 : t0, farT = swap ? t0 : t1;
        if (farT !== Infinity) { stack[top] = swap ? first : first + 1; near[top++] = farT; }
        if (nearT !== Infinity) { node = swap ? first + 1 : first; t = nearT; continue; }
      }
    }
    if (!top) return;
    node = stack[--top]; t = near[top];
  }
}

function walkBox(bvh, q, leaf) {
  if (!bvh.count) return;
  const { bounds: b, data, stack } = bvh;
  let top = 1;
  stack[0] = 0;
  while (top) {
    const node = stack[--top], o = node * 6;
    if (b[o] > q[3] || b[o + 3] < q[0] || b[o + 1] > q[4] || b[o + 4] < q[1] || b[o + 2] > q[5] || b[o + 5] < q[2]) continue;
    const first = data[node * 2], count = data[node * 2 + 1];
    if (count) for (let i = first; i < first + count; i++) leaf(i);
    else { stack[top++] = first; stack[top++] = first + 1; }
  }
}

/** Đưa tam giác thứ i của bản đang xét sang world, ghi vào T. */
function loadTriangle(i) {
  const t = inst.bvh.tris, m = inst.matrix;
  for (let k = 0, o = i * 9; k < 9; k += 3, o += 3) {
    const x = t[o], y = t[o + 1], z = t[o + 2];
    T[k] = m[0] * x + m[4] * y + m[8] * z + m[12];
    T[k + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    T[k + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  }
}

/** Pháp tuyến đơn vị của T, ghi vào n. */
function faceNormal() {
  const ux = T[3] - T[0], uy = T[4] - T[1], uz = T[5] - T[2], vx = T[6] - T[0], vy = T[7] - T[1], vz = T[8] - T[2];
  nX = uy * vz - uz * vy; nY = uz * vx - ux * vz; nZ = ux * vy - uy * vx;
  const l = Math.sqrt(nX * nX + nY * nY + nZ * nZ) || 1;
  nX /= l; nY /= l; nZ /= l;
}

/** Điểm của T gần p nhất, ghi vào q. Trả bình phương khoảng cách. (Ericson, Real-Time Collision Detection 5.1.5) */
function closestOnTriangle(px, py, pz) {
  const ax = T[0], ay = T[1], az = T[2];
  const ux = T[3] - ax, uy = T[4] - ay, uz = T[5] - az, vx = T[6] - ax, vy = T[7] - ay, vz = T[8] - az;
  let x = px - ax, y = py - ay, z = pz - az;
  const d1 = ux * x + uy * y + uz * z, d2 = vx * x + vy * y + vz * z;
  let v = 0, w = 0;
  if (d1 > 0 || d2 > 0) {
    x = px - T[3]; y = py - T[4]; z = pz - T[5];
    const d3 = ux * x + uy * y + uz * z, d4 = vx * x + vy * y + vz * z;
    x = px - T[6]; y = py - T[7]; z = pz - T[8];
    const d5 = ux * x + uy * y + uz * z, d6 = vx * x + vy * y + vz * z;
    const vc = d1 * d4 - d3 * d2, vb = d5 * d2 - d1 * d6, va = d3 * d6 - d5 * d4;
    if (d3 >= 0 && d4 <= d3) v = 1;
    else if (d6 >= 0 && d5 <= d6) w = 1;
    else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3);
    else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6);
    else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { w = (d4 - d3) / (d4 - d3 + (d5 - d6)); v = 1 - w; }
    else { const s = 1 / (va + vb + vc); v = vb * s; w = vc * s; }
  }
  qX = ax + ux * v + vx * w; qY = ay + uy * v + vy * w; qZ = az + uz * v + vz * w;
  x = px - qX; y = py - qY; z = pz - qZ;
  return x * x + y * y + z * z;
}

// ---- Raycast ----
function enterInstanceRay(i) {
  inst = placed[i];
  const m = inst.inverse, r = LR, w = WR;
  r.ox = m[0] * w.ox + m[4] * w.oy + m[8] * w.oz + m[12];
  r.oy = m[1] * w.ox + m[5] * w.oy + m[9] * w.oz + m[13];
  r.oz = m[2] * w.ox + m[6] * w.oy + m[10] * w.oz + m[14];
  // Không chuẩn hóa hướng: nhờ vậy t ở đây vẫn là mét trong world.
  r.dx = m[0] * w.dx + m[4] * w.dy + m[8] * w.dz;
  r.dy = m[1] * w.dx + m[5] * w.dy + m[9] * w.dz;
  r.dz = m[2] * w.dx + m[6] * w.dy + m[10] * w.dz;
  r.ix = inverse(r.dx); r.iy = inverse(r.dy); r.iz = inverse(r.dz);
  r.hx = radius * inst.rowX; r.hy = radius * inst.rowY; r.hz = radius * inst.rowZ;
  walkRay(inst.bvh, r, radius > 0 ? castTriangle : rayTriangle);
}

/** Möller-Trumbore, nhận cả hai mặt. */
function rayTriangle(i) {
  const t = inst.bvh.tris, o = i * 9, r = LR;
  const ax = t[o], ay = t[o + 1], az = t[o + 2];
  const ux = t[o + 3] - ax, uy = t[o + 4] - ay, uz = t[o + 5] - az;
  const vx = t[o + 6] - ax, vy = t[o + 7] - ay, vz = t[o + 8] - az;
  const hx = r.dy * vz - r.dz * vy, hy = r.dz * vx - r.dx * vz, hz = r.dx * vy - r.dy * vx;
  const det = ux * hx + uy * hy + uz * hz;
  if (det === 0) return;
  const f = 1 / det, x = r.ox - ax, y = r.oy - ay, z = r.oz - az;
  const u = f * (x * hx + y * hy + z * hz);
  if (!(u >= -1e-9 && u <= 1 + 1e-9)) return;
  const gx = y * uz - z * uy, gy = z * ux - x * uz, gz = x * uy - y * ux;
  const v = f * (r.dx * gx + r.dy * gy + r.dz * gz);
  if (!(v >= -1e-9 && u + v <= 1 + 1e-9)) return;
  const d = f * (vx * gx + vy * gy + vz * gz);
  if (d >= 0 && d <= best) { best = d; bestInst = inst; bestTri = i; }
}

// ---- Quét cầu ----
function touch(t, x, y, z) {
  best = t; bestInst = inst; pX = x; pY = y; pZ = z;
}

function castTriangle(i) {
  loadTriangle(i);
  const r = WR, R2 = radius * radius;
  if (closestOnTriangle(r.ox, r.oy, r.oz) <= R2) { touch(0, qX, qY, qZ); return; }
  // Mặt phẳng
  faceNormal();
  let s = (r.ox - T[0]) * nX + (r.oy - T[1]) * nY + (r.oz - T[2]) * nZ;
  if (s < 0) { s = -s; nX = -nX; nY = -nY; nZ = -nZ; }
  const toward = r.dx * nX + r.dy * nY + r.dz * nZ;
  if (s > radius) {
    if (toward >= 0) return;
    const t = (radius - s) / toward;
    if (t > best) return;
    const x = r.ox + r.dx * t - nX * radius, y = r.oy + r.dy * t - nY * radius, z = r.oz + r.dz * t - nZ * radius;
    if (closestOnTriangle(x, y, z) < 1e-12) { touch(t, x, y, z); return; }
  }
  // Ba cạnh (hình trụ) và ba đỉnh (hình cầu)
  for (let k = 0; k < 9; k += 3) {
    const ax = T[k], ay = T[k + 1], az = T[k + 2], j = (k + 3) % 9;
    const ex = T[j] - ax, ey = T[j + 1] - ay, ez = T[j + 2] - az;
    const mx = r.ox - ax, my = r.oy - ay, mz = r.oz - az;
    const ee = ex * ex + ey * ey + ez * ez, md = mx * r.dx + my * r.dy + mz * r.dz, mm = mx * mx + my * my + mz * mz;
    const ed = ex * r.dx + ey * r.dy + ez * r.dz, em = ex * mx + ey * my + ez * mz;
    const a = ee - ed * ed, b = ee * md - ed * em, c = ee * (mm - R2) - em * em;
    let disc = b * b - a * c;
    if (a > 1e-12 * ee && disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a, u = (em + t * ed) / ee;
      if (t >= 0 && t <= best && u >= 0 && u <= 1) touch(t, ax + ex * u, ay + ey * u, az + ez * u);
    }
    disc = md * md - (mm - R2);
    if (disc >= 0) {
      const t = -md - Math.sqrt(disc);
      if (t >= 0 && t <= best) touch(t, ax, ay, az);
    }
  }
}

// ---- Đẩy ra ----
function enterInstanceBox(i) {
  inst = placed[i];
  const m = inst.inverse;
  for (let k = 0; k < 3; k++) {
    const a = m[k] * aX + m[4 + k] * aY + m[8 + k] * aZ + m[12 + k];
    const b = m[k] * bX + m[4 + k] * bY + m[8 + k] * bZ + m[12 + k];
    const h = radius * (k === 0 ? inst.rowX : k === 1 ? inst.rowY : inst.rowZ);
    LB[k] = (a < b ? a : b) - h;
    LB[3 + k] = (a > b ? a : b) + h;
  }
  walkBox(inst.bvh, LB, aX === bX && aY === bY && aZ === bZ ? pushSphere : pushCapsule);
}

/** Ghi nhận cú đẩy sâu nhất: từ điểm q trên đá tới điểm (x, y, z) của người. */
function consider(x, y, z, d2) {
  if (d2 >= radius * radius) return;
  const d = Math.sqrt(d2), push = radius - d;
  if (push <= best) return;
  best = push;
  if (d > 1e-9) { nX = (x - qX) / d; nY = (y - qY) / d; nZ = (z - qZ) / d; } else faceNormal();
}

function pushSphere(i) {
  loadTriangle(i);
  consider(aX, aY, aZ, closestOnTriangle(aX, aY, aZ));
}

function pushCapsule(i) {
  loadTriangle(i);
  const ox = nX, oy = nY, oz = nZ;
  faceNormal();
  const fx = nX, fy = nY, fz = nZ;
  nX = ox; nY = oy; nZ = oz;
  const da = (aX - T[0]) * fx + (aY - T[1]) * fy + (aZ - T[2]) * fz;
  const db = (bX - T[0]) * fx + (bY - T[1]) * fy + (bZ - T[2]) * fz;
  if (da * db < 0) { // trục nang cắt mặt phẳng: nếu cắt đúng tam giác thì đẩy theo pháp tuyến, phía nào gần hơn
    const s = da / (da - db);
    if (closestOnTriangle(aX + (bX - aX) * s, aY + (bY - aY) * s, aZ + (bZ - aZ) * s) < 1e-12) {
      const up = radius - Math.min(da, db), down = radius + Math.max(da, db), sign = up <= down ? 1 : -1;
      const push = Math.min(up, down);
      if (push > best) { best = push; nX = fx * sign; nY = fy * sign; nZ = fz * sign; }
      return;
    }
  }
  consider(aX, aY, aZ, closestOnTriangle(aX, aY, aZ));
  consider(bX, bY, bZ, closestOnTriangle(bX, bY, bZ));
  for (let k = 0; k < 9; k += 3) {
    const d2 = segmentToEdge(k, (k + 3) % 9);
    consider(sX, sY, sZ, d2);
  }
}

/** Hai điểm gần nhau nhất giữa đoạn a-b (ghi vào s) và cạnh i-j của T (ghi vào q). Trả bình phương khoảng cách. */
function segmentToEdge(i, j) {
  const ux = bX - aX, uy = bY - aY, uz = bZ - aZ;
  const vx = T[j] - T[i], vy = T[j + 1] - T[i + 1], vz = T[j + 2] - T[i + 2];
  const rx = aX - T[i], ry = aY - T[i + 1], rz = aZ - T[i + 2];
  const a = ux * ux + uy * uy + uz * uz, e = vx * vx + vy * vy + vz * vz, b = ux * vx + uy * vy + uz * vz;
  const c = ux * rx + uy * ry + uz * rz, f = vx * rx + vy * ry + vz * rz, det = a * e - b * b;
  let s = det > 1e-12 * a * e ? Math.min(1, Math.max(0, (b * f - c * e) / det)) : 0;
  let t = (b * s + f) / e;
  if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -c / a)); }
  else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - c) / a)); }
  sX = aX + ux * s; sY = aY + uy * s; sZ = aZ + uz * s;
  qX = T[i] + vx * t; qY = T[i + 1] + vy * t; qZ = T[i + 2] + vz * t;
  return (sX - qX) ** 2 + (sY - qY) ** 2 + (sZ - qZ) ** 2;
}

export class CollisionWorld {
  constructor() {
    this._instances = [];
    this._placed = [];
    this._top = null;
  }

  get triangleCount() { return this._instances.reduce((n, i) => n + i.bvh.count, 0); }

  /** Thêm lưới tĩnh. Mesh phải đã updateWorld(). Gọi lại với cùng mesh để cập nhật sau khi dời chỗ. */
  addMesh(mesh) {
    this.removeMesh(mesh);
    const bvh = bvhOf(mesh.geometry), list = mesh.instances;
    for (let i = 0, n = list ? list.count : 1; i < n; i++) {
      const matrix = new Float64Array(16), inv = new Float64Array(16);
      if (list) mat4.multiply(matrix, mesh.world, list.matrices.subarray(i * 16, i * 16 + 16));
      else mat4.copy(matrix, mesh.world);
      if (!bvh.count || !mat4.invert(inv, matrix)) continue; // rỗng, hoặc scale bằng 0
      this._instances.push({
        mesh, index: list ? i : -1, bvh, matrix, inverse: inv,
        // cầu bán kính r trong world nằm gọn trong hộp nửa cạnh r * row ở không gian riêng
        rowX: Math.hypot(inv[0], inv[4], inv[8]), rowY: Math.hypot(inv[1], inv[5], inv[9]),
        rowZ: Math.hypot(inv[2], inv[6], inv[10]),
      });
    }
    this._top = null;
    return this;
  }

  removeMesh(mesh) {
    const n = this._instances.length;
    this._instances = this._instances.filter((i) => i.mesh !== mesh);
    if (this._instances.length !== n) this._top = null;
    return this;
  }

  /** Dựng lại cây các bản. Tự chạy ở truy vấn đầu sau khi thêm bớt; gọi trước nếu muốn tránh khựng. */
  build() {
    const list = this._instances, box = new Float32Array(list.length * 6);
    list.forEach(({ bvh, matrix: m }, i) => {
      for (let k = 0; k < 3; k++) {
        let lo = m[12 + k], hi = lo;
        for (let c = 0; c < 3; c++) {
          const a = m[c * 4 + k] * bvh.bounds[c], b = m[c * 4 + k] * bvh.bounds[3 + c];
          lo += Math.min(a, b); hi += Math.max(a, b);
        }
        const pad = 1e-5 + 1e-6 * Math.max(Math.abs(lo), Math.abs(hi)); // bù sai số khi làm tròn float32
        box[i * 6 + k] = lo - pad; box[i * 6 + 3 + k] = hi + pad;
      }
    });
    this._top = buildBVH(box, list.length);
    this._placed = Array.from(this._top.order, (i) => list[i]);
    return this;
  }

  _cast(origin, dir, r, maxDist, out) {
    if (!this._top) this.build();
    const l = Math.sqrt(dir[0] * dir[0] + dir[1] * dir[1] + dir[2] * dir[2]);
    if (!(l > 0)) return null;
    const w = WR;
    w.ox = origin[0]; w.oy = origin[1]; w.oz = origin[2];
    w.dx = dir[0] / l; w.dy = dir[1] / l; w.dz = dir[2] / l;
    w.ix = inverse(w.dx); w.iy = inverse(w.dy); w.iz = inverse(w.dz);
    w.hx = w.hy = w.hz = radius = r;
    best = maxDist; bestInst = null; placed = this._placed;
    walkRay(this._top, w, enterInstanceRay);
    if (!bestInst) return null;
    const hit = out ?? { distance: 0, point: new Float32Array(3), normal: new Float32Array(3), mesh: null, instance: -1 };
    const x = w.ox + w.dx * best, y = w.oy + w.dy * best, z = w.oz + w.dz * best;
    if (r > 0) { // pháp tuyến từ điểm chạm về tâm cầu
      nX = x - pX; nY = y - pY; nZ = z - pZ;
      const d = Math.sqrt(nX * nX + nY * nY + nZ * nZ);
      if (d > 1e-9) { nX /= d; nY /= d; nZ /= d; } else { nX = -w.dx; nY = -w.dy; nZ = -w.dz; }
    } else {
      pX = x; pY = y; pZ = z;
      inst = bestInst;
      loadTriangle(bestTri);
      faceNormal();
      if (nX * w.dx + nY * w.dy + nZ * w.dz > 0) { nX = -nX; nY = -nY; nZ = -nZ; }
    }
    hit.distance = best;
    hit.point[0] = pX; hit.point[1] = pY; hit.point[2] = pZ;
    hit.normal[0] = nX; hit.normal[1] = nY; hit.normal[2] = nZ;
    hit.mesh = bestInst.mesh;
    hit.instance = bestInst.index;
    return hit;
  }

  /**
   * Bắn tia. Trả null hoặc { distance, point, normal, mesh, instance }; normal luôn quay về phía tia tới.
   * Gọi mỗi khung hình thì đưa lại kết quả cũ vào `out` để không cấp phát.
   */
  raycast(origin, dir, maxDist = Infinity, out = null) { return this._cast(origin, dir, 0, maxDist, out); }

  /** Quét quả cầu theo hướng dir. distance là quãng tâm cầu đi được; 0 nếu đã chạm sẵn. */
  sphereCast(origin, dir, r, maxDist = Infinity, out = null) { return this._cast(origin, dir, r, maxDist, out); }

  /** Đẩy tâm cầu ra khỏi lưới, sửa center tại chỗ. Trả true nếu có chạm. */
  resolveSphere(center, r) { return this._resolve(center, center, r); }

  /** Đẩy nang có trục a-b ra khỏi lưới, dời cả hai đầu như nhau. Trả true nếu có chạm. */
  resolveCapsule(a, b, r) { return this._resolve(a, b, r); }

  _resolve(a, b, r) {
    if (!this._top) this.build();
    placed = this._placed; radius = r;
    let hit = false;
    for (let n = 0; n < MAX_ITERATIONS; n++) {
      aX = a[0]; aY = a[1]; aZ = a[2]; bX = b[0]; bY = b[1]; bZ = b[2];
      WB[0] = Math.min(aX, bX) - r; WB[1] = Math.min(aY, bY) - r; WB[2] = Math.min(aZ, bZ) - r;
      WB[3] = Math.max(aX, bX) + r; WB[4] = Math.max(aY, bY) + r; WB[5] = Math.max(aZ, bZ) + r;
      best = SLOP;
      walkBox(this._top, WB, enterInstanceBox);
      if (best <= SLOP) break;
      hit = true;
      a[0] += nX * best; a[1] += nY * best; a[2] += nZ * best;
      if (b !== a) { b[0] += nX * best; b[1] += nY * best; b[2] += nZ * best; }
    }
    return hit;
  }
}
