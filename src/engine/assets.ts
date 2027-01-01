import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { TextureCompressor } from './compress'
import { unpackModel } from './unpack'

/** Điện thoại đọc bản nhẹ do tools/assets/shrink.ts sinh ra, cùng tên file */
const ROOT = window.matchMedia('(pointer: coarse)').matches ? './assets-phone' : './assets'

const manager = new THREE.LoadingManager()
const textureLoader = new THREE.TextureLoader(manager)
const gltfLoader = new GLTFLoader(manager)
const fileLoader = new THREE.FileLoader(manager).setResponseType('arraybuffer')

export function onLoadingProgress(listener: (progress: number) => void) {
  manager.onProgress = (_url, loaded, total) => listener(loaded / total)
}

const loadedTextures: THREE.Texture[] = []

/** Lấy ra các ảnh nạp lẻ từ lần gọi trước, để vùng lặn trả lại khi rời đi */
export const takeLoadedTextures = () => loadedTextures.splice(0)

let compressor: TextureCompressor | null = null

/** Gọi trước khi tải, để ảnh được nén ngay trên card của trò chơi */
export function compressTexturesWith(renderer: THREE.WebGLRenderer) {
  compressor = TextureCompressor.create(renderer)
}

const textures = new Map<string, Promise<THREE.Texture>>()

/** Mỗi ảnh chỉ nằm trong bộ nhớ card một lần dù nhiều nơi dùng */
export async function loadTexture(path: string, color: boolean, repeat = true) {
  const key = `${path} ${color} ${repeat}`
  const loading = textures.get(key) ?? readTexture(path, color, repeat)
  textures.set(key, loading)
  const texture = await loading
  loadedTextures.push(texture)
  return texture
}

async function readTexture(path: string, color: boolean, repeat: boolean) {
  const texture = await textureLoader.loadAsync(`${ROOT}/${path}`)
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  return compressor ? compressor.compress(texture) : texture
}

/** Model trong bản build được nén gzip (hai byte đầu 1f 8b), lúc dev thì không. Luôn trả bản mới vì unpackModel sửa thẳng trên buffer */
async function unzip(buffer: ArrayBuffer) {
  const [first, second] = new Uint8Array(buffer, 0, 2)
  if (first !== 0x1f || second !== 0x8b) return buffer.slice(0)
  return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

const RETRY_MS = 1000

/** Mạng chập chờn hoặc đúng lúc trang đổi bản: thử thêm một lần trước khi báo hỏng */
async function fetchModel(url: string) {
  try {
    return (await fileLoader.loadAsync(url)) as ArrayBuffer
  } catch {
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS))
    return (await fileLoader.loadAsync(url)) as ArrayBuffer
  }
}

const downloads = new Map<string, Promise<ArrayBuffer>>()

/** Mỗi file model chỉ tải một lần: sang ngày mới hay quay lại vùng cũ thì dựng lại từ bản đã tải */
function download(path: string) {
  const saved = downloads.get(path)
  if (saved) return saved
  const file = fetchModel(`${ROOT}/${path}`)
  downloads.set(path, file)
  // rớt mạng thì lần sau được tải lại
  file.catch(() => downloads.delete(path))
  return file
}

/** Lưới đá còn hở đáy hoặc hở lưng: vẽ cả mặt trong để không nhìn xuyên. Vá lưới xong file nào thì bỏ file đó khỏi đây */
const LEAKY_ROCKS = ['env/rocks.glb']

function showInside(gltf: GLTF) {
  gltf.scene.traverse((node) => {
    if (node instanceof THREE.Mesh) for (const material of [node.material].flat()) material.side = THREE.DoubleSide
  })
}

export async function loadModel(path: string): Promise<GLTF> {
  const file = await download(path)
  // file rỗng thì nói rõ tên, không để lỗi mảng khó hiểu
  if (!file.byteLength) throw new Error(`File rỗng: ${path}`)
  const gltf = await gltfLoader.parseAsync(unpackModel(await unzip(file)), '')
  if (LEAKY_ROCKS.includes(path)) showInside(gltf)
  if (compressor) await compressModel(gltf, compressor)
  return gltf
}

/** Một ảnh có thể nằm ở nhiều chỗ trong model, chỉ nén một lần */
async function compressModel(gltf: GLTF, by: TextureCompressor) {
  const done = new Map<THREE.Texture, Promise<THREE.Texture>>()
  const materials = new Set<THREE.Material>()
  gltf.scene.traverse((node) => {
    if (node instanceof THREE.Mesh) for (const material of [node.material].flat()) materials.add(material)
  })
  await Promise.all(
    [...materials].flatMap((material) =>
      Object.entries(material).map(async ([slot, texture]) => {
        if (!(texture instanceof THREE.Texture)) return
        const seeThrough = slot === 'map' && (material.transparent || material.alphaTest > 0)
        const compressed = done.get(texture) ?? by.compress(texture, seeThrough)
        done.set(texture, compressed)
        Object.assign(material, { [slot]: await compressed })
      }),
    ),
  )
}

/** Asset phụ: thiếu thì bỏ qua, game vẫn chạy */
export async function loadOptional(path: string): Promise<GLTF | null> {
  try {
    return await loadModel(path)
  } catch {
    console.warn('Thiếu model', path)
    return null
  }
}

/** Cắt atlas 8x4 thành texture array để có mipmap và lặp kín từng khung */
export async function loadCaustics(): Promise<THREE.DataArrayTexture> {
  const image = await new THREE.ImageLoader(manager).loadAsync(`${ROOT}/water/caustics.webp`)
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = size * 8
  canvas.height = size * 4
  const context = canvas.getContext('2d', { willReadFrequently: true })!
  context.drawImage(image, 0, 0)
  const data = new Uint8Array(size * size * 4 * 32)
  for (let frame = 0; frame < 32; frame++) {
    const tile = context.getImageData((frame % 8) * size, Math.floor(frame / 8) * size, size, size)
    data.set(tile.data, frame * size * size * 4)
  }
  const texture = new THREE.DataArrayTexture(data, size, size, 32)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
