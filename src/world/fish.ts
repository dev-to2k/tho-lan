import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import { underwater } from '../engine/water'
import type { Quality, ZoneId } from '../game/types'
import { Flock, type FlockSpec } from './flock'
import { seeded } from './noise'
import type { Site } from './terrain'

interface SchoolSpec extends FlockSpec {
  /** Có `<file>.glb` cho con ở gần và `<file>_lod1.glb` cho con ở xa, máy yếu */
  file: string
}

const SCHOOLS: Record<ZoneId, SchoolSpec[]> = {
  zone_reef: [
    { file: 'fish_a', count: 64, length: 0.24, center: [4, -2.6, 15], roam: 7, spread: 1.8, speed: 0.8, align: 0.9 },
    { file: 'fish_a', count: 40, length: 0.2, center: [-16, -4, 30], roam: 9, spread: 1.5, speed: 0.85, align: 0.9 },
    { file: 'fish_b', count: 18, length: 0.15, center: [-5, -3.2, 9], roam: 2.5, spread: 1.6, speed: 0.35, align: 0.4 },
    { file: 'chromis', count: 46, length: 0.085, center: [5.5, -3, 10], roam: 0, spread: 0.9, speed: 0.22, align: 0.15 },
    { file: 'chromis', count: 40, length: 0.08, center: [-8, -3.6, 15], roam: 0, spread: 0.9, speed: 0.22, align: 0.15 },
    { file: 'butterflyfish', count: 2, length: 0.17, center: [3, -3.4, 7], roam: 2.2, spread: 0.5, speed: 0.28, align: 0.5 },
    { file: 'butterflyfish', count: 2, length: 0.18, center: [-9, -4, 18], roam: 3, spread: 0.5, speed: 0.28, align: 0.5 },
    { file: 'parrotfish', count: 5, length: 0.38, center: [9, -4.2, 18], roam: 6, spread: 2, speed: 0.5, align: 0.5 },
    { file: 'grouper', count: 1, length: 0.75, center: [14, -5.6, 32], roam: 6, spread: 2, speed: 0.3, align: 0.2 },
  ],
  // tâm đàn theo fish_school trong wall/zone.json, đã đổi trục
  zone_wall: [
    { file: 'fish_a', count: 50, length: 0.24, center: [16, -9.3, 18], roam: 5, spread: 1.8, speed: 0.8, align: 0.9 },
    { file: 'fish_a', count: 36, length: 0.2, center: [-14, -9, 16], roam: 4, spread: 1.5, speed: 0.85, align: 0.9 },
    { file: 'grouper', count: 1, length: 0.75, center: [-4, -10, 32], roam: 6, spread: 2, speed: 0.3, align: 0.2 },
    { file: 'chromis', count: 40, length: 0.085, center: [4, -7, 14], roam: 2, spread: 1.2, speed: 0.22, align: 0.15 },
  ],
  zone_fjord: [
    { file: 'saithe', count: 52, length: 0.48, center: [3, -14.5, 15], roam: 8, spread: 2.4, speed: 0.85, align: 0.92 },
    { file: 'saithe', count: 30, length: 0.42, center: [-14, -15, 24], roam: 9, spread: 2.2, speed: 0.9, align: 0.92 },
    { file: 'cod', count: 4, length: 0.8, center: [-4, -17.5, 11], roam: 5, spread: 2.5, speed: 0.35, align: 0.1 },
  ],
}

const COUNT_SHARE: Record<Quality, number> = { low: 0.5, medium: 0.8, high: 1 }
/** Trong khoảng này mới dùng bản đầy đủ, mét */
const DETAIL_DISTANCE: Record<Quality, number> = { low: 0, medium: 4, high: 4.5 }
/** Xa hơn nữa thì nước đã nuốt mất */
const DRAW_DISTANCE = 26
/** Cá nhỏ xa hơn ngần này lần thân thì chỉ còn một chấm, khỏi vẽ */
const DRAW_LENGTHS: Record<Quality, number> = { low: 55, medium: 80, high: 110 }

/** Sóng uốn chạy từ vai ra đuôi, cộng độ cong khi quay đầu. Thân dài 1, mũi +Z. */
const SWIM_VERTEX = /* glsl */ `
  float tail = 0.5 - position.z;
  float amp = 0.006 + 0.075 * tail * tail;
  float wave = aSwim.x - tail * 4.2;
  float curve = aSwim.y * 0.16;
  float side = sin(wave) * amp + curve * tail * tail;
  float slope = -4.2 * cos(wave) * amp + sin(wave) * 0.15 * tail + curve * 2.0 * tail;`

function swimMaterial(source: THREE.MeshStandardMaterial) {
  const material = source.clone()
  material.side = THREE.DoubleSide
  return underwater(material, {
    key: 'school',
    patch: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aSwim;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${SWIM_VERTEX}\nobjectNormal.z += slope * objectNormal.x;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += side;')
    },
  })
}

