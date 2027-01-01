import * as THREE from 'three'
import { underwater } from '../../engine/water'
import { createBackdrop, createSurface, waveHeight } from '../surface'
import layout from './layout.json'

// Khối thô của bến. Model Blender thay từng món theo cùng id, xem Shore.swapModels.

const paint = (color: string, roughness = 0.9) => underwater(new THREE.MeshStandardMaterial({ color, roughness }))

function box(size: number[], material: THREE.Material) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]).translate(0, size[1] / 2, 0), material)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

/** Mặt đi được, vẽ thành khối dày để nhìn từ dưới nước vẫn đặc. */
function createGround(sand: THREE.Material, concrete: THREE.Material, wood: THREE.Material) {
  const materials: Record<string, THREE.Material> = { bo_ke: concrete, goc_cau: concrete, cau: wood, choi_ong_tu: wood }
  const group = new THREE.Group()
  group.name = 'nen'
  for (const { id, x, z, y } of layout.areas) {
    const isDeck = materials[id] === wood
    const bottom = isDeck ? 1.05 : -3
    const geometry = new THREE.BoxGeometry(x[1] - x[0], 1, z[1] - z[0])
    const position = geometry.attributes.position
    for (let i = 0; i < position.count; i++) {
      const top = position.getZ(i) < 0 ? y[0] : y[1]
      position.setY(i, position.getY(i) > 0 ? top : bottom)
    }
    geometry.computeVertexNormals()
    const mesh = new THREE.Mesh(geometry, materials[id] ?? sand)
    mesh.position.set((x[0] + x[1]) / 2, 0, (z[0] + z[1]) / 2)
    mesh.castShadow = isDeck
    mesh.receiveShadow = true
    group.add(mesh)
  }
  // đáy cát nghiêng tiếp ra khơi và đất liền phía sau, chỉ để nhìn
  const bed = new THREE.Mesh(new THREE.PlaneGeometry(140, 50).rotateX(-Math.PI / 2 + 0.06), sand)
  bed.position.set(0, -2.45, 38)
  const back = box([140, 1.15, 40], paint('#6f7a4c'))
  back.position.set(0, 0, -40)
  group.add(bed, back)
  return group
}

function createPiles(wood: THREE.Material) {
  const geometry = new THREE.CylinderGeometry(0.11, 0.13, 4.4, 7)
  const piles = new THREE.InstancedMesh(geometry, wood, 20)
  const at = new THREE.Matrix4()
  for (let i = 0; i < 20; i++) piles.setMatrixAt(i, at.makeTranslation(i % 2 ? 0.9 : 3.1, -1.1, Math.floor(i / 2) * 2.7 + 1))
  piles.castShadow = true
  return piles
}

function createBlock({ id, center, size, color, roof, walls }: (typeof layout.blocks)[number]) {
  const group = new THREE.Group()
  group.name = id
  group.position.fromArray(center)
  const material = paint(color)
  if (!roof) return group.add(box(size, material))
  const [width, height, depth] = size
  if (walls) {
    group.add(box(size, material))
  } else {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const post = box([0.16, height, 0.16], material)
      post.position.set((sx * (width - 0.2)) / 2, 0, (sz * (depth - 0.2)) / 2)
      group.add(post)
    }
    const wall = box([width, height, 0.12], material)
    wall.position.z = -depth / 2
    group.add(wall)
  }
  const top = box([width + 0.8, 0.12, depth + 0.9], paint(roof, 0.7))
  top.position.y = height
  top.rotation.x = 0.09
  return group.add(top)
}

/** Người tạm: thân, đầu, nón lá. */
function createPerson({ id, at, yaw, color }: (typeof layout.people)[number]) {
  const group = new THREE.Group()
  group.name = id
  group.position.set(at[0], 1.2, at[1])
  group.rotation.y = yaw
  const skin = paint('#b07a55')
  const legs = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.62, 4, 10), paint('#2e3138'))
  legs.position.y = 0.45
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.42, 4, 12), paint(color))
  body.position.y = 1.1
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 16, 12), skin)
  head.position.y = 1.56
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.27, 0.17, 20), paint('#d8c58f'))
  hat.position.y = 1.7
  group.add(legs, body, head, hat)
  group.traverse((node) => {
    node.castShadow = true
  })
  return group
}

function createBoat() {
  const { id, center, size, color } = layout.boat
  const group = new THREE.Group()
  group.name = id
  group.position.fromArray(center)
  const hull = box(size, paint(color, 0.6))
  hull.position.y = -0.35
  const bow = new THREE.Mesh(new THREE.ConeGeometry(size[0] / 1.42, 1.6, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2), paint(color, 0.6))
  bow.scale.y = 0.56
  bow.position.set(0, 0.17, size[2] / 2 + 0.78)
  group.add(hull, bow)
  return group
}

export function createBlockout() {
  const group = new THREE.Group()
  const sand = paint('#d6c094')
  const wood = paint('#7d6347')
  const boat = createBoat()
  const surface = createSurface()
  group.add(createBackdrop(), createGround(sand, paint('#9d9a91'), wood), createPiles(wood), boat, surface)
  layout.blocks.forEach((block) => group.add(createBlock(block)))
  layout.people.forEach((person) => group.add(createPerson(person)))
  return {
    group,
    update(time: number, camera: THREE.Vector3) {
      surface.position.set(Math.round(camera.x), 0, Math.round(camera.z))
      const { x, z } = boat.position
      boat.position.y = waveHeight(x, z, time)
      boat.rotation.z = (waveHeight(x - 1, z, time) - waveHeight(x + 1, z, time)) * 0.5
    },
  }
}
