import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import type { Obstacle } from '../engine/player'
import { underwater } from '../engine/water'
import type { Quality, ZoneId } from '../game/types'
import { Flock, type FlockSpec } from './flock'
import { seeded } from './noise'
import { avoidRocks, rocksNear } from './rocks'
import type { Site } from './terrain'

interface SchoolSpec extends FlockSpec {
  /** Có `<file>.glb` cho máy mạnh và `<file>_lod1.glb` cho con ở xa, máy yếu */
  file: string
  /** Hình lúc phồng lên vì sợ, cùng cỡ và hướng với file */
  puffedFile?: string
}

const SCHOOLS: Record<ZoneId, SchoolSpec[]> = {
  zone_reef: [
    // cá màu dạn người, ở ngay quanh hang và dưới thuyền để ngắm được gần
    { file: 'anthias', count: 60, length: 0.1, center: [4.6, -2.7, 8.4], roam: 0, spread: 1.3, speed: 0.26, align: 0.25, shy: 0.9 },
    { file: 'anthias', count: 50, length: 0.1, center: [-5.4, -2.9, 10.6], roam: 0, spread: 1.3, speed: 0.26, align: 0.25, shy: 0.9 },
    { file: 'sergeant_major', count: 18, length: 0.16, center: [1, -2, 5], roam: 2, spread: 1.2, speed: 0.4, align: 0.5, shy: 0.8 },
    { file: 'moorish_idol', count: 3, length: 0.2, center: [6, -3, 11], roam: 2.5, spread: 0.5, speed: 0.3, align: 0.6, shy: 1 },
    { file: 'blue_tang', count: 9, length: 0.22, center: [-3, -3.3, 12], roam: 2.5, spread: 1, speed: 0.4, align: 0.6, shy: 1 },
    { file: 'blue_tang', count: 7, length: 0.22, center: [11, -3.8, 18], roam: 2.5, spread: 1, speed: 0.4, align: 0.6, shy: 1 },
    // cá hề quẩn quanh hải quỳ ở hang 1 và hang 3
    { file: 'clownfish', count: 5, length: 0.09, center: [5.73, -3.2, 7.63], roam: 0, spread: 0.3, speed: 0.16, align: 0.1, shy: 0.45 },
    { file: 'clownfish', count: 3, length: 0.09, center: [12.03, -5, 18.3], roam: 0, spread: 0.25, speed: 0.16, align: 0.1, shy: 0.45 },
    { file: 'fish_a', count: 64, length: 0.24, center: [4, -2.6, 15], roam: 7, spread: 1.8, speed: 0.8, align: 0.9 },
    { file: 'fish_a', count: 40, length: 0.2, center: [-16, -4, 30], roam: 9, spread: 1.5, speed: 0.85, align: 0.9 },
    { file: 'fish_b', count: 18, length: 0.15, center: [-5, -3.2, 9], roam: 2.5, spread: 1.6, speed: 0.35, align: 0.4 },
    { file: 'chromis', count: 46, length: 0.085, center: [5.5, -3, 10], roam: 0, spread: 0.9, speed: 0.22, align: 0.15 },
    { file: 'chromis', count: 40, length: 0.08, center: [-8, -3.6, 15], roam: 0, spread: 0.9, speed: 0.22, align: 0.15 },
    { file: 'butterflyfish', count: 2, length: 0.17, center: [3, -3.4, 7], roam: 2.2, spread: 0.5, speed: 0.28, align: 0.5 },
    { file: 'butterflyfish', count: 2, length: 0.18, center: [-9, -4, 18], roam: 3, spread: 0.5, speed: 0.28, align: 0.5 },
    { file: 'parrotfish', count: 5, length: 0.38, center: [9, -4.2, 18], roam: 6, spread: 2, speed: 0.5, align: 0.5 },
    { file: 'grouper', count: 1, length: 0.75, center: [14, -5.6, 32], roam: 6, spread: 2, speed: 0.3, align: 0.2 },
    // cá mao tiên gần như treo một chỗ bên đá
    { file: 'lionfish', count: 2, length: 0.3, center: [-10.5, -4, 21], roam: 0, spread: 0.7, speed: 0.06, align: 0, shy: 0.6 },
    { file: 'barracuda', count: 14, length: 0.9, center: [-12, -3.2, 36], roam: 8, spread: 2.2, speed: 0.6, align: 0.95 },
    { file: 'porcupinefish_calm', count: 2, length: 0.34, center: [-8, -4, 19], roam: 2, spread: 0.8, speed: 0.12, align: 0, shy: 0.8, puffedFile: 'porcupinefish' },
  ],
  // tâm đàn theo fish_school trong wall/zone.json, đã đổi trục
  zone_wall: [
    { file: 'fish_a', count: 50, length: 0.24, center: [16, -9.3, 18], roam: 5, spread: 1.8, speed: 0.8, align: 0.9 },
    { file: 'fish_a', count: 36, length: 0.2, center: [-14, -9, 16], roam: 4, spread: 1.5, speed: 0.85, align: 0.9 },
    { file: 'grouper', count: 1, length: 0.75, center: [-4, -10, 32], roam: 6, spread: 2, speed: 0.3, align: 0.2 },
    { file: 'chromis', count: 40, length: 0.085, center: [4, -7, 14], roam: 2, spread: 1.2, speed: 0.22, align: 0.15 },
    { file: 'lionfish', count: 2, length: 0.3, center: [-11, -9, 14], roam: 0, spread: 0.7, speed: 0.06, align: 0, shy: 0.6 },
    { file: 'barracuda', count: 18, length: 1, center: [14, -6.5, 30], roam: 9, spread: 2.4, speed: 0.65, align: 0.95 },
    { file: 'tuna', count: 7, length: 1.5, center: [-8, -10, 38], roam: 11, spread: 3, speed: 1.6, align: 0.95 },
    { file: 'trevally', count: 34, length: 0.6, center: [6, -5.5, 24], roam: 9, spread: 2.2, speed: 1.1, align: 0.95 },
    // cá bàng chài đầu khum là loài bảo vệ, to, hiền, lượn sát vách
    { file: 'napoleon_wrasse', count: 1, length: 1.6, center: [-10, -8, 20], roam: 5, spread: 1, speed: 0.4, align: 0.2, shy: 1.2 },
    // cá mập rạn vây đen, hiền, chỉ lượn ngang cho người chơi ngắm
    { file: 'shark', count: 1, length: 1.4, center: [3, -7.6, 20], roam: 8, spread: 1, speed: 0.6, align: 0.3 },
  ],
  zone_fjord: [
    { file: 'saithe', count: 52, length: 0.48, center: [3, -14.5, 15], roam: 8, spread: 2.4, speed: 0.85, align: 0.92 },
    { file: 'saithe', count: 30, length: 0.42, center: [-14, -15, 24], roam: 9, spread: 2.2, speed: 0.9, align: 0.92 },
    { file: 'cod', count: 4, length: 0.8, center: [-4, -17.5, 11], roam: 5, spread: 2.5, speed: 0.35, align: 0.1 },
  ],
}

