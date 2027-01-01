import * as THREE from 'three'
import { fbm, noise2 } from '../noise'
import type { Placement } from '../creatures'
import type { Site } from '../terrain'
import zone from './zone.json'

// zone.json chép nguyên từ zones.json của phòng thiết kế. Bên đó z âm là ra khơi, x dương
// sang phải khi nhìn ra khơi; trong game thuyền ở (0,0) và +z là ra khơi, nên phải đổi trục.
export const toGameX = (x: number) => -x
export const toGameZ = (z: number) => zone.start.z - z
export const toGameYaw = (facingDeg: number) => THREE.MathUtils.degToRad(facingDeg) + Math.PI

export function landmark(id: string) {
  const mark = zone.landmarks.find((item) => item.id === id)
  if (!mark) throw new Error(`zone.json thiếu mốc ${id}`)
  return { x: toGameX(mark.x), z: toGameZ(mark.z) }
}

export const PROFILE = zone.depthProfile.map(([z, depth]) => [toGameZ(z), -depth])
export const LIP_Z = landmark('lm_lip').z
/** Chân vách, nơi đáy hết rơi và bắt đầu thoải ra khơi */
export const FOOT_Z = PROFILE.find(([z]) => z > LIP_Z)![0]
export const CRACK = landmark('lm_crack')
const CRACK_HALF_WIDTH = 1.4
const CRACK_DEPTH = 3.2

export const WALL_BOUNDS = { halfWidth: zone.sizeM[0] / 2, length: PROFILE[PROFILE.length - 1][0] }

const smooth = THREE.MathUtils.smoothstep
const SHELF_SETBACK = 1.5 // hang ở mép lùi vào thềm cho đứng vững
const FOOT_SETBACK = 1.2 // hang ở chân vách nhích ra khỏi mặt dốc, không thì cửa bị lấp

/** Dời chỗ tôm theo đường mép lượn để độ sâu vẫn đúng thiết kế */
function followLip(x: number, z: number) {
  if (z > FOOT_Z + 3) return z
  const onShelf = z < LIP_Z + 2
  const clear = onShelf ? Math.min(z, LIP_Z - SHELF_SETBACK) : Math.max(z, FOOT_Z + FOOT_SETBACK)
  return clear - lipShift(x)
}

/** Hang ở chân vách quay cửa ra khơi, vì quay về thuyền là úp mặt vào đá */
function toPlacement({ x, z, facingDeg }: { x: number; z: number; facingDeg: number }): Placement {
  const designZ = toGameZ(z)
  const spot = { x: toGameX(x), z: followLip(toGameX(x), designZ), yaw: toGameYaw(facingDeg) }
  const atFoot = designZ >= FOOT_Z - 0.5 && designZ < FOOT_Z + 5
  return atFoot ? { ...spot, yaw: Math.PI - spot.yaw } : spot
}

export const WALL_LOBSTER_SPOTS: Placement[] = zone.spawnPoints.green_lobster.map(toPlacement)
export const WALL_ORNATE_SPOTS: Placement[] = zone.spawnPoints.ornate_lobster.map(toPlacement)

function profileDepth(z: number) {
  const next = PROFILE.findIndex(([at]) => at > z)
  if (next === 0) return PROFILE[0][1]
  if (next === -1) return PROFILE[PROFILE.length - 1][1]
  const [za, ya] = PROFILE[next - 1]
  const [zb, yb] = PROFILE[next]
  return THREE.MathUtils.lerp(ya, yb, (z - za) / (zb - za))
}

/** Mép vách lượn vào ra theo x, riêng khe nứt thì khoét sâu vào bờ */
function lipShift(x: number) {
  const wander = noise2(x * 0.06, 7.3) * 1.1
  const crack = Math.exp(-(((x - CRACK.x) / CRACK_HALF_WIDTH) ** 2)) * CRACK_DEPTH
  return wander + crack
}

export function createWallSite(): Site {
  /** 1 ngay trên mặt vách, 0 ở hai thềm */
  const steep = (x: number, z: number) => {
    const at = z + lipShift(x)
    return smooth(at, LIP_Z - 1.5, LIP_Z) * (1 - smooth(at, FOOT_Z, FOOT_Z + 2.5))
  }
  const mask = (x: number, z: number) => {
    const patches = smooth(fbm(x * 0.06 + 3, z * 0.06, 3) + 0.15, 0.1, 0.5)
    const clearing = smooth(Math.hypot(x, z), 3, 8) // bãi cát thoáng dưới thuyền
    return Math.max(patches * clearing, steep(x, z))
  }
  const height = (x: number, z: number) => {
    const m = mask(x, z)
    const rough = fbm(x * 0.3, z * 0.3, 4) * (0.1 + m * 0.5)
    const ripples = Math.sin(x * 0.5 + fbm(x * 0.05, z * 0.05, 2) * 9 + z * 0.25) * 0.05 * (1 - m)
    return profileDepth(z + lipShift(x) * steepNear(z)) + m * 0.35 + rough + ripples
  }
  const normal = (x: number, z: number, target: THREE.Vector3) => {
    const e = 0.3
    return target.set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e)).normalize()
  }
  return { height, mask, normal }
}

/** Chỉ bẻ đường mép quanh vách, xa vách thì độ sâu đúng bảng thiết kế */
function steepNear(z: number) {
  return smooth(z, LIP_Z - 8, LIP_Z - 3) * (1 - smooth(z, FOOT_Z + 3, FOOT_Z + 8))
}
