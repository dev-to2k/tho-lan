// Ảnh kiểu three.js và phần đưa ảnh lên card đồ họa.
import { EventDispatcher } from './events.js';
import { Vector2, Vector4 } from './math.js';
import { checkFramebuffer, createFramebuffer, createTargetTexture } from '../src/gl.js';

export const UVMapping = 300, EquirectangularReflectionMapping = 303;
export const RepeatWrapping = 1000, ClampToEdgeWrapping = 1001, MirroredRepeatWrapping = 1002;
export const NearestFilter = 1003, NearestMipmapNearestFilter = 1004, NearestMipmapLinearFilter = 1005;
export const LinearFilter = 1006, LinearMipmapNearestFilter = 1007, LinearMipmapLinearFilter = 1008;
export const UnsignedByteType = 1009, UnsignedIntType = 1014, FloatType = 1015, HalfFloatType = 1016;
export const UnsignedInt101111Type = 35899; // số thực gói 32 bit, chỉ có đỏ lục lam
export const RGBFormat = 1022, RGBAFormat = 1023, DepthFormat = 1026, RedFormat = 1028, RGFormat = 1030, RGBAIntegerFormat = 1033;
export const RGBA_BPTC_Format = 36492, RGBA_ASTC_4x4_Format = 37808; // ảnh nén, 16 byte mỗi khối 4x4
export const NoColorSpace = '', SRGBColorSpace = 'srgb', LinearSRGBColorSpace = 'srgb-linear';

export class Texture extends EventDispatcher {
  constructor(image = null, mapping = UVMapping, wrapS = ClampToEdgeWrapping, wrapT = ClampToEdgeWrapping,
    magFilter = LinearFilter, minFilter = LinearMipmapLinearFilter, format = RGBAFormat, type = UnsignedByteType,
    anisotropy = 1, colorSpace = NoColorSpace) {
    super();
    this.isTexture = true;
    this.name = '';
    this.source = { uuid: crypto.randomUUID(), data: image }; // bản clone dùng chung một ảnh
    Object.assign(this, { mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy, colorSpace });
    this.repeat = new Vector2(1, 1);
    this.offset = new Vector2(0, 0);
    this.center = new Vector2(0, 0);
    this.rotation = this.channel = 0;
    this.generateMipmaps = true;
    this.flipY = true;
    this.version = 0;
    this.userData = {};
  }
  get image() { return this.source.data; }
  set image(data) { this.source.data = data; }
  set needsUpdate(value) { if (value === true) this.version++; }
  clone() { return new this.constructor().copy(this); }
  copy(source) {
    for (const key in source) if (key !== '_listeners' && !['repeat', 'offset', 'center'].includes(key)) this[key] = source[key];
    this.repeat.copy(source.repeat);
    this.offset.copy(source.offset);
    this.center.copy(source.center);
    return this;
  }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
}

/** Ảnh lấy từ thẻ canvas; vẽ lại canvas thì đặt needsUpdate. */
export class CanvasTexture extends Texture {
  constructor(canvas, ...rest) {
    super(canvas, ...rest);
    this.isCanvasTexture = true;
    this.needsUpdate = true;
  }
}

/** Ảnh từ mảng số. Mặc định như three: không lật, không mipmap, lọc điểm gần nhất. */
export class DataTexture extends Texture {
  constructor(data = null, width = 1, height = 1, format, type, mapping, wrapS, wrapT, magFilter = NearestFilter, minFilter = NearestFilter, anisotropy, colorSpace) {
    super({ data, width, height }, mapping, wrapS, wrapT, magFilter, minFilter, format, type, anisotropy, colorSpace);
    this.isDataTexture = true;
    this.generateMipmaps = false;
    this.flipY = false;
  }
}

/** Ảnh đã nén sẵn, kèm đủ các mức nhỏ dần: mipmaps là [{ data, width, height }]. */
export class CompressedTexture extends Texture {
  constructor(mipmaps, width, height, format, type, ...rest) {
    super({ width, height }, rest[0], rest[1], rest[2], rest[3], rest[4], format, type, rest[5], rest[6]);
    this.isCompressedTexture = true;
    this.mipmaps = mipmaps;
    this.generateMipmaps = false;
    this.flipY = false;
  }
}

/** Nhiều lớp ảnh cùng cỡ, shader đọc bằng sampler2DArray. */
export class DataArrayTexture extends Texture {
  constructor(data = null, width = 1, height = 1, depth = 1) {
    super({ data, width, height, depth }, undefined, undefined, undefined, NearestFilter, NearestFilter);
    this.isDataArrayTexture = true;
    this.generateMipmaps = false;
    this.flipY = false;
  }
}

