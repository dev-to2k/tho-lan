// Lưới cá cho con ở xa trên điện thoại, chỉ có hình, màu dùng chung với bản _lod1.
// Chạy lại mỗi khi <cá>_lod1.glb đổi hình: node tools/creatures/far.ts
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptSimplifier } from 'meshoptimizer'

const FOLDER = 'public/assets/creatures'
/** Các đàn đông con; loài chỉ vài con thì bớt không đáng */
const FISH = ['anthias', 'chromis', 'fish_a', 'sergeant_major']
const TRIANGLES = 90
/** Ảnh và độ trong của vây lệch thì dễ thấy hơn pháp tuyến lệch */
const ATTRIBUTES = [
  { name: 'NORMAL', size: 3, weight: 0.2 },
  { name: 'TEXCOORD_0', size: 2, weight: 0.6 },
  { name: 'TEXCOORD_1', size: 2, weight: 0.3 },
]

await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)

for (const fish of FISH) {
  const model = await io.read(`${FOLDER}/${fish}_lod1.glb`)
  const [source] = model.getRoot().listMeshes()[0].listPrimitives()
  const points = new Float32Array(source.getAttribute('POSITION')!.getArray()!)
  const faces = new Uint32Array(source.getIndices()!.getArray()!)
  const total = points.length / 3
  const stride = ATTRIBUTES.reduce((sum, { size }) => sum + size, 0)
  const extras = new Float32Array(total * stride)
  let offset = 0
  for (const { name, size } of ATTRIBUTES) {
    const accessor = source.getAttribute(name)!
    for (let i = 0; i < total; i++) extras.set(accessor.getElement(i, []), i * stride + offset)
    offset += size
  }
  const weights = ATTRIBUTES.flatMap(({ size, weight }) => Array<number>(size).fill(weight))
  const [coarse, error] = MeshoptSimplifier.simplifyWithAttributes(faces, points, 3, extras, stride, weights, null, TRIANGLES * 3, 1, ['Permissive'])
  const [order, count] = MeshoptSimplifier.compactMesh(coarse)

  const document = new Document()
  const buffer = document.createBuffer()
  const primitive = document
    .createPrimitive()
    .setIndices(document.createAccessor().setType('SCALAR').setArray(new Uint16Array(coarse)).setBuffer(buffer))
  for (const name of ['POSITION', ...ATTRIBUTES.map((attribute) => attribute.name)]) {
    const accessor = source.getAttribute(name)!
    const size = accessor.getElementSize()
    const kept = new Float32Array(count * size)
    order.forEach((to, from) => to !== 0xffffffff && kept.set(accessor.getElement(from, []), to * size))
    primitive.setAttribute(name, document.createAccessor().setType(accessor.getType()).setArray(kept).setBuffer(buffer))
  }
  const mesh = document.createMesh(`${fish}_far`).addPrimitive(primitive)
  document.createScene().addChild(document.createNode(`${fish}_far`).setMesh(mesh))
  await io.write(`${FOLDER}/${fish}_lod2.glb`, document)
  console.log(`${fish}: ${faces.length / 3} còn ${coarse.length / 3} tam giác, lệch tối đa ${(error * 100).toFixed(1)}%`)
}
