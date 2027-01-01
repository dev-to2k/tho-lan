// Toán kiểu three.js: cùng tên, cùng phương thức, cùng kết quả. Đủ mọi hàm công khai; hàm nào bỏ thì ghi ở test/compat-math.test.js.
// Ma trận giữ số double (mảng thường) như three để hai bản ra cùng con số.
import { mat4, lerp, makeRandom } from '../src/math.js';

const clamp = (x, min, max) => Math.max(min, Math.min(max, x)); // min lớn hơn max thì min thắng, như three
const DEG2RAD = Math.PI / 180, RAD2DEG = 180 / Math.PI;

export const MathUtils = {
  DEG2RAD, RAD2DEG, lerp,
  clamp,
  degToRad: (deg) => deg * DEG2RAD,
  radToDeg: (rad) => rad * RAD2DEG,
  smoothstep(x, min, max) {
    if (x <= min) return 0;
    if (x >= max) return 1;
    x = (x - min) / (max - min);
    return x * x * (3 - 2 * x);
  },
  /** Tiến dần về đích, tốc độ không phụ thuộc số khung hình mỗi giây. */
  damp: (from, to, rate, dt) => lerp(from, to, 1 - Math.exp(-rate * dt)),
  euclideanModulo: (n, m) => ((n % m) + m) % m,
  inverseLerp: (a, b, value) => (a === b ? 0 : (value - a) / (b - a)),
  mapLinear: (x, a1, a2, b1, b2) => b1 + ((x - a1) * (b2 - b1)) / (a2 - a1),
  /** Chạy từ 0 lên length rồi dội về 0, lặp mãi. */
  pingpong: (x, length = 1) => length - Math.abs(MathUtils.euclideanModulo(x, length * 2) - length),
  smootherstep(x, min, max) {
    const t = clamp((x - min) / (max - min), 0, 1);
    return x <= min ? 0 : x >= max ? 1 : t * t * t * (t * (t * 6 - 15) + 10);
  },
  generateUUID: () => crypto.randomUUID(),
  randInt: (low, high) => low + Math.floor(Math.random() * (high - low + 1)),
  randFloat: (low, high) => low + Math.random() * (high - low),
  randFloatSpread: (range) => range * (0.5 - Math.random()),
  /** Dãy số ngẫu nhiên lặp lại được; có seed thì bắt đầu dãy mới. */
  seededRandom(seed) {
    if (seed !== undefined || !seeded) seeded = makeRandom(seed ?? 1234567);
    return seeded();
  },
  isPowerOfTwo: (x) => x > 0 && Number.isInteger(Math.log2(x)) && Number.isInteger(x),
  ceilPowerOfTwo: (x) => 2 ** Math.ceil(Math.log2(x)),
  floorPowerOfTwo: (x) => 2 ** Math.floor(Math.log2(x)),
  /** Góc Euler kiểu lặp trục: 'XYX', 'ZXZ'... */
  setQuaternionFromProperEuler(q, a, b, c, order) {
    const first = 'XYZ'.indexOf(order[0]), second = 'XYZ'.indexOf(order[1]);
    if (first < 0 || second < 0 || first === second || order[2] !== order[0]) throw new Error(`three-compat: thứ tự góc "${order}" không có`);
    const sin = Math.sin(b / 2), part = [0, 0, 0], third = 3 - first - second;
    part[first] = Math.cos(b / 2) * Math.sin((a + c) / 2);
    part[second] = sin * Math.cos((a - c) / 2);
    part[third] = sin * Math.sin((a - c) / 2) * ((second - first + 3) % 3 === 1 ? 1 : -1);
    q.set(...part, Math.cos(b / 2) * Math.cos((a + c) / 2));
  },
  /** Số nguyên trong bộ đệm đỉnh ra -1..1 và ngược lại; mảng số thực giữ nguyên. */
  denormalize: (value, array) => { const most = maxInt(array); return most ? Math.max(value / most, -1) : value; },
  normalize: (value, array) => { const most = maxInt(array); return most ? Math.round(value * most) : value; },
};
let seeded;
const maxInt = ({ constructor: { name }, BYTES_PER_ELEMENT: bytes }) => (name.startsWith('Float') ? 0 : 2 ** (bytes * 8 - (name.startsWith('U') ? 0 : 1)) - 1);

// ---------- Vector ----------

const axisName = (i, size) => {
  if (!(i >= 0 && i < size)) throw new Error(`three-compat: thành phần thứ ${i} không có`);
  return 'xyzw'[i];
};
const angleBetween = (a, b) => {
  const d = Math.sqrt(a.lengthSq() * b.lengthSq());
  return d === 0 ? Math.PI / 2 : Math.acos(clamp(a.dot(b) / d, -1, 1));
};

export class Vector2 {
  constructor(x = 0, y = 0) { this.isVector2 = true; this.x = x; this.y = y; }
  get width() { return this.x; }
  set width(v) { this.x = v; }
  get height() { return this.y; }
  set height(v) { this.y = v; }
  set(x, y) { this.x = x; this.y = y; return this; }
  setScalar(s) { return this.set(s, s); }
  setX(x) { this.x = x; return this; }
  setY(y) { this.y = y; return this; }
  setComponent(i, value) { this[axisName(i, 2)] = value; return this; }
  getComponent(i) { return this[axisName(i, 2)]; }
  copy(v) { return this.set(v.x, v.y); }
  clone() { return new this.constructor(this.x, this.y); }
  add(v) { return this.set(this.x + v.x, this.y + v.y); }
  addScalar(s) { return this.set(this.x + s, this.y + s); }
  addVectors(a, b) { return this.set(a.x + b.x, a.y + b.y); }
  addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s); }
  sub(v) { return this.set(this.x - v.x, this.y - v.y); }
  subScalar(s) { return this.set(this.x - s, this.y - s); }
  subVectors(a, b) { return this.set(a.x - b.x, a.y - b.y); }
  multiply(v) { return this.set(this.x * v.x, this.y * v.y); }
  multiplyScalar(s) { return this.set(this.x * s, this.y * s); }
  divide(v) { return this.set(this.x / v.x, this.y / v.y); }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  applyMatrix3({ elements: e }) { const { x, y } = this; return this.set(e[0] * x + e[3] * y + e[6], e[1] * x + e[4] * y + e[7]); }
  min(v) { return this.set(Math.min(this.x, v.x), Math.min(this.y, v.y)); }
  max(v) { return this.set(Math.max(this.x, v.x), Math.max(this.y, v.y)); }
  clamp(min, max) { return this.set(clamp(this.x, min.x, max.x), clamp(this.y, min.y, max.y)); }
  clampScalar(min, max) { return this.set(clamp(this.x, min, max), clamp(this.y, min, max)); }
  clampLength(min, max) { return this.setLength(clamp(this.length(), min, max)); }
  floor() { return this.set(Math.floor(this.x), Math.floor(this.y)); }
  ceil() { return this.set(Math.ceil(this.x), Math.ceil(this.y)); }
  round() { return this.set(Math.round(this.x), Math.round(this.y)); }
  roundToZero() { return this.set(Math.trunc(this.x), Math.trunc(this.y)); }
  negate() { return this.set(-this.x, -this.y); }
  dot(v) { return this.x * v.x + this.y * v.y; }
  cross(v) { return this.x * v.y - this.y * v.x; }
  /** Góc so với trục X, 0 tới 2 pi. */
  angle() { return Math.atan2(-this.y, -this.x) + Math.PI; }
  angleTo(v) { return angleBetween(this, v); }
  rotateAround(center, angle) {
    const c = Math.cos(angle), s = Math.sin(angle), x = this.x - center.x, y = this.y - center.y;
    return this.set(x * c - y * s + center.x, x * s + y * c + center.y);
  }
  distanceToSquared(v) { const x = this.x - v.x, y = this.y - v.y; return x * x + y * y; }
  distanceTo(v) { return Math.sqrt(this.distanceToSquared(v)); }
  manhattanDistanceTo(v) { return Math.abs(this.x - v.x) + Math.abs(this.y - v.y); }
  manhattanLength() { return Math.abs(this.x) + Math.abs(this.y); }
  setLength(l) { return this.normalize().multiplyScalar(l); }
  lerp(v, t) { return this.lerpVectors(this, v, t); }
  lerpVectors(a, b, t) { return this.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t); }
  fromBufferAttribute(a, i) { return this.set(a.getX(i), a.getY(i)); }
  random() { return this.set(Math.random(), Math.random()); }
  [Symbol.iterator]() { return this.toArray().values(); }
  lengthSq() { return this.dot(this); }
  length() { return Math.sqrt(this.lengthSq()); }
  normalize() { return this.divideScalar(this.length() || 1); }
  equals(v) { return v.x === this.x && v.y === this.y; }
  fromArray(a, o = 0) { return this.set(a[o], a[o + 1]); }
  toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; return a; }
}

