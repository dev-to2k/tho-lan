// Cảnh mẫu: rạn san hô có tôm hùm trong hang. Chuẩn hình ảnh chung cho các vùng lặn.
// Mở hero.html?shot=face|den|wide&quality=high|low
import * as THREE from 'three'
import { loadCaustics, loadTexture } from '../engine/assets'
import { PostPipeline } from '../engine/post'
import { SUN_DIR_WATER, setWaterZone, updateWaterForDepth, waterUniforms } from '../engine/water'
import type { Quality } from '../game/types'
import { rememberView } from '../world/scatter'
import { createReefScene, GROUND } from './reef'

interface Shot {
  eye: [number, number, number]
  look: [number, number, number]
  fov: number
}

// Độ cao tính từ mặt cát trước cửa hang
const SHOTS: Record<string, Shot> = {
  face: { eye: [0.16, 0.2, -0.95], look: [0.0, 0.13, -0.25], fov: 50 },
  den: { eye: [0.38, 0.4, -1.75], look: [0.02, 0.42, 0.1], fov: 60 },
  wide: { eye: [1.3, 1.0, -3.3], look: [-0.1, 0.72, 0.6], fov: 70 },
}
const SHADOW = { high: 2048, medium: 1024, low: 1024 }
const SHADOW_RANGE = 4.5

const params = new URLSearchParams(location.search)
const quality = (params.get('quality') ?? 'high') as Quality
const shot = SHOTS[params.get('shot') ?? 'den']
const canvas = document.querySelector<HTMLCanvasElement>('#scene')!

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
renderer.toneMapping = THREE.NoToneMapping
renderer.outputColorSpace = THREE.LinearSRGBColorSpace
renderer.info.autoReset = false
renderer.shadowMap.enabled = SHADOW[quality] > 0
renderer.shadowMap.type = THREE.PCFShadowMap
const post = new PostPipeline(renderer, quality)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(shot.fov, 1, 0.04, 2500)

function createSun() {
  const sun = new THREE.DirectionalLight('#fff3dc', 6.5)
  sun.castShadow = SHADOW[quality] > 0
  sun.shadow.mapSize.setScalar(SHADOW[quality])
  Object.assign(sun.shadow.camera, { left: -SHADOW_RANGE, right: SHADOW_RANGE, top: SHADOW_RANGE, bottom: -SHADOW_RANGE, near: 1, far: 60 })
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.012
  sun.shadow.radius = 2.5
  sun.target.position.set(0, GROUND, 0.2)
  sun.position.copy(sun.target.position).addScaledVector(SUN_DIR_WATER, 30)
  scene.add(sun, sun.target)
}

async function loadSky() {
  const [caustics, waves, sky] = await Promise.all([loadCaustics(), loadTexture('water/waves_n.webp', false), loadTexture('textures/sky.jpg', true)])
  waterUniforms.uCaustics.value = caustics
  waterUniforms.uWavesN.value = waves
  waterUniforms.uSky.value = sky
  sky.mapping = THREE.EquirectangularReflectionMapping
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromEquirectangular(sky).texture
  scene.environmentIntensity = 0.75
  pmrem.dispose()
}

function resize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, post.maxPixelRatio))
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  const buffer = renderer.getDrawingBufferSize(new THREE.Vector2())
  post.setSize(buffer.x, buffer.y)
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
}

/** Camera trôi nhẹ theo nhịp thở, tắt khi chụp để so hai bản cho đúng */
function placeCamera(time: number) {
  const drift = params.has('still') ? 0 : 1
  const [x, y, z] = shot.eye
  camera.position.set(x + Math.sin(time * 0.31) * 0.03 * drift, GROUND + y + Math.sin(time * 0.52) * 0.018 * drift, z)
  camera.lookAt(shot.look[0], GROUND + shot.look[1], shot.look[2])
  camera.updateMatrixWorld()
}

const shadowSpot = new THREE.Vector3(Infinity)
/** Nắng và đá đứng yên: máy yếu chỉ vẽ lại bóng khi người chơi đã đi xa */
function refreshShadow() {
  renderer.shadowMap.autoUpdate = quality !== 'low'
  if (shadowSpot.distanceTo(camera.position) < 2) return
  shadowSpot.copy(camera.position)
  renderer.shadowMap.needsUpdate = true
}

setWaterZone('zone_reef')
await loadSky()
createSun()
const reef = await createReefScene(quality)
scene.add(reef.group, camera)
resize()
window.addEventListener('resize', resize)

let last = 0
renderer.setAnimationLoop((now: number) => {
  const time = now / 1000
  const dt = Math.min(time - last, 0.05)
  last = time
  waterUniforms.uTime.value = time
  placeCamera(time)
  updateWaterForDepth(camera.position.y)
  rememberView(camera)
  reef.update(time, dt, camera.position)
  renderer.info.reset()
  refreshShadow()
  post.render(scene, camera, 0)
})

const stats = () => ({ drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures })
Object.assign(window, { __hero: { stats, scene, camera, renderer }, __ready: true })
