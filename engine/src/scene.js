// Dữ liệu cảnh. Không gọi WebGL ở đây: renderer tự đưa dữ liệu lên card đồ họa khi vẽ lần đầu.
import { mat4, quat, vec3 } from './math.js';

export class Node {
  constructor(name = '') {
    this.name = name;
    this.position = vec3.create();
    this.rotation = quat.create();
    this.scale = vec3.create(1, 1, 1);
    this.visible = true;
    this.parent = null;
    this.children = [];
    this.world = mat4.create();
  }

  add(...nodes) {
    for (const n of nodes) {
      n.parent?.remove(n);
      n.parent = this;
      this.children.push(n);
    }
    return this;
  }

  remove(node) {
    const i = this.children.indexOf(node);
    if (i >= 0) {
      this.children.splice(i, 1);
      node.parent = null;
    }
    return this;
  }

  traverse(fn) {
    fn(this);
    for (const c of this.children) c.traverse(fn);
  }

  find(name) {
    if (this.name === name) return this;
    for (const c of this.children) {
      const hit = c.find(name);
      if (hit) return hit;
    }
    return null;
  }

  /** Tính lại ma trận world của node này và mọi con. Renderer gọi một lần mỗi khung hình cho node gốc. */
  updateWorld() {
    mat4.compose(this.world, this.position, this.rotation, this.scale);
    if (this.parent) mat4.multiply(this.world, this.parent.world, this.world);
    for (const c of this.children) c.updateWorld();
  }
}

/** Các mảng đỉnh. Chỉ `positions` là bắt buộc. Sửa mảng sau khi đã vẽ thì gọi `markDirty()`. */
export class Geometry {
  constructor({ positions, normals, uvs, tangents, colors, joints, weights, indices }) {
    this.positions = positions; // Float32Array, 3 số mỗi đỉnh
    this.normals = normals ?? null; // Float32Array, 3
    this.uvs = uvs ?? null; // Float32Array, 2, gốc ở góc trên trái như glTF
    this.tangents = tangents ?? null; // Float32Array, 4, w là dấu của bitangent
    this.colors = colors ?? null; // Float32Array, 4, linear
    this.joints = joints ?? null; // Uint16Array, 4
    this.weights = weights ?? null; // Float32Array, 4
    this.indices = indices ?? null; // Uint16Array hoặc Uint32Array
    this.version = 0;
    this.computeBounds();
  }

  markDirty() {
    this.version++;
    this.computeBounds();
  }

  computeBounds() {
    const p = this.positions;
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i++) {
      const k = i % 3;
      if (p[i] < min[k]) min[k] = p[i];
      if (p[i] > max[k]) max[k] = p[i];
    }
    this.min = min;
    this.max = max;
    this.center = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
    this.radius = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2;
  }
}

/** Ảnh dùng làm texture. `source`: ImageBitmap, canvas, HTMLImageElement, hoặc { data, width, height } RGBA8. */
export class Texture {
  constructor(source, { srgb = false, repeat = true } = {}) {
    this.source = source;
    this.srgb = srgb; // true cho ảnh màu, false cho normal, roughness...
    this.repeat = repeat;
    this.version = 0;
  }

  markDirty() { this.version++; }

  static async load(url, options) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Không tải được texture ${url}: ${res.status}`);
    const bitmap = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    return new Texture(bitmap, options);
  }
}

/** Vật liệu PBR kiểu metallic-roughness như glTF, thêm vài thứ riêng cho dưới nước. Màu ở không gian linear. */
export class Material {
  constructor(options = {}) {
    this.color = [1, 1, 1, 1];
    this.metallic = 0;
    this.roughness = 0.8;
    this.emissive = [0, 0, 0];
    this.map = null; // màu, srgb: true
    this.normalMap = null; // chuẩn OpenGL (+Y)
    this.ormMap = null; // R = occlusion, G = roughness, B = metallic
    this.emissiveMap = null;
    this.normalScale = 1;
    this.uvScale = 1;
    this.triplanar = false; // true: bỏ uv, chiếu texture theo world, uvScale = số lần lặp mỗi mét
    this.alphaMode = 'OPAQUE'; // 'OPAQUE' | 'MASK' | 'BLEND'
    this.alphaCutoff = 0.5;
    this.doubleSided = false;
    this.sway = 0; // biên độ đung đưa theo dòng nước (mét) tại đỉnh có colors.a = 1; không có colors thì theo chiều cao
    this.plant = null; // mục trong PLANTS (src/flow.js): uốn cong theo dòng chảy thay cho đung đưa đơn giản. Vẫn cần sway > 0, bằng chiều cao cây, để chừa chỗ khi bỏ vật ngoài tầm nhìn
    this.translucency = 0; // 0..1, ánh sáng xuyên qua vật mỏng như lá rong, vây cá
    this.caustics = 1; // 0..1, mức nhận vân sáng mặt nước
    Object.assign(this, options);
  }
}

export class Mesh extends Node {
  constructor(geometry, material, name = '') {
    super(name);
    this.geometry = geometry;
    this.material = material;
    this.skin = null; // { joints: Node[], inverseBind: Float32Array (16 số mỗi khớp) }
    this.instances = null; // { matrices: Float32Array (16 số mỗi bản, tính theo node này), count, version }
    this.castShadow = true;
    this.maxDistance = Infinity; // xa hơn thì không vẽ
  }

  setInstances(matrices, count = matrices.length / 16) {
    this.instances = { matrices, count, version: (this.instances?.version ?? 0) + 1 };
    return this;
  }
}

/** Camera nhìn về -Z của chính nó. */
export class Camera extends Node {
  constructor({ fov = 70, near = 0.05, far = 120 } = {}) {
    super('camera');
    this.fov = fov; // độ, theo chiều dọc
    this.near = near;
    this.far = far;
    this.view = mat4.create();
    this.projection = mat4.create();
    this.viewProjection = mat4.create();
  }

  updateMatrices(aspect) {
    mat4.invert(this.view, this.world);
    mat4.perspective(this.projection, this.fov * Math.PI / 180, aspect, this.near, this.far);
    mat4.multiply(this.viewProjection, this.projection, this.view);
  }
}

/** Đèn lặn: đèn rọi gắn vào node, chiếu về -Z. */
export class SpotLight extends Node {
  constructor({ color = [1, 0.96, 0.88], intensity = 60, angle = 24, softness = 0.5, range = 18 } = {}) {
    super('spot');
    Object.assign(this, { color, intensity, angle, softness, range });
  }
}
