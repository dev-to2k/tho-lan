// Shader cho mọi vật trong cảnh: PBR, bóng đổ, nắng dưới nước, đèn lặn. Bật tắt bằng #define.
import { WATER_GLSL } from '../water.js';
import { IGN } from './common.js';

export const ATTRIB = { position: 0, normal: 1, uv: 2, color: 3, joints: 4, weights: 5, instance: 6 };

const VERTEX_COMMON = `
precision highp float;
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec4 aColor;
layout(location = 4) in uvec4 aJoints;
layout(location = 5) in vec4 aWeights;
layout(location = 6) in mat4 aInstance;
uniform mat4 uWorld;
uniform mat4 uViewProjection;
#ifdef SKINNED
uniform highp sampler2D uJoints;
mat4 jointMatrix(uint j) {
  int i = int(j) * 4;
  return mat4(texelFetch(uJoints, ivec2(i, 0), 0), texelFetch(uJoints, ivec2(i + 1, 0), 0),
              texelFetch(uJoints, ivec2(i + 2, 0), 0), texelFetch(uJoints, ivec2(i + 3, 0), 0));
}
#endif
#ifdef SWAY
uniform float uSwayTime;
uniform vec3 uSway; // biên độ, y thấp nhất, chiều cao
#endif
mat4 objectMatrix() {
  mat4 m = uWorld;
  #ifdef INSTANCED
  m = m * aInstance;
  #endif
  #ifdef SKINNED
  m = m * (jointMatrix(aJoints.x) * aWeights.x + jointMatrix(aJoints.y) * aWeights.y
         + jointMatrix(aJoints.z) * aWeights.z + jointMatrix(aJoints.w) * aWeights.w);
  #endif
  return m;
}
/*FLOW*/
vec3 sway(vec3 w) {
  #if defined(SWAY) && !defined(PLANT)
    #ifdef VCOLOR
    float k = aColor.a;
    #else
    float k = clamp((aPosition.y - uSway.y) / uSway.z, 0.0, 1.0);
    k *= k;
    #endif
    float t = uSwayTime;
    vec2 o = vec2(sin(t * 0.9 + w.x * 0.7 + w.z * 0.4) + 0.35 * sin(t * 2.3 + w.z * 2.1),
                  0.6 * cos(t * 0.7 + w.z * 0.8) + 0.25 * sin(t * 1.9 + w.x * 1.7)) * uSway.x * k;
    w.xz += o;
    w.y -= dot(o, o) * 0.5;
  #endif
  return w;
}`;

export const MESH_VS_SOURCE = `#version 300 es
precision highp sampler2DShadow;
${VERTEX_COMMON}
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMatrix;
uniform vec3 uShadowInfo;
out float vSky;
// Bầu trời còn thấy được bao nhiêu: thử 4 điểm quanh đỉnh, cao hơn 0,3 m, trong bán kính 1,1 m.
// Quá 12 m nước che hết khác biệt nên khỏi tính. Mức Thấp, và vật liệu của cầu nối three.js, bỏ hẳn
#ifndef SHADOW_TAPS
#define SHADOW_TAPS 0
#endif
float skyOpen(vec3 p) {
  #if SHADOW_TAPS > 4 && !defined(PATCHED)
  float d = (uViewProjection * vec4(p, 1.0)).w; // khoảng cách theo hướng nhìn, âm là sau lưng
  if (d > 12.0 || d < -2.0 || uShadowInfo.z < 0.5) return 1.0;
  vec3 c = (uShadowMatrix * vec4(p.x, p.y + 0.3, p.z, 1.0)).xyz, x = uShadowMatrix[0].xyz * 1.1, z = uShadowMatrix[2].xyz * 1.1;
  vec2 e = smoothstep(0.34, 0.46, abs(c.xy - 0.5));
  float far = max(max(e.x, e.y), smoothstep(7.0, 12.0, d));
  if (far >= 1.0) return 1.0;
  float sum = textureLod(uShadow, c + x * 0.35, 0.0) + textureLod(uShadow, c - x * 0.45 + z * 0.55, 0.0)
    + textureLod(uShadow, c + x * 0.1 - z * 0.8, 0.0) + textureLod(uShadow, c + x * 0.5 + z * 0.87, 0.0);
  return mix(sum * 0.25, 1.0, far);
  #else
  return 1.0;
  #endif
}
out vec3 vWorld;
out vec3 vNormal;
out vec2 vUv;
out vec4 vColor;
#ifdef INSTANCE_COLOR
layout(location = 10) in vec3 aInstanceColor;
#endif
#include <common>
void main() {
  mat4 m = objectMatrix();
  #include <beginnormal_vertex>
  #include <begin_vertex>
  vWorld = sway((m * vec4(transformed, 1.0)).xyz);
  // Ma trận đồng nhân tử: đúng cho scale không đều, không cần nghịch đảo
  mat3 n = mat3(m);
  float handed = sign(determinant(n));
  vNormal = (cross(n[1], n[2]) * objectNormal.x + cross(n[2], n[0]) * objectNormal.y + cross(n[0], n[1]) * objectNormal.z) * handed;
  vSky = skyOpen(vWorld);
  vUv = aUv;
  #ifdef VCOLOR
  vColor = aColor;
  #else
  vColor = vec4(1.0);
  #endif
  #ifdef INSTANCE_COLOR
  vColor.rgb *= aInstanceColor;
  #endif
  #ifdef PLANT
  plantBend(vWorld, vNormal, (m * vec4(0.0, uSway.y, 0.0, 1.0)).xyz, uSway.z * length(m[1].xyz), uSwayTime);
  #endif
  #include <project_vertex>
}`;