/** Độ sâu của khung đích, gán vào WebGLRenderTarget.depthTexture rồi đọc trong shader. */
export class DepthTexture extends Texture {
  constructor(width, height, type = UnsignedIntType) {
    super({ width, height }, undefined, undefined, undefined, NearestFilter, NearestFilter, DepthFormat, type);
    this.isDepthTexture = true;
    this.generateMipmaps = false;
    this.flipY = false;
  }
}

/** Khung đích để vẽ vào rồi đọc lại như ảnh. samples > 1 là khử răng cưa. */
export class WebGLRenderTarget extends EventDispatcher {
  constructor(width = 1, height = 1, { type = UnsignedByteType, format = RGBAFormat, minFilter = LinearFilter, magFilter = LinearFilter, samples = 0, depthBuffer = true, depthTexture = null, internalFormat, ...others } = {}) {
    super();
    const unknown = Object.keys(others);
    if (unknown.length) throw new Error(`three-compat: WebGLRenderTarget chưa có ${unknown.join(', ')}`);
    this.isWebGLRenderTarget = true;
    Object.assign(this, { width, height, samples, depthBuffer, depthTexture });
    this.viewport = new Vector4(0, 0, width, height);
    this.texture = new Texture({ width, height }, undefined, undefined, undefined, magFilter, minFilter, format, type);
    this.texture.internalFormat = internalFormat ?? null;
    this.texture.isRenderTargetTexture = true;
    this.texture.generateMipmaps = false;
    this.texture.flipY = false;
  }
  setSize(width, height) {
    if (width === this.width && height === this.height) return;
    Object.assign(this, { width, height });
    this.viewport.set(0, 0, width, height);
    for (const texture of [this.texture, this.depthTexture]) if (texture) texture.image = { width, height };
    this.dispose(); // lần vẽ sau dựng lại theo cỡ mới
  }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
}

/** Kiểu lưu trên card: [định dạng trong, định dạng dữ liệu]. */
export function storage(gl, { format, type, colorSpace }) {
  if (format === RGBAIntegerFormat && type === UnsignedIntType) return [gl.RGBA32UI, gl.RGBA_INTEGER];
  if (format === RGBFormat && type === UnsignedInt101111Type) return [gl.R11F_G11F_B10F, gl.RGB];
  const row = { [RGBAFormat]: ['RGBA', gl.RGBA], [RGFormat]: ['RG', gl.RG], [RedFormat]: ['R', gl.RED] }[format];
  const bits = { [UnsignedByteType]: '8', [HalfFloatType]: '16F', [FloatType]: '32F' }[type];
  const srgb = colorSpace === SRGBColorSpace;
  if (!row || !bits || (srgb && (format !== RGBAFormat || type !== UnsignedByteType))) throw new Error(`three-compat: chưa hỗ trợ ảnh định dạng ${format}, kiểu ${type}, màu "${colorSpace}"`);
  return [srgb ? gl.SRGB8_ALPHA8 : gl[row[0] + bits], row[1]];
}

const filterOf = (gl, filter) => ({
  [NearestFilter]: gl.NEAREST, [LinearFilter]: gl.LINEAR,
  [NearestMipmapNearestFilter]: gl.NEAREST_MIPMAP_NEAREST, [NearestMipmapLinearFilter]: gl.NEAREST_MIPMAP_LINEAR,
  [LinearMipmapNearestFilter]: gl.LINEAR_MIPMAP_NEAREST, [LinearMipmapLinearFilter]: gl.LINEAR_MIPMAP_LINEAR,
})[filter];

/** Dựng khung đích trên card. fb: nơi để đọc; drawFb: nơi vẽ (khác fb khi khử răng cưa). */
export function createTarget(gl, target) {
  const { width, height, texture, depthTexture, depthBuffer } = target, [wanted] = storage(gl, texture);
  // Máy không vẽ được vào số thực thì lùi về 8 bit: mất phần quá sáng nhưng còn hình
  // Máy chỉ vẽ được số thực 16 bit thì dùng RGBA16F (bản gói 11 bit cũng cần quyền đầy đủ)
  const full = gl.getExtension('EXT_color_buffer_float'), half = full || gl.getExtension('EXT_color_buffer_half_float');
  const isPlain = [UnsignedByteType, UnsignedIntType].includes(texture.type);
  const format = isPlain || full || (half && texture.type === HalfFloatType) ? wanted : half ? gl.RGBA16F : gl.RGBA8;
  const handle = createTargetTexture(gl, format, width, height, filterOf(gl, texture.minFilter));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filterOf(gl, texture.magFilter));
  const depth = depthTexture ? createTargetTexture(gl, gl.DEPTH_COMPONENT24, width, height, gl.NEAREST) : null;
  const fb = createFramebuffer(gl, { color: handle, depth }), buffers = [];
  const addBuffer = (attachment, internal, samples) => {
    const buffer = gl.createRenderbuffer();
    buffers.push(buffer);
    gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internal, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, buffer);
  };
  const limit = (internal) => gl.getInternalformatParameter(gl.RENDERBUFFER, internal, gl.SAMPLES)?.[0] ?? 0;
  const samples = Math.min(target.samples, limit(format), limit(gl.DEPTH_COMPONENT24));
  let drawFb = fb;
  if (samples > 1) {
    drawFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, drawFb);
    addBuffer(gl.COLOR_ATTACHMENT0, format, samples);
  }
  if (depthBuffer && (samples > 1 || !depth)) addBuffer(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24, samples > 1 ? samples : 0);
  checkFramebuffer(gl);
  return {
    fb, drawFb, color: handle, depth, width, height,
    free() {
      for (const x of new Set([fb, drawFb])) gl.deleteFramebuffer(x);
      for (const x of buffers) gl.deleteRenderbuffer(x);
      for (const x of [handle, depth]) gl.deleteTexture(x);
    },
  };
}

