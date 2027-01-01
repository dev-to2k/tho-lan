// Ngân sách hình: cảnh có nhẹ đủ cho máy người chơi không, có thiếu file không, có vẽ ra hình không.
// Máy kiểm không có card đồ họa nên ở đây chỉ đếm khối lượng vẽ, không đo khung hình/giây.
import assert from 'node:assert/strict'
import { after, test, type TestContext } from 'node:test'
import { closeAll, ENGINE, openGame, step, type ProfileName, type Session } from './browser.ts'
import { enterSea } from './diver.ts'

interface Limits {
  triangles: number
  drawCalls: number
  textureMB: number
  downloadMB: number
}
type Metric = keyof Limits

interface Device {
  name: string
  profile: ProfileName
  quality: 'low' | 'medium' | 'high'
  /** mức phải đạt: studio/art/01-thong-so-ky-thuat.md mục 6 */
  budget: Limits
  /** trần tạm, cao hơn số đo ngày 01/01/2027 khoảng 10%; hạ xuống mỗi khi cảnh nhẹ đi */
  ceiling: Limits & { textures: number }
  over: Partial<Record<Metric, string>>
}

const PHONE: Limits = { triangles: 200_000, drawCalls: 100, textureMB: 100, downloadMB: 8 }
const DESKTOP: Limits = { triangles: 1_000_000, drawCalls: 300, textureMB: 350, downloadMB: 16 }

const DEVICES: Device[] = [
  {
    name: 'điện thoại mức vừa', profile: 'phone', quality: 'medium', budget: PHONE,
    ceiling: { triangles: 200_000, drawCalls: 90, textureMB: 75, downloadMB: 8, textures: 190 },
    over: {},
  },
  {
    name: 'điện thoại mức nhẹ (mặc định)', profile: 'phone', quality: 'low', budget: PHONE,
    ceiling: { triangles: 165_000, drawCalls: 85, textureMB: 70, downloadMB: 8, textures: 175 },
    over: {},
  },
  {
    name: 'máy tính mức đẹp', profile: 'desktop', quality: 'high', budget: DESKTOP,
    ceiling: { triangles: 640_000, drawCalls: 103, textureMB: 130, downloadMB: 16, textures: 190 },
    over: {},
  },
]

const LABELS: Record<Metric, string> = { triangles: 'tam giác', drawCalls: 'lượt vẽ', textureMB: 'MB ảnh trong bộ nhớ hình', downloadMB: 'MB tải tới lúc lặn' }

// Cảnh rải ngẫu nhiên mỗi ngày: cố định để lần chạy nào cũng đếm cùng một cảnh.
const SAME_RANDOM = `{ let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 }`
// Số tam giác không phụ thuộc độ phân giải, nên vẽ ít điểm ảnh cho nhanh.
const FEW_PIXELS = { deviceScaleFactor: 0.4 }
// Dời chỗ nhìn thì vật đổi mức chi tiết vẽ cả hai bản trong 0,4 giây (crossfade.ts): chờ tan xong mới đếm.
const SETTLE_SEC = 0.5
// Hai hang gần thuyền (DENS trong world.ts), lượt đầu có tôm ở một trong hai.
const NEAR_DENS = [
  { name: 'hang tôm phải', x: 4.6, z: 8.2, yaw: Math.PI + 0.35 },
  { name: 'hang tôm trái', x: -5.4, z: 10.4, yaw: Math.PI - 0.5 },
]

