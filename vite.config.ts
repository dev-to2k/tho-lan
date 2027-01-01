import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { buildPhoneAssets, replaceDesktopAssets } from './tools/assets/shrink.ts'
import { threeCompat } from './engine/three-compat/vite.js'

// ENGINE=rieng npm run build: chạy bằng engine riêng. Không đặt thì như cũ: three.js.
const ownEngine = process.env.ENGINE === 'rieng'

// Cloudflare build: bản cho người chơi, không có cửa kiểm thử, có gửi số liệu kèm tên bản
const onCloudflare = process.env.WORKERS_CI === '1'
if (onCloudflare) process.env.VITE_PHIEN_BAN = `${process.env.WORKERS_CI_BRANCH}-${process.env.WORKERS_CI_COMMIT_SHA?.slice(0, 7)}`

// base tương đối để chạy được ở bất kỳ đường dẫn nào
export default defineConfig({
  base: './',
  // src/rust/drive.ts hỏi để biết engine có vẽ thẳng được danh sách của Rust không
  define: { 'globalThis.OWN_ENGINE': JSON.stringify(ownEngine) },
  mode: onCloudflare ? 'site' : undefined,
  plugins: [react(), ownEngine && threeCompat(), { name: 'phone-assets', config: buildPhoneAssets }, { name: 'desktop-assets', apply: 'build', closeBundle: replaceDesktopAssets }],
  // tên file có mã băm: trình duyệt không thể ghép file cũ còn giữ với file mới
  build: { chunkSizeWarningLimit: 1500, assetsDir: 'code', rolldownOptions: { output: { entryFileNames: 'code/game-[hash].js', chunkFileNames: 'code/[name]-[hash].js', assetFileNames: 'code/[name]-[hash][extname]' } } },
})
