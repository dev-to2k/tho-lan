import * as THREE from 'three'
import { loadModel, loadOptional } from '../../engine/assets'
import { underwater, type WaterOptions } from '../../engine/water'
import { createBackdrop, createSurface, waveHeight } from '../surface'
import type { DayPart } from '../../game/day'
import type { Quality } from '../../game/types'
import { currentSpeaker } from '../../story/view'
import { loadCat } from './cat'
import { loadSkies } from './daylight'
import { createFatherBoat } from './fatherBoat'
import layout from './layout.json'
import { mergeStill } from './merge'
import { loadNpc, type Npc } from './npc'
import { createVillagers } from './villagers'
import { createWaterline } from './waterline'

const SHIRTS: Record<string, string> = { npc_ngan: '#8f3f4a', npc_tu: '#5d6b58', npc_may: '#c98a3c', npc_hai: '#3d566e' }

const paint = (color: string) => underwater(new THREE.MeshStandardMaterial({ color, roughness: 0.9 }))

/** Người đã có file ở public/assets/npc */
const MODELLED = ['npc_ngan', 'npc_may', 'npc_tu', 'npc_hai']
const NOTICE = 4 // Bảy tới gần chừng này mét thì người ta quay lại nhìn
const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/** Góc quay để đứng ở at mà nhìn về look, mặt trước là +Z. */
export const facing = (at: number[], look: number[]) => Math.atan2(look[0] - at[0], look[1] - at[at.length - 1])

/** Người tạm: thân, đầu, nón lá. */
function createPerson({ id, at, look }: (typeof layout.people)[number]) {
  const group = new THREE.Group()
  group.name = id
  group.position.set(at[0], at[1], at[2])
  group.rotation.y = facing(at, look)
  const head = new THREE.Group()
  head.position.y = 1.5
  const part = (geometry: THREE.BufferGeometry, color: string, y: number, z = 0, parent: THREE.Object3D = group) => {
    const mesh = new THREE.Mesh(geometry, paint(color))
    mesh.position.set(0, y, z)
    mesh.castShadow = true
    parent.add(mesh)
    return mesh
  }
  part(new THREE.CapsuleGeometry(0.14, 0.62, 4, 10), '#2e3138', 0.45)
  const torso = part(new THREE.CapsuleGeometry(0.2, 0.42, 4, 12), SHIRTS[id], 1.1)
  part(new THREE.SphereGeometry(0.125, 16, 12), '#b07a55', 0.06, 0, head)
  part(new THREE.SphereGeometry(0.028, 8, 6), '#a06c4a', 0.05, 0.125, head)
  part(new THREE.ConeGeometry(0.27, 0.17, 20), '#d8c58f', 0.2, 0, head)
  group.add(head)
  const home = group.rotation.y
  let model: Npc | null = null
  return {
    id,
    group,
    /** Có model thật thì bỏ khối tạm */
    wear(npc: Npc) {
      group.traverse((node) => {
        if (!(node instanceof THREE.Mesh)) return
        node.geometry.dispose()
        node.material.dispose()
      })
      group.clear()
      group.add(npc.root)
      model = npc
    },
    dispose: () => model?.dispose(),
    /** Thở nhẹ. Bảy tới gần thì quay đầu, quay quá cổ thì vai xoay theo. */
    update(time: number, dt: number, visitor: THREE.Vector3) {
      const breath = Math.sin(time * 1.6 + at[0])
      torso.scale.set(1 + breath * 0.012, 1, 1 + breath * 0.03)
      head.position.y = 1.5 + breath * 0.006
      const distance = Math.hypot(visitor.x - at[0], visitor.z - at[2])
      const isNear = distance < NOTICE
      const wanted = isNear ? facing([visitor.x, visitor.z], [at[0], at[2]]) + Math.PI - home : Math.sin(time * 0.35 + at[2]) * 0.25
      const turn = Math.atan2(Math.sin(wanted), Math.cos(wanted))
      const neck = THREE.MathUtils.clamp(turn, -0.9, 0.9)
      head.rotation.y += (neck - head.rotation.y) * damp(4, dt)
      group.rotation.y += (home + turn - neck - group.rotation.y) * damp(3, dt)
      model?.update(dt, head.rotation.y, currentSpeaker() === id, distance)
    },
  }
}

const STRAW = '#b98d4f'
const FISH = ['#aebfc9', '#8fa6b5', '#c9b9a4']

