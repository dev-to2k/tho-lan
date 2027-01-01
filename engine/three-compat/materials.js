// Vật liệu kiểu three.js: chỉ giữ thông số, render.js dựng shader từ đó.
import { EventDispatcher } from './events.js';
import { Color, Vector2 } from './math.js';

export const FrontSide = 0, BackSide = 1, DoubleSide = 2;
export const NoBlending = 0, NormalBlending = 1, AdditiveBlending = 2, CustomBlending = 5;
export const ZeroFactor = 200, OneFactor = 201, SrcAlphaFactor = 204, OneMinusSrcAlphaFactor = 205;
export const NoToneMapping = 0, LinearToneMapping = 1, ACESFilmicToneMapping = 4, AgXToneMapping = 6;
export const BasicShadowMap = 0, PCFShadowMap = 1, PCFSoftShadowMap = 2;

let nextId = 0;

export class Material extends EventDispatcher {
  constructor() {
    super();
    this.isMaterial = true;
    this.id = nextId++;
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
      if (['id', 'version', '_listeners', 'onBeforeCompile', 'customProgramCacheKey'].includes(key)) continue;
      const value = source[key];
      if (this[key]?.isColor || this[key]?.isVector2) this[key].copy(value);
      else this[key] = key === 'userData' ? structuredClone(value) : value;
    }
    return this;
  }
  dispose() { this.dispatchEvent({ type: 'dispose' }); }
}

export class MeshStandardMaterial extends Material {
  constructor(values) {
    super();
    this.isMeshStandardMaterial = true;
    this.type = 'MeshStandardMaterial';
    this.color = new Color(0xffffff);
    this.roughness = 1;
    this.metalness = 0;
    this.emissive = new Color(0x000000);
    this.emissiveIntensity = 1;
    this.map = this.normalMap = this.roughnessMap = this.metalnessMap = this.aoMap = this.emissiveMap = this.alphaMap = null;
    this.aoMapIntensity = 1;
    this.normalScale = new Vector2(1, 1);
    this.envMapIntensity = 1;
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
    this.setValues(values);
  }
  copy(source) {
    super.copy(source);
    this.uniforms = cloneUniforms(source.uniforms);
    this.defines = { ...source.defines };
    return this;
  }
}
