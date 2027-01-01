// Xếp lại byte của lưới trong file .glb để gzip nén chặt hơn. Trò chơi trả về như cũ bằng src/engine/unpack.ts.
import type { Packing } from '../../src/engine/unpack.ts'

interface Accessor {
  bufferView: number
  byteOffset?: number
  componentType: number
  type: string
}
interface View {
  byteOffset?: number
  byteLength: number
  byteStride?: number
  extras?: { packed: Packing }
}

const FLOAT = 5126
const BYTES: Record<number, Packing['bytes']> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const COLUMNS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
const INTEGERS = { 1: Int8Array, 2: Int16Array, 4: Int32Array }
const HEADER = 20
/** Tọa độ ảnh lặp (ra ngoài 0..1) làm tròn tới 1/4 điểm ảnh của ảnh 512 thì mới nén được */
export const TEXCOORD_GRID = 1 / 2048

function packView(bytes: Uint8Array, { columns, bytes: size, grid }: Packing) {
  const copy = bytes.slice().buffer
  const values = grid ? Int32Array.from(new Float32Array(copy), (value) => Math.round(value / grid)) : new INTEGERS[size](copy)
  const deltas = new Uint8Array(values.map((value, i) => (i < columns ? value : value - values[i - columns])).buffer)
  const stride = columns * size
  const count = bytes.length / stride
  for (let plane = 0; plane < stride; plane++) {
    for (let i = 0; i < count; i++) bytes[plane * count + i] = deltas[i * stride + plane]
  }
}

/** Số thực chỉ xếp được khi mọi giá trị đều nằm đúng trên lưới làm tròn */
function packingOf(bytes: Uint8Array, view: View, accessors: Accessor[], grid: number): Packing | null {
  const [{ type, componentType }] = accessors
  const size = BYTES[componentType]
  if (accessors.some((other) => other.type !== type || other.componentType !== componentType)) return null
  // phần tử lẻ byte được chèn cho tròn 4, nên đếm cột theo byteStride
  const columns = view.byteStride ? view.byteStride / size : COLUMNS[type]
  if (bytes.length % (columns * size) !== 0) return null
  if (componentType !== FLOAT) return { columns, bytes: size }
  const values = new Float32Array(bytes.slice().buffer)
  // tọa độ ảnh lặp của bến làm tròn mịn hơn tọa độ đỉnh
  const found = [Math.max(grid, TEXCOORD_GRID), Math.min(grid, TEXCOORD_GRID)].find((step) => values.every((value) => Number.isInteger(value / step) && Math.abs(value / step) < 2 ** 23))
  return found ? { columns, bytes: size, grid: found } : { columns, bytes: size }
}

/** Nhận file .glb mà mỗi thuộc tính nằm một bufferView riêng */
export function packModel(glb: Uint8Array, grid: number) {
  const header = new DataView(glb.buffer, glb.byteOffset, glb.byteLength)
  const jsonEnd = HEADER + header.getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(glb.subarray(HEADER, jsonEnd)))
  const data = glb.slice(jsonEnd)
  const accessors = (json.accessors ?? []) as Accessor[]
  ;((json.bufferViews ?? []) as View[]).forEach((view, index) => {
    const users = accessors.filter(({ bufferView }) => bufferView === index)
    if (!users.length) return
    const start = 8 + (view.byteOffset ?? 0)
    const bytes = data.subarray(start, start + view.byteLength)
    const packed = packingOf(bytes, view, users, grid)
    if (!packed) return
    packView(bytes, packed)
    view.extras = { packed }
  })
  const text = new TextEncoder().encode(JSON.stringify(json))
  const jsonLength = Math.ceil(text.length / 4) * 4
  const result = new Uint8Array(HEADER + jsonLength + data.length).fill(0x20)
  result.set(glb.subarray(0, HEADER))
  result.set(text, HEADER)
  result.set(data, HEADER + jsonLength)
  const view = new DataView(result.buffer)
  view.setUint32(8, result.length, true)
  view.setUint32(12, jsonLength, true)
  return result
}
