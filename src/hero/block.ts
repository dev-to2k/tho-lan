import * as THREE from 'three'
import type { Quality } from '../game/types'
import { adopt, showCells, type Cell, type DenSpot } from '../world/scatter'
import type { Site } from '../world/terrain'
import { createCloseUp } from './closeup'
import { createDressing } from './dressing'
import { inGrotto, setGrotto } from './grotto'
import { growSkin } from './skin'

const GROTTO_SIZE = new THREE.Vector3(0.95, 0.5, 0.95)
const SMALL_REACH = 9

const nameOf = ({ levels }: Cell) => levels[0][0].name

/** Khối rạn có hang tôm ở mỗi chỗ trong dens: đá, san hô, vật bám và ánh sáng lòng hang */
export async function createReefBlocks(site: Site, quality: Quality, dens: DenSpot[]) {
  const spots = dens.map(({ x, z, yaw }) => ({ position: new THREE.Vector3(x, site.height(x, z), z), yaw }))
  const places = spots.map(({ position, yaw }) => new THREE.Matrix4().makeRotationY(yaw - Math.PI).setPosition(position))
  const [{ cells, small, rockMaterials, obstacles }, rockGrain] = await Promise.all([
    createDressing(site, quality, places),
    createCloseUp('reefrock', { repeat: 2.6, strength: 1, bump: 1.1, calm: 1, midway: 9, nearby: 0.55 }),
  ])
  rockMaterials.forEach((material) => {
    rockGrain(material)
    growSkin(material)
  })
  const group = new THREE.Group()
  cells.forEach((cell) => {
    group.add(cell.near)
    if (cell.far) group.add(cell.far)
  })
  small.forEach(({ meshes }) => group.add(...meshes))
  lightGrotto(group)
  return {
    group,
    cells,
    obstacles,
    solids: cells.flatMap((cell) => cell.solids),
    /** Nhận luôn cây cùng loài mọc quanh rạn, để mỗi loài chỉ vẽ một lượt. Đá tảng ngoài rạn sẫm màu hơn nên để riêng */
    gather(around: Cell[]) {
      cells.forEach((cell) => {
        const same = around.findIndex((other) => nameOf(other) === nameOf(cell) && nameOf(cell) !== 'tang_a')
        if (same >= 0) adopt(cell, around.splice(same, 1)[0])
      })
    },
    update(camera: THREE.Vector3) {
      showCells(cells, camera)
      small.forEach(({ meshes, center, cull }) => {
        const isNear = center.distanceTo(camera) < SMALL_REACH
        meshes.forEach((mesh) => (mesh.visible = isNear))
        if (isNear) cull()
      })
      // chỉ hang gần nhất mới đủ gần để thấy rõ ánh sáng trong lòng
      const nearest = spots.reduce((best, spot) => (spot.position.distanceTo(camera) < best.position.distanceTo(camera) ? spot : best))
      setGrotto({ ...nearest, size: GROTTO_SIZE })
    },
  }
}

/** Cho mọi vật trong group nhận ánh sáng lòng hang; vật đã nhận rồi thì bỏ qua */
export function lightGrotto(group: THREE.Object3D) {
  group.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (mesh.isMesh) inGrotto(mesh.material as THREE.Material)
  })
}
