import type { Quality } from '../game/types.ts'
import { bagWeight, PLAYER, priceOf, SPECIES, UPGRADES } from '../game/balance.ts'
import {
  backToTitle,
  buyUpgrade,
  canSave,
  continueGame,
  currentRescueFee,
  finishDive,
  formatKg,
  formatMoney,
  isMidDive,
  newDay,
  newGame,
  readSave,
  resume,
  saleAmount,
  sellAll,
  setQuality,
  startBay,
  toggleMute,
  toggleAutoView,
} from '../game/actions.ts'
import { isTrialBay } from '../game/save.ts'
import { useGame } from '../game/store.ts'
import { initAudio } from '../audio/audio.ts'
import { requestLook } from '../input/input.ts'
import { NoMaskSetting } from './day/NoMask.tsx'
import { enterLandscape } from '../input/landscape.ts'
import { Icon } from './icons.tsx'
import { Legal } from './Legal.tsx'
import { setUi, useUi } from './uiState.ts'

/** Mọi nút vào game đều là thao tác của người chơi: mở tiếng và khóa chuột tại đây. */
function enter(action: () => void) {
  return () => {
    initAudio()
    void enterLandscape()
    action()
    setUi({ confirmingNewGame: false, lastSale: null })
    requestLook()
  }
}

const KEYS = [
  ['W A S D', 'Bơi theo hướng nhìn'],
  ['Space / C', 'Nổi lên / lặn xuống'],
  ['Chuột trái, E', 'Bắt, lên thuyền'],
  ['Chuột phải', 'Giữ để bơi nhẹ, áp sát'],
  ['Q', 'Chọc que dụ tôm'],
  ['Shift', 'Bơi nhanh, tốn hơi'],
  ['F', 'Đèn'],
  ['V', 'Đổi góc nhìn'],
  ['P', 'Tạm dừng'],
]

const GESTURES = [
  ['Nửa trái', 'Kéo để bơi, kéo nhẹ để áp sát'],
  ['Nửa phải', 'Vuốt để nhìn quanh'],
  ['Nút lớn', 'Bắt hoặc chọc que'],
  ['Mũi tên', 'Nổi lên, lặn xuống'],
]

function Controls() {
  const row = ([key, text]: string[]) => (
    <div key={key}>
      <dt>{key}</dt>
      <dd>{text}</dd>
    </div>
  )
  return (
    <>
      <dl className="controls for-mouse">{KEYS.map(row)}</dl>
      <dl className="controls for-touch">{GESTURES.map(row)}</dl>
    </>
  )
}

export function LoadingScreen() {
  const percent = useUi((state) => Math.round(state.loading * 100))
  return (
    <main className="screen loading">
      <h1>Thợ Lặn</h1>
      <div className="loading-bar" role="progressbar" aria-valuenow={percent}>
        <i style={{ scale: `${percent / 100} 1` }} />
      </div>
      <p>Đang ra khơi, {percent}%</p>
    </main>
  )
}

function NewGameButton({ hasSave }: { hasSave: boolean }) {
  const confirming = useUi((state) => state.confirmingNewGame)
  if (!hasSave) return <button className="primary" onClick={enter(newGame)}>Bắt đầu</button>
  if (confirming) return <button className="danger" onClick={enter(newGame)}>Xóa ván cũ và chơi lại</button>
  return <button onClick={() => setUi({ confirmingNewGame: true })}>Ván mới</button>
}

export function TitleScreen() {
  const saved = readSave()
  return (
    <main className="screen title">
      <div className="title-body">
        <h1>Thợ Lặn</h1>
        <p className="tagline">Hôm qua còn vác tôm thuê. Hôm nay hai bàn tay trắng, tự xuống nước.</p>
        <nav>
          {saved && (
            <button className="primary" onClick={enter(continueGame)}>
              Chơi tiếp
              <small>
                Ngày {saved.day}, {formatMoney(saved.money)}
              </small>
            </button>
          )}
          <NewGameButton hasSave={saved !== null} />
          <button onClick={enter(startBay)}>
            Thử Vịnh Sương
            <small>Nước lạnh, cua hoàng đế</small>
          </button>
        </nav>
        {!canSave() && <p className="note">Trình duyệt này không cho lưu, tắt trang là mất ván chơi.</p>}
        <Legal />
      </div>
      <Controls />
    </main>
  )
}

function Receipt() {
  const bag = useGame((state) => state.bag)
  const saleMult = useGame((state) => state.saleMult)
  const lastSale = useUi((state) => state.lastSale)
  const isEmpty = bag.length === 0
  return (
    <section className="receipt">
      <header>
        <h2>Phiếu cân</h2>
        <span>{isEmpty ? 'Vựa chị Ba Ngân' : `${bag.length} con, ${formatKg(bagWeight(bag))} kg`}</span>
      </header>
      {isEmpty && lastSale === null && <p className="receipt-empty">Túi đang trống. Xuống nước kiếm vài con đã.</p>}
      {isEmpty && lastSale !== null && (
        <p className="stamp">
          Đã bán
          <strong>{formatMoney(lastSale)}</strong>
        </p>
      )}
      <ul>
        {bag.map((item) => (
          <li key={item.id}>
            <span>
              {SPECIES[item.species].name}
              {item.damaged && <em>gãy râu</em>}
            </span>
            <span>{item.weightKg.toFixed(2).replace('.', ',')} kg</span>
            <b>{formatMoney(priceOf(item))}</b>
          </li>
        ))}
      </ul>
      {saleMult < 1 && !isEmpty && <p className="receipt-note">Ngất dưới nước: mất nửa tiền hàng.</p>}
      {!isEmpty && (
        <button className="sell" onClick={sellAll}>
          Bán hết <strong>{formatMoney(saleAmount())}</strong>
        </button>
      )}
    </section>
  )
}

