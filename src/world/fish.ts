import * as THREE from 'three'
import { loadOptional } from '../engine/assets'
import { underwater, waterUniforms } from '../engine/water'
import { seeded } from './noise'
import type { Site } from './terrain'

interface SchoolSpec {
  file: string
  count: number
  length: number
  center: [number, number, number]
  radius: number
  speed: number
  spread: number
}

/** Uốn thân cá trong vertex shader: đầu +Z đứng yên, đuôi -Z quẫy */
function swimMaterial(source: THREE.MeshStandardMaterial, beat: number) {
  const material = source.clone()
  material.side = THREE.DoubleSide
  return underwater(material, {
    key: `fish${beat}`,
    patch: (shader) => {
      shader.uniforms.uTime = waterUniforms.uTime
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPhase;\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
          float tail = 0.5 - position.z;
          transformed.x += sin(uTime * ${beat.toFixed(1)} + aPhase - tail * 3.6) * (0.012 + 0.085 * tail * tail);`,
        )
    },
  })
}

/** Một đàn cá bơi vòng, mỗi con lệch pha và lệch chỗ */
class School {
  mesh: THREE.InstancedMesh
  private offsets: { angle: number; radius: number; y: number; wobble: number; scale: number }[]
  private spec: SchoolSpec
  private site: Site
  private matrix = new THREE.Matrix4()
  private here = new THREE.Vector3()
  private ahead = new THREE.Vector3()
  private scatter: Float32Array
  private dummy = new THREE.Object3D()

  constructor(source: THREE.Mesh, spec: SchoolSpec, site: Site, seed: number) {
    const random = seeded(seed)
    this.spec = spec
    this.site = site
    const geometry = source.geometry.clone()
    geometry.setAttribute(
      'aPhase',
      new THREE.InstancedBufferAttribute(Float32Array.from({ length: spec.count }, () => random() * 6.28), 1),
    )
    const material = swimMaterial(source.material as THREE.MeshStandardMaterial, spec.length > 0.8 ? 3 : 9)
    this.mesh = new THREE.InstancedMesh(geometry, material, spec.count)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = spec.length > 0.15
    this.scatter = new Float32Array(spec.count)
    this.offsets = Array.from({ length: spec.count }, () => ({
      angle: (random() - 0.5) * spec.spread,
      radius: (random() + random() - 1) * spec.spread * 1.6,
      y: (random() + random() - 1) * spec.spread * 0.9,
      wobble: random() * 6.28,
      scale: 0.8 + random() * 0.4,
    }))
  }

  private at(i: number, time: number, target: THREE.Vector3) {
    const { center, radius, speed } = this.spec
    const o = this.offsets[i]
    const angle = (time * speed) / radius + o.angle
    const r = radius * (1 + 0.28 * Math.sin(angle * 2 + 1)) + o.radius + Math.sin(time * 0.4 + o.wobble) * 0.25
    target.set(center[0] + Math.cos(angle) * r, 0, center[2] + Math.sin(angle) * r)
    const wanted = center[1] + o.y + Math.sin(angle * 3 + o.wobble * 0.2) * 0.5
    target.y = Math.min(Math.max(wanted, this.site.height(target.x, target.z) + 0.5), -0.5)
  }

  update(time: number, dt: number, player: THREE.Vector3) {
    for (let i = 0; i < this.offsets.length; i++) {
      this.at(i, time, this.here)
      this.at(i, time + 0.25, this.ahead)
      // né người chơi
      const distance = this.here.distanceTo(player)
      const wanted = distance < 2.6 ? (2.6 - distance) * 0.9 : 0
      this.scatter[i] += (wanted - this.scatter[i]) * Math.min(1, dt * 4)
      const push = this.scatter[i] / Math.max(distance, 0.2)
      const dx = (this.here.x - player.x) * push
      const dy = (this.here.y - player.y) * push * 0.5
      const dz = (this.here.z - player.z) * push
      this.dummy.position.set(this.here.x + dx, this.here.y + dy, this.here.z + dz)
      this.dummy.lookAt(this.ahead.x + dx * 1.4, this.ahead.y + dy, this.ahead.z + dz * 1.4)
      this.dummy.scale.setScalar(this.spec.length * this.offsets[i].scale)
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.matrix.copy(this.dummy.matrix))
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}

const REEF_SCHOOLS: SchoolSpec[] = [
  { file: 'fish_a', count: 70, length: 0.24, center: [4, -2.6, 15], radius: 7, speed: 0.7, spread: 1.5 },
  { file: 'fish_a', count: 46, length: 0.2, center: [-16, -4, 30], radius: 9, speed: 0.8, spread: 1.3 },
  { file: 'fish_b', count: 26, length: 0.15, center: [-5, -3.2, 9], radius: 3.2, speed: 0.35, spread: 1.6 },
  { file: 'fish_b', count: 22, length: 0.16, center: [11, -4.2, 20], radius: 3.4, speed: 0.35, spread: 1.6 },
  { file: 'grouper', count: 2, length: 0.75, center: [14, -5.6, 32], radius: 7, speed: 0.3, spread: 2.5 },
  { file: 'shark', count: 1, length: 1.9, center: [0, -6, 48], radius: 17, speed: 1.0, spread: 0 },
]

export async function createFish(site: Site) {
  const group = new THREE.Group()
  const schools: School[] = []
  await Promise.all(
    REEF_SCHOOLS.map(async (spec, i) => {
      const gltf = await loadOptional(`creatures/${spec.file}.glb`)
      const source = gltf?.scene.getObjectByProperty('isMesh', true) as THREE.Mesh | undefined
      if (!source) return
      // model dài 1 đơn vị dù nguồn lớn hay nhỏ
      source.geometry.computeBoundingBox()
      const box = source.geometry.boundingBox!
      const length = box.max.z - box.min.z
      source.geometry.scale(1 / length, 1 / length, 1 / length)
      const school = new School(source, spec, site, 100 + i)
      schools.push(school)
      group.add(school.mesh)
    }),
  )
  return {
    group,
    update(time: number, dt: number, player: THREE.Vector3) {
      schools.forEach((school) => school.update(time, dt, player))
    },
  }
}
