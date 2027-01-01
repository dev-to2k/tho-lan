import * as THREE from 'three'
import type { Site } from './terrain'

// Bóng nắng cả vùng quá thưa để thấy bóng con vật nhỏ, thiếu bóng thì nhìn như lơ lửng.
// Mỗi con có thêm một vệt tối mờ dưới bụng, hai tam giác.

const SIZE = 32

function createBlob() {
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  for (let i = 0; i < SIZE * SIZE; i++) {
    const x = ((i % SIZE) + 0.5) / SIZE - 0.5
    const y = (Math.floor(i / SIZE) + 0.5) / SIZE - 0.5
    const edge = Math.max(0, 1 - Math.hypot(x, y) * 2)
    pixels[i * 4 + 3] = 255 * edge * edge * (3 - 2 * edge)
  }
  const texture = new THREE.DataTexture(pixels, SIZE, SIZE)
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
const material = new THREE.MeshBasicMaterial({
  map: createBlob(),
  color: '#04090a',
  opacity: 0.6,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
})

/** Nhích khỏi mặt đáy, mét */
export const SHADOW_GAP = 0.003

/** Trên đá tối dưới đèn pin, vệt thường gần như không thấy */
const denseMaterial = material.clone()
denseMaterial.opacity = 0.94

export function createContactShadow([width, length]: [number, number], isDense = false) {
  const shadow = new THREE.Mesh(geometry, isDense ? denseMaterial : material)
  shadow.scale.set(width, 1, length)
  shadow.position.y = SHADOW_GAP
  return shadow
}

/** Chân cua nhọn, bóng chỉ rộng ngần này, mét */
const FOOT_SIZE = 0.15
/** Nhấc chân cao hơn ngần này thì bóng tan hết, mét */
const FOOT_LIFT = 0.12

const UP = new THREE.Vector3(0, 1, 0)
const toObject = new THREE.Matrix4()
const placed = new THREE.Matrix4()
const point = new THREE.Vector3()
const slope = new THREE.Vector3()
const turn = new THREE.Quaternion()
const size = new THREE.Vector3()

interface Foot {
  bone: THREE.Object3D
  /** đầu chân trong hệ của xương cuối */
  tip: THREE.Vector3
}

/** Xương cuối không có điểm đầu chân, nên lấy đỉnh lưới xa gốc xương nhất */
function findTip(skin: THREE.SkinnedMesh, bone: number) {
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const tip = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    const isOnBone = [0, 1, 2, 3].some((slot) => skinIndex.getComponent(i, slot) === bone && skinWeight.getComponent(i, slot) > 0.6)
    if (!isOnBone) continue
    point.fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix).applyMatrix4(skin.skeleton.boneInverses[bone])
    if (point.lengthSq() > tip.lengthSq()) tip.copy(point)
  }
  return tip
}

/** Vệt bóng nhỏ bám từng bàn chân, cả con chỉ thêm một lượt vẽ */
export class FootShadows {
  readonly mesh: THREE.InstancedMesh
  private feet: Foot[]

  constructor(skin: THREE.SkinnedMesh, footBones: RegExp) {
    this.feet = skin.skeleton.bones.flatMap((bone, i) => (footBones.test(bone.name) ? [{ bone, tip: findTip(skin, i) }] : []))
    this.mesh = new THREE.InstancedMesh(geometry, denseMaterial, this.feet.length)
    this.mesh.frustumCulled = false
  }

  get bones() {
    return this.feet.map(({ bone }) => bone)
  }

  /** Gọi sau khi con vật đã vào chỗ. Mặt đáy phải là mặt đang vẽ */
  update(object: THREE.Object3D, ground: Site) {
    object.updateWorldMatrix(true, true)
    toObject.copy(object.matrixWorld).invert()
    this.feet.forEach(({ bone, tip }, i) => {
      point.copy(tip).applyMatrix4(bone.matrixWorld)
      const floor = ground.height(point.x, point.z)
      const touch = THREE.MathUtils.clamp(1 - (point.y - floor) / FOOT_LIFT, 0, 1)
      turn.setFromUnitVectors(UP, ground.normal(point.x, point.z, slope))
      point.y = floor + SHADOW_GAP
      this.mesh.setMatrixAt(i, placed.compose(point, turn, size.setScalar(FOOT_SIZE * touch)).premultiply(toObject))
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