const COUNT_SHARE: Record<Quality, number> = { low: 0.5, medium: 0.8, high: 1 }
/** Trong ngần này lần thân mới dùng lưới kỹ hơn trong hai lưới của mức đó: cá to hay nhỏ đều đổi lưới khi còn chừng 50 điểm ảnh */
const DETAIL_LENGTHS: Record<Quality, number> = { low: 14, medium: 14, high: 16 }
/** Loài đi đàn đông con có lưới _lod2 (tools/creatures/far.ts) cho con ở xa, lệch chưa tới nửa điểm ảnh */
const CROWDED = new Set(['anthias', 'chromis', 'fish_a', 'sergeant_major'])
/** Xa hơn nữa thì nước đã nuốt mất */
const DRAW_DISTANCE = 24
/** Cá rạn đi lên xuống vẫn giữ thân gần ngang, không dựng đứng như cái lá */
const MAX_PITCH = THREE.MathUtils.degToRad(25)
/** Cá nhỏ xa hơn ngần này lần thân thì chỉ còn một chấm, khỏi vẽ */
const DRAW_LENGTHS: Record<Quality, number> = { low: 55, medium: 80, high: 110 }

/** Sóng uốn chạy từ vai ra đuôi, cộng độ cong khi quay đầu. Thân dài 1, mũi +Z. */
const SWIM_VERTEX = /* glsl */ `
  float tail = 0.5 - position.z;
  float amp = 0.006 + 0.075 * tail * tail;
  float wave = aSwim.x - tail * 4.2;
  float curve = aSwim.y * 0.16;
  float side = sin(wave) * amp + curve * tail * tail;
  float slope = -4.2 * cos(wave) * amp + sin(wave) * 0.15 * tail + curve * 2.0 * tail;`

/** Nắng lọt qua vây mỏng, sườn ánh bạc loé khi cá nghiêng mình. vThin: 1 ở vây, 0 ở thân. */
const FISH_LIGHT = /* glsl */ `
  vec3 fishSun = normalize((viewMatrix * vec4(uSunW, 0.0)).xyz);
  float throughFin = 0.35 + 0.65 * max(0.0, -dot(geometryNormal, fishSun));
  reflectedLight.directDiffuse += diffuseColor.rgb * uwDown * vThin * throughFin;
  float flash = pow(max(0.0, dot(geometryNormal, normalize(fishSun + geometryViewDir))), 28.0);
  reflectedLight.directSpecular += vec3(0.75, 0.9, 0.95) * uwSun * flash * 0.7 * (1.0 - vThin);
  #include <lights_fragment_end>`

