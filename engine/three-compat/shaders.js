// Ghép shader cho vật liệu kiểu three. Khung shader là của engine (src/shaders/mesh.js); ở đây là phần ánh sáng,
// đặt tên biến và mốc như three để các đoạn mã game chèn qua onBeforeCompile chạy nguyên văn.
import { GLSL3 } from './materials.js';
import { CHUNKS, MESH_FS_SOURCE, MESH_VS_SOURCE, SHADOW_FS, SHADOW_VS, resolveChunks } from '../src/shaders/mesh.js';

export const MAX_SPOTS = 4, MAX_POINTS = 4;

// Chất liệu bề mặt; game chỉnh độ bóng ngay sau mốc này.
const PHYSICAL = /* glsl */ `
  N = normalize(normal * mat3(uView)); // mã game ngay trước mốc này có thể vừa sửa normal
  float metalnessFactor = metallic;
  PhysicalMaterial material = PhysicalMaterial(diffuseColor.rgb * (1.0 - metallic), vec3(0.04), mix(vec3(0.04), diffuseColor.rgb, metallic));`;

// Mốc mà game thay bằng mã nước: hai lời gọi get...LightInfo phải giữ đúng từng ký tự.
const LIGHTS_BEGIN = /* glsl */ `
  #ifdef HAS_AO_MAP
  ao = texture(uAoMap, AO_UV).r;
  #endif
  ao = 1.0 + (ao - 1.0) * uSurface.z;
  #ifdef NO_AO
  ao = 1.0; // ảnh nhám không kèm ao thì kênh đỏ không có nghĩa
  #endif
  vec3 geometryNormal = mat3(viewMatrix) * N;
  vec3 geometryPosition = -vViewPosition;
  vec3 eyeDir = normalize(cameraPosition - vWorld);
  vec3 geometryViewDir = normalize(vViewPosition);
  float ndv = max(dot(N, eyeDir), 1e-3);
  // Mặt cong gắt trong một điểm ảnh thì coi như nhám hơn, khỏi lấp lánh
  vec3 dn = max(abs(dFdx(geoN)), abs(dFdy(geoN)));
  float rough = min(max(roughnessFactor, 0.045) + max(max(dn.x, dn.y), dn.z), 1.0);
  float alphaR = rough * rough;
  vec3 f0 = material.specularColorBlended, diffuse = material.diffuseContribution;
  vec2 dfg = shineScale(rough, ndv);
  ReflectedLight reflectedLight = ReflectedLight(vec3(0.0), vec3(0.0), vec3(0.0), vec3(0.0));
  IncidentLight directLight;
  DirectionalLight directionalLights[NUM_DIR_LIGHTS];
  directionalLights[0] = DirectionalLight(mat3(viewMatrix) * uSunDir, uSunColor);
  {
    DirectionalLight directionalLight = directionalLights[0];
    getDirectionalLightInfo( directionalLight, directLight );
    float ndl = dot(geometryNormal, directLight.direction), shadow = 0.0;
    if (ndl > 0.0) shadow = sunShadow();
    if (shadow > 0.0) addLight(reflectedLight, directLight, shadow, geometryNormal, geometryViewDir, ndv, diffuse, material.specularColor, f0, alphaR);
  }
  for (int i = 0; i < uSpotCount; i++) {
    SpotLight spotLight = SpotLight(uSpotPos[i], uSpotDir[i], uSpotColor[i], uSpotCone[i]);
    getSpotLightInfo( spotLight, geometryPosition, directLight );
    if (directLight.visible) addLight(reflectedLight, directLight, 1.0, geometryNormal, geometryViewDir, ndv, diffuse, material.specularColor, f0, alphaR);
  }
  #ifdef POINT_LIGHTS
  for (int i = 0; i < uPointCount; i++) {
    PointLight pointLight = PointLight(uPointPos[i].xyz, uPointColor[i].rgb, uPointPos[i].w, uPointColor[i].w);
    getPointLightInfo( pointLight, geometryPosition, directLight );
    if (directLight.visible) addLight(reflectedLight, directLight, 1.0, geometryNormal, geometryViewDir, ndv, diffuse, material.specularColor, f0, alphaR);
  }
  #endif
  reflectedLight.directSpecular *= 1.0 + f0 * (1.0 / (dfg.x + dfg.y) - 1.0); // bù phần sáng dội nhiều lần trên mặt nhám
  vec3 irradiance = skyLight(N) * 3.14159265 + fillLight(N, 1.0);
  vec3 R = normalize(mix(reflect(-eyeDir, N), N, alphaR * alphaR));
  // Đèn nền cũng có ánh phản chiếu; mặt càng bóng thì ranh trời đất trong đó càng gắt (như three)
  float blur = 2.0 * alphaR / (1.0 + alphaR);
  vec3 radiance = skyMirror(R, rough) + fillLight(R, inversesqrt(max(mix(R.y * R.y, 1.0, blur * blur), 1e-4))) * 0.31830989;`;

