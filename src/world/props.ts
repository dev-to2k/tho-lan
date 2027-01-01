import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { Obstacle } from '../engine/player'
import type { Solids } from '../engine/solids'
import { underwater } from '../engine/water'
import { getState } from '../game/store'
import { perchMatrix } from '../hero/growth'
import { createDrifts, type Drift } from './drifts'
import { loadCoral, loadSet } from './reefModels'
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
  /** nghiêng thêm để một góc lún vào cát, radian */
  tilt?: number
  /** các quả cầu chặn người lặn, tọa độ trong model: x, y, z, bán kính */
  solids?: [number, number, number, number][]
  /** cát đùn quanh chân, tọa độ trong model: x, z, bán kính, độ cao */
  drifts?: Drift[]
}

// Mạn và sườn thuyền, lấy từ lưới của model; lòng thuyền để trống cho thợ lặn bơi vào
const WRECK_SOLIDS: [number, number, number, number][] = [
  [-0.9, 0.6, -2.1, 0.4], [-1, 0.3, -1.2, 0.4], [-1, 0.4, 2.1, 0.4], [-0.3, 0.4, -3, 0.4], [-0.6, 0.3, -2.2, 0.4],
  [-0.2, 0.4, 1.4, 0.4], [-0.4, 0.2, 2.2, 0.4], [-0.4, 0.3, 2.9, 0.4], [-0.3, 0.9, -3.6, 0.4], [-0.3, 0.9, -3.1, 0.4],
  [0.1, 0.4, -2.8, 0.4], [0.3, 0.4, -2.1, 0.4], [0.5, 0.4, -1.3, 0.4], [0.5, 0.4, -0.5, 0.4], [0.5, 0.4, 0.4, 0.4],
  [0.4, 0.4, 1.2, 0.4], [0.3, 0.4, 2.1, 0.4], [0.2, 0.5, 2.8, 0.4], [0.3, 0.9, -2.1, 0.4], [0.6, 0.9, -1.3, 0.4],
  [0.7, 0.9, -0.4, 0.4], [0.7, 1, 0.4, 0.4], [0.6, 0.9, 1.2, 0.4], [0.3, 1.1, 2.9, 0.4],
]

/** Nằm ngay dưới thuyền, phải có từ đầu. Các file còn lại cách chỗ xuống nước khoảng 8 mét trở lên */
const NEAR_FILES = ['trash', 'flipflop']
/** Máy quay xuống dưới mức này (mét) thì mới tải các file ở xa. Màn đầu không tính dù máy quay cũng lướt dưới nước */
const FAR_LOAD_Y = -0.8

const WRECK_DRIFTS: Drift[] = [
  [0.8, -1.9, 0.75, 0.24], [0.9, -0.9, 1.1, 0.32], [0.85, 0.4, 1.1, 0.3], [0.7, 1.8, 1, 0.28], [0.3, 3, 0.9, 0.22],
  [-0.7, -2.6, 0.9, 0.22], [-0.9, -1.2, 0.8, 0.2], [-0.9, 2.4, 0.8, 0.2],
]

/** San hô và hải miên bám trên xác thuyền: điểm bám và hướng mặt gỗ trong model, cỡ */
const WRECK_GROWTH: { kind: string; tint?: string; perches: { at: [number, number, number]; facing: [number, number, number]; size: number }[] }[] = [
  { kind: 'plate_coral', tint: '#d08a4a', perches: [
    { at: [-0.2, 1, -3.3], facing: [0, 1, 0], size: 0.5 }, { at: [-1, 0.75, 2.8], facing: [-0.9, 0.3, 0.2], size: 0.68 }, { at: [0.72, 0.85, 0.3], facing: [1, 0.2, 0], size: 0.54 },
  ] },
  { kind: 'brain_coral', tint: '#c9a860', perches: [
    { at: [0.54, 0.4, -1.4], facing: [0.92, 0, -0.2], size: 0.37 }, { at: [-0.95, 0.5, -1.5], facing: [-0.84, 0, -0.25], size: 0.34 }, { at: [0.5, 0.6, 2.2], facing: [0.92, 0, 0.19], size: 0.31 },
  ] },
  { kind: 'tube_sponge', tint: '#e0a038', perches: [
    { at: [0.72, 0.95, -0.8], facing: [1, 0.3, 0], size: 0.61 }, { at: [0.35, 1.05, -2.1], facing: [0.94, 0.2, -0.28], size: 0.51 }, { at: [-1.15, 0.75, 2], facing: [-0.94, 0.2, 0.15], size: 0.51 },
  ] },
  { kind: 'hai_mien_cam_a', perches: [
    { at: [0.62, 0.4, -0.5], facing: [0.91, -0.42, 0], size: 5.1 }, { at: [0.5, 0.4, 1.3], facing: [0.8, -0.59, 0.1], size: 4.42 }, { at: [0.66, 0.6, 0.9], facing: [0.96, -0.25, 0], size: 3.4 },
    { at: [-0.6, 0.35, -2.3], facing: [-0.75, -0.6, -0.3], size: 4.76 }, { at: [-0.45, 0.6, -3], facing: [-0.79, -0.52, -0.33], size: 3.74 },
  ] },
  { kind: 'giun_quat', perches: [
    { at: [0.7, 1, 0.6], facing: [0.97, 0.22, 0], size: 3.4 }, { at: [0.06, 0.9, -3], facing: [0.94, 0.03, -0.34], size: 3.06 }, { at: [-0.9, 0.68, -2.2], facing: [-0.9, 0, -0.29], size: 3.4 },
  ] },
]

