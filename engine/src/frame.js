// Vẽ thẳng từ vùng FRAME trong bộ nhớ WebAssembly (RUST.md, bố cục 1): không cây vật thể, không cấp phát mỗi khung.
import { MESH_FLAGS as F, JOINT_UNIT } from './renderer.js';
import { ATTRIB, CHUNKS } from './shaders/mesh.js';
import { bindTexture, finishProgram } from './gl.js';
import { mat4 } from './math.js';

export const LAYOUT = 1;
export const NONE = 0xffffffff;
export const DRAW_WORDS = 8;
/** Các ô u32 đang dùng của vùng FRAME. Mỗi danh sách là hai ô: con trỏ, số lượng. Ô 10 tới 13 để trống, JavaScript giữ camera, đèn, hạt. */
export const CELL = { draws: 0, shadowDraws: 2, worlds: 4, joints: 6, instances: 8, layout: 14, extras: 15 };

const EXTRA = 10; // vị trí attribute, trùng aInstanceColor của shaders/mesh.js
const JOINTS_PER_ROW = 256; // texture xương rộng 1024 ô, mỗi ma trận 4 ô
const INSTANCE_BYTES = 64, EXTRA_BYTES = 16;
const IDENTITY = mat4.create();
const INSTANCED = { count: 1 };

// ---------- Shader ----------
// Thân cá dài 1, mũi +Z: sóng chạy từ vai ra đuôi cộng độ cong khi quay đầu. Cùng công thức với SWIM_VERTEX của game.
const SWIM_COMMON = `
layout(location = ${EXTRA}) in vec4 aSwim; // nhịp đuôi, độ uốn
float swimSide(float z, out float slope) {
  float tail = 0.5 - z, amp = 0.006 + 0.075 * tail * tail, wave = aSwim.x - tail * 4.2, curve = aSwim.y * 0.16;
  slope = -4.2 * cos(wave) * amp + sin(wave) * 0.15 * tail + curve * 2.0 * tail;
  return sin(wave) * amp + curve * tail * tail;
}
void main() {
  float swimSlope, swim = swimSide(aPosition.z, swimSlope);`;
const SHARED_JOINTS = `uniform int uJointBase;
mat4 jointMatrix(uint j) {
  int k = int(j) + uJointBase;
  ivec2 at = ivec2((k % ${JOINTS_PER_ROW}) * 4, k / ${JOINTS_PER_ROW});
  return mat4(texelFetch(uJoints, at, 0), texelFetch(uJoints, at + ivec2(1, 0), 0),
              texelFetch(uJoints, at + ivec2(2, 0), 0), texelFetch(uJoints, at + ivec2(3, 0), 0));
}`;

function swap(source, mark, text) {
  const out = source.replace(mark, () => text);
  if (out === source) throw new Error(`Shader vật đã đổi, không thấy mốc ${mark}`);
  return out;
}

/** source: [vert, frag, defines] của renderer. Chèn phần bơi và phần đọc texture xương chung. */
export function patchSource(source) {
  let [vert, frag, defines] = source;
  if (defines.SWIM) {
    vert = swap(vert, 'void main() {', SWIM_COMMON);
    if (vert.includes(CHUNKS.begin_vertex)) {
      vert = swap(vert, CHUNKS.beginnormal_vertex, `${CHUNKS.beginnormal_vertex}\n  objectNormal.z += swimSlope * objectNormal.x;`);
      vert = swap(vert, CHUNKS.begin_vertex, `${CHUNKS.begin_vertex}\n  transformed.x += swim;`);
    } else vert = swap(vert, 'vec4(aPosition, 1.0)', 'vec4(aPosition + vec3(swim, 0.0, 0.0), 1.0)');
  }
  if (defines.SHARED_JOINTS) vert = swap(vert, /mat4 jointMatrix\(uint j\) \{[\s\S]*?\n\}/, SHARED_JOINTS);
  return [vert, frag, defines];
}

// ---------- Đọc bố cục ----------
/** Mảng xem trên cả bộ nhớ wasm. Chỉ tạo lại khi bộ nhớ nở ra, vì lúc đó mảng cũ hỏng. */
export class FrameView {
  constructor(memory) {
    this.memory = memory;
    this.buffer = null;
  }

