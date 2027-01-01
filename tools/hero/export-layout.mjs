// Xuất bố cục khối rạn mẫu ra JSON thuần cho engine khác đọc. Cần máy chủ vite đang chạy:
// NODE_PATH=$(npm root -g) node tools/hero/export-layout.mjs [thư mục đích] [địa chỉ máy chủ]
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

// playwright cài toàn cục: import thường không đọc NODE_PATH
const { chromium } = createRequire(import.meta.url)('playwright')

const [, , target = '/mnt/project-files/studio/hero', server = 'http://localhost:5199'] = process.argv
const QUALITIES = ['high', 'low']
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
const WRITE_DELAY = 10_000 // mount mạng ghi trễ

const CORALS = ['staghorn', 'table_coral', 'plate_coral', 'brain_coral', 'sea_fan', 'tube_sponge', 'soft_coral']
/** Mọi file mà createDressing dùng, tính từ public/assets */
const FILES = [
  'hero/hang.glb',
  'hero/vat-bam.glb',
  'hero/vun.glb',
  'env/rocks.glb',
  'env/reef_far.glb',
  ...['boulder_05', 'cliff_02'].flatMap((name) => [0, 1].map((level) => `env/rock/rock_${name}_lod${level}.glb`)),
  ...CORALS.map((kind) => `env/coral/${kind}.glb`),
]
/** Đá quét giữ tên gốc trong file, game gọi bằng tên ngắn */
const SCAN_NAMES = { 'env/rock/rock_boulder_05_lod0.glb': 'boulder', 'env/rock/rock_cliff_02_lod0.glb': 'cliff' }
/** Vật nằm trên cát: y tính từ mặt cát ngay dưới chân vật, không phải từ gốc khối */
const ON_SAND = ['vun', 'rock_5', 'nhanh_gay']

/** Chạy trong trang: dựng lại khối rạn ở gốc toạ độ trên nền phẳng, tìm tên model bằng cách so lưới với từng file */
async function readLayout({ files, scanNames, onSand, quality }) {
  const { createDressing } = await import('/src/hero/dressing.ts')
  const { loadModel } = await import('/src/engine/assets.ts')
  const { scene } = window.__hero
  const Matrix4 = scene.matrix.constructor

  const round = (values) => Array.from(values, (value) => Number(value.toFixed(4)) + 0)
  const trianglesOf = ({ index, attributes }) => (index ?? attributes.position).count / 3
  const keyOf = (geometry) => {
    const { array } = geometry.attributes.position
    return `${trianglesOf(geometry)}:${array.length}:${Array.from(array.slice(0, 300)).join()}`
  }

  const sources = new Map()
  for (const file of files) {
    const { scene: root, parser } = await loadModel(file)
    root.updateWorldMatrix(true, true)
    root.traverse((mesh) => {
      if (!mesh.isMesh) return
      const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
      const key = keyOf(geometry)
      if (sources.has(key)) throw new Error(`Hai lưới trùng nhau: ${file} ${mesh.name}`)
      const node = parser.json.nodes[parser.associations.get(mesh).nodes].name
      sources.set(key, { file, node, triangles: trianglesOf(geometry) })
    })
  }
  const sourceOf = ([mesh, ...others]) => {
    const source = sources.get(keyOf(mesh.geometry))
    if (!source || others.length > 0) throw new Error('Có lưới không khớp đúng một node trong các file')
    return source
  }

  const { cells, small } = await createDressing({ height: () => 0 }, quality, [new Matrix4()])
  const models = cells.map(({ levels, items }) => {
    const found = levels.map(sourceOf)
    const node = scanNames[found[0].file] ?? found[0].node.replace('_LOD0', '')
    const model = {
      file: found[0].file,
      node,
      levels: found.map((_, level) => (level === 0 ? node : `${node}_lod${level}`)),
      sources: found,
      onSand: onSand.includes(node),
      count: items.length,
      matrices: items.flatMap(({ matrix }) => round(matrix.elements)),
    }
    if (items[0].color) model.colors = items.flatMap(({ color }) => round(color.toArray()))
    return model
  })
  const generated = small[0].meshes.map((mesh, i) => {
    const node = ['reu', 'nhanh_gay'][i]
    const { index, attributes } = mesh.geometry
    const geometry = { positions: round(attributes.position.array), normals: round(attributes.normal.array) }
    if (attributes.color) geometry.colors = round(attributes.color.array)
    geometry.indices = Array.from(index.array)
    return {
      node,
      triangles: trianglesOf(mesh.geometry),
      baseColor: round(mesh.material.color.toArray()),
      onSand: onSand.includes(node),
      geometry,
      count: mesh.count,
      matrices: round(mesh.instanceMatrix.array),
      colors: round(mesh.instanceColor.array),
    }
  })

  // Số liệu của cảnh đang chạy, để đối chiếu với file đã ghi
  const shown = []
  scene.traverse((mesh) => {
    if (!mesh.isInstancedMesh) return
    const generatedIndex = small[0].meshes.findIndex(({ geometry }) => keyOf(geometry) === keyOf(mesh.geometry))
    const source = sources.get(keyOf(mesh.geometry)) ?? generated[generatedIndex]
    if (!source) return
    shown.push({
      file: source.file,
      node: source.node,
      capacity: mesh.instanceMatrix.count,
      triangles: trianglesOf(mesh.geometry),
      matrices: Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16)),
      colors: Array.from(mesh.instanceColor?.array.slice(0, mesh.count * 3) ?? []),
    })
  })
  return { models, generated, shown }
}

