// Chụp thử Vách Hòn Mây: node tools/wall/shot.cjs <thư mục ra> [quality] [cảnh...]
// Cần chạy trước: npx vite --config vite.shot.config.ts --port 5199
const { chromium } = require('playwright')

// x, y, z, yaw, pitch, đèn
const VIEWS = {
  lip: [-2, -7.5, 4, Math.PI, -0.25, false],
  wall: [-4, -14, 27, 0.15, 0.02, false],
  foot: [14, -17, 23, -0.1, -0.1, true],
  crack: [-14, -12, 22, 0, 0.1, false],
  fan: [14, -15, 21.5, -0.5, 0, true],
  boulder: [-3, -19.5, 29, Math.PI, -0.1, true],
  deep: [5, -16, 42, 0.1, 0.05, false],
}

async function main() {
  const [out, quality = 'medium', ...names] = process.argv.slice(2)
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
  page.on('pageerror', (error) => console.log('LỖI', error.message))
  page.on('console', (message) => ['error', 'warning'].includes(message.type()) && console.log(message.text().slice(0, 300)))
  await page.goto(`http://localhost:5199/dev.html?zone=zone_wall&quality=${quality}`)
  await page.waitForFunction('window.__ready', null, { timeout: 240000 })
  for (const name of names.length ? names : Object.keys(VIEWS)) {
    const [x, y, z, yaw, pitch, light] = VIEWS[name]
    await page.evaluate(([x, y, z, yaw, pitch, light]) => {
      window.__qa.setState({ lightOn: light })
      window.__qa.place(x, y, z, yaw, pitch)
    }, [x, y, z, yaw, pitch, light])
    const from = await page.evaluate(() => window.__qa.game.renderer.info.render.frame)
    await page.waitForFunction((n) => window.__qa.game.renderer.info.render.frame > n + 30, from, { timeout: 120000 })
    await page.screenshot({ path: `${out}/${quality}-${name}.jpg`, type: 'jpeg', quality: 85 })
    console.log(name, JSON.stringify(await page.evaluate(() => window.__qa.stats())))
  }
  await browser.close()
}
main()
