import * as THREE from 'three'
import type { Obstacle } from '../engine/player'
import type { Quality, ZoneId } from '../game/types'
import { loadSkinned, type Skinned } from './skinned'
import type { Spot } from './spawn'
import type { Site } from './terrain'

// Con vật nấp dưới đáy: người lại gần thì cảnh giác, gần nữa thì bơi sang chỗ nấp kế hoặc thu mình. Chỉ để ngắm, không viền trắng.

export interface LurkerSpec {
  file: string
  zones: ZoneId[]
  count: number
  /** Chiều dài thân, mét */
  length: number
  /** Bao nhiêu chỗ nấp; một chỗ thì không bỏ đi, chỉ thu mình lại */
  hideouts: number
  rest: string
  scared: string
  waryM: number
  scaredM: number
  speed: number
  /** Bơi không vọt lên cao hơn mức này, mét */
  maxLiftM: number
  /** Bơi lùi: thân phụt đi trước, đầu hướng về phía người lặn */
  isBackward?: boolean
  /** Nằm xoay ngang so với hướng nhìn ra chỗ trống, radian */
  turn?: number
}

export const LURKERS: LurkerSpec[] = [
  { file: 'octopus', zones: ['zone_reef', 'zone_wall'], count: 1, length: 0.85, hideouts: 3, rest: 'idle', scared: 'flee', waryM: 3.2, scaredM: 1.6, speed: 1.4, maxLiftM: 1.2, isBackward: true },
  // đuối vùi mình trong cát, đuôi dài nên nằm ngang để không đâm vào đá
  { file: 'blue_spotted_ray', zones: ['zone_reef'], count: 1, length: 0.8, hideouts: 3, rest: 'buried', scared: 'flee', waryM: 2.6, scaredM: 1.5, speed: 1.2, maxLiftM: 0.6, turn: Math.PI / 2 },
  { file: 'hermit_crab', zones: ['zone_reef'], count: 2, length: 0.3, hideouts: 1, rest: 'idle', scared: 'buried', waryM: 1.8, scaredM: 1.1, speed: 0, maxLiftM: 0 },
]

/** Gần quá thì vừa xuống nước đã làm nó bỏ chạy, mét tính từ chỗ xuống nước */
const ENTRY_CLEAR_M = 8
/** Bơi một mạch không quá chừng này, mét */
const LONGEST_TRIP_M = 9

/** count khe sát đá gần nhau và gần chỗ xuống nước nhất; không có đủ thì mảng rỗng */
export function pickHideouts(spots: Spot[], count: number): Spot[] {
  const away = ([x, z]: Spot) => Math.hypot(x, z)
  const groups = spots
    .filter((spot) => away(spot) > ENTRY_CLEAR_M)
    .map((first) => spots.filter((spot) => Math.hypot(spot[0] - first[0], spot[1] - first[1]) < LONGEST_TRIP_M && away(spot) > ENTRY_CLEAR_M))
    .filter((group) => group.length >= count)
  const nearest = (group: Spot[]) => Math.min(...group.map(away))
  groups.sort((a, b) => nearest(a) - nearest(b))
  return (groups[0] ?? []).sort((a, b) => away(a) - away(b)).slice(0, count)
}

/** Cú bật đầu tiên mạnh rồi mới bơi đều, giây */
const BURST_SEC = 0.9
const CLEARANCE_M = 0.45
const PATH_STEPS = 12
/** Hai đầu đường nằm sát đá nên không tính, kẻo nó vọt lên cao mới bơi đi */
const PATH_ENDS = 3
const DRAW_DISTANCE = 16
const SUN_SHADOW_DISTANCE = 6
const FADE_SEC = 0.3

interface Trip {
  from: THREE.Vector3
  to: THREE.Vector3
  /** Phải nhô lên ngần này ở giữa đường để qua đá, mét */
  lift: number
  duration: number
  elapsed: number
}

class Lurker {
  object: THREE.Object3D
  private spec: LurkerSpec
  private body: Skinned
  private ground: Site
  private rocks: Obstacle[]
  private hideouts: Spot[]
  private home = 0
  private trip: Trip | null = null
  private actions: Map<string, THREE.AnimationAction>
  private current: THREE.AnimationAction | null = null

  constructor(spec: LurkerSpec, body: Skinned, hideouts: Spot[], ground: Site, rocks: Obstacle[]) {
    this.spec = spec
    this.body = body
    this.object = body.object
    this.ground = ground
    this.rocks = rocks
    this.hideouts = hideouts
    this.actions = new Map(body.clips.map((clip) => [clip.name, body.mixer.clipAction(clip)]))
    this.object.position.copy(this.spotAt(0))
    this.faceOut()
    this.play(spec.rest)
  }

  /** Lưng tựa vào đá, mắt nhìn ra chỗ trống */
  private faceOut() {
    this.object.rotation.y = this.hideouts[this.home][3] + (this.spec.turn ?? 0)
  }

  private spotAt(index: number) {
    const [x, z] = this.hideouts[index]
    return new THREE.Vector3(x, this.ground.height(x, z), z)
  }

  private play(name: string) {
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
    const { spec } = this
    if (this.hideouts.length === 1) return this.play(spec.scared)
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
    this.trip = { from, to, lift: Math.min(lift, spec.maxLiftM), duration: from.distanceTo(to) / spec.speed, elapsed: 0 }
    this.object.rotation.y = Math.atan2(to.x - from.x, to.z - from.z) + (spec.isBackward ? Math.PI : 0)
  }

  private travel(trip: Trip, dt: number) {
    trip.elapsed += dt
    const t = Math.min(1, trip.elapsed / trip.duration)
    const arc = Math.sin(t * Math.PI)
    const { position } = this.object
    position.lerpVectors(trip.from, trip.to, t)
    // đáy gồ lên giữa đường thì lướt theo đáy
    position.y = Math.max(position.y + arc * trip.lift, this.ground.height(position.x, position.z) + arc * CLEARANCE_M)
    this.play(trip.elapsed < BURST_SEC ? this.spec.scared : 'swim')
    if (t < 1) return
    this.trip = null
    this.faceOut()
  }

  update(dt: number, diver: THREE.Vector3) {
    const { object, body, spec } = this
    const distance = object.position.distanceTo(diver)
    if (this.trip) this.travel(this.trip, dt)
    else if (distance < spec.scaredM) this.flee()
    else this.play(distance < spec.waryM ? 'alert' : spec.rest)
    object.visible = distance < DRAW_DISTANCE
    if (!object.visible) return
    body.mixer.update(dt)
    body.show(distance, distance < SUN_SHADOW_DISTANCE)
  }
}

/** dens: mỗi con một nhóm chỗ nấp */
export async function loadLurkers(spec: LurkerSpec, dens: Spot[][], ground: Site, quality: Quality, rocks: Obstacle[]) {
  const bodies = await loadSkinned(spec.file, dens.length, spec.length, quality)
  return bodies.map((body, i) => new Lurker(spec, body, dens[i], ground, rocks))
}
