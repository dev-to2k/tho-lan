// Vật liệu kiểu three.js: chỉ giữ thông số, render.js dựng shader từ đó.
import { EventDispatcher } from './events.js';
import { Color, Vector2 } from './math.js';

export const FrontSide = 0, BackSide = 1, DoubleSide = 2;
export const NoBlending = 0, NormalBlending = 1, AdditiveBlending = 2, CustomBlending = 5;
export const ZeroFactor = 200, OneFactor = 201, SrcAlphaFactor = 204, OneMinusSrcAlphaFactor = 205;
export const NoToneMapping = 0, LinearToneMapping = 1, ACESFilmicToneMapping = 4, AgXToneMapping = 6;
export const GLSL1 = '100', GLSL3 = '300 es';
export const BasicShadowMap = 0, PCFShadowMap = 1, PCFSoftShadowMap = 2;

let nextId = 0;

export class Material extends EventDispatcher {
  constructor() {
    super();
    this.isMaterial = true;
    this.id = nextId++;
    this.uuid = crypto.randomUUID();
    this.name = '';
    this.side = FrontSide;
    this.blending = NormalBlending;
    this.blendSrc = SrcAlphaFactor; // hai dòng này chỉ dùng với CustomBlending
    this.blendDst = OneMinusSrcAlphaFactor;
    this.transparent = false;
    this.opacity = 1;
    this.alphaTest = 0;
    this.depthTest = true;
    this.depthWrite = true;
    this.alphaToCoverage = false; // mép lá mịn nhờ các mẫu khử răng cưa, không cần trộn
    this.polygonOffset = false; // kéo vật sát mặt khác về phía mắt để khỏi nhấp nháy
    this.polygonOffsetFactor = this.polygonOffsetUnits = 0;
    this.vertexColors = false;
    this.visible = true;
    this.userData = {};
    this.version = 0;
  }
  /** Sửa mã hoặc uniform của shader ngay trước khi dịch. */
  onBeforeCompile() {}
  customProgramCacheKey() { return this.onBeforeCompile.toString(); }
  /** Dựng lại shader ở lần vẽ sau. */
  set needsUpdate(value) { if (value === true) this.version++; }

  setValues(values = {}) {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) continue;
      if (!(key in this)) throw new Error(`three-compat: ${this.type} chưa có thuộc tính "${key}"`);
      if (this[key]?.isColor) this[key].set(value);
      else if (this[key]?.copy && value?.copy && !value.isTexture) this[key].copy(value);
      else this[key] = value;
    }
  }
  clone() { return new this.constructor().copy(this); }
  /** Như three: không chép onBeforeCompile, bản sao phải tự gắn lại. */
  copy(source) {
    for (const key of Object.keys(source)) {
      if (['id', 'uuid', 'version', '_listeners', 'onBeforeCompile', 'customProgramCacheKey'].includes(key)) continue;
      const value = source[key];
      if (this[key]?.isColor || this[key]?.isVector2) this[key].copy(value);
      else this[key] = key === 'userData' ? structuredClone(value) : value;
    }
    return this;
  }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
}

/** Phần chung của các vật liệu nhận ánh sáng. */
class LitMaterial extends Material {
  constructor(type) {
    super();
    this.type = type;
    this.color = new Color(0xffffff);
    this.emissive = new Color(0x000000);
    this.emissiveIntensity = 1;
    this.map = this.normalMap = this.aoMap = this.emissiveMap = this.alphaMap = null;
    this.aoMapIntensity = 1;
    this.normalScale = new Vector2(1, 1);
    this.envMapIntensity = 1;
  }
}

export class MeshStandardMaterial extends LitMaterial {
  constructor(values) {
    super('MeshStandardMaterial');
    this.isMeshStandardMaterial = true;
    this.roughness = 1;
    this.metalness = 0;
    this.roughnessMap = this.metalnessMap = null;
    this.setValues(values);
  }
}

/** Mặt lì, không có ánh bóng: rẻ hơn MeshStandardMaterial. */
export class MeshLambertMaterial extends LitMaterial {
  constructor(values) {
    super('MeshLambertMaterial');
    this.isMeshLambertMaterial = true;
    this.setValues(values);
  }
}

function cloneUniforms(uniforms) {
  return Object.fromEntries(Object.entries(uniforms).map(([name, { value }]) => [name, { value: value?.clone && !value.isTexture ? value.clone() : value }]));
}

/** Shader viết tay. Cú pháp cũ (attribute, varying, texture2D, gl_FragColor) vẫn chạy. */
export class ShaderMaterial extends Material {
  constructor(values) {
    super();
    this.isShaderMaterial = true;
    this.type = 'ShaderMaterial';
    this.defines = {};
    this.uniforms = {};
    this.vertexShader = '';
    this.fragmentShader = '';
    this.glslVersion = null;
    this.setValues(values);
  }
  copy(source) {
    super.copy(source);
    this.uniforms = cloneUniforms(source.uniforms);
    this.defines = { ...source.defines };
    return this;
  }
}

