import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { Quality } from '../game/types'
import { seeded } from '../world/noise'
import { buildCells, solid, swaying, type Cell, type Detail } from '../world/scatter'
import type { Site } from '../world/terrain'

type Spot = { kind: string; x: number; z: number; size: number; yaw?: number; lift?: number; tint?: string; lean?: [number, number] }

// Bố cục đặt tay. Nhìn từ người chơi, x dương ở bên trái màn hình.
// Màu: nền trung tính, mỗi vùng mắt chỉ một điểm màu mạnh để tôm vẫn là nhân vật chính.
const SPOTS: Spot[] = [
  // khung bên trái, gần mắt
  { kind: 'staghorn', x: 1.42, z: -0.92, size: 0.85, yaw: 0.4, tint: '#c99a62' },
  { kind: 'staghorn', x: 1.75, z: -0.5, size: 1.0, yaw: 2.1, tint: '#b98a58' },
  { kind: 'staghorn', x: 1.2, z: -0.62, size: 0.5, yaw: 4.0, tint: '#d8b078' },
  { kind: 'tube_sponge', x: 1.02, z: -0.3, size: 0.55, yaw: 1.0, tint: '#b06fc4' },
  { kind: 'brain_coral', x: 2.2, z: -1.0, size: 0.5, yaw: 0.2, tint: '#a98a5c' },
  // bên phải: quạt biển đỏ làm điểm màu, san hô mềm dưới chân
  { kind: 'sea_fan', x: -1.42, z: -0.12, size: 0.95, yaw: 0.35, tint: '#c2452f' },
  { kind: 'sea_fan', x: -1.72, z: 0.25, size: 0.7, yaw: -0.3, tint: '#8d3f8c' },
  { kind: 'soft_coral', x: -1.2, z: -0.5, size: 0.5, yaw: 2.0, tint: '#d99aa8' },
  { kind: 'brain_coral', x: -1.75, z: -0.72, size: 0.42, yaw: 1.2, tint: '#9c8fb0' },
  { kind: 'staghorn', x: -2.1, z: -0.2, size: 0.8, yaw: 1.2, tint: '#a5a06c' },
  // trên mái hang
  { kind: 'table_coral', x: 0.35, z: 0.55, size: 0.62, yaw: 0.8, lift: 1.05, tint: '#b7ad72' },
  { kind: 'staghorn', x: -0.5, z: 0.62, size: 0.5, yaw: 2.6, lift: 1.0, tint: '#c98f7c' },
  { kind: 'soft_coral', x: -0.15, z: 0.25, size: 0.38, yaw: 0.5, lift: 0.98, tint: '#c9b77a' },
  { kind: 'soft_coral', x: 0.72, z: 0.3, size: 0.42, yaw: 3.5, lift: 0.92, tint: '#b98fc0' },
]

const KINDS = ['staghorn', 'table_coral', 'brain_coral', 'sea_fan', 'tube_sponge', 'soft_coral']
const SOFT = ['sea_fan', 'tube_sponge', 'soft_coral']
const BACK_TINTS = ['#c9a06a', '#a98a5c', '#9c8fb0', '#b7ad72', '#c98f7c', '#8fa08a']
const DETAIL: Record<Quality, Detail> = {
  low: { near: 2.5, middle: 9, reach: 40 },
  medium: { near: 4, middle: 12, reach: 50 },
  high: { near: 6, middle: 18, reach: 60 },
}

/** Rạn phía sau: gò đá có san hô bám, mờ dần vào nước */
function backReef(random: () => number) {
  const spots: Spot[] = []
  const stones: Spot[] = []
  for (let i = 0; i < 34; i++) {
    const side = random() < 0.5 ? -1 : 1
    const x = side * (1.8 + random() * 9)
    const z = 1.2 + random() * 13
    const size = 0.7 + random() * 1.9
    stones.push({ kind: 'boulder', x, z, size, yaw: random() * 6.28 })
    const colonies = 2 + Math.floor(random() * 4)
    for (let k = 0; k < colonies; k++) {
      const angle = random() * 6.28
      const away = size * (0.2 + random() * 0.6)
      const kind = KINDS[Math.floor(random() ** 1.6 * KINDS.length)]
      spots.push({
        kind,
        x: x + Math.cos(angle) * away,
        z: z + Math.sin(angle) * away,
        size: 0.5 + random() * 0.8,
        yaw: random() * 6.28,
        lift: Math.max(0, 0.42 * size * (1 - away / size) - 0.08),
        tint: BACK_TINTS[Math.floor(random() * BACK_TINTS.length)],
      })
    }
  }
  return { spots, stones }
}

