// Nạp file kiểu three.js. GLTFLoader dùng bộ đọc GLB của engine rồi dựng lại thành cây cảnh kiểu three.
import { loadGLB } from '../src/glb.js';
import { AnimationClip } from './animation.js';
import { BufferAttribute, BufferGeometry } from './geometry.js';
import { MeshStandardMaterial } from './materials.js';
import { Box3, Color, Matrix4, Sphere, Vector3 } from './math.js';
import { Bone, Group, Mesh, Object3D, Skeleton, SkinnedMesh } from './objects.js';
import { Texture } from './textures.js';

/** Đếm file đang nạp để vẽ thanh tiến trình. */
export class LoadingManager {
  constructor(onLoad, onProgress, onError) {
    Object.assign(this, { onStart: undefined, onLoad, onProgress, onError });
    this._loaded = 0;
    this._total = 0;
  }
  itemStart(url) {
    if (this._loaded === this._total++) this.onStart?.(url, this._loaded, this._total);
  }
  itemEnd(url) {
    this._loaded++;
    this.onProgress?.(url, this._loaded, this._total);
    if (this._loaded === this._total) this.onLoad?.();
  }
  itemError(url) { this.onError?.(url); }
}
export const DefaultLoadingManager = new LoadingManager();

class Loader {
  constructor(manager = DefaultLoadingManager) { this.manager = manager; }
  load(url, onLoad, onProgress, onError = (error) => console.error(error)) { this.loadAsync(url).then(onLoad, onError); }
  async loadAsync(url) {
    this.manager.itemStart(url);
    try {
      return await this._read(url);
    } catch (error) {
      this.manager.itemError(url);
      throw error;
    } finally {
      this.manager.itemEnd(url);
    }
  }
}

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Không tải được ${url}: ${res.status}`);
  return res.arrayBuffer();
}

/** Tải file thô, chỉ trả ArrayBuffer. */
export class FileLoader extends Loader {
  setResponseType(type) { this.responseType = type; return this; }
  _read(url) {
    if (this.responseType !== 'arraybuffer') throw new Error("three-compat: FileLoader chỉ hỗ trợ setResponseType('arraybuffer')");
    return fetchBuffer(url);
  }
}

/** Trả thẻ <img> đã tải xong. */
export class ImageLoader extends Loader {
  _read(url) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.crossOrigin = 'anonymous';
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Không tải được ảnh ${url}`));
      image.src = url;
    });
  }
}

export class TextureLoader extends Loader {
  async _read(url) {
    const texture = new Texture(await new ImageLoader(this.manager).loadAsync(url));
    texture.needsUpdate = true;
    return texture;
  }
}

// ---------- GLB ----------

export class GLTFLoader extends Loader {
  async _read(url) {
    return this.parseAsync(await fetchBuffer(url));
  }
  /** Trả { scene, scenes, animations, asset, userData }. */
  async parseAsync(buffer) {
    const model = await loadGLB(buffer); // kiểm tra file, đọc lưới, ảnh, khung xương, clip
    return new Builder(readJson(buffer), model).build();
  }
}

/** glb.js chỉ trả dữ liệu đã đổi, nên đọc lại phần JSON để lấy tên, extras và thuộc tính riêng. */
function readJson(buffer) {
  const view = new DataView(buffer), length = view.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, length)));
  for (const item of [...(json.buffers ?? []), ...(json.images ?? [])]) {
    if (item.uri) throw new Error('three-compat: GLB phải chứa sẵn mọi dữ liệu, không trỏ ra file ngoài');
  }
  return { json, bin: buffer.slice(20 + length + 8) };
}

const PATHS = { translation: 'position', rotation: 'quaternion', scale: 'scale' };
const BUILT_IN = /^(POSITION|NORMAL|TANGENT|COLOR_0|JOINTS_\d|WEIGHTS_\d)$/;
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const ARRAYS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const WRAP = { 33071: 1001, 33648: 1002, 10497: 1000 }; // mã WebGL sang mã three
// Tên three dành cho track chuyển động không được có các ký tự này.
const cleanName = (name) => name.replace(/\s/g, '_').replace(/[[\].:/]/g, '');
const isSurface = (primitive) => (primitive.mode ?? 4) >= 4;

