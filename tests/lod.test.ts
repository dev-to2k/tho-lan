import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as THREE from 'three'
import type { GLTFParser } from 'three/addons/loaders/GLTFLoader.js'
import { ModelLod, pickLevel } from '../src/engine/lod.ts'

const mesh = (name: string, height = 1, material: THREE.Material = new THREE.MeshStandardMaterial()) => {
  const result = new THREE.Mesh(new THREE.BoxGeometry(0.5, height, 0.5), material)
  result.name = name
  return result
}
const noParser = {} as GLTFParser

function cameraAt(distance: number, zoom = 1) {
  const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.04, 2500)
  camera.zoom = zoom
  camera.updateProjectionMatrix()
  camera.position.z = distance
  camera.updateMatrixWorld()
  return camera
}

test('đổi LOD ở 40% và 12% chiều cao khung hình', () => {
  assert.equal(pickLevel(0.6, 0, 3), 0)
  assert.equal(pickLevel(0.2, 0, 3), 1)
  assert.equal(pickLevel(0.05, 0, 3), 2)
  assert.equal(pickLevel(0.9, 2, 3), 0)
  assert.equal(pickLevel(0.05, 0, 2), 1)
})

test('đứng quanh mốc thì giữ nguyên LOD đang dùng', () => {
  for (const share of [0.37, 0.4, 0.43]) {
    assert.equal(pickLevel(share, 0, 3), 0)
    assert.equal(pickLevel(share, 1, 3), 1)
  }
  let level = 0
  let changes = 0
  for (let i = 0; i < 200; i++) {
    const next = pickLevel(0.4 + Math.sin(i) * 0.03, level, 3)
    if (next !== level) changes++
    level = next
  }
  assert.equal(changes, 0)
})

test('model _LOD0/1/2 trong cảnh: chỉ node gốc hiện, đổi cả lưới lẫn vật liệu', async () => {
  const scene = new THREE.Group()
  const nodes = [0, 1, 2].map((level) => mesh(`da_LOD${level}`))
  const [near, middle, far] = nodes.map(({ geometry, material }) => ({ geometry, material }))
  scene.add(...nodes)
  const lod = (await ModelLod.from({ scene, parser: noParser }))!
  assert.deepEqual(nodes.map((node) => node.visible), [true, false, false])
  // cao 1 m: LOD1 từ khoảng 1,85 m, LOD2 từ khoảng 6,2 m
  for (const [distance, wanted] of [[1.2, near], [3, middle], [9, far], [1.2, near]] as const) {
    lod.update(cameraAt(distance))
    assert.equal(nodes[0].geometry, wanted.geometry)
    assert.equal(nodes[0].material, wanted.material)
  }
})

test('bản nhẹ ngoài cảnh ở extras.lod: giữ tên node, ẩn hiện và vật liệu game đã thay', async () => {
  const shared = new THREE.MeshStandardMaterial()
  const outside = [mesh('body_LOD1', 1, shared), mesh('body_LOD2', 1, shared)]
  const body = mesh('body', 1, shared)
  body.userData.lod = [7, 8]
  const scene = new THREE.Group().add(body)
  const parser = { getDependency: async (_type: string, index: number) => outside[index - 7] } as unknown as GLTFParser
  const lod = (await ModelLod.from({ scene, parser }))!
  const wet = new THREE.MeshStandardMaterial()
  body.material = wet
  body.visible = false
  lod.update(cameraAt(9))
  assert.equal(scene.getObjectByName('body'), body)
  assert.equal(body.geometry, outside[1].geometry)
  assert.equal(body.material, wet)
  assert.equal(body.visible, false)
  assert.equal(scene.children.length, 1)
})

test('phóng to, phóng lớn model thì tính theo cỡ trên màn hình', async () => {
  const make = async () => {
    const scene = new THREE.Group().add(mesh('da_LOD0'), mesh('da_LOD1'), mesh('da_LOD2'))
    return { scene, lod: (await ModelLod.from({ scene, parser: noParser }))! }
  }
  const zoomed = await make()
  zoomed.lod.update(cameraAt(3, 3))
  assert.equal(zoomed.lod.level, 0)
  const big = await make()
  big.scene.scale.setScalar(4)
  big.lod.update(cameraAt(5))
  assert.equal(big.lod.level, 0)
})

test('model không có bản nhẹ thì trả về null', async () => {
  assert.equal(await ModelLod.from({ scene: new THREE.Group().add(mesh('hop')), parser: noParser }), null)
})
