import * as THREE from 'three'
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js'
import { loadOptional, loadTexture } from '../engine/assets'
import type { Obstacle } from '../engine/player'
import { underwater, WATER_GLSL, waterUniforms } from '../engine/water'
import type { Quality } from '../game/types'
import type { Placement } from './creatures'
import { noise2, seeded } from './noise'
import { buildCells, groundMatrix, loadGrain, obstacleFor, showCells, solid, swaying, type Cell, type Detail, type RockGrain } from './scatter'
import type { Site } from './terrain'

// Tọa độ lấy từ zones.json của phòng thiết kế, xoay 180 độ quanh thuyền: x = -xGoc, z = 34 - zGoc.

/** king_crab_01 đến 05, nhích dưới 4 m tới chỗ đáy phẳng nhất. Chỗ đầu tiên ở gần mỏ neo, có đèn dẫn tới. */
export const FJORD_CRAB_SPOTS: Placement[] = [
  { x: -3.5, z: 15, yaw: 2.6 },
  { x: 19.5, z: 3.5, yaw: -1.9 },
  { x: -21, z: 11.5, yaw: 1.4 },
  { x: 12.5, z: 29.5, yaw: -2.5 },
  { x: -20, z: 28, yaw: 2.2 },
]

const ANCHOR = { x: -6.5, z: 20, yaw: 0.9 }
const KELP_CENTER = { x: 20, z: -2 }
const PIPE_START = { x: 1, z: 20 }
const PIPE_YAW = -0.1
const PIPE_LENGTH = 6
const PIPE_SEGMENTS = 4
const DOWN_LINE = { x: -1.4, z: 3.4 }
const LAMP_GAP = 5
/** Đèn nằm trên đáy, dẫn từ chân dây tới mỏ neo */
const GUIDE_LAMPS = [
  { x: -0.6, z: 8 },
  { x: -1.2, z: 12.4 },
]

/** Tính bằng số lần bán kính vật. Vịnh chỉ nhìn xa 12 m nên vật ở xa bỏ sớm hơn ngoài rạn */
const DETAIL: Record<Quality, Detail> = {
  low: { near: 2, middle: 7, reach: 22 },
  medium: { near: 5, middle: 15, reach: 34 },
  high: { near: 9, middle: 30, reach: 45 },
}
/** Cua cần chỗ trống để người chơi vòng ra sau lưng từ ngoài 4 m */
const CRAB_CLEARING = 4.6

const WHITE_ANEMONE = ['#c9c1b2', '#bfb6a6', '#c9b294', '#c07f42', '#b05f24']
const CREAM = ['#b5a587', '#b08f60', '#beb296']
const PLAIN = ['#ffffff', '#d8d8d8', '#b8bcb8']

type Random = () => number
type Spot = [x: number, z: number]
type Kind = keyof typeof LIFE

const isClearOfCrabs = (x: number, z: number, margin: number) =>
  FJORD_CRAB_SPOTS.every((spot) => Math.hypot(spot.x - x, spot.z - z) > margin)

/** Lối đi, chân dây đèn, mỏ neo và đường ống phải trống */
function isOpenGround(x: number, z: number, margin: number) {
  const marks = [DOWN_LINE, ...GUIDE_LAMPS, ANCHOR, { x: 0.8, z: 2.2 }]
  const alongPipe = z > PIPE_START.z - 2 && Math.abs(x - PIPE_START.x - (z - PIPE_START.z) * Math.tan(PIPE_YAW)) < margin + 0.6
  return !alongPipe && marks.every((mark) => Math.hypot(mark.x - x, mark.z - z) > margin + 1.4)
}

// ---------- Đá ----------

