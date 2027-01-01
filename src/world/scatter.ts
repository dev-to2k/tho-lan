import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import { underwater, waterUniforms } from '../engine/water'
import type { Obstacle } from '../engine/player'
import type { Quality } from '../game/types'
import { seeded } from './noise'
import type { Site } from './terrain'

type Random = () => number

export interface DenSpot {
  x: number
  z: number
  yaw: number
}

const CORALS = ['brain_coral', 'staghorn', 'table_coral', 'sea_fan', 'tube_sponge', 'soft_coral']
// Bảng nhuộm của phòng đồ họa: cùng một khối mà mỗi bụi một màu
const TINTS = [[1.5, 1.15, 0.7], [1.25, 0.95, 1.15], [1.1, 1.3, 0.75], [1.7, 1.25, 0.95], [1.45, 1, 0.85], [1.2, 1.15, 1.1]]

const DENSITY: Record<Quality, number> = { low: 0.45, medium: 0.75, high: 1 }

const UP = new THREE.Vector3(0, 1, 0)
const normal = new THREE.Vector3()
const spin = new THREE.Quaternion()
const tilt = new THREE.Quaternion()

/** Đặt một vật lên đáy, nghiêng theo mặt đất một phần */
export function groundMatrix(site: Site, x: number, z: number, scale: number, yaw: number, sink: number, lean: number) {
  site.normal(x, z, normal)
  normal.lerp(UP, 1 - lean).normalize()
  tilt.setFromUnitVectors(UP, normal)
  spin.setFromAxisAngle(UP, yaw)
  return new THREE.Matrix4().compose(
    new THREE.Vector3(x, site.height(x, z) - sink, z),
    tilt.clone().multiply(spin),
    new THREE.Vector3(scale, scale, scale),
  )
}

/** Mọi mesh con của một node gộp về các InstancedMesh cùng ma trận */
function instanced(node: THREE.Object3D, matrices: THREE.Matrix4[], prepare: Prepare, colors?: THREE.Color[]) {
  const group = new THREE.Group()
  if (matrices.length === 0) return group
  node.updateWorldMatrix(true, true)
  node.traverse((child) => {
    const source = child as THREE.Mesh
    if (!source.isMesh) return
    const mesh = new THREE.InstancedMesh(source.geometry, prepare(source.material as THREE.MeshStandardMaterial), matrices.length)
    matrices.forEach((matrix, i) => mesh.setMatrixAt(i, matrix.clone().multiply(source.matrixWorld)))
    colors?.forEach((color, i) => mesh.setColorAt(i, color))
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.computeBoundingSphere()
    group.add(mesh)
  })
  return group
}

const CELL = 15
const NEAR_DISTANCE = 13
const FAR_DISTANCE = 44

/** Ô cảnh: gần thì bản đầy đủ, xa thì bản nhẹ, quá xa thì nước đã che hết */
export interface Cell {
  center: THREE.Vector3
  near: THREE.Group
  far: THREE.Group | null
}

type Prepare = (m: THREE.MeshStandardMaterial) => THREE.Material

export function buildCells(root: THREE.Object3D, name: string, matrices: THREE.Matrix4[], prepare: Prepare, tint?: Random): Cell[] {
  const node = root.getObjectByName(name)
  if (!node) return []
  const light = root.getObjectByName(`${name}_lod1`)
  const lists = new Map<string, THREE.Matrix4[]>()
  matrices.forEach((matrix) => {
    const key = `${Math.floor(matrix.elements[12] / CELL)},${Math.floor(matrix.elements[14] / CELL)}`
    lists.set(key, [...(lists.get(key) ?? []), matrix])
  })
  return [...lists.values()].map((list) => {
    const center = new THREE.Vector3()
    list.forEach((matrix) => center.add(new THREE.Vector3().setFromMatrixPosition(matrix)))
    center.divideScalar(list.length)
    const colors = tint && list.map(() => pickTint(tint))
    const near = instanced(node, list, prepare, colors)
    const far = light ? instanced(light, list, prepare, colors) : null
    far?.traverse((child) => (child.castShadow = false))
    return { center, near, far }
  })
}

function pickTint(random: Random) {
  const [r, g, b] = TINTS[Math.floor(random() * TINTS.length)]
  const shade = 0.8 + random() * 0.5
  return new THREE.Color(r * shade, g * shade, b * shade)
}

