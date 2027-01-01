import type * as THREE from 'three'

const PORTRAIT = 82 // màn hình dọc cần góc rộng hơn để không thấy chật
const SWAY = 0.006
const HIT = 0.035
const HIT_FADE = 4
const LOW_AIR = 8 // giây hơi còn lại thì bắt đầu run
const TREMBLE = 0.007

/**
 * Người chơi chỉnh góc nhìn ngang, camera cần góc dọc. Màn rộng hơn 16:9 như điện thoại thì vẫn giữ đúng góc ngang đó:
 * rộng hơn nữa thì vật ở rìa bị kéo giãn và lướt qua nhanh. Màn hẹp hơn thì giữ góc dọc của màn 16:9.
 */
export function verticalFov(horizontal: number, aspect: number) {
  if (aspect <= 1) return PORTRAIT
  return (Math.atan(Math.tan((horizontal * Math.PI) / 360) / Math.max(16 / 9, aspect)) * 360) / Math.PI
}

/** Máy quay lắc nhẹ theo nước, giật khi bị kẹp, run khi sắp hết hơi. Tắt được cho người dễ chóng mặt */
export class Shake {
  private jolt = 0

  hit() {
    this.jolt = 1
  }

  apply({ rotation }: THREE.PerspectiveCamera, dt: number, time: number, air: number) {
    this.jolt *= Math.exp(-HIT_FADE * dt)
    const panic = Math.min(1, Math.max(0, 1 - air / LOW_AIR)) * TREMBLE
    const kick = this.jolt * HIT
    rotation.x += Math.sin(time * 0.9) * SWAY + Math.sin(time * 41) * kick + Math.sin(time * 9) * panic
    rotation.y += Math.sin(time * 0.63) * SWAY + Math.sin(time * 33 + 1) * kick
    rotation.z += Math.sin(time * 0.5) * SWAY + Math.sin(time * 27 + 2) * kick + Math.sin(time * 7) * panic
  }
}
