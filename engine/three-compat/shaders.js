// Ghép shader cho vật liệu kiểu three. Khung shader là của engine (src/shaders/mesh.js); ở đây là phần ánh sáng,
// đặt tên biến và mốc như three để các đoạn mã game chèn qua onBeforeCompile chạy nguyên văn.
import { CHUNKS, MESH_FS_SOURCE, MESH_VS_SOURCE, SHADOW_FS, SHADOW_VS, resolveChunks } from '../src/shaders/mesh.js';

export const MAX_SPOTS = 2;

// Chất liệu bề mặt; game chỉnh độ bóng ngay sau mốc này.
const PHYSICAL = /* glsl */ `
  float metalnessFactor = metallic;
  PhysicalMaterial material = PhysicalMaterial(diffuseColor.rgb * (1.0 - metallic), vec3(0.04), mix(vec3(0.04), diffuseColor.rgb, metallic));`;

// Mốc mà game thay bằng mã nước: hai lời gọi get...LightInfo phải giữ đúng từng ký tự.
const LIGHTS_BEGIN = /* glsl */ `
  #ifdef NO_AO
  ao = 1.0; // ảnh nhám không kèm ao thì kênh đỏ không có nghĩa
  #endif
  vec3 geometryNormal = mat3(viewMatrix) * N;
  vec3 geometryPosition = -vViewPosition;
  vec3 eyeDir = normalize(cameraPosition - vWorld);
  float ndv = max(dot(N, eyeDir), 1e-3);
  // Mặt cong gắt trong một điểm ảnh thì coi như nhám hơn, khỏi lấp lánh
  vec3 dn = max(abs(dFdx(geoN)), abs(dFdy(geoN)));
  float rough = min(max(roughnessFactor, 0.0525) + max(max(dn.x, dn.y), dn.z), 1.0);
  float alphaR = rough * rough;
  vec3 f0 = material.specularColorBlended, diffuse = material.diffuseContribution;
  ReflectedLight reflectedLight = ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
  IncidentLight directLight;
  {
    DirectionalLight directionalLight = DirectionalLight(uSunDir, uSunColor);
    getDirectionalLightInfo( directionalLight, directLight );
    float ndl = dot(N, directLight.direction), shadow = 0.0;
    if (ndl > 0.0) shadow = shadowAt(vWorld, geoN, max(dot(geoN, directLight.direction), 0.0), detail > 0.5 ? SHADOW_TAPS : 3);
    if (shadow > 0.0) addLight(reflectedLight, directLight, shadow, N, eyeDir, ndv, diffuse, f0, alphaR);
  }
  for (int i = 0; i < uSpotCount; i++) {
    SpotLight spotLight = SpotLight(uSpotPos[i], uSpotDir[i], uSpotColor[i], uSpotCone[i]);
    getSpotLightInfo( spotLight, geometryPosition, directLight );
    if (directLight.visible) addLight(reflectedLight, directLight, 1.0, N, eyeDir, ndv, diffuse, f0, alphaR);
  }
  vec3 irradiance = skyLight(N) * 3.14159265;
  vec3 radiance = skyLight(reflect(-eyeDir, N));`;

const LIGHTS_END = /* glsl */ `
  // Phần trời dội lại theo độ nhám: xấp xỉ giải tích của Karis
  vec4 kr = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float ka = min(kr.x * kr.x, exp2(-9.28 * ndv)) * kr.x + kr.y;
  vec3 skyF = f0 * (kr.z - 1.04 * ka) + (kr.w + 1.04 * ka);
  reflectedLight.indirectDiffuse += irradiance * 0.31830989 * diffuse * (1.0 - max(max(skyF.r, skyF.g), skyF.b)) * ao;
  reflectedLight.indirectSpecular += radiance * skyF * ao;
  color = reflectedLight.directDiffuse + reflectedLight.directSpecular + reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;`;

/** Chỉ có những mốc game đang dùng. */
export const ShaderChunk = { lights_physical_fragment: PHYSICAL, lights_fragment_begin: LIGHTS_BEGIN, lights_fragment_end: LIGHTS_END };

