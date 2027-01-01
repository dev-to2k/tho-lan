// Trang chụp thử cảnh, không có UI
import { Game } from './engine/game'
import { setState } from './game/store'
import type { Quality, ZoneId } from './game/types'
import { installQa } from './qa'

const params = new URLSearchParams(location.search)
const quality = (params.get('quality') ?? 'medium') as Quality
const zone = (params.get('zone') ?? 'zone_reef') as ZoneId
setState({ quality, zone })
const game = await Game.create(document.querySelector<HTMLCanvasElement>('#scene')!, quality, zone)
installQa(game)
Object.assign(window, { __ready: true })
