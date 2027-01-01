// Hạt dưới nước: phù du (MarineSnow), bong bóng (Bubbles), bụi cát (Silt).
// Mỗi loại một draw call instanced. Chuyển động tính hết trong vertex shader, CPU chỉ ghi dữ liệu lúc emit().
import { createProgram, bindTexture } from './gl.js';
import { WATER_GLSL, setWaterUniforms } from './water.js';

const DEPTH_UNIT = 5; // tránh ô 4 của vân sáng

// ---------- GLSL dùng chung ----------
// Ánh sáng tính theo đỉnh: hạt nhỏ nên đủ mịn, rẻ hơn nhiều so với tính từng điểm ảnh.
const VERT_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
${WATER_GLSL}
uniform mat4 pView, pProj;
uniform vec2 pRes;
uniform float pTime;
const vec2 CORNERS[4] = vec2[4](vec2(-1,-1), vec2(1,-1), vec2(-1,1), vec2(1,1));

// Số ngẫu nhiên từ số nguyên (pcg4d)
vec4 rnd(uint a, uint b) {
  uvec4 v = uvec4(a, b, a ^ 0x9e3779b9u, b + 17u) * 1664525u + 1013904223u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  v ^= v >> 16u;
  v.x += v.y * v.w; v.y += v.z * v.x; v.z += v.x * v.y; v.w += v.y * v.z;
  return vec4(v >> 8u) / 16777216.0;
}
// Hạt nhỏ tán xạ mạnh về phía trước: nhìn ngược nắng hoặc ngược đèn thì sáng lên
float phase(float c, float g) {
  float g2 = g * g;
  return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * c, 1.5);
}
vec3 waterGlow(vec3 dir) { // màu nước khi nhìn hút theo một hướng
  return waterInscatter(dir, dir.y > 0.02 ? min(30.0, max(-uEye.y, 0.0) / dir.y) : 30.0);
}
vec3 spotLit(int i, vec3 p, vec3 toEye) {
  vec3 L, c = spotAt(i, p, L);
  c /= 1.0 + 0.025 * max(c.r, max(c.g, c.b)); // hạt sát đèn không cháy trắng
  return c * mix(1.0, phase(dot(-L, toEye), 0.35), 0.5) * 0.3183;
}
vec3 lightAt(vec3 p) {
  vec3 toEye = normalize(uEye - p);
  float ph = mix(1.0, phase(dot(-uSunDir, toEye), 0.55), 0.6);
  vec3 c = sunAt(p) * ph * 0.3183 + uAmbient * depthLight(p.y) * 0.8;
  for (int i = 0; i < uSpotCount; i++) c += spotLit(i, p, toEye);
  return c;
}
void hide() { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }
`;

const FRAG_HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
uniform sampler2D pDepth;
uniform vec2 pNearFar;
out vec4 outColor;
// Khoảng trống (mét) từ hạt tới vật đặc phía sau; âm là bị che
float gapBehind(float viewZ) {
  float z = texelFetch(pDepth, ivec2(gl_FragCoord.xy), 0).r * 2.0 - 1.0;
  float n = pNearFar.x, f = pNearFar.y;
  return 2.0 * n * f / (f + n - z * (f - n)) - viewZ;
}
float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + 1.0), f.x), f.y);
}
`;

// ---------- Khung chung ----------
class ParticlePass {
  constructor(renderer, vert, frag) {
    this.sources = [VERT_HEAD + vert, FRAG_HEAD + frag];
    this.time = 0;
    this.visible = true;
    this.shader = null;
    this.vao = null;
    renderer?.addPass(this);
  }

  update(dt) { this.time += dt; }
  instanceCount() { return 0; }
  setup() {}
  setUniforms() {}
  upload() {}

