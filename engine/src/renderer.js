// Vẽ một khung hình: bóng đổ -> vật đặc (HDR, MSAA) -> AO + tia nắng -> hạt -> bloom -> tone mapping.
import { mat4, vec3 } from './math.js';
import { Mesh, SpotLight, Texture } from './scene.js';
import { parametric } from './geometry.js';
import {
  bindTexture, checkFramebuffer, createFramebuffer, createTargetTexture, finishProgram, forgetPrepared, prepareProgram, programReady, startProgram, uploadTexture,
} from './gl.js';
import { GpuProfiler } from './profiler.js';
import { compressTexture, prepareCompressor } from './texture-compress.js';
import { MAX_SPOTS, WATER_ZONES, setWaterUniforms, waterAt } from './water.js';
import { ATTRIB, MESH_FS, MESH_VS, SHADOW_FS, SHADOW_VS } from './shaders/mesh.js';
import { BACKGROUND_FS, SURFACE_DEFINES, SURFACE_FS, SURFACE_RINGS, SURFACE_VS, ringGrowth, surfaceVertex } from './shaders/water-surface.js';
import * as POST from './shaders/post.js';
import { SPATIAL_FS } from './shaders/upscale.js';
import { FULLSCREEN_VS } from './shaders/common.js';
import { updateSkinMatrices } from './animation.js';

export const QUALITY = {
  low: { shadowSize: 1024, shadowTaps: 4, msaa: 0, aoTaps: 0, rays: 0, bloom: 0, maxDistance: 26, maxPixelRatio: 1 },
  medium: { shadowSize: 1024, shadowTaps: 6, msaa: 2, aoTaps: 6, rays: 6, bloom: 3, maxDistance: 32, maxPixelRatio: 1.25 },
  high: { shadowSize: 2048, shadowTaps: 10, msaa: 4, aoTaps: 10, rays: 12, bloom: 5, maxDistance: 40, maxPixelRatio: 1.5 },
};
const SHADOW_UNIT = 5, JOINT_UNIT = 6, SHADOW_RANGE = 32;
const DEEP = -0.5; // m: mắt thấp hơn mức này thì cả khung nằm dưới sóng
const BAD_INVALIDATE = /\bOS 18_[01](?!\d)|Version\/18\.[01]\b/;
const SHADOW_BIAS = new Float32Array([0.5, 0, 0, 0, 0, 0.5, 0, 0, 0, 0, 0.5, 0, 0.5, 0.5, 0.5, 1]);

// Mỗi tính năng của shader vật là một bit, nhờ vậy tra program không phải ghép chuỗi mỗi lượt vẽ
const FLAGS = ['INSTANCED', 'SKINNED', 'SWAY', 'VCOLOR', 'MASK', 'BLEND', 'DOUBLE_SIDED', 'TRIPLANAR', 'HAS_MAP', 'HAS_NORMAL_MAP', 'HAS_ORM_MAP', 'HAS_EMISSIVE_MAP', 'PLANT',
  'INSTANCE_COLOR', 'SWIM', 'SHARED_JOINTS']; // ba cờ cuối: danh sách vẽ từ Rust (frame.js). Khóa program chỉ chừa 16 bit cho cờ
const F = Object.fromEntries(FLAGS.map((name, i) => [name, 1 << i]));

export { F as MESH_FLAGS, JOINT_UNIT };

const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 4));
const nearFirst = (a, b) => a.distance - b.distance, farFirst = (a, b) => b.distance - a.distance;