// Ảnh quét trên tảng phóng to bị kéo giãn nên chỉ giữ mảng lớn của nó (đọc mức mờ), vân nhỏ lấy từ đá nền.
// Trục chiếu theo mặt thật của tam giác và gần như chọn hẳn một trục: trộn nhiều trục thì vân bị kéo thành sợi.
const GRAIN_GLSL = /* glsl */ `
          #if defined(USE_MAP) && defined(USE_NORMALMAP_TANGENTSPACE)
            diffuseColor.rgb *= clamp(texture2D(map, vMapUv, 4.0).rgb / max(texture2D(map, vMapUv).rgb, 0.02), 0.3, 3.0);
            vec3 fjBroad = texture2D(normalMap, vNormalMapUv, 3.0).xyz * 2.0 - 1.0;
            fjBroad.xy *= normalScale;
            fjN = inverseTransformDirection(normalize(tbn * fjBroad), viewMatrix);
          #endif
          fjUp = fjN.y;
          vec3 fjW = pow(abs(normalize(cross(dFdx(vWPos), dFdy(vWPos)))), vec3(12.0)); fjW /= fjW.x + fjW.y + fjW.z;
          vec3 fjAt = vWPos * 1.2;
          diffuseColor.rgb *= 0.25 + 3.9 * (texture2D(uGrainC, fjAt.zy).rgb * fjW.x + texture2D(uGrainC, fjAt.xz).rgb * fjW.y + texture2D(uGrainC, fjAt.xy).rgb * fjW.z);
          vec2 fjX = texture2D(uGrainN, fjAt.zy).xy * 2.0 - 1.0, fjY = texture2D(uGrainN, fjAt.xz).xy * 2.0 - 1.0, fjZ = texture2D(uGrainN, fjAt.xy).xy * 2.0 - 1.0;
          fjN = normalize(fjN + 0.8 * (vec3(0.0, fjX.y, fjX.x) * fjW.x + vec3(fjY.x, 0.0, -fjY.y) * fjW.y + vec3(fjZ.x, fjZ.y, 0.0) * fjW.z));
          normal = normalize((viewMatrix * vec4(fjN, 0.0)).xyz);`

/** Đá tảng phủ bùn mịn mặt trên, tảo vôi hồng ở mặt bên.
 *  grain: vân đá nền chiếu ba trục theo mét thật, cho tảng phóng to nhìn sát không bị nhòe. Sỏi đã đủ nét thì khỏi cần */
const coldRock = (grain?: RockGrain) => (material: THREE.MeshStandardMaterial) =>
  underwater(material, {
    key: grain ? 'fjord-rock-grain' : 'fjord-rock',
    patch: (shader) => {
      if (grain) {
        shader.uniforms.uGrainC = { value: grain.color }
        shader.uniforms.uGrainN = { value: grain.normal }
      }
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          ${grain ? 'uniform sampler2D uGrainC, uGrainN;' : ''}
          float fjHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
          float fjNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(mix(fjHash(i), fjHash(i+vec3(1,0,0)), f.x), mix(fjHash(i+vec3(0,1,0)), fjHash(i+vec3(1,1,0)), f.x), f.y),
                       mix(mix(fjHash(i+vec3(0,0,1)), fjHash(i+vec3(1,0,1)), f.x), mix(fjHash(i+vec3(0,1,1)), fjHash(i+vec3(1,1,1)), f.x), f.y), f.z); }`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
          vec3 fjN = inverseTransformDirection(normal, viewMatrix);
          float fjUp = fjN.y;
          ${grain ? GRAIN_GLSL : ''}
          float fjGrain = dot(diffuseColor.rgb, vec3(0.33));
          float fjBlotch = fjNoise(vWPos * 2.3) * 0.6 + fjNoise(vWPos * 7.1) * 0.28 + fjNoise(vWPos * 23.0) * 0.12;
          diffuseColor.rgb = mix(vec3(fjGrain), diffuseColor.rgb, 0.45) * 0.45;
          // tảo vôi hồng đóng mảng có mép rõ
          float fjPink = smoothstep(0.55, 0.62, fjNoise(vWPos * 3.7 + 4.0) * 0.55 + fjNoise(vWPos * 13.0) * 0.3 + fjNoise(vWPos * 41.0) * 0.15) * smoothstep(0.95, 0.5, fjN.y);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.13, 0.14) * (0.45 + fjGrain * 1.7), fjPink * 0.6);
          // chấm trắng giun ống và hà
          float fjDot = smoothstep(0.83, 0.9, fjNoise(vWPos * 46.0)) * smoothstep(0.35, 0.6, fjNoise(vWPos * 3.1 + 9.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.57, 0.5), fjDot * 0.7);
          float fjSilt = smoothstep(0.55, 0.95, mix(fjUp, fjN.y, 0.35) + (fjBlotch - 0.5) * 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.185, 0.145), fjSilt * 0.7);
          roughnessFactor = mix(0.82, 1.0, fjSilt);`,
        )
    },
  })

