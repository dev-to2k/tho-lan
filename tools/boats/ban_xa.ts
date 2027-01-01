// Chạy sau ghe_tu.py: node tools/boats/ban_xa.ts
// Xóa tam giác suy biến và thêm node boat_far (dưới 8.000 tam giác) dùng chung vật liệu với boat.
import { NodeIO, type Primitive } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune, quantize, simplifyPrimitive, weldPrimitive } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'

const FILE = 'public/assets/env/ghe-tu.glb'
const FAR_TRIANGLES = 7500
/** Nhìn từ 12 m thì chi tiết nhỏ hơn mức này (mét) không còn thấy */
const SMALLEST_PART = 0.3
/** Lệch tối đa theo cỡ thuyền. Cao hơn thì hai lớp vỏ dính vào nhau và mất màu sơn */
const FAR_ERROR = 0.004

const triangleCount = (primitive: Primitive) => primitive.getIndices()!.getCount() / 3

/** Tam giác có diện tích gần bằng 0 không vẽ ra gì mà làm pháp tuyến lỗi */
function dropDegenerate(primitive: Primitive) {
  const position = primitive.getAttribute('POSITION')!
  const indices = primitive.getIndices()!
  const source = indices.getArray()!
  const kept: number[] = []
  for (let i = 0; i < source.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((corner) => position.getElement(source[i + corner], [0, 0, 0]))
    const u = b.map((value, axis) => value - a[axis])
    const v = c.map((value, axis) => value - a[axis])
    const area = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
    if (area > 1e-9) kept.push(source[i], source[i + 1], source[i + 2])
  }
  indices.setArray(new Uint32Array(kept))
}

/** Bỏ các mảnh rời nhỏ: hà, rong, nút dây */
function dropSmallParts(primitive: Primitive) {
  const position = primitive.getAttribute('POSITION')!
  const indices = primitive.getIndices()!
  const source = indices.getArray()!
  const parent = new Map<string, string>()
  const find = (key: string): string => {
    while (parent.get(key) !== key) key = parent.get(key)!
    return key
  }
  const keys = Array.from({ length: position.getCount() }, (_, i) => position.getElement(i, [0, 0, 0]).map((value) => value.toFixed(4)).join())
  keys.forEach((key) => parent.set(key, key))
  for (let i = 0; i < source.length; i += 3) {
    parent.set(find(keys[source[i + 1]]), find(keys[source[i]]))
    parent.set(find(keys[source[i + 2]]), find(keys[source[i]]))
  }
  const boxes = new Map<string, { min: number[]; max: number[] }>()
  for (const key of parent.keys()) {
    const point = key.split(',').map(Number)
    const box = boxes.get(find(key)) ?? { min: [...point], max: [...point] }
    box.min = box.min.map((value, axis) => Math.min(value, point[axis]))
    box.max = box.max.map((value, axis) => Math.max(value, point[axis]))
    boxes.set(find(key), box)
  }
  const isLarge = (index: number) => {
    const { min, max } = boxes.get(find(keys[index]))!
    return Math.hypot(...max.map((value, axis) => value - min[axis])) > SMALLEST_PART
  }
  indices.setArray(new Uint32Array(source.filter((_, i) => isLarge(source[i - (i % 3)]))))
}

await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const document = await io.read(FILE)
const root = document.getRoot()
root.listNodes().find((node) => node.getName() === 'boat_far')?.dispose()
root.listMeshes().flatMap((mesh) => mesh.listPrimitives()).forEach((primitive) => {
  weldPrimitive(primitive)
  dropDegenerate(primitive)
})

const boat = root.listNodes().find((node) => node.getName() === 'boat')!
const far = boat.getMesh()!.clone().setName('boat_far')
for (const primitive of far.listPrimitives()) {
  const light = primitive.clone()
  light.setIndices(primitive.getIndices()!.clone())
  light.listSemantics().forEach((semantic) => light.setAttribute(semantic, light.getAttribute(semantic)!.clone()))
  dropSmallParts(light)
  simplifyPrimitive(light, { simplifier: MeshoptSimplifier, ratio: FAR_TRIANGLES / triangleCount(light), error: FAR_ERROR })
  far.removePrimitive(primitive).addPrimitive(light)
  console.log('boat_far', triangleCount(light), 'tam giác')
}
const farNode = document.createNode('boat_far').setMesh(far)
farNode.setTranslation(boat.getTranslation()).setRotation(boat.getRotation()).setScale(boat.getScale())
root.listScenes()[0].addChild(farNode)
// POSITION giữ float vì shader nước đọc theo mét
await document.transform(prune(), quantize({ pattern: /^(NORMAL|TEXCOORD)/, quantizeNormal: 10, quantizeTexcoord: 14 }))
await io.write(FILE, document)
