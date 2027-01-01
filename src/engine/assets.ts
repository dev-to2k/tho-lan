import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'

/** Điện thoại đọc bản nhẹ do tools/assets/shrink.ts sinh ra, cùng tên file */
const ROOT = window.matchMedia('(pointer: coarse)').matches ? './assets-phone' : './assets'

const manager = new THREE.LoadingManager()
const textureLoader = new THREE.TextureLoader(manager)
const gltfLoader = new GLTFLoader(manager)
const fileLoader = new THREE.FileLoader(manager).setResponseType('arraybuffer')

export function onLoadingProgress(listener: (progress: number) => void) {
  manager.onProgress = (_url, loaded, total) => listener(loaded / total)
}

const textures = new Map<string, Promise<THREE.Texture>>()
const loadedTextures: THREE.Texture[] = []

/** Lấy ra các ảnh nạp lẻ từ lần gọi trước, để vùng lặn trả lại khi rời đi */
export function takeLoadedTextures() {
  textures.clear()
  return loadedTextures.splice(0)
}

/** Mỗi ảnh chỉ nằm trong bộ nhớ card một lần dù nhiều nơi dùng */
export function loadTexture(path: string, color: boolean, repeat = true) {
  const key = `${path} ${color} ${repeat}`
  const loading = textures.get(key) ?? readTexture(path, color, repeat)
  textures.set(key, loading)
  return loading
}

async function readTexture(path: string, color: boolean, repeat: boolean) {
  const texture = await textureLoader.loadAsync(`${ROOT}/${path}`)
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  loadedTextures.push(texture)
  return texture
}

/** Model trong bản build được nén gzip (hai byte đầu 1f 8b), lúc dev thì không */
async function unzip(buffer: ArrayBuffer) {
  const [first, second] = new Uint8Array(buffer, 0, 2)
  if (first !== 0x1f || second !== 0x8b) return buffer
  return new Response(new Blob([buffer]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

export async function loadModel(path: string): Promise<GLTF> {
  const buffer = (await fileLoader.loadAsync(`${ROOT}/${path}`)) as ArrayBuffer
  return gltfLoader.parseAsync(await unzip(buffer), '')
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
