import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

/*
  Ảnh webp nhỏ khi tải nhưng bung ra 4 byte mỗi điểm ảnh trong bộ nhớ card. Ở đây card tự nén ảnh ngay lúc tải:
  mỗi khối 4x4 điểm (64 byte) còn 16 byte, card đọc thẳng dạng đó khi vẽ, không cần giải nén.
  Màu trong một khối nhỏ gần như nằm trên một đoạn thẳng, nên chỉ cần lưu hai đầu mút và vị trí của 16 điểm trên đoạn.
  Máy tính dùng BC7 (kiểu 6), điện thoại dùng ASTC 4x4. Máy không có cả hai thì giữ nguyên ảnh gốc.
*/

const VERTEX = /* glsl */ `
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`

const COMMON = /* glsl */ `
precision highp float;
precision highp int;
uniform sampler2D uSource;
uniform int uLevel;
uniform bool uColor;
out uvec4 block;

vec4 texels[16];
vec4 low, high;

vec4 readTexel(ivec2 at) {
  vec4 c = texelFetch(uSource, min(at, textureSize(uSource, uLevel) - 1), uLevel);
  if (uColor) c.rgb = mix(c.rgb * 12.92, 1.055 * pow(c.rgb, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c.rgb));
  return c * 255.0;
}

/** Hướng trải dài nhất của 16 điểm (lặp lũy thừa trên ma trận hiệp phương sai), rồi lấy hai đầu mút */
void fitLine() {
  ivec2 corner = ivec2(gl_FragCoord.xy) * 4;
  vec4 mean = vec4(0.0), least = vec4(255.0), most = vec4(0.0);
  for (int i = 0; i < 16; i++) {
    texels[i] = readTexel(corner + ivec2(i & 3, i >> 2));
    mean += texels[i] / 16.0;
    least = min(least, texels[i]);
    most = max(most, texels[i]);
  }
  mat4 spread = mat4(0.0);
  for (int i = 0; i < 16; i++) spread += outerProduct(texels[i] - mean, texels[i] - mean);
  // xuất phát từ cột lớn nhất để không lỡ vuông góc với hướng cần tìm
  vec4 axis = spread[0];
  for (int i = 1; i < 4; i++) if (dot(spread[i], spread[i]) > dot(axis, axis)) axis = spread[i];
  for (int i = 0; i < 6; i++) axis = spread * (axis / max(length(axis), 1e-6));
  axis /= max(length(axis), 1e-6);
  float from = 0.0, to = 0.0;
  for (int i = 0; i < 16; i++) {
    float along = dot(texels[i] - mean, axis);
    from = min(from, along);
    to = max(to, along);
  }
  low = clamp(mean + axis * from, 0.0, 255.0);
  high = clamp(mean + axis * to, 0.0, 255.0);
}

uint stepOf(vec4 texel, vec4 a, vec4 b, float steps) {
  vec4 line = b - a;
  return uint(clamp(dot(texel - a, line) / max(dot(line, line), 1e-6), 0.0, 1.0) * steps + 0.5);
}

/** Ghi vào vị trí at của khối 128 bit. Không ghi bằng chỉ số động: trình dịch shader trên Windows rất chậm với kiểu đó */
void put(uint value, int at) {
  ivec4 shift = at - ivec4(0, 32, 64, 96);
  uvec4 up = uvec4(value) << uvec4(clamp(shift, 0, 31)), down = uvec4(value) >> uvec4(clamp(-shift, 0, 31));
  block |= up * uvec4(greaterThanEqual(shift, ivec4(0))) * uvec4(lessThan(shift, ivec4(32)));
  block |= down * uvec4(lessThan(shift, ivec4(0))) * uvec4(greaterThan(shift, ivec4(-32)));
}
`

const BC7 = /* glsl */ `${COMMON}
void main() {
  fitLine();
  block = uvec4(0u);
  // mỗi đầu mút 7 bit cộng một bit cuối luôn bằng 1, nhờ vậy độ đục 255 giữ đúng 255
  uvec4 a = uvec4(clamp((low - 1.0) / 2.0 + 0.5, 0.0, 127.0)), b = uvec4(clamp((high - 1.0) / 2.0 + 0.5, 0.0, 127.0));
  // điểm đầu tiên chỉ có 3 bit nên phải nằm ở nửa gần đầu a
  if (stepOf(texels[0], vec4(a * 2u + 1u), vec4(b * 2u + 1u), 15.0) > 7u) { uvec4 swap = a; a = b; b = swap; }
  vec4 from = vec4(a * 2u + 1u), to = vec4(b * 2u + 1u);
  put(64u, 0);
  for (int i = 0; i < 4; i++) { put(a[i], 7 + i * 14); put(b[i], 14 + i * 14); }
  put(3u, 63);
  put(min(stepOf(texels[0], from, to, 15.0), 7u), 65);
  for (int i = 1; i < 16; i++) put(stepOf(texels[i], from, to, 15.0), 64 + i * 4);
}`