function describeUpgrade({ effect, gift }: (typeof UPGRADES)[number]) {
  if (gift) return 'Ông Tư chẻ cho khi có kính và túi lưới'
  if (effect.clearVision) return 'Nhìn rõ dưới nước'
  if (effect.bagKg) return `Đựng được ${effect.bagKg} kg, thay cho hai tay ${PLAYER.bagKg.toLocaleString('vi-VN')} kg`
  return `Bơi nhanh hơn ${Math.round(((effect.swimSpeed ?? 0) / PLAYER.swimSpeed - 1) * 100)}%`
}

function UpgradeRow({ upgrade }: { upgrade: (typeof UPGRADES)[number] }) {
  const money = useGame((state) => state.money)
  const owned = useGame((state) => state.upgrades.includes(upgrade.id))
  const missing = upgrade.price - money
  return (
    <li>
      <div>
        <h3>{upgrade.name}</h3>
        <p>{describeUpgrade(upgrade)}</p>
      </div>
      {owned && <span className="owned">Đang dùng</span>}
      {!owned && !upgrade.gift && (
        <button className="primary" disabled={missing > 0} onClick={() => buyUpgrade(upgrade.id)}>
          {formatMoney(upgrade.price)}
          {missing > 0 && <small>còn thiếu {formatMoney(missing)}</small>}
        </button>
      )}
    </li>
  )
}

export function MarketScreen() {
  const money = useGame((state) => state.money)
  const debt = useGame((state) => state.debt)
  const day = useGame((state) => state.day)
  return (
    <main className="screen market">
      <header className="market-head">
        <p>Ngày {day}</p>
        <p className="money" key={money}>
          {formatMoney(money)}
        </p>
        {debt > 0 && <p>Còn nợ {formatMoney(debt)}</p>}
      </header>
      <Receipt />
      <section className="shop">
        <h2>Đồ nghề</h2>
        <ul>
          {UPGRADES.map((upgrade) => (
            <UpgradeRow key={upgrade.id} upgrade={upgrade} />
          ))}
        </ul>
      </section>
      <footer>
        <button className="primary" onClick={enter(newDay)}>
          Ngày mới, xuống nước
        </button>
      </footer>
    </main>
  )
}

const QUALITIES: [Quality, string][] = [
  ['low', 'Nhẹ'],
  ['medium', 'Vừa'],
  ['high', 'Đẹp'],
]

export function PauseScreen() {
  const quality = useGame((state) => state.quality)
  const muted = useGame((state) => state.muted)
  const autoView = useGame((state) => state.autoView)
  const fee = currentRescueFee()
  const rescueText = fee > 0 ? `, trừ ${formatMoney(fee)} tiền cứu` : ''
  return (
    <main className="screen pause">
      <div className="pause-main">
        <h2>Tạm dừng</h2>
        <button className="primary" onClick={enter(resume)}>
          Lặn tiếp
        </button>
        <div className="setting">
          <span>Đồ họa</span>
          <div className="segments">
            {QUALITIES.map(([value, label]) => (
              <button key={value} aria-pressed={quality === value} onClick={() => setQuality(value)}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <small>Đồ họa đổi khi mở lại trò chơi.</small>
        <div className="setting">
          <span>Âm thanh</span>
          <button className="sound" aria-pressed={!muted} onClick={toggleMute}>
            <Icon name={muted ? 'soundOff' : 'soundOn'} />
            {muted ? 'Đang tắt' : 'Đang bật'}
          </button>
        </div>
        <div className="setting">
          <span>Tự nhìn gần khi bắt</span>
          <button className="sound" aria-pressed={autoView} onClick={toggleAutoView}>
            {autoView ? 'Đang bật' : 'Đang tắt'}
          </button>
        </div>
        <NoMaskSetting />
        <button className="quit" onClick={backToTitle}>
          Về màn hình chính
          {isMidDive() && <small>Mất hàng trong túi{rescueText}</small>}
        </button>
      </div>
      <Controls />
    </main>
  )
}

export function BlackoutScreen() {
  const isTrial = isTrialBay()
  const fee = currentRescueFee()
  const blackoutText = fee > 0 ? ` và mất ${formatMoney(fee)} tiền cứu` : '. Lần này Ông Tư không lấy tiền cứu'
  return (
    <main className="screen blackout">
      <h2>Bạn ngất vì hết hơi</h2>
      {!isTrial && (
        <p>
          Ông Tư kéo bạn lên kịp. Hàng còn đủ, nhưng chỉ bán được nửa giá{blackoutText}.
        </p>
      )}
      {isTrial && <p>Nước lạnh và sâu ngốn hơi nhanh lắm. Lần sau nổi lên sớm hơn nhé.</p>}
      <button className="primary" onClick={finishDive}>
        {isTrial ? 'Về màn hình chính' : 'Lên thuyền'}
      </button>
    </main>
  )
}
