import * as THREE from 'three'
import { waterUniforms } from '../../engine/water'
import type { DayPart } from '../../game/day'
import layout from './layout.json'

interface Mood {
  toSun: number[]
  /** màu đèn nắng */
  sun: string
  /** màu nhân lên trời: đỉnh trời, lưng trời, chân trời */
  sky: [string, string, string]
  glow: string
}

// chiều 'afternoon' là nắng trưa có sẵn của biển nên không có ở đây
const MOODS: Partial<Record<DayPart, Mood>> = {
  morning: { toSun: layout.sun.morning.toSun, sun: '#ffd28e', sky: ['#b9c4e0', '#f2dcc8', '#ffdcae'], glow: '255,206,120' },
  evening: { toSun: layout.sun.evening.toSun, sun: '#ffb672', sky: ['#a9a5cf', '#f0bfa4', '#ffbd85'], glow: '255,160,84' },
}
/** Đèn không xuống thấp hơn chừng này, cho mặt đất còn sáng và bóng không dài vô tận */
const LOWEST = 0.42
/** Cột ảnh có mặt trời vẽ sẵn trong sky.jpg, 0..1 */
const PAINTED_SUN = 0.605

/** Nhuộm ảnh trời theo buổi, xoay vùng sáng về phía mặt trời. */
function paintSky(image: CanvasImageSource & { width: number; height: number }, { toSun, sky, glow }: Mood) {
  const canvas = document.createElement('canvas')
  const width = (canvas.width = image.width / 2)
  const height = (canvas.height = image.height / 2)
  const context = canvas.getContext('2d')!
  const [x, y, z] = new THREE.Vector3(...toSun).normalize()
  const sunX = (Math.atan2(z, x) / (Math.PI * 2) + 0.5) * width
  const sunY = (0.5 - Math.asin(y) / Math.PI) * height
  const shift = THREE.MathUtils.euclideanModulo(sunX - PAINTED_SUN * width, width)
  context.drawImage(image, shift, 0, width, height)
  context.drawImage(image, shift - width, 0, width, height)
  // phủ một lớp nắng mỏng ở chân trời rồi mới nhân màu, không thì trời thấp vẫn xanh
  const haze = context.createLinearGradient(0, height * 0.2, 0, height * 0.52)
  haze.addColorStop(0, `rgba(${glow},0)`)
  haze.addColorStop(1, `rgba(${glow},0.5)`)
  context.fillStyle = haze
  context.fillRect(0, 0, width, height)
  context.globalCompositeOperation = 'multiply'
  const tint = context.createLinearGradient(0, 0, 0, height)
  const [top, middle, horizon] = sky
  tint.addColorStop(0, top)
  tint.addColorStop(0.32, middle)
  tint.addColorStop(0.5, horizon)
  tint.addColorStop(1, middle)
  context.fillStyle = tint
  context.fillRect(0, 0, width, height)
  context.globalCompositeOperation = 'screen'
  // vẽ thêm hai bên để quầng nắng nối liền ở mép ảnh
  for (const center of [sunX - width, sunX, sunX + width]) {
    const halo = context.createRadialGradient(center, sunY, 0, center, sunY, width * 0.2)
    halo.addColorStop(0, `rgba(${glow},0.75)`)
    halo.addColorStop(0.35, `rgba(${glow},0.28)`)
    halo.addColorStop(1, `rgba(${glow},0)`)
    context.fillStyle = halo
    context.fillRect(0, 0, width, height)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = THREE.RepeatWrapping
  texture.mapping = THREE.EquirectangularReflectionMapping
  return texture
}

/** Đổi màu đèn nắng. Nắng xiên nên bóng cần lệch thêm, không thì mặt đất nổi sọc. */
function tintLamp(sun: THREE.DirectionalLight, { sun: color }: Mood) {
  const before = { color: sun.color.clone(), bias: sun.shadow.bias, normalBias: sun.shadow.normalBias }
  sun.color.set(color)
  sun.shadow.bias = -0.0025
  sun.shadow.normalBias = 0.12
  return () => {
    sun.color.copy(before.color)
    sun.shadow.bias = before.bias
    sun.shadow.normalBias = before.normalBias
  }
}

/** Nắng theo buổi khi ở bến. Nắng và trời là của chung với biển nên rời bến phải gọi restore. */
export class Daylight {
  private part: DayPart | null = null
  private restorers: (() => void)[] = []

  /** Gọi mỗi khung, chỉ làm khi đổi buổi. */
  follow(part: DayPart, scene: THREE.Object3D | null) {
    if (part === this.part || !(scene instanceof THREE.Scene)) return
    this.restore()
    this.part = part
    const mood = MOODS[part]
    if (mood) this.apply(mood, scene)
  }

  restore() {
    this.restorers.forEach((undo) => undo())
    this.restorers = []
    this.part = null
  }

  private apply(mood: Mood, scene: THREE.Scene) {
    const { uSky, uSunA, uSunW } = waterUniforms
    const sun = scene.children.find((node) => node instanceof THREE.DirectionalLight)
    const before = {
      sky: uSky.value, toSun: uSunA.value.clone(), light: uSunW.value.clone(), environment: scene.environment, fill: scene.environmentIntensity,
    }
    const sky = before.sky && paintSky(before.sky.image as HTMLImageElement, mood)
    uSunA.value.set(mood.toSun[0], mood.toSun[1], mood.toSun[2]).normalize()
    // đèn và bóng trong game.ts đi theo đúng vector uSunW này
    uSunW.value.copy(uSunA.value).setY(Math.max(uSunA.value.y, LOWEST)).normalize()
    scene.environmentIntensity = before.fill * 1.25
    if (sky) {
      uSky.value = sky
      scene.environment = sky
    }
    const undoLamp = sun && tintLamp(sun, mood)
    this.restorers.push(() => {
      uSky.value = before.sky
      uSunA.value.copy(before.toSun)
      uSunW.value.copy(before.light)
      scene.environment = before.environment
      scene.environmentIntensity = before.fill
      undoLamp?.()
      sky?.dispose()
    })
  }
}
