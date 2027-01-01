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
import { isDayMode, switchDayMode } from '../game/mode.ts'
import { enterLandscape } from '../input/landscape.ts'
import { Legal } from './Legal.tsx'
import { CatchPicture, GearPicture } from './pictures.tsx'
import { setUi, useUi } from './uiState.ts'
import { formatNumber, lang, locale, setLang, t } from '../i18n/i18n.ts'

/** Mọi nút vào game đều là thao tác của người chơi: mở tiếng và khóa chuột tại đây. */
function enter(action: () => void) {
  return () => {
    initAudio()
    void enterLandscape()
    action()
    setUi({ confirmingNewGame: false, lastSale: null, toast: null })
    requestLook()
  }
}

const KEYS = [
  ['W A S D', t('Bơi theo hướng nhìn')],
  ['Space / C', t('Nổi lên / lặn xuống')],
  [t('Chuột trái, E'), t('Bắt, lên thuyền')],
  [t('Chuột phải'), t('Giữ để bơi nhẹ, áp sát')],
  ['Q', t('Chọc que dụ tôm')],
  ['Shift', t('Bơi nhanh, tốn hơi')],
  ['F', t('Đèn')],
  ['V', t('Đổi góc nhìn')],
  ['P', t('Tạm dừng')],
]

const GESTURES = [
  [t('Nửa trái'), t('Kéo để bơi, kéo nhẹ để áp sát')],
  [t('Nửa phải'), t('Vuốt để nhìn quanh')],
  [t('Nút lớn'), t('Bắt hoặc chọc que')],
  [t('Mũi tên'), t('Nổi lên, lặn xuống')],
]

function Controls() {
  const isWading = useDay((state) => state.active && state.plan.go === 'wade')
  const row = ([key, text]: string[]) => (
    <div key={key}>
      <dt>{key}</dt>
      <dd>{isWading && text === t('Bắt, lên thuyền') ? t('Bắt, lội về bờ') : text}</dd>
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
        {t('Đang ra khơi')} <b>{percent}%</b>
      </p>
      <div className="loading-bar" role="progressbar" aria-valuenow={percent}>
        <i style={{ clipPath: `inset(-20px ${100 - percent}% -20px -20px)` }} />
      </div>
    </main>
  )
}

/** Ở bản chơi nhanh, nút chính là nút dẫn sang ngày đầu */
const mainButton = isDayMode ? 'primary' : undefined

function NewGameButton({ hasSave }: { hasSave: boolean }) {
  const confirming = useUi((state) => state.confirmingNewGame)
  if (!hasSave) return <button className={mainButton} onClick={enter(newGame)}>{t('Bắt đầu')}</button>
  if (!confirming) return <button onClick={() => setUi({ confirmingNewGame: true })}>{t('Ván mới')}</button>
  // Nút giữ nằm đúng chỗ nút Ván mới, bấm đúp không xóa nhầm ván
  return (
    <>
      <button onClick={() => setUi({ confirmingNewGame: false })}>{t('Giữ ván cũ')}</button>
      <button className="danger" onClick={enter(newGame)}>{t('Xóa ván cũ và chơi lại')}</button>
    </>
  )
}

