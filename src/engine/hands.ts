import * as THREE from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { careerStore, isCareer } from '../game/save'
import type { ZoneId } from '../game/types'
import { loadOptional } from './assets'
import { wornParts } from './outfit'
import { type ShaderPatch, underwater } from './water'

export type HandPose = 'idle' | 'swim' | 'reach' | 'grab' | 'hold' | 'hold_rod'
const ONE_SHOT: HandPose[] = ['reach', 'grab']
/** Từ giữa mai ra chỗ mỗi bàn tay nắm, theo hệ tọa độ camera, mét */
const CARRY_GRIP = new THREE.Vector3(0.105, 0.035, 0.03)
const CARRY_SPEED = 6
const grip = new THREE.Vector3()
const mirrored = new THREE.Quaternion()

/** Ba bộ tay cùng xương, cùng clip, chỉ khác đồ đang mặc */
function pickFile(zone: ZoneId) {
  const worn = wornParts(isCareer() ? careerStore.getState().gear : [], zone === 'zone_fjord')
  if (worn.has('suit')) return 'hands/diver-hands.glb'
  if (worn.has('gloves')) return 'hands/diver-hands-gloves.glb'
  return 'hands/diver-hands-start.glb'
}

/** Da sáng ở sát mắt: bớt nắng gắt, thêm sáng nền ở vùng nông để hai tay không lệch nhau,
 *  xuống sâu thì bớt lại cho tay khỏi phát sáng, da ướt bóng hơn đá.
 *  Vịnh lạnh (uCausticGain = 0) nước tối hơn nhiều và luôn đeo găng cao su, nên phải thêm sáng để thấy rõ găng */
const softenLight: ShaderPatch = (shader) => {
  shader.fragmentShader = shader.fragmentShader
    .replace('vec3 uwSun = uwDown * uwCaustic;', 'vec3 uwSun = uwDown * (0.3 + 0.25 * uwCaustic);')
    .replace('vec3 uwAmb = uwDown * mix(0.45, 1.25,', 'vec3 uwAmb = uwDown * mix(vec3(1.5), mix(vec3(5.2, 4.0, 2.8), vec3(0.95, 0.66, 0.6), min(uCausticGain * 2.0, 1.0)), smoothstep(4.0, 14.0, uwDepth)) * mix(0.75, 1.15,')
    .replace('mix(0.2, 1.0, metalnessFactor)', 'mix(0.5, 1.0, metalnessFactor)')
}

function disposeModel(model: THREE.Object3D) {
  model.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (!mesh.isMesh) return
    const material = mesh.material as THREE.MeshStandardMaterial
    Object.values(material).forEach((value) => value instanceof THREE.Texture && value.dispose())
    material.dispose()
    mesh.geometry.dispose()
    mesh.skeleton?.dispose()
  })
}

/** Hai tay theo đồ đang có, dựng sẵn trong hệ tọa độ camera */
export class Hands {
  root = new THREE.Group()
  private file: string | null = null
  private model: THREE.Object3D | null = null
  private mixer: THREE.AnimationMixer | null = null
  private actions = new Map<string, THREE.AnimationAction>()
  private pose: HandPose | null = null
  private rod: THREE.Object3D | null = null
  /** vật to ôm bằng hai tay, và mức đã vươn tới nó 0..1 */
  carried: THREE.Object3D | null = null
  private carry = 0
  private carryPoint = new THREE.Vector3()

  /** Gọi mỗi lần bắt đầu lặn, chỉ tải khi đồ đã đổi. warmUp dịch shader trước để lúc thay không khựng */
  async load(zone: ZoneId, warmUp: (model: THREE.Object3D) => Promise<unknown>) {
    const file = pickFile(zone)
    if (file === this.file) return
    this.file = file
    const [gltf] = await Promise.all([loadOptional(file), this.loadRod()])
    if (gltf) {
      gltf.scene.traverse((node) => {
        const mesh = node as THREE.Mesh
        if (!mesh.isMesh) return
        mesh.frustumCulled = false
        mesh.receiveShadow = true
        underwater(mesh.material as THREE.MeshStandardMaterial, { isBody: true, key: 'hands', patch: softenLight })
      })
      await warmUp(gltf.scene)
    }
    // trong lúc tải lại đổi đồ tiếp thì bỏ bộ này
    if (this.file !== file) return gltf && disposeModel(gltf.scene)
    // tải hỏng thì giữ tay cũ, lần lặn sau thử lại
    if (!gltf) this.file = null
    else this.wear(gltf)
  }

  private async loadRod() {
    if (this.rod) return
    const rod = await loadOptional('tools/lure_rod.glb')
    const mesh = rod?.scene.getObjectByName('lure_rod') as THREE.Mesh | undefined
    if (!mesh || this.rod) return
    underwater(mesh.material as THREE.MeshStandardMaterial)
    mesh.frustumCulled = false
    mesh.visible = false
    this.rod = mesh
  }

  private wear({ scene, animations }: GLTF) {
    const old = this.model
    const pose = this.pose ?? 'idle'
    this.model = scene
    this.mixer?.stopAllAction()
    this.mixer = new THREE.AnimationMixer(scene)
    this.actions.clear()
    animations.forEach((clip) => {
      const action = this.mixer!.clipAction(clip)
      if (ONE_SHOT.includes(clip.name as HandPose)) {
        action.setLoop(THREE.LoopOnce, 1)
        action.clampWhenFinished = true
      }
      this.actions.set(clip.name, action)
    })
    this.pose = null
    this.setPose(pose)
    // que chuyển sang tay mới trước khi hủy tay cũ
    if (this.rod) scene.getObjectByName('grip_r')?.add(this.rod)
    this.root.add(scene)
    if (!old) return
    this.root.remove(old)
    disposeModel(old)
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
    this.reachCarried(dt)
  }

  /** Clip chỉ nắm bằng tay phải: tay trái soi gương theo, rồi cả hai dời tới hai bên mai */
  private reachCarried(dt: number) {
    const goal = this.carried ? 1 : 0
    this.carry += (goal - this.carry) * (1 - Math.exp(-CARRY_SPEED * dt))
    if (this.carry < 0.01 || !this.model) return
    if (this.carried) this.root.worldToLocal(this.carried.getWorldPosition(this.carryPoint))
    this.model.traverse((bone) => {
      if (!bone.name.endsWith('_r') || !(bone as THREE.Bone).isBone) return
      const left = this.model!.getObjectByName(bone.name.replace(/_r$/, '_l'))
      const { x, y, z, w } = bone.quaternion
      left?.quaternion.slerp(mirrored.set(x, -y, -z, w), this.carry)
    })
    this.model.updateWorldMatrix(true, true)
    for (const [side, sign] of [['l', -1], ['r', 1]] as const) {
      const forearm = this.model.getObjectByName(`forearm_${side}`)
      const palm = this.model.getObjectByName(`grip_${side}`)
      if (!forearm || !palm) continue
      this.root.worldToLocal(palm.getWorldPosition(grip))
      const { x, y, z } = this.carryPoint
      forearm.position.x += (x + CARRY_GRIP.x * sign - grip.x) * this.carry
      forearm.position.y += (y + CARRY_GRIP.y - grip.y) * this.carry
      forearm.position.z += (z + CARRY_GRIP.z - grip.z) * this.carry
    }
  }
}
