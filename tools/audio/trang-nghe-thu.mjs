// Gom các tiếng đã dựng thành trang nghe thử cho người duyệt.
// Dùng: node tools/audio/trang-nghe-thu.mjs <thư mục cha, mỗi nhóm một thư mục con do render.mjs ra> <thư mục trang> <số đợt>
import { spawnSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [input, out, round] = process.argv.slice(2)
const TITLES = { scene: 'Cảnh trong game, đủ mọi lớp', ambience: 'Tiếng nước theo độ sâu', breath: 'Hơi thở và cơ thể', catch: 'Con vật, bắt và bán', music: 'Nhạc nền', shore: 'Trên bến: mua sắm và làm ăn' }

const rows = readdirSync(input).flatMap((folder) => JSON.parse(readFileSync(join(input, folder, 'do.json'), 'utf8')))
mkdirSync(join(out, 'tieng'), { recursive: true })
for (const { group, name } of rows) {
  spawnSync('ffmpeg', ['-y', '-i', join(input, group, `${name}.wav`), '-b:a', '128k', join(out, 'tieng', `${name}.mp3`)])
}
const groups = Object.entries(TITLES).map(([group, title]) => ({
  title,
  items: rows.filter((row) => row.group === group).map(({ name, label }) => ({ name, label })),
})).filter(({ items }) => items.length > 0)
writeFileSync(join(out, 'tieng.js'), `const ROUND = ${Number(round)}\nconst GROUPS = ${JSON.stringify(groups, null, 1)}\n`)