export function TitleScreen() {
  const saved = readSave()
  return (
    <main className="screen title">
      <Sign>
        <p className="tagline">
          <span>{t('Hôm qua còn vác tôm thuê.')}</span>
          <span>{t('Hôm nay hai bàn tay trắng, tự xuống nước.')}</span>
        </p>
      </Sign>
      <div className="title-menu">
        <nav>
          {!isDayMode && (
            <button className="primary" onClick={switchDayMode}>
              {t('Chơi ngày đầu')}
              <small>{t('Từ bến cá, hai bàn tay trắng')}</small>
            </button>
          )}
          {saved && (
            <button className={mainButton} onClick={enter(continueGame)}>
              {saved.diving ? t('Tiếp tục lặn') : t('Chơi tiếp')}
              <small>
                {t('Ngày {day}', { day: saved.day })}, {formatMoney(saved.money)}
              </small>
            </button>
          )}
          <NewGameButton hasSave={saved !== null} />
          {isDayMode && (
            <button onClick={switchDayMode}>
              {t('Bản chơi nhanh')}
              <small>{t('Xuống nước ngay')}</small>
            </button>
          )}
          <button onClick={enter(startBay)}>
            {t('Thử Vịnh Sương')}
            <small>{t('Nước lạnh, cua hoàng đế')}</small>
          </button>
        </nav>
        {!canSave() && <p className="note">{t('Trình duyệt này không cho lưu, tắt trang là mất ván chơi.')}</p>}
        <button className="lang" onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}>{lang === 'vi' ? 'English' : 'Tiếng Việt'}</button>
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
      <h3>{t('Chị Ba Ngân thu mua')}</h3>
      <ul>
        {BUYING.map((species) => (
          <li key={species}>
            <CatchPicture species={species} />
            <span>{t(SPECIES[species].name)}</span>
            <span>{t('mỗi kg')}</span>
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
        <h2>{t('Phiếu cân')}</h2>
        <span>{isEmpty ? t('Vựa chị Ba Ngân') : t('{count} con, {kg} kg', { count: bag.length, kg: formatKg(bagWeight(bag)) })}</span>
      </header>
      {isEmpty && lastSale === null && <p className="receipt-empty">{t('Túi đang trống. Xuống nước kiếm vài con đã.')}</p>}
      {isEmpty && lastSale !== null && (
        <p className="stamp">
          {t('Đã bán')}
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
                {t(SPECIES[item.species].name)}
                {item.damaged && <em>{t('gãy râu')}</em>}
              </span>
              <span>{formatNumber(item.weightKg, 2)} kg</span>
              <b>{formatMoney(priceOf(item))}</b>
            </li>
          ))}
        </ul>
      )}
      {saleMult < 1 && !isEmpty && <p className="receipt-note">{t('Ngất dưới nước: mất nửa tiền hàng.')}</p>}
      {!isEmpty && (
        <button className="sell" onClick={sellAll}>
          {t('Bán hết')} <strong>{formatMoney(saleAmount())}</strong>
        </button>
      )}
    </section>
  )
}

function describeUpgrade({ effect, gift }: (typeof UPGRADES)[number]) {
  if (gift) return t('Dụ tôm ra khỏi hang')
  if (effect.clearVision) return t('Nhìn rõ dưới nước')
  if (effect.bagKg) return t('Đựng {kg} kg thay vì {old} kg', { kg: effect.bagKg, old: PLAYER.bagKg.toLocaleString(locale) })
  return t('Bơi nhanh hơn {percent}%', { percent: Math.round(((effect.swimSpeed ?? 0) / PLAYER.swimSpeed - 1) * 100) })
}

