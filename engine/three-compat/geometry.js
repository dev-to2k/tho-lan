// Dữ liệu lưới kiểu three.js: attributes, index, hộp bao, vài khối cơ bản.
import { EventDispatcher } from './events.js';
import { Box3, MathUtils, Matrix3, Matrix4, Sphere, Vector2, Vector3 } from './math.js';

export const StaticDrawUsage = 35044, DynamicDrawUsage = 35048;

const _v = new Vector3(), _v2 = new Vector2(), _m = new Matrix4();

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

  /** Chép nguyên phần tử thứ `from` của bộ khác sang chỗ `to`. */
  copyAt(to, source, from) {
    for (let k = 0; k < this.itemSize; k++) this.array[to * this.itemSize + k] = source.array[from * source.itemSize + k];
    return this;
  }
  getComponent(i, k) {
    const value = this.array[i * this.itemSize + k];
    return this.normalized ? MathUtils.denormalize(value, this.array) : value;
  }
  setComponent(i, k, value) {
    this.array[i * this.itemSize + k] = this.normalized ? MathUtils.normalize(value, this.array) : value;
    return this;
  }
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
  /** Ghi thẳng dãy số vào mảng, từ ô thứ offset. */
  set(values, offset = 0) { this.array.set(values, offset); return this; }
  copyArray(values) { return this.set(values); }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
  /** Bộ 2 số (uv) thì có cả tịnh tiến. */
  applyMatrix3(m) {
    if (this.itemSize === 3) return this._map((v) => v.applyMatrix3(m));
    for (let i = 0; i < this.count && this.itemSize === 2; i++) {
      _v2.fromBufferAttribute(this, i).applyMatrix3(m);
      this.setXY(i, _v2.x, _v2.y);
    }
    return this;
  }
  applyNormalMatrix(m) { return this._map((v) => v.applyNormalMatrix(m)); }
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

