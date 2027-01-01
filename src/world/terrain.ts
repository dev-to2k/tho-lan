import * as THREE from 'three'
import { loadTexture } from '../engine/assets'
import { underwater } from '../engine/water'
import { fbm, noise2 } from './noise'
import { createWallSite } from './wall/site'
import type { Quality, ZoneId } from '../game/types'
import { inView } from './scatter'

export const WORLD_SIZE = 180

const smooth = THREE.MathUtils.smoothstep

export interface Site {
  height(x: number, z: number): number
  /** Độ nhô của dải rạn đá, 0 là lạch cát */
  mask(x: number, z: number): number
  normal(x: number, z: number, target: THREE.Vector3): THREE.Vector3
}

interface SiteShape {
  base(x: number, z: number): number
  relief: number
  /** biên độ gồ ghề của dải đá */
  rough: number
  ceiling: number
}

const SHAPES: Record<Exclude<ZoneId, 'zone_wall'>, SiteShape> = {
  // Thuyền ở giữa cạnh nông (0,0), đáy dốc đều về phía +Z
  zone_reef: {
    base: (x, z) => -3.5 - smooth(z, 0, 50) * 5.5 - smooth(z, 55, 90) * 9 - smooth(Math.abs(x), 34, 80) * 4 + smooth(-z, 4, 60) * 0.6 + fbm(x * 0.07, z * 0.07, 2) * 0.5,
    // đáy rạn là gò cát thoải, khối đá do scatter đặt lên
    relief: 0.35,
    rough: 0.16,
    ceiling: -1.6,
  },
  zone_fjord: {
    base: (x, z) => -17 - smooth(z, 0, 60) * 4 + smooth(Math.hypot(x, z), 30, 90) * 6,
    relief: 0.75,
    rough: 0.6,
    ceiling: -12,
  },
}

// Các hang tôm x, z, yaw: phải khớp DENS trong world.ts. Trước cửa là nền cát thấp để nhìn thấy tôm từ xa
export const DEN_MOUTHS: [number, number, number][] = [
  [4.6, 8.2, Math.PI + 0.35], [-5.4, 10.4, Math.PI - 0.5], [11.5, 19, Math.PI + 0.7], [-13, 22, Math.PI - 0.8],
  [1.5, 27, Math.PI], [17, 34, Math.PI + 0.9], [-7.5, 38, Math.PI - 0.2],
]
const LANE_LENGTH = 5

/** Khoảng cách tới lối nhìn thẳng chạy ra từ cửa hang */
function distanceToLane(x: number, z: number, [denX, denZ, yaw]: [number, number, number]) {
  const ahead = (x - denX) * Math.sin(yaw) + (z - denZ) * Math.cos(yaw)
  const aside = (x - denX) * Math.cos(yaw) - (z - denZ) * Math.sin(yaw)
  return Math.hypot(ahead - THREE.MathUtils.clamp(ahead, 0, LANE_LENGTH), aside)
}

function sandAtDens(x: number, z: number) {
  const nearest = Math.min(...DEN_MOUTHS.map((den) => distanceToLane(x, z, den)))
  return smooth(nearest, 1, 3)
}

export function createSite(zone: ZoneId): Site {
  if (zone === 'zone_wall') return createWallSite()
  const shape = SHAPES[zone]
  const mask = (x: number, z: number) => {
    const warpX = x + fbm(x * 0.03, z * 0.03, 2) * 16
    const ridge = 1 - noise2(warpX * 0.045, z * 0.02 + 3.1) ** 2 * 3.4
    const clearing = smooth(Math.hypot(x, z - 3), 2, 9) // bãi cát thoáng dưới thuyền
    return smooth(ridge + fbm(x * 0.07 + 9, z * 0.07, 3) * 0.5, 0.25, 0.75) * clearing * (zone === 'zone_reef' ? sandAtDens(x, z) : 1)
  }
  const openHeight = (x: number, z: number) => {
    const m = mask(x, z)
    const ridge = m * (0.7 + 0.9 * (noise2(x * 0.08, z * 0.08 + 40) * 0.5 + 0.5)) * shape.relief
    const rough = fbm(x * 0.3, z * 0.3, shape.rough > 0.3 ? 4 : 2) * (0.1 + m * shape.rough)
    const ripples = Math.sin(x * 0.5 + fbm(x * 0.05, z * 0.05, 2) * 9 + z * 0.25) * 0.05 * (1 - m)
    return Math.min(shape.base(x, z) + ridge + rough + ripples, shape.ceiling)
  }
  const lanes = zone === 'zone_reef' ? DEN_MOUTHS.map((den) => ({ den, level: openHeight(den[0], den[1]) })) : []
  /** Gò cát chắn trước cửa hang được hạ xuống ngang nền hang */
  const height = (x: number, z: number) =>
    lanes.reduce((y, { den, level }) => {
      const open = 1 - smooth(distanceToLane(x, z, den), 1.3, 4)
      return THREE.MathUtils.lerp(y, Math.min(y, level), open)
    }, openHeight(x, z))
  const normal = (x: number, z: number, target: THREE.Vector3) => {
    const e = 0.3
    return target
      .set(height(x - e, z) - height(x + e, z), 2 * e, height(x, z - e) - height(x, z + e))
      .normalize()
  }
  return { height, mask, normal }
}

