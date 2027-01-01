import base from './vite.config'
// Máy chủ chụp hình: không tự tải lại khi người khác sửa file
export default { ...base, server: { hmr: false, ws: false as const }, cacheDir: 'node_modules/.vite-shot' }