const LIGHT_GLSL = /* glsl */ `
#define RE_IndirectSpecular
uniform vec3 uEye;
uniform mat4 uView;
uniform vec3 uSunDir, uSunColor;
uniform vec3 uSkyLight[9]; // ánh sáng trời theo hướng, hệ số cầu điều hòa bậc 2
uniform int uSpotCount;
uniform vec3 uSpotPos[${MAX_SPOTS}], uSpotDir[${MAX_SPOTS}], uSpotColor[${MAX_SPOTS}];
uniform vec4 uSpotCone[${MAX_SPOTS}]; // cos mép trong, cos mép ngoài, tầm chiếu, độ tắt
uniform vec2 uNormalScale;
in vec3 vWorld;
#define viewMatrix uView
#define cameraPosition uEye
#define vViewPosition (mat3(uView) * (uEye - vWorld))
#define gl_FragColor fragColor
#define varying in
#define texture2D texture
struct PhysicalMaterial { vec3 diffuseContribution; vec3 specularColor; vec3 specularColorBlended; };
struct IncidentLight { vec3 color; vec3 direction; bool visible; };
struct ReflectedLight { vec3 directDiffuse; vec3 directSpecular; vec3 indirectDiffuse; vec3 indirectSpecular; };
struct DirectionalLight { vec3 direction; vec3 color; };
struct SpotLight { vec3 position; vec3 direction; vec3 color; vec4 cone; };
void getDirectionalLightInfo(DirectionalLight l, out IncidentLight o) { o = IncidentLight(l.color, l.direction, true); }
void getSpotLightInfo(SpotLight l, vec3 viewPosition, out IncidentLight o) {
  vec3 v = l.position - vWorld;
  float d = length(v);
  v /= max(d, 1e-4);
  float cone = smoothstep(l.cone.y, l.cone.x, dot(-v, l.direction));
  float window = l.cone.z > 0.0 ? clamp(1.0 - pow(d / l.cone.z, 4.0), 0.0, 1.0) : 1.0;
  float power = cone * window * window / max(pow(d, l.cone.w), 0.01);
  o = IncidentLight(l.color * power, v, power > 0.0);
}
vec3 inverseTransformDirection(vec3 dir, mat4 m) { return normalize(dir * mat3(m)); }
vec3 skyLight(vec3 n) {
  return max(uSkyLight[0] + uSkyLight[1] * n.y + uSkyLight[2] * n.z + uSkyLight[3] * n.x + uSkyLight[4] * (n.x * n.y) + uSkyLight[5] * (n.y * n.z)
    + uSkyLight[6] * (3.0 * n.z * n.z - 1.0) + uSkyLight[7] * (n.x * n.z) + uSkyLight[8] * (n.x * n.x - n.y * n.y), vec3(0.0));
}
float specularGGX(float ndl, float ndv, float ndh, float a);
void addLight(inout ReflectedLight o, IncidentLight l, float amount, vec3 n, vec3 v, float ndv, vec3 diffuse, vec3 f0, float a) {
  float ndl = dot(n, l.direction);
  if (ndl <= 0.0) return;
  vec3 h = normalize(l.direction + v), light = l.color * amount;
  vec3 f = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  o.directDiffuse += light * ndl * diffuse * 0.31830989;
  o.directSpecular += light * f * specularGGX(ndl, ndv, max(dot(n, h), 0.0), a);
}
`;

// Như engine, thêm độ lớn hai chiều riêng và mặt sau: three lật pháp tuyến rồi lật cả hai trục ảnh.
const NORMAL_MAP = /* glsl */ `{
  #ifdef HAS_NORMAL_MAP
  vec3 dp1 = dFdx(vWorld), dp2 = dFdy(vWorld);
  vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  if (detail > 0.0) {
    vec3 nm = texture(uNormalMap, uv).xyz * 2.0 - 1.0;
    #ifdef PACKED_NORMAL
    nm.z = sqrt(max(1.0 - dot(nm.xy, nm.xy), 0.0)); // ảnh nén chỉ giữ x, y
    #endif
    vec3 p2 = cross(dp2, geoN), p1 = cross(geoN, dp1);
    vec3 T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y;
    float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20)) * detail;
    #ifdef DOUBLE_SIDED
    if (!gl_FrontFacing) inv = -inv;
    #endif
    N = normalize(geoN * nm.z + (T * nm.x * uNormalScale.x + B * nm.y * uNormalScale.y) * inv);
  }
  #endif
  }
  normal = mat3(uView) * N;`;