interface Boulder {
  x: number
  z: number
  size: number
}

/** Mỗi chỗ cua có một cụm đá tựa lưng, kèm đá rải ngẫu nhiên */
function planBoulders(random: Random): Boulder[] {
  const shelters = FJORD_CRAB_SPOTS.flatMap(({ x, z, yaw }, i) =>
    [-0.75, 0, 0.8].map((turn, k) => {
      const away = 5.6 + k * 0.5 + (i % 2) * 0.4
      const angle = yaw + Math.PI + turn
      return { x: x + Math.sin(angle) * away, z: z + Math.cos(angle) * away, size: [1.5, 2.3, 1.1][(k + i) % 3] }
    }),
  )
  const loose: Boulder[] = []
  const wanted = 70
  for (let tries = 0; loose.length < wanted && tries < 3000; tries++) {
    const x = (random() * 2 - 1) * 32
    const z = -10 + random() * 54
    const size = 0.35 + random() ** 2.6 * 2.3
    const inField = noise2(x * 0.07 + 31, z * 0.07) > -0.1
    if (inField && isClearOfCrabs(x, z, CRAB_CLEARING + size) && isOpenGround(x, z, size)) loose.push({ x, z, size })
  }
  return [...shelters.filter(({ x, z, size }) => isOpenGround(x, z, size) && isClearOfCrabs(x, z, CRAB_CLEARING)), ...loose]
}

/** Vách đá dựng ở hai bên và phía sau, người chơi chỉ thấy như bóng đen */
function planWalls(site: Site, random: Random) {
  const places: [number, number, number][] = []
  for (let z = -10; z <= 46; z += 8) {
    places.push([-32, z, Math.PI / 2], [32, z, -Math.PI / 2])
  }
  for (let x = -24; x <= 24; x += 9) places.push([x, -13, 0])
  return places.map(([x, z, yaw]) => {
    const px = x + (random() - 0.5) * 3
    const pz = z + (random() - 0.5) * 2
    return groundMatrix(site, px, pz, 1.1 + random() * 0.6, yaw + (random() - 0.5) * 0.5, 1.2, 0)
  })
}

/** Gộp bản đầy đủ và bản nhẹ của đá về cùng một gốc để dùng chung cách rải */
async function loadRock(file: string, name: string) {
  const [full, light] = await Promise.all([loadOptional(`env/rock/${file}_lod0.glb`), loadOptional(`env/rock/${file}_lod1.glb`)])
  if (!full || !light) return null
  const root = new THREE.Group()
  full.scene.name = name
  light.scene.name = `${name}_lod1`
  root.add(full.scene, light.scene)
  return root
}

/** Sỏi cuội: khối tròn ít mặt, méo ngẫu nhiên */
function pebbleNode(material: THREE.Material) {
  const geometry = new THREE.IcosahedronGeometry(1, 1)
  const { position, normal } = geometry.attributes
  const p = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    // pháp tuyến của khối bầu dục, để 80 mặt vẫn trông tròn
    normal.setXYZ(i, ...new THREE.Vector3(p.x, p.y / 0.58, p.z / 0.8).normalize().toArray())
    p.multiplyScalar(1 + noise2(p.x * 1.1 + p.y, p.z * 1.1 - p.y) * 0.22)
    position.setXYZ(i, p.x, p.y * 0.58, p.z * 0.8)
  }
  const root = new THREE.Group()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'pebble'
  root.add(mesh)
  return root
}

