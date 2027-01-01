export interface Snapshot {
  at: number[]
  stats: object
  picture: Buffer
}

/** So hai ảnh cùng cỡ ngay trong trình duyệt, khỏi cần thư viện ảnh. */
export async function comparePictures(context: any, before: Buffer, after: Buffer) {
  const page = await context.newPage()
  const result = await page.evaluate(
    async (sources: string[]) => {
      const load = async (source: string) => {
        const image = new Image()
        image.src = `data:image/png;base64,${source}`
        await image.decode()
        return image
      }
      const [left, right] = await Promise.all(sources.map(load))
      const canvas = Object.assign(document.createElement('canvas'), { width: left.width + right.width, height: Math.max(left.height, right.height) })
      const pen = canvas.getContext('2d')!
      pen.drawImage(left, 0, 0)
      pen.drawImage(right, left.width, 0)
      const a = pen.getImageData(0, 0, left.width, left.height).data
      const b = pen.getImageData(left.width, 0, left.width, left.height).data
      let changed = 0
      for (let i = 0; i < a.length; i += 4) {
        if ([0, 1, 2].some((channel) => Math.abs(a[i + channel] - b[i + channel]) > 12)) changed++
      }
      return { changedPercent: Math.round((changed * 40_000) / a.length) / 100, picture: canvas.toDataURL('image/png').split(',')[1] }
    },
    [before.toString('base64'), after.toString('base64')],
  )
  await page.close()
  return { changedPercent: result.changedPercent as number, sideBySide: Buffer.from(result.picture, 'base64') }
}
