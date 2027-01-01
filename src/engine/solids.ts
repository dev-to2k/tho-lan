import * as THREE from 'three'

// Người lặn chạm thẳng vào lưới nhẹ của vật, nên chỗ bị chặn đúng là chỗ đang thấy.
// Mỗi loại vật có một cây hộp chia tam giác; mỗi khung chỉ xét vài vật quanh người.

const LEAF_SIZE = 6
/** Hai tảng kề nhau đẩy qua đẩy lại: vài lượt là đủ nằm yên */
const PASSES = 4
/** Số cạnh hở trên số tam giác, từ mức này coi là tấm mỏng */
const SHEET_SHARE = 0.2

interface Branch {
  box: THREE.Box3
  /** số thứ tự tam giác, chỉ có ở lá */
  faces: number[] | null
  sides: Branch[]
}

interface Shape {
  /** 9 số mỗi tam giác, tọa độ trong model */
  corners: Float32Array
  root: Branch
  /** san hô phiến, san hô sừng là tấm mỏng hở mép: không có trong ngoài */
  isSheet: boolean
}

interface Solid {
  shape: Shape
  matrix: THREE.Matrix4
  inverse: THREE.Matrix4
  center: THREE.Vector3
  radius: number
  /** tỉ lệ nhỏ nhất, để đổi tầm với sang tọa độ model */
  scale: number
  /** -1 khi vật bị lật gương: mặt tam giác quay ngược */
  flip: number
  isHere?: () => boolean
}

export interface SolidSource {
  geometry: THREE.BufferGeometry
  matrices: THREE.Matrix4[]
}

interface Contact {
  point: THREE.Vector3
  normal: THREE.Vector3
  distance: number
  facing: number
}

const shapes = new WeakMap<THREE.BufferGeometry, Shape>()
const triangle = new THREE.Triangle()
const local = new THREE.Vector3()
const point = new THREE.Vector3()
const normal = new THREE.Vector3()
const away = new THREE.Vector3()
const scale = new THREE.Vector3()
const contact: Contact = { point: new THREE.Vector3(), normal: new THREE.Vector3(), distance: 0, facing: 0 }

export function readCorners({ attributes: { position }, index }: THREE.BufferGeometry) {
  const count = index?.count ?? position.count
  const corners = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) point.fromBufferAttribute(position, index ? index.getX(i) : i).toArray(corners, i * 3)
  return corners
}

function grow(corners: Float32Array, faces: number[]): Branch {
  const box = new THREE.Box3()
  for (const face of faces) for (let i = 0; i < 3; i++) box.expandByPoint(point.fromArray(corners, face * 9 + i * 3))
  if (faces.length <= LEAF_SIZE) return { box, faces, sides: [] }
  const size = box.getSize(scale).toArray()
  const axis = size.indexOf(Math.max(...size))
  const middle = (face: number) => corners[face * 9 + axis] + corners[face * 9 + 3 + axis] + corners[face * 9 + 6 + axis]
  const sorted = [...faces].sort((a, b) => middle(a) - middle(b))
  const half = sorted.length >> 1
  return { box, faces: null, sides: [grow(corners, sorted.slice(0, half)), grow(corners, sorted.slice(half))] }
}

/** Nhiều cạnh chỉ thuộc một tam giác thì là tấm hở */
function hasOpenEdges(corners: Float32Array) {
  const edges = new Map<string, number>()
  const name = (corner: number) => [0, 1, 2].map((axis) => Math.round(corners[corner * 3 + axis] * 2000)).join()
  for (let corner = 0; corner < corners.length / 3; corner++) {
    const next = corner % 3 === 2 ? corner - 2 : corner + 1
    const edge = [name(corner), name(next)].sort().join('|')
    edges.set(edge, (edges.get(edge) ?? 0) + 1)
  }
  const open = [...edges.values()].filter((uses) => uses === 1).length
  return open > (corners.length / 9) * SHEET_SHARE
}

function shapeOf(geometry: THREE.BufferGeometry) {
  const known = shapes.get(geometry)
  if (known) return known
  const corners = readCorners(geometry)
  const shape = { corners, root: grow(corners, Array.from({ length: corners.length / 9 }, (_, i) => i)), isSheet: hasOpenEdges(corners) }
  shapes.set(geometry, shape)
  return shape
}

/** Mọi vật cứng trong vùng lặn */
export class Solids {
  private list: Solid[] = []

