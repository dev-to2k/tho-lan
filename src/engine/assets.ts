import * as THREE from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'

const manager = new THREE.LoadingManager()
const textureLoader = new THREE.TextureLoader(manager)
const gltfLoader = new GLTFLoader(manager)

export function onLoadingProgress(listener: (progress: number) => void) {
  manager.onProgress = (_url, loaded, total) => listener(loaded / total)
}

export async function loadTexture(path: string, color: boolean, repeat = true) {
  const texture = await textureLoader.loadAsync(`./assets/${path}`)
  texture.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 8
  return texture
}

export function loadModel(path: string): Promise<GLTF> {
  return gltfLoader.loadAsync(`./assets/${path}`)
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
  const image = await new THREE.ImageLoader(manager).loadAsync('./assets/water/caustics.webp')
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
