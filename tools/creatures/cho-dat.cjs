// Tìm mọi chỗ trống để rải con vật, ghi src/world/spawnSpots.json. Chạy lại khi đổi đá, san hô hay đồ dưới đáy:
//   NODE_PATH=$(npm root -g):node_modules node tools/creatures/cho-dat.cjs [zone_reef,zone_wall,zone_fjord]
// Cách làm: nhìn thẳng từ mặt nước xuống, so chiều cao khi có và không có vật che. Chỗ trống là chỗ không gì che,
// nên thợ lặn bơi thẳng xuống tới được, con vật không nằm trong đá. Cỏ biển không tính là che.
const { chromium } = require('playwright')
const { createServer } = require('vite')
const { existsSync, readFileSync, writeFileSync } = require('fs')
const { join } = require('path')

const ROOT = join(__dirname, '../..')
const OUT = join(ROOT, 'src/world/spawnSpots.json')
const zones = (process.argv[2] ?? 'zone_reef,zone_wall,zone_fjord').split(',')

/** Chạy trong trang: trả về [x, z, bán kính trống, hướng quay lưng vào vật che gần nhất] */
async function scan() {
  const THREE = await import('/node_modules/three/build/three.module.js')
  const { game } = window.__qa
  const { world, renderer } = game
  const TILE = 6
  const MARGIN = 2 // nhìn lố ra để đo bán kính trống ở mép ô
  const PIXELS = 200
  const COVER = 0.06 // cao hơn đáy ngần này là có vật che
  const STEP = 0.5
  const REACH = 1.8
  const view = TILE + MARGIN * 2
  const camera = new THREE.OrthographicCamera(-view / 2, view / 2, view / 2, -view / 2, 0.1, 80)
  const target = new THREE.WebGLRenderTarget(PIXELS, PIXELS, { type: THREE.FloatType, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter })
  const material = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: `#include <common>
      varying float vY;
      void main() {
        #include <begin_vertex>
        vec4 at = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          at = instanceMatrix * at;
        #endif
        at = modelMatrix * at;
        vY = at.y;
        gl_Position = projectionMatrix * viewMatrix * at;
      }`,
    fragmentShader: 'varying float vY; void main() { gl_FragColor = vec4(vY, 0.0, 0.0, 1.0); }',
  })
  const heights = (root) => {
    const pixels = new Float32Array(PIXELS * PIXELS * 4)
    const scene = new THREE.Scene()
    const parent = root.parent
    scene.overrideMaterial = material
    scene.add(root)
    renderer.setRenderTarget(target)
    renderer.setClearColor(0x000000, 1)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, PIXELS, PIXELS, pixels)
    renderer.setRenderTarget(null)
    parent.add(root)
    return pixels
  }
  const isGrass = (node) => /grass|kelp|weed/i.test(node.name) || /grass|kelp|weed/i.test(node.parent?.name ?? '')
  world.fish?.group.removeFromParent()
  const { halfWidth, length } = world.bounds
  const spots = []
  for (let z0 = 1; z0 < length - 1; z0 += TILE) {
    for (let x0 = -halfWidth + 1; x0 < halfWidth - 1; x0 += TILE) {
      const cx = x0 + TILE / 2
      const cz = z0 + TILE / 2
      world.update(0, 0, new THREE.Vector3(cx, world.site.height(cx, cz) + 1.5, cz))
      camera.position.set(cx, 20, cz)
      camera.up.set(0, 0, -1)
      camera.lookAt(cx, 0, cz)
      camera.updateMatrixWorld()
      const grass = []
      world.seabed.traverse((node) => node.isMesh && node.visible && isGrass(node) && grass.push(node))
      grass.forEach((node) => (node.visible = false))
      const all = heights(world.seabed)
      const bare = heights(world.terrain.group)
      grass.forEach((node) => (node.visible = true))
      // ảnh: cột theo +x, hàng dưới cùng là z lớn nhất
      const at = (x, z) => {
        const i = Math.floor(((x - cx) / view + 0.5) * PIXELS)
        const k = Math.floor((0.5 - (z - cz) / view) * PIXELS)
        return (k * PIXELS + i) * 4
      }
      const covered = (x, z) => all[at(x, z)] - bare[at(x, z)] > COVER
      for (let z = z0 + STEP / 2; z < z0 + TILE; z += STEP) {
        for (let x = x0 + STEP / 2; x < x0 + TILE; x += STEP) {
          if (Math.abs(x) > halfWidth - 2 || z > length - 2) continue
          let clear = REACH
          let facing = null
          for (let dz = -REACH; dz <= REACH; dz += 0.08) {
            for (let dx = -REACH; dx <= REACH; dx += 0.08) {
              const away = Math.hypot(dx, dz)
              if (away >= clear || !covered(x + dx, z + dz)) continue
              clear = away
              facing = Math.atan2(-dx, -dz)
            }
          }
          if (clear >= 0.35) spots.push([x, z, clear, facing ?? 9].map((n) => Math.round(n * 100) / 100))
        }
      }
    }
  }
  // thưa bớt cho file nhẹ: bốc ngẫu nhiên, giữ chỗ cách các chỗ đã giữ ít nhất SPACING
  const SPACING = 1.3
  let seed = 7
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const shuffled = spots.map((spot) => [random(), spot]).sort((a, b) => a[0] - b[0]).map(([, spot]) => spot)
  return shuffled.reduce((kept, spot) => {
    if (kept.every(([x, z]) => Math.hypot(x - spot[0], z - spot[1]) >= SPACING)) kept.push(spot)
    return kept
  }, [])
}

;(async () => {
  const server = await createServer({ root: ROOT, server: { port: 0, hmr: false, watch: null }, cacheDir: join(ROOT, 'node_modules/.cho-dat'), logLevel: 'silent' })
  await server.listen()
  const browser = await chromium.launch()
  const result = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {}
  for (const zone of zones) {
    const page = await browser.newPage({ viewport: { width: 320, height: 180 } })
    page.on('pageerror', (error) => console.log('LỖI', error.message))
    await page.goto(`${server.resolvedUrls.local[0]}dev.html?quality=high&zone=${zone}`)
    await page.waitForFunction('window.__ready', null, { timeout: 600000 })
    await page.waitForTimeout(8000) // đồ dưới đáy tải sau
    result[zone] = await page.evaluate(scan)
    console.log(zone, result[zone].length, 'chỗ')
    await page.close()
  }
  writeFileSync(OUT, `${JSON.stringify(result).replaceAll('],[', '],\n[')}\n`)
  await browser.close()
  await server.close()
})()
