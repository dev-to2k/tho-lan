// Lặn thử một vòng ở Vách Hòn Mây, không vẽ: xuống chân vách, chạm mọi chỗ tôm, về thuyền và lên bờ.
// Dùng: node tools/wall/dive.cjs [cổng vite]
const { chromium } = require('playwright')

async function main() {
  const port = process.argv[2] ?? '5199'
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
  page.on('pageerror', (error) => console.log('LỖI', error.message))
  await page.goto(`http://localhost:${port}/dev.html?zone=zone_wall&quality=low`)
  await page.waitForFunction('window.__ready', null, { timeout: 120000 })
  const result = await page.evaluate(async () => {
    const { input } = await import('/src/input/input.ts')
    const { openYaw, WALL_LOBSTER_SPOTS, WALL_ORNATE_SPOTS } = await import('/src/world/wall.ts')
    const qa = window.__qa
    const { game } = qa
    const { player, world } = game
    game.renderer.setAnimationLoop(null)
    /** Bơi thẳng tới điểm, trả về khoảng cách còn lại */
    const swimTo = (x, y, z, seconds) => {
      input.moveY = 1
      let left = Infinity
      for (let t = 0; t < seconds && left > 0.9; t += 0.25) {
        const dx = x - player.position.x
        const dy = y - player.position.y
        const dz = z - player.position.z
        left = Math.hypot(dx, dy, dz)
        player.yaw = Math.atan2(-dx, -dz)
        player.pitch = Math.atan2(dy, Math.hypot(dx, dz))
        game.air = 45
        game.shiftLeft = 300
        game.advance(0.25)
      }
      input.moveY = 0
      return Math.round(left * 100) / 100
    }
    qa.setState({ zone: 'zone_wall', phase: 'surface' })
    await new Promise((done) => setTimeout(done, 1500))
    // bơi tới trước cửa hang 1 m, từ phía cửa
    const reach = [...WALL_LOBSTER_SPOTS, ...WALL_ORNATE_SPOTS].map((spot, i) => {
      const { x, z } = spot
      const yaw = openYaw(world.site, spot)
      const outX = x + Math.sin(yaw) * 4
      const outZ = z + Math.cos(yaw) * 4
      player.position.set(outX, world.site.height(outX, outZ) + 2, outZ)
      player.velocity.set(0, 0, 0)
      return [i, Math.round(((yaw - spot.yaw) * 180) / Math.PI), swimTo(x, world.site.height(x, z) + 0.5, z, 12)]
    })
    player.position.set(0.8, -1, 2)
    const down = swimTo(0, -16, 26, 60)
    const deepest = -player.position.y
    const crack = [swimTo(-14, -17, 20, 40), swimTo(-14, -9, 10, 40)]
    const home = swimTo(-1, 0, 1, 60)
    input.vertical = 1
    game.advance(3)
    input.vertical = 0
    input.grab = true
    game.advance(2)
    input.grab = false
    return { blocked: reach.filter(([, , left]) => left > 1.2), turned: reach.filter(([, turn]) => turn !== 0).map(([i, turn]) => `${i}:${turn}`), down, deepest, crack, home, phase: qa.getState().phase }
  })
  console.log(JSON.stringify(result))
  await browser.close()
}
main()
