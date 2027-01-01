// Bảng lệnh: tên, mô tả, tham số và việc làm nằm một chỗ, để sau này khai báo cho WebMCP từ cùng bảng này.
import { mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { openGame, ROOT, SHOTS, step, storyDone, type ProfileName, type Session } from '../../tests/e2e/browser.ts'
import { createDiver, enterSea, holdMouse, press, type Diver } from '../../tests/e2e/diver.ts'
import { comparePictures, type Snapshot } from './compare.ts'

interface Param {
  name: string
  description: string
  choices?: string[]
  /** không có giá trị mặc định thì bắt buộc phải ghi */
  default?: string
}

interface Command {
  name: string
  description: string
  params: Param[]
  run(...values: string[]): Promise<object>
}

const ZONES: Record<string, string> = { reef: 'zone_reef', bay: 'zone_fjord', wall: 'zone_wall' }
const SPECIES: Record<string, string> = { den: 'green_lobster', shell: 'top_shell', crab: 'king_crab' }
const REGIONS: Record<string, string> = { hud: '.hud', market: '.market', pause: '.pause', title: '.title', bag: '.bag', air: '.dial', prompt: '.prompt' }
const SCREENS: Record<string, object> = {
  title: { phase: 'title' },
  hud: { phase: 'diving' },
  market: { phase: 'market' },
  pause: { phase: 'paused' },
  blackout: { phase: 'blackout' },
}
const SAMPLE_BAG = [
  { id: 901, species: 'green_lobster', weightKg: 0.5, damaged: false },
  { id: 902, species: 'green_lobster', weightKg: 0.4, damaged: true },
  { id: 903, species: 'top_shell', weightKg: 0.3, damaged: false },
]
// Ván mới không có gì trong tay: thiếu kính thì nhìn mờ, thiếu que thì không dụ được tôm.
const GEAR = ['mask_old', 'bag_net', 'tool_lure']
const NET_KG = 4
const AT_REEF = [0.8, -2, 12, Math.PI, -0.3]
// Cùng một bản thì lần nào mở con vật cũng nằm đúng chỗ cũ, so trước và sau mới có nghĩa.
const SAME_RANDOM = `{ let seed = 7; Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 }`

// --- Trang game đang mở ---

interface Opened {
  session: Session
  diver: Diver
  builtAt: number
  settings: string[]
}
let opened: Opened | undefined
let baseline: Snapshot | undefined

const builtAt = () => (process.env.GAME_URL ? 0 : statSync(join(ROOT, 'dist/index.html')).mtimeMs)

async function open(settings: string[]) {
  await opened?.session.context.close()
  opened = undefined
  const [profile, quality, query] = settings
  const session = await openGame(profile as ProfileName, { quality: quality as 'low', query, initScript: SAME_RANDOM })
  opened = { session, diver: await createDiver(session), builtAt: builtAt(), settings }
  return opened
}

/** Mở lần đầu, hoặc mở lại khi đội vừa build bản mới. */
async function use() {
  if (!opened) return open(['desktop', 'low', ''])
  if (opened.builtAt !== builtAt()) return open(opened.settings)
  return opened
}

const round = (value: number) => Math.round(value * 100) / 100

async function readState() {
  const { diver } = await use()
  const { phase, zone, day, money, bag, oxygen, prompt, position, yaw, pitch, creatures } = await diver.read()
  const left: Record<string, number> = {}
  for (const { species, state } of creatures) if (state !== 'caught' && state !== 'grabbed') left[species] = (left[species] ?? 0) + 1
  return {
    phase, zone, day, money, oxygen: round(oxygen), prompt,
    bag: bag.map(({ species, weightKg, damaged }: any) => `${species} ${weightKg}kg${damaged ? ' gãy râu' : ''}`),
    at: [position.x, position.y, position.z, yaw, pitch].map(round),
    creatures: left,
  }
}

async function setState(state: object) {
  const { page } = (await use()).session
  await page.evaluate((next: object) => (window as any).__qa.setState(next), state)
}

async function placeAt(values: number[]) {
  const { page } = (await use()).session
  await page.evaluate(([x, y, z, yaw, pitch]: number[]) => {
    const { game, place, getState } = (window as any).__qa
    game.air = getState().oxygenMax
    place(x, y, z, yaw, pitch, false)
  }, values)
  await step(page, 0.1)
}

// --- Việc của từng lệnh ---

async function go(place: string) {
  const { session } = await use()
  const { page } = session
  const zone = ZONES[place]
  const { upgrades } = await session.page.evaluate(() => (window as any).__qa.getState())
  await setState({ phase: 'market', bag: [], upgrades: [...new Set([...upgrades, ...GEAR])], bagCapacityKg: NET_KG })
  if (place === 'bay') {
    await setState({ phase: 'title' })
    await press(session, /Vịnh Sương/)
  } else await setState({ zone })
  await page.waitForFunction((id: string) => {
    const { world, hunt } = (window as any).__qa.game
    return world.zone === id && hunt.world === world && world.creatures.length > 0
  }, zone)
  await storyDone(page)
  if (place !== 'bay') {
    await enterSea(session, /Ngày mới/)
    await placeAt(AT_REEF)
  }
  await step(page, 0.5)
  return readState()
}

async function findCreature(kind: string, number: string) {
  const { diver } = await use()
  const found = (await diver.read()).creatures.filter(({ species }: any) => species === SPECIES[kind])[Number(number) - 1]
  if (!found) throw new Error(`không có ${kind} ${number} ở vùng này`)
  return found
}

/** Tới sát con vật, đứng đúng chỗ người chơi giỏi sẽ đứng. */
async function goTo(kind: string, number: string) {
  const { session, diver } = await use()
  const creature = await findCreature(kind, number)
  if (!['surface', 'diving'].includes((await diver.read()).phase)) throw new Error('chưa xuống nước, gọi go trước')
  if (creature.state === 'caught') throw new Error(`${kind} ${number} đã bị bắt`)
  const { x, y, z } = kind === 'den' ? creature.home : creature.position
  // tôm: trước cửa hang; cua: sau lưng, phía trước là bị kẹp; ốc: ngay trên đầu
  const [ahead, above] = { den: [1, 1], crab: [-0.8, 0.5], shell: [0.3, 0.7] }[kind]!
  await diver.releaseAll()
  // mở màn bằng ui thì chuột chưa bị khóa, lúc đó rê chuột không xoay được đầu
  await holdMouse(session)
  await placeAt([x + Math.sin(creature.yaw) * ahead, y + above, z + Math.cos(creature.yaw) * ahead, creature.yaw, -0.75])
  await diver.aimAt({ x, y, z })
  return creature
}

async function catchOne(kind: string, number: string) {
  const { diver } = await use()
  const before = (await diver.read()).bag.length
  const { index } = await goTo(kind, number)
  if (kind === 'den') {
    await diver.wait(1)
    await diver.pokeAndGrab(index)
  } else await diver.grab(kind === 'crab' ? 1.9 : 0.7)
  const state = await readState()
  return { caught: state.bag.length > before, ...state }
}

async function sell() {
  const { session, diver } = await use()
  const { phase, zone, money } = await diver.read()
  if (zone !== ZONES.reef) throw new Error('chỉ bán được ở rạn, gọi go reef')
  if (phase !== 'market') {
    await placeAt([-0.5, 0.1, 2, 0, 0])
    await diver.board()
  }
  await press(session, /Bán hết/)
  const state = await readState()
  return { earned: state.money - money, ...state }
}

async function readButtons(): Promise<string[]> {
  const { page } = (await use()).session
  return page.evaluate(() =>
    [...document.querySelectorAll('.ui button')].filter((button) => button.checkVisibility()).map((button) => button.getAttribute('aria-label') ?? button.textContent!),
  )
}

async function pressLabel(label: string) {
  const { session } = await use()
  const buttons = await readButtons()
  if (!buttons.some((text) => text.toLowerCase().includes(label.toLowerCase()))) throw new Error(`không thấy nút "${label}", đang có: ${buttons.join(' | ')}`)
  await press(session, label)
  await storyDone(session.page)
  return readState()
}

async function ui(screen: string) {
  const { session, diver } = await use()
  const { bag } = await diver.read()
  await setState({ ...SCREENS[screen], bag: screen === 'market' && bag.length === 0 ? SAMPLE_BAG : bag })
  await storyDone(session.page)
  return { screen, buttons: await readButtons() }
}

async function capture(region: string) {
  const { page } = (await use()).session
  await page.evaluate(() => (window as any).__clock.draw())
  const target = region === 'full' ? page : page.locator(REGIONS[region] ?? region).first()
  return target.screenshot({ animations: 'disabled', scale: 'css', timeout: 5000 }) as Promise<Buffer>
}

const save = async (picture: Buffer | string, name: string) => {
  const { writeFile } = await import('node:fs/promises')
  mkdirSync(SHOTS, { recursive: true })
  const path = join(SHOTS, `${name}.png`)
  await writeFile(path, picture)
  return path
}

async function stats() {
  const { page } = (await use()).session
  return page.evaluate(() => {
    // vẽ hai lần: khung đầu sau khi nhảy chỗ còn dùng vùng nhìn của bóng cũ
    ;(window as any).__clock.draw()
    ;(window as any).__clock.draw()
    const { triangles, drawCalls, textures } = (window as any).__qa.stats()
    return { triangles, drawCalls, textures }
  })
}

async function compare(action: string) {
  const { session, diver } = await use()
  const { position, yaw, pitch } = await diver.read()
  const now: Snapshot = { at: [position.x, position.y, position.z, yaw, pitch], stats: await stats(), picture: await capture('full') }
  if (action === 'save') {
    baseline = now
    return { saved: now.stats }
  }
  if (!baseline) throw new Error('chưa có mốc, gọi compare save trước khi sửa')
  const { changedPercent, sideBySide } = await comparePictures(session.context, baseline.picture, now.picture)
  return { before: baseline.stats, after: now.stats, changedPercent, path: await save(sideBySide, 'so-sanh') }
}

export const COMMANDS: Command[] = [
  {
    name: 'state', description: 'đang ở màn nào, chỗ nào, túi có gì, còn con vật gì', params: [],
    run: readState,
  },
  {
    name: 'go', description: 'bắt đầu lượt lặn mới ở một vùng, có sẵn kính, túi lưới và que', run: go,
    params: [{ name: 'zone', description: 'vùng', choices: Object.keys(ZONES) }],
  },
  {
    name: 'near', description: 'tới sát một con vật để nhìn, không bắt', params: [
      { name: 'kind', description: 'den là tôm trong hang', choices: Object.keys(SPECIES) },
      { name: 'number', description: 'con thứ mấy', default: '1' },
    ],
    run: async (kind, number) => (await goTo(kind, number), readState()),
  },
  {
    name: 'catch', description: 'tới sát rồi bắt bằng phím và chuột thật', run: catchOne, params: [
      { name: 'kind', description: 'den là tôm trong hang', choices: Object.keys(SPECIES) },
      { name: 'number', description: 'con thứ mấy', default: '1' },
    ],
  },
  { name: 'sell', description: 'về thuyền, lên bờ, bán hết', params: [], run: sell },
  {
    name: 'ui', description: 'mở thẳng một màn hình, liệt kê nút đang thấy', run: ui,
    params: [{ name: 'screen', description: 'màn hình', choices: Object.keys(SCREENS) }],
  },
  {
    name: 'press', description: 'bấm nút theo chữ trên nút', params: [{ name: 'label', description: 'một phần chữ trên nút' }],
    run: pressLabel,
  },
  {
    name: 'place', description: 'đặt người chơi ở một chỗ, số lấy từ "at" của state', params: [
      { name: 'x', description: '' }, { name: 'y', description: 'âm là dưới nước' }, { name: 'z', description: '' },
      { name: 'yaw', description: 'radian', default: '0' }, { name: 'pitch', description: 'radian', default: '0' },
    ],
    run: async (...values) => (await placeAt(values.map(Number)), readState()),
  },
  {
    name: 'wait', description: 'cho game chạy thêm, giữa hai lệnh game đứng yên', params: [{ name: 'seconds', description: 'giây trong game' }],
    async run(seconds) {
      await step((await use()).session.page, Number(seconds))
      return readState()
    },
  },
  {
    name: 'shot', description: 'chụp, trả về đường dẫn ảnh', params: [
      { name: 'region', description: `${Object.keys(REGIONS).join(', ')} hoặc một bộ chọn CSS`, default: 'full' },
    ],
    run: async (region) => ({ path: await save(await capture(region), 'chup') }),
  },
  { name: 'stats', description: 'số tam giác, lượt vẽ, ảnh của khung đang nhìn', params: [], run: stats },
  {
    name: 'errors', description: 'lỗi JavaScript và file thiếu từ lúc mở trang', params: [],
    async run() {
      const { errors, missing } = (await use()).session
      return { errors, missing }
    },
  },
  {
    name: 'compare', description: 'so khung đang nhìn với mốc: số đo và ảnh', run: compare,
    params: [{ name: 'action', description: 'save để đặt mốc trước khi sửa', choices: ['save', 'now'], default: 'now' }],
  },
  {
    name: 'open', description: 'mở lại game từ đầu, mặc định máy tính mức nhẹ', params: [
      { name: 'device', description: '', choices: ['desktop', 'phone'], default: 'desktop' },
      { name: 'quality', description: '', choices: ['low', 'medium', 'high'], default: 'low' },
      { name: 'query', description: 'tham số thêm vào địa chỉ, ví dụ engine=rust', default: '' },
    ],
    run: async (...settings) => (await open(settings), readState()),
  },
  { name: 'close', description: 'tắt trình duyệt', params: [], run: async () => ({ closed: true }) },
]

function readValue({ name, choices, default: fallback }: Param, word: string | undefined) {
  const value = word ?? fallback
  if (value === undefined) throw new Error(`thiếu ${name}${choices ? `: ${choices.join(', ')}` : ''}`)
  if (choices && !choices.includes(value)) throw new Error(`${name} phải là ${choices.join(', ')}`)
  return value
}

export async function run([name, ...words]: string[]) {
  const command = COMMANDS.find((item) => item.name === name)
  if (!command) throw new Error(`không có lệnh ${name}, xem help`)
  const values = command.params.map((param, i) => readValue(param, words[i]))
  if (name === 'open' || name === 'close') return command.run(...values)
  const { session } = await use()
  // game hỏng giữa lệnh thì bỏ trang đó, lệnh sau tự mở trang mới
  const broken = session.page.waitForEvent('pageerror', { timeout: 0 }).then((error: Error) => {
    opened = undefined
    void session.context.close()
    throw new Error(`game hỏng, lệnh sau sẽ mở lại trang: ${error.message}`)
  })
  return Promise.race([command.run(...values), broken])
}

export function helpText() {
  const usage = ({ name, params }: Command) =>
    [name, ...params.map((param) => (param.default === undefined ? `<${param.choices?.join('|') ?? param.name}>` : `[${param.choices?.join('|') ?? param.name}]`))].join(' ')
  return ['node tools/game.ts <lệnh>', ...COMMANDS.map((command) => `  ${usage(command).padEnd(50)}${command.description}`)].join('\n')
}
