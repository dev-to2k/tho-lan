import type { MouseEvent } from 'react'
import { formatMoney } from '../game/actions.ts'
import { useGame } from '../game/store.ts'
import { t } from '../i18n/i18n.ts'
import { advanceLine, skipScene } from '../story/director.ts'
import { isAshorePhase } from '../story/place.ts'
import type { Line, Scene, SpeakerId } from '../story/types.ts'
import { nextSubtitle, useStoryView } from '../story/view.ts'
import './dialogue.css'

const NAMES: Record<SpeakerId, string | null> = {
  narrator: null,
  npc_tu: 'Ông Tư Rạn',
  npc_ngan: 'Chị Ba Ngân',
  npc_may: 'Mây',
  npc_hai: 'Hải Cá Mập',
  npc_erik: 'Erik',
}

/** Cảnh mở đầu: hai dòng đầu trên nền đen, từ dòng thứ ba mới thấy cảnh (design/05 mục 1). */
const OPENING_ID = 'open_scale'
const SCALE_LINE = 1

/** Giá giỏ tôm rồi tiền công, hiện nối nhau bằng css. */
function ScaleReading() {
  return (
    <p className="scale" aria-hidden="true">
      <span>{formatMoney(10_000_000)}</span>
      <span>{formatMoney(20_000)}</span>
    </p>
  )
}

function skip(event: MouseEvent) {
  event.stopPropagation()
  skipScene()
}

/** Chạm đâu cũng sang câu. Nút Tiếp giữ sẵn tiêu điểm để Space và Enter dùng được. */
function SceneOverlay({ scene }: { scene: Scene }) {
  const lineIndex = useStoryView((state) => state.lineIndex)
  const { speaker, text } = scene.lines[lineIndex]
  const isOpening = scene.id === OPENING_ID
  return (
    <section className="scene-overlay" data-dark={isOpening && lineIndex <= SCALE_LINE} onClick={advanceLine}>
      {isOpening && lineIndex === SCALE_LINE && <ScaleReading />}
      <div className="scene-box">
        {NAMES[speaker] && <img className="scene-face" key={speaker} src={`./assets/ui/face/${speaker}.webp`} alt="" />}
        <div className="scene-line" key={lineIndex} data-speaker={speaker} aria-live="polite">
          {NAMES[speaker] && <h2>{t(NAMES[speaker])}</h2>}
          <p>{t(text)}</p>
        </div>
        <div className="scene-actions">
          <button onClick={skip}>{t('Bỏ qua')}</button>
          <button className="primary" autoFocus>
            {lineIndex < scene.lines.length - 1 ? t('Tiếp') : t('Xong')}
          </button>
        </div>
      </div>
    </section>
  )
}

const readingSeconds = (text: string) => 1.6 + text.length * 0.055

/** Câu tự tan khi đủ thời gian đọc. Tạm dừng giữa câu thì lúc quay lại câu đó hiện lại từ đầu. */
function Subtitle({ line }: { line: Line }) {
  const name = NAMES[line.speaker]
  const text = t(line.text)
  return (
    <p
      className="subtitle"
      data-speaker={line.speaker}
      style={{ animationDuration: `${readingSeconds(text)}s` }}
      onAnimationEnd={nextSubtitle}
    >
      {name && <b>{t(name)}: </b>}
      {text}
    </p>
  )
}

/** Các bước này game đã có lời nhắc theo con vật ở giữa màn hình, hiện thêm là thừa. */
const PROMPTED_STEPS = new Set([
  'dive', 'pickup', 'find_lobster', 'sneak', 'lure', 'grab', 'surface',
  'wall_find_ornate', 'wall_sneak', 'wall_stop', 'fjord_find_crab', 'fjord_circle',
])

function Hint() {
  const hint = useStoryView((state) => state.hint)
  const hasPrompt = useGame((state) => state.prompt !== null)
  if (!hint || (hasPrompt && PROMPTED_STEPS.has(hint.id))) return null
  return (
    <p className="hint" key={hint.id}>
      <span className="for-mouse">{t(hint.hint)}</span>
      <span className="for-touch">{t(hint.hintTouch ?? hint.hint)}</span>
    </p>
  )
}

/** Phụ đề đứng chờ, quay lại thì hiện tiếp */
const SILENT_PHASES = new Set<string>(['loading', 'title', 'paused', 'blackout'])

/** Lớp thoại và hướng dẫn, nằm trên mọi màn hình. */
export function Dialogue() {
  const scene = useStoryView((state) => state.scene)
  const subtitle = useStoryView((state) => state.subtitles[0])
  const coach = useStoryView((state) => state.coach)
  const isPlaying = useGame((state) => state.phase === 'surface' || state.phase === 'diving')
  const isAshore = useGame((state) => isAshorePhase(state.phase))
  const isHidden = useGame((state) => SILENT_PHASES.has(state.phase))
  if (scene) return <SceneOverlay scene={scene} />
  return (
    <div className="story" data-coach={coach} data-ashore={isAshore}>
      {isPlaying && <Hint />}
      {!isHidden && subtitle && <Subtitle key={subtitle.text} line={subtitle} />}
    </div>
  )
}
