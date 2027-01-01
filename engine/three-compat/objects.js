// Cây cảnh kiểu three.js: vật thể, lưới, camera, đèn. Chỉ là dữ liệu, không gọi WebGL.
import { EventDispatcher } from './events.js';
import { BufferGeometry, InstancedBufferAttribute, PlaneGeometry } from './geometry.js';
import {
  Box3, Color, Euler, Frustum, Layers, MathUtils, Matrix4, Quaternion, Ray, Sphere, Triangle, Vector2, Vector3,
} from './math.js';

const _m = new Matrix4(), _q = new Quaternion(), _v = new Vector3(), _s = new Vector3();
const IDENTITY = new Matrix4();
const AXIS_X = new Vector3(1, 0, 0), AXIS_Y = new Vector3(0, 1, 0), AXIS_Z = new Vector3(0, 0, 1);

let nextId = 0;
const uuid = () => crypto.randomUUID();

export class Object3D extends EventDispatcher {
  constructor() {
    super();
    this.isObject3D = true;
    this.id = nextId++;
    this.uuid = uuid();
    this.name = '';
    this.type = 'Object3D';
    this.parent = null;
    this.children = [];
    this.up = Object3D.DEFAULT_UP.clone();

    // rotation và quaternion là hai cách nhìn của cùng một góc xoay, đổi bên này thì bên kia đổi theo.
    const rotation = new Euler(), quaternion = new Quaternion();
    rotation._onChange(() => quaternion.setFromEuler(rotation, false));
    quaternion._onChange(() => rotation.setFromQuaternion(quaternion, undefined, false));
    // Không cho gán đè (object.position = ...): như three, phải dùng .set hoặc .copy.
    for (const [key, value] of Object.entries({ position: new Vector3(), rotation, quaternion, scale: new Vector3(1, 1, 1) })) {
      Object.defineProperty(this, key, { value, enumerable: true });
    }

    this.matrix = new Matrix4();
    this.matrixWorld = new Matrix4();
    this.matrixAutoUpdate = Object3D.DEFAULT_MATRIX_AUTO_UPDATE;
    this.matrixWorldAutoUpdate = Object3D.DEFAULT_MATRIX_WORLD_AUTO_UPDATE;
    this.layers = new Layers();
    this.pivot = null; // điểm đứng yên khi xoay và phóng to, trong hệ của vật
    this.matrixWorldNeedsUpdate = false;
    this.visible = true;
    this.castShadow = false;
    this.receiveShadow = false;
    this.frustumCulled = true;
    this.renderOrder = 0;
    this.animations = [];
    this.userData = {};
  }

  onBeforeRender() {}
  onBeforeShadow() {}
  onAfterShadow() {}
  onAfterRender() {}
  raycast() {}

  add(...objects) {
    for (const object of objects) {
      if (!object?.isObject3D || object === this) throw new Error('three-compat: add() cần một Object3D khác chính nó');
      object.removeFromParent();
      object.parent = this;
      this.children.push(object);
      object.dispatchEvent({ type: 'added' });
      this.dispatchEvent({ type: 'childadded', child: object });
    }
    return this;
  }
  /** Nhận vật làm con mà vật vẫn đứng nguyên chỗ cũ trong cảnh. */
  attach(object) {
    this.updateWorldMatrix(true, false);
    const move = this.matrixWorld.clone().invert();
    if (object.parent) {
      object.parent.updateWorldMatrix(true, false);
      move.multiply(object.parent.matrixWorld);
    }
    object.applyMatrix4(move);
    this.add(object);
    object.updateWorldMatrix(false, true);
    return this;
  }
  remove(...objects) {
    for (const object of objects) {
      const i = this.children.indexOf(object);
      if (i < 0) continue;
      this.children.splice(i, 1);
      object.parent = null;
      object.dispatchEvent({ type: 'removed' });
      this.dispatchEvent({ type: 'childremoved', child: object });
    }
    return this;
  }
  removeFromParent() { this.parent?.remove(this); return this; }
  clear() { return this.remove(...this.children); }

