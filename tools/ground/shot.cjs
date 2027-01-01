// Chụp nền biển trong game ở các góc cố định: node tools/ground/shot.cjs <thư mục ra> [may-tinh|dien-thoai] [tên góc...]
const { chromium } = require('playwright')
const { createServer } = require('vite')
const fs = require('fs')
const path = require('path')

const [out, device = 'may-tinh', ...wanted] = process.argv.slice(2)
// tên: vùng, x, cao hơn đáy, z, yaw, pitch
const VIEWS = {
  ran_dau: ['zone_reef', 0, 1.5, 3, 0, -0.15],
  cat_gan: ['zone_reef', 0.5, 0.9, 5, 0.3, -0.75],
  da_nen: ['zone_reef', -14, 1.2, 7, 0.4, -0.55],
  vun: ['zone_reef', -4, 1, 20, 0.5, -0.65],
  vun_mep: ['zone_reef', 4, 0.9, 12, 0, -0.7],
  co: ['zone_reef', 1.3, 0.55, 3.2, 0, -0.12],
  ran_xa: ['zone_reef', -2, 3, 12, 0, -0.1],
  vinh_cat: ['zone_fjord', 0, 1.6, 4, 0, -0.45],
  vinh_doc: ['zone_fjord', 6, 1.8, 14, 1.4, -0.25],
  vinh_tang: ['zone_fjord', 6, 1.6, 14, 2.1, -0.35],
  vinh_cua: ['zone_fjord', -1.95, 1.3, 12.4, 2.6, -0.35],
}

const DEVICES = {
  'may-tinh': { quality: 'high', page: { viewport: { width: 1920, height: 1080 } } },
  'dien-thoai': { quality: 'low', page: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true } },
}

async function main() {
  const { quality, page: screen } = DEVICES[device]
  const cacheDir = path.join(require('os').tmpdir(), `vite-ground-${process.pid}`)
  const server = await createServer({ root: path.resolve(__dirname, '../..'), server: { port: 0, hmr: false, ws: false }, cacheDir, logLevel: 'error' })
  await server.listen()
  fs.mkdirSync(out, { recursive: true })
  const browser = await chromium.launch()
  const names = wanted.length > 0 ? wanted : Object.keys(VIEWS)
  for (const zone of ['zone_reef', 'zone_fjord']) {
    const views = names.filter((name) => VIEWS[name][0] === zone)
    if (views.length === 0) continue
    const page = await browser.newPage(screen)
    page.on('pageerror', (error) => console.error('LỖI TRANG', error.message))
    page.on('console', (message) => message.type() === 'error' && !/websocket|vite/i.test(message.text()) && console.error('CONSOLE', message.text().slice(0, 1500)))
    await page.goto(`${server.resolvedUrls.local[0]}dev.html?qa=1&quality=${quality}&zone=${zone}`)
    await page.waitForFunction('window.__ready', null, { timeout: 180000 })
    for (const name of views) {
      const [, x, above, z, yaw, pitch] = VIEWS[name]
      await page.evaluate(([x, above, z, yaw, pitch]) => {
        const { game, place } = window.__qa
        place(x, game.world.site.height(x, z) + above, z, yaw, pitch)
      }, [x, above, z, yaw, pitch])
      // đợi vẽ xong vài khung ở chỗ mới
      await page.evaluate(() => new Promise((done) => { let left = 2; const next = () => (left-- > 0 ? requestAnimationFrame(next) : done()); next() }))
      await page.screenshot({ path: path.join(out, `${name}.png`), timeout: 120000 })
      console.log(name, JSON.stringify(await page.evaluate('window.__qa.stats()')))
    }
    await page.close()
  }
  await browser.close()
  await server.close()
  fs.rmSync(cacheDir, { recursive: true, force: true })
}
main()
