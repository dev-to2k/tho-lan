import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { Obstacle } from '../engine/player'
import { underwater } from '../engine/water'
import type { Quality } from '../game/types'
import type { Spot } from './spawn'
import type { Site } from './terrain'

// Bạch tuộc nấp cạnh đá: người lại gần thì cảnh giác, gần nữa thì phụt nước lùi sang chỗ nấp kế. Chỉ để ngắm, không viền trắng.

const HIDEOUT_COUNT = 3
/** Gần quá thì vừa xuống nước đã làm nó bỏ chạy, mét tính từ chỗ xuống nước */
const ENTRY_CLEAR_M = 8
/** Bơi một mạch không quá chừng này, mét */
const LONGEST_TRIP_M = 9

/** Ba khe sát đá gần nhau và gần chỗ xuống nước nhất; vùng nào không có đủ thì không có bạch tuộc */
export function pickHideouts(spots: Spot[]): Spot[] {
  const away = ([x, z]: Spot) => Math.hypot(x, z)
  const groups = spots
    .filter((spot) => away(spot) > ENTRY_CLEAR_M)
    .map((first) => spots.filter((spot) => Math.hypot(spot[0] - first[0], spot[1] - first[1]) < LONGEST_TRIP_M && away(spot) > ENTRY_CLEAR_M))
    .filter((group) => group.length >= HIDEOUT_COUNT)
  const nearest = (group: Spot[]) => Math.min(...group.map(away))
  groups.sort((a, b) => nearest(a) - nearest(b))
  return (groups[0] ?? []).sort((a, b) => away(a) - away(b)).slice(0, HIDEOUT_COUNT)
}

const WARY_M = 3.2
const SCARED_M = 1.6
const SWIM_SPEED = 1.4
/** Cú phụt đầu tiên mạnh rồi mới bơi đều, giây */
const BURST_SEC = 0.9
const CLEARANCE_M = 0.45
const PATH_STEPS = 12
/** Hai đầu đường nằm sát đá nên không tính, kẻo nó vọt lên cao mới bơi đi */
const PATH_ENDS = 3
/** Bạch tuộc bơi sát đáy, không vọt lên cao hơn mức này, mét */
const MAX_LIFT_M = 1.2
const DRAW_DISTANCE = 16
const SUN_SHADOW_DISTANCE = 6
const FADE_SEC = 0.3
/** Tay duỗi khi bơi dài hơn lúc ngồi nên khối bao phải nới ra */
const BOUNDS_MARGIN = 1.6

type Clip = 'idle' | 'alert' | 'flee' | 'swim'

interface Trip {
  from: THREE.Vector3
  to: THREE.Vector3
  /** Phải nhô lên ngần này ở giữa đường để qua đá, mét */
  lift: number
  duration: number
  elapsed: number
}

class Octopus {
  object: THREE.Object3D
  private ground: Site
  private rocks: Obstacle[]
  private hideouts: Spot[]
  private home = 0
  private trip: Trip | null = null
  private mixer: THREE.AnimationMixer
  private actions: Map<string, THREE.AnimationAction>
  private current: THREE.AnimationAction | null = null

  constructor(object: THREE.Object3D, clips: THREE.AnimationClip[], hideouts: Spot[], ground: Site, rocks: Obstacle[]) {
    this.object = object
    this.ground = ground
    this.rocks = rocks
    this.hideouts = hideouts
    this.mixer = new THREE.AnimationMixer(object)
    this.actions = new Map(clips.map((clip) => [clip.name, this.mixer.clipAction(clip)]))
    object.position.copy(this.spotAt(0))
    this.faceOut()
    this.play('idle')
  }

  /** Lưng tựa vào đá, mắt nhìn ra chỗ trống */
  private faceOut() {
    this.object.rotation.y = this.hideouts[this.home][3]
  }

  private spotAt(index: number) {
    const [x, z] = this.hideouts[index]
    return new THREE.Vector3(x, this.ground.height(x, z), z)
  }

  private play(name: Clip) {
    const next = this.actions.get(name)
    if (!next || next === this.current) return
    next.reset().fadeIn(FADE_SEC).play()
    this.current?.fadeOut(FADE_SEC)
    this.current = next
  }

  /** Mặt trên của đáy hoặc của tảng đá ở chỗ này */
  private topAt(x: number, z: number) {
    const tops = this.rocks.map(({ center, radius }) => {
      const slice = radius * radius - (center.x - x) ** 2 - (center.z - z) ** 2
      return slice > 0 ? center.y + Math.sqrt(slice) : -Infinity
    })
    return Math.max(this.ground.height(x, z), ...tops)
  }

  private flee() {
    this.home = (this.home + 1) % this.hideouts.length
    const from = this.object.position.clone()
    const to = this.spotAt(this.home)
    let lift = CLEARANCE_M
    for (let i = PATH_ENDS; i <= PATH_STEPS - PATH_ENDS; i++) {
      const t = i / PATH_STEPS
      const point = from.clone().lerp(to, t)
      const needed = (this.topAt(point.x, point.z) + CLEARANCE_M - point.y) / Math.sin(t * Math.PI)
      lift = Math.max(lift, needed)
    }
    this.trip = { from, to, lift: Math.min(lift, MAX_LIFT_M), duration: from.distanceTo(to) / SWIM_SPEED, elapsed: 0 }
    // bơi lùi: đầu hướng về phía người lặn, thân phụt đi trước
    this.object.rotation.y = Math.atan2(from.x - to.x, from.z - to.z)
  }

  private travel(trip: Trip, dt: number) {
    trip.elapsed += dt
    const t = Math.min(1, trip.elapsed / trip.duration)
    const arc = Math.sin(t * Math.PI)
    const { position } = this.object
    position.lerpVectors(trip.from, trip.to, t)
    // đáy gồ lên giữa đường thì lướt theo đáy
    position.y = Math.max(position.y + arc * trip.lift, this.ground.height(position.x, position.z) + arc * CLEARANCE_M)
    this.play(trip.elapsed < BURST_SEC ? 'flee' : 'swim')
    if (t < 1) return
    this.trip = null
    this.faceOut()
  }

  update(dt: number, diver: THREE.Vector3) {
    const { object } = this
    const distance = object.position.distanceTo(diver)
    if (this.trip) this.travel(this.trip, dt)
    else if (distance < SCARED_M) this.flee()
    else this.play(distance < WARY_M ? 'alert' : 'idle')
    object.visible = distance < DRAW_DISTANCE
    if (!object.visible) return
    this.mixer.update(dt)
    object.traverse((node) => {
      node.castShadow = distance < SUN_SHADOW_DISTANCE
    })
  }
}

export async function loadOctopus(ground: Site, hideouts: Spot[], quality: Quality, rocks: Obstacle[]) {
  if (hideouts.length === 0) return null
  const gltf = await loadOptional(`creatures/octopus${quality === 'high' ? '' : '_lod1'}.glb`)
  if (!gltf) return null
  const meshes = gltf.scene.getObjectsByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh[]
  meshes.forEach((mesh) => {
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    mesh.boundingSphere!.radius *= BOUNDS_MARGIN
    underwater(mesh.material as THREE.MeshStandardMaterial)
  })
  return new Octopus(gltf.scene, gltf.animations, hideouts, ground, rocks)
}
