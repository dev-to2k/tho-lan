// WebGLRenderer kiểu three.js chạy trên renderer của engine.
// Mỗi khung: duyệt cây Object3D thành danh sách lượt vẽ, mượn thẳng matrixWorld và mảng đỉnh, không dựng cây Node thứ hai.
// Bóng đổ và program mượn của engine (src/renderer.js); khung đích và hậu kỳ do game điều khiển như với three.
import { Renderer } from '../src/renderer.js';
import { finishProgram, programReady, startProgram } from '../src/gl.js';
import { AdditiveBlending, BackSide, CustomBlending, DoubleSide, NoBlending, NoToneMapping, OneFactor, OneMinusSrcAlphaFactor, PCFShadowMap, SrcAlphaFactor, ZeroFactor } from './materials.js';
import { Frustum, Matrix4, Sphere, Vector3 } from './math.js';
import { compressTexture } from '../src/texture-compress.js';
import { BufferAttribute, BufferGeometry } from './geometry.js';
import { MAX_SPOTS, ShaderChunk, rawShader, shadowShader, standardShader } from './shaders.js';
import { DataArrayTexture, DataTexture, LinearSRGBColorSpace, MirroredRepeatWrapping, RepeatWrapping, SRGBColorSpace, Texture, createTarget, uploadTexture } from './textures.js';

export { ShaderChunk };

const SHADOW_UNIT = 5, JOINT_UNIT = 6, UPLOAD_UNIT = 8;
// Ảnh riêng của từng program lấy các unit còn lại; post của engine giữ 0, 1
const MAP_UNITS = { uMap: 0, uNormalMap: 1, uOrmMap: 2, uEmissiveMap: 3, uShadow: SHADOW_UNIT, uJoints: JOINT_UNIT };
const FREE_UNITS = [4, 7, 9, 10, 11, 12, 13, 14, 15, 3, 2, 1, 0];
// Ảnh 1 điểm: khỏi tải hình vân sáng mặc định của engine
const BLANK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);

const ATTRIBUTES = { aPosition: 'position', aNormal: 'normal', aUv: 'uv', aColor: 'color', aJoints: 'skinIndex', aWeights: 'skinWeight' };
const nearFirst = (a, b) => a.order - b.order || a.distance - b.distance;
const farFirst = (a, b) => a.order - b.order || b.distance - a.distance;
const nextTurn = () => new Promise((resolve) => setTimeout(resolve, 4));
const _m = new Matrix4(), _v = new Vector3();

const FLAGS = ['INSTANCED', 'SKINNED', 'VCOLOR', 'COLOR_ALPHA', 'INSTANCE_COLOR', 'MASK', 'BLEND', 'DOUBLE_SIDED', 'HAS_MAP', 'HAS_NORMAL_MAP', 'HAS_ORM_MAP', 'NO_AO', 'HAS_EMISSIVE_MAP'];
const F = Object.fromEntries(FLAGS.map((name, i) => [name, 1 << i]));
const SHADOW_FLAGS = F.INSTANCED | F.SKINNED | F.MASK;

class CompatRenderer extends Renderer {
  constructor(canvas, owner) {
    super(canvas, { quality: 'high', compress: !!globalThis.ENGINE_COMPRESS, causticsUrl: BLANK });
    this.owner = owner;
    this.cam = { view: new Float32Array(16), projection: new Float32Array(16), viewProjection: new Float32Array(16), eye: new Vector3() };
    this.frustum = new Frustum();
    this.target = null; // khung đích đang chọn, null là màn hình
    // Một tam giác phủ kín màn hình cho các lượt hậu kỳ
    const screen = new BufferGeometry();
    screen.setAttribute('position', new BufferAttribute(new Float32Array([-1, 3, 0, -1, -1, 0, 3, -1, 0]), 3));
    screen.setAttribute('uv', new BufferAttribute(new Float32Array([0, 2, 0, 0, 2, 0]), 2));
    this.quad = { mesh: {}, geometry: screen, material: null, world: IDENTITY, mirrored: false, states: new Map() };
    this.backdrop = [];
    this.opaqueRaw = [];
    this.lights = [];
    this.sun = null;
    this.skyData = new Float32Array(27);
    this.spotData = { position: new Float32Array(3 * MAX_SPOTS), direction: new Float32Array(3 * MAX_SPOTS), color: new Float32Array(3 * MAX_SPOTS), cone: new Float32Array(4 * MAX_SPOTS) };
    this.spotCount = 0;
    this.shadowRange = 1;
  }

  initGL() {
    super.initGL();
    const gl = this.gl;
    this.uploads = new WeakMap(); // Texture, BufferAttribute -> tài nguyên trên card
    this.compiled = new WeakMap(); // Material -> shader đã dựng
    this.drawItems = new WeakMap(); // Mesh -> lượt vẽ
    this.shaderCache = new Map(); // nguồn -> program, vật liệu cùng mã dùng chung
    this.packed = new WeakMap(); // Texture -> bản nén, chỉ dùng cho ảnh bề mặt của vật liệu
    this.textureCount = 0;
    this.bound = new Array(16).fill(null);
    this.blank2D = uploadTexture(gl, new DataTexture(new Uint8Array([255, 255, 255, 255])), 1).handle;
    this.blankArray = uploadTexture(gl, new DataArrayTexture(new Uint8Array(4)), 1).handle;
  }