/** Vẽ một khung, rồi vẽ lại không có lượt bóng để biết bóng chiếm bao nhiêu. */
function drawAndCount() {
  const { game, stats } = (window as any).__qa
  const clock = (window as any).__clock
  const shadow = game.renderer.shadowMap

  const countEdges = () => {
    const size = 64
    const canvas = Object.assign(document.createElement('canvas'), { width: size, height: size })
    const context = canvas.getContext('2d')!
    context.drawImage(game.renderer.domElement, 0, 0, size, size)
    const { data } = context.getImageData(0, 0, size, size)
    const isEdge = (i: number) => [0, 1, 2].some((channel) => Math.abs(data[i + channel] - data[i + 4 + channel]) > 12)
    return Array.from({ length: size * size - 1 }, (_, i) => i).filter((i) => i % size < size - 1 && isEdge(i * 4)).length
  }
  const textureMB = () => {
    const images = new Map<string, number>()
    const add = (texture: any) => {
      if (!texture?.isTexture || !texture.image?.width) return
      const { width, height, depth = 1 } = texture.image
      // ảnh đã nén thì cộng đúng số byte gửi lên card; ảnh thường 4 byte mỗi điểm, thêm một phần ba cho các bản thu nhỏ
      const packed = texture.isCompressedTexture && texture.mipmaps.reduce((sum: number, { data }: any) => sum + data.byteLength, 0)
      images.set(`${texture.source.uuid} ${texture.colorSpace}`, (packed || (width * height * depth * 4 * 4) / 3) / 2 ** 20)
    }
    const addMaterial = (material: any) => {
      Object.values(material).forEach(add)
      Object.values(material.uniforms ?? {}).forEach((uniform: any) => add(uniform.value))
    }
    game.scene.traverse((node: any) => [node.material].flat().filter(Boolean).forEach(addMaterial))
    return [...images.values()].reduce((sum, size) => sum + size, 0)
  }

  // vật vừa tải xong có thêm một khung vẽ cỡ 0 để dịch shader (crossfade.ts), chỉ một khung nên không đếm
  clock.draw()
  // khung nặng nhất là khung có vẽ lại bóng; game chỉ vẽ lại bóng vài khung một lần
  game.frameCount = 0
  clock.draw()
  const edges = countEdges()
  const full = stats()
  // tắt hẳn để khung này chắc chắn không có lượt bóng
  const drawShadow = shadow.render
  shadow.render = () => {}
  clock.draw()
  const bare = stats()
  shadow.render = drawShadow
  return {
    triangles: full.triangles, drawCalls: full.drawCalls, textures: full.textures, textureMB: textureMB(), edges,
    shadowTriangles: full.triangles - bare.triangles,
  }
}
type View = ReturnType<typeof drawAndCount> & { name: string }

/**
 * Rải con vật lại từ một dãy số cố định. File tải xong theo thứ tự khác nhau thì game lấy số ngẫu nhiên lệch nhau,
 * mỗi con ốc lọt thêm vào khung là 5.000 tam giác và 2 lượt vẽ.
 */
async function placeSameCatch(page: any) {
  await page.evaluate(SAME_RANDOM)
  await page.evaluate(async () => {
    const { world } = (window as any).__qa.game
    Object.defineProperty(world, 'before', { value: [], configurable: true })
    await world.respawn()
  })
}

/** Đặt người chơi cạnh cửa hang, nhìn chếch xuống. */
function placeAtDen({ x, z, yaw }: { x: number; z: number; yaw: number }) {
  const { game, place } = (window as any).__qa
  place(x + Math.sin(yaw) * 1.2, game.world.site.height(x, z) + 1, z + Math.cos(yaw) * 1.2, yaw, -0.75, false)
}

async function goToBay(page: any) {
  await page.evaluate(() => {
    const { game, setState } = (window as any).__qa
    Object.assign(window, { __reef: game.world })
    setState({ zone: 'zone_fjord' })
  })
  await page.waitForFunction(() => {
    const { world, hunt } = (window as any).__qa.game
    return world !== (window as any).__reef && hunt.world === world
  })
}

async function readDownloadMB(page: any): Promise<number> {
  const bytes = await page.evaluate(() => {
    const files = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
    return files.filter(({ name }) => name.startsWith('http')).reduce((sum, file) => sum + file.transferSize, 0)
  })
  return bytes / 2 ** 20
}

/** Chờ tới khi một giây liền không có gì tải thêm */
async function settledDownloadMB(page: any) {
  let before = -1
  let now = await readDownloadMB(page)
  while (now > before) {
    before = now
    await page.waitForTimeout(1000)
    now = await readDownloadMB(page)
  }
  return now
}