function swimMaterial(source: THREE.MeshStandardMaterial) {
  const material = source.clone()
  material.side = THREE.DoubleSide
  return underwater(material, {
    key: 'school',
    patch: (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aSwim;\nattribute vec2 uv1;\nvarying float vThin;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${SWIM_VERTEX}\nobjectNormal.z += slope * objectNormal.x;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += side;\nvThin = uv1.x;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vThin;')
        // vây là lá mỏng phải thấy cả hai mặt; mặt trong của thân mà lọt ra rìa thì thành chấm trắng quanh con cá
        .replace('#include <map_fragment>', 'if (!gl_FrontFacing && vThin < 0.03) discard;\n#include <map_fragment>')
        .replace('#include <lights_fragment_end>', FISH_LIGHT)
    },
  })
}

/** Người vào gần chừng này thì cá nóc phồng lên, ra xa hơn mức sau mới xẹp, mét */
const PUFF_M = 1.4
const CALM_M = 2.4
/** Tới gần chừng này mới tải hình phồng, mét */
const PUFF_LOAD_M = 7
const PUFF_SEC = 0.35
const DEFLATE_SEC = 2.5
/** Bề ngang lúc bình thường so với lúc phồng hết */
const CALM_WIDTH = 0.5

/** Một mức chi tiết của đàn */
class Level {
  mesh: THREE.InstancedMesh
  private swim: THREE.InstancedBufferAttribute
  /** Khung bao cả đàn, để không vẽ đàn ở sau lưng */
  private bounds = new THREE.Box3()
  private point = new THREE.Vector3()
  private fishLength: number

  constructor(source: THREE.Mesh, { count, length }: FlockSpec, castShadow: boolean) {
    this.fishLength = length
    const geometry = source.geometry.clone()
    this.swim = new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aSwim', this.swim)
    this.mesh = new THREE.InstancedMesh(geometry, swimMaterial(source.material as THREE.MeshStandardMaterial), count)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // flush() thu khung lại; lõi Rust không gọi flush nên mặc định phải là luôn vẽ
    this.mesh.boundingSphere = new THREE.Sphere(undefined, Infinity)
    this.mesh.castShadow = castShadow
    this.mesh.count = 0
  }

  clear() {
    this.mesh.count = 0
    this.bounds.makeEmpty()
  }

  add(matrix: THREE.Matrix4, beat: number, bend: number) {
    this.bounds.expandByPoint(this.point.setFromMatrixPosition(matrix))
    this.mesh.setMatrixAt(this.mesh.count, matrix)
    this.swim.setXY(this.mesh.count, beat, bend)
    this.mesh.count += 1
  }

  flush() {
    this.mesh.visible = this.mesh.count > 0
    if (!this.mesh.visible) return
    this.bounds.getBoundingSphere(this.mesh.boundingSphere!)
    this.mesh.boundingSphere!.radius += this.fishLength
    this.mesh.instanceMatrix.needsUpdate = true
    this.swim.needsUpdate = true
  }
}

export class School {
  flock: Flock
  levels: Level[]
  seed: number
  detailDistance: number
  drawDistance: number
  /** Lưới phồng, tải sau nên nằm ngoài levels; lõi Rust không vẽ nó */
  private puffed: Level | null = null
  private puffedFile: string | undefined
  /** 0 là bình thường, 1 là phồng hết */
  private puff: Float32Array
  private rocks: Obstacle[] = []
  private dummy = new THREE.Object3D()

  constructor(spec: SchoolSpec, meshes: THREE.Mesh[], quality: Quality, seed: number) {
    this.seed = seed
    this.flock = new Flock(spec, seeded(seed))
    this.levels = meshes.map((mesh, i) => new Level(mesh, spec, i === 0 && spec.length > 0.3))
    this.detailDistance = spec.length * DETAIL_LENGTHS[quality]
    this.drawDistance = Math.min(DRAW_DISTANCE, spec.length * DRAW_LENGTHS[quality])
    this.puff = new Float32Array(spec.count)
    this.puffedFile = spec.puffedFile && spec.puffedFile + nearEnding(quality)
    this.dummy.rotation.order = 'YXZ'
  }

  private async loadPuffed(file: string) {
    this.puffedFile = undefined
    const mesh = await loadFish(file)
    if (!mesh) return
    this.puffed = new Level(mesh, this.flock.spec, true)
    this.levels[0].mesh.parent?.add(this.puffed.mesh)
  }