export class Renderer {
  constructor(canvas, { quality = 'high', compress = true, causticsUrl = new URL('../assets/caustics.webp', import.meta.url) } = {}) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('Trình duyệt này không hỗ trợ WebGL2');
    this.gl = gl;
    this.canvas = canvas;
    this.water = WATER_ZONES.zone_reef;
    this.sunDirection = vec3.normalize([0, 0, 0], [0.35, 1, -0.25]); // hướng tới mặt trời, đã khúc xạ dưới nước
    this.sunColor = [6.5, 5.83, 4.65]; // 6.5 x #fff3dc, như game
    this.ambient = [0.43, 0.46, 0.46]; // nước nông tán ánh trời thành sáng đều, hơi ấm
    this.grade = { bloom: 0.06, vignette: 0.4, rays: 1.1, exposure: 1 };
    this.passes = [];
    this.sources = []; // danh sách vẽ từ ngoài cây vật thể: FrameSource của frame.js
    this.stats = { drawCalls: 0, triangles: 0 };
    this.causticsSource = null;
    this.draws = [];
    this.solid = [];
    this.glass = [];
    this.spots = [];
    this.spotPool = Array.from({ length: MAX_SPOTS }, () => ({ position: [0, 0, 0], direction: [0, 0, 0], color: [0, 0, 0], cosInner: 0, cosOuter: 0, range: 0 }));
    this.planes = new Float64Array(24);
    this.eye = [0, 0, 0];
    this.invViewProjection = mat4.create();
    this.shadowView = mat4.create();
    this.instanceScratch = new Float32Array(16 * 256);
    this.marks = new Uint8Array(256);
    this.ctx = { gl };
    this.frame = 0;
    this.warming = false; // true: vẽ thử mọi thứ vào 1 điểm ảnh, không lọc
    this.profiler = null;
    this.compress = compress; // false: texture giữ nguyên RGBA8, để so sánh hoặc khi driver lỗi
    this.setQuality(quality);
    this.initGL();
    this.ready = Texture.load(causticsUrl).then((t) => { this.causticsSource = t; });
    canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
    canvas.addEventListener('webglcontextrestored', () => {
      this.initGL();
      for (const p of this.passes) p.restore?.(gl);
    });
  }

  /** Mọi thứ nằm trên card đồ họa. Gọi lại khi trình duyệt làm mất context. */
  initGL() {
    const gl = this.gl;
    const half = gl.getExtension('EXT_color_buffer_half_float');
    const full = gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    this.colorFormat = full ? gl.R11F_G11F_B10F : half ? gl.RGBA16F : gl.RGBA8;
    this.alphaFormat = full || half ? gl.RGBA16F : gl.RGBA8;
    forgetPrepared(gl);
    this.compressing = new Map(); // ảnh đang dùng bản thường, chờ tới lượt nén -> { kind, opaque }
    if (this.compress) prepareCompressor(gl);
    this.programs = new Map();
    this.gpu = new WeakMap(); // Geometry, Texture -> tài nguyên GPU
    this.items = new WeakMap(); // Mesh -> trạng thái vẽ: khối bao, danh sách instance thấy được, VAO
    this.targets = null;
    this.size = null;
    this.shadow = null;
    this.surfaceVaos = {};
    // Safari 18.0, 18.1: bỏ bộ đệm khử răng cưa ngay sau khi gộp thì màn hình chớp rồi đen (WebKit 280799)
    this.msaaAttachments = BAD_INVALIDATE.test(navigator.userAgent) ? [] : [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT];
    // Biến flat trên Safari rất chậm, iOS 18 còn mất context (WebKit 246335, 289601). Ở đây mọi đỉnh của hình cùng giá trị nên đỉnh nào cũng được
    const provoking = gl.getExtension('WEBGL_provoking_vertex');
    provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);
    this.colorAttachment = [gl.COLOR_ATTACHMENT0];
    if (this.profiler) this.profiler = new GpuProfiler(gl);
    this.emptyVao = gl.createVertexArray();
    this.whiteCaustics = uploadTexture(gl, new Texture({ data: new Uint8Array([104, 104, 104, 255]), width: 1, height: 1 }));
    this.black = uploadTexture(gl, new Texture({ data: new Uint8Array([0, 0, 0, 255]), width: 1, height: 1 }));
    this.surfaces = Object.fromEntries(Object.entries(SURFACE_RINGS).map(([name, n]) => [name, parametric(surfaceVertex(n), n, n)]));
    this.initShadow();
  }

  /** Program không bị xóa khi đổi mức: khóa của nó đã gồm phần phụ thuộc mức, quay lại mức cũ là dùng ngay. */
  setQuality(name) {
    this.qualityName = name;
    this.quality = { ...QUALITY[name] };
    this.size = null;
    if (this.shadow) this.initShadow();
  }

  /** Bật đo thời gian GPU từng chặng, đọc ở profiler.ms. Tắt thì không tốn gì. */
  setProfiling(on) {
    if (on === !!this.profiler) return;
    this.profiler?.dispose();
    this.profiler = on ? new GpuProfiler(this.gl) : null;
  }

  addPass(pass) {
    this.passes.push(pass);
    return pass;
  }

  initShadow() {
    const gl = this.gl, size = this.quality.shadowSize;
    if (gl.isContextLost() || this.shadow?.size === size) return;
    if (this.shadow) {
      gl.deleteTexture(this.shadow.tex);
      gl.deleteFramebuffer(this.shadow.fb);
    }
    const tex = createTargetTexture(gl, gl.DEPTH_COMPONENT24, size, size);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    this.shadow = { tex, fb: createFramebuffer(gl, { depth: tex }), size, matrix: mat4.create(), texMatrix: mat4.create() };
  }

  // ---------- Program ----------
  startProgram(key, source) {
    const p = startProgram(this.gl, ...source);
    this.programs.set(key, p);
    return p;
  }

  /** Dòng chảy của vùng lặn (src/flow.js). Đổi vùng thì shader của rong được dịch lại. */
  setFlow(flow) {
    if (this.flow === flow) return;
    this.flow = flow;
    for (const [key, p] of this.programs) {
      if (typeof key !== 'number' || !(key & F.PLANT)) continue;
      this.gl.deleteProgram(p.program);
      this.programs.delete(key);
    }
  }

  meshFlags(mesh, geo) {
    const mat = mesh.material, mapped = geo.uvs || mat.triplanar;
    return (mesh.instances ? F.INSTANCED : 0) | (mesh.skin ? F.SKINNED : 0) | (mat.sway > 0 ? F.SWAY : 0) | (mat.sway > 0 && mat.plant && this.flow ? F.PLANT : 0) | (geo.colors ? F.VCOLOR : 0)
      | (mat.alphaMode === 'MASK' && mat.map && !mat.triplanar ? F.MASK : 0)
      | (mat.alphaMode === 'BLEND' ? F.BLEND : 0) | (mat.doubleSided ? F.DOUBLE_SIDED : 0) | (mat.triplanar ? F.TRIPLANAR : 0)
      | (mat.map && mapped ? F.HAS_MAP : 0) | (mat.normalMap && mapped ? F.HAS_NORMAL_MAP : 0)
      | (mat.ormMap && mapped ? F.HAS_ORM_MAP : 0) | (mat.emissiveMap && mapped ? F.HAS_EMISSIVE_MAP : 0);
  }

  /** taps = 0 là shader bóng đổ. */
  startMeshProgram(flags, taps, patch = (source) => source) {
    if (!taps) flags &= F.INSTANCED | F.SKINNED | F.SWAY | F.PLANT | F.VCOLOR | F.MASK | F.SWIM | F.SHARED_JOINTS;
    const key = (taps << 16) | flags;
    return this.programs.get(key) ?? this.startProgram(key, patch(meshSource(flags, taps, this.flow)));
  }

  startPostProgram(name) {
    return this.programs.get(name) ?? this.startProgram(name, postSource(name));
  }

  postNames(level = this.qualityName, q = this.quality) {
    const names = [`background-${level}`, `surface-${level}`, 'sea', 'composite', 'upscale'];
    if (q.aoTaps) names.push(`ao-${q.aoTaps}`, `rays-${q.rays}`, 'atmosphereBlur', 'atmosphereApply');
    if (q.bloom) names.push('bloomFirst', 'bloomDown', 'bloomUp');
    return names;
  }

  /**
   * Nạp trước shader, texture và lưới của cả cảnh để lần đầu nhìn thấy không khựng. Nhường luồng chính nên màn hình chờ vẫn chạy.
   * Đưa level khác mức đang dùng thì chỉ nạp thêm shader của mức đó.
   */
  async warmup(scene, camera, level = this.qualityName) {
    const gl = this.gl, same = level === this.qualityName, q = same ? this.quality : QUALITY[level];
    await this.ready;
    if (gl.isContextLost()) return;
    const meshes = [], programs = this.programs, pending = new Set();
    const add = (n) => { if (n instanceof Mesh && n.geometry) meshes.push(n); };
    scene.traverse(add);
    if (!camera.parent) camera.traverse(add);
    for (const mesh of meshes) {
      for (const geo of [mesh.geometry, ...(mesh.lods ?? []).map((l) => l.geometry)]) {
        const flags = this.meshFlags(mesh, geo);
        pending.add(this.startMeshProgram(flags, q.shadowTaps));
        if (mesh.castShadow && !(flags & F.BLEND)) pending.add(this.startMeshProgram(flags, 0));
      }
    }
    for (const s of this.sources) s.startPrograms(this, q.shadowTaps, pending);
    for (const name of this.postNames(level, q)) pending.add(this.startPostProgram(name));
    for (const p of this.passes) if (p.sources && !p.shader) pending.add(prepareProgram(gl, ...p.sources));
    const stale = () => gl.isContextLost() || programs !== this.programs;
    for (const p of pending) {
      while (!programReady(gl, p)) {
        await nextTurn();
        if (stale()) return;
      }
      if (!p.uniforms) {
        finishProgram(gl, p);
        await nextTurn();
        if (stale()) return;
      }
    }
    if (!same) return;
    // Texture và lưới: mỗi lượt khoảng 8 ms rồi nhường
    let t0 = performance.now();
    for (const mesh of meshes) {
      const m = mesh.material;
      if (m.map) this.texture(m.map, 'color', m.alphaMode === 'OPAQUE');
      if (m.normalMap) this.texture(m.normalMap, 'normal', true);
      if (m.ormMap) this.texture(m.ormMap, 'data', true);
      if (m.emissiveMap) this.texture(m.emissiveMap, 'color', true);
      this.geometryBuffers(mesh.geometry);
      for (const l of mesh.lods ?? []) this.geometryBuffers(l.geometry);
      if (performance.now() - t0 < 8) continue;
      await nextTurn();
      if (stale()) return;
      t0 = performance.now();
    }
    if (!this.size || level !== this.qualityName) return;
    // Nhiều driver chỉ dịch nốt shader ở lần vẽ thật đầu tiên: vẽ thử cả cảnh vào 1 điểm ảnh
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    this.warming = true;
    try {
      this.render(scene, camera, 0, 0);
    } finally {
      this.warming = false;
      gl.disable(gl.SCISSOR_TEST);
    }
    // Chờ card làm xong phần việc vừa xếp hàng, nếu không khung hình đầu tiên phải gánh
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while (fence && !stale() && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) await nextTurn();
    gl.deleteSync(fence);
  }

  // ---------- Khung đích ----------
  /** width, height: cỡ màn hình. scale < 1: vẽ cảnh nhỏ hơn rồi phóng nét lên. */
  resize(width, height, scale = 1) {
    if (this.size && this.size[0] === width && this.size[1] === height && this.size[2] === scale) return;
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.disposeTargets();
    this.size = [width, height, scale];
    const screen = { fb: null, width, height };
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
    const t = (this.targets = { textures: [], buffers: [], framebuffers: [] });
    const tex = (f, w, h, filter) => {
      const x = createTargetTexture(gl, f, Math.max(w, 1), Math.max(h, 1), filter);
      t.textures.push(x);
      return x;
    };
    const fb = (o) => {
      const x = createFramebuffer(gl, o);
      t.framebuffers.push(x);
      return x;
    };
    t.color = tex(this.colorFormat, width, height);
    t.depth = tex(gl.DEPTH_COMPONENT24, width, height, gl.NEAREST);
    t.sceneFb = fb({ color: t.color, depth: t.depth });
    t.colorFb = fb({ color: t.color });
    if (this.quality.msaa) {
      const formats = [this.colorFormat, gl.DEPTH_COMPONENT24];
      const max = Math.min(...formats.map((f) => gl.getInternalformatParameter(gl.RENDERBUFFER, f, gl.SAMPLES)[0] ?? 0));
      const samples = Math.min(this.quality.msaa, max);
      if (samples > 1) {
        t.msaaFb = gl.createFramebuffer();
        t.framebuffers.push(t.msaaFb);
        gl.bindFramebuffer(gl.FRAMEBUFFER, t.msaaFb);
        formats.forEach((f, i) => {
          const rb = gl.createRenderbuffer();
          t.buffers.push(rb);
          gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
          gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, f, width, height);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, i ? gl.DEPTH_ATTACHMENT : gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, rb);
        });
        checkFramebuffer(gl);
      }
    }
    const hw = Math.ceil(width / 2), hh = Math.ceil(height / 2);
    t.main = { fb: t.msaaFb ?? t.sceneFb, width, height };
    t.apply = { fb: t.colorFb, width, height };
    t.screen = t.composite = screen;
    if (scale < 1) {
      const x = tex(gl.RGBA8, width, height);
      t.composite = { tex: x, fb: fb({ color: x }), width, height };
    }
    const target = (f, w, h) => { const x = tex(f, w, h); return { tex: x, fb: fb({ color: x }), width: w, height: h }; };
    t.sea = target(this.alphaFormat, hw, hh);
    t.bloom = [];
    if (this.quality.aoTaps) {
      t.ao = target(gl.R8, hw, hh);
      t.rays = target(this.alphaFormat, Math.ceil(hw / 2), Math.ceil(hh / 2)); // chỗ nắng bị che ra số âm nên cần kiểu có dấu
      t.atmosphere = target(this.alphaFormat, hw, hh);
    }
    // Mức 1/2 độ phân giải tốn gấp bốn mà chỉ thêm viền vài điểm ảnh, nên bắt đầu từ 1/4
    for (let i = 1, w = Math.ceil(hw / 2), h = Math.ceil(hh / 2); i < this.quality.bloom && Math.min(w, h) > 4; i++, w >>= 1, h >>= 1) {
      t.bloom.push(target(this.colorFormat, w, h));
    }
  }

  disposeTargets() {
    const gl = this.gl, t = this.targets;
    if (!t) return;
    t.textures.forEach((x) => gl.deleteTexture(x));
    t.buffers.forEach((x) => gl.deleteRenderbuffer(x));
    t.framebuffers.forEach((x) => gl.deleteFramebuffer(x));
    this.targets = null;
  }

  /** Trả bộ nhớ card đồ họa của Mesh, Geometry hoặc Texture. Còn dùng lại thì lần vẽ sau tự nạp lại. */
  dispose(object) {
    const gl = this.gl, item = this.items.get(object), g = this.gpu.get(object);
    this.compressing.delete(object);
    if (item) {
      item.levels.forEach((l) => gl.deleteVertexArray(l.vao));
      if (item.instanceBuffer) gl.deleteBuffer(item.instanceBuffer);
      if (item.jointTex) gl.deleteTexture(item.jointTex);
      this.items.delete(object);
    }
    if (g?.buffers) Object.values(g.buffers).forEach((b) => gl.deleteBuffer(b));
    if (g?.handle) gl.deleteTexture(g.handle);
    this.gpu.delete(object);
  }

  // ---------- Đưa dữ liệu lên GPU ----------
  /**
   * kind: 'color' | 'normal' | 'data' thì nén; bỏ trống thì giữ nguyên. opaque: vật đục, khỏi giữ alpha.
   * Ảnh mới nạp được dùng ngay ở dạng thường, nén sau ở compressNext().
   */
  texture(t, kind, opaque = false) {
    const g = this.gpu.get(t), job = this.compressing.get(t);
    if (job && kind && !opaque) job.opaque = false; // vật trong suốt dùng chung ảnh với vật đục: phải giữ alpha
    // Nạp lại khi ảnh đổi, hoặc ảnh đã nén bỏ alpha mà nay vật trong suốt cũng dùng
    if (g && g.version === t.version && !(g.opaque && kind && !opaque)) return g.handle;
    const gl = this.gl, handle = uploadTexture(gl, t, this.anisotropy);
    if (g) gl.deleteTexture(g.handle);
    this.gpu.set(t, { handle, version: t.version, opaque: false });
    if (this.compress && kind) this.compressing.set(t, { kind, opaque: opaque && job?.opaque !== false });
    return handle;
  }

  get anisotropy() { return this.qualityName === 'low' ? 2 : 8; }

  /** Cuối mỗi khung nén một ảnh rồi thay bản thường. renderer.compressing.size = 0 là xong hết. */
  compressNext() {
    const gl = this.gl;
    for (const [t, { kind, opaque }] of this.compressing) {
      this.compressing.delete(t);
      const g = this.gpu.get(t);
      if (g.version !== t.version) continue; // ảnh vừa đổi, lần vẽ sau tự nạp lại
      const handle = compressTexture(gl, t, { kind, alpha: opaque ? false : undefined, anisotropy: this.anisotropy, from: g.handle });
      if (!handle) continue;
      gl.deleteTexture(g.handle);
      this.gpu.set(t, { handle, version: t.version, opaque });
      return;
    }
  }

  geometryBuffers(geo) {
    const gl = this.gl;
    let g = this.gpu.get(geo);
    if (g && g.version === geo.version) return g;
    if (g) Object.values(g.buffers).forEach((b) => gl.deleteBuffer(b));
    gl.bindVertexArray(null);
    const buffers = {};
    for (const key of ['positions', 'normals', 'uvs', 'colors', 'joints', 'weights', 'indices']) {
      if (!geo[key]) continue;
      const target = key === 'indices' ? gl.ELEMENT_ARRAY_BUFFER : gl.ARRAY_BUFFER;
      buffers[key] = gl.createBuffer();
      gl.bindBuffer(target, buffers[key]);
      gl.bufferData(target, geo[key], gl.STATIC_DRAW);
    }
    g = {
      version: geo.version, buffers,
      count: geo.indices ? geo.indices.length : geo.positions.length / 3,
      indexType: geo.indices instanceof Uint32Array ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
    this.gpu.set(geo, g);
    return g;
  }

  /** VAO riêng cho từng Mesh và từng mức lưới, vì mỗi mesh có bộ instance riêng. */
  meshLevel(item, level, geometry) {
    const gl = this.gl, geo = this.geometryBuffers(geometry), instanced = !!item.mesh.instances;
    let m = item.levels[level];
    if (m && m.geo === geo && m.instanced === instanced) return m;
    if (m) gl.deleteVertexArray(m.vao);
    m = item.levels[level] = { geo, instanced, offset: -1, vao: gl.createVertexArray() };
    gl.bindVertexArray(m.vao);
    const attr = (key, loc, size) => {
      if (!geo.buffers[key]) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, geo.buffers[key]);
      gl.enableVertexAttribArray(loc);
      if (key === 'joints') gl.vertexAttribIPointer(loc, size, gl.UNSIGNED_SHORT, 0, 0);
      else gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    attr('positions', ATTRIB.position, 3);
    attr('normals', ATTRIB.normal, 3);
    attr('uvs', ATTRIB.uv, 2);
    attr('colors', ATTRIB.color, 4);
    attr('joints', ATTRIB.joints, 4);
    attr('weights', ATTRIB.weights, 4);
    if (geo.buffers.indices) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, geo.buffers.indices);
    if (instanced) {
      for (let i = 0; i < 4; i++) {
        gl.enableVertexAttribArray(ATTRIB.instance + i);
        gl.vertexAttribDivisor(ATTRIB.instance + i, 1);
      }
    }
    return m;
  }

  uploadJoints(mesh, m) {
    const gl = this.gl, n = mesh.skin.joints.length;
    if (m.jointFrame === this.frame) return;
    m.jointFrame = this.frame;
    m.jointData ??= new Float32Array(n * 16);
    updateSkinMatrices(mesh, m.jointData);
    gl.activeTexture(gl.TEXTURE0 + JOINT_UNIT);
    if (!m.jointTex) {
      m.jointTex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, m.jointTex);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, n * 4, 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    }
    gl.bindTexture(gl.TEXTURE_2D, m.jointTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, n * 4, 1, gl.RGBA, gl.FLOAT, m.jointData);
  }

  // ---------- Thu thập và lọc ----------
  /** Các đối tượng ở đây được giữ lại và dùng cho mọi khung hình, để không sinh rác bộ nhớ. */
  collect(scene, camera) {
    this.draws.length = this.solid.length = this.glass.length = this.spots.length = 0;
    vec3.set(this.eye, camera.world[12], camera.world[13], camera.world[14]);
    this.visit(scene);
    if (!camera.parent) this.visit(camera); // đèn lặn, tay thợ lặn gắn vào camera
    for (const item of this.draws) {
      const c = item.center, seen = this.warming || inFrustum(this.planes, c[0], c[1], c[2], item.radius);
      const blend = item.mesh.material.alphaMode === 'BLEND';
      item.shadow = item.mesh.castShadow && !blend && (this.warming || inShadow(this.shadow.matrix, c[0], c[1], c[2], item.radius));
      if (seen) (blend ? this.glass : this.solid).push(item);
      if (item.mesh.instances && (seen || item.shadow)) this.selectInstances(item, seen);
    }
    this.solid.sort(nearFirst);
    this.glass.sort(farFirst);
  }

  visit(node) {
    if (!node.visible && !this.warming) return;
    if (node instanceof Mesh && node.geometry) {
      const inst = node.instances;
      if (!inst || inst.count) {
        let item = this.items.get(node);
        if (!item) this.items.set(node, (item = { mesh: node, center: [0, 0, 0], radius: 0, distance: 0, mirrored: false, shadow: false, level: 0, levels: [], set: null }));
        worldBounds(item);
        item.distance = vec3.distance(item.center, this.eye) - item.radius;
        if (!inst) item.level = lodLevel(node.lods, item.distance);
        if (this.warming || item.distance < Math.min(node.maxDistance, this.quality.maxDistance)) this.draws.push(item);
      }
    } else if (node instanceof SpotLight && this.spots.length < MAX_SPOTS && node.intensity > 0) {
      const s = this.spotPool[this.spots.length], w = node.world, a = node.angle * Math.PI / 180;
      vec3.set(s.position, w[12], w[13], w[14]);
      vec3.normalize(s.direction, vec3.set(s.direction, -w[8], -w[9], -w[10]));
      vec3.scale(s.color, node.color, node.intensity);
      s.cosInner = Math.cos(a * (1 - node.softness));
      s.cosOuter = Math.cos(a);
      s.range = node.range;
      this.spots.push(s);
    }
    const children = node.children;
    for (let i = 0; i < children.length; i++) this.visit(children[i]);
  }

  /**
   * Chọn từng instance cho hình chính và cho bóng đổ, chia theo mức lưới, rồi gửi lên một buffer:
   * [hình chính mức 0 | mức 1... | bóng mức 0 | mức 1...]. Danh sách y như khung trước thì không gửi lại.
   */
  selectInstances(item, seen) {
    const { mesh, set } = item, { matrices, count, version } = mesh.instances, { spheres } = set, lods = mesh.lods;
    const levels = 1 + (lods?.length ?? 0), all = this.warming || !!mesh.skin;
    const ex = this.eye[0], ey = this.eye[1], ez = this.eye[2];
    const limit = Math.min(mesh.maxDistance, this.quality.maxDistance);
    if (this.marks.length < count) this.marks = new Uint8Array(count * 2);
    const marks = this.marks;
    let near = Infinity;
    for (let i = 0; i < count; i++) {
      let mark = 0;
      if (this.warming && i) mark = 0; // vẽ thử thì một bản là đủ
      else if (all) mark = (seen ? 1 : 0) | (item.shadow ? 16 : 0);
      else {
        const x = spheres[i * 4], y = spheres[i * 4 + 1], z = spheres[i * 4 + 2], r = spheres[i * 4 + 3];
        const dx = x - ex, dy = y - ey, dz = z - ez, d = Math.sqrt(dx * dx + dy * dy + dz * dz) - r;
        if (d < limit) {
          const level = levels > 1 ? lodLevel(lods, d) + 1 : 1;
          if (seen && inFrustum(this.planes, x, y, z, r)) {
            mark = level;
            if (d < near) near = d;
          }
          if (item.shadow && inShadow(this.shadow.matrix, x, y, z, r)) mark |= level << 4;
        }
      }
      marks[i] = mark;
    }
    if (near < Infinity) item.distance = near; // thứ tự vẽ theo bản gần nhất, không theo khối bao cả bãi
    const { ids, starts } = set;
    let n = 0, dirty = set.sent !== version;
    for (let pass = 0; pass < 2; pass++) {
      for (let level = 1; level <= levels; level++) {
        starts[pass * levels + level - 1] = n;
        for (let i = 0; i < count; i++) {
          if (((marks[i] >> (pass * 4)) & 15) !== level) continue;
          if (ids[n] !== i) { ids[n] = i; dirty = true; }
          n++;
        }
      }
    }
    starts[2 * levels] = n;
    if (!dirty && n <= set.sentCount) return;
    set.sent = version;
    set.sentCount = n;
    if (!n) return;
    if (this.instanceScratch.length < n * 16) this.instanceScratch = new Float32Array(n * 32);
    const out = this.instanceScratch;
    for (let i = 0; i < n; i++) for (let k = 0, a = ids[i] * 16, b = i * 16; k < 16; k++) out[b + k] = matrices[a + k];
    const gl = this.gl;
    item.instanceBuffer ??= gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, item.instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, out, gl.DYNAMIC_DRAW, 0, n * 16);
  }

  // ---------- Vẽ vật ----------
  drawItem(item, shadow) {
    const mesh = item.mesh, lods = mesh.lods;
    if (!mesh.instances) {
      this.draw(item, item.level, item.level ? lods[item.level - 1].geometry : mesh.geometry, shadow, 0, 1);
      return;
    }
    const levels = 1 + (lods?.length ?? 0), starts = item.set.starts;
    for (let l = 0; l < levels; l++) {
      const k = (shadow ? levels : 0) + l, first = starts[k], count = starts[k + 1] - first;
      if (count) this.draw(item, l, l ? lods[l - 1].geometry : mesh.geometry, shadow, first, count);
    }
  }

  draw(item, level, geo, shadow, first, instances) {
    const gl = this.gl, { mesh } = item, mat = mesh.material, flags = this.meshFlags(mesh, geo);
    const p = this.startMeshProgram(flags, shadow ? 0 : this.quality.shadowTaps);
    const u = (p.uniforms ? p : finishProgram(gl, p)).uniforms, state = this.meshLevel(item, level, geo);
    if (mesh.skin) this.uploadJoints(mesh, item);
    this.useProgram(p, u, flags, shadow);
    gl.uniformMatrix4fv(u.uWorld, false, mesh.world);
    if (flags & F.SWAY) gl.uniform3f(u.uSway, mat.sway, geo.min[1], Math.max(geo.max[1] - geo.min[1], 1e-3));
    if (flags & F.SKINNED) bindTexture(gl, JOINT_UNIT, item.jointTex, u.uJoints);
    this.useMaterial(mat, u, flags, shadow);
    gl.frontFace(item.mirrored ? gl.CW : gl.CCW);
    gl.bindVertexArray(state.vao);
    const n = state.geo.count;
    if (mesh.instances) {
      // WebGL2 không có "bắt đầu từ instance thứ k" nên dời con trỏ buffer
      if (state.offset !== first) {
        state.offset = first;
        gl.bindBuffer(gl.ARRAY_BUFFER, item.instanceBuffer);
        for (let i = 0; i < 4; i++) gl.vertexAttribPointer(ATTRIB.instance + i, 4, gl.FLOAT, false, 64, first * 64 + i * 16);
      }
      if (geo.indices) gl.drawElementsInstanced(gl.TRIANGLES, n, state.geo.indexType, 0, instances);
      else gl.drawArraysInstanced(gl.TRIANGLES, 0, n, instances);
    } else if (geo.indices) gl.drawElements(gl.TRIANGLES, n, state.geo.indexType, 0);
    else gl.drawArrays(gl.TRIANGLES, 0, n);
    this.stats.drawCalls++;
    this.stats.triangles += (n / 3) * instances;
  }

  /** Đổi program khi cần, gán uniform chung của khung hình. */
  useProgram(p, u, flags, shadow) {
    if (this.current === p) return;
    const gl = this.gl;
    this.current = p;
    this.material = null;
    gl.useProgram(p.program);
    // Uniform chung của khung hình nằm lại trong program, mỗi khung chỉ gán một lần
    if (p.frame !== this.frame) {
      p.frame = this.frame;
      gl.uniformMatrix4fv(u.uViewProjection, false, shadow ? this.shadow.matrix : this.ctx.camera.viewProjection);
      if (flags & F.SWAY) gl.uniform1f(u.uSwayTime, this.ctx.time);
      if (!shadow) {
        setWaterUniforms(gl, u, this.ctx);
        this.setShadowUniforms(u);
        gl.uniform1f(u.uLodBias, Math.log2(this.size[2])); // texture nét theo cỡ màn hình, không theo cỡ cảnh nhỏ
      }
    }
  }

  useMaterial(mat, u, flags, shadow) {
    if (this.material === mat) return;
    const gl = this.gl;
    this.material = mat;
    if (flags & F.PLANT) this.flow.setUniforms(gl, u, mat.plant);
    if (flags & F.MASK || (!shadow && flags & F.HAS_MAP)) bindTexture(gl, 0, this.texture(mat.map, 'color', mat.alphaMode === 'OPAQUE'), u.uMap);
    if (flags & F.MASK) gl.uniform1f(u.uAlphaCutoff, mat.alphaCutoff);
    if (shadow) {
      if (flags & F.MASK) gl.uniform1f(u.uUvScale, mat.uvScale);
    } else {
      if (flags & F.HAS_NORMAL_MAP) bindTexture(gl, 1, this.texture(mat.normalMap, 'normal', true), u.uNormalMap);
      if (flags & F.HAS_ORM_MAP) bindTexture(gl, 2, this.texture(mat.ormMap, 'data', true), u.uOrmMap);
      if (flags & F.HAS_EMISSIVE_MAP) bindTexture(gl, 3, this.texture(mat.emissiveMap, 'color', true), u.uEmissiveMap);
      gl.uniform4fv(u.uColor, mat.color);
      gl.uniform3fv(u.uEmissive, mat.emissive);
      gl.uniform4f(u.uSurface, mat.metallic, mat.roughness, mat.normalScale, mat.translucency);
      gl.uniform2f(u.uMisc, mat.uvScale, mat.caustics);
    }
    if (mat.doubleSided) gl.disable(gl.CULL_FACE);
    else gl.enable(gl.CULL_FACE);
  }

  setShadowUniforms(u) {
    const s = this.shadow;
    if (u.uShadow) bindTexture(this.gl, SHADOW_UNIT, s.tex, u.uShadow);
    this.gl.uniformMatrix4fv(u.uShadowMatrix, false, s.texMatrix);
    this.gl.uniform3f(u.uShadowInfo, 1 / s.size, SHADOW_RANGE / s.size, s.size > 1 ? 1 : 0);
  }

  placeShadow(camera) {
    const s = this.shadow, w = camera.world, h = SHADOW_RANGE / 2, view = this.shadowView;
    // Tâm vùng bóng nằm trước mắt, khóa theo texel để bóng không rung khi bơi
    const f = vec3.normalize([0, 0, 0], [-w[8], 0, -w[10]]);
    const center = [w[12] + f[0] * h * 0.7, Math.min(w[13], 0) - 2, w[14] + f[2] * h * 0.7];
    const up = Math.abs(this.sunDirection[1]) > 0.99 ? [0, 0, 1] : [0, 1, 0];
    mat4.lookAt(view, this.sunDirection, [0, 0, 0], up);
    const c = vec3.transformMat4(center, center, view), texel = SHADOW_RANGE / s.size;
    const x = Math.round(c[0] / texel) * texel, y = Math.round(c[1] / texel) * texel;
    mat4.ortho(s.matrix, x - h, x + h, y - h, y + h, -c[2] - 45, -c[2] + 45);
    mat4.multiply(s.matrix, s.matrix, view);
    mat4.multiply(s.texMatrix, SHADOW_BIAS, s.matrix);
  }

  renderShadow() {
    const gl = this.gl, s = this.shadow;
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.fb);
    gl.viewport(0, 0, s.size, s.size);
    gl.depthMask(true);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    this.resetState();
    for (const item of this.draws) if (item.shadow) this.drawItem(item, true);
    for (const s of this.sources) s.draw(this, 'shadow');
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  /** Gọi trước mỗi loạt vật: chặng khác có thể đã đổi program và texture. */
  resetState() {
    this.current = null;
    this.material = null;
  }

  // ---------- Hậu kỳ ----------
  /** Chọn program và khung đích cho một lượt phủ kín màn hình, trả uniform để gán. Xong thì gọi fill(). */
  begin(name, target) {
    const gl = this.gl, p = finishProgram(gl, this.startPostProgram(name));
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.fb);
    gl.viewport(0, 0, target.width, target.height);
    gl.useProgram(p.program);
    return p.uniforms;
  }

  fill() {
    const gl = this.gl;
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.stats.drawCalls++;
  }

  render(scene, camera, time, dt) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    const t = this.targets, { width, height } = t.main, timer = this.profiler;
    this.frame++;
    this.stats.drawCalls = this.stats.triangles = 0;
    scene.updateWorld();
    camera.updateWorld();
    camera.updateMatrices(width / height);
    frustumPlanes(this.planes, camera.viewProjection);
    this.placeShadow(camera);
    const depth = Math.max(-camera.world[13], 0);
    const water = waterAt(this.water, depth), ctx = this.ctx;
    this.collect(scene, camera);
    ctx.camera = camera;
    ctx.time = time;
    ctx.dt = dt;
    ctx.water = water;
    ctx.spots = this.spots;
    ctx.width = width;
    ctx.height = height;
    ctx.depthTexture = t.depth;
    ctx.caustics = this.causticsSource ? this.texture(this.causticsSource) : this.whiteCaustics;
    ctx.sunDirection = this.sunDirection;
    ctx.sunColor = this.sunColor;
    ctx.ambient = this.ambient;
    gl.disable(gl.BLEND);
    for (const s of this.sources) s.prepare(this, camera, time, dt);
    timer?.begin('shadow');
    this.renderShadow();

    // Vật đặc: gần vẽ trước để card đồ họa bỏ được điểm bị che
    timer?.begin('opaque');
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.main.fb);
    gl.viewport(0, 0, width, height);
    // Xóa cả màu dù nền sẽ phủ kín: card điện thoại khỏi phải đọc lại khung hình cũ
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.resetState();
    for (const item of this.solid) this.drawItem(item, false);
    for (const s of this.sources) s.draw(this, 'solid');

    timer?.begin('water');
    const invVP = mat4.invert(this.invViewProjection, camera.viewProjection);
    gl.disable(gl.CULL_FACE);
    gl.frontFace(gl.CCW);
    // Mắt chìm hẳn: mặt nước là lớp đục nên vẽ trước, nền chỉ tô chỗ còn trống. Không có mặt nước trong khung thì bỏ lượt.
    // Mắt ở trên hoặc sát mặt nước: vẽ sau nền vì phải trộn lên cảnh dưới nước.
    const deep = this.eye[1] < DEEP;
    if (deep && this.surfaceInView(invVP, water)) this.drawSurface(ctx);
    gl.depthMask(false);
    gl.depthFunc(gl.LEQUAL);
    this.drawBackground(ctx, invVP);
    gl.depthFunc(gl.LESS);
    if (!deep) {
      gl.depthMask(true);
      this.drawSurface(ctx);
      gl.depthMask(false);
    }
    if (this.glass.length || this.sources.length) {
      timer?.begin('glass');
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      this.resetState();
      for (const item of this.glass) this.drawItem(item, false);
      for (const s of this.sources) s.draw(this, 'glass');
      gl.disable(gl.BLEND);
      gl.frontFace(gl.CCW);
    }
    if (t.msaaFb) {
      timer?.begin('resolve');
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.msaaFb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.sceneFb);
      gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.msaaFb);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, this.msaaAttachments);
    }

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    if (t.atmosphere) {
      timer?.begin('atmosphere');
      this.renderAtmosphere(ctx, invVP);
    }

    // Hệ thống tự vẽ (hạt)
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.colorFb);
    gl.viewport(0, 0, width, height);
    if (this.passes.length && !this.warming) {
      timer?.begin('particles');
      for (const p of this.passes) p.render(ctx);
    }
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    if (t.bloom.length) {
      timer?.begin('bloom');
      this.renderBloom();
    }
    timer?.begin('composite');
    const g = this.grade;
    // Mắt thích nghi: bù khoảng 60% phần sáng mất theo độ sâu
    const exposure = 0.9 * g.exposure * Math.min(Math.exp(0.6 * water.kd[1] * depth), 4);
    // 0,45 x c: phần ánh sáng lệch góc nhẹ. Bán kính 0,35 độ quy ra điểm ảnh
    const optics = [camera.near, camera.far, 0.0061 * camera.projection[5] * height * 0.5, depth > 0 ? water.c[1] * 0.45 : 0];
    if (depth > 0 || this.warming) {
      const sea = this.begin('sea', t.sea);
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, this.colorAttachment);
      bindTexture(gl, 0, t.color, sea.uSource);
      bindTexture(gl, 1, t.depth, sea.uDepth);
      gl.uniform4fv(sea.uOptics, optics);
      this.fill();
    }
    // Lúc nạp trước thì không đụng vào màn hình
    const u = this.begin('composite', this.warming && t.atmosphere ? t.atmosphere : t.composite);
    if (t.composite !== t.screen) gl.invalidateFramebuffer(gl.FRAMEBUFFER, this.colorAttachment);
    bindTexture(gl, 0, t.color, u.uSource);
    bindTexture(gl, 1, t.bloom[0]?.tex ?? null, u.uBloom);
    bindTexture(gl, 2, t.depth, u.uDepth);
    bindTexture(gl, 3, t.sea.tex, u.uSea);
    gl.uniform4fv(u.uOptics, optics);
    gl.uniform4f(u.uGrade, exposure, t.bloom.length ? g.bloom * (t.bloom.length + 1) / t.bloom.length : 0, g.vignette, time);
    this.fill();
    if (t.composite !== t.screen && !this.warming) {
      timer?.begin('upscale');
      const s = this.begin('upscale', t.screen);
      bindTexture(gl, 0, t.composite.tex, s.uSource);
      gl.uniform1f(s.uSharp, 0.15);
      this.fill();
    }
    timer?.collect();
    if (!this.warming) this.compressNext();
    gl.bindVertexArray(null);
    gl.depthMask(true);
  }

  drawBackground(ctx, invVP) {
    const gl = this.gl, u = this.begin(`background-${this.qualityName}`, this.targets.main);
    setWaterUniforms(gl, u, ctx);
    gl.uniformMatrix4fv(u.uInvViewProjection, false, invVP);
    this.fill();
  }

  /** Mắt dưới nước: có điểm ảnh nào nhìn lên đủ dốc để thấy mặt nước trước khi nó chìm hẳn vào màu nước không. */
  surfaceInView(invVP, water) {
    if (this.warming) return true;
    let up = -1;
    for (let i = 0; i < 9; i++) {
      const x = i % 3 - 1, y = (i / 3 | 0) - 1, at = (k) => invVP[k] * x + invVP[4 + k] * y + invVP[8 + k] + invVP[12 + k], w = at(3);
      const dy = at(1) / w - this.eye[1];
      up = Math.max(up, dy / Math.hypot(at(0) / w - this.eye[0], dy, at(2) / w - this.eye[2]));
    }
    return Math.min(water.c[1], water.c[2]) * (-this.eye[1] - 0.3) < 7 * (up + 0.02); // 7: còn dưới một phần nghìn ánh sáng
  }

  drawSurface(ctx) {
    const gl = this.gl, deep = this.eye[1] < DEEP, grid = this.eye[1] < -1.5 && this.qualityName !== 'low' ? 'deep' : 'near', s = this.geometryBuffers(this.surfaces[grid]);
    if (!this.surfaceVaos[grid]) {
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, s.buffers.positions);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, s.buffers.indices);
      this.surfaceVaos[grid] = vao;
    }
    const p = finishProgram(gl, this.startPostProgram(`surface-${this.qualityName}`));
    gl.useProgram(p.program);
    gl.disable(gl.CULL_FACE);
    setWaterUniforms(gl, p.uniforms, ctx);
    gl.uniformMatrix4fv(p.uniforms.uViewProjection, false, ctx.camera.viewProjection);
    gl.uniform1f(p.uniforms.uGrowth, ringGrowth(SURFACE_RINGS[grid]));
    gl.bindVertexArray(this.surfaceVaos[grid]);
    if (!deep) gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawElements(gl.TRIANGLES, s.count, s.indexType, 0);
    gl.disable(gl.BLEND);
    this.stats.drawCalls++;
    this.stats.triangles += s.count / 3;
  }

  renderAtmosphere(ctx, invVP) {
    const gl = this.gl, t = this.targets, { near, far, projection } = ctx.camera, q = this.quality;
    const begin = (name, target) => {
      const u = this.begin(name, target);
      bindTexture(gl, 0, t.depth, u.uDepth);
      if (u.uNearFar) gl.uniform2f(u.uNearFar, near, far);
      return u;
    };
    let u = begin(`ao-${q.aoTaps}`, t.ao);
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, this.colorAttachment);
    setWaterUniforms(gl, u, ctx);
    gl.uniform2f(u.uTan, 1 / projection[0], 1 / projection[5]);
    this.fill();
    // Mắt trên mặt nước thì không có tia: dùng ảnh đen, khỏi chạy lượt này
    const rays = this.warming || (this.eye[1] < 0 && this.grade.rays > 0);
    if (rays) {
      u = begin(`rays-${q.rays}`, t.rays);
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, this.colorAttachment);
      setWaterUniforms(gl, u, ctx);
      this.setShadowUniforms(u);
      gl.uniformMatrix4fv(u.uInvViewProjection, false, invVP);
      gl.uniform1f(u.uRays, this.grade.rays);
      this.fill();
    }
    u = begin('atmosphereBlur', t.atmosphere);
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, this.colorAttachment);
    bindTexture(gl, 1, t.ao.tex, u.uAo);
    bindTexture(gl, 2, rays ? t.rays.tex : this.black, u.uRayTex);
    this.fill();
    u = begin('atmosphereApply', t.apply);
    bindTexture(gl, 1, t.atmosphere.tex, u.uSource);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(gl.ONE, gl.SRC_ALPHA, gl.ZERO, gl.ONE);
    this.fill();
    gl.disable(gl.BLEND);
  }

  renderBloom() {
    const gl = this.gl, { bloom, color } = this.targets;
    for (let i = 0; i < bloom.length; i++) {
      const u = this.begin(i ? 'bloomDown' : 'bloomFirst', bloom[i]);
      gl.invalidateFramebuffer(gl.FRAMEBUFFER, this.colorAttachment);
      bindTexture(gl, 0, i ? bloom[i - 1].tex : color, u.uSource);
      this.fill();
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = bloom.length - 1; i > 0; i--) {
      const u = this.begin('bloomUp', bloom[i - 1]);
      bindTexture(gl, 0, bloom[i].tex, u.uSource);
      this.fill();
    }
    gl.disable(gl.BLEND);
  }
}

