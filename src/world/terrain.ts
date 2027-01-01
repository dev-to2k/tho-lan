import * as THREE from 'three'
import { loadTexture } from '../engine/assets'
import { underwater } from '../engine/water'
import { fbm, noise2 } from './noise'
import { createWallSite } from './wall/site'
import type { Quality, ZoneId } from '../game/types'

export const WORLD_SIZE = 180

const smooth = THREE.MathUtils.smoothstep

export interface Site {
  height(x: number, z: number): number
  /** Độ nhô của dải rạn đá, 0 là lạch cát */
  mask(x: number, z: number): number
  normal(x: number, z: number, target: THREE.Vector3): THREE.Vector3
  /** Bùn nâu phủ đáy: 0 là rạn sáng, 1 là đáy vịnh lạnh */
  silt?: number
}

interface SiteShape {
  base(x: number, z: number): number
  relief: number
  /** biên độ gồ ghề của dải đá */
  rough: number
  ceiling: number
  silt?: number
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
    silt: 1,
  },
}

// Các hang tôm x, z, yaw: phải khớp DENS trong world.ts. Trước cửa là nền cát thấp để nhìn thấy tôm từ xa
const DEN_MOUTHS: [number, number, number][] = [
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
  return { height, mask, normal, silt: shape.silt }
}

export const CHUNKS = 10
const CHUNK_SIZE = WORLD_SIZE / CHUNKS
/** Số ô mỗi cạnh của một mảnh 18 m khi ở gần; xa thì dùng FAR_SEGMENTS */
export const SEGMENTS: Record<Quality, number> = { low: 14, medium: 18, high: 33 }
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
  geometry.computeBoundingSphere()
  return geometry
}

interface Chunk {
  /** mảnh ngoài vùng chơi không có bản dày */
  near: THREE.Mesh | null
  far: THREE.Mesh
  /** góc nhỏ nhất của mảnh */
  x: number
  z: number
}

/** Khoảng cách ngang tới mép gần nhất của mảnh */
function distanceToChunk({ x, z }: Chunk, camera: THREE.Vector3) {
  const dx = Math.max(x - camera.x, 0, camera.x - x - CHUNK_SIZE)
  const dz = Math.max(z - camera.z, 0, camera.z - z - CHUNK_SIZE)
  return Math.hypot(dx, dz)
}