  // ---------- Dữ liệu lên card ----------
  /** Dọn tài nguyên khi game gọi dispose(), mỗi vật chỉ nghe một lần. */
  watch(object, free) {
    const listener = () => { object.removeEventListener('dispose', listener); free(); };
    object.addEventListener('dispose', listener);
  }

  threeTexture(texture) {
    let g = this.uploads.get(texture);
    if (texture.isRenderTargetTexture || texture.isDepthTexture) return g; // chưa vẽ vào thì chưa có gì
    if (g?.version === texture.version) return g;
    const gl = this.gl;
    if (g) gl.deleteTexture(g.handle);
    else {
      this.textureCount++;
      this.watch(texture, () => {
        gl.deleteTexture(this.uploads.get(texture)?.handle ?? null);
        this.uploads.delete(texture);
        this.textureCount--;
      });
    }
    g = { ...uploadTexture(gl, texture, this.qualityName === 'low' ? 2 : 8), version: texture.version };
    this.uploads.set(texture, g);
    this.bound.fill(null);
    return g;
  }

  /** Ảnh bề mặt: bản nén nếu bật nén và nén được, không thì bản thường. */
  mapHandle(texture, kind, opaque) {
    if (!this.compress || texture.flipY || texture.isDataArrayTexture || texture.wrapS === MirroredRepeatWrapping) return this.threeTexture(texture).handle;
    let g = this.packed.get(texture);
    if (!g || g.version !== texture.version || (g.opaque && !opaque)) {
      const gl = this.gl;
      if (g) gl.deleteTexture(g.handle);
      else {
        this.textureCount++;
        this.watch(texture, () => {
          gl.deleteTexture(this.packed.get(texture)?.handle ?? null);
          this.packed.delete(texture);
          this.textureCount--;
        });
      }
      const source = { source: texture.image, srgb: texture.colorSpace === SRGBColorSpace, repeat: texture.wrapS === RepeatWrapping };
      g = { handle: compressTexture(gl, source, { kind, alpha: opaque ? false : undefined, anisotropy: 8 }), version: texture.version, opaque };
      this.packed.set(texture, g);
      this.bound.fill(null);
    }
    return g.handle ?? this.threeTexture(texture).handle;
  }

  buffer(attribute, target) {
    const gl = this.gl;
    let g = this.uploads.get(attribute);
    if (g && g.version === attribute.version) return g.buffer;
    const { array, updateRanges } = attribute;
    if (!g || g.bytes !== array.byteLength) {
      if (g) gl.deleteBuffer(g.buffer);
      g = { buffer: gl.createBuffer(), bytes: array.byteLength, version: 0 };
      this.uploads.set(attribute, g);
      gl.bindBuffer(target, g.buffer);
      gl.bufferData(target, array, attribute.usage);
    } else {
      gl.bindBuffer(target, g.buffer);
      if (!updateRanges.length) gl.bufferSubData(target, 0, array);
      for (const { start, count } of updateRanges) if (count) gl.bufferSubData(target, start * array.BYTES_PER_ELEMENT, array, start, count);
    }
    g.version = attribute.version;
    return g.buffer;
  }

  disposeGeometry(geometry) {
    const gl = this.gl;
    for (const attribute of [...Object.values(geometry.attributes), geometry.index]) {
      if (!attribute || !this.uploads.has(attribute)) continue;
      gl.deleteBuffer(this.uploads.get(attribute).buffer);
      this.uploads.delete(attribute);
    }
  }

  disposeItem(item) {
    const gl = this.gl, { mesh } = item;
    for (const state of item.states.values()) gl.deleteVertexArray(state.vao);
    item.states.clear();
    for (const attribute of [mesh.instanceMatrix, mesh.instanceColor]) {
      if (!attribute || !this.uploads.has(attribute)) continue;
      gl.deleteBuffer(this.uploads.get(attribute).buffer);
      this.uploads.delete(attribute);
    }
    if (item.jointTex) gl.deleteTexture(item.jointTex);
    this.drawItems.delete(mesh);
  }

  // ---------- Program ----------
  flags(mesh, material, geometry) {
    const { color, uv } = geometry.attributes, cut = material.alphaTest > 0;
    const mr = material.roughnessMap ?? material.metalnessMap;
    return (mesh.isInstancedMesh ? F.INSTANCED : 0) | (mesh.isSkinnedMesh ? F.SKINNED : 0)
      | (material.vertexColors && color ? F.VCOLOR | (color.itemSize === 4 ? F.COLOR_ALPHA : 0) : 0)
      | (mesh.isInstancedMesh && mesh.instanceColor ? F.INSTANCE_COLOR : 0)
      | (cut && material.map ? F.MASK : 0) | (material.transparent ? F.BLEND : 0) | (material.side === DoubleSide ? F.DOUBLE_SIDED : 0)
      | (material.map && uv ? F.HAS_MAP : 0) | (material.normalMap && uv ? F.HAS_NORMAL_MAP : 0)
      | (mr && uv ? F.HAS_ORM_MAP : 0) | (material.aoMap ? 0 : F.NO_AO) | (material.emissiveMap && uv ? F.HAS_EMISSIVE_MAP : 0);
  }

