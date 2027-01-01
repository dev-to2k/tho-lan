import * as THREE from 'three'
import { loadModel } from '../engine/assets'

/** Loài san hô đã có model mới do đội mô hình dựng: file và tên node. Chưa có thì lấy env/coral/<loài>.glb */
const REMADE_CORALS: Record<string, [string, string] | undefined> = {
  brain_coral: ['hero/san-ho-nao.glb', 'san-ho-nao'],
  table_coral: ['hero/san-ho-ban-2.glb', 'san-ho-ban'],
  plate_coral: ['hero/san-ho-phien.glb', 'san-ho-phien'],
  sea_fan: ['hero/quat-bien.glb', 'sea_fan'],
  anemone: ['hero/hai-quy-san.glb', 'hai-quy-san'],
}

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

/** Đội mô hình đặt tên _LOD0/1/2, buildCells tìm theo <tên>, <tên>_lod1, <tên>_lod2 */
export async function loadSet(path: string) {
  const { scene } = await loadModel(path)
  scene.traverse((node) => (node.name = node.name.replace('_LOD0', '').replace('_LOD', '_lod')))
  return scene
}

/** San hô cành nhìn xa là mấy tấm ảnh cắt nhau: nhánh vẫn mảnh và tròn mà chỉ tốn 16 tam giác */
async function loadStaghorn() {
  const [{ scene }, card] = await Promise.all([loadModel('env/coral/staghorn.glb'), loadModel('hero/san-ho-canh-xa.glb')])
  const mesh = card.scene.getObjectByName('staghorn_card') as THREE.Mesh
  // tấm nào cũng có sẵn hai mặt trong lưới, bật DoubleSide là mặt sau tối đen
  ;(mesh.material as THREE.Material).alphaToCoverage = true
  mesh.name = 'staghorn_lod2'
  scene.add(mesh)
  return scene
}

export async function loadCoral(kind: string): Promise<THREE.Object3D> {
  if (kind === 'staghorn') return loadStaghorn()
  const remade = REMADE_CORALS[kind]
  if (!remade) return (await loadModel(`env/coral/${kind}.glb`)).scene
  const [file, node] = remade
  const scene = await loadSet(file)
  scene.traverse((child) => (child.name = child.name.replace(node, kind)))
  return scene
}
