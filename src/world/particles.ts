import * as THREE from 'three'
import { WATER_GLSL, waterUniforms } from '../engine/water'
import type { Quality } from '../game/types'
import { bubbleRise, bubbleSwell } from './bubble'
import { seeded } from './noise'
import { inView } from './scatter'

// Ba loại hạt dùng chung một bộ uniform: nước, ống kính và đèn lặn
const uniforms = {
  ...waterUniforms,
  /** một mét ở cách mắt một mét dài bao nhiêu điểm ảnh */
  uFocal: { value: 800 },
  /** bề ngang khung hình, điểm ảnh */
  uWide: { value: 1280 },
  uLampPos: { value: new THREE.Vector3() },
  uLampDir: { value: new THREE.Vector3(0, 0, -1) },
  uLampCone: { value: new THREE.Vector2(0.91, 0.98) },
  uLampColor: { value: new THREE.Color(0, 0, 0) },
}
const viewport = new THREE.Vector4()

/** Gọi ngay trước khi vẽ: cỡ hạt đúng theo độ phân giải và góc nhìn, đèn lấy từ đèn thật gắn trên camera */
function followView(renderer: THREE.WebGLRenderer, _scene: THREE.Scene, camera: THREE.Camera) {
  renderer.getCurrentViewport(viewport)
  uniforms.uFocal.value = viewport.w * 0.5 * camera.projectionMatrix.elements[5]
  uniforms.uWide.value = viewport.z
  const lamp = camera.children.find((child) => child instanceof THREE.SpotLight)
  if (!lamp) return
  const { uLampPos, uLampDir, uLampCone, uLampColor } = uniforms
  uLampPos.value.setFromMatrixPosition(lamp.matrixWorld)
  uLampDir.value.setFromMatrixPosition(lamp.target.matrixWorld).sub(uLampPos.value).normalize()
  uLampCone.value.set(Math.cos(lamp.angle), Math.cos(lamp.angle * (1 - lamp.penumbra)))
  uLampColor.value.copy(lamp.color).multiplyScalar(lamp.intensity)
}

const LAMP_GLSL = /* glsl */ `
uniform vec3 uLampPos, uLampDir, uLampColor;
uniform vec2 uLampCone;
// Đèn lặn rọi tới điểm p, nước nuốt dần trên đường đi
vec3 lampAt(vec3 p){
  vec3 v = p - uLampPos;
  float l = max(length(v), 0.35);
  return uLampColor * smoothstep(uLampCone.x, uLampCone.y, dot(v, uLampDir) / l) * pow(l, -1.6) * torchNear(l) * exp(-uExt * l);
}`

/** Khối hình lặp lại nhiều lần, mỗi bản có hai vec4 riêng */
function instanced(base: THREE.BufferGeometry, max: number) {
  const geometry = new THREE.InstancedBufferGeometry()
  geometry.setIndex(base.index)
  geometry.setAttribute('position', base.attributes.position)
  const place = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
  const look = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('aPlace', place)
  geometry.setAttribute('aLook', look)
  geometry.instanceCount = 0
  return { geometry, place, look }
}

const bounds = new THREE.Sphere()

/** Dồn các bản nằm trong khung hình lên đầu, trả về số bản còn lại */
function keepInView({ place, look }: ReturnType<typeof instanced>, live: number) {
  let kept = 0
  for (let i = 0; i < live; i++) {
    bounds.center.fromBufferAttribute(place, i)
    bounds.radius = place.getW(i) * 2
    if (!inView(bounds)) continue
    for (const { array } of [place, look]) array.copyWithin(kept * 4, i * 4, i * 4 + 4)
    kept++
  }
  return kept
}

/** Chỉ vẽ các bản còn sống, không còn bản nào thì bỏ hẳn lượt vẽ */
function showLive(mesh: THREE.Mesh, { geometry, place, look }: ReturnType<typeof instanced>, live: number) {
  mesh.visible = live > 0
  geometry.instanceCount = live
  if (live === 0) return
  place.needsUpdate = true
  look.needsUpdate = true
}

/** Nơi khác tính đường đi của hạt, lõi Rust dùng. Mỗi hạt còn sống bốn số ở mỗi mảng */
export interface ParticleSource {
  emit(origin: THREE.Vector3, count: number, spread: number): void
  update(dt: number, time: number): { place: Float32Array; look: Float32Array }
}

function copySource(buffers: ReturnType<typeof instanced>, { place, look }: ReturnType<ParticleSource['update']>) {
  buffers.place.array.set(place)
  buffers.look.array.set(look)
  return place.length / 4
}