const LIGHTS_END = /* glsl */ `
  #ifdef LAMBERT
  reflectedLight.indirectDiffuse += irradiance * 0.31830989 * diffuse * ao;
  #else
  vec3 shineBare = skyShine(material.specularColor, dfg); // phần không phải kim loại
  float aoShine = clamp(pow(ndv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
  reflectedLight.indirectDiffuse += irradiance * 0.31830989 * diffuse * (1.0 - shineBare) * crevice(ao, diffuse);
  reflectedLight.indirectSpecular += radiance * mix(shineBare, skyShine(diffuseColor.rgb, dfg), metalnessFactor) * crevice(aoShine, f0);
  #endif`;

/** Chỉ có những mốc game đang dùng. */
export const ShaderChunk = { lights_physical_fragment: PHYSICAL, lights_fragment_begin: LIGHTS_BEGIN, lights_fragment_end: LIGHTS_END };

const LIGHT_GLSL = /* glsl */ `
#define RE_IndirectSpecular
#define map uMap
#define vMapUv MAP_UV
#ifdef HAS_MAP
#define USE_MAP
#endif
#ifdef MASK
#define USE_ALPHATEST
#define alphaTest uAlphaCutoff
#endif
#define NUM_DIR_LIGHTS 1
#define faceDirection (gl_FrontFacing ? 1.0 : -1.0)
uniform vec3 uEye;
uniform mat4 uView;
uniform vec3 uSunDir, uSunColor;
uniform vec3 uSkyLight[9]; // ánh sáng trời theo hướng, hệ số cầu điều hòa bậc 2
uniform sampler2D uSkyPhoto; // ảnh trời toàn cảnh, mức mờ có sẵn trong các mip
uniform float uSkyPhotoPower;
uniform vec3 uFill[4]; // tổng đèn nền (Ambient, Hemisphere): phần đều và phần nghiêng theo x, y, z
uniform int uSpotCount;
uniform vec3 uSpotPos[${MAX_SPOTS}], uSpotDir[${MAX_SPOTS}], uSpotColor[${MAX_SPOTS}];
uniform vec4 uSpotCone[${MAX_SPOTS}]; // cos mép trong, cos mép ngoài, tầm chiếu, độ tắt
uniform int uPointCount;
uniform vec4 uPointPos[${MAX_POINTS}], uPointColor[${MAX_POINTS}]; // số thứ tư: tầm chiếu, độ tắt
uniform vec2 uNormalScale;
uniform sampler2D uAoMap;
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
// Như three: vị trí và hướng của đèn nằm trong hệ tọa độ của mắt
struct SpotLight { vec3 position; vec3 direction; vec3 color; vec4 cone; };
void getDirectionalLightInfo(DirectionalLight l, out IncidentLight o) { o = IncidentLight(l.color, l.direction, true); }
struct PointLight { vec3 position; vec3 color; float distance; float decay; };
float fadeOut(float d, float reach, float decay) {
  float window = reach > 0.0 ? clamp(1.0 - pow(d / reach, 4.0), 0.0, 1.0) : 1.0;
  return window * window / max(pow(d, decay), 0.01);
}
void getPointLightInfo(PointLight l, vec3 viewPosition, out IncidentLight o) {
  vec3 v = l.position - viewPosition;
  float d = length(v), power = fadeOut(d, l.distance, l.decay);
  o = IncidentLight(l.color * power, v / max(d, 1e-4), power > 0.0);
}
void getSpotLightInfo(SpotLight l, vec3 viewPosition, out IncidentLight o) {
  vec3 v = l.position - viewPosition;
  float d = length(v);
  v /= max(d, 1e-4);
  float cone = smoothstep(l.cone.y, l.cone.x, dot(v, l.direction));
  float power = cone * fadeOut(d, l.cone.z, l.cone.w);
  o = IncidentLight(l.color * power, v, power > 0.0);
}
vec3 BRDF_Lambert(vec3 color) { return color * 0.31830989; }
vec3 inverseTransformDirection(vec3 dir, mat4 m) { return normalize(dir * mat3(m)); }
vec3 skyLight(vec3 n) {
  return max(uSkyLight[0] + uSkyLight[1] * n.y + uSkyLight[2] * n.z + uSkyLight[3] * n.x + uSkyLight[4] * (n.x * n.y) + uSkyLight[5] * (n.y * n.z)
    + uSkyLight[6] * (3.0 * n.z * n.z - 1.0) + uSkyLight[7] * (n.x * n.z) + uSkyLight[8] * (n.x * n.x - n.y * n.y), vec3(0.0));
}
vec3 fillLight(vec3 n, float contrast) { return uFill[0] + (uFill[1] * n.x + uFill[2] * n.y + uFill[3] * n.z) * contrast; }
// Mặt dội lại bao nhiêu theo độ nhám r và góc nhìn v: x nhân với f0, y cộng thêm.
// Khớp với bảng DFG 16x16 của three (lệch trung bình dưới 0,02) để khỏi tốn một ảnh tra.
vec2 shineScale(float r, float v) {
  float edge = 1.0 - v, grazing = 1.092 * edge * edge * edge * exp2(-(3.313 - 7.208 * r) * v - r * (2.598 + 4.659 * r));
  float lost = r * r * (0.607 + v * (0.649 - 1.279 * v) + r * (v * (0.747 + 0.574 * v) - 0.55));
  return vec2(1.0 - lost - grazing, grazing);
}
// Phần trời dội lại, gồm cả ánh sáng nảy nhiều lần trên mặt nhám (như three)
vec3 skyShine(vec3 f0, vec2 dfg) {
  vec3 once = f0 * dfg.x + dfg.y, average = f0 + (1.0 - f0) * 0.047619;
  float lost = 1.0 - dfg.x - dfg.y;
  return once + once * average / (1.0 - lost * average) * lost;
}
// Khe của vật sáng màu bớt tối hơn, vì ánh sáng nảy qua lại trong khe (Jimenez 2016, như three)
vec3 crevice(float open, vec3 albedo) {
  vec3 a = 2.0404 * albedo - 0.3324, b = -4.7951 * albedo + 0.6417, c = 2.7552 * albedo + 0.6903;
  return max(vec3(open), ((open * a + b) * open + c) * open);
}
// Trời soi trong mặt vật. 9 hệ số của skyLight chỉ đúng với mặt nhám; mặt bóng (cát ướt) thì đọc thêm ảnh trời,
// mức mờ khớp với tích phân GGX. Nhám từ 0,6 thì 9 hệ số lệch không quá 8%, khỏi tốn một lượt đọc ảnh.
vec3 skyMirror(vec3 r, float rough) {
  vec3 soft = skyLight(r);
  if (uSkyPhotoPower <= 0.0 || rough > 0.6) return soft;
  vec2 at = vec2(atan(r.z, r.x) * 0.15915494, asin(clamp(r.y, -1.0, 1.0)) * 0.31830989) + 0.5;
  float level = log2(float(textureSize(uSkyPhoto, 0).x)) - 3.3 - 0.45 / rough;
  return mix(textureLod(uSkyPhoto, at, level).rgb * uSkyPhotoPower, soft, smoothstep(0.2, 0.6, rough));
}
float specularGGX(float ndl, float ndv, float ndh, float a);
float sunShadow();
void addLight(inout ReflectedLight o, IncidentLight l, float amount, vec3 n, vec3 v, float ndv, vec3 diffuse, vec3 bare, vec3 f0, float a) {
  float ndl = dot(n, l.direction);
  if (ndl <= 0.0) return;
  vec3 h = normalize(l.direction + v), light = l.color * amount;
  #ifdef LAMBERT
  o.directDiffuse += light * ndl * diffuse * 0.31830989;
  #else
  float edge = pow(1.0 - max(dot(v, h), 0.0), 5.0);
  vec3 f = f0 + (1.0 - f0) * edge;
  o.directDiffuse += light * ndl * diffuse * 0.31830989 * (1.0 - bare - (1.0 - bare) * edge); // phần đã phản xạ thì không vào lớp màu
  o.directSpecular += light * f * specularGGX(ndl, ndv, max(dot(n, h), 0.0), a);
  #endif
}
`;

