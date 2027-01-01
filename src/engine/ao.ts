import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { waterUniforms } from './water'

const VERT = /* glsl */ `void main(){ gl_Position = vec4(position.xy, 1.0, 1.0); }`

/** Quá quãng này nước đã che gần hết, khỏi tính (m) */
const MAX_DISTANCE = 14

/** Khoảng cách (m) từ mắt tới điểm ảnh p */
export const LINEAR_DEPTH = /* glsl */ `
  uniform highp sampler2D tDepth;
  uniform vec2 uNearFar;
  float linearDepth(ivec2 p){
    float d = texelFetch(tDepth, p, 0).r;
    return uNearFar.x * uNearFar.y / (uNearFar.y - d * (uNearFar.y - uNearFar.x));
  }`

const AO_FRAG = /* glsl */ `
  ${LINEAR_DEPTH}
  uniform vec2 uTan;
  uniform vec3 uExt;
  const float RADIUS = 0.6;
  // vị trí trong hệ camera, lấy đúng tâm điểm ảnh của texture độ sâu
  vec3 viewPos(ivec2 p, ivec2 size){
    p = clamp(p, ivec2(0), size - 1);
    float z = linearDepth(p);
    return vec3(((vec2(p) + 0.5) / vec2(size) * 2.0 - 1.0) * uTan * z, -z);
  }
  // chọn bên có độ sâu gần hơn để pháp tuyến không hỏng ở mép vật
  vec3 slope(ivec2 p, ivec2 o, ivec2 size, vec3 c){
    vec3 a = viewPos(p + o, size) - c, b = c - viewPos(p - o, size);
    // sát viền khung chỉ có một bên
    bool useA = any(lessThan(p - o, ivec2(0))) || (abs(a.z) < abs(b.z) && all(lessThan(p + o, size)));
    return useA ? a : b;
  }
  float bayer(vec2 p){
    vec2 a = mod(p, 2.0), b = mod(floor(p * 0.5), 2.0);
    float lo = mod(2.0 * a.x + 3.0 * a.y, 4.0), hi = mod(2.0 * b.x + 3.0 * b.y, 4.0);
    return (4.0 * lo + hi + 0.5) / 16.0;
  }
  void main(){
    ivec2 size = textureSize(tDepth, 0);
    ivec2 cell = ivec2(gl_FragCoord.xy);
    ivec2 p = min(cell * 2, size - 1);
    vec3 c = viewPos(p, size);
    float z = -c.z;
    gl_FragColor = vec4(1.0, min(z, 100.0), 0.0, 1.0);
    if (z > ${MAX_DISTANCE.toFixed(1)}) return;
    vec3 n = normalize(cross(slope(p, ivec2(1, 0), size, c), slope(p, ivec2(0, 1), size, c)));
    float pixels = min(RADIUS / (2.0 * uTan.y * z), 0.14) * float(size.y);
    float radius = pixels * 2.0 * uTan.y * z / float(size.y);
    float turn = bayer(vec2(cell)), jitter = bayer(vec2(cell.yx) + 1.0);
    float sum = 0.0;
    vec2 dir = vec2(cos(turn * 6.28318), sin(turn * 6.28318));
    for (int i = 0; i < TAPS; i++) {
      float s = (float(i) + jitter) / float(TAPS);
      // dồn mẫu về gần tâm để bắt được khe chỉ vài cm
      vec2 offset = dir * (1.5 + pixels * s * s);
      // mẫu sau xoay thêm một góc vàng
      dir = mat2(-0.73737, 0.67549, -0.67549, -0.73737) * dir;
      vec3 v = viewPos(p + ivec2(round(offset)), size) - c;
      float d = length(v) + 1e-5;
      float near = 1.0 - smoothstep(0.5, 1.0, d / radius);
      // tay ở sát mặt không được hắt viền tối lên nền phía sau
      near *= 1.0 - smoothstep(0.06, 0.16, v.z) * (1.0 - smoothstep(0.7, 1.1, z - v.z));
      // trừ 0.2 để nếp gấp giữa các tam giác địa hình không hiện thành vệt
      sum += max(dot(v, n) / d - 0.2, 0.0) * near;
    }
    // đường cong: khe sâu đậm hẳn, nếp gấp nông gần như mất
    float x = 7.0 * sum / float(TAPS);
    float ao = max(1.0 - 1.7 * x * x / (x + 0.2), 0.0);
    // màu cảnh đã có sương nước, chỉ phần ánh sáng xuyên được tới mắt mới tối đi
    ao = mix(1.0, ao, exp(-uExt.g * z) * (1.0 - smoothstep(10.0, ${MAX_DISTANCE.toFixed(1)}, z)));
    gl_FragColor.r = ao;
  }`