export class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.isVector3 = true; this.x = x; this.y = y; this.z = z; }
  set(x, y, z) { this.x = x; this.y = y; this.z = z ?? this.z; return this; }
  setScalar(s) { return this.set(s, s, s); }
  setX(x) { this.x = x; return this; }
  setY(y) { this.y = y; return this; }
  setZ(z) { this.z = z; return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
  clone() { return new this.constructor(this.x, this.y, this.z); }
  add(v) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); }
  addScalar(s) { return this.set(this.x + s, this.y + s, this.z + s); }
  addVectors(a, b) { return this.set(a.x + b.x, a.y + b.y, a.z + b.z); }
  addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s); }
  sub(v) { return this.set(this.x - v.x, this.y - v.y, this.z - v.z); }
  subVectors(a, b) { return this.set(a.x - b.x, a.y - b.y, a.z - b.z); }
  multiply(v) { return this.set(this.x * v.x, this.y * v.y, this.z * v.z); }
  multiplyScalar(s) { return this.set(this.x * s, this.y * s, this.z * s); }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  negate() { return this.set(-this.x, -this.y, -this.z); }
  min(v) { return this.set(Math.min(this.x, v.x), Math.min(this.y, v.y), Math.min(this.z, v.z)); }
  max(v) { return this.set(Math.max(this.x, v.x), Math.max(this.y, v.y), Math.max(this.z, v.z)); }
  floor() { return this.set(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z)); }
  ceil() { return this.set(Math.ceil(this.x), Math.ceil(this.y), Math.ceil(this.z)); }
  round() { return this.set(Math.round(this.x), Math.round(this.y), Math.round(this.z)); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  cross(v) { return this.crossVectors(this, v); }
  crossVectors(a, b) {
    return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  }
  lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
  length() { return Math.sqrt(this.lengthSq()); }
  setLength(l) { return this.normalize().multiplyScalar(l); }
  normalize() { return this.divideScalar(this.length() || 1); }
  lerp(v, t) { return this.lerpVectors(this, v, t); }
  lerpVectors(a, b, t) {
    return this.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t);
  }
  distanceToSquared(v) {
    const x = this.x - v.x, y = this.y - v.y, z = this.z - v.z;
    return x * x + y * y + z * z;
  }
  distanceTo(v) { return Math.sqrt(this.distanceToSquared(v)); }
  angleTo(v) { return angleBetween(this, v); }
  setComponent(i, value) { this[axisName(i, 3)] = value; return this; }
  getComponent(i) { return this[axisName(i, 3)]; }
  subScalar(s) { return this.set(this.x - s, this.y - s, this.z - s); }
  multiplyVectors(a, b) { return this.set(a.x * b.x, a.y * b.y, a.z * b.z); }
  divide(v) { return this.set(this.x / v.x, this.y / v.y, this.z / v.z); }
  clamp(min, max) { return this.set(clamp(this.x, min.x, max.x), clamp(this.y, min.y, max.y), clamp(this.z, min.z, max.z)); }
  clampScalar(min, max) { return this.set(clamp(this.x, min, max), clamp(this.y, min, max), clamp(this.z, min, max)); }
  clampLength(min, max) { return this.setLength(clamp(this.length(), min, max)); }
  roundToZero() { return this.set(Math.trunc(this.x), Math.trunc(this.y), Math.trunc(this.z)); }
  manhattanLength() { return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z); }
  manhattanDistanceTo(v) { return Math.abs(this.x - v.x) + Math.abs(this.y - v.y) + Math.abs(this.z - v.z); }
  projectOnVector(v) { const d = v.lengthSq(), part = d && this.dot(v) / d; return this.copy(v).multiplyScalar(part); }
  /** Bỏ phần dọc theo pháp tuyến, còn lại nằm trên mặt phẳng. */
  projectOnPlane(normal) { return this.sub(_u.copy(this).projectOnVector(normal)); }
  /** Dội qua mặt phẳng có pháp tuyến dài 1. */
  reflect(normal) { return this.addScaledVector(normal, -2 * this.dot(normal)); }
  applyMatrix3({ elements: e }) {
    const { x, y, z } = this;
    return this.set(e[0] * x + e[3] * y + e[6] * z, e[1] * x + e[4] * y + e[7] * z, e[2] * x + e[5] * y + e[8] * z);
  }
  applyNormalMatrix(m) { return this.applyMatrix3(m).normalize(); }
  /** Nhân điểm với ma trận, có chia phối cảnh. */
  applyMatrix4(m) {
    const { x, y, z } = this, e = m.elements;
    const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
    return this.set((e[0] * x + e[4] * y + e[8] * z + e[12]) * w,
      (e[1] * x + e[5] * y + e[9] * z + e[13]) * w, (e[2] * x + e[6] * y + e[10] * z + e[14]) * w);
  }
  /** Xoay hướng theo phần 3x3 của ma trận rồi chuẩn hóa. */
  transformDirection(m) {
    const { x, y, z } = this, e = m.elements;
    return this.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z,
      e[2] * x + e[6] * y + e[10] * z).normalize();
  }
  applyQuaternion(q) {
    const { x, y, z } = this;
    const tx = 2 * (q.y * z - q.z * y), ty = 2 * (q.z * x - q.x * z), tz = 2 * (q.x * y - q.y * x);
    return this.set(x + q.w * tx + q.y * tz - q.z * ty, y + q.w * ty + q.z * tx - q.x * tz,
      z + q.w * tz + q.x * ty - q.y * tx);
  }
  applyAxisAngle(axis, angle) { return this.applyQuaternion(_q.setFromAxisAngle(axis, angle)); }
  /** phi đo từ trục Y xuống, theta quay quanh trục Y tính từ +Z. */
  setFromSphericalCoords(r, phi, theta) {
    const ring = Math.sin(phi) * r;
    return this.set(ring * Math.sin(theta), Math.cos(phi) * r, ring * Math.cos(theta));
  }
  /** Vị trí trên màn hình của máy quay, từ -1 tới 1. */
  project(camera) { return this.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix); }
  /** Ngược với project: từ màn hình ra world. */
  unproject(camera) { return this.applyMatrix4(camera.projectionMatrixInverse).applyMatrix4(camera.matrixWorld); }
  setFromSpherical(s) { return this.setFromSphericalCoords(s.radius, s.phi, s.theta); }
  setFromCylindrical(c) { return this.setFromCylindricalCoords(c.radius, c.theta, c.y); }
  setFromCylindricalCoords(r, theta, y) { return this.set(r * Math.sin(theta), y, r * Math.cos(theta)); }
  setFromMatrix3Column({ elements }, i) { return this.fromArray(elements, i * 3); }
  setFromEuler(e) { return this.set(e.x, e.y, e.z); }
  setFromColor(c) { return this.set(c.r, c.g, c.b); }
  random() { return this.set(Math.random(), Math.random(), Math.random()); }
  /** Hướng ngẫu nhiên dài 1, rải đều trên mặt cầu. */
  randomDirection() {
    const theta = Math.random() * Math.PI * 2, y = Math.random() * 2 - 1, ring = Math.sqrt(1 - y * y);
    return this.set(ring * Math.cos(theta), y, ring * Math.sin(theta));
  }
  [Symbol.iterator]() { return this.toArray().values(); }
  applyEuler(e) { return this.applyQuaternion(_q.setFromEuler(e)); }
  setFromMatrixPosition({ elements: e }) { return this.set(e[12], e[13], e[14]); }
  setFromMatrixColumn({ elements: e }, i) { return this.set(e[i * 4], e[i * 4 + 1], e[i * 4 + 2]); }
  setFromMatrixScale({ elements: e }) {
    return this.set(Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]),
      Math.sqrt(e[4] * e[4] + e[5] * e[5] + e[6] * e[6]), Math.sqrt(e[8] * e[8] + e[9] * e[9] + e[10] * e[10]));
  }
  equals(v) { return v.x === this.x && v.y === this.y && v.z === this.z; }
  fromArray(a, o = 0) { return this.set(a[o], a[o + 1], a[o + 2]); }
  toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; return a; }
  fromBufferAttribute(a, i) { return this.set(a.getX(i), a.getY(i), a.getZ(i)); }
}

export class Vector4 {
  constructor(x = 0, y = 0, z = 0, w = 1) { this.isVector4 = true; this.set(x, y, z, w); }
  set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
  get width() { return this.z; }
  set width(v) { this.z = v; }
  get height() { return this.w; }
  set height(v) { this.w = v; }
  setScalar(s) { return this.set(s, s, s, s); }
  setX(x) { this.x = x; return this; }
  setY(y) { this.y = y; return this; }
  setZ(z) { this.z = z; return this; }
  setW(w) { this.w = w; return this; }
  setComponent(i, value) { this[axisName(i, 4)] = value; return this; }
  getComponent(i) { return this[axisName(i, 4)]; }
  add(v) { return this.addVectors(this, v); }
  addScalar(s) { return this.set(this.x + s, this.y + s, this.z + s, this.w + s); }
  addVectors(a, b) { return this.set(a.x + b.x, a.y + b.y, a.z + b.z, a.w + b.w); }
  addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s, this.w + v.w * s); }
  sub(v) { return this.subVectors(this, v); }
  subScalar(s) { return this.addScalar(-s); }
  subVectors(a, b) { return this.set(a.x - b.x, a.y - b.y, a.z - b.z, a.w - b.w); }
  multiply(v) { return this.set(this.x * v.x, this.y * v.y, this.z * v.z, this.w * v.w); }
  multiplyScalar(s) { return this.set(this.x * s, this.y * s, this.z * s, this.w * s); }
  divide(v) { return this.set(this.x / v.x, this.y / v.y, this.z / v.z, this.w / v.w); }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  applyMatrix4({ elements: e }) {
    const { x, y, z, w } = this, row = (i) => e[i] * x + e[i + 4] * y + e[i + 8] * z + e[i + 12] * w;
    return this.set(row(0), row(1), row(2), row(3));
  }
  /** xyz là trục, w là góc. */
  setAxisAngleFromQuaternion(q) {
    const w = clamp(q.w, -1, 1), s = Math.sqrt(1 - w * w);
    return s < 0.0001 ? this.set(1, 0, 0, 2 * Math.acos(w)) : this.set(q.x / s, q.y / s, q.z / s, 2 * Math.acos(w));
  }
  setAxisAngleFromRotationMatrix({ elements: e }) {
    const x = e[6] - e[9], y = e[8] - e[2], z = e[1] - e[4], trace = e[0] + e[5] + e[10];
    if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) >= 0.01) {
      const s = Math.sqrt(x * x + y * y + z * z);
      return this.set(x / s, y / s, z / s, Math.acos(clamp((trace - 1) / 2, -1, 1)));
    }
    if (Math.abs(trace - 3) < 0.1) return this.set(1, 0, 0, 0);
    // góc 180 độ: trục nằm ở cột có đường chéo lớn nhất của ma trận (R + I) / 2
    const diagonal = [e[0], e[5], e[10]], k = diagonal.indexOf(Math.max(...diagonal));
    const column = [0, 1, 2].map((i) => (e[k * 4 + i] + e[i * 4 + k]) / 4 + (i === k ? 0.5 : 0)), long = Math.sqrt(column[k]);
    return this.set(column[0] / long, column[1] / long, column[2] / long, Math.PI);
  }
  setFromMatrixPosition({ elements }) { return this.fromArray(elements, 12); }
  min(v) { return this.set(Math.min(this.x, v.x), Math.min(this.y, v.y), Math.min(this.z, v.z), Math.min(this.w, v.w)); }
  max(v) { return this.set(Math.max(this.x, v.x), Math.max(this.y, v.y), Math.max(this.z, v.z), Math.max(this.w, v.w)); }
  clamp(a, b) { return this.set(clamp(this.x, a.x, b.x), clamp(this.y, a.y, b.y), clamp(this.z, a.z, b.z), clamp(this.w, a.w, b.w)); }
  clampScalar(a, b) { return this.set(clamp(this.x, a, b), clamp(this.y, a, b), clamp(this.z, a, b), clamp(this.w, a, b)); }
  clampLength(min, max) { return this.setLength(clamp(this.length(), min, max)); }
  floor() { return this.set(Math.floor(this.x), Math.floor(this.y), Math.floor(this.z), Math.floor(this.w)); }
  ceil() { return this.set(Math.ceil(this.x), Math.ceil(this.y), Math.ceil(this.z), Math.ceil(this.w)); }
  round() { return this.set(Math.round(this.x), Math.round(this.y), Math.round(this.z), Math.round(this.w)); }
  roundToZero() { return this.set(Math.trunc(this.x), Math.trunc(this.y), Math.trunc(this.z), Math.trunc(this.w)); }
  negate() { return this.multiplyScalar(-1); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z + this.w * v.w; }
  lengthSq() { return this.dot(this); }
  length() { return Math.sqrt(this.lengthSq()); }
  manhattanLength() { return Math.abs(this.x) + Math.abs(this.y) + Math.abs(this.z) + Math.abs(this.w); }
  normalize() { return this.divideScalar(this.length() || 1); }
  setLength(l) { return this.normalize().multiplyScalar(l); }
  lerp(v, t) { return this.lerpVectors(this, v, t); }
  lerpVectors(a, b, t) { return this.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, a.w + (b.w - a.w) * t); }
  fromBufferAttribute(a, i) { return this.set(a.getX(i), a.getY(i), a.getZ(i), a.getW(i)); }
  random() { return this.set(Math.random(), Math.random(), Math.random(), Math.random()); }
  [Symbol.iterator]() { return this.toArray().values(); }
  copy(v) { return this.set(v.x, v.y, v.z, v.w ?? 1); }
  clone() { return new this.constructor(this.x, this.y, this.z, this.w); }
  equals(v) { return v.x === this.x && v.y === this.y && v.z === this.z && v.w === this.w; }
  fromArray(a, o = 0) { return this.set(a[o], a[o + 1], a[o + 2], a[o + 3]); }
  toArray(a = [], o = 0) { a[o] = this.x; a[o + 1] = this.y; a[o + 2] = this.z; a[o + 3] = this.w; return a; }
}