  getObjectById(id) { return this.getObjectByProperty('id', id); }
  getObjectByName(name) { return this.getObjectByProperty('name', name); }
  getObjectByProperty(key, value) {
    if (this[key] === value) return this;
    for (const child of this.children) {
      const hit = child.getObjectByProperty(key, value);
      if (hit) return hit;
    }
    return undefined;
  }
  getObjectsByProperty(key, value, found = []) {
    this.traverse((node) => { if (node[key] === value) found.push(node); });
    return found;
  }
  traverse(fn) {
    fn(this);
    // đọc length mỗi vòng để chịu được việc thêm bớt con trong lúc duyệt
    for (let i = 0; i < this.children.length; i++) this.children[i].traverse(fn);
  }
  traverseVisible(fn) {
    if (!this.visible) return;
    fn(this);
    for (let i = 0; i < this.children.length; i++) this.children[i].traverseVisible(fn);
  }

  traverseAncestors(fn) { for (let node = this.parent; node; node = node.parent) fn(node); }
  /** Lớp con có cách riêng để tự xét mình có trong tầm nhìn không thì viết đè. */
  intersectsFrustum() { return true; }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }

  applyQuaternion(q) { this.quaternion.premultiply(q); return this; }
  setRotationFromAxisAngle(axis, angle) { this.quaternion.setFromAxisAngle(axis, angle); }
  setRotationFromEuler(euler) { this.quaternion.setFromEuler(euler); }
  setRotationFromMatrix(m) { this.quaternion.setFromRotationMatrix(m); }
  setRotationFromQuaternion(q) { this.quaternion.copy(q); }
  rotateOnWorldAxis(axis, angle) { return this.applyQuaternion(_q.setFromAxisAngle(axis, angle)); }
  /** Đi dọc một trục của chính vật. */
  translateOnAxis(axis, distance) { this.position.addScaledVector(_v.copy(axis).applyQuaternion(this.quaternion), distance); return this; }
  translateX(distance) { return this.translateOnAxis(AXIS_X, distance); }
  translateY(distance) { return this.translateOnAxis(AXIS_Y, distance); }
  translateZ(distance) { return this.translateOnAxis(AXIS_Z, distance); }
  rotateOnAxis(axis, angle) { this.quaternion.multiply(_q.setFromAxisAngle(axis, angle)); return this; }
  rotateX(angle) { return this.rotateOnAxis(AXIS_X, angle); }
  rotateY(angle) { return this.rotateOnAxis(AXIS_Y, angle); }
  rotateZ(angle) { return this.rotateOnAxis(AXIS_Z, angle); }
  applyMatrix4(m) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    this.matrix.premultiply(m).decompose(this.position, this.quaternion, this.scale);
    if (this.pivot) this.position.copy(this.pivot).applyMatrix4(this.matrix).sub(this.pivot);
  }

  /** Vật thường quay mặt +Z về đích, camera và đèn quay -Z. */
  lookAt(x, y, z) {
    const target = x.isVector3 ? x.clone() : new Vector3(x, y, z);
    this.updateWorldMatrix(true, false);
    const here = new Vector3().setFromMatrixPosition(this.matrixWorld);
    if (this.isCamera || this.isLight) _m.lookAt(here, target, this.up);
    else _m.lookAt(target, here, this.up);
    this.quaternion.setFromRotationMatrix(_m);
    if (this.parent) {
      const turn = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(this.parent.matrixWorld));
      this.quaternion.premultiply(turn.invert());
    }
  }

  localToWorld(v) { this.updateWorldMatrix(true, false); return v.applyMatrix4(this.matrixWorld); }
  worldToLocal(v) { this.updateWorldMatrix(true, false); return v.applyMatrix4(_m.copy(this.matrixWorld).invert()); }
  getWorldPosition(out) { this.updateWorldMatrix(true, false); return out.setFromMatrixPosition(this.matrixWorld); }
  getWorldQuaternion(out) { this.updateWorldMatrix(true, false); this.matrixWorld.decompose(_v, out, _s); return out; }
  getWorldScale(out) { this.updateWorldMatrix(true, false); this.matrixWorld.decompose(_v, _q, out); return out; }
  getWorldDirection(out) { this.updateWorldMatrix(true, false); return out.setFromMatrixColumn(this.matrixWorld, 2).normalize(); }

  updateMatrix() {
    this.matrix.compose(this.position, this.quaternion, this.scale);
    if (this.pivot) {
      const { elements: e } = this.matrix, { x, y, z } = this.pivot;
      e[12] += x - e[0] * x - e[4] * y - e[8] * z;
      e[13] += y - e[1] * x - e[5] * y - e[9] * z;
      e[14] += z - e[2] * x - e[6] * y - e[10] * z;
    }
    this.matrixWorldNeedsUpdate = true;
  }
  /** Tính lại matrixWorld của chính nó, trả true nếu có đổi. */
  _updateWorld(force) {
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (!this.matrixWorldNeedsUpdate && !force) return false;
    if (this.matrixWorldAutoUpdate) {
      if (this.parent) this.matrixWorld.multiplyMatrices(this.parent.matrixWorld, this.matrix);
      else this.matrixWorld.copy(this.matrix);
    }
    this.matrixWorldNeedsUpdate = false;
    return true;
  }
  updateMatrixWorld(force = false) {
    const changed = this._updateWorld(force);
    for (const child of this.children) child.updateMatrixWorld(changed);
  }
  updateWorldMatrix(updateParents, updateChildren, force = false) {
    if (updateParents && this.parent?.updateWorldMatrix(true, false)) force = true;
    const changed = this._updateWorld(force);
    if (updateChildren) for (const child of this.children) child.updateWorldMatrix(false, true, changed);
    return changed;
  }

  clone(recursive = true) { return new this.constructor().copy(this, recursive); }
  copy(source, recursive = true) {
    this.name = source.name;
    this.up.copy(source.up);
    this.position.copy(source.position);
    this.rotation.order = source.rotation.order;
    this.quaternion.copy(source.quaternion);
    this.scale.copy(source.scale);
    this.matrix.copy(source.matrix);
    this.matrixWorld.copy(source.matrixWorld);
    this.layers.mask = source.layers.mask;
    this.pivot = source.pivot?.clone() ?? null;
    for (const key of ['matrixAutoUpdate', 'matrixWorldAutoUpdate', 'matrixWorldNeedsUpdate', 'visible', 'castShadow', 'receiveShadow',
      'frustumCulled', 'renderOrder']) this[key] = source[key];
    this.animations = source.animations.slice();
    this.userData = structuredClone(source.userData);
    if (recursive) for (const child of source.children) this.add(child.clone());
    return this;
  }
}
Object3D.DEFAULT_UP = new Vector3(0, 1, 0);
Object3D.DEFAULT_MATRIX_AUTO_UPDATE = true;
Object3D.DEFAULT_MATRIX_WORLD_AUTO_UPDATE = true;

