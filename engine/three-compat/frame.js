// Vẽ danh sách của lõi Rust (src/frame.js, RUST.md) bằng đúng lưới và vật liệu của game, trong cùng cảnh với cây three.
// Rust chỉ đưa ma trận và số lượng. Lưới, vật liệu, renderOrder, castShadow đọc thẳng từ Mesh của game,
// nên shader game chèn qua onBeforeCompile dùng chung với lượt vẽ thường.
import { CELL, DRAW_WORDS, FrameView, NONE, RustCore } from '../src/frame.js';
import { InstancedBufferAttribute } from './geometry.js';
import { EventDispatcher } from './events.js';
import { Matrix4, Sphere, Vector3 } from './math.js';

const INSTANCE_BYTES = 64, EXTRA_BYTES = 16;
const WHOLE = new Matrix4();
// Chỉ để shader biết là có màu riêng; con trỏ thật nằm trong buffer của FRAME
const TINT = new InstancedBufferAttribute(new Float32Array(4), 4);
const nothing = () => {};
const _m = new Matrix4(), _v = new Vector3();

/**
 * batches: [{ batch, levels, extra, shadow, shadowOnly }]
 *   batch: mã lô Rust trả về từ addBatch, addSchool, addModel
 *   levels: [[mesh, ...], ...] các Mesh của game theo mức chi tiết. Lưới này bị ẩn (visible = false), ai bật lại thì nó vẽ hai lần.
 *   extra: tên attribute nhận số phụ của từng instance, ví dụ 'aSwim'. Màu nhuộm (instanceColor) tự nhận.
 *   shadow: 'view' (mặc định) bản nào trong danh sách chính thì đổ bóng, như InstancedMesh; 'list' theo danh sách bóng của Rust.
 *           Lưới phải bật castShadow.
 *   shadowOnly: chỉ hiện trong bóng
 * Mỗi khung gọi tick(time, dt), rồi renderer.render như cũ.
 */
export function attachFrame(renderer, core, batches) {
  const { engine } = renderer;
  if (engine.frameSource) throw new Error('Đã gắn một lõi Rust, gọi detach trước');
  return (engine.frameSource = new CompatFrame(engine, core, batches));
}

class CompatFrame {
  constructor(engine, core, batches) {
    this.engine = engine;
    this.core = core;
    this.view = new FrameView(core.memory);
    this.time = this.dt = 0;
    this.eye = { world: null, viewProjection: null };
    this.parts = []; // mã lưới -> các mảnh
    for (const { batch, levels, extra = null, shadow = 'view', shadowOnly = false } of batches) {
      levels.forEach((meshes, level) => {
        for (const mesh of meshes) mesh.visible = false;
        this.parts[batch * 4 + level] = meshes.map((mesh) => ({ mesh, extra, shadow, shadowOnly, main: null, cast: null, single: new Map() }));
      });
    }
    this.restore();
  }

  tick(time, dt) {
    this.time = time;
    this.dt += dt;
  }

  detach() {
    this.freeItems();
    if (this.onCard) this.engine.gl.deleteBuffer(this.buffer);
    this.engine.frameSource = null;
  }

  /** Mất card thì tài nguyên cũ đã mất theo, không được xóa bằng card mới. */
  get onCard() { return this.programs === this.engine.shaderCache; }

  freeItems() {
    for (const part of this.parts.flat()) {
      if (!part) continue;
      for (const item of [part.main, part.cast, ...part.single.values()]) if (item && this.onCard) this.engine.disposeItem(item);
      part.main = part.cast = null;
      part.single.clear();
    }
  }

  /** Lần đầu, hoặc card vừa bị thu lại: tạo lại mọi thứ. */
  restore() {
    this.freeItems();
    this.programs = this.engine.shaderCache;
    this.buffer = this.engine.gl.createBuffer();
    this.capacity = 0;
    for (const part of this.parts.flat()) if (part) this.warm(part);
  }

  /** Dịch shader song song, khỏi khựng ở lần vẽ đầu. */
  warm({ mesh, shadowOnly }) {
    const { material } = mesh;
    if (!shadowOnly) this.engine.program({ mesh, material }, false);
    if (mesh.castShadow && !material.transparent) this.engine.program({ mesh, material }, true);
  }