  /** at: địa chỉ byte của vùng FRAME. Phải gọi sau mỗi lần Rust chạy. */
  read(at) {
    if (this.memory.buffer !== this.buffer) {
      this.buffer = this.memory.buffer;
      this.u32 = new Uint32Array(this.buffer);
      this.f32 = new Float32Array(this.buffer);
    }
    this.at = at >>> 2;
    const layout = this.cell(CELL.layout);
    if (layout !== LAYOUT) throw new Error(`Lõi Rust dùng bố cục ${layout}, engine đọc bố cục ${LAYOUT}`);
    return this;
  }

  cell(i) { return this.u32[this.at + i]; }

  /** Vị trí trong f32 / u32 (không phải byte) của danh sách nằm ở ô i. */
  start(i) { return this.cell(i) >>> 2; }

  count(i) { return this.cell(i + 1); }
}

// ---------- Vẽ ----------
/**
 * Nguồn vẽ cho renderer: `renderer.sources.push(new FrameSource(memory, step))`.
 * step(renderer, camera, time, dt) gọi Rust đúng một lần rồi trả địa chỉ vùng FRAME; lúc này camera và vùng bóng đã đặt xong.
 */
export class FrameSource {
  constructor(memory, step) {
    this.view = new FrameView(memory);
    this.step = step;
    this.meshes = []; // mã lưới -> các mảnh
    this.materials = [];
    this.programs = null;
  }

  /** Ô vật liệu của lệnh vẽ là mã lô; ở đây tra ra vật liệu thật. */
  setMaterial(batch, material) { this.materials[batch] = material; }

  /**
   * Khai báo một mã lưới. Model nhiều vật liệu là nhiều mảnh, vẽ cùng nhóm instance.
   * Mỗi mảnh: { geometry, material (thiếu thì theo ô vật liệu của lệnh vẽ), extra: null | 'tint' | 'swim', castShadow, single: vẽ đơn }
   */
  setMesh(id, ...parts) {
    this.meshes[id] = parts.map(({ geometry, material = null, extra = null, castShadow = true, single = false }) => ({
      geometry, material, castShadow, single, extra: extra === 'tint' ? F.INSTANCE_COLOR : extra === 'swim' ? F.SWIM : 0,
      // Hai bộ VAO, đúng dạng renderer.meshLevel cần
      many: { mesh: { instances: INSTANCED, skin: null, material: null }, levels: [] },
      one: { mesh: { instances: null, skin: null, material: null }, levels: [] },
    }));
  }

  /** Context mới thì mọi thứ trên card phải tạo lại. */
  restore(renderer) {
    this.programs = renderer.programs;
    this.buffer = renderer.gl.createBuffer();
    this.capacity = 0;
    this.jointTexture = null;
    this.jointRows = 0;
    for (const parts of this.meshes) for (const part of parts ?? []) part.many.levels.length = part.one.levels.length = 0;
  }

  prepare(renderer, camera, time, dt) {
    if (this.programs !== renderer.programs) this.restore(renderer);
    this.view.read(this.step(renderer, camera, time, dt));
    this.uploadInstances(renderer.gl);
    this.uploadJoints(renderer.gl);
  }

