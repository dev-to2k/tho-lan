import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import { cameraReach } from '../src/engine/cameraRig.ts'
import { Solids } from '../src/engine/solids.ts'

const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z)
const plate = (isHere?: () => boolean) => {
  const solids = new Solids()
  // tấm san hô bàn: rộng 4 m, dày 0,2 m. Quả cầu cũ không ôm được hình này.
  solids.add([{ geometry: new THREE.BoxGeometry(4, 0.2, 4), matrices: [at(0, 0, 0)] }], isHere)
  return solids
}

function swim(solids: Solids, from: THREE.Vector3, step: THREE.Vector3, steps: number) {
  const velocity = step.clone()
  for (let i = 0; i < steps; i++) solids.push(from.add(step), 0.3, velocity)
  return from
}

test('bơi thẳng xuống tấm san hô thì dừng ngay trên mặt, không lọt qua', () => {
  const end = swim(plate(), new THREE.Vector3(1.5, 2, 0), new THREE.Vector3(0, -0.07, 0), 80)
  assert.ok(Math.abs(end.y - 0.4) < 0.01, `dừng ở ${end.y}`)
})

test('bơi sát phía trên tấm san hô thì không bị gì chặn', () => {
  const end = swim(plate(), new THREE.Vector3(-3, 0.45, 0), new THREE.Vector3(0.07, 0, 0), 80)
  assert.ok(end.x > 2.5, `tới được ${end.x}`)
})

test('lỡ lọt mắt vào sau mặt đá thì được kéo ra, không bị nhốt', () => {
  const end = swim(plate(), new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, 0, 0), 2)
  assert.ok(Math.abs(end.y) >= 0.39)
})

test('vật vắng mặt thì không chặn', () => {
  const end = swim(plate(() => false), new THREE.Vector3(0, 2, 0), new THREE.Vector3(0, -0.07, 0), 60)
  assert.ok(end.y < -2)
})

test('vật lật gương vẫn đẩy ra ngoài', () => {
  const solids = new Solids()
  solids.add([{ geometry: new THREE.BoxGeometry(2, 2, 2), matrices: [new THREE.Matrix4().makeScale(-1, 1, 1)] }])
  const end = swim(solids, new THREE.Vector3(0.9, 0, 0), new THREE.Vector3(0, 0, 0), 1)
  assert.ok(end.x > 1.29)
})

test('camera lướt qua mép đá thì lùi vào từ từ, không nhảy theo nấc', () => {
  const solids = new Solids()
  solids.add([{ geometry: new THREE.SphereGeometry(1, 24, 16), matrices: [at(0, 0, 3)] }])
  const around = { obstacles: [], ground: () => -50, waterTop: 50, clearance: (p: THREE.Vector3, limit: number) => solids.clearance(p, limit) }
  const reachAt = (x: number) => cameraReach(new THREE.Vector3(x, 0, 0), new THREE.Vector3(0, 0, 4), around)
  assert.ok(reachAt(0) < 0.5)
  assert.equal(reachAt(3), 1)
  for (let x = 0; x < 0.6; x += 0.01) assert.ok(Math.abs(reachAt(x + 0.01) - reachAt(x)) < 0.03, `nhảy ở ${x}`)
})