export const CHUNKS = 10
const CHUNK_SIZE = WORLD_SIZE / CHUNKS
/** Số ô mỗi cạnh của một mảnh 18 m khi ở gần; xa thì dùng FAR_SEGMENTS */
export const SEGMENTS: Record<Quality, number> = { low: 22, medium: 18, high: 33 }
const FAR_SEGMENTS = 9
const DETAIL_DISTANCE = 14
const REACH = 32 // xa hơn nữa thì nước đã che hết
const SKIRT = 0.5 // viền buông xuống che khe giữa mảnh dày và mảnh thưa

function buildChunk(site: Site, cx: number, cz: number, segments: number) {
  const row = segments + 3 // thêm một vòng viền quanh mảnh
  const geometry = new THREE.PlaneGeometry(CHUNK_SIZE, CHUNK_SIZE, row - 1, row - 1).rotateX(-Math.PI / 2)
  const position = geometry.attributes.position
  const normal = geometry.attributes.normal
  const rock = new Float32Array(position.count)
  const n = new THREE.Vector3()
  const along = (step: number, chunk: number) => (chunk + THREE.MathUtils.clamp(step - 1, 0, segments) / segments) * CHUNK_SIZE - WORLD_SIZE / 2
  const isEdge = (step: number) => step === 0 || step === row - 1
  for (let i = 0; i < position.count; i++) {
    const column = i % row
    const line = Math.floor(i / row)
    const x = along(column, cx)
    const z = along(line, cz)
    const drop = isEdge(column) || isEdge(line) ? SKIRT : 0
    position.setXYZ(i, x, site.height(x, z) - drop, z)
    site.normal(x, z, n)
    normal.setXYZ(i, n.x, n.y, n.z)
    rock[i] = THREE.MathUtils.clamp(site.mask(x, z) * 1.15 + (1 - n.y) * 2.2 - 0.18, 0, 1)
  }
  geometry.setAttribute('aRock', new THREE.BufferAttribute(rock, 1))
  geometry.deleteAttribute('uv') // ảnh chiếu theo mét thật
  geometry.computeBoundingSphere()
  return geometry
}

/** Tam giác của một mảnh, đã trỏ sẵn vào mẻ đỉnh chung */
interface Piece {
  index: Uint32Array
  bounds: THREE.Sphere
}

interface Chunk {
  /** mảnh ngoài vùng chơi không có bản dày */
  near: Piece | null
  far: Piece
  /** góc nhỏ nhất của mảnh */
  x: number
  z: number
}

/** Cả đáy biển là một lưới nên chỉ tốn một lượt vẽ: đỉnh nằm sẵn trên card, mỗi khi mảnh trong khung hình đổi thì chỉ ghép lại danh sách tam giác */
class Floor {
  mesh: THREE.Mesh
  private parts: THREE.BufferGeometry[] = []
  private vertices = 0
  private shown: Piece[] = []