// Bóng theo đúng thông số đèn của game (radius, bias, normalBias) để giống bản three.
// uShadowInfo: bán kính lọc, normalBias, bật/tắt. bias đã cộng sẵn vào uShadowMatrix.
const SUN_SHADOW = /* glsl */ `
#undef vNormal
uniform float uReceiveShadow; // theo từng vật
float sunShadow() {
  if (uShadowInfo.z * uReceiveShadow < 0.5) return 1.0;
  vec3 s = (uShadowMatrix * vec4(vWorld + normalize(vNormal) * uShadowInfo.y, 1.0)).xyz;
  if (any(greaterThan(abs(s - 0.5), vec3(0.5)))) return 1.0;
  float turn = ign(gl_FragCoord.xy) * 6.2831853, sum = 0.0;
  for (int i = 0; i < 5; i++) {
    float a = float(i) * 2.3999632 + turn;
    sum += texture(uShadow, vec3(s.xy + vec2(cos(a), sin(a)) * sqrt((float(i) + 0.5) * 0.2) * uShadowInfo.x, s.z));
  }
  return sum * 0.2;
}
`;

// Như engine, thêm độ lớn hai chiều riêng và mặt sau: three lật pháp tuyến rồi lật cả hai trục ảnh.
const NORMAL_MAP = /* glsl */ `{
  #ifdef HAS_NORMAL_MAP
  geoN = N = normalize(normal * mat3(uView)); // mã game có thể vừa sửa normal
  vec3 dp1 = dFdx(vWorld), dp2 = dFdy(vWorld);
  vec2 du1 = dFdx(NORMAL_UV), du2 = dFdy(NORMAL_UV);
  if (detail > 0.0) {
    vec3 nm = texture(uNormalMap, NORMAL_UV).xyz * 2.0 - 1.0;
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
  normal = mat3(uView) * N;
  #endif
  }`;

