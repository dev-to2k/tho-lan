import * as THREE from 'three'
import { loadModel } from '../engine/assets'

/** Loài san hô đã có model mới do đội mô hình dựng: file và tên node. Chưa có thì lấy env/coral/<loài>.glb */
const REMADE_CORALS: Record<string, [string, string] | undefined> = {
  brain_coral: ['hero/san-ho-nao.glb', 'san-ho-nao'],
  table_coral: ['hero/san-ho-ban-2.glb', 'san-ho-ban'],
  plate_coral: ['hero/san-ho-phien.glb', 'san-ho-phien'],
  sea_fan: ['hero/quat-bien.glb', 'sea_fan'],
  anemone: ['hero/hai-quy-san.glb', 'hai-quy-san'],
  tube_sponge: ['hero/hai-mien-ong.glb', 'hai-mien-ong'],
  soft_mound: ['hero/san-ho-mem.glb', 'san-ho-mem'],
}

const models = new Map<string, Promise<THREE.Object3D>>()

/** Khối rạn và vùng rạn xung quanh dùng chung model: chỉ tải một lần, chung lưới và ảnh, mỗi nơi một cây node và vật liệu riêng để tự đổi */
export async function loadReefModel(path: string) {
  const loading = models.get(path) ?? loadModel(path).then(({ scene }) => scene)
  models.set(path, loading)
  const copy = (await loading).clone(true)
  const materials = new Map<THREE.Material, THREE.Material>()
  copy.traverse((node) => {
    const mesh = node as THREE.Mesh
    if (!mesh.isMesh) return
    const shared = mesh.material as THREE.Material
    const own = materials.get(shared) ?? shared.clone()
    materials.set(shared, own)
    mesh.material = own
  })
  return copy
}

/** Nạp xong vùng lặn thì thôi giữ, để rời vùng là trả hết bộ nhớ */
export const forgetReefModels = () => models.clear()

/** Cuội và đá vụn: cùng đá tảng thu nhỏ, lại gần thì 250 tam giác, xa thì 36. Gọi trước khi bỏ bớt mức của stones */
export function createPebbles(stones: THREE.Object3D, lighter: THREE.Object3D) {
  const near = stones.getObjectByName('tang_a_lod2') as THREE.Mesh
  const far = lighter.getObjectByName('tang_a_lod3') as THREE.Mesh
  // bản xa nhất lấy vân từ ảnh của bản gần nhất
  const wide = (stones.getObjectByName('tang_a') as THREE.Mesh).material
  const root = new THREE.Group()
  ;[near, far].forEach(({ geometry }, level) => {
    const mesh = new THREE.Mesh(geometry, level === 0 ? near.material : wide)
    mesh.name = level === 0 ? 'cuoi' : 'cuoi_lod1'
    root.add(mesh)
  })
  return root
}

/** Loài nào đã mang sẵn bản rất xa trong model thì không cần mượn bản xa chung */
export const hasOwnFar = (kind: string) => kind === 'staghorn' || REMADE_CORALS[kind] !== undefined

/** Máy yếu: bỏ bản nặng nhất, mỗi bản lùi xuống một bậc; dáng, màu và chỗ mọc giữ y như máy mạnh */
export function dropHeaviest(root: THREE.Object3D, name: string) {
  const levels = [root.getObjectByName(name), ...[1, 2, 3].map((level) => root.getObjectByName(`${name}_lod${level}`))].filter((node) => node !== undefined)
  if (levels.length < 2) return
  levels.forEach((node, i) => {
    if (i === 0) node.name = `${name}_unused`
    else node.name = i === 1 ? name : `${name}_lod${i - 1}`
  })
}

/** Đội mô hình đặt tên _LOD0/1/2, buildCells tìm theo <tên>, <tên>_lod1, <tên>_lod2 */
export async function loadSet(path: string) {
  const scene = await loadReefModel(path)
  scene.traverse((node) => (node.name = node.name.replace('_LOD0', '').replace('_LOD', '_lod')))
  return scene
}

/** San hô cành nhìn xa là mấy tấm ảnh cắt nhau: nhánh vẫn mảnh và tròn mà chỉ tốn 16 tam giác */
async function loadStaghorn() {
  const [scene, card] = await Promise.all([loadReefModel('env/coral/staghorn.glb'), loadReefModel('hero/san-ho-canh-xa.glb')])
  const mesh = card.getObjectByName('staghorn_card') as THREE.Mesh
  // tấm nào cũng có sẵn hai mặt trong lưới, bật DoubleSide là mặt sau tối đen
  ;(mesh.material as THREE.Material).alphaToCoverage = true
  mesh.name = 'staghorn_lod2'
  scene.add(mesh)
  return scene
}

export async function loadCoral(kind: string): Promise<THREE.Object3D> {
  if (kind === 'staghorn') return loadStaghorn()
  const remade = REMADE_CORALS[kind]
  if (!remade) return loadReefModel(`env/coral/${kind}.glb`)
  const [file, node] = remade
  const scene = await loadSet(file)
  scene.traverse((child) => (child.name = child.name.replace(node, kind)))
  return scene
}