function planPebbles(site: Site, random: Random) {
  const matrices: THREE.Matrix4[] = []
  const wanted = 900
  for (let tries = 0; matrices.length < wanted && tries < 9000; tries++) {
    const x = (random() * 2 - 1) * 26
    const z = -6 + random() * 42
    const isPatch = noise2(x * 0.16 + 5, z * 0.16 + 60) > 0.05 || random() < 0.12
    if (isPatch) matrices.push(groundMatrix(site, x, z, 0.03 + random() ** 3 * 0.19, random() * 6.28, 0.012, 1))
  }
  return matrices
}

// ---------- Đồ vụn trên đáy quanh chỗ cua ----------

interface LitterRule {
  /** số lượng quanh mỗi chỗ */
  count: number
  size: [number, number]
  /** khoảng cách tới giữa chỗ đó, tính bằng mét */
  ring: [number, number]
  sink: number
}

/** Khung hình đầu tiên khi vừa xuống nước, kéo tới cọc đèn thứ hai */
const ENTRY_PATH: Spot[] = [
  [-0.4, 5.6],
  [-0.9, 10.2],
]
const LITTER_SPOTS: Spot[] = [...FJORD_CRAB_SPOTS.map(({ x, z }): Spot => [x, z]), ...ENTRY_PATH]

const LITTER: Record<string, LitterRule> = {
  boulder_lod1: { count: 26, size: [0.12, 0.42], ring: [1.7, 5.5], sink: 0.2 },
  pebble: { count: 190, size: [0.03, 0.16], ring: [0.7, 5.5], sink: 0.15 },
  scallop: { count: 16, size: [1.1, 1.7], ring: [0.8, 4.5], sink: 0.002 },
  mussel: { count: 26, size: [0.9, 1.5], ring: [0.8, 4.5], sink: 0.002 },
  clam: { count: 24, size: [0.9, 1.6], ring: [0.8, 4.5], sink: 0.002 },
  scrap: { count: 22, size: [0.8, 1.8], ring: [0.9, 5], sink: 0.003 },
  seastar: { count: 7, size: [0.9, 1.6], ring: [1.1, 4.5], sink: 0 },
  urchin: { count: 9, size: [0.8, 1.4], ring: [1.6, 5], sink: 0 },
  redweed: { count: 20, size: [0.6, 1.3], ring: [1.5, 5.5], sink: 0.02 },
}

/** Dạt thành từng đám như bị nước gom lại, chừa chỗ cua đứng. Vật thấp nên không cản người. */
function planLitter(site: Site, rule: LitterRule, random: Random) {
  const [near, far] = rule.ring
  return LITTER_SPOTS.flatMap(([centerX, centerZ]) => {
    const matrices: THREE.Matrix4[] = []
    const wanted = rule.count
    for (let tries = 0; matrices.length < wanted && tries < wanted * 12; tries++) {
      const angle = random() * Math.PI * 2
      const away = near + (far - near) * random() ** 0.8
      const x = centerX + Math.sin(angle) * away
      const z = centerZ + Math.cos(angle) * away
      const isDrift = noise2(x * 0.75 + 12, z * 0.75 + 40) > 0.05 || random() < 0.15
      if (!isDrift) continue
      const size = rule.size[0] + random() ** 2 * (rule.size[1] - rule.size[0])
      const sink = rule.sink > 0.1 ? size * rule.sink : rule.sink
      matrices.push(groundMatrix(site, x, z, size, random() * 6.28, sink, 1))
    }
    return matrices
  })
}

// ---------- Sinh vật bám ----------

/** Độ lay nằm ở COLOR_0.a. Chuyển ra thuộc tính riêng, nếu để nguyên three coi đó là độ trong suốt và cắt mất gốc cây. */
function splitSway(root: THREE.Object3D) {
  root.traverse((node) => {
    const mesh = node as THREE.Mesh
    const color = mesh.isMesh && mesh.geometry.getAttribute('color')
    if (!color) return
    const sway = Float32Array.from({ length: color.count }, (_, i) => color.getW(i))
    mesh.geometry.setAttribute('aSway', new THREE.BufferAttribute(sway, 1))
    mesh.geometry.deleteAttribute('color')
    const material = mesh.material as THREE.MeshStandardMaterial
    material.vertexColors = false
  })
}

