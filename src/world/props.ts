import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { Obstacle } from '../engine/player'
import { underwater } from '../engine/water'
import { buildCells, groundMatrix, showCells, solid, type Cell, type Detail } from './scatter'
import type { Site } from './terrain'

/** Đồ vật nằm dưới đáy Bãi Rạn, dựng bằng Blender trong tools/seabed */
interface Prop {
  file: string
  /** tên node trong file, không kèm _LOD0 */
  name: string
  /** x, z, góc xoay */
  spots: [number, number, number][]
  /** phần chìm xuống cát, mét */
  sink: number
  /** phóng to so với model, không ghi là 1 */
  scale?: number
  /** các quả cầu chặn người lặn, tọa độ trong model: x, y, z, bán kính */
  solids?: [number, number, number, number][]
}

// Mạn và sườn thuyền, lấy từ lưới của model; lòng thuyền để trống cho thợ lặn bơi vào
const WRECK_SOLIDS: [number, number, number, number][] = [
  [-0.9, 0.6, -2.1, 0.4], [-1, 0.3, -1.2, 0.4], [-1, 0.4, 2.1, 0.4], [-0.3, 0.4, -3, 0.4], [-0.6, 0.3, -2.2, 0.4],
  [-0.2, 0.4, 1.4, 0.4], [-0.4, 0.2, 2.2, 0.4], [-0.4, 0.3, 2.9, 0.4], [-0.3, 0.9, -3.6, 0.4], [-0.3, 0.9, -3.1, 0.4],
  [0.1, 0.4, -2.8, 0.4], [0.3, 0.4, -2.1, 0.4], [0.5, 0.4, -1.3, 0.4], [0.5, 0.4, -0.5, 0.4], [0.5, 0.4, 0.4, 0.4],
  [0.4, 0.4, 1.2, 0.4], [0.3, 0.4, 2.1, 0.4], [0.2, 0.5, 2.8, 0.4], [0.3, 0.9, -2.1, 0.4], [0.6, 0.9, -1.3, 0.4],
  [0.7, 0.9, -0.4, 0.4], [0.7, 1, 0.4, 0.4], [0.6, 0.9, 1.2, 0.4], [0.3, 1.1, 2.9, 0.4],
]

const PROPS: Prop[] = [
  { file: 'trash', name: 'can', sink: 0.012, spots: [[0.9, 5.1, 0.6], [5.2, 2.6, 2.1], [9, 17.3, 4], [12.2, 9.8, 5.2], [-9.2, 3.6, 3.3]] },
  { file: 'trash', name: 'bottle', sink: 0.012, spots: [[2.7, 3.3, 1.2], [-12.4, 19.9, 3], [8.2, 16.6, 0.3]] },
  { file: 'flipflop', name: 'flipflop', sink: 0.008, spots: [[-0.2, 4.1, 0.8], [13.6, 5.6, 2.6]] },
  { file: 'trap', name: 'trap', sink: 0.05, spots: [[-7, 3.2, 0.7]], solids: [[0, 0.25, 0, 0.42]] },
  { file: 'anchor', name: 'anchor', sink: 0.08, scale: 1.7, spots: [[13.3, 7.2, 2.4]], solids: [[0, 0.1, 0.1, 0.4], [0.8, 0.1, 0.1, 0.25], [1.6, 0.1, 0.1, 0.3]] },
  { file: 'ghost_net', name: 'ghost_net', sink: 0.03, spots: [[-2, 23.6, 0.2]] },
  { file: 'wreck_boat', name: 'wreck_boat', sink: 0.18, spots: [[-14.5, 17.6, -1.4]], solids: WRECK_SOLIDS },
  { file: 'watch', name: 'watch', sink: 0.004, spots: [[-11.6, 18.8, 1.1]] },
]

// vật nhỏ như lon nước phải còn thấy từ vài mét nên tầm nhìn tính rộng hơn đá và san hô
const DETAIL: Detail = { near: 6, middle: 14, reach: 120 }

/** Sợi lưới mảnh: ở xa, alpha bị trung bình với lỗ lưới rồi rớt dưới ngưỡng cắt, nên nâng lên theo mức mip */
const netting = (material: THREE.MeshStandardMaterial) =>
  underwater(material, {
    key: 'net',
    patch: (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <alphatest_fragment>',
        /* glsl */ `vec2 netTexel = vMapUv * vec2(textureSize(map, 0));
        float netMip = 0.5 * log2(max(dot(dFdx(netTexel), dFdx(netTexel)), dot(dFdy(netTexel), dFdy(netTexel))));
        diffuseColor.a *= 1.0 + max(netMip, 0.0) * 0.35;
        #include <alphatest_fragment>`,
      )
    },
  })

const prepare = (material: THREE.MeshStandardMaterial) => (material.alphaTest > 0 ? netting(material) : solid(material))

const matricesOf = (site: Site, { spots, sink, scale = 1 }: Prop) => spots.map(([x, z, yaw]) => groundMatrix(site, x, z, scale, yaw, sink, 1))

const obstaclesOf = (site: Site, prop: Prop): Obstacle[] =>
  matricesOf(site, prop).flatMap((matrix) =>
    (prop.solids ?? []).map(([x, y, z, radius]) => ({ center: new THREE.Vector3(x, y, z).applyMatrix4(matrix), radius: radius * (prop.scale ?? 1) })),
  )

/** buildCells tìm bản xa theo tên <name>_lod1, còn file xuất từ Blender ghi <name>_LOD1 */
function renameLevels(root: THREE.Object3D) {
  root.traverse((node) => {
    node.name = node.name.replace(/_LOD0$/, '').replace(/_LOD(\d)$/, '_lod$1')
  })
}

async function loadCells(site: Site, file: string) {
  const gltf = await loadOptional(`seabed/${file}.glb`)
  if (!gltf) return []
  renameLevels(gltf.scene)
  return PROPS.filter((prop) => prop.file === file).flatMap((prop) => buildCells(gltf.scene, prop.name, matricesOf(site, prop), prepare, undefined, DETAIL))
}

/** Hiện dần sau khi cảnh chính đã xong, để không làm lâu lần tải đầu */
export function createProps(site: Site) {
  const group = new THREE.Group()
  const cells: Cell[] = []
  const load = async () => {
    for (const file of new Set(PROPS.map((prop) => prop.file))) {
      const loaded = await loadCells(site, file)
      loaded.forEach(({ near, far }) => group.add(...[near, far].filter((part) => part !== null)))
      cells.push(...loaded)
    }
  }
  return {
    group,
    obstacles: PROPS.flatMap((prop) => obstaclesOf(site, prop)),
    load,
    update: (camera: THREE.Vector3) => showCells(cells, camera),
  }
}
