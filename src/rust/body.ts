import { decode } from './decode'
import { BodyPhysics } from './physics'
import wasmUrl from './physics.wasm?url&inline'

/** null: máy không chạy được WebAssembly, người chơi bơi theo cách tính cũ trong player.ts */
export async function loadBody() {
  try {
    return await BodyPhysics.load(decode(wasmUrl))
  } catch (error) {
    console.warn('Không nạp được vật lý viết bằng Rust, dùng cách bơi cũ', error)
    return null
  }
}
