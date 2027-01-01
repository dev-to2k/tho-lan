// Trang xem từng con vật dưới nước, mở bằng soi-con-vat.html.
// Gửi link một con: ?model=blue_crab&clip=threat, thêm &vung=vach|vinh, &ban=nhe, &den=1 nếu cần
import * as THREE from 'three'
import './creatureViewer.css'
import { loadCaustics, loadModel, loadTexture } from './engine/assets'
import { PostPipeline } from './engine/post'
import { SUN_DIR_WATER, setWaterZone, underwater, updateWaterForDepth, waterUniforms } from './engine/water'
import type { Quality, ZoneId } from './game/types'
import { antennaPatch, markAntennae, poseAntennae } from './world/antennae'
import { createBackdrop } from './world/surface'

interface Entry {
  file: string
  name: string
  /** Chỉ cá mới có: chiều dài thật, mét. Cá lơ lửng và uốn mình bằng shader */
  fishLength?: number
  /** Vỏ và râu được chỉnh thêm trong game, xem prepareMaterial ở world/creatures.ts */
  brightShell?: boolean
}

const ENTRIES: Entry[] = [
  { file: 'blue_lobster', name: 'Tôm hùm xanh', brightShell: true },
  { file: 'blue_crab', name: 'Ghẹ xanh' },
  { file: 'ornate_lobster', name: 'Tôm hùm bông' },
  { file: 'king_crab', name: 'Cua hoàng đế' },
  { file: 'spiny_lobster', name: 'Tôm hùm gai' },
  { file: 'butterflyfish', name: 'Cá bướm', fishLength: 0.18 },
  { file: 'chromis', name: 'Cá thia xanh', fishLength: 0.085 },
  { file: 'parrotfish', name: 'Cá mó', fishLength: 0.38 },
  { file: 'fish_a', name: 'Cá miền', fishLength: 0.24 },
  { file: 'fish_b', name: 'Cá thia sọc', fishLength: 0.15 },
  { file: 'grouper', name: 'Cá mú', fishLength: 0.75 },
  { file: 'saithe', name: 'Cá tuyết đen', fishLength: 0.48 },
  { file: 'cod', name: 'Cá tuyết', fishLength: 0.8 },
  { file: 'shark', name: 'Cá mập', fishLength: 2 },
]

const CLIP_NAMES: Record<string, string> = {
  idle: 'Đứng yên',
  walk: 'Đi',
  alert: 'Cảnh giác',
  threat: 'Giơ càng dọa',
  flee: 'Bỏ chạy',
  buried: 'Vùi cát',
  grabbed: 'Bị cầm',
}

interface Place {
  id: string
  name: string
  water: ZoneId
  depth: number
}

// Vách Hòn Mây chưa có màu nước riêng trong water.ts: tạm lấy nước rạn ở độ sâu của vách
const PLACES: Place[] = [
  { id: 'ran', name: 'Rạn', water: 'zone_reef', depth: 5 },
  { id: 'vach', name: 'Vách Hòn Mây', water: 'zone_reef', depth: 16 },
  { id: 'vinh', name: 'Vịnh Sương', water: 'zone_fjord', depth: 17 },
]

const VERSIONS = [
  { id: 'day-du', name: 'Bản máy tính' },
  { id: 'nhe', name: 'Bản nhẹ' },
]

const isTouch = matchMedia('(pointer: coarse)').matches
const HINT = isTouch ? 'Kéo để xoay, chụm hai ngón để lại gần' : 'Kéo để xoay, cuộn để lại gần. Bàn phím: mũi tên, + và −'

const FADE_SEC = 0.35
const FOV = 40
/** Camera luôn cao hơn cát ngần này, mét */
const SAND_MARGIN = 0.04
const ZOOM = { min: 0.4, max: 2.2, step: 1.25 }
/** Độ sáng đèn trên con vật: đủ hiện màu thật dưới vịnh tối mà vỏ không cháy trắng */
const LAMP_LIGHT = 5

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const params = new URLSearchParams(location.search)
const canvas = find<HTMLCanvasElement>('scene')

