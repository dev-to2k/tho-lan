// Ghi kết quả của collision.js (engine riêng) làm đáp án cho bản Rust:
//   node rust/tests/collision-reference.ts <thư mục src của engine>
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { seeded } from '../../src/world/noise.ts'

const engine = (file: string) => import(pathToFileURL(resolve(process.argv[2], file)).href)
const [{ CollisionWorld }, { Geometry, Mesh }, { mat4, quat, vec3 }] = await Promise.all(['collision.js', 'scene.js', 'math.js'].map(engine))

const random = seeded(7)
const round = (n: number) => Math.round(n * 1000) / 1000
const around = (size: number) => round((random() - 0.5) * size)
const point = (size: number) => [around(size), around(size), around(size)]

/** Tam giác rời rạc ngẫu nhiên */
const soup = (count: number, size: number, edge: number) =>
  Array.from({ length: count }, () => {
    const center = point(size)
    return Array.from({ length: 9 }, (_, k) => round(center[k % 3] + around(edge)))
  }).flat()

/** Scale lệch, có khi âm, và một bản scale 0 phải bị bỏ qua */
const matrices = Array.from({ length: 24 }, (_, i) => {
  const scale = [0, 1, 2].map(() => (i === 5 ? 0 : (0.3 + random() * 2) * (random() < 0.4 ? -1 : 1)))
  const turn = quat.fromAxisAngle(quat.create(), vec3.normalize([0, 0, 0], point(1)), random() * 6)
  return [...mat4.compose(mat4.create(), point(8), turn, scale)].map(round)
}).flat()
const identity: number[] = [...mat4.create()]
const scattered = soup(160, 9, 3)
// tam giác dẹt phải bị bỏ qua
scattered.splice(0, 9, 0, 0, 0, 1, 1, 1, 2, 2, 2)
const cube = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [(i & 1) - 0.5, ((i >> 1) & 1) - 0.5, (i >> 2) - 0.5])
const faces = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5]
const meshes = [
  { positions: scattered, indices: scattered.map((_, i) => i).slice(0, scattered.length / 3), matrices: identity },
  { positions: cube, indices: faces, matrices },
]

const world = new CollisionWorld()
for (const { positions, indices, matrices } of meshes) {
  const mesh = new Mesh(new Geometry({ positions: new Float32Array(positions), indices: new Uint32Array(indices) }))
  mesh.setInstances(new Float32Array(matrices))
  world.addMesh(mesh)
}

const lines = meshes.flatMap(({ positions, indices, matrices }) => [positions, indices, matrices].map((list) => list.join(' ')))
for (let i = 0; i < 300; i++) {
  const [origin, direction, max] = [point(11), point(2), round(1 + random() * 20)]
  const radius = round(0.05 + random() * 0.4)
  const ray = world.raycast(origin, direction, max)?.distance ?? -1
  const sweep = world.sphereCast(origin, direction, radius, max)?.distance ?? -1
  const center = point(9)
  const pushed = [...center]
  const touched = Number(world.resolveSphere(pushed, radius))
  lines.push([...origin, ...direction, max, radius, ...center, ray, sweep, touched, ...pushed].join(' '))
}
writeFileSync(new URL('./collision-reference.txt', import.meta.url), lines.join('\n') + '\n')