const ASTC = /* glsl */ `${COMMON}
void main() {
  fitLine();
  block = uvec4(0u);
  uvec4 a = uvec4(low + 0.5), b = uvec4(high + 0.5);
  // chuẩn ASTC hiểu đầu a sáng hơn đầu b là một kiểu nén khác
  if (a.r + a.g + a.b > b.r + b.g + b.b) { uvec4 swap = a; a = b; b = swap; }
  vec4 from = vec4(vec3(a.rgb), 255.0), to = vec4(vec3(b.rgb), 255.0);
  put(0x53u, 0);
  put(8u, 13);
  for (int i = 0; i < 3; i++) { put(a[i], 17 + i * 16); put(b[i], 25 + i * 16); }
  // vị trí 16 điểm ghi ngược từ bit cuối khối
  for (int i = 0; i < 16; i++) {
    uint at = stepOf(texels[i], from, to, 7.0);
    for (int bit = 0; bit < 3; bit++) put((at >> bit) & 1u, 127 - i * 3 - bit);
  }
}`

const KEPT = ['name', 'colorSpace', 'wrapS', 'wrapT', 'magFilter', 'minFilter', 'anisotropy', 'channel', 'rotation'] as const

export class TextureCompressor {
  private readonly renderer: THREE.WebGLRenderer
  private readonly format: THREE.CompressedPixelFormat
  private readonly quad: FullScreenQuad
  private readonly uniforms = { uSource: { value: null as THREE.Texture | null }, uLevel: { value: 0 }, uColor: { value: false } }

  private constructor(renderer: THREE.WebGLRenderer, format: THREE.CompressedPixelFormat) {
    this.renderer = renderer
    this.format = format
    this.quad = new FullScreenQuad(
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VERTEX,
        fragmentShader: format === THREE.RGBA_BPTC_Format ? BC7 : ASTC,
        uniforms: this.uniforms,
        blending: THREE.NoBlending,
        depthTest: false,
        depthWrite: false,
      }),
    )
  }

  /** null khi card không đọc được ảnh nén, hoặc máy không có card: nén bằng CPU mất vài giây mà chẳng lợi gì. ?nen=1 để thử trên máy đó */
  static create(renderer: THREE.WebGLRenderer) {
    const gl = renderer.getContext()
    const card = gl.getExtension('WEBGL_debug_renderer_info')
    const isSoftware = card !== null && /swiftshader|llvmpipe|basic render/i.test(gl.getParameter(card.UNMASKED_RENDERER_WEBGL))
    if (isSoftware && !new URLSearchParams(location.search).has('nen')) return null
    if (renderer.extensions.has('EXT_texture_compression_bptc')) return new TextureCompressor(renderer, THREE.RGBA_BPTC_Format)
    if (renderer.extensions.has('WEBGL_compressed_texture_astc')) return new TextureCompressor(renderer, THREE.RGBA_ASTC_4x4_Format)
    return null
  }

  /** Trả ảnh đã nén và bỏ ảnh gốc; không nén được thì trả lại chính ảnh gốc */
  async compress(source: THREE.Texture, seeThrough = false): Promise<THREE.Texture> {
    const { width, height } = source.image as { width: number; height: number }
    // kiểu ASTC đang dùng không chứa độ trong
    if (width % 4 || height % 4 || (seeThrough && this.format === THREE.RGBA_ASTC_4x4_Format)) return source
    try {
      const mipmaps = await this.encode(source, width, height)
      const texture = new THREE.CompressedTexture(mipmaps, width, height, this.format)
      for (const key of KEPT) Object.assign(texture, { [key]: source[key] })
      texture.offset.copy(source.offset)
      texture.repeat.copy(source.repeat)
      texture.center.copy(source.center)
      texture.needsUpdate = true
      source.dispose()
      if (source.image instanceof ImageBitmap) source.image.close()
      return texture
    } catch (error) {
      console.warn('Không nén được ảnh, dùng ảnh gốc', error)
      return source
    }
  }

  private encode(source: THREE.Texture, width: number, height: number) {
    const target = new THREE.WebGLRenderTarget(width / 4, height / 4, {
      format: THREE.RGBAIntegerFormat,
      type: THREE.UnsignedIntType,
      internalFormat: 'RGBA32UI',
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: false,
    })
    const { renderer, uniforms } = this
    const previous = renderer.getRenderTarget()
    const { autoClear } = renderer
    renderer.autoClear = false
    uniforms.uSource.value = source
    uniforms.uColor.value = source.colorSpace === THREE.SRGBColorSpace
    const levels = Math.floor(Math.log2(Math.max(width, height))) + 1
    const reading = Array.from({ length: levels }, async (_, level) => {
      const size = { width: Math.max(1, width >> level), height: Math.max(1, height >> level) }
      const columns = Math.ceil(size.width / 4)
      const rows = Math.ceil(size.height / 4)
      uniforms.uLevel.value = level
      target.viewport.set(0, 0, columns, rows)
      renderer.setRenderTarget(target)
      this.quad.render(renderer)
      // lệnh đọc đã xếp hàng ngay tại đây, mức sau vẽ đè lên cũng không sao
      const blocks = new Uint32Array(columns * rows * 4)
      await renderer.readRenderTargetPixelsAsync(target, 0, 0, columns, rows, blocks)
      return { ...size, data: new Uint8Array(blocks.buffer) }
    })
    renderer.setRenderTarget(previous)
    renderer.autoClear = autoClear
    uniforms.uSource.value = null
    return Promise.all(reading).finally(() => target.dispose())
  }
}