// Chỉ khoảng 5% lọt vào khung hình, mỗi hạt vài điểm ảnh
const SNOW_COUNT: Record<Quality, number> = { low: 8000, medium: 8000, high: 16000 }

/** Hạt lơ lửng, cuộn vòng quanh camera nên không bao giờ hết */
export function createMarineSnow(quality: Quality) {
  const count = SNOW_COUNT[quality]
  const geometry = new THREE.BufferGeometry()
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; varying vec4 vColor; varying vec4 vShape;
      uniform float uFocal, uWide;
      ${WATER_GLSL.replaceAll(' texture(', ' textureLod(')}
      ${LAMP_GLSL}
      void main(){
        // 1,6% là mảnh vụn trôi sát kính, nằm ngoài vùng nét nên nhòe
        float flake = step(0.984, aSeed.w);
        float rnd = fract(aSeed.w * 97.0);
        float box = mix(7.0, 2.6, flake);
        vec3 p = aSeed.xyz * box - vec3(0.0, uTime * (0.006 + 0.02 * rnd), 0.0);
        p = mod(p - cameraPosition + box * 0.5, box) - box * 0.5;
        // mờ hẳn trước khi tới mép hộp nên không thấy hạt nhảy chỗ
        float fade = 1.0 - smoothstep(0.5, 0.96, length(p) / (box * 0.5));
        // hạt mờ hẳn, sau lưng hoặc khi mắt ở trên nước: bỏ sớm
        gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        gl_PointSize = 1.0;
        if (fade <= 0.0 || cameraPosition.y > 0.0 || dot(p, vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2])) > 0.3) return;
        p += cameraPosition;
        // sóng lừng đẩy cả đám đi cùng nhau, thêm chút xoáy riêng
        float swell = exp(p.y * 0.07);
        p += vec3(0.13, 0.035, 0.08) * swell * sin(uTime * vec3(0.9, 1.1, 0.75) + p.zxy * vec3(0.5, 0.6, 0.4));
        p += 0.035 * sin(uTime * (0.25 + 0.3 * rnd) + aSeed.yzx * 40.0);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = max(length(mv.xyz), 0.05);
        float size = mix(0.0022 + 0.011 * pow(rnd, 6.0), 0.007 + 0.008 * rnd, flake);
        float px = size * uFocal / d;
        float shown = clamp(px, 4.5, max(uWide * 0.009, 5.0));
        // nhỏ hơn cỡ vẽ tối thiểu thì giảm độ đậm, nhờ vậy hạt xa không lấp lánh như sao
        float cover = pow(min(px / shown, 1.0), 0.75);
        float a = fade * cover * smoothstep(0.02, 0.2, -p.y);
        a *= mix(smoothstep(0.2, 0.6, d) * (0.1 + 0.8 * pow(fract(aSeed.w * 613.0), 2.5)), smoothstep(0.22, 0.5, d) * 0.3, flake);
        // chỗ dày chỗ thưa từng đám, không rải đều như sao
        a *= 0.5 + 1.1 * smoothstep(-0.5, 1.2, sin(p.x * 1.1 + 1.6 * sin(p.z * 0.8)) + sin(p.y * 1.5 - p.z * 0.7));
        float turn = aSeed.x * 40.0 + uTime * (rnd - 0.5) * 0.6;
        vShape = vec4(cos(turn), sin(turn), 1.0 + 1.1 * aSeed.y * smoothstep(4.5, 8.0, shown), flake);
        gl_PointSize = shown;
        gl_Position = projectionMatrix * mv;
        // cả hạt chung một màu nên tính ở đây, khỏi lặp lại cho từng điểm ảnh
        float depth = max(-p.y, 0.0);
        vec3 sun = sunAtDepth(depth);
        float spark = mix(0.55, causticAt(p, 0.0).g, uCausticGain * exp(-depth * 0.05));
        vec3 c = (uWaterCol * 2.6 + 0.12) * sun * (0.5 + 1.1 * spark) + min(lampAt(p) * 0.1, 0.9) * (1.0 - 0.75 * flake);
        vColor = vec4(applyWaterColumn(c, cameraPosition, p), a);
      }`,
    fragmentShader: /* glsl */ `
      varying vec4 vColor; varying vec4 vShape;
      void main(){
        vec2 q = (gl_PointCoord - 0.5) * 2.0;
        q = vec2(q.x * vShape.x + q.y * vShape.y, (q.y * vShape.x - q.x * vShape.y) * vShape.z);
        float r2 = dot(q, q);
        float soft = exp(-r2 * mix(4.0, 2.2, vShape.w)) * (1.0 - smoothstep(0.3, 1.0, r2));
        float a = vColor.a * soft;
        if (a < 0.003) discard;
        gl_FragColor = vec4(vColor.rgb, a);
      }`,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  points.onBeforeRender = followView
  return points
}

const MAX_BUBBLES = 260
const BUBBLE_LIFE = 14

/** Bong bóng thở ra: bám camera rồi nổi lên, to dần khi áp suất giảm */
export class Bubbles {
  mesh: THREE.Mesh
  /** null: tự tính ở đây */
  source: ParticleSource | null = null
  private buffers: ReturnType<typeof instanced>
  private life = new Float32Array(MAX_BUBBLES)
  private positions = Array.from({ length: MAX_BUBBLES }, () => new THREE.Vector3())
  private sizes = new Float32Array(MAX_BUBBLES)
  /** áp suất lúc sinh ra, mét nước */
  private pressure = new Float32Array(MAX_BUBBLES)
  private next = 0

  constructor(quality: Quality) {
    const [around, along] = quality === 'high' ? [10, 7] : [8, 5]
    this.buffers = instanced(new THREE.SphereGeometry(1, around, along), MAX_BUBBLES)
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: /* glsl */ `
        attribute vec4 aPlace, aLook; varying vec3 vN, vW; varying float vA;
        uniform float uTime, uFocal;
        void main(){
          float radius = aPlace.w, seed = aLook.x;
          // nhỏ thì tròn, vừa thì dẹt và rung, lớn thì thành chỏm cầu đáy phẳng
          float soft = smoothstep(0.002, 0.014, radius) * (0.65 + 0.35 * sin(seed * 1.9));
          float cap = smoothstep(0.008, 0.018, radius);
          float beat = uTime * (20.0 - 9.0 * cap) + seed;
          vec3 s = vec3(1.0 + 0.3 * soft, 1.0 - 0.34 * soft, 1.0 + 0.3 * soft);
          s += soft * vec3(0.13 * sin(beat), 0.09 * sin(beat * 1.3 + 1.0), -0.13 * sin(beat));
          s.y *= mix(1.0, 0.3, cap * step(position.y, 0.0));
          vec3 p = position * s;
          p.y += cap * 0.1 * sin(atan(position.z, position.x) * 3.0 + beat * 0.7) * (1.0 - abs(position.y));
          p.xz += p.y * soft * 0.3 * vec2(cos(beat * 0.35), sin(beat * 0.35));
          vN = position / s;
          vW = aPlace.xyz + p * radius;
          vec4 mv = viewMatrix * vec4(vW, 1.0);
          float d = length(mv.xyz);
          vA = aLook.y * smoothstep(0.08, 0.22, d) * smoothstep(0.2, 1.6, radius * uFocal / d);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN, vW; varying float vA;
        ${WATER_GLSL}
        ${LAMP_GLSL}
        void main(){
          vec3 V = normalize(vW - cameraPosition), N = normalize(vN);
          // gợn nhẹ trên vỏ làm vệt sáng vỡ ra
          N = normalize(N + 0.07 * sin(vN.yzx * 7.0 + uTime * vec3(9.0, 7.0, 8.0) + vW.x * 30.0));
          float c = max(-dot(V, N), 0.0), s2 = 1.0 - c * c;
          // từ nước nhìn vào khí: quá 48.6 độ là gương, ở giữa thì nhìn xuyên qua và bị bẻ ra ngoài
          float mirror = smoothstep(0.42, 0.58, s2);
          vec3 dir = normalize(mix(V + N * s2 * 1.3, reflect(V, N), mirror));
          float depth = max(-vW.y, 0.0);
          vec3 sun = sunAtDepth(depth);
          vec3 sky = vec3(1.25, 1.35, 1.35) * sun * exp(-uExt * depth / max(dir.y, 0.5)) * smoothstep(0.45, 0.8, dir.y);
          vec3 col = inscatter(dir) + sky + 0.12 * sun * max(-dir.y, 0.0);
          col += sun * uCausticGain * pow(max(dot(dir, uSunW), 0.0), 160.0) * 7.0;
          col += lampAt(vW) * (0.007 * mirror + 0.1 * pow(c, 90.0));
          float a = mix(0.1 + 0.9 * s2, 0.96, mirror) * smoothstep(0.0, 0.16, c);
          gl_FragColor = vec4(applyWaterColumn(col, cameraPosition, vW), a * vA);
        }`,
    })
    this.mesh = new THREE.Mesh(this.buffers.geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.onBeforeRender = followView
  }

  emit(origin: THREE.Vector3, count: number, spread: number) {
    if (this.source) return this.source.emit(origin, count, spread)
    for (let i = 0; i < count; i++) {
      const k = this.next
      this.next = (this.next + 1) % MAX_BUBBLES
      this.life[k] = BUBBLE_LIFE
      this.sizes[k] = 0.0014 + Math.random() ** 3 * 0.0286
      this.pressure[k] = 10 + Math.max(-origin.y, 0)
      this.positions[k].set(
        origin.x + (Math.random() - 0.5) * spread,
        origin.y + (Math.random() - 0.5) * spread,
        origin.z + (Math.random() - 0.5) * spread,
      )
    }
  }

  update(dt: number, time: number) {
    if (this.source) return this.show(copySource(this.buffers, this.source.update(dt, time)))
    const { place, look } = this.buffers
    let live = 0
    for (let k = 0; k < MAX_BUBBLES; k++) {
      if (this.life[k] <= 0) continue
      this.life[k] -= dt
      const p = this.positions[k]
      const size = this.sizes[k] * bubbleSwell(this.pressure[k], 10 + Math.max(-p.y, 0))
      p.y += bubbleRise(size) * dt
      // bọt vừa đi ngoằn ngoèo, bọt li ti đi thẳng
      const sway = Math.min(size * 20, 0.13) * dt
      p.x += Math.sin(time * 6 + k * 1.7) * sway
      p.z += Math.cos(time * 5 + k * 2.3) * sway
      if (p.y > -0.05) this.life[k] = 0
      if (this.life[k] <= 0) continue
      place.setXYZW(live, p.x, p.y, p.z, size)
      look.setXYZW(live, k * 2.4, Math.min(this.life[k], 1), 0, 0)
      live++
    }
    this.show(live)
  }

  private show(live: number) {
    showLive(this.mesh, this.buffers, keepInView(this.buffers, live))
  }
}

const MAX_PUFFS = 64
const PUFF_LIFE = 3.2
const CLOUD_SIZE = 64

/** Ảnh mây nhỏ, lặp khít mép, dựng một lần */
function createCloudTexture() {
  const random = seeded(7)
  const grid = Float32Array.from({ length: 32 * 32 }, random)
  const at = (x: number, y: number, n: number) => grid[(y % n) * 32 + (x % n)]
  const noise = (x: number, y: number, n: number) => {
    const ix = Math.floor(x)
    const iy = Math.floor(y)
    const fx = THREE.MathUtils.smoothstep(x - ix, 0, 1)
    const fy = THREE.MathUtils.smoothstep(y - iy, 0, 1)
    const top = THREE.MathUtils.lerp(at(ix, iy, n), at(ix + 1, iy, n), fx)
    const bottom = THREE.MathUtils.lerp(at(ix, iy + 1, n), at(ix + 1, iy + 1, n), fx)
    return THREE.MathUtils.lerp(top, bottom, fy)
  }
  const data = new Uint8Array(CLOUD_SIZE * CLOUD_SIZE)
  for (let i = 0; i < data.length; i++) {
    const x = (i % CLOUD_SIZE) / CLOUD_SIZE
    const y = Math.floor(i / CLOUD_SIZE) / CLOUD_SIZE
    data[i] = 255 * (noise(x * 4, y * 4, 4) * 0.5 + noise(x * 8, y * 8, 8) * 0.3 + noise(x * 16, y * 16, 16) * 0.2)
  }
  const texture = new THREE.DataTexture(data, CLOUD_SIZE, CLOUD_SIZE, THREE.RedFormat)
  texture.wrapS = THREE.RepeatWrapping
  texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

/** Bụi cát cuộn lên khi có thứ quẫy sát đáy. origin nằm ngay trên mặt cát */
export class SandPuff {
  mesh: THREE.Mesh
  /** null: tự tính ở đây */
  source: ParticleSource | null = null
  private buffers = instanced(new THREE.PlaneGeometry(2, 2), MAX_PUFFS)
  private life = new Float32Array(MAX_PUFFS)
  private positions = Array.from({ length: MAX_PUFFS }, () => new THREE.Vector3())
  private velocities = Array.from({ length: MAX_PUFFS }, () => new THREE.Vector3())
  private ground = new Float32Array(MAX_PUFFS)
  private sizes = new Float32Array(MAX_PUFFS)
  private next = 0

  constructor() {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...uniforms, uCloud: { value: createCloudTexture() } },
      vertexShader: /* glsl */ `
        attribute vec4 aPlace, aLook; varying vec3 vW; varying vec2 vQ, vUv2; varying vec4 vLook;
        void main(){
          vQ = position.xy;
          vLook = aLook;
          float turn = aLook.x * 1.7 + aLook.y * (fract(aLook.x * 0.37) - 0.5) * 1.6;
          vUv2 = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy * 0.42 + fract(aLook.x * vec2(0.37, 0.71));
          vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
          vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vW = aPlace.xyz + (right * position.x + up * position.y * 0.8) * aPlace.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; varying vec2 vQ, vUv2; varying vec4 vLook;
        uniform sampler2D uCloud;
        ${WATER_GLSL}
        ${LAMP_GLSL}
        void main(){
          float age = vLook.y;
          float n = texture2D(uCloud, vUv2).r * 0.6 + texture2D(uCloud, vUv2 * 2.7 + age * 0.12).r * 0.4;
          // càng lâu càng rã thành sợi
          float body = (1.0 - dot(vQ, vQ)) * (3.2 * n - 0.75);
          float a = smoothstep(0.04 + 0.25 * age, 0.85, body);
          a *= 0.8 * smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(0.1, 1.0, age));
          // tan vào mặt cát và trước ống kính, không lộ đường cắt
          a *= smoothstep(0.0, 0.07, vW.y - vLook.z) * smoothstep(0.15, 0.5, distance(vW, cameraPosition));
          if (a < 0.004) discard;
          float lit = 0.72 + 0.28 * vQ.y + 1.5 * (n - 0.45);
          vec3 c = vec3(0.66, 0.55, 0.39) * (sunAtDepth(max(-vW.y, 0.0)) * 1.35 + lampAt(vW) * 0.07) * lit;
          gl_FragColor = vec4(applyWaterColumn(c, cameraPosition, vW), a);
        }`,
    })
    this.mesh = new THREE.Mesh(this.buffers.geometry, material)
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.onBeforeRender = followView
  }

  /** count khoảng 8-14 cho một cú chộp, spread là bề rộng đám bụi tính bằng mét */
  emit(origin: THREE.Vector3, count: number, spread: number) {
    if (this.source) return this.source.emit(origin, count, spread)
    for (let i = 0; i < count; i++) {
      const k = this.next
      this.next = (this.next + 1) % MAX_PUFFS
      const angle = Math.random() * Math.PI * 2
      const reach = Math.sqrt(Math.random())
      const push = spread * (0.5 + reach * 1.5)
      this.life[k] = PUFF_LIFE * (0.75 + Math.random() * 0.25)
      this.ground[k] = origin.y - 0.03
      this.sizes[k] = spread * (0.5 + Math.random() * 0.5)
      this.positions[k].set(
        origin.x + Math.cos(angle) * reach * spread * 0.3,
        origin.y + 0.02 + Math.random() * spread * 0.15,
        origin.z + Math.sin(angle) * reach * spread * 0.3,
      )
      this.velocities[k].set(Math.cos(angle) * push, spread * (0.9 + (1 - reach) * 2.6), Math.sin(angle) * push)
    }
  }

  update(dt: number, time: number) {
    if (this.source) return showLive(this.mesh, this.buffers, copySource(this.buffers, this.source.update(dt, time)))
    const { place, look } = this.buffers
    const drag = Math.exp(-2.6 * dt)
    let live = 0
    for (let k = 0; k < MAX_PUFFS; k++) {
      if (this.life[k] <= 0) continue
      this.life[k] -= dt
      if (this.life[k] <= 0) continue
      const age = 1 - this.life[k] / PUFF_LIFE
      const p = this.positions[k]
      // bung nhanh, bị nước hãm lại, rồi lắng xuống
      this.velocities[k].multiplyScalar(drag)
      p.addScaledVector(this.velocities[k], dt)
      p.y -= 0.035 * dt
      place.setXYZW(live, p.x, p.y, p.z, this.sizes[k] * (0.45 + 1.5 * Math.sqrt(age)))
      look.setXYZW(live, k + 1, age, this.ground[k], 0)
      live++
    }
    showLive(this.mesh, this.buffers, live)
  }
}