const state = {
  entry: ENTRIES[0],
  clip: params.get('clip') ?? 'idle',
  place: PLACES.find(({ id }) => id === params.get('vung')) ?? PLACES[0],
  light: params.get('ban') === 'nhe',
  lamp: params.get('den') === '1',
}

// ---------- File ----------

/** Máy chủ có thể trả trang HTML cho file thiếu, nên phải xem cả loại nội dung */
async function exists(name: string) {
  try {
    const { ok, headers } = await fetch(`./assets/creatures/${name}.glb`, { method: 'HEAD' })
    return ok && !headers.get('content-type')?.includes('html')
  } catch {
    // mất mạng: cứ cho hiện, bấm vào sẽ báo lỗi tải
    return true
  }
}

/** Luôn lấy file gốc, kể cả trên điện thoại, để ai mở cũng thấy cùng một con */
const loadCreature = (name: string) => loadModel(`../assets/creatures/${name}.glb`)

/** Bản nhẹ có hai kiểu đặt tên */
async function findLight({ file }: Entry) {
  for (const name of [`${file}_lod1`, `${file}_lite`]) if (await exists(name)) return name
  return null
}

// ---------- Cá ----------

const swim = { value: 0 }

/** Cùng công thức uốn mình với world/fish.ts. Thân dài 1, mũi +Z. */
const SWIM_VERTEX = /* glsl */ `
  float tail = 0.5 - position.z;
  float amp = 0.006 + 0.075 * tail * tail;
  float wave = uSwim - tail * 4.2;
  float side = sin(wave) * amp;
  float slope = -4.2 * cos(wave) * amp + sin(wave) * 0.15 * tail;`

