// Engine riêng vẽ thẳng danh sách của lõi Rust, không chép qua InstancedMesh. Chỉ có trong bản dựng ENGINE=rieng.
import type * as THREE from 'three'
import { attachFrame, type CompatFrame, type FrameBatch, type FrameCore } from '../../engine/three-compat/frame.js'
import type { Creature } from '../world/creatures'
import { VIEW_MARGIN } from '../world/scatter'
import type { Core } from './core'
import { Rigs } from './rigs'

/** Ô của vùng FRAME trỏ tới ma trận world, xem rust/src/frame.rs */
const WORLDS = 4

interface OwnRenderer extends THREE.WebGLRenderer {
  engine: { frameSource: { collect(): void } | null }
}

/** Nửa bề rộng vùng bóng nằm sẵn trong hàng đầu ma trận nhìn từ mặt trời */
function createStep(core: Core): FrameCore['step'] {
  return (engine, { world, viewProjection }, time, dt) => {
    if (engine) {
      const { matrix } = engine.shadow
      core.setShadow(matrix, 1 / Math.hypot(matrix[0], matrix[4], matrix[8]))
    } else core.setShadow([], 0)
    return core.run(time, dt, [world[12], world[13], world[14]], viewProjection, VIEW_MARGIN)
  }
}

export class OwnEngineView {
  private renderer: OwnRenderer
  private group: THREE.Object3D
  private core: FrameCore
  private still: FrameBatch[]
  private rigs: Rigs
  private frame: CompatFrame

  /** still: rạn và cá, có từ lúc dựng cảnh tới lúc bỏ. group: nhánh của vùng lặn trong cảnh */
  constructor(renderer: THREE.WebGLRenderer, group: THREE.Object3D, core: Core, still: FrameBatch[]) {
    this.renderer = renderer as OwnRenderer
    this.group = group
    this.core = { memory: core.memory, step: createStep(core) }
    this.still = still
    this.rigs = new Rigs(core)
    this.frame = this.attach()
  }

  /** Chưa vẽ gì cho tới lần update kế tiếp: lúc đổi mức đồ họa thì cảnh cũ vẫn đang hiện */
  private attach() {
    const { engine } = this.renderer
    engine.frameSource = null
    const frame = attachFrame(this.renderer, this.core, [...this.still, ...this.rigs.batches])
    engine.frameSource = null
    return frame
  }

  /** Engine gọi giữa lúc vẽ. Lên bến hay vùng này đã bỏ thì không có gì của nó */
  collect() {
    if (!this.group.visible || !this.group.parent) return
    this.rigs.write()
    this.frame.collect()
    this.rigs.readFeet(this.frame.view.f32, this.frame.view.start(WORLDS))
  }

  update(time: number, dt: number) {
    this.renderer.engine.frameSource = this
    this.frame.tick(time, dt)
  }

  takeCreatures(creatures: Creature[]) {
    this.rigs.take(creatures)
    const meshes = this.rigs.batches.flatMap(({ levels }) => levels.flat())
    const shown = meshes.map((mesh) => mesh.visible)
    this.frame.detach()
    this.frame = this.attach()
    // attachFrame ẩn mọi lưới để khỏi vẽ hai lần; lưới con vật đã rời cảnh nên visible vẫn là ý của game
    meshes.forEach((mesh, i) => (mesh.visible = shown[i]))
  }

  releaseCreatures() {
    this.rigs.release()
    this.frame.detach()
    this.frame = this.attach()
  }

  dispose() {
    this.rigs.release()
    this.frame.detach()
  }
}
