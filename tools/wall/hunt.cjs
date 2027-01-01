// Bắt thử từng con tôm ở Vách Hòn Mây: chọc que hai lần, đợi bò ra, chộp từ trên lưng.
// Dùng: node tools/wall/hunt.cjs [cổng vite]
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
    const qa = window.__qa
    const { game } = qa
    game.renderer.setAnimationLoop(null)
    qa.setState({ zone: 'zone_wall', phase: 'surface', upgrades: ['tool_lure'], bagCapacityKg: 25 })
    await new Promise((done) => setTimeout(done, 1500))
    const { player, world } = game
    /** Đặt người chơi cách con vật ahead mét về phía trước mặt nó, cao above mét, nhìn thẳng vào nó */
    const face = ({ position, yaw }, ahead, above) => {
      player.position.set(position.x + Math.sin(yaw) * ahead, position.y + above, position.z + Math.cos(yaw) * ahead)
      player.velocity.set(0, 0, 0)
      const dx = position.x - player.position.x
      const dz = position.z - player.position.z
      player.yaw = Math.atan2(-dx, -dz)
      player.pitch = Math.atan2(position.y + 0.08 - player.position.y, Math.hypot(dx, dz))
      game.air = 45
      game.shiftLeft = 300
    }
    const caught = {}
    const failed = []
    for (const { species, prey, weightKg } of world.creatures) {
      qa.setState({ bag: [], bagCapacityKg: 25, phase: 'diving' })
      for (let i = 0; i < 2; i++) {
        face(prey, 1.2, 0.7)
        input.poke = true
        game.advance(0.9)
      }
      game.advance(1)
      const lured = prey.state
      face(prey, 0.3, 0.6)
      input.grab = true
      game.advance(0.8)
      input.grab = false
      const [item] = qa.getState().bag
      if (item && !item.damaged) caught[species] = (caught[species] ?? 0) + 1
      else failed.push({ species, weightKg, x: prey.home.x, z: prey.home.z, lured, state: prey.state })
      game.advance(2.5)
    }
    return { total: world.creatures.length, caught, failed }
  })
  console.log(JSON.stringify(result))
  await browser.close()
}
main()
