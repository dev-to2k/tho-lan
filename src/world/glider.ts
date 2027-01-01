import * as THREE from 'three'
import type { Obstacle } from '../engine/player'
import type { Quality, ZoneId } from '../game/types'
import { Flock, type FlockSpec } from './flock'
import { seeded } from './noise'
import { avoidRocks, rocksNear } from './rocks'
import { loadSkinned, type Skinned } from './skinned'
import type { Site } from './terrain'

// Con có xương lượn quanh vùng cho người chơi ngắm: không bắt, không bán, không viền trắng.

interface GliderSpec extends FlockSpec {
  file: string
  /** Một vòng clip swim đi được ngần này mét: bơi nhanh thì quạt nhanh, vây không trượt trong nước. Âm là clip quay cảnh bơi lùi */
  strokeM: number
}

const GLIDERS: Record<ZoneId, GliderSpec[]> = {
  zone_reef: [
    { file: 'green_turtle', strokeM: 1.3, count: 1, length: 1.4, center: [-6, -2.6, 17], roam: 9, spread: 1.5, speed: 0.5, align: 0.3, shy: 1.3 },
    { file: 'reef_squid', strokeM: -0.45, count: 3, length: 0.5, center: [9, -2.6, 14], roam: 4, spread: 0.9, speed: 0.25, align: 0.8, shy: 1.6 },
  ],
  zone_wall: [
    { file: 'green_turtle', strokeM: 1.3, count: 1, length: 1.4, center: [-5, -6, 15], roam: 9, spread: 1.5, speed: 0.5, align: 0.3, shy: 1.3 },
    // cá đuối ó lượn ngoài vách, chỗ nước sâu
    { file: 'manta', strokeM: 3, count: 1, length: 4.4, center: [4, -8, 30], roam: 12, spread: 2, speed: 0.9, align: 0.3, shy: 2.5 },
  ],
  // nước vịnh quá lạnh với các loài này
  zone_fjord: [],
}

const SLOWEST_STROKE = 0.35
const FASTEST_STROKE = 2
const MAX_PITCH = THREE.MathUtils.degToRad(22)
const DRAW_DISTANCE = 24
const SUN_SHADOW_DISTANCE = 7

class Gliders {
  bodies: Skinned[]
  private flock: Flock
  private rocks: Obstacle[]
  private strokes: THREE.AnimationAction[]
  private strokeM: number

  constructor(spec: GliderSpec, bodies: Skinned[], rocks: Obstacle[]) {
    this.bodies = bodies
    this.strokeM = spec.strokeM
    this.flock = new Flock(spec, seeded(41))
    this.rocks = rocksNear(spec, rocks)
    this.strokes = bodies.map(({ mixer, clips }, i) => {
      const stroke = mixer.clipAction(clips.find(({ name }) => name === 'swim')!).play()
      // mỗi con một nhịp, không quạt đều tăm tắp
      stroke.time = (i / bodies.length) * stroke.getClip().duration
      return stroke
    })
    bodies.forEach(({ object }) => (object.rotation.order = 'YXZ'))
  }

  update(time: number, dt: number, ground: Site, player: THREE.Vector3) {
    const { flock } = this
    flock.update(time, dt, { ground: ground.height, diver: player })
    avoidRocks(flock, this.rocks, dt)
    this.bodies.forEach((body, i) => {
      const { object } = body
      object.position.fromArray(flock.position, i * 3)
      const distance = object.position.distanceTo(player)
      object.visible = distance < DRAW_DISTANCE
      if (!object.visible) return
      const [x, y, z] = flock.velocity.subarray(i * 3, i * 3 + 3)
      const level = Math.hypot(x, z)
      const pitch = THREE.MathUtils.clamp(Math.atan2(y, level), -MAX_PITCH, MAX_PITCH)
      // nghiêng vào phía trong khi quay đầu
      object.rotation.set(-pitch, Math.atan2(x, z), -flock.bend[i] * 0.5)
      const stroke = this.strokes[i]
      const rate = (level * stroke.getClip().duration) / Math.abs(this.strokeM)
      stroke.timeScale = Math.sign(this.strokeM) * THREE.MathUtils.clamp(rate, SLOWEST_STROKE, FASTEST_STROKE)
      body.mixer.update(dt)
      body.show(distance, distance < SUN_SHADOW_DISTANCE)
    })
  }
}

export const glidersIn = (zone: ZoneId) => GLIDERS[zone]

export async function loadGliders(spec: GliderSpec, quality: Quality, rocks: Obstacle[]) {
  const bodies = await loadSkinned(spec.file, spec.count, spec.length, quality)
  return bodies.length > 0 ? new Gliders(spec, bodies, rocks) : null
}
