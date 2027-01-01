import * as THREE from 'three'
import type { ZoneId } from '../game/types'

// Nước tuân theo Beer-Lambert cho từng kênh màu. Mọi vật liệu dùng chung bộ uniform này.
// Công thức và hệ số theo shader chuẩn của phòng đồ họa (studio/art/lookdev/underwater.js, v1.1).

export const SUN_DIR = new THREE.Vector3(0.5, 0.62, -0.6).normalize() // hướng tới mặt trời, trên không

// Tia nắng bẻ góc khi vào nước (Snell)
function refractSun(dir: THREE.Vector3) {
  const horizontal = new THREE.Vector2(dir.x, dir.z).divideScalar(1.333)
  const y = Math.sqrt(1 - horizontal.lengthSq())
  return new THREE.Vector3(horizontal.x, y, horizontal.y)
}
export const SUN_DIR_WATER = refractSun(SUN_DIR)

export const waterUniforms = {
  uTime: { value: 0 },
  uCaustics: { value: null as THREE.Texture | null },
  uWavesN: { value: null as THREE.Texture | null },
  uSky: { value: null as THREE.Texture | null },
  uSunW: { value: SUN_DIR_WATER },
  uSunA: { value: SUN_DIR },
  uExt: { value: new THREE.Vector3(0.24, 0.072, 0.058) },
  uKd: { value: new THREE.Vector3(0.2, 0.048, 0.034) },
  uWaterCol: { value: new THREE.Color(0.085, 0.33, 0.325) },
  /** đỏ tắt theo độ sâu: 1 là đúng vật lý, nhỏ hơn thì con mồi ở vùng nông giữ màu */
  uRed: { value: 0.45 },
  /** nắng rọi lên vật: vịnh lạnh trời âm u nên yếu và lam hơn */
  uSunGain: { value: new THREE.Vector3(1, 1, 1) },
  /** mắt quen dần với bóng tối khi xuống sâu, hậu kỳ nhân vào */
  uExposure: { value: 1 },
  uCamY: { value: 0 },
  uCausticGain: { value: 1 },
}

type Rgb = [number, number, number]
interface DepthKey {
  depth: number
  /** tắt dần theo đường nhìn, 1/m */
  ext: Rgb
  /** màu nước, linear */
  color: Rgb
}

const DEPTH_KEYS: Record<ZoneId, DepthKey[]> = {
  zone_reef: [
    { depth: 0, ext: [0.4, 0.2, 0.17], color: [0.055, 0.345, 0.375] },
    { depth: 8, ext: [0.42, 0.215, 0.18], color: [0.042, 0.272, 0.33] },
    { depth: 25, ext: [0.44, 0.215, 0.165], color: [0.01, 0.14, 0.29] },
  ],
  zone_wall: [
    { depth: 0, ext: [0.34, 0.125, 0.1], color: [0.022, 0.2, 0.29] },
    { depth: 8, ext: [0.34, 0.125, 0.1], color: [0.022, 0.2, 0.29] },
    { depth: 25, ext: [0.36, 0.135, 0.105], color: [0.01, 0.14, 0.29] },
  ],
  zone_fjord: [
    { depth: 0, ext: [0.42, 0.25, 0.27], color: [0.028, 0.13, 0.18] },
    { depth: 35, ext: [0.42, 0.25, 0.27], color: [0.022, 0.108, 0.165] },
  ],
}
/** tắt dần của nắng theo độ sâu, 1/m */
const KD: Record<ZoneId, Rgb> = {
  zone_reef: [0.24, 0.05, 0.038],
  zone_wall: [0.24, 0.05, 0.036],
  zone_fjord: [0.25, 0.08, 0.074],
}
/** vân nắng: vách chỉ có nhẹ, vịnh lạnh không có (design/data/zones.json) */
const CAUSTIC_GAIN: Record<ZoneId, number> = { zone_reef: 1, zone_wall: 0.5, zone_fjord: 0 }
const SUN_GAIN: Record<ZoneId, Rgb> = { zone_reef: [1, 1, 1], zone_wall: [1, 1, 1], zone_fjord: [0.4, 0.32, 0.42] }
let depthKeys = DEPTH_KEYS.zone_reef

export function setWaterZone(zone: ZoneId) {
  depthKeys = DEPTH_KEYS[zone]
  waterUniforms.uKd.value.set(...KD[zone])
  waterUniforms.uCausticGain.value = CAUSTIC_GAIN[zone]
  waterUniforms.uSunGain.value.set(...SUN_GAIN[zone])
}