async function measure({ profile, quality }: Device) {
  // nen=1: nén ảnh như trên máy có card. Máy không đọc được BC7 lẫn ASTC thì vẫn tốn khoảng 250 MB, bài này không đo ca đó
  const session: Session = await openGame(profile, { quality, initScript: SAME_RANDOM, context: FEW_PIXELS, query: `${ENGINE}&nen=1` })
  const { page, context, missing, errors } = session
  const views: View[] = []
  const look = async (name: string) => {
    await step(page, SETTLE_SEC)
    views.push({ name, ...(await page.evaluate(drawAndCount)) })
  }
  // camera màn đầu lướt theo đồng hồ, chỉnh về một giờ cố định
  await page.evaluate(() => ((window as any).__qa.game.last = 10))
  await placeSameCatch(page)
  await look('màn đầu')
  await enterSea(session, 'Bắt đầu')
  await placeSameCatch(page)
  await look('mặt nước')
  // đo lúc đã bơi được: có cả tiếng tải sau khi bấm Bắt đầu, chưa có đồ ở xa vốn chỉ tải khi lặn xuống
  const downloadMB = await settledDownloadMB(page)
  await page.evaluate(() => (window as any).__qa.place(0.8, -2, 12, Math.PI / 2, 0, false))
  await look('dưới rạn')
  for (const den of NEAR_DENS) {
    await page.evaluate(placeAtDen, den)
    await look(den.name)
  }
  await goToBay(page)
  await placeSameCatch(page)
  await look('Vịnh Sương')
  await context.close()
  return { views, downloadMB, missing: [...new Set(missing)], errors }
}
type Report = Awaited<ReturnType<typeof measure>>

const reports = new Map<Device, Promise<Report>>()
function reportOf(device: Device) {
  if (!reports.has(device)) reports.set(device, measure(device))
  return reports.get(device)!
}

const most = (views: View[], metric: 'triangles' | 'drawCalls' | 'textures' | 'textureMB') => Math.max(...views.map((view) => view[metric]))

function summarize({ views, downloadMB }: Report): Limits & { textures: number } {
  return {
    triangles: most(views, 'triangles'), drawCalls: most(views, 'drawCalls'), textures: most(views, 'textures'),
    textureMB: most(views, 'textureMB'), downloadMB,
  }
}

function printTable(t: TestContext, { name }: Device, { views, downloadMB }: Report) {
  t.diagnostic(`${name}: tải ${downloadMB.toFixed(1)} MB tới lúc lặn`)
  for (const view of views) {
    const thousands = (count: number) => `${Math.round(count / 1000)}k`.padStart(5)
    t.diagnostic(`${view.name.padEnd(13)}|${thousands(view.triangles)} tam giác (bóng ${thousands(view.shadowTriangles)}) | ${String(view.drawCalls).padStart(3)} lượt vẽ | ${String(view.textures).padStart(3)} texture, ${view.textureMB.toFixed(0)} MB`)
  }
}

after(closeAll)

for (const device of DEVICES) {
  const { name, budget, ceiling, over } = device

  test(`${name}: góc nào cũng ra hình, không lỗi`, async (t) => {
    const report = await reportOf(device)
    printTable(t, device, report)
    for (const view of report.views) assert.ok(view.edges > 100, `${view.name} gần như một màu, chỉ ${view.edges} chỗ có nét`)
    assert.deepEqual(report.errors, [])
  })

  test(`${name}: không nặng thêm so với trần tạm`, async () => {
    const found = summarize(await reportOf(device))
    const heavier = Object.entries(ceiling).filter(([metric, limit]) => found[metric as Metric] > limit)
    assert.deepEqual(heavier.map(([metric, limit]) => `${metric}: ${found[metric as Metric]} vượt trần ${limit}`), [])
  })

  for (const metric of Object.keys(budget) as Metric[]) {
    const now = over[metric]
    const limit = budget[metric]
    test(`${name}: tối đa ${limit.toLocaleString('vi')} ${LABELS[metric]}`, { todo: now && `đang vượt: ${now}` }, async () => {
      const found = summarize(await reportOf(device))[metric]
      assert.ok(found <= limit, `đo được ${found.toLocaleString('vi', { maximumFractionDigits: 1 })}, tối đa ${limit.toLocaleString('vi')}`)
    })
  }
}

test('đủ mọi file hình', async () => {
  const { missing } = await reportOf(DEVICES[0])
  assert.deepEqual(missing, [])
})
