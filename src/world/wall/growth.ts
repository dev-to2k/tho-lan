import type { Quality } from '../../game/types'
import type { Site } from '../terrain'
import type { WallPart } from './part'

/** cliff là lớp đá đã đặt xong, để san hô bám lên mặt đá */
export async function createGrowth(_site: Site, _quality: Quality, _cliff: WallPart): Promise<WallPart> {
  return { cells: [], objects: [], obstacles: [] }
}
