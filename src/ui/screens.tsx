import type { PointerEvent, ReactNode } from 'react'
import type { Quality } from '../game/types.ts'
import { bagWeight, FOV, PLAYER, priceOf, SPECIES, UPGRADES } from '../game/balance.ts'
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
  setBareEyeBlur,
  setCameraShake,
  setFov,
  setQuality,
  startBay,
  toggleMute,
  toggleAutoView,
} from '../game/actions.ts'
import { isTrialBay } from '../game/save.ts'
import { useGame } from '../game/store.ts'
import { initAudio } from '../audio/audio.ts'
import { requestLook } from '../input/input.ts'
import { useDay } from '../game/day.ts'
import { enterLandscape } from '../input/landscape.ts'
import { Legal } from './Legal.tsx'
import { CatchPicture, GearPicture } from './pictures.tsx'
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
  const isWading = useDay((state) => state.active && state.plan.go === 'wade')
  const row = ([key, text]: string[]) => (
    <div key={key}>
      <dt>{key}</dt>
      <dd>{isWading ? text.replace('lên thuyền', 'lội về bờ') : text}</dd>
    </div>
  )
  return (
    <>
      <dl className="controls sheet for-mouse">{KEYS.map(row)}</dl>
      <dl className="controls sheet for-touch">{GESTURES.map(row)}</dl>
    </>
  )
}

/** Bảng hiệu treo từ mép trên màn hình; chữ thêm vào thì sơn trên hai ván cuối. */
function Sign({ children }: { children?: ReactNode }) {
  return (
    <header className="sign">
      <h1>
        <img src="./assets/ui/khung/bang-hieu.webp" width="1088" height="816" alt="Thợ Lặn" />
      </h1>
      {children}
    </header>
  )
}

export function LoadingScreen() {
  const percent = useUi((state) => Math.round(state.loading * 100))
  return (
    <main className="screen loading">
      <Sign />
      <p>
        Đang ra khơi <b>{percent}%</b>
      </p>
      <div className="loading-bar" role="progressbar" aria-valuenow={percent}>
        <i style={{ clipPath: `inset(-20px ${100 - percent}% -20px -20px)` }} />
      </div>
    </main>
  )
}

function NewGameButton({ hasSave }: { hasSave: boolean }) {
  const confirming = useUi((state) => state.confirmingNewGame)
  if (!hasSave) return <button className="primary" onClick={enter(newGame)}>Bắt đầu</button>
  if (!confirming) return <button onClick={() => setUi({ confirmingNewGame: true })}>Ván mới</button>
  // Nút giữ nằm đúng chỗ nút Ván mới, bấm đúp không xóa nhầm ván
  return (
    <>
      <button onClick={() => setUi({ confirmingNewGame: false })}>Giữ ván cũ</button>
      <button className="danger" onClick={enter(newGame)}>Xóa ván cũ và chơi lại</button>
    </>
  )
}