class Builder {
  constructor({ json, bin }, model) {
    Object.assign(this, { json, bin, model });
    this.geometries = new Map();
    this.materials = new Map();
    this.textures = new Map();
    this.nameCounts = new Map();
    this.nodes = [];
    this.bones = new Set((json.skins ?? []).flatMap((skin) => skin.joints));
  }

  build() {
    const { json } = this;
    if (json.scenes?.length !== 1) throw new Error('three-compat: GLB phải có đúng một scene');
    const [def] = json.scenes, top = def.nodes ?? [];
    const scene = new Group();
    if (def.name) scene.name = this.uniqueName(def.name);
    Object.assign(scene.userData, def.extras);
    this.nameNodes(top);
    this.pickMeshes(top);
    for (const i of top) scene.add(this.node(i));
    this.bindSkins();
    const animations = (json.animations ?? []).map((a, i) => this.clip(a, this.model.clips[i], i));
    return { scene, scenes: [scene], animations, cameras: [], asset: json.asset, userData: {} };
  }

  uniqueName(name) {
    const clean = cleanName(name), used = this.nameCounts.get(clean);
    this.nameCounts.set(clean, used === undefined ? 0 : used + 1);
    return used === undefined ? clean : `${clean}_${used + 1}`;
  }
  /** Đặt tên node trước, từ cha xuống con, rồi mới tới tên lưới: cùng thứ tự với three nên trùng tên. */
  nameNodes(top) {
    this.nodeNames = [];
    const visit = (i) => {
      const { name, children = [] } = this.json.nodes[i];
      this.nodeNames[i] = name ? this.uniqueName(name) : '';
      children.forEach(visit);
    };
    top.forEach(visit);
    this.meshNames = new Map();
  }
  /** model.meshes xếp theo thứ tự node rồi primitive, chỉ gồm node có trong scene. */
  pickMeshes(top) {
    const inScene = new Set(), visit = (i) => { inScene.add(i); (this.json.nodes[i].children ?? []).forEach(visit); };
    top.forEach(visit);
    const queue = [...this.model.meshes];
    this.nodeMeshes = this.json.nodes.map((def, i) => {
      if (def.mesh === undefined || !inScene.has(i)) return [];
      return this.json.meshes[def.mesh].primitives.filter(isSurface).map((primitive) => ({ primitive, source: queue.shift() }));
    });
    if (queue.length) throw new Error('three-compat: số lưới đọc từ GLB không khớp');
  }

  node(i) {
    const def = this.json.nodes[i];
    if (def.extensions?.EXT_mesh_gpu_instancing) throw new Error('three-compat: GLTFLoader chưa hỗ trợ EXT_mesh_gpu_instancing');
    const meshes = this.nodeMeshes[i].map((part, k) => this.mesh(part, def, k));
    let node;
    if (this.bones.has(i)) node = new Bone();
    else if (meshes.length === 1) [node] = meshes;
    else node = meshes.length ? new Group() : new Object3D();
    if (node !== meshes[0]) node.add(...meshes);
    if (def.name) {
      node.name = this.nodeNames[i];
      node.userData.name = def.name;
    }
    Object.assign(node.userData, def.extras);
    if (def.matrix) node.applyMatrix4(new Matrix4().fromArray(def.matrix));
    if (def.translation) node.position.fromArray(def.translation);
    if (def.rotation) node.quaternion.fromArray(def.rotation);
    if (def.scale) node.scale.fromArray(def.scale);
    this.nodes[i] = node;
    for (const child of def.children ?? []) node.add(this.node(child));
    return node;
  }

