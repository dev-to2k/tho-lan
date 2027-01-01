import * as THREE from 'three'
import { WATER_GLSL, waterUniforms } from '../engine/water'
import { getState } from '../game/store'
import { BOAT_POSITION } from './boat'
import { cullTriangles } from './patches'
import { WATERLINE_GLSL } from './shore/waterline'

/** Sóng đẩy mặt nước lệch chỗ cũ nhiều nhất chừng này mét */
const WAVE_MARGIN = 0.5

const SKY_GLSL = /* glsl */ `
uniform sampler2D uSky;
uniform vec3 uSunA;
vec3 skyMap(vec3 d, float lod) {
  vec2 uv = vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  vec3 c = textureLod(uSky, uv, lod).rgb;
  return c * 1.25 + c * c * c * 1.2;
}
vec3 skyAt(vec3 d, float lod) {
  float s = max(dot(d, uSunA), 0.0);
  return skyMap(d, lod) + vec3(1.0, 0.93, 0.8) * (pow(s, 2200.0) * 60.0 + pow(s, 90.0) * 0.5);
}`

/** Sóng lớn: dùng chung cho hình mặt nước và độ nổi của thuyền */
export function waveHeight(x: number, z: number, t: number) {
  return (
    Math.sin(x * 0.42 + z * 0.21 + t * 1.5) * 0.07 +
    Math.sin(x * -0.18 + z * 0.61 + t * 1.9) * 0.05 +
    Math.sin(x * 0.95 - z * 0.7 + t * 2.6) * 0.025
  )
}

// Sóng vừa và nhỏ chỉ có trong normal: bước sóng từ 5 m xuống 0,3 m, hướng rải theo góc vàng
const RIPPLES = Array.from({ length: 8 }, (_, i) => {
  const angle = (i + 2) * 2.399
  const k = 1.2 * 1.48 ** i
  return { x: Math.cos(angle) * k, z: Math.sin(angle) * k, slope: 0.031 * 1.066 ** i, speed: Math.sqrt(9.8 * k) * 0.55, phase: angle * 3 }
})

const WAVES_GLSL = /* glsl */ `
uniform sampler2D uWavesN;
// Một con sóng; sóng nhỏ hơn điểm ảnh thì tắt dần và chuyển thành độ nhám
void addWave(inout vec3 g, vec2 p, vec2 k, vec2 dx, vec2 dy, float slope, float phase) {
  vec2 f = vec2(dot(k, dx), dot(k, dy));
  float w = exp(-0.35 * dot(f, f));
  g.xy += k / length(k) * (slope * w * cos(dot(k, p) + phase));
  g.z += 0.5 * slope * slope * (1.0 - w * w);
}
// xy: độ dốc mặt nước, z: phương sai độ dốc của phần sóng không vẽ được
vec3 waveSlope(vec2 p, float dist, float detail, float tile) {
  vec2 dx = dFdx(p), dy = dFdy(p);
  vec3 g = vec3(0.0);
  // ba sóng lớn, khớp với waveHeight
  addWave(g, p, vec2(0.42, 0.21), dx, dy, 0.033, uTime * 1.5);
  addWave(g, p, vec2(-0.18, 0.61), dx, dy, 0.032, uTime * 1.9);
  addWave(g, p, vec2(0.95, -0.7), dx, dy, 0.03, uTime * 2.6);
  vec2 q = p + 0.45 * sin(p.yx * 0.9 + uTime * 0.25) + 0.12 * sin(p.yx * 3.7);
  ${RIPPLES.map(({ x, z, slope, speed, phase }) => `addWave(g, q, vec2(${x.toFixed(4)}, ${z.toFixed(4)}), dx, dy, ${slope.toFixed(4)}, uTime * ${speed.toFixed(4)} + ${phase.toFixed(4)});`).join('\n  ')}
  // gợn lăn tăn: hai lớp trôi chéo nhau
  vec2 a = texture2D(uWavesN, p / tile + uTime * vec2(0.05, 0.032)).xy * 2.0 - 1.0;
  vec2 b = texture2D(uWavesN, vec2(0.8 * p.x + 0.6 * p.y, 0.8 * p.y - 0.6 * p.x) / 7.3 + uTime * vec2(-0.026, 0.021)).xy * 2.0 - 1.0;
  float near = exp(-dist * 0.045);
  g.xy += (a + b) * detail * mix(0.25, 1.0, near);
  g.z += detail * detail * 0.08 * (1.0 - near);
  return g;
}`

