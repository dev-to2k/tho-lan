// Nén texture ngay trên card đồ họa: ảnh RGBA8 -> shader nén từng khối 4x4 -> buffer -> texture nén. Không đọc về CPU.
// Máy tính dùng BC1/BC3/BC5, điện thoại dùng ETC2/EAC. Ít bộ nhớ hơn 4 đến 8 lần so với RGBA8.
import { finishProgram, startProgram } from './gl.js';

const UNIT = 8; // trùng unit nạp texture của gl.js

const VERT = `#version 300 es
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;

// Thu nhỏ một nửa. Texture sRGB được card tự giải ra linear trước khi trộn.
const MIP = `#version 300 es
precision highp float;
uniform highp sampler2D uSource;
in vec2 vUv;
out vec4 color;
void main() { color = texture(uSource, vUv); }`;

const ENCODE = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uSource;
uniform ivec2 uBlocks; // số khối ngang, dọc
uniform bool uSrgb;
out uvec4 block;

vec4 px[16]; // 0..255, theo hàng
float chan[16];

void load(ivec2 b) {
  ivec2 top = textureSize(uSource, 0) - 1;
  for (int i = 0; i < 16; i++) {
    vec4 c = texelFetch(uSource, min(b * 4 + ivec2(i & 3, i >> 2), top), 0);
    if (uSrgb) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c.rgb));
    #ifdef NORMAL
      vec3 n = c.xyz * 2.0 - 1.0;
      c.xy = n.xy / max(length(n), 1e-3) * 0.5 + 0.5;
      px[i] = c * 255.0;
    #else
      px[i] = floor(c * 255.0 + 0.5);
    #endif
  }
}

#ifdef BC
vec3 from565(vec3 q) {
  ivec3 e = ivec3(q);
  return vec3((e.r << 3) | (e.r >> 2), (e.g << 2) | (e.g >> 4), (e.b << 3) | (e.b >> 2));
}
const vec3 MAX565 = vec3(31.0, 63.0, 31.0);
vec3 to565(vec3 c) { return floor(clamp(c / 255.0, 0.0, 1.0) * MAX565 + 0.5); }

// Bốn màu nằm đều trên một đoạn thẳng nên chỉ cần chiếu rồi làm tròn
float stepOf(vec3 c, vec3 a, vec3 d, float inv) { return clamp(floor(dot(c - a, d) * inv + 0.5), 0.0, 3.0); }
float scale3(vec3 d) { return 3.0 / max(dot(d, d), 1e-4); }

float errorOf(vec3 qa, vec3 qb) {
  vec3 a = from565(qa), d = from565(qb) - a;
  float inv = scale3(d), sum = 0.0;
  for (int i = 0; i < 16; i++) {
    vec3 e = px[i].rgb - a - d * (stepOf(px[i].rgb, a, d, inv) / 3.0);
    sum += dot(e, e);
  }
  return sum;
}

uvec2 encodeColor() {
  vec3 mean = vec3(0.0);
  for (int i = 0; i < 16; i++) mean += px[i].rgb / 16.0;
  mat3 cov = mat3(0.0);
  for (int i = 0; i < 16; i++) { vec3 d = px[i].rgb - mean; cov += outerProduct(d, d); }
  // Trục chính: bắt đầu từ cột lớn nhất rồi lặp lũy thừa
  vec3 axis = cov[0][0] > cov[1][1] ? (cov[0][0] > cov[2][2] ? cov[0] : cov[2]) : (cov[1][1] > cov[2][2] ? cov[1] : cov[2]);
  for (int k = 0; k < 6; k++) { axis = cov * axis; axis /= max(max(abs(axis.x), max(abs(axis.y), abs(axis.z))), 1e-6); }
  axis /= max(length(axis), 1e-6);
  float lo = 0.0, hi = 0.0;
  for (int i = 0; i < 16; i++) { float t = dot(px[i].rgb - mean, axis); lo = min(lo, t); hi = max(hi, t); }
  vec3 qa = to565(mean + axis * hi), qb = to565(mean + axis * lo);
  float best = errorOf(qa, qb);

  // Tinh chỉnh bình phương tối thiểu: giữ cách chia nhóm, tìm lại hai đầu mút
  vec3 a = from565(qa), d = from565(qb) - a, ra = vec3(0.0), rb = vec3(0.0);
  float inv = scale3(d), aa = 0.0, ab = 0.0, bb = 0.0;
  for (int i = 0; i < 16; i++) {
    float t = stepOf(px[i].rgb, a, d, inv) / 3.0, s = 1.0 - t;
    aa += s * s; ab += s * t; bb += t * t;
    ra += s * px[i].rgb; rb += t * px[i].rgb;
  }
  float det = aa * bb - ab * ab;
  if (det > 1e-3) {
    vec3 na = to565((ra * bb - rb * ab) / det), nb = to565((rb * aa - ra * ab) / det);
    float e = errorOf(na, nb);
    if (e < best) { best = e; qa = na; qb = nb; }
  }
  // Nhích từng kênh một nấc, bù cho bước làm tròn 5-6-5
  for (int k = 0; k < 12; k++) {
    vec3 move = vec3(0.0);
    move[(k >> 1) % 3] = (k & 1) == 0 ? 1.0 : -1.0;
    vec3 na = k < 6 ? clamp(qa + move, vec3(0.0), MAX565) : qa, nb = k < 6 ? qb : clamp(qb + move, vec3(0.0), MAX565);
    float e = errorOf(na, nb);
    if (e < best) { best = e; qa = na; qb = nb; }
  }

  uvec3 ua = uvec3(qa), ub = uvec3(qb);
  uint ca = ua.r << 11 | ua.g << 5 | ua.b, cb = ub.r << 11 | ub.g << 5 | ub.b, bits = 0u;
  if (ca == cb) return uvec2(ca | cb << 16, 0u);
  a = from565(qa); d = from565(qb) - a; inv = scale3(d);
  for (int i = 0; i < 16; i++) {
    int t = int(stepOf(px[i].rgb, a, d, inv));
    bits |= (t == 0 ? 0u : t == 3 ? 1u : uint(t + 1)) << (2 * i);
  }
  // Đầu lớn hơn phải đứng trước, nếu không card hiểu là kiểu 3 màu
  return ca > cb ? uvec2(ca | cb << 16, bits) : uvec2(cb | ca << 16, bits ^ 0x55555555u);
}

// Một kênh: 8 mức giữa hai đầu mút (alpha của BC3, mỗi kênh của BC5)
uvec2 encodeChannel() {
  float lo = 255.0, hi = 0.0;
  for (int i = 0; i < 16; i++) { lo = min(lo, chan[i]); hi = max(hi, chan[i]); }
  lo = floor(lo + 0.5); hi = floor(hi + 0.5);
  if (hi <= lo) return uvec2(uint(hi) | uint(lo) << 8, 0u);
  uvec2 r = uvec2(uint(hi) | uint(lo) << 8, 0u);
  for (int i = 0; i < 16; i++) {
    int t = int(clamp(floor((hi - chan[i]) / (hi - lo) * 7.0 + 0.5), 0.0, 7.0));
    uint v = t == 0 ? 0u : t == 7 ? 1u : uint(t + 1);
    int at = 16 + 3 * i;
    if (at < 32) r.x |= v << at; else r.y |= v << (at - 32);
    if (at == 31) r.y |= v >> 1;
  }
  return r;
}

#else
// Khối ETC viết theo thứ tự byte lớn trước
uint swap(uint v) { return v << 24 | (v & 0xff00u) << 8 | (v >> 8 & 0xff00u) | v >> 24; }

const vec2 TABLE[8] = vec2[8](vec2(2, 8), vec2(5, 17), vec2(9, 29), vec2(13, 42), vec2(18, 60), vec2(24, 80), vec2(33, 106), vec2(47, 183));

// Nửa khối: flip 0 chia trái/phải, flip 1 chia trên/dưới
int halfIndex(int flip, int part, int k) {
  return flip == 0 ? (k >> 1) * 4 + (k & 1) + part * 2 : k + part * 8;
}
float modifier(vec3 c, vec3 base, vec2 t) {
  float s = dot(c - base, vec3(1.0 / 3.0)), m = abs(s) > (t.x + t.y) * 0.5 ? t.y : t.x;
  return s < 0.0 ? -m : m;
}
vec2 tryBase(int flip, int part, vec3 base) { // trả (lỗi, số bảng)
  vec2 best = vec2(1e9, 0.0);
  for (int t = 0; t < 8; t++) {
    float sum = 0.0;
    for (int k = 0; k < 8; k++) {
      vec3 c = px[halfIndex(flip, part, k)].rgb;
      vec3 e = c - clamp(base + modifier(c, base, TABLE[t]), 0.0, 255.0);
      sum += dot(e, e);
    }
    if (sum < best.x) best = vec2(sum, float(t));
  }
  return best;
}
vec3 expand4(vec3 q) { return q * 17.0; }
vec3 expand5(vec3 q) { return q * 8.0 + floor(q / 4.0); }

// Màu gốc hợp nhất khi đã biết bảng: trung bình sau khi trừ độ sáng từng điểm
vec3 refine(int flip, int part, vec3 base, float table) {
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 8; k++) { vec3 c = px[halfIndex(flip, part, k)].rgb; sum += c - modifier(c, base, TABLE[int(table)]); }
  return sum / 8.0;
}

vec3 round5(vec3 c) { return floor(clamp(c, 0.0, 255.0) * 31.0 / 255.0 + 0.5); }
vec3 round4(vec3 c) { return floor(clamp(c, 0.0, 255.0) / 17.0 + 0.5); }

uvec2 encodeColor() {
  float best = 1e9, diff = 0.0;
  int flip = 0;
  vec3 q0, q1;
  vec2 tables;
  for (int f = 0; f < 2; f++) {
    vec3 m0 = vec3(0.0), m1 = vec3(0.0);
    for (int k = 0; k < 8; k++) { m0 += px[halfIndex(f, 0, k)].rgb / 8.0; m1 += px[halfIndex(f, 1, k)].rgb / 8.0; }
    for (int pass = 0; pass < 2; pass++) { // lượt hai dùng màu gốc đã tinh chỉnh
      vec3 a = round5(m0), b = a + clamp(round5(m1) - a, -4.0, 3.0);
      vec2 ea = tryBase(f, 0, expand5(a)), eb = tryBase(f, 1, expand5(b));
      if (ea.x + eb.x < best) { best = ea.x + eb.x; diff = 1.0; flip = f; q0 = a; q1 = b; tables = vec2(ea.y, eb.y); }
      vec3 c = round4(m0), d = round4(m1);
      vec2 ec = tryBase(f, 0, expand4(c)), ed = tryBase(f, 1, expand4(d));
      if (ec.x + ed.x < best) { best = ec.x + ed.x; diff = 0.0; flip = f; q0 = c; q1 = d; tables = vec2(ec.y, ed.y); }
      if (pass == 0) { m0 = refine(f, 0, expand5(a), ea.y); m1 = refine(f, 1, expand5(b), eb.y); }
    }
  }

  // Kiểu mặt phẳng của ETC2: rất hợp vùng chuyển màu êm
  vec3 mean = vec3(0.0), dx = vec3(0.0), dy = vec3(0.0);
  for (int i = 0; i < 16; i++) {
    vec3 c = px[i].rgb;
    mean += c / 16.0; dx += c * (float(i & 3) - 1.5) / 20.0; dy += c * (float(i >> 2) - 1.5) / 20.0;
  }
  vec3 o = mean - 1.5 * (dx + dy), top = vec3(63.0, 127.0, 63.0);
  uvec3 O = uvec3(clamp(o / 255.0, 0.0, 1.0) * top + 0.5), H = uvec3(clamp((o + 4.0 * dx) / 255.0, 0.0, 1.0) * top + 0.5),
    V = uvec3(clamp((o + 4.0 * dy) / 255.0, 0.0, 1.0) * top + 0.5);
  const uvec3 L = uvec3(2, 1, 2), R = uvec3(4, 6, 4);
  ivec3 eo = ivec3(O << L | O >> R), eh = ivec3(H << L | H >> R) - eo, ev = ivec3(V << L | V >> R) - eo;
  float sum = 0.0;
  for (int i = 0; i < 16; i++) {
    vec3 e = px[i].rgb - vec3(clamp(((i & 3) * eh + (i >> 2) * ev + 4 * eo + 2) >> 2, 0, 255));
    sum += dot(e, e);
  }
  if (sum < best) {
    // Kênh B cố ý tràn để báo kiểu mặt phẳng; R và G phải không tràn
    uint hi = O.r << 25 | (O.g >> 6) << 24 | (O.g & 63u) << 17 | (O.b >> 5) << 16 | (O.b >> 3 & 3u) << 11 | (O.b & 7u) << 7
      | (H.r >> 1) << 2 | 2u | (H.r & 1u);
    hi |= (hi >> 26 & 1u) << 31 | (hi >> 18 & 1u) << 23;
    hi |= (hi >> 11 & 3u) + (hi >> 8 & 3u) < 4u ? 1u << 10 : 7u << 13;
    return uvec2(swap(hi), swap(H.g << 25 | H.b << 19 | V.r << 13 | V.g << 6 | V.b));
  }

  uvec3 a = uvec3(q0), b = uvec3(q1), d = uvec3(ivec3(q1) - ivec3(q0)) & 7u;
  uint hi = diff > 0.5
    ? a.r << 27 | d.r << 24 | a.g << 19 | d.g << 16 | a.b << 11 | d.b << 8 | 2u
    : a.r << 28 | b.r << 24 | a.g << 20 | b.g << 16 | a.b << 12 | b.b << 8;
  hi |= uint(tables.x) << 5 | uint(tables.y) << 2 | uint(flip);
  uint low = 0u;
  for (int part = 0; part < 2; part++) {
    vec3 q = part == 0 ? q0 : q1, base = diff > 0.5 ? expand5(q) : expand4(q);
    vec2 t = TABLE[int(tables[part])];
    for (int k = 0; k < 8; k++) {
      int i = halfIndex(flip, part, k), bit = (i & 3) * 4 + (i >> 2); // ETC đánh số theo cột
      float m = modifier(px[i].rgb, base, t);
      low |= (m < 0.0 ? 1u : 0u) << (16 + bit) | (abs(m) == t.y ? 1u : 0u) << bit;
    }
  }
  return uvec2(swap(hi), swap(low));
}

// EAC: nửa âm của bảng, nửa dương là -x - 1
const vec4 EAC[16] = vec4[16](vec4(3, 6, 9, 15), vec4(3, 7, 10, 13), vec4(2, 5, 8, 13), vec4(2, 4, 6, 13),
  vec4(3, 6, 8, 12), vec4(3, 7, 9, 11), vec4(4, 7, 8, 11), vec4(3, 5, 8, 11), vec4(2, 6, 8, 10), vec4(2, 5, 8, 10),
  vec4(2, 4, 8, 10), vec4(2, 5, 7, 10), vec4(3, 4, 7, 10), vec4(1, 2, 3, 10), vec4(4, 6, 8, 9), vec4(3, 5, 7, 9));

uint eacIndex(float v, float center, float size, vec4 t) { // gần nhất trong 8 mức
  float s = (v - center) / size + 0.5, m = abs(s) + 0.5;
  uint k = m * 2.0 < t.x + t.y ? 0u : m * 2.0 < t.y + t.z ? 1u : m * 2.0 < t.z + t.w ? 2u : 3u;
  return s < 0.0 ? k : k + 4u;
}
float eacValue(uint k, float center, float size, vec4 t) {
  return clamp(center + size * (k < 4u ? -t[k] : t[k - 4u] - 1.0), 0.0, EAC_MAX);
}
// Kênh 8 bit (alpha) hoặc 11 bit (normal): EAC_UNIT là 1 hoặc 8
uvec2 encodeChannel() {
  float lo = EAC_MAX, hi = 0.0, best = 1e12;
  for (int i = 0; i < 16; i++) { chan[i] *= EAC_MAX / 255.0; lo = min(lo, chan[i]); hi = max(hi, chan[i]); }
  float off = EAC_UNIT > 1.0 ? 4.0 : 0.0, center = 0.0, size = 1.0;
  uint head = 0u;
  int table = 0;
  for (int k = 0; k < 32; k++) {
    vec4 t = EAC[k >> 1];
    float mul = clamp(floor((hi - lo) * 0.5 / (t.w - 0.5) / EAC_UNIT) + float(k & 1), EAC_UNIT > 1.0 ? 0.0 : 1.0, 15.0);
    float s = mul > 0.0 ? mul * EAC_UNIT : 1.0;
    float code = clamp(floor(((lo + hi) * 0.5 + 0.5 * s - off) / EAC_UNIT + 0.5), 0.0, 255.0), c = code * EAC_UNIT + off, sum = 0.0;
    for (int i = 0; i < 16; i++) { float e = chan[i] - eacValue(eacIndex(chan[i], c, s, t), c, s, t); sum += e * e; }
    if (sum < best) { best = sum; center = c; size = s; table = k >> 1; head = uint(code) << 24 | uint(mul) << 20 | uint(k >> 1) << 16; }
  }
  uint low = 0u;
  for (int i = 0; i < 16; i++) {
    uint v = eacIndex(chan[i], center, size, EAC[table]);
    int at = 45 - 3 * ((i & 3) * 4 + (i >> 2));
    if (at >= 32) head |= v << (at - 32); else low |= v << at;
    if (at == 30) head |= v >> 2;
  }
  return uvec2(swap(head), swap(low));
}
#endif

void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  #ifdef WIDE
    load(p);
    #ifdef NORMAL
      for (int i = 0; i < 16; i++) chan[i] = px[i].r;
      block.xy = encodeChannel();
      for (int i = 0; i < 16; i++) chan[i] = px[i].g;
      block.zw = encodeChannel();
    #else
      for (int i = 0; i < 16; i++) chan[i] = px[i].a;
      block = uvec4(encodeChannel(), encodeColor());
    #endif
  #else
    // Khối 8 byte: mỗi điểm chứa hai khối liền nhau, vì WebGL2 chỉ chắc chắn đọc được RGBA_INTEGER
    int n = (p.y * uBlocks.x + p.x) * 2;
    load(ivec2(n % uBlocks.x, n / uBlocks.x));
    block.xy = encodeColor();
    n++;
    load(ivec2(n % uBlocks.x, n / uBlocks.x));
    block.zw = encodeColor();
  #endif
}`;