function meshSource(flags, taps, flow) {
  const d = Object.fromEntries(FLAGS.filter((name) => flags & F[name]).map((name) => [name, 1]));
  const withFlow = (src) => (flags & F.PLANT ? src.replace('/*FLOW*/', flow.glsl) : src);
  return taps ? [withFlow(MESH_VS), MESH_FS, { ...d, SHADOW_TAPS: taps }] : [withFlow(SHADOW_VS), SHADOW_FS, d];
}

/** Nguồn của các shader không thuộc vật. Số trong tên là tham số của mức đồ họa. */
function postSource(name) {
  const [kind, a] = name.split('-');
  switch (kind) {
    case 'background': return [FULLSCREEN_VS, BACKGROUND_FS, SURFACE_DEFINES[a]];
    case 'surface': return [SURFACE_VS, SURFACE_FS, SURFACE_DEFINES[a]];
    case 'ao': return [FULLSCREEN_VS, POST.AO_FS, { AO_TAPS: a }];
    case 'rays': return [FULLSCREEN_VS, POST.RAYS_FS, { RAY_STEPS: a }];
    case 'atmosphereBlur': return [FULLSCREEN_VS, POST.ATMOSPHERE_BLUR_FS];
    case 'atmosphereApply': return [FULLSCREEN_VS, POST.ATMOSPHERE_APPLY_FS];
    case 'upscale': return [FULLSCREEN_VS, SPATIAL_FS];
    case 'bloomFirst': return [FULLSCREEN_VS, POST.BLOOM_FIRST_FS];
    case 'bloomDown': return [FULLSCREEN_VS, POST.BLOOM_DOWN_FS];
    case 'bloomUp': return [FULLSCREEN_VS, POST.BLOOM_UP_FS];
    case 'sea': return [FULLSCREEN_VS, POST.SEA_FS];
    default: return [FULLSCREEN_VS, POST.COMPOSITE_FS];
  }
}

