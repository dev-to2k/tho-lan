import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { AO_GLSL, AoPass } from './ao'
import { WATER_GLSL, waterUniforms } from './water'
import type { Quality } from '../game/types'

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`

interface PostPreset {
  pixelRatio: number
  samples: number
  raySteps: number
  rayScale: number
  /** số mẫu bóng tiếp xúc, 0 là tắt hẳn */
  aoTaps: number
}
const PRESETS: Record<Quality, PostPreset> = {
  low: { pixelRatio: 1, samples: 0, raySteps: 8, rayScale: 0.25, aoTaps: 0 },
  medium: { pixelRatio: 1.5, samples: 2, raySteps: 14, rayScale: 0.33, aoTaps: 7 },
  high: { pixelRatio: 2, samples: 4, raySteps: 28, rayScale: 0.5, aoTaps: 12 },
}
const BLOOM_LEVELS = 5

function pass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines = {}) {
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader,
    uniforms,
    defines,
    depthTest: false,
    depthWrite: false,
  })
  return new FullScreenQuad(material)
}

const hdrTarget = (samples = 0) =>
  new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: false })

/** Cảnh HDR -> tia nắng thể tích -> bloom -> tông màu */
export class PostPipeline {
  private preset: PostPreset
  private scene: THREE.WebGLRenderTarget
  private ao: AoPass | null = null
  private rays = hdrTarget()
  private mips = Array.from({ length: BLOOM_LEVELS }, () => hdrTarget())
  private raysQuad
  private downQuad
  private upQuad
  private finalQuad
  private renderer: THREE.WebGLRenderer

  constructor(renderer: THREE.WebGLRenderer, quality: Quality) {
    this.renderer = renderer
    this.preset = PRESETS[quality]
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: this.preset.samples })
    this.scene.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)
    if (this.preset.aoTaps) this.ao = new AoPass(this.scene.depthTexture, this.preset.aoTaps)

    this.raysQuad = pass(
      /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tDepth;
      uniform mat4 uInvViewProj;
      uniform vec3 uCam;
      uniform vec3 uLampDir;
      uniform float uLamp;
      ${WATER_GLSL}
      // tia nắng: cùng hoa văn caustics nhưng phóng to và trôi chậm
      float shaftAt(vec3 p){
        float depth = max(-p.y, 0.0);
        vec2 uv = (p.xz + uSunW.xz / uSunW.y * depth) / 17.0;
        float f = mod(uTime * 2.2, 32.0); float a = floor(f);
        float s0 = texture(uCaustics, vec3(uv, a), 1.5).g;
        float s1 = texture(uCaustics, vec3(uv, mod(a + 1.0, 32.0)), 1.5).g;
        float s = mix(s0, s1, f - a);
        return smoothstep(0.36, 0.62, s) * (0.35 + 0.65 * exp(-depth * 0.06));
      }
      // ma trận Bayer 4x4, lúc ghép lấy trung bình đúng 4x4 điểm nên hết hoa văn
      float bayer(vec2 p){
        vec2 a = mod(floor(p), 2.0), b = mod(floor(p * 0.5), 2.0);
        float lo = mod(2.0 * a.x + 3.0 * a.y, 4.0), hi = mod(2.0 * b.x + 3.0 * b.y, 4.0);
        return (4.0 * lo + hi + 0.5) / 16.0;
      }
      void main(){
        float z = texture2D(tDepth, vUv).r;
        vec4 h = uInvViewProj * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
        vec3 end = h.xyz / h.w;
        vec3 dir = normalize(end - uCam);
        float far = min(distance(end, uCam), 26.0);
        // dừng ở mặt nước
        if (dir.y > 0.0) far = min(far, max(-uCam.y, 0.0) / dir.y);
        vec3 sum = vec3(0.0);
        if (uCam.y < 0.0) {
          float jitter = bayer(gl_FragCoord.xy);
          float prev = 0.0;
          for (int i = 0; i < STEPS; i++) {
            float s = (float(i) + jitter) / float(STEPS);
            float t = far * s * s;
            float dt = t - prev; prev = t;
            vec3 p = uCam + dir * t;
            float shaft = shaftAt(p);
            vec3 T = exp(-uExt * t) * exp(-uKd * max(-p.y, 0.0));
            sum += T * shaft * dt * uCausticGain;
            float cone = smoothstep(0.90, 0.985, dot(dir, uLampDir)) * uLamp;
            sum += exp(-uExt * t * 2.0) * cone * dt / (1.0 + t * t * 0.5) * 0.35;
          }
          float mu = max(dot(dir, uSunW), 0.0);
          sum *= uWaterCol * 0.6 * (0.5 + 3.0 * pow(mu, 3.0));
        }
        gl_FragColor = vec4(sum, 1.0);
      }`,
      {
        ...waterUniforms,
        tDepth: { value: this.scene.depthTexture },
        uInvViewProj: { value: new THREE.Matrix4() },
        uCam: { value: new THREE.Vector3() },
        uLampDir: { value: new THREE.Vector3() },
        uLamp: { value: 0 },
      },
      { STEPS: this.preset.raySteps },
    )
    this.downQuad = pass(
      /* glsl */ `
      varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uFirst;
      vec3 s(vec2 o){ vec3 c = min(texture2D(tSrc, vUv + o * uTexel).rgb, vec3(24.0)); return c; }
      void main(){
        vec3 c = s(vec2(0.0)) * 4.0 + s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0));
        c /= 8.0;
        if (uFirst > 0.5) { float l = max(c.r, max(c.g, c.b)); c *= smoothstep(0.75, 1.6, l); }
        gl_FragColor = vec4(c, 1.0);
      }`,
      { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uFirst: { value: 0 } },
    )
    this.upQuad = pass(
      /* glsl */ `
      varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel;
      vec3 s(vec2 o){ return texture2D(tSrc, vUv + o * uTexel).rgb; }
      void main(){
        vec3 c = s(vec2(0.0)) * 4.0 + (s(vec2(-1.0,0.0)) + s(vec2(1.0,0.0)) + s(vec2(0.0,-1.0)) + s(vec2(0.0,1.0))) * 2.0
          + s(vec2(-1.0,-1.0)) + s(vec2(1.0,-1.0)) + s(vec2(-1.0,1.0)) + s(vec2(1.0,1.0));
        gl_FragColor = vec4(c / 16.0, 1.0);
      }`,
      { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } },
    )
    const upMaterial = this.upQuad.material as THREE.ShaderMaterial
    upMaterial.blending = THREE.AdditiveBlending
    upMaterial.transparent = true

    this.finalQuad = pass(
      /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tScene; uniform sampler2D tRays; uniform sampler2D tBloom;
      uniform vec2 uRayTexel; uniform float uTime; uniform float uWetLens; uniform float uDim; uniform float uExposure;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      // AgX của Troy Sobotka, xấp xỉ đa thức của Benjamin Wrensch
      vec3 agx(vec3 v){
        const mat3 m = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
        v = m * max(v, vec3(1e-6));
        v = clamp((log2(v) + 12.47393) / 16.5, 0.0, 1.0);
        vec3 x2 = v * v; vec3 x4 = x2 * x2;
        v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
        // look: đậm màu và tương phản hơn
        float l = dot(v, vec3(0.2126, 0.7152, 0.0722));
        v = pow(max(v, 0.0), vec3(1.27));
        v = l + (v - l) * 1.34;
        const mat3 mi = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
        return clamp(mi * v, 0.0, 1.0);
      }
      ${this.ao ? AO_GLSL : ''}
      void main(){
        vec2 uv = vUv;
        // giọt nước chảy trên kính khi vừa ngoi lên
        uv += uWetLens * 0.012 * vec2(sin(uv.y * 23.0 + uTime * 2.0), sin(uv.x * 19.0 - uTime * 5.0));
        vec3 c = texture2D(tScene, uv).rgb;
        ${this.ao ? 'c *= occlusion(uv, c);' : ''}
        vec3 r = vec3(0.0);
        // 4 mẫu song tuyến phủ kín 4x4 điểm
        r += texture2D(tRays, uv + vec2(-1.0, -1.0) * uRayTexel).rgb + texture2D(tRays, uv + vec2(1.0, -1.0) * uRayTexel).rgb;
        r += texture2D(tRays, uv + vec2(-1.0, 1.0) * uRayTexel).rgb + texture2D(tRays, uv + vec2(1.0, 1.0) * uRayTexel).rgb;
        c += r / 4.0;
        c += texture2D(tBloom, uv).rgb * 0.055;
        c *= uDim;
        c = agx(c * 1.55 * uExposure);
        vec2 q = vUv - 0.5;
        c *= 1.0 - dot(q, q) * 0.55;
        c += (hash(vUv + fract(uTime)) - 0.5) * 0.014;
        gl_FragColor = vec4(c, 1.0);
      }`,
      {
        ...this.ao?.uniforms,
        tScene: { value: this.scene.texture },
        tRays: { value: this.rays.texture },
        tBloom: { value: this.mips[0].texture },
        uRayTexel: { value: new THREE.Vector2() },
        uTime: waterUniforms.uTime,
        uExposure: waterUniforms.uExposure,
        uWetLens: { value: 0 },
        uDim: { value: 1 },
      },
    )
  }

  get maxPixelRatio() {
    return this.preset.pixelRatio
  }

  setSize(width: number, height: number) {
    this.scene.setSize(width, height)
    this.ao?.setSize(width, height)
    this.rays.setSize(Math.ceil(width * this.preset.rayScale), Math.ceil(height * this.preset.rayScale))
    this.mips.forEach((mip, i) => mip.setSize(Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1))))
  }

  setLens(wet: number, dim: number) {
    const uniforms = (this.finalQuad.material as THREE.ShaderMaterial).uniforms
    uniforms.uWetLens.value = wet
    uniforms.uDim.value = dim
  }

  private draw(quad: FullScreenQuad, target: THREE.WebGLRenderTarget | null) {
    this.renderer.setRenderTarget(target)
    quad.render(this.renderer)
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, lamp: number) {
    const { renderer } = this
    renderer.setRenderTarget(this.scene)
    renderer.clear()
    renderer.render(scene, camera)

    const rays = (this.raysQuad.material as THREE.ShaderMaterial).uniforms
    rays.uInvViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert()
    camera.getWorldPosition(rays.uCam.value)
    camera.getWorldDirection(rays.uLampDir.value)
    rays.uLamp.value = lamp

    const autoClear = renderer.autoClear
    renderer.autoClear = false
    this.ao?.render(renderer, camera)
    this.draw(this.raysQuad, this.rays)

    const down = (this.downQuad.material as THREE.ShaderMaterial).uniforms
    let source = this.scene
    this.mips.forEach((mip, i) => {
      down.tSrc.value = source.texture
      down.uTexel.value.set(1 / source.width, 1 / source.height)
      down.uFirst.value = i === 0 ? 1 : 0
      this.draw(this.downQuad, mip)
      source = mip
    })
    const up = (this.upQuad.material as THREE.ShaderMaterial).uniforms
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      up.tSrc.value = this.mips[i].texture
      up.uTexel.value.set(1 / this.mips[i].width, 1 / this.mips[i].height)
      this.draw(this.upQuad, this.mips[i - 1])
    }
    ;(this.finalQuad.material as THREE.ShaderMaterial).uniforms.uRayTexel.value.set(
      1 / this.rays.width,
      1 / this.rays.height,
    )
    this.draw(this.finalQuad, null)
    renderer.autoClear = autoClear
  }

  dispose() {
    this.scene.dispose()
    this.ao?.dispose()
    this.rays.dispose()
    this.mips.forEach((mip) => mip.dispose())
  }
}
