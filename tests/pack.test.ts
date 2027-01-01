import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Document, NodeIO, VertexLayout } from '@gltf-transform/core'
import { unpackModel } from '../src/engine/unpack.ts'
import { packModel } from '../tools/assets/pack.ts'

const GRID = 1 / 1024
const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE)

async function makeModel() {
  const document = new Document()
  const buffer = document.createBuffer()
  const add = (type: 'SCALAR' | 'VEC2' | 'VEC3', array: any) => document.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  const count = 300
  const primitive = document
    .createPrimitive()
    .setAttribute('POSITION', add('VEC3', Float32Array.from({ length: count * 3 }, (_, i) => (Math.round(Math.sin(i) * 9000) + 0) * GRID)))
    .setAttribute('NORMAL', add('VEC3', Int8Array.from({ length: count * 3 }, (_, i) => Math.sin(i * 7) * 127)).setNormalized(true))
    .setAttribute('TEXCOORD_0', add('VEC2', Uint16Array.from({ length: count * 2 }, (_, i) => (i * 7919) % 65536)))
    .setAttribute('_SWAY', add('SCALAR', Float32Array.from({ length: count }, (_, i) => Math.sqrt(i))))
    .setIndices(add('SCALAR', Uint16Array.from({ length: 900 }, (_, i) => (i * 37) % count)))
  document.createMesh().addPrimitive(primitive)
  return io.writeBinary(document)
}

test('lưới xếp lại để nén rồi trả về giống từng byte', async () => {
  const original = await makeModel()
  const packed = packModel(original, GRID)
  const readArrays = async (glb: Uint8Array) => {
    const document = await io.readBinary(glb)
    return document.getRoot().listAccessors().map((accessor) => accessor.getArray())
  }
  const before = await readArrays(original)
  assert.notDeepEqual(await readArrays(packed), before)
  assert.deepEqual(await readArrays(new Uint8Array(unpackModel(packed.slice().buffer))), before)
})

test('file không xếp lại thì giữ nguyên', async () => {
  const original = await makeModel()
  assert.deepEqual(new Uint8Array(unpackModel(original.slice().buffer)), original)
})
