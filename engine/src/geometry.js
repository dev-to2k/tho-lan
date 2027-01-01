// Khối hình cơ bản và công cụ dựng lưới.
import { vec3, mat4 } from './math.js';
import { Geometry } from './scene.js';

const indexArray = (list, vertexCount) => (vertexCount > 65535 ? new Uint32Array(list) : new Uint16Array(list));

/** Lưới tham số: fn(u, v) với u, v trong 0..1 trả [x, y, z]. Nền cho mặt phẳng, cầu, ống, địa hình. */
export function parametric(fn, segU, segV) {
  const positions = [], uvs = [], indices = [];
  for (let j = 0; j <= segV; j++) {
    for (let i = 0; i <= segU; i++) {
      const u = i / segU, v = j / segV;
      positions.push(...fn(u, v));
      uvs.push(u, v);
    }
  }
  const w = segU + 1;
  for (let j = 0; j < segV; j++) {
    for (let i = 0; i < segU; i++) {
      const a = j * w + i, b = a + 1, c = a + w, d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const g = new Geometry({
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    indices: indexArray(indices, positions.length / 3),
  });
  computeNormals(g);
  return g;
}

/** Mặt phẳng ngang tâm ở gốc, pháp tuyến +Y. */
export const plane = (sizeX, sizeZ, segX = 1, segZ = 1) =>
  parametric((u, v) => [(u - 0.5) * sizeX, 0, (v - 0.5) * sizeZ], segX, segZ);

export function sphere(radius = 1, segU = 32, segV = 16) {
  const g = parametric((u, v) => {
    const th = u * Math.PI * 2, ph = v * Math.PI;
    return [-Math.cos(th) * Math.sin(ph) * radius, Math.cos(ph) * radius, Math.sin(th) * Math.sin(ph) * radius];
  }, segU, segV);
  for (let i = 0; i < g.positions.length; i++) g.normals[i] = g.positions[i] / radius;
  return g;
}

export function box(sx = 1, sy = 1, sz = 1) {
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  const half = [sx / 2, sy / 2, sz / 2];
  const positions = [], normals = [], uvs = [], indices = [];
  faces.forEach(([n, r, t], f) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(...[0, 1, 2].map((k) => (n[k] + r[k] * a + t[k] * b) * half[k]));
      normals.push(...n);
      uvs.push((a + 1) / 2, (1 - b) / 2);
    }
    const o = f * 4;
    indices.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return new Geometry({
    positions: new Float32Array(positions), normals: new Float32Array(normals),
    uvs: new Float32Array(uvs), indices: new Uint16Array(indices),
  });
}

/** Pháp tuyến mượt, trung bình theo diện tích tam giác. */
export function computeNormals(g) {
  const p = g.positions, n = new Float32Array(p.length);
  const count = g.indices ? g.indices.length : p.length / 3;
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => (g.indices ? g.indices[i + k] : i + k) * 3);
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const o of [a, b, c]) { n[o] += x; n[o + 1] += y; n[o + 2] += z; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1;
    n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
  }
  g.normals = n;
  return g;
}

/** Gộp nhiều lưới thành một để giảm số lần vẽ. parts: [{ geometry, matrix? }]. Chỉ giữ thuộc tính mà mọi phần đều có. */
export function merge(parts) {
  const has = (key) => parts.every((p) => p.geometry[key]);
  const out = { positions: [] };
  for (const key of ['normals', 'uvs', 'colors']) if (has(key)) out[key] = [];
  const indices = [];
  const v = [0, 0, 0], normalMatrix = mat4.create();
  for (const { geometry: g, matrix } of parts) {
    const base = out.positions.length / 3, count = g.positions.length / 3;
    if (matrix) transposeInverse(normalMatrix, matrix);
    for (let i = 0; i < count; i++) {
      vec3.set(v, g.positions[i * 3], g.positions[i * 3 + 1], g.positions[i * 3 + 2]);
      if (matrix) vec3.transformMat4(v, v, matrix);
      out.positions.push(v[0], v[1], v[2]);
      if (out.normals) {
        vec3.set(v, g.normals[i * 3], g.normals[i * 3 + 1], g.normals[i * 3 + 2]);
        if (matrix) vec3.normalize(v, vec3.transformDir(v, v, normalMatrix));
        out.normals.push(v[0], v[1], v[2]);
      }
      if (out.uvs) out.uvs.push(g.uvs[i * 2], g.uvs[i * 2 + 1]);
      if (out.colors) for (let k = 0; k < 4; k++) out.colors.push(g.colors[i * 4 + k]);
    }
    if (g.indices) for (const i of g.indices) indices.push(base + i);
    else for (let i = 0; i < count; i++) indices.push(base + i);
  }
  const arrays = {};
  for (const key in out) arrays[key] = new Float32Array(out[key]);
  return new Geometry({ ...arrays, indices: indexArray(indices, out.positions.length / 3) });
}

function transposeInverse(out, m) {
  const i = mat4.invert(mat4.create(), m);
  out.set([i[0], i[4], i[8], 0, i[1], i[5], i[9], 0, i[2], i[6], i[10], 0, 0, 0, 0, 1]);
  return out;
}
