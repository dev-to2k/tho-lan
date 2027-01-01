// Bịt đáy hở của tảng đá, đáy hơi lồi và gồ ghề: node tools/hero/close_bottom.mjs <file.glb> <vành mỗi mức, vd 3,1,0> <tên node bắt đầu bằng>
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'

const [, , file, ringList, prefix] = process.argv
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const doc = await io.read(file)
const SIZE = 256
const sub = (a, b) => a.map((v, i) => v - b[i])
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
/** Số thực của bộ đệm, dù file lưu nén 16 bit */
const numbers = (accessor) => Array.from({ length: accessor.getCount() }, (_, i) => accessor.getElement(i, [])).flat()
const unit = (a) => a.map((v) => v / (Math.hypot(...a) || 1))
const bumpy = ([x, , z]) => Math.sin(x * 9 + Math.sin(z * 7)) * Math.cos(z * 11 + x * 4)

/** Mép hở: cạnh chỉ thuộc một tam giác, nối lại thành vòng theo đúng chiều của lưới */
function openLoops(indices, points) {
  const weld = new Map()
  const welded = points.map((p) => {
    const key = p.map((v) => Math.round(v * 1e4)).join()
    if (!weld.has(key)) weld.set(key, weld.size)
    return weld.get(key)
  })
  const edges = new Map()
  for (let i = 0; i < indices.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [indices[i + k], indices[i + ((k + 1) % 3)]]
      if (welded[a] !== welded[b]) edges.set(`${welded[a]}_${welded[b]}`, [a, b])
    }
  const next = new Map()
  edges.forEach(([a, b], key) => {
    const [from, to] = key.split('_')
    if (!edges.has(`${to}_${from}`)) next.set(welded[a], [a, welded[b]])
  })
  const loops = []
  while (next.size > 0) {
    let at = next.keys().next().value
    const loop = []
    while (next.has(at)) {
      const [vertex, to] = next.get(at)
      next.delete(at)
      loop.push(points[vertex])
      at = to
    }
    if (loop.length > 2) loops.push(loop)
  }
  return loops
}

/** Ô vuông lớn nhất nằm trọn trong một mảng UV, để đáy có vân đá thật mà không dính đường nối */
function cleanSquare(indices, uv) {
  const mask = new Uint8Array(SIZE * SIZE)
  const at = (i) => [uv[i * 2] * SIZE, uv[i * 2 + 1] * SIZE]
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [at(indices[i]), at(indices[i + 1]), at(indices[i + 2])]
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (Math.abs(area) < 1e-9) continue
    const [x0, x1] = [Math.min(a[0], b[0], c[0]), Math.max(a[0], b[0], c[0])]
    const [y0, y1] = [Math.min(a[1], b[1], c[1]), Math.max(a[1], b[1], c[1])]
    for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(SIZE - 1, y1); y++)
      for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(SIZE - 1, x1); x++) {
        const [px, py] = [x + 0.5, y + 0.5]
        const s = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area
        const t = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / area
        if (s >= 0 && t >= 0 && s + t <= 1) mask[y * SIZE + x] = 1
      }
  }
  const best = { side: 0, x: 0, y: 0 }
  const side = new Uint16Array(SIZE * SIZE)
  for (let y = 1; y < SIZE; y++)
    for (let x = 1; x < SIZE; x++) {
      if (!mask[y * SIZE + x]) continue
      const here = 1 + Math.min(side[(y - 1) * SIZE + x], side[y * SIZE + x - 1], side[(y - 1) * SIZE + x - 1])
      side[y * SIZE + x] = here
      if (here > best.side) Object.assign(best, { side: here, x, y })
    }
  const inner = best.side - 3
  return { u: (best.x - best.side + 2.5) / SIZE, v: (best.y - best.side + 2.5) / SIZE, size: inner / SIZE }
}

const nodes = doc.getRoot().listNodes().filter((node) => new RegExp(`^${prefix}_LOD\\d$`).test(node.getName()))
for (const node of nodes) {
  const rings = Number(ringList.split(',')[Number(node.getName().slice(-1))] ?? 0)
  for (const primitive of node.getMesh().listPrimitives()) {
    const [position, normal, uv] = ['POSITION', 'NORMAL', 'TEXCOORD_0'].map((name) => primitive.getAttribute(name))
    const indices = [...primitive.getIndices().getArray()]
    const points = Array.from({ length: position.getCount() }, (_, i) => position.getElement(i, []))
    const loops = openLoops(indices, points)
    if (loops.length === 0) continue
    const patch = cleanSquare(indices, numbers(uv))
    const [P, N, T] = [position, normal, uv].map(numbers)
    loops.forEach((loop) => {
      const center = loop.reduce((sum, p) => sum.map((v, i) => v + p[i] / loop.length), [0, 0, 0])
      const reach = Math.max(...loop.map((p) => Math.hypot(p[0] - center[0], p[2] - center[2])))
      const cap = []
      for (let r = 0; r <= rings; r++) {
        const inward = r / (rings + 1)
        loop.forEach((p) => {
          const q = p.map((v, i) => v + (center[i] - v) * inward)
          if (r > 0) q[1] -= reach * (0.1 * (1 - (1 - inward) ** 2) + 0.035 * bumpy(q))
          cap.push(q)
        })
      }
      cap.push([center[0], center[1] - reach * 0.1, center[2]])
      const faces = []
      const n = loop.length
      for (let r = 0; r <= rings; r++)
        for (let i = 0; i < n; i++) {
          const [a, b] = [r * n + i, r * n + ((i + 1) % n)]
          // mép hở chạy a tới b nên nắp phải đi ngược lại
          if (r === rings) faces.push([b, a, cap.length - 1])
          else faces.push([b, a, a + n], [b, a + n, b + n])
        }
      const smooth = cap.map(() => [0, 0, 0])
      faces.forEach(([a, b, c]) => {
        const face = cross(sub(cap[b], cap[a]), sub(cap[c], cap[a]))
        for (const i of [a, b, c]) smooth[i] = smooth[i].map((v, k) => v + face[k])
      })
      const base = P.length / 3
      cap.forEach((p, i) => {
        P.push(...p)
        N.push(...unit(smooth[i]))
        T.push(patch.u + (0.5 + (p[0] - center[0]) / reach / 2) * patch.size, patch.v + (0.5 + (p[2] - center[2]) / reach / 2) * patch.size)
      })
      faces.forEach((face) => indices.push(...face.map((i) => i + base)))
      const down = smooth.reduce((sum, v) => sum + v[1], 0)
      console.log(node.getName(), `rộng ${(reach * 2).toFixed(2)} m, thêm ${faces.length} tam giác, ${down < 0 ? 'quay xuống' : 'QUAY LÊN'}`)
    })
    // mỗi mức giữ bộ đệm riêng để không đụng lưới khác dùng chung
    const put = (name, source, data) => {
      const Kind = source.getArray().constructor
      const top = { Int16Array: 32767, Uint16Array: 65535 }[Kind.name] ?? 1
      primitive.setAttribute(name, source.clone().setArray(Kind.from(data, (v) => (top === 1 ? v : Math.round(v * top)))))
    }
    put('POSITION', position, P)
    put('NORMAL', normal, N)
    put('TEXCOORD_0', uv, T)
    primitive.setIndices(primitive.getIndices().clone().setArray(P.length / 3 > 65535 ? new Uint32Array(indices) : new Uint16Array(indices)))
  }
}
const { prune } = await import('@gltf-transform/functions')
await doc.transform(prune())
await io.write(file, doc)
