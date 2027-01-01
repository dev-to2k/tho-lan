// Gom các tiếng đã dựng thành trang nghe thử cho người duyệt.
// Dùng: node tools/audio/trang-nghe-thu.mjs <thư mục render.mjs đã ra> <thư mục trang> <số đợt>
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [input, out, round] = process.argv.slice(2)
const TITLES = { ambience: 'Tiếng nước theo độ sâu', breath: 'Hơi thở và cơ thể', catch: 'Con vật, bắt và bán', music: 'Nhạc nền' }

const rows = JSON.parse(readFileSync(join(input, 'do.json'), 'utf8'))
mkdirSync(join(out, 'tieng'), { recursive: true })
for (const { name } of rows) {
  spawnSync('ffmpeg', ['-y', '-i', join(input, `${name}.wav`), '-b:a', '128k', join(out, 'tieng', `${name}.mp3`)])
}
const groups = Object.entries(TITLES).map(([group, title]) => ({
  title,
  items: rows.filter((row) => row.group === group).map(({ name, label }) => ({ name, label })),
}))
writeFileSync(join(out, 'tieng.js'), `const ROUND = ${Number(round)}\nconst GROUPS = ${JSON.stringify(groups, null, 1)}\n`)