/** Các lớp nhận mảng thường rồi tự đổi ra đúng kiểu số. */
const from = (Type) => class extends BufferAttribute {
  constructor(source, itemSize, normalized) { super(new Type(source), itemSize, normalized); }
};
export const Float32BufferAttribute = /* @__PURE__ */ from(Float32Array);
export const Int8BufferAttribute = /* @__PURE__ */ from(Int8Array);
export const Uint8BufferAttribute = /* @__PURE__ */ from(Uint8Array);
export const Uint8ClampedBufferAttribute = /* @__PURE__ */ from(Uint8ClampedArray);
export const Int16BufferAttribute = /* @__PURE__ */ from(Int16Array);
export const Uint16BufferAttribute = /* @__PURE__ */ from(Uint16Array);
export const Int32BufferAttribute = /* @__PURE__ */ from(Int32Array);
export const Uint32BufferAttribute = /* @__PURE__ */ from(Uint32Array);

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
      index = new (index.some((i) => i >= 65535) ? Uint32BufferAttribute : Uint16BufferAttribute)(index, 1);
    }
    this.index = index;
    return this;
  }
  getAttribute(name) { return this.attributes[name]; }
  setAttribute(name, attribute) { this.attributes[name] = attribute; return this; }
  hasAttribute(name) { return this.attributes[name] !== undefined; }
  deleteAttribute(name) { delete this.attributes[name]; return this; }
  /** Chia lưới thành từng đoạn theo vật liệu. */
  addGroup(start, count, materialIndex = 0) { this.groups.push({ start, count, materialIndex }); }
  clearGroups() { this.groups = []; }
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

  /** Bản sao mà mỗi tam giác có đủ ba đỉnh riêng. */
  toNonIndexed() {
    if (!this.index) return this;
    const out = new BufferGeometry(), { index } = this;
    for (const [name, source] of Object.entries(this.attributes)) {
      const { itemSize, normalized } = source, array = new source.array.constructor(index.count * itemSize);
      for (let i = 0; i < index.count; i++) {
        const from = index.getX(i) * itemSize;
        array.set(source.array.subarray(from, from + itemSize), i * itemSize);
      }
      out.setAttribute(name, new BufferAttribute(array, itemSize, normalized));
    }
    out.groups = this.groups.map((g) => ({ ...g }));
    return out;
  }

  applyMatrix4(m) {
    const { position, normal, tangent } = this.attributes;
    if (position) position.applyMatrix4(m).needsUpdate = true;
    if (normal) normal.applyNormalMatrix(new Matrix3().getNormalMatrix(m)).needsUpdate = true;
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

  applyQuaternion(q) { return this.applyMatrix4(new Matrix4().makeRotationFromQuaternion(q)); }
  /** Xoay lưới cho mặt +Z nhìn về điểm này. */
  lookAt(point) { return this.applyMatrix4(new Matrix4().lookAt(point, new Vector3(), new Vector3(0, 1, 0))); }
  /** Dời lưới cho tâm hộp bao về gốc. */
  center() {
    this.computeBoundingBox();
    const { x, y, z } = this.boundingBox.getCenter(_v);
    return this.translate(-x, -y, -z);
  }
  /** Đỉnh lấy từ danh sách Vector2 hay Vector3. Đã có sẵn bộ đỉnh thì ghi đè lên, không nới thêm. */
  setFromPoints(points) {
    const { position } = this.attributes;
    if (!position) return this.setAttribute('position', new Float32BufferAttribute(points.flatMap(({ x, y, z = 0 }) => [x, y, z]), 3));
    if (points.length > position.count) console.warn('three-compat: setFromPoints nhiều điểm hơn bộ đỉnh đang có, phần thừa bị bỏ');
    points.slice(0, position.count).forEach(({ x, y, z = 0 }, i) => position.setXYZ(i, x, y, z));
    position.needsUpdate = true;
    return this;
  }
  normalizeNormals() { this.attributes.normal._map((v) => v.normalize()); }
  /** Tiếp tuyến đỉnh cho normal map: hướng uv.x tăng, chỉnh cho vuông góc pháp tuyến; w là chiều của uv.y. */
  computeTangents() {
    const { index, attributes: { position, normal, uv } } = this;
    if (!index || !position || !normal || !uv) throw new Error('three-compat: computeTangents cần index, position, normal và uv');
    const along = new Map(); // đỉnh → [hướng uv.x, hướng uv.y] cộng dồn của các tam giác chung đỉnh
    for (const { start, count } of this.groups.length ? this.groups : [{ start: 0, count: index.count }]) {
      for (let i = start; i < Math.min(index.count, start + count); i += 3) {
        const ids = [0, 1, 2].map((k) => index.getX(i + k));
        const [a, b, c] = ids.map((id) => new Vector3().fromBufferAttribute(position, id));
        const [ta, tb, tc] = ids.map((id) => new Vector2().fromBufferAttribute(uv, id));
        for (const id of ids) if (!along.has(id)) along.set(id, [new Vector3(), new Vector3()]);
        b.sub(a); c.sub(a); tb.sub(ta); tc.sub(ta);
        const k = 1 / tb.cross(tc);
        if (!Number.isFinite(k)) continue; // uv dẹt, không có hướng
        for (const id of ids) {
          along.get(id)[0].addScaledVector(b, tc.y * k).addScaledVector(c, -tb.y * k);
          along.get(id)[1].addScaledVector(c, tb.x * k).addScaledVector(b, -tc.x * k);
        }
      }
    }
    if (this.attributes.tangent?.count !== position.count) this.setAttribute('tangent', new BufferAttribute(new Float32Array(position.count * 4), 4));
    for (const [id, [u, v]] of along) {
      const n = new Vector3().fromBufferAttribute(normal, id), tangent = u.clone().addScaledVector(n, -n.dot(u)).normalize();
      if (tangent.lengthSq() === 0) tangent.crossVectors(n, Math.abs(n.x) < 0.9 ? _v.set(1, 0, 0) : _v.set(0, 1, 0)).normalize();
      this.attributes.tangent.setXYZW(id, tangent.x, tangent.y, tangent.z, n.cross(u).dot(v) < 0 ? -1 : 1);
    }
  }

  /** Pháp tuyến đỉnh: cộng pháp tuyến các mặt chung đỉnh, mặt lớn nặng hơn. Không có index thì mỗi mặt phẳng lì. */
  computeVertexNormals() {
    const { position } = this.attributes;
    if (!position) return;
    const sums = Array.from({ length: position.count }, () => new Vector3()), { index } = this;
    for (let i = 0, n = index?.count ?? position.count; i < n; i += 3) {
      const ids = [i, i + 1, i + 2].map((k) => (index ? index.getX(k) : k));
      const [a, b, c] = ids.map((k) => new Vector3().fromBufferAttribute(position, k));
      const face = b.sub(a).cross(c.sub(a));
      for (const k of ids) sums[k].add(face);
    }
    if (this.attributes.normal?.count !== position.count) this.setAttribute('normal', new BufferAttribute(new Float32Array(position.count * 3), 3));
    const { normal } = this.attributes;
    sums.forEach((v, i) => { v.normalize(); normal.setXYZ(i, v.x, v.y, v.z); });
    normal.needsUpdate = true;
  }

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
    this.parameters = { width, height, widthSegments: cols, heightSegments: rows };
    fillGrid(this, cols, rows, (ix, iy) => [
      [ix * (width / cols) - width / 2, -(iy * (height / rows) - height / 2), 0], [0, 0, 1], [ix / cols, 1 - iy / rows],
    ], (iy, a, b, c, d) => [a, b, d, b, c, d]);
  }
}

