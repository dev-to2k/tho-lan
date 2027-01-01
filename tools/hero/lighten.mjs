// Nén ảnh bề mặt của model hero: node tools/hero/lighten.mjs <nguồn.glb> <đích.glb> <cạnh ảnh tối đa>
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, quantize, textureCompress } from '@gltf-transform/functions'
import sharp from 'sharp'

const [, , source, target, size] = process.argv
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(source)
// TANGENT nặng mà shader tự suy ra được từ UV
doc.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives()).forEach((primitive) => primitive.setAttribute('TANGENT', null))
await doc.transform(
  dedup(),
  prune(),
  // giữ vị trí dạng số thực: buildCells nhân ma trận thẳng vào đỉnh
  quantize({ pattern: /^(NORMAL|TEXCOORD)/, quantizeNormal: 10, quantizeTexcoord: 12 }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [Number(size), Number(size)], quality: 80 }),
)
await io.write(target, doc)