// ---------- Xoay ----------

export class Quaternion {
  constructor(x = 0, y = 0, z = 0, w = 1) {
    this.isQuaternion = true;
    this._x = x; this._y = y; this._z = z; this._w = w;
  }
  get x() { return this._x; }
  set x(v) { this._x = v; this._onChangeCallback(); }
  get y() { return this._y; }
  set y(v) { this._y = v; this._onChangeCallback(); }
  get z() { return this._z; }
  set z(v) { this._z = v; this._onChangeCallback(); }
  get w() { return this._w; }
  set w(v) { this._w = v; this._onChangeCallback(); }
  _onChange(fn) { this._onChangeCallback = fn; return this; }
  _onChangeCallback() {}

  set(x, y, z, w) {
    this._x = x; this._y = y; this._z = z; this._w = w;
    this._onChangeCallback();
    return this;
  }
  copy(q) { return this.set(q.x, q.y, q.z, q.w); }
  clone() { return new this.constructor(this._x, this._y, this._z, this._w); }
  identity() { return this.set(0, 0, 0, 1); }
  conjugate() { return this.set(-this._x, -this._y, -this._z, this._w); }
  invert() { return this.conjugate(); } // luôn coi là dài 1
  lengthSq() { return this.dot(this); }
  /** Xoay về phía q, mỗi lần nhiều nhất step radian. */
  rotateTowards(q, step) {
    const angle = this.angleTo(q);
    return angle === 0 ? this : this.slerp(q, Math.min(1, step / angle));
  }
  /** Góc xoay ngẫu nhiên, rải đều. */
  random() {
    const a = 2 * Math.PI * Math.random(), b = 2 * Math.PI * Math.random(), part = Math.random();
    const r1 = Math.sqrt(1 - part), r2 = Math.sqrt(part);
    return this.set(r1 * Math.sin(a), r1 * Math.cos(a), r2 * Math.sin(b), r2 * Math.cos(b));
  }
  fromBufferAttribute(a, i) { return this.set(a.getX(i), a.getY(i), a.getZ(i), a.getW(i)); }
  toJSON() { return this.toArray(); }
  [Symbol.iterator]() { return this.toArray().values(); }
  /** Hai hàm sau chạy thẳng trên mảng số, cho dữ liệu hoạt hình. */
  static slerpFlat(out, at, a, atA, b, atB, t) { _q.fromArray(a, atA).slerp(_p.fromArray(b, atB), t).toArray(out, at); }
  static multiplyQuaternionsFlat(out, at, a, atA, b, atB) { return _q.fromArray(a, atA).multiply(_p.fromArray(b, atB)).toArray(out, at); }
  dot(q) { return this._x * q._x + this._y * q._y + this._z * q._z + this._w * q._w; }
  length() { return Math.sqrt(this.dot(this)); }
  normalize() {
    const l = this.length();
    if (l === 0) return this.identity();
    const k = 1 / l;
    return this.set(this._x * k, this._y * k, this._z * k, this._w * k);
  }
  angleTo(q) { return 2 * Math.acos(Math.abs(clamp(this.dot(q), -1, 1))); }
  multiply(q) { return this.multiplyQuaternions(this, q); }
  premultiply(q) { return this.multiplyQuaternions(q, this); }
  multiplyQuaternions(a, b) {
    return this.set(
      a._x * b._w + a._w * b._x + a._y * b._z - a._z * b._y,
      a._y * b._w + a._w * b._y + a._z * b._x - a._x * b._z,
      a._z * b._w + a._w * b._z + a._x * b._y - a._y * b._x,
      a._w * b._w - a._x * b._x - a._y * b._y - a._z * b._z);
  }
  slerpQuaternions(from, to, t) { return this.copy(from).slerp(to, t); }
  slerp(q, t) {
    let dot = this.dot(q), s0 = 1 - t, s1 = t;
    const sign = dot < 0 ? -1 : 1;
    dot *= sign;
    const near = dot >= 0.9995; // gần trùng: nội suy thẳng rồi chuẩn hóa
    if (!near) {
      const angle = Math.acos(dot), sin = Math.sin(angle);
      s0 = Math.sin(s0 * angle) / sin;
      s1 = Math.sin(t * angle) / sin;
    }
    s1 *= sign;
    this.set(this._x * s0 + q._x * s1, this._y * s0 + q._y * s1, this._z * s0 + q._z * s1, this._w * s0 + q._w * s1);
    return near ? this.normalize() : this;
  }
  setFromAxisAngle(axis, angle) {
    const s = Math.sin(angle / 2);
    return this.set(axis.x * s, axis.y * s, axis.z * s, Math.cos(angle / 2));
  }
  setFromEuler(euler, update = true) {
    const { _x: x, _y: y, _z: z, _order: order } = euler;
    const c1 = Math.cos(x / 2), c2 = Math.cos(y / 2), c3 = Math.cos(z / 2);
    const s1 = Math.sin(x / 2), s2 = Math.sin(y / 2), s3 = Math.sin(z / 2);
    const sign = checkOrder(order); // các thứ tự trục chỉ khác nhau ở dấu
    this._x = s1 * c2 * c3 + sign[0] * c1 * s2 * s3;
    this._y = c1 * s2 * c3 + sign[1] * s1 * c2 * s3;
    this._z = c1 * c2 * s3 + sign[2] * s1 * s2 * c3;
    this._w = c1 * c2 * c3 + sign[3] * s1 * s2 * s3;
    if (update) this._onChangeCallback();
    return this;
  }
  /** Ma trận phải là xoay thuần, không có scale. */
  setFromRotationMatrix({ elements: e }) {
    const xx = e[0], yy = e[5], zz = e[10], trace = xx + yy + zz;
    if (trace > 0) {
      const s = 0.5 / Math.sqrt(trace + 1);
      return this.set((e[6] - e[9]) * s, (e[8] - e[2]) * s, (e[1] - e[4]) * s, 0.25 / s);
    }
    if (xx > yy && xx > zz) {
      const s = 2 * Math.sqrt(1 + xx - yy - zz);
      return this.set(0.25 * s, (e[4] + e[1]) / s, (e[8] + e[2]) / s, (e[6] - e[9]) / s);
    }
    if (yy > zz) {
      const s = 2 * Math.sqrt(1 + yy - xx - zz);
      return this.set((e[4] + e[1]) / s, 0.25 * s, (e[9] + e[6]) / s, (e[8] - e[2]) / s);
    }
    const s = 2 * Math.sqrt(1 + zz - xx - yy);
    return this.set((e[8] + e[2]) / s, (e[9] + e[6]) / s, 0.25 * s, (e[1] - e[4]) / s);
  }
  /** Xoay ngắn nhất từ hướng đơn vị a sang b. */
  setFromUnitVectors(a, b) {
    const r = a.dot(b) + 1;
    if (r >= 1e-8) this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x, r);
    else if (Math.abs(a.x) > Math.abs(a.z)) this.set(-a.y, a.x, 0, 0);
    else this.set(0, -a.z, a.y, 0);
    return this.normalize();
  }
  equals(q) { return q._x === this._x && q._y === this._y && q._z === this._z && q._w === this._w; }
  fromArray(a, o = 0) { return this.set(a[o], a[o + 1], a[o + 2], a[o + 3]); }
  toArray(a = [], o = 0) { a[o] = this._x; a[o + 1] = this._y; a[o + 2] = this._z; a[o + 3] = this._w; return a; }
}

const ORDERS = { XYZ: [1, -1, 1, -1], YXZ: [1, -1, -1, 1], ZXY: [-1, 1, 1, -1], ZYX: [-1, 1, -1, 1], YZX: [1, 1, -1, -1], XZY: [-1, -1, 1, 1] };
function checkOrder(order) {
  const signs = ORDERS[order];
  if (!signs) throw new Error(`three-compat: Euler không có thứ tự "${order}"`);
  return signs;
}

export class Euler {
  constructor(x = 0, y = 0, z = 0, order = Euler.DEFAULT_ORDER) {
    this.isEuler = true;
    this._x = x; this._y = y; this._z = z; this._order = order;
  }
  get x() { return this._x; }
  set x(v) { this._x = v; this._onChangeCallback(); }
  get y() { return this._y; }
  set y(v) { this._y = v; this._onChangeCallback(); }
  get z() { return this._z; }
  set z(v) { this._z = v; this._onChangeCallback(); }
  get order() { return this._order; }
  set order(v) { this._order = v; this._onChangeCallback(); }
  _onChange(fn) { this._onChangeCallback = fn; return this; }
  _onChangeCallback() {}

  set(x, y, z, order = this._order) {
    this._x = x; this._y = y; this._z = z; this._order = order;
    this._onChangeCallback();
    return this;
  }
  copy(e) { return this.set(e._x, e._y, e._z, e._order); }
  clone() { return new this.constructor(this._x, this._y, this._z, this._order); }
  setFromRotationMatrix({ elements: e }, order = this._order, update = true) {
    if (order === 'XYZ') {
      this._y = Math.asin(clamp(e[8], -1, 1));
      const free = Math.abs(e[8]) < 0.9999999; // nhìn thẳng dọc trục thì x và z trùng nhau, dồn hết cho x
      this._x = free ? Math.atan2(-e[9], e[10]) : Math.atan2(e[6], e[5]);
      this._z = free ? Math.atan2(-e[4], e[0]) : 0;
    } else if (order === 'YXZ') {
      this._x = Math.asin(-clamp(e[9], -1, 1));
      const free = Math.abs(e[9]) < 0.9999999;
      this._y = free ? Math.atan2(e[8], e[10]) : Math.atan2(-e[2], e[0]);
      this._z = free ? Math.atan2(e[1], e[5]) : 0;
    } else {
      checkOrder(order);
      const [a, b, c] = [...order].map((name) => 'XYZ'.indexOf(name)), sign = (b - a + 3) % 3 === 1 ? 1 : -1;
      const at = (row, column) => e[row + column * 4], lean = at(a, c), free = Math.abs(lean) < 0.9999999;
      const turn = [0, 0, 0];
      turn[b] = Math.asin(clamp(sign * lean, -1, 1));
      turn[a] = free ? Math.atan2(-sign * at(b, c), at(c, c)) : Math.atan2(sign * at(c, b), at(b, b));
      turn[c] = free ? Math.atan2(-sign * at(a, b), at(a, a)) : 0;
      [this._x, this._y, this._z] = turn;
    }
    this._order = order;
    if (update) this._onChangeCallback();
    return this;
  }
  setFromQuaternion(q, order, update) {
    return this.setFromRotationMatrix(_m.makeRotationFromQuaternion(q), order, update);
  }
  setFromVector3(v, order = this._order) { return this.set(v.x, v.y, v.z, order); }
  /** Cùng góc xoay, viết theo thứ tự trục khác. */
  reorder(order) { return this.setFromQuaternion(_q.setFromEuler(this), order); }
  fromArray(a) { return this.set(a[0], a[1], a[2], a[3] ?? this._order); }
  [Symbol.iterator]() { return this.toArray().values(); }
  equals(e) { return e._x === this._x && e._y === this._y && e._z === this._z && e._order === this._order; }
  toArray(a = [], o = 0) { a[o] = this._x; a[o + 1] = this._y; a[o + 2] = this._z; a[o + 3] = this._order; return a; }
}
Euler.DEFAULT_ORDER = 'XYZ';

// ---------- Ma trận ----------

