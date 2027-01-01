import type { ChapterId } from '../../game/career/types.ts'
import { buyTreasure, treasureOffer, useCareer } from '../../game/career/career.ts'
import { CHAPTERS, TREASURES } from '../../game/career/rules.ts'
import { useGame } from '../../game/store.ts'
import { TreasurePicture } from '../pictures.tsx'
import { ShelfItem } from './ShelfItem.tsx'
import { t } from '../../i18n/i18n.ts'

/** Món đã có hình trong public/assets/ui/treasure. Thêm hình xong thì thêm ID vào đây để món lên kệ. */
const DRAWN = [
  'dm_thuoc_do_tom',
  'dm_dep_lao',
  'dm_thung_xop_ro_nhua',
  'dm_ao_thun',
  'dm_xe_dap_cu',
  'dm_quat_may',
  'dm_dao_lan',
  'dm_dien_thoai',
  'dm_xe_may_cu',
  'dm_xe_ba_gac_may',
  'dm_dong_ho_lan',
  'dm_tau_ca_danh_bat_xa_bo',
  'dm_bo_vest_may_do',
  'dm_tau_luoi_vo_thep',
  'dm_dong_ho_lan_vang',
  'dm_ho_ca_dai_duong',
  'dm_tuong_tom_hum_vang',
  'dm_sieu_du_thuyen_110_m',
]
const SHELF = TREASURES.filter(({ id }) => DRAWN.includes(id))

const rankOf = (chapter: ChapterId) => CHAPTERS.findIndex(({ id }) => id === chapter)

/** Món của chặng này và chặng kế đứng trước, món đã sắm dồn về cuối làm bộ sưu tập. */
export function TreasureTab() {
  const chapter = useCareer((state) => state.chapter)
  const owned = useCareer((state) => state.treasures)
  useGame((state) => state.money)
  const forSale = SHELF.filter((item) => !owned.includes(item.id) && rankOf(item.chapter) <= rankOf(chapter) + 1)
  const collected = SHELF.filter(({ id }) => owned.includes(id))
  return (
    <ul className="rack treasures">
      {[...forSale, ...collected].map(({ id, name, line }) => (
        <ShelfItem
          key={id}
          name={t(name)}
          picture={<TreasurePicture key={id} id={id} />}
          offer={treasureOffer(id)}
          ownedText={t('Đã có')}
          onBuy={() => buyTreasure(id)}
        >
          <p>{t(line)}</p>
        </ShelfItem>
      ))}
    </ul>
  )
}
