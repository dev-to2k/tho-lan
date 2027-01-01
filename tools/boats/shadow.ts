// Lưới thô của ghe ông Tư, chỉ để vẽ bóng trên đáy biển. Chạy lại mỗi khi ghe-tu.glb đổi hình: node tools/boats/shadow.ts
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptSimplifier } from 'meshoptimizer'

const FOLDER = 'public/assets/env'
const TRIANGLES = 4000

await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const boat = await io.read(`${FOLDER}/ghe-tu.glb`)
const [source] = boat.getRoot().listNodes().find((node) => node.getName() === 'boat_far')!.getMesh()!.listPrimitives()
const points = new Float32Array(source.getAttribute('POSITION')!.getArray()!)
const faces = new Uint32Array(source.getIndices()!.getArray()!)
const [coarse, error] = MeshoptSimplifier.simplifySloppy(faces, points, 3, null, TRIANGLES * 3, 1)
const [order, count] = MeshoptSimplifier.compactMesh(coarse)
const kept = new Float32Array(count * 3)
order.forEach((to, from) => to !== 0xffffffff && kept.set(points.subarray(from * 3, from * 3 + 3), to * 3))

const document = new Document()
const buffer = document.createBuffer()
const primitive = document
  .createPrimitive()
  .setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(kept).setBuffer(buffer))
  .setIndices(document.createAccessor().setType('SCALAR').setArray(new Uint16Array(coarse)).setBuffer(buffer))
const mesh = document.createMesh('boat_shadow').addPrimitive(primitive)
document.createScene().addChild(document.createNode('boat_shadow').setMesh(mesh))
await io.write(`${FOLDER}/ghe-tu-bong.glb`, document)
console.log(`${coarse.length / 3} tam giác, lệch tối đa ${(error * 100).toFixed(1)}% cỡ ghe`)