/** Ghép nhiều lưới ô thành một hình; mỗi phần là [cols, rows, vertex, quad] như fillGrid. */
function fillParts(geometry, parts) {
  const all = { position: [], normal: [], uv: [] }, indices = [];
  for (const part of parts) {
    const grid = new BufferGeometry(), base = all.position.length / 3;
    fillGrid(grid, ...part);
    for (const name in all) for (const value of grid.attributes[name].array) all[name].push(value);
    for (const i of grid.index.array) indices.push(base + i);
  }
  geometry.setIndex(indices);
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) geometry.setAttribute(name, new Float32BufferAttribute(all[name], size));
}
const SQUARE = (iy, a, b, c, d) => [a, b, d, b, c, d];

/** Ống đứng theo trục Y, có hai nắp trừ khi open. Một đầu bán kính 0 là hình nón. */
export class CylinderGeometry extends BufferGeometry {
  constructor(top = 1, bottom = 1, height = 1, cols = 32, rows = 1, open = false, from = 0, turn = Math.PI * 2) {
    super();
    this.type = 'CylinderGeometry';
    const lean = (bottom - top) / height, half = height / 2;
    const around = (ix) => { const angle = from + ix / cols * turn; return [Math.sin(angle), Math.cos(angle)]; };
    const wall = [cols, rows, (ix, iy) => {
      const [x, z] = around(ix), v = iy / rows, r = top + (bottom - top) * v;
      return [[r * x, half - v * height, r * z], new Vector3(x, lean, z).normalize().toArray(), [ix / cols, 1 - v]];
    }, (iy, a, b, c, d) => [...(top > 0 || iy > 0 ? [a, b, d] : []), ...(bottom > 0 || iy < rows - 1 ? [b, c, d] : [])]];
    // nắp là hai hàng đỉnh: tâm và vành
    const cap = (side, radius) => [cols, 1, (ix, iy) => {
      const [x, z] = around(ix), r = iy * radius;
      return [[r * x, half * side, r * z], [0, side, 0], [0.5 + iy * z * 0.5, 0.5 + iy * x * side * 0.5]];
    }, (iy, a, b, c) => (side < 0 ? [c, b, a] : [b, c, a])];
    fillParts(this, [wall, ...(!open && top > 0 ? [cap(1, top)] : []), ...(!open && bottom > 0 ? [cap(-1, bottom)] : [])]);
  }
}

export class ConeGeometry extends CylinderGeometry {
  constructor(radius = 1, height = 1, cols = 32, rows = 1, open = false, ...partial) {
    super(0, radius, height, cols, rows, open, ...partial);
    this.type = 'ConeGeometry';
  }
}

export class BoxGeometry extends BufferGeometry {
  constructor(width = 1, height = 1, depth = 1, nx = 1, ny = 1, nz = 1) {
    super();
    this.type = 'BoxGeometry';
    const x = [width / 2, 0, 0], y = [0, height / 2, 0], z = [0, 0, depth / 2], minus = (v) => v.map((n) => -n);
    // mỗi mặt: hướng ra ngoài, hướng sang phải và hướng xuống khi nhìn thẳng vào nó, số ô ngang và dọc
    const faces = [[x, minus(z), minus(y), nz, ny], [minus(x), z, minus(y), nz, ny], [y, x, z, nx, nz], [minus(y), x, minus(z), nx, nz], [z, x, minus(y), nx, ny], [minus(z), minus(x), minus(y), nx, ny]];
    fillParts(this, faces.map(([out, right, down, cols, rows]) => [cols, rows, (ix, iy) => [
      out.map((n, k) => n + right[k] * (ix / cols * 2 - 1) + down[k] * (iy / rows * 2 - 1)), out.map(Math.sign), [ix / cols, 1 - iy / rows],
    ], SQUARE]));
  }
}