  render(ctx) {
    const count = this.visible ? this.instanceCount() : 0;
    if (!count) return;
    const { gl, camera } = ctx;
    if (!this.shader) {
      this.shader = createProgram(gl, this.sources[0], this.sources[1]);
      this.vao = gl.createVertexArray();
      gl.bindVertexArray(this.vao);
      this.setup(gl);
    }
    const u = this.shader.uniforms;
    gl.useProgram(this.shader.program);
    gl.bindVertexArray(this.vao);
    this.upload(gl);
    setWaterUniforms(gl, u, ctx);
    gl.uniformMatrix4fv(u.pView, false, camera.view);
    gl.uniformMatrix4fv(u.pProj, false, camera.projection);
    gl.uniform2f(u.pRes, ctx.width, ctx.height);
    gl.uniform2f(u.pNearFar, camera.near, camera.far);
    gl.uniform1f(u.pTime, this.time);
    bindTexture(gl, DEPTH_UNIT, ctx.depthTexture, u.pDepth);
    this.setUniforms(gl, u, ctx);

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // màu đã nhân alpha
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);

    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindVertexArray(null);
    bindTexture(gl, DEPTH_UNIT, null); // không giữ depth, tránh vừa đọc vừa ghi ở khung sau
    gl.activeTexture(gl.TEXTURE0);
  }

  /** Trình duyệt vừa khôi phục WebGL: tài nguyên cũ đã mất, lần vẽ tới tự tạo lại. */
  restore() { this.shader = null; }

  dispose(gl) {
    if (!this.shader) return;
    gl.deleteProgram(this.shader.program);
    gl.deleteVertexArray(this.vao);
    if (this.buffer) gl.deleteBuffer(this.buffer);
    this.shader = null;
  }
}

/** Hạt phát ra theo lệnh: bộ đệm vòng, mỗi hạt 8 số [x, y, z, lúc sinh | cỡ, mầm, a, b]. */
class EmitterPass extends ParticlePass {
  constructor(renderer, vert, frag, max, maxLife) {
    super(renderer, vert, frag);
    this.max = max;
    this.maxLife = maxLife;
    this.data = new Float32Array(max * 8).fill(-1e6);
    this.next = 0;
    this.used = 0;
    this.lastBirth = -Infinity;
    this.dirty = [this.max, -1]; // đoạn vừa đổi: đầu, cuối
  }

  write(x, y, z, birth, size, a, b) {
    const i = this.next;
    this.data.set([x, y, z, birth, size, Math.random(), a, b], i * 8);
    this.dirty = [Math.min(this.dirty[0], i), Math.max(this.dirty[1], i)];
    this.next = (i + 1) % this.max;
    this.used = Math.max(this.used, i + 1);
    this.lastBirth = Math.max(this.lastBirth, birth);
  }

  instanceCount() { return this.time - this.lastBirth > this.maxLife ? 0 : this.used; }

  setup(gl) {
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, i * 16);
      gl.vertexAttribDivisor(i, 1);
    }
  }

  /** Chỉ gửi đoạn vừa đổi lên card đồ họa. */
  upload(gl) {
    const [lo, hi] = this.dirty;
    if (hi < 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, lo * 32, this.data, lo * 8, (hi - lo + 1) * 8);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.dirty = [this.max, -1];
  }
}

const EMIT_ATTRIBUTES = `
layout(location = 0) in vec4 aBirth; // xyz, lúc sinh
layout(location = 1) in vec4 aInfo;  // cỡ, mầm, a, b
`;

