// Thêm bản rất xa <tên>_LOD3 vào model, rút gọn từ _LOD2: node tools/hero/far_level.mjs <file.glb> <số tam giác>
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { compactPrimitive } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'

const [, , file, wanted] = process.argv
await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(file)
const source = doc.getRoot().listNodes().find((node) => node.getName().endsWith('_LOD2'))
const name = source.getName().replace('_LOD2', '_LOD3')
if (doc.getRoot().listNodes().some((node) => node.getName() === name)) throw new Error(`${file} đã có ${name}`)

const primitive = source.getMesh().listPrimitives()[0].clone()
primitive.listSemantics().forEach((semantic) => primitive.setAttribute(semantic, primitive.getAttribute(semantic).clone()))
const position = primitive.getAttribute('POSITION')
// bỏ qua đường nối UV: bản này chỉ hiện khi cây còn vài chục điểm ảnh
const [indices, error] = MeshoptSimplifier.simplifySloppy(new Uint32Array(primitive.getIndices().getArray()), new Float32Array(position.getArray()), 3, null, Number(wanted) * 3, 1)
primitive.setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(indices)).setBuffer(position.getBuffer()))
compactPrimitive(primitive)
const node = doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive))
node.setMatrix(source.getMatrix())
source.getParentNode() ? source.getParentNode().addChild(node) : doc.getRoot().listScenes()[0].addChild(node)
await io.write(file, doc)
console.log(name, indices.length / 3, 'tam giác, lệch', error.toFixed(3))
