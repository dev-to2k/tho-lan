import * as THREE from 'three'
import { loadOptional } from '../../engine/assets'
import { underwater } from '../../engine/water'

const FADE = 0.2
const WATER_GEAR = ['tank', 'snorkel', 'fins', 'mask', 'bag', 'belt']
const SIDES = [['l', 1], ['r', -1]] as const

const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/** Bảy trên cạn. Model chưa có clip stand, walk, run thì tự cử động xương. */
export class Walker {
  root = new THREE.Group()
  private bones = new Map<string, THREE.Object3D>()
  private actions = new Map<string, THREE.AnimationAction>()
  private mixer: THREE.AnimationMixer | null = null
  private clip = ''
  private stride = 0
  private pace = 0
  private height = 0

  async load() {
    const gltf = await loadOptional('diver/diver.glb')
    if (!gltf) return
    gltf.scene.updateMatrixWorld(true)
    gltf.scene.traverse((node) => {
      this.bones.set(node.name, node)
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.visible = !WATER_GEAR.includes(node.name)
      underwater(mesh.material as THREE.MeshStandardMaterial)
    })
    // gốc model ở hông: nâng lên để lòng bàn chân chạm đất
    const foot = this.bones.get('foot_l')
    this.height = foot ? 0.07 - foot.getWorldPosition(new THREE.Vector3()).y : 0.95
    this.mixer = new THREE.AnimationMixer(gltf.scene)
    gltf.animations.forEach((clip) => this.actions.set(clip.name, this.mixer!.clipAction(clip)))
    this.root.add(gltf.scene)
  }

  /** speed tính bằng m/s */
  update(dt: number, speed: number) {
    this.pace += (speed - this.pace) * damp(9, dt)
    this.stride += dt * (2.6 + this.pace * 2.1) * Math.min(1, this.pace)
    const scene = this.root.children[0]
    if (!scene) return
    scene.position.y = this.height
    if (this.actions.has('walk')) this.play(dt, speed)
    else this.pose()
  }

  private play(dt: number, speed: number) {
    const wanted = speed > 3 ? 'run' : 'walk'
    const clip = speed < 0.1 ? 'stand' : wanted
    const next = this.actions.get(clip)
    if (next && clip !== this.clip) {
      this.actions.get(this.clip)?.fadeOut(FADE)
      next.reset().fadeIn(FADE).play()
      this.clip = clip
    }
    this.mixer!.update(dt)
  }

  private turn(bone: string, x: number, y = 0, z = 0) {
    this.bones.get(bone)?.rotation.set(x, y, z)
  }

  /** Dáng đi tạm bằng mấy con sóng sin. */
  private pose() {
    const swing = Math.min(1, this.pace / 2.2)
    const reach = 0.42 * swing + 0.05 * Math.max(0, this.pace - 2.4)
    const breath = Math.sin(performance.now() / 900) * 0.012
    for (const [side, sign] of SIDES) {
      const phase = Math.sin(this.stride) * sign
      const lift = Math.max(0, Math.cos(this.stride) * sign)
      this.turn(`thigh_${side}`, -phase * reach, 0, 0.03 * sign)
      this.turn(`shin_${side}`, 0.08 + lift * reach * 1.9)
      this.turn(`foot_${side}`, -0.06 + phase * 0.15 * swing)
      this.turn(`upperarm_${side}`, phase * reach * 0.8, 0, ARM_DROP * sign)
      this.turn(`forearm_${side}`, -0.22 - 0.25 * swing, 0, 0)
    }
    this.turn('chest', 0.03 * swing + breath, Math.sin(this.stride) * 0.07 * swing)
    this.root.children[0].position.y = this.height - Math.abs(Math.sin(this.stride)) * 0.035 * swing
  }
}

const ARM_DROP = -0.75 // model đứng dang tay, hạ xuống sát hông