  /** Một buffer: [mọi ma trận instance | mọi mảng phụ], mỗi phần chép nguyên khối. */
  uploadInstances(gl) {
    const v = this.view, count = v.count(CELL.instances);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    if (count > this.capacity || !this.capacity) {
      this.capacity = Math.max(64, Math.ceil(count * 1.5));
      gl.bufferData(gl.ARRAY_BUFFER, this.capacity * (INSTANCE_BYTES + EXTRA_BYTES), gl.DYNAMIC_DRAW);
    }
    if (!count) return;
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, v.f32, v.start(CELL.instances), count * 16);
    if (v.cell(CELL.extras)) gl.bufferSubData(gl.ARRAY_BUFFER, this.capacity * INSTANCE_BYTES, v.f32, v.start(CELL.extras), count * 4);
  }

  uploadJoints(gl) {
    const v = this.view, count = v.count(CELL.joints);
    if (!count) return;
    const rows = Math.ceil(count / JOINTS_PER_ROW), full = Math.floor(count / JOINTS_PER_ROW), rest = count % JOINTS_PER_ROW, start = v.start(CELL.joints);
    if (rows > this.jointRows) {
      if (this.jointTexture) gl.deleteTexture(this.jointTexture);
      this.jointRows = rows;
      this.jointTexture = gl.createTexture();
      bindTexture(gl, JOINT_UNIT, this.jointTexture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, JOINTS_PER_ROW * 4, rows);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    } else bindTexture(gl, JOINT_UNIT, this.jointTexture);
    if (full) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, JOINTS_PER_ROW * 4, full, gl.RGBA, gl.FLOAT, v.f32, start);
    if (rest) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, full, rest * 4, 1, gl.RGBA, gl.FLOAT, v.f32, start + full * JOINTS_PER_ROW * 16);
  }

  flags(renderer, part, material, single, skinned) {
    const { mesh } = single ? part.one : part.many;
    mesh.material = material;
    return renderer.meshFlags(mesh, part.geometry) | (single ? 0 : part.extra) | (skinned ? F.SKINNED | F.SHARED_JOINTS : 0);
  }

  /** Gọi trong warmup: bắt đầu dịch mọi shader sẽ dùng. */
  startPrograms(renderer, taps, pending) {
    this.eachPart((part, material) => {
      const flags = this.flags(renderer, part, material, part.single, !!part.geometry.joints);
      pending.add(renderer.startMeshProgram(flags, taps, patchSource));
      if (part.castShadow && !(flags & F.BLEND)) pending.add(renderer.startMeshProgram(flags, 0, patchSource));
    });
  }

  /** Mã lưới = lô * 4 + mức, ô vật liệu = lô: đúng như Rust đang ghi. */
  eachPart(fn) {
    this.meshes.forEach((parts, id) => parts.forEach((part) => fn(part, part.material ?? this.material(id >> 2))));
  }

  material(slot) {
    const m = this.materials[slot];
    if (!m) throw new Error(`Rust gọi vật liệu ${slot} nhưng chưa khai báo`);
    return m;
  }

  /** pass: 'shadow' | 'solid' | 'glass'. Giữ nguyên thứ tự Rust đã sắp. */
  draw(renderer, pass) {
    const shadow = pass === 'shadow', v = this.view;
    if (renderer.warming) { // vẽ thử mỗi mảnh một bản để nạp texture và lưới
      this.eachPart((part, material) => {
        if (this.wanted(part, material, pass)) this.drawPart(renderer, part, material, shadow, NONE, part.geometry.joints ? 0 : NONE, 0, part.single ? 0 : 1, 0);
      });
      return;
    }
    // Lõi cũ chưa ghi danh sách bóng (con trỏ 0): tạm cho các vật đang thấy đổ bóng
    const list = shadow && v.cell(CELL.shadowDraws) ? CELL.shadowDraws : CELL.draws;
    const { u32 } = v, start = v.start(list), end = start + v.count(list) * DRAW_WORDS;
    for (let d = start; d < end; d += DRAW_WORDS) {
      const parts = this.meshes[u32[d]];
      if (!parts) throw new Error(`Rust gọi lưới ${u32[d]} nhưng chưa khai báo`);
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i], material = part.material ?? this.material(u32[d + 1]);
        if (this.wanted(part, material, pass)) this.drawPart(renderer, part, material, shadow, u32[d + 2], u32[d + 3], u32[d + 4], u32[d + 5], u32[d + 6]);
      }
    }
  }

  wanted(part, material, pass) {
    const glass = material.alphaMode === 'BLEND';
    return pass === 'shadow' ? part.castShadow && !glass : glass === (pass === 'glass');
  }

  drawPart(renderer, part, material, shadow, world, skin, first, count, bits) {
    const gl = renderer.gl, v = this.view, single = count === 0, skinned = skin !== NONE, geo = part.geometry;
    const flags = this.flags(renderer, part, material, single, skinned);
    const p = finishProgram(gl, renderer.startMeshProgram(flags, shadow ? 0 : renderer.quality.shadowTaps, patchSource)), u = p.uniforms;
    const state = renderer.meshLevel(single ? part.one : part.many, 0, geo);
    renderer.useProgram(p, u, flags, shadow);
    // Khớp xương và instance đã ở hệ thế giới, chỉ vật vẽ đơn không xương mới cần ma trận world
    const worlds = v.count(CELL.worlds);
    if (skinned || !single || renderer.warming) gl.uniformMatrix4fv(u.uWorld, false, IDENTITY);
    else if (world < worlds) gl.uniformMatrix4fv(u.uWorld, false, v.f32, v.start(CELL.worlds) + world * 16, 16);
    else throw new Error(`Rust gọi ma trận world ${world}, chỉ có ${worlds}`);
    if (flags & F.SWAY) gl.uniform3f(u.uSway, material.sway, geo.min[1], Math.max(geo.max[1] - geo.min[1], 1e-3));
    if (skinned) {
      bindTexture(gl, JOINT_UNIT, this.jointTexture, u.uJoints);
      gl.uniform1i(u.uJointBase, skin);
    }
    renderer.useMaterial(material, u, flags, shadow);
    gl.frontFace(bits & 1 ? gl.CW : gl.CCW); // Rust đã tính chiều lật, với vật có xương là theo khớp
    gl.bindVertexArray(state.vao);
    if (!single && (state.offset !== first || state.capacity !== this.capacity)) this.pointInstances(gl, state, part, first);
    const n = state.geo.count;
    if (single) {
      if (geo.indices) gl.drawElements(gl.TRIANGLES, n, state.geo.indexType, 0);
      else gl.drawArrays(gl.TRIANGLES, 0, n);
    } else if (geo.indices) gl.drawElementsInstanced(gl.TRIANGLES, n, state.geo.indexType, 0, count);
    else gl.drawArraysInstanced(gl.TRIANGLES, 0, n, count);
    renderer.stats.drawCalls++;
    renderer.stats.triangles += (n / 3) * (count || 1);
  }

  /** WebGL2 không có "bắt đầu từ instance thứ k" nên dời con trỏ. Lượt bóng dùng cùng đoạn thì khỏi dời lại. */
  pointInstances(gl, state, part, first) {
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    for (let i = 0; i < 4; i++) gl.vertexAttribPointer(ATTRIB.instance + i, 4, gl.FLOAT, false, INSTANCE_BYTES, first * INSTANCE_BYTES + i * 16);
    if (part.extra) {
      if (state.offset < 0) {
        gl.enableVertexAttribArray(EXTRA);
        gl.vertexAttribDivisor(EXTRA, 1);
      }
      gl.vertexAttribPointer(EXTRA, 4, gl.FLOAT, false, EXTRA_BYTES, this.capacity * INSTANCE_BYTES + first * EXTRA_BYTES);
    }
    state.offset = first;
    state.capacity = this.capacity;
  }
}