const FRAGMENT_CHUNKS = {
  ...CHUNKS,
  ...ShaderChunk,
  water: LIGHT_GLSL,
  // Xa thì bớt vân nổi, bóng mềm; lớp nước thật do game tính
  clarity: 'float clear = exp(-0.06 * distance(uEye, vWorld));',
  lighting: '#include <lights_physical_fragment>\n#include <lights_fragment_begin>\n#include <lights_fragment_end>',
  normal_fragment_maps: NORMAL_MAP,
  fog_fragment: '',
};

const VERTEX_PREFIX = `
#define varying out
#define texture2D texture
#define position aPosition
#define normal aNormal
#define uv aUv
#define modelMatrix uWorld
#define instanceMatrix aInstance
#define viewMatrix uView
#define cameraPosition uEye
`;
const VERTEX_CHUNKS = { ...CHUNKS, common: '' };

// Lưới có xương: như three, tới mốc project_vertex thì transformed đã theo xương (uWorld khi đó là đơn vị)
const VERTEX_SOURCE = insert(MESH_VS_SOURCE, VERTEX_PREFIX)
  .replace('#include <common>', 'uniform mat4 uView;\nuniform vec3 uEye;\n#include <common>')
  .replace('#include <project_vertex>', '#ifdef SKINNED\n  transformed = vWorld;\n  #endif\n  #include <project_vertex>');
const FRAGMENT_SOURCE = MESH_FS_SOURCE
  .replace('#include <lighting>', FRAGMENT_CHUNKS.lighting)
  .replace('in vec3 vWorld;\n', '');

function insert(src, text) { return src.replace(/^#version 300 es\s*\n/, (head) => head + text); }

const FIRST_FREE_LOCATION = 11;
/** `attribute float a, b;` -> `layout(location = k) in float a; ...` để mọi shader dùng chung cách đánh số. */
function placeAttributes(src) {
  let next = FIRST_FREE_LOCATION;
  return src.replace(/\battribute\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+([\w\s,]+);/g, (_, type, names) => names.split(',')
    .map((name) => `layout(location = ${next++}) in ${type} ${name.trim()};`).join(' '));
}

/** Shader của MeshStandardMaterial sau khi game chèn mã. Trả { sources, uniforms }. */
export function standardShader(material, defines, renderer) {
  const shader = { name: material.type, vertexShader: VERTEX_SOURCE, fragmentShader: FRAGMENT_SOURCE, uniforms: {}, defines: {} };
  material.onBeforeCompile(shader, renderer);
  const all = { ...defines, PATCHED: 1, ...shader.defines };
  if (defines.INSTANCED) all.USE_INSTANCING = 1;
  return {
    sources: [placeAttributes(resolveChunks(shader.vertexShader, VERTEX_CHUNKS)), resolveChunks(shader.fragmentShader, FRAGMENT_CHUNKS), all],
    uniforms: shader.uniforms,
  };
}

/** Bóng đổ dùng thẳng shader của engine, không có mã game chèn (three cũng vậy). */
export const shadowShader = (defines) => ({ sources: [SHADOW_VS, SHADOW_FS, defines], uniforms: {} });

const RAW_VERTEX = `#version 300 es
precision highp float;
precision highp int;
#define varying out
#define texture2D texture
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
layout(location = 0) in vec3 position;
layout(location = 1) in vec3 normal;
layout(location = 2) in vec2 uv;
#ifdef USE_INSTANCING
layout(location = 6) in mat4 instanceMatrix;
#endif
`;
const RAW_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DArray;
#define varying in
#define texture2D texture
#define gl_FragColor fragColor
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
out vec4 fragColor;
`;
/** ShaderMaterial: mã của game chạy nguyên văn, chỉ thêm phần đầu. */
export function rawShader(material, instanced, renderer) {
  const shader = { name: material.type, vertexShader: material.vertexShader, fragmentShader: material.fragmentShader, uniforms: material.uniforms, defines: { ...material.defines } };
  material.onBeforeCompile(shader, renderer);
  if (instanced) shader.defines.USE_INSTANCING = 1;
  return {
    sources: [placeAttributes(RAW_VERTEX + resolveChunks(shader.vertexShader, {})), RAW_FRAGMENT + resolveChunks(shader.fragmentShader, {}), shader.defines],
    uniforms: shader.uniforms,
  };
}
