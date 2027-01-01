// Trang soi một con vật dưới nước, không vào bản phát hành.
// ?schools=zone_reef&x=0&y=-3&z=6&yaw=0&t=8 để xem đàn cá trong địa hình thật
// ?model=king_crab&clip=walk&t=0.4&az=35&el=20&dist=0.8&depth=5&zone=zone_reef&spin=1
import * as THREE from 'three'
import { loadCaustics, loadModel, loadTexture } from './engine/assets'
import { PostPipeline } from './engine/post'
import { SUN_DIR_WATER, setWaterZone, underwater, updateWaterForDepth, waterUniforms } from './engine/water'
import type { Quality, ZoneId } from './game/types'
import { createFish } from './world/fish'
import { createBackdrop } from './world/surface'
import { rememberView } from './world/scatter'
import { createSite, createTerrain } from './world/terrain'

const params = new URLSearchParams(location.search)
const number = (name: string, fallback: number) => Number(params.get(name) ?? fallback)
const depth = number('depth', 5)
const time = params.get('t')

const renderer = new THREE.WebGLRenderer({ canvas: document.querySelector<HTMLCanvasElement>('#scene')!, preserveDrawingBuffer: true })
renderer.toneMapping = THREE.NoToneMapping
renderer.outputColorSpace = THREE.LinearSRGBColorSpace
renderer.shadowMap.enabled = true
renderer.setSize(innerWidth, innerHeight, false)
const post = new PostPipeline(renderer, 'medium')
post.setSize(innerWidth, innerHeight)
const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, 0.02, 100)

const [caustics, waves, sky, sandColor, sandNormal] = await Promise.all([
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
scene.environment = new THREE.PMREMGenerator(renderer).fromEquirectangular(sky).texture
scene.environmentIntensity = 0.75
setWaterZone((params.get('zone') ?? 'zone_reef') as ZoneId)

const sun = new THREE.DirectionalLight('#fff3dc', 6.5)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -1.5, right: 1.5, top: 1.5, bottom: -1.5, near: 1, far: 20 })
sun.shadow.normalBias = 0.004
sun.target.position.set(0, -depth, 0)
sun.position.copy(SUN_DIR_WATER).multiplyScalar(8).add(sun.target.position)
scene.add(sun, sun.target)

sandColor.repeat.set(20, 20)
sandNormal.repeat.set(20, 20)
const sand = new THREE.Mesh(
  new THREE.PlaneGeometry(40, 40).rotateX(-Math.PI / 2),
  underwater(new THREE.MeshStandardMaterial({ map: sandColor, normalMap: sandNormal, roughness: 0.95 })),
)
sand.position.y = -depth
sand.receiveShadow = true
scene.add(sand)

scene.add(createBackdrop())

const gltf = await loadModel(`creatures/${params.get('model') ?? 'king_crab'}.glb`)
let triangles = 0
gltf.scene.traverse((node) => {
  const mesh = node as THREE.Mesh
  if (!mesh.isMesh) return
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  triangles += (mesh.geometry.index?.count ?? 0) / 3
  underwater(mesh.material as THREE.MeshStandardMaterial)
})
gltf.scene.position.y = -depth + number('lift', 0)
scene.add(gltf.scene)
const mixer = new THREE.AnimationMixer(gltf.scene)
const clip = gltf.animations.find((one) => one.name === (params.get('clip') ?? 'idle'))
if (clip) mixer.clipAction(clip).play()

function draw(seconds: number) {
  waterUniforms.uTime.value = seconds
  mixer.setTime(seconds)
  const azimuth = THREE.MathUtils.degToRad(number('az', 35) + number('spin', 0) * seconds * 20)
  const elevation = THREE.MathUtils.degToRad(number('el', 22))
  const distance = number('dist', 0.9)
  camera.position
    .set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), Math.cos(azimuth) * Math.cos(elevation))
    .multiplyScalar(distance)
    .add(new THREE.Vector3(0, -depth + number('look', 0.05), 0))
  camera.lookAt(0, -depth + number('look', 0.05), 0)
  updateWaterForDepth(camera.position.y)
  post.render(scene, camera, 0)
}

// Đàn cá: bơi trước t giây rồi mới chụp
async function previewSchools(zone: ZoneId) {
  const quality = (params.get('quality') ?? 'high') as Quality
  const site = createSite(zone)
  const [terrain, schools] = await Promise.all([createTerrain(site, quality), createFish(site, zone, quality)])
  scene.remove(sand, gltf.scene)
  scene.add(terrain.group, schools.group)
  camera.fov = 72
  camera.updateProjectionMatrix()
  camera.rotation.order = 'YXZ'
  camera.position.set(number('x', 0), number('y', -3), number('z', 6))
  camera.rotation.set(number('pitch', -0.05), THREE.MathUtils.degToRad(number('yaw', 180)), 0)
  sun.target.position.copy(camera.position)
  sun.position.copy(SUN_DIR_WATER).multiplyScalar(30).add(camera.position)
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, far: 60 })
  sun.shadow.normalBias = 0.03
  sun.shadow.bias = -0.0006
  const seconds = number('t', 8)
  const nobody = new THREE.Vector3(0, 500, 0)
  for (let at = 0; at < seconds; at += 1 / 30) schools.update(at, 1 / 30, nobody)
  // follow: ngắm đàn thứ mấy, từ cách near mét
  const followed = schools.schools[number('follow', -1)]
  if (followed) {
    const fish = new THREE.Vector3().fromArray(followed.flock.position, number('fish', 0) * 3)
    camera.position.set(Math.sin(number('from', 1)), 0.12, Math.cos(number('from', 1))).multiplyScalar(number('near', 1.5)).add(fish)
    camera.lookAt(fish)
  }
  schools.update(seconds, 0, camera.position)
  camera.updateMatrixWorld()
  rememberView(camera)
  terrain.update(camera.position)
  if (params.has('lamp')) {
    const lamp = new THREE.SpotLight('#fff0d8', number('lamp', 60), 26, 0.42, 0.55, 1.6)
    lamp.target.position.set(0, 0, -6)
    camera.add(lamp, lamp.target)
    scene.add(camera)
  }
  return () => {
    waterUniforms.uTime.value = seconds
    updateWaterForDepth(camera.position.y)
    renderer.info.reset()
    renderer.info.autoReset = false
    post.render(scene, camera, 0)
    Object.assign(window, { __triangles: renderer.info.render.triangles })
  }
}

const schoolZone = params.get('schools') as ZoneId | null
if (schoolZone) {
  setWaterZone(schoolZone)
  const drawSchools = await previewSchools(schoolZone)
  drawSchools()
} else if (time === null) renderer.setAnimationLoop((now) => draw(now / 1000))
else draw(Number(time))
if (!schoolZone) Object.assign(window, { __triangles: triangles })
Object.assign(window, { __ready: true, __clips: gltf.animations.map((one) => one.name), __draw: draw })