/** Lớp nào chưa viết copy riêng thì báo lỗi, khỏi trả bản sao thiếu dữ liệu. */
const noCopy = (name) => { throw new Error(`three-compat: ${name} chưa hỗ trợ clone/copy`); };

export class Group extends Object3D {
  constructor() { super(); this.isGroup = true; this.type = 'Group'; }
}

export class Bone extends Object3D {
  constructor() { super(); this.isBone = true; this.type = 'Bone'; }
}

export class Scene extends Object3D {
  constructor() {
    super();
    this.isScene = true;
    this.type = 'Scene';
    this.background = null;
    this.environment = null;
    this.environmentIntensity = 1;
    this.fog = null;
    this.overrideMaterial = null;
  }
  copy() { noCopy('Scene'); }
}

// ---------- Lưới ----------

const _ray = new Ray(), _sphere = new Sphere();

/**
 * Dò tia với từng tam giác (cách của Woop: xoay trục cho tia thành trục z), không lọt khe giữa hai tam giác kề.
 * emit(t, a, b, c, faceIndex) với t là khoảng cách dọc tia trong không gian của lưới.
 */
function eachTriangleHit({ attributes: { position }, index, drawRange }, { origin, direction }, side, emit) {
  if (position.normalized) throw new Error('three-compat: raycast cần position kiểu float');
  const p = position.array, size = position.itemSize;
  const o = [origin.x, origin.y, origin.z], d = [direction.x, direction.y, direction.z];
  const [ax, ay, az] = d.map(Math.abs);
  const kz = ax >= ay && ax >= az ? 0 : ay >= az ? 1 : 2;
  let kx = (kz + 1) % 3, ky = (kx + 1) % 3;
  if (d[kz] < 0) [kx, ky] = [ky, kx]; // giữ chiều quay của tam giác
  if (d[kz] === 0) return;
  const sx = d[kx] / d[kz], sy = d[ky] / d[kz], sz = 1 / d[kz];
  const ox = o[kx], oy = o[ky], oz = o[kz];

  const total = index ? index.count : position.count;
  const end = Math.min(total, drawRange.start + drawRange.count) - 2;
  for (let i = drawRange.start; i < end; i += 3) {
    let a = index ? index.array[i] : i;
    const b = index ? index.array[i + 1] : i + 1;
    let c = index ? index.array[i + 2] : i + 2;
    if (side === 1) [a, c] = [c, a]; // BackSide
    const az0 = p[a * size + kz] - oz, bz0 = p[b * size + kz] - oz, cz0 = p[c * size + kz] - oz;
    const ax0 = p[a * size + kx] - ox - sx * az0, ay0 = p[a * size + ky] - oy - sy * az0;
    const bx0 = p[b * size + kx] - ox - sx * bz0, by0 = p[b * size + ky] - oy - sy * bz0;
    const cx0 = p[c * size + kx] - ox - sx * cz0, cy0 = p[c * size + ky] - oy - sy * cz0;
    const u = cx0 * by0 - cy0 * bx0, v = ax0 * cy0 - ay0 * cx0, w = bx0 * ay0 - by0 * ax0;
    if ((u < 0 || v < 0 || w < 0) && (side !== 2 || u > 0 || v > 0 || w > 0)) continue;
    const det = u + v + w;
    if (det === 0) continue;
    const t = sz * (u * az0 + v * bz0 + w * cz0) / det;
    if (t < 0) continue;
    if (side === 1) [a, c] = [c, a]; // trả lại thứ tự gốc
    emit(t, a, b, c, i / 3);
  }
}

