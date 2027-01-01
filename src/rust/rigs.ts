// Giao con vật có xương cho lõi Rust: Rust tính xương và ra lệnh vẽ, game chỉ còn đặt chỗ đứng, chọn clip, ẩn hiện.
import * as THREE from 'three'
import type { FrameBatch } from '../../engine/three-compat/frame.js'
import type { SpeciesId } from '../game/types'
import type { Creature, Rig } from '../world/creatures'
import { ACTOR_ROW, type ChannelInput, type ClipInput, type Core } from './core'

const TRACK_PATHS: Record<string, ChannelInput['path']> = { position: 'translation', quaternion: 'rotation', scale: 'scale' }

/** Một lưới của con vật. Lưới con như viền chỉ hiện khi lưới cha hiện */
interface Skin {
  mesh: THREE.Mesh
  parent: THREE.Object3D | null
}

interface Puppet extends Rig {
  skins: Skin[]
  /** Mã node của từng xương bàn chân */
  feet: [bone: THREE.Object3D, node: number][]
}

const isMesh = (node: THREE.Object3D | null): node is THREE.Mesh => (node as THREE.Mesh | null)?.isMesh === true

function readClip({ duration, tracks }: THREE.AnimationClip, nodes: THREE.Object3D[]): ClipInput {
  const channels = tracks.map((track) => {
    const dot = track.name.lastIndexOf('.')
    const node = nodes.findIndex(({ name }) => name === track.name.slice(0, dot))
    // engine riêng giữ kiểu nội suy của file ngay trên rãnh
    const { interpolation } = track as unknown as Pick<ChannelInput, 'interpolation'>
    return { node, path: TRACK_PATHS[track.name.slice(dot + 1)], interpolation, times: track.times, values: track.values }
  })
  return { duration, channels }
}

function readSkin(mesh: THREE.Mesh, idOf: (node: THREE.Object3D) => number) {
  if (!(mesh instanceof THREE.SkinnedMesh)) return { joints: [], inverseBind: [] }
  const { bones, boneInverses } = mesh.skeleton
  const bind = new THREE.Matrix4()
  return { joints: bones.map(idOf), inverseBind: boneInverses.flatMap((inverse) => bind.multiplyMatrices(inverse, mesh.bindMatrix).toArray()) }
}

export class Rigs {
  batches: FrameBatch[] = []
  private core: Core
  private puppets: Puppet[] = []
  private creatures: Creature[] = []
  private clips = new Map<SpeciesId, number>()

  constructor(core: Core) {
    this.core = core
  }

  /** Nhận đàn mới, đàn cũ phải trả trước bằng release */
  take(creatures: Creature[]) {
    this.creatures = creatures
    for (const creature of creatures) {
      const rig = creature.giveRig()
      if (rig) this.puppets.push(this.add(creature.species, rig))
    }
  }

  /** Trả hình về cho con vật, để dọn bộ nhớ hoặc chuyển sang cảnh khác */
  release() {
    this.creatures.forEach((creature) => creature.takeRigBack())
    this.creatures = []
    this.puppets = []
    this.batches = []
    this.core.forgetActors()
  }

  private add(species: SpeciesId, rig: Rig): Puppet {
    const { core } = this
    const nodes = [rig.object]
    rig.body.forEach((part) => part.traverse((node) => nodes.push(node)))
    const parentOf = (node: THREE.Object3D) => (rig.body.includes(node) ? 0 : nodes.indexOf(node.parent!))
    const root = core.addNodes(nodes.map((node, i) => ({
      parent: i === 0 ? -1 : parentOf(node), translation: node.position.toArray(), rotation: node.quaternion.toArray(), scale: node.scale.toArray(),
    })))
    const idOf = (node: THREE.Object3D) => root + nodes.indexOf(node)

    const clips = this.clips.get(species) ?? core.addRig(rig.clips.map((clip) => readClip(clip, nodes)))
    this.clips.set(species, clips)
    const animator = core.addAnimator(clips, root)
    const { clip } = rig.pace()
    core.play(animator, clip, { fade: 0 })
    core.setTime(animator, rig.time)

    const meshes = nodes.filter(isMesh)
    const parts = meshes.map((mesh) => {
      // mỗi lưới một lô riêng vì game bật tắt đổ bóng theo từng con
      const batch = core.addModel({ levels: 1, castsShadow: true, center: [0, 0, 0], radius: 1, near: Infinity, middle: Infinity, reach: Infinity })
      this.batches.push({ batch, levels: [[mesh]], shadow: 'list' })
      return core.addPart(batch, idOf(mesh), readSkin(mesh, idOf))
    })
    core.addActor(animator, root, parts[0], parts.length, clip)
    return { ...rig, skins: meshes.map((mesh) => ({ mesh, parent: isMesh(mesh.parent) ? mesh.parent : null })), feet: rig.feetBones.map((bone) => [bone, idOf(bone)]) }
  }

  /** Ghi chỗ đứng, clip, nhịp và lưới đang hiện của cả đàn */
  write() {
    const rows = this.core.actorRows(this.puppets.length)
    this.puppets.forEach(({ object, skins, pace }, i) => {
      const at = i * ACTOR_ROW
      const { clip, speed } = pace()
      let shown = 0
      if (object.visible) skins.forEach(({ mesh, parent }, k) => (shown |= Number(mesh.visible && (!parent || parent.visible)) << k))
      object.position.toArray(rows, at)
      object.quaternion.toArray(rows, at + 3)
      object.scale.toArray(rows, at + 7)
      rows.set([speed, clip, shown], at + 10)
    })
  }

  /** Chép chỗ bàn chân Rust vừa tính, vệt bóng dưới chân ở khung sau cần tới. first: ô f32 đầu của mảng world */
  readFeet(numbers: Float32Array, first: number) {
    for (const { feet } of this.puppets) for (const [bone, node] of feet) bone.matrixWorld.fromArray(numbers, first + node * 16)
  }
}
