import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { AO_GLSL, AoPass, LINEAR_DEPTH } from './ao'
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
  low: { pixelRatio: 2, samples: 4, raySteps: 12, rayScale: 0.33, aoTaps: 6 },
  medium: { pixelRatio: 1.5, samples: 2, raySteps: 14, rayScale: 0.33, aoTaps: 7 },
  high: { pixelRatio: 2, samples: 4, raySteps: 24, rayScale: 0.33, aoTaps: 12 },
}
/** tầng lớn nhất là 1/4 khung hình */
const BLOOM_LEVELS = 4
const LAMP_GAIN = 0.3
/** chỗ cầm đèn so với mắt, khớp với đèn rọi trong game.ts */
const LAMP_OFFSET = new THREE.Vector3(0.18, 0.12, 0)
const LAMP_AIM = new THREE.Vector3(-0.18, -0.12, -6).normalize()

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
    this.scene = new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, samples: this.preset.samples })
    this.scene.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType)
    if (this.preset.aoTaps) this.ao = new AoPass(this.scene.depthTexture, this.preset.aoTaps)

    this.raysQuad = pass(
      /* glsl */ `
      varying vec2 vUv;
      uniform sampler2D tDepth;
      uniform mat4 uInvViewProj;
      uniform vec3 uCam;
      uniform vec3 uForward;
      uniform vec3 uLampPos;
      uniform vec3 uLampDir;
      uniform float uLamp;
      ${WATER_GLSL}
      // Nắng bị mặt sóng chụm lại: hai lớp trôi ngược nhau, lấy min nên thành vệt mảnh, đổi dáng chậm.
      // Chiếu dọc uSunW nên mọi vệt song song với nắng, nhìn lên thì tự chụm về mặt trời.
      float focusAt(vec3 p){
        vec2 q = (p.xz - uSunW.xz / uSunW.y * p.y) / 6.0;
        float a = textureLod(uCaustics, vec3(q + vec2(0.0042, 0.0026) * uTime, 0.0), 3.0).g;
        float b = textureLod(uCaustics, vec3(mat2(0.64, -0.48, 0.48, 0.64) * q - vec2(0.0034, 0.0048) * uTime, 13.0), 3.0).g;
        float m = min(a, b);
        return m * m * 6.0;
      }
      // Nắng lọt từng mảng: chỗ có tia chỗ không, cho thưa và lệch như ngoài biển
      float patchAt(vec3 p){
        vec2 q = p.xz - uSunW.xz / uSunW.y * p.y;
        float n = sin(q.x * 0.43 + 1.7 * sin(q.y * 0.31 + uTime * 0.05)) + sin(q.y * 0.57 - q.x * 0.19 - uTime * 0.07);
        // to nhỏ dài ngắn khác nhau, không đều như răng lược
        n += 0.7 * sin(q.x * 1.7 + 2.1 * sin(q.y * 0.9) + uTime * 0.11);
        return smoothstep(0.1, 1.9, n) * 1.25;
      }
      // Độ lệch sáng so với trung bình: nền tán xạ đã có trong vật liệu, tia chỉ làm sáng tối quanh nó.
      // Mẫu nằm trên các ống trụ quanh trục nắng đi qua mắt: vệt chạy dọc mặt trụ nên luôn liền,
      // ít mẫu vẫn không đứt khúc và không cần rung ngẫu nhiên.
      float shafts(vec3 dir, float far){
        float sum = 0.0, total = 0.0;
        float away = max(length(cross(dir, uSunW)), 0.02);
        for (int i = 0; i < STEPS; i++) {
          float s = (float(i) + 0.5) / float(STEPS);
          float grow = pow(s, 0.3);
          float t = 16.0 * s * grow / away;
          float dt = 20.8 * grow / (float(STEPS) * away);
          if (t - 0.5 * dt > far) break; // đã khuất sau vật
          vec3 p = uCam + dir * t;
          float depth = max(-p.y, 0.0);
          float w = exp(-uExt.g * t - uKd.g * depth) * dt * clamp((far - t) / dt + 0.5, 0.0, 1.0);
          // vệt sát mặt thì bỏ, nếu không sẽ thành mảng mờ to
          float keep = smoothstep(0.7, 4.0, t) * exp(-depth * 0.05) * (0.5 + 0.5 * smoothstep(0.0, 1.5, depth));
          sum += w * keep * (focusAt(p) - 0.774) * patchAt(p);
          total += w;
        }
        return sum / (total + 0.05);
      }
      // Luồng đèn: lấy mẫu đều theo góc nhìn từ đèn nên 1/r² tự triệt tiêu, chỉ quét đúng đoạn nằm trong nón
      vec3 lampBeam(vec3 dir, float far){
        vec3 o = uCam - uLampPos;
        float b = dot(o, dir);
        vec3 side = o - b * dir;
        float h = max(length(side), 0.02);
        float x = dot(side / h, uLampDir), y = dot(dir, uLampDir);
        float R = length(vec2(x, y));
        const float EDGE = 0.88;
        if (R <= EDGE) return vec3(0.0);
        float mid = atan(y, x), half_ = acos(EDGE / R);
        float lo = max(mid - half_, atan(b, h)), hi = min(mid + half_, atan(b + far, h));
        if (hi <= lo) return vec3(0.0);
        vec3 sum = vec3(0.0);
        for (int i = 0; i < 6; i++) {
          float a = mix(lo, hi, (float(i) + 0.5) / 6.0);
          float cone = smoothstep(EDGE, 1.0, R * cos(a - mid));
          float t = h * tan(a) - b, d = h / cos(a);
          sum += cone * cone * smoothstep(0.0, 0.5, t) * exp(-uExt * (t + d));
        }
        return sum * (hi - lo) / (6.0 * h) * uExt * uWaterCol * vec3(0.7, 1.0, 0.85) * uLamp;
      }
      void main(){
        float z = texture2D(tDepth, vUv).r;
        vec4 h = uInvViewProj * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
        vec3 ray = h.xyz / h.w - uCam;
        float far = length(ray);
        vec3 dir = ray / far;
        float viewZ = dot(ray, uForward);
        far = min(far, 60.0);
        // dừng ở mặt nước
        if (dir.y > 0.0) far = min(far, max(-uCam.y, 0.0) / dir.y);
        vec3 c = vec3(0.0);
        if (uCam.y < 0.0) {
          float toSun = smoothstep(-0.7, 0.6, dot(dir, uSunW));
          if (uCausticGain > 0.0) {
            float m = shafts(dir, far) * 4.5 * uCausticGain * mix(0.5, 1.0, toSun) * smoothstep(0.0, 0.4, -uCam.y);
            c = scatter(uCam.y, dir, far) * max(m, -0.6);
          }
          if (uLamp > 0.0) c += lampBeam(dir, far) * LAMP_GAIN;
        }
        // alpha giữ khoảng cách để lúc phóng to biết chỗ nào là viền vật
        gl_FragColor = vec4(c, min(viewZ, 60000.0));
      }`,
      {
        ...waterUniforms,
        tDepth: { value: this.scene.depthTexture },
        uInvViewProj: { value: new THREE.Matrix4() },
        uCam: { value: new THREE.Vector3() },
        uForward: { value: new THREE.Vector3() },
        uLampPos: { value: new THREE.Vector3() },
        uLampDir: { value: new THREE.Vector3() },
        uLamp: { value: 0 },
      },
      { STEPS: this.preset.raySteps, LAMP_GAIN: LAMP_GAIN.toFixed(2) },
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
        // 0.707: bốn lần đọc loang rộng bằng bộ lọc 3x3
        vec3 c = s(vec2(-0.707,-0.707)) + s(vec2(0.707,-0.707)) + s(vec2(-0.707,0.707)) + s(vec2(0.707,0.707));
        gl_FragColor = vec4(c / 4.0, 1.0);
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
      uniform vec2 uRaySize; uniform float uTime; uniform float uWetLens; uniform float uDim; uniform float uBareEyes; uniform float uExposure; uniform bool uHasRays;
      ${LINEAR_DEPTH}
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      // Phóng to lớp tia nắng theo độ sâu: điểm nào khác khoảng cách thì bỏ, tia không lem qua viền tay và đá
      vec3 raysAt(vec2 uv, float z){
        // giữa vùng liền mạch thì một lần đọc là đủ, chỉ sát viền mới phải chọn từng điểm
        vec4 near = texture2D(tRays, uv);
        if (abs(near.a - z) < 0.03 * z) return near.rgb;
        vec2 p = uv * uRaySize - 0.5; vec2 f = fract(p); ivec2 base = ivec2(floor(p)), top = ivec2(uRaySize) - 1;
        vec3 sum = vec3(0.0); float total = 0.0;
        for (int i = 0; i < 4; i++) {
          ivec2 o = ivec2(i & 1, i >> 1);
          vec4 s = texelFetch(tRays, clamp(base + o, ivec2(0), top), 0);
          vec2 e = mix(1.0 - f, f, vec2(o));
          float gap = abs(s.a - z) / min(s.a, z);
          float w = (e.x * e.y + 1e-3) / (1e-3 + gap * gap);
          sum += s.rgb * w; total += w;
        }
        return sum / total;
      }
      // ACES (Stephen Hill), cùng phép tông màu với ảnh mẫu của phòng đồ họa, ra thẳng sRGB
      vec3 filmic(vec3 v){
        const mat3 m = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
        const mat3 mi = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
        v = m * v;
        v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
        v = clamp(mi * v, 0.0, 1.0);
        return mix(v * 12.92, 1.055 * pow(v, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, v));
      }
      ${this.ao ? AO_GLSL : ''}
      void main(){
        vec2 uv = vUv;
        // giọt nước chảy trên kính khi vừa ngoi lên
        uv += uWetLens * 0.012 * vec2(sin(uv.y * 23.0 + uTime * 2.0), sin(uv.x * 19.0 - uTime * 5.0));
        vec3 c = texture2D(tScene, uv).rgb;
        // chưa có kính: 60% giữa màn hình vẫn rõ, càng ra rìa càng nhòe và chao nhẹ
        // nửa dưới nhòe ít hơn để hai tay vẫn rõ
        float blur = uBareEyes * smoothstep(0.6, 1.25, length(vUv * 2.0 - 1.0)) * mix(0.45, 1.0, smoothstep(0.1, 0.5, vUv.y));
        if (blur > 0.01) {
          vec2 radius = blur * 0.022 * vec2(uRaySize.y / uRaySize.x, 1.0);
          vec2 sway = radius * 0.4 * vec2(sin(uTime * 1.3 + uv.y * 5.0), cos(uTime * 1.1 + uv.x * 4.0));
          vec3 sum = min(c, vec3(4.0));
          for (int i = 0; i < 12; i++) {
            float a = float(i) * 2.39996;
            sum += min(texture2D(tScene, uv + sway + radius * sqrt((float(i) + 0.5) / 12.0) * vec2(cos(a), sin(a))).rgb, vec3(4.0));
          }
          c = mix(c, sum / 13.0, smoothstep(0.0, 0.15, blur));
        }
        float z = linearDepth(ivec2(clamp(uv, 0.0, 0.9999) * vec2(textureSize(tDepth, 0))));
        ${this.ao ? 'c *= occlusion(uv, z, c);' : ''}
        if (uHasRays) c = max(c + raysAt(uv, z), 0.0);
        c += texture2D(tBloom, uv).rgb * 0.069;
        c *= uDim;
        c = filmic(c * 1.5 * uExposure);
        vec2 q = vUv - 0.5;
        c *= 1.0 - dot(q, q) * 0.4;
        c += (hash(vUv + fract(uTime)) - 0.5) * 0.014;
        gl_FragColor = vec4(c, 1.0);
      }`,
      {
        ...this.ao?.uniforms,
        tScene: { value: this.scene.texture },
        tRays: { value: this.rays.texture },
        tBloom: { value: this.mips[0].texture },
        tDepth: { value: this.scene.depthTexture },
        uRaySize: { value: new THREE.Vector2() },
        uHasRays: { value: true },
        uNearFar: { value: new THREE.Vector2() },
        uTime: waterUniforms.uTime,
        uExposure: waterUniforms.uExposure,
        uWetLens: { value: 0 },
        uDim: { value: 1 },
        uBareEyes: { value: 0 },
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
    this.mips.forEach((mip, i) => mip.setSize(Math.max(2, width >> (i + 2)), Math.max(2, height >> (i + 2))))
  }

  setLens(wet: number, dim: number) {
    const uniforms = (this.finalQuad.material as THREE.ShaderMaterial).uniforms
    uniforms.uWetLens.value = wet
    uniforms.uDim.value = dim
  }

  /** Mắt trần trong nước: 0 là có kính, 1 là nhòe rìa mạnh nhất */
  setBareEyes(amount: number) {
    const uniforms = (this.finalQuad.material as THREE.ShaderMaterial).uniforms
    uniforms.uBareEyes.value = amount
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

    // trên mặt nước, hoặc vịnh không nắng mà tắt đèn, thì không có tia nào
    const hasRays = waterUniforms.uCamY.value < 0 && (waterUniforms.uCausticGain.value > 0 || lamp > 0)
    const rays = (this.raysQuad.material as THREE.ShaderMaterial).uniforms
    rays.uInvViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert()
    camera.getWorldPosition(rays.uCam.value)
    camera.getWorldDirection(rays.uForward.value)
    rays.uLampPos.value.copy(LAMP_OFFSET).applyMatrix4(camera.matrixWorld)
    rays.uLampDir.value.copy(LAMP_AIM).transformDirection(camera.matrixWorld)
    rays.uLamp.value = lamp

    // để autoClear bật: GPU điện thoại khỏi nạp lại ảnh cũ sắp bị ghi đè
    this.ao?.render(renderer, camera)
    if (hasRays) this.draw(this.raysQuad, this.rays)

    const down = (this.downQuad.material as THREE.ShaderMaterial).uniforms
    let source = this.scene
    this.mips.forEach((mip, i) => {
      down.tSrc.value = source.texture
      down.uTexel.value.set(1 / source.width, 1 / source.height)
      down.uFirst.value = i === 0 ? 1 : 0
      this.draw(this.downQuad, mip)
      source = mip
    })
    renderer.autoClear = false
    const up = (this.upQuad.material as THREE.ShaderMaterial).uniforms
    for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
      up.tSrc.value = this.mips[i].texture
      up.uTexel.value.set(1 / this.mips[i].width, 1 / this.mips[i].height)
      this.draw(this.upQuad, this.mips[i - 1])
    }
    renderer.autoClear = true
    const final = (this.finalQuad.material as THREE.ShaderMaterial).uniforms
    final.uHasRays.value = hasRays
    final.uRaySize.value.set(this.rays.width, this.rays.height)
    final.uNearFar.value.set(camera.near, camera.far)
    this.draw(this.finalQuad, null)
  }

  dispose() {
    this.scene.dispose()
    this.ao?.dispose()
    this.rays.dispose()
    this.mips.forEach((mip) => mip.dispose())
  }
}
