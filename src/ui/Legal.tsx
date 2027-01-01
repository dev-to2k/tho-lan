import type { MouseEvent } from 'react'
import phudu from '@fontsource-variable/phudu/LICENSE?raw'
import beVietnam from '@fontsource/be-vietnam-pro/LICENSE?raw'
import react from '../../node_modules/react/LICENSE?raw'
import three from '../../node_modules/three/LICENSE?raw'
import './legal.css'
import { t } from '../i18n/i18n.ts'

const LICENSES = [
  ['Font Phudu (OFL 1.1)', phudu],
  ['Font Be Vietnam Pro (OFL 1.1)', beVietnam],
  ['three.js (MIT)', three],
  ['React (MIT)', react],
]

const SOUNDS = ['RandomMind', 'BMacZero', 'rubberduck', 'Enci23']

function openNext(event: MouseEvent<HTMLButtonElement>) {
  const dialog = event.currentTarget.nextElementSibling as HTMLDialogElement
  dialog.showModal()
  dialog.lastElementChild!.scrollTop = 0
}

/** Nút và hộp thoại đi liền nhau, trình duyệt tự lo phím Esc và tiêu điểm. */
export function Legal() {
  return (
    <div className="legal">
      <button onClick={openNext}>{t('Ghi công và quyền riêng tư')}</button>
      <dialog className="sheet" aria-labelledby="legal-title">
        <form method="dialog">
          <h2 id="legal-title">{t('Ghi công và quyền riêng tư')}</h2>
          <button>{t('Đóng')}</button>
        </form>

        <div className="legal-text">
          <h3>{t('Quyền riêng tư')}</h3>
          <p>{t('Game không có tài khoản, không quảng cáo, không dùng cookie.')}</p>
          <p>
            {t('Ván chơi và cài đặt chỉ nằm trong trình duyệt này, không gửi đi đâu. Xóa dữ liệu trang web là mất ván.')}
          </p>
          <p>
            {t('Game gửi cho nhóm làm game vài số liệu không kèm tên hay mã người chơi: lúc mở và rời trang, lần bắt và bán đầu tiên, lúc hết hơi, loại máy, mức đồ họa và lỗi, để biết chỗ cần sửa.')}
          </p>
          <p>{t('Nơi đặt trang web thấy địa chỉ IP của bạn khi trang được tải, như mọi trang web khác.')}</p>

          <h3>{t('Hình ảnh')}</h3>
          <p>
            {t('Đá, cát, gỗ, bầu trời và cá mập dựng từ kho Poly Haven. Dây thừng từ ambientCG. Bàn tay dựng từ mô hình của MakeHuman. Cả ba đều là CC0.')}
          </p>

          <h3>{t('Âm thanh')}</h3>
          <p>{t('Tiếng nước và tiếng xu từ OpenGameArt, của {names}.', { names: SOUNDS.join(', ') })}</p>

          <h3>{t('Chữ và phần mềm')}</h3>
          {LICENSES.map(([name, text]) => (
            <details key={name}>
              <summary>{name}</summary>
              <pre>{text}</pre>
            </details>
          ))}
        </div>
      </dialog>
    </div>
  )
}