export function TitleScreen() {
  const saved = readSave()
  return (
    <main className="screen title">
      <Sign>
        <p className="tagline">
          <span>Hôm qua còn vác tôm thuê.</span>
          <span>Hôm nay hai bàn tay trắng, tự xuống nước.</span>
        </p>
      </Sign>
      <div className="title-menu">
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

const BUYING = ['green_lobster', 'top_shell'] as const

/** Túi trống thì phiếu ghi giá thu mua, để biết xuống nước bắt con gì. */
function BuyingPrices() {
  return (
    <div className="buying">
      <h3>Chị Ba Ngân thu mua</h3>
      <ul>
        {BUYING.map((species) => (
          <li key={species}>
            <CatchPicture species={species} />
            <span>{SPECIES[species].name}</span>
            <span>mỗi kg</span>
            <b>{formatMoney(SPECIES[species].pricePerKg)}</b>
          </li>
        ))}
      </ul>
    </div>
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
      {isEmpty && <BuyingPrices />}
      {!isEmpty && (
        <ul>
          {bag.map((item) => (
            <li key={item.id}>
              <CatchPicture species={item.species} />
              <span>
                {SPECIES[item.species].name}
                {item.damaged && <em>gãy râu</em>}
              </span>
              <span>{item.weightKg.toFixed(2).replace('.', ',')} kg</span>
              <b>{formatMoney(priceOf(item))}</b>
            </li>
          ))}
        </ul>
      )}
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
  if (gift) return 'Dụ tôm ra khỏi hang'
  if (effect.clearVision) return 'Nhìn rõ dưới nước'
  if (effect.bagKg) return `Đựng ${effect.bagKg} kg thay vì ${PLAYER.bagKg.toLocaleString('vi-VN')} kg`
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
      <GearPicture id={upgrade.id} />
      {owned && <p className="owned">Đang dùng</p>}
      {!owned && upgrade.gift && (
        <p className="owned">
          Quà ông Tư
          <small>khi có kính và túi</small>
        </p>
      )}
      {!owned && !upgrade.gift && (
        <button className="price" disabled={missing > 0} onClick={() => buyUpgrade(upgrade.id)}>
          {formatMoney(upgrade.price)}
          {missing > 0 && <small>Thiếu {formatMoney(missing)}</small>}
        </button>
      )}
    </li>
  )
}

export function MarketScreen() {
  const money = useGame((state) => state.money)
  const day = useGame((state) => state.day)
  return (
    <main className="screen market">
      <header className="market-head">
        <p className="money" key={money}>
          {formatMoney(money)}
        </p>
        <p className="market-day">Ngày {day}</p>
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

/** Cài đặt đã lưu được nhưng máy dựng hình chưa dùng tới. Nối xong cái nào thì bật cái đó lên. */
const ENGINE_USES = { fov: false, cameraShake: false, bareEyeBlur: false }

function OnOff({ on, toggle }: { on: boolean; toggle: () => void }) {
  return (
    <div className="segments">
      <button aria-pressed={!on} onClick={() => on && toggle()}>Tắt</button>
      <button aria-pressed={on} onClick={() => !on && toggle()}>Bật</button>
    </div>
  )
}

/** Cầm dọc thì cả trang xoay 90 độ, trình duyệt không nhận ra cú kéo ngang nên tự tính theo tọa độ trong thanh. */
function dragFov({ buttons, currentTarget, nativeEvent }: PointerEvent<HTMLInputElement>) {
  if (buttons === 0) return
  const knob = currentTarget.clientHeight
  const ratio = (nativeEvent.offsetX - knob / 2) / (currentTarget.clientWidth - knob)
  setFov(FOV.min + ratio * (FOV.max - FOV.min))
}

function FovSlider() {
  const fov = useGame((state) => state.fov)
  return (
    <label className="setting">
      <span>
        Góc nhìn <output>{fov}°</output>
      </span>
      <input
        type="range"
        min={FOV.min}
        max={FOV.max}
        value={fov}
        onChange={(event) => setFov(event.target.valueAsNumber)}
        onPointerDown={dragFov}
        onPointerMove={dragFov}
      />
    </label>
  )
}

function QuitButton() {
  const hasCatch = useGame((state) => state.bag.length > 0)
  const fee = currentRescueFee()
  const loss = hasCatch ? 'Mất hết hàng trong túi' : 'Bỏ dở lượt lặn'
  return (
    <button className="quit" onClick={backToTitle}>
      Về màn hình chính
      {isMidDive() && (
        <small>
          {loss}
          {fee > 0 && `, trừ ${formatMoney(fee)} tiền cứu`}
        </small>
      )}
    </button>
  )
}

export function PauseScreen() {
  const quality = useGame((state) => state.quality)
  const muted = useGame((state) => state.muted)
  const autoView = useGame((state) => state.autoView)
  const cameraShake = useGame((state) => state.cameraShake)
  const bareEyeBlur = useGame((state) => state.bareEyeBlur)
  const isDayMode = useDay((state) => state.active)
  return (
    <main className="screen pause">
      <div className="pause-main board">
        <h2>Tạm dừng</h2>
        <button className="primary" onClick={enter(resume)}>
          Lặn tiếp
        </button>
        <div className="settings">
          <div className="setting">
            <span>
              Đồ họa
              <small>Đổi khi mở lại trò chơi</small>
            </span>
            <div className="segments">
              {QUALITIES.map(([value, label]) => (
                <button key={value} aria-pressed={quality === value} onClick={() => setQuality(value)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="setting">
            <span>Âm thanh</span>
            <OnOff on={!muted} toggle={toggleMute} />
          </div>
          {ENGINE_USES.fov && <FovSlider />}
          {ENGINE_USES.cameraShake && (
            <div className="setting">
              <span>Rung hình</span>
              <OnOff on={cameraShake} toggle={() => setCameraShake(!cameraShake)} />
            </div>
          )}
          {(ENGINE_USES.bareEyeBlur || isDayMode) && (
            <div className="setting">
              <span>Nhòe rìa khi chưa có kính</span>
              <OnOff on={bareEyeBlur} toggle={() => setBareEyeBlur(!bareEyeBlur)} />
            </div>
          )}
          <div className="setting">
            <span>Tự nhìn gần khi bắt</span>
            <OnOff on={autoView} toggle={toggleAutoView} />
          </div>
        </div>
        <QuitButton />
      </div>
      <Controls />
    </main>
  )
}

export function BlackoutScreen() {
  const isTrial = isTrialBay()
  // có bến thì ngất là được đưa thẳng về bến
  const hasShore = useDay((state) => state.active)
  const leaveText = hasShore ? 'Về bến' : 'Lên thuyền'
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
        {isTrial ? 'Về màn hình chính' : leaveText}
      </button>
    </main>
  )
}