  mesh({ primitive, source }, def, k) {
    const geometry = this.geometry(source.geometry, primitive);
    const Type = def.skin !== undefined && geometry.hasAttribute('skinIndex') ? SkinnedMesh : Mesh;
    const mesh = new Type(geometry, this.material(source.material, primitive));
    const meshDef = this.json.meshes[def.mesh], key = `${def.mesh} ${k}`;
    if (!this.meshNames.has(key)) this.meshNames.set(key, this.uniqueName(meshDef.name || `mesh_${def.mesh}`));
    mesh.name = this.meshNames.get(key);
    Object.assign(mesh.userData, meshDef.extras);
    return mesh;
  }

  geometry(source, primitive) {
    if (this.geometries.has(source)) return this.geometries.get(source);
    const geometry = new BufferGeometry(), { attributes } = primitive, { accessors } = this.json;
    const put = (name, array, size) => array && geometry.setAttribute(name, new BufferAttribute(array, size));
    put('position', source.positions, 3);
    put('normal', source.normals, 3);
    put('uv', source.uvs, 2);
    put('tangent', source.tangents, 4);
    if (source.colors) {
      const size = SIZES[accessors[attributes.COLOR_0].type];
      put('color', size === 4 ? source.colors : source.colors.filter((_, i) => i % 4 < 3), size);
    }
    put('skinIndex', source.joints, 4);
    put('skinWeight', source.weights, 4);
    if (source.indices) geometry.setIndex(new BufferAttribute(source.indices, 1));
    // Thuộc tính riêng (_SWAY -> _sway) và bộ uv thứ hai trở đi (TEXCOORD_1 -> uv1).
    for (const name in attributes) {
      if (BUILT_IN.test(name) || (name === 'TEXCOORD_0' && source.uvs)) continue;
      const attribute = this.accessor(attributes[name]);
      if (attribute.count !== source.positions.length / 3) throw new Error(`three-compat: GLB có ${name} nhưng thiếu NORMAL`);
      geometry.setAttribute(name.toLowerCase().replace('texcoord_', 'uv'), attribute);
    }
    const { min, max } = accessors[attributes.POSITION];
    if (min && max && !accessors[attributes.POSITION].normalized) {
      const box = new Box3(new Vector3(...min), new Vector3(...max));
      geometry.boundingBox = box;
      geometry.boundingSphere = new Sphere(box.getCenter(new Vector3()), box.min.distanceTo(box.max) / 2);
    }
    Object.assign(geometry.userData, primitive.extras);
    this.geometries.set(source, geometry);
    return geometry;
  }

  accessor(index) {
    const { bufferView, byteOffset = 0, componentType, count, type, normalized, sparse } = this.json.accessors[index];
    if (sparse || bufferView === undefined || !SIZES[type]) throw new Error('three-compat: thuộc tính riêng của GLB phải là mảng đầy đủ');
    const view = this.json.bufferViews[bufferView], ArrayType = ARRAYS[componentType];
    const size = SIZES[type], bytes = size * ArrayType.BYTES_PER_ELEMENT, stride = view.byteStride || bytes;
    const from = new Uint8Array(this.bin, (view.byteOffset ?? 0) + byteOffset), out = new Uint8Array(count * bytes);
    for (let i = 0; i < count; i++) for (let k = 0; k < bytes; k++) out[i * bytes + k] = from[i * stride + k];
    return new BufferAttribute(new ArrayType(out.buffer), size, normalized === true);
  }