/** Giỏ tre đầy cá, khối tạm chờ model thật. Gốc ở đáy giỏ. */
export function createBasket() {
  const group = new THREE.Group()
  const add = (geometry: THREE.BufferGeometry, color: string) => {
    const mesh = new THREE.Mesh(geometry, paint(color))
    mesh.castShadow = true
    group.add(mesh)
    return mesh
  }
  add(new THREE.CylinderGeometry(0.21, 0.15, 0.22, 20, 1).translate(0, 0.11, 0), STRAW)
  for (const [radius, y] of [[0.158, 0.02], [0.183, 0.11], [0.213, 0.22]]) {
    add(new THREE.TorusGeometry(radius, 0.012, 6, 24).rotateX(Math.PI / 2).translate(0, y, 0), '#8a6232')
  }
  const body = new THREE.SphereGeometry(0.05, 12, 8).scale(0.62, 1, 2.3)
  const tail = new THREE.ConeGeometry(0.05, 0.08, 4).scale(0.3, 1, 1).rotateX(Math.PI / 2).translate(0, 0, -0.14)
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4
    const away = Math.sqrt(i / 9) * 0.13
    for (const shape of [body, tail]) {
      const fish = add(shape, FISH[i % FISH.length])
      fish.position.set(Math.cos(angle) * away, 0.27 - away * 0.35, Math.sin(angle) * away)
      fish.rotation.set(0.15, angle * 1.7, 1.2)
    }
  }
  return group
}

/** Nắng xuyên vải: mặt khuất nắng vẫn sáng lên theo màu của chính tấm vải. */
const clothInSun: WaterOptions = {
  key: 'vai',
  patch: (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      /* glsl */ `#if NUM_DIR_LIGHTS > 0
        reflectedLight.directDiffuse += BRDF_Lambert(diffuseColor.rgb) * directionalLights[0].color * 0.55 * max(0.0, dot(-geometryNormal, directionalLights[0].direction));
      #endif
      #include <lights_fragment_end>`,
    )
  },
}

/** Lá cắt theo alpha: ảnh thu nhỏ làm mất nét mảnh, nên nhìn càng xa càng bù lại độ phủ. */
const KEEP_LEAVES = /* glsl */ `#include <map_fragment>
  #ifdef USE_MAP
    vec2 texels = vMapUv * vec2(textureSize(map, 0));
    vec2 across = dFdx(texels);
    vec2 down = dFdy(texels);
    // đọc mép lá ở ảnh nét hơn một bậc: tán ở xa còn lá, không dồn thành cục viền cứng
    diffuseColor.a = opacity * texture2D(map, vMapUv, -1.0).a;
    diffuseColor.a *= 1.0 + 0.2 * max(0.0, 0.5 * log2(max(dot(across, across), dot(down, down))) - 1.0);
  #endif`
/** Mép lá mềm đều hai bên ngưỡng cắt. Mặc định của three.js chỉ mềm vào phía trong nên lá mảnh bị ăn mòn thành chấm. */
const SOFT_EDGE = /* glsl */ `
  #if defined(USE_ALPHATEST) && defined(ALPHA_TO_COVERAGE)
    diffuseColor.a = clamp((diffuseColor.a - alphaTest) / max(fwidth(diffuseColor.a), 1e-4) + 0.5, 0.0, 1.0);
    // khử răng cưa cộng ánh sáng trước khi ra màu màn hình: lá tối trên trời sáng bị lẹm mất mép, nên bù phần che lên
    diffuseColor.a = 1.0 - (1.0 - diffuseColor.a) * (1.0 - diffuseColor.a);
    if (diffuseColor.a == 0.0) discard;
  #else
    #include <alphatest_fragment>
  #endif`
const withLeaves = ({ key = '', patch }: WaterOptions): WaterOptions => ({
  key: `${key}-la`,
  patch: (shader) => {
    patch?.(shader)
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', KEEP_LEAVES).replace('#include <alphatest_fragment>', SOFT_EDGE)
  },
})

/** Vật liệu của đất và đồi: sóng vỗ vào đó tính theo độ sâu, không tính như cọc */
const TERRAIN = /^(bai_cat|doi_|nui_xa)/

/** Cọc cầu, bờ kè, thuyền: vật đặc mà mặt nước phải soi bóng và nổi bọt quanh chân */
function solidMeshes(scene: THREE.Object3D) {
  const meshes: THREE.Mesh[] = []
  scene.updateMatrixWorld(true)
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || node instanceof THREE.InstancedMesh) return
    if (!TERRAIN.test(node.material.name) && node.material.alphaTest === 0) meshes.push(node)
  })
  return meshes
}

