// Tách file của xuat.py thành ba chỗ game đang đọc: node tools/ground/boulder.mjs <boulder.glb>
//   env/rock/rock_boulder_05_lod0.glb, _lod1.glb và lưới boulder_lod2 trong env/reef_far.glb (bản này mượn vật liệu bản gần nên phải chung UV)
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune } from '@gltf-transform/functions'
import sharp from 'sharp'

const ENV = 'public/assets/env'
const AO = { baked: 0.35, wanted: 0.45 } // mặt khuất phải còn đọc được vân
const FAR_SIDE = 256

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const source = process.argv[2]
const nodeNamed = (document, name) => document.getRoot().listNodes().find((node) => node.getName() === name)

async function writeLevel(level, side) {
  const document = await io.read(source)
  document.getRoot().listNodes().forEach((node) => node.getName() !== `boulder_LOD${level}` && node.dispose())
  for (const texture of document.getRoot().listTextures()) {
    let image = sharp(texture.getImage())
    if (/orm/.test(texture.getName())) {
      const gain = (1 - AO.wanted) / (1 - AO.baked)
      image = image.removeAlpha().linear([gain, 1, 1], [255 * (1 - gain), 0, 0])
    }
    const { width } = await sharp(texture.getImage()).metadata()
    if (side < width) image = image.resize(side, side, { kernel: 'lanczos3' })
    texture.setImage(await image.webp({ quality: 88, effort: 6, smartSubsample: true }).toBuffer())
  }
  await document.transform(prune())
  await io.write(`${ENV}/rock/rock_boulder_05_lod${level}.glb`, document)
}

/** tọa độ thật bằng mét, vì game lấy thẳng lưới mà bỏ qua phép dời của node */
function worldArray(node, attribute) {
  const matrix = node.getWorldMatrix()
  const out = new Float32Array(attribute.getCount() * 3)
  for (let i = 0; i < attribute.getCount(); i++) {
    const [x, y, z] = attribute.getElement(i, [])
    for (let k = 0; k < 3; k++) out[i * 3 + k] = matrix[k] * x + matrix[4 + k] * y + matrix[8 + k] * z + matrix[12 + k]
  }
  return out
}

async function patchFar() {
  const node = nodeNamed(await io.read(source), 'boulder_LOD2')
  const from = node.getMesh().listPrimitives()[0]
  const file = `${ENV}/reef_far.glb`
  const far = await io.read(file)
  const to = nodeNamed(far, 'boulder_lod2').getMesh().listPrimitives()[0]
  const buffer = far.getRoot().listBuffers()[0]
  const floats = (type, array) => far.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  const normal = from.getAttribute('NORMAL')
  const uv = from.getAttribute('TEXCOORD_0')
  to.listSemantics().forEach((name) => to.setAttribute(name, null))
  to.setAttribute('POSITION', floats('VEC3', worldArray(node, from.getAttribute('POSITION'))))
  to.setAttribute('NORMAL', floats('VEC3', new Float32Array(Array.from({ length: normal.getCount() }, (_, i) => normal.getElement(i, [])).flat())))
  to.setAttribute('TEXCOORD_0', floats('VEC2', new Float32Array(Array.from({ length: uv.getCount() }, (_, i) => uv.getElement(i, [])).flat())))
  to.setIndices(floats('SCALAR', new Uint16Array(from.getIndices().getArray())))
  await far.transform(prune())
  await io.write(file, far)
}

await writeLevel(0, 1024)
await writeLevel(1, FAR_SIDE)
await patchFar()