  /** Lưới có màu đỉnh hoặc tangent cần vật liệu riêng, các lưới còn lại cùng vật liệu thì dùng chung một object. */
  material(source, { attributes, material: index }) {
    const vertexColors = attributes.COLOR_0 !== undefined, tangents = attributes.TANGENT !== undefined;
    const key = `${vertexColors} ${tangents}`;
    if (!this.materials.has(source)) this.materials.set(source, new Map());
    const variants = this.materials.get(source);
    if (!variants.has(key)) variants.set(key, this.createMaterial(source, this.json.materials?.[index] ?? {}, vertexColors, tangents));
    return variants.get(key);
  }
  createMaterial(source, def, vertexColors, tangents) {
    const material = new MeshStandardMaterial({
      color: new Color(source.color[0], source.color[1], source.color[2]),
      metalness: source.metallic,
      roughness: source.roughness,
      side: source.doubleSided ? 2 : 0, // DoubleSide : FrontSide
      vertexColors,
    });
    material.name = source.name;
    material.opacity = source.color[3];
    material.emissive.setRGB(...source.emissive);
    if (source.alphaMode === 'BLEND') { material.transparent = true; material.depthWrite = false; }
    if (source.alphaMode === 'MASK') material.alphaTest = source.alphaCutoff;
    // uv của glTF gốc ở trên: không có tangent thì three lật chiều Y của normal map.
    material.normalScale.set(source.normalScale, tangents ? source.normalScale : -source.normalScale);
    const { baseColorTexture, metallicRoughnessTexture } = def.pbrMetallicRoughness ?? {};
    const texture = (image, info) => image && this.texture(image, info, source.uvScale);
    material.map = texture(source.map, baseColorTexture);
    material.normalMap = texture(source.normalMap, def.normalTexture);
    material.emissiveMap = texture(source.emissiveMap, def.emissiveTexture);
    material.roughnessMap = material.metalnessMap = texture(source.ormMap, metallicRoughnessTexture);
    if (def.occlusionTexture && source.ormMap) {
      material.aoMap = material.roughnessMap;
      material.aoMapIntensity = def.occlusionTexture.strength ?? 1;
    }
    Object.assign(material.userData, def.extras);
    return material;
  }
  texture(source, info, uvScale) {
    if (this.textures.has(source)) return this.textures.get(source);
    const texture = new Texture(source.source);
    texture.flipY = false;
    const sampler = this.json.samplers?.[this.json.textures[info.index].sampler] ?? {};
    texture.wrapS = WRAP[sampler.wrapS] ?? WRAP[10497];
    texture.wrapT = WRAP[sampler.wrapT] ?? WRAP[10497];
    texture.colorSpace = source.srgb ? 'srgb' : '';
    texture.repeat.set(uvScale, uvScale);
    texture.needsUpdate = true;
    this.textures.set(source, texture);
    return texture;
  }

  bindSkins() {
    const skeletons = new Map(), identity = new Matrix4();
    this.json.nodes.forEach((def, i) => {
      if (def.skin === undefined || !this.nodes[i]) return;
      for (const { source } of this.nodeMeshes[i]) {
        if (skeletons.has(def.skin) || !source.skin) continue;
        const { inverseBind } = source.skin, { joints } = this.json.skins[def.skin];
        skeletons.set(def.skin, new Skeleton(joints.map((j) => this.nodes[j]),
          joints.map((_, k) => new Matrix4().fromArray(inverseBind, k * 16))));
      }
      const own = this.nodes[i].isSkinnedMesh ? [this.nodes[i]] : this.nodes[i].children;
      for (const mesh of own) if (mesh.isSkinnedMesh && !mesh.skeleton) mesh.bind(skeletons.get(def.skin), identity);
    });
  }

  clip(def, source, index) {
    const queue = [...source.tracks]; // engine giữ thứ tự channel, chỉ bỏ channel không đọc được
    const tracks = [];
    for (const { target, sampler } of def.channels) {
      const path = PATHS[target.path];
      if (!path || target.node === undefined || !this.json.accessors[def.samplers[sampler].input].count) continue;
      const track = queue.shift(), node = this.nodes[target.node];
      if (!node) continue;
      node.name ||= `node_${target.node}`; // clip tìm node theo tên nên node vô danh phải được đặt tên
      tracks.push({ ...track, name: `${node.name}.${path}` });
    }
    return new AnimationClip(def.name || `animation_${index}`, source.duration, tracks);
  }
}
