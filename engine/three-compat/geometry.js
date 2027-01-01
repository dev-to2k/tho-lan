// Dữ liệu lưới kiểu three.js: attributes, index, hộp bao, vài khối cơ bản.
import { EventDispatcher } from './events.js';
import { Box3, Matrix4, Sphere, Vector3 } from './math.js';

export const StaticDrawUsage = 35044, DynamicDrawUsage = 35048;
const MAX_INT = { Int8Array: 127, Uint8Array: 255, Uint8ClampedArray: 255, Int16Array: 32767, Uint16Array: 65535, Uint32Array: 4294967295 };

const _v = new Vector3(), _m = new Matrix4();

/** Mảng đỉnh. needsUpdate = true làm version tăng, renderer thấy version mới thì gửi lại lên card đồ họa. */
export class BufferAttribute extends EventDispatcher {
  constructor(array, itemSize, normalized = false) {
    super();
    if (!ArrayBuffer.isView(array)) throw new TypeError('three-compat: BufferAttribute cần typed array');
    this.isBufferAttribute = true;
    this.name = '';
    this.array = array;
    this.itemSize = itemSize;
    this.count = array.length / itemSize;
    this.normalized = normalized;
    this.usage = StaticDrawUsage;
    this.updateRanges = []; // { start, count } tính theo số phần tử mảng; rỗng nghĩa là gửi hết
    this.version = 0;
  }
  set needsUpdate(value) { if (value === true) this.version++; }
  setUsage(usage) { this.usage = usage; return this; }
  addUpdateRange(start, count) { this.updateRanges.push({ start, count }); }
  clearUpdateRanges() { this.updateRanges.length = 0; }

  clone() { return new this.constructor(this.array, this.itemSize).copy(this); }
  copy(source) {
    this.name = source.name;
    this.array = source.array.slice();
    this.itemSize = source.itemSize;
    this.count = source.count;
    this.normalized = source.normalized;
    this.usage = source.usage;
    return this;
  }

  getComponent(i, k) {
    const value = this.array[i * this.itemSize + k];
    return this.normalized ? Math.max(value / this._max, -1) : value;
  }
  setComponent(i, k, value) {
    this.array[i * this.itemSize + k] = this.normalized ? Math.round(value * this._max) : value;
    return this;
  }
  get _max() { return MAX_INT[this.array.constructor.name] ?? 1; }
  getX(i) { return this.getComponent(i, 0); }
  getY(i) { return this.getComponent(i, 1); }
  getZ(i) { return this.getComponent(i, 2); }
  getW(i) { return this.getComponent(i, 3); }
  setX(i, x) { return this.setComponent(i, 0, x); }
  setY(i, y) { return this.setComponent(i, 1, y); }
  setZ(i, z) { return this.setComponent(i, 2, z); }
  setW(i, w) { return this.setComponent(i, 3, w); }
  setXY(i, x, y) { return this.setX(i, x).setY(i, y); }
  setXYZ(i, x, y, z) { return this.setX(i, x).setY(i, y).setZ(i, z); }
  setXYZW(i, x, y, z, w) { return this.setXYZ(i, x, y, z).setW(i, w); }
  applyMatrix4(m) { return this._map((v) => v.applyMatrix4(m)); }
  transformDirection(m) { return this._map((v) => v.transformDirection(m)); }
  /** Đổi từng đỉnh 3 số. */
  _map(fn) {
    for (let i = 0; i < this.count; i++) {
      fn(_v.fromBufferAttribute(this, i));
      this.setXYZ(i, _v.x, _v.y, _v.z);
    }
    return this;
  }
}

/** Mỗi bản sao (instance) dùng một giá trị thay vì mỗi đỉnh. */
export class InstancedBufferAttribute extends BufferAttribute {
  constructor(array, itemSize, normalized = false, meshPerAttribute = 1) {
    super(array, itemSize, normalized);
    this.isInstancedBufferAttribute = true;
    this.meshPerAttribute = meshPerAttribute;
  }
  copy(source) {
    super.copy(source);
    this.meshPerAttribute = source.meshPerAttribute;
    return this;
  }
}

let nextId = 0;