export class Mesh extends Object3D {
  intersectsFrustum(frustum) { return frustum.intersectsObject(this); }
  constructor(geometry = new BufferGeometry(), material = undefined) {
    super();
    this.isMesh = true;
    this.type = 'Mesh';
    this.geometry = geometry;
    this.material = material;
  }
  copy(source, recursive) {
    super.copy(source, recursive);
    this.geometry = source.geometry;
    this.material = source.material;
    return this;
  }
  getVertexPosition(i, out) { return out.fromBufferAttribute(this.geometry.attributes.position, i); }

  raycast(raycaster, hits) { raycastMesh(this, this.matrixWorld, raycaster, hits); }
}

const spriteSheet = new PlaneGeometry(1, 1);

/** Tấm ảnh luôn quay về mắt; center là điểm neo, (0.5, 0.5) là giữa tấm. */
export class Sprite extends Object3D {
  intersectsFrustum(frustum) { return frustum.intersectsSprite(this); }
  constructor(material) {
    super();
    this.isSprite = true;
    this.type = 'Sprite';
    this.geometry = spriteSheet;
    this.material = material;
    this.center = new Vector2(0.5, 0.5);
  }
}

function raycastMesh(mesh, matrixWorld, { ray, near, far }, hits) {
  const { geometry, material } = mesh;
  if (!material) return;
  if (Array.isArray(material)) throw new Error('three-compat: raycast chưa hỗ trợ nhiều vật liệu trên một lưới');
  if (geometry.boundingSphere === null) geometry.computeBoundingSphere();
  const reach = ray.distanceToSphere(_sphere.copy(geometry.boundingSphere).applyMatrix4(matrixWorld));
  if (reach === null || reach > far) return;
  _ray.copy(ray).applyMatrix4(_m.copy(matrixWorld).invert());
  if (geometry.boundingBox !== null && !_ray.intersectsBox(geometry.boundingBox)) return;
  eachTriangleHit(geometry, _ray, material.side ?? 0, (t, a, b, c, faceIndex) => {
    const point = _ray.at(t, new Vector3()).applyMatrix4(matrixWorld);
    const distance = ray.origin.distanceTo(point);
    if (distance < near || distance > far) return;
    const { position } = geometry.attributes;
    const A = new Vector3().fromBufferAttribute(position, a), B = new Vector3().fromBufferAttribute(position, b);
    const C = new Vector3().fromBufferAttribute(position, c);
    const weights = Triangle.getBarycoord(_ray.at(t, new Vector3()), A, B, C, new Vector3()) ?? new Vector3();
    const at = (name, out) => geometry.attributes[name] && Triangle.getInterpolatedAttribute(geometry.attributes[name], a, b, c, weights, out);
    const hit = { distance, point, object: mesh, faceIndex, barycoord: weights };
    hit.face = { a, b, c, normal: Triangle.getNormal(A, B, C, new Vector3()), materialIndex: 0 };
    for (const [key, out] of [['uv', new Vector2()], ['uv1', new Vector2()], ['normal', new Vector3()]]) if (at(key, out)) hit[key] = out;
    if (hit.normal?.dot(_ray.direction) > 0) hit.normal.negate(); // luôn quay về phía tia
    hits.push(hit);
  });
}

