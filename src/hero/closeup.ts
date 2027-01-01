import * as THREE from 'three'
import { loadTexture } from '../engine/assets'

// Chi tiết lặp cho tầm dưới 3 m: ảnh vật liệu 1K trải cả mét thì dí sát sẽ nhòe.
// Lớp này thêm hạt nhỏ từ ảnh có sẵn, xa ra thì tắt, không tải thêm gì.

interface Grain {
  color: THREE.Texture
  normal: THREE.Texture
}

interface CloseUpLook {
  /** số lần lặp mỗi mét */
  repeat: number
  strength: number
  bump: number
  /** bớt bao nhiêu nét của ảnh gốc khi lại gần, 0 tới 1 */
  calm?: number
}

async function loadGrain(name: string): Promise<Grain> {
  const [color, normal] = await Promise.all([loadTexture(`textures/${name}_color.webp`, true), loadTexture(`textures/${name}_normal.webp`, false)])
  return { color, normal }
}

export async function createCloseUp(name: string, { repeat, strength, bump, calm = 0 }: CloseUpLook) {
  const grain = await loadGrain(name)
  return (material: THREE.Material) => {
    const { onBeforeCompile, customProgramCacheKey } = material
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer)
      shader.uniforms.uCloseC = { value: grain.color }
      shader.uniforms.uCloseN = { value: grain.normal }
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', 'uniform sampler2D uCloseC, uCloseN;\nvoid main() {')
        .replace(
          '#include <lights_physical_fragment>',
          /* glsl */ `
          float closeBy = smoothstep(3.2, 0.6, distance(cameraPosition, vWPos));
          if (closeBy > 0.0) {
            // Hướng mặt thật của tam giác: dùng normal đã bẻ theo ảnh thì chiếu nhầm trục, vân bị kéo thành sọc
            vec3 face = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
            vec3 cn = normalize(face + 0.35 * inverseTransformDirection(normal, viewMatrix));
            vec3 cw = pow(abs(cn), vec3(5.0)); cw /= cw.x + cw.y + cw.z;
            vec3 cp = vWPos * ${repeat.toFixed(2)};
            vec3 gc = texture2D(uCloseC, cp.zy).rgb * cw.x + texture2D(uCloseC, cp.xz).rgb * cw.y + texture2D(uCloseC, cp.xy).rgb * cw.z;
            vec3 gm = textureLod(uCloseC, cp.xz, 7.0).rgb;
            #ifdef USE_MAP
              // Ảnh trải UV bị kéo ở mép đá: lại gần thì chỉ giữ mảng màu lớn, vân nhỏ lấy từ lớp chiếu ba mặt
              vec3 sharp = max(texture2D(map, vMapUv).rgb, 0.02);
              diffuseColor.rgb *= mix(vec3(1.0), clamp(texture2D(map, vMapUv, 4.0).rgb / sharp, 0.3, 3.0), closeBy * closeBy * ${calm.toFixed(2)});
            #endif
            #ifdef USE_NORMALMAP_TANGENTSPACE
              vec3 broad = texture2D(normalMap, vNormalMapUv, 3.0).xyz * 2.0 - 1.0;
              broad.xy *= normalScale;
              normal = normalize(mix(normal, normalize(tbn * broad), closeBy * closeBy * ${calm.toFixed(2)}));
            #endif
            diffuseColor.rgb *= mix(vec3(1.0), clamp(gc / max(gm, 0.02), 0.2, 2.4), closeBy * ${strength.toFixed(2)});
            vec3 gx = texture2D(uCloseN, cp.zy).xyz * 2.0 - 1.0;
            vec3 gy = texture2D(uCloseN, cp.xz).xyz * 2.0 - 1.0;
            vec3 gz = texture2D(uCloseN, cp.xy).xyz * 2.0 - 1.0;
            vec3 bump = vec3(0.0, gx.y, gx.x) * cw.x + vec3(gy.x, 0.0, -gy.y) * cw.y + vec3(gz.x, gz.y, 0.0) * cw.z;
            normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz * closeBy * ${bump.toFixed(2)});
          }
          #include <lights_physical_fragment>`,
        )
    }
    material.customProgramCacheKey = () => `${customProgramCacheKey.call(material)}-close-${name}-${repeat}-${calm}`
  }
}