  /** Shader của vật liệu: mã game chèn được gọi một lần cho mỗi vật liệu, mã giống nhau thì chung program. */
  program(item, shadow) {
    const { mesh, material } = item, raw = material.isShaderMaterial;
    let flags = raw ? (mesh.isInstancedMesh ? 1 : 0) : this.flags(mesh, material, mesh.geometry);
    if (shadow) flags = (raw ? this.flags(mesh, material, mesh.geometry) : flags) & SHADOW_FLAGS;
    let entry = this.compiled.get(material);
    if (!entry || entry.version !== material.version) this.compiled.set(material, (entry = { version: material.version, variants: new Map() }));
    const key = shadow ? flags | (1 << 20) : flags;
    let variant = entry.variants.get(key);
    if (variant) return variant;
    const defines = Object.fromEntries(FLAGS.filter((name) => flags & F[name]).map((name) => [name, 1]));
    const { sources, uniforms } = shadow ? shadowShader(defines)
      : raw ? rawShader(material, flags === 1, this.owner) : standardShader(material, { ...defines, SHADOW_TAPS: this.quality.shadowTaps, ...(this.compress ? { PACKED_NORMAL: 1 } : {}) }, this.owner);
    const text = JSON.stringify(sources);
    let program = this.shaderCache.get(text);
    if (!program) this.shaderCache.set(text, (program = startProgram(this.gl, ...sources)));
    variant = { program, uniforms, flags };
    entry.variants.set(key, variant);
    return variant;
  }

  /** Dịch xong thì xếp chỗ: thuộc tính đỉnh, uniform của game, unit cho từng ảnh. */
  finish(p) {
    if (p.custom) return p;
    const gl = this.gl;
    finishProgram(gl, p);
    gl.useProgram(p.program);
    p.attributes = [];
    for (let i = 0, n = gl.getProgramParameter(p.program, gl.ACTIVE_ATTRIBUTES); i < n; i++) {
      const { name } = gl.getActiveAttrib(p.program, i), location = gl.getAttribLocation(p.program, name);
      if (location >= 0) p.attributes.push({ name: ATTRIBUTES[name] ?? name, location });
    }
    const infos = [];
    for (let i = 0, n = gl.getProgramParameter(p.program, gl.ACTIVE_UNIFORMS); i < n; i++) infos.push(gl.getActiveUniform(p.program, i));
    const used = new Set(infos.map((info) => MAP_UNITS[info.name])), free = FREE_UNITS.filter((unit) => !used.has(unit));
    p.custom = infos.map(({ name, type, size }) => {
      const sampler = type === gl.SAMPLER_2D || type === gl.SAMPLER_2D_ARRAY || type === gl.SAMPLER_2D_SHADOW;
      const entry = { name: name.replace(/\[0\]$/, ''), type, size, location: p.uniforms[name.replace(/\[0\]$/, '')], unit: -1 };
      if (!sampler) return entry;
      entry.unit = MAP_UNITS[name] ?? free.shift();
      if (entry.unit === undefined) throw new Error('three-compat: shader dùng quá nhiều ảnh');
      gl.uniform1i(entry.location, entry.unit);
      return entry;
    });
    return p;
  }

  /** Dịch trước shader của cả cây vật thể, kể cả phần đang ẩn. Nhường luồng chính nên game vẫn chạy mượt. */
  async compile(root) {
    const { gl, shaderCache } = this, pending = new Set();
    root.traverse((mesh) => {
      const { material } = mesh;
      if (!(mesh.isMesh || mesh.isPoints) || !material) return;
      pending.add(this.program({ mesh, material }, false).program);
      if (mesh.castShadow && !material.transparent) pending.add(this.program({ mesh, material }, true).program);
    });
    const stale = () => gl.isContextLost() || shaderCache !== this.shaderCache;
    for (const p of pending) {
      while (!stale() && !programReady(gl, p)) await nextTurn();
      if (stale()) return;
      if (p.custom) continue;
      this.finish(p);
      await nextTurn();
    }
  }

  bind(unit, target, handle) {
    if (this.bound[unit] === handle) return;
    this.bound[unit] = handle;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(target, handle);
  }