// ---------- Phù du ----------
const SNOW_VERT = `
uniform vec3 pDrift;
uniform float pAmount;
out vec2 vUv;
flat out vec4 vColor;
flat out vec4 vShape; // mầm, độ nét, loại, sâu theo trục nhìn

void main() {
  uint id = uint(gl_InstanceID);
  vec4 a = rnd(id, 1u), b = rnd(id, 2u), c = rnd(id, 3u);
  // Hai lớp hộp lồng nhau: lớp gần dày cho cảm giác sâu, lớp xa phủ rộng
  float box = b.w < 0.55 ? 5.0 : 17.0;
  vec3 rel = mod(a.xyz * box + pDrift - uEye, box) - box * 0.5;
  // Nước xoáy nhẹ: hạt ở gần nhau đung đưa cùng nhau
  vec3 w = uEye + rel;
  vec3 k = w * 0.55;
  rel += vec3(sin(pTime * 0.37 + k.y * 1.7 + k.z), 0.6 * sin(pTime * 0.29 + k.x * 1.3), cos(pTime * 0.33 + k.x + k.y * 1.1)) * 0.07
       + (b.xyz - 0.5) * 0.03 * sin(pTime * (0.5 + c.x) + c.y * 6.28);
  w = uEye + rel;
  vec4 v = pView * vec4(w, 1.0);
  float z = -v.z, dist = length(rel);
  if (w.y > -0.02 || z < 0.06) { hide(); return; }

  // Loại: bụi mịn (đa số), bông xốp méo mó, sợi mảnh
  float kind = c.z < 0.86 ? 0.0 : (c.z < 0.965 ? 1.0 : 2.0);
  float size = kind == 0.0 ? mix(0.0009, 0.0024, c.w * c.w * c.w)
             : kind == 1.0 ? mix(0.0017, 0.0050, c.w * c.w) : mix(0.004, 0.011, c.w);

  // Ống kính lấy nét ở khoảng 2,5 m: hạt sát mắt nhòe thành đốm mờ
  float r = size * pProj[1][1] * pRes.y * 0.5 / z;
  float blur = pRes.y * 0.0042 * abs(1.0 / z - 0.4);
  float R = sqrt(r * r + blur * blur + 0.55);
  float cover = pow(r / R, 1.15); // nhỏ hơn một điểm ảnh thì mờ đi chứ không nhấp nháy

  float fade = smoothstep(0.15, 0.8, dist) * (1.0 - smoothstep(box * 0.32, box * 0.5, dist)) * smoothstep(0.02, 0.25, -w.y);
  // Tấm mỏng lật qua lật lại nên lóe sáng rồi tắt
  float flip = 0.55 + 0.45 * sin(pTime * (0.4 + 1.6 * b.x) + b.y * 6.28);
  float bright = mix(0.35, 1.5, b.z * b.z) * mix(1.0, flip * 1.3, 0.55);
  float alpha = cover * fade * bright * (kind == 0.0 ? 0.62 : 0.42) * pAmount;
  if (alpha < 0.003) { hide(); return; }

  vec2 q = CORNERS[gl_VertexID];
  vUv = q;
  float ang = c.y * 6.28 + 0.25 * sin(pTime * 0.3 + c.x * 6.28);
  q.y *= kind == 2.0 ? mix(0.16, 1.0, min(blur / R, 1.0)) : mix(0.6, 1.0, a.w);
  q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * q;
  gl_Position = pProj * v;
  gl_Position.xy += q * (R + 0.7) / pRes * 2.0 * gl_Position.w;

  vec3 albedo = mix(vec3(0.80, 0.84, 0.78), vec3(0.95, 0.86, 0.68), a.w * a.w);
  vColor = vec4(applyWater(lightAt(w) * albedo * 1.7, w), min(alpha, 0.9));
  vShape = vec4(c.x * 91.0 + 3.0, smoothstep(3.0, 9.0, r) * (1.0 - smoothstep(0.3, 0.8, blur / R)), kind, z);
}`;

const SNOW_FRAG = `
in vec2 vUv;
flat in vec4 vColor;
flat in vec4 vShape;
void main() {
  float d = length(vUv);
  float soft = exp(-3.2 * d * d) * smoothstep(1.0, 0.75, d);
  float a = soft;
  if (vShape.y > 0.01) { // đủ lớn mới tính hình xốp
    vec2 p = vUv * 1.5;
    if (vShape.z > 1.5) p.y += 0.5 * sin(p.x * 2.5 + vShape.x);
    float n = noise(p * 1.6 + vShape.x) * 0.65 + noise(p * 4.1 - vShape.x) * 0.35;
    float flake = smoothstep(0.95, 0.35, d + (n - 0.5) * 1.5) * (0.45 + 0.9 * n) * smoothstep(1.0, 0.8, d);
    a = mix(soft, flake, vShape.y);
  }
  a *= vColor.a * clamp(gapBehind(vShape.w) * 25.0 + 0.5, 0.0, 1.0);
  if (a < 0.002) discard;
  outColor = vec4(vColor.rgb * a, a);
}`;

