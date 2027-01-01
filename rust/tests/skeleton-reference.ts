// Ghi kịch bản và số đáp án của bản JavaScript cho cây vật thể và khung xương:
// node rust/tests/skeleton-reference.ts /home/user/rust-doi/mau
// Mỗi dòng là một lệnh, skeleton_test.rs đọc và làm lại đúng thứ tự.
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { seeded } from '../../src/world/noise.ts'

const engine = resolve(process.argv[2])
const { Node } = await import(`${engine}/src/scene.js`)
const { Animator, updateSkinMatrices } = await import(`${engine}/src/animation.js`)
const { mat4, quat } = await import(`${engine}/src/math.js`)

const PATHS = ['position', 'rotation', 'scale']
const KINDS = ['LINEAR', 'STEP', 'CUBICSPLINE']
const random = seeded(7)
const spread = (size: number) => (random() * 2 - 1) * size
const turn = (size: number) => [...quat.fromYawPitchRoll([0, 0, 0, 0], spread(size), spread(size), spread(size))]

const lines: string[] = []
// 9 chữ số là đủ để đọc lại đúng từng số f32
const write = (name: string, ...numbers: number[]) => {
  lines.push([name, ...numbers.map((n) => (Number.isInteger(n) ? n : Number(n.toPrecision(9))))].join(' '))
}

// Node 0 là gốc, 7 là lưới, còn lại là xương, sâu 6 tầng
const PARENTS = [-1, 0, 1, 2, 3, 4, 2, 0, 6]
const nodes: any[] = []
for (const parent of PARENTS) {
  const node = new Node(`n${nodes.length}`)
  node.position.set([spread(1), spread(1), spread(1)])
  node.rotation.set(turn(1.5))
  node.scale.set([0.8 + random() * 0.5, 0.8 + random() * 0.5, 0.8 + random() * 0.5])
  nodes[parent]?.add(node)
  nodes.push(node)
  write('node', parent, ...node.position, ...node.rotation, ...node.scale)
}

const value = (path: number) =>
  path === 1 ? turn(1.4) : path === 0 ? [spread(0.6), spread(0.6), spread(0.6)] : [1 + spread(0.3), 1 + spread(0.3), 1 + spread(0.3)]
const slope = (path: number) => Array.from({ length: path === 1 ? 4 : 3 }, () => spread(0.8))

/** targets: [node, thuộc tính, kiểu nội suy] */
function makeClip(name: string, duration: number, times: number[], targets: number[][]) {
  write('clip', duration)
  const tracks = targets.map(([node, path, kind]) => {
    const values = new Float32Array(times.flatMap(() => (kind === 2 ? [...slope(path), ...value(path), ...slope(path)] : value(path))))
    write('channel', node, path, kind, times.length, ...new Float32Array(times), ...values)
    return { node: `n${node}`, path: PATHS[path], interpolation: KINDS[kind], times: new Float32Array(times), values }
  })
  return { name, duration, tracks }
}
const clips = [
  makeClip('0', 1, [0, 0.3, 0.7, 1], [[1, 0, 0], [1, 1, 0], [2, 1, 0], [3, 1, 0], [3, 2, 0], [6, 1, 0]]),
  makeClip('1', 0.8, [0.1, 0.4, 0.8], [[1, 1, 2], [2, 0, 2], [4, 1, 2], [4, 2, 2]]),
  makeClip('2', 0.5, [0, 0.2, 0.5], [[1, 1, 1], [5, 0, 0], [6, 2, 1]]),
]

const joints = [1, 2, 3, 4, 5, 6, 8].map((i) => nodes[i])
const inverseBind = new Float32Array(joints.length * 16)
joints.forEach((joint, j) => {
  const out = inverseBind.subarray(j * 16, j * 16 + 16)
  mat4.invert(out, mat4.compose(mat4.create(), [spread(1), spread(1), spread(1)], turn(1), [1, 1.2, 0.9]))
  // hàng cuối đúng 0 0 0 1 như trong file GLB
  out[3] = out[7] = out[11] = 0
  out[15] = 1
  write('bind', nodes.indexOf(joint), ...out)
})
nodes[7].skin = { joints, inverseBind }

const animator = new Animator(nodes[0], clips)
const play = (clip: number, fade: number, loop: boolean, speed: number) => {
  write('play', clip, fade, Number(loop), speed)
  animator.play(String(clip), { fade, loop, speed })
}
const stop = (fade: number) => {
  write('stop', fade)
  animator.stop({ fade })
}
const set = (node: number, path: number, numbers: number[]) => {
  nodes[node][PATHS[path]].set(numbers)
  write('set', node, path, ...nodes[node][PATHS[path]])
}
/** Chạy frames khung rồi ghi số đáp án */
function run(frames: number, dt: number) {
  write('run', frames, dt)
  for (let i = 0; i < frames; i++) animator.update(dt)
  nodes[0].updateWorld()
  write('ended', Number(animator.current.ended))
  write('worlds', ...nodes.flatMap((node) => [...node.world]))
  // bản JavaScript để khớp trong hệ của lưới, bản Rust để thẳng ở hệ world
  const skin = updateSkinMatrices(nodes[7], new Float32Array(joints.length * 16))
  write('joints', ...joints.flatMap((_, j) => [...mat4.multiply(new Float64Array(16), nodes[7].world, skin.subarray(j * 16, j * 16 + 16))]))
}

const DT = 0.015625
run(1, DT)
play(0, 0.25, true, 1)
run(1, DT); run(30, DT); run(60, DT)
set(0, 0, [3, -2, 5]); set(0, 1, turn(1))
play(1, 0.3, true, 1.5)
run(8, DT) // đang hòa hai clip
play(2, 0.3, false, 1)
run(5, DT) // ngắt giữa lúc đang hòa
run(60, DT) // hết clip không lặp
play(1, 0.2, true, -1)
run(6, DT); run(45, DT)
stop(0.25)
run(7, DT); run(20, DT)
play(0, 0.1, false, -0.7)
run(12, DT)
stop(0)
run(1, DT)

writeFileSync(new URL('./skeleton-reference.txt', import.meta.url), lines.join('\n') + '\n')
