import data from './data/dialogue.json' with { type: 'json' }
import type { Bark, Line, Scene } from './types.ts'
import { SPECIES } from '../game/balance.ts'

/** Cảnh day_start từ mức này là mạch chính, sang chặng mới vẫn phát bù. */
export const MAIN_PRIORITY = 80

const { egg, blue_crab } = data.meta.featureScenes
const hasBlueCrab = Object.hasOwn(SPECIES, 'blue_crab')
/** Id thuộc tính năng chưa có trong game */
const disabled = new Set([...egg, ...(hasBlueCrab ? [] : blue_crab)])

const scenes = (data.scenes as Scene[]).filter((scene) => !disabled.has(scene.id))
const barks = (data.barks as Bark[]).filter((bark) => !disabled.has(bark.id))

const isFresh = (scene: Scene, seen: string[]) => !scene.once || !seen.includes(scene.id)

/** Mục đúng target thắng mục dùng chung (target null). */
function matchTarget<T extends { target: string | null }>(items: T[], target: string | null) {
  const exact = items.filter((item) => item.target === target)
  return exact.length > 0 ? exact : items.filter((item) => item.target === null)
}

export const byPriority = (a: Scene, b: Scene) => b.priority - a.priority

export const chapterNumber = (chapter: string) => Number(chapter.slice(2))

export const findScene = (id: string) => scenes.find((scene) => scene.id === id)

export function sceneFor(trigger: string, target: string | null, seen: string[]): Scene | null {
  const fresh = scenes.filter((scene) => scene.trigger === trigger && isFresh(scene, seen))
  return matchTarget(fresh, target).sort(byPriority)[0] ?? null
}

/** Cảnh đầu ngày: chặng nhỏ trước, rồi priority cao. Cảnh phụ bị bỏ khi đã rời chặng. */
export function dayScene(chapter: string, seen: string[]): Scene | null {
  const now = chapterNumber(chapter)
  const chapterOf = (scene: Scene) => chapterNumber(scene.target ?? chapter)
  const isDue = (scene: Scene) =>
    chapterOf(scene) === now || (chapterOf(scene) < now && scene.priority >= MAIN_PRIORITY)
  const due = scenes.filter((scene) => scene.trigger === 'day_start' && isFresh(scene, seen) && isDue(scene))
  return due.sort((a, b) => chapterOf(a) - chapterOf(b) || byPriority(a, b))[0] ?? null
}

const isStillSaid = ({ untilChapter }: { untilChapter?: string }, chapter: string) =>
  !untilChapter || chapterNumber(chapter) <= chapterNumber(untilChapter)

/** Các câu của cảnh còn đúng ở chặng này, ví dụ Mây không ở nhà từ ch4. */
export const linesFor = (scene: Scene, chapter: string) => scene.lines.filter((line) => isStillSaid(line, chapter))

interface Moment {
  chapter: string
  seen: string[]
}

/** Một câu ngắn ngẫu nhiên cho tình huống, null khi không có câu nào. */
export function barkFor(situation: string, target: string | null, { chapter, seen }: Moment, random = Math.random): Line | null {
  const ready = barks.filter(
    (bark) =>
      bark.situation === situation &&
      isStillSaid(bark, chapter) &&
      (!bark.requiresScene || seen.includes(bark.requiresScene)),
  )
  const matches = matchTarget(ready, target)
  const lines = matches.flatMap(({ speaker, lines }) => lines.map((text): Line => ({ speaker, text })))
  return lines[Math.floor(random() * lines.length)] ?? null
}