function showChunks(chunks: Chunk[], camera: THREE.Vector3) {
  for (const chunk of chunks) {
    const distance = distanceToChunk(chunk, camera)
    const showNear = chunk.near !== null && distance < DETAIL_DISTANCE
    if (chunk.near) chunk.near.visible = showNear
    chunk.far.visible = !showNear && distance < REACH
  }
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
      shader.uniforms.uSilt = { value: site.silt ?? 0 }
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
          uniform float uSilt;
          ${LAYERS.map((name) => `uniform sampler2D ${name}C, ${name}N, ${name}O;`).join('\n')}
          float tHash(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
          float tNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
            return mix(mix(tHash(i), tHash(i+vec2(1,0)), f.x), mix(tHash(i+vec2(0,1)), tHash(i+vec2(1,1)), f.x), f.y); }
          // Chiếu ba trục để dốc không kéo giãn vân. Chỗ phẳng chỉ còn một trục nên chỉ đọc ảnh một lần;
          // đọc trong nhánh if thì phải đưa sẵn đạo hàm để card chọn đúng mipmap
          struct Spot { vec3 at, dx, dy, w; };
          vec3 axisWeight(vec3 n){ vec3 w = pow(abs(n), vec3(5.0)); w = max(w / (w.x + w.y + w.z) - 0.03, 0.0); return w / (w.x + w.y + w.z); }
          vec4 spotTex(sampler2D s, Spot p){
            vec4 c = vec4(0.0);
            if (p.w.x > 0.0) c += textureGrad(s, p.at.zy, p.dx.zy, p.dy.zy) * p.w.x;
            if (p.w.y > 0.0) c += textureGrad(s, p.at.xz, p.dx.xz, p.dy.xz) * p.w.y;
            if (p.w.z > 0.0) c += textureGrad(s, p.at.xy, p.dx.xy, p.dy.xy) * p.w.z;
            return c; }
          // độ lệch pháp tuyến trong không gian thế giới, cộng với pháp tuyến mặt đất rồi mới chuẩn hóa
          vec3 spotBump(sampler2D s, Spot p){
            vec3 n = vec3(0.0);
            if (p.w.x > 0.0) n.zy += (textureGrad(s, p.at.zy, p.dx.zy, p.dy.zy).xy * 2.0 - 1.0) * p.w.x;
            if (p.w.y > 0.0) n.xz += (textureGrad(s, p.at.xz, p.dx.xz, p.dy.xz).xy * 2.0 - 1.0) * p.w.y;
            if (p.w.z > 0.0) n.xy += (textureGrad(s, p.at.xy, p.dx.xy, p.dy.xy).xy * 2.0 - 1.0) * p.w.z;
            return n; }
          Spot scaled(Spot p, float k){ return Spot(p.at * k, p.dx * k, p.dy * k, p.w); }
          // hướng gợn cát thứ hai: xoay 40 độ quanh trục đứng
          const mat3 TURN = mat3(0.766, 0.0, -0.643, 0.0, 1.0, 0.0, 0.643, 0.0, 0.766);`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `
          vec3 wn = normalize(vWN);
          Spot ground = Spot(vWPos, dFdx(vWPos), dFdy(vWPos), axisWeight(wn));
          float big = tNoise(vWPos.xz * 0.23) * 0.6 + tNoise(vWPos.xz * 0.71) * 0.4;
          // cát vịnh: hai hướng gợn chia nhau từng mảng, chỗ gợn rõ chỗ gần phẳng. Cát rạn một hướng, gợn thấp để nhường vân nắng
          float veer = uSilt * smoothstep(0.42, 0.58, tNoise(vWPos.xz * 0.19 + 31.0) * 0.8 + tNoise(vWPos.xz * 0.83) * 0.2);
          Spot sandA = scaled(ground, 0.42);
          Spot sandB = Spot(TURN * vWPos * 0.37 + 0.37, TURN * ground.dx * 0.37, TURN * ground.dy * 0.37, axisWeight(TURN * wn));
          vec4 so = vec4(0.0);
          vec3 sc = vec3(0.0), sandBump = vec3(0.0);
          if (veer < 1.0) {
            so += spotTex(sandO, sandA) * (1.0 - veer);
            sc += spotTex(sandC, sandA).rgb * (1.0 - veer);
            sandBump += spotBump(sandN, sandA) * (1.0 - veer);
          }
          if (veer > 0.0) {
            so += spotTex(sandO, sandB) * veer;
            sc += spotTex(sandC, sandB).rgb * veer;
            sandBump += (spotBump(sandN, sandB) * TURN) * veer;
          }
          sc *= 1.12;
          sandBump *= mix(0.55, mix(0.35, 1.1, smoothstep(0.25, 0.7, tNoise(vWPos.xz * 0.37 + 5.0))), uSilt) * smoothstep(0.55, 0.9, wn.y);
          Spot pieces = scaled(ground, 0.756);
          vec4 bo = spotTex(rubbleO, pieces);
          // lạch cát thuần thì khỏi đọc ảnh đá
          Spot stone = scaled(ground, 0.72);
          vec4 ro = vec4(1.0, 0.8, 0.5, 1.0);
          vec3 rc = vec3(0.0), stoneBump = vec3(0.0);
          if (vRock > 0.02) {
            ro = spotTex(reefrockO, stone);
            rc = spotTex(reefrockC, stone).rgb;
            stoneBump = spotBump(reefrockN, stone) * mix(1.5, 1.0, uSilt);
            // gờ và hốc cỡ 10-60 cm: cùng ảnh đá phóng to, chỗ trũng tối và đọng rêu
            Spot lumps = scaled(stone, 0.28);
            float rise = smoothstep(0.35, 0.72, spotTex(reefrockO, lumps).b);
            rc *= mix(vec3(0.62, 0.62, 0.48), vec3(1.2), rise);
            stoneBump += spotBump(reefrockN, lumps) * mix(1.1, 0.35, uSilt); // đèn pin rọi xiên nên vịnh cần ít hơn, không thì vân thành sóng xoáy
            // dưới 1,5 m thì thêm một lớp vân mịn
            float close = smoothstep(1.6, 0.5, length(vViewPosition));
            if (close > 0.0) {
              Spot pores = scaled(stone, 4.3);
              rc *= mix(1.0, 0.45 + 3.6 * spotTex(reefrockC, pores).g, close * 0.7);
              stoneBump += spotBump(reefrockN, pores) * 0.6 * close;
            }
          }
          // trộn theo độ cao của bề mặt nên mép cát len vào khe đá
          float rk = vRock > 0.02 ? smoothstep(0.43, 0.57, vRock + (ro.b - so.b) * 0.6 + (big - 0.5) * 0.35) : 0.0;
          // sỏi gom ở chân đá, và phủ sườn dốc vì cát không đọng được ở đó
          float rb = (1.0 - rk) * max(smoothstep(0.04, 0.3, vRock + (bo.b - 0.5) * 0.5 + (big - 0.5) * 0.5), smoothstep(0.88, 0.7, wn.y));
          // tảo và san hô vỏ loang lổ
          vec3 algae = mix(vec3(0.62, 0.55, 0.36), vec3(0.78, 0.5, 0.56), tNoise(vWPos.xz * 0.9 + 7.0));
          rc = mix(rc, rc * algae * 1.7, smoothstep(0.35, 0.8, big) * 0.75);
          vec3 bc = spotTex(rubbleC, pieces).rgb;
          diffuseColor.rgb = mix(mix(sc, bc, rb), rc, rk) * mix(0.84, 1.1, big);
          float tAO = mix(mix(so.r, bo.r, rb), ro.r, rk);
          diffuseColor.rgb *= mix(0.55, 1.0, tAO) * (1.0 - 1.4 * rk * (1.0 - rk));
          // vịnh lạnh: bỏ sắc hồng, ngả nâu ô liu và tối đi, bùn mịn đọng ở mặt nằm ngang và chỗ trũng
          float mud = 0.0;
          if (uSilt > 0.0) {
            float low = 0.5 - mix(mix(so.b, bo.b, rb), ro.b, rk);
            mud = uSilt * mix(1.0, 0.4, rk) * smoothstep(0.72, 0.97, wn.y) * smoothstep(0.3, 0.65, big + low * 0.6);
            float gray = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
            float blotch = tNoise(vWPos.xz * 1.3 + vWPos.y * 2.0 + 11.0) * 0.6 + tNoise(vWPos.xz * 4.1 + vWPos.y * 5.0) * 0.4;
            vec3 cold = gray * mix(vec3(0.72, 0.64, 0.46), mix(vec3(0.54, 0.51, 0.31), vec3(1.0, 0.86, 0.66), smoothstep(0.3, 0.68, blotch)), rk);
            diffuseColor.rgb = mix(diffuseColor.rgb, cold, uSilt * 0.85);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.115, 0.07) * (0.45 + 2.2 * gray), mud * 0.6);
          }`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(so.g, bo.g, rb), ro.g, rk);')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          vec3 groundBump = mix(mix(sandBump, spotBump(rubbleN, pieces) * 1.3, rb), stoneBump, rk) * (1.0 - mud * 0.5);
          normal = normalize((viewMatrix * vec4(wn + groundBump, 0.0)).xyz);`,
        )
    },
  })
  const group = new THREE.Group()
  const createMesh = (cx: number, cz: number, segments: number) => {
    const mesh = new THREE.Mesh(buildChunk(site, cx, cz, segments), material)
    mesh.receiveShadow = true
    mesh.renderOrder = 3 // vẽ sau đá và san hô, chỗ bị che khỏi tô
    group.add(mesh)
    return mesh
  }
  const chunks: Chunk[] = []
  for (let cx = 0; cx < CHUNKS; cx++) {
    for (let cz = 0; cz < CHUNKS; cz++) {
      const x = cx * CHUNK_SIZE - WORLD_SIZE / 2
      const z = cz * CHUNK_SIZE - WORLD_SIZE / 2
      // người chơi không tới được vòng ngoài nên chỗ đó chỉ cần lưới thưa
      const inPlay = Math.abs(x + CHUNK_SIZE / 2) < 46 && z > -37 && z < 73
      chunks.push({ near: inPlay ? createMesh(cx, cz, SEGMENTS[quality]) : null, far: createMesh(cx, cz, FAR_SEGMENTS), x, z })
    }
  }
  return { group, material, update: (camera: THREE.Vector3) => showChunks(chunks, camera) }
}
