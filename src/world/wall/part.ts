import type * as THREE from 'three'
import type { Obstacle } from '../../engine/player'
import type { Cell } from '../scatter'

/** Một lớp của cảnh vách: đá, san hô hoặc hang. wall.ts ráp các lớp lại */
export interface WallPart {
  /** Vật lặp nhiều, có bản gần và bản xa */
  cells: Cell[]
  /** Vật đơn lẻ, luôn hiện */
  objects: THREE.Object3D[]
  obstacles: Obstacle[]
}