  /** Phồng nhanh, xẹp chậm */
  private swell(i: number, distance: number, dt: number) {
    if (this.puffedFile && distance < PUFF_LOAD_M) void this.loadPuffed(this.puffedFile)
    if (!this.puffed) return 0
    const isScared = distance < (this.puff[i] > 0 ? CALM_M : PUFF_M)
    const step = isScared ? dt / PUFF_SEC : -dt / DEFLATE_SEC
    this.puff[i] = THREE.MathUtils.clamp(this.puff[i] + step, 0, 1)
    return this.puff[i]
  }

  setRocks(rocks: Obstacle[]) {
    this.rocks = rocksNear(this.flock.spec, rocks)
  }

  update(time: number, dt: number, site: Site, player: THREE.Vector3) {
    const { flock, dummy, levels } = this
    const { center, roam, spread } = flock.spec
    const away = Math.hypot(center[0] - player.x, center[2] - player.z)
    if (away > this.drawDistance + roam * 1.3 + spread) {
      levels.forEach((level) => (level.mesh.visible = false))
      if (this.puffed) this.puffed.mesh.visible = false
      return
    }
    flock.update(time, dt, { ground: site.height, diver: player })
    avoidRocks(flock, this.rocks, dt)
    levels.forEach((level) => level.clear())
    this.puffed?.clear()
    for (let i = 0; i < flock.spec.count; i++) {
      dummy.position.fromArray(flock.position, i * 3)
      const distance = dummy.position.distanceTo(player)
      if (distance > this.drawDistance) continue
      const [vx, vy, vz] = flock.velocity.subarray(i * 3, i * 3 + 3)
      // nghiêng mình vào phía trong khi quay đầu
      dummy.rotation.set(-THREE.MathUtils.clamp(Math.atan2(vy, Math.hypot(vx, vz)), -MAX_PITCH, MAX_PITCH), Math.atan2(vx, vz), -flock.bend[i] * 0.35)
      const size = flock.spec.length * flock.size[i]
      const puff = this.swell(i, distance, dt)
      const width = puff > 0 ? size * THREE.MathUtils.lerp(CALM_WIDTH, 1, puff) : size
      dummy.scale.set(width, width, size)
      dummy.updateMatrix()
      if (puff > 0) {
        this.puffed!.add(dummy.matrix, flock.beat[i], flock.bend[i])
        continue
      }
      const level = distance > this.detailDistance ? levels[levels.length - 1] : levels[0]
      level.add(dummy.matrix, flock.beat[i], flock.bend[i])
    }
    levels.forEach((level) => level.flush())
    this.puffed?.flush()
  }
}

async function loadFish(file: string) {
  const gltf = await loadOptional(`creatures/${file}.glb`)
  const mesh = gltf?.scene.getObjectByProperty('isMesh', true) as THREE.Mesh | undefined
  if (!mesh) return null
  // model dài 1 đơn vị dù nguồn lớn hay nhỏ
  mesh.geometry.computeBoundingBox()
  const { max, min } = mesh.geometry.boundingBox!
  const scale = 1 / (max.z - min.z)
  mesh.geometry.scale(scale, scale, scale)
  return mesh
}

const nearEnding = (quality: Quality) => (quality === 'high' ? '' : '_lod1')

/** Mọi đàn cá của một vùng lặn */
export async function createFish(site: Site, zone: ZoneId, quality: Quality) {
  const group = new THREE.Group()
  const specs = SCHOOLS[zone].map((spec) => ({ ...spec, count: Math.ceil(spec.count * COUNT_SHARE[quality]) }))
  const filesOf = ({ file }: SchoolSpec) => [...new Set([nearEnding(quality), CROWDED.has(file) ? '_lod2' : '_lod1'])].map((ending) => file + ending)
  const files = [...new Set(specs.flatMap(filesOf))]
  const models = new Map(await Promise.all(files.map(async (file) => [file, await loadFish(file)] as const)))
  const schools = specs.flatMap((spec, i) => {
    const meshes = filesOf(spec).map((file) => models.get(file)).filter((mesh) => !!mesh)
    // _lod2 không mang ảnh riêng
    if (CROWDED.has(spec.file)) meshes.forEach((mesh) => (mesh.material = meshes[0].material))
    return meshes.length > 0 ? [new School(spec, meshes, quality, 100 + i)] : []
  })
  schools.forEach((school) => school.levels.forEach((level) => group.add(level.mesh)))
  return {
    group,
    schools,
    setRocks: (rocks: Obstacle[]) => schools.forEach((school) => school.setRocks(rocks)),
    update(time: number, dt: number, player: THREE.Vector3) {
      schools.forEach((school) => school.update(time, dt, site, player))
    },
  }
}
