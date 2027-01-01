// Sinh public/assets-phone từ public/assets: cùng tên file, cùng tên node, chỉ nhẹ hơn.
// Chạy tự động qua plugin trong vite.config.ts, chỉ làm lại file nào vừa đổi.
import { copyFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { type Document, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTTextureWebP } from '@gltf-transform/extensions'
import { listTextureSlots, quantize, simplify, weld } from '@gltf-transform/functions'
import { MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

const SOURCE = 'public/assets'
const TARGET = 'public/assets-phone'
/** Ảnh nhỏ hơn mức này thì giữ nguyên độ phân giải: thu lại không lợi mấy mà mờ đi */
const KEEP_BYTES = 90 * 1024
/** Không thu ảnh xuống dưới cạnh này. Đá rạn và trời chiếm nửa màn hình nên giữ nét */
const MIN_SIDE = 512
const MIN_SIDE_ROCK = 1024
const WEBP = { smartSubsample: true, effort: 6 }
/** Normal và độ nhám chịu nén mạnh hơn màu mà mắt không thấy */
const QUALITY = { color: 76, data: 62 }
/** Mặt lệch tối đa so với bản gốc, tính theo cỡ vật: con vật được nhìn sát nên giữ kỹ hơn cảnh */
const SIMPLIFY_ERROR = { creature: 0.002, scene: 0.006 }
/** Làm tròn tọa độ (mét) để gzip nén được: cảnh 1 mm, con vật 0,1 mm */
const GRID = { creature: 1 / 8192, scene: 1 / 1024 }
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

async function shrinkModel(source: string, target: string) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  const document = await io.read(source)
  for (const texture of document.getRoot().listTextures()) {
    const isColor = listTextureSlots(texture).includes('baseColorTexture')
    const smaller = await shrinkImage(texture.getImage()!, isColor ? QUALITY.color : QUALITY.data, MIN_SIDE)
    if (smaller) texture.setImage(new Uint8Array(smaller)).setMimeType('image/webp')
  }
  document.createExtension(EXTTextureWebP).setRequired(true)
  const kind = source.includes('env') ? 'scene' : 'creature'
  await document.transform(weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.4, error: SIMPLIFY_ERROR[kind] }))
  roundPositions(document, GRID[kind])
  // POSITION giữ float: shader rong và cá đọc position theo mét
  await document.transform(quantize({ pattern: /^(NORMAL|TANGENT|TEXCOORD|COLOR|JOINTS|WEIGHTS)/, quantizeNormal: 8, quantizeTexcoord: 12 }))
  // giữ đuôi .glb để máy chủ không tự giải nén; loadModel nhận ra gzip qua hai byte đầu
  await writeFile(target, gzipSync(await io.writeBinary(document), { level: 9 }))
}

async function shrinkFile(file: string) {
  const source = path.join(SOURCE, file)
  const target = path.join(TARGET, file)
  await mkdir(path.dirname(target), { recursive: true })
  if (file.endsWith('.glb')) return shrinkModel(source, target)
  const quality = file.match(/_color|sky/) ? QUALITY.color : QUALITY.data
  const minSide = file.match(/reefrock|sky/) ? MIN_SIDE_ROCK : MIN_SIDE
  const smaller = COPY_AS_IS.test(file.replaceAll('\\', '/')) ? null : await shrinkImage(source, quality, minSide)
  if (smaller) await sharp(smaller).toFile(target)
  else await copyFile(source, target)
}

async function listFiles(dir: string) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => [])
  return entries.filter((entry) => entry.isFile()).map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
}

const changedAt = (file: string) => stat(file).then((info) => info.mtimeMs, () => 0)

export async function buildPhoneAssets() {
  const files = await listFiles(SOURCE)
  const stale = (await listFiles(TARGET)).filter((file) => !files.includes(file))
  await Promise.all(stale.map((file) => rm(path.join(TARGET, file))))
  const scriptTime = await changedAt('tools/phone/build.ts')
  await Promise.all(
    files.map(async (file) => {
      const wanted = Math.max(scriptTime, await changedAt(path.join(SOURCE, file)))
      if ((await changedAt(path.join(TARGET, file))) < wanted) await shrinkFile(file)
    }),
  )
}
