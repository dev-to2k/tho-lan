// Nén ảnh bề mặt của model hero: node tools/hero/lighten.mjs <nguồn.glb> <đích.glb> <cạnh ảnh tối đa> [cạnh ảnh độ nhám]
// Độ nhám và bóng kẽ thay đổi chậm, để 512 mắt không thấy khác mà bộ nhớ hình giảm bốn lần
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, prune, quantize, textureCompress } from '@gltf-transform/functions'
import sharp from 'sharp'

const [, , source, target, size, dataSize = size] = process.argv
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(source)
// TANGENT nặng mà shader tự suy ra được từ UV
doc.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives()).forEach((primitive) => primitive.setAttribute('TANGENT', null))
await doc.transform(
  dedup(),
  prune(),
  // giữ vị trí dạng số thực: buildCells nhân ma trận thẳng vào đỉnh
  quantize({ pattern: /^(NORMAL|TEXCOORD)/, quantizeNormal: 10, quantizeTexcoord: 12 }),
  textureCompress({ encoder: sharp, slots: /occlusion|metallicRoughness/, targetFormat: 'webp', resize: [Number(dataSize), Number(dataSize)], quality: 80 }),
  textureCompress({ encoder: sharp, slots: /baseColor|normal/, targetFormat: 'webp', resize: [Number(size), Number(size)], quality: 80 }),
)
await io.write(target, doc)