export const SHADOW_VS = `#version 300 es
${VERTEX_COMMON}
out vec2 vUv;
void main() {
  vUv = aUv;
  vec3 w = sway((objectMatrix() * vec4(aPosition, 1.0)).xyz);
  #ifdef PLANT
  vec3 n = vec3(0.0);
  plantBend(w, n, (objectMatrix() * vec4(0.0, uSway.y, 0.0, 1.0)).xyz, uSway.z * length(objectMatrix()[1].xyz), uSwayTime);
  #endif
  gl_Position = uViewProjection * vec4(w, 1.0);
}`;

export const SHADOW_FS = `#version 300 es
precision mediump float;
in vec2 vUv;
#ifdef MASK
uniform sampler2D uMap;
uniform float uAlphaCutoff, uUvScale;
#endif
void main() {
  #ifdef MASK
  if (texture(uMap, vUv * uUvScale).a < uAlphaCutoff) discard;
  #endif
}`;

export const MESH_FS_SOURCE = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
#include <water>
${IGN}
in vec3 vWorld;
in vec3 vNormal;
in vec2 vUv;
in vec4 vColor;
in float vSky;
out vec4 outColor;
uniform vec4 uColor;
uniform vec3 uEmissive;
uniform vec4 uSurface; // metallic, roughness, normalScale, translucency
uniform vec2 uMisc;    // uvScale, caustics
uniform float uAlphaCutoff, uLodBias;
uniform sampler2D uMap, uNormalMap, uOrmMap, uEmissiveMap;
uniform sampler2DShadow uShadow;
uniform mat4 uShadowMatrix;
uniform vec3 uShadowInfo; // 1/kích thước, mét mỗi texel, bật tắt
#include <common>

#ifdef TRIPLANAR
// Bỏ hướng chiếu có trọng số 0. Ở ranh giới nhánh, mip có thể sai nhưng trọng số đang gần 0 nên không thấy
vec4 sampleTri(sampler2D t, vec3 p, vec3 w) {
  vec4 c = vec4(0.0);
  if (w.x > 0.0) c += texture(t, p.zy, uLodBias) * w.x;
  if (w.y > 0.0) c += texture(t, p.xz, uLodBias) * w.y;
  if (w.z > 0.0) c += texture(t, p.xy, uLodBias) * w.z;
  return c;
}
#endif