const mixRgb = (a: Rgb, b: Rgb, t: number) => a.map((value, i) => THREE.MathUtils.lerp(value, b[i], t))

export function updateWaterForDepth(cameraY: number) {
  const depth = Math.max(-cameraY, 0)
  const found = depthKeys.findIndex((key) => key.depth > depth)
  const next = found < 0 ? depthKeys.length - 1 : found
  const a = depthKeys[next - 1]
  const b = depthKeys[next]
  const t = THREE.MathUtils.clamp((depth - a.depth) / (b.depth - a.depth), 0, 1)
  waterUniforms.uExt.value.fromArray(mixRgb(a.ext, b.ext, t))
  waterUniforms.uWaterCol.value.fromArray(mixRgb(a.color, b.color, t))
  waterUniforms.uCamY.value = cameraY
  // vịnh tối sống nhờ tương phản với đèn nên đỏ tắt gần đúng vật lý; chỗ khác giữ cho găng, san hô khỏi ngả xanh lá
  const redAtDepth = depthKeys === DEPTH_KEYS.zone_fjord ? 0.85 : 0.65
  waterUniforms.uRed.value = 0.35 + (redAtDepth - 0.35) * THREE.MathUtils.clamp((depth - 8) / 12, 0, 1)
  waterUniforms.uExposure.value = Math.min(Math.exp(0.6 * waterUniforms.uKd.value.y * depth), 4)
}

