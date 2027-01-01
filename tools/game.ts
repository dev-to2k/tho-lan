#!/usr/bin/env node
// Lệnh lái game cho mọi đội: node tools/game.ts help
// Gửi lệnh tới trình duyệt đang mở sẵn trên máy này, chưa có thì mở rồi gửi.
import { spawn } from 'node:child_process'
import { openSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { LOG_PATH, SOCKET_PATH } from './game/address.ts'
import { helpText } from './game/commands.ts'

/** Trả về rỗng khi chưa có trình duyệt nào đang chờ, hoặc nó vừa tắt. */
function send(words: string[]) {
  return new Promise<string>((done, fail) => {
    const socket = connect(SOCKET_PATH)
    let reply = ''
    socket.on('connect', () => socket.write(JSON.stringify(words) + '\n'))
    socket.on('data', (chunk) => (reply += chunk))
    socket.on('end', () => done(reply))
    socket.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT' || error.code === 'ECONNREFUSED') done('')
      else fail(error)
    })
  })
}

function startBrowser() {
  const log = openSync(LOG_PATH, 'a')
  const server = spawn(process.execPath, [join(import.meta.dirname, 'game/server.ts')], { detached: true, stdio: ['ignore', log, log] })
  server.unref()
}

const words = process.argv.slice(2)
if (words.length === 0 || words[0] === 'help') {
  console.log(helpText())
  process.exit()
}
let reply = await send(words)
if (!reply && words[0] === 'close') reply = '{"closed":true}'
if (!reply) startBrowser()
for (let tries = 0; tries < 100 && !reply; tries++) {
  await new Promise((next) => setTimeout(next, 50))
  reply = await send(words)
}
if (!reply) {
  console.log(JSON.stringify({ error: `không mở được trình duyệt, xem ${LOG_PATH}` }))
  process.exit(1)
}
console.log(reply.trim())
process.exitCode = 'error' in JSON.parse(reply) ? 1 : 0
