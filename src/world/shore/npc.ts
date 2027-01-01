import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { loadOptional } from '../../engine/assets'
import { underwater } from '../../engine/water'
import type { Quality } from '../../game/types'
import placements from './npcProps.json'
import { standHolding } from './walker'

const LOD_FILL = 0.4 // cao dưới chừng này khung hình thì dùng lưới nhẹ
const ANIMATE_RANGE = 15 // xa hơn thì cử động thưa hơn
const FAR_STEP = 0.15
const FADE = 0.35
const UP = new THREE.Vector3(0, 1, 0)
/** Lúc rảnh và lúc có Bảy bên cạnh. Ông Tư ngồi vá lưới, Bảy tới thì cầm ly cà phê nói chuyện. */
const HABITS: Record<string, string[]> = { npc_tu: ['mend', 'sit'] }
/** Chỗ đặt món nặng xuống đất, cạnh chân. Đòn gánh treo hai rổ nên gốc ở trên cao. */
const ON_GROUND: Record<string, number[]> = { ro_ca: [0.42, 0, 0.22], don_ganh: [-0.42, 0.99, 0] }

interface Placement {
  bone: string | null
  position: number[]
  quaternion: number[]
  from: number
  to: number
  scale?: number
}

type PropTable = Record<string, Record<string, Record<string, Placement>>>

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
  let isLarge = false
  let lowest = 0
  let top = 0
  for (const mesh of bodies) {
    mesh.castShadow = quality !== 'low'
    mesh.receiveShadow = true
    underwater(mesh.material as THREE.MeshStandardMaterial)
    mesh.geometry.computeBoundingBox()
    const { min, max } = mesh.geometry.boundingBox!
    if (mesh.name.endsWith('LOD0')) lowest = Math.min(lowest, min.y)
    top = Math.max(top, max.y)
    // đủ rộng cho mọi dáng, khuất khung hình thì khỏi vẽ
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1.3)
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      const distance = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).distanceTo(camera.position)
      isLarge = ((top - lowest) * camera.projectionMatrix.elements[5]) / (2 * distance) > LOD_FILL
    }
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
      node.traverse((child) => {
        child.castShadow = quality !== 'low'
        child.receiveShadow = true
      })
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
  let owed = 0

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

  return {
    root,
    has: (clip: string) => clips.has(clip),
    /**
     * turn là góc quay đầu thêm, distance là khoảng cách tới Bảy. Không cho clip thì tự chọn theo thói quen.
     * rate là nhịp nhanh chậm của clip, dropped là món đang đặt dưới đất.
     */
    update(dt: number, turn: number, isTalking: boolean, distance: number, clip = isTalking ? company : idle, rate = 1, dropped: string | null = null) {
      const isNear = isLarge && quality !== 'low'
      isLarge = false // lần vẽ tới sẽ đo lại, khuất khung hình thì giữ lưới nhẹ
      for (const mesh of bodies) mesh.visible = mesh.name.endsWith('LOD0') === isNear
      owed += dt
      if (hasStarted && distance > ANIMATE_RANGE && owed < FAR_STEP) return
      const step = hasStarted ? owed / FADE : 1
      for (const move of moves) move.weight = THREE.MathUtils.clamp(move.weight + (move.name === clip ? step : -step), 0, 1)
      const total = moves.reduce((sum, { weight }) => sum + weight, 0) || 1
      for (const { name, weight, action } of moves) {
        action.setEffectiveWeight(weight / total)
        action.timeScale = name === clip ? rate : 1
      }
      head.quaternion.copy(headInClip)
      mixer.update(owed)
      headInClip.copy(head.quaternion)
      head.quaternion.premultiply(extraTurn.setFromAxisAngle(UP, turn))
      showProps(clip, dropped, isNear)
      hasStarted = true
      owed = 0
    },
    dispose() {
      mixer.stopAllAction()
      bodies.forEach((mesh) => mesh.skeleton.dispose())
    },
  }
}

export type Npc = NonNullable<Awaited<ReturnType<typeof loadNpc>>>
