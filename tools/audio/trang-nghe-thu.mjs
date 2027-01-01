// Gom các tiếng đã dựng thành trang nghe thử cho người duyệt.
// Dùng: node tools/audio/trang-nghe-thu.mjs <thư mục cha, mỗi nhóm một thư mục con do render.mjs ra> <thư mục trang> <số đợt> [tên tiếng đã sửa, cách nhau dấu phẩy]
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [input, out, round, changed = ''] = process.argv.slice(2)
const TITLES = { scene: 'Cảnh trong game, đủ mọi lớp', ambience: 'Tiếng nước theo độ sâu', breath: 'Hơi thở và cơ thể', catch: 'Con vật, bắt và bán', music: 'Nhạc nền', day: 'Một ngày trên bến', step: 'Bước chân và lội nước', shore: 'Mua sắm và làm ăn' }

const rows = readdirSync(input).flatMap((folder) => JSON.parse(readFileSync(join(input, folder, 'do.json'), 'utf8')))
mkdirSync(join(out, 'tieng'), { recursive: true })
for (const { group, name } of rows) {
  spawnSync('ffmpeg', ['-y', '-i', join(input, group, `${name}.wav`), '-b:a', '128k', join(out, 'tieng', `${name}.mp3`)])
}
// Tiếng mới hoặc vừa sửa mang số đợt này, trang sẽ hỏi chấm lại.
const roundsFile = join(out, 'dot.json')
const rounds = existsSync(roundsFile) ? JSON.parse(readFileSync(roundsFile, 'utf8')) : {}
for (const { name } of rows) if (!rounds[name] || changed.split(',').includes(name)) rounds[name] = Number(round)
writeFileSync(roundsFile, JSON.stringify(rounds, null, 1))

const groups = Object.entries(TITLES).map(([group, title]) => ({
  title,
  items: rows.filter((row) => row.group === group).map(({ name, label }) => ({ name, label, round: rounds[name] })),
})).filter(({ items }) => items.length > 0)
writeFileSync(join(out, 'tieng.js'), `const ROUND = ${Number(round)}\nconst GROUPS = ${JSON.stringify(groups, null, 1)}\n`)