/** Cá mắc trong lưới ma: vị trí trong model lưới, hướng đầu, nghiêng, chúc đầu, dài bao nhiêu mét */
const CAUGHT_FISH = [
  { at: [-0.5, 0.55, 0.62], turn: [0.5, 1.9, 1.1], size: 0.32 },
  { at: [0.04, 0.78, -0.12], turn: [-0.7, 0.4, 0.8], size: 0.28 },
  { at: [-0.9, 0.3, 0.45], turn: [0.2, -1.2, 1.5], size: 0.26 },
] as const

const PROPS: Prop[] = [
  { file: 'trash', name: 'can', sink: 0.012, spots: [[0.9, 5.1, 3.9], [5.2, 2.6, 2.1], [9, 17.3, 4], [12.2, 9.8, 5.2], [-9.2, 3.6, 3.3]], drifts: [[-0.01, 0.06, 0.12, 0.026]] },
  { file: 'trash', name: 'bottle', sink: 0.02, tilt: 0.08, spots: [[2.7, 3.3, 1.2], [-12.4, 19.9, 3], [8.2, 16.6, 0.3]], drifts: [[-0.05, 0.1, 0.1, 0.022]] },
  { file: 'flipflop', name: 'flipflop', sink: 0.016, tilt: 0.13, spots: [[-0.2, 4.1, 0.8], [13.6, 5.6, 2.6]], drifts: [[-0.12, 0, 0.15, 0.022]] },
  { file: 'trap', name: 'trap', sink: 0.07, tilt: 0.09, spots: [[-7, 3.2, 0.7]], solids: [[0, 0.25, 0, 0.42]], drifts: [[-0.3, 0.05, 0.5, 0.1], [0.1, -0.3, 0.35, 0.06]] },
  { file: 'anchor', name: 'anchor', sink: 0.05, scale: 1.5, spots: [[13.3, 7.2, -2]], solids: [[0, 0.1, 0, 0.3], [0.2, 0.5, 0.12, 0.18], [0.42, 1, 0.25, 0.3]], drifts: [[0, 0, 0.35, 0.09], [0.38, 0, 0.3, 0.1], [0.9, 0.2, 0.3, 0.04]] },
  { file: 'ghost_net', name: 'ghost_net', sink: 0.03, spots: [[-2, 23.6, 0.2]], drifts: [[-1.2, 0.2, 0.6, 0.08], [0, 0.5, 0.7, 0.1], [1.2, 0.3, 0.6, 0.08], [0.4, 1.6, 0.7, 0.07]] },
  { file: 'wreck_boat', name: 'wreck_boat', sink: 0.18, spots: [[-14.5, 17.6, -1.4]], solids: WRECK_SOLIDS, drifts: WRECK_DRIFTS },
  { file: 'watch', name: 'watch', sink: 0.007, tilt: 0.1, spots: [[-11.6, 18.8, 1.1]], drifts: [[-0.03, 0.03, 0.09, 0.01]] },
]

// vật nhỏ như lon nước phải còn thấy từ vài mét nên tầm nhìn tính rộng hơn đá và san hô
const DETAIL: Detail = { near: 6, middle: 14, reach: 120 }
const GROWTH_DETAIL: Detail = { near: 4, middle: 12, reach: 60 }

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

/** Chai nhựa: giữa thân trong, viền và chỗ đóng rêu thì đục */
const plastic = (material: THREE.MeshStandardMaterial) => {
  material.transparent = true
  return underwater(material, {
    key: 'plastic',
    patch: (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `float plasticRim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 1.6);
        float grime = 1.0 - smoothstep(0.1, 0.3, diffuseColor.r);
        float cap = smoothstep(0.05, 0.15, diffuseColor.b - diffuseColor.r);
        diffuseColor.a = clamp(0.26 + plasticRim * 0.8 + grime * 0.6 + cap, 0.0, 1.0);
        outgoingLight *= mix(vec3(0.72, 1.0, 1.08) + plasticRim * 1.8, vec3(0.5), cap);
        #include <opaque_fragment>`,
      )
    },
  })
}