// ---------- Khối bao ----------
// Đung đưa: hai sóng cộng lại lệch nhiều nhất khoảng 1,6 lần biên độ
const SWAY_REACH = 1.6;
const box = new Float64Array(6);

/** Ghi cầu bao trong world vào item, gồm mọi instance. */
function worldBounds(item) {
  const { mesh, center } = item, g = mesh.geometry, w = mesh.world;
  if (mesh.instances) instanceSpheres(item);
  if (mesh.skin) { skinBounds(item); return; }
  item.mirrored = determinant3(w) < 0;
  if (mesh.instances) {
    vec3.copy(center, item.set.center);
    item.radius = item.set.radius;
    return;
  }
  vec3.transformMat4(center, g.center, w);
  item.radius = g.radius * maxScale(w, 0) + mesh.material.sway * SWAY_REACH;
}

/** Cầu bao từng instance trong world. Chỉ tính lại khi instance, lưới hoặc ma trận của mesh đổi. */
function instanceSpheres(item) {
  const { mesh } = item, { matrices, count, version } = mesh.instances, g = mesh.geometry, w = mesh.world, sway = mesh.material.sway;
  const levels = 1 + (mesh.lods?.length ?? 0);
  let s = item.set;
  if (!s || s.ids.length < count * 2 || s.levels !== levels) {
    s = item.set = {
      levels, spheres: new Float32Array(count * 4), ids: new Uint32Array(count * 2), starts: new Uint32Array(levels * 2 + 1),
      world: new Float32Array(16), center: [0, 0, 0], radius: 0, geometry: null, geometryVersion: 0, version: -1, sway: 0, sent: -1, sentCount: 0,
    };
  }
  let same = s.version === version && s.geometry === g && s.geometryVersion === g.version && s.sway === sway;
  for (let k = 0; same && k < 16; k++) same = s.world[k] === w[k];
  if (same) return;
  s.version = version;
  s.geometry = g;
  s.geometryVersion = g.version;
  s.sway = sway;
  s.world.set(w);
  const [cx, cy, cz] = g.center;
  let radius = g.radius;
  for (let i = 1; i < levels; i++) {
    const l = mesh.lods[i - 1].geometry;
    radius = Math.max(radius, l.radius + vec3.distance(l.center, g.center));
  }
  radius *= maxScale(w, 0);
  box.fill(-Infinity);
  for (let i = 0; i < count; i++) {
    const m = i * 16, r = radius * maxScale(matrices, m) + sway * SWAY_REACH;
    const x = matrices[m] * cx + matrices[m + 4] * cy + matrices[m + 8] * cz + matrices[m + 12];
    const y = matrices[m + 1] * cx + matrices[m + 5] * cy + matrices[m + 9] * cz + matrices[m + 13];
    const z = matrices[m + 2] * cx + matrices[m + 6] * cy + matrices[m + 10] * cz + matrices[m + 14];
    for (let k = 0; k < 3; k++) {
      const p = w[k] * x + w[4 + k] * y + w[8 + k] * z + w[12 + k];
      s.spheres[i * 4 + k] = p;
      box[k] = Math.max(box[k], r - p);
      box[3 + k] = Math.max(box[3 + k], p + r);
    }
    s.spheres[i * 4 + 3] = r;
  }
  for (let k = 0; k < 3; k++) s.center[k] = (box[3 + k] - box[k]) / 2;
  s.radius = Math.hypot(box[3] + box[0], box[4] + box[1], box[5] + box[2]) / 2;
}

