// Sinh bản nhẹ của public/assets: cùng tên file, cùng tên node.
// Điện thoại đọc public/assets-phone. Máy tính: bản build thay dist/assets bằng bản đã bỏ phần thừa.
// Chạy tự động qua plugin trong vite.config.ts, chỉ làm lại file nào vừa đổi.
import { copyFile, cp, mkdir, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { type Document, Material, type Mesh, Node, NodeIO, VertexLayout } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions'
import { listTextureSlots, quantize, reorder, simplify, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import { packModel, TEXCOORD_GRID } from './pack.ts'

const SOURCE = 'public/assets'
/** Bảy và đồ mặc trên người luôn ở gần camera: điện thoại dùng đúng lưới của máy tính. Người ở bến đã có lưới xa riêng, bớt thêm là méo mặt */
const FULL_MESH = /[\\/](diver|npc)[\\/]/

/** Mức nén cho một loại máy */
interface Profile {
  target: string
  /** Chất lượng WebP. Normal và độ nhám chịu nén mạnh hơn màu mà mắt không thấy */
  quality: { color: number; data: number }
  halveImages: boolean
  /** Mặt lệch tối đa so với bản gốc, tính theo cỡ vật; không ghi thì giữ nguyên lưới */
  simplifyError?: { creature: number; scene: number; far: number }
  /** Làm tròn tọa độ (mét) để gzip nén được */
  grid: { creature: number; scene: number }
  normalBits: number
  texcoordBits: number
}

const PHONE: Profile = {
  target: 'public/assets-phone',
  quality: { color: 76, data: 62 },
  halveImages: true,
  // con vật được nhìn sát nên giữ kỹ hơn cảnh; reef_far chỉ hiện từ vài mét trở ra nên bớt mạnh
  simplifyError: { creature: 0.002, scene: 0.006, far: 0.06 },
  grid: { creature: 1 / 8192, scene: 1 / 1024 },
  normalBits: 8,
  texcoordBits: 12,
}

/** Máy tính: đủ độ phân giải, đủ tam giác, chỉ bỏ phần thừa */
const DESKTOP: Profile = {
  target: 'node_modules/.cache/assets-desktop',
  quality: { color: 86, data: 76 },
  halveImages: false,
  grid: { creature: 1 / 16384, scene: 1 / 4096 },
  normalBits: 10,
  texcoordBits: 14,
}

/** Ảnh nhỏ hơn mức này thì giữ nguyên độ phân giải: thu lại không lợi mấy mà mờ đi */
const KEEP_BYTES = 90 * 1024
/** Không thu ảnh xuống dưới cạnh này. Đá rạn và trời chiếm nửa màn hình nên giữ nét */
const MIN_SIDE = 512
const MIN_SIDE_ROCK = 1024
/** Model to được nhìn sát: mức chung tính theo cỡ vật nên vật 13 m sẽ lệch tới 8 cm */
const CLOSE_UP: Record<string, { simplifyError: number; colorSide: number; quality: { color: number; data: number } }> = {
  'env/ghe-tu.glb': { simplifyError: 0.0004, colorSide: 1792, quality: { color: 50, data: 50 } },
  // cầu dài 26 m, mái nhà 7 m: mức chung làm ván và mái lệch thấy được.
  // Mức này nhân với cỡ lưới: dây điện dài 56 m mà cho lệch 4 cm thì mất luôn dây, nên giữ dưới 6 mm
  'shore/ben.glb': { simplifyError: 0.0001, colorSide: 1024, quality: { color: 60, data: 32 } },
  // cả bến là một lưới 200 m, bớt theo mức chung là lệch cả mét
  'shore/ben-xa.glb': { simplifyError: 0.00002, colorSide: 64, quality: { color: 50, data: 50 } },
}
/** Cảnh rộng có bản ráp riêng cho điện thoại, tên file game tải vẫn như cũ */
const PHONE_SOURCE: Record<string, string> = { [path.join(SOURCE, 'shore/ben.glb')]: 'tools/shore/ben-dien-thoai.glb' }
const WEBP = { smartSubsample: true, effort: 6 }
/** Lá và lưới ở bến: mặc định WebP giữ độ trong suốt không mất nét, nặng bằng cả phần màu */
const SHORE_ALPHA_QUALITY = 40
/** Đồi, bụi cỏ và dừa chỉ thấy từ xa; thuyền úp và lưới vắt đã so ở 1 m không thấy khác: thu ảnh còn một nửa */
const SHORE_FAR = /^(doi_|ch_cay_mot|ch_dua|thuyen_cha_cu|vua_luoi)/
/** Lệch nửa milimet đã là dưới một điểm ảnh ở 1 mét */
const SHORE_GRID = { phone: 1 / 1024, desktop: 1 / 2048 }
/** Bến bản máy tính có gần 100 ảnh lớn: mức chung nặng gấp rưỡi mà mắt không thấy khác */
const SHORE_DESKTOP_QUALITY = { color: 74, data: 48 }
/** Đồ dưới đáy và khối rạn: lưới dày, làm tròn tới 1 mm vẫn không thấy khác */
const isSet = (source: string) => /[\\/](seabed|hero|coral)[\\/]/.test(source)
/** Normal và độ nhám của các món đó đã có vân dày, nén thêm mắt không thấy */
const SET_DATA_QUALITY = 42
/** Caustics bị cắt theo ô 256 px nên chép nguyên */
const COPY_AS_IS = /^water\/|\.(mp3|md)$/

async function shrinkImage(bytes: Uint8Array | string, quality: number, minSide: number, { halfSide = 0, alphaQuality = 100, isFar = false } = {}) {
  const image = sharp(bytes)
  const { width, height } = await image.metadata()
  const size = typeof bytes === 'string' ? (await stat(bytes)).size : bytes.byteLength
  const halve = size > KEEP_BYTES && Math.min(width, height) > minSide
  if (isFar) image.resize(width / 2, height / 2, { kernel: 'lanczos3' })
  const resized = halve && !isFar ? image.resize(Math.max(width / 2, halfSide), Math.max(height / 2, halfSide), { kernel: 'lanczos3' }) : image
  const result = await resized.webp({ ...WEBP, quality, alphaQuality }).toBuffer()
  // nén lại mà không nhẹ hơn thì bỏ
  return result.byteLength < size ? result : null
}

function roundTo(document: Document, name: string, grid: number) {
  const primitives = document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())
  const accessors = new Set(primitives.map((primitive) => primitive.getAttribute(name)).filter((accessor) => accessor !== null))
  accessors.forEach((accessor) => accessor.setArray(accessor.getArray()!.map((value) => Math.round(value / grid) * grid)))
}

/** File bến lưu tọa độ bằng số nguyên: bỏ các bit nhỏ hơn mức cần, đầu vào là độ lớn thật của một đơn vị */
function dropBits(document: Document, name: string, grid: number, sizeOf: (mesh: Mesh) => number) {
  for (const mesh of document.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
    const accessor = primitive.getAttribute(name)
    const array = accessor?.getArray()
    if (!accessor || !array || array instanceof Float32Array) continue
    const full = 2 ** (8 * array.BYTES_PER_ELEMENT - (array instanceof Int16Array || array instanceof Int8Array ? 1 : 0)) - 1
    const step = 2 ** Math.max(0, Math.floor(Math.log2((grid * full) / sizeOf(mesh))))
    accessor.setArray(array.map((value) => Math.max(-full, Math.min(full, Math.round(value / step) * step))))
  }
}

/** Nút mang lưới đã nén có tỉ lệ bằng nửa cạnh dài của vật */
const worldScale = (mesh: Mesh) =>
  Math.max(...mesh.listParents().filter((parent) => parent instanceof Node).map((node) => Math.max(...node.getWorldScale())))

async function shrinkModel(source: string, target: string, profile: Profile) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).setVertexLayout(VertexLayout.SEPARATE)
  const document = await io.read((profile.halveImages && PHONE_SOURCE[source]) || source)
  const closeUp = profile.halveImages ? CLOSE_UP[path.relative(SOURCE, source).replaceAll('\\', '/')] : undefined
  const isPhoneSet = profile.halveImages && isSet(source)
  const isShore = source.endsWith('ben.glb')
  const shared = isShore ? SHORE_DESKTOP_QUALITY : profile.quality
  const quality = closeUp?.quality ?? (isPhoneSet ? { ...profile.quality, data: SET_DATA_QUALITY } : shared)
  for (const texture of document.getRoot().listTextures()) {
    const isColor = listTextureSlots(texture).includes('baseColorTexture')
    const isFar = texture.listParents().some((parent) => parent instanceof Material && isShore && SHORE_FAR.test(parent.getName()))
    const smaller = await shrinkImage(texture.getImage()!, isColor ? quality.color : quality.data, profile.halveImages ? MIN_SIDE : Infinity, {
      halfSide: isColor ? closeUp?.colorSide : 0,
      alphaQuality: isShore ? SHORE_ALPHA_QUALITY : 100,
      isFar,
    })
    if (smaller) texture.setImage(new Uint8Array(smaller)).setMimeType('image/webp')
  }
  document.createExtension(EXTTextureWebP).setRequired(true)
  const kind = source.includes('env') ? 'scene' : 'creature'
  // đá rạn đã có bản nhẹ dựng riêng, giảm thêm là viền gãy thành góc
  const hasOwnLevels = /env.(rocks|rock.ran_)/.test(source)
  if (profile.simplifyError && !hasOwnLevels && !FULL_MESH.test(source)) {
    const error = source.endsWith('reef_far.glb') ? profile.simplifyError.far : profile.simplifyError[kind]
    await document.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.4, error: closeUp?.simplifyError ?? error }))
  }
  const shoreGrid = profile.halveImages ? SHORE_GRID.phone : SHORE_GRID.desktop
  const sharedGrid = isPhoneSet ? profile.grid.scene : profile.grid[kind]
  const grid = isShore ? shoreGrid : sharedGrid
  roundTo(document, 'POSITION', grid)
  if (isShore) {
    roundTo(document, 'TEXCOORD_0', TEXCOORD_GRID)
    dropBits(document, 'TEXCOORD_0', TEXCOORD_GRID, () => 1)
    dropBits(document, 'POSITION', grid, worldScale)
    dropBits(document, 'NORMAL', 1 / 64, () => 1)
  }
  // POSITION giữ float: shader rong và cá đọc position theo mét
  await document.transform(quantize({ pattern: /^(NORMAL|TANGENT|TEXCOORD|COLOR|JOINTS|WEIGHTS)/, quantizeNormal: profile.normalBits, quantizeTexcoord: profile.texcoordBits }))
  // đỉnh và tam giác gần nhau đứng cạnh nhau: gzip nén chặt hơn, hình không đổi
  await MeshoptEncoder.ready
  await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }))
  // giữ đuôi .glb để máy chủ không tự giải nén; loadModel nhận ra gzip qua hai byte đầu
  await writeFile(target, gzipSync(packModel(await io.writeBinary(document), grid), { level: 9 }))
}

