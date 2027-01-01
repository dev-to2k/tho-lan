// Giữ một trình duyệt mở sẵn, nhận từng lệnh một qua socket của máy. Nửa giờ không ai gọi thì tự tắt.
import { rmSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import { closeAll } from '../../tests/e2e/browser.ts'
import { SOCKET_PATH } from './address.ts'
import { run } from './commands.ts'

const IDLE_MS = 30 * 60_000

async function quit() {
  rmSync(SOCKET_PATH, { force: true })
  await closeAll()
  process.exit()
}

let idle = setTimeout(quit, IDLE_MS)
let queue = Promise.resolve()

async function answer(socket: Socket, words: string[]) {
  const reply = await run(words).catch((error: Error) => ({ error: error.message.split('\n')[0] }))
  socket.end(JSON.stringify(reply))
  if (words[0] === 'close') await quit()
}

const server = createServer((socket) => {
  socket.on('error', () => {})
  socket.once('data', (line) => {
    clearTimeout(idle)
    idle = setTimeout(quit, IDLE_MS)
    queue = queue.then(() => answer(socket, JSON.parse(String(line))))
  })
})
// tới được đây nghĩa là không ai nghe ở địa chỉ này, file cũ là của lần tắt đột ngột
rmSync(SOCKET_PATH, { force: true })
server.listen(SOCKET_PATH)
