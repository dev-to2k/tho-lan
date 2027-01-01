import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { buildPhoneAssets } from './tools/phone/build.ts'

// base tương đối để chạy được ở bất kỳ đường dẫn nào
export default defineConfig({
  base: './',
  plugins: [react(), { name: 'phone-assets', config: buildPhoneAssets }],
  build: { chunkSizeWarningLimit: 1500, assetsDir: 'code', rolldownOptions: { output: { entryFileNames: 'code/game.js', chunkFileNames: 'code/[name].js', assetFileNames: 'code/[name][extname]' } } },
})
