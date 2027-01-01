import * as THREE from 'three'
import { BOAT_POSITION } from '../world/boat'

const RIDE_SEC = 6
const START = new THREE.Vector3(-7, 2.6, -46)
const END = new THREE.Vector3(-4.6, 2.1, -8)

/** Chuyến ra rạn hoặc về bến, nhìn từ trên mặt nước. Trả về true khi tới nơi. */
export class Voyage {
  private passed = 0

  start() {
    this.passed = 0
  }

  update(dt: number, camera: THREE.PerspectiveCamera, isHomeward: boolean) {
    this.passed += dt
    const part = Math.min(1, this.passed / RIDE_SEC)
    const along = THREE.MathUtils.smootherstep(isHomeward ? 1 - part : part, 0, 1)
    camera.position.lerpVectors(START, END, along)
    camera.position.y += Math.sin(this.passed * 2.1) * 0.07
    camera.lookAt(BOAT_POSITION.x, 0.6, BOAT_POSITION.z + 1)
    camera.rotation.z += Math.sin(this.passed * 1.4) * 0.012
    camera.updateMatrixWorld()
    return part >= 1
  }
}
