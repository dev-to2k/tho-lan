import * as THREE from 'three'
import { loadOptional } from './assets'
import { underwater } from './water'

export type HandPose = 'idle' | 'swim' | 'reach' | 'grab' | 'hold' | 'hold_rod'
const ONE_SHOT: HandPose[] = ['reach', 'grab']

/** Hai tay đeo găng, dựng sẵn trong hệ tọa độ camera */
export class Hands {
  root = new THREE.Group()
  private mixer: THREE.AnimationMixer | null = null
  private actions = new Map<string, THREE.AnimationAction>()
  private pose: HandPose | null = null
  private rod: THREE.Object3D | null = null

  async load() {
    const [gltf, rod] = await Promise.all([loadOptional('hands/diver-hands.glb'), loadOptional('tools/lure_rod.glb')])
    if (!gltf) return
    gltf.scene.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      underwater(mesh.material as THREE.MeshStandardMaterial)
    })
    this.root.add(gltf.scene)
    this.mixer = new THREE.AnimationMixer(gltf.scene)
    gltf.animations.forEach((clip) => {
      const action = this.mixer!.clipAction(clip)
      if (ONE_SHOT.includes(clip.name as HandPose)) {
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
      }
      this.actions.set(clip.name, action)
    })
    this.setPose('idle')
    const mesh = rod?.scene.getObjectByName('lure_rod') as THREE.Mesh | undefined
    if (!mesh) return
    underwater(mesh.material as THREE.MeshStandardMaterial)
    mesh.frustumCulled = false
    mesh.visible = false
    gltf.scene.getObjectByName('grip_r')?.add(mesh)
    this.rod = mesh
  }

  get rodVisible() {
    return !!this.rod?.visible
  }

  /** Que nằm trong tay phải, chọc thì cả cánh tay thọc tới */
  showRod(visible: boolean, thrust: number) {
    if (this.rod) this.rod.visible = visible
    this.root.position.z = visible ? -thrust : 0
  }

  setPose(pose: HandPose) {
    const next = this.actions.get(pose)
    if (!next || this.pose === pose) return
    if (this.pose) this.actions.get(this.pose)?.fadeOut(0.22)
    next.reset().fadeIn(this.pose ? 0.22 : 0).play()
    this.pose = pose
  }

  update(dt: number, swimRate: number) {
    if (!this.mixer) return
    this.mixer.timeScale = this.pose === 'swim' ? 0.6 + swimRate * 0.5 : 1
    this.mixer.update(dt)
  }
}