export class InstancedMesh extends Mesh {
  constructor(geometry, material, count) {
    super(geometry, material);
    this.isInstancedMesh = true;
    this.type = 'Mesh';
    this.count = count;
    this.instanceMatrix = new InstancedBufferAttribute(new Float32Array(count * 16), 16);
    for (let i = 0; i < count; i++) this.setMatrixAt(i, IDENTITY);
    this.instanceColor = null; // linear, 3 số mỗi bản, tạo khi gọi setColorAt lần đầu
    this.boundingBox = null;
    this.boundingSphere = null;
  }
  setMatrixAt(i, m) { m.toArray(this.instanceMatrix.array, i * 16); return this; }
  getMatrixAt(i, out) { return out.fromArray(this.instanceMatrix.array, i * 16); }
  setColorAt(i, color) {
    this.instanceColor ??= new InstancedBufferAttribute(new Float32Array(this.instanceMatrix.count * 3).fill(1), 3);
    color.toArray(this.instanceColor.array, i * 3);
    return this;
  }
  getColorAt(i, out) {
    return this.instanceColor ? out.fromArray(this.instanceColor.array, i * 3) : out.setRGB(1, 1, 1);
  }
  computeBoundingBox() {
    if (this.geometry.boundingBox === null) this.geometry.computeBoundingBox();
    this.boundingBox = new Box3();
    for (let i = 0; i < this.count; i++) {
      this.boundingBox.union(this.geometry.boundingBox.clone().applyMatrix4(this.getMatrixAt(i, _m)));
    }
  }
  computeBoundingSphere() {
    if (this.geometry.boundingSphere === null) this.geometry.computeBoundingSphere();
    this.boundingSphere = new Sphere();
    for (let i = 0; i < this.count; i++) {
      this.boundingSphere.union(this.geometry.boundingSphere.clone().applyMatrix4(this.getMatrixAt(i, _m)));
    }
  }
  raycast(raycaster, hits) {
    const world = new Matrix4();
    for (let instanceId = 0; instanceId < this.count; instanceId++) {
      const first = hits.length;
      world.multiplyMatrices(this.matrixWorld, this.getMatrixAt(instanceId, world));
      raycastMesh(this, world, raycaster, hits);
      for (let k = first; k < hits.length; k++) hits[k].instanceId = instanceId;
    }
  }
  copy(source, recursive) {
    super.copy(source, recursive);
    this.count = source.count;
    this.instanceMatrix = source.instanceMatrix.clone();
    this.instanceColor = source.instanceColor?.clone() ?? null;
    this.boundingBox = source.boundingBox?.clone() ?? null;
    this.boundingSphere = source.boundingSphere?.clone() ?? null;
    return this;
  }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
}