/** Viên nhộng đứng theo trục Y: height là phần thân, chưa kể hai chỏm. */
export class CapsuleGeometry extends BufferGeometry {
  constructor(radius = 1, height = 1, caps = 4, cols = 8, rows = 1) {
    super();
    this.type = 'CapsuleGeometry';
    const last = caps * 2 + rows, arc = Math.PI / 2 * radius, length = arc * 2 + height;
    fillGrid(this, cols, last, (ix, iy) => {
      // bend: góc trên chỏm (-90 độ ở đáy, 0 ở thân, 90 ở đỉnh); along: đã đi được bao nhiêu phần thân
      const bend = (Math.min(iy / caps - 1, 0) + Math.max((iy - caps - rows) / caps, 0)) * Math.PI / 2;
      const along = Math.min(Math.max((iy - caps) / rows, 0), 1), angle = ix / cols * Math.PI * 2;
      const n = [-Math.cos(bend) * Math.cos(angle), Math.sin(bend), Math.cos(bend) * Math.sin(angle)];
      const shift = iy === 0 ? -0.5 / cols : iy === last ? 0.5 / cols : 0;
      return [[n[0] * radius, n[1] * radius + (along - 0.5) * height, n[2] * radius], n, [ix / cols + shift, (arc + bend * radius + along * height) / length]];
    }, (iy, a, b, c, d) => [a, d, b, d, c, b]);
  }
}

/** Vòng xuyến nằm trong mặt XY. */
export class TorusGeometry extends BufferGeometry {
  constructor(radius = 1, tube = 0.4, rows = 12, cols = 48, arc = Math.PI * 2, from = 0, turn = Math.PI * 2) {
    super();
    this.type = 'TorusGeometry';
    fillGrid(this, cols, rows, (ix, iy) => {
      const u = ix / cols * arc, v = from + iy / rows * turn, n = [Math.cos(v) * Math.cos(u), Math.cos(v) * Math.sin(u), Math.sin(v)];
      return [[radius * Math.cos(u) + tube * n[0], radius * Math.sin(u) + tube * n[1], tube * n[2]], n, [ix / cols, iy / rows]];
    }, (iy, a, b, c, d) => [b, a, c, a, d, c]);
  }
}

/** Quả cầu kinh vĩ; hai đầu cực chỉ có một tam giác mỗi ô và uv lệch nửa ô. */
export class SphereGeometry extends BufferGeometry {
  constructor(radius = 1, cols = 32, rows = 16, from = 0, turn = Math.PI * 2, top = 0, drop = Math.PI) {
    super();
    const isTop = (iy) => iy === 0 && top === 0, isBottom = (iy) => iy === rows && top + drop >= Math.PI; // hàng nằm đúng ở cực
    this.type = 'SphereGeometry';
    fillGrid(this, cols, rows, (ix, iy) => {
      const u = ix / cols, v = iy / rows, phi = from + u * turn;
      const y = radius * Math.cos(top + v * drop), ring = Math.sqrt(radius * radius - y * y);
      const p = new Vector3(-ring * Math.cos(phi), y, ring * Math.sin(phi));
      const shift = isTop(iy) ? 0.5 / cols : isBottom(iy) ? -0.5 / cols : 0;
      return [p.toArray(), p.normalize().toArray(), [u + shift, 1 - v]];
    }, (iy, a, b, c, d) => [...(isTop(iy) ? [] : [d, a, c]), ...(isBottom(iy + 1) ? [] : [a, b, c])]);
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

/** Khối nhiều mặt: mỗi cạnh chia detail + 1 đoạn rồi đẩy ra mặt cầu. detail 0 thì mặt phẳng, từ 1 thì bóng cong. Không có index, như three. */
function fillSolid(geometry, points, faces, radius, detail) {
  const positions = [], normals = [], uvs = [];
  for (const face of faces) {
    const [a, b, c] = face.map((i) => new Vector3(...points[i]));
    for (const triangle of splitTriangle(a, b, c, detail + 1)) {
      for (const p of triangle) {
        p.normalize().multiplyScalar(radius);
        positions.push(p.x, p.y, p.z);
        normals.push(...p.clone().normalize().toArray());
      }
      uvs.push(...sphereUVs(triangle));
    }
  }
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  if (detail === 0) geometry.computeVertexNormals();
}

export class IcosahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) {
    super();
    this.type = 'IcosahedronGeometry';
    fillSolid(this, ICO_POINTS, ICO_FACES, radius, detail);
  }
}