async function shrinkFile(file: string, profile: Profile) {
  const source = path.join(SOURCE, file)
  const target = path.join(profile.target, file)
  // viết ra file nháp rồi mới đổi tên: build bị cắt ngang thì không để lại file rỗng
  const draft = `${target}.tmp`
  await mkdir(path.dirname(target), { recursive: true })
  await writeSmaller(file, source, draft, profile)
  await rename(draft, target)
}

async function writeSmaller(file: string, source: string, target: string, profile: Profile) {
  if (file.endsWith('.glb')) return shrinkModel(source, target, profile)
  const quality = file.match(/_color|sky/) ? profile.quality.color : profile.quality.data
  const smallestSide = file.match(/reefrock|sky/) ? MIN_SIDE_ROCK : MIN_SIDE
  const minSide = profile.halveImages ? smallestSide : Infinity
  const smaller = COPY_AS_IS.test(file.replaceAll('\\', '/')) ? null : await shrinkImage(source, quality, minSide)
  if (smaller) await writeFile(target, smaller)
  else await copyFile(source, target)
}

async function listFiles(dir: string) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])
  return entries.filter((entry) => entry.isFile()).map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
}

const changedAt = (file: string) => stat(file).then((info) => info.mtimeMs, () => 0)

async function shrinkAll(profile: Profile) {
  const { target } = profile
  const files = await listFiles(SOURCE)
  const stale = (await listFiles(target)).filter((file) => !files.includes(file))
  await Promise.all(stale.map((file) => rm(path.join(target, file))))
  const scriptTime = await changedAt('tools/assets/shrink.ts')
  await Promise.all(
    files.map(async (file) => {
      const wanted = Math.max(scriptTime, await changedAt(path.join(SOURCE, file)))
      if ((await changedAt(path.join(target, file))) < wanted) await shrinkFile(file, profile)
    }),
  )
}

export const buildPhoneAssets = () => shrinkAll(PHONE)

/** Chỉ dùng cho bản build: lúc dev máy tính đọc thẳng public/assets */
export async function replaceDesktopAssets() {
  await shrinkAll(DESKTOP)
  await cp(DESKTOP.target, 'dist/assets', { recursive: true })
}
