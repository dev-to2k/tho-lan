// Toán kiểu three.js: cùng tên, cùng phương thức, cùng kết quả. Chỉ có những gì game dùng.
// Ma trận giữ số double (mảng thường) như three để hai bản ra cùng con số.
import { mat4, clamp, lerp } from '../src/math.js';

const DEG2RAD = Math.PI / 180, RAD2DEG = 180 / Math.PI;

export const MathUtils = {
  DEG2RAD, RAD2DEG, lerp,
  clamp: (x, min, max) => Math.max(min, Math.min(max, x)),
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
};

// ---------- Vector ----------

export class Vector2 {
  constructor(x = 0, y = 0) { this.isVector2 = true; this.x = x; this.y = y; }
  get width() { return this.x; }
  set width(v) { this.x = v; }
  get height() { return this.y; }
  set height(v) { this.y = v; }
  set(x, y) { this.x = x; this.y = y; return this; }
  setScalar(s) { return this.set(s, s); }
  copy(v) { return this.set(v.x, v.y); }
  clone() { return new this.constructor(this.x, this.y); }
  add(v) { return this.set(this.x + v.x, this.y + v.y); }
  sub(v) { return this.set(this.x - v.x, this.y - v.y); }
  multiplyScalar(s) { return this.set(this.x * s, this.y * s); }
  divideScalar(s) { return this.multiplyScalar(1 / s); }
  dot(v) { return this.x * v.x + this.y * v.y; }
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
  angleTo(v) {
    const d = Math.sqrt(this.lengthSq() * v.lengthSq());
    return d === 0 ? Math.PI / 2 : Math.acos(clamp(this.dot(v) / d, -1, 1));
  }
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
  invert() { return this.set(-this._x, -this._y, -this._z, this._w); }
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
    const k = checkOrder(order) === 'XYZ' ? 1 : -1; // hai thứ tự chỉ khác dấu ở z và w
    this._x = s1 * c2 * c3 + c1 * s2 * s3;
    this._y = c1 * s2 * c3 - s1 * c2 * s3;
    this._z = c1 * c2 * s3 + k * s1 * s2 * c3;
    this._w = c1 * c2 * c3 - k * s1 * s2 * s3;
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

function checkOrder(order) {
  if (order !== 'XYZ' && order !== 'YXZ') throw new Error(`three-compat: Euler chưa hỗ trợ thứ tự "${order}"`);
  return order;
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
    if (checkOrder(order) === 'XYZ') {
      this._y = Math.asin(clamp(e[8], -1, 1));
      const free = Math.abs(e[8]) < 0.9999999; // nhìn thẳng dọc trục thì x và z trùng nhau, dồn hết cho x
      this._x = free ? Math.atan2(-e[9], e[10]) : Math.atan2(e[6], e[5]);
      this._z = free ? Math.atan2(-e[4], e[0]) : 0;
    } else {
      this._x = Math.asin(-clamp(e[9], -1, 1));
      const free = Math.abs(e[9]) < 0.9999999;
      this._y = free ? Math.atan2(e[8], e[10]) : Math.atan2(-e[2], e[0]);
      this._z = free ? Math.atan2(e[1], e[5]) : 0;
    }
    this._order = order;
    if (update) this._onChangeCallback();
    return this;
  }
  setFromQuaternion(q, order, update) {
    return this.setFromRotationMatrix(_m.makeRotationFromQuaternion(q), order, update);
  }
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
    if (e[3] || e[7] || e[11] || e[15] !== 1) throw new Error('three-compat: determinant() chỉ dùng cho ma trận không phối cảnh');
    return this.determinantAffine();
  }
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

