// Đọc file .glb (glTF 2.0) thành Node, Mesh, Geometry, Material, Texture của engine.
import { mat4 } from './math.js';
import { Geometry, Material, Mesh, Node, Texture } from './scene.js';
import { computeNormals } from './geometry.js';

const ARRAY_TYPE = {
  5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array,
};
const NORMALIZE = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const CLAMP_TO_EDGE = 33071;
const ANIMATED = { translation: 'position', rotation: 'rotation', scale: 'scale' };

const SUPPORTED = new Set(['KHR_mesh_quantization', 'KHR_texture_transform', 'KHR_materials_emissive_strength',
  'EXT_texture_webp', 'EXT_mesh_gpu_instancing']);
const COMPRESSED = new Set(['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression',
  'KHR_texture_basisu']);
const unsupported = (ext) => new Error(
  `GLB dùng ${ext}, engine chưa hỗ trợ.${COMPRESSED.has(ext) ? ' Hãy xuất lại file không nén kiểu này.' : ''}`);
const warn = (text) => console.warn(`GLB: ${text}`);

/**
 * Nạp model từ URL hoặc ArrayBuffer. Trả { root, clips, meshes }.
 * Tên node được làm cho không trùng nhau (thêm _1, _2...) vì clip tìm node theo tên.
 */
