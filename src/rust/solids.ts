// Va chạm của lõi Rust, cùng cách gọi với Solids. Luật nằm ở rust/src/solids.rs.
import type * as THREE from 'three'
import { readCorners, Solids, type SolidSource } from '../engine/solids.ts'
import type { Core } from './core'

/** Các vật quanh chỗ vừa hỏi: lõi chỉ nhớ lần hỏi gần nhất */
class NearSolids extends Solids {
  private core: Core

  constructor(core: Core) {
    super()
    this.core = core
  }

  override clearance({ x, y, z }: THREE.Vector3, limit: number) {
    return this.core.solidClearance(x, y, z, limit, true)
  }
}

export class RustSolids extends Solids {
  private core: Core
  private near: NearSolids
  private shapes = new Map<THREE.BufferGeometry, number>()
  /** nhóm có lúc vắng mặt, mã nhóm là chỗ đứng trong mảng cộng một */
  private guests: (() => boolean)[] = []
  private sources: SolidSource[] = []

  constructor(core: Core) {
    super()
    this.core = core
    this.near = new NearSolids(core)
  }

  override add(sources: SolidSource[], isHere?: () => boolean) {
    const group = isHere ? this.guests.push(isHere) : 0
    this.sources.push(...sources)
    for (const { geometry, matrices } of sources) {
      const shape = this.shapes.get(geometry) ?? this.core.addSolidShape(readCorners(geometry))
      this.shapes.set(geometry, shape)
      this.core.addSolids(shape, group, Float64Array.from(matrices.flatMap(({ elements }) => elements)))
    }
  }

  private callGuests() {
    this.guests.forEach((isHere, i) => this.core.setSolidsHere(i + 1, isHere()))
  }

  override sketch() {
    const plain = new Solids()
    plain.add(this.sources)
    return plain.sketch()
  }

  override around({ x, y, z }: THREE.Vector3, reach: number) {
    this.callGuests()
    this.core.gatherSolids(x, y, z, reach)
    return this.near
  }

  override clearance({ x, y, z }: THREE.Vector3, limit: number) {
    return this.core.solidClearance(x, y, z, limit, false)
  }

  override push(position: THREE.Vector3, radius: number, velocity: THREE.Vector3) {
    this.callGuests()
    const body = this.core.solidBody()
    position.toArray(body)
    velocity.toArray(body, 3)
    this.core.pushSolids(radius)
    position.fromArray(body)
    velocity.fromArray(body, 3)
  }
}
