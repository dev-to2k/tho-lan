// Mỗi bản sao của repo có một trình duyệt riêng, để hai đội làm chung máy không lái nhầm bản của nhau.
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const key = createHash('sha1').update(import.meta.dirname).digest('hex').slice(0, 8)
export const SOCKET_PATH = join(tmpdir(), `game-${key}.sock`)
export const LOG_PATH = join(tmpdir(), `game-${key}.log`)