  /** Gán các uniform có trong `values` ({ tên: { value } }); tên engine tự lo thì không có ở đó. */
  setUniforms(p, values) {
    const gl = this.gl;
    for (const { name, type, location, unit } of p.custom) {
      const entry = values[name];
      if (!entry) continue;
      const v = entry.value;
      if (unit >= 0) {
        const layered = type === gl.SAMPLER_2D_ARRAY;
        const g = v?.isTexture && !!v.isDataArrayTexture === layered ? this.threeTexture(v) : null;
        this.bind(unit, layered ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, g?.handle ?? (layered ? this.blankArray : this.blank2D));
      } else if (type === gl.FLOAT) typeof v === 'number' ? gl.uniform1f(location, v) : gl.uniform1fv(location, v);
      else if (type === gl.INT || type === gl.BOOL) gl.uniform1i(location, v);
      else if (v.isColor) gl.uniform3f(location, v.r, v.g, v.b);
      else if (type === gl.FLOAT_VEC2 && v.isVector2) gl.uniform2f(location, v.x, v.y);
      else if (type === gl.FLOAT_VEC3 && v.isVector3) gl.uniform3f(location, v.x, v.y, v.z);
      else if (type === gl.FLOAT_VEC4 && v.isVector4) gl.uniform4f(location, v.x, v.y, v.z, v.w);
      else if (type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(location, false, v.elements ?? v);
      else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(location, false, v.elements ?? v);
      else throw new Error(`three-compat: chưa gán được uniform ${name}`);
    }
  }

  // ---------- Duyệt cảnh ----------
  /** Vẽ cảnh vào khung đích đang chọn. */
  drawScene(scene, camera) {
    const { cam, gl } = this;
    scene.updateMatrixWorld();
    if (!camera.parent) camera.updateMatrixWorld();
    cam.view.set(camera.matrixWorldInverse.elements);
    cam.projection.set(camera.projectionMatrix.elements);
    cam.viewProjection.set(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements);
    this.frustum.setFromProjectionMatrix(_m);
    cam.eye.setFromMatrixPosition(camera.matrixWorld);
    this.scene = scene;
    this.camera = camera;
    this.found = [];
    this.sun = null;
    this.spotCount = 0;
    this.gather(scene);
    this.skyData.fill(0);
    const sky = scene.environment?.sky;
    if (sky) for (let i = 0; i < 27; i++) this.skyData[i] = sky[i] * scene.environmentIntensity;
    this.startDrawing();
    this.placeShadow();
    this.collect();
    gl.disable(gl.BLEND);
    gl.depthFunc(gl.LEQUAL);
    this.renderShadow();

    this.useTarget();
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    this.resetState();
    for (const item of this.solid) this.drawItem(item, false);
    for (const item of this.opaqueRaw) this.drawItem(item, false);
    // Vòm nền ép về xa nhất, chỉ vẽ chỗ chưa có gì nên không tốn công như three
    gl.depthRange(1, 1);
    gl.depthMask(false);
    for (const item of this.backdrop) this.drawItem(item, false);
    gl.depthRange(0, 1);
    if (this.glass.length) {
      gl.enable(gl.BLEND);
      this.resetState();
      for (const item of this.glass) this.drawItem(item, false);
      gl.disable(gl.BLEND);
    }
    this.endDrawing();
  }

  /** Một lượt phủ kín khung đích bằng ShaderMaterial (FullScreenQuad). */
  drawQuad(material) {
    const { gl, quad } = this;
    this.startDrawing();
    this.useTarget();
    gl.disable(gl.DEPTH_TEST);
    gl.depthMask(false);
    if (material.transparent) gl.enable(gl.BLEND);
    quad.material = material;
    this.drawItem(quad, false);
    gl.disable(gl.BLEND);
    this.endDrawing();
  }

  startDrawing() {
    this.frame++;
    this.stats.drawCalls = this.stats.triangles = 0;
    this.resetState();
  }

  /** Trả trạng thái về mặc định, gộp mẫu khử răng cưa. */
  endDrawing() {
    const gl = this.gl, g = this.target && this.targetOf(this.target);
    gl.bindVertexArray(null);
    gl.disable(gl.CULL_FACE);
    gl.frontFace(gl.CCW);
    gl.depthMask(true);
    if (!g || g.fb === g.drawFb) return;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, g.drawFb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, g.fb);
    gl.blitFramebuffer(0, 0, g.width, g.height, 0, 0, g.width, g.height, gl.COLOR_BUFFER_BIT | (g.depth ? gl.DEPTH_BUFFER_BIT : 0), gl.NEAREST);
    gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, this.msaaAttachments);
  }

  // ---------- Khung đích ----------
  targetOf(target) {
    let g = this.uploads.get(target);
    if (g) return g;
    g = createTarget(this.gl, target);
    this.uploads.set(target, g);
    const { texture, depthTexture } = target;
    this.uploads.set(texture, { handle: g.color });
    if (depthTexture) this.uploads.set(depthTexture, { handle: g.depth });
    this.watch(target, () => {
      this.uploads.get(target)?.free();
      for (const x of [target, texture, depthTexture]) if (x) this.uploads.delete(x);
    });
    this.bound.fill(null);
    return g;
  }

  viewport() {
    const { width, height } = this.target ?? this.canvas;
    return [0, 0, width, height];
  }

  useTarget() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target ? this.targetOf(this.target).drawFb : null);
    gl.viewport(...this.viewport());
  }

  clear() {
    const gl = this.gl;
    this.useTarget();
    gl.depthMask(true);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  }

  gather(object) {
    if (!object.visible) return;
    if (object.isLOD && object.autoUpdate) object.update(this.camera);
    if (object.isMesh || object.isPoints) this.addItem(object);
    else if (object.isDirectionalLight) this.sun ??= object;
    else if (object.isSpotLight && object.intensity > 0 && this.spotCount < MAX_SPOTS) this.addSpot(object);
    for (const child of object.children) this.gather(child);
  }

  addSpot(light) {
    const { position, direction, color, cone } = this.spotData, i = this.spotCount++;
    const here = _v.setFromMatrixPosition(light.matrixWorld);
    here.toArray(position, i * 3);
    const aim = new Vector3().setFromMatrixPosition(light.target.matrixWorld).sub(here).normalize();
    aim.toArray(direction, i * 3);
    const { r, g, b } = light.color, k = light.intensity;
    color.set([r * k, g * k, b * k], i * 3);
    cone.set([Math.cos(light.angle * (1 - light.penumbra)), Math.cos(light.angle), light.distance, light.decay], i * 4);
  }

  addItem(mesh) {
    const { material, geometry } = mesh;
    if (!material?.visible) return;
    if (Array.isArray(material)) throw new Error('three-compat: chưa hỗ trợ nhiều vật liệu trên một lưới');
    let item = this.drawItems.get(mesh);
    if (!item || item.geometry !== geometry) {
      if (item) this.disposeItem(item);
      item = { mesh, geometry, material, world: new Float32Array(16), sphere: new Sphere(), distance: 0, order: 0, shadow: false, mirrored: false, states: new Map(), jointFrame: -1 };
      this.drawItems.set(mesh, item);
      this.watch(geometry, () => { this.disposeItem(item); this.disposeGeometry(geometry); });
      if (mesh.isInstancedMesh) this.watch(mesh, () => this.disposeItem(item));
    }
    item.material = material;
    item.order = mesh.renderOrder;
    const e = mesh.matrixWorld.elements;
    if (mesh.isSkinnedMesh) item.world.set(IDENTITY); // xương đã tính thẳng ra world
    else item.world.set(e);
    item.mirrored = mesh.matrixWorld.determinant() < 0;
    if (mesh.frustumCulled) {
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const { center, radius } = mesh.isInstancedMesh ? (mesh.boundingSphere ?? (mesh.computeBoundingSphere(), mesh.boundingSphere)) : geometry.boundingSphere;
      item.sphere.center.copy(center).applyMatrix4(mesh.matrixWorld);
      item.sphere.radius = radius * mesh.matrixWorld.getMaxScaleOnAxis();
    } else item.sphere.radius = Infinity;
    this.found.push(item);
  }

  collect() {
    const { owner } = this;
    for (const list of [this.draws, this.solid, this.glass, this.opaqueRaw, this.backdrop]) list.length = 0;
    const shadows = this.shadowOn;
    for (const item of this.found) {
      const { mesh, material, sphere } = item, { center, radius } = sphere;
      const seen = radius === Infinity || this.frustum.intersectsSphere(sphere);
      const cast = shadows && mesh.castShadow && !material.transparent && (radius === Infinity || this.inShadow(center, radius));
      item.shadow = cast;
      if (!seen && !cast) continue;
      if (seen) {
        // three gọi cả khi count = 0, scatter dựa vào đó để biết khung nhìn
        mesh.onBeforeRender?.(owner, this.scene, this.camera, mesh.geometry, material, null);
        item.distance = radius === Infinity ? -1 : center.distanceTo(this.cam.eye);
      }
      if (instances(item) === 0) continue;
      this.draws.push(item);
      if (!seen) continue;
      if (!item.ready) { item.ready = true; this.program(item, false); if (cast) this.program(item, true); } // dịch shader song song
      if (material.transparent) this.glass.push(item);
      else if (!material.depthTest && !material.depthWrite) this.backdrop.push(item);
      else (material.isShaderMaterial ? this.opaqueRaw : this.solid).push(item);
    }
    this.solid.sort(nearFirst);
    this.glass.sort(farFirst);
  }

  inShadow({ x, y, z }, r) {
    const m = this.shadow.matrix, limit = 1 + 2 * r / this.shadowRange;
    return Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12]) < limit && Math.abs(m[1] * x + m[5] * y + m[9] * z + m[13]) < limit;
  }

  // ---------- Bóng đổ ----------
  placeShadow() {
    const { sun, owner } = this;
    this.shadowOn = !!sun?.castShadow && owner.shadowMap.enabled;
    if (!sun) { this.sunColor = [0, 0, 0]; return; }
    const { r, g, b } = sun.color, k = sun.intensity;
    this.sunColor = [r * k, g * k, b * k];
    const from = new Vector3().setFromMatrixPosition(sun.matrixWorld), to = _v.setFromMatrixPosition(sun.target.matrixWorld);
    this.sunDirection = from.sub(to).normalize().toArray();
    if (!this.shadowOn) return;
    const { shadow } = sun, { camera } = shadow;
    if (this.shadow.size !== shadow.mapSize.x) {
      this.quality.shadowSize = shadow.mapSize.x;
      this.initShadow();
    }
    camera.updateProjectionMatrix(); // như three: game đổi left, right, far mà không tự gọi
    shadow.updateMatrices(sun);
    this.shadow.matrix.set(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements);
    this.shadow.texMatrix.set(shadow.matrix.elements);
    this.shadowRange = camera.right - camera.left;
  }

  renderShadow() {
    if (this.shadowOn) super.renderShadow();
  }

  setShadowUniforms(u) {
    const gl = this.gl, s = this.shadow;
    if (u.uShadow) this.bind(SHADOW_UNIT, gl.TEXTURE_2D, s.tex);
    gl.uniformMatrix4fv(u.uShadowMatrix, false, s.texMatrix);
    gl.uniform3f(u.uShadowInfo, 1 / s.size, this.shadowRange / s.size, this.shadowOn ? 1 : 0);
  }

  // ---------- Vẽ ----------
  resetState() {
    super.resetState();
    this.bound.fill(null);
    this.culling = -1;
  }

  /** VAO còn đúng không: nhiều lưới có thể dùng chung bộ đệm, lưới khác dispose thì bộ đệm đã đổi. Tiện tay gửi dữ liệu mới. */
  fresh(item, { buffers, index }) {
    const wanted = item.geometry.index, g = wanted && this.uploads.get(wanted);
    if (wanted ? !g || g.buffer !== index || g.version !== wanted.version : index) return false;
    for (const { name, attribute, buffer } of buffers) {
      if (attributeOf(item, name) !== attribute || this.buffer(attribute, this.gl.ARRAY_BUFFER) !== buffer) return false;
    }
    return true;
  }

  vertexState(item, p) {
    let state = item.states.get(p);
    if (state && this.fresh(item, state)) return state;
    const gl = this.gl, { mesh, geometry } = item;
    if (state) gl.deleteVertexArray(state.vao);
    state = { vao: gl.createVertexArray(), buffers: [], index: null };
    gl.bindVertexArray(state.vao);
    for (const { name, location } of p.attributes) {
      const attribute = attributeOf(item, name);
      if (!attribute) continue; // như three: lưới thiếu thuộc tính (bản xa không có _sway) thì shader nhận 0
      const { array, itemSize, normalized } = attribute, type = GL_TYPES[array.constructor.name];
      const slots = itemSize === 16 ? 4 : 1, size = itemSize / slots, stride = itemSize * array.BYTES_PER_ELEMENT;
      const buffer = this.buffer(attribute, gl.ARRAY_BUFFER);
      state.buffers.push({ name, attribute, buffer });
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      for (let i = 0; i < slots; i++) {
        gl.enableVertexAttribArray(location + i);
        if (name === 'skinIndex') gl.vertexAttribIPointer(location, size, type, stride, 0);
        else gl.vertexAttribPointer(location + i, size, type, normalized, stride, i * size * array.BYTES_PER_ELEMENT);
        if (attribute.isInstancedBufferAttribute) gl.vertexAttribDivisor(location + i, attribute.meshPerAttribute ?? 1);
      }
    }
    if (geometry.index) {
      state.index = this.buffer(geometry.index, gl.ELEMENT_ARRAY_BUFFER);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, state.index);
    }
    item.states.set(p, state);
    return state;
  }

  joints(item) {
    const gl = this.gl, { skeleton, bindMatrix } = item.mesh;
    if (item.jointFrame !== this.frame) {
      item.jointFrame = this.frame;
      skeleton.update();
      let data = skeleton.boneMatrices;
      if (bindMatrix.elements.some((x, i) => x !== IDENTITY[i])) {
        data = item.jointData ??= new Float32Array(data.length);
        for (let i = 0; i < data.length; i += 16) _m.fromArray(skeleton.boneMatrices, i).multiply(bindMatrix).toArray(data, i);
      }
      gl.activeTexture(gl.TEXTURE0 + JOINT_UNIT);
      if (!item.jointTex) {
        item.jointTex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, item.jointTex);
        gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, data.length / 4, 1);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      } else gl.bindTexture(gl.TEXTURE_2D, item.jointTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, data.length / 4, 1, gl.RGBA, gl.FLOAT, data);
      this.bound[JOINT_UNIT] = item.jointTex;
    }
    this.bind(JOINT_UNIT, gl.TEXTURE_2D, item.jointTex);
  }

  /** Uniform chung, nằm lại trong program nên mỗi khung chỉ gán một lần. */
  frameUniforms(p, shadow) {
    const gl = this.gl, u = p.uniforms, { cam, spotData } = this;
    gl.uniformMatrix4fv(u.uViewProjection, false, shadow ? this.shadow.matrix : cam.viewProjection);
    if (shadow) return;
    gl.uniformMatrix4fv(u.uView ?? u.viewMatrix, false, cam.view);
    gl.uniformMatrix4fv(u.projectionMatrix, false, cam.projection);
    gl.uniform3f(u.uEye ?? u.cameraPosition, cam.eye.x, cam.eye.y, cam.eye.z);
    gl.uniform3fv(u.uSunDir, this.sunDirection);
    gl.uniform3fv(u.uSunColor, this.sunColor);
    gl.uniform3fv(u.uSkyLight, this.skyData);
    gl.uniform1i(u.uSpotCount, this.spotCount);
    gl.uniform3fv(u.uSpotPos, spotData.position);
    gl.uniform3fv(u.uSpotDir, spotData.direction);
    gl.uniform3fv(u.uSpotColor, spotData.color);
    gl.uniform4fv(u.uSpotCone, spotData.cone);
    this.setShadowUniforms(u);
  }

  materialUniforms(p, material, flags, uniforms, shadow) {
    const gl = this.gl, u = p.uniforms;
    if (!material.isShaderMaterial) {
      const solid = !material.alphaTest && !material.transparent;
      const map = (flag, unit, texture, kind, opaque = true) => flags & flag && this.bind(unit, gl.TEXTURE_2D, this.mapHandle(texture, kind, opaque));
      map(F.MASK | F.HAS_MAP, MAP_UNITS.uMap, material.map, 'color', solid);
      gl.uniform1f(u.uAlphaCutoff, material.alphaTest);
      if (shadow) gl.uniform1f(u.uUvScale, material.map?.repeat.x ?? 1);
      else {
        map(F.HAS_NORMAL_MAP, MAP_UNITS.uNormalMap, material.normalMap, 'normal');
        map(F.HAS_ORM_MAP, MAP_UNITS.uOrmMap, material.roughnessMap ?? material.metalnessMap, 'data');
        map(F.HAS_EMISSIVE_MAP, MAP_UNITS.uEmissiveMap, material.emissiveMap, 'color');
        const { color: c, emissive: e, emissiveIntensity: k, normalScale: n } = material;
        gl.uniform4f(u.uColor, c.r, c.g, c.b, material.opacity);
        gl.uniform3f(u.uEmissive, e.r * k, e.g * k, e.b * k);
        gl.uniform4f(u.uSurface, material.metalness, material.roughness, 1, 0);
        gl.uniform2f(u.uMisc, material.map?.repeat.x ?? 1, 1);
        gl.uniform2f(u.uNormalScale, n.x, n.y);
      }
    }
    this.setUniforms(p, uniforms);
  }

  setCulling(side, mirrored) {
    const gl = this.gl, key = side * 2 + (mirrored ? 1 : 0);
    if (this.culling === key) return;
    this.culling = key;
    if (side === DoubleSide) gl.disable(gl.CULL_FACE);
    else {
      gl.enable(gl.CULL_FACE);
      gl.cullFace(side === BackSide ? gl.FRONT : gl.BACK);
    }
    gl.frontFace(mirrored ? gl.CW : gl.CCW);
  }

  setBlending(material) {
    const gl = this.gl;
    if (material.blending === NoBlending) gl.blendFunc(gl.ONE, gl.ZERO);
    else if (material.blending === CustomBlending) gl.blendFunc(FACTORS[material.blendSrc], FACTORS[material.blendDst]);
    else if (material.blending === AdditiveBlending) gl.blendFunc(material.isShaderMaterial ? gl.SRC_ALPHA : gl.ONE, gl.ONE);
    else gl.blendFunc(material.isShaderMaterial ? gl.SRC_ALPHA : gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // shader của engine đã nhân sẵn alpha
  }

  drawItem(item, shadow) {
    const gl = this.gl, { mesh, material, geometry } = item, variant = this.program(item, shadow), p = this.finish(variant.program);
    if (this.current !== p) {
      this.current = p;
      this.material = null;
      gl.useProgram(p.program);
      if (p.frame !== this.frame) {
        p.frame = this.frame;
        this.frameUniforms(p, shadow);
      } else if (p.uniforms.uShadow) this.bind(SHADOW_UNIT, gl.TEXTURE_2D, this.shadow.tex);
    }
    if (this.material !== material) {
      this.material = material;
      this.materialUniforms(p, material, variant.flags, variant.uniforms, shadow);
      if (material.transparent) {
        this.setBlending(material);
        gl.depthMask(material.depthWrite);
      }
    }
    this.setCulling(material.side, item.mirrored);
    gl.uniformMatrix4fv(p.uniforms.uWorld ?? p.uniforms.modelMatrix, false, item.world);
    if (mesh.isSkinnedMesh) this.joints(item);
    const state = this.vertexState(item, p), { index, drawRange } = geometry;
    gl.bindVertexArray(state.vao);
    const total = index ? index.count : geometry.attributes.position.count;
    const first = drawRange.start, count = Math.min(total - first, drawRange.count);
    const mode = mesh.isPoints ? gl.POINTS : gl.TRIANGLES, copies = instances(item);
    if (index) {
      const type = GL_TYPES[index.array.constructor.name], offset = first * index.array.BYTES_PER_ELEMENT;
      if (copies >= 0) gl.drawElementsInstanced(mode, count, type, offset, copies);
      else gl.drawElements(mode, count, type, offset);
    } else if (copies >= 0) gl.drawArraysInstanced(mode, first, count, copies);
    else gl.drawArrays(mode, first, count);
    this.stats.drawCalls++;
    if (!mesh.isPoints) this.stats.triangles += count / 3 * Math.max(copies, 1);
  }
}