const ZERO = new Vector3(), ONE = new Vector3(1, 1, 1);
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
  setRGB(r, g, b, colorSpace = 'srgb-linear') {
    this.r = r; this.g = g; this.b = b;
    return colorSpace === 'srgb' ? this.convertSRGBToLinear() : this;
  }
  setHex(hex, colorSpace = 'srgb') {
    return this.setRGB((hex >> 16 & 255) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255, colorSpace);
  }
  setStyle(style) {
    let hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(style)?.[1];
    if (!hex) throw new Error(`three-compat: Color chỉ nhận số hoặc chuỗi #rgb, #rrggbb, không nhận "${style}"`);
    if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
    return this.setHex(parseInt(hex, 16));
  }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  clone() { return new this.constructor(this.r, this.g, this.b); }
  convertSRGBToLinear() { return this.setRGB(toLinear(this.r), toLinear(this.g), toLinear(this.b)); }
  convertLinearToSRGB() { return this.setRGB(toSRGB(this.r), toSRGB(this.g), toSRGB(this.b)); }
  getHex() {
    const byte = (c) => Math.round(clamp(toSRGB(c) * 255, 0, 255));
    return byte(this.r) * 65536 + byte(this.g) * 256 + byte(this.b);
  }
  getHexString() { return this.getHex().toString(16).padStart(6, '0'); }
  add(c) { return this.setRGB(this.r + c.r, this.g + c.g, this.b + c.b); }
  multiply(c) { return this.setRGB(this.r * c.r, this.g * c.g, this.b * c.b); }
  multiplyScalar(s) { return this.setRGB(this.r * s, this.g * s, this.b * s); }
  lerp(c, t) {
    return this.setRGB(this.r + (c.r - this.r) * t, this.g + (c.g - this.g) * t, this.b + (c.b - this.b) * t);
  }
  /** Sắc màu, độ đậm, độ sáng, đều 0..1. */
  getHSL(out, colorSpace = 'srgb-linear') {
    const c = this.clone(), { r, g, b } = colorSpace === 'srgb' ? c.convertLinearToSRGB() : c;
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

// ---------- Khối bao ----------

/** Khung chữ nhật phẳng; mới tạo thì rỗng (min > max). */
export class Box2 {
  constructor(min = new Vector2(Infinity, Infinity), max = new Vector2(-Infinity, -Infinity)) { this.isBox2 = true; this.min = min; this.max = max; }
  copy(b) { this.min.copy(b.min); this.max.copy(b.max); return this; }
  clone() { return new this.constructor().copy(this); }
  expandByPoint({ x, y }) {
    this.min.set(Math.min(this.min.x, x), Math.min(this.min.y, y));
    this.max.set(Math.max(this.max.x, x), Math.max(this.max.y, y));
    return this;
  }
  containsPoint({ x, y }) { return x >= this.min.x && x <= this.max.x && y >= this.min.y && y <= this.max.y; }
}

export class Box3 {
  constructor(min = new Vector3().setScalar(Infinity), max = new Vector3().setScalar(-Infinity)) {
    this.isBox3 = true;
    this.min = min;
    this.max = max;
  }
  set(min, max) { this.min.copy(min); this.max.copy(max); return this; }
  copy(b) { return this.set(b.min, b.max); }
  clone() { return new this.constructor().copy(this); }
  makeEmpty() { this.min.setScalar(Infinity); this.max.setScalar(-Infinity); return this; }
  isEmpty() { return this.max.x < this.min.x || this.max.y < this.min.y || this.max.z < this.min.z; }
  getCenter(out) { return this.isEmpty() ? out.set(0, 0, 0) : out.addVectors(this.min, this.max).multiplyScalar(0.5); }
  getSize(out) { return this.isEmpty() ? out.set(0, 0, 0) : out.subVectors(this.max, this.min); }
  getBoundingSphere(out) {
    if (this.isEmpty()) { out.center.set(0, 0, 0); out.radius = -1; return out; }
    this.getCenter(out.center);
    out.radius = this.min.distanceTo(this.max) / 2;
    return out;
  }
  expandByPoint(p) { this.min.min(p); this.max.max(p); return this; }
  expandByScalar(s) { this.min.addScalar(-s); this.max.addScalar(s); return this; }
  setFromPoints(points) { this.makeEmpty(); for (const p of points) this.expandByPoint(p); return this; }
  union(b) { this.min.min(b.min); this.max.max(b.max); return this; }
  distanceToPoint(p) { return Math.hypot(Math.max(this.min.x - p.x, 0, p.x - this.max.x), Math.max(this.min.y - p.y, 0, p.y - this.max.y), Math.max(this.min.z - p.z, 0, p.z - this.max.z)); }
  containsPoint(p) {
    return p.x >= this.min.x && p.x <= this.max.x && p.y >= this.min.y && p.y <= this.max.y
      && p.z >= this.min.z && p.z <= this.max.z;
  }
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
  /** Hộp bao theo world của vật và mọi con, lấy từ hộp bao của từng lưới. Như three: không cập nhật cha của `object`. */
  setFromObject(object, precise = false) {
    if (precise) throw new Error('three-compat: Box3.setFromObject chưa hỗ trợ precise');
    this.makeEmpty();
    const visit = (node) => {
      node.updateWorldMatrix(false, false);
      if (node.geometry) {
        const owner = node.boundingBox !== undefined ? node : node.geometry;
        if (owner.boundingBox === null) owner.computeBoundingBox();
        this.union(new Box3().copy(owner.boundingBox).applyMatrix4(node.matrixWorld));
      }
      node.children.forEach(visit);
    };
    visit(object);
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
  copy(p) { this.normal.copy(p.normal); this.constant = p.constant; return this; }
  distanceToPoint(p) { return this.normal.dot(p) + this.constant; }
}

/** Sáu mặt của vùng nhìn, thứ tự như three: phải, trái, dưới, trên, xa, gần. */
export class Frustum {
  constructor() { this.planes = Array.from({ length: 6 }, () => new Plane()); }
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
    return this.planes.every((p) => p.distanceToPoint(
      _a.set(p.normal.x > 0 ? max.x : min.x, p.normal.y > 0 ? max.y : min.y, p.normal.z > 0 ? max.z : min.z)) >= 0);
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
  intersectsBox({ min, max }) {
    let near = 0, far = Infinity;
    for (const k of ['x', 'y', 'z']) {
      const o = this.origin[k], d = this.direction[k];
      if (d === 0) { if (o < min[k] || o > max[k]) return false; continue; }
      const a = (min[k] - o) / d, b = (max[k] - o) / d;
      near = Math.max(near, Math.min(a, b));
      far = Math.min(far, Math.max(a, b));
    }
    return near <= far;
  }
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
  closestPointToPoint(point, clamped, out) {
    const along = _x.subVectors(this.end, this.start), t = _y.subVectors(point, this.start).dot(along) / along.lengthSq();
    return out.copy(this.start).addScaledVector(along, clamped ? MathUtils.clamp(t, 0, 1) : t);
  }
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
  getArea() { return _x.subVectors(this.b, this.a).cross(_y.subVectors(this.c, this.a)).length() / 2; }
  /** Pháp tuyến dài 1, tam giác dẹt thì là 0. */
  getNormal(out) { return out.crossVectors(_x.subVectors(this.b, this.a), _y.subVectors(this.c, this.a)).normalize(); }
}

export class Raycaster {
  constructor(origin, direction, near = 0, far = Infinity) { this.ray = new Ray(origin, direction); this.near = near; this.far = far; }
  set(origin, direction) { this.ray.set(origin, direction); }
  intersectObject(object, recursive = true, hits = []) { return this.intersectObjects([object], recursive, hits); }
  intersectObjects(objects, recursive = true, hits = []) {
    for (const object of objects) {
      if (recursive) object.traverse((node) => node.raycast(this, hits));
      else object.raycast(this, hits);
    }
    return hits.sort((a, b) => a.distance - b.distance);
  }
}