/** Hạt phù du lơ lửng quanh camera. count mặc định: 1.500 trên điện thoại, 6.000 trên máy tính. */
export class MarineSnow extends ParticlePass {
  constructor(renderer, { count, current = [0.05, -0.012, 0.025], amount = 1 } = {}) {
    super(renderer, SNOW_VERT, SNOW_FRAG);
    this.count = count ?? (globalThis.matchMedia?.('(pointer: coarse)').matches ? 1500 : 6000);
    this.current = [...current]; // dòng chảy, m/s
    this.amount = amount; // độ đục: 0 trong vắt, 1 bình thường, 2 đục
    this.drift = [0, 0, 0];
  }

  instanceCount() { return this.amount > 0 ? this.count : 0; }

  update(dt) {
    super.update(dt);
    // 85 = bội chung của hai cỡ hộp (5 và 17): quấn lại không giật, số luôn nhỏ nên không mất độ chính xác
    for (let i = 0; i < 3; i++) this.drift[i] = (this.drift[i] + this.current[i] * dt) % 85;
  }

  setUniforms(gl, u) {
    gl.uniform3fv(u.pDrift, this.drift);
    gl.uniform1f(u.pAmount, this.amount);
  }
}

// ---------- Bong bóng ----------
const BUBBLE_VERT = EMIT_ATTRIBUTES + `
out vec2 vUv;
flat out vec4 vInfo;  // mầm, độ dẹt, vỡ 0..1, sâu theo trục nhìn
flat out vec3 vSoft;  // bán kính (m), mờ dần, cỡ theo điểm ảnh
flat out vec3 vUp, vSide, vDown, vSun, vSpot, vSpotL;

void main() {
  float age = pTime - aBirth.w;
  if (age < 0.0 || age > 45.0) { hide(); return; }
  float seed = aInfo.y, r0 = aInfo.x;
  float s1 = fract(seed * 17.13), s3 = fract(seed * 413.9);

  // Bong bóng lớn nổi nhanh hơn
  float speed = mix(0.20, 0.42, smoothstep(0.001, 0.014, r0)) * (0.85 + 0.3 * s3);
  float y = aBirth.y + speed * (age - 0.25 * (1.0 - exp(-4.0 * age)));
  float pop = clamp(y / speed / 0.35, 0.0, 1.0); // chạm mặt nước thì vỡ trong 0,35 giây
  if (pop >= 1.0) { hide(); return; }
  y = min(y, -0.004);

  // Nở ra khi áp suất giảm: thể tích tỉ lệ nghịch với (10 m + độ sâu)
  float r = r0 * pow((10.0 - aBirth.y) / (10.0 - y), 0.3333) * (0.55 + 0.45 * smoothstep(0.0, 0.25, age));
  float big = smoothstep(0.006, 0.016, r);

  float grow = 1.0 - exp(-1.2 * age);
  float ph = age * mix(9.0, 5.0, big) + seed * 6.283;
  vec3 w = vec3(aBirth.x, y, aBirth.z);
  w.xz += vec2(cos(ph), sin(ph * (0.8 + 0.4 * s1))) * mix(0.006, 0.022, smoothstep(0.001, 0.008, r)) * grow; // xoắn ốc
  w.xz += aInfo.zw * 0.35 * (1.0 - exp(-2.5 * age));                                  // đà lúc phun ra
  w.xz += vec2(sin(age * 0.7 + y * 1.5), cos(age * 0.6 + y * 1.2)) * 0.05 * grow;     // cả chùm lượn theo nước

  vec4 v = pView * vec4(w, 1.0);
  float z = -v.z;
  if (z < 0.08) { hide(); return; }
  float px = r * pProj[1][1] * pRes.y * 0.5 / z;
  float drawn = max(px, 1.1);

  vec2 q = CORNERS[gl_VertexID];
  vUv = q * 1.15;
  if (pop > 0.0) { // vỡ: vòng gợn nằm ngang trên mặt nước
    w.xz += q * r * (1.2 + 3.0 * pop);
    gl_Position = pProj * pView * vec4(w, 1.0);
  } else {
    float flatness = mix(1.0, mix(0.62, 0.9, abs(pView[1][2])), big); // nhìn ngang thì dẹt, nhìn từ dưới lên thì tròn
    float tilt = 0.35 * big * sin(ph * 1.1 + 1.0);
    vec2 o = vUv * vec2(mix(1.0, 1.18, big), flatness);
    o = mat2(cos(tilt), sin(tilt), -sin(tilt), cos(tilt)) * o;
    gl_Position = pProj * v;
    gl_Position.xy += o * drawn / pRes * 2.0 * gl_Position.w;
  }

  vec3 toEye = normalize(uEye - w);
  vec3 T = waterTransmit(waterPath(w)), S = applyWater(vec3(0.0), w);
  vec3 sun = uSunColor * depthLight(y);
  // Nhìn lên thấy trời qua mặt nước nên rất sáng; nhìn ngang là màu nước; nhìn xuống thì tối
  vec3 side = waterGlow(normalize(vec3(-toEye.x, 0.0, -toEye.z) + 1e-4));
  vUp = (waterGlow(vec3(0.0, 1.0, 0.0)) * 1.3 + side * 0.5 + sun * 0.28) * T + S;
  vSide = side * T + S;
  vDown = waterGlow(vec3(0.0, -1.0, 0.0)) * T + S;
  vSun = sun * T;
  vSpot = vec3(0.0); vSpotL = vec3(0.0, 0.0, 1.0);
  for (int i = 0; i < uSpotCount; i++) {
    vec3 L, c = spotAt(i, w, L) * T;
    if (c.g > vSpot.g) { vSpot = c; vSpotL = mat3(pView) * L; }
  }
  vInfo = vec4(seed, big, pop, z);
  vSoft = vec3(r, smoothstep(0.10, 0.4, z) * pow(px / drawn, 1.3) * (1.0 - smoothstep(20.0, 30.0, z)), drawn);
}`;