export class Matrix4 {
  constructor() {
    this.isMatrix4 = true;
    this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; // xếp theo cột
  }
  /** Tham số viết theo hàng như trên giấy. */
  set(a, b, c, d, e, f, g, h, i, j, k, l, m, n, o, p) {
    return this.fromArray([a, e, i, m, b, f, j, n, c, g, k, o, d, h, l, p]);
  }
  /** Ba trục của hệ mới thành ba cột. */
  makeBasis(x, y, z) { return this.set(x.x, y.x, z.x, 0, x.y, y.y, z.y, 0, x.z, y.z, z.z, 0, 0, 0, 0, 1); }
  identity() { return this.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); }
  clone() { return new this.constructor().copy(this); }
  copy(m) { return this.fromArray(m.elements); }
  fromArray(a, o = 0) { for (let i = 0; i < 16; i++) this.elements[i] = a[o + i]; return this; }
  toArray(a = [], o = 0) { for (let i = 0; i < 16; i++) a[o + i] = this.elements[i]; return a; }
  equals(m) { return this.elements.every((v, i) => v === m.elements[i]); }

  multiply(m) { return this.multiplyMatrices(this, m); }
  premultiply(m) { return this.multiplyMatrices(m, this); }
  multiplyMatrices(a, b) { mat4.multiply(this.elements, a.elements, b.elements); return this; }
  invert() {
    if (!mat4.invert(this.elements, this.elements)) this.elements.fill(0);
    return this;
  }
  transpose() {
    const e = this.elements;
    return this.fromArray([e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13],
      e[2], e[6], e[10], e[14], e[3], e[7], e[11], e[15]]);
  }
  /** Định thức phần 3x3; âm nghĩa là bị lật gương. */
  determinantAffine() {
    const e = this.elements;
    return e[0] * (e[5] * e[10] - e[6] * e[9]) - e[4] * (e[1] * e[10] - e[2] * e[9])
      + e[8] * (e[1] * e[6] - e[2] * e[5]);
  }
  determinant() {
    const e = this.elements;
    // định thức 2x2 của hai cột đầu và hai cột cuối, ghép chéo nhau
    const pair = (c, i, k) => e[c + i] * e[c + 4 + k] - e[c + 4 + i] * e[c + k];
    return pair(0, 0, 1) * pair(8, 2, 3) - pair(0, 0, 2) * pair(8, 1, 3) + pair(0, 0, 3) * pair(8, 1, 2)
      + pair(0, 1, 2) * pair(8, 0, 3) - pair(0, 1, 3) * pair(8, 0, 2) + pair(0, 2, 3) * pair(8, 0, 1);
  }
  setFromMatrix3({ elements: e }) { return this.set(e[0], e[3], e[6], 0, e[1], e[4], e[7], 0, e[2], e[5], e[8], 0, 0, 0, 0, 1); }
  /** Ngược với makeBasis. */
  extractBasis(x, y, z) {
    if (this.determinantAffine() === 0) { x.set(1, 0, 0); y.set(0, 1, 0); z.set(0, 0, 1); return this; }
    x.setFromMatrixColumn(this, 0); y.setFromMatrixColumn(this, 1); z.setFromMatrixColumn(this, 2);
    return this;
  }
  multiplyScalar(s) { for (let i = 0; i < 16; i++) this.elements[i] *= s; return this; }
  scale(v) {
    const e = this.elements;
    for (let i = 0; i < 4; i++) { e[i] *= v.x; e[i + 4] *= v.y; e[i + 8] *= v.z; }
    return this;
  }
  setPosition(x, y, z) {
    const e = this.elements;
    if (x.isVector3) { e[12] = x.x; e[13] = x.y; e[14] = x.z; } else { e[12] = x; e[13] = y; e[14] = z; }
    return this;
  }
  copyPosition(m) { return this.setPosition(m.elements[12], m.elements[13], m.elements[14]); }
  getMaxScaleOnAxis() { const s = _a.setFromMatrixScale(this); return Math.max(s.x, s.y, s.z); }

  makeTranslation(x, y, z) { return this.identity().setPosition(x, y, z); }
  makeScale(x, y, z) { return this.set(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1); }
  makeRotationX(t) { const c = Math.cos(t), s = Math.sin(t); return this.set(1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1); }
  makeRotationY(t) { const c = Math.cos(t), s = Math.sin(t); return this.set(c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0, 0, 0, 0, 1); }
  makeRotationZ(t) { const c = Math.cos(t), s = Math.sin(t); return this.set(c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); }
  makeRotationAxis({ x, y, z }, angle) {
    const c = Math.cos(angle), s = Math.sin(angle), t = 1 - c;
    return this.set(t * x * x + c, t * x * y - s * z, t * x * z + s * y, 0, t * x * y + s * z, t * y * y + c, t * y * z - s * x, 0,
      t * x * z - s * y, t * y * z + s * x, t * z * z + c, 0, 0, 0, 0, 1);
  }
  makeShear(xy, xz, yx, yz, zx, zy) { return this.set(1, yx, zx, 0, xy, 1, zy, 0, xz, yz, 1, 0, 0, 0, 0, 1); }
  makeRotationFromQuaternion(q) { return this.compose(ZERO, q, ONE); }
  makeRotationFromEuler(e) { return this.makeRotationFromQuaternion(_q.setFromEuler(e)); }

  compose(p, q, s) {
    mat4.compose(this.elements, p.toArray(_pa), q.toArray(_qa), s.toArray(_sa));
    return this;
  }
  decompose(p, q, s) {
    p.setFromMatrixPosition(this);
    const det = this.determinantAffine();
    if (det === 0) { s.set(1, 1, 1); q.identity(); return this; }
    s.setFromMatrixScale(this);
    if (det < 0) s.x = -s.x;
    q.setFromRotationMatrix(_m.copy(this).scale(_a.set(1 / s.x, 1 / s.y, 1 / s.z)));
    return this;
  }
  /** Lấy phần xoay, bỏ scale và tịnh tiến. */
  extractRotation(m) {
    if (m.determinantAffine() === 0) return this.identity();
    const s = _a.setFromMatrixScale(m);
    return this.copy(m).scale(s.set(1 / s.x, 1 / s.y, 1 / s.z)).setPosition(0, 0, 0);
  }
  /** Chỉ ghi phần xoay: trục Z hướng từ target về eye. */
  lookAt(eye, target, up) {
    const e = this.elements;
    _z.subVectors(eye, target);
    if (_z.lengthSq() === 0) _z.z = 1;
    _z.normalize();
    _x.crossVectors(up, _z);
    if (_x.lengthSq() === 0) { // up trùng hướng nhìn: nhích nhẹ để còn tính được
      if (Math.abs(up.z) === 1) _z.x += 0.0001; else _z.z += 0.0001;
      _x.crossVectors(up, _z.normalize());
    }
    _y.crossVectors(_z, _x.normalize());
    _x.toArray(e, 0); _y.toArray(e, 4); _z.toArray(e, 8);
    return this;
  }
  makePerspective(left, right, top, bottom, near, far) {
    const w = right - left, h = top - bottom;
    return this.set(2 * near / w, 0, (right + left) / w, 0, 0, 2 * near / h, (top + bottom) / h, 0,
      0, 0, -(far + near) / (far - near), -2 * far * near / (far - near), 0, 0, -1, 0);
  }
  makeOrthographic(left, right, top, bottom, near, far) {
    mat4.ortho(this.elements, left, right, bottom, top, near, far);
    return this;
  }
}

/** Ma trận 3x3: pháp tuyến, uv. */
export class Matrix3 {
  constructor(...rows) {
    this.isMatrix3 = true;
    this.elements = [1, 0, 0, 0, 1, 0, 0, 0, 1]; // xếp theo cột
    if (rows.length) this.set(...rows);
  }
  /** Tham số viết theo hàng như trên giấy. */
  set(a, b, c, d, e, f, g, h, i) { return this.fromArray([a, d, g, b, e, h, c, f, i]); }
  identity() { return this.set(1, 0, 0, 0, 1, 0, 0, 0, 1); }
  copy(m) { return this.fromArray(m.elements); }
  clone() { return new this.constructor().copy(this); }
  fromArray(a, o = 0) { for (let i = 0; i < 9; i++) this.elements[i] = a[o + i]; return this; }
  toArray(a = [], o = 0) { for (let i = 0; i < 9; i++) a[o + i] = this.elements[i]; return a; }
  equals(m) { return this.elements.every((v, i) => v === m.elements[i]); }
  extractBasis(x, y, z) { x.setFromMatrix3Column(this, 0); y.setFromMatrix3Column(this, 1); z.setFromMatrix3Column(this, 2); return this; }
  setFromMatrix4({ elements: e }) { return this.set(e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]); }
  multiply(m) { return this.multiplyMatrices(this, m); }
  premultiply(m) { return this.multiplyMatrices(m, this); }
  multiplyMatrices({ elements: a }, { elements: b }) {
    const cell = (_, i) => { const row = i % 3, c = i - row; return a[row] * b[c] + a[row + 3] * b[c + 1] + a[row + 6] * b[c + 2]; };
    return this.fromArray(Array.from({ length: 9 }, cell));
  }
  multiplyScalar(s) { for (let i = 0; i < 9; i++) this.elements[i] *= s; return this; }
  determinant() {
    const [a, b, c, d, e, f, g, h, i] = this.elements;
    return a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  }
  invert() {
    const det = this.determinant(), [a, b, c, d, e, f, g, h, i] = this.elements;
    if (det === 0) return this.multiplyScalar(0);
    return this.fromArray([e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f,
      d * h - e * g, b * g - a * h, a * e - b * d]).multiplyScalar(1 / det);
  }
  transpose() { return this.set(...this.elements); }
  transposeIntoArray(out) { this.clone().transpose().toArray(out); return this; }
  /** Ma trận cho pháp tuyến: nghịch đảo chuyển vị phần 3x3, để vẫn vuông góc khi scale lệch. */
  getNormalMatrix(m) { return this.setFromMatrix4(m).invert().transpose(); }
  setUvTransform(tx, ty, sx, sy, rotation, cx, cy) {
    const c = Math.cos(rotation), s = Math.sin(rotation);
    return this.set(sx * c, sx * s, -sx * (c * cx + s * cy) + cx + tx, -sy * s, sy * c, -sy * (c * cy - s * cx) + cy + ty, 0, 0, 1);
  }
  scale(x, y) { return this.premultiply(new Matrix3().makeScale(x, y)); }
  rotate(angle) { return this.premultiply(new Matrix3().makeRotation(-angle)); }
  translate(x, y) { return this.premultiply(new Matrix3().makeTranslation(x, y)); }
  makeTranslation(x, y) { return x.isVector2 ? this.makeTranslation(x.x, x.y) : this.set(1, 0, x, 0, 1, y, 0, 0, 1); }
  makeRotation(angle) { const c = Math.cos(angle), s = Math.sin(angle); return this.set(c, -s, 0, s, c, 0, 0, 0, 1); }
  makeScale(x, y) { return this.set(x, 0, 0, 0, y, 0, 0, 0, 1); }
}

export class Matrix2 {
  constructor(...rows) {
    this.isMatrix2 = true;
    this.elements = [1, 0, 0, 1]; // xếp theo cột
    if (rows.length) this.set(...rows);
  }
  identity() { return this.set(1, 0, 0, 1); }
  fromArray(a, o = 0) { for (let i = 0; i < 4; i++) this.elements[i] = a[o + i]; return this; }
  set(a, b, c, d) { return this.fromArray([a, c, b, d]); }
}