/** Khung xương. boneMatrices = xương.matrixWorld * nghịch đảo lúc bind, 16 số mỗi xương, mới sau update(). */
export class Skeleton extends EventDispatcher {
  constructor(bones, boneInverses) {
    super();
    if (bones.length !== boneInverses.length) throw new Error('three-compat: Skeleton thiếu boneInverses');
    this.uuid = uuid();
    this.bones = bones.slice();
    this.boneInverses = boneInverses;
    this.boneMatrices = new Float32Array(bones.length * 16);
  }
  update() {
    this.bones.forEach((bone, i) => _m.multiplyMatrices(bone.matrixWorld, this.boneInverses[i]).toArray(this.boneMatrices, i * 16));
  }
  clone() { return new Skeleton(this.bones, this.boneInverses); }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
  getBoneByName(name) { return this.bones.find((bone) => bone.name === name); }
}

/** Đỉnh đã skin (theo lưới) = bindMatrixInverse * tổng(trọng số * boneMatrices) * bindMatrix * đỉnh. */
export class SkinnedMesh extends Mesh {
  constructor(geometry, material) {
    super(geometry, material);
    this.isSkinnedMesh = true;
    this.type = 'SkinnedMesh';
    this.skeleton = undefined;
    this.bindMatrix = new Matrix4();
    this.bindMatrixInverse = new Matrix4();
    this.boundingBox = null;
    this.boundingSphere = null;
  }
  bind(skeleton, bindMatrix) {
    if (!bindMatrix) throw new Error('three-compat: SkinnedMesh.bind cần bindMatrix');
    this.skeleton = skeleton;
    this.bindMatrix.copy(bindMatrix);
    this.bindMatrixInverse.copy(bindMatrix).invert();
  }
  copy(source, recursive) {
    super.copy(source, recursive);
    this.skeleton = source.skeleton;
    this.bindMatrix.copy(source.bindMatrix);
    this.bindMatrixInverse.copy(source.bindMatrixInverse);
    this.boundingBox = source.boundingBox?.clone() ?? null;
    this.boundingSphere = source.boundingSphere?.clone() ?? null;
    return this;
  }
  updateMatrixWorld(force) {
    super.updateMatrixWorld(force);
    this.bindMatrixInverse.copy(this.matrixWorld).invert();
  }
  getVertexPosition(i, out) { return this.applyBoneTransform(i, super.getVertexPosition(i, out)); }
  applyBoneTransform(i, v) {
    const { skinIndex, skinWeight } = this.geometry.attributes, { bones, boneInverses } = this.skeleton;
    const rest = v.clone().applyMatrix4(this.bindMatrix);
    v.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight.getComponent(i, k), bone = skinIndex.getComponent(i, k);
      if (weight) v.addScaledVector(_v.copy(rest).applyMatrix4(boneInverses[bone]).applyMatrix4(bones[bone].matrixWorld), weight);
    }
    return v.applyMatrix4(this.bindMatrixInverse);
  }
  computeBoundingBox() {
    this.boundingBox = new Box3();
    const { count } = this.geometry.attributes.position;
    for (let i = 0; i < count; i++) this.boundingBox.expandByPoint(this.getVertexPosition(i, _s));
  }
  computeBoundingSphere() {
    this.boundingSphere = new Sphere();
    const { count } = this.geometry.attributes.position;
    for (let i = 0; i < count; i++) this.boundingSphere.expandByPoint(this.getVertexPosition(i, _s));
  }
  raycast() { throw new Error('three-compat: raycast chưa hỗ trợ SkinnedMesh'); }
}

export class Points extends Object3D {
  intersectsFrustum(frustum) { return frustum.intersectsObject(this); }
  constructor(geometry = new BufferGeometry(), material = undefined) {
    super();
    this.isPoints = true;
    this.type = 'Points';
    this.geometry = geometry;
    this.material = material;
  }
  copy() { noCopy('Points'); }
  raycast() { throw new Error('three-compat: raycast chưa hỗ trợ Points'); }
}