float shadowAt(vec3 p, vec3 n, float ndl, int taps) {
  if (uShadowInfo.z < 0.5) return 1.0;
  p += n * uShadowInfo.y * (1.0 + 2.5 * (1.0 - ndl));
  vec3 s = (uShadowMatrix * vec4(p, 1.0)).xyz;
  vec2 edge = smoothstep(0.38, 0.5, abs(s.xy - 0.5));
  if (max(edge.x, edge.y) >= 1.0 || s.z >= 1.0) return 1.0;
  float a = ign(gl_FragCoord.xy) * 6.2831853, sum = 0.0;
  // Nước tán xạ nên bóng mềm dần theo độ sâu
  float r = uShadowInfo.x * (1.2 + min(max(-p.y, 0.0) * 0.12, 1.6));
  for (int i = 0; i < taps; i++) {
    float t = (float(i) + 0.5) / float(taps);
    float th = a + float(i) * 2.399963;
    sum += texture(uShadow, vec3(s.xy + vec2(cos(th), sin(th)) * sqrt(t) * r, s.z));
  }
  return mix(sum / float(taps), 1.0, max(edge.x, edge.y));
}

// GGX + Smith + Schlick, trả về phần bóng (đã nhân ndl)
float specularGGX(float ndl, float ndv, float ndh, float a) {
  float a2 = a * a;
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  float vis = 0.5 / (ndl * sqrt(ndv * ndv * (1.0 - a2) + a2) + ndv * sqrt(ndl * ndl * (1.0 - a2) + a2) + 1e-5);
  return a2 / (3.14159265 * d * d) * vis * ndl;
}
vec3 fresnel(vec3 f0, float c) { return f0 + (clamp(f0.g * 8.0, 0.25, 1.0) - f0) * pow(1.0 - c, 5.0); }

void main() {
  // Vẽ theo độ đục: phần ánh sáng của vật còn tới được mắt qua lớp nước. Vật càng chìm vào màu nước
  // thì càng bỏ bớt vân nổi, bóng mềm, ánh bóng, vì mắt không còn phân biệt được.
  #include <clarity>
  float detail = smoothstep(0.07, 0.2, clear);
  vec3 N = normalize(vNormal);
  #ifdef DOUBLE_SIDED
  if (!gl_FrontFacing) N = -N;
  #endif
  vec3 geoN = N;
  #ifdef PATCHED
  vec3 normal = mat3(uView) * N;
  #endif
  vec4 diffuseColor = uColor;
  #ifdef COLOR_ALPHA
  diffuseColor *= vColor;
  #else
  diffuseColor.rgb *= vColor.rgb;
  #endif
  vec2 uv = vUv * uMisc.x;

  #ifdef TRIPLANAR
  vec3 tp = vWorld * uMisc.x;
  // Trộn với pháp tuyến phẳng của tam giác, nếu không texture bị kéo sọc ở gờ đá nhỏ. Sát mắt thì thôi, vì lộ cạnh tam giác
  vec3 flatN = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
  vec3 tw = pow(abs(normalize(mix(N, flatN, 0.45 * smoothstep(1.2, 4.0, distance(vWorld, uEye))))), vec3(4.0));
  tw = max(tw / (tw.x + tw.y + tw.z) - 0.04, 0.0);
  tw /= tw.x + tw.y + tw.z;
  #define SAMPLE(t) sampleTri(t, tp, tw)
  #else
  #define SAMPLE(t) texture(t, uv, uLodBias)
  #endif

  #include <map_fragment>
  #ifdef MASK
  if (diffuseColor.a < uAlphaCutoff) discard;
  #endif

  float metallic = uSurface.x, ao = 1.0;
  #ifdef HAS_ORM_MAP
  vec3 orm = SAMPLE(uOrmMap).rgb;
  ao = orm.r; metallic *= orm.b;
  #endif
  #include <roughnessmap_fragment>
  #include <normal_fragment_maps>
  #ifdef PATCHED
  N = normalize(normal * mat3(uView)); // mắt -> thế giới
  #endif

  vec3 color = vec3(0.0);
  {
    #include <lighting>
  }
  vec3 emissive = uEmissive;
  #ifdef HAS_EMISSIVE_MAP
  emissive *= SAMPLE(uEmissiveMap).rgb;
  #endif
  #ifdef PATCHED
  vec4 fragColor = vec4(color + emissive, diffuseColor.a);
  #endif
  #include <fog_fragment>
  #ifdef PATCHED
  color = fragColor.rgb;
  #endif
  float alpha = 1.0;
  #ifdef BLEND
  alpha = diffuseColor.a;
  #endif
  outColor = vec4(min(color, vec3(60.0)) * alpha, alpha);
}`;

const MAP_FRAGMENT = `#ifdef HAS_MAP
  diffuseColor *= SAMPLE(uMap);
  #endif`;

