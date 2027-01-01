// Ráp bến từ các GLB rời: node rap.mjs ra.glb khoi-tho.glb thu-muc-glb layout.json
// DIEN_THOAI=1: bản cho điện thoại, món xa chỗ cân lấy LOD1, ảnh nhỏ hơn
// Món chưa có GLB thì giữ khối thô. Chỉ lấy LOD0, riêng cây xa lấy LOD2. Cây lặp lại thành instancing.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, instance, listTextureSlots, mergeDocuments, prune, quantize, unpartition, weld } from '@gltf-transform/functions'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

const [out, blockout, dir, layoutPath] = process.argv.slice(2)
const isPhone = process.env.DIEN_THOAI === '1'
const FAR_ON_PHONE = /^(nha_|choi_tu|ghenh_da|bo_ke|bai_cat|doi|cot_dien|tiem_do|vua_ngan|quay_ca_phe|gian_|thung_chai|vai_nha|vai_xom|vai_mai_bat2|vai_phu_thuyen|cau_go|cay)/
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const layout = JSON.parse(readFileSync(layoutPath, 'utf8'))
const document = await io.read(blockout)
const root = document.getRoot()
const scene = root.listScenes()[0]
const items = Object.fromEntries(layout.items.map((item) => [item.id, item]))
const turn = (yaw) => [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]
// Bãi cát dốc: thúng nằm áp theo mặt dốc, đáy lún nhẹ. Lún hơn 2 cm thì cát đùn lên trong lòng thúng
const SINK = 0.018
function groundAt(x, z) {
  const { x0, z0, step, nx, h } = layout.ground
  const column = (x - x0) / step
  const row = (z - z0) / step
  const i = Math.floor(column)
  const j = Math.floor(row)
  const along = (line) => h[line * nx + i] * (1 - column + i) + h[line * nx + i + 1] * (column - i)
  return along(j) * (1 - row + j) + along(j + 1) * (row - j)
}
function lieOnSand(node, [x, , z]) {
  const slopeX = (groundAt(x + 0.5, z) - groundAt(x - 0.5, z))
  const slopeZ = (groundAt(x, z + 0.5) - groundAt(x, z - 0.5))
  const quarter = [-slopeZ, 0, slopeX, 1 + Math.hypot(slopeX, 1, slopeZ)]
  const length = Math.hypot(...quarter)
  return node.setTranslation([x, groundAt(x, z) - SINK, z]).setRotation(quarter.map((value) => value / length))
}
const done = []
const missing = []

/** Chép file vào cảnh, trả về các node gốc, chỉ giữ một mức LOD */
async function load(file, lod = isPhone && FAR_ON_PHONE.test(file) ? 1 : 0) {
  const path = `${dir}/${file}.glb`
  if (!existsSync(path)) return missing.push(file), []
  const before = new Set(root.listScenes())
  mergeDocuments(document, await io.read(path))
  const extra = root.listScenes().find((item) => !before.has(item))
  const nodes = extra.listChildren()
  extra.dispose()
  for (const node of nodes) keepLod(node, lod)
  done.push(file)
  return nodes
}
function keepLod(node, lod) {
  const levels = []
  node.traverse((child) => {
    const match = child.getName().match(/_LOD(\d)$/)
    if (match) levels.push({ child, lod: Number(match[1]) })
  })
  const kept = levels.some((level) => level.lod === lod) ? lod : 0
  const extra = levels.filter((level) => level.lod !== kept).map(({ child }) => child)
  extra.forEach((child) => child.dispose())
}
const dropBlockout = (id) => scene.listChildren().filter((node) => node.getName() === id || node.getName() === `${id}_mai`).forEach((node) => { node.traverse((child) => child !== node && child.dispose()); node.dispose() })