const ZERO = new Vector3(), ONE = new Vector3(1, 1, 1);
const _u = new Vector3(), _p = new Quaternion();
const _ray = new Vector3(), _a = new Vector3(), _x = new Vector3(), _y = new Vector3(), _z = new Vector3();
const _m = new Matrix4(), _q = new Quaternion();
const _pa = [0, 0, 0], _qa = [0, 0, 0, 1], _sa = [1, 1, 1];

// ---------- Màu ----------

const toLinear = (c) => (c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4));
const toSRGB = (c) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 0.41666) - 0.055);

/** r, g, b giữ ở linear. Mã hex và chuỗi '#rrggbb' là sRGB nên được đổi khi đặt vào. */
export class Color {
  constructor(r, g, b) {
    this.isColor = true;
    this.r = 1; this.g = 1; this.b = 1;
    if (r !== undefined) this.set(r, g, b);
  }
  set(r, g, b) {
    if (g !== undefined || b !== undefined) return this.setRGB(r, g, b);
    if (r?.isColor) return this.copy(r);
    if (typeof r === 'number') return this.setHex(r);
    return this.setStyle(r);
  }
  setScalar(s) { this.r = this.g = this.b = s; return this; }
  setColorName(name, colorSpace) {
    const hex = Color.NAMES[name.toLowerCase()];
    if (hex === undefined) throw new Error(`three-compat: không có màu tên "${name}"`);
    return this.setHex(hex, colorSpace);
  }
  setFromVector3(v) { return this.setRGB(v.x, v.y, v.z); }
  setRGB(r, g, b, colorSpace = 'srgb-linear') {
    this.r = r; this.g = g; this.b = b;
    return colorSpace === 'srgb' ? this.convertSRGBToLinear() : this;
  }
  setHex(hex, colorSpace = 'srgb') {
    return this.setRGB((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255, colorSpace);
  }
  /** '#rgb', '#rrggbb', 'rgb(255, 0, 0)', 'rgb(100%, 0%, 0%)', 'hsl(120, 50%, 50%)' hoặc tên màu CSS. Độ trong suốt bị bỏ. */
  setStyle(style, colorSpace = 'srgb') {
    if (!style) return this;
    const wrong = () => { throw new Error(`three-compat: Color không hiểu "${style}"`); };
    if (style[0] === '#') {
      let hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(style)?.[1] ?? wrong();
      if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
      return this.setHex(parseInt(hex, 16), colorSpace);
    }
    const [, model, inside] = /^(rgb|hsl)a?\(([^)]*)\)/.exec(style) ?? [];
    if (!model) return /^\w+\(/.test(style) ? wrong() : this.setColorName(style, colorSpace);
    const parts = inside.split(',').map((part) => part.trim()), [a, b, c] = parts.map(parseFloat);
    if (parts.length < 3 || parts.length > 4 || ![a, b, c].every(Number.isFinite)) wrong();
    if (model === 'hsl') return this.setHSL(a / 360, b / 100, c / 100, colorSpace);
    const most = parts[0].endsWith('%') ? 100 : 255;
    return this.setRGB(Math.min(a / most, 1), Math.min(b / most, 1), Math.min(c / most, 1), colorSpace);
  }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  clone() { return new this.constructor(this.r, this.g, this.b); }
  convertSRGBToLinear() { return this.setRGB(toLinear(this.r), toLinear(this.g), toLinear(this.b)); }
  convertLinearToSRGB() { return this.setRGB(toSRGB(this.r), toSRGB(this.g), toSRGB(this.b)); }
  copySRGBToLinear(c) { return this.copy(c).convertSRGBToLinear(); }
  copyLinearToSRGB(c) { return this.copy(c).convertLinearToSRGB(); }
  getRGB(out, colorSpace = 'srgb-linear') {
    const inSRGB = colorSpace === 'srgb', { r, g, b } = this;
    out.r = inSRGB ? toSRGB(r) : r; out.g = inSRGB ? toSRGB(g) : g; out.b = inSRGB ? toSRGB(b) : b;
    return out;
  }
  getHex(colorSpace = 'srgb') {
    const { r, g, b } = this.getRGB({}, colorSpace), byte = (c) => Math.round(clamp(c * 255, 0, 255));
    return byte(r) * 65536 + byte(g) * 256 + byte(b);
  }
  getHexString(colorSpace) { return this.getHex(colorSpace).toString(16).padStart(6, '0'); }
  getStyle(colorSpace = 'srgb') {
    const { r, g, b } = this.getRGB({}, colorSpace);
    if (colorSpace === 'srgb') return `rgb(${[r, g, b].map((c) => Math.round(c * 255))})`;
    return `color(${colorSpace} ${[r, g, b].map((c) => c.toFixed(3)).join(' ')})`;
  }
  toJSON() { return this.getHex(); }
  addColors(a, b) { return this.setRGB(a.r + b.r, a.g + b.g, a.b + b.b); }
  addScalar(s) { return this.setRGB(this.r + s, this.g + s, this.b + s); }
  /** Trừ màu, không xuống dưới 0. */
  sub(c) { return this.setRGB(Math.max(0, this.r - c.r), Math.max(0, this.g - c.g), Math.max(0, this.b - c.b)); }
  lerpColors(a, b, t) { return this.copy(a).lerp(b, t); }
  /** Pha theo sắc màu; màu xám không có sắc thì mượn sắc của màu kia. */
  lerpHSL(c, t) {
    const from = this.getHSL({}), to = c.getHSL({});
    if (from.s === 0) from.h = to.h;
    if (to.s === 0) to.h = from.h;
    return this.setHSL(lerp(from.h, to.h, t), lerp(from.s, to.s, t), lerp(from.l, to.l, t));
  }
  applyMatrix3(m) { return this.setFromVector3(_u.setFromColor(this).applyMatrix3(m)); }
  [Symbol.iterator]() { return this.toArray().values(); }
  add(c) { return this.setRGB(this.r + c.r, this.g + c.g, this.b + c.b); }
  multiply(c) { return this.setRGB(this.r * c.r, this.g * c.g, this.b * c.b); }
  multiplyScalar(s) { return this.setRGB(this.r * s, this.g * s, this.b * s); }
  lerp(c, t) {
    return this.setRGB(this.r + (c.r - this.r) * t, this.g + (c.g - this.g) * t, this.b + (c.b - this.b) * t);
  }
  /** Sắc màu, độ đậm, độ sáng, đều 0..1. */
  getHSL(out, colorSpace = 'srgb-linear') {
    const { r, g, b } = this.getRGB({}, colorSpace);
    const most = Math.max(r, g, b), least = Math.min(r, g, b), range = most - least;
    out.l = (most + least) / 2;
    out.s = range && range / (out.l <= 0.5 ? most + least : 2 - most - least);
    out.h = range && (most === r ? (g - b) / range + (g < b ? 6 : 0) : most === g ? (b - r) / range + 2 : (r - g) / range + 4) / 6;
    return out;
  }
  setHSL(h, s, l, colorSpace = 'srgb-linear') {
    l = clamp(l, 0, 1);
    const turn = (h - Math.floor(h)) * 12, swing = clamp(s, 0, 1) * Math.min(l, 1 - l);
    const channel = (shift) => { const k = (shift + turn) % 12; return l - swing * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
    return this.setRGB(channel(0), channel(8), channel(4), colorSpace);
  }
  offsetHSL(h, s, l) { const now = this.getHSL({}); return this.setHSL(now.h + h, now.s + s, now.l + l); }
  equals(c) { return c.r === this.r && c.g === this.g && c.b === this.b; }
  fromArray(a, o = 0) { return this.setRGB(a[o], a[o + 1], a[o + 2]); }
  fromBufferAttribute(attribute, i) { return this.setRGB(attribute.getX(i), attribute.getY(i), attribute.getZ(i)); }
  toArray(a = [], o = 0) { a[o] = this.r; a[o + 1] = this.g; a[o + 2] = this.b; return a; }
}

/** Tên màu của CSS, mã sRGB. */
Color.NAMES = {
  aliceblue: 0xf0f8ff, antiquewhite: 0xfaebd7, aqua: 0x00ffff, aquamarine: 0x7fffd4, azure: 0xf0ffff, beige: 0xf5f5dc, bisque: 0xffe4c4,
  black: 0x000000, blanchedalmond: 0xffebcd, blue: 0x0000ff, blueviolet: 0x8a2be2, brown: 0xa52a2a, burlywood: 0xdeb887, cadetblue: 0x5f9ea0,
  chartreuse: 0x7fff00, chocolate: 0xd2691e, coral: 0xff7f50, cornflowerblue: 0x6495ed, cornsilk: 0xfff8dc, crimson: 0xdc143c, cyan: 0x00ffff,
  darkblue: 0x00008b, darkcyan: 0x008b8b, darkgoldenrod: 0xb8860b, darkgray: 0xa9a9a9, darkgreen: 0x006400, darkgrey: 0xa9a9a9, darkkhaki: 0xbdb76b,
  darkmagenta: 0x8b008b, darkolivegreen: 0x556b2f, darkorange: 0xff8c00, darkorchid: 0x9932cc, darkred: 0x8b0000, darksalmon: 0xe9967a,
  darkseagreen: 0x8fbc8f, darkslateblue: 0x483d8b, darkslategray: 0x2f4f4f, darkslategrey: 0x2f4f4f, darkturquoise: 0x00ced1, darkviolet: 0x9400d3,
  deeppink: 0xff1493, deepskyblue: 0x00bfff, dimgray: 0x696969, dimgrey: 0x696969, dodgerblue: 0x1e90ff, firebrick: 0xb22222, floralwhite: 0xfffaf0,
  forestgreen: 0x228b22, fuchsia: 0xff00ff, gainsboro: 0xdcdcdc, ghostwhite: 0xf8f8ff, gold: 0xffd700, goldenrod: 0xdaa520, gray: 0x808080,
  green: 0x008000, greenyellow: 0xadff2f, grey: 0x808080, honeydew: 0xf0fff0, hotpink: 0xff69b4, indianred: 0xcd5c5c, indigo: 0x4b0082,
  ivory: 0xfffff0, khaki: 0xf0e68c, lavender: 0xe6e6fa, lavenderblush: 0xfff0f5, lawngreen: 0x7cfc00, lemonchiffon: 0xfffacd, lightblue: 0xadd8e6,
  lightcoral: 0xf08080, lightcyan: 0xe0ffff, lightgoldenrodyellow: 0xfafad2, lightgray: 0xd3d3d3, lightgreen: 0x90ee90, lightgrey: 0xd3d3d3,
  lightpink: 0xffb6c1, lightsalmon: 0xffa07a, lightseagreen: 0x20b2aa, lightskyblue: 0x87cefa, lightslategray: 0x778899, lightslategrey: 0x778899,
  lightsteelblue: 0xb0c4de, lightyellow: 0xffffe0, lime: 0x00ff00, limegreen: 0x32cd32, linen: 0xfaf0e6, magenta: 0xff00ff, maroon: 0x800000,
  mediumaquamarine: 0x66cdaa, mediumblue: 0x0000cd, mediumorchid: 0xba55d3, mediumpurple: 0x9370db, mediumseagreen: 0x3cb371,
  mediumslateblue: 0x7b68ee, mediumspringgreen: 0x00fa9a, mediumturquoise: 0x48d1cc, mediumvioletred: 0xc71585, midnightblue: 0x191970,
  mintcream: 0xf5fffa, mistyrose: 0xffe4e1, moccasin: 0xffe4b5, navajowhite: 0xffdead, navy: 0x000080, oldlace: 0xfdf5e6, olive: 0x808000,
  olivedrab: 0x6b8e23, orange: 0xffa500, orangered: 0xff4500, orchid: 0xda70d6, palegoldenrod: 0xeee8aa, palegreen: 0x98fb98, paleturquoise: 0xafeeee,
  palevioletred: 0xdb7093, papayawhip: 0xffefd5, peachpuff: 0xffdab9, peru: 0xcd853f, pink: 0xffc0cb, plum: 0xdda0dd, powderblue: 0xb0e0e6,
  purple: 0x800080, rebeccapurple: 0x663399, red: 0xff0000, rosybrown: 0xbc8f8f, royalblue: 0x4169e1, saddlebrown: 0x8b4513, salmon: 0xfa8072,
  sandybrown: 0xf4a460, seagreen: 0x2e8b57, seashell: 0xfff5ee, sienna: 0xa0522d, silver: 0xc0c0c0, skyblue: 0x87ceeb, slateblue: 0x6a5acd,
  slategray: 0x708090, slategrey: 0x708090, snow: 0xfffafa, springgreen: 0x00ff7f, steelblue: 0x4682b4, tan: 0xd2b48c, teal: 0x008080,
  thistle: 0xd8bfd8, tomato: 0xff6347, turquoise: 0x40e0d0, violet: 0xee82ee, wheat: 0xf5deb3, white: 0xffffff, whitesmoke: 0xf5f5f5,
  yellow: 0xffff00, yellowgreen: 0x9acd32,
};

// ---------- Khối bao ----------

/** Phần chung của khung phẳng và khối hộp, viết bằng phép tính vector nên 2 hay 3 chiều đều dùng được. */
class Box {
  set(min, max) { this.min.copy(min); this.max.copy(max); return this; }
  copy(b) { return this.set(b.min, b.max); }
  clone() { return new this.constructor().copy(this); }
  equals(b) { return b.min.equals(this.min) && b.max.equals(this.max); }
  makeEmpty() { this.min.setScalar(Infinity); this.max.setScalar(-Infinity); return this; }
  setFromPoints(points) { this.makeEmpty(); for (const p of points) this.expandByPoint(p); return this; }
  setFromCenterAndSize(center, size) {
    const half = size.clone().multiplyScalar(0.5);
    this.min.subVectors(center, half);
    this.max.addVectors(center, half);
    return this;
  }
  getCenter(out) { return this.isEmpty() ? out.setScalar(0) : out.addVectors(this.min, this.max).multiplyScalar(0.5); }
  getSize(out) { return this.isEmpty() ? out.setScalar(0) : out.subVectors(this.max, this.min); }
  /** Vị trí của điểm trong hộp, 0..1 theo mỗi trục. */
  getParameter(p, out) { return out.subVectors(p, this.min).divide(this.max.clone().sub(this.min)); }
  expandByPoint(p) { this.min.min(p); this.max.max(p); return this; }
  expandByVector(v) { this.min.sub(v); this.max.add(v); return this; }
  expandByScalar(s) { this.min.addScalar(-s); this.max.addScalar(s); return this; }
  clampPoint(p, out) { return out.copy(p).clamp(this.min, this.max); }
  distanceToPoint(p) { return this.clampPoint(p, p.clone()).distanceTo(p); }
  /** Phần chung của hai hộp; không chạm nhau thì thành rỗng. */
  intersect(b) { this.min.max(b.min); this.max.min(b.max); return this.isEmpty() ? this.makeEmpty() : this; }
  union(b) { this.min.min(b.min); this.max.max(b.max); return this; }
  translate(v) { this.min.add(v); this.max.add(v); return this; }
}

/** Khung chữ nhật phẳng; mới tạo thì rỗng (min > max). */
export class Box2 extends Box {
  constructor(min = new Vector2(Infinity, Infinity), max = new Vector2(-Infinity, -Infinity)) { super(); this.isBox2 = true; this.min = min; this.max = max; }
  isEmpty() { return this.max.x < this.min.x || this.max.y < this.min.y; }
  containsPoint({ x, y }) { return x >= this.min.x && x <= this.max.x && y >= this.min.y && y <= this.max.y; }
  containsBox({ min, max }) { return this.min.x <= min.x && max.x <= this.max.x && this.min.y <= min.y && max.y <= this.max.y; }
  intersectsBox({ min, max }) { return max.x >= this.min.x && min.x <= this.max.x && max.y >= this.min.y && min.y <= this.max.y; }
}

export class Box3 extends Box {
  constructor(min = new Vector3().setScalar(Infinity), max = new Vector3().setScalar(-Infinity)) {
    super();
    this.isBox3 = true;
    this.min = min;
    this.max = max;
  }
  isEmpty() { return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z; }
  getBoundingSphere(out) {
    if (this.isEmpty()) { out.center.set(0, 0, 0); out.radius = -1; return out; }
    this.getCenter(out.center);
    out.radius = this.min.distanceTo(this.max) / 2;
    return out;
  }
  distanceToPoint(p) { return Math.hypot(Math.max(this.min.x - p.x, 0, p.x - this.max.x), Math.max(this.min.y - p.y, 0, p.y - this.max.y), Math.max(this.min.z - p.z, 0, p.z - this.max.z)); }
  containsPoint(p) {
    return p.x >= this.min.x && p.x <= this.max.x && p.y >= this.min.y && p.y <= this.max.y
      && p.z >= this.min.z && p.z <= this.max.z;
  }
  containsBox({ min, max }) {
    return this.min.x <= min.x && max.x <= this.max.x && this.min.y <= min.y && max.y <= this.max.y && this.min.z <= min.z && max.z <= this.max.z;
  }
  intersectsBox({ min, max }) {
    return max.x >= this.min.x && min.x <= this.max.x && max.y >= this.min.y && min.y <= this.max.y && max.z >= this.min.z && min.z <= this.max.z;
  }
  intersectsSphere(s) { return !s.isEmpty() && this.clampPoint(s.center, _u).distanceToSquared(s.center) <= s.radius * s.radius; }
  intersectsPlane({ normal: n, constant }) {
    const { min, max } = this; // góc gần và góc xa nhất theo hướng pháp tuyến phải nằm hai bên mặt phẳng
    const near = _u.set(n.x > 0 ? min.x : max.x, n.y > 0 ? min.y : max.y, n.z > 0 ? min.z : max.z).dot(n);
    const far = _u.set(n.x > 0 ? max.x : min.x, n.y > 0 ? max.y : min.y, n.z > 0 ? max.z : min.z).dot(n);
    return near <= -constant && far >= -constant;
  }
  /** Tìm một trục mà bóng của hộp và tam giác lên đó rời nhau; không có trục nào thì là chạm. */
  intersectsTriangle(triangle) {
    if (this.isEmpty()) return false;
    const center = this.getCenter(new Vector3()), half = this.getSize(new Vector3()).multiplyScalar(0.5);
    const corners = [triangle.a, triangle.b, triangle.c].map((p) => p.clone().sub(center));
    const edges = corners.map((p, i) => corners[(i + 1) % 3].clone().sub(p));
    const sides = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)];
    const axes = [...sides, edges[0].clone().cross(edges[1]), ...sides.flatMap((side) => edges.map((edge) => side.clone().cross(edge)))];
    return axes.every((axis) => {
      const reach = half.x * Math.abs(axis.x) + half.y * Math.abs(axis.y) + half.z * Math.abs(axis.z);
      const spots = corners.map((p) => p.dot(axis));
      return Math.min(...spots) <= reach && Math.max(...spots) >= -reach;
    });
  }
  setFromArray(a) {
    this.makeEmpty();
    for (let i = 0; i < a.length; i += 3) this.expandByPoint(_a.fromArray(a, i));
    return this;
  }
  toJSON() { return { min: this.min.toArray(), max: this.max.toArray() }; }
  fromJSON({ min, max }) { this.min.fromArray(min); this.max.fromArray(max); return this; }
  setFromBufferAttribute(attribute) {
    this.makeEmpty();
    for (let i = 0; i < attribute.count; i++) this.expandByPoint(_a.fromBufferAttribute(attribute, i));
    return this;
  }
  applyMatrix4(m) {
    if (this.isEmpty()) return this;
    const { x: x0, y: y0, z: z0 } = this.min, { x: x1, y: y1, z: z1 } = this.max;
    this.makeEmpty();
    for (let i = 0; i < 8; i++) this.expandByPoint(_a.set(i & 4 ? x1 : x0, i & 2 ? y1 : y0, i & 1 ? z1 : z0).applyMatrix4(m));
    return this;
  }
  /** Hộp bao theo world của vật và mọi con. Như three: không cập nhật cha của `object`. precise: đi từng đỉnh, chậm mà khít. */
  setFromObject(object, precise = false) { return this.makeEmpty().expandByObject(object, precise); }
  expandByObject(object, precise = false) {
    object.updateWorldMatrix(false, false);
    const { geometry } = object, position = geometry?.attributes.position;
    if (precise && position && !object.isInstancedMesh) {
      for (let i = 0; i < position.count; i++) {
        if (object.isMesh) object.getVertexPosition(i, _u); else _u.fromBufferAttribute(position, i);
        this.expandByPoint(_u.applyMatrix4(object.matrixWorld));
      }
    } else if (geometry) {
      const owner = object.boundingBox !== undefined ? object : geometry;
      if (owner.boundingBox === null) owner.computeBoundingBox();
      this.union(new Box3().copy(owner.boundingBox).applyMatrix4(object.matrixWorld));
    }
    for (const child of object.children) this.expandByObject(child, precise);
    return this;
  }
}