/** Đồng hồ là manh mối của truyện: viền kim loại sáng, lóe nhẹ mỗi bốn giây để mắt bắt được từ xa */
const glinting = (material: THREE.MeshStandardMaterial) =>
  underwater(material, {
    key: 'glint',
    patch: (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        /* glsl */ `float glint = pow(max(sin(uTime * 1.57), 0.0), 20.0);
        float metalRim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0);
        outgoingLight = outgoingLight * (1.25 + metalRim) + vec3(1.0, 0.95, 0.8) * glint * 1.6;
        #include <opaque_fragment>`,
      )
    },
  })

function prepare(material: THREE.MeshStandardMaterial) {
  if (material.alphaTest > 0) return netting(material)
  if (material.name === 'bottle') return plastic(material)
  if (material.name === 'watch') return glinting(material)
  return solid(material)
}

const matricesOf = (site: Site, { spots, sink, scale = 1, tilt = 0 }: Prop) =>
  spots.map(([x, z, yaw]) => groundMatrix(site, x, z, scale, yaw, sink, 1).multiply(new THREE.Matrix4().makeRotationZ(tilt)))

const obstaclesOf = (site: Site, prop: Prop): Obstacle[] =>
  matricesOf(site, prop).flatMap((matrix) =>
    (prop.solids ?? []).map(([x, y, z, radius]) => ({ center: new THREE.Vector3(x, y, z).applyMatrix4(matrix), radius: radius * (prop.scale ?? 1) })),
  )

/** buildCells tìm bản xa theo tên <name>_lod1, còn file xuất từ Blender ghi <name>_LOD1 */
export function renameLevels(root: THREE.Object3D) {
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

/** Dùng chung model với san hô của rạn nên không tải thêm */
async function loadGrowth(site: Site) {
  const [boat] = matricesOf(site, PROPS.find(({ name }) => name === 'wreck_boat')!)
  const crusts = await loadSet('hero/vat-bam.glb')
  const cells = await Promise.all(
    WRECK_GROWTH.map(async ({ kind, tint, perches }) => {
      const root = tint ? await loadCoral(kind) : crusts
      const matrices = perches.map(({ at, facing, size }, i) =>
        boat.clone().multiply(perchMatrix({ point: new THREE.Vector3(...at), normal: new THREE.Vector3(...facing).normalize() }, size, i * 2.1, tint ? 0.55 : 1)),
      )
      const colors = tint ? perches.map(() => new THREE.Color(tint).multiplyScalar(2)) : undefined
      return buildCells(root, kind, matrices, solid, colors, GROWTH_DETAIL)
    }),
  )
  return cells.flat()
}

async function loadCaughtFish(site: Site) {
  const [net] = matricesOf(site, PROPS.find(({ name }) => name === 'ghost_net')!)
  const gltf = await loadOptional('creatures/sergeant_major.glb')
  if (!gltf) return []
  const matrices = CAUGHT_FISH.map(({ at, turn, size }) =>
    net.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(turn[0], turn[1], turn[2], 'YXZ')), new THREE.Vector3(size, size, size))),
  )
  return buildCells(gltf.scene, 'sergeant_major', matrices, solid, undefined, DETAIL)
}

/** gather: nhận bớt cây cùng loài với khối rạn để vẽ chung một lượt.
 *  Hiện dần sau khi cảnh chính đã xong, để không làm lâu lần tải đầu. Vật ở xa chờ tới lúc đã lặn xuống */
export function createProps(site: Site, gather: (cells: Cell[]) => void) {
  const group = new THREE.Group()
  const cells: Cell[] = []
  const show = (loaded: Cell[]) => {
    loaded.forEach(({ near, far }) => group.add(...[near, far].filter((part) => part !== null)))
    cells.push(...loaded)
  }
  const mounds = createDrifts(site, PROPS.flatMap((prop) => matricesOf(site, prop).map((matrix) => ({ matrix, scale: prop.scale ?? 1, drifts: prop.drifts ?? [] }))))
  const growth = loadGrowth(site)
  const files = [...new Set(PROPS.map((prop) => prop.file))]
  let solids: Solids | null = null
  let farRequested = false
  /** Vật nào hiện ra thì chạm được ngay vật đó */
  const loadFiles = async (names: string[], into: Solids) => {
    for (const file of names) {
      const loaded = await loadCells(site, file)
      show(loaded)
      into.add(loaded.flatMap((cell) => cell.solids))
    }
  }
  const loadFar = async (into: Solids) => {
    if (farRequested) return
    farRequested = true
    await loadFiles(files.filter((file) => !NEAR_FILES.includes(file)), into)
    const wreckGrowth = await growth
    gather(wreckGrowth)
    show(wreckGrowth)
    show(await loadCaughtFish(site))
  }
  return {
    group,
    mounds,
    obstacles: PROPS.flatMap((prop) => obstaclesOf(site, prop)),
    load(into: Solids) {
      solids = into
      return loadFiles(NEAR_FILES, into)
    },
    update(camera: THREE.Vector3) {
      if (solids && camera.y < FAR_LOAD_Y && getState().phase !== 'title') void loadFar(solids)
      showCells(cells, camera)
    },
  }
}
