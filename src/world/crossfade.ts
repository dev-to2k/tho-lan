import * as THREE from 'three'

/** Đổi mức chi tiết thì hai bản tan vào nhau trong chừng này giây, không nhảy hình trước mắt */
export const FADE_SEC = 0.4
/** nhiều hơn số này cùng đổi một lúc thì phần dư nhảy thẳng như cũ */
const CAPACITY = 24

const HEAD = '#include <common>'

/**
 * Vật liệu chạy theo bản gốc, thêm bước bỏ bớt điểm ảnh theo lưới chấm.
 * Để riêng vì `discard` làm GPU điện thoại hết bỏ qua được phần bị che: chỉ vật đang đổi mức mới phải chịu.
 */
function fading(source: THREE.Material) {
  const material = source.clone()
  material.onBeforeCompile = (shader, renderer) => {
    source.onBeforeCompile(shader, renderer)
    shader.vertexShader = shader.vertexShader
      .replace(HEAD, `${HEAD}\nattribute float aFade; varying float vFade;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = aFade;')
    shader.fragmentShader = shader.fragmentShader
      .replace(HEAD, `${HEAD}\nvarying float vFade;`)
      .replace(
        '#include <clipping_planes_fragment>',
        /* glsl */ `#include <clipping_planes_fragment>
        // bản mới (dương) và bản cũ (âm) chia nhau đúng từng điểm ảnh nên không hở, không chồng
        float fadeDot = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        if (vFade > 0.0 ? fadeDot > vFade : fadeDot <= -vFade) discard;`,
      )
  }
  material.customProgramCacheKey = () => `${source.customProgramCacheKey()}-fade`
  return material
}

/** Chỗ vẽ riêng cho các cây đang đổi mức của một InstancedMesh */
export class FadeLayer {
  private mesh: THREE.InstancedMesh
  private fade = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage)

  constructor(source: THREE.InstancedMesh) {
    // dùng chung lưới với bản gốc, chỉ thêm một con số cho mỗi cây
    const geometry = new THREE.BufferGeometry()
    Object.assign(geometry.attributes, source.geometry.attributes)
    geometry.setIndex(source.geometry.index)
    geometry.setAttribute('aFade', this.fade)
    this.mesh = new THREE.InstancedMesh(geometry, fading(source.material as THREE.Material), CAPACITY)
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.name = source.name
    this.mesh.receiveShadow = source.receiveShadow
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = source.renderOrder
    this.mesh.count = 0
    source.parent!.add(this.mesh)
    // một cây cỡ 0 ở khung đầu để dịch shader lúc còn màn hình tải
    this.add(new THREE.Matrix4().makeScale(0, 0, 0), 1)
  }

  get isFull() {
    return this.mesh.count >= CAPACITY
  }

  clear() {
    this.mesh.count = 0
  }

  /** fade: 0 tới 1 là bản đang hiện ra, âm là bản đang tan đi */
  add(matrix: THREE.Matrix4, fade: number, color?: THREE.Color) {
    this.mesh.setMatrixAt(this.mesh.count, matrix)
    if (color) this.mesh.setColorAt(this.mesh.count, color)
    this.fade.setX(this.mesh.count, fade)
    this.mesh.count++
  }

  flush() {
    this.mesh.visible = this.mesh.count > 0
    if (!this.mesh.visible) return
    this.mesh.instanceMatrix.needsUpdate = true
    this.fade.needsUpdate = true
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true
  }
}