  constructor(material: THREE.Material) {
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material)
    this.mesh.receiveShadow = true
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 3 // vẽ sau đá và san hô, chỗ bị che khỏi tô
  }

  add(part: THREE.BufferGeometry): Piece {
    const index = Uint32Array.from(part.index!.array, (vertex) => vertex + this.vertices)
    this.parts.push(part)
    this.vertices += part.attributes.position.count
    return { index, bounds: part.boundingSphere! }
  }

  /** Ghép mọi mảnh vào một bộ đệm, chạy một lần ở khung hình đầu tiên */
  private seal() {
    const { geometry } = this.mesh
    for (const name of Object.keys(this.parts[0].attributes)) {
      const { itemSize } = this.parts[0].attributes[name]
      const values = new Float32Array(this.vertices * itemSize)
      let offset = 0
      for (const { attributes } of this.parts) {
        values.set(attributes[name].array, offset)
        offset += attributes[name].array.length
      }
      geometry.setAttribute(name, new THREE.BufferAttribute(values, itemSize))
    }
    const room = this.parts.reduce((sum, part) => sum + part.index!.count, 0)
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(room), 1).setUsage(THREE.DynamicDrawUsage))
    geometry.setDrawRange(0, 0)
    this.parts = []
  }

  show(pieces: Piece[]) {
    if (this.parts.length > 0) this.seal()
    if (pieces.length === this.shown.length && pieces.every((piece, i) => piece === this.shown[i])) return
    this.shown = pieces
    const { geometry } = this.mesh
    const index = geometry.index!
    let count = 0
    for (const piece of pieces) {
      ;(index.array as Uint32Array).set(piece.index, count)
      count += piece.index.length
    }
    index.clearUpdateRanges()
    index.addUpdateRange(0, count)
    index.needsUpdate = true
    geometry.setDrawRange(0, count)
  }
}

/** Khoảng cách ngang tới mép gần nhất của mảnh */
function distanceToChunk({ x, z }: Chunk, camera: THREE.Vector3) {
  const dx = Math.max(x - camera.x, 0, camera.x - x - CHUNK_SIZE)
  const dz = Math.max(z - camera.z, 0, camera.z - z - CHUNK_SIZE)
  return Math.hypot(dx, dz)
}

function visiblePieces(chunks: Chunk[], camera: THREE.Vector3) {
  return chunks.flatMap((chunk) => {
    const distance = distanceToChunk(chunk, camera)
    if (distance >= REACH) return []
    const piece = chunk.near && distance < DETAIL_DISTANCE ? chunk.near : chunk.far
    return inView(piece.bounds) ? [piece] : []
  })
}

const LAYERS = ['sand', 'reefrock', 'rubble'] as const