export function showCells(cells: Cell[], camera: THREE.Vector3) {
  for (const { center, near, far } of cells) {
    const distance = Math.hypot(center.x - camera.x, center.z - camera.z)
    const isNear = distance < NEAR_DISTANCE || !far
    near.visible = isNear && distance < FAR_DISTANCE
    if (far) far.visible = !isNear && distance < FAR_DISTANCE
  }
}

const prepared = new Map<THREE.Material, THREE.Material>()
/** Mỗi vật liệu gốc chỉ vá nước một lần */
function once(material: THREE.MeshStandardMaterial, make: () => THREE.Material) {
  if (!prepared.has(material)) prepared.set(material, make())
  return prepared.get(material)!
}

export const solid = (material: THREE.MeshStandardMaterial) => once(material, () => underwater(material))

/** Lá rong, san hô mềm: đung đưa theo sóng, COLOR.r là trọng số */
export function swaying(amount: number, weight: string, key: string) {
  return (material: THREE.MeshStandardMaterial) =>
    once(material, () => {
      material.side = THREE.DoubleSide
      if (material.transparent || material.alphaMap || material.alphaTest > 0) {
        material.transparent = false
        material.alphaTest = 0.4
      }
      return underwater(material, {
        key: `sway-${key}`,
        translucency: 0.55,
        patch: (shader) => {
          shader.uniforms.uTime = waterUniforms.uTime
          shader.vertexShader = shader.vertexShader
            .replace('#include <common>', `#include <common>\nuniform float uTime;${weight.includes('aSway') ? '\nattribute float aSway;' : ''}`)
            .replace(
              '#include <begin_vertex>',
              /* glsl */ `#include <begin_vertex>
              #ifdef USE_INSTANCING
                vec3 root = instanceMatrix[3].xyz;
              #else
                vec3 root = modelMatrix[3].xyz;
              #endif
              float sw = ${weight};
              float ph = dot(root.xz, vec2(0.35, 0.22));
              transformed.x += sw * ${amount.toFixed(3)} * (sin(uTime * 0.9 + ph + position.y * 0.5) + 0.35 * sin(uTime * 2.1 + ph * 3.0 + position.y * 1.7));
              transformed.z += sw * ${(amount * 0.7).toFixed(3)} * cos(uTime * 0.75 + ph * 1.3 + position.y * 0.6);`,
            )
        },
      })
    })
}

interface Spread {
  count: number
  radius: number
  accept: (x: number, z: number, mask: number) => boolean
}

function pickSpots(site: Site, random: Random, { count, radius, accept }: Spread, dens: DenSpot[]) {
  const spots: [number, number][] = []
  for (let tries = 0; spots.length < count && tries < count * 40; tries++) {
    const x = (random() * 2 - 1) * radius
    const z = -12 + random() * (radius + 24)
    const nearDen = dens.some((den) => Math.hypot(den.x - x, den.z - z) < 3.2)
    const underBoat = Math.hypot(x, z) < 4
    if (!nearDen && !underBoat && accept(x, z, site.mask(x, z))) spots.push([x, z])
  }
  return spots
}

const namedChildren = (root: THREE.Object3D, pattern: RegExp) => {
  const found: THREE.Object3D[] = []
  root.traverse((node) => {
    if (pattern.test(node.name)) found.push(node)
  })
  return found
}

export function obstacleFor(node: THREE.Object3D, matrix: THREE.Matrix4): Obstacle[] {
  const box = new THREE.Box3().setFromObject(node)
  const size = box.getSize(new THREE.Vector3())
  const scale = new THREE.Vector3().setFromMatrixScale(matrix).x
  const radius = Math.min(size.x, size.y, size.z) * 0.46
  const long = size.x > size.z ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1)
  const reach = Math.max(size.x, size.z) / 2 - radius
  const center = box.getCenter(new THREE.Vector3())
  // vật dẹt dài thì xếp vài quả cầu dọc trục dài
  const steps = Math.max(1, Math.min(4, Math.round(reach / radius) + 1))
  return Array.from({ length: steps }, (_, i) => {
    const t = steps === 1 ? 0 : (i / (steps - 1)) * 2 - 1
    return { center: center.clone().addScaledVector(long, t * reach).applyMatrix4(matrix), radius: radius * scale }
  })
}