export class Sphere {
  constructor(center = new Vector3(), radius = -1) { this.isSphere = true; this.center = center; this.radius = radius; }
  set(center, radius) { this.center.copy(center); this.radius = radius; return this; }
  copy(s) { return this.set(s.center, s.radius); }
  clone() { return new this.constructor().copy(this); }
  isEmpty() { return this.radius < 0; }
  makeEmpty() { this.center.set(0, 0, 0); this.radius = -1; return this; }
  equals(s) { return s.center.equals(this.center) && s.radius === this.radius; }
  /** Tâm là giữa hộp bao của các điểm, trừ khi cho sẵn. */
  setFromPoints(points, center) {
    if (center) this.center.copy(center); else new Box3().setFromPoints(points).getCenter(this.center);
    let far = 0;
    for (const p of points) far = Math.max(far, this.center.distanceToSquared(p));
    this.radius = Math.sqrt(far);
    return this;
  }
  /** Âm nghĩa là nằm trong. */
  distanceToPoint(p) { return p.distanceTo(this.center) - this.radius; }
  intersectsSphere(s) { return !this.isEmpty() && !s.isEmpty() && s.center.distanceToSquared(this.center) <= (this.radius + s.radius) ** 2; }
  intersectsBox(box) { return box.intersectsSphere(this); }
  intersectsPlane(plane) { return Math.abs(plane.distanceToPoint(this.center)) <= this.radius; }
  clampPoint(p, out) {
    const outside = this.center.distanceToSquared(p) > this.radius * this.radius;
    return outside ? out.subVectors(p, this.center).setLength(this.radius).add(this.center) : out.copy(p);
  }
  getBoundingBox(out) { return this.isEmpty() ? out.makeEmpty() : out.set(this.center, this.center).expandByScalar(this.radius); }
  translate(v) { this.center.add(v); return this; }
  toJSON() { return { radius: this.radius, center: this.center.toArray() }; }
  fromJSON({ radius, center }) { this.radius = radius; this.center.fromArray(center); return this; }
  containsPoint(p) { return this.radius >= 0 && p.distanceToSquared(this.center) <= this.radius * this.radius; }
  applyMatrix4(m) { this.center.applyMatrix4(m); this.radius *= m.getMaxScaleOnAxis(); return this; }
  expandByPoint(p) {
    if (this.isEmpty()) return this.set(p, 0);
    const d = this.center.distanceTo(p);
    if (d > this.radius) {
      const grow = (d - this.radius) / 2;
      this.center.addScaledVector(_x.subVectors(p, this.center), grow / d);
      this.radius += grow;
    }
    return this;
  }
  union(s) {
    if (s.isEmpty()) return this;
    if (this.isEmpty()) return this.copy(s);
    if (this.center.equals(s.center)) { this.radius = Math.max(this.radius, s.radius); return this; }
    const out = new Vector3().subVectors(s.center, this.center).setLength(s.radius);
    this.expandByPoint(_y.addVectors(s.center, out));
    return this.expandByPoint(_y.subVectors(s.center, out));
  }
}

