import type { Quality } from '../../game/types'
import type { Site } from '../terrain'
import type { WallPart } from './part'

export async function createDens(_site: Site, _quality: Quality): Promise<WallPart> {
  return { cells: [], objects: [], obstacles: [] }
}