export class BufferGeometry extends EventDispatcher {
  constructor() {
    super();
    this.isBufferGeometry = true;
    this.id = nextId++;
    this.uuid = crypto.randomUUID();
    this.name = '';
    this.type = 'BufferGeometry';
    this.index = null;
    this.attributes = {};
    this.groups = [];
    this.boundingBox = null;
    this.boundingSphere = null;
    this.drawRange = { start: 0, count: Infinity };
    this.userData = {};
  }
  getIndex() { return this.index; }
  setIndex(index) {
    if (Array.isArray(index)) {
      const big = index.some((i) => i >= 65535);
      index = new BufferAttribute(new (big ? Uint32Array : Uint16Array)(index), 1);
    }
    this.index = index;
    return this;
  }
  getAttribute(name) { return this.attributes[name]; }
  setAttribute(name, attribute) { this.attributes[name] = attribute; return this; }
  hasAttribute(name) { return this.attributes[name] !== undefined; }
  deleteAttribute(name) { delete this.attributes[name]; return this; }
  setDrawRange(start, count) { this.drawRange.start = start; this.drawRange.count = count; }

  clone() { return new BufferGeometry().copy(this); }
  copy(source) {
    this.name = source.name;
    this.index = source.index?.clone() ?? null;
    this.attributes = {};
    for (const name in source.attributes) this.setAttribute(name, source.attributes[name].clone());
    this.groups = source.groups.map((g) => ({ ...g }));
    this.boundingBox = source.boundingBox?.clone() ?? null;
    this.boundingSphere = source.boundingSphere?.clone() ?? null;
    this.drawRange = { ...source.drawRange };
    this.userData = source.userData;
    return this;
  }

  applyMatrix4(m) {
    const { position, normal, tangent } = this.attributes;
    if (position) position.applyMatrix4(m).needsUpdate = true;
    if (normal) {
      // pháp tuyến đổi theo nghịch đảo chuyển vị để vẫn vuông góc khi scale lệch
      const n = _m.copy(m).setPosition(0, 0, 0).invert().transpose();
      normal.transformDirection(n).needsUpdate = true;
    }
    if (tangent) tangent.transformDirection(m).needsUpdate = true;
    if (this.boundingBox) this.computeBoundingBox();
    if (this.boundingSphere) this.computeBoundingSphere();
    return this;
  }
  rotateX(a) { return this.applyMatrix4(new Matrix4().makeRotationX(a)); }
  rotateY(a) { return this.applyMatrix4(new Matrix4().makeRotationY(a)); }
  rotateZ(a) { return this.applyMatrix4(new Matrix4().makeRotationZ(a)); }
  translate(x, y, z) { return this.applyMatrix4(new Matrix4().makeTranslation(x, y, z)); }
  scale(x, y, z) { return this.applyMatrix4(new Matrix4().makeScale(x, y, z)); }

  computeBoundingBox() {
    this.boundingBox ??= new Box3();
    if (this.attributes.position) this.boundingBox.setFromBufferAttribute(this.attributes.position);
    else this.boundingBox.makeEmpty();
  }
  computeBoundingSphere() {
    this.boundingSphere ??= new Sphere();
    const { position } = this.attributes;
    if (!position) return;
    const { center } = this.boundingSphere;
    new Box3().setFromBufferAttribute(position).getCenter(center);
    let farthest = 0;
    for (let i = 0; i < position.count; i++) farthest = Math.max(farthest, center.distanceToSquared(_v.fromBufferAttribute(position, i)));
    this.boundingSphere.radius = Math.sqrt(farthest);
  }
  /** Báo renderer giải phóng bộ đệm trên card đồ họa. */
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
}

/**
 * Lưới đỉnh (cols + 1) x (rows + 1). vertex(ix, iy) trả [vị trí, pháp tuyến, uv].
 * quad(iy, a, b, c, d) trả danh sách chỉ số tam giác của một ô; a b là cạnh trái (trên, dưới), d c là cạnh phải.
 */
function fillGrid(geometry, cols, rows, vertex, quad) {
  const positions = [], normals = [], uvs = [], indices = [], w = cols + 1;
  for (let iy = 0; iy <= rows; iy++) {
    for (let ix = 0; ix <= cols; ix++) {
      const [p, n, uv] = vertex(ix, iy);
      positions.push(...p); normals.push(...n); uvs.push(...uv);
      if (ix < cols && iy < rows) {
        const a = iy * w + ix;
        indices.push(...quad(iy, a, a + w, a + w + 1, a + 1));
      }
    }
  }
  geometry.setIndex(indices);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
}

/** Mặt phẳng đứng trong XY, pháp tuyến +Z. */
export class PlaneGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, cols = 1, rows = 1) {
    super();
    this.type = 'PlaneGeometry';
    fillGrid(this, cols, rows, (ix, iy) => [
      [ix * (width / cols) - width / 2, -(iy * (height / rows) - height / 2), 0], [0, 0, 1], [ix / cols, 1 - iy / rows],
    ], (iy, a, b, c, d) => [a, b, d, b, c, d]);
  }
}