export async function loadGLB(source) {
  let baseUrl = globalThis.location?.href;
  if (typeof source === 'string' || source instanceof URL) {
    baseUrl = new URL(source, baseUrl).href;
    source = await fetchBuffer(baseUrl);
  }
  const { json, bin } = parseContainer(source);

  for (const ext of json.extensionsRequired ?? []) {
    if (SUPPORTED.has(ext)) continue;
    // Phần mở rộng chỉ đổi vẻ ngoài thì vẫn nạp được, chỉ là trông khác đi.
    if (/^KHR_(materials|lights)_/.test(ext)) warn(`bỏ qua ${ext}`);
    else throw unsupported(ext);
  }

  const buffers = await Promise.all((json.buffers ?? []).map((b, i) => {
    if (b.uri) return fetchBuffer(new URL(b.uri, baseUrl).href).then((data) => new Uint8Array(data));
    return i === 0 ? bin : null;
  }));
  const materials = await readMaterials(json, buffers, baseUrl);
  return buildModel(json, buffers, materials);
}

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Không tải được ${url}: ${res.status}`);
  return res.arrayBuffer();
}

function parseContainer(source) {
  const bytes = ArrayBuffer.isView(source)
    ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : new Uint8Array(source);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67) throw new Error('Không phải file GLB');
  if (view.getUint32(4, true) !== 2) throw new Error(`GLB phiên bản ${view.getUint32(4, true)}, chỉ đọc được bản 2`);
  const end = view.getUint32(8, true);
  if (end > bytes.length) throw new Error('File GLB bị cụt');

  let json = null, bin = null;
  for (let o = 12; o + 8 <= end;) {
    const length = view.getUint32(o, true), type = view.getUint32(o + 4, true);
    const chunk = bytes.subarray(o + 8, o + 8 + length);
    if (type === 0x4e4f534a) json ??= JSON.parse(new TextDecoder().decode(chunk));
    else if (type === 0x004e4942) bin ??= chunk;
    o += 8 + length;
  }
  if (!json) throw new Error('GLB thiếu phần JSON');
  return { json, bin };
}

// ---------- Accessor ----------

/** Chép `count` phần tử ra mảng liền nhau đúng kiểu, bỏ byteStride. */
function readElements(json, buffers, viewIndex, offset, componentType, size, count) {
  const ArrayType = ARRAY_TYPE[componentType];
  const view = json.bufferViews[viewIndex];
  const data = buffers[view.buffer];
  if (!data) {
    const ext = Object.keys(view.extensions ?? {}).find((e) => COMPRESSED.has(e));
    throw ext ? unsupported(ext) : new Error(`GLB thiếu dữ liệu của buffer ${view.buffer}`);
  }
  const elementBytes = size * ArrayType.BYTES_PER_ELEMENT;
  const stride = view.byteStride || elementBytes;
  const start = (view.byteOffset ?? 0) + offset;
  const end = count ? start + stride * (count - 1) + elementBytes : start;
  if (end > data.length || end > (view.byteOffset ?? 0) + view.byteLength) {
    throw new Error(`GLB hỏng: accessor đọc quá bufferView ${viewIndex}`);
  }
  const out = new Uint8Array(count * elementBytes);
  if (stride === elementBytes) out.set(data.subarray(start, end));
  else {
    for (let i = 0; i < count; i++) {
      const from = start + i * stride;
      for (let k = 0; k < elementBytes; k++) out[i * elementBytes + k] = data[from + k];
    }
  }
  return new ArrayType(out.buffer);
}

function readAccessor(json, buffers, index) {
  const a = json.accessors[index];
  const size = TYPE_SIZE[a.type];
  const out = a.bufferView === undefined
    ? new ARRAY_TYPE[a.componentType](a.count * size)
    : readElements(json, buffers, a.bufferView, a.byteOffset ?? 0, a.componentType, size, a.count);
  if (a.sparse) {
    const { count, indices, values } = a.sparse;
    const at = readElements(json, buffers, indices.bufferView, indices.byteOffset ?? 0, indices.componentType, 1, count);
    const v = readElements(json, buffers, values.bufferView, values.byteOffset ?? 0, a.componentType, size, count);
    for (let i = 0; i < count; i++) for (let k = 0; k < size; k++) out[at[i] * size + k] = v[i * size + k];
  }
  return out;
}

/** Như readAccessor nhưng luôn ra Float32Array, có giải mã số nguyên normalized. */
function readFloats(json, buffers, index) {
  const a = json.accessors[index];
  const raw = readAccessor(json, buffers, index);
  if (raw instanceof Float32Array) return raw;
  const out = new Float32Array(raw);
  const max = a.normalized ? NORMALIZE[a.componentType] : 0;
  if (max) for (let i = 0; i < out.length; i++) out[i] = Math.max(out[i] / max, -1);
  return out;
}

// ---------- Ảnh và vật liệu ----------

async function readMaterials(json, buffers, baseUrl) {
  const bitmaps = new Map(), textures = new Map();

  const loadBitmap = async (index) => {
    const image = json.images[index];
    let blob;
    if (image.uri) blob = new Blob([await fetchBuffer(new URL(image.uri, baseUrl).href)], { type: image.mimeType ?? '' });
    else {
      const { byteLength } = json.bufferViews[image.bufferView];
      const bytes = readElements(json, buffers, image.bufferView, 0, 5121, 1, byteLength);
      blob = new Blob([bytes], { type: image.mimeType });
    }
    return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  };

  /** Cùng ảnh và cùng cách dùng thì trả cùng một Texture. */
  const getTexture = (info, { srgb = false, whiteRed = false } = {}) => {
    const texture = json.textures[info.index];
    const image = imageOf(json, info);
    if (image === undefined) throw texture.extensions?.KHR_texture_basisu ? unsupported('KHR_texture_basisu')
      : new Error(`GLB: texture ${info.index} không có ảnh`);
    const sampler = json.samplers?.[texture.sampler] ?? {};
    const repeat = sampler.wrapS !== CLAMP_TO_EDGE || sampler.wrapT !== CLAMP_TO_EDGE;
    const key = `${image} ${srgb} ${repeat} ${whiteRed}`;
    if (!textures.has(key)) {
      if (!bitmaps.has(image)) bitmaps.set(image, loadBitmap(image));
      textures.set(key, bitmaps.get(image).then((bitmap) =>
        new Texture(whiteRed ? fillRed(bitmap) : bitmap, { srgb, repeat })));
    }
    return textures.get(key);
  };

  return Promise.all([...(json.materials ?? []), {}].map(async (m) => {
    const pbr = m.pbrMetallicRoughness ?? {};
    const orm = pbr.metallicRoughnessTexture, occlusion = m.occlusionTexture;
    // Kênh R chỉ là occlusion khi file nói vậy; không thì tô trắng để renderer khỏi đọc nhầm.
    const hasOcclusion = Boolean(orm && occlusion) && imageOf(json, orm) === imageOf(json, occlusion);
    if (occlusion && !hasOcclusion) warn(`vật liệu "${m.name ?? ''}": bỏ occlusion vì không chung ảnh với metallicRoughness`);

    // Engine chỉ có một bộ uv và một uvScale cho cả vật liệu: lấy theo ảnh đầu tiên.
    const infos = [pbr.baseColorTexture, m.normalTexture, orm, m.emissiveTexture].filter(Boolean);
    const uv = infos.map(readUv);
    if (uv.some((u) => u.set !== uv[0].set || u.scale !== uv[0].scale)) {
      warn(`vật liệu "${m.name ?? ''}": các ảnh dùng uv khác nhau, lấy theo ảnh đầu`);
    }

    const [map, normalMap, ormMap, emissiveMap] = await Promise.all([
      pbr.baseColorTexture && getTexture(pbr.baseColorTexture, { srgb: true }),
      m.normalTexture && getTexture(m.normalTexture),
      orm && getTexture(orm, { whiteRed: !hasOcclusion }),
      m.emissiveTexture && getTexture(m.emissiveTexture, { srgb: true }),
    ]);
    const strength = m.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
    const material = new Material({
      name: m.name ?? '',
      color: pbr.baseColorFactor ?? [1, 1, 1, 1],
      metallic: pbr.metallicFactor ?? 1,
      roughness: pbr.roughnessFactor ?? 1,
      emissive: (m.emissiveFactor ?? [0, 0, 0]).map((x) => x * strength),
      map: map ?? null, normalMap: normalMap ?? null, ormMap: ormMap ?? null, emissiveMap: emissiveMap ?? null,
      normalScale: m.normalTexture?.scale ?? 1,
      uvScale: uv[0]?.scale ?? 1,
      alphaMode: m.alphaMode ?? 'OPAQUE',
      alphaCutoff: m.alphaCutoff ?? 0.5,
      doubleSided: m.doubleSided ?? false,
    });
    return { material, uvSet: uv[0]?.set ?? 0 };
  }));
}

function imageOf(json, info) {
  const t = json.textures[info.index];
  return t.extensions?.EXT_texture_webp?.source ?? t.source;
}

function readUv(info) {
  const t = info.extensions?.KHR_texture_transform;
  const [sx, sy] = t?.scale ?? [1, 1];
  if (sx !== sy || t?.rotation || t?.offset?.some((x) => x !== 0)) {
    warn('KHR_texture_transform chỉ hỗ trợ scale đều, bỏ qua offset, xoay và scale lệch');
  }
  return { set: t?.texCoord ?? info.texCoord ?? 0, scale: sx };
}

/** Đặt kênh R = 255, giữ nguyên G và B. */
function fillRed(bitmap) {
  if (typeof OffscreenCanvas === 'undefined') return bitmap;
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d', { alpha: false });
  ctx.drawImage(bitmap, 0, 0);
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = '#f00';
  ctx.fillRect(0, 0, bitmap.width, bitmap.height);
  return canvas.transferToImageBitmap();
}

// ---------- Lưới, cây node, clip ----------

/** Trả Geometry, hoặc null nếu là điểm/đường. */
function readPrimitive(json, buffers, prim, uvSet) {
  const mode = prim.mode ?? 4;
  if (mode < 4) { warn('bỏ qua lưới dạng điểm hoặc đường'); return null; }
  if (prim.targets) warn('bỏ qua morph target');
  const at = prim.attributes;
  if (prim.extensions?.KHR_draco_mesh_compression && json.accessors[at.POSITION].bufferView === undefined) {
    throw unsupported('KHR_draco_mesh_compression');
  }
  const floats = (name) => (at[name] === undefined ? null : readFloats(json, buffers, at[name]));

  const arrays = {
    positions: floats('POSITION'), normals: floats('NORMAL'), uvs: floats(`TEXCOORD_${uvSet}`),
    tangents: floats('TANGENT'), colors: floats('COLOR_0'), joints: null, weights: null,
  };
  const count = arrays.positions.length / 3;
  if (arrays.colors && json.accessors[at.COLOR_0].type === 'VEC3') {
    const rgba = new Float32Array(count * 4).fill(1);
    for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) rgba[i * 4 + k] = arrays.colors[i * 3 + k];
    arrays.colors = rgba;
  }
  if (at.JOINTS_0 !== undefined && at.WEIGHTS_0 !== undefined) {
    if (at.JOINTS_1 !== undefined) warn('chỉ dùng 4 khớp mỗi đỉnh, bỏ JOINTS_1');
    arrays.joints = new Uint16Array(readAccessor(json, buffers, at.JOINTS_0));
    arrays.weights = floats('WEIGHTS_0');
    normalizeWeights(arrays.weights);
  }

  let indices = prim.indices === undefined ? null : readAccessor(json, buffers, prim.indices);
  if (indices instanceof Uint8Array) indices = new Uint16Array(indices);
  if (mode > 4) indices = toTriangles(indices, count, mode === 6);

  // Thiếu pháp tuyến thì chuẩn glTF đòi mặt phẳng (flat): tách rời đỉnh từng tam giác rồi tính.
  if (!arrays.normals) {
    arrays.tangents = null;
    if (indices) {
      for (const key in arrays) if (arrays[key]) arrays[key] = expand(arrays[key], indices, arrays[key].length / count);
      indices = null;
    }
    return computeNormals(new Geometry(arrays));
  }
  return new Geometry({ ...arrays, indices });
}

function normalizeWeights(w) {
  for (let i = 0; i < w.length; i += 4) {
    const sum = w[i] + w[i + 1] + w[i + 2] + w[i + 3];
    if (sum > 0) for (let k = 0; k < 4; k++) w[i + k] /= sum;
    else w[i] = 1;
  }
}

/** Dải (strip) hoặc quạt (fan) thành danh sách tam giác. */
function toTriangles(indices, vertexCount, fan) {
  const n = indices ? indices.length : vertexCount;
  const at = (i) => (indices ? indices[i] : i);
  const out = new (vertexCount > 65535 ? Uint32Array : Uint16Array)(Math.max(0, n - 2) * 3);
  for (let i = 0; i < n - 2; i++) {
    out[i * 3] = fan ? at(i + 1) : at(i);
    out[i * 3 + 1] = fan ? at(i + 2) : at(i + 1 + (i % 2));
    out[i * 3 + 2] = fan ? at(0) : at(i + 2 - (i % 2));
  }
  return out;
}

function expand(array, indices, size) {
  const out = new array.constructor(indices.length * size);
  for (let i = 0; i < indices.length; i++) for (let k = 0; k < size; k++) out[i * size + k] = array[indices[i] * size + k];
  return out;
}

function buildModel(json, buffers, materials) {
  const usedNames = new Set();
  const uniqueName = (base) => {
    let name = base;
    for (let i = 1; usedNames.has(name); i++) name = `${base}_${i}`;
    usedNames.add(name);
    return name;
  };
  const nodeDefs = json.nodes ?? [];
  const names = nodeDefs.map((d, i) => uniqueName(d.name || `node_${i}`));

  // Mỗi lưới chỉ đọc một lần, nhiều node dùng chung geometry.
  const primitives = (json.meshes ?? []).map((m) => m.primitives.map((p) => {
    const { material, uvSet } = materials[p.material ?? materials.length - 1];
    return { material, geometry: readPrimitive(json, buffers, p, uvSet) };
  }).filter((p) => p.geometry));

  const meshes = [];
  const nodeMeshes = nodeDefs.map(() => []);
  const nodes = nodeDefs.map((def, i) => {
    const prims = primitives[def.mesh] ?? [];
    const make = (p, name) => {
      const mesh = new Mesh(p.geometry, p.material, name);
      nodeMeshes[i].push(mesh);
      meshes.push(mesh);
      return mesh;
    };
    let node;
    if (prims.length === 1) node = make(prims[0], names[i]);
    else {
      node = new Node(names[i]);
      for (const p of prims) node.add(make(p, uniqueName(`${names[i]}_part`)));
    }
    if (def.matrix) {
      mat4.decompose(def.matrix, node.position, node.rotation, node.scale);
      if (!node.rotation.every(Number.isFinite)) node.rotation.set([0, 0, 0, 1]); // scale bằng 0
    }
    if (def.translation) node.position.set(def.translation);
    if (def.rotation) node.rotation.set(def.rotation);
    if (def.scale) node.scale.set(def.scale);
    if (def.extras) node.extras = def.extras; // số liệu riêng của file, ví dụ sai số LOD

    const instancing = def.extensions?.EXT_mesh_gpu_instancing?.attributes;
    if (instancing) {
      const matrices = readInstances(json, buffers, instancing);
      for (const mesh of nodeMeshes[i]) mesh.setInstances(matrices);
    }
    return node;
  });

  nodeDefs.forEach((def, i) => {
    for (const c of def.children ?? []) nodes[i].add(nodes[c]);
    if (def.skin === undefined) return;
    const skin = json.skins[def.skin];
    const joints = skin.joints.map((j) => nodes[j]);
    const inverseBind = skin.inverseBindMatrices === undefined ? identities(joints.length)
      : readFloats(json, buffers, skin.inverseBindMatrices);
    for (const mesh of nodeMeshes[i]) if (mesh.geometry.joints) mesh.skin = { joints, inverseBind };
  });

  const scene = json.scenes?.[json.scene ?? 0];
  const root = new Node(uniqueName(scene?.name || 'model'));
  const top = scene ? (scene.nodes ?? []).map((i) => nodes[i]) : nodes.filter((n) => !n.parent);
  root.add(...top);
  root.updateWorld();

  const inScene = new Set();
  root.traverse((n) => inScene.add(n));
  return {
    root,
    clips: (json.animations ?? []).map((a, i) => readClip(json, buffers, a, i, names)),
    meshes: meshes.filter((m) => inScene.has(m)),
  };
}

function identities(count) {
  const out = new Float32Array(count * 16);
  for (let i = 0; i < out.length; i += 16) out[i] = out[i + 5] = out[i + 10] = out[i + 15] = 1;
  return out;
}

function readInstances(json, buffers, { TRANSLATION, ROTATION, SCALE }) {
  const count = json.accessors[TRANSLATION ?? ROTATION ?? SCALE].count;
  const t = TRANSLATION === undefined ? null : readFloats(json, buffers, TRANSLATION);
  const r = ROTATION === undefined ? null : readFloats(json, buffers, ROTATION);
  const s = SCALE === undefined ? null : readFloats(json, buffers, SCALE);
  const out = new Float32Array(count * 16);
  for (let i = 0; i < count; i++) {
    mat4.compose(out.subarray(i * 16, i * 16 + 16),
      t ? t.subarray(i * 3, i * 3 + 3) : [0, 0, 0],
      r ? r.subarray(i * 4, i * 4 + 4) : [0, 0, 0, 1],
      s ? s.subarray(i * 3, i * 3 + 3) : [1, 1, 1]);
  }
  return out;
}

/** Clip: { name, duration, tracks: [{ node: tên, path: 'position'|'rotation'|'scale', interpolation, times, values }] } */
function readClip(json, buffers, animation, index, names) {
  const tracks = [];
  let duration = 0;
  for (const { sampler, target } of animation.channels) {
    const path = ANIMATED[target.path];
    if (!path || target.node === undefined) continue; // morph target hoặc phần mở rộng
    const s = animation.samplers[sampler];
    const times = readFloats(json, buffers, s.input);
    if (!times.length) continue;
    duration = Math.max(duration, times[times.length - 1]);
    tracks.push({
      node: names[target.node], path, times,
      interpolation: s.interpolation ?? 'LINEAR', values: readFloats(json, buffers, s.output),
    });
  }
  return { name: animation.name || `clip_${index}`, duration, tracks };
}

// ---------- Nhân bản ----------

/** Bản sao có cây node và khung xương riêng; dùng chung geometry, vật liệu và clip. Chỉ chép Node và Mesh. */
export function cloneModel(model) {
  const copies = new Map();
  const copyNode = (src) => {
    const isMesh = src instanceof Mesh;
    const dst = isMesh ? new Mesh(src.geometry, src.material, src.name) : new Node(src.name);
    dst.position.set(src.position);
    dst.rotation.set(src.rotation);
    dst.scale.set(src.scale);
    dst.visible = src.visible;
    if (isMesh) {
      dst.instances = src.instances;
      dst.castShadow = src.castShadow;
      dst.maxDistance = src.maxDistance;
      dst.lods = src.lods;
    }
    copies.set(src, dst);
    for (const c of src.children) dst.add(copyNode(c));
    return dst;
  };
  const root = copyNode(model.root);
  for (const [src, dst] of copies) {
    if (src.skin) {
      dst.skin = { joints: src.skin.joints.map((j) => copies.get(j) ?? j), inverseBind: src.skin.inverseBind };
    }
  }
  root.updateWorld();
  return { root, clips: model.clips, meshes: model.meshes.map((m) => copies.get(m)).filter(Boolean) };
}
