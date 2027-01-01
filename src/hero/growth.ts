import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { fbm } from '../world/noise'
import { swaying } from '../world/scatter'

export interface RockPiece {
  geometry: THREE.BufferGeometry
  matrix: THREE.Matrix4
}

export interface Perch {
  point: THREE.Vector3
  normal: THREE.Vector3
}

type Accept = (perch: Perch) => boolean

/** Rải điểm đều theo diện tích trên mặt đá, trả về chỗ bám và hướng mặt đá */
export function createPerches(rocks: RockPiece[], random: () => number) {
  const corners: THREE.Vector3[] = []
  const areas: number[] = []
  let total = 0
  for (const { geometry, matrix } of rocks) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry
    const position = flat.attributes.position
    for (let i = 0; i < position.count; i++) corners.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix))
  }
  const triangle = new THREE.Triangle()
  for (let i = 0; i < corners.length; i += 3) {
    total += triangle.set(corners[i], corners[i + 1], corners[i + 2]).getArea()
    areas.push(total)
  }
  const pick = () => {
    const wanted = random() * total
    let low = 0
    let high = areas.length - 1
    while (low < high) {
      const middle = (low + high) >> 1
      if (areas[middle] < wanted) low = middle + 1
      else high = middle
    }
    return low * 3
  }
  return (count: number, spacing: number, accept: Accept, patience = 14) => {
    const found: Perch[] = []
    const taken = new Map<string, THREE.Vector3[]>()
    const cell = (v: THREE.Vector3, dx = 0, dy = 0, dz = 0) => `${Math.floor(v.x / spacing) + dx},${Math.floor(v.y / spacing) + dy},${Math.floor(v.z / spacing) + dz}`
    const crowded = (v: THREE.Vector3) => {
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) if (taken.get(cell(v, dx, dy, dz))?.some((other) => other.distanceTo(v) < spacing)) return true
      return false
    }
    for (let tries = 0; found.length < count && tries < count * patience; tries++) {
      const i = pick()
      let u = random()
      let v = random()
      if (u + v > 1) [u, v] = [1 - u, 1 - v]
      const point = corners[i].clone().addScaledVector(corners[i + 1].clone().sub(corners[i]), u).addScaledVector(corners[i + 2].clone().sub(corners[i]), v)
      const normal = triangle.set(corners[i], corners[i + 1], corners[i + 2]).getNormal(new THREE.Vector3())
      const perch = { point, normal }
      if (!accept(perch) || crowded(point)) continue
      found.push(perch)
      taken.set(cell(point), [...(taken.get(cell(point)) ?? []), point])
    }
    return found
  }
}

const UP = new THREE.Vector3(0, 1, 0)

/** Đứng trên mặt đá: follow = 1 thì vuông góc mặt đá, 0 thì thẳng đứng */
export function perchMatrix({ point, normal }: Perch, size: number, yaw: number, follow: number, sink = 0.03) {
  const up = UP.clone().lerp(normal, follow).normalize()
  const turn = new THREE.Quaternion().setFromUnitVectors(UP, up).multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw))
  return new THREE.Matrix4().compose(point.clone().addScaledVector(up, -sink * size), turn, new THREE.Vector3(size, size, size))
}

/** Một nhúm tảo sợi, cao 1 đơn vị */
function turfTuft(random: () => number) {
  const blades = Array.from({ length: 5 }, () => {
    const height = 0.55 + random() * 0.45
    const blade = new THREE.PlaneGeometry(0.17, height, 1, 1).translate(0, height / 2, 0)
    const { position, normal } = blade.attributes
    const colors = new Float32Array(position.count * 3)
    const bend = 0.15 + random() * 0.5
    for (let i = 0; i < position.count; i++) {
      const t = position.getY(i) / height
      position.setX(i, position.getX(i) * (1 - 0.85 * t) + Math.sin(t * 5 + bend * 9) * 0.06)
      position.setZ(i, bend * t * t)
      normal.setXYZ(i, 0, 0.9, 0.44)
      colors.fill(0.25 + 0.85 * t, i * 3, i * 3 + 3)
    }
    blade.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    const angle = random() * 6.28
    return blade.rotateY(random() * 6.28).translate(Math.cos(angle) * random() * 0.9, -0.05, Math.sin(angle) * random() * 0.9)
  })
  return mergeGeometries(blades)
}

const TURF_TINTS = ['#8a8444', '#6f6a34', '#9a7f46', '#7d4a3c', '#a39a5a'].map((hex) => new THREE.Color(hex))

/** Thảm tảo sợi phủ đá: làm mềm mọi cạnh đá, thứ dễ nhận ra nhất ở rạn thật */
export function createTurf(perches: Perch[], random: () => number) {
  const material = swaying(0.16, 'position.y * position.y', 'hero-turf')(new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true }))
  // Sợi tảo mảnh, ánh sáng xuyên qua: hai mặt sáng như nhau, không lật pháp tuyến ở mặt sau
  const { onBeforeCompile } = material
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
  }
  const mesh = new THREE.InstancedMesh(turfTuft(random), material, perches.length)
  perches.forEach((perch, i) => {
    mesh.setMatrixAt(i, perchMatrix(perch, 0.025 + random() ** 2 * 0.045, random() * 6.28, 0.75))
    const patch = fbm(perch.point.x * 1.7 + perch.point.y, perch.point.z * 1.7, 2) + 0.5
    const tint = TURF_TINTS[Math.min(TURF_TINTS.length - 1, Math.max(0, Math.floor(patch * TURF_TINTS.length)))]
    mesh.setColorAt(i, tint.clone().multiplyScalar(0.7 + random() * 0.7))
  })
  mesh.receiveShadow = true
  return mesh
}
