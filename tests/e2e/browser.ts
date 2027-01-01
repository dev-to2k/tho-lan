// Mở game trong trình duyệt thật và cho thời gian trong game chạy theo lệnh, nên máy chậm vẫn ra cùng kết quả.
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import type { AddressInfo } from 'node:net'

// require để dùng được cả bản playwright cài toàn máy
const { chromium, devices } = createRequire(import.meta.url)('playwright')

const ROOT = join(import.meta.dirname, '../..')
const SHOTS = process.env.SHOTS ?? join(ROOT, 'tests/.shots')
export const FRAME_SEC = 1 / 30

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
        response.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=3600' }).end(body)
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
}

/** Mở tới màn hình chính, dừng vòng lặp thật và tắt vẽ. */
export async function openGame(profile: ProfileName, options: OpenOptions = {}) {
  browser ??= await chromium.launch()
  const context = await browser.newContext({ ...PROFILES[profile], ...options.context })
  if (options.initScript) await context.addInitScript(options.initScript)
  const page = await context.newPage()
  page.setDefaultTimeout(60_000)
  const errors: string[] = []
  page.on('pageerror', (error: Error) => errors.push(`lỗi JavaScript: ${error.message}`))
  // file chưa có thì game tự bỏ qua, nên để riêng cho bài kiểm asset
  const missing: string[] = []
  page.on('response', (response: any) => response.status() >= 400 && missing.push(new URL(response.url()).pathname))
  page.on('console', (message: any) => {
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(`console: ${message.text()}`)
  })
  const session = { page, context, errors, missing, profile, url: `${await gameUrl()}?qa=1&quality=${options.quality ?? 'low'}` }
  await page.goto(session.url)
  await takeClock(page)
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

/** Cho game chạy đúng ngần ấy giây. */
export function step(page: any, seconds: number, frame = FRAME_SEC) {
  return page.evaluate(([s, f]: number[]) => (window as any).__clock.step(s, f), [seconds, frame])
}

export async function shot(session: Session, name: string) {
  mkdirSync(SHOTS, { recursive: true })
  const path = join(SHOTS, `${session.profile}-${name}.png`)
  // vẽ rồi đọc canvas trong cùng một nhịp, tránh bộ đệm WebGL bị xóa trước khi chụp
  await session.page.evaluate(() => (window as any).__clock.draw())
  await session.page.screenshot({ path, animations: 'disabled' })
  return path
}