/** hướng thuyền, khớp với boat.ts */
const BOAT_YAW = 3.6
const turn = (...values: number[]) => values.map((value) => value.toFixed(4)).join(', ')

/** Nước ở bến: soi bóng cầu, kè, đồi và có bọt quanh chân vật */
const SHORE_GLSL = /* glsl */ `
#ifdef SHORE
  ${WATERLINE_GLSL}
  const vec3 WOOD = vec3(0.075, 0.06, 0.045);
  const vec3 HILL = vec3(0.17, 0.15, 0.085);
  // Tia phản xạ đi là là trên mặt nước, gặp vật cao hơn nó thì soi vật đó; không gặp gì mà hướng vào bờ thì soi sườn đồi
  // w: bị vật che bao nhiêu
  vec4 shoreMirror(vec3 sky, vec3 p, vec3 r) {
    float along = max(length(r.xz), 0.05);
    vec2 dir = r.xz / along;
    float hill = smoothstep(0.35, -0.15, dir.y) * smoothstep(0.5, 0.18, r.y);
    vec3 seen = mix(min(sky, vec3(0.55)), HILL, hill);
    float hit = 0.0;
    float t = 0.2;
    for (int i = 0; i < SHORE_STEPS; i++) {
      float over = waterlineAt(p.xz + dir * t, log2(1.0 + t * 1.5)).r - t * r.y / along;
      hit = max(hit, smoothstep(-0.1, 0.5, over));
      t *= 1.45;
    }
    return vec4(mix(seen, WOOD, 0.9 * hit), hit);
  }
  // Bọt: viền quanh cọc và mạn thuyền, cộng một dải sóng liếm lên bãi
  float shoreFoam(vec2 p) {
    vec3 line = waterlineAt(p, 0.0);
    vec2 drift = uTime * vec2(0.03, -0.02);
    float grain = texture2D(uWavesN, p / 0.9 + drift).x * 0.6 + texture2D(uWavesN, p.yx / 0.37 - drift).y * 0.4;
    float lap = 0.06 + 0.035 * sin(uTime * 0.9 + p.x * 0.35) + 0.02 * sin(p.x * 1.3);
    float edge = smoothstep(0.0, 0.012, line.b) * (1.0 - smoothstep(lap * 0.5, lap, line.b));
    // đợt sóng trước vừa rút để lại một dải bọt mỏng và rách hơn
    float old = smoothstep(lap, lap * 1.5, line.b) * (1.0 - smoothstep(lap * 1.8, lap * 2.6, line.b));
    float ring = 0.45 * smoothstep(0.45, 0.9, line.g);
    return max(ring, smoothstep(0.62, 0.95, max(max(line.g, edge), 0.62 * old) * 0.8 + grain * 0.5));
  }
#endif`