  /** isHere: vật có lúc không có mặt, như ghe trong ngày lội bãi */
  add(sources: SolidSource[], isHere?: () => boolean) {
    for (const { geometry, matrices } of sources) {
      const shape = shapeOf(geometry)
      const sphere = shape.root.box.getBoundingSphere(new THREE.Sphere())
      for (const matrix of matrices) {
        const { center, radius } = sphere.clone().applyMatrix4(matrix)
        const { x, y, z } = scale.setFromMatrixScale(matrix)
        const inverse = matrix.clone().invert()
        this.list.push({ shape, matrix: matrix.clone(), inverse, center, radius, scale: Math.min(x, y, z), flip: Math.sign(matrix.determinant()), isHere })
      }
    }
  }

  /** Hình khung va chạm để nhìn bằng mắt, chỉ dùng khi kiểm thử */
  sketch() {
    const group = new THREE.Group()
    const material = new THREE.MeshBasicMaterial({ color: '#39ff6a', wireframe: true, toneMapped: false, fog: false })
    for (const shape of new Set(this.list.map((solid) => solid.shape))) {
      const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(shape.corners, 3))
      const same = this.list.filter((solid) => solid.shape === shape)
      const mesh = new THREE.InstancedMesh(geometry, material, same.length)
      same.forEach(({ matrix }, i) => mesh.setMatrixAt(i, matrix))
      group.add(mesh)
    }
    return group
  }

  /** Các vật cách chỗ này không quá reach, để hỏi nhiều lần quanh một chỗ mà không phải duyệt cả vùng */
  around(position: THREE.Vector3, reach: number) {
    const part = new Solids()
    part.list = this.list.filter(({ center, radius, isHere }) => center.distanceTo(position) < radius + reach && isHere?.() !== false)
    return part
  }

  /** Cách mặt đá gần nhất bao xa, không xét quá limit */
  clearance(position: THREE.Vector3, limit: number) {
    contact.distance = limit
    contact.facing = 0
    for (const solid of this.list) {
      if (contact.distance < 1e-3) break
      if (solid.center.distanceTo(position) < solid.radius + contact.distance) touch(solid, position)
    }
    return contact.distance
  }

  /** Đẩy quả cầu ra khỏi mọi vật, và bỏ phần vận tốc đang lao vào đá để người trượt dọc theo mặt đá */
  push(position: THREE.Vector3, radius: number, velocity: THREE.Vector3) {
    // mỗi lượt đẩy dời tối đa hai lần bán kính
    const near = this.around(position, radius * 3).list
    for (let pass = 0; pass < PASSES; pass++) {
      contact.distance = radius
      contact.facing = -2
      near.forEach((solid) => touch(solid, position))
      if (contact.distance >= radius) return
      // mắt đã lọt vào sau mặt đá thì kéo ra phía trước, không đẩy sâu thêm
      const isBehind = contact.facing < 0
      away.subVectors(position, contact.point).normalize()
      if (isBehind || contact.distance < 1e-4) away.copy(contact.normal)
      position.copy(contact.point).addScaledVector(away, radius + 1e-3)
      velocity.addScaledVector(away, -Math.min(0, velocity.dot(away)))
    }
  }
}

/** Ghi vào contact điểm gần nhất nếu nó gần hơn điểm đang giữ */
function touch({ shape: { corners, root, isSheet }, matrix, inverse, scale: smallest, flip }: Solid, position: THREE.Vector3) {
  local.copy(position).applyMatrix4(inverse)
  const gapTo = (branch: Branch) => branch.box.distanceToPoint(local) * smallest
  const search = (branch: Branch, gap: number) => {
    if (gap > contact.distance) return
    if (branch.sides.length > 0) {
      // nhánh gần trước: tìm ra mặt gần sớm thì bỏ được gần hết nhánh còn lại
      const [first, second] = branch.sides
      const toFirst = gapTo(first)
      const toSecond = gapTo(second)
      if (toFirst <= toSecond) search(first, toFirst)
      search(second, toSecond)
      if (toFirst > toSecond) search(first, toFirst)
    }
    branch.faces?.forEach((face) => {
      triangle.a.fromArray(corners, face * 9).applyMatrix4(matrix)
      triangle.b.fromArray(corners, face * 9 + 3).applyMatrix4(matrix)
      triangle.c.fromArray(corners, face * 9 + 6).applyMatrix4(matrix)
      triangle.closestPointToPoint(position, point)
      const distance = point.distanceTo(position)
      if (distance > contact.distance + 1e-5) return
      triangle.getNormal(normal).multiplyScalar(flip)
      const side = normal.dot(away.subVectors(position, point).normalize())
      const facing = isSheet ? Math.abs(side) : side
      // điểm gần nhất nằm trên cạnh chung: có một mặt hướng về phía người là người đang ở ngoài
      if (distance > contact.distance - 1e-5 && facing <= contact.facing) return
      contact.distance = distance
      contact.facing = facing
      contact.point.copy(point)
      contact.normal.copy(normal).multiplyScalar(isSheet && side < 0 ? -1 : 1)
    })
  }
  search(root, gapTo(root))
}
