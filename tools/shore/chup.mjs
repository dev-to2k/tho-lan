// Chụp bến trong game: node chup.mjs ra-tien-to [view,view] ; cần vite chạy ở 5199
import { createRequire } from 'node:module'
const require = createRequire('/opt/node22/lib/node_modules/')
const { chromium } = require('playwright')
const [prefix, wanted = 'vua,can', part = 'evening', device = 'pc,dt'] = process.argv.slice(2)
// vị trí camera, chỗ nhìn, fov dọc
const VIEWS = {
  vua: [[6.4, 2.8, 1.0], [12, 2.0, -5], 58], can: [[9.9, 2.85, -0.9], [9.2, 2.5, -2.7], 50], mat: [[8.3, 2.8, 0.6], [11.5, 2.2, -4.6], 55],
  thung: [[-9.6, 1.8, -6.2], [-7.2, 0.4, -2.8], 50], thung2: [[-4.3, 0.55, -3.3], [-7.0, 0.42, -3.1], 40],
  tu: [[0.7, 2.0, 15.9], [-0.9, 1.85, 16.4], 45],
  ngan: [[9.65, 2.74, -2.82], [9.9, 2.72, -3.5], 40], sat: [[9.15, 2.95, -2.05], [9.2, 3.0, -2.6], 50],
  toan: [[2, 5, 27], [3, 1, -4], 42], nha: [[-16.5, 2.9, -5.5], [-2, .9, 3], 48], bat: [[10.6, 2.6, -1.2], [12.2, 3.7, -4.6], 55],
}
const SIZES = { pc: { viewport: { width: 1920, height: 1080 }, q: 'high' }, dt: { viewport: { width: 844, height: 390 }, q: '', deviceScaleFactor: 3, isMobile: true, hasTouch: true } }
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
for (const name of device.split(',')) {
  const { q, ...options } = SIZES[name]
  const { viewport } = options
  const page = await browser.newPage({ ...options, viewport: { width: 240, height: 110 } })
  page.setDefaultTimeout(400000)
  page.on('pageerror', (e) => console.log('LỖI', e.message))
  page.on('console', (m) => m.type() === 'error' && console.log('console', m.text().slice(0, 300)))
  // người ở bến tải lần lượt, con mèo sau cùng: chụp sớm thì dính khối tạm
  const allHere = page.waitForResponse((reply) => reply.url().includes('npc/cat.glb'), { timeout: 400000 })
  await page.goto(`http://localhost:5199/?qa=1&ngay=1${q && `&quality=${q}`}`)
  await page.waitForFunction(() => window.__qa)
  console.log('đã mở', process.uptime())
  await page.evaluate(async (part) => {
    const day = await import('/src/game/day.ts')
    window.__day = day
    if (part === 'evening') day.getDay().plan = { ...day.todayPlan(), partOfDay: 'afternoon' }
    if (part === 'evening') day.phaseAfterDive(true)
    day.putDownBasket()
    window.__qa.setState({ phase: 'shore' })
    window.__part = part
  }, part)
  await page.waitForFunction(() => window.__qa.game.shore)
  await allHere
  console.log('đã lên bến', process.uptime())
  for (const view of wanted.split(',')) {
    const [at, look, fov] = VIEWS[view]
    await page.evaluate(async ({ at, look, fov }) => {
      const { game } = window.__qa
      const shore = game.shore
      shore.walker.root.visible = false
      shore.placeCamera = (dt, camera) => { camera.fov = fov; camera.updateProjectionMatrix(); camera.position.set(...at); camera.lookAt(...look); camera.updateMatrixWorld(); shore.walker.root.visible = false; shore.marker.visible = false }
      shore.placeCamera(0, game.camera)
      window.__day.getDay().part = window.__part
      document.querySelector('#ui').style.display = 'none'
      document.querySelectorAll('pre').forEach((e) => { e.style.display = 'none' })
    }, { at, look, fov })
    await page.setViewportSize(viewport)
    await page.evaluate(() => new Promise((done) => { let n = 0; const tick = () => (window.__qa.game.shore.placeCamera(0, window.__qa.game.camera), ++n > 4 ? done() : requestAnimationFrame(tick)); tick() }))
    await page.screenshot({ path: `${prefix}-${view}-${name}.png`, timeout: 400000 })
    console.log(view, name, JSON.stringify(await page.evaluate(() => window.__qa.stats())))
  }
  await page.close()
}
await browser.close()