const ROUGHNESS_FRAGMENT = `float roughnessFactor = uSurface.y;
  #ifdef HAS_ORM_MAP
  roughnessFactor *= orm.g;
  #endif`;

const NORMAL_FRAGMENT = `{
  #ifdef HAS_NORMAL_MAP
    float bump = uSurface.z * detail;
    #ifdef TRIPLANAR
    if (bump > 0.0) {
      vec2 nx = vec2(0.0), ny = vec2(0.0), nz = vec2(0.0);
      if (tw.x > 0.0) nx = texture(uNormalMap, tp.zy, uLodBias).xy * 2.0 - 1.0;
      if (tw.y > 0.0) ny = texture(uNormalMap, tp.xz, uLodBias).xy * 2.0 - 1.0;
      if (tw.z > 0.0) nz = texture(uNormalMap, tp.xy, uLodBias).xy * 2.0 - 1.0;
      // V của ảnh hướng xuống còn normal map hướng lên, nên y đổi dấu
      N = normalize(N + (vec3(0.0, -nx.y, nx.x) * tw.x + vec3(ny.x, 0.0, -ny.y) * tw.y + vec3(nz.x, -nz.y, 0.0) * tw.z) * bump);
    }
    #else
    vec3 dp1 = dFdx(vWorld), dp2 = dFdy(vWorld);
    vec2 du1 = dFdx(uv), du2 = dFdy(uv);
    if (bump > 0.0) {
      vec3 nm = vec3(texture(uNormalMap, uv, uLodBias).xy * 2.0 - 1.0, 0.0); // ảnh nén chỉ giữ x, y
      nm.z = sqrt(max(1.0 - dot(nm.xy, nm.xy), 0.0));
      #ifdef DOUBLE_SIDED
      if (!gl_FrontFacing) nm.xy = -nm.xy; // mặt sau: geoN đã lật, vân cũng phải lật
      #endif
      vec3 p2 = cross(dp2, geoN), p1 = cross(geoN, dp1);
      vec3 T = p2 * du1.x + p1 * du2.x, B = p2 * du1.y + p1 * du2.y;
      float inv = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-20));
      // glTF: V của ảnh hướng xuống còn normal map hướng lên
      N = normalize(geoN * nm.z + T * (inv * nm.x * bump) - B * (inv * nm.y * bump));
    }
    #endif
  #endif
  }
  #ifdef PATCHED
  normal = mat3(uView) * N;
  #endif`;

