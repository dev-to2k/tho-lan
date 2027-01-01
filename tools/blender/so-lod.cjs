// So hai bản LOD đúng khoảng đổi, đúng fov của game, ở 1920x1080 và 844x390.
// node so-lod.cjs <file.glb> <thư mục ra> <xa1> <xa2> [node hiện, cách nhau dấu phẩy] [clip] [góc nhìn, độ]
// Ra: <tên>-<rộng>x<cao>-doi<1|2>.png: trái là bản nặng, phải là bản nhẹ, cắt quanh vật, không phóng to. Tự mở máy chủ riêng, không cần vite.
const fs = require('node:fs'), http = require('node:http'), path = require('node:path'), { execSync } = require('node:child_process')
const tim = (ten) => {
  const noi = [process.env.THREE_GOC, process.cwd(), path.resolve(__dirname, '../..'), '/home/user/tho-lan'].filter(Boolean).map((d) => path.join(d, 'node_modules', ten))
  noi.push(path.join(execSync('npm root -g').toString().trim(), ten))
  const thay = noi.find((d) => fs.existsSync(d))
  if (!thay) { console.log(`so-lod: thiếu ${ten}, không chụp được`); process.exit(1) }
  return thay
}
const three = tim('three'), { chromium } = require(tim('playwright'))
const [glb, ra, xa1, xa2, hien = '', clip = '', goc = '200'] = process.argv.slice(2)
const KIEU = { '.js': 'text/javascript', '.html': 'text/html' }
const may = http.createServer((yc, tl) => {
  const u = new URL(yc.url, 'http://x').pathname
  const f = u === '/mon.glb' ? glb : u.startsWith('/three/') ? path.join(three, path.normalize(u.slice(6))) : path.join(__dirname, 'so-lod.html')
  fs.readFile(f, (loi, d) => { tl.writeHead(loi ? 404 : 200, { 'content-type': KIEU[path.extname(f)] ?? 'application/octet-stream' }); tl.end(d) })
})
may.listen(0, '127.0.0.1', async () => {
  fs.mkdirSync(ra, { recursive: true })
  const ten = path.basename(glb, '.glb'), browser = await chromium.launch(), ghep = await browser.newPage()
  let hong = 0
  for (const [w, h] of [[1920, 1080], [844, 390]]) {
    const page = await browser.newPage({ viewport: { width: w, height: h } })
    page.on('pageerror', (e) => { hong = 1; console.log('LỖI', e.message) })
    for (const [doi, xa] of [[1, xa1], [2, xa2]]) {
      const anh = [], so = []
      for (const lod of [doi - 1, doi]) {
        await page.goto(`http://127.0.0.1:${may.address().port}/?${new URLSearchParams({ lod, xa, hien, clip, goc })}`)
        await page.waitForFunction(() => document.title === 'xong', null, { timeout: 90000 })
        anh.push((await page.screenshot()).toString('base64')); so.push((await page.evaluate(() => window.ket)).tam)
      }
      // ghép hai ảnh và đo khác nhau trong vùng có vật (khác nền)
      const kq = await ghep.evaluate(async ([anh, doi]) => {
        const im = await Promise.all(anh.map(async (d) => { const i = new Image(); i.src = `data:image/png;base64,${d}`; await i.decode(); return i }))
        const { width: w, height: h } = im[0], dl = im.map((i) => { const c = new OffscreenCanvas(w, h).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, w, h).data })
        const nen = dl[0].slice(0, 3), co = (d, k) => Math.abs(d[k] - nen[0]) + Math.abs(d[k + 1] - nen[1]) + Math.abs(d[k + 2] - nen[2]) > 12
        let x0 = w, x1 = 0, y0 = h, y1 = 0, n = 0, tong = 0, vien = 0
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const k = (y * w + x) * 4, a = co(dl[0], k), b = co(dl[1], k)
          if (!a && !b) continue
          x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
          n++; if (a !== b) vien++; else for (let j = 0; j < 3; j++) tong += Math.abs(dl[0][k + j] - dl[1][k + j]) / 3
        }
        const le = 12, cw = x1 - x0 + 1 + le * 2, ch = y1 - y0 + 1 + le * 2, c = document.createElement('canvas'); c.width = cw * 2 + 4; c.height = ch
        const g = c.getContext('2d'); im.forEach((i, k) => g.drawImage(i, x0 - le, y0 - le, cw, ch, k * (cw + 4), 0, cw, ch))
        return { url: c.toDataURL('image/png').split(',')[1], cao: (y1 - y0 + 1) / h, mau: tong / (n - vien) , vien: vien / n }
      }, [anh, doi])
      const f = path.join(ra, `${ten}-${w}x${h}-doi${doi}.png`)
      fs.writeFileSync(f, Buffer.from(kq.url, 'base64'))
      console.log(`  ${w}x${h} ở ${(+xa).toFixed(2)} m: LOD${doi - 1} (${so[0]}) và LOD${doi} (${so[1]} tam giác), vật cao ${(kq.cao * 100).toFixed(0)}% khung, màu lệch ${kq.mau.toFixed(1)}/255, viền lệch ${(kq.vien * 100).toFixed(1)}%  ${f}`)
    }
    await page.close()
  }
  await browser.close(); may.close(); process.exit(hong)
})