const GL_TYPES = { Int8Array: 5120, Uint8Array: 5121, Uint8ClampedArray: 5121, Int16Array: 5122, Uint16Array: 5123, Int32Array: 5124, Uint32Array: 5125, Float32Array: 5126 };

const FACTORS = { [ZeroFactor]: 0, [OneFactor]: 1, [SrcAlphaFactor]: 0x302, [OneMinusSrcAlphaFactor]: 0x303 };

const attributeOf = ({ mesh, geometry }, name) => (name === 'aInstance' || name === 'instanceMatrix' ? mesh.instanceMatrix : name === 'aInstanceColor' ? mesh.instanceColor : geometry.attributes[name]);

/** Số bản cần vẽ, -1 là lưới thường không lặp. */
const instances = ({ mesh, geometry }) => (mesh.isInstancedMesh ? mesh.count : geometry.isInstancedBufferGeometry ? geometry.instanceCount : -1);

/** Phần của three.WebGLRenderer mà game dùng. */
export class WebGLRenderer {
  constructor({ canvas = document.createElement('canvas') } = {}) {
    this.isWebGLRenderer = true;
    this.domElement = canvas;
    this.shadowMap = { enabled: false, type: PCFShadowMap };
    this.toneMapping = NoToneMapping;
    this.outputColorSpace = SRGBColorSpace;
    this.autoClear = true;
    this.info = { autoReset: true, render: { frame: 0, calls: 0, triangles: 0 }, memory: { textures: 0 }, reset() { this.render.calls = this.render.triangles = 0; } };
    this.engine = new CompatRenderer(canvas, this);
    this._ratio = 1;
    this._size = [canvas.width, canvas.height];
  }
  getContext() { return this.engine.gl; }
  getPixelRatio() { return this._ratio; }
  setPixelRatio(ratio) { this._ratio = ratio; this.setSize(...this._size, false); }
  setSize(width, height, updateStyle = true) {
    const { domElement: canvas } = this;
    this._size = [width, height];
    canvas.width = Math.floor(width * this._ratio);
    canvas.height = Math.floor(height * this._ratio);
    if (updateStyle) Object.assign(canvas.style, { width: `${width}px`, height: `${height}px` });
  }
  getSize(out) { return out.set(...this._size); }
  getDrawingBufferSize(out) { return out.set(this.domElement.width, this.domElement.height); }

