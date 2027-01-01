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
  /** lớp khe nứt to hiện từ mấy mét trở vào, 0 là không có */
  midway?: number
  /** giữ lại bao nhiêu lớp này khi lại gần dưới 3 m, 0 tới 1 */
  nearby?: number
}

const GRAIN_GLSL = /* glsl */ `
uniform sampler2D uCloseC, uCloseN;
void addGrain(vec3 p, vec3 w, vec3 average, float strength, float bump, inout vec3 color, inout vec3 n) {
  vec3 grain = texture2D(uCloseC, p.zy).rgb * w.x + texture2D(uCloseC, p.xz).rgb * w.y + texture2D(uCloseC, p.xy).rgb * w.z;
  color *= mix(vec3(1.0), clamp(grain / max(average, 0.02), 0.2, 2.4), strength);
  vec3 x = texture2D(uCloseN, p.zy).xyz * 2.0 - 1.0;
  vec3 y = texture2D(uCloseN, p.xz).xyz * 2.0 - 1.0;
  vec3 z = texture2D(uCloseN, p.xy).xyz * 2.0 - 1.0;
  vec3 push = vec3(0.0, x.y, x.x) * w.x + vec3(y.x, 0.0, -y.y) * w.y + vec3(z.x, z.y, 0.0) * w.z;
  n = normalize(n + (viewMatrix * vec4(push, 0.0)).xyz * bump);
}
`

async function loadGrain(name: string): Promise<Grain> {
  const [color, normal] = await Promise.all([loadTexture(`textures/${name}_color.webp`, true), loadTexture(`textures/${name}_normal.webp`, false)])
  return { color, normal }
}

export async function createCloseUp(name: string, { repeat, strength, bump, calm = 0, midway = 0, nearby = 1 }: CloseUpLook) {
  const grain = await loadGrain(name)
  return (material: THREE.Material) => {
    const { onBeforeCompile, customProgramCacheKey } = material
    material.onBeforeCompile = (shader, renderer) => {
      onBeforeCompile.call(material, shader, renderer)
      shader.uniforms.uCloseC = { value: grain.color }
      shader.uniforms.uCloseN = { value: grain.normal }
      shader.fragmentShader = shader.fragmentShader
        .replace('void main() {', `${GRAIN_GLSL}\nvoid main() {`)
        .replace(
          '#include <lights_physical_fragment>',
          /* glsl */ `
          float eye = distance(cameraPosition, vWPos);
          float closeBy = smoothstep(3.2, 0.6, eye);
          float midway = ${midway.toFixed(1)} * smoothstep(1.0, 0.5, eye / ${Math.max(midway, 1).toFixed(1)}) / ${Math.max(midway, 1).toFixed(1)};
          // lại gần thì bớt lớp chiếu ba mặt, vì nó dễ kéo sọc trên mặt nghiêng; đứng xa cần nó cho nét
          float handy = smoothstep(4.8, 2.6, eye);
          if (max(closeBy, midway) > 0.0) {
            vec3 wx = dFdx(vWPos), wy = dFdy(vWPos);
            // Hướng mặt thật của tam giác: dùng normal đã bẻ theo ảnh thì chiếu nhầm trục, vân bị kéo thành sọc
            vec3 face = normalize(cross(wx, wy));
            vec3 cn = normalize(face + 0.35 * inverseTransformDirection(normal, viewMatrix));
            vec3 cw = pow(abs(cn), vec3(9.0)); cw /= cw.x + cw.y + cw.z;
            #ifdef USE_MAP
              // Chỗ ảnh trải bị kéo: cùng một quãng trên đá mà chiều này ăn nhiều ảnh hơn hẳn chiều kia, kể cả chiều chéo.
              // Ở đó chỉ giữ mảng màu lớn, vân nhỏ lấy từ lớp chiếu ba mặt
              vec2 ux = dFdx(vMapUv), uy = dFdy(vMapUv);
              float xx = dot(wx, wx), xy = dot(wx, wy), yy = dot(wy, wy);
              // vết và định thức của ma trận độ kéo: bằng 4 khi trải đều, kéo gấp rưỡi là 4,7, gấp đôi là 6,25
              float spread = yy * dot(ux, ux) - 2.0 * xy * dot(ux, uy) + xx * dot(uy, uy), turn = ux.x * uy.y - ux.y * uy.x;
              float pulled = smoothstep(4.2, 5.2, spread * spread / max(turn * turn * (xx * yy - xy * xy), 1e-30));
              float lx = length(ux) / max(sqrt(xx), 1e-5), ly = length(uy) / max(sqrt(yy), 1e-5);
              pulled = mix(smoothstep(1.4, 2.3, max(lx, ly) / max(min(lx, ly), 1e-5)), pulled, handy);
              float calm = max(closeBy, midway) * ${calm.toFixed(2)} * mix(0.35 * closeBy, 1.0, pulled);
              vec3 sharp = max(texture2D(map, vMapUv).rgb, 0.02);
              diffuseColor.rgb *= mix(vec3(1.0), clamp(texture2D(map, vMapUv, 4.0 + 2.5 * pulled * handy).rgb / sharp, 0.3, 3.0), calm);
              #ifdef USE_NORMALMAP_TANGENTSPACE
                vec3 broad = texture2D(normalMap, vNormalMapUv, 3.0 + 3.5 * pulled * handy).xyz * 2.0 - 1.0;
                broad.xy *= normalScale;
                normal = normalize(mix(normal, normalize(tbn * broad), calm));
              #endif
            #endif
            vec3 gm = textureLod(uCloseC, vWPos.xz, 7.0).rgb;
            // hai cỡ vân: hạt nhỏ khi dí sát, khe nứt to khi đứng cách vài mét
            if (midway > 0.0) addGrain(vWPos * ${(repeat * 0.27).toFixed(2)}, cw, gm, midway * mix(${strength.toFixed(2)}, ${(strength * nearby).toFixed(2)}, handy), midway * mix(${bump.toFixed(2)}, ${(bump * nearby).toFixed(2)}, handy), diffuseColor.rgb, normal);
            if (closeBy > 0.0) addGrain(vWPos * ${repeat.toFixed(2)}, cw, gm, closeBy * ${(strength * nearby).toFixed(2)}, closeBy * ${(bump * nearby).toFixed(2)}, diffuseColor.rgb, normal);
          }
          #include <lights_physical_fragment>`,
        )
    }
    material.customProgramCacheKey = () => `${customProgramCacheKey.call(material)}-close6-${name}-${repeat}-${calm}-${midway}-${nearby}`
  }
}