/** Quả cầu kinh vĩ; hai đầu cực chỉ có một tam giác mỗi ô và uv lệch nửa ô. */
export class SphereGeometry extends BufferGeometry {
  constructor(radius = 1, cols = 32, rows = 16, ...partial) {
    super();
    if (partial.length) throw new Error('three-compat: SphereGeometry chưa hỗ trợ cầu khuyết');
    this.type = 'SphereGeometry';
    fillGrid(this, cols, rows, (ix, iy) => {
      const u = ix / cols, v = iy / rows, phi = u * Math.PI * 2;
      const y = radius * Math.cos(v * Math.PI), ring = Math.sqrt(radius * radius - y * y);
      const p = new Vector3(-ring * Math.cos(phi), y, ring * Math.sin(phi));
      const shift = iy === 0 ? 0.5 / cols : iy === rows ? -0.5 / cols : 0;
      return [p.toArray(), p.normalize().toArray(), [u + shift, 1 - v]];
    }, (iy, a, b, c, d) => [...(iy > 0 ? [d, a, c] : []), ...(iy < rows - 1 ? [a, b, c] : [])]);
  }
}

/** Lưới lặp instanceCount lần; thuộc tính InstancedBufferAttribute đổi theo từng bản. */
export class InstancedBufferGeometry extends BufferGeometry {
  constructor() {
    super();
    this.isInstancedBufferGeometry = true;
    this.type = 'InstancedBufferGeometry';
    this.instanceCount = Infinity;
  }
  clone() { return new InstancedBufferGeometry().copy(this); }
  copy(source) {
    super.copy(source);
    this.instanceCount = source.instanceCount;
    return this;
  }
}

const T = (1 + Math.sqrt(5)) / 2;
const ICO_POINTS = [[-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0], [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T], [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1]];
const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

/** Khối 20 mặt, mỗi cạnh chia detail + 1 đoạn rồi đẩy ra mặt cầu. Không có index, như three. */
export class IcosahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) {
    super();
    if (!(detail >= 1)) throw new Error('three-compat: IcosahedronGeometry cần detail từ 1 trở lên');
    this.type = 'IcosahedronGeometry';
    const positions = [], normals = [], uvs = [];
    for (const face of ICO_FACES) {
      const [a, b, c] = face.map((i) => new Vector3(...ICO_POINTS[i]));
      for (const triangle of splitTriangle(a, b, c, detail + 1)) {
        for (const p of triangle) {
          p.normalize().multiplyScalar(radius);
          positions.push(p.x, p.y, p.z);
          normals.push(...p.clone().normalize().toArray());
        }
        uvs.push(...sphereUVs(triangle));
      }
    }
    this.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    this.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
    this.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  }
}

/** Chia tam giác thành n hàng từ cạnh ab lên đỉnh c; hàng i có 2(n - i) - 1 tam giác nhỏ. */
function splitTriangle(a, b, c, n) {
  const point = (i, j) => {
    const left = a.clone().lerp(c, i / n);
    return i === n ? left : left.lerp(b.clone().lerp(c, i / n), j / (n - i));
  };
  const out = [];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < n - i; k++) {
      out.push([point(i, k + 1), point(i + 1, k), point(i, k)]);
      if (k < n - i - 1) out.push([point(i, k + 1), point(i + 1, k + 1), point(i + 1, k)]);
    }
  }
  return out;
}

/** uv kinh vĩ cho một tam giác; đỉnh ở cực lấy kinh độ tâm tam giác, tam giác vắt qua mép 0/1 thì dời về một phía. */
function sphereUVs(triangle) {
  const angle = (p) => Math.atan2(p.z, -p.x), toU = (radians) => radians / 2 / Math.PI + 0.5;
  const middle = angle(triangle[0].clone().add(triangle[1]).add(triangle[2]));
  const us = triangle.map((p) => {
    if (p.x === 0 && p.z === 0) return toU(middle);
    const u = toU(angle(p));
    return u === 1 && middle < 0 ? 0 : u;
  });
  const onSeam = Math.max(...us) > 0.9 && Math.min(...us) < 0.1;
  return triangle.flatMap((p, i) => [
    onSeam && us[i] < 0.2 ? us[i] + 1 : us[i],
    1 - (Math.atan2(-p.y, Math.sqrt(p.x * p.x + p.z * p.z)) / Math.PI + 0.5),
  ]);
}