// Trung bình đúng một ô Bayer 4x4 nên hết hạt: bốn lần đọc, mỗi lần gộp 2x2 điểm. Bỏ cụm khác độ sâu
const BLUR_FRAG = /* glsl */ `
  uniform highp sampler2D tAo;
  void main(){
    vec2 corner = gl_FragCoord.xy - 0.5, size = vec2(textureSize(tAo, 0));
    vec2 c = texelFetch(tAo, ivec2(corner), 0).rg;
    gl_FragColor = vec4(c, 0.0, 1.0);
    if (c.g > ${MAX_DISTANCE.toFixed(1)}) return;
    vec2 sum = vec2(c.r, 1.0) * 0.01;
    for (int y = -1; y < 2; y += 2) for (int x = -1; x < 2; x += 2) {
      vec2 s = texture2D(tAo, (corner + vec2(x, y)) / size).rg;
      sum += vec2(s.r, 1.0) * max(1.0 - abs(s.g - c.g) / (0.14 * c.g), 0.0);
    }
    gl_FragColor.r = sum.x / sum.y;
  }`

/** Chèn vào shader ghép cuối, sau LINEAR_DEPTH: `c *= occlusion(uv, z, c)` trước khi cộng tia nắng và bloom */
export const AO_GLSL = /* glsl */ `
  uniform highp sampler2D tAo; uniform vec3 uWaterCol; uniform float uCamY;
  // z là khoảng cách tại uv
  vec3 occlusion(vec2 uv, float z, vec3 color){
    if (z > ${MAX_DISTANCE.toFixed(1)}) return vec3(1.0);
    vec2 size = vec2(textureSize(tDepth, 0));
    vec2 p = clamp(floor(uv * size), vec2(0.0), size - 1.0);
    ivec2 base = ivec2(p * 0.5), last = textureSize(tAo, 0) - 1;
    // giữa mặt phẳng thì một lần đọc là đủ, chỉ sát viền vật mới phải chọn từng điểm
    vec2 near = texture2D(tAo, (p * 0.5 + 0.5) / vec2(last + 1)).rg;
    float ao = near.r;
    if (abs(near.g - z) > 0.03 * z) {
      vec2 f = fract(p * 0.5), sum = vec2(1e-4);
      for (int i = 0; i < 4; i++) {
        ivec2 o = ivec2(i & 1, i >> 1);
        vec2 s = texelFetch(tAo, min(base + o, last), 0).rg;
        vec2 w = mix(1.0 - f, f, vec2(o));
        sum += vec2(s.r, 1.0) * (w.x * w.y + 0.01) * max(1.0 - abs(s.g - z) / (0.08 * z), 0.0);
      }
      ao = sum.x / sum.y;
    }
    // chỗ nắng hoặc đèn chiếu thẳng thì bóng nhạt đi
    float light = dot(color, vec3(0.2126, 0.7152, 0.0722)) * uExposure;
    ao = mix(ao, 1.0, 0.65 * smoothstep(0.45, 1.3, light));
    // bóng ngả màu nước chứ không đen hẳn; trên bờ thì ngả ấm, khỏi xanh rêu ở cổ người
    vec3 tint = uWaterCol / max(max(uWaterCol.r, uWaterCol.g), uWaterCol.b);
    if (uCamY > 0.0) tint = vec3(1.0, 0.8, 0.68);
    return mix(tint * 0.22, vec3(1.0), ao);
  }`

/** Bóng tiếp xúc nửa độ phân giải, tính chỉ từ texture độ sâu */
export class AoPass {
  /** uniform cho AO_GLSL */
  readonly uniforms: Record<string, THREE.IUniform>
  private raw = aoTarget()
  private smooth = aoTarget()
  private aoQuad: FullScreenQuad
  private blurQuad: FullScreenQuad
  private tan = new THREE.Vector2()
  private nearFar = new THREE.Vector2()

  constructor(depth: THREE.DepthTexture, taps: number) {
    const shared = { tDepth: { value: depth }, uNearFar: { value: this.nearFar } }
    this.uniforms = { ...shared, tAo: { value: this.smooth.texture }, uWaterCol: waterUniforms.uWaterCol, uCamY: waterUniforms.uCamY }
    this.aoQuad = aoQuad(AO_FRAG, { ...shared, uTan: { value: this.tan }, uExt: waterUniforms.uExt }, { TAPS: taps })
    this.blurQuad = aoQuad(BLUR_FRAG, { tAo: { value: this.raw.texture } })
  }

  setSize(width: number, height: number) {
    this.raw.setSize(Math.ceil(width / 2), Math.ceil(height / 2))
    this.smooth.setSize(Math.ceil(width / 2), Math.ceil(height / 2))
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera) {
    const tanY = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom
    this.tan.set(tanY * camera.aspect, tanY)
    this.nearFar.set(camera.near, camera.far)
    renderer.setRenderTarget(this.raw)
    this.aoQuad.render(renderer)
    renderer.setRenderTarget(this.smooth)
    this.blurQuad.render(renderer)
  }

  dispose() {
    this.raw.dispose()
    this.smooth.dispose()
    ;[this.aoQuad, this.blurQuad].forEach((quad) => {
      ;(quad.material as THREE.Material).dispose()
      quad.dispose()
    })
  }
}

/** R: độ thoáng, G: độ sâu (m) để lọc theo mép vật */
function aoTarget() {
  return new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    format: THREE.RGFormat,
    depthBuffer: false,
  })
}

function aoQuad(fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines = {}) {
  return new FullScreenQuad(
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false }),
  )
}
