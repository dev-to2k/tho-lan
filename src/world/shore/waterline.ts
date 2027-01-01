import * as THREE from 'three'
import { groundDepth } from './ground'

/** Vùng nước quanh bến được ghi vào ảnh, mét */
const AREA = { x: -36, z: -6, width: 72, length: 36 }
const CELL = 0.15
const COLUMNS = AREA.width / CELL
const ROWS = AREA.length / CELL
const MAX_HEIGHT = 5
const MAX_DEPTH = 4
/** Bọt loang ra quanh chân cọc, mạn thuyền chừng này ô */
const FOAM_CELLS = 2

const clampIndex = (value: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(value)))

/** Ghi một tam giác: vật cao tới đâu ở mỗi ô */
function stampHeight([a, b, c]: THREE.Vector3[], heights: Float32Array) {
  const top = Math.max(a.y, b.y, c.y)
  if (top < 0) return
  const columnOf = (x: number) => (x - AREA.x) / CELL
  const rowOf = (z: number) => (z - AREA.z) / CELL
  const left = columnOf(Math.min(a.x, b.x, c.x))
  const right = columnOf(Math.max(a.x, b.x, c.x))
  const near = rowOf(Math.min(a.z, b.z, c.z))
  const far = rowOf(Math.max(a.z, b.z, c.z))
  if (right < 0 || left >= COLUMNS || far < 0 || near >= ROWS) return
  for (let row = clampIndex(near, ROWS); row <= clampIndex(far, ROWS); row++) {
    for (let column = clampIndex(left, COLUMNS); column <= clampIndex(right, COLUMNS); column++) {
      const cell = row * COLUMNS + column
      heights[cell] = Math.max(heights[cell], top)
    }
  }
}

/** Ghi các ô nằm trên vết cắt của tam giác với mặt nước */
function stampContact(corners: THREE.Vector3[], touching: Uint8Array) {
  const ends = corners.flatMap((from, i) => {
    const to = corners[(i + 1) % 3]
    return from.y < 0 === to.y < 0 ? [] : [from.clone().lerp(to, from.y / (from.y - to.y))]
  })
  if (ends.length < 2) return
  const steps = Math.ceil((ends[0].distanceTo(ends[1]) / CELL) * 2) + 1
  for (let i = 0; i <= steps; i++) {
    const { x, z } = ends[0].clone().lerp(ends[1], i / steps)
    const column = Math.floor((x - AREA.x) / CELL)
    const row = Math.floor((z - AREA.z) / CELL)
    if (column >= 0 && row >= 0 && column < COLUMNS && row < ROWS) touching[row * COLUMNS + column] = 1
  }
}

function stampMesh(mesh: THREE.Mesh, heights: Float32Array, touching: Uint8Array) {
  const { index, attributes: { position } } = mesh.geometry
  const corners = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const count = index ? index.count : position.count
  for (let i = 0; i < count; i += 3) {
    corners.forEach((corner, k) => corner.fromBufferAttribute(position, index ? index.getX(i + k) : i + k).applyMatrix4(mesh.matrixWorld))
    stampHeight(corners, heights)
    stampContact(corners, touching)
  }
}

/** 1 ở chỗ vật chạm nước, giảm dần về 0 ở cách FOAM_CELLS ô */
function foamAt(touching: Uint8Array, column: number, row: number) {
  let foam = 0
  for (let dz = -FOAM_CELLS; dz <= FOAM_CELLS; dz++) {
    for (let dx = -FOAM_CELLS; dx <= FOAM_CELLS; dx++) {
      const x = column + dx
      const z = row + dz
      if (x < 0 || z < 0 || x >= COLUMNS || z >= ROWS || !touching[z * COLUMNS + x]) continue
      foam = Math.max(foam, 1 - Math.hypot(dx, dz) / (FOAM_CELLS + 1))
    }
  }
  return foam
}

/** Nhìn xuống bến như một tấm bản đồ cho mặt nước dùng. Đỏ: vật cao bao nhiêu. Lục: bọt quanh vật. Lam: nước sâu bao nhiêu. */
export function createWaterline(objects: THREE.Mesh[]): THREE.DataTexture {
  const heights = new Float32Array(COLUMNS * ROWS)
  const touching = new Uint8Array(COLUMNS * ROWS)
  objects.forEach((mesh) => stampMesh(mesh, heights, touching))
  const pixels = new Uint8Array(COLUMNS * ROWS * 4)
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const cell = row * COLUMNS + column
      const depth = groundDepth(AREA.x + (column + 0.5) * CELL, AREA.z + (row + 0.5) * CELL)
      pixels[cell * 4] = Math.min(1, heights[cell] / MAX_HEIGHT) * 255
      pixels[cell * 4 + 1] = foamAt(touching, column, row) * 255
      pixels[cell * 4 + 2] = Math.min(1, Math.max(0, depth / MAX_DEPTH)) * 255
      pixels[cell * 4 + 3] = 255
    }
  }
  const texture = new THREE.DataTexture(pixels, COLUMNS, ROWS)
  texture.magFilter = texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

/** Ngoài lòng bến là thềm cạn, rồi đáy dựng sẵn hết ở mép bản đồ. Từ 10 tới 5 mét trước mép, nước đổi dần sang màu biển sâu để che hai chỗ đó */
const OPEN_SEA = { from: 10, to: 5 }
const vec2 = (x: number, y: number) => `vec2(${x.toFixed(1)}, ${y.toFixed(1)})`

/**
 * Hàm GLSL đọc bản đồ. waterlineAt trả về (chiều cao vật, bọt, độ sâu) tính bằng mét.
 * openSea: 0 trong bến, 1 từ mép bản đồ trở ra. Ngoài mép ảnh chỉ lặp lại điểm cuối, bọt và bờ cạn sẽ kéo thành vệt thẳng tới chân trời.
 */
export const WATERLINE_GLSL = /* glsl */ `
uniform sampler2D uWaterline;
float openSea(vec2 p) {
  // phía bờ (-Z) không có biển
  float edge = max(abs(p.x - ${(AREA.x + AREA.width / 2).toFixed(1)}) - ${(AREA.width / 2).toFixed(1)}, p.y - ${(AREA.z + AREA.length).toFixed(1)});
  return smoothstep(-${OPEN_SEA.from.toFixed(1)}, -${OPEN_SEA.to.toFixed(1)}, edge);
}
vec3 waterlineAt(vec2 p) {
  return textureLod(uWaterline, (p - ${vec2(AREA.x, AREA.z)}) / ${vec2(AREA.width, AREA.length)}, 0.0).rgb * vec3(${MAX_HEIGHT.toFixed(1)}, 1.0, ${MAX_DEPTH.toFixed(1)});
}`
