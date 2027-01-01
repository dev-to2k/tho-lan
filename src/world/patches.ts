import * as THREE from 'three'
import { boxInView } from './scatter'

// Lưới rộng trùm quanh người chơi thì phần lớn nằm ngoài khung hình mà card vẫn phải tính đỉnh.
// Ở đây chia lưới thành ô, mỗi khung chỉ giữ các ô trong tầm nhìn. Vẫn một lượt vẽ, hình không đổi.

interface Patch {
  /** số thứ tự tam giác hoặc số thứ tự bản sao */
  members: number[]
  bounds: THREE.Box3
}

function groupBy(count: number, keyOf: (i: number) => string, boundsOf: (members: number[]) => THREE.Box3): Patch[] {
  const groups = new Map<string, number[]>()
  for (let i = 0; i < count; i++) {
    const key = keyOf(i)
    const members = groups.get(key)
    if (members) members.push(i)
    else groups.set(key, [i])
  }
  return [...groups.values()].map((members) => ({ members, bounds: boundsOf(members) }))
}

const box = new THREE.Box3()

function boxAround(points: THREE.Vector3[], margin: number) {
  const around = new THREE.Box3()
  points.forEach((point) => around.expandByPoint(point))
  around.min.addScalar(-margin)
  around.max.addScalar(margin)
  return around
}

/** Nhớ các ô đang hiện để chỉ gửi dữ liệu mới lên card khi danh sách ô đổi */
class Patches {
  private mesh: THREE.Object3D
  private patches: Patch[]
  private shown = ''

  constructor(mesh: THREE.Object3D, patches: Patch[]) {
    this.mesh = mesh
    this.patches = patches
  }

  /** null: vẫn các ô cũ */
  pick() {
    this.mesh.updateWorldMatrix(true, false)
    const visible = this.patches.filter(({ bounds }) => boxInView(box.copy(bounds).applyMatrix4(this.mesh.matrixWorld)))
    const shown = visible.map(({ members }) => members[0]).join()
    this.mesh.visible = visible.length > 0
    if (shown === this.shown) return null
    this.shown = shown
    return visible
  }
}

/** Lưới có danh sách tam giác. keyOf: tam giác thứ i thuộc ô nào. margin: shader đẩy đỉnh đi xa nhất bao nhiêu mét. Gọi hàm trả về mỗi khung hình, sau rememberView */
export function cullTriangles(mesh: THREE.Mesh, keyOf: (triangle: number) => string, margin = 0) {
  const { geometry } = mesh
  const index = geometry.index!
  const { position } = geometry.attributes
  const source = index.array.slice()
  const boundsOf = (members: number[]) => {
    const points = members.flatMap((triangle) => [0, 1, 2].map((corner) => new THREE.Vector3().fromBufferAttribute(position, source[triangle * 3 + corner])))
    return boxAround(points, margin)
  }
  index.setUsage(THREE.DynamicDrawUsage)
  const patches = new Patches(mesh, groupBy(source.length / 3, keyOf, boundsOf))
  return () => {
    const visible = patches.pick()
    if (!visible) return
    let count = 0
    for (const { members } of visible) {
      for (const triangle of members) {
        for (let corner = 0; corner < 3; corner++) index.array[count++] = source[triangle * 3 + corner]
      }
    }
    index.clearUpdateRanges()
    index.addUpdateRange(0, count)
    index.needsUpdate = true
    geometry.setDrawRange(0, count)
  }
}

/** Bụi cỏ, rêu vẽ bằng nhiều bản sao. size: cạnh ô, mét */
export function cullInstances(mesh: THREE.InstancedMesh, size: number) {
  const buffers = [mesh.instanceMatrix, mesh.instanceColor].filter((buffer) => buffer !== null)
  const sources = buffers.map(({ array }) => array.slice())
  const at = (i: number) => new THREE.Vector3().fromArray(sources[0], i * 16 + 12)
  mesh.geometry.computeBoundingSphere()
  const { center, radius } = mesh.geometry.boundingSphere!
  const scale = Array.from({ length: mesh.count }, (_, i) => new THREE.Vector3().fromArray(sources[0], i * 16 + 4).length()).reduce((a, b) => Math.max(a, b), 0)
  // nhân rưỡi: chỗ cho bụi ngả theo sóng
  const spare = (center.length() + radius) * scale * 1.5
  const boundsOf = (members: number[]) => boxAround(members.map(at), spare)
  const keyOf = (i: number) => at(i).toArray().map((value) => Math.floor(value / size)).join()
  const patches = new Patches(mesh, groupBy(mesh.count, keyOf, boundsOf))
  buffers.forEach((buffer) => buffer.setUsage(THREE.DynamicDrawUsage))
  mesh.frustumCulled = false
  return () => {
    const visible = patches.pick()
    if (!visible) return
    const shown = visible.flatMap(({ members }) => members)
    buffers.forEach((buffer, b) => {
      const { itemSize, array } = buffer
      shown.forEach((from, to) => {
        for (let k = 0; k < itemSize; k++) array[to * itemSize + k] = sources[b][from * itemSize + k]
      })
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0, shown.length * itemSize)
      buffer.needsUpdate = true
    })
    mesh.count = shown.length
  }
}