/** waterline: bản đồ vật và độ sâu quanh bến, chỉ bến mới có */
export function createSurface(waterline?: THREE.Texture) {
  const { quality } = getState()
  // chỉ máy khỏe mới lọc kỹ gợn sóng nhìn xiên, 2 và 8 nhìn gần như nhau
  const waves = waterUniforms.uWavesN.value
  if (waves && quality !== 'high') waves.anisotropy = 2
  // lưới đều khoảng 0,6 m quanh người chơi rồi thưa dần ra xa
  const segments = quality === 'low' ? 64 : 96
  const spread = (u: number) => Math.sign(u) * Math.pow(Math.abs(u), 8) * 1400 + u * 30
  const geometry = new THREE.PlaneGeometry(2, 2, segments, segments).rotateX(-Math.PI / 2)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const z = position.getZ(i)
    position.setXYZ(i, spread(x), 0, spread(z))
  }
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    // nhìn từ trên thì trong suốt theo Fresnel để thấy rạn thật bên dưới (màu đã nhân sẵn alpha)
    transparent: true,
    depthWrite: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: waterline ? { ...waterUniforms, uWaterline: { value: waterline } } : waterUniforms,
    defines: waterline ? { SHORE: 1, SHORE_STEPS: quality === 'high' ? 12 : 9 } : {},
    vertexShader: /* glsl */ `
      uniform float uTime; varying vec3 vW;
      void main(){
        vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
        float near = 1.0 - smoothstep(40.0, 160.0, distance(p.xz, cameraPosition.xz));
        p.y += near * (sin(p.x*0.42+p.z*0.21+uTime*1.5)*0.07 + sin(p.x*-0.18+p.z*0.61+uTime*1.9)*0.05 + sin(p.x*0.95-p.z*0.7+uTime*2.6)*0.025);
        vW = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vW;
      ${WATER_GLSL}
      ${SKY_GLSL}
      ${WAVES_GLSL}
      ${SHORE_GLSL}
      const vec3 BOAT_AT = vec3(${BOAT_POSITION.x.toFixed(2)}, 0.2, ${BOAT_POSITION.z.toFixed(2)});
      const mat3 BOAT_TURN = mat3(${turn(Math.cos(BOAT_YAW), 0, Math.sin(BOAT_YAW), 0, 1, 0, -Math.sin(BOAT_YAW), 0, Math.cos(BOAT_YAW))});
      // độ sâu đáy ước lượng theo terrain.ts: rạn dốc về +Z, vịnh thì sâu đều
      float bedDepth(float z) {
        return mix(18.0, 3.2 + 5.6 * smoothstep(0.0, 58.0, z), step(0.5, uCausticGain));
      }
      // phản xạ toàn phần: soi đáy cát mờ mờ qua lớp nước
      vec3 mirrorColor(vec3 r) {
        float path = bedDepth(vW.z) / max(-r.y, 0.03);
        vec2 hit = vW.xz + r.xz * path;
        // hit nhảy mạnh giữa hai điểm ảnh cạnh nhau: để GPU tự chọn mức mờ thì phải đọc rất nhiều mẫu
        float patches = textureLod(uWavesN, hit / 37.0, 4.0).x;
        vec3 bed = vec3(0.62, 0.56, 0.42) * sunAtDepth(bedDepth(vW.z)) * smoothstep(0.3, 0.62, patches);
        return bed * exp(-uExt * path) + scatter(-0.01, r, path);
      }
      vec4 fromBelow(vec3 V, float dist) {
        // còn dưới 0,4% ánh sáng tới mắt thì chỉ thấy màu nước
        if (min(uExt.g, uExt.b) * dist > 5.5) return vec4(scatter(uCamY, V, dist), 1.0);
        vec3 g = waveSlope(vW.xz, dist, 0.075, 4.3);
        // xa thì gợn thấp dần, không thành vân kéo giãn
        g.xy *= mix(1.35, 0.6, smoothstep(5.0, 22.0, dist));
        // mắt sát mặt nước thì thấy thêm gợn mảnh, không bị bệt
        float close = (1.0 - smoothstep(0.6, 2.0, -uCamY)) * (1.0 - 0.8 * smoothstep(3.0, 14.0, dist));
        if (close > 0.0) g.xy += close * 0.25 * (texture2D(uWavesN, vec2(0.34 * vW.x - 0.94 * vW.z, 0.94 * vW.x + 0.34 * vW.z) / 1.9 + uTime * vec2(0.06, -0.045)).xy
          + texture2D(uWavesN, vW.xz / 3.1 + uTime * vec2(-0.04, 0.05)).xy - 1.0);
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        float cosI = max(dot(V, N), 0.0);
        // k < 0 là phản xạ toàn phần; làm mềm quanh 0, càng xa càng mềm, để mép không răng cưa
        float k = 1.0 - 1.777 * (1.0 - cosI * cosI);
        float soft = 0.03 + dist * 0.005 + g.z;
        float cosT = sqrt(0.5 * (k + sqrt(k * k + soft * soft)));
        float fres = 0.02 + 0.98 * pow(1.0 - min(cosT, 1.0), 5.0);
        vec3 R = normalize(1.333 * (V - cosI * N) + cosT * N);
        float s = max(dot(R, uSunA), 0.0);
        vec3 sky = skyMap(R, 4.0) * 2.0 + vec3(1.0, 0.95, 0.85) * (pow(s, 900.0) * 40.0 + pow(s, 24.0) * 1.6 + pow(s, 5.0) * 0.7);
        // sườn sóng quay về phía nắng hắt sáng hơn, nhờ vậy trần nước thấy gợn
        float lit = clamp(1.0 + 3.0 * dot(g.xy, normalize(uSunW.xz)), 0.45, 1.9);
        // mặt nước là chỗ sáng nhất khung hình: sườn sóng hứng nắng lóe thêm
        vec3 color = mix(sky, mirrorColor(reflect(V, N)) * lit * (1.0 + 0.9 * smoothstep(1.15, 1.9, lit)), fres);
        // xuống sâu thì gợn sóng và mây nhòe dần, chỉ còn quầng sáng
        color *= 1.0 - 0.8 * smoothstep(5.0, 15.0, -uCamY);
        return vec4(color * exp(-uExt * dist) + scatter(uCamY, V, dist), 1.0);
      }
      // Bóng thuyền soi xuống nước: coi thuyền là một khối bầu dục, tia phản xạ đi sát tâm bao nhiêu thì tối bấy nhiêu
      float boatMirror(vec3 p, vec3 r) {
        vec3 size = vec3(1.35, 1.5, 4.3);
        vec3 o = (BOAT_TURN * (p - BOAT_AT)) / size, d = (BOAT_TURN * r) / size;
        float t = max(-dot(o, d) / dot(d, d), 0.0);
        return 0.85 * (1.0 - smoothstep(0.75, 1.1, length(o + d * t)));
      }
      vec4 fromAbove(vec3 V, float dist) {
        #ifdef SHORE
          // vịnh kín gió: gợn thấp hơn ngoài khơi
          vec3 g = waveSlope(vW.xz, dist, 0.24, 1.6);
        #else
          vec3 g = waveSlope(vW.xz, dist, 0.42, 1.6);
        #endif
        // nhìn là là thì chỉ thấy các sườn sóng quay về phía mình
        g.xy += V.xz * 0.16 * (1.0 - smoothstep(0.0, 0.35, -V.y));
        vec3 N = normalize(vec3(-g.x, 1.0, -g.y));
        float var = g.z + 0.0009;
        float sigma = sqrt(var);
        // Fresnel trung bình của mặt nhám (Bruneton 2010)
        float c = dot(-V, N);
        float cosV = min(0.5 * (c + sqrt(c * c + 0.02)), 1.0);
        float fres = 0.02 + 0.98 * pow(1.0 - cosV, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
        vec3 r = reflect(V, N);
        r.y = sqrt(r.y * r.y + 0.004) + sigma;
        r = normalize(r);
        float boat = boatMirror(vW, r);
        vec3 sky = mix(skyMap(r, 3.0 + sigma * 12.0), vec3(0.07, 0.1, 0.09), boat);
        #ifdef SHORE
          vec4 mirror = shoreMirror(sky, vW, r);
          sky = mirror.rgb;
        #endif
        // vệt nắng: xác suất mặt sóng con nghiêng đúng hướng hắt nắng vào mắt
        vec3 h = normalize(uSunA - V);
        vec2 z = h.xz / h.y * mix(1.0, 0.5, smoothstep(4.0, 40.0, dist)) + g.xy; // ở xa nới ra cho có dải lấp lánh
        float glint = exp(-0.5 * dot(z, z) / var) / (6.2832 * var);
        float fh = 0.02 + 0.98 * pow(1.0 - max(dot(h, uSunA), 0.0), 5.0);
        vec3 sun = vec3(1.0, 0.93, 0.8) * min(glint * fh * 1.1, 6.0);
        #ifdef SHORE
          // nắng xiên bị ghềnh đá và cầu che bớt, không dàn trắng cả vịnh
          sun *= 0.12;
        #endif
        // nhìn xuyên xuống rạn thật; đường trong nước đủ dài hoặc ra rìa địa hình thì nước tự có màu
        vec3 body = scatter(0.0, V, 60.0);
        #ifdef SHORE
          // đọc bản mờ: đáy tụt bậc ở đầu kè, đừng để màu nước đổi thành một đường kẻ
          float path = (waterlineAt(vW.xz, 4.5).b + 0.05) / max(-V.y, 0.01);
        #else
          float path = bedDepth(vW.z) / max(-V.y, 0.01);
        #endif
        #ifdef SHORE
          // nước bến lẫn cát nên đục sớm hơn ngoài rạn
          path *= 2.3;
        #endif
        float deep = max(smoothstep(11.0, 24.0, path), smoothstep(60.0, 72.0, max(abs(vW.x), abs(vW.z))));
        #ifdef SHORE
          // sáng sớm và chiều muộn nắng xiên vào nước ít hơn: nước ngả xanh rêu thay vì xanh ngọc rực
          body *= mix(vec3(0.9, 0.5, 0.4), vec3(1.0), smoothstep(0.1, 0.5, uSunA.y));
        #endif
        vec3 glow = uWaterCol * (0.06 + 0.5 * max(dot(g.xy, normalize(uSunA.xz)), 0.0));
        vec3 color = sky * fres + sun + (body * deep + glow) * (1.0 - fres);
        float alpha = max(mix(fres, 1.0, deep), 0.45 * boat);
        color *= 1.0 - 0.45 * boat;
        #ifdef SHORE
          // chân kè, mạn thuyền tối xuống thành bóng soi méo theo sóng
          color *= 1.0 - 0.45 * mirror.w;
          alpha = max(alpha, 0.45 * mirror.w);
          float foam = 0.6 * shoreFoam(vW.xz);
          color = mix(color, vec3(0.72, 0.7, 0.66), foam);
          alpha = max(alpha, foam);
        #endif
        float haze = 1.0 - exp(-dist * 0.009);
        vec3 horizon = skyMap(normalize(vec3(V.x, 0.03, V.z)), 4.0);
        #ifdef SHORE
          // trong vịnh nhìn đâu cũng gần: chân trời gần mặt trời rất chói, đừng để nó phủ trắng nước
          horizon = min(horizon, vec3(0.5));
          haze *= smoothstep(30.0, 120.0, dist);
        #endif
        return vec4(mix(color, horizon, haze), alpha);
      }
      void main(){
        vec3 V = vW - cameraPosition;
        float dist = length(V);
        V /= dist;
        gl_FragColor = uCamY < 0.0 ? fromBelow(V, dist) : fromAbove(V, dist);
      }`,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.frustumCulled = false
  mesh.renderOrder = -5 // vẽ trước bọt và hạt lơ lửng
  return mesh
}