interface LifeRule {
  count: number
  colors: string[]
  size: [number, number]
  /** Pháp tuyến mặt đá: 1 là mặt trên, 0 là vách đứng */
  slope: [number, number]
  sway: number
}

const LIFE = {
  anemone_group: { count: 46, colors: WHITE_ANEMONE, size: [0.6, 1.15], slope: [0.25, 1], sway: 0.05 },
  anemone: { count: 90, colors: WHITE_ANEMONE, size: [0.45, 1.2], slope: [-0.1, 1], sway: 0.05 },
  deadman: { count: 120, colors: CREAM, size: [0.6, 1.5], slope: [-0.35, 0.7], sway: 0.012 },
  seastar: { count: 50, colors: PLAIN, size: [0.6, 1.5], slope: [0.35, 1], sway: 0 },
  urchin: { count: 130, colors: PLAIN, size: [0.7, 1.4], slope: [0.1, 1], sway: 0 },
} satisfies Record<string, LifeRule>

/** Tua hải quỳ là các tấm mỏng: bẻ pháp tuyến về phía mắt, nếu không tấm nhìn nghiêng thành vệt đen */
function fluffy(prepare: (material: THREE.MeshStandardMaterial) => THREE.Material) {
  const softened = new Set<THREE.Material>()
  return (source: THREE.MeshStandardMaterial) => {
    const material = prepare(source)
    if (source.name !== 'life_plume' || softened.has(material)) return material
    softened.add(material)
    const compile = material.onBeforeCompile
    const key = material.customProgramCacheKey()
    material.customProgramCacheKey = () => `${key}-fluffy`
    material.onBeforeCompile = (shader, renderer) => {
      compile(shader, renderer)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nnormal = normalize(normal * faceDirection + normalize(vViewPosition));',
      )
    }
    return material
  }
}

interface Perch {
  position: THREE.Vector3
  normal: THREE.Vector3
}

/** Chọn điểm bám trên mặt các tảng đá, gom thành cụm theo từng tảng */
function createPercher(site: Site, source: THREE.Mesh, rocks: THREE.Matrix4[], random: Random) {
  // bản kiểu của three thiếu setRandomGenerator, không đặt thì mỗi lần mở cảnh một khác
  const sampler = new MeshSurfaceSampler(source) as MeshSurfaceSampler & { setRandomGenerator(random: Random): void }
  sampler.setRandomGenerator(random)
  sampler.build()
  return (slope: [number, number], favourite: (rock: number) => boolean): Perch | null => {
    const position = new THREE.Vector3()
    const normal = new THREE.Vector3()
    for (let tries = 0; tries < 60; tries++) {
      const rock = Math.floor(random() * rocks.length)
      if (!favourite(rock) && random() < 0.85) continue
      const matrix = rocks[rock].clone().multiply(source.matrixWorld)
      sampler.sample(position, normal)
      position.applyMatrix4(matrix)
      normal.transformDirection(matrix)
      const isAboveGround = position.y > site.height(position.x, position.z) + 0.12
      if (isAboveGround && normal.y >= slope[0] && normal.y <= slope[1]) return { position: position.addScaledVector(normal, -0.015), normal }
    }
    return null
  }
}

const UP = new THREE.Vector3(0, 1, 0)

/** Mọc theo mặt đá nhưng hơi vươn lên */
function perchMatrix({ position, normal }: Perch, scale: number, yaw: number, lift: number) {
  const axis = normal.clone().lerp(UP, lift).normalize()
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, axis).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw))
  return new THREE.Matrix4().compose(position, turn, new THREE.Vector3(scale, scale, scale))
}

/** Nhuộm theo vị trí: cả cụm gần nhau thường cùng màu, lâu lâu lẫn một con khác */
function paint(cells: Cell[], colors: string[]) {
  cells.forEach(({ items }) =>
    items.forEach((item) => {
      const patch = noise2(item.center.x * 0.22, item.center.z * 0.22 + 17) * 0.5 + 0.5
      const pick = Math.min(colors.length - 1, Math.floor(patch * 1.12 * colors.length))
      item.color = new THREE.Color(colors[pick])
    }),
  )
  return cells
}

