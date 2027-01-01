import type { CareerZone, Offer } from '../../game/career/types.ts'
import { initAudio } from '../../audio/audio.ts'
import { nextRepeatMult, sail, useCareer, zoneOffer } from '../../game/career/career.ts'
import { ZONE_NAMES } from '../../game/career/rules.ts'
import { getDay } from '../../game/day.ts'
import { backToShore } from '../../game/dayActions.ts'
import { useGame } from '../../game/store.ts'
import { requestLook } from '../../input/input.ts'
import { setUi, useUi } from '../uiState.ts'
import { formatShortMoney } from './money.ts'
import { t } from '../../i18n/i18n.ts'

const ZONES = Object.keys(ZONE_NAMES) as CareerZone[]

/** Ghi chú dưới tên vùng. */
function zoneNote(offer: Offer, repeat: number) {
  if (offer.kind === 'locked') return offer.reason
  if (offer.kind === 'poor') return t('Thiếu {money}', { money: formatShortMoney(offer.missing) })
  const cost = offer.kind === 'ready' && offer.price > 0 ? t('Phí {money}', { money: formatShortMoney(offer.price) }) : t('Miễn phí')
  return repeat < 1 ? t('Khách ngán, {cost}', { cost: cost.toLowerCase() }) : cost
}

/** Phải chạy ngay trong thao tác bấm: trình duyệt chỉ cho mở tiếng và khóa chuột lúc đó. */
function setOff(zone: CareerZone) {
  initAudio()
  if (!sail(zone)) return
  setUi({ lastSale: null, toast: null })
  requestLook()
}

/** Bản có bến: rời vựa rồi đi bộ tiếp, chọn việc ở bảng. */
function LeaveBar() {
  const leave = () => {
    setUi({ lastSale: null })
    backToShore()
    void requestLook()
  }
  return (
    <footer className="sail">
      <button className="primary go" onClick={leave}>
        Rời vựa, ra bến
      </button>
    </footer>
  )
}

export function SailBar() {
  return getDay().active ? <LeaveBar /> : <ZoneBar />
}

function ZoneBar() {
  // zoneOffer đọc thẳng hai store, nên phải theo dõi cả hai để vẽ lại.
  useCareer((state) => state)
  useGame((state) => state)
  const chosen = useUi((state) => state.shoreZone)
  const zone = zoneOffer(chosen).kind === 'ready' ? chosen : 'zone_reef'
  const repeat = nextRepeatMult(zone)
  return (
    <footer className="sail">
      {repeat < 1 && (
        <p className="bored">
          {t('Khách ngán hàng {zone}: tiền làm ăn còn {percent}%', { zone: t(ZONE_NAMES[zone]), percent: Math.round(repeat * 100) })}
        </p>
      )}
      <div className="zones" role="group" aria-label={t('Chọn vùng lặn')}>
        {ZONES.map((id) => {
          const offer = zoneOffer(id)
          return (
            <button key={id} disabled={offer.kind !== 'ready'} aria-pressed={id === zone} onClick={() => setUi({ shoreZone: id })}>
              {t(ZONE_NAMES[id])}
              <small>{zoneNote(offer, nextRepeatMult(id))}</small>
            </button>
          )
        })}
      </div>
      <button className="primary go" onClick={() => setOff(zone)}>
        {t('Ngày mới, xuống nước')}
      </button>
    </footer>
  )
}
