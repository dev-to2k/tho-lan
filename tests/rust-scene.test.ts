// Con tôm thật của game chuyển động trong lõi Rust, so từng khớp với three.js.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import * as THREE from 'three'
import { Core, NO_PARENT, type ClipInput, type NodeInput } from '../src/rust/core.ts'

const wasm = readFileSync(new URL('../src/rust/core.wasm', import.meta.url))
const IDENTITY = new THREE.Matrix4().elements
const SIZES: Record<string, number> = { SCALAR: 1, VEC3: 3, VEC4: 4, MAT4: 16 }

function readGlb(name: string) {
  const file = readFileSync(new URL(`../public/assets/creatures/${name}.glb`, import.meta.url))
  const length = file.readUInt32LE(12)
  const json = JSON.parse(file.toString('utf8', 20, 20 + length))
  const start = 20 + length + 8
  const floats = (index: number) => {
    const accessor = json.accessors[index]
    const isShort = accessor.componentType === 5122 && accessor.normalized === true
    assert.ok(isShort || accessor.componentType === 5126, 'bài này chỉ đọc số f32, và số i16 chuẩn hóa của góc quay')
    const width = isShort ? 2 : 4
    const read = (at: number) => (isShort ? Math.max(file.readInt16LE(at) / 32767, -1) : file.readFloatLE(at))
    const view = json.bufferViews[accessor.bufferView]
    const size = SIZES[accessor.type]
    const step = view.byteStride ?? size * width
    const at = start + (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    return Float32Array.from({ length: accessor.count * size }, (_, i) => read(at + Math.floor(i / size) * step + (i % size) * width))
  }
  return { json, floats }
}

/** Xếp lại node cho cha đứng trước con */
function flatten(json: any) {
  const order: { source: number; parent: number }[] = []
  const visit = (source: number, parent: number) => {
    const at = order.push({ source, parent }) - 1
    for (const child of json.nodes[source].children ?? []) visit(child, at)
  }
  for (const root of json.scenes[0].nodes) visit(root, -1)
  return order
}

function loadBoth(core: Core, name: string) {
  const { json, floats } = readGlb(name)
  const order = flatten(json)
  const place = new Map(order.map(({ source }, i) => [source, i]))
  const nodes: NodeInput[] = order.map(({ source, parent }) => {
    const { translation = [0, 0, 0], rotation = [0, 0, 0, 1], scale = [1, 1, 1] } = json.nodes[source]
    return { parent, translation, rotation, scale }
  })
  const clips: ClipInput[] = json.animations.map(({ channels, samplers }: any) => {
    const read = channels.map(({ sampler, target }: any) => ({
      node: place.get(target.node)!,
      path: target.path,
      interpolation: samplers[sampler].interpolation ?? 'LINEAR',
      times: floats(samplers[sampler].input),
      values: floats(samplers[sampler].output),
    }))
    return { duration: Math.max(...read.map(({ times }: any) => times.at(-1))), channels: read }
  })
  const skin = json.skins[0]
  const inverseBind = floats(skin.inverseBindMatrices)
  const first = core.addNodes(nodes, NO_PARENT)
  const animator = core.addAnimator(core.addRig(clips), first)
  const model = core.addModel({ levels: 1, center: [0, 0, 0], radius: 1, near: 9, middle: 9, reach: 9 })
  core.addPart(model, first, { joints: skin.joints.map((joint: number) => first + place.get(joint)!), inverseBind })

  const bones = nodes.map(({ translation, rotation, scale }, i) => {
    const bone = new THREE.Object3D()
    bone.name = `n${i}`
    bone.position.fromArray(translation)
    bone.quaternion.fromArray(rotation)
    bone.scale.fromArray(scale)
    return bone
  })
  const root = new THREE.Group()
  nodes.forEach(({ parent }, i) => (parent < 0 ? root : bones[parent]).add(bones[i]))
  const three = clips.map(({ duration, channels }, i) => {
    const tracks = channels.map(({ node, path, times, values }) => {
      if (path === 'rotation') return new THREE.QuaternionKeyframeTrack(`n${node}.quaternion`, [...Array.from(times)], [...Array.from(values)])
      return new THREE.VectorKeyframeTrack(`n${node}.${path === 'translation' ? 'position' : 'scale'}`, [...Array.from(times)], [...Array.from(values)])
    })
    return new THREE.AnimationClip(`c${i}`, duration, tracks)
  })
  const joints = skin.joints.map((joint: number) => bones[place.get(joint)!])
  const bind = joints.map((_: unknown, i: number) => new THREE.Matrix4().fromArray(inverseBind, i * 16))
  return { animator, clips, root, three, joints, bind }
}

for (const name of ['spiny_lobster', 'king_crab']) {
  test(`${name}: mọi khớp trùng three.js ở từng clip`, async () => {
    const core = await Core.load(wasm)
    const { animator, clips, root, three, joints, bind } = loadBoth(core, name)
    let worst = 0
    for (let clip = 0; clip < clips.length; clip++) {
      core.play(animator, clip, { fade: 0 })
      const mixer = new THREE.AnimationMixer(root)
      mixer.clipAction(three[clip]).play()
      for (let frame = 0; frame < 90; frame++) {
        const view = core.frame(frame / 60, 1 / 60, [0, 0, 0], IDENTITY, 50)
        mixer.update(1 / 60)
        root.updateMatrixWorld(true)
        assert.equal(view.joints.length, joints.length * 16)
        assert.equal(view.draws.length, 8)
        joints.forEach((joint: THREE.Object3D, i: number) => {
          const expected = new THREE.Matrix4().multiplyMatrices(joint.matrixWorld, bind[i]).elements
          for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(expected[k] - view.joints[i * 16 + k]))
        })
      }
      mixer.stopAllAction()
    }
    console.log(`${name}: lệch lớn nhất ${worst.toExponential(1)}`)
    assert.ok(worst < 2e-4)
  })
}

test('đo: 20 con tôm, 1.080 khớp, mỗi khung', async () => {
  const core = await Core.load(wasm)
  const mixers = Array.from({ length: 20 }, () => {
    const { animator, root, three } = loadBoth(core, 'spiny_lobster')
    core.play(animator, 1)
    const mixer = new THREE.AnimationMixer(root)
    mixer.clipAction(three[1]).play()
    return { mixer, root }
  })
  const median = (step: (time: number) => void) => {
    const times = Array.from({ length: 200 }, (_, i) => {
      const start = performance.now()
      step(i / 60)
      return performance.now() - start
    })
    return times.sort((a, b) => a - b)[100]
  }
  const js = median(() => mixers.forEach(({ mixer, root }) => {
    mixer.update(1 / 60)
    root.updateMatrixWorld(true)
  }))
  const rust = median((time) => core.frame(time, 1 / 60, [0, 0, 0], IDENTITY, 50))
  console.log(`three.js ${js.toFixed(3)} ms (chưa tính ma trận khớp), Rust ${rust.toFixed(3)} ms (đủ cả ma trận khớp, lọc, sắp lệnh vẽ)`)
})