export class Plane {
  constructor(normal = new Vector3(1, 0, 0), constant = 0) { this.isPlane = true; this.normal = normal; this.constant = constant; }
  /** Mặt phẳng x*X + y*Y + z*Z + w = 0, chuẩn hóa luôn. */
  setComponents(x, y, z, w) { this.normal.set(x, y, z); this.constant = w; return this; }
  normalize() {
    const k = 1 / this.normal.length();
    this.normal.multiplyScalar(k);
    this.constant *= k;
    return this;
  }
  set(normal, constant) { this.normal.copy(normal); this.constant = constant; return this; }
  copy(p) { return this.set(p.normal, p.constant); }
  clone() { return new this.constructor().copy(this); }
  equals(p) { return p.normal.equals(this.normal) && p.constant === this.constant; }
  setFromNormalAndCoplanarPoint(normal, p) { return this.set(normal, -p.dot(normal)); }
  /** Ba điểm ngược chiều kim đồng hồ nhìn từ phía pháp tuyến. */
  setFromCoplanarPoints(a, b, c) { return this.setFromNormalAndCoplanarPoint(Triangle.getNormal(a, b, c, _u), a); }
  negate() { this.normal.negate(); this.constant *= -1; return this; }
  distanceToSphere(s) { return this.distanceToPoint(s.center) - s.radius; }
  projectPoint(p, out) { const d = this.distanceToPoint(p); return out.copy(p).addScaledVector(this.normal, -d); }
  /** Chỗ đoạn thẳng cắt mặt phẳng, null nếu không cắt. clamped = false: kéo dài vô tận hai đầu. */
  intersectLine(line, out, clamped = true) {
    const along = line.delta(_u), facing = this.normal.dot(along), start = this.distanceToPoint(line.start);
    if (facing === 0) return start === 0 ? out.copy(line.start) : null;
    const t = -start / facing;
    return clamped && (t < 0 || t > 1) ? null : out.copy(line.start).addScaledVector(along, t);
  }
  intersectsLine(line) { return this.distanceToPoint(line.start) * this.distanceToPoint(line.end) < 0; }
  intersectsBox(box) { return box.intersectsPlane(this); }
  intersectsSphere(s) { return s.intersectsPlane(this); }
  coplanarPoint(out) { return out.copy(this.normal).multiplyScalar(-this.constant); }
  applyMatrix4(m, normalMatrix = new Matrix3().getNormalMatrix(m)) {
    const point = this.coplanarPoint(_u).applyMatrix4(m);
    this.constant = -point.dot(this.normal.applyNormalMatrix(normalMatrix));
    return this;
  }
  translate(v) { this.constant -= v.dot(this.normal); return this; }
  toJSON() { return { normal: this.normal.toArray(), constant: this.constant }; }
  fromJSON({ normal, constant }) { this.normal.fromArray(normal); this.constant = constant; return this; }
  distanceToPoint(p) { return this.normal.dot(p) + this.constant; }
}

/** Sáu mặt của vùng nhìn, thứ tự như three: phải, trái, dưới, trên, xa, gần. */
export class Frustum {
  constructor(...planes) { this.planes = Array.from({ length: 6 }, (_, i) => planes[i] ?? new Plane()); }
  set(...planes) { this.planes.forEach((p, i) => p.copy(planes[i])); return this; }
  copy(f) { this.planes.forEach((p, i) => p.copy(f.planes[i])); return this; }
  clone() { return new this.constructor().copy(this); }
  setFromProjectionMatrix({ elements: e }) {
    const put = (i, row, sign) => this.planes[i].setComponents(e[3] + sign * e[row], e[7] + sign * e[row + 4],
      e[11] + sign * e[row + 8], e[15] + sign * e[row + 12]).normalize();
    put(0, 0, -1); put(1, 0, 1); put(2, 1, 1); put(3, 1, -1); put(4, 2, -1); put(5, 2, 1);
    return this;
  }
  intersectsSphere({ center, radius }) { return this.planes.every((p) => p.distanceToPoint(center) >= -radius); }
  intersectsBox({ min, max }) {
    return !this.planes.some((p) => p.distanceToPoint(
      _a.set(p.normal.x > 0 ? max.x : min.x, p.normal.y > 0 ? max.y : min.y, p.normal.z > 0 ? max.z : min.z)) < 0);
  }
  /** Tấm ảnh 1 x 1 luôn quay về mắt: bán kính là nửa đường chéo, cộng phần lệch điểm neo. */
  intersectsSprite(sprite) {
    _sphere.center.set(0, 0, 0);
    _sphere.radius = Math.SQRT1_2 + Math.hypot(sprite.center.x - 0.5, sprite.center.y - 0.5);
    return this.intersectsSphere(_sphere.applyMatrix4(sprite.matrixWorld));
  }
  containsPoint(point) { return this.planes.every((p) => p.distanceToPoint(point) >= 0); }
  intersectsObject(object) {
    const owner = object.boundingSphere !== undefined ? object : object.geometry;
    if (owner.boundingSphere === null) owner.computeBoundingSphere();
    return this.intersectsSphere(_sphere.copy(owner.boundingSphere).applyMatrix4(object.matrixWorld));
  }
}
const _sphere = new Sphere();

// ---------- Tia ----------

/**
 * Hai đoạn p + d * [0..longest] và q + e * [0..1] gần nhau nhất ở đâu. Ghi hai điểm vào outP, outQ, trả bình phương khoảng cách.
 */
function closestBetween(p, d, longest, q, e, outP, outQ) {
  const r = _u.subVectors(p, q), dd = d.lengthSq(), ee = e.lengthSq(), er = e.dot(r), dr = d.dot(r), de = d.dot(e), tiny = 1e-16;
  let s = 0, t = 0;
  if (ee > tiny) {
    const det = dd * ee - de * de;
    if (dd > tiny && det !== 0) s = clamp((de * er - dr * ee) / det, 0, longest);
    t = (de * s + er) / ee;
  }
  if (ee <= tiny || t < 0 || t > 1) { // điểm gần nhất rơi ra ngoài đoạn sau: kẹp lại rồi tính lại đoạn trước
    t = clamp(t, 0, 1);
    s = dd > tiny ? clamp((de * t - dr) / dd, 0, longest) : 0;
  }
  outP.copy(p).addScaledVector(d, s);
  outQ.copy(q).addScaledVector(e, t);
  return outP.distanceToSquared(outQ);
}
const _w = new Vector3();

export class Ray {
  constructor(origin = new Vector3(), direction = new Vector3(0, 0, -1)) { this.origin = origin; this.direction = direction; }
  set(origin, direction) { this.origin.copy(origin); this.direction.copy(direction); return this; }
  copy(r) { return this.set(r.origin, r.direction); }
  clone() { return new this.constructor().copy(this); }
  at(t, out) { return out.copy(this.origin).addScaledVector(this.direction, t); }
  applyMatrix4(m) { this.origin.applyMatrix4(m); this.direction.transformDirection(m); return this; }
  /** Khoảng cách dọc tia tới chỗ chạm cầu đầu tiên, null nếu trượt. Tia bắt đầu bên trong thì là 0. */
  distanceToSphere(s) {
    if (s.radius < 0) return null;
    if (s.containsPoint(this.origin)) return 0;
    const v = _x.subVectors(s.center, this.origin), along = v.dot(this.direction);
    const d2 = v.lengthSq() - along * along, r2 = s.radius * s.radius;
    return along < 0 || d2 > r2 ? null : along - Math.sqrt(r2 - d2);
  }
  /** Chỗ tia vào hộp; tia bắt đầu bên trong thì là chỗ ra. null nếu trượt. */
  intersectBox({ min, max }, out) {
    let near = -Infinity, far = Infinity;
    for (const k of ['x', 'y', 'z']) {
      const o = this.origin[k], d = this.direction[k];
      if (d === 0) { if (o < min[k] || o > max[k]) return null; continue; }
      near = Math.max(near, ((d > 0 ? min : max)[k] - o) / d);
      far = Math.min(far, ((d > 0 ? max : min)[k] - o) / d);
    }
    return far < 0 || near > far ? null : this.at(near >= 0 ? near : far, out);
  }
  intersectsBox(box) { return this.intersectBox(box, _ray) !== null; }
  equals(r) { return r.origin.equals(this.origin) && r.direction.equals(this.direction); }
  lookAt(p) { this.direction.subVectors(p, this.origin).normalize(); return this; }
  /** Dời gốc đi t dọc theo tia. */
  recast(t) { this.at(t, this.origin); return this; }
  closestPointToPoint(p, out) { return this.at(Math.max(0, _u.subVectors(p, this.origin).dot(this.direction)), out); }
  distanceSqToPoint(p) { return this.closestPointToPoint(p, _ray).distanceToSquared(p); }
  distanceToPoint(p) { return Math.sqrt(this.distanceSqToPoint(p)); }
  /** Bình phương khoảng cách tới đoạn thẳng a b, kèm hai điểm gần nhau nhất nếu đưa chỗ chứa. */
  distanceSqToSegment(a, b, onRay = new Vector3(), onSegment = new Vector3()) {
    return closestBetween(this.origin, this.direction, Infinity, a, _w.subVectors(b, a), onRay, onSegment);
  }
  /** Chỗ tia chạm cầu đầu tiên; tia bắt đầu bên trong thì là chỗ ra. */
  intersectSphere({ center, radius }, out) {
    if (radius < 0) return null;
    const v = _u.subVectors(center, this.origin), along = v.dot(this.direction), half2 = radius * radius - v.lengthSq() + along * along;
    if (half2 < 0) return null;
    const half = Math.sqrt(half2);
    return along + half < 0 ? null : this.at(along - half < 0 ? along + half : along - half, out);
  }
  intersectsSphere({ center, radius }) { return radius >= 0 && this.distanceSqToPoint(center) <= radius * radius; }
  distanceToPlane(plane) {
    const facing = plane.normal.dot(this.direction), start = plane.distanceToPoint(this.origin);
    if (facing === 0) return start === 0 ? 0 : null;
    return -start / facing >= 0 ? -start / facing : null;
  }
  intersectPlane(plane, out) { const t = this.distanceToPlane(plane); return t === null ? null : this.at(t, out); }
  intersectsPlane(plane) { const start = plane.distanceToPoint(this.origin); return start === 0 || plane.normal.dot(this.direction) * start < 0; }
  /** Điểm tia chạm tam giác, null nếu trượt. culled: bỏ qua khi tia tới từ mặt sau. */
  intersectTriangle(a, b, c, culled, out) {
    const ab = _x.subVectors(b, a), ac = _y.subVectors(c, a), n = _z.crossVectors(ab, ac);
    const facing = -this.direction.dot(n);
    if (facing === 0 || (culled && facing < 0)) return null;
    const from = _ray.subVectors(this.origin, a), t = from.dot(n) / facing;
    if (t < 0) return null;
    const turn = from.cross(this.direction); // Cramer: u, v là phần đi dọc hai cạnh
    const u = ac.dot(turn) / facing, v = -ab.dot(turn) / facing;
    return u < 0 || v < 0 || u + v > 1 ? null : this.at(t, out);
  }
}

