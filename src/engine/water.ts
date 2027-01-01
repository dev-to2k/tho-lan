import * as THREE from 'three'
import type { ZoneId } from '../game/types'

// Nước tuân theo Beer-Lambert cho từng kênh màu. Mọi vật liệu dùng chung bộ uniform này.

export const SUN_DIR = new THREE.Vector3(0.38, 0.86, 0.34).normalize() // hướng tới mặt trời, trên không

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
  uWaterCol: { value: new THREE.Color('#1FA3B5') },
  uCamY: { value: 0 },
  uCausticGain: { value: 1 },
}

interface DepthKey {
  depth: number
  ext: [number, number, number]
  color: string
}

// Nội suy theo độ sâu camera, gốc từ bảng của phòng đồ họa
const DEPTH_KEYS: Record<ZoneId, DepthKey[]> = {
  zone_reef: [
    { depth: 0, ext: [0.23, 0.06, 0.046], color: '#2493bd' },
    { depth: 10, ext: [0.25, 0.068, 0.052], color: '#1478a8' },
    { depth: 40, ext: [0.33, 0.11, 0.085], color: '#0a3f63' },
  ],
  zone_wall: [
    { depth: 0, ext: [0.23, 0.06, 0.046], color: '#1c7fa8' },
    { depth: 10, ext: [0.25, 0.072, 0.052], color: '#125f8a' },
    { depth: 40, ext: [0.33, 0.1, 0.07], color: '#08304f' },
  ],
  zone_fjord: [
    { depth: 0, ext: [0.34, 0.13, 0.13], color: '#2c6f78' },
    { depth: 12, ext: [0.36, 0.15, 0.15], color: '#15464f' },
    { depth: 40, ext: [0.4, 0.17, 0.16], color: '#06202e' },
  ],
}
const KD: Record<ZoneId, [number, number, number]> = {
  zone_reef: [0.17, 0.045, 0.032],
  zone_wall: [0.17, 0.045, 0.032],
  zone_fjord: [0.3, 0.1, 0.085],
}
let depthKeys = DEPTH_KEYS.zone_reef

export function setWaterZone(zone: ZoneId) {
  depthKeys = DEPTH_KEYS[zone]
  waterUniforms.uKd.value.set(...KD[zone])
  waterUniforms.uCausticGain.value = zone === 'zone_reef' ? 1 : 0.35
}

const colorA = new THREE.Color()
const colorB = new THREE.Color()

export function updateWaterForDepth(cameraY: number) {
  const depth = THREE.MathUtils.clamp(-cameraY, 0, 39.9)
  const next = depthKeys.findIndex((key) => key.depth > depth)
  const a = depthKeys[next - 1]
  const b = depthKeys[next]
  const t = (depth - a.depth) / (b.depth - a.depth)
  waterUniforms.uExt.value.fromArray(a.ext.map((value, i) => THREE.MathUtils.lerp(value, b.ext[i], t)))
  waterUniforms.uWaterCol.value.copy(colorA.set(a.color)).lerp(colorB.set(b.color), t)
  waterUniforms.uCamY.value = cameraY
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

// Chiếu caustics dọc theo tia nắng đã khúc xạ
vec3 causticAt(vec3 p, float bias) {
  float depth = max(-p.y, 0.0);
  vec2 uv = (p.xz + uSunW.xz / uSunW.y * depth) / 5.0;
  float f = mod(uTime * 8.0, 32.0);
  float a = floor(f);
  float lod = bias + depth * 0.045;
  vec3 c0 = texture(uCaustics, vec3(uv, a), lod).rgb;
  vec3 c1 = texture(uCaustics, vec3(uv, mod(a + 1.0, 32.0)), lod).rgb;
  vec3 c = mix(c0, c1, f - a);
  c = c * c * 6.0;
  return mix(c, c * c, 0.35);
}

vec3 inscatter(vec3 dir) {
  float camDepth = max(-uCamY, 0.0);
  vec3 down = exp(-uKd * camDepth);
  float up = smoothstep(-1.0, 1.0, dir.y);
  float sun = max(dot(dir, uSunW), 0.0);
  float phase = mix(0.16, 1.25, up * up) + 0.55 * pow(sun, 6.0) + 0.5 * pow(sun, 40.0);
  return uWaterCol * down * phase * 0.66;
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

vec3 applyWaterColumn(vec3 color, vec3 cam, vec3 p) {
  float d = waterPath(cam, p);
  vec3 T = exp(-uExt * d);
  return color * T + inscatter(normalize(p - cam)) * (1.0 - T);
}
`

const LIGHT_HOOKS: [string, string][] = [
  [
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= uwSun;',
  ],
  [
    'getSpotLightInfo( spotLight, geometryPosition, directLight );',
    'getSpotLightInfo( spotLight, geometryPosition, directLight ); directLight.color *= exp(-uExt * length(geometryPosition) * 0.8);',
  ],
]

function lightsChunk() {
  return LIGHT_HOOKS.reduce((chunk, [from, to]) => {
    if (!chunk.includes(from)) throw new Error(`three.js đổi shader chunk: ${from}`)
    return chunk.replace(from, to)
  }, THREE.ShaderChunk.lights_fragment_begin)
}

export type ShaderPatch = (shader: THREE.WebGLProgramParametersWithUniforms) => void

export interface WaterOptions {
  /** đặt tên khác nhau cho mỗi biến thể shader */
  key?: string
  patch?: ShaderPatch
  /** ánh sáng xuyên qua lá, vây */
  translucency?: number
}

/** Gắn ánh sáng và màu nước vào một MeshStandardMaterial */
export function underwater<T extends THREE.MeshStandardMaterial>(material: T, options: WaterOptions = {}): T {
  const translucency = options.translucency ?? 0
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
        '#include <lights_fragment_begin>',
        /* glsl */ `
        float uwDepth = max(-vWPos.y, 0.0);
        vec3 uwDown = exp(-uKd * uwDepth);
        float uwWet = step(vWPos.y, 0.0);
        vec3 uwCaustic = mix(vec3(1.0), causticAt(vWPos, 0.0), uwWet * uCausticGain * exp(-uwDepth * 0.05));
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
        irradiance *= uwAmb;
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
  material.customProgramCacheKey = () => `uw-${options.key ?? ''}-${translucency}`
  return material
}