/** Mesh có xương: khối bao gốc không nói gì về tư thế hiện tại, nên lấy theo vị trí các khớp. */
function skinBounds(item) {
  const joints = item.mesh.skin.joints;
  box.fill(-Infinity);
  for (let i = 0; i < joints.length; i++) {
    const w = joints[i].world;
    for (let k = 0; k < 3; k++) {
      box[k] = Math.max(box[k], -w[12 + k]);
      box[3 + k] = Math.max(box[3 + k], w[12 + k]);
    }
  }
  for (let k = 0; k < 3; k++) item.center[k] = (box[3 + k] - box[k]) / 2;
  item.radius = Math.hypot(box[3] + box[0], box[4] + box[1], box[5] + box[2]) * 0.8 + 0.1;
  // Ma trận của mesh triệt tiêu trong shader, chiều lật là của khớp x ma trận gốc
  item.mirrored = determinant3(joints[0].world) * determinant3(item.mesh.skin.inverseBind) < 0;
}

/** lods: [{ distance, geometry }] xếp gần tới xa. 0 là lưới gốc. */
function lodLevel(lods, distance) {
  let level = 0;
  if (lods) while (level < lods.length && distance >= lods[level].distance) level++;
  return level;
}

const maxScale = (m, o) => Math.sqrt(Math.max(
  m[o] * m[o] + m[o + 1] * m[o + 1] + m[o + 2] * m[o + 2], m[o + 4] * m[o + 4] + m[o + 5] * m[o + 5] + m[o + 6] * m[o + 6],
  m[o + 8] * m[o + 8] + m[o + 9] * m[o + 9] + m[o + 10] * m[o + 10],
));
const determinant3 = (m) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]);

/** 6 mặt của khung nhìn, pháp tuyến đơn vị hướng vào trong. */
function frustumPlanes(out, vp) {
  for (let i = 0; i < 6; i++) {
    const k = i >> 1, s = i & 1 ? -1 : 1, o = i * 4;
    const a = vp[3] + s * vp[k], b = vp[7] + s * vp[4 + k], c = vp[11] + s * vp[8 + k], l = Math.hypot(a, b, c) || 1;
    out[o] = a / l; out[o + 1] = b / l; out[o + 2] = c / l; out[o + 3] = (vp[15] + s * vp[12 + k]) / l;
  }
}

function inFrustum(p, x, y, z, r) {
  for (let o = 0; o < 24; o += 4) if (p[o] * x + p[o + 1] * y + p[o + 2] * z + p[o + 3] < -r) return false;
  return true;
}

/** Cầu có chạm vùng bóng đổ không (bỏ qua chiều sâu, vùng bóng rất dày). */
function inShadow(m, x, y, z, r) {
  const limit = 1 + r / (SHADOW_RANGE / 2);
  return Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) < limit && Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) < limit;
}