export async function createScenery(site: Site, quality: Quality, dens: DenSpot[], cold: boolean) {
  const cells: Cell[] = []
  const group = new THREE.Group()
  const obstacles: Obstacle[] = []
  const random = seeded(cold ? 91 : 42)
  const density = DENSITY[quality]
  const [rocks, kelp] = await Promise.all([
    loadOptional('env/rocks.glb'),
    loadOptional('env/kelp.glb'),
  ])

  if (rocks) {
    const nodes = namedChildren(rocks.scene, /^rock_\d+$/)
    const perKind = Math.round((cold ? 9 : 13) * density)
    nodes.forEach((node) => {
      const spots = pickSpots(site, random, { count: perKind, radius: 58, accept: (_x, _z, m) => m > 0.3 || random() < 0.12 }, dens)
      const matrices = spots.map(([x, z]) => groundMatrix(site, x, z, 0.45 + random() ** 2 * 1.0, random() * 6.28, 0.12, 0.6))
      matrices.forEach((matrix) => obstacles.push(...obstacleFor(node, matrix)))
      cells.push(...buildCells(rocks.scene, node.name, matrices, solid))
    })
    const denNodes = namedChildren(rocks.scene, /^den_\d+$/)
    dens.forEach((den, i) => {
      if (denNodes.length === 0) return
      const node = denNodes[i % denNodes.length]
      const matrix = new THREE.Matrix4().makeRotationY(den.yaw).setPosition(den.x, site.height(den.x, den.z) - 0.03, den.z)
      group.add(instanced(node, [matrix], solid))
      // thân hang ở phía sau cửa
      const back = new THREE.Vector3(0, 0.55, -1.15).applyMatrix4(matrix)
      obstacles.push({ center: back, radius: 0.85 })
    })
  }

  if (!cold) {
    const nodes = await Promise.all(CORALS.map((name) => loadOptional(`env/coral/${name}.glb`)))
    CORALS.forEach((name, i) => {
      const node = nodes[i]?.scene.getObjectByName(name)
      if (!node) return
      const soft = name === 'sea_fan' || name === 'soft_coral'
      // san hô mọc thành cụm quanh một tâm
      const centers = pickSpots(site, random, { count: Math.round(62 * density), radius: 40, accept: (_x, _z, m) => m > 0.22 }, dens)
      const matrices = centers.flatMap(([cx, cz]) =>
        Array.from({ length: 2 + Math.floor(random() * 5) }, () => {
          const angle = random() * 6.28
          const away = random() * 1.5
          return groundMatrix(site, cx + Math.cos(angle) * away, cz + Math.sin(angle) * away, 0.55 + random() * 1.0, random() * 6.28, 0.03, 0.8)
        }),
      )
      const prepare = soft ? swaying(0.05, 'vColor.a', name) : solid
      cells.push(...buildCells(nodes[i]!.scene, name, matrices, prepare, random))
    })
  }

  if (kelp) {
    const tall = cold ? 0 : 46
    const plan: [string, number, number, (x: number, z: number, m: number) => boolean][] = [
      ['kelp_tall', tall, 0.35, (x, z) => z > 24 && Math.abs(x) > 6],
      ['kelp_short', cold ? 40 : 26, 0.14, (_x, z, m) => m > 0.35 && (cold || z > 26)],
      ['seagrass', cold ? 0 : 420, 0.07, (_x, _z, m) => m < 0.25],
    ]
    plan.forEach(([name, count, amount, accept]) => {
      const node = kelp.scene.getObjectByName(name)
      if (!node) return
      const spots = pickSpots(site, random, { count: Math.round(count * density), radius: 50, accept }, dens)
      const bounds = new THREE.Box3().setFromObject(node)
      const matrices = spots.map(([x, z]) => {
        // rong cao không được chọc thủng mặt nước
        const room = (-site.height(x, z) - 0.4) / bounds.max.y
        return groundMatrix(site, x, z, Math.min(0.7 + random() * 0.6, room), random() * 6.28, 0.03, 0.3)
      })
      const weight = `pow(clamp(position.y / ${bounds.max.y.toFixed(3)}, 0.0, 1.0), 1.3)`
      cells.push(...buildCells(kelp.scene, name, matrices, swaying(amount, weight, name)))
    })
  }
  cells.forEach(({ near, far }) => {
    group.add(near)
    if (far) group.add(far)
  })
  return { group, obstacles, update: (camera: THREE.Vector3) => showCells(cells, camera) }
}