  /** slot: 'main' | 'cast' cho lô nhiều bản, hoặc mã node cho vật vẽ đơn. */
  itemOf(part, slot) {
    const many = typeof slot === 'string', known = many ? part[slot] : part.single.get(slot);
    if (known) return known;
    const mesh = Object.create(part.mesh, { // kế thừa lưới của game, chỉ thay phần Rust lo
      count: { value: 0, writable: true },
      matrixWorld: { value: new Matrix4() },
      instanceMatrix: { value: undefined },
      instanceColor: { value: part.mesh.instanceColor ? TINT : null },
      bindMatrix: { value: WHOLE },
      skeleton: { value: Object.assign(new EventDispatcher(), { boneMatrices: null, update: nothing }) },
      ...Object.fromEntries(['onBeforeRender', 'onAfterRender', 'onBeforeShadow', 'onAfterShadow'].map((name) => [name, { value: nothing }])),
    });
    const { geometry, material } = part.mesh;
    const item = {
      mesh, geometry, material, world: new Float32Array(WHOLE.elements), sphere: new Sphere(), distance: -1, order: 0,
      shadow: false, mirrored: false, states: new Map(), jointFrame: -1, frame: this, extra: part.extra, first: 0,
    };
    if (many) part[slot] = item;
    else part.single.set(slot, item);
    return item;
  }

  /** Gọi Rust một lần rồi xếp lệnh vẽ của nó vào các danh sách của khung. Lúc này camera và vùng bóng đã đặt xong. */
  collect() {
    const { engine, view } = this;
    if (!this.onCard) this.restore();
    this.eye.world = engine.camera.matrixWorld.elements;
    this.eye.viewProjection = engine.cam.viewProjection;
    this.shadows = engine.shadowDue ?? engine.shadowOn;
    view.read(this.core.step(this.shadows ? engine : null, this.eye, this.time, this.dt));
    this.dt = 0; // vẽ lại cùng khung thì cảnh đứng yên
    this.upload();
    this.addList(CELL.draws, false);
    if (this.shadows) this.addList(CELL.shadowDraws, true);
  }

  addList(list, casting) {
    const { u32 } = this.view, start = this.view.start(list), end = start + this.view.count(list) * DRAW_WORDS;
    for (let d = start; d < end; d += DRAW_WORDS) {
      const parts = this.parts[u32[d]];
      if (!parts) throw new Error(`Rust gọi lưới ${u32[d]} nhưng chưa khai báo`);
      for (const part of parts) this.add(part, d, casting);
    }
  }

  add(part, d, casting) {
    const { u32 } = this.view, { mesh: source, shadow, shadowOnly } = part, { material } = source;
    const casts = this.shadows && source.castShadow && !material.transparent && (shadow === 'list') === casting;
    if (!casts && (casting || shadowOnly)) return;
    const count = u32[d + 5], item = this.itemOf(part, count ? (casting ? 'cast' : 'main') : u32[d + 2]);
    item.first = u32[d + 4];
    item.mesh.count = count;
    item.material = material;
    item.order = source.renderOrder;
    item.mirrored = (u32[d + 6] & 1) === 1;
    if (!count) this.place(item, u32[d + 2], u32[d + 3]);
    const { engine } = this;
    if (casts) {
      item.shadow = true;
      engine.draws.push(item);
    }
    if (casting || shadowOnly) return;
    if (material.transparent) engine.glass.push(item);
    else if (!material.depthTest && !material.depthWrite) engine.backdrop.push(item);
    else engine.solid.push(item);
  }