// ---------- Lõi của game ----------
/** Số f32 của một vật đứng yên: ma trận 16, mảng phụ 4, tâm 3, bán kính, ba khoảng cách đổi mức, một ô trống. */
export const ITEM_FLOATS = 28;

export const NO_PARENT = 0xffffffff;
const PATHS = ['position', 'rotation', 'scale'], INTERPOLATIONS = ['LINEAR', 'STEP', 'CUBICSPLINE'];

/**
 * Nối với core.wasm (rust/src/lib.rs của game). Nạp cảnh một lần, rồi mỗi khung một lần gọi frame().
 * Khoảng cách đổi mức (near, middle, reach) đo tới tâm vật, tối đa 3 mức; near âm là không bao giờ dùng mức 0.
 */
export class RustCore {
  static async load(bytes) {
    return new RustCore((await WebAssembly.instantiate(bytes)).instance.exports);
  }

  constructor(wasm) {
    this.wasm = wasm;
    this.memory = wasm.memory;
    this.core = wasm.create();
    this.input = wasm.input(this.core);
    this.margin = 0; // nới cầu bao khi lọc, mét
    this.step = this.step.bind(this);
  }

  send(values) {
    const at = this.wasm.alloc(values.length);
    new Float32Array(this.memory.buffer, at, values.length).set(values);
    return at;
  }

  setGround({ x, z, step, columns, rows, heights }) {
    this.wasm.set_ground(this.core, x, z, step, columns, rows, this.send(heights));
  }

  /** items: ITEM_FLOATS số mỗi vật. Trả mã lô. */
  addBatch(levels, items, castShadow = false) {
    return this.wasm.add_batch(this.core, levels, +castShadow, items.length / ITEM_FLOATS, this.send(items));
  }

  /** Co ngưỡng đổi mức của một lô addBatch, 1 là như lúc nạp: máy vẽ chậm thì đổi sang bản nhẹ sớm hơn. */
  setDetailScale(batch, scale) { this.wasm.set_detail_scale(this.core, batch, scale); }

  addSchool({ seed, levels, castShadow = false, detail, reach, count, length, center: [x, y, z], roam, spread, speed, align, shy = 2.5 }) {
    return this.wasm.add_school(this.core, seed, levels, +castShadow, detail, reach, count, length, x, y, z, roam, spread, speed, align, shy);
  }

  /** Đá cho cá tránh: 4 số mỗi tảng, tâm và bán kính. */
  setRocks(rocks) { this.wasm.set_rocks(this.core, rocks.length / 4, this.send(rocks)); }