/** Một mức chi tiết của đàn */
class Level {
  mesh: THREE.InstancedMesh
  private swim: THREE.InstancedBufferAttribute

  constructor(source: THREE.Mesh, count: number, castShadow: boolean) {
    const geometry = source.geometry.clone()
    this.swim = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aSwim', this.swim)
    this.mesh = new THREE.InstancedMesh(geometry, swimMaterial(source.material as THREE.MeshStandardMaterial), count)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = castShadow
    this.mesh.count = 0
  }

  add(matrix: THREE.Matrix4, beat: number, bend: number) {
    this.mesh.setMatrixAt(this.mesh.count, matrix)
    this.swim.setXY(this.mesh.count, beat, bend)
    this.mesh.count += 1
  }

  flush() {
    this.mesh.visible = this.mesh.count > 0
    this.mesh.instanceMatrix.needsUpdate = true
    this.swim.needsUpdate = true
  }
}

export class School {
  flock: Flock
  levels: Level[]
  seed: number
  detailDistance: number
  drawDistance: number
  private dummy = new THREE.Object3D()

  constructor(spec: SchoolSpec, meshes: THREE.Mesh[], quality: Quality, seed: number) {
    this.seed = seed
    this.flock = new Flock(spec, seeded(seed))
    this.levels = meshes.map((mesh, i) => new Level(mesh, spec.count, i === 0 && spec.length > 0.15))
    this.detailDistance = DETAIL_DISTANCE[quality]
    this.drawDistance = Math.min(DRAW_DISTANCE, spec.length * DRAW_LENGTHS[quality])
    this.dummy.rotation.order = 'YXZ'
  }

  update(time: number, dt: number, site: Site, player: THREE.Vector3) {
    const { flock, dummy, levels } = this
    const { center, roam, spread } = flock.spec
    const away = Math.hypot(center[0] - player.x, center[2] - player.z)
    if (away > this.drawDistance + roam * 1.3 + spread) {
      levels.forEach((level) => (level.mesh.visible = false))
      return
    }
    flock.update(time, dt, { ground: site.height, diver: player })
    levels.forEach((level) => (level.mesh.count = 0))
    for (let i = 0; i < flock.spec.count; i++) {
      dummy.position.fromArray(flock.position, i * 3)
      const distance = dummy.position.distanceTo(player)
      if (distance > this.drawDistance) continue
      const [vx, vy, vz] = flock.velocity.subarray(i * 3, i * 3 + 3)
      // nghiêng mình vào phía trong khi quay đầu
      dummy.rotation.set(-Math.atan2(vy, Math.hypot(vx, vz)), Math.atan2(vx, vz), -flock.bend[i] * 0.35)
      dummy.scale.setScalar(flock.spec.length * flock.size[i])
      dummy.updateMatrix()
      const level = distance > this.detailDistance ? levels[levels.length - 1] : levels[0]
      level.add(dummy.matrix, flock.beat[i], flock.bend[i])
    }
    levels.forEach((level) => level.flush())
  }
}

async function loadFish(file: string) {
  const gltf = await loadOptional(`creatures/${file}.glb`)
  const mesh = gltf?.scene.getObjectByProperty('isMesh', true) as THREE.Mesh | undefined
  if (!mesh) return null
  // model dài 1 đơn vị dù nguồn lớn hay nhỏ
  mesh.geometry.computeBoundingBox()
  const { max, min } = mesh.geometry.boundingBox!
  const scale = 1 / (max.z - min.z)
  mesh.geometry.scale(scale, scale, scale)
  return mesh
}

/** Mọi đàn cá của một vùng lặn */
export async function createFish(site: Site, zone: ZoneId, quality: Quality) {
  const group = new THREE.Group()
  const specs = SCHOOLS[zone].map((spec) => ({ ...spec, count: Math.ceil(spec.count * COUNT_SHARE[quality]) }))
  const filesOf = ({ file }: SchoolSpec) => (quality === 'low' ? [`${file}_lod1`] : [file, `${file}_lod1`])
  const files = [...new Set(specs.flatMap(filesOf))]
  const models = new Map(await Promise.all(files.map(async (file) => [file, await loadFish(file)] as const)))
  const schools = specs.flatMap((spec, i) => {
    const meshes = filesOf(spec).map((file) => models.get(file)).filter((mesh) => !!mesh)
    return meshes.length > 0 ? [new School(spec, meshes, quality, 100 + i)] : []
  })
  schools.forEach((school) => school.levels.forEach((level) => group.add(level.mesh)))
  return {
    group,
    schools,
    update(time: number, dt: number, player: THREE.Vector3) {
      schools.forEach((school) => school.update(time, dt, site, player))
    },
  }
}
