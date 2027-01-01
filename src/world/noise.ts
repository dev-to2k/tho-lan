import { SimplexNoise } from 'three/addons/math/SimplexNoise.js'

/** Số ngẫu nhiên có hạt giống, để cảnh lúc nào cũng giống nhau */
export function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const simplex = new SimplexNoise({ random: seeded(11) })

export function noise2(x: number, z: number) {
  return simplex.noise(x, z)
}

export function fbm(x: number, z: number, octaves: number) {
  let sum = 0
  let amplitude = 0.5
  let frequency = 1
  for (let i = 0; i < octaves; i++) {
    sum += amplitude * simplex.noise(x * frequency, z * frequency)
    amplitude *= 0.5
    frequency *= 2.03
  }
  return sum
}