/** Mã của game không được chèn gì thêm, game tự khai báo lấy. Chỉ nhận cú pháp mới (GLSL3). */
export class RawShaderMaterial extends ShaderMaterial {
  constructor(values) {
    super(values);
    this.isRawShaderMaterial = true;
    this.type = 'RawShaderMaterial';
  }
}

/** Vật liệu không nhận ánh sáng, chỉ có màu và ảnh: chạy như một ShaderMaterial viết sẵn. */
class PlainMaterial extends ShaderMaterial {
  constructor(type, vertexShader, pictureAt = 'vUv') {
    super();
    this.type = type;
    this.color = new Color(0xffffff);
    this.map = null;
    // Đọc thẳng thông số lúc vẽ nên game đổi màu, độ trong lúc nào cũng được
    const live = (get) => ({ get value() { return get(); } });
    this.uniforms = { uTint: live(() => this.color), uOpacity: live(() => this.opacity), uCut: live(() => this.alphaTest), uSize: live(() => this.size), uPicture: live(() => this.map) };
    this.vertexShader = `#ifdef USE_COLOR
attribute vec4 color;
varying vec4 vTint;
#endif
${vertexShader.replace('vUv = uv;', 'vUv = uv;\n  #ifdef USE_COLOR\n  vTint = color;\n  #endif')}`;
    this.fragmentShader = `varying vec2 vUv;
uniform vec3 uTint;
uniform float uOpacity, uCut;
#ifdef USE_COLOR
varying vec4 vTint;
#endif
#ifdef USE_MAP
uniform sampler2D uPicture;
#endif
void main() {
  gl_FragColor = vec4(uTint, uOpacity);
  #ifdef USE_MAP
  gl_FragColor *= texture2D(uPicture, ${pictureAt});
  #endif
  #ifdef USE_COLOR
  gl_FragColor *= vTint; // màu 3 số thì card tự điền độ trong là 1
  #endif
  #ifdef USE_ALPHATEST
  if (gl_FragColor.a < uCut) discard;
  #endif
}`;
  }
  get defines() { return { ...(this.map ? { USE_MAP: '' } : {}), ...(this.vertexColors ? { USE_COLOR: '' } : {}), ...(this.alphaTest > 0 ? { USE_ALPHATEST: '' } : {}), ...(this.sizeAttenuation === false ? { FIXED_SIZE: '' } : {}) }; }
  set defines(_) {}
  copy(source) {
    const { uniforms } = this;
    super.copy(source);
    this.uniforms = uniforms;
    return this;
  }
}

const PLAIN_VERTEX = `varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
  p = instanceMatrix * p;
  #endif
  gl_Position = projectionMatrix * viewMatrix * (modelMatrix * p);
}`;
export class MeshBasicMaterial extends PlainMaterial {
  constructor(values) {
    super('MeshBasicMaterial', PLAIN_VERTEX);
    this.setValues(values);
  }
}

export class LineBasicMaterial extends PlainMaterial {
  constructor(values) {
    super('LineBasicMaterial', PLAIN_VERTEX);
    this.linewidth = 1; // WebGL chỉ vẽ được 1
    this.setValues(values);
  }
}

/** Mỗi đỉnh một ô vuông quay về mắt. size tính bằng mét, hoặc điểm ảnh khi sizeAttenuation = false. */
export class PointsMaterial extends PlainMaterial {
  constructor(values) {
    super('PointsMaterial', `varying vec2 vUv;
uniform float uSize;
uniform vec2 uPixels; // tỉ lệ điểm ảnh, nửa chiều cao màn hình
void main() {
  vUv = uv;
  vec4 p = viewMatrix * modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_PointSize = uSize * uPixels.x;
  #ifndef FIXED_SIZE
  gl_PointSize *= uPixels.y / -p.z;
  #endif
}`, 'vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y)');
    this.size = 1;
    this.sizeAttenuation = true;
    this.setValues(values);
  }
}

/** Tấm ảnh luôn quay mặt về mắt. sizeAttenuation = false: cỡ trên màn hình không đổi theo khoảng cách. */
export class SpriteMaterial extends PlainMaterial {
  constructor(values) {
    super('SpriteMaterial', `varying vec2 vUv;
uniform vec2 uSpriteCenter;
void main() {
  vUv = uv;
  vec4 p = viewMatrix * modelMatrix[3];
  vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  #ifdef FIXED_SIZE
  size *= -p.z;
  #endif
  p.xy += (position.xy + 0.5 - uSpriteCenter) * size;
  gl_Position = projectionMatrix * p;
}`);
    this.transparent = true;
    this.sizeAttenuation = true;
    this.setValues(values);
  }
}