const BC = { BC: 1, EAC_MAX: '255.0', EAC_UNIT: '1.0' };
const ETC8 = { EAC_MAX: '255.0', EAC_UNIT: '1.0' };
// shader: các loại chương trình nén
const DEFINES = {
  bc1: BC, bc3: { ...BC, WIDE: 1 }, bc5: { ...BC, WIDE: 1, NORMAL: 1 },
  etc2: ETC8, etc2a: { ...ETC8, WIDE: 1 }, eac: { EAC_MAX: '2047.0', EAC_UNIT: '8.0', WIDE: 1, NORMAL: 1 },
};

/** Chọn định dạng nén card này hỗ trợ, null khi không có. */
function pick(gl, kind, srgb, alpha) {
  const linear = gl.getExtension('WEBGL_compressed_texture_s3tc');
  const gamma = gl.getExtension('WEBGL_compressed_texture_s3tc_srgb');
  const rgtc = gl.getExtension('EXT_texture_compression_rgtc');
  const etc = gl.getExtension('WEBGL_compressed_texture_etc');
  if (kind === 'normal') {
    if (rgtc) return { shader: 'bc5', format: rgtc.COMPRESSED_RED_GREEN_RGTC2_EXT };
    return etc && { shader: 'eac', format: etc.COMPRESSED_RG11_EAC };
  }
  if (srgb ? gamma : linear) {
    if (alpha) return { shader: 'bc3', format: srgb ? gamma.COMPRESSED_SRGB_ALPHA_S3TC_DXT5_EXT : linear.COMPRESSED_RGBA_S3TC_DXT5_EXT };
    return { shader: 'bc1', format: srgb ? gamma.COMPRESSED_SRGB_S3TC_DXT1_EXT : linear.COMPRESSED_RGB_S3TC_DXT1_EXT };
  }
  if (!etc) return null;
  if (alpha) return { shader: 'etc2a', format: srgb ? etc.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC : etc.COMPRESSED_RGBA8_ETC2_EAC };
  return { shader: 'etc2', format: srgb ? etc.COMPRESSED_SRGB8_ETC2 : etc.COMPRESSED_RGB8_ETC2 };
}