const BUBBLE_FRAG = `
uniform mat3 pCamera; // view sang world
uniform vec3 pSunDir;
uniform float pClock;
in vec2 vUv;
flat in vec4 vInfo;
flat in vec3 vSoft;
flat in vec3 vUp, vSide, vDown, vSun, vSpot, vSpotL;

vec3 env(vec3 d) {
  return mix(mix(vSide, vDown, smoothstep(0.0, -0.8, d.y)), vUp, smoothstep(0.15, 0.95, d.y));
}
void main() {
  float gap = clamp(gapBehind(vInfo.w) / max(vSoft.x, 0.004) + 1.0, 0.0, 1.0);
  if (gap <= 0.0) discard;
  if (vInfo.z > 0.0) {
    float d = length(vUv / 1.15);
    float ring = smoothstep(0.16, 0.0, abs(d - 0.8)) + 0.4 * smoothstep(0.1, 0.0, abs(d - 0.5));
    float a = ring * (1.0 - vInfo.z) * 0.45 * vSoft.y * gap;
    outColor = vec4(vUp * 1.3 * a, a * 0.6);
    return;
  }
  // Viền méo nhẹ, bong bóng lớn rung như thạch và phẳng đáy như cái nấm
  float th = atan(vUv.y, vUv.x), t = pClock * 7.0 + vInfo.x * 50.0;
  float wob = 0.035 * sin(3.0 * th + t) + 0.025 * sin(5.0 * th - t * 1.4) + 0.05 * sin(2.0 * th + t * 0.6);
  float d = length(vec2(vUv.x, vUv.y < 0.0 ? vUv.y * (1.0 + 0.3 * vInfo.y) : vUv.y)) / (1.0 + wob * vInfo.y);
  float aa = 1.3 / vSoft.z;
  float inside = smoothstep(1.0 + aa * 0.5, 1.0 - aa, d);
  if (inside <= 0.0) discard;
  d = min(d, 0.999);

  vec2 radial = normalize(vUv + 1e-5);
  vec3 n = vec3(radial * d, sqrt(1.0 - d * d));
  vec3 R = pCamera * reflect(vec3(0.0, 0.0, -1.0), n);
  // Khí trong nước: quá góc tới hạn (sin > 0,75) thì phản xạ toàn phần, thành vành sáng như gương
  float total = smoothstep(0.66, 0.80, d);
  float fres = mix(0.03 + 0.35 * pow(d, 6.0), 0.92, total);
  // Phần giữa bẻ tia ra ngoài: thấy cảnh thu nhỏ, méo mạnh gần vành
  float bend = 2.0 * (asin(min(d * 1.333, 1.0)) - asin(d));
  vec3 thru = pCamera * vec3(radial * sin(bend), -cos(bend));
  float warp = smoothstep(0.25, 0.75, d) * 0.55 + 0.05;
  vec3 col = env(R) * fres + env(thru) * warp * (1.0 - fres);
  float a = fres + warp * (1.0 - fres);
  col *= 1.0 - 0.45 * smoothstep(0.90, 1.0, d); // mép ngoài cùng sẫm lại cho rõ hình cầu

  float hot = pow(max(dot(R, pSunDir), 0.0), 90.0) * 2.2;
  float focus = pow(max(dot(pCamera * n, -pSunDir), 0.0), 7.0) * 0.30 * smoothstep(0.98, 0.7, d); // nắng tụ ở vách đối diện
  col += vSun * (hot + focus);
  vec3 h = normalize(vSpotL + vec3(0.0, 0.0, 1.0));
  col += vSpot * (pow(max(dot(n, h), 0.0), 350.0) * 2.0 + 0.03 * total);

  float k = inside * gap * vSoft.y;
  outColor = vec4(max(col, 0.0) * k, min(a, 1.0) * k);
}`;

