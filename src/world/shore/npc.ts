import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { loadOptional } from '../../engine/assets'
import { underwater } from '../../engine/water'
import type { Quality } from '../../game/types'
import { createContactShadow } from '../contactShadow'
import { createPace } from './eye'
import placements from '../npc/do_nghe.json'
import { standHolding } from './walker'

const FADE = 0.35
const UP = new THREE.Vector3(0, 1, 0)
/** Lúc rảnh và lúc có Bảy bên cạnh. Ông Tư ngồi vá lưới, Bảy tới thì cầm ly cà phê nói chuyện. */
const HABITS: Record<string, string[]> = { npc_tu: ['mend', 'sit'] }
/** Chỗ đặt món nặng xuống đất, cạnh chân. Đòn gánh treo hai rổ nên gốc ở trên cao. */
const ON_GROUND: Record<string, number[]> = { ro_ca: [0.42, 0, 0.22], don_ganh: [-0.42, 0.99, 0] }

/** Dưới mái, mặt người nhận thêm ánh hắt từ nền xi măng và trời sau lưng người nhìn. Hơi ấm màu cát */
const SHADE_FILL = 'vec3(1.7, 1.62, 1.5)'

interface Placement {
  bone: string | null
  position: number[]
  quaternion: number[]
  from: number
  to: number
  scale?: number
}

type PropTable = Record<string, Record<string, Record<string, Placement>>>

type Beat = NonNullable<ReturnType<ReturnType<typeof createPace>['next']>>

/** Bộ đồ nghề dùng chung, tải một lần. */
let propsFile: ReturnType<typeof loadOptional> | null = null

async function loadProps() {
  propsFile ??= loadOptional('npc/do_nghe.glb').then((gltf) => {
    gltf?.scene.traverse((node) => {
      if (node instanceof THREE.Mesh) underwater(node.material)
    })
    return gltf
  })
  return (await propsFile)?.scene ?? null
}

/** Da và vải của người ở bến: sáng hơn khi đứng trong bóng. Riêng mặt: nắng không lọt vào hốc mũi, khóe miệng */
function lightPerson(material: THREE.MeshStandardMaterial) {
  underwater(material)
  const { onBeforeCompile, customProgramCacheKey } = material
  const isFace = material.name.includes('_face')
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer)
    if (isFace) shader.defines = { ...shader.defines, IS_FACE: '' }
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <aomap_fragment>',
      /* glsl */ `#include <aomap_fragment>
      // chỗ có nắng thì thôi, không thì áo trắng cháy sáng
      float sunny = clamp(dot(reflectedLight.directDiffuse, vec3(1.0)) / max(dot(reflectedLight.indirectDiffuse, vec3(1.0)), 1e-4), 0.0, 1.0);
      reflectedLight.indirectDiffuse *= mix(${SHADE_FILL}, vec3(1.0), sunny);
      #if defined(IS_FACE) && defined(USE_AOMAP)
        float hollow = smoothstep(0.25, 0.6, ambientOcclusion);
        reflectedLight.directDiffuse *= hollow;
        reflectedLight.directSpecular *= hollow;
      #endif`,
    )
  }
  material.customProgramCacheKey = () => `${customProgramCacheKey.call(material)}-person-${isFace}`
  // tóc là thẻ cắt alpha: nhờ khử răng cưa của khung hình làm mềm mép
  if (material.name === 'toc') material.alphaToCoverage = true
}

/** Ghế đẩu gỗ, mặt ghế ở gốc */
function createStool() {
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
  const legs = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([x, z]) => box(0.035, 0.32, 0.035, x * 0.12, -0.19, z * 0.1))
  const geometry = mergeGeometries([box(0.32, 0.03, 0.27, 0, -0.015, 0), box(0.24, 0.025, 0.02, 0, -0.2, 0.1), box(0.24, 0.025, 0.02, 0, -0.2, -0.1), ...legs])
  return new THREE.Mesh(geometry, underwater(new THREE.MeshStandardMaterial({ color: '#7d5c3a', roughness: 0.85 })))
}