// ---------- Dây đèn vàng ----------

/** Quầng sáng trong nước đục: một tấm luôn quay về camera, tắt dần theo nước */
function createGlows(lamps: THREE.Vector3[]) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: waterUniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main(){
        vUv = position.xy;
        vec4 center = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        vW = center.xyz;
        vec4 mv = viewMatrix * center;
        mv.xyz += normalize(-mv.xyz) * 0.25;
        mv.xy += position.xy * min(1.1, 0.25 + length(mv.xyz) * 0.16);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      ${WATER_GLSL}
      void main(){
        float r = length(vUv);
        float halo = exp(-r * 5.0) * 0.4 + exp(-r * 24.0) * 2.4;
        // đèn vàng là mốc dẫn đường nên giữ màu ở xa, không ngả lục như vật lý
        float T = exp(-uExt.g * distance(cameraPosition, vW) * 0.75);
        gl_FragColor = vec4(vec3(1.0, 0.76, 0.36) * halo * T * smoothstep(1.0, 0.6, r), 1.0);
      }`,
  })
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(2, 2), material, lamps.length)
  lamps.forEach((lamp, i) => mesh.setMatrixAt(i, new THREE.Matrix4().setPosition(lamp)))
  mesh.frustumCulled = false
  mesh.renderOrder = 2
  return mesh
}

function planLamps(site: Site) {
  const bottom = site.height(DOWN_LINE.x, DOWN_LINE.z)
  const hanging: THREE.Vector3[] = []
  for (let y = -LAMP_GAP; y > bottom + 1; y -= LAMP_GAP) hanging.push(new THREE.Vector3(DOWN_LINE.x, y, DOWN_LINE.z))
  const grounded = GUIDE_LAMPS.map(({ x, z }) => new THREE.Vector3(x, site.height(x, z) + 1.1, z))
  return { hanging, grounded, bottom }
}

// ---------- Ráp cảnh ----------

export async function createFjordScenery(site: Site, quality: Quality) {
  const random = seeded(91)
  const detail = DETAIL[quality]
  const plain = { ...detail, near: detail.near * 2, shadow: false } // vật nhỏ: giữ bản đẹp lâu hơn, khỏi vẽ bóng
  const group = new THREE.Group()
  const cells: Cell[] = []
  const obstacles: Obstacle[] = []
  let boulders: Boulder[] = []
  const [boulder, cliff, life, weed, props, litter, pebbleColor, pebbleNormal, grain] = await Promise.all([
    loadRock('rock_boulder_05', 'boulder'),
    loadRock('rock_cliff_02', 'cliff'),
    loadOptional('fjord/life.glb'),
    loadOptional('fjord/weed.glb'),
    loadOptional('fjord/props.glb'),
    loadOptional('fjord/litter.glb'),
    loadTexture('textures/darkrock_color.webp', true),
    loadTexture('textures/darkrock_normal.webp', false),
    loadGrain(),
  ])

  if (life) splitSway(life.scene)
  if (weed) splitSway(weed.scene)

  const grainy = coldRock(grain)
  if (boulder) {
    const node = boulder.getObjectByName('boulder')!
    const reach = new THREE.Box3().setFromObject(node).getSize(new THREE.Vector3()).x / 2
    boulders = planBoulders(random)
    const matrices = boulders.map(({ x, z, size }) =>
      groundMatrix(site, x, z, size / reach, random() * 6.28, size * 0.2, 0.5),
    )
    matrices.forEach((matrix) => obstacles.push(...obstacleFor(node, matrix)))
    cells.push(...buildCells(boulder, 'boulder', matrices, grainy, undefined, detail))
    if (life) cells.push(...growLife(site, life.scene, boulder, matrices, random, plain))
  }
  if (cliff) {
    const matrices = planWalls(site, random)
    matrices.forEach((matrix) => obstacles.push(...obstacleFor(cliff.getObjectByName('cliff')!, matrix)))
    cells.push(...buildCells(cliff, 'cliff', matrices, grainy, undefined, detail))
  }
  const pebbleMaterial = coldRock()(new THREE.MeshStandardMaterial({ map: pebbleColor, normalMap: pebbleNormal, roughness: 1 }))
  const pebbles = pebbleNode(pebbleMaterial)
  cells.push(...buildCells(pebbles, 'pebble', planPebbles(site, random), () => pebbleMaterial, undefined, plain))
  if (weed) cells.push(...growWeed(site, weed.scene, boulders, random, detail))
  if (props) cells.push(...placeProps(site, props.scene, obstacles, detail))

  const scatter = seeded(37)
  const sources: [THREE.Object3D | null | undefined, (material: THREE.MeshStandardMaterial) => THREE.Material][] = [
    [boulder, grainy],
    [pebbles, () => pebbleMaterial],
    [litter?.scene, solid],
    [life?.scene, solid],
    [weed?.scene, swaying(0.03, 'aSway', 'redweed')],
  ]
  Object.entries(LITTER).forEach(([name, rule]) => {
    const [source, prepare] = sources.find(([root]) => root?.getObjectByName(name)) ?? []
    if (!source || !prepare) return
    cells.push(...buildCells(source, name, planLitter(site, rule, scatter), prepare, undefined, plain))
  })

  const { hanging, grounded } = planLamps(site)
  group.add(createGlows([...hanging, ...grounded].map((lamp) => lamp.clone().setY(lamp.y - 0.2))))
  cells.forEach(({ near, far }) => {
    group.add(near)
    if (far) group.add(far)
  })
  return { group, cells, obstacles, update: (camera: THREE.Vector3) => showCells(cells, camera) }
}

function growLife(site: Site, life: THREE.Object3D, boulder: THREE.Object3D, rocks: THREE.Matrix4[], random: Random, detail: Detail) {
  // lấy điểm trên bản nhẹ: nhanh hơn, mà vẫn khớp bản đầy đủ
  let source: THREE.Mesh | null = null
  boulder.updateWorldMatrix(true, true)
  boulder.getObjectByName('boulder_lod1')!.traverse((node) => {
    if ((node as THREE.Mesh).isMesh) source = node as THREE.Mesh
  })
  if (!source) return []
  const perch = createPercher(site, source, rocks, random)
  return (Object.keys(LIFE) as Kind[]).flatMap((name, kind) => {
    const rule: LifeRule = LIFE[name]
    const matrices: THREE.Matrix4[] = []
    for (let i = 0; i < rule.count; i++) {
      // mỗi loài chuộng vài tảng riêng, nên thành đám chứ không rải đều
      const spot = perch([rule.slope[0], rule.slope[1]], (rock) => (rock * 7 + kind * 3) % 5 < 2)
      const size = rule.size[0] + random() * (rule.size[1] - rule.size[0])
      if (spot) matrices.push(perchMatrix(spot, size, random() * 6.28, rule.sway > 0 ? 0.35 : 0))
    }
    const prepare = rule.sway > 0 ? fluffy(swaying(rule.sway, 'aSway', name)) : solid
    return paint(buildCells(life, name, matrices, prepare, undefined, detail), rule.colors)
  })
}

function growWeed(site: Site, weed: THREE.Object3D, boulders: Boulder[], random: Random, detail: Detail) {
  const isInForest = (x: number, z: number) => Math.hypot(x - KELP_CENTER.x, (z - KELP_CENTER.z) * 0.8) < 9
  const isOffRocks = (x: number, z: number) => boulders.every((rock) => Math.hypot(rock.x - x, rock.z - z) > rock.size * 0.95)
  const plans: [string, number, number, [number, number], (x: number, z: number) => boolean][] = [
    ['tangle', 46, 0.16, [0.8, 1.35], isInForest],
    ['tangle_b', 46, 0.16, [0.8, 1.35], isInForest],
    ['sugar', 34, 0.1, [0.7, 1.3], (x, z) => isInForest(x, z) || noise2(x * 0.1, z * 0.1 + 80) > 0.45],
    ['redweed', 130, 0.03, [0.6, 1.5], (x, z) => isInForest(x, z) || site.mask(x, z) > 0.4],
  ]
  return plans.flatMap(([name, count, amount, [min, max], accept]) => {
    const spots: Spot[] = []
    for (let tries = 0; spots.length < count && tries < 6000; tries++) {
      const x = (random() * 2 - 1) * 28
      const z = -10 + random() * 46
      if (accept(x, z) && isClearOfCrabs(x, z, 2.6) && isOpenGround(x, z, 0.5) && isOffRocks(x, z)) spots.push([x, z])
    }
    const matrices = spots.map(([x, z]) => groundMatrix(site, x, z, min + random() * (max - min), random() * 6.28, 0.04, 0.4))
    return buildCells(weed, name, matrices, swaying(amount, 'aSway', name), undefined, { ...detail, shadow: name !== 'redweed' })
  })
}

/** Đặt vật dài theo trục Z nối từ điểm này tới điểm kia */
function between(from: THREE.Vector3, to: THREE.Vector3) {
  const turn = new THREE.Matrix4().lookAt(to, from, UP)
  return turn.setPosition(from.clone().add(to).multiplyScalar(0.5))
}

function placeProps(site: Site, props: THREE.Object3D, obstacles: Obstacle[], detail: Detail) {
  props.traverse((node) => {
    const material = (node as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
    if (material?.name === 'lamp_glass') material.emissiveIntensity = 9
  })
  const joint = (away: number) => {
    const x = PIPE_START.x + Math.sin(PIPE_YAW) * away
    const z = PIPE_START.z + Math.cos(PIPE_YAW) * away
    const around = [-1.5, -0.75, 0, 0.75, 1.5].map((step) => site.height(x + Math.sin(PIPE_YAW) * step, z + Math.cos(PIPE_YAW) * step))
    return new THREE.Vector3(x, Math.max(...around) - 0.15, z)
  }
  const pipes = Array.from({ length: PIPE_SEGMENTS - 1 }, (_, i) => between(joint(PIPE_LENGTH * i), joint(PIPE_LENGTH * (i + 1))))
  // đoạn gãy dài 4 m, đầu rách quay ra phía người chơi bơi tới
  const broken = between(joint(0), joint(-4))
  const { hanging, grounded, bottom } = planLamps(site)
  const at = ({ x, y, z }: THREE.Vector3) => new THREE.Matrix4().makeTranslation(x, y, z)
  const ropes = Array.from({ length: Math.ceil(-bottom) }, (_, i) => at(new THREE.Vector3(DOWN_LINE.x, bottom + i, DOWN_LINE.z)))
  const stands = grounded.flatMap(({ x, y, z }) => [at(new THREE.Vector3(x, y - 1.1, z)), at(new THREE.Vector3(x, y - 0.1, z))])
  const anchor = groundMatrix(site, ANCHOR.x, ANCHOR.z, 1, ANCHOR.yaw, 0.12, 0.6)
  // chỉ thân và cánh neo cản người; dây xích nằm sát đáy thì bơi qua được
  const anchorParts = [[0, 0.35, 1], [0, 0.35, 0.2], [0, 0.35, -0.6], [0, 0.35, -1.4], [0, 1.1, -1.5]]
  anchorParts.forEach(([x, y, z]) => obstacles.push({ center: new THREE.Vector3(x, y, z).applyMatrix4(anchor), radius: 0.4 }))
  const plan: [string, THREE.Matrix4[]][] = [
    ['anchor', [anchor]],
    ['pipe_broken', [broken]],
    ['pipe', pipes],
    ['lamp', [...hanging, ...grounded].map(at)],
    ['rope', [...ropes, ...stands]],
    // phao kéo dây đứng thẳng, không có nó thì đầu dây cụt giữa nước
    ['buoy', grounded.map(({ x, y, z }) => at(new THREE.Vector3(x, y + 0.9, z)))],
  ]
  return plan.flatMap(([name, matrices]) => {
    const node = props.getObjectByName(name)
    if (!node) return []
    if (name.startsWith('pipe')) matrices.forEach((matrix) => obstacles.push(...obstacleFor(node, matrix)))
    return buildCells(props, name, matrices, solid, undefined, { ...detail, reach: 400 })
  })
}
