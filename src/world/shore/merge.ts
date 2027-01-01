import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** Node mà game xoay, ẩn hoặc nhấc theo sóng: để riêng, kể cả mọi thứ nằm dưới nó */
const MOVING = ['can_kim', 'can_thau', 'thuyen_tu', 'thuyen_cha', 'day_phoi', 'nui_xa_sang', 'nui_xa_chieu']

/** Chia bến thành ô vuông cạnh chừng này mét rồi gộp trong từng ô, để ô nằm ngoài khung hình khỏi phải vẽ */
const CELL = 30

const cellOf = ({ elements }: THREE.Matrix4) => `${Math.round(elements[12] / CELL)} ${Math.round(elements[14] / CELL)}`

/** Lưới gộp được với nhau khi cùng ô, cùng vật liệu, cùng thuộc tính và cùng cách đổ bóng */
const keyOf = (mesh: THREE.Mesh, place: THREE.Matrix4) =>
  [cellOf(place), mesh.castShadow, ...Object.keys(mesh.geometry.attributes).sort()].join(' ')

/** Mỗi bản của lưới là một ma trận: lưới thường một bản, cây cối nhiều bản */
function placesOf(mesh: THREE.Mesh) {
  if (!(mesh instanceof THREE.InstancedMesh)) return [mesh.matrixWorld]
  return Array.from({ length: mesh.count }, (_, i) => {
    const place = new THREE.Matrix4()
    mesh.getMatrixAt(i, place)
    return place.premultiply(mesh.matrixWorld)
  })
}

/** File nén mỗi lưới một kiểu số: đổi hết về số thực thì mới nối được */
function unpacked(geometry: THREE.BufferGeometry) {
  const result = new THREE.BufferGeometry().setIndex(geometry.index)
  for (const [name, attribute] of Object.entries(geometry.attributes)) {
    const { count, itemSize } = attribute
    const values = Float32Array.from({ length: count * itemSize }, (_, i) => attribute.getComponent(Math.floor(i / itemSize), i % itemSize))
    result.setAttribute(name, new THREE.BufferAttribute(values, itemSize))
  }
  return result
}

/** Vật đục chỉ cần khối đen để đổ bóng: mỗi ô gộp thành một lưới, chỉ hiện trong lượt vẽ bóng. */
function createCaster(parts: THREE.BufferGeometry[], side: THREE.Side) {
  const geometry = mergeGeometries(parts.map((part) => new THREE.BufferGeometry().setIndex(part.index).setAttribute('position', part.attributes.position)))
  const caster = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ side }))
  geometry.setDrawRange(0, 0)
  caster.onBeforeShadow = () => geometry.setDrawRange(0, Infinity)
  caster.onAfterShadow = () => geometry.setDrawRange(0, 0)
  caster.castShadow = true
  caster.userData.shadesPhone = true
  return caster
}

/** Gộp cảnh đứng yên của bến: trong mỗi ô, cùng vật liệu thì một lượt vẽ. Node cũ giữ nguyên tên và chỗ, chỉ mất lưới. */
export function mergeStill(scene: THREE.Object3D) {
  scene.updateMatrixWorld(true)
  const meshes: THREE.Mesh[] = []
  const collect = (node: THREE.Object3D) => {
    if (MOVING.includes(node.name)) return
    if (node instanceof THREE.Mesh) meshes.push(node)
    node.children.forEach(collect)
  }
  collect(scene)
  const materials: unknown[] = [...new Set(meshes.map(({ material }) => material))]
  const groups = new Map<string, { like: THREE.Mesh; cell: string; parts: THREE.BufferGeometry[] }>()
  for (const mesh of meshes) {
    const plain = unpacked(mesh.geometry)
    for (const place of placesOf(mesh)) {
      const key = `${materials.indexOf(mesh.material)} ${keyOf(mesh, place)}`
      const group = groups.get(key) ?? { like: mesh, cell: cellOf(place), parts: [] }
      group.parts.push(plain.clone().applyMatrix4(place))
      groups.set(key, group)
    }
  }
  const solids = new Map<string, { side: THREE.Side; parts: THREE.BufferGeometry[] }>()
  for (const { like, cell, parts } of groups.values()) {
    const merged = new THREE.Mesh(mergeGeometries(parts), like.material)
    const { alphaTest, side } = like.material as THREE.Material
    const isSolid = like.castShadow && alphaTest === 0
    const solid = solids.get(`${cell} ${side}`) ?? { side, parts: [] }
    if (isSolid) solids.set(`${cell} ${side}`, { side, parts: [...solid.parts, ...parts] })
    merged.castShadow = like.castShadow && !isSolid
    merged.receiveShadow = like.receiveShadow
    merged.userData = { ...like.userData }
    scene.add(merged)
  }
  solids.forEach(({ parts, side }) => scene.add(createCaster(parts, side)))
  for (const mesh of meshes) {
    // món treo bên dưới thì chuyển lên node cha, giữ nguyên chỗ
    for (const child of mesh.children.slice()) {
      child.applyMatrix4(mesh.matrix)
      mesh.parent?.add(child)
    }
    mesh.removeFromParent()
    mesh.geometry.dispose()
  }
}