const meshesOf = ({ models, generated }) => [...models.flatMap((model) => model.sources.map((source) => ({ ...model, ...source }))), ...generated]
const sum = (list, value) => list.reduce((total, item) => total + value(item), 0)

/** Mỗi vật trang đang vẽ phải có trong file: cùng ma trận (trang đặt khối ở y = ground) và cùng màu */
function hasInstance(mesh, page, i, ground) {
  const wanted = page.matrices.slice(i * 16, i * 16 + 16)
  wanted[13] -= ground
  const near = (a, b) => Math.abs(a - b) < 2e-4
  for (let k = 0; k < mesh.count; k++) {
    const sameMatrix = wanted.every((value, j) => (mesh.onSand && j === 13) || near(value, mesh.matrices[k * 16 + j]))
    const sameColor = !mesh.colors || mesh.colors.slice(k * 3, k * 3 + 3).every((value, j) => near(value, page.colors[i * 3 + j]))
    if (sameMatrix && sameColor) return true
  }
  return false
}

function check(layout, shown, ground) {
  const meshes = meshesOf(layout)
  if (meshes.length !== shown.length) throw new Error(`File có ${meshes.length} lưới, trang có ${shown.length}`)
  let compared = 0
  for (const mesh of meshes) {
    const page = shown.find(({ file, node }) => file === mesh.file && node === mesh.node)
    const sizes = mesh.matrices.length === mesh.count * 16 && (!mesh.colors || mesh.colors.length === mesh.count * 3)
    if (!page || !sizes || page.capacity !== mesh.count || page.triangles !== mesh.triangles) throw new Error(`Lệch số liệu: ${mesh.node}`)
    const drawn = page.matrices.length / 16
    for (let i = 0; i < drawn; i++) if (!hasInstance(mesh, page, i, ground)) throw new Error(`Lệch vị trí hoặc màu: ${mesh.node} vật ${i}`)
    compared += drawn
  }
  return compared
}

async function exportLayout(browser, quality) {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
  await page.goto(`${server}/hero.html?still&shot=den&quality=${quality}`)
  // chờ vài khung hình để trang chia xong các mức chi tiết, rồi dừng vẽ cho nhẹ máy
  await page.waitForFunction(() => window.__ready && window.__hero.renderer.info.render.frame > 3, null, { timeout: 180_000 })
  await page.evaluate(() => window.__hero.renderer.setAnimationLoop(null))
  const { models, generated, shown } = await page.evaluate(readLayout, { files: FILES, scanNames: SCAN_NAMES, onSand: ON_SAND, quality })
  const ground = await page.evaluate(async () => (await import('/src/hero/reef.ts')).GROUND)
  await page.close()

  const path = join(target, `bo-cuc-${quality}.json`)
  const text = JSON.stringify({ version: 1, units: 'm', axes: 'Y lên, cửa hang nhìn về -Z', quality, models, generated })
  await writeFile(path, text)
  await sleep(WRITE_DELAY)
  const saved = await readFile(path, 'utf8')
  if (saved !== text) throw new Error(`${path} đọc lại không giống bản đã ghi`)
  const layout = JSON.parse(saved)
  const compared = check(layout, shown, ground)
  const all = [...layout.models, ...layout.generated]
  console.log(path, {
    model: layout.models.length,
    vậtModel: sum(layout.models, ({ count }) => count),
    vậtSinh: sum(layout.generated, ({ count }) => count),
    tamGiácBảnGần: sum(all, ({ count, sources, triangles }) => count * (triangles ?? sources[0].triangles)),
    tamGiácTrang: sum(shown.filter((mesh) => all.some(({ file, node, sources }) => mesh.file === file && mesh.node === (sources?.[0].node ?? node))), ({ capacity, triangles }) => capacity * triangles),
    vậtĐãSoVịTrí: compared,
    KB: Math.round(Buffer.byteLength(text) / 1024),
  })
}

await mkdir(target, { recursive: true })
const browser = await chromium.launch({ args: ARGS })
try {
  for (const quality of QUALITIES) await exportLayout(browser, quality)
} finally {
  await browser.close()
}