const randomNormal = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2832 * Math.random());

/** Bong bóng. emit(position, count, { spread, size, over, direction }) */
export class Bubbles extends EmitterPass {
  constructor(renderer, { max = 600 } = {}) {
    super(renderer, BUBBLE_VERT, BUBBLE_FRAG, max, 46);
    this.cameraAxes = new Float32Array(9);
  }

  /** size: bán kính giữa (m). over: phun trong bao nhiêu giây. direction: đà đẩy ngang lúc đầu (m/s). */
  emit(position, count = 12, { spread = 0.05, size = 0.0035, over = 0.5, direction = [0, 0, 0] } = {}) {
    const s = () => randomNormal() * spread * 0.6;
    for (let i = 0; i < count; i++) {
      // Cỡ lệch hẳn về phía nhỏ: rất nhiều bọt li ti, vài bong bóng to
      const r = Math.min(0.03, size * Math.exp(randomNormal() * 0.75));
      this.write(position[0] + s(), position[1] + s() * 0.6, position[2] + s(),
        this.time + Math.random() ** 1.5 * over, r, direction[0] + s() * 4, direction[2] + s() * 4);
    }
  }

  setUniforms(gl, u, ctx) {
    const w = ctx.camera.world;
    for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) this.cameraAxes[c * 3 + r] = w[c * 4 + r];
    gl.uniformMatrix3fv(u.pCamera, false, this.cameraAxes);
    gl.uniform3fv(u.pSunDir, ctx.sunDirection);
    gl.uniform1f(u.pClock, this.time);
  }
}