/** Cỏ đồi: cùng một ảnh đọc ba cỡ, xoay lệch nhau. Gần thấy từng ngọn, xa thấy từng đám, không cỡ nào lộ hàng lặp. */
const hillGrass: WaterOptions = {
  key: 'co-doi',
  patch: (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
        vec3 tufts = texture2D(map, mat2(0.24, 0.13, -0.13, 0.24) * vMapUv).rgb;
        vec3 clumps = texture2D(map, mat2(0.05, -0.06, 0.06, 0.05) * vMapUv).rgb;
        const vec3 GREY = vec3(0.3, 0.6, 0.1);
        diffuseColor.rgb *= (0.4 + 0.6 * dot(tufts, GREY) / 0.27) * (0.65 + 0.35 * dot(clumps, GREY) / 0.27);
      #endif`,
    )
  },
}

/** Núi xa: ảnh toàn cảnh không đủ nét, nên lấy một mảng rừng trong chính ảnh đó thu nhỏ bốn lần rồi phủ lên chỗ là cây và đá. */
const forestDetail: WaterOptions = {
  key: 'nui-xa',
  patch: (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      /* glsl */ `#include <common>
      vec2 treeAt(vec2 cell) {
        return fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453);
      }
      // một lớp tán cây tròn: x là độ cao trong tán, y là sắc riêng của từng cây, z là phía được nắng
      vec3 canopy(vec2 at) {
        vec2 cell = floor(at);
        vec3 best = vec3(0.0);
        for (int i = -1; i <= 1; i++) {
          for (int j = -1; j <= 1; j++) {
            vec2 tree = cell + vec2(float(i), float(j));
            vec2 seed = treeAt(tree);
            vec2 away = at - tree - seed;
            float size = 0.4 + 0.75 * fract(seed.x * 7.3 + seed.y);
            float rise = (1.0 - dot(away, away) / (size * size)) * (0.55 + 0.45 * size);
            if (rise > best.x) best = vec3(rise, seed.x, (away.x - away.y) / size);
          }
        }
        return best;
      }`,
    )
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `#ifdef USE_EMISSIVEMAP
        vec2 dot4k = vEmissiveMapUv * vec2(4096.0, 512.0);
        // xoay và bẻ cong lưới gieo cây, nếu không tán xếp hàng như vảy cá
        vec2 sown = mat2(0.8, 0.6, -0.6, 0.8) * dot4k + 3.0 * sin(dot4k.yx * vec2(0.19, 0.13) + dot4k * 0.07);
        vec3 crowns = canopy(sown / 5.2);
        vec3 twigs = canopy(mat2(0.3, 0.954, -0.954, 0.3) * dot4k / 2.3 + 17.0);
        float grove = 0.5 + 0.5 * sin(dot4k.x * 0.11 + 2.0 * sin(dot4k.y * 0.09)) * sin(dot4k.y * 0.15 + 2.0 * sin(dot4k.x * 0.06));
        // tán cây nhô lên khỏi sườn nên đường đỉnh núi lô nhô, không phẳng như cắt giấy
        float lift = (2.6 * crowns.x + 1.0 * twigs.x) / 512.0;
        vec3 seen = texture2D(emissiveMap, vEmissiveMapUv + vec2(0.0, lift)).rgb;
        // trời xanh hơn lục, mây thì sáng: hai thứ đó không có cây
        float isLand = smoothstep(-0.02, 0.06, (seen.g - seen.b) / max(seen.g, 0.01)) * smoothstep(0.36, 0.24, seen.g);
        // vách đá không xanh: bớt vân cây, tối thêm cho khe đá tách khỏi rừng
        float isRock = smoothstep(0.04, -0.04, (seen.g - seen.r) / max(seen.g, 0.01)) * isLand;
        float shade = 0.82 + 0.28 * crowns.x + 0.14 * crowns.z * crowns.x + 0.34 * (twigs.x - 0.45) + 0.3 * (crowns.y - 0.5) + 0.22 * (grove - 0.5);
        seen *= mix(1.0, clamp(shade, 0.4, 1.5), isLand * (0.85 - 0.6 * isRock));
        seen *= 1.0 - 0.35 * isRock * smoothstep(0.22, 0.12, seen.g);
        // hơi biển: chân núi nhạt dần vào màu trời sát mép nước
        vec3 mist = textureLod(emissiveMap, vec2(vEmissiveMapUv.x, 0.93), 7.0).rgb;
        totalEmissiveRadiance *= mix(seen, mist, 0.4 * smoothstep(0.74, 0.97, vEmissiveMapUv.y) * isLand);
      #endif`,
    )
  },
}