const cache = new WeakMap(); // gl -> { tên: program }

function program(gl, name) {
  if (!cache.has(gl)) cache.set(gl, {});
  const all = cache.get(gl);
  if (!all[name] || !gl.isProgram(all[name].program)) { // context vừa khôi phục thì program cũ đã mất
    all[name] = name === 'mip' ? startProgram(gl, VERT, MIP) : startProgram(gl, VERT, ENCODE, DEFINES[name]);
  }
  return all[name];
}

/** Gọi sớm (lúc tạo renderer) để shader nén compile song song, khỏi chờ ở ảnh đầu tiên. */
export function prepareCompressor(gl) {
  program(gl, 'mip');
  for (const [kind, alpha] of [['color', false], ['color', true], ['normal', false]]) {
    const f = pick(gl, kind, true, alpha);
    if (f) program(gl, f.shader);
  }
}

const TOGGLES = ['BLEND', 'CULL_FACE', 'DEPTH_TEST', 'SCISSOR_TEST', 'STENCIL_TEST', 'RASTERIZER_DISCARD', 'SAMPLE_ALPHA_TO_COVERAGE', 'SAMPLE_COVERAGE'];
const STORES = ['UNPACK_FLIP_Y_WEBGL', 'UNPACK_PREMULTIPLY_ALPHA_WEBGL', 'UNPACK_COLORSPACE_CONVERSION_WEBGL', 'UNPACK_ALIGNMENT',
  'UNPACK_ROW_LENGTH', 'UNPACK_SKIP_ROWS', 'UNPACK_SKIP_PIXELS', 'PACK_ALIGNMENT', 'PACK_ROW_LENGTH', 'PACK_SKIP_ROWS', 'PACK_SKIP_PIXELS'];

