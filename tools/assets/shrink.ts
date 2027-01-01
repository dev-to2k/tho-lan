// Sinh bản nhẹ của public/assets: cùng tên file, cùng tên node.
// Điện thoại đọc public/assets-phone. Máy tính: bản build thay dist/assets bằng bản đã bỏ phần thừa.
// Chạy tự động qua plugin trong vite.config.ts, chỉ làm lại file nào vừa đổi.
import { copyFile, cp, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { type Document, NodeIO, VertexLayout } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions'
import { listTextureSlots, quantize, reorder, simplifyPrimitive, weld } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import { packModel } from './pack.ts'

const SOURCE = 'public/assets'

/** Mức nén cho một loại máy */
interface Profile {
  target: string
  /** Chất lượng WebP. Normal và độ nhám chịu nén mạnh hơn màu mà mắt không thấy */
  quality: { color: number; data: number }
  halveImages: boolean
  /** Mặt lệch tối đa so với bản gốc, tính theo cỡ vật; không ghi thì giữ nguyên lưới */
  simplifyError?: { creature: number; scene: number; far: number; boat: number }
  /** Làm tròn tọa độ (mét) để gzip nén được */
  grid: { creature: number; scene: number }
  normalBits: number
  texcoordBits: number
}

const PHONE: Profile = {
  target: 'public/assets-phone',
  quality: { color: 76, data: 62 },
  halveImages: true,
  // con vật được nhìn sát nên giữ kỹ hơn cảnh; lưới xa chỉ hiện từ vài mét trở ra nên bớt mạnh
  simplifyError: { creature: 0.002, scene: 0.006, far: 0.06, boat: 0.01 },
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
const WEBP = { smartSubsample: true, effort: 6 }
/** Caustics bị cắt theo ô 256 px nên chép nguyên */
const COPY_AS_IS = /^water\/|\.(mp3|md)$/

async function shrinkImage(bytes: Uint8Array | string, quality: number, minSide: number) {
  const image = sharp(bytes)
  const { width, height } = await image.metadata()
  const size = typeof bytes === 'string' ? (await stat(bytes)).size : bytes.byteLength
  const halve = size > KEEP_BYTES && Math.min(width, height) > minSide
  const resized = halve ? image.resize(width / 2, height / 2, { kernel: 'lanczos3' }) : image
  const result = await resized.webp({ ...WEBP, quality }).toBuffer()
  // nén lại mà không nhẹ hơn thì bỏ
  return result.byteLength < size ? result : null
}

function roundPositions(document: Document, grid: number) {
  const primitives = document.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())
  const positions = new Set(primitives.map((primitive) => primitive.getAttribute('POSITION')!))
  positions.forEach((position) => position.setArray(position.getArray()!.map((value) => Math.round(value / grid) * grid)))
}

async function simplifyMeshes(document: Document, source: string, usual: number, { far, boat }: NonNullable<Profile['simplifyError']>) {
  await MeshoptSimplifier.ready
  const errorOf = (name: string) => {
    if (source.endsWith('reef_far.glb') || name.endsWith('_lod2')) return far
    return name === 'boat' ? boat : usual
  }
  for (const mesh of document.getRoot().listMeshes()) {
    const error = errorOf(mesh.getName())
    // ghe nhiều mảnh nhỏ nên cho phép bớt sâu hơn
    const ratio = error === boat ? 0.2 : 0.4
    mesh.listPrimitives().forEach((primitive) => simplifyPrimitive(primitive, { simplifier: MeshoptSimplifier, ratio, error }))
  }
}

async function shrinkModel(source: string, target: string, profile: Profile) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).setVertexLayout(VertexLayout.SEPARATE)
  const document = await io.read(source)
  for (const texture of document.getRoot().listTextures()) {
    const isColor = listTextureSlots(texture).includes('baseColorTexture')
    const smaller = await shrinkImage(texture.getImage()!, isColor ? profile.quality.color : profile.quality.data, profile.halveImages ? MIN_SIDE : Infinity)
    if (smaller) texture.setImage(new Uint8Array(smaller)).setMimeType('image/webp')
  }
  document.createExtension(EXTTextureWebP).setRequired(true)
  const kind = source.includes('env') ? 'scene' : 'creature'
  if (profile.simplifyError) {
    await document.transform(weld())
    await simplifyMeshes(document, source, profile.simplifyError[kind], profile.simplifyError)
  }
  roundPositions(document, profile.grid[kind])
  // POSITION giữ float: shader rong và cá đọc position theo mét
  await document.transform(quantize({ pattern: /^(NORMAL|TANGENT|TEXCOORD|COLOR|JOINTS|WEIGHTS)/, quantizeNormal: profile.normalBits, quantizeTexcoord: profile.texcoordBits }))
  // đỉnh và tam giác gần nhau đứng cạnh nhau: gzip nén chặt hơn, hình không đổi
  await MeshoptEncoder.ready
  await document.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }))
  // giữ đuôi .glb để máy chủ không tự giải nén; loadModel nhận ra gzip qua hai byte đầu
  await writeFile(target, gzipSync(packModel(await io.writeBinary(document), profile.grid[kind]), { level: 9 }))
}

async function shrinkFile(file: string, profile: Profile) {
  const source = path.join(SOURCE, file)
  const target = path.join(profile.target, file)
  await mkdir(path.dirname(target), { recursive: true })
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