const UPLOAD_UNIT = 8; // cùng unit nạp ảnh với src/gl.js

function compressedFormat(gl, { format, colorSpace }) {
  const srgb = colorSpace === SRGBColorSpace, bptc = format === RGBA_BPTC_Format && gl.getExtension('EXT_texture_compression_bptc');
  if (bptc) return srgb ? bptc.COMPRESSED_SRGB_ALPHA_BPTC_UNORM_EXT : bptc.COMPRESSED_RGBA_BPTC_UNORM_EXT;
  const astc = format === RGBA_ASTC_4x4_Format && gl.getExtension('WEBGL_compressed_texture_astc');
  if (astc) return srgb ? astc.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR : astc.COMPRESSED_RGBA_ASTC_4x4_KHR;
  throw new Error(`three-compat: máy này không đọc được ảnh nén kiểu ${format}`);
}

/** Tạo ảnh trên card. Trả { handle, target }. */
export function uploadTexture(gl, texture, maxAnisotropy) {
  if (texture.isCompressedTexture) {
    const handle = gl.createTexture(), format = compressedFormat(gl, texture);
    gl.activeTexture(gl.TEXTURE0 + UPLOAD_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, handle);
    texture.mipmaps.forEach(({ data, width, height }, level) => gl.compressedTexImage2D(gl.TEXTURE_2D, level, format, width, height, 0, data));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, texture.mipmaps.length - 1);
    setSampling(gl, texture, gl.TEXTURE_2D, maxAnisotropy);
    return { handle, target: gl.TEXTURE_2D };
  }
  const { image, minFilter } = texture, [format, channels] = storage(gl, texture), layered = !!texture.isDataArrayTexture;
  const target = layered ? gl.TEXTURE_2D_ARRAY : gl.TEXTURE_2D, handle = gl.createTexture();
  if (texture.type !== UnsignedByteType) throw new Error('three-compat: chỉ nạp được ảnh 8 bit');
  gl.activeTexture(gl.TEXTURE0 + UPLOAD_UNIT);
  gl.bindTexture(target, handle);
  // WebGL không lật được ảnh 3D, ImageBitmap thì lật từ lúc giải mã: cùng luật với three
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, texture.flipY && !layered);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const data = image.data && new Uint8Array(image.data.buffer, image.data.byteOffset, image.data.byteLength);
  if (layered) gl.texImage3D(target, 0, format, image.width, image.height, image.depth, 0, channels, gl.UNSIGNED_BYTE, data);
  else if (data) gl.texImage2D(target, 0, format, image.width, image.height, 0, channels, gl.UNSIGNED_BYTE, data);
  else gl.texImage2D(target, 0, format, channels, gl.UNSIGNED_BYTE, image);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
  const mipmapped = minFilter !== NearestFilter && minFilter !== LinearFilter;
  if (mipmapped && texture.generateMipmaps) gl.generateMipmap(target);
  setSampling(gl, texture, target, maxAnisotropy);
  return { handle, target };
}

function setSampling(gl, texture, target, maxAnisotropy) {
  const wraps = { [RepeatWrapping]: gl.REPEAT, [ClampToEdgeWrapping]: gl.CLAMP_TO_EDGE, [MirroredRepeatWrapping]: gl.MIRRORED_REPEAT };
  gl.texParameteri(target, gl.TEXTURE_WRAP_S, wraps[texture.wrapS]);
  gl.texParameteri(target, gl.TEXTURE_WRAP_T, wraps[texture.wrapT]);
  gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, filterOf(gl, texture.magFilter));
  gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, filterOf(gl, texture.minFilter));
  const ext = gl.getExtension('EXT_texture_filter_anisotropic'), anisotropy = Math.min(texture.anisotropy, maxAnisotropy);
  if (ext && anisotropy > 1) gl.texParameterf(target, ext.TEXTURE_MAX_ANISOTROPY_EXT, anisotropy);
}