/** Ghi lại trạng thái GL sắp đụng tới, trả hàm khôi phục. */
function saveState(gl) {
  const get = (name) => gl.getParameter(gl[name]);
  const active = get('ACTIVE_TEXTURE');
  gl.activeTexture(gl.TEXTURE0 + UNIT);
  const tex = get('TEXTURE_BINDING_2D'), sampler = get('SAMPLER_BINDING'), prog = get('CURRENT_PROGRAM'), vao = get('VERTEX_ARRAY_BINDING');
  const draw = get('DRAW_FRAMEBUFFER_BINDING'), read = get('READ_FRAMEBUFFER_BINDING');
  const pack = get('PIXEL_PACK_BUFFER_BINDING'), unpack = get('PIXEL_UNPACK_BUFFER_BINDING');
  const viewport = get('VIEWPORT'), mask = get('COLOR_WRITEMASK');
  const on = TOGGLES.map((n) => gl.isEnabled(gl[n])), stores = STORES.map(get);
  return () => {
    gl.activeTexture(gl.TEXTURE0 + UNIT);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindSampler(UNIT, sampler);
    gl.activeTexture(active);
    gl.useProgram(prog);
    gl.bindVertexArray(vao);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, draw);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pack);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, unpack);
    gl.viewport(...viewport);
    gl.colorMask(...mask);
    TOGGLES.forEach((n, i) => (on[i] ? gl.enable(gl[n]) : gl.disable(gl[n])));
    STORES.forEach((n, i) => gl.pixelStorei(gl[n], stores[i]));
  };
}