/** Mặt nước phủ kín bốn phía mà khung hình chỉ thấy một góc: bỏ các ô ngoài tầm nhìn. Gọi hàm trả về mỗi khung hình */
export function cullSurface(mesh: THREE.Mesh) {
  const widthSegments = Math.sqrt(mesh.geometry.attributes.position.count) - 1 // lưới vuông
  const blockOf = (triangle: number) => {
    const square = triangle >> 1
    return `${(square % widthSegments) >> 3},${Math.floor(square / widthSegments) >> 3}`
  }
  return cullTriangles(mesh, blockOf, WAVE_MARGIN)
}

/** Vòm nền: trời ở trên, nước vô tận ở dưới */
export function createBackdrop() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: waterUniforms,
    vertexShader: /* glsl */ `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vD;
      ${WATER_GLSL}
      ${SKY_GLSL}
      void main(){
        vec3 d = normalize(vD);
        // từ dưới ngước lên thì mặt nước luôn che kín, khỏi tô
        if (uCamY < 0.0 && d.y > 0.03) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
        // đứng trên nhìn xuống: nền là màu nước, không phải nửa dưới của ảnh trời
        bool water = uCamY < 0.0 || d.y < -0.01;
        gl_FragColor = vec4(water ? scatter(uCamY, d, d.y > 0.01 ? -min(uCamY, 0.0) / d.y : 200.0) : skyAt(d, 0.0), 1.0);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), material)
  mesh.frustumCulled = false
  mesh.renderOrder = 10 // vẽ sau mọi vật đặc, chỉ tô chỗ còn trống
  return mesh
}