// ---------- Bụi cát ----------
const SILT_VERT = EMIT_ATTRIBUTES + `
out vec2 vUv;
flat out vec4 vColor;
flat out vec4 vInfo; // mầm, 1 = hạt cát cứng, sâu, tuổi
out float vUp;
void main() {
  float age = pTime - aBirth.w, seed = aInfo.y, force = aInfo.x;
  float s1 = fract(seed * 17.13), s2 = fract(seed * 91.7), s3 = fract(seed * 413.9);
  bool grain = s3 < 0.35;
  float life = grain ? 1.6 + 1.6 * s1 : mix(4.0, 8.0, s1);
  if (age < 0.0 || age > life) { hide(); return; }
  float t = age / life, r, alpha;
  vec3 w = aBirth.xyz;
  if (grain) { // hạt cát văng lên rồi rơi xuống lại
    w.xz += aInfo.zw * force * 1.3 * (1.0 - exp(-3.0 * age));
    w.y += (0.10 + 0.55 * s2) * force * (1.0 - exp(-3.5 * age)) - 0.16 * age;
    r = mix(0.0018, 0.0045, s1);
    alpha = 0.75 * smoothstep(0.0, 0.05, age) * smoothstep(1.0, 0.8, t);
  } else { // cụm bụi: bung nhanh ra vành ngoài, cuộn lên, nở rồi loãng
    float burst = 1.0 - exp(-1.9 * age);
    w.xz += aInfo.zw * force * (0.9 * burst + 0.03 * age);
    w.xz += vec2(sin(age * 0.8 + seed * 40.0), cos(age * 0.7 + seed * 70.0)) * 0.05 * burst;
    w.y += force * (0.03 + 0.55 * s2 * s2) * (1.0 - exp(-1.2 * age)) + 0.03;
    r = force * (0.05 + mix(0.16, 0.34, s1) * (1.0 - exp(-1.3 * age))) + 0.025 * age;
    alpha = mix(0.35, 0.7, fract(seed * 7.7)) * smoothstep(0.0, 0.18, age) * pow(1.0 - t, 1.6);
  }
  vec4 v = pView * vec4(w, 1.0);
  float z = -v.z;
  if (z < 0.1 || w.y > -0.01) { hide(); return; }
  float px = r * pProj[1][1] * pRes.y * 0.5 / z, drawn = max(px, 1.0);
  alpha *= smoothstep(0.1, grain ? 0.4 : 0.9, z) * pow(px / drawn, 1.3);
  vec2 q = CORNERS[gl_VertexID];
  vUv = q;
  float ang = seed * 50.0 + (s2 - 0.5) * 0.8 * (1.0 - exp(-0.5 * age));
  q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * q;
  vUp = q.y;
  gl_Position = pProj * v;
  gl_Position.xy += q * drawn / pRes * 2.0 * gl_Position.w;
  vec3 albedo = mix(vec3(0.62, 0.52, 0.38), vec3(0.78, 0.69, 0.53), s1);
  vColor = vec4(applyWater(lightAt(w) * albedo, w), alpha);
  vInfo = vec4(seed * 57.0, grain ? 1.0 : 0.0, z, age);
}`;

const SILT_FRAG = `
in vec2 vUv;
flat in vec4 vColor;
flat in vec4 vInfo;
in float vUp;
void main() {
  float d = length(vUv);
  if (d >= 1.0) discard;
  float gap = gapBehind(vInfo.z), a;
  vec3 col = vColor.rgb;
  if (vInfo.y > 0.5) {
    a = smoothstep(1.0, 0.4, d) * clamp(gap * 60.0 + 1.0, 0.0, 1.0);
  } else {
    // Khói cuộn: hai lớp nhiễu, lớp này bẻ cong lớp kia
    vec2 p = vUv * 1.7 + vInfo.x;
    float n1 = noise(p + vInfo.w * 0.10);
    float n2 = noise(p * 2.3 + n1 * 1.6 - vInfo.w * 0.07);
    float n = n1 * 0.6 + n2 * 0.4;
    float body = 1.0 - d * d;
    a = body * body * smoothstep(0.22, 0.85, n + 0.25 * body) * clamp(gap / 0.22, 0.0, 1.0);
    col *= 0.42 + 0.75 * n + 0.28 * vUp; // mặt trên hứng nắng, mặt dưới khuất
  }
  a *= vColor.a;
  if (a < 0.002) discard;
  outColor = vec4(col * a, a);
}`;

/** Bụi cát bốc lên khi chạm đáy. emit(position, count, { force, spread }) */
export class Silt extends EmitterPass {
  constructor(renderer, { max = 300 } = {}) { super(renderer, SILT_VERT, SILT_FRAG, max, 8.5); }

  /** force: 1 là chạm chân, 2 là rơi mạnh, 0.4 là quạt tay. */
  emit(position, count = 30, { force = 1, spread = 0.08 } = {}) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.2832, s = 0.15 + 0.45 * Math.random(), o = spread * Math.random();
      this.write(position[0] + Math.cos(a) * o, position[1], position[2] + Math.sin(a) * o,
        this.time + Math.random() * 0.15, force, Math.cos(a) * s, Math.sin(a) * s);
    }
  }
}