const FRAGMENT_CHUNKS = {
  ...CHUNKS,
  ...ShaderChunk,
  water: LIGHT_GLSL,
  // Lặn dưới nước thì xa bớt vân nổi; trên bờ không khí trong nên giữ nguyên. Lớp nước thật do game tính
  clarity: 'float clear = uEye.y < 0.0 ? exp(-0.06 * distance(uEye, vWorld)) : 1.0;',
  lighting: '#include <lights_physical_fragment>\n#include <lights_fragment_begin>\n#include <lights_fragment_end>\n    color = reflectedLight.directDiffuse + reflectedLight.directSpecular + reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;', // cộng sau mốc cuối vì game còn thêm ánh sáng ở đó
  // ở three, vNormal trong shader điểm ảnh nằm trong hệ tọa độ của mắt
  normal_fragment_begin: 'vec3 viewNormal = mat3(uView) * vNormal;\n#define vNormal viewNormal\n',
  normal_fragment_maps: NORMAL_MAP,
  alphatest_fragment: `#ifdef MASK
  #ifdef ALPHA_TO_COVERAGE
  diffuseColor.a = smoothstep(uAlphaCutoff, uAlphaCutoff + fwidth(diffuseColor.a), diffuseColor.a);
  if (diffuseColor.a == 0.0) discard;
  #else
  if (diffuseColor.a < uAlphaCutoff) discard;
  #endif
  #endif`,
  emissivemap_fragment: '#ifdef HAS_EMISSIVE_MAP\n  totalEmissiveRadiance *= texture(uEmissiveMap, EMISSIVE_UV).rgb;\n  #endif',
  map_fragment: '#ifdef HAS_MAP\n  diffuseColor *= texture(uMap, MAP_UV);\n  #endif',
  opaque_fragment: 'vec4 fragColor = vec4(outgoingLight, diffuseColor.a);',
  fog_fragment: '',
  clipping_planes_fragment: '',
};

