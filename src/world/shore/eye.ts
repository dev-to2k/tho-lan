import * as THREE from 'three'
import { waterUniforms } from '../../engine/water'

// Người ở bến cử động theo mức được nhìn thấy: khuất khung hình thì ngừng, càng xa càng thưa.

const LOD_FILL = 0.4 // cao dưới chừng này khung hình thì coi là nhỏ
const NEAR = 8
const ROOM = 1.6 // rộng hơn người một chút, để bóng đổ vào khung hình không tắt sớm

let camera: THREE.PerspectiveCamera | null = null
const frustum = new THREE.Frustum()
const sphere = new THREE.Sphere()
/** giờ của khung hình mà frustum đang giữ */
let seenAt = -1

/** Lấy camera đang vẽ từ một lưới luôn được vẽ ở bến */
export function watchThrough(mesh: THREE.Object3D) {
  mesh.onBeforeRender = (_renderer, _scene, current) => (camera = current as THREE.PerspectiveCamera)
}

/** Một chỗ trên mặt đất có nằm trong khung hình không. Chưa vẽ lần nào thì trả về null. */
export function isInView({ x, y, z }: THREE.Vector3, room = ROOM) {
  if (!camera) return null
  if (seenAt !== waterUniforms.uTime.value) {
    seenAt = waterUniforms.uTime.value
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  }
  sphere.center.set(x, y + 0.9, z)
  sphere.radius = room
  return frustum.intersectsSphere(sphere)
}

/** Nhịp cử động của một người. Trả về null là khung này không phải làm gì. */
export function createPace() {
  let owed = 0
  let count = Math.floor(Math.random() * 4)
  let wasSeen = false
  return {
    get isSeen() {
      return wasSeen
    },
    next(position: THREE.Vector3, dt: number) {
      const isSeen = isInView(position) ?? true
      const isBack = isSeen && !wasSeen
      wasSeen = isSeen
      owed = isSeen ? owed + dt : 0
      if (!isSeen) return null
      const distance = camera?.position.distanceTo(position) ?? 0
      const isLarge = camera !== null && (1.65 * camera.projectionMatrix.elements[5]) / (2 * distance) > LOD_FILL
      const isNear = distance < NEAR
      const every = isNear ? 2 : 4
      count += 1
      if (!isBack && !isLarge && count % every) return null
      const step = owed
      owed = 0
      return { dt: step, isLarge, isNear }
    },
  }
}
