// Thay lưới trong file .glb, giữ nguyên ảnh và kiểu nén: node tools/hero/put_mesh.mjs <file.glb> <file có lưới mới.glb>
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

const [, , file, meshes] = process.argv
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const [doc, fresh] = [await io.read(file), await io.read(meshes)]
const primitiveOf = (from, name) => from.getRoot().listNodes().find((node) => node.getName() === name)?.getMesh().listPrimitives()[0]

for (const node of fresh.getRoot().listNodes()) {
  const name = node.getName()
  const [target, source] = [primitiveOf(doc, name), primitiveOf(fresh, name)]
  for (const semantic of target.listSemantics()) {
    const [old, next] = [target.getAttribute(semantic), source.getAttribute(semantic)]
    const values = new (old.getArray().constructor)(next.getCount() * next.getElementSize())
    old.setArray(values)
    for (let i = 0; i < next.getCount(); i++) old.setElement(i, next.getElement(i, []))
  }
  target.getIndices().setArray(new Uint16Array(source.getIndices().getArray()))
  console.log(name, source.getIndices().getCount() / 3, 'tam giác,', source.getAttribute('POSITION').getCount(), 'đỉnh')
}
await io.write(file, doc)