function UpgradeRow({ upgrade }: { upgrade: (typeof UPGRADES)[number] }) {
  const money = useGame((state) => state.money)
  const owned = useGame((state) => state.upgrades.includes(upgrade.id))
  const missing = upgrade.price - money
  return (
    <li>
      <div>
        <h3>{t(upgrade.name)}</h3>
        <p>{describeUpgrade(upgrade)}</p>
      </div>
      <GearPicture id={upgrade.id} />
      {owned && <p className="owned">{t('Đang dùng')}</p>}
      {!owned && upgrade.gift && (
        <p className="owned">
          {t('Quà ông Tư')}
          <small>{t('khi có kính và túi')}</small>
        </p>
      )}
      {!owned && !upgrade.gift && (
        <button className="price" disabled={missing > 0} onClick={() => buyUpgrade(upgrade.id)}>
          {formatMoney(upgrade.price)}
          <small>{missing > 0 ? t('Thiếu {money}', { money: formatMoney(missing) }) : t('Mua')}</small>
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
        <p className="market-day">{t('Ngày {day}', { day })}</p>
      </header>
      <Receipt />
      <section className="shop">
        <h2>{t('Đồ nghề')}</h2>
        <ul>
          {UPGRADES.map((upgrade) => (
            <UpgradeRow key={upgrade.id} upgrade={upgrade} />
          ))}
        </ul>
      </section>
      <footer>
        <button className="primary" onClick={enter(newDay)}>
          {t('Ngày mới, xuống nước')}
        </button>
      </footer>
    </main>
  )
}

const QUALITIES: [Quality, string][] = [
  ['low', t('Nhẹ')],
  ['medium', t('Vừa')],
  ['high', t('Đẹp')],
]

/** Cài đặt đã lưu được nhưng máy dựng hình chưa dùng tới. Nối xong cái nào thì bật cái đó lên. */
const ENGINE_USES = { fov: true, cameraShake: true, bareEyeBlur: true }

function OnOff({ on, toggle }: { on: boolean; toggle: () => void }) {
  return (
    <div className="segments">
      <button aria-pressed={!on} onClick={() => on && toggle()}>{t('Tắt')}</button>
      <button aria-pressed={on} onClick={() => !on && toggle()}>{t('Bật')}</button>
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
        {t('Góc nhìn')} <output>{fov}°</output>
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
  return (
    <button className="quit" onClick={backToTitle}>
      {t('Về màn hình chính')}
      {isMidDive() && <small>{t('Lần sau vào lặn tiếp từ đây')}</small>}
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
  const frameReport = useUi((state) => state.frameReport)
  return (
    <main className="screen pause">
      <div className="pause-main board">
        <h2>{t('Tạm dừng')}</h2>
        <button className="primary" onClick={enter(resume)}>
          {t('Lặn tiếp')}
        </button>
        <div className="settings">
          <div className="setting">
            <span>{t('Đồ họa')}</span>
            <div className="segments">
              {QUALITIES.map(([value, label]) => (
                <button key={value} aria-pressed={quality === value} onClick={() => setQuality(value)}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="setting">
            <span>{t('Âm thanh')}</span>
            <OnOff on={!muted} toggle={toggleMute} />
          </div>
          {ENGINE_USES.fov && <FovSlider />}
          {ENGINE_USES.cameraShake && (
            <div className="setting">
              <span>{t('Rung hình')}</span>
              <OnOff on={cameraShake} toggle={() => setCameraShake(!cameraShake)} />
            </div>
          )}
          {(ENGINE_USES.bareEyeBlur || isDayMode) && (
            <div className="setting">
              <span>{t('Nhòe rìa khi chưa có kính')}</span>
              <OnOff on={bareEyeBlur} toggle={() => setBareEyeBlur(!bareEyeBlur)} />
            </div>
          )}
          <div className="setting">
            <span>{t('Tự nhìn gần khi bắt')}</span>
            <OnOff on={autoView} toggle={toggleAutoView} />
          </div>
        </div>
        {frameReport && <small className="frame-report">{frameReport}</small>}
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
  const leaveText = hasShore ? t('Về bến') : t('Lên thuyền')
  const fee = currentRescueFee()
  const blackoutText = fee > 0
    ? t('Ông Tư kéo bạn lên kịp. Hàng còn đủ, nhưng chỉ bán được nửa giá và mất {money} tiền cứu.', { money: formatMoney(fee) })
    : t('Ông Tư kéo bạn lên kịp. Hàng còn đủ, nhưng chỉ bán được nửa giá. Lần này Ông Tư không lấy tiền cứu.')
  return (
    <main className="screen blackout">
      <h2>{t('Bạn ngất vì hết hơi')}</h2>
      {!isTrial && (
        <p>{blackoutText}</p>
      )}
      {isTrial && <p>{t('Nước lạnh và sâu ngốn hơi nhanh lắm. Lần sau nổi lên sớm hơn nhé.')}</p>}
      <button className="primary" onClick={finishDive}>
        {isTrial ? t('Về màn hình chính') : leaveText}
      </button>
    </main>
  )
}
