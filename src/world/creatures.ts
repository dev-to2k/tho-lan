import * as THREE from 'three'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import { loadOptional } from '../engine/assets'
import { underwater } from '../engine/water'
import type { SpeciesId } from '../game/types'
import { createPrey, type Prey, type PreyParams, type PreyState } from './prey'

const FILES: Record<SpeciesId, string> = {
  top_shell: 'creatures/top_shell.glb',
  green_lobster: 'creatures/blue_lobster.glb',
  king_crab: 'creatures/king_crab.glb',
}

const CLIPS: Partial<Record<PreyState, string>> = {
  lured: 'walk',
  retreat: 'walk',
  flee: 'flee',
  grabbed: 'grabbed',
}

/** Một con vật: luật nằm ở prey, lớp này chỉ dựng hình */
export class Creature {
  species: SpeciesId
  prey: Prey
  weightKg: number
  object: THREE.Object3D
  private mixer: THREE.AnimationMixer | null = null
  private actions = new Map<string, THREE.AnimationAction>()
  private current = ''

  constructor(species: SpeciesId, prey: Prey, weightKg: number, object: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.species = species
    this.prey = prey
    this.weightKg = weightKg
    this.object = object
    if (clips.length === 0) return
    this.mixer = new THREE.AnimationMixer(object)
    clips.forEach((clip) => this.actions.set(clip.name, this.mixer!.clipAction(clip)))
    this.play('idle')
    this.mixer.setTime(Math.random() * 3)
  }

  private play(name: string) {
    const next = this.actions.get(name)
    if (!next || this.current === name) return
    this.actions.get(this.current)?.fadeOut(0.2)
    next.reset().fadeIn(this.current === '' ? 0 : 0.2).play()
    this.current = name
  }

  get visible() {
    return this.prey.state !== 'hidden' && this.prey.state !== 'caught'
  }

  update(dt: number, groundHeight: (x: number, z: number) => number, player: THREE.Vector3) {
    const { prey, object } = this
    const near = Math.hypot(prey.position.x - player.x, prey.position.z - player.z) < 24
    object.visible = this.visible && near
    if (!object.visible) return
    this.play(CLIPS[prey.state] ?? 'idle')
    if (this.mixer) {
      this.mixer.timeScale = prey.state === 'idle' ? 1 + prey.alert * 2.5 : 1
      // con ở xa thì khỏi tính xương
      if (object.position.distanceToSquared(player) < 324) this.mixer.update(dt)
    }
    // con đang trên tay do Hunt đặt chỗ
    if (prey.state === 'grabbed') return
    const { position } = prey
    if (prey.state === 'flee') this.flee()
    object.position.set(position.x, Math.max(position.y, groundHeight(position.x, position.z)), position.z)
    object.rotation.set(0, prey.yaw, 0)
  }

  /** Tôm búng giật lùi về hang, cua chạy ngang */
  private flee() {
    const { prey } = this
    const t = Math.min(1, prey.timer / (prey.params.fleeDurationSec ?? 1))
    const isCrab = this.species === 'king_crab'
    const distance = (prey.params.fleeSpeed ?? 1) * (prey.params.fleeDurationSec ?? 1) * t * (isCrab ? 1 : 0.45)
    const angle = prey.yaw + (isCrab ? Math.PI / 2 : Math.PI)
    prey.position.x = prey.home.x + Math.sin(angle) * distance
    prey.position.z = prey.home.z + Math.cos(angle) * distance
  }
}

export interface Placement {
  x: number
  z: number
  yaw: number
}

/** Lệch về con nhỏ */
function rollWeight(min: number, max: number) {
  return Math.round((min + (max - min) * Math.random() ** 2) * 100) / 100
}

export async function createCreatures(
  species: SpeciesId,
  params: PreyParams & { kgMin: number; kgMax: number },
  places: Placement[],
  height: (x: number, z: number) => number,
) {
  const gltf = await loadOptional(FILES[species])
  if (!gltf) return []
  gltf.scene.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    underwater(mesh.material as THREE.MeshStandardMaterial)
  })
  return places.map(({ x, z, yaw }) => {
    const weight = rollWeight(params.kgMin, params.kgMax)
    const object = cloneSkinned(gltf.scene)
    const middle = (params.kgMin + params.kgMax) / 2
    object.scale.setScalar(Math.cbrt(weight / middle))
    const prey = createPrey(params, { x, y: height(x, z), z }, yaw)
    return new Creature(species, prey, weight, object, gltf.animations)
  })
}
