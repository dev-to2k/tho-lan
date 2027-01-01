// Chụp thợ lặn trong game thật. Dùng: node tools/blender/shot.cjs <thư mục ra> [địa chỉ]
// Chạy `npx vite --port 4173` trước. Ảnh ra: lung.png, ngang.png, truoc.png, gan.png
const { chromium } = require('playwright')
const out = process.argv[2]
const base = process.argv[3] || 'http://localhost:4173'
const gear = (process.argv[4] || 'snorkel').split(',') // món mang theo: snorkel,fins,tank
// KHUNG=844x390: khung hình điện thoại, mật độ 3, mức đồ hoạ low và bộ file nhẹ (assets-phone) như máy thật; ảnh ra 2532x1170
const [W, H] = (process.env.KHUNG || '1280x720').split('x').map(Number)
const PHONE = W === 844 && H === 390
// TATBONG=toc,skin: node không đổ bóng, để biết mảng tối là bóng thật hay do ảnh nướng
const noShadow = (process.env.TATBONG || '').split(',').filter(Boolean)
const only = process.argv[5]?.split(',')
// mỗi góc: vị trí camera so với mắt thợ lặn (phải, lên, ra sau) và tốc độ bơi
const SHOTS = {
  lung: { from: [0.5, 0.75, 2.5], speed: 1.2 },
  dung: { from: [0.5, 0.25, 2.0], speed: 0 },
  ngang: { from: [2.3, 0.2, 0.9], speed: 1.2 },
  truoc: { from: [0.6, -0.1, -1.7], speed: 0 },
  bung: { from: [0.55, -0.3, -1.25], speed: 0, aim: -0.42 },
  lungtran: { from: [0.5, 0.0, 1.35], speed: 0, aim: -0.35 },
  gan: { from: [0.35, 0.05, -0.75], speed: 0, aim: 0.02 },
}
// gáy lúc bơi, đo từ đầu: nhìn từ sau lưng và từ bên
for (const [name, from] of [['matgaysau', [0.35, 0.35, 0.8]], ['matgayben', [0.9, 0.15, 0.25]], ['matboi', [0.3, 0, -0.85]]]) if (only?.includes(name)) SHOTS[name] = { from, speed: 1.2, aim: 0 }
// nghiệm thu khuôn mặt: gọi tên mới chụp. mat08 là 0,8 m, mat25 là 2,5 m; truoc, cheo (3/4), nghieng
for (const d of [0.8, 2.5]) for (const [name, deg] of [['truoc', 0], ['cheo', 38], ['nghieng', 90]]) {
  const a = (deg * Math.PI) / 180
  Object.defineProperty(SHOTS, `mat${d * 10 < 10 ? '08' : '25'}${name}`, { enumerable: !!only, value: { from: [Math.sin(a) * d, 0.02, -Math.cos(a) * d], speed: 0, aim: 0 } })
}
;(async () => {
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: PHONE ? { width: W, height: H } : { width: 480, height: 270 }, deviceScaleFactor: PHONE ? 3 : 1, isMobile: PHONE, hasTouch: PHONE })
  // GLB=/file/tạm.glb: chụp thử thợ lặn mới mà không đụng file trong public
  if (process.env.GLB) await page.route('**/diver.glb*', (r) => r.fulfill({ path: process.env.GLB, contentType: 'model/gltf-binary' }))
  page.on('pageerror', (e) => console.log('LỖI', e.message))
  await page.goto(`${base}/?qa=1&quality=${PHONE ? 'low' : 'high'}`)
  await page.waitForFunction(() => window.__qa && __qa.getState().phase === 'title', null, { timeout: 400000 })
  await page.evaluate(() => __qa.game.renderer.setAnimationLoop(null))
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Bắt đầu/.test(b.textContent)).click())
  await page.waitForTimeout(1500)
  await page.evaluate(() => [...document.querySelectorAll('button')].find((b) => /Bỏ qua/.test(b.textContent))?.click())
  await page.waitForTimeout(500)
  await page.addStyleTag({ content: 'body *:not(canvas):not(:has(canvas)) { opacity: 0 !important }' })
  // game mở ở bến: rời bến, chờ cảnh bến dọn xong rồi mới lặn, không thì chụp nhầm gầm cầu
  await page.waitForFunction(() => __qa.game.shore, null, { timeout: 90000 }).catch(() => {})
  await page.evaluate(() => __qa.setState({ phase: 'surface' }))
  await page.waitForFunction(() => !__qa.game.shore, null, { timeout: 90000 })
  await page.waitForTimeout(1000)
  await page.evaluate(() => __qa.setState({ phase: 'diving' }))
  await page.evaluate(() => { __qa.setState({ view: 'third', autoView: false }); __qa.place(2, -2.1, 2, 0.6, 0, true); __qa.game.frame(performance.now()) })
  await page.waitForFunction(() => __qa.game.view.diver.ready, null, { timeout: 200000 })
  if (!PHONE) await page.setViewportSize({ width: W, height: H }) // vào game ở khung nhỏ cho nhanh, tới lúc chụp mới phóng ra
  await page.waitForTimeout(500)
  for (const [name, shot] of Object.entries(SHOTS)) {
    if (only && !only.includes(name)) continue
    const info = await page.evaluate(([from, speed, aim, gear, face, noShadow]) => {
      const { game } = __qa
      __qa.setState({ view: 'third', autoView: false })
      game.freeze = true
      const { player, view, camera } = game
      __qa.place(2, -2.1, 2, 0.6, 0, true)
      const V = player.position.constructor
      if (!game.hideHands) { game.hideHands = true; Object.defineProperty(game.hands.root, 'visible', { get: () => false, set: () => {} }) }
      player.velocity.set(-Math.sin(0.6) * speed, 0, -Math.cos(0.6) * speed)
      // game tự tính tốc độ từ velocity; ép thẳng cho chắc
      Object.defineProperty(player, 'speed', { get: () => speed, configurable: true })
      view.diver.root.traverse((o) => { if (o.material?.name === 'toc') o.material.alphaToCoverage = true })
      for (const name of noShadow) view.diver.root.getObjectByName(name)?.traverse((o) => { o.castShadow = false })
      // máy chụp không có card hình nên rất chậm, game sẽ tự hạ độ nét: giữ ở mức cao nhất của máy
      game.resolution.sample = () => false
      game.resolution.ratio = game.resolution.max
      game.resize()
      const world = game.world
      view.diver.snap(player)
      for (let i = 0; i < 90; i++) view.diver.update(1 / 30, player, false, world.site.height)
      const real = view.update
      view.update = () => {
        view.diver.root.visible = true
        const on = { snorkel: 1, mask: 1, mask_old: 1, fins: 1, tank: 1, belt: 1, bag: 1, suit: 1, gloves: 1 }
        for (const part in on) on[part] = gear.includes(part)
        Object.assign(on, { skin: !on.suit, shorts: !on.suit, hands: !on.suit && !on.gloves, gloves: on.gloves && !on.suit })
        for (const part in on) { const node = view.diver.root.getObjectByName(part); if (node) node.visible = on[part] }
        const p = new V(from[0], from[1], from[2]).applyAxisAngle(new V(0, 1, 0), 0.6).add(player.position)
        camera.position.copy(p)
        const mid = new V(0, aim, 0).add(player.position)
        if (speed) mid.add(new V(0, 0.1, 0.55).applyAxisAngle(new V(0, 1, 0), 0.6))
        if (face) { // đo từ giữa hai mắt thật, không phải tâm người
          let head
          view.diver.root.traverse((o) => { head ||= o.skeleton?.bones.find((b) => b.name === 'head') })
          if (!head) return
          head.updateWorldMatrix(true, false)
          const eye = head.localToWorld(new V(0, 0.07, 0.1))
          camera.position.copy(eye).add(new V(from[0], from[1], from[2]).applyAxisAngle(new V(0, 1, 0), 0.6))
          mid.copy(eye)
        }
        camera.lookAt(mid)
        camera.updateMatrixWorld()
      }
      const now = performance.now()
      game.frame(now); game.frame(now + 16)
      view.update = real
      return __qa.stats()
    }, [shot.from, shot.speed, shot.aim ?? -0.35, gear, name.startsWith('mat'), noShadow])
    await page.screenshot({ path: `${out}/${name}.png`, timeout: 400000 })
    console.log(name, JSON.stringify(info))
  }
  await browser.close()
})()