/** Lá dừa mỏng nhận nắng cả hai mặt, mặt lưng chỉ sẫm hơn. Mặc định three.js lật pháp tuyến ở mặt sau nên nửa tán bị đen. */
const palmLeaf: WaterOptions = {
  key: 'dua',
  patch: (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      /* glsl */ `#include <normal_fragment_begin>
      normal = normalize(vNormal);
      if (!gl_FrontFacing) diffuseColor.rgb *= 0.55;`,
    )
  },
}

const SHADING: [string, WaterOptions][] = [['vai_', clothInSun], ['doi_co', hillGrass], ['nui_xa', forestDetail], ['ch_dua', palmLeaf]]

/** Bến dựng bằng Blender, kèm trời, mặt nước và người đứng bến. */
export async function createHarbour(quality: Quality) {
  const [{ scene }, tuBoat] = await Promise.all([loadModel('shore/ben.glb'), loadOptional('env/ghe-tu.glb'), loadSkies()])
  const boat = scene.getObjectByName('thuyen_tu')
  // cùng chiếc ghe với lúc ra biển
  const hull = tuBoat?.scene.getObjectByName('boat')
  if (hull) boat?.add(hull)
  scene.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = !mesh.userData.noShade
    mesh.receiveShadow = true
    // điện thoại chỉ cho cảnh đứng yên đổ bóng, người thì không
    mesh.userData.shadesPhone = true
    const material = mesh.material as THREE.MeshStandardMaterial
    const options = SHADING.find(([name]) => material.name.startsWith(name))?.[1] ?? {}
    const isCutOut = material.alphaTest > 0
    // mép lá mịn nhờ khử răng cưa MSAA, lá khô nhám nên không lóa
    material.alphaToCoverage = isCutOut
    if (isCutOut) material.roughness = 1
    // sân, mái và đồi hay bị nhìn xiên: đọc ảnh kiểu thường thì nhòe thành vệt
    for (const image of [material.map, material.normalMap]) if (image) image.anisotropy = quality === 'high' ? 8 : 4
    underwater(material, isCutOut && !material.name.includes('luoi') ? withLeaves(options) : options)
  })
  const solids = solidMeshes(scene)
  mergeStill(scene)
  const group = new THREE.Group()
  const waterline = createWaterline(solids)
  const surface = createSurface(waterline)
  const fatherBoat = createFatherBoat(scene.getObjectByName('thuyen_cha'))
  const morningHills = scene.getObjectByName('nui_xa_sang')
  const eveningHills = scene.getObjectByName('nui_xa_chieu')
  const people = layout.people.map(createPerson)
  const villagers = createVillagers(quality)
  group.add(createBackdrop(), scene, surface, fatherBoat.group, villagers.group, ...people.map((person) => person.group))
  let cat: Awaited<ReturnType<typeof loadCat>> = null
  let hasCalled = false
  let lastTime = 0
  let isGone = false

  /** Model người tải lần lượt khi đã đứng ở bến, thiếu file thì giữ khối tạm. */
  async function dressPeople() {
    for (const person of people.filter(({ id }) => MODELLED.includes(id))) {
      const npc = await loadNpc(person.id, quality)
      if (isGone) return
      if (npc) person.wear(npc)
    }
    const loaded = await loadCat(quality)
    if (isGone || !loaded) return
    cat = loaded
    group.add(cat.root)
  }

  return {
    group,
    dispose() {
      isGone = true
      waterline.dispose()
      fatherBoat.dispose()
      villagers.dispose()
      cat?.dispose()
      people.forEach((person) => person.dispose())
    },
    update(time: number, dt: number, camera: THREE.Vector3, visitor: THREE.Vector3, part: DayPart) {
      if (!hasCalled) void dressPeople()
      hasCalled = true
      // thoại dừng game nên dt bằng 0, người đang nói vẫn phải cử động
      const passed = Math.min(0.1, Math.max(0, time - lastTime))
      lastTime = time
      people.forEach((person) => person.update(time, passed, visitor))
      villagers.update(time, dt, visitor, part)
      cat?.update(dt, visitor)
      fatherBoat.update(time)
      if (morningHills) morningHills.visible = part === 'morning'
      if (eveningHills) eveningHills.visible = part !== 'morning'
      surface.position.set(Math.round(camera.x), 0, Math.round(camera.z))
      if (!boat) return
      const { x, z } = boat.position
      boat.position.y = waveHeight(x, z, time)
      boat.rotation.z = (waveHeight(x - 1, z, time) - waveHeight(x + 1, z, time)) * 0.5
    },
  }
}