/** Đoạn thẳng. */
export class Line3 {
  constructor(start = new Vector3(), end = new Vector3()) { this.start = start; this.end = end; }
  set(start, end) { this.start.copy(start); this.end.copy(end); return this; }
  copy(l) { return this.set(l.start, l.end); }
  clone() { return new this.constructor().copy(this); }
  equals(l) { return l.start.equals(this.start) && l.end.equals(this.end); }
  getCenter(out) { return this.at(0.5, out); }
  delta(out) { return out.subVectors(this.end, this.start); }
  distanceSq() { return this.start.distanceToSquared(this.end); }
  distance() { return this.start.distanceTo(this.end); }
  at(t, out) { return out.lerpVectors(this.start, this.end, t); }
  /** Điểm gần nhất nằm ở phần nào của đoạn, 0 là đầu, 1 là cuối. */
  closestPointToPointParameter(point, clamped) {
    const along = this.delta(_x), long = along.lengthSq();
    const t = long === 0 ? 0 : _y.subVectors(point, this.start).dot(along) / long;
    return clamped ? clamp(t, 0, 1) : t;
  }
  closestPointToPoint(point, clamped, out) { return this.at(this.closestPointToPointParameter(point, clamped), out); }
  distanceSqToLine3(line, onThis = new Vector3(), onLine = new Vector3()) {
    return closestBetween(this.start, this.delta(_x), 1, line.start, line.delta(_w), onThis, onLine);
  }
  applyMatrix4(m) { this.start.applyMatrix4(m); this.end.applyMatrix4(m); return this; }
}

export class Triangle {
  constructor(a = new Vector3(), b = new Vector3(), c = new Vector3()) { this.a = a; this.b = b; this.c = c; }
  /** Điểm trên tam giác gần p nhất: chiếu xuống mặt, lọt ra ngoài thì lấy điểm gần nhất trên ba cạnh. */
  closestPointToPoint(p, out) {
    const { a, b, c } = this, ab = _x.subVectors(b, a), ac = _y.subVectors(c, a), ap = _z.subVectors(p, a);
    const d00 = ab.dot(ab), d01 = ab.dot(ac), d11 = ac.dot(ac), d20 = ap.dot(ab), d21 = ap.dot(ac), denom = d00 * d11 - d01 * d01;
    const v = (d11 * d20 - d01 * d21) / denom, w = (d00 * d21 - d01 * d20) / denom;
    if (v >= 0 && w >= 0 && v + w <= 1) return out.copy(a).addScaledVector(ab, v).addScaledVector(ac, w);
    out.copy(a);
    let best = Infinity;
    for (let i = 0; i < 3; i++) {
      const from = i === 0 ? a : i === 1 ? b : c, edge = _x.subVectors(i === 0 ? b : i === 1 ? c : a, from), long = edge.dot(edge);
      const t = long ? Math.max(0, Math.min(1, _y.subVectors(p, from).dot(edge) / long)) : 0;
      const near = _a.copy(from).addScaledVector(edge, t), far = near.distanceToSquared(p);
      if (far < best) { best = far; out.copy(near); }
    }
    return out;
  }
  set(a, b, c) { this.a.copy(a); this.b.copy(b); this.c.copy(c); return this; }
  copy(t) { return this.set(t.a, t.b, t.c); }
  clone() { return new this.constructor().copy(this); }
  equals(t) { return t.a.equals(this.a) && t.b.equals(this.b) && t.c.equals(this.c); }
  setFromPointsAndIndices(points, i, j, k) { return this.set(points[i], points[j], points[k]); }
  setFromAttributeAndIndices(attribute, i, j, k) {
    this.a.fromBufferAttribute(attribute, i); this.b.fromBufferAttribute(attribute, j); this.c.fromBufferAttribute(attribute, k);
    return this;
  }
  getArea() { return _x.subVectors(this.b, this.a).cross(_y.subVectors(this.c, this.a)).length() / 2; }
  getMidpoint(out) { return out.addVectors(this.a, this.b).add(this.c).multiplyScalar(1 / 3); }
  getPlane(out) { return out.setFromCoplanarPoints(this.a, this.b, this.c); }
  getNormal(out) { return Triangle.getNormal(this.a, this.b, this.c, out); }
  getBarycoord(p, out) { return Triangle.getBarycoord(p, this.a, this.b, this.c, out); }
  getInterpolation(p, va, vb, vc, out) { return Triangle.getInterpolation(p, this.a, this.b, this.c, va, vb, vc, out); }
  containsPoint(p) { return Triangle.containsPoint(p, this.a, this.b, this.c); }
  isFrontFacing(direction) { return Triangle.isFrontFacing(this.a, this.b, this.c, direction); }
  intersectsBox(box) { return box.intersectsTriangle(this); }

  /** Pháp tuyến dài 1, tam giác dẹt thì là 0. */
  static getNormal(a, b, c, out) { return out.crossVectors(_x.subVectors(b, a), _y.subVectors(c, a)).normalize(); }
  /** Ba trọng số của p theo a, b, c, cộng lại bằng 1. Tam giác dẹt thì null. */
  static getBarycoord(p, a, b, c, out) {
    const ab = _x.subVectors(b, a), ac = _y.subVectors(c, a), ap = _z.subVectors(p, a);
    const d00 = ab.dot(ab), d01 = ab.dot(ac), d11 = ac.dot(ac), d20 = ap.dot(ab), d21 = ap.dot(ac), denom = d00 * d11 - d01 * d01;
    if (denom === 0) { out.set(0, 0, 0); return null; }
    const k = 1 / denom, v = (d11 * d20 - d01 * d21) * k, w = (d00 * d21 - d01 * d20) * k;
    return out.set(1 - w - v, v, w);
  }
  static containsPoint(p, a, b, c) { return Triangle.getBarycoord(p, a, b, c, _u) !== null && _u.x >= 0 && _u.y >= 0 && _u.x + _u.y <= 1; }
  /** Pha ba giá trị ở ba đỉnh theo chỗ của p. Giá trị là Vector2, 3 hay 4. */
  static getInterpolation(p, a, b, c, va, vb, vc, out) {
    const hit = Triangle.getBarycoord(p, a, b, c, _u);
    out.setScalar(0);
    return hit && out.addScaledVector(va, _u.x).addScaledVector(vb, _u.y).addScaledVector(vc, _u.z);
  }
  static getInterpolatedAttribute(attribute, i, j, k, weights, out) {
    const value = new Vector4(), sum = new Vector4(0, 0, 0, 0);
    sum.addScaledVector(value.fromBufferAttribute(attribute, i), weights.x);
    sum.addScaledVector(value.fromBufferAttribute(attribute, j), weights.y);
    return out.copy(sum.addScaledVector(value.fromBufferAttribute(attribute, k), weights.z));
  }
  static isFrontFacing(a, b, c, direction) { return Triangle.getNormal(a, b, c, _u).dot(direction) < 0; }
}

/** 32 lớp bật tắt: camera, tia và vật phải có chung ít nhất một lớp thì mới thấy nhau. */
export class Layers {
  constructor() { this.mask = 1; }
  set(layer) { this.mask = (1 << layer) >>> 0; }
  enable(layer) { this.mask |= 1 << layer; }
  enableAll() { this.mask = -1; }
  toggle(layer) { this.mask ^= 1 << layer; }
  disable(layer) { this.mask &= ~(1 << layer); }
  disableAll() { this.mask = 0; }
  test(layers) { return (this.mask & layers.mask) !== 0; }
  isEnabled(layer) { return (this.mask & (1 << layer)) !== 0; }
}

/** Tọa độ cầu: phi đo từ trục Y xuống, theta quay quanh trục Y tính từ +Z. */
export class Spherical {
  constructor(radius = 1, phi = 0, theta = 0) { this.set(radius, phi, theta); }
  set(radius, phi, theta) { this.radius = radius; this.phi = phi; this.theta = theta; return this; }
  copy(s) { return this.set(s.radius, s.phi, s.theta); }
  clone() { return new this.constructor().copy(this); }
  /** Không cho phi chạm hai cực, chỗ camera bị lật. */
  makeSafe() { this.phi = clamp(this.phi, 0.000001, Math.PI - 0.000001); return this; }
  setFromVector3(v) { return this.setFromCartesianCoords(v.x, v.y, v.z); }
  setFromCartesianCoords(x, y, z) {
    const r = Math.sqrt(x * x + y * y + z * z);
    return r === 0 ? this.set(0, 0, 0) : this.set(r, Math.acos(clamp(y / r, -1, 1)), Math.atan2(x, z));
  }
}

/** Tọa độ trụ quanh trục Y. */
export class Cylindrical {
  constructor(radius = 1, theta = 0, y = 0) { this.set(radius, theta, y); }
  set(radius, theta, y) { this.radius = radius; this.theta = theta; this.y = y; return this; }
  copy(c) { return this.set(c.radius, c.theta, c.y); }
  clone() { return new this.constructor().copy(this); }
  setFromVector3(v) { return this.setFromCartesianCoords(v.x, v.y, v.z); }
  setFromCartesianCoords(x, y, z) { return this.set(Math.sqrt(x * x + z * z), Math.atan2(x, z), y); }
}

export class Raycaster {
  constructor(origin, direction, near = 0, far = Infinity) { this.ray = new Ray(origin, direction); this.near = near; this.far = far; this.camera = null; this.layers = new Layers(); }
  set(origin, direction) { this.ray.set(origin, direction); }
  /** Tia từ mắt qua một điểm trên màn hình, x và y từ -1 tới 1. */
  setFromCamera({ x, y }, camera) {
    const { origin, direction } = this.ray;
    if (camera.isPerspectiveCamera) {
      origin.setFromMatrixPosition(camera.matrixWorld);
      direction.set(x, y, 0.5).unproject(camera).sub(origin).normalize();
    } else if (camera.isOrthographicCamera) {
      origin.set(x, y, camera.projectionMatrix.elements[14]).unproject(camera);
      direction.set(0, 0, -1).transformDirection(camera.matrixWorld);
    } else throw new Error(`three-compat: Raycaster không dùng được camera ${camera.type}`);
    this.camera = camera;
  }
  intersectObject(object, recursive = true, hits = []) { return this.intersectObjects([object], recursive, hits); }
  intersectObjects(objects, recursive = true, hits = []) {
    const visit = (object) => {
      const stop = object.layers.test(this.layers) && object.raycast(this, hits) === false; // raycast trả false: thôi xét các con
      if (recursive && !stop) object.children.forEach(visit);
    };
    objects.forEach(visit);
    return hits.sort((a, b) => a.distance - b.distance);
  }
}
