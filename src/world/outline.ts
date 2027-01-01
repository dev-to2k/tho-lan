import * as THREE from 'three'
import type { ZoneId } from '../game/types'

// Viền trắng quanh con bắt được: vẽ lại lưới màu trắng, nở ra theo pháp tuyến, rồi vẽ con vật đè lên.
// Nhờ vậy chỉ còn viền ngoài, không có nét trắng giữa thân. Có kiểm độ sâu nên đá che thì viền cũng bị che.

const OUTLINE_NAME = 'outline'
/** Viền phải sau mọi vật đặc của cảnh (đáy là 3), con vật sau viền, trước mặt nền nước (10) */
const OUTLINE_ORDER = 5
const CREATURE_ORDER = 6

/** Viền mảnh dần rồi tắt ở nơi nước nuốt mất con vật, mét. Vịnh tối nên thân chìm sớm hơn */
const FADE: Record<ZoneId, [number, number]> = { zone_reef: [10, 14], zone_wall: [10, 14], zone_fjord: [5, 8] }

const material = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  // không ghi độ sâu để con vật đè lên được
  depthWrite: false,
  uniforms: {
    /** Mảnh nhất (ở xa) và dày nhất (ở gần), phần của nửa chiều cao màn hình */
    uWidth: { value: new THREE.Vector2(0.0055, 0.0095) },
    uFade: { value: new THREE.Vector2(...FADE.zone_reef) },
    /** Trên 1 để sau bước chỉnh tông vẫn là trắng hẳn, không xám */
    uColor: { value: new THREE.Color().setScalar(1.4) },
  },
  vertexShader: /* glsl */ `
    uniform vec2 uWidth;
    uniform vec2 uFade;
    attribute float aAntenna;
    #include <common>
    #include <batching_pars_vertex>
    #include <skinning_pars_vertex>
    void main() {
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      #include <project_vertex>
      float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
      // cộng nhỏ để không chia cho 0
      vec2 away = normalize(transformedNormal.xy + 1e-5);
      float far = -mvPosition.z;
      // râu mảnh mà thêm viền thì thành que trắng
      float width = clamp(0.022 / far, uWidth.x, uWidth.y) * (1.0 - clamp(aAntenna, 0.0, 1.0)) * (1.0 - smoothstep(uFade.x, uFade.y, far));
      gl_Position.xy += away * vec2(1.0 / aspect, 1.0) * width * gl_Position.w;
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    void main() {
      gl_FragColor = vec4(uColor, 1.0);
    }`,
})

export function setOutlineZone(zone: ZoneId) {
  material.uniforms.uFade.value.set(...FADE[zone])
}

function createOutline(source: THREE.Mesh, skin?: THREE.SkinnedMesh) {
  if (source instanceof THREE.InstancedMesh) {
    const outline = new THREE.InstancedMesh(source.geometry, material, source.count)
    outline.instanceMatrix = source.instanceMatrix
    return outline
  }
  if (source instanceof THREE.SkinnedMesh) {
    const shape = skin ?? source
    const outline = new THREE.SkinnedMesh(shape.geometry, material)
    outline.bind(shape.skeleton, shape.bindMatrix)
    outline.boundingSphere = source.boundingSphere
    return outline
  }
  return new THREE.Mesh(source.geometry, material)
}

/** Viền là con của lưới gốc nên ẩn hiện theo mức chi tiết. skin: lưới nhẹ cùng bộ xương, chỉ cần đúng dáng ngoài */
export function addOutline(source: THREE.Mesh, skin?: THREE.SkinnedMesh) {
  const outline = createOutline(source, skin)
  outline.name = OUTLINE_NAME
  outline.frustumCulled = source.frustumCulled
  outline.renderOrder = OUTLINE_ORDER
  source.renderOrder = CREATURE_ORDER
  source.add(outline)
}

export const findOutlines = (root: THREE.Object3D) => root.getObjectsByProperty('name', OUTLINE_NAME)
