// Mở game trong trình duyệt thật và cho thời gian trong game chạy theo lệnh, nên máy chậm vẫn ra cùng kết quả.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { gzipSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import type { AddressInfo } from 'node:net'

// require để dùng được cả bản playwright cài toàn máy
const { chromium, devices } = createRequire(import.meta.url)('playwright')

export const ROOT = join(import.meta.dirname, '../..')
export const SHOTS = process.env.SHOTS ?? join(ROOT, 'tests/.shots')
export const FRAME_SEC = 1 / 30

/** GAME_ENGINE=rust để cả bộ kiểm chạy với lõi Rust */
export const ENGINE = process.env.GAME_ENGINE ? `engine=${process.env.GAME_ENGINE}` : ''

const IS_TEXT = /\.(html|js|css|json)$/

const MIME: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp3': 'audio/mpeg',
}

export const PROFILES = {
  desktop: { viewport: { width: 1280, height: 720 } },
  phone: { ...devices['Pixel 7 landscape'] },
}
export type ProfileName = keyof typeof PROFILES

let server: Server | undefined
let browser: any

/** GAME_URL trỏ tới bản đã đăng; không có thì phục vụ thư mục dist. */
async function gameUrl() {
  if (process.env.GAME_URL) return process.env.GAME_URL
  if (!server) {
    server = createServer(async (request, response) => {
      const path = normalize(decodeURIComponent(new URL(request.url!, 'http://x').pathname))
      const file = join(ROOT, 'dist', path === '/' ? 'index.html' : path)
      try {
        const body = await readFile(file)
        const headers = { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=3600' }
        // máy chủ thật nén chữ khi gửi, nên số MB tải phải đo trên bản đã nén
        if (IS_TEXT.test(file)) response.writeHead(200, { ...headers, 'content-encoding': 'gzip' }).end(gzipSync(body))
        else response.writeHead(200, headers).end(body)
      } catch {
        response.writeHead(404).end()
      }
    })
    await new Promise<void>((done) => server!.listen(0, '127.0.0.1', done))
  }
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
}

export async function closeAll() {
  await browser?.close()
  server?.close()
}

export interface OpenOptions {
  quality?: 'low' | 'medium' | 'high'
  /** chạy trước mã của game, ví dụ để đặt sẵn dữ liệu lưu */
  initScript?: string
  context?: Record<string, unknown>
  /** nối thêm vào địa chỉ, ví dụ engine=rust */
  query?: string
  /** mở bản có bến như người chơi; mặc định là bản chơi nhanh, xuống nước ngay */
  day?: boolean
  /** giữ cảnh truyện; mặc định tự bấm Bỏ qua */
  story?: boolean
  /** dùng khóa chuột thật của trình duyệt */
  realMouse?: boolean
  /** con vật nằm chỗ khác mỗi lần như người chơi; mặc định lần nào cũng như nhau để bài kiểm lặp lại được */
  random?: boolean
}

/**
 * Chạy trong trang: cảnh truyện nào hiện đủ 0,3 giây thì bấm Bỏ qua.
 * Bấm sớm hơn thì trình duyệt còn đang nhả chuột, game tưởng người chơi bấm Esc và dừng lại.
 */
function skipStory() {
  let since = 0
  setInterval(() => {
    const button = document.querySelector<HTMLButtonElement>('.scene-overlay .scene-actions button')
    if (!button) since = 0
    else if (!since) since = performance.now()
    else if (performance.now() - since > 300) {
      since = 0
      button.click()
    }
  }, 50)
}

/**
 * Chạy trong trang: khóa chuột giả, trả lời ngay như trình duyệt lúc rảnh.
 * Khóa thật chạy theo giờ thật và bị Chrome chặn khi xin dồn dập, nên máy chậm sẽ mất chuột giữa lượt lặn.
 */
function fakePointerLock() {
  let locked: Element | null = null
  const change = (next: Element | null) => {
    if (locked === next) return
    locked = next
    queueMicrotask(() => document.dispatchEvent(new Event('pointerlockchange')))
  }
  Object.defineProperty(Document.prototype, 'pointerLockElement', { get: () => locked })
  Document.prototype.exitPointerLock = () => change(null)
  Element.prototype.requestPointerLock = async function () {
    change(this)
  }
}

/** Chạy trong trang: Math.random ra cùng một dãy sau mỗi lần tải trang. */
function sameRandom() {
  let seed = 1
  Math.random = () => {
    seed = (seed * 48271) % 2147483647
    return seed / 2147483647
  }
}

/** Mở tới màn hình chính, dừng vòng lặp thật và tắt vẽ. */
export async function openGame(profile: ProfileName, options: OpenOptions = {}) {
  browser ??= await chromium.launch()
  const context = await browser.newContext({ ...PROFILES[profile], ...options.context })
  if (!options.realMouse) await context.addInitScript(fakePointerLock)
  if (!options.random) await context.addInitScript(sameRandom)
  if (!options.story) await context.addInitScript(skipStory)
  if (options.initScript) await context.addInitScript(options.initScript)
  const page = await context.newPage()
  page.setDefaultTimeout(30_000)
  const errors: string[] = []
  page.on('pageerror', (error: Error) => errors.push(`lỗi JavaScript: ${error.message}`))
  // file chưa có thì game tự bỏ qua, nên để riêng cho bài kiểm asset
  const missing: string[] = []
  page.on('response', (response: any) => response.status() >= 400 && missing.push(new URL(response.url()).pathname))
  page.on('console', (message: any) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(`console: ${message.text()}`)
  })
  const mode = options.day ? '' : '&nhanh'
  const url = `${await gameUrl()}?qa=1&quality=${options.quality ?? 'low'}${mode}&${options.query ?? ENGINE}`
  const session = { page, context, errors, missing, profile, url }
  await page.goto(session.url)
  await takeClock(page)
  // lõi Rust nạp hỏng thì game lặng lẽ chạy bản cũ, bài kiểm sẽ đạt nhầm
  if (session.url.includes('engine=rust')) {
    await page.waitForFunction(() => (window as any).__qa.game.world.rust).catch(() => {
      throw new Error('Lõi Rust không chạy, game đã quay về bản cũ')
    })
  }
  return session
}
export type Session = Awaited<ReturnType<typeof openGame>>