  /** Chép một nhánh Node sang Rust. Trả Map: Node -> mã node; node gốc là mã nhỏ nhất. */
  addTree(root, parent = NO_PARENT) {
    const list = [], ids = new Map();
    root.traverse((n) => { ids.set(n, list.length); list.push(n); }); // cha luôn đứng trước con
    const values = list.flatMap((n) => [n === root ? -1 : ids.get(n.parent), ...n.position, ...n.rotation, ...n.scale]);
    const first = this.wasm.add_nodes(this.core, parent, list.length, this.send(values));
    for (const [n, i] of ids) ids.set(n, first + i);
    return ids;
  }

  setNode(node, path, [x, y, z, w = 0]) { this.wasm.set_node(this.core, node, PATHS.indexOf(path), x, y, z, w); }

  /** Bộ clip của một loài, dùng chung cho mọi bản sao của root. Mã clip là thứ tự trong clips. */
  addRig(root, clips) {
    const at = new Map();
    let n = 0;
    root.traverse((node) => at.set(node.name, n++));
    const values = clips.flatMap(({ duration, tracks }) => [duration, tracks.length, ...tracks.flatMap((t) =>
      [at.get(t.node), PATHS.indexOf(t.path), INTERPOLATIONS.indexOf(t.interpolation), t.times.length, ...t.times, ...t.values])]);
    return this.wasm.add_rig(this.core, values.length, this.send(values));
  }

  /** root: mã node gốc của con vật. */
  addAnimator(rig, root) { return this.wasm.add_animator(this.core, rig, root); }

  play(animator, clip, { fade = 0.25, loop = true, speed = 1 } = {}) { this.wasm.play(this.core, animator, clip, fade, +loop, speed); }

  /** Như mixer.timeScale: đổi nhịp cả clip đang phát lẫn clip đang tắt dần, gọi mỗi khung được. */
  setSpeed(animator, speed) { this.wasm.set_speed(this.core, animator, speed); }

  /** Giờ của clip đang phát, giây. Gọi sau play. */
  setTime(animator, time) { this.wasm.set_time(this.core, animator, time); }

  stop(animator, fade = 0) { this.wasm.stop(this.core, animator, fade); }

  setAwake(animator, awake) { this.wasm.set_awake(this.core, animator, +awake); }

  ended(animator) { return this.wasm.ended(this.core, animator) === 1; }

  /** Một lưới cùng vật liệu, nhiều vật dùng chung. Trả mã lô, chung dãy số với addBatch và addSchool. */
  addModel({ levels = 1, transparent = false, castShadow = false, center: [x, y, z], radius, near = Infinity, middle = near, reach = Infinity }) {
    return this.wasm.add_model(this.core, levels, +transparent, +castShadow, x, y, z, radius, near, middle, reach);
  }

  /** Đặt lưới vào node. ids là Map của addTree, skin là mesh.skin. Trả mã vật cho setVisible. */
  addPart(model, node, skin, ids) {
    const values = (skin?.joints ?? []).flatMap((joint, i) => [ids.get(joint), ...skin.inverseBind.subarray(i * 16, i * 16 + 16)]);
    return this.wasm.add_part(this.core, model, node, values.length / 17, this.send(values));
  }

  setVisible(part, visible) { this.wasm.set_visible(this.core, part, +visible); }

  /** Dùng làm step của FrameSource. Ghi thẳng vùng INPUT, gọi Rust một lần. */
  step(renderer, camera, time, dt) {
    if (this.buffer !== this.memory.buffer) {
      this.buffer = this.memory.buffer;
      this.head = new Float64Array(this.buffer, this.input, 5);
      this.tail = new Float32Array(this.buffer, this.input + 40, 34);
    }
    const { head, tail } = this, { world } = camera;
    head[0] = time;
    head[1] = dt;
    for (let k = 0; k < 3; k++) head[2 + k] = world[12 + k];
    tail.set(camera.viewProjection);
    tail[16] = this.margin;
    // Vùng bóng: nửa bề rộng (mét, 0 là tắt) rồi ma trận nhìn từ mặt trời. Nửa bề rộng nằm sẵn trong hàng đầu ma trận
    const m = renderer?.shadow.matrix;
    tail[17] = m ? 1 / Math.hypot(m[0], m[4], m[8]) : 0;
    if (m) tail.set(m, 18);
    return this.wasm.frame(this.core);
  }
}
