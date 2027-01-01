import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SPECIES, UPGRADES } from '../src/game/balance.ts'
import { BUSINESSES, CHAPTERS, CONTRACTS, GEAR, SPECIES_IDS, TREASURES, ZONE_NAMES, speciesName } from '../src/game/career/rules.ts'
import words from '../src/i18n/en.ts'
import dialogue from '../src/story/data/dialogue.json' with { type: 'json' }
import tutorial from '../src/story/data/tutorial.json' with { type: 'json' }

const missing = (texts: string[]) => [...new Set(texts)].filter((text) => !words[text])
const slots = (text: string) => [...text.matchAll(/\{\w+\}/g)].map(([slot]) => slot).sort()

test('câu thoại nào cũng có bản tiếng Anh', () => {
  const scenes = dialogue.scenes.flatMap((scene) => scene.lines.map(({ text }) => text))
  const barks = dialogue.barks.flatMap(({ lines }) => lines)
  const goals = dialogue.objectives.flatMap(({ text, hints }) => [text, ...hints])
  assert.deepEqual(missing([...scenes, ...barks, ...goals]), [])
})

test('câu hướng dẫn nào cũng có bản tiếng Anh', () => {
  const { steps, zoneSteps, shoreSteps, failHints } = tutorial
  const texts = [...steps, ...zoneSteps, ...shoreSteps, ...failHints].flatMap((step) =>
    ['hint', 'hintTouch', 'hintWade', 'voice', 'voiceWade'].flatMap((key) => (step as Record<string, unknown>)[key] ?? []))
  assert.deepEqual(missing(texts as string[]), [])
})

test('chữ nào gọi t() trong code cũng có bản tiếng Anh', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((name) => /\.tsx?$/.test(name) && !name.startsWith('i18n'))
  const calls = files.flatMap((name) => [...readFileSync(`src/${name}`, 'utf8').matchAll(/\bt\(\s*'([^']+)'/g)].map(([, text]) => text))
  assert.ok(calls.length > 0)
  assert.deepEqual(missing(calls), [])
})

test('tên đồ nghề, loài, chặng, vùng và chuyện làm ăn có bản tiếng Anh', () => {
  const named = [...Object.values(SPECIES), ...UPGRADES, ...GEAR, ...BUSINESSES, ...CHAPTERS].map(({ name }) => name)
  const career = SPECIES_IDS.map(speciesName)
  assert.deepEqual(missing([...named, ...career, ...Object.values(ZONE_NAMES), ...CONTRACTS.map(({ brief }) => brief)]), [])
})

test('món sắm sửa có bản tiếng Anh', () => {
  assert.deepEqual(missing(TREASURES.flatMap(({ name, line }) => [name, line])), [])
})

test('bản dịch giữ đủ các chỗ trống và không còn câu nào để trắng', () => {
  for (const [vi, text] of Object.entries(words)) {
    assert.ok(text.trim(), vi)
    assert.deepEqual(slots(text), slots(vi), vi)
  }
})

test('#en thì tra bản dịch, câu chưa có thì giữ tiếng Việt', async () => {
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { search: '', hash: '#full&en' } })
  const fresh = '../src/i18n/i18n.ts?en' // bản tiếng Việt đã nạp ở trên, thêm đuôi để nạp lại từ đầu
  const { lang, t } = await import(fresh)
  assert.equal(lang, 'en')
  assert.equal(t('Bỏ qua'), 'Skip')
  assert.equal(t('Chưa dịch {count} câu', { count: 2 }), 'Chưa dịch 2 câu')
})