/**
 * Nén một Texture của cảnh kèm mọi mip. Trả handle dùng như texture thường, hoặc null khi máy không hỗ trợ.
 * kind: 'color' | 'normal' | 'data'. Normal chỉ còn x, y: shader phải tự tính z.
 * from: texture chưa nén của chính ảnh này, đã có mip (uploadTexture), để khỏi nạp lại. Xong thì nơi gọi tự xóa.
 * alpha: bỏ trống thì tự dò (phải chờ card một nhịp); biết trước thì truyền true/false cho nhanh.
 */
export function compressTexture(gl, texture, { kind = 'color', alpha, anisotropy = 1, from = null } = {}) {
  const { source, srgb, repeat } = texture;
  const w0 = source.width, h0 = source.height;
  if (gl.isContextLost() || w0 < 4 || h0 < 4 || !pick(gl, kind, srgb, false)) return null;
  const maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  // BC bắt buộc cạnh chia hết cho 4: kéo giãn nhẹ lên bội số kế tiếp, uv không đổi
  const width = Math.ceil(w0 / 4) * 4, height = Math.ceil(h0 / 4) * 4;
  if (width > maxSize || height > maxSize) return null;
  const levels = Math.floor(Math.log2(Math.max(width, height))) + 1;
  const sizes = Array.from({ length: levels }, (_, i) => [Math.max(width >> i, 1), Math.max(height >> i, 1)]);

  const restore = saveState(gl);
  const temp = []; // texture tạm
  const fb = gl.createFramebuffer(), buffer = gl.createBuffer(), vao = gl.createVertexArray();
  const tex2d = (format, w, h, count, filter) => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, count, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const onlyLevel = (i) => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_BASE_LEVEL, i);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, i);
  };
  const upload = () => {
    if (source.data) {
      const data = new Uint8Array(source.data.buffer, source.data.byteOffset, source.data.byteLength);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w0, h0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
  };
  const selectProgram = (name) => {
    const p = finishProgram(gl, program(gl, name));
    gl.useProgram(p.program);
    gl.uniform1i(p.uniforms.uSource, UNIT);
    return p.uniforms;
  };

  try {
    gl.bindSampler(UNIT, null);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
    for (const n of STORES) gl.pixelStorei(gl[n], n.endsWith('ALIGNMENT') ? 4 : 0);
    for (const n of TOGGLES) gl.disable(gl[n]);
    gl.colorMask(true, true, true, true);
    gl.bindVertexArray(vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    const attach = (t, level) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, level);

    // Ảnh gốc và chuỗi mip chưa nén
    selectProgram('mip');
    const rgba = srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, resize = width !== w0 || height !== h0;
    if (resize) { temp.push(tex2d(rgba, w0, h0, 1, gl.LINEAR)); upload(); }
    const ready = from && !resize, full = ready ? from : tex2d(rgba, width, height, levels, gl.LINEAR);
    if (!ready) temp.push(full);
    if (!ready && !resize) upload();
    for (let i = ready ? levels : resize ? 0 : 1; i < levels; i++) {
      gl.bindTexture(gl.TEXTURE_2D, i ? full : temp[0]);
      onlyLevel(Math.max(i - 1, 0));
      attach(full, i);
      gl.viewport(0, 0, ...sizes[i]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    if (kind !== 'color') alpha = false;
    else if (alpha === undefined) { // dò trên mip nhỏ: lỗ thủng nào đủ thấy cũng kéo alpha xuống
      const at = sizes.findIndex(([w, h]) => w <= 64 && h <= 64), [w, h] = sizes[at], data = new Uint8Array(w * h * 4);
      attach(full, at);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, data);
      alpha = data.some((v, i) => (i & 3) === 3 && v < 255);
    }

    // Nén từng mip vào render target số nguyên rồi chép sang buffer
    const { shader, format } = pick(gl, kind, srgb, alpha);
    const wide = !!DEFINES[shader].WIDE, u = selectProgram(shader);
    gl.uniform1i(u.uSrgb, srgb ? 1 : 0);
    const plan = [];
    let total = 0;
    for (const [w, h] of sizes) {
      const bw = Math.ceil(w / 4), bh = Math.ceil(h / 4), rows = wide ? bh : Math.ceil(bh / 2);
      plan.push({ w, h, bw, bh, rows, offset: total, bytes: bw * bh * (wide ? 16 : 8) });
      total += bw * rows * 16;
    }
    const target = tex2d(gl.RGBA32UI, plan[0].bw, plan[0].rows, 1, gl.NEAREST);
    temp.push(target);
    attach(target, 0);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
    gl.bufferData(gl.PIXEL_PACK_BUFFER, total, gl.STREAM_COPY);
    gl.bindTexture(gl.TEXTURE_2D, full);
    plan.forEach((m, i) => {
      onlyLevel(i);
      gl.uniform2i(u.uBlocks, m.bw, m.bh);
      gl.viewport(0, 0, m.bw, m.rows);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, m.bw, m.rows, gl.RGBA_INTEGER, gl.UNSIGNED_INT, m.offset);
    });
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);

    // Buffer -> texture nén
    const handle = tex2d(format, width, height, levels, gl.LINEAR);
    gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, buffer);
    plan.forEach((m, i) => gl.compressedTexSubImage2D(gl.TEXTURE_2D, i, 0, 0, m.w, m.h, format, m.bytes, m.offset));
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso && anisotropy > 1) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy);
    return handle;
  } finally {
    temp.forEach((t) => gl.deleteTexture(t));
    gl.deleteFramebuffer(fb);
    gl.deleteBuffer(buffer);
    gl.deleteVertexArray(vao);
    restore();
  }
}