  /** Vật vẽ đơn: lấy chỗ đứng, khớp xương và khoảng cách để trộn đúng thứ tự với cây three. */
  place(item, world, joints) {
    const { f32 } = this.view, { mesh, geometry } = item;
    mesh.matrixWorld.fromArray(f32, this.view.start(CELL.worlds) + world * 16);
    if (joints === NONE) item.world.set(mesh.matrixWorld.elements); // xương thì đã ở hệ thế giới sẵn
    else {
      const at = this.view.start(CELL.joints) + joints * 16;
      mesh.skeleton.boneMatrices = f32.subarray(at, at + Object.getPrototypeOf(mesh).skeleton.bones.length * 16);
    }
    if (!mesh.frustumCulled) return; // như cây three: giữ -1
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    item.distance = _v.copy((mesh.boundingSphere ?? geometry.boundingSphere).center).applyMatrix4(mesh.matrixWorld).distanceTo(this.engine.cam.eye);
  }

  /** Một buffer: [mọi ma trận instance | mọi số phụ], chép nguyên khối từ bộ nhớ của Rust. */
  upload() {
    const { view } = this, { gl } = this.engine, count = view.count(CELL.instances);
    if (!count) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    if (count > this.capacity) {
      this.capacity = Math.max(64, Math.ceil(count * 1.5));
      gl.bufferData(gl.ARRAY_BUFFER, this.capacity * (INSTANCE_BYTES + EXTRA_BYTES), gl.DYNAMIC_DRAW);
    }
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, view.f32, view.start(CELL.instances), count * 16);
    gl.bufferSubData(gl.ARRAY_BUFFER, this.capacity * INSTANCE_BYTES, view.f32, view.start(CELL.extras), count * 4);
  }

  /** VAO của item đang mở: trỏ các attribute theo instance vào đúng đoạn. WebGL2 không có "bắt đầu từ instance thứ k". */
  point(item, p, state) {
    if (!item.mesh.count || (state.first === item.first && state.capacity === this.capacity)) return;
    const { gl } = this.engine;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const aim = (location, stride, offset) => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, 4, gl.FLOAT, false, stride, offset);
      gl.vertexAttribDivisor(location, 1);
    };
    for (const { name, location } of p.attributes) {
      if (name === 'aInstance' || name === 'instanceMatrix') for (let i = 0; i < 4; i++) aim(location + i, INSTANCE_BYTES, item.first * INSTANCE_BYTES + i * 16);
      else if (name === 'aInstanceColor' || name === item.extra) aim(location, EXTRA_BYTES, this.capacity * INSTANCE_BYTES + item.first * EXTRA_BYTES);
    }
    state.first = item.first;
    state.capacity = this.capacity;
  }
}

/** RustCore nhận thẳng Object3D, AnimationClip và SkinnedMesh của game. */
export class CompatCore extends RustCore {
  static async load(bytes) {
    return new CompatCore((await WebAssembly.instantiate(bytes)).instance.exports);
  }

  /** Trả Map: Object3D -> mã node. */
  addTree(root, parent) {
    const objects = new Map();
    const copy = (object, above) => {
      const node = { object, parent: above, name: object.name, position: object.position.toArray(), rotation: object.quaternion.toArray(), scale: object.scale.toArray() };
      node.children = object.children.map((child) => copy(child, node));
      node.traverse = (fn) => { fn(node); node.children.forEach((child) => child.traverse(fn)); };
      return node;
    };
    for (const [node, id] of super.addTree(copy(root, null), parent)) objects.set(node.object, id);
    return objects;
  }

  addRig(root, clips) {
    return super.addRig(root, clips.map(({ duration, tracks }) => ({
      duration,
      tracks: tracks.map(({ name, times, values, interpolation }) => {
        const dot = name.lastIndexOf('.'), path = name.slice(dot + 1);
        return { node: name.slice(0, dot), path: path === 'quaternion' ? 'rotation' : path, times, values, interpolation };
      }),
    })));
  }

  /** mesh: Mesh hoặc SkinnedMesh nằm trong cây đã đưa qua addTree. */
  addMesh(model, mesh, ids) {
    if (!mesh.isSkinnedMesh) return this.addPart(model, ids.get(mesh), null, ids);
    const { bones, boneInverses } = mesh.skeleton, inverseBind = new Float32Array(bones.length * 16);
    boneInverses.forEach((inverse, i) => _m.multiplyMatrices(inverse, mesh.bindMatrix).toArray(inverseBind, i * 16));
    return this.addPart(model, ids.get(mesh), { joints: bones, inverseBind }, ids);
  }
}