export class OctahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) {
    super();
    this.type = 'OctahedronGeometry';
    fillSolid(this, [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]],
      [[0, 2, 4], [0, 4, 3], [0, 3, 5], [0, 5, 2], [1, 2, 5], [1, 5, 3], [1, 3, 4], [1, 4, 2]], radius, detail);
  }
}

export class TetrahedronGeometry extends BufferGeometry {
  constructor(radius = 1, detail = 0) {
    super();
    this.type = 'TetrahedronGeometry';
    fillSolid(this, [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]], [[2, 1, 0], [0, 3, 2], [1, 3, 0], [2, 3, 1]], radius, detail);
  }
}

/** Vành khăn nằm trong mặt XY. */
export class RingGeometry extends BufferGeometry {
  constructor(inner = 0.5, outer = 1, cols = 32, rows = 1, from = 0, turn = Math.PI * 2) {
    super();
    this.type = 'RingGeometry';
    fillGrid(this, cols, rows, (ix, iy) => {
      const angle = from + ix / cols * turn, r = inner + (outer - inner) * iy / rows, x = r * Math.cos(angle), y = r * Math.sin(angle);
      return [[x, y, 0], [0, 0, 1], [(x / outer + 1) / 2, (y / outer + 1) / 2]];
    }, SQUARE);
  }
}

/** Hình quạt hoặc hình tròn: đỉnh 0 là tâm. */
export class CircleGeometry extends BufferGeometry {
  constructor(radius = 1, cols = 32, from = 0, turn = Math.PI * 2) {
    super();
    this.type = 'CircleGeometry';
    const rim = Array.from({ length: cols + 1 }, (_, i) => from + i / cols * turn).map((angle) => [Math.cos(angle), Math.sin(angle)]), points = [[0, 0], ...rim];
    this.setIndex(rim.slice(1).flatMap((_, i) => [i + 1, i + 2, 0]));
    this.setAttribute('position', new Float32BufferAttribute(points.flatMap(([x, y]) => [x * radius, y * radius, 0]), 3));
    this.setAttribute('normal', new Float32BufferAttribute(points.flatMap(() => [0, 0, 1]), 3));
    this.setAttribute('uv', new Float32BufferAttribute(points.flatMap(([x, y]) => [(x + 1) / 2, (y + 1) / 2]), 2));
  }
}

/** Xoay một đường gấp khúc (các Vector2) quanh trục Y: chai, chum, phao. */
export class LatheGeometry extends BufferGeometry {
  constructor(points, cols = 12, from = 0, turn = Math.PI * 2) {
    super();
    this.type = 'LatheGeometry';
    const last = points.length - 1, sides = points.slice(1).map((p, i) => [p.y - points[i].y, points[i].x - p.x]); // vuông góc với từng đoạn
    const lean = points.map((_, i) => {
      const [x, y] = [0, 1].map((k) => (sides[i - 1]?.[k] ?? 0) + (sides[i]?.[k] ?? 0)), length = Math.hypot(x, y) || 1;
      return [x / length, y / length];
    });
    // three xếp đỉnh theo từng cột nên "hàng" của fillGrid ở đây là một lát xoay
    fillGrid(this, last, cols, (iy, ix) => {
      const angle = from + ix / cols * turn, sin = Math.sin(angle), cos = Math.cos(angle), { x, y } = points[iy], [nx, ny] = lean[iy];
      return [[x * sin, y, x * cos], [nx * sin, ny, nx * cos], [ix / cols, iy / last]];
    }, (ix, a, b, c, d) => [a, b, d, c, d, b]);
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
