// Nhận số liệu và lỗi từ game. Không ghi IP, không ghi trình duyệt, không có mã người chơi.
const EVENTS = ['mo_trang', 'mo_game', 'roi_trang', 'bat_con_dau', 'ban_lan_dau', 'het_hoi', 'hieu_nang', 'loi']
const MAX_BYTES = 2000

const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : '')

async function record(request, env) {
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  if (request.headers.get('origin') !== new URL(request.url).origin) return new Response(null, { status: 403 })
  const body = await request.text()
  if (body.length > MAX_BYTES) return new Response(null, { status: 413 })
  let data
  try {
    data = JSON.parse(body)
  } catch {
    return new Response(null, { status: 400 })
  }
  if (!EVENTS.includes(data?.event)) return new Response(null, { status: 400 })
  env.SO_LIEU?.writeDataPoint({
    indexes: [data.event],
    blobs: [data.event, text(data.version, 40), text(data.device, 10), text(data.quality, 10), text(data.detail, 1000)],
    doubles: [Number.isFinite(data.value) ? data.value : 0],
  })
  return new Response(null, { status: 204 })
}

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname === '/api/su-kien') return record(request, env)
    return new Response(null, { status: 404 })
  },
}
