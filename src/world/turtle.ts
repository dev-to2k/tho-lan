import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { Obstacle } from '../engine/player'
import { underwater } from '../engine/water'
import { getState } from '../game/store'
import type { Quality, ZoneId } from '../game/types'
import { Flock, type FlockSpec } from './flock'
import { seeded } from './noise'
import { avoidRocks, rocksNear } from './rocks'
import type { Site } from './terrain'

// Rùa xanh lượn một mình quanh vùng cho người chơi ngắm. Loài được bảo vệ: không bắt, không bán, không viền trắng.

const ROUTES: Record<ZoneId, FlockSpec | null> = {
  zone_reef: { count: 1, length: 1.4, center: [-6, -2.6, 17], roam: 9, spread: 1.5, speed: 0.5, align: 0.3, shy: 1.3 },
  zone_wall: { count: 1, length: 1.4, center: [-5, -6, 15], roam: 9, spread: 1.5, speed: 0.5, align: 0.3, shy: 1.3 },
  // nước vịnh quá lạnh với rùa
  zone_fjord: null,
}

/** Một vòng clip swim đi được ngần này mét: bơi nhanh thì quạt nhanh, vây không trượt trong nước */
const SWIM_STROKE_M = 1.3
const SLOWEST_STROKE = 0.35
const FASTEST_STROKE = 2
const MAX_PITCH = THREE.MathUtils.degToRad(22)
/** File có ba lưới cùng xương, kỹ tới thô; mỗi lưới hiện từ khoảng cách này, mét */
const LEVEL_FROM_M = [0, 4, 9]
const DRAW_DISTANCE = 24
const LOAD_BELOW_Y = -0.8
const SUN_SHADOW_DISTANCE = 7
/** Vây quạt rộng hơn lúc đứng yên nên khối bao phải nới ra */
const BOUNDS_MARGIN = 1.4

class Turtle {
  object: THREE.Object3D
  private flock: Flock
  private rocks: Obstacle[]
  private levels: THREE.Mesh[]
  private mixer: THREE.AnimationMixer
  private swim: THREE.AnimationAction

  constructor(spec: FlockSpec, object: THREE.Object3D, levels: THREE.Mesh[], swim: THREE.AnimationClip, rocks: Obstacle[]) {
    this.object = object
    this.flock = new Flock(spec, seeded(41))
    this.rocks = rocksNear(spec, rocks)
    this.levels = levels
    this.mixer = new THREE.AnimationMixer(object)
    this.swim = this.mixer.clipAction(swim).play()
    object.rotation.order = 'YXZ'
  }

  update(time: number, dt: number, site: Site, player: THREE.Vector3) {
    const { flock, object } = this
    flock.update(time, dt, { ground: site.height, diver: player })
    avoidRocks(flock, this.rocks, dt)
    object.position.fromArray(flock.position)
    const distance = object.position.distanceTo(player)
    object.visible = distance < DRAW_DISTANCE
    if (!object.visible) return
    const [x, y, z] = flock.velocity
    const level = Math.hypot(x, z)
    const pitch = THREE.MathUtils.clamp(Math.atan2(y, level), -MAX_PITCH, MAX_PITCH)
    // nghiêng mai vào phía trong khi quay đầu
    object.rotation.set(-pitch, Math.atan2(x, z), -flock.bend[0] * 0.5)
    const strokes = (level * this.swim.getClip().duration) / SWIM_STROKE_M
    this.swim.timeScale = THREE.MathUtils.clamp(strokes, SLOWEST_STROKE, FASTEST_STROKE)
    this.mixer.update(dt)
    const shown = LEVEL_FROM_M.findLastIndex((from) => distance >= from)
    this.levels.forEach((mesh, i) => {
      mesh.visible = i === shown
      mesh.castShadow = distance < SUN_SHADOW_DISTANCE
    })
  }
}

async function loadTurtle(spec: FlockSpec, quality: Quality, rocks: Obstacle[]) {
  const gltf = await loadOptional(`creatures/green_turtle${quality === 'high' ? '' : '_lod1'}.glb`)
  const swim = gltf && THREE.AnimationClip.findByName(gltf.animations, 'swim')
  if (!gltf || !swim) return null
  const meshes = gltf.scene.getObjectsByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh[]
  const detail = (mesh: THREE.Mesh) => mesh.geometry.index?.count ?? 0
  const levels = meshes.sort((a, b) => detail(b) - detail(a))
  levels.forEach((mesh) => {
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    mesh.boundingSphere!.radius *= BOUNDS_MARGIN
    underwater(mesh.material as THREE.MeshStandardMaterial)
  })
  return new Turtle(spec, gltf.scene, levels, swim, rocks)
}

/** Chỉ tải khi người chơi đã lặn xuống, để lần tải đầu không nặng thêm */
export function createTurtle(site: Site, zone: ZoneId, quality: Quality, rocks: Obstacle[]) {
  const group = new THREE.Group()
  const spec = ROUTES[zone]
  let turtle: Turtle | null = null
  let isRequested = false
  const load = async (route: FlockSpec) => {
    isRequested = true
    turtle = await loadTurtle(route, quality, rocks)
    if (turtle) group.add(turtle.object)
  }
  return {
    group,
    update(time: number, dt: number, player: THREE.Vector3) {
      // màn đầu máy quay cũng lướt dưới nước nhưng chưa phải lặn
      if (spec && !isRequested && player.y < LOAD_BELOW_Y && getState().phase !== 'title') void load(spec)
      turtle?.update(time, dt, site, player)
    },
  }
}
