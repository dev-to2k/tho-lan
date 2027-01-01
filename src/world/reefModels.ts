import * as THREE from 'three'
import { loadModel } from '../engine/assets'

/** Loài san hô đã có model mới do đội mô hình dựng: file và tên node. Chưa có thì lấy env/coral/<loài>.glb */
export const REMADE_CORALS: Record<string, [string, string] | undefined> = {
  brain_coral: ['hero/san-ho-nao.glb', 'san-ho-nao'],
  table_coral: ['hero/san-ho-ban.glb', 'san_ho_ban'],
}

/** Đội mô hình đặt tên _LOD0/1/2, buildCells tìm theo <tên>, <tên>_lod1, <tên>_lod2 */
export async function loadSet(path: string) {
  const { scene } = await loadModel(path)
  scene.traverse((node) => (node.name = node.name.replace('_LOD0', '').replace('_LOD', '_lod')))
  return scene
}

export async function loadCoral(kind: string): Promise<THREE.Object3D> {
  const remade = REMADE_CORALS[kind]
  if (!remade) return (await loadModel(`env/coral/${kind}.glb`)).scene
  const [file, node] = remade
  const scene = await loadSet(file)
  scene.traverse((child) => (child.name = child.name.replace(node, kind)))
  return scene
}
