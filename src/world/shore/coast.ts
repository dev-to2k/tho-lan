import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { loadOptional } from '../../engine/assets'
import { underwater } from '../../engine/water'

/** Bến dời ra sau lưng chỗ xuống nước: bãi cạn nằm đúng giữa, mép nước cách chừng 30 m */
const OFFSET = new THREE.Vector3(12.8, 0, -30)
/** Cát dưới mức này dốc gấp hơn để chui xuống đáy biển, không lơ lửng ở mép */
const SHELF = -0.6
const SHELF_DROP = 3

/** Bờ nhìn từ dưới nước lên: cả bến gộp thành một lưới tô màu, một lượt vẽ. File riêng ghi màu vào đỉnh, không có ảnh; dựng bằng tools/shore/ben-xa.mjs. */
export async function createCoast() {
  const gltf = await loadOptional('shore/ben-xa.glb')
  if (!gltf) return null
  gltf.scene.updateMatrixWorld(true)
  const parts: THREE.BufferGeometry[] = []
  gltf.scene.traverse((node) => {
    if (node instanceof THREE.Mesh) parts.push(paintPart(node))
  })
  const geometry = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  const coast = new THREE.Mesh(geometry, underwater(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide })))
  coast.position.copy(OFFSET)
  return coast
}

/** Chỉ giữ hình và màu, để các phần khác vật liệu gộp lại được. */
function paintPart({ geometry, material, matrixWorld }: THREE.Mesh) {
  const source = geometry.index ? geometry.toNonIndexed() : geometry
  const part = new THREE.BufferGeometry()
  const position = new THREE.Float32BufferAttribute(source.attributes.position.count * 3, 3)
  const color = new THREE.Float32BufferAttribute(source.attributes.position.count * 3, 3)
  const point = new THREE.Vector3()
  const paint = (material as THREE.MeshStandardMaterial).color
  const tone = new THREE.Color()
  const vertex = new THREE.Color()
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(source.attributes.position, i).applyMatrix4(matrixWorld)
    if (point.y < SHELF) point.y = SHELF + (point.y - SHELF) * SHELF_DROP
    position.setXYZ(i, point.x, point.y, point.z)
    tone.copy(paint)
    if (source.attributes.color) tone.multiply(vertex.setRGB(source.attributes.color.getX(i), source.attributes.color.getY(i), source.attributes.color.getZ(i)))
    color.setXYZ(i, tone.r, tone.g, tone.b)
  }
  part.setAttribute('position', position)
  part.setAttribute('color', color)
  part.computeVertexNormals()
  return part
}
