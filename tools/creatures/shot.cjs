// Chụp con vật trong nước thật của game.
// node tools/creatures/shot.cjs ra.png "model=king_crab&clip=walk&t=0.3&az=35" ["model=...&t=0.6" ...]
// Nhiều cảnh thì ghép thành lưới 2 cột.
const { chromium } = require('playwright')
const { createServer } = require('vite')
const path = require('path')

const [out, ...queries] = process.argv.slice(2)
const size = { width: 800, height: 600 }

async function main() {
  const server = await createServer({
    root: path.resolve(__dirname, '../..'),
    server: { port: 0, hmr: false, ws: false },
    cacheDir: `node_modules/.vite-creature-${process.pid}`,
    logLevel: 'error',
  })
  await server.listen()
  const base = server.resolvedUrls.local[0]
  const browser = await chromium.launch()
  const shots = []
  for (const query of queries) {
    const page = await browser.newPage({ viewport: size })
    page.on('pageerror', (error) => console.error('LỖI TRANG', error.message))
    page.on('console', (message) => message.type() === 'error' && !message.text().includes('WebSocket') && !/vite/i.test(message.text()) &&   console.error('CONSOLE', message.text()))
    await page.goto(`${base}creature-preview.html?${query}&t=0`)
    await page.waitForFunction('window.__ready', null, { timeout: 90000 })
    console.log(query, await page.evaluate('JSON.stringify({ tris: window.__triangles, clips: window.__clips })'))
    shots.push((await page.screenshot()).toString('base64'))
    await page.close()
  }
  const columns = Math.min(shots.length, 2)
  const sheet = await browser.newPage({ viewport: { width: size.width * columns, height: size.height * Math.ceil(shots.length / columns) } })
  const images = shots.map((shot) => `<img src="data:image/png;base64,${shot}" width="${size.width}">`).join('')
  await sheet.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${columns},${size.width}px)">${images}</body>`)
  await sheet.screenshot({ path: out })
  await browser.close()
  await server.close()
  require('fs').rmSync(`node_modules/.vite-creature-${process.pid}`, { recursive: true, force: true })
}
main()
