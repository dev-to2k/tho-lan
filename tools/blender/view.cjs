// node tools/blender/view.cjs <ảnh ra> "<tham số của view.html>" [rộng] [cao]
const { chromium } = require('playwright')
const [out, query, width = 1600, height = 1000] = process.argv.slice(2)
;(async () => {
  const browser = await chromium.launch(); const page = await browser.newPage({ viewport: { width: +width, height: +height } })
  page.on('pageerror', (e) => console.log('LỖI', e.message))
  await page.goto(`http://localhost:4173/tools/blender/view.html?${query}`); await page.waitForFunction(() => document.title === 'xong', null, { timeout: 60000 })
  await page.screenshot({ path: out }); await browser.close()
})()