export const WATER_GLSL = /* glsl */ `
precision highp sampler2DArray;
uniform float uTime;
uniform sampler2DArray uCaustics;
uniform vec3 uSunW;
uniform vec3 uExt;
uniform vec3 uKd;
uniform vec3 uWaterCol;
uniform float uCamY;
uniform float uCausticGain;
uniform float uRed;
uniform vec3 uSunGain;

// Chiếu caustics dọc theo tia nắng đã khúc xạ
vec3 causticAt(vec3 p, float bias) {
  float depth = max(-p.y, 0.0);
  vec2 uv = (p.xz + uSunW.xz / uSunW.y * depth) / 3.9;
  float f = mod(uTime * 8.0, 32.0);
  float a = floor(f);
  float lod = bias + depth * 0.045;
  vec3 c0 = texture(uCaustics, vec3(uv, a), lod).rgb;
  vec3 c1 = texture(uCaustics, vec3(uv, mod(a + 1.0, 32.0)), lod).rgb;
  vec3 c = mix(c0, c1, f - a);
  c = c * c * 6.0;
  return mix(c, c * c, 0.35);
}

// Giữ nguyên chỗ sáng vừa, ép chỗ chói: 1 vẫn là 1, cao nhất khoảng 3
vec3 softCaustic(vec3 c) {
  return 3.0 * c / (2.0 + c);
}

// Vệt nắng trên thân người: lõi mảnh và sáng, quầng mềm bao quanh, khe giữa tối hơn
vec3 streaks(vec3 p) {
  vec3 c = causticAt(p * 2.1, -1.5);
  return min(0.14 + 0.35 * c + 0.3 * c * c, 2.2);
}

// Nắng còn lại ở độ sâu depth
vec3 sunAtDepth(float depth) {
  return exp(-uKd * vec3(uRed, 1.0, 1.0) * depth) * uSunGain;
}

// Nghiệm đúng của tích phân tán xạ dọc tia nhìn, trong nước có nắng giảm theo độ sâu.
// fromY là độ cao nơi tia bắt đầu đi trong nước, d là quãng đường trong nước.
vec3 scatter(float fromY, vec3 dir, float d) {
  vec3 k = max(uExt - uKd * dir.y, vec3(0.02));
  float mu = max(dot(dir, uSunW), 0.0);
  float mu2 = mu * mu;
  float phase = 0.78 + 1.1 * mu2 * mu2 * mu + 1.4 * pow(mu, 40.0);
  // ánh sáng trong nước dồn từ trên xuống: ngước lên sáng đục như sữa, nhìn xuống tối dần (theo ảnh lặn thật)
  float up = uCamY < 0.0 ? dir.y : 0.0;
  phase *= max(1.0 + 0.85 * up, 0.55) + 0.9 * max(up, 0.0) * up;
  return uWaterCol * exp(uKd * min(fromY, 0.0)) * (uExt / k) * (1.0 - exp(-k * d)) * phase;
}

// Nước nhìn theo một hướng cho tới mặt nước hoặc tới vô tận
vec3 inscatter(vec3 dir) {
  float d = dir.y > 0.01 ? min(-min(uCamY, 0.0) / dir.y, 200.0) : 200.0;
  return scatter(uCamY, dir, d);
}

// Quãng đường trong nước giữa camera và điểm p
float waterPath(vec3 cam, vec3 p) {
  float d = distance(cam, p);
  float a = max(-uCamY, 0.0);
  float b = max(-p.y, 0.0);
  if (a > 0.0 && b > 0.0) return d;
  float span = abs(cam.y - p.y);
  return span < 1e-4 ? 0.0 : d * max(a, b) / span;
}

// Phần ánh sáng còn lại sau d mét nước.
// Đỏ tắt chậm hơn trong 2-3 m đầu để con vật trước mặt giữ màu (cố ý lệch vật lý)
vec3 transmit(float d) {
  return exp(-uExt * vec3(d * d / (d + 2.5), d, d));
}

// Vệt đèn lặn: lõi sáng ở giữa, quầng mờ dần ra mép, thêm vành và vết loang của chóa đèn
float torchSpot(vec3 dir, vec3 axis) {
  float r = acos(clamp(dot(dir, axis), -1.0, 1.0)) * 2.0;
  vec2 p = (dir - axis).xy;
  float smudge = sin(p.x * 17.0 + 1.3) * sin(p.y * 14.0 + 0.4) + 0.6 * sin(p.x * 31.0 - p.y * 23.0);
  // pow với cơ số âm ra số hỏng trên vài card điện thoại, nên nhân tay
  float fromRing = (r - 0.78) * 8.0;
  float ring = exp(-fromRing * fromRing) * 0.1;
  return min((exp(-r * r * 2.8) * 0.7 + exp(-r * r * 1.3) * 0.3 + ring) * (1.0 + 0.09 * smudge), 1.0);
}

// Mắt co lại khi vật sát đèn: dưới 2 m giảm sáng để không cháy trắng
float torchNear(float d) { return (d * d + 0.25) / (d * d + 2.0); }

vec3 applyWaterColumn(vec3 color, vec3 cam, vec3 p) {
  float d = waterPath(cam, p);
  // vài mét trước mắt nước gần như trong, xa hơn mới phủ màu; vật ở tầm đó cũng đậm màu hơn chút cho khỏi tiệp vào nhau
  float veil = d * d / (d + 4.0);
  float pop = uCamY < 0.0 ? 0.28 * smoothstep(0.7, 1.8, d) * exp(-d / 7.0) : 0.0;
  color = max(mix(vec3(dot(color, vec3(0.2126, 0.7152, 0.0722))), color, 1.0 + pop), 0.0);
  // sương nước lên sớm hơn phần màu bị nuốt một chút, để khe đá ở xa không đen kịt
  float haze = d * d / (d + 2.6);
  return color * exp(-uExt * vec3(d * d / (d + 9.0), veil, veil)) + scatter(min(cam.y, 0.0), normalize(p - cam), haze);
}
`

const LIGHT_HOOKS: [string, string][] = [
  [
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= uwSun;',
  ],
  [
    'getSpotLightInfo( spotLight, geometryPosition, directLight );',
    'getSpotLightInfo( spotLight, geometryPosition, directLight ); directLight.color *= transmit(length(geometryPosition)) * torchNear(length(geometryPosition)) * torchSpot(-directLight.direction, -spotLight.direction);',
  ],
]

function lightsChunk() {
  return LIGHT_HOOKS.reduce((chunk, [from, to]) => {
    if (!chunk.includes(from)) throw new Error(`three.js đổi shader chunk: ${from}`)
    return chunk.replace(from, to)
  }, THREE.ShaderChunk.lights_fragment_begin)
}

// Nắng đập xuống đáy cát rồi hắt ngược lên: mặt nằm trong bóng vẫn sáng ấm. Đáy rộng nên đứng cao hay thấp đều nhận gần như nhau
const SAND_BOUNCE = /* glsl */ `
        #if NUM_DIR_LIGHTS > 0
          irradiance += directionalLights[0].color * uwDown * vec3(0.4, 0.35, 0.27) * uwWet * uCausticGain * (0.5 - 0.5 * uwN.y);
        #endif`