/** Gọi lại sau mỗi lần tải lại trang. */
export async function takeClock(page: any) {
  await page.waitForFunction(() => (window as any).__qa?.getState().phase === 'title', null, { timeout: 120_000 })
  await page.evaluate(() => {
    const { game } = (window as any).__qa
    const draw = game.post.render.bind(game.post)
    const skip = () => {}
    game.renderer.setAnimationLoop(null)
    game.post.render = skip
    const clock = {
      step(seconds: number, frame: number) {
        for (let left = Math.round(seconds / frame); left > 0; left--) game.frame((game.last + frame) * 1000)
      },
      draw() {
        game.post.render = draw
        game.frame((game.last + 0.001) * 1000)
        game.post.render = skip
      },
    }
    Object.assign(window, { __clock: clock })
  })
}

/** Cho game chạy đúng ngần ấy giây. Vừa đổi màn thì chờ cảnh truyện qua hẳn. */
export async function step(page: any, seconds: number, frame = FRAME_SEC) {
  const moved = await page.evaluate(
    ([s, f]: number[]) => {
      const { __qa, __clock } = window as any
      const before = __qa.getState().phase
      __clock.step(s, f)
      return __qa.getState().phase !== before
    },
    [seconds, frame],
  )
  if (moved) await storyDone(page)
}

/** Chờ tới khi 200 ms liền không còn cảnh truyện nào. */
export async function storyDone(page: any) {
  await page.waitForFunction(() => {
    const w = window as any
    const isBusy = document.querySelector('.scene-overlay') !== null
    if (isBusy || !w.__calmSince) w.__calmSince = performance.now()
    const isDone = performance.now() - w.__calmSince > 200
    if (isDone) w.__calmSince = 0
    return isDone
  })
}

export async function shot(session: Session, name: string) {
  mkdirSync(SHOTS, { recursive: true })
  const path = join(SHOTS, `${session.profile}-${name}.png`)
  // vẽ rồi đọc canvas trong cùng một nhịp, tránh bộ đệm WebGL bị xóa trước khi chụp
  await session.page.evaluate(() => (window as any).__clock.draw())
  await session.page.screenshot({ path, animations: 'disabled' })
  return path
}
