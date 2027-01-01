import * as THREE from 'three'
import { loadTexture } from '../../engine/assets'
import { waterUniforms } from '../../engine/water'
import type { DayPart } from '../../game/day'
import layout from './layout.json'

interface Mood {
  toSun: number[]
  /** màu đèn nắng */
  sun: string
}

// chiều 'afternoon' là nắng trưa có sẵn của biển nên không có ở đây
const MOODS: Partial<Record<DayPart, Mood>> = {
  morning: { toSun: layout.sun.morning.toSun, sun: '#ffd28e' },
  evening: { toSun: layout.sun.evening.toSun, sun: '#ffb672' },
}
/** Trời thật của từng buổi, mặt trời đã xoay đúng hướng toSun */
const SKIES: Partial<Record<DayPart, THREE.Texture>> = {}

/** Nạp một lần, lần sau lên bến dùng lại */
export async function loadSkies() {
  if (SKIES.morning) return
  const [morning, evening] = await Promise.all(['shore/troi-sang.webp', 'shore/troi-chieu.webp'].map((path) => loadTexture(path, true)))
  Object.assign(SKIES, { morning, evening })
  for (const sky of [morning, evening]) sky.mapping = THREE.EquirectangularReflectionMapping
}

/** Đèn không xuống thấp hơn chừng này, cho mặt đất còn sáng và bóng không dài vô tận */
const LOWEST = 0.42

/** Nắng xiên mạnh hơn để mảng nắng và mảng râm tách rõ */
const SUNSET_POWER = 1.45

/** Cát và sân hắt nắng lên: người dưới mái bạt khỏi tối mặt. Tính theo sức nắng */
const SAND_BOUNCE = 0.25

/** Đổi màu đèn nắng. Bóng lệch thật ít: lệch nhiều thì nắng lọt dưới đáy, vật nào cũng như lơ lửng. */
function tintLamp(sun: THREE.DirectionalLight, { sun: color }: Mood) {
  const before = { color: sun.color.clone(), intensity: sun.intensity, bias: sun.shadow.bias, normalBias: sun.shadow.normalBias }
  sun.color.set(color)
  sun.intensity *= SUNSET_POWER
  sun.shadow.bias = -0.0003
  sun.shadow.normalBias = 0.02
  return () => {
    sun.color.copy(before.color)
    sun.intensity = before.intensity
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
    if (mood) this.apply(mood, scene, part)
  }

  restore() {
    this.restorers.forEach((undo) => undo())
    this.restorers = []
    this.part = null
  }

  private apply(mood: Mood, scene: THREE.Scene, part: DayPart) {
    const { uSky, uSunA, uSunW } = waterUniforms
    const sun = scene.children.find((node) => node instanceof THREE.DirectionalLight)
    const before = {
      sky: uSky.value, toSun: uSunA.value.clone(), light: uSunW.value.clone(), environment: scene.environment, fill: scene.environmentIntensity,
    }
    const sky = SKIES[part] ?? null
    uSunA.value.set(mood.toSun[0], mood.toSun[1], mood.toSun[2]).normalize()
    // đèn và bóng trong game.ts đi theo đúng vector uSunW này
    uSunW.value.copy(uSunA.value).setY(Math.max(uSunA.value.y, LOWEST)).normalize()
    scene.environmentIntensity = before.fill * 1.05
    if (sky) {
      uSky.value = sky
      scene.environment = sky
    }
    const undoLamp = sun && tintLamp(sun, mood)
    const bounce = new THREE.HemisphereLight('#000000', '#e6b88a', (sun?.intensity ?? 0) * SAND_BOUNCE)
    scene.add(bounce)
    this.restorers.push(() => {
      uSky.value = before.sky
      uSunA.value.copy(before.toSun)
      uSunW.value.copy(before.light)
      scene.environment = before.environment
      scene.environmentIntensity = before.fill
      undoLamp?.()
      scene.remove(bounce)
    })
  }
}
