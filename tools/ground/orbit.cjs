// Chụp quanh một tảng đá đủ 360 độ để tìm chỗ hở: node tools/ground/orbit.cjs <thư mục ra> [tên tảng...]
const { chromium } = require('playwright')
const { createServer } = require('vite')
const fs = require('fs')
const path = require('path')

const [out, ...wanted] = process.argv.slice(2)
// tên: vùng, x, z giữa tảng, khoảng cách đứng chụp
const TARGETS = {
  ran_vach_1: ['zone_reef', -20, 15, 11],
  ran_vach_2: ['zone_reef', 25, 27, 12],
  hang_2: ['zone_reef', -5.4, 10.4, 5],
  hang_3: ['zone_reef', 11.5, 19, 5],
  hang_4: ['zone_reef', -13, 22, 5],
  hang_5: ['zone_reef', 1.5, 27, 5],
  hang_6: ['zone_reef', 17, 34, 5],
  hang_7: ['zone_reef', -7.5, 38, 5],
  vinh_vach: ['zone_fjord', -32, 14, 12],
  vach_dong_da: ['zone_wall', -3.2, 40, 6],
  vach_khe: ['zone_wall', -14, 13, 8],
}
// hướng đứng (độ), cao hơn đáy: bốn phía sát cát, hai phía từ trên nhìn xuống
const STANDS = [[0, 1], [90, 1], [180, 1], [270, 1], [45, 7], [225, 7]]

async function main() {
  const cacheDir = path.join(require('os').tmpdir(), `vite-orbit-${process.pid}`)
  const server = await createServer({ root: path.resolve(__dirname, '../..'), server: { port: 0, hmr: false, ws: false }, cacheDir, logLevel: 'error' })
  await server.listen()
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch()
  const names = wanted.length > 0 ? wanted : Object.keys(TARGETS)
  for (const zone of new Set(names.map((name) => TARGETS[name][0]))) {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } })
    page.on('pageerror', (error) => console.error('LỖI TRANG', error.message))
    await page.goto(`${server.resolvedUrls.local[0]}dev.html?qa=1&quality=high&zone=${zone}`)
    await page.waitForFunction('window.__ready', null, { timeout: 180000 })
    for (const name of names.filter((item) => TARGETS[item][0] === zone)) {
      const [, x, z, away] = TARGETS[name]
      for (const [angle, above] of STANDS) {
        await page.evaluate(([x, z, away, angle, above]) => {
          const { game, place } = window.__qa
          const yaw = (angle * Math.PI) / 180
          const [px, pz] = [x + Math.sin(yaw) * away, z + Math.cos(yaw) * away]
          const y = Math.max(game.world.site.height(px, pz), game.world.site.height(x, z)) + above
          const middle = game.world.site.height(x, z) + 1.5
          place(px, y, pz, yaw, Math.atan2(middle - y, away))
        }, [x, z, away, angle, above])
        await page.evaluate(() => new Promise((done) => { let left = 2; const next = () => (left-- > 0 ? requestAnimationFrame(next) : done()); next() }))
        await page.screenshot({ path: path.join(out, `${name}_${angle}_${above}.png`), timeout: 120000 })
      }
    }
    await page.close()
  }
  await browser.close()
  await server.close()
  fs.rmSync(cacheDir, { recursive: true, force: true })
}
main()