export async function createTerrain(site: Site, quality: Quality) {
  const maps = await Promise.all(
    LAYERS.map(async (name) => ({
      color: await loadTexture(`textures/${name}_color.webp`, true),
      normal: await loadTexture(`textures/${name}_normal.webp`, false),
      orh: await loadTexture(`textures/${name}_orh.webp`, false),
    })),
  )
  const material = underwater(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: 'terrain',
    patch: (shader) => {
      LAYERS.forEach((name, i) => {
        shader.uniforms[`${name}C`] = { value: maps[i].color }
        shader.uniforms[`${name}N`] = { value: maps[i].normal }
        shader.uniforms[`${name}O`] = { value: maps[i].orh }
      })
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aRock; varying float vRock; varying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRock = aRock; vWN = normal;')
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying float vRock; varying vec3 vWN;
          ${LAYERS.map((name) => `uniform sampler2D ${name}C, ${name}N, ${name}O;`).join('\n')}
          float tHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
          float tNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(tHash(i), tHash(i+vec2(1,0)), f.x), mix(tHash(i+vec2(0,1)), tHash(i+vec2(1,1)), f.x), f.y); }
          // đá chiếu theo trục trội để vách dốc không bị kéo giãn
          vec4 triTex(sampler2D s, vec3 p, vec3 w){
            return texture2D(s, p.zy) * w.x + texture2D(s, p.xz) * w.y + texture2D(s, p.xy) * w.z; }
          vec3 triNormal(sampler2D s, vec3 p, vec3 w, vec3 n){
            vec3 a = texture2D(s, p.zy).xyz * 2.0 - 1.0;
            vec3 b = texture2D(s, p.xz).xyz * 2.0 - 1.0;
            vec3 c = texture2D(s, p.xy).xyz * 2.0 - 1.0;
            return normalize(vec3(0.0, a.y, a.x) * w.x + vec3(b.x, 0.0, -b.y) * w.y + vec3(c.x, c.y, 0.0) * w.z + n); }`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          vec3 wn = normalize(vWN);
          vec3 w = pow(abs(wn), vec3(5.0)); w /= w.x + w.y + w.z;
          float big = tNoise(vWPos.xz * 0.23) * 0.6 + tNoise(vWPos.xz * 0.71) * 0.4;
          vec2 su = vWPos.xz * 0.42;
          vec2 su2 = vec2(su.y, -su.x) * 0.31;
          vec3 rp = vWPos * 0.72;
          // sườn dốc không đọng được cát: gợn tắt dần, sỏi và đá vụn thế chỗ
          float steep = smoothstep(0.97, 0.86, wn.y);
          vec4 so = mix(texture2D(sandO, su), vec4(1.0, 0.9, 0.5, 1.0), steep);
          vec4 ro = triTex(reefrockO, rp, w);
          vec3 bp = vWPos * 0.756;
          vec4 bo = triTex(rubbleO, bp, w);
          // dưới 4,5 m thêm một lớp vân mịn lấy từ chính ảnh đó, khỏi tải thêm ảnh
          float close = smoothstep(4.5, 0.8, length(vViewPosition));
          // trộn theo độ cao của bề mặt nên mép cát len vào khe đá
          // dốc đứng thì vụn cũng không nằm lại, chỉ còn đá
          float rk = smoothstep(0.38, 0.62, vRock + smoothstep(0.93, 0.84, wn.y) * 0.6 + (ro.b - 0.56) * 0.7 + (0.5 - so.b) * 0.3 + (big - 0.5) * 0.35);
          float rb = (1.0 - rk) * max(steep, smoothstep(0.1, 0.42, vRock + (bo.b - 0.5) * 0.5 + (big - 0.5) * 0.5));
          vec3 sc = mix(texture2D(sandC, su).rgb, texture2D(sandC, su2).rgb, 0.45) * 1.12;
          vec3 rc = triTex(reefrockC, rp, w).rgb * mix(0.75, 1.2, triTex(reefrockC, rp * 0.17, w).g);
          if (close > 0.0) {
            sc *= mix(1.0, 0.35 + 1.7 * texture2D(sandC, su * 5.3).g, close * 0.6);
            rc *= mix(1.0, 0.5 + 3.7 * triTex(reefrockC, rp * 4.3, w).g, close * 0.6);
          }
          // tảo và san hô vỏ loang lổ
          vec3 algae = mix(vec3(0.62, 0.55, 0.36), vec3(0.78, 0.5, 0.56), tNoise(vWPos.xz * 0.9 + 7.0));
          rc = mix(rc, rc * algae * 1.7, smoothstep(0.35, 0.8, big) * 0.75);
          vec3 bc = triTex(rubbleC, bp, w).rgb;
          diffuseColor.rgb = mix(mix(sc, bc, rb), rc, rk) * mix(0.84, 1.1, big);
          float tAO = mix(mix(so.r, bo.r, rb), ro.r, rk);
          // mép đá tối nhẹ cho đá như cắm vào cát
          diffuseColor.rgb *= mix(0.55, 1.0, tAO) * (1.0 - 0.9 * rk * (1.0 - rk));`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(so.g, bo.g, rb), ro.g, rk);')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          vec3 sn = triNormal(sandN, vWPos * 0.42, vec3(0.0, 1.0 - steep, 0.0), wn);
          vec3 rn = triNormal(reefrockN, rp, w * 1.5, wn);
          vec3 bn = triNormal(rubbleN, bp, w * 1.3, wn);
          normal = normalize((viewMatrix * vec4(mix(mix(sn, bn, rb), rn, rk), 0.0)).xyz);`,
        )
    },
  })
  const group = new THREE.Group()
  const floor = new Floor(material)
  group.add(floor.mesh)
  const addPiece = (cx: number, cz: number, segments: number) => floor.add(buildChunk(site, cx, cz, segments))
  const chunks: Chunk[] = []
  for (let cx = 0; cx < CHUNKS; cx++) {
    for (let cz = 0; cz < CHUNKS; cz++) {
      const x = cx * CHUNK_SIZE - WORLD_SIZE / 2
      const z = cz * CHUNK_SIZE - WORLD_SIZE / 2
      // người chơi không tới được vòng ngoài nên chỗ đó chỉ cần lưới thưa
      const inPlay = Math.abs(x + CHUNK_SIZE / 2) < 46 && z > -37 && z < 73
      chunks.push({ near: inPlay ? addPiece(cx, cz, SEGMENTS[quality]) : null, far: addPiece(cx, cz, FAR_SEGMENTS), x, z })
    }
  }
  const mounds: Piece[] = []
  return {
    group,
    /** Đụn cát vẽ chung một lượt với đáy biển. Gọi trước khung hình đầu tiên */
    addMounds: (geometries: THREE.BufferGeometry[]) => mounds.push(...geometries.map((geometry) => floor.add(geometry))),
    update: (camera: THREE.Vector3) => floor.show([...visiblePieces(chunks, camera), ...mounds.filter(({ bounds }) => inView(bounds))]),
  }
}