/** Sỏi và mảnh san hô gãy dồn vào chân đá, thưa dần ra bãi cát */
function rubble(random: () => number) {
  const list: Spot[] = []
  while (list.length < 230) {
    const x = (random() - 0.5) * 5
    const z = -1.9 + random() * 2.6
    const wall = Math.abs(Math.abs(x) - 0.75)
    const lane = Math.abs(x) < 0.32 && z < 0.5
    if (random() > Math.exp(-wall * 2.2) || (lane && random() < 0.85)) continue
    const branch = random() < 0.35
    list.push({
      kind: branch ? 'branch' : 'boulder',
      x,
      z,
      size: branch ? 0.05 + random() * 0.07 : 0.015 + random() ** 2.5 * 0.13,
      yaw: random() * 6.28,
      lean: branch ? [1.45, random() * 0.4] : [random() * 0.5, random() * 0.5],
    })
  }
  return list
}

const lighten = (hex: string) => {
  const color = new THREE.Color(hex)
  return color.multiplyScalar(1 / Math.max(color.r, color.g, color.b)).lerp(new THREE.Color(1, 1, 1), 0.12).multiplyScalar(1.7)
}

function matrixOf(site: Site, { x, z, size, yaw = 0, lift = 0, lean = [0, 0] }: Spot, sink: number) {
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(lean[0], yaw, lean[1], 'YXZ'))
  return new THREE.Matrix4().compose(new THREE.Vector3(x, site.height(x, z) + lift - sink * size, z), turn, new THREE.Vector3(size, size, size))
}

const BOULDER_WIDTH = 1.37

async function loadBoulder() {
  const [near, mid, far] = await Promise.all(['env/rock/rock_boulder_05_lod0.glb', 'env/rock/rock_boulder_05_lod1.glb', 'env/reef_far.glb'].map(loadOptional))
  const root = new THREE.Group()
  near!.scene.name = 'boulder'
  mid!.scene.name = 'boulder_lod1'
  root.add(near!.scene, mid!.scene)
  const source = far?.scene.getObjectByName('boulder_lod2') as THREE.Mesh | undefined
  let material: THREE.Material | undefined
  near!.scene.traverse((node) => (material ??= (node as THREE.Mesh).material as THREE.Material | undefined))
  if (source) {
    const mesh = new THREE.Mesh(source.geometry, material)
    mesh.name = 'boulder_lod2'
    root.add(mesh)
  }
  return root
}

export async function createDressing(site: Site, quality: Quality): Promise<Cell[]> {
  const random = seeded(7)
  const detail = DETAIL[quality]
  const [boulder, ...corals] = await Promise.all([loadBoulder(), ...KINDS.map((kind) => loadOptional(`env/coral/${kind}.glb`))])
  const back = backReef(random)
  const bits = rubble(random)
  const spots = [...SPOTS, ...back.spots]
  const stoneSize = (spot: Spot) => ({ ...spot, size: spot.size / BOULDER_WIDTH })
  const cells = buildCells(boulder, 'boulder', back.stones.map((spot) => matrixOf(site, stoneSize(spot), 0.2)), solid, undefined, detail)
  const pebbles = bits.filter(({ kind }) => kind === 'boulder').map((spot) => matrixOf(site, stoneSize(spot), 0.12))
  cells.push(...buildCells(boulder, 'boulder', pebbles, solid, undefined, { near: 0, middle: 9, reach: 90 }))
  const branches = bits.filter(({ kind }) => kind === 'branch').map((spot) => matrixOf(site, spot, 0))
  cells.push(...buildCells(corals[0]!.scene, 'staghorn', branches, solid, undefined, { near: 0, middle: 90, reach: 90, shadow: false }))
  KINDS.forEach((kind, i) => {
    const mine = spots.filter((spot) => spot.kind === kind)
    const prepare = SOFT.includes(kind) ? swaying(0.05, '_sway', `hero-${kind}`) : solid
    // mỗi màu một nhóm vì buildCells nhận bảng màu chung
    for (const tint of new Set(mine.map((spot) => spot.tint!))) {
      const matrices = mine.filter((spot) => spot.tint === tint).map((spot) => matrixOf(site, spot, 0.04))
      cells.push(...buildCells(corals[i]!.scene, kind, matrices, prepare, random, { ...detail, palette: [lighten(tint)] }))
    }
  })
  return cells
}
