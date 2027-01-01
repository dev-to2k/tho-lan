import * as THREE from 'three'
import { WATER_GLSL, waterUniforms } from '../engine/water'
import type { Quality } from '../game/types'

const SNOW_COUNT: Record<Quality, number> = { low: 700, medium: 1500, high: 3500 }
const BOX = 14

/** Hạt lơ lửng, cuộn vòng quanh camera nên không bao giờ hết */
export function createMarineSnow(quality: Quality) {
  const count = SNOW_COUNT[quality]
  const geometry = new THREE.BufferGeometry()
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ...waterUniforms, uLamp: { value: 0 }, uPixel: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec4 aSeed; varying float vA; varying vec3 vW;
      uniform float uTime, uPixel;
      void main(){
        vec3 drift = vec3(sin(uTime*0.13+aSeed.w*40.0)*0.5, -uTime*0.035*(0.5+aSeed.w), cos(uTime*0.11+aSeed.x*30.0)*0.5);
        vec3 p = aSeed.xyz * ${BOX.toFixed(1)} + drift;
        p = mod(p - cameraPosition + ${(BOX / 2).toFixed(1)}, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)} + cameraPosition;
        vW = p;
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = smoothstep(0.25, 0.9, d) * (1.0 - smoothstep(4.0, 7.0, d)) * step(p.y, -0.05);
        gl_PointSize = clamp((1.2 + 3.2 * aSeed.w * aSeed.w) * uPixel * 3.2 / max(d, 0.3), 1.0, 9.0 * uPixel);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vA; varying vec3 vW; uniform float uLamp;
      ${WATER_GLSL}
      void main(){
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = vA * smoothstep(1.0, 0.1, r) * 0.34;
        vec3 down = exp(-uKd * max(-vW.y, 0.0));
        vec3 dir = normalize(vW - cameraPosition);
        vec3 c = vec3(0.85, 0.95, 0.9) * down * (0.35 + causticAt(vW, 2.0).g * 0.75) + uLamp * 0.8 / (1.0 + dot(vW-cameraPosition, vW-cameraPosition));
        gl_FragColor = vec4(c, a);
      }`,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return points
}

const MAX_BUBBLES = 260

/** Bong bóng thở ra: bám camera rồi nổi lên, to dần khi áp suất giảm */
export class Bubbles {
  mesh: THREE.InstancedMesh
  private life = new Float32Array(MAX_BUBBLES)
  private positions = Array.from({ length: MAX_BUBBLES }, () => new THREE.Vector3())
  private sizes = new Float32Array(MAX_BUBBLES)
  private next = 0
  private matrix = new THREE.Matrix4()
  private scale = new THREE.Vector3()
  private rotation = new THREE.Quaternion()

  constructor() {
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: waterUniforms,
      vertexShader: /* glsl */ `varying vec3 vN, vW; void main(){ vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(instanceMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vN, vW;
        ${WATER_GLSL}
        void main(){
          vec3 V = normalize(vW - cameraPosition); vec3 N = normalize(vN);
          float rim = pow(1.0 - abs(dot(V, N)), 2.2);
          vec3 light = exp(-uKd * max(-vW.y, 0.0));
          vec3 c = inscatter(reflect(V, N)) * 2.2 + light * pow(max(dot(reflect(V, N), uSunW), 0.0), 60.0) * 5.0;
          gl_FragColor = vec4(c, clamp(rim * 0.95 + 0.06, 0.0, 1.0));
        }`,
    })
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), material, MAX_BUBBLES)
    this.mesh.frustumCulled = false
    for (let i = 0; i < MAX_BUBBLES; i++) this.mesh.setMatrixAt(i, this.matrix.makeScale(0, 0, 0))
  }

  emit(origin: THREE.Vector3, count: number, spread: number) {
    for (let i = 0; i < count; i++) {
      const k = this.next
      this.next = (this.next + 1) % MAX_BUBBLES
      this.life[k] = 7
      this.sizes[k] = 0.003 + Math.random() ** 3 * 0.022
      this.positions[k].set(
        origin.x + (Math.random() - 0.5) * spread,
        origin.y + (Math.random() - 0.5) * spread,
        origin.z + (Math.random() - 0.5) * spread,
      )
    }
  }

  update(dt: number, time: number) {
    for (let k = 0; k < MAX_BUBBLES; k++) {
      if (this.life[k] <= 0) continue
      this.life[k] -= dt
      const p = this.positions[k]
      p.y += (0.28 + this.sizes[k] * 9) * dt
      p.x += Math.sin(time * 7 + k) * 0.09 * dt
      p.z += Math.cos(time * 6 + k * 2) * 0.09 * dt
      if (p.y > -0.05) this.life[k] = 0
      const size = this.life[k] > 0 ? this.sizes[k] * (1 + (7 - this.life[k]) * 0.06) : 0
      this.scale.set(size * 1.15, size * (0.82 + 0.1 * Math.sin(time * 11 + k)), size * 1.15)
      this.mesh.setMatrixAt(k, this.matrix.compose(p, this.rotation, this.scale))
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