// Món đặt theo layout.json
for (const { id, at, yaw } of layout.items) {
  const [node] = existsSync(`${dir}/${id}.glb`) ? await load(id) : []
  if (!node) { if (id !== 'thuyen_cha') missing.push(id); continue }
  dropBlockout(id)
  scene.addChild(id.startsWith('thung_chai') ? lieOnSand(node, at) : node.setTranslation(at).setRotation(turn(yaw)))
}
// Món đã dựng sẵn theo tọa độ bến
for (const id of ['cau_go', 'bo_ke', 'bai_cat', 'doi', 'ghenh_da', 'cot_dien', 'nui_xa']) {
  const [node] = await load(id)
  if (!node) continue
  dropBlockout(id)
  if (id === 'ghenh_da') scene.listChildren().filter((item) => /^da_\d+$/.test(item.getName())).forEach((item) => dropBlockout(item.getName()))
  scene.addChild(node)
}
// Món đi theo món khác, cùng gốc
const { at: boatAt, yaw: boatYaw } = items.thuyen_cha
const followers = [['vai_mai_bat', items.vua_ngan.at, 0], ['vai_mai_bat2', items.vua_ngan.at, 0], ['thuyen_cha_0', boatAt, boatYaw], ['vai_phu_thuyen', boatAt, boatYaw]]
for (const [file, at, yaw] of followers) for (const node of await load(file)) scene.addChild(node.setTranslation(at).setRotation(turn(yaw)))
// Quầy cà phê đứng trước mặt cô bán (villagerRoutes.json), ghế đẩu thừa nằm quanh quầy
const EXTRAS = [['quay_ca_phe', [16.7, 1.2, -5.1], 0], ['ghe_dau', [15.5, 1.2, -4.3], 0.7], ['ghe_dau', [17.4, 1.2, -4.1], 2.1]]
for (const [file, at, yaw] of EXTRAS) for (const node of await load(file)) scene.addChild(node.setTranslation(at).setRotation(turn(yaw)))
// Mọi thứ của thuyền cha nằm dưới một node để game ẩn được khi đổi bậc
if (done.includes('thuyen_cha_0')) {
  dropBlockout('thuyen_cha')
  const wreck = document.createNode('thuyen_cha')
  scene.listChildren().filter((node) => /^(thuyen_cha|vai_phu_thuyen)/.test(node.getName())).forEach((node) => wreck.addChild(node))
  scene.addChild(wreck)
}

// Đồ vải trong nhà Bảy và chòi ông Tư cùng gốc với nhà
for (const [file, home] of [['vai_nha', items.nha_bay], ['vai_vong_tu', items.choi_tu]]) for (const node of await load(file)) scene.addChild(node.setTranslation(home.at).setRotation(turn(home.yaw)))
// Dây phơi của xóm: đồ treo vào các móc moc_1..5
const [line] = await load('day_phoi')
if (line) {
  const hooks = {}
  line.traverse((node) => { hooks[node.getName()] = node })
  scene.addChild(line)
  for (const node of await load('vai_xom')) hooks[node.getName().replace('vai_phoi_', 'moc_')].addChild(node)
}
// Mặt dưới mái bạt: game tự tính nắng xuyên, bỏ phần phát sáng nướng sẵn
for (const material of root.listMaterials().filter((item) => /^vai_/.test(item.getName()))) material.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0])

// Ghe ông Tư là file riêng của game (env/ghe-tu.glb), ở đây chỉ giữ chỗ neo
scene.listChildren().find((node) => node.getName() === 'thuyen_tu').setMesh(null)

