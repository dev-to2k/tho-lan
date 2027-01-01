// Đo phần tính của rạn và đàn cá trong cảnh game thật, cùng góc máy, cùng thời điểm.
//   node rust/measure.cjs <địa chỉ trang dev.html> [thư mục ghi ảnh]
// In ms trung vị mỗi khung, số lệnh vẽ, số instance. Máy không có card đồ họa: số ms ở đây chỉ là CPU.
const { chromium } = require('playwright')
const [url, shots] = process.argv.slice(2)

const VIEWS = [[0, -2, 2, Math.PI, -0.2], [-2, -3.5, 9, Math.PI, 0], [5, -4, 20, 0.6, -0.1]]

async function run() {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
  page.on('console', (message) => message.type() === 'warning' && /Rust/.test(message.text()) && console.log(message.text()))
  await page.goto(url)
  await page.waitForFunction(() => window.__ready, null, { timeout: 120000 })
  for (const [n, view] of VIEWS.entries()) {
    const result = await page.evaluate((place) => {
      const { game } = window.__qa
      const { world } = game
      game.renderer.setAnimationLoop(null)
      window.__qa.place(...place)
      for (let i = 1; i <= 3; i++) game.frame(1000 * (game.last + 1 / 60))
      const eye = game.camera.position
      let time = game.last
      const step = () => {
        time += 1 / 60
        if (world.rust) return world.rust.update(time, 1 / 60, eye)
        world.scenery.update(eye)
        world.fish.update(time, 1 / 60, eye)
      }
      const rounds = Array.from({ length: 15 }, () => {
        const start = performance.now()
        for (let i = 0; i < 200; i++) step()
        return (performance.now() - start) / 200
      }).sort((a, b) => a - b)
      const counts = []
      world.seabed.traverse((mesh) => mesh.isInstancedMesh && counts.push(mesh.visible ? mesh.count : 0))
      // trang ảnh: cho hai bản về cùng thời điểm rồi vẽ
      for (let i = 1; i <= 3; i++) game.frame(1000 * (time + i / 60))
      const { calls, triangles } = game.renderer.info.render
      return { ms: +rounds[7].toFixed(4), min: +rounds[0].toFixed(4), calls, triangles, instances: counts.reduce((a, b) => a + b, 0), counts: counts.join(',') }
    }, view)
    const { counts, ...line } = result
    console.log(JSON.stringify(line))
    if (process.env.COUNTS) console.log(counts)
    if (shots) await page.screenshot({ path: `${shots}-${n}.png` })
  }
  await browser.close()
}
run()
