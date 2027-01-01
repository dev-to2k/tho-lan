// Lưới trong file .glb được xếp lại byte để gzip nén chặt hơn (tools/assets/pack.ts). Ở đây trả về như cũ, không mất gì.

/** Ghi ở extras của bufferView. Mỗi cột lưu hiệu với phần tử liền trước, rồi gom các byte cùng bậc lại với nhau */
export interface Packing {
  /** Số cột của một phần tử, ví dụ vị trí có 3 */
  columns: number
  /** Số byte của một cột: 1, 2 hoặc 4 */
  bytes: 1 | 2 | 4
  /** Có khi số thực được lưu thành số nguyên lần bước này */
  grid?: number
}

interface PackedView {
  byteOffset?: number
  byteLength: number
  extras?: { packed?: Packing }
}

const INTEGERS = { 1: Int8Array, 2: Int16Array, 4: Int32Array }
const JSON_START = 20

function unpackView(bytes: Uint8Array, { columns, bytes: size, grid }: Packing) {
  const stride = columns * size
  const count = bytes.length / stride
  const ordered = new Uint8Array(bytes.length)
  for (let plane = 0; plane < stride; plane++) {
    for (let i = 0; i < count; i++) ordered[i * stride + plane] = bytes[plane * count + i]
  }
  const values = new INTEGERS[size](ordered.buffer)
  for (let i = columns; i < values.length; i++) values[i] += values[i - columns]
  bytes.set(grid ? new Uint8Array(Float32Array.from(values, (value) => value * grid).buffer) : ordered)
}

/** Sửa thẳng trên buffer. File không xếp lại thì giữ nguyên */
export function unpackModel(buffer: ArrayBuffer) {
  const jsonLength = new DataView(buffer).getUint32(12, true)
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, JSON_START, jsonLength)))
  const dataStart = JSON_START + jsonLength + 8
  for (const { byteOffset = 0, byteLength, extras } of (json.bufferViews ?? []) as PackedView[]) {
    if (extras?.packed) unpackView(new Uint8Array(buffer, dataStart + byteOffset, byteLength), extras.packed)
  }
  return buffer
}