// Cây, bụi: nhiều bản của vài mẫu
// Bụi trên đồi chung vài hình: mỗi chỗ béo gầy, cao thấp một khác cho khỏi giống nhau
function uneven([x, , z], size) {
  const roll = (k) => Math.abs(Math.sin(x * 12.9 + z * 78.2 + k) * 43758.5) % 1
  return [size * (0.78 + 0.5 * roll(1)), size * (0.72 + 0.5 * roll(2)), size]
}
if (existsSync(`${dir}/cay.json`)) {
  const spots = JSON.parse(readFileSync(`${dir}/cay.json`, 'utf8')).cho
  for (const far of [false, true]) {
    const models = Object.fromEntries((await load('cay', far ? 2 : undefined)).map((node) => [node.getName(), node]))
    for (const { mau, at, yaw, phong } of spots.filter((spot) => Boolean(spot.xa) === far)) {
      const mesh = models[mau].listChildren()[0].getMesh()
      scene.addChild(document.createNode(mau).setMesh(mesh).setTranslation(at).setRotation(turn(yaw)).setScale(far ? uneven(at, phong) : [phong, phong, phong]))
    }
    Object.values(models).forEach((node) => { node.traverse((child) => child !== node && child.dispose()); node.dispose() })
  }
}
// Nén tọa độ làm lệch gốc của node có lưới, nên node mà game xoay thì đẩy lưới xuống node con
for (const name of ['can_kim']) {
  const node = root.listNodes().find((item) => item.getName() === name && item.getMesh())
  if (!node) continue
  node.addChild(document.createNode(`${name}_luoi`).setMesh(node.getMesh())).setMesh(null)
}
// Vật liệu chung (ch_*, vua_*) mỗi file mang một bản nén khác nhau: gom về bản nét nhất
const shared = {}
const sharpness = (material) => material.getBaseColorTexture()?.getImage().length ?? 0
const nameOf = (material) => `${material.getName().replace(/\.\d+$/, '')} ${material.getDoubleSided()}`
for (const material of root.listMaterials().filter((item) => /^(ch_|vai_phu|vua_)/.test(item.getName()))) {
  const best = shared[nameOf(material)]
  if (!best || sharpness(material) > sharpness(best)) shared[nameOf(material)] = material
}
for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
  const material = primitive.getMaterial()
  const best = material && shared[nameOf(material)]
  if (best) primitive.setMaterial(best)
}
// Gỗ bạc, giấy và vách kè cháy trắng khi nắng sáng chiếu thẳng: hạ độ sáng cho giống ngoài đời
const DIM = { bang_viec: 0.6, bang_giay: 0.62, ch_go: 0.82, ke_tuong: 0.7 }
for (const material of root.listMaterials()) {
  const dim = DIM[material.getName().replace(/\.\d+$/, '')]
  if (dim) material.setBaseColorFactor([dim, dim, dim, 1])
}
// Màu đỉnh chỉ là bóng khuất: 32 bậc là đủ mịn và nén chặt hơn hẳn. Đồi thì màu đỉnh là màu cỏ, giữ nguyên
for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
  const color = primitive.getAttribute('COLOR_0')
  if (!color || /^doi_/.test(primitive.getMaterial()?.getName() ?? '')) continue
  const full = color.getComponentType() === 5126 ? 1 : 2 ** (8 * color.getComponentSize()) - 1
  const step = full / 32
  color.setArray(color.getArray().map((value) => Math.min(full, Math.round(value / step) * step)))
}
// Nền đất, núi, bụi cỏ không cần đổ bóng, game đọc dấu này để bớt lượt vẽ
const NO_SHADE = /^(bai_cat|doi|bo_ke|nui_xa|bui_|lau|keo|cum_mo|dua_xa)/
for (const node of scene.listChildren().filter((item) => NO_SHADE.test(item.getName()))) node.traverse((child) => child.getMesh()?.setExtras({ noShade: true }))
await document.transform(dedup(), instance({ min: 3 }), prune({ keepLeaves: true }), weld(), quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 14, quantizeColor: 8 }), unpartition())
// Cạnh ảnh chẵn bội số 4 cho bước thu ảnh điện thoại, tối đa 1024 trừ mặt sàn kè, bạt sọc và núi nhìn gần
const KEEP_BIG = /ke_san|vai_mai_bat|nui_xa|vua_do|thuyen/
const NEAR_ON_PHONE = /ke_san|vai_mai_bat|nui_xa|vua_do|thuyen|can_|bang_giay|vua_luoi|doi_co|ch_dua|la_the/
function sideLimit(owner, isRoughness) {
  const isNear = NEAR_ON_PHONE.test(owner)
  // ảnh núi và ảnh sân dài gấp tám lần rộng, cao 512 nên bước thu ảnh không chia đôi nữa
  if (isPhone && /nui_xa|ke_san_to/.test(owner)) return 4096
  if (isPhone && isRoughness) return isNear ? 512 : 256
  if (isPhone) return isNear ? 1024 : 512
  return KEEP_BIG.test(owner) ? 4096 : 1024
}
for (const texture of root.listTextures()) {
  const [width, height] = texture.getSize()
  const owner = texture.listParents().map((parent) => parent.getName?.() ?? '').join(' ')
  const scale = Math.min(1, sideLimit(owner, listTextureSlots(texture).includes('metallicRoughnessTexture')) / Math.max(width, height))
  const side = (value) => Math.round((value * scale) / 4) * 4
  if (side(width) === width && side(height) === height) continue
  const image = await sharp(texture.getImage()).resize(side(width), side(height)).webp({ quality: 84 }).toBuffer()
  texture.setImage(new Uint8Array(image)).setMimeType('image/webp')
}
const binary = await io.writeBinary(document)
writeFileSync(`${out}.tam`, binary)
renameSync(`${out}.tam`, out)
let triangles = 0
for (const node of root.listNodes()) for (const p of node.getMesh()?.listPrimitives() ?? []) triangles += ((p.getIndices() ?? p.getAttribute('POSITION')).getCount() / 3) * (node.getExtension('EXT_mesh_gpu_instancing')?.getAttribute('TRANSLATION').getCount() ?? 1)
const textures = root.listTextures().map((t) => [t.getImage().length >> 10, t.getSize()[0], t.listParents().map((m) => m.getName?.()).filter(Boolean).slice(0, 2).join('+')]).sort((a, b) => b[0] - a[0])
console.log(JSON.stringify({ xong: done.join(' '), thieu: missing.join(' '), triangles, draws: root.listNodes().reduce((n, node) => n + (node.getMesh()?.listPrimitives().length ?? 0), 0), textures: textures.length, kbAnh: textures.reduce((n, [kb]) => n + kb, 0), mb: +(binary.byteLength / 1048576).toFixed(2) }))
if (process.env.ANH) console.log(textures.map((t) => t.join(' ')).join('\n'))