// Da cho nắng thấm qua chỗ cong nên vệt còn vắt sang vai, sườn một chút rồi mới tắt
const BODY_FILL = /* glsl */ `
        irradiance *= mix(1.0, 0.67, uwWet * uCausticGain);
        #if NUM_DIR_LIGHTS > 0
          float uwFacing = dot(uwN, uSunW);
          irradiance += directionalLights[0].color * uwDown * uwCaustic * uwWet * uCausticGain * 0.45 * smoothstep(-0.35, 0.15, uwFacing) * smoothstep(0.7, 0.15, uwFacing);
        #endif`

export type ShaderPatch = (shader: THREE.WebGLProgramParametersWithUniforms) => void

export interface WaterOptions {
  /** đặt tên khác nhau cho mỗi biến thể shader */
  key?: string
  patch?: ShaderPatch
  /** Vật nhỏ (người lặn, con vật): vân nắng mịn hơn để thấy trên thân, và mềm hơn cho da sáng khỏi cháy trắng */
  isBody?: boolean
  /** Người nhìn từ ngoài: vệt nắng rõ gần như trên cát, mịn hơn chút cho vừa bề ngang thân, và bớt sáng nền để thấy khối */
  matchSand?: boolean
  /** ánh sáng xuyên qua lá, vây */
  translucency?: number
}

/** Gắn ánh sáng và màu nước vào một MeshStandardMaterial */
export function underwater<T extends THREE.MeshStandardMaterial>(material: T, options: WaterOptions = {}): T {
  const translucency = options.translucency ?? 0
  const fill = options.matchSand ? BODY_FILL : ''
  let caustic = 'causticAt(vWPos, 0.0)'
  if (options.isBody) caustic = 'softCaustic(causticAt(vWPos * 2.4, 0.0))'
  if (options.matchSand) caustic = 'streaks(vWPos)'
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, waterUniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace(
        '#include <project_vertex>',
        /* glsl */ `#include <project_vertex>
        vec4 wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          wp = instanceMatrix * wp;
        #endif
        vWPos = (modelMatrix * wp).xyz;`,
      )
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${WATER_GLSL}`)
      .replace(
        '#include <lights_physical_fragment>',
        /* glsl */ `#include <lights_physical_fragment>
        // trong nước chiết suất gần nhau nên bề mặt bớt bóng nhiều lần
        float uwGloss = vWPos.y < 0.0 ? mix(0.2, 1.0, metalnessFactor) : 1.0;
        material.specularColor *= uwGloss;
        material.specularColorBlended *= uwGloss;`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        /* glsl */ `
        float uwDepth = max(-vWPos.y, 0.0);
        vec3 uwDown = sunAtDepth(uwDepth);
        float uwWet = step(vWPos.y, 0.0);
        vec3 uwCaustic = mix(vec3(1.0), ${caustic}, uwWet * uCausticGain * exp(-uwDepth * 0.05));
        vec3 uwSun = uwDown * uwCaustic;
        ${lightsChunk()}
        ${translucency > 0 ? `reflectedLight.directDiffuse += diffuseColor.rgb * uwDown * ${translucency.toFixed(2)} * max(0.0, 0.55 + 0.45 * dot(normalize(vViewPosition), -normalize((viewMatrix * vec4(uSunW, 0.0)).xyz)));` : ''}`,
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `
        // ánh sáng môi trường dưới nước: từ trên sáng hơn từ dưới
        vec3 uwN = inverseTransformDirection(geometryNormal, viewMatrix);
        vec3 uwAmb = uwDown * mix(0.45, 1.25, uwN.y * 0.5 + 0.5);
        // nước nông tán ánh trời thành sáng đều và hơi ấm, không để màu trời xanh nhuộm đá cát
        vec3 uwWarm = dot(irradiance, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.1, 1.0, 0.87);
        irradiance = mix(irradiance, uwWarm, 0.8 * uwWet * uCausticGain) * uwAmb;
        ${options.isBody ? SAND_BOUNCE : ''}
        ${fill}
        #if defined( RE_IndirectSpecular )
          radiance *= uwDown;
        #endif
        #include <lights_fragment_end>`,
      )
      .replace(
        '#include <fog_fragment>',
        'gl_FragColor.rgb = applyWaterColumn(gl_FragColor.rgb, cameraPosition, vWPos);',
      )
    options.patch?.(shader)
  }
  material.customProgramCacheKey = () => `uw-${options.key ?? ''}-${translucency}-${options.isBody ?? false}-${options.matchSand ?? false}`
  return material
}