/** Đường gấp khúc nối các đỉnh theo thứ tự. Dày đúng 1 điểm ảnh, như three. */
export class Line extends Object3D {
  intersectsFrustum(frustum) { return frustum.intersectsObject(this); }
  constructor(geometry = new BufferGeometry(), material = undefined) {
    super();
    this.isLine = true;
    this.type = 'Line';
    this.geometry = geometry;
    this.material = material;
  }
  copy() { noCopy(this.type); }
  raycast() { throw new Error('three-compat: raycast chưa hỗ trợ Line'); }
}
/** Mỗi cặp đỉnh là một đoạn rời. */
export class LineSegments extends Line {
  constructor(geometry, material) { super(geometry, material); this.isLineSegments = true; this.type = 'LineSegments'; }
}
export class LineLoop extends Line {
  constructor(geometry, material) { super(geometry, material); this.isLineLoop = true; this.type = 'LineLoop'; }
}

/** Nhiều bản chi tiết, renderer gọi update(camera) mỗi khung để chọn bản theo khoảng cách. */
export class LOD extends Object3D {
  constructor() {
    super();
    this.isLOD = true;
    this.type = 'LOD';
    this.autoUpdate = true;
    this.levels = []; // { distance, object }, gần trước xa sau
  }
  addLevel(object, distance = 0) {
    distance = Math.abs(distance);
    const at = this.levels.findIndex((level) => distance < level.distance);
    this.levels.splice(at < 0 ? this.levels.length : at, 0, { distance, object });
    this.add(object);
    return this;
  }
  _levelAt(distance) { return Math.max(0, this.levels.findLastIndex((level) => distance >= level.distance)); }
  getObjectForDistance(distance) { return this.levels[this._levelAt(distance)]?.object ?? null; }
  getCurrentLevel() { return Math.max(0, this.levels.findIndex((level) => level.object.visible)); }
  update(camera) {
    if (this.levels.length < 2) return;
    const distance = _v.setFromMatrixPosition(camera.matrixWorld).distanceTo(_s.setFromMatrixPosition(this.matrixWorld)) / camera.zoom;
    const now = this._levelAt(distance);
    this.levels.forEach((level, i) => { level.object.visible = i === now; });
  }
  copy() { noCopy('LOD'); }
}

// ---------- Camera ----------

export class Camera extends Object3D {
  constructor() {
    super();
    this.isCamera = true;
    this.type = 'Camera';
    this.matrixWorldInverse = new Matrix4();
    this.projectionMatrix = new Matrix4();
    this.projectionMatrixInverse = new Matrix4();
  }
  getWorldDirection(out) { return super.getWorldDirection(out).negate(); }
  _updateWorld(force) {
    const changed = super._updateWorld(force);
    // Bỏ scale của camera (nếu có) khỏi ma trận nhìn, như three.
    this.matrixWorld.decompose(_v, _q, _s);
    if (_s.x === 1 && _s.y === 1 && _s.z === 1) this.matrixWorldInverse.copy(this.matrixWorld).invert();
    else this.matrixWorldInverse.compose(_v, _q, _s.set(1, 1, 1)).invert();
    return changed;
  }
  copy() { noCopy(this.type); }
}