  getCurrentViewport(out) { return out.set(...this.engine.viewport()); }
  getRenderTarget() { return this.engine.target; }
  setRenderTarget(target) { this.engine.target = target; }
  clear() { this.engine.clear(); }

  render(scene, camera) {
    const { engine } = this;
    if (engine.gl.isContextLost()) return;
    if (!engine.target) throw new Error('three-compat: cảnh 3D phải vẽ vào WebGLRenderTarget, màn hình chỉ nhận lượt phủ kín');
    if (this.info.autoReset) this.info.reset();
    if (this.autoClear) engine.clear();
    engine.drawScene(scene, camera);
    this.info.render.frame++;
    this._count();
  }

  /** Như three: xong thì vật thể vẽ lần đầu không khựng. Ở đây shader không phụ thuộc camera hay đèn. */
  async compileAsync(object) {
    await this.engine.compile(object);
    return object;
  }

  /** FullScreenQuad gọi: phủ kín khung đích đang chọn. */
  drawQuad(material) {
    if (this.engine.gl.isContextLost()) return;
    this.engine.drawQuad(material);
    this._count();
  }
  _count() {
    const { info, engine } = this;
    info.render.calls += engine.stats.drawCalls;
    info.render.triangles += Math.round(engine.stats.triangles);
    info.memory.textures = engine.textureCount;
  }