const VERTEX_PREFIX = `
#define varying out
#define texture2D texture
#define position aPosition
#define normal aNormal
#define uv aUv
#ifdef SKINNED
uniform mat4 uModel; // xương tính thẳng ra world nên uWorld là đơn vị; mã game trước project_vertex vẫn cần ma trận thật
#define modelMatrix uModel
#else
#define modelMatrix uWorld
#endif
#define instanceMatrix aInstance
#define viewMatrix uView
#define cameraPosition uEye
`;
const VERTEX_CHUNKS = { ...CHUNKS, common: '' };

// Lưới có xương: như three, tới mốc project_vertex thì transformed đã theo xương (uWorld khi đó là đơn vị)
const VERTEX_SOURCE = insert(MESH_VS_SOURCE, VERTEX_PREFIX)
  .replace('#include <common>', 'uniform mat4 uView;\nuniform vec3 uEye;\n#include <common>')
  .replace('#include <project_vertex>', '#ifdef SKINNED\n  transformed = vWorld;\n  #undef modelMatrix\n  #define modelMatrix uWorld\n  #endif\n  #include <project_vertex>');
/** Thêm vào khung shader của engine các mốc có ở three mà engine không cần. Engine đổi chữ thì báo ngay. */
function swap(src, from, to) {
  if (!src.includes(from)) throw new Error(`three-compat: khung shader không còn đoạn "${from}"`);
  return src.replace(from, to);
}
const FRAGMENT_SOURCE = [
  ['#include <lighting>', FRAGMENT_CHUNKS.lighting],
  ['in vec3 vWorld;\n', ''],
  ['vec4 diffuseColor = uColor;', 'vec4 diffuseColor = uColor;\n  #include <clipping_planes_fragment>'],
  ['vec2 uv = vUv * uMisc.x;', 'vec2 uv = vUv * uMisc.x;\n  #ifdef SECOND_UV\n  vec2 uvB = vUvB * uMisc.x;\n  #endif'],
  ['SAMPLE(uOrmMap)', 'texture(uOrmMap, ORM_UV)'],
  ['vec3 normal = mat3(uView) * N;', 'vec3 normal = mat3(uView) * N;\n  #include <normal_fragment_begin>'],
  ['#ifdef MASK\n  if (diffuseColor.a < uAlphaCutoff) discard;\n  #endif', '#include <alphatest_fragment>'],
  ['vec3 emissive = uEmissive;\n  #ifdef HAS_EMISSIVE_MAP\n  emissive *= SAMPLE(uEmissiveMap).rgb;\n  #endif', 'vec3 totalEmissiveRadiance = uEmissive;\n  #include <emissivemap_fragment>'],
  ['vec4 fragColor = vec4(color + emissive, diffuseColor.a);', 'vec3 outgoingLight = color + totalEmissiveRadiance;\n  #include <opaque_fragment>'],
  ['outColor = vec4(min(color, vec3(60.0)) * alpha, alpha);', 'outColor = vec4(min(color, vec3(60.0)) * alpha, alpha);\n  #ifdef ALPHA_TO_COVERAGE\n  outColor.a = diffuseColor.a;\n  #endif'],
].reduce((src, [from, to]) => swap(src, from, to), MESH_FS_SOURCE) + SUN_SHADOW;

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
  const sets = Object.fromEntries(['MAP', 'NORMAL', 'ORM', 'AO', 'EMISSIVE'].map((map) => [`${map}_UV`, defines[`${map}_UV1`] ? 'uvB' : 'uv']));
  if (Object.values(sets).includes('uvB')) { // có ảnh dùng bộ uv thứ hai
    sets.SECOND_UV = 1;
    shader.vertexShader = swap(insert(shader.vertexShader, '#define varying out\nattribute vec2 uv1;\nvarying vec2 vUvB;\n'), 'vUv = aUv;', 'vUv = aUv;\n  vUvB = uv1;');
    shader.fragmentShader = insert(shader.fragmentShader, 'precision highp float;\nin vec2 vUvB;\n');
  }
  material.onBeforeCompile(shader, renderer);
  const all = { ...defines, ...sets, PATCHED: 1, ...shader.defines };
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
precision highp sampler2D; // mặc định là lowp: điện thoại đọc độ sâu, ảnh HDR chỉ còn 16 bit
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
#ifdef USE_SKINNING
layout(location = 4) in uvec4 aJoints;
layout(location = 5) in vec4 aWeights;
uniform highp sampler2D uJoints;
#endif
`;
// Các mốc game dùng trong ShaderMaterial. Xương tính thẳng ra world nên modelMatrix của lưới có xương là đơn vị.
const RAW_CHUNKS = {
  common: '#define PI 3.141592653589793\n#define saturate(a) clamp(a, 0.0, 1.0)',
  batching_pars_vertex: '',
  skinning_pars_vertex: `#ifdef USE_SKINNING
  mat4 jointMatrix(uint joint) {
    int i = int(joint) * 4;
    return mat4(texelFetch(uJoints, ivec2(i, 0), 0), texelFetch(uJoints, ivec2(i + 1, 0), 0), texelFetch(uJoints, ivec2(i + 2, 0), 0), texelFetch(uJoints, ivec2(i + 3, 0), 0));
  }
  #endif`,
  beginnormal_vertex: 'vec3 objectNormal = normal;',
  skinbase_vertex: `#ifdef USE_SKINNING
  mat4 skin = jointMatrix(aJoints.x) * aWeights.x + jointMatrix(aJoints.y) * aWeights.y + jointMatrix(aJoints.z) * aWeights.z + jointMatrix(aJoints.w) * aWeights.w;
  #endif`,
  skinnormal_vertex: '#ifdef USE_SKINNING\n  objectNormal = mat3(skin) * objectNormal;\n  #endif',
  defaultnormal_vertex: `#ifdef USE_INSTANCING
  mat3 toView = mat3(viewMatrix * modelMatrix * instanceMatrix);
  #else
  mat3 toView = mat3(viewMatrix * modelMatrix);
  #endif
  vec3 transformedNormal = transpose(inverse(toView)) * objectNormal;`,
  begin_vertex: 'vec3 transformed = position;',
  skinning_vertex: '#ifdef USE_SKINNING\n  transformed = (skin * vec4(transformed, 1.0)).xyz;\n  #endif',
  project_vertex: `vec4 mvPosition = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  mvPosition = instanceMatrix * mvPosition;
  #endif
  mvPosition = viewMatrix * modelMatrix * mvPosition;
  gl_Position = projectionMatrix * mvPosition;`,
};
const RAW_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D; // mặc định là lowp: điện thoại đọc độ sâu, ảnh HDR chỉ còn 16 bit
precision highp sampler2DArray;
#define varying in
#define texture2D texture
#define gl_FragColor fragColor
uniform mat4 viewMatrix;
uniform vec3 cameraPosition;
out vec4 fragColor;
`;
/** ShaderMaterial: mã của game chạy nguyên văn, chỉ thêm phần đầu. */
export function rawShader(material, instanced, skinned, renderer) {
  const shader = { name: material.type, vertexShader: material.vertexShader, fragmentShader: material.fragmentShader, uniforms: material.uniforms, defines: { ...material.defines } };
  material.onBeforeCompile(shader, renderer);
  if (instanced) shader.defines.USE_INSTANCING = 1;
  if (skinned) shader.defines.USE_SKINNING = 1;
  if (material.isRawShaderMaterial) {
    if (material.glslVersion !== GLSL3) throw new Error('three-compat: RawShaderMaterial cần glslVersion GLSL3');
    return { sources: [shader.vertexShader, shader.fragmentShader].map((src) => `#version 300 es\n${src}`).concat(shader.defines), uniforms: shader.uniforms };
  }
  return {
    sources: [placeAttributes(RAW_VERTEX + resolveChunks(shader.vertexShader, RAW_CHUNKS)), RAW_FRAGMENT + resolveChunks(shader.fragmentShader, RAW_CHUNKS), shader.defines],
    uniforms: shader.uniforms,
  };
}
