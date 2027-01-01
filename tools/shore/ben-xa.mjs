// Dựng bến nhìn từ ngoài nước: node tools/shore/ben-xa.mjs [vào.glb] [ra.glb]
// Lấy lưới bản điện thoại, bỏ đồ lặt vặt không thấy từ 30 m, đọc màu ở ảnh rồi ghi thẳng vào đỉnh. Ráp bến lại thì chạy lại file này.
import { Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import * as THREE from 'three'

const [input = 'tools/shore/ben-dien-thoai.glb', output = 'public/assets/shore/ben-xa.glb'] = process.argv.slice(2)
const TOO_SMALL = /^(can_|vua_do|vua_luoi|vua_nan|bang_|den_|ke_nuoc|vai_luoi|vai_phu|vai_bat_cu|ch_do_nha|doi_dat)/
const BACKDROP = /^nui_xa/
/** Bụi cây là mấy tấm cắt theo ảnh lá, không có ảnh thì thành tấm vuông: thay bằng khối tròn cùng cỡ, cùng màu lá */
const BUSH = /^ch_cay_mot/
/** Lệch nhiều nhất so với lưới gốc, tính bằng mét */
const ERROR = 0.15
/** Đọc ảnh đã thu nhỏ: mỗi điểm là trung bình một vùng, đỉnh khỏi dính vết đốm */
const SIDE = 128

await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
const source = await io.read(input)
const pixels = new Map()
const read = async (texture) => {
  if (texture && !pixels.has(texture)) pixels.set(texture, await sharp(texture.getImage()).resize(SIDE, SIDE, { fit: 'fill' }).ensureAlpha().raw().toBuffer())
  return pixels.get(texture)
}
const wrap = (value) => Math.min(SIDE - 1, Math.floor((value - Math.floor(value)) * SIDE))
const sample = (image, [u, v], channel) => image[(wrap(v) * SIDE + wrap(u)) * 4 + channel] / 255

const tally = {}
const positions = []
const colors = []

/** Bớt tam giác của một lưới theo mét thật, đường viền giữ nguyên */
function lighten(index, points, scale) {
  if (index.length < 1800) return index
  const size = MeshoptSimplifier.getScale(points, 3)
  return MeshoptSimplifier.simplify(index, points, 3, 0, ERROR / scale / size, ['Prune'])[0]
}

/** Các chỗ đặt của một node: thường là một, cây cối là nhiều */
function placesOf(node) {
  const base = new THREE.Matrix4().fromArray(node.getWorldMatrix())
  const many = node.getExtension('EXT_mesh_gpu_instancing')
  if (!many) return [base]
  const [move, spin, size] = ['TRANSLATION', 'ROTATION', 'SCALE'].map((name) => many.getAttribute(name))
  const count = (move ?? spin ?? size).getCount()
  return Array.from({ length: count }, (_, i) => base.clone().multiply(new THREE.Matrix4().compose(
    new THREE.Vector3(...(move?.getElement(i, []) ?? [0, 0, 0])),
    new THREE.Quaternion(...(spin?.getElement(i, []) ?? [0, 0, 0, 1])),
    new THREE.Vector3(...(size?.getElement(i, []) ?? [1, 1, 1])),
  )))
}

/** Màu trung bình của phần lá, bỏ phần trong suốt */
function meanColor(image) {
  const sum = [0, 0, 0, 0]
  for (let i = 0; i < image.length; i += 4) for (let c = 0; c < 4; c++) sum[c] += (c < 3 ? image[i + c] : 255) * image[i + 3]
  return new THREE.Color().setRGB(...sum.slice(0, 3).map((value) => value / sum[3]), THREE.SRGBColorSpace)
}

function addBushes(points, color, places) {
  const box = new THREE.Box3().setFromArray(points)
  const size = box.getSize(new THREE.Vector3()).multiplyScalar(0.42)
  const middle = box.getCenter(new THREE.Vector3())
  const ball = new THREE.IcosahedronGeometry(1, 0).attributes.position
  const point = new THREE.Vector3()
  places.forEach((place, n) => {
    const tone = 0.8 + (n % 5) * 0.1
    for (let i = 0; i < ball.count; i++) {
      const top = ball.getY(i) > 0 ? 1.15 : 0.7
      positions.push(...point.fromBufferAttribute(ball, i).multiply(size).add(middle).applyMatrix4(place))
      colors.push(color.r * tone * top, color.g * tone * top, color.b * tone * top)
    }
  })
}

async function add(primitive, places) {
  const material = primitive.getMaterial()
  if (TOO_SMALL.test(material.getName()) || BACKDROP.test(material.getName())) return
  const image = await read(material.getBaseColorTexture())
  const shade = await read(material.getOcclusionTexture())
  const tint = material.getBaseColorFactor()
  const [position, uv, paint] = ['POSITION', 'TEXCOORD_0', 'COLOR_0'].map((name) => primitive.getAttribute(name))
  const count = position.getCount()
  const points = Float32Array.from({ length: count * 3 }, (_, i) => position.getElement(Math.floor(i / 3), [])[i % 3])
  // dừa xa nhất cũng là tấm cắt theo ảnh lá: hàng dừa gần đã che chỗ đó
  if (/^ch_dua/.test(material.getName()) && count < 100) return
  if (BUSH.test(material.getName())) return addBushes(points, meanColor(image), places)
  const index = Uint32Array.from(primitive.getIndices().getArray())
  const light = lighten(index, points, places[0].getMaxScaleOnAxis())
  const colorAt = (i) => {
    const at = uv?.getElement(i, []) ?? [0, 0]
    const color = new THREE.Color()
    if (image) color.setRGB(...[0, 1, 2].map((channel) => sample(image, at, channel)), THREE.SRGBColorSpace)
    const [r, g, b] = paint?.getElement(i, []) ?? [1, 1, 1]
    return color.multiply({ r, g, b }).multiply({ r: tint[0], g: tint[1], b: tint[2] }).multiplyScalar(shade ? sample(shade, at, 0) : 1)
  }
  tally[material.getName()] = (tally[material.getName()] ?? 0) + light.length / 3 * places.length
  const point = new THREE.Vector3()
  for (const place of places) for (const i of light) {
    positions.push(...point.fromArray(points, i * 3).applyMatrix4(place))
    colors.push(...colorAt(i))
  }
}

for (const node of source.getRoot().listNodes()) {
  // bụi cây trên đồi: từ ngoài nước một nửa đã đủ kín
  const places = node.getMesh() ? placesOf(node).filter((_, i, { length }) => length < 100 || i % 2 === 0) : []
  for (const primitive of node.getMesh()?.listPrimitives() ?? []) await add(primitive, places)
}

// gộp đỉnh trùng cả chỗ lẫn màu
const seen = new Map()
const index = []
const flat = { position: [], color: [] }
for (let i = 0; i < positions.length; i += 3) {
  const place = positions.slice(i, i + 3).map((value) => Math.round(value * 256) / 256)
  const color = colors.slice(i, i + 3).map((value) => Math.round(Math.min(1, value) * 255))
  const key = [...place, ...color].join()
  if (!seen.has(key)) {
    seen.set(key, seen.size)
    flat.position.push(...place)
    flat.color.push(...color)
  }
  index.push(seen.get(key))
}
const result = new Document()
const buffer = result.createBuffer()
const accessor = (type, array) => result.createAccessor().setType(type).setArray(array).setBuffer(buffer)
const primitive = result.createPrimitive()
  .setIndices(accessor('SCALAR', new Uint32Array(index)))
  .setAttribute('POSITION', accessor('VEC3', new Float32Array(flat.position)))
  .setAttribute('COLOR_0', accessor('VEC3', new Uint8Array(flat.color)).setNormalized(true))
  .setMaterial(result.createMaterial('ben_xa').setRoughnessFactor(0.95))
result.createScene().addChild(result.createNode('ben_xa').setMesh(result.createMesh('ben_xa').addPrimitive(primitive)))
await new NodeIO().write(output, result)
console.log(`${index.length / 3} tam giác, ${seen.size} đỉnh`)
console.log(tally)