const LIGHTING = `// Bớt lấp lánh: normal đổi nhanh giữa hai điểm ảnh thì coi như nhám hơn
  vec3 dn = fwidth(N);
  roughnessFactor = clamp(sqrt(roughnessFactor * roughnessFactor + min(dot(dn, dn) * 0.25, 0.2)), 0.06, 1.0);
  float a = roughnessFactor * roughnessFactor;

  vec3 V = normalize(uEye - vWorld);
  float ndv = max(dot(N, V), 1e-3);
  bool wet = vWorld.y < 0.0;
  // Chiết suất nước gần với vật nên bề mặt dưới nước bớt bóng khoảng 8 lần
  vec3 f0 = mix(vec3(wet ? 0.005 : 0.04), diffuseColor.rgb, metallic);
  vec3 diffuse = diffuseColor.rgb * (1.0 - metallic);
  float translucency = uSurface.w;

  // Nắng
  vec3 L = uSunDir;
  float rawNdl = dot(N, L), ndl = max(rawNdl, 0.0);
  vec3 light = uSunColor * depthLight(vWorld.y) * mix(vec3(1.0), clear > 0.02 ? causticsAt(vWorld) : vec3(1.0), uMisc.y);
  float facing = max(dot(geoN, L), 0.0);
  float shadow = ndl > 0.0 || translucency > 0.0 ? shadowAt(vWorld, geoN, facing, detail > 0.5 ? SHADOW_TAPS : 3) : 0.0;
  vec3 H = normalize(L + V);
  vec3 F = fresnel(f0, max(dot(V, H), 0.0));
  color += light * shadow * (diffuse * ndl * 0.31831 + F * specularGGX(ndl, ndv, max(dot(N, H), 0.0), a));
  color += light * shadow * diffuse * translucency * 0.31831 * (max(-rawNdl, 0.0) * 0.8 + 0.2);

  // Ánh sáng trời qua nước, cộng nắng dội lên từ cát
  vec3 down = depthLight(vWorld.y);
  float up = N.y * 0.5 + 0.5;
  vec3 bounce = uSunColor * down * vec3(0.10, 0.083, 0.06) * 0.31831;
  vec3 ambient = uAmbient * down * mix(vec3(0.28, 0.34, 0.38), vec3(1.0), up) + bounce * vSky * (1.0 - up);
  // Dưới mái đá chỉ còn sáng hắt từ bên hông. Cát ở đó cũng nằm trong bóng nên nắng dội giảm theo bình phương
  float sky = mix(0.15, 1.0, vSky);
  color += ambient * sky * diffuse * ao * (1.0 + translucency * 0.5);

  // Phản chiếu môi trường: lấy chính màu nước theo hướng phản xạ
  vec3 R = reflect(-V, N);
  vec3 env = wet ? waterInscatter(R, 40.0) * mix(1.0, 2.2, smoothstep(0.2, 0.9, R.y)) : uAmbient * mix(0.3, 1.0, R.y * 0.5 + 0.5);
  float gloss = 1.0 - roughnessFactor;
  color += env * sky * ao * (f0 + (max(vec3(gloss * 0.35), f0) - f0) * pow(1.0 - ndv, 5.0));

  for (int i = 0; i < uSpotCount; i++) {
    vec3 sl;
    vec3 sc = spotAt(i, vWorld, sl);
    float d = dot(N, sl), sn = max(d, 0.0);
    vec3 h = normalize(sl + V);
    color += sc * (diffuse * 0.31831 * (sn + translucency * max(-d, 0.0))
           + fresnel(f0, max(dot(V, h), 0.0)) * specularGGX(sn, ndv, max(dot(N, h), 0.0), a));
  }`;

/**
 * Đoạn mã mặc định ở các mốc `#include <tên>`. Cầu nối three.js chèn mã của game vào đúng các mốc này.
 * Định nghĩa PATCHED thì mã chèn vào được dùng thêm `normal` (không gian mắt) và `fragColor` (màu cuối).
 */
export const CHUNKS = {
  common: '',
  water: WATER_GLSL,
  clarity: 'float clear = dot(objectTransmit(waterPath(vWorld)), vec3(0.2, 0.5, 0.3));',
  beginnormal_vertex: 'vec3 objectNormal = aNormal;',
  begin_vertex: 'vec3 transformed = aPosition;',
  project_vertex: 'gl_Position = uViewProjection * vec4(vWorld, 1.0);',
  map_fragment: MAP_FRAGMENT,
  roughnessmap_fragment: ROUGHNESS_FRAGMENT,
  normal_fragment_maps: NORMAL_FRAGMENT,
  lighting: LIGHTING,
  fog_fragment: 'color = applyWater(color + emissive, vWorld);',
};

/** Thay các mốc còn lại bằng đoạn mã trong `chunks`. */
export const resolveChunks = (src, chunks = CHUNKS) => src.replace(/#include <(\w+)>/g, (line, name) => {
  if (chunks[name] === undefined) throw new Error(`Shader không có mốc ${line}`);
  return chunks[name];
});

export const MESH_VS = resolveChunks(MESH_VS_SOURCE);
export const MESH_FS = resolveChunks(MESH_FS_SOURCE);
