// Xem cả khung hình của game tốn CPU vào đâu: node rust/profile.cjs <địa chỉ trang dev.html>
// Thêm số thứ hai để giả lập máy chậm bấy nhiêu lần: node rust/profile.cjs <địa chỉ> 4
// Chỉ là phần JavaScript và lệnh gọi WebGL phía trình duyệt, không gồm việc của card đồ họa.
const { chromium } = require('playwright')
const url = process.argv[2]
const SLOWER = Number(process.argv[3] ?? 1)
const FRAMES = 200

async function run() {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 64, height: 36 } })
  await page.goto(url)
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 })
  await page.evaluate(() => {
    const { game } = window.__qa
    game.renderer.setAnimationLoop(null)
    game.keepSmooth = () => {}
    window.__qa.place(-2, -3.5, 9, Math.PI, 0, false)
    window.__qa.setState({ phase: 'diving' })
    const gl = game.renderer.getContext()
    const parts = {}
    const wrap = (name, owner, key) => {
      const original = owner[key]
      parts[name] = 0
      owner[key] = function (...args) {
        const start = performance.now()
        const result = original.apply(this, args)
        parts[name] += performance.now() - start
        return result
      }
    }
    const { world } = game
    if (world.rust) wrap('rạn và đàn cá (Rust)', world.rust, 'update')
    else {
      wrap('lọc vật rạn', world.scenery, 'update')
      wrap('đàn cá', world.fish, 'update')
    }
    wrap('luật chơi, bơi, va chạm', game, 'simulate')
    wrap('cả world.update', world, 'update')
    wrap('vẽ và hậu kỳ', game.post, 'render')
    wrap('cả khung', game, 'frame')
    window.__frames = async (count) => {
      for (const name of Object.keys(parts)) parts[name] = 0
      for (let i = 0; i < count; i++) {
        game.frame(1000 * (game.last + 1 / 60))
        // chờ card (giả lập) vẽ xong để nó không lấn sang giờ của khung sau
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
      }
      return Object.fromEntries(Object.entries(parts).map(([name, ms]) => [name, +(ms / count).toFixed(3)]))
    }
  })
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setCPUThrottlingRate', { rate: SLOWER })
  await page.evaluate(() => window.__frames(60))
  console.log(await page.evaluate((count) => window.__frames(count), FRAMES))
  if (SLOWER > 1) return browser.close()
  await session.send('Profiler.enable')
  await session.send('Profiler.setSamplingInterval', { interval: 100 })
  await session.send('Profiler.start')
  await page.evaluate((count) => window.__frames(count), FRAMES)
  const { profile } = await session.send('Profiler.stop')
  const self = new Map()
  const byId = new Map(profile.nodes.map((node) => [node.id, node]))
  profile.samples.forEach((id, i) => {
    const { functionName, url: file } = byId.get(id).callFrame
    const name = `${functionName || '(ẩn danh)'} ${file.split('/').pop().split('?')[0]}`
    self.set(name, (self.get(name) ?? 0) + profile.timeDeltas[i] / 1000 / FRAMES)
  })
  const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 28)
  for (const [name, ms] of top) console.log(ms.toFixed(3), name)
  await browser.close()
}
run()
