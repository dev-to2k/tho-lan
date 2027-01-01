import type { Chapter } from '../../game/career/types.ts'
import { useCareer } from '../../game/career/career.ts'
import { CHAPTERS, CONTRACTS, GEAR, netWorth, ZONE_NAMES } from '../../game/career/rules.ts'
import { useGame } from '../../game/store.ts'
import { formatShortMoney } from './money.ts'

const hasContract = (chapter: Chapter) => CONTRACTS.some((contract) => contract.chapter === chapter.id)

function chapterGoal(chapter: Chapter) {
  if (chapter.netWorth === null) return 'Bắt đầu từ hai bàn tay'
  const contract = hasContract(chapter) ? ' và xong hợp đồng' : ''
  const gear = GEAR.filter((item) => chapter.gear?.includes(item.id)).map((item) => `, có ${item.name}`).join('')
  return `Tài sản ${formatShortMoney(chapter.netWorth)}${gear}${contract}`
}

function chapterStatus(index: number, reached: number) {
  if (index <= reached) return 'done'
  return index === reached + 1 ? 'next' : 'later'
}

const STATUS_TEXT = { done: 'Đã đạt', next: 'Đang tới', later: 'Chưa tới' }

function ChapterRow({ chapter, status }: { chapter: Chapter; status: keyof typeof STATUS_TEXT }) {
  return (
    <li data-status={status}>
      <div>
        <h3>{chapter.name}</h3>
        {status !== 'done' && <p>{chapterGoal(chapter)}</p>}
      </div>
      <span>{STATUS_TEXT[status]}</span>
    </li>
  )
}

const clampRatio = (ratio: number) => Math.min(1, Math.max(0, ratio))

function Progress({ next }: { next: Chapter }) {
  const career = useCareer((state) => state)
  const money = useGame((state) => state.money)
  const debt = useGame((state) => state.debt)
  const worth = netWorth(money, debt, career)
  const target = next.netWorth
  const ratio = clampRatio(target === null ? 0 : worth / target)
  return (
    <>
      <p className="ledger-big">
        Tổng tài sản
        <strong>{formatShortMoney(worth)}</strong>
      </p>
      <div className="goal-bar" role="progressbar" aria-label={`Tới chặng ${next.name}`} aria-valuenow={Math.floor(ratio * 100)}>
        <i style={{ scale: `${ratio} 1` }} />
      </div>
      <dl>
        <div>
          <dt>Chặng tới: {next.name}</dt>
          <dd>{formatShortMoney(target ?? 0)}</dd>
        </div>
      </dl>
      {ratio === 1 && hasContract(next) && <p className="ledger-ready">Đủ tiền, còn thiếu hợp đồng</p>}
    </>
  )
}

function FreePlay() {
  const career = useCareer((state) => state)
  const money = useGame((state) => state.money)
  const debt = useGame((state) => state.debt)
  return (
    <>
      <p className="ledger-big">
        Tổng tài sản
        <strong>{formatShortMoney(netWorth(money, debt, career))}</strong>
      </p>
      <p>Bạn đã tới chặng cuối. Giờ lặn cho vui thôi.</p>
    </>
  )
}

/** Đề bài của chặng kế, hoặc hợp đồng vừa làm xong ở chặng hiện tại. */
function ContractNote({ next }: { next?: Chapter }) {
  const career = useCareer((state) => state)
  const upcoming = CONTRACTS.find((contract) => contract.chapter === next?.id)
  const contract = upcoming ?? CONTRACTS.find((item) => item.chapter === career.chapter)
  if (!contract) return null
  const isDone = career.contractsDone.includes(contract.chapter)
  return (
    <div className="contract">
      <h3>
        Hợp đồng <b data-done={isDone}>{isDone ? 'Đã xong' : 'Chưa xong'}</b>
      </h3>
      <p>{contract.brief}</p>
      <p>Lặn ở {ZONE_NAMES[contract.zone]}.</p>
    </div>
  )
}

export function ChapterTab() {
  const current = useCareer((state) => state.chapter)
  const reached = CHAPTERS.findIndex((chapter) => chapter.id === current)
  const next = CHAPTERS.at(reached + 1)
  return (
    <div className="stall books">
      <section className="ledger">
        <h2>Gia tài</h2>
        {next ? <Progress next={next} /> : <FreePlay />}
        <ContractNote next={next} />
      </section>
      <ol className="stall-side chapters">
        {CHAPTERS.map((chapter, index) => (
          <ChapterRow key={chapter.id} chapter={chapter} status={chapterStatus(index, reached)} />
        ))}
      </ol>
    </div>
  )
}