export class PerspectiveCamera extends Camera {
  constructor(fov = 50, aspect = 1, near = 0.1, far = 2000) {
    super();
    this.isPerspectiveCamera = true;
    this.type = 'PerspectiveCamera';
    Object.assign(this, { fov, aspect, near, far, zoom: 1 });
    this.updateProjectionMatrix();
  }
  updateProjectionMatrix() {
    const top = this.near * Math.tan(MathUtils.DEG2RAD * 0.5 * this.fov) / this.zoom, right = top * this.aspect;
    this.projectionMatrix.makePerspective(-right, right, top, -top, this.near, this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}

export class OrthographicCamera extends Camera {
  constructor(left = -1, right = 1, top = 1, bottom = -1, near = 0.1, far = 2000) {
    super();
    this.isOrthographicCamera = true;
    this.type = 'OrthographicCamera';
    Object.assign(this, { left, right, top, bottom, near, far, zoom: 1 });
    this.updateProjectionMatrix();
  }
  updateProjectionMatrix() {
    const w = (this.right - this.left) / (2 * this.zoom), h = (this.top - this.bottom) / (2 * this.zoom);
    const x = (this.right + this.left) / 2, y = (this.top + this.bottom) / 2;
    this.projectionMatrix.makeOrthographic(x - w, x + w, y + h, y - h, this.near, this.far);
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}

// ---------- Đèn ----------

/** Thông số bóng đổ. updateMatrices(light) đặt camera nhìn từ đèn và tính matrix đổi world ra tọa độ ảnh bóng 0..1. */
class LightShadow {
  constructor(camera) {
    this.camera = camera;
    this.intensity = 1;
    this.bias = 0;
    this.normalBias = 0;
    this.radius = 1;
    this.mapSize = new Vector2(512, 512);
    this.map = null;
    this.matrix = new Matrix4();
    this.autoUpdate = true;
    this.needsUpdate = false;
    this._frustum = new Frustum();
  }
  getFrustum() { return this._frustum; }
  updateMatrices(light) {
    const { camera } = this;
    camera.position.setFromMatrixPosition(light.matrixWorld);
    camera.lookAt(new Vector3().setFromMatrixPosition(light.target.matrixWorld));
    camera.updateMatrixWorld();
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this._frustum.setFromProjectionMatrix(_m);
    this.matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(_m);
  }
  dispose() { this.map?.dispose(); }
}

class SpotLightShadow extends LightShadow {
  updateMatrices(light) {
    const { camera } = this;
    camera.fov = MathUtils.RAD2DEG * 2 * light.angle;
    camera.aspect = this.mapSize.x / this.mapSize.y;
    camera.far = light.distance || camera.far;
    camera.updateProjectionMatrix();
    super.updateMatrices(light);
  }
}

export class Light extends Object3D {
  constructor(color, intensity = 1) {
    super();
    this.isLight = true;
    this.type = 'Light';
    this.color = new Color(color);
    this.intensity = intensity;
  }
  copy() { noCopy(this.type); }
  dispose() { this.shadow?.dispose(); }
}

/** Đèn chiếu từ position về target. target phải được thêm vào cảnh thì mới theo kịp khi dời. */
export class DirectionalLight extends Light {
  constructor(color, intensity) {
    super(color, intensity);
    this.isDirectionalLight = true;
    this.type = 'DirectionalLight';
    this.position.copy(Object3D.DEFAULT_UP);
    this.updateMatrix();
    this.target = new Object3D();
    this.shadow = new LightShadow(new OrthographicCamera(-5, 5, 5, -5, 0.5, 500));
  }
}

/** Sáng đều mọi hướng. */
export class AmbientLight extends Light {
  constructor(color, intensity) {
    super(color, intensity);
    this.isAmbientLight = true;
    this.type = 'AmbientLight';
  }
}

/** Mặt ngửa lên nhận color, mặt úp xuống nhận groundColor, ở giữa pha dần. Hướng "lên" là từ gốc tới position. */
export class HemisphereLight extends Light {
  constructor(skyColor, groundColor, intensity) {
    super(skyColor, intensity);
    this.isHemisphereLight = true;
    this.type = 'HemisphereLight';
    this.position.copy(Object3D.DEFAULT_UP);
    this.updateMatrix();
    this.groundColor = new Color(groundColor);
  }
}

/** Bóng đèn tỏa đều mọi phía. Chưa đổ bóng. */
export class PointLight extends Light {
  constructor(color, intensity, distance = 0, decay = 2) {
    super(color, intensity);
    this.isPointLight = true;
    this.type = 'PointLight';
    Object.assign(this, { distance, decay });
  }
}

export class SpotLight extends Light {
  constructor(color, intensity, distance = 0, angle = Math.PI / 3, penumbra = 0, decay = 2) {
    super(color, intensity);
    this.isSpotLight = true;
    this.type = 'SpotLight';
    this.position.copy(Object3D.DEFAULT_UP);
    this.updateMatrix();
    Object.assign(this, { distance, angle, penumbra, decay, map: null });
    this.target = new Object3D();
    this.shadow = new SpotLightShadow(new PerspectiveCamera(50, 1, 0.5, 500));
  }
}
