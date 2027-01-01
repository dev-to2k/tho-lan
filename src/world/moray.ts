import * as THREE from 'three'
import type { Quality, ZoneId } from '../game/types'
import { loadSkinned, type Skinned } from './skinned'

// Lươn biển: thân giấu trong đá, chỉ thò đầu ra. Người lại gần thì há miệng dọa, gần nữa thì thụt hẳn vào. Chỉ để ngắm, không viền trắng.

/** x, y, z của cửa khe và hướng nhìn ra. Sau cửa phải là đá đặc dày ít nhất 1,4 m, đổi đá thì phải dời theo */
type Burrow = [x: number, y: number, z: number, yaw: number]
const BURROWS: Record<ZoneId, Burrow[]> = {
  zone_reef: [
    // vết nứt dưới gờ tảng rạn lớn
    [-5.18, -4.6, 21.26, 2.87],
    // chân cụm san hô gần thuyền
    [9.31, -3.77, 10.13, 1.3],
  ],
  // kẽ dưới phiến đá ở chân vách
  zone_wall: [[-16.14, -17.43, 16.25, 0.66]],
  zone_fjord: [],
}

/** Model dài 1,5 m, phóng lên cỡ lươn lớn */
const SCALE = 1.3
const LENGTH_M = 1.5 * SCALE
const WARY_M = 3.2
const THREAT_M = 1.9
const SCARED_M = 1.1
/** Thụt vào rồi thì người phải lùi xa chừng này nó mới ló ra lại */
const CALM_M = 2.6
const DRAW_DISTANCE = 16
const SUN_SHADOW_DISTANCE = 6
const FADE_SEC = 0.35
/** Ló ra thì từ từ */
const EMERGE_SEC = 1.6

class Moray {
  object: THREE.Object3D
  private body: Skinned
  private actions: Map<string, THREE.AnimationAction>
  private current: THREE.AnimationAction | null = null
  private isHiding = false

  constructor(body: Skinned, [x, y, z, yaw]: Burrow) {
    this.body = body
    this.object = body.object
    this.object.position.set(x, y, z)
    this.object.rotation.y = yaw
    this.object.scale.setScalar(SCALE)
    this.actions = new Map(body.clips.map((clip) => [clip.name, body.mixer.clipAction(clip)]))
    const flee = this.actions.get('flee')
    flee?.setLoop(THREE.LoopOnce, 1)
    if (flee) flee.clampWhenFinished = true
    this.play('idle', 0)
  }

  private play(name: string, fadeSec = FADE_SEC) {
    const next = this.actions.get(name)
    if (!next || next === this.current) return
    next.reset().fadeIn(fadeSec).play()
    this.current?.fadeOut(fadeSec)
    this.current = next
  }

  private react(distance: number) {
    if (distance < SCARED_M) {
      this.isHiding = true
      return this.play('flee', 0.1)
    }
    if (this.isHiding) {
      if (distance < CALM_M) return
      this.isHiding = false
      return this.play('alert', EMERGE_SEC)
    }
    if (distance < THREAT_M) return this.play('threat')
    this.play(distance < WARY_M ? 'alert' : 'idle')
  }

  update(dt: number, diver: THREE.Vector3) {
    const distance = this.object.position.distanceTo(diver)
    this.object.visible = distance < DRAW_DISTANCE
    if (!this.object.visible) return
    this.react(distance)
    this.body.mixer.update(dt)
    this.body.show(distance, distance < SUN_SHADOW_DISTANCE)
  }
}

export async function loadMorays(zone: ZoneId, quality: Quality) {
  const burrows = BURROWS[zone]
  if (burrows.length === 0) return []
  const bodies = await loadSkinned('moray', burrows.length, LENGTH_M, quality)
  return bodies.map((body, i) => new Moray(body, burrows[i]))
}
