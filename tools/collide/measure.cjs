// Đo khung va chạm lệch bao nhiêu so với hình đang thấy, từng loại vật.
//   npx vite --config vite.shot.config.ts --port 5199
//   node tools/collide/measure.cjs zone_reef high
//   SWEEP=3 node tools/collide/measure.cjs zone_reef high   robot bơi cả vùng, lưới 3 m, 8 hướng
//   OLD=1: đo khung cũ (các quả cầu) để so
// Bắn tia từ chỗ nước trống tới mặt đá, người lặn đi theo tia tới khi bị chặn.
//   hở  : mắt người lặn dừng cách mặt đá bao xa, đúng ra khoảng 0,3 m
//   xuyên: số lần mắt lọt vào trong đá; tường vô hình: số lần bị chặn khi còn cách mặt đá hơn 0,8 m
const { chromium } = require('playwright')

async function audit({ zone, old, sweep }) {
  const { rememberView } = await import('/src/world/scatter.ts')
  const world = __qa.game.world
  const camera = __qa.game.camera
  const V = camera.position.constructor
  const M = camera.matrixWorld.constructor
  const SOLID = /namaqualand|drone_rock|^ran|^hang|rock_atlas|den_atlas|^pipe|^anchor|^trap$|wreck|^san_ho_(nao|ban|phien)|^staghorn$|table_coral|plate_coral|brain/
  const EYE = 0.3
  const FLOOR = 0.45
  const seabed = world.seabed
  const ground = world.ground.height
  const collideGround = world.site.height

  // ---- cây hộp cho từng lưới
  const trees = new Map()
  const treeOf = (geometry) => {
    if (trees.has(geometry)) return trees.get(geometry)
    const p = geometry.attributes.position
    const index = geometry.index
    const count = (index ? index.count : p.count) / 3
    const at = (k) => (index ? index.getX(k) : k)
    const tri = new Float32Array(count * 9)
    for (let t = 0; t < count; t++) for (let c = 0; c < 3; c++) {
      const v = at(t * 3 + c)
      tri[t * 9 + c * 3] = p.getX(v); tri[t * 9 + c * 3 + 1] = p.getY(v); tri[t * 9 + c * 3 + 2] = p.getZ(v)
    }
    const build = (ids) => {
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
      for (const t of ids) for (let c = 0; c < 9; c++) { lo[c % 3] = Math.min(lo[c % 3], tri[t * 9 + c]); hi[c % 3] = Math.max(hi[c % 3], tri[t * 9 + c]) }
      if (ids.length <= 6) return { lo, hi, ids }
      const size = hi.map((h, i) => h - lo[i])
      const axis = size.indexOf(Math.max(...size))
      const mid = (t) => tri[t * 9 + axis] + tri[t * 9 + 3 + axis] + tri[t * 9 + 6 + axis]
      const sorted = ids.slice().sort((a, b) => mid(a) - mid(b))
      const half = sorted.length >> 1
      return { lo, hi, a: build(sorted.slice(0, half)), b: build(sorted.slice(half)) }
    }
    const tree = { tri, root: build(Array.from({ length: count }, (_, i) => i)) }
    trees.set(geometry, tree)
    return tree
  }
  // tia o + t*d trong hệ của lưới, trả t nhỏ nhất và pháp tuyến
  const cast = ({ tri, root }, o, d, limit) => {
    let best = limit, face = -1
    const inv = d.map((x) => 1 / (x || 1e-12))
    const stack = [root]
    while (stack.length) {
      const n = stack.pop()
      let near = 0, far = best
      for (let i = 0; i < 3; i++) {
        const t1 = (n.lo[i] - o[i]) * inv[i], t2 = (n.hi[i] - o[i]) * inv[i]
        near = Math.max(near, Math.min(t1, t2)); far = Math.min(far, Math.max(t1, t2))
      }
      if (near > far) continue
      if (!n.ids) { stack.push(n.a, n.b); continue }
      for (const t of n.ids) {
        const k = t * 9
        const e1 = [tri[k + 3] - tri[k], tri[k + 4] - tri[k + 1], tri[k + 5] - tri[k + 2]]
        const e2 = [tri[k + 6] - tri[k], tri[k + 7] - tri[k + 1], tri[k + 8] - tri[k + 2]]
        const q = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]]
        const det = e1[0] * q[0] + e1[1] * q[1] + e1[2] * q[2]
        if (Math.abs(det) < 1e-12) continue
        const s = [o[0] - tri[k], o[1] - tri[k + 1], o[2] - tri[k + 2]]
        const u = (s[0] * q[0] + s[1] * q[1] + s[2] * q[2]) / det
        if (u < 0 || u > 1) continue
        const r = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]]
        const v = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / det
        if (v < 0 || u + v > 1) continue
        const at = (e2[0] * r[0] + e2[1] * r[1] + e2[2] * r[2]) / det
        if (at > 1e-5 && at < best) { best = at; face = t }
      }
    }
    return { t: best, face }
  }

  const kindOf = (mesh) => {
    let node = mesh
    while (node && node !== seabed) {
      if (node.name) return node.name.replace(/_(lod|l|LOD)\d$/, '').replace(/^wall_\d+/, 'wall').replace(/^den_\d+/, 'den')
      node = node.parent
    }
    return mesh.material.name
  }
  const everything = camera.clone()
  const look = (x, y, z) => {
    camera.position.set(x, y, z)
    everything.projectionMatrix.makeScale(1e-4, 1e-4, 1e-4)
    everything.matrixWorldInverse.identity()
    rememberView(everything)
    world.scenery?.update(camera.position)
    world.reef?.update(camera.position)
    world.props?.update(camera.position)
  }
  /** Mọi vật cứng đang vẽ quanh chỗ nhìn */
  const gather = (x, y, z, reach) => {
    look(x, y, z)
    const found = []
    seabed.traverse((mesh) => {
      if (!mesh.isInstancedMesh || !SOLID.test(mesh.material.name) || !mesh.visible || mesh.material.colorWrite === false) return
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
      for (let i = 0; i < mesh.count; i++) {
        const matrix = new M(); mesh.getMatrixAt(i, matrix); matrix.premultiply(mesh.matrixWorld)
        const sphere = mesh.geometry.boundingSphere.clone().applyMatrix4(matrix)
        if (sphere.center.distanceTo(camera.position) - sphere.radius > reach) continue
        found.push({ mesh, kind: kindOf(mesh), matrix, inverse: matrix.clone().invert(), sphere })
      }
    })
    return found
  }
  const o = new V(), d = new V()
  const seen = (things, from, dir, limit) => {
    let best = { t: limit, thing: null, face: -1 }
    for (const thing of things) {
      const { center, radius } = thing.sphere
      o.subVectors(center, from)
      const along = o.dot(dir)
      if (o.lengthSq() - along * along > radius * radius || along + radius < 0) continue
      o.copy(from).applyMatrix4(thing.inverse)
      d.copy(dir).transformDirection(thing.inverse)
      // transformDirection chuẩn hóa nên phải tự nhân lại tỉ lệ
      const e = thing.inverse.elements
      d.set(e[0] * dir.x + e[4] * dir.y + e[8] * dir.z, e[1] * dir.x + e[5] * dir.y + e[9] * dir.z, e[2] * dir.x + e[6] * dir.y + e[10] * dir.z)
      const hit = cast(treeOf(thing.mesh.geometry), o.toArray(), d.toArray(), best.t)
      if (hit.face >= 0) best = { t: hit.t, thing, face: hit.face }
    }
    return best
  }
  const normalOf = ({ thing, face }) => {
    const { tri } = treeOf(thing.mesh.geometry)
    const p = [0, 1, 2].map((c) => new V(tri[face * 9 + c * 3], tri[face * 9 + c * 3 + 1], tri[face * 9 + c * 3 + 2]).applyMatrix4(thing.matrix))
    return p[1].sub(p[0]).cross(p[2].sub(p[0])).normalize()
  }

  /** Từ chỗ bị chặn tới thứ nhìn thấy gần nhất */
  const openSpace = (things, p) => {
    let nearest = p.y - ground(p.x, p.z)
    for (let k = 0; k < 90; k++) {
      const ray = new V(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize()
      nearest = Math.min(nearest, seen(things, p, ray, nearest).t)
    }
    return nearest
  }

  const still = new V(), moved = new V()
  const robot = new __qa.game.player.constructor()
  /** Một bước bơi: cùng thứ tự với Game.simulate */
  const stepSwim = (p, dir, dt) => {
    p.addScaledVector(dir, 1.4 * dt)
    __qa.game.player.keepInside.call({ position: p }, world.bounds.halfWidth, world.bounds.length, dt)
    if (!old) {
      robot.position.copy(p)
      robot.collide(collideGround, world.solids, 0)
      p.copy(robot.position)
      return
    }
    for (const { center, radius } of world.obstacles) {
      const distance = p.distanceTo(center)
      if (distance < radius + EYE && distance > 0.001) p.sub(center).multiplyScalar((radius + EYE) / distance).add(center)
    }
    p.y = Math.min(-0.1, Math.max(p.y, collideGround(p.x, p.z) + FLOOR))
  }

  const swimEverywhere = (grid) => {
    const { halfWidth, length } = world.bounds
    const count = { 'chỗ thử': 0, 'lượt bơi': 0, 'bị đá chặn': 0, 'chặn mà trước mặt trống': 0, 'xuyên đá': 0, 'chui ra từ lưng hở': 0, 'mép vùng': 0, 'kẹt': 0 }
    const empty = [], passed = [], through = new Map(), stuck = []
    const TILE = 9
    for (let tx = -halfWidth + 2; tx < halfWidth - 2; tx += TILE) for (let tz = -6; tz < length - 2; tz += TILE) {
      const things = gather(tx + TILE / 2, -5, tz + TILE / 2, TILE + 8)
      for (let x = tx; x < Math.min(tx + TILE, halfWidth - 2); x += grid) for (let z = tz; z < Math.min(tz + TILE, length - 2); z += grid) for (const up of [0.5, 1.6, 3.2]) {
        const from = new V(x, collideGround(x, z) + up, z)
        if (from.y > -0.5) continue
        // chỗ bắt đầu phải là nước trống, không nằm trong lòng đá
        const inside = [new V(0, 1, 0), new V(0.6, 0.5, 0.62).normalize()].some((ray) => {
          const hit = seen(things, from, ray, 30)
          return hit.thing && normalOf(hit).dot(ray) > 0
        })
        if (inside || openSpace(things, from) < 0.34) continue
        count['chỗ thử']++
        let farthest = 0
        for (let k = 0; k < 8; k++) {
          count['lượt bơi']++
          const dir = new V(Math.cos((k * Math.PI) / 4), 0, Math.sin((k * Math.PI) / 4))
          const p = from.clone(), last = new V(), move = new V()
          let held = 0
          for (let n = 0; n < 60; n++) {
            last.copy(p)
            stepSwim(p, dir, 0.05)
            move.subVectors(p, last)
            const far = move.length()
            farthest = Math.max(farthest, p.distanceTo(from))
            const ray = move.clone().normalize()
            let hit = far > 1e-4 ? seen(things, last, ray, far) : { thing: null }
            // đứng ngay đó nhìn lại: vật to đổi bản nặng nhẹ theo khoảng cách
            if (hit.thing) hit = seen(gather(last.x, last.y, last.z, 2), last, ray, far)
            // tảng quét từ đá thật hở lưng: từ trong đi ra thì không thấy gì mà cũng không phải xuyên vào
            if (hit.thing && normalOf(hit).dot(ray) > 0) {
              count['chui ra từ lưng hở']++
              break
            }
            if (hit.thing) {
              count['xuyên đá']++
              through.set(hit.thing.kind, (through.get(hit.thing.kind) ?? 0) + 1)
              passed.push([hit.thing.kind, ...last.toArray().map((v) => +v.toFixed(2)), +(last.y - collideGround(last.x, last.z)).toFixed(2), k * 45, n])
              break
            }
            held = move.dot(dir) < 0.07 * 0.25 ? held + 1 : 0
            if (held < 6) continue
            if (Math.abs(p.x) > halfWidth - 5 || p.z > length - 5 || p.z < -7) { count['mép vùng']++; break }
            count['bị đá chặn']++
            const room = openSpace(things, p)
            if (room > 0.6) { count['chặn mà trước mặt trống']++; empty.push([...p.toArray(), room].map((v) => +v.toFixed(1))) }
            break
          }
        }
        if (farthest < 0.5) { count['kẹt']++; stuck.push(from.toArray().map((v) => +v.toFixed(1))) }
      }
    }
    return { zone, balls: world.solids.list.length, rows: [count, Object.fromEntries(through)], worst: { empty: empty.slice(0, 12), passed: passed.filter((_, i) => i % 7 === 0).slice(0, 24), stuck: stuck.slice(0, 12) } }
  }

  let seed = 1
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  if (sweep) return swimEverywhere(sweep)
  const spots = new Map()
  // danh sách chỗ cần thử: mọi vật cứng, mỗi loại tối đa 40 cái rải đều
  for (const thing of gather(0, -5, 20, 200)) {
    const list = spots.get(thing.kind) ?? []
    if (!list.some((c) => c.center.distanceTo(thing.sphere.center) < 0.05)) list.push(thing.sphere)
    spots.set(thing.kind, list)
  }
  const inWater = (p) => p.y > collideGround(p.x, p.z) + FLOOR && p.y < -0.3
  const isBlocked = (p) => {
    // OLD=1: khung cũ, chỉ gồm các quả cầu
    if (old) return world.obstacles.some(({ center, radius }) => center.distanceToSquared(p) < (radius + EYE) ** 2)
    world.solids.push(moved.copy(p), EYE, still.set(0, 0, 0))
    return moved.distanceToSquared(p) > 1e-6
  }
  const table = new Map()
  const samples = []
  for (const [kind, all] of spots) {
    const step = Math.max(1, all.length / 40)
    for (let n = 0; n < all.length; n += step) {
      const { center, radius } = all[Math.floor(n)]
      if (center.length() > 90) continue
      const things = gather(center.x, center.y, center.z, radius + 4)
      const rays = kind === 'wall' ? 500 : 60
      for (let i = 0; i < rays; i++) {
        const away = new V(random() * 2 - 1, random() * 1.1 - 0.1, random() * 2 - 1).normalize()
        if (kind === 'wall') away.z = -Math.abs(away.z)
        const from = center.clone().addScaledVector(away, radius + 0.6 + random() * 1.4)
        if (!inWater(from) || isBlocked(from)) continue
        const to = center.clone().add(new V(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(radius * 1.5))
        const dir = to.sub(from).normalize()
        const hit = seen(things, from, dir, radius * 2 + 4)
        // người lặn đi theo tia tới khi chạm
        let t = 0, stopper = null
        const p = new V()
        const end = hit.thing ? hit.t + 1.5 : radius * 2 + 2
        for (; t < end; t += 0.02) {
          p.copy(from).addScaledVector(dir, t)
          if (p.y < collideGround(p.x, p.z) + FLOOR) { stopper = 'đáy'; break }
          if (isBlocked(p)) { stopper = 'vật'; break }
        }
        if (hit.thing) {
          const facing = Math.abs(normalOf(hit).dot(dir))
          if (facing < 0.5) continue
          if (stopper === 'đáy' && hit.t > t) continue
          const gap = (hit.t - t) * facing
          // dừng sớm có thể vì vướng vật bên cạnh: chỉ tính là tường vô hình khi quanh đó trống thật
          samples.push({ kind: hit.thing.kind, gap: gap > 0.5 ? Math.min(gap, openSpace(things, p)) : gap, at: p.toArray() })
        } else if (stopper && stopper !== 'đáy') {
          samples.push({ kind, gap: openSpace(things, p), ghost: true, at: p.toArray() })
        }
      }
    }
  }
  for (const s of samples) { const list = table.get(s.kind) ?? []; list.push(s); table.set(s.kind, list) }
  const rows = [...table].map(([kind, list]) => {
    const gaps = list.map((s) => s.gap).sort((a, b) => a - b)
    const q = (f) => +gaps[Math.min(gaps.length - 1, Math.floor(f * gaps.length))].toFixed(2)
    const share = (test) => Math.round((gaps.filter(test).length / gaps.length) * 100)
    return { 'vật': kind, 'số cái': spots.get(kind)?.length ?? 0, 'tia': gaps.length, 'hở giữa': q(0.5), 'p5': q(0.05), 'p95': q(0.95), 'xuyên %': share((g) => g < 0.03), 'tường vô hình %': share((g) => g > 0.8) }
  })
  return { zone, balls: world.solids.list.length, rows, worst: samples.filter((s) => s.gap > 1.2).slice(0, 5) }
}

;(async () => {
  const [, , zone = 'zone_reef', quality = 'high', port = '5199'] = process.argv
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const page = await browser.newPage({ viewport: { width: 160, height: 90 } })
  page.on('pageerror', (error) => console.log('LỖI', error.message))
  await page.goto(`http://localhost:${port}/dev.html?zone=${zone}&quality=${quality}`)
  await page.waitForFunction('window.__ready && (!__qa.game.world.props || __qa.game.world.props.group.getObjectByName("watch"))', null, { timeout: 100000 })
  await page.evaluate('__qa.game.renderer.setAnimationLoop(null)')
  const { balls, rows, worst } = await page.evaluate(audit, { zone, old: process.env.OLD === '1', sweep: Number(process.env.SWEEP ?? 0) })
  console.log(zone, quality, 'số vật cứng', balls)
  if (process.env.SWEEP) console.log(JSON.stringify(rows, null, 1))
  else console.table(rows)
  if (process.env.WORST || process.env.SWEEP) console.log(JSON.stringify(worst))
  await browser.close()
})()
