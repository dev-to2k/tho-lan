import * as THREE from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'

/** Vật cao hơn 40% khung hình dùng LOD0, 12 tới 40% dùng LOD1, dưới nữa dùng LOD2 (studio/art/08-chuan-hinh.md) */
const SWITCH = [0.4, 0.12]
/** Phải vượt mốc thêm 10% mới đổi, để đứng đúng mốc không nhảy qua lại */
const BUFFER = 0.1

/** Chọn LOD theo phần chiều cao khung hình mà vật chiếm (0 tới 1), có nhớ LOD đang dùng */
export function pickLevel(share: number, current: number, levels: number) {
  let level = Math.min(current, levels - 1)
  while (level < levels - 1 && share < SWITCH[level] * (1 - BUFFER)) level++
  while (level > 0 && share > SWITCH[level - 1] * (1 + BUFFER)) level--
  return level
}

interface Part {
  mesh: THREE.Mesh
  /** một bản cho mỗi LOD, thiếu thì dùng bản nặng hơn liền trước */
  levels: { geometry: THREE.BufferGeometry; material: THREE.Material | THREE.Material[] }[]
  /** các LOD chung vật liệu thì không đụng tới, game cứ đổi tuỳ ý */
  sameMaterial: boolean
}

const meshesOf = (node: THREE.Object3D) => {
  const meshes: THREE.Mesh[] = []
  node.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) meshes.push(child as THREE.Mesh)
  })
  return meshes
}

/**
 * Đổi LOD cho một model bằng cách thay geometry ngay trên node gốc, nên tên node, ẩn hiện, xương, clip không đổi.
 * Nhận cả `<tên>_LOD0/1/2` trong cảnh lẫn bản nhẹ ngoài cảnh ghi ở extras.lod. Vật rải hàng loạt thì dùng buildCells.
 */
export class ModelLod {
  level = 0
  private parts: Part[] = []
  private box = new THREE.Box3()
  private height: number
  private center = new THREE.Vector3()
  private eye = new THREE.Vector3()
  private scene: THREE.Object3D

  private constructor(scene: THREE.Object3D, parts: Map<THREE.Object3D, THREE.Object3D[]>) {
    this.scene = scene
    scene.updateMatrixWorld(true)
    const toScene = scene.matrixWorld.clone().invert()
    let skinned = false
    parts.forEach((lighter, node) => {
      const byLevel = [node, ...lighter].map(meshesOf)
      byLevel[0].forEach((mesh, i) => {
        const levels = byLevel.reduce<THREE.Mesh[]>((list, meshes) => [...list, meshes[i] ?? list[list.length - 1]], [])
        // chép tham chiếu ra vì chính mesh gốc sẽ bị thay ruột
        this.parts.push({
          mesh,
          levels: levels.map(({ geometry, material }) => ({ geometry, material })),
          sameMaterial: levels.every(({ material }) => material === mesh.material),
        })
        mesh.geometry.computeBoundingBox()
        this.box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld).applyMatrix4(toScene))
        skinned ||= (mesh as THREE.SkinnedMesh).isSkinnedMesh === true
      })
      lighter.forEach((other) => (other.visible = false))
    })
    const size = this.box.getSize(new THREE.Vector3())
    // người và con vật xoay đủ hướng nên tính theo chiều dài nhất
    this.height = skinned ? Math.max(size.x, size.y, size.z) : size.y
  }

  /** null khi model không có bản nhẹ nào */
  static async from(gltf: Pick<GLTF, 'scene' | 'parser'>): Promise<ModelLod | null> {
    const parts = new Map<THREE.Object3D, THREE.Object3D[]>()
    const nodes: THREE.Object3D[] = []
    gltf.scene.traverse((node) => nodes.push(node))
    for (const node of nodes) {
      const outside = node.userData.lod as number[] | undefined
      if (outside) parts.set(node, await Promise.all(outside.map((index) => gltf.parser.getDependency('node', index))))
      else if (node.name.endsWith('_LOD0')) {
        const base = node.name.slice(0, -1)
        const lighter = [1, 2].map((level) => gltf.scene.getObjectByName(base + level)).filter((other) => other !== undefined)
        if (lighter.length > 0) parts.set(node, lighter)
      }
    }
    return parts.size > 0 ? new ModelLod(gltf.scene, parts) : null
  }

  /** Gọi mỗi khung hình, sau khi đặt xong vị trí model và camera */
  update(camera: THREE.PerspectiveCamera) {
    this.scene.updateWorldMatrix(true, false)
    this.box.getCenter(this.center).applyMatrix4(this.scene.matrixWorld)
    const distance = Math.max(this.center.distanceTo(this.eye.setFromMatrixPosition(camera.matrixWorld)), camera.near)
    // phần tử 5 của ma trận chiếu là 1 / tan(nửa fov dọc), đã tính cả zoom
    const share = (this.height * this.scene.matrixWorld.getMaxScaleOnAxis() * camera.projectionMatrix.elements[5]) / (2 * distance)
    this.show(pickLevel(share, this.level, SWITCH.length + 1))
  }

  show(level: number) {
    if (level === this.level) return
    this.level = level
    for (const { mesh, levels, sameMaterial } of this.parts) {
      const { geometry, material } = levels[Math.min(level, levels.length - 1)]
      mesh.geometry = geometry
      if (!sameMaterial) mesh.material = material
    }
  }
}
