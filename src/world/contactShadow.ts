import * as THREE from 'three'

// Bóng nắng cả vùng quá thưa để thấy bóng con vật nhỏ, thiếu bóng thì nhìn như lơ lửng.
// Mỗi con có thêm một vệt tối mờ dưới bụng, hai tam giác.

const SIZE = 32

function createBlob() {
  const pixels = new Uint8Array(SIZE * SIZE * 4)
  for (let i = 0; i < SIZE * SIZE; i++) {
    const x = ((i % SIZE) + 0.5) / SIZE - 0.5
    const y = (Math.floor(i / SIZE) + 0.5) / SIZE - 0.5
    const edge = Math.max(0, 1 - Math.hypot(x, y) * 2)
    pixels[i * 4 + 3] = 255 * edge * edge * (3 - 2 * edge)
  }
  const texture = new THREE.DataTexture(pixels, SIZE, SIZE)
  texture.magFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
const material = new THREE.MeshBasicMaterial({
  map: createBlob(),
  color: '#04090a',
  opacity: 0.6,
  transparent: true,
  depthWrite: false,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
})

export function createContactShadow([width, length]: [number, number]) {
  const shadow = new THREE.Mesh(geometry, material)
  shadow.scale.set(width, 1, length)
  shadow.position.y = 0.003
  return shadow
}