  setAnimationLoop(callback) {
    cancelAnimationFrame(this._loop);
    if (!callback) return;
    const tick = (now) => {
      this._loop = requestAnimationFrame(tick);
      callback(now);
    };
    this._loop = requestAnimationFrame(tick);
  }
  dispose() { this.setAnimationLoop(null); }
}

/**
 * Ánh sáng môi trường từ ảnh trời toàn cảnh. Thay vì chuỗi ảnh mờ như three, rút thành 9 màu theo hướng:
 * đủ cho cảnh dưới nước vì bề mặt nhám, đọc không tốn lượt lấy ảnh nào.
 */
export class PMREMGenerator {
  fromEquirectangular(texture) {
    const w = 64, h = 32, canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingQuality = 'high';
    context.drawImage(texture.image, 0, 0, w, h);
    const { data } = context.getImageData(0, 0, w, h), sums = new Float64Array(27), basis = new Float64Array(9);
    // Hệ số của từng hàm cơ sở, đã gồm phần làm mờ theo nửa bán cầu (1, 2/3, 1/4) và chia pi
    const scale = [1, 2, 2, 2, 15 / 4, 15 / 4, 5 / 16, 15 / 4, 15 / 16];
    for (let y = 0; y < h; y++) {
      const lat = (0.5 - (y + 0.5) / h) * Math.PI, area = Math.cos(lat) * (Math.PI / h) * (2 * Math.PI / w) / (4 * Math.PI);
      for (let x = 0; x < w; x++) {
        const lon = ((x + 0.5) / w - 0.5) * 2 * Math.PI;
        const nx = Math.cos(lat) * Math.cos(lon), ny = Math.sin(lat), nz = Math.cos(lat) * Math.sin(lon), i = (y * w + x) * 4;
        basis.set([1, ny, nz, nx, nx * ny, ny * nz, 3 * nz * nz - 1, nx * nz, nx * nx - ny * ny]);
        for (let c = 0; c < 3; c++) {
          const s = data[i + c] / 255, linear = s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          for (let k = 0; k < 9; k++) sums[k * 3 + c] += linear * basis[k] * scale[k] * area;
        }
      }
    }
    const result = new Texture(texture.image);
    result.sky = Float32Array.from(sums);
    result.colorSpace = LinearSRGBColorSpace;
    return { texture: result, dispose() { result.dispose(); } };
  }
  dispose() {}
}
