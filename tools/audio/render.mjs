// Dựng từng tiếng trong Chromium rồi đo. Cần playwright và ffmpeg có sẵn trên máy.
// Dùng: node tools/audio/render.mjs <thư mục ra> [ambience|breath|catch|music] [tên tiếng]
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')
const [out, onlyGroup, onlyName] = process.argv.slice(2)
mkdirSync(out, { recursive: true })

const ffmpeg = (...args) => spawnSync('ffmpeg', ['-hide_banner', '-y', ...args], { encoding: 'utf8' }).stderr

const server = await createServer({ server: { port: 0, host: '127.0.0.1', hmr: false, ws: false }, logLevel: 'error', cacheDir: `/tmp/vite-audio-${process.pid}` })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage()
page.on('pageerror', (error) => console.error(error.message))
await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/tools/audio/render.html`)
await page.waitForFunction(() => window.groups)
const groups = await page.evaluate(() => Object.entries(window.groups).map(([group, cues]) => [group, cues.map(({ name, label }) => ({ name, label }))]))

const rows = []
for (const [group, cues] of groups) {
  if (onlyGroup && group !== onlyGroup) continue
  for (const [index, { name, label }] of cues.entries()) {
    if (onlyName && name !== onlyName) continue
    const base64 = await page.evaluate(([g, i]) => window.render(window.groups[g][i]), [group, index])
    const raw = join(out, `${name}.f32`)
    const wav = join(out, `${name}.wav`)
    writeFileSync(raw, Buffer.from(base64, 'base64'))
    ffmpeg('-f', 'f32le', '-ar', '44100', '-ac', '2', '-i', raw, '-c:a', 'pcm_f32le', wav)
    spawnSync('rm', [raw])
    ffmpeg('-i', wav, '-lavfi', 'showspectrumpic=s=900x360:legend=1:scale=log:fscale=log', join(out, `${name}.png`))
    const log = ffmpeg('-i', wav, '-af', 'ebur128=peak=true', '-f', 'null', '-')
    const last = (pattern) => Number([...log.matchAll(pattern)].at(-1)?.[1])
    const loudest = Math.max(...[...log.matchAll(/M:\s*(-?[\d.]+)/g)].map((match) => Number(match[1])))
    rows.push({ group, name, label, lufs: last(/I:\s+(-?[\d.]+) LUFS/g), loudest, peak: last(/Peak:\s+(-?[\d.]+|-inf) dBFS/g) })
  }
}
console.table(rows)
writeFileSync(join(out, 'do.json'), JSON.stringify(rows, null, 1))
await browser.close()
await server.close()
