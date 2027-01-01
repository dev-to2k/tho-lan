const ms = (seconds: number) => (seconds * 1000).toFixed(1).replace('.', ',')

/** Một dòng số đo đủ để chụp màn hình gửi đội làm game. seconds là độ dài từng khung trong lúc chơi */
export function describeFrames(seconds: number[], width: number, height: number, triangles: number) {
  if (seconds.length < 30) return ''
  const sorted = [...seconds].sort((a, b) => a - b)
  const typical = sorted[sorted.length >> 1]
  const slow = sorted[Math.floor(sorted.length * 0.95)]
  return `Máy này: ${ms(typical)} ms mỗi khung (${Math.round(1 / typical)} hình/giây), lúc chậm ${ms(slow)} ms, nét ${width}x${height}, ${Math.round(triangles / 1000)} nghìn tam giác`
}