function prepareFish(mesh: THREE.Mesh, length: number) {
  mesh.geometry.computeBoundingBox()
  const { max, min } = mesh.geometry.boundingBox!
  const scale = 1 / (max.z - min.z)
  mesh.geometry.scale(scale, scale, scale)
  mesh.scale.setScalar(length)
  const material = mesh.material as THREE.MeshStandardMaterial
  material.side = THREE.DoubleSide
  underwater(material, {
    key: 'viewer-fish',
    patch: (shader) => {
      shader.uniforms.uSwim = swim
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uSwim;')
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${SWIM_VERTEX}\nobjectNormal.z += slope * objectNormal.x;`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += side;')
    },
  })
}

// ---------- Con vật đang xem ----------

class Specimen {
  entry: Entry
  root: THREE.Object3D
  clips: string[]
  size = new THREE.Vector3()
  /** Giữa thân so với mặt cát */
  center = new THREE.Vector3()
  private mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  private current = ''
  /** Đang được nhấc khỏi cát bao nhiêu, mét */
  lift = 0

  constructor(entry: Entry, root: THREE.Object3D, clips: THREE.AnimationClip[]) {
    this.entry = entry
    this.root = root
    root.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (mesh.isMesh) this.prepare(mesh)
    })
    const box = new THREE.Box3().setFromObject(root)
    box.getSize(this.size)
    box.getCenter(this.center)
    if (entry.fishLength) this.center.y += this.floatHeight
    // râu dài kéo tâm hộp ra trước, kéo bớt về thân
    else this.center.z *= 0.5
    this.mixer = new THREE.AnimationMixer(root)
    const posed = entry.brightShell ? poseAntennae(clips) : clips
    posed.forEach((clip) => this.actions.set(clip.name, this.mixer.clipAction(clip)))
    const order = Object.keys(CLIP_NAMES)
    const rank = (name: string) => (order.includes(name) ? order.indexOf(name) : order.length)
    this.clips = [...this.actions.keys()].sort((a, b) => rank(a) - rank(b))
  }

  private get floatHeight() {
    return 0.25 + (this.entry.fishLength ?? 0) * 0.5
  }

  private prepare(mesh: THREE.Mesh) {
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    if (this.entry.fishLength) return prepareFish(mesh, this.entry.fishLength)
    const material = mesh.material as THREE.MeshStandardMaterial
    if (!this.entry.brightShell) return void underwater(material)
    material.color.setScalar(2.2)
    markAntennae(mesh as THREE.SkinnedMesh)
    underwater(material, { key: 'antennae', patch: antennaPatch })
  }

  play(name: string) {
    const next = this.actions.get(name)
    if (!next || this.current === name) return
    this.actions.get(this.current)?.fadeOut(FADE_SEC)
    next.reset().fadeIn(this.current ? FADE_SEC : 0).play()
    this.current = name
  }

  update(seconds: number, dt: number, sandY: number) {
    const { entry, root } = this
    if (entry.fishLength) {
      swim.value += (4.4 + 0.9 / Math.sqrt(entry.fishLength)) * dt
      root.position.y = sandY + this.floatHeight + Math.sin(seconds * 0.9) * entry.fishLength * 0.03
      root.rotation.y = Math.sin(seconds * 0.35) * 0.12
      return
    }
    this.mixer.update(dt)
    // bị cầm thì nhấc khỏi cát cho chân buông xuống
    const lift = this.current === 'grabbed' ? this.size.y * 0.8 : 0
    this.lift = THREE.MathUtils.damp(this.lift, lift, 8, dt)
    root.position.y = sandY + this.lift
  }

  dispose() {
    this.mixer.stopAllAction()
    this.root.traverse((node) => {
      const mesh = node as THREE.Mesh
      if (!mesh.isMesh) return
      const material = mesh.material as THREE.MeshStandardMaterial
      mesh.geometry.dispose()
      ;[material.map, material.normalMap, material.roughnessMap, material.metalnessMap, material.aoMap].forEach((map) => map?.dispose())
      material.dispose()
    })
  }
}

// ---------- Cảnh ----------

/** Máy tính vẽ kỹ nhất, điện thoại một nấc thấp hơn nhưng vẫn có bóng đổ */
function pickQuality(): Quality {
  const forced = params.get('quality')
  if (forced === 'low' || forced === 'medium' || forced === 'high') return forced
  return isTouch ? 'medium' : 'high'
}

class Stage {
  specimen: Specimen | null = null
  private renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  private post = new PostPipeline(this.renderer, pickQuality())
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.02, 100)
  private sun = new THREE.DirectionalLight('#fff3dc', 6.5)
  private lamp = new THREE.SpotLight('#fff0d8', 0, 26, 0.42, 0.55, 1.6)
  private sand = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2))
  private view = { azimuth: 0.6, elevation: 0.35, zoom: 1 }
  /** Góc nhìn thật, đuổi theo view cho êm */
  private shown = { ...this.view }
  private target = new THREE.Vector3()
  private last = 0
  private renderScale = 1
  private frameTimes: number[] = []

  constructor() {
    const { renderer, sun, lamp, camera, scene } = this
    renderer.toneMapping = THREE.NoToneMapping
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.normalBias = 0.004
    camera.add(lamp, lamp.target)
    scene.add(camera, sun, sun.target, createBackdrop())
    new ResizeObserver(this.resize).observe(canvas.parentElement!)
    this.resize()
  }

  async load() {
    const [caustics, waves, sky, map, normalMap] = await Promise.all([
      loadCaustics(),
      loadTexture('water/waves_n.webp', false),
      loadTexture('textures/sky.jpg', true),
      loadTexture('textures/sand_color.webp', true),
      loadTexture('textures/sand_normal.webp', false),
    ])
    waterUniforms.uCaustics.value = caustics
    waterUniforms.uWavesN.value = waves
    waterUniforms.uSky.value = sky
    sky.mapping = THREE.EquirectangularReflectionMapping
    const pmrem = new THREE.PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromEquirectangular(sky).texture
    this.scene.environmentIntensity = 0.75
    pmrem.dispose()
    map.repeat.set(30, 30)
    normalMap.repeat.set(30, 30)
    this.sand.material = underwater(new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.95 }))
    this.sand.receiveShadow = true
    this.scene.add(this.sand)
    this.renderer.setAnimationLoop(this.frame)
  }

  show(specimen: Specimen | null) {
    const before = this.specimen
    if (before) {
      this.scene.remove(before.root)
      before.dispose()
    }
    this.specimen = specimen
    if (!specimen) return
    this.scene.add(specimen.root)
    const isSame = before?.entry === specimen.entry
    if (!isSame) {
      // cá đẹp nhất khi nhìn ngang, tôm cua thì chéo từ trên xuống
      this.view = specimen.entry.fishLength ? { azimuth: 1.15, elevation: 0.12, zoom: 1 } : { azimuth: 0.6, elevation: 0.42, zoom: 1 }
      this.shown = { ...this.view }
    }
    const range = specimen.size.length()
    Object.assign(this.sun.shadow.camera, { left: -range, right: range, top: range, bottom: -range, near: 1, far: 20 })
    this.sun.shadow.camera.updateProjectionMatrix()
  }

  turn(azimuth: number, elevation: number) {
    this.view.azimuth += azimuth
    this.view.elevation = THREE.MathUtils.clamp(this.view.elevation + elevation, -1.2, 1.45)
    this.view.elevation = Math.max(this.view.elevation, this.lowest(this.view.zoom))
  }

  zoom(factor: number) {
    this.view.zoom = THREE.MathUtils.clamp(this.view.zoom * factor, ZOOM.min, ZOOM.max)
  }

  /** Khoảng cách vừa khung, kể cả khung hẹp của điện thoại */
  private distance(zoom: number) {
    if (!this.specimen) return 1
    const { x, y, z } = this.specimen.size
    const half = Math.tan(THREE.MathUtils.degToRad(FOV / 2))
    // tôm cua tính theo sải chân, râu được phép chìa ra ngoài khung
    const across = this.specimen.entry.fishLength ? Math.hypot(x, z) : x * 1.3
    const wide = across / 2 / (half * this.camera.aspect)
    const tall = (y + Math.min(x, z) * 0.6) / 2 / half
    return Math.max(wide, tall) * 1.15 * zoom
  }

  /** Góc thấp nhất mà camera chưa chạm cát */
  private lowest(zoom: number) {
    const height = this.specimen?.center.y ?? 0
    return Math.asin(THREE.MathUtils.clamp((SAND_MARGIN - height) / this.distance(zoom), -1, 1))
  }

  private placeCamera(dt: number, sandY: number) {
    const { view, shown, camera, target, specimen } = this
    shown.azimuth = THREE.MathUtils.damp(shown.azimuth, view.azimuth, 12, dt)
    shown.elevation = THREE.MathUtils.damp(shown.elevation, view.elevation, 12, dt)
    shown.zoom = THREE.MathUtils.damp(shown.zoom, view.zoom, 12, dt)
    const elevation = Math.max(shown.elevation, this.lowest(shown.zoom))
    const distance = this.distance(shown.zoom)
    if (specimen) target.copy(specimen.center)
    target.y += sandY + (specimen?.lift ?? 0)
    camera.position.setFromSphericalCoords(distance, Math.PI / 2 - elevation, shown.azimuth).add(target)
    camera.lookAt(target)
    // đèn cầm tay lệch khỏi mắt, sáng đều dù nhìn gần hay xa
    const offset = Math.min(1, distance / 2)
    this.lamp.position.set(0.18 * offset, 0.12 * offset, 0)
    this.lamp.target.position.set(0, 0, -distance)
    this.lamp.intensity = state.lamp ? LAMP_LIGHT * distance ** 1.6 : 0
  }

  private frame = (now: number) => {
    const seconds = now / 1000
    const elapsed = seconds - this.last
    const dt = Math.min(elapsed, 0.1)
    this.last = seconds
    this.keepSmooth(elapsed)
    const sandY = -state.place.depth
    this.sand.position.y = sandY
    this.specimen?.update(seconds, dt, sandY)
    this.target.set(0, 0, 0)
    this.placeCamera(dt, sandY)
    this.sun.target.position.copy(this.target)
    this.sun.position.copy(SUN_DIR_WATER).multiplyScalar(8).add(this.target)
    waterUniforms.uTime.value = seconds
    updateWaterForDepth(this.camera.position.y)
    this.post.render(this.scene, this.camera, state.lamp ? 1 : 0)
  }

  /** Máy vẽ không kịp thì hạ độ phân giải từng nấc, như trong game */
  private keepSmooth(elapsed: number) {
    // bỏ quãng trang nằm ở thẻ khác
    if (elapsed < 1) this.frameTimes.push(elapsed)
    if (this.frameTimes.length < 60) return
    const mean = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length
    this.frameTimes.length = 0
    if (mean < 1 / 30 || this.renderScale <= 0.5) return
    this.renderScale = Math.max(0.5, this.renderScale - 0.12)
    this.resize()
  }

  private resize = () => {
    const { clientWidth: width, clientHeight: height } = canvas.parentElement!
    if (width === 0 || height === 0) return
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.post.maxPixelRatio) * this.renderScale)
    this.renderer.setSize(width, height, false)
    const buffer = this.renderer.getDrawingBufferSize(new THREE.Vector2())
    this.post.setSize(buffer.x, buffer.y)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
  }
}

// ---------- Chuột, ngón tay, bàn phím ----------

const KEYS: Record<string, (stage: Stage) => void> = {
  ArrowLeft: (stage) => stage.turn(-0.2, 0),
  ArrowRight: (stage) => stage.turn(0.2, 0),
  ArrowUp: (stage) => stage.turn(0, 0.12),
  ArrowDown: (stage) => stage.turn(0, -0.12),
  '+': (stage) => stage.zoom(1 / ZOOM.step),
  '=': (stage) => stage.zoom(1 / ZOOM.step),
  '-': (stage) => stage.zoom(ZOOM.step),
}

function attachControls(stage: Stage) {
  const fingers = new Map<number, { x: number; y: number }>()
  const spread = () => {
    const [a, b] = [...fingers.values()]
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId)
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  })
  canvas.addEventListener('pointermove', (event) => {
    const finger = fingers.get(event.pointerId)
    if (!finger) return
    const before = fingers.size === 2 ? spread() : 0
    const dx = event.clientX - finger.x
    const dy = event.clientY - finger.y
    finger.x = event.clientX
    finger.y = event.clientY
    if (fingers.size === 1) stage.turn(-dx * 0.008, dy * 0.006)
    if (fingers.size === 2) stage.zoom(before / Math.max(spread(), 1))
  })
  const release = (event: PointerEvent) => fingers.delete(event.pointerId)
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault()
      stage.zoom(Math.exp(THREE.MathUtils.clamp(event.deltaY, -120, 120) * 0.0015))
    },
    { passive: false },
  )
  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || !KEYS[event.key]) return
    event.preventDefault()
    KEYS[event.key](stage)
  })
  find('closer').addEventListener('click', () => stage.zoom(1 / ZOOM.step))
  find('farther').addEventListener('click', () => stage.zoom(ZOOM.step))
}

// ---------- Nút và chữ ----------

interface Choice {
  id: string
  name: string
}

/** Một hàng nút chỉ chọn được một */
function fillChoices(id: string, choices: Choice[], pick: (id: string) => void) {
  const buttons = choices.map((choice) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = choice.name
    button.dataset.id = choice.id
    button.addEventListener('click', () => pick(choice.id))
    return button
  })
  find(id).replaceChildren(...buttons)
}

function markChoice(id: string, chosen: string) {
  find(id).querySelectorAll('button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.id === chosen)))
}

function say(text: string, retry: (() => void) | null = null) {
  find('status').textContent = text
  find('retry').hidden = !retry
  find('retry').onclick = retry
}

function syncPage() {
  const { entry, clip, place, light, lamp } = state
  find('name').textContent = entry.name
  canvas.setAttribute('aria-label', `${entry.name} dưới nước. Phím mũi tên để xoay, phím cộng trừ để lại gần hoặc ra xa`)
  find('lamp').textContent = lamp ? 'Tắt đèn lặn' : 'Bật đèn lặn'
  markChoice('models', entry.file)
  markChoice('clips', clip)
  markChoice('zones', place.id)
  markChoice('versions', light ? 'nhe' : 'day-du')
  const query = new URLSearchParams({ model: entry.file })
  if (!entry.fishLength) query.set('clip', clip)
  if (place !== PLACES[0]) query.set('vung', place.id)
  if (light) query.set('ban', 'nhe')
  if (lamp) query.set('den', '1')
  const quality = params.get('quality')
  if (quality) query.set('quality', quality)
  history.replaceState(null, '', `?${query}`)
}

// ---------- Chạy ----------

let loadCount = 0

async function showEntry(stage: Stage, entry: Entry) {
  const ticket = ++loadCount
  state.entry = entry
  say(`Đang tải ${entry.name}…`)
  find('hint').textContent = HINT
  syncPage()
  // đổi sang con khác thì cất con cũ, đổi bản của cùng con thì giữ lại tới khi tải xong
  if (stage.specimen && stage.specimen.entry !== entry) stage.show(null)
  const lightFile = await findLight(entry)
  if (ticket !== loadCount) return
  if (!lightFile) state.light = false
  find('versions-group').hidden = !lightFile
  const file = state.light && lightFile ? lightFile : entry.file
  const gltf = await loadCreature(file).catch((error) => {
    console.warn('Không tải được', file, error)
    return null
  })
  if (ticket !== loadCount) return
  if (!gltf) {
    find('clips-group').hidden = !stage.specimen
    return say(`Không tải được ${entry.name}. Kiểm tra mạng rồi bấm Thử lại.`, () => void showEntry(stage, entry))
  }
  const specimen = new Specimen(entry, gltf.scene, gltf.animations)
  const { clips } = specimen
  if (clips.length > 0 && !clips.includes(state.clip)) state.clip = clips.includes('idle') ? 'idle' : clips[0]
  const choices = clips.map((id) => ({ id, name: CLIP_NAMES[id] ?? id }))
  fillChoices('clips', choices, (clip) => {
    state.clip = clip
    stage.specimen?.play(clip)
    syncPage()
  })
  find('clips-group').hidden = clips.length === 0
  specimen.play(state.clip)
  stage.show(specimen)
  say('')
  syncPage()
}

function createStage() {
  try {
    return new Stage()
  } catch (error) {
    console.warn('Không mở được WebGL', error)
    return null
  }
}

async function start() {
  const stage = createStage()
  if (!stage) return say('Trình duyệt này không mở được hình 3D. Thử Chrome hoặc Safari bản mới.')
  const reload = () => location.reload()
  const found = await Promise.all(ENTRIES.map(({ file }) => exists(file)))
  const entries = ENTRIES.filter((_, i) => found[i])
  if (entries.length === 0) return say('Chưa có con vật nào để xem.', reload)
  setWaterZone(state.place.water)
  try {
    await stage.load()
  } catch (error) {
    console.warn('Không tải được cảnh', error)
    return say('Không tải được cảnh dưới nước. Kiểm tra mạng rồi bấm Thử lại.', reload)
  }
  attachControls(stage)
  fillChoices('models', entries.map(({ file, name }) => ({ id: file, name })), (file) => {
    const entry = entries.find((one) => one.file === file)!
    if (entry !== state.entry || !stage.specimen) void showEntry(stage, entry)
  })
  fillChoices('zones', PLACES, (id) => {
    state.place = PLACES.find((place) => place.id === id)!
    setWaterZone(state.place.water)
    syncPage()
  })
  fillChoices('versions', VERSIONS, (id) => {
    const light = id === 'nhe'
    if (light === state.light) return
    state.light = light
    void showEntry(stage, state.entry)
  })
  find('lamp').addEventListener('click', () => {
    state.lamp = !state.lamp
    syncPage()
  })
  const wanted = params.get('model')
  const linked = entries.find(({ file }) => file === wanted)
  await showEntry(stage, linked ?? entries[0])
  if (wanted && !linked) find('hint').textContent = `Link này trỏ tới con vật chưa có, đang xem ${state.entry.name}`
  find('models').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'center' })
}

void start()