/** Người ở bến có model riêng. Thiếu file thì trả về null. */
export async function loadNpc(id: string, quality: Quality) {
  const [gltf, kit] = await Promise.all([loadOptional(`npc/${id}.glb`), loadProps()])
  if (!gltf) return null
  const root = gltf.scene
  const bodies: THREE.SkinnedMesh[] = []
  root.traverse((node) => {
    if (node instanceof THREE.SkinnedMesh) bodies.push(node)
  })
  let lowest = 0
  for (const mesh of bodies) {
    mesh.receiveShadow = true
    lightPerson(mesh.material as THREE.MeshStandardMaterial)
    mesh.geometry.computeBoundingBox()
    if (mesh.name.endsWith('LOD0')) lowest = Math.min(lowest, mesh.geometry.boundingBox!.min.y)
    // đủ rộng cho mọi dáng, khuất khung hình thì khỏi vẽ
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.3)
  }
  // gốc model ở hông: nâng lên cho bàn chân chạm đất
  root.position.y = -lowest

  // --- Đồ nghề: món nào đi với clip nào, gắn vào xương nào ---

  const props: { clip: string; from: number; to: number; near: THREE.Object3D; far: THREE.Object3D }[] = []

  function addProp(clip: string, item: string, { bone, position, quaternion, from, to, scale = 1 }: Placement) {
    const source = item === 'seat' ? createStool() : kit?.getObjectByName(item)
    const parent = bone ? root.getObjectByName(bone) : root
    if (!source || !parent) return // quầy, giàn phơi: đã có sẵn ở bến
    const place = (model: THREE.Object3D) => {
      const node = model.clone()
      node.position.fromArray(position)
      if (!bone) node.position.y += lowest
      node.quaternion.fromArray(quaternion)
      node.scale.setScalar(scale)
      node.visible = false
      node.traverse((child) => (child.receiveShadow = true))
      parent.add(node)
      return node
    }
    const near = place(source)
    const light = kit?.getObjectByName(`${item}_LOD1`)
    props.push({ clip, from, to, near, far: light ? place(light) : near })
  }

  const table = (placements as PropTable)[id.replace('npc_', '')] ?? {}
  for (const [clip, items] of Object.entries(table)) {
    for (const [item, placement] of Object.entries(items)) addProp(clip, item, placement)
    if (clip === 'carry') for (const [item, placement] of Object.entries(items)) addProp('hold', item, placement)
  }
  for (const [item, position] of Object.entries(ON_GROUND)) {
    addProp(`down:${item}`, item, { bone: null, position, quaternion: [0, 0, 0, 1], from: 0, to: 1 })
  }

  // --- Cử động ---

  const mixer = new THREE.AnimationMixer(root)
  const clips = new Map(gltf.animations.map((clip) => [clip.name, clip]))
  const [standing, carrying] = [clips.get('stand'), clips.get('carry')]
  if (standing && carrying) clips.set('hold', standHolding(standing, carrying))
  const moves = [...clips].map(([name, clip]) => ({ name, weight: 0, action: mixer.clipAction(clip).play().setEffectiveWeight(0) }))
  const [idle, company] = HABITS[id] ?? ['stand', 'talk']
  const head = root.getObjectByName('head')!
  /** đầu theo đúng clip, trước khi quay thêm về phía Bảy */
  const headInClip = head.quaternion.clone()
  const extraTurn = new THREE.Quaternion()
  let hasStarted = false
  const pace = createPace()
  const casters: THREE.Object3D[] = []
  root.traverse((node) => {
    if (node instanceof THREE.Mesh) casters.push(node)
  })
  /** vệt tối dưới chân thay cho bóng nắng, của dân làng thì villagers.ts vẽ gộp */
  const blob = createContactShadow([0.7, 0.7])
  blob.position.y += lowest
  if (id.startsWith('npc_')) root.add(blob)

  // Dáng chỉ đổi khi tới nhịp, giữa hai nhịp thì khỏi tính lại ma trận và xương ở mỗi lượt vẽ.
  let hasMoved = true
  let isSkinOld = true
  root.updateMatrixWorld = () => {
    if (!hasMoved) return
    THREE.Object3D.prototype.updateMatrixWorld.call(root, true)
    hasMoved = false
    isSkinOld = true
  }
  const { skeleton } = bodies[0]
  skeleton.update = () => {
    if (isSkinOld) THREE.Skeleton.prototype.update.call(skeleton)
    isSkinOld = false
  }

  function showProps(clip: string, dropped: string | null, isNear: boolean) {
    const now = moves.find(({ name }) => name === clip)?.action
    const part = now ? now.time / now.getClip().duration : 0
    for (const { clip: owner, from, to, near, far } of props) {
      const isHeld = (owner === clip || owner === '*') && part >= from && part <= to
      const isShown = isHeld || owner === `down:${dropped}`
      near.visible = far.visible = false
      if (isShown) (isNear ? near : far).visible = true
    }
  }

  /**
   * Đặt dáng cho khung này. turn là góc quay đầu thêm, rate là nhịp nhanh chậm của clip,
   * dropped là món đang đặt dưới đất.
   */
  function pose({ dt, isLarge, isNear }: Beat, turn: number, clip: string, rate = 1, dropped: string | null = null) {
    for (const mesh of bodies) mesh.visible = mesh.name.endsWith('LOD0') === isLarge
    const hasShadow = isNear && quality !== 'low'
    for (const caster of casters) caster.castShadow = hasShadow
    blob.visible = !hasShadow
    const step = hasStarted ? dt / FADE : 1
    for (const move of moves) move.weight = THREE.MathUtils.clamp(move.weight + (move.name === clip ? step : -step), 0, 1)
    const total = moves.reduce((sum, { weight }) => sum + weight, 0) || 1
    for (const { name, weight, action } of moves) {
      action.setEffectiveWeight(weight / total)
      action.timeScale = name === clip ? rate : 1
    }
    head.quaternion.copy(headInClip)
    mixer.update(dt)
    headInClip.copy(head.quaternion)
    head.quaternion.premultiply(extraTurn.setFromAxisAngle(UP, turn))
    showProps(clip, dropped, isLarge)
    hasStarted = true
    hasMoved = true
  }

  return {
    root,
    has: (clip: string) => clips.has(clip),
    pose,
    /** Người đứng một chỗ: tự giữ nhịp, tự chọn clip theo thói quen. */
    update(dt: number, turn: number, isTalking: boolean, _distance: number) {
      const beat = pace.next(root.parent!.position, dt)
      root.visible = pace.isSeen
      if (beat) pose(beat, turn, isTalking ? company : idle)
    },
    dispose() {
      mixer.stopAllAction()
      skeleton.dispose()
    },
  }
}

export type Npc = NonNullable<Awaited<ReturnType<typeof loadNpc>>>
