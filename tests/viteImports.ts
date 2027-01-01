// Import file này trước, rồi dùng await import() để nạp được mã của game trong Node.
import { registerHooks } from 'node:module'

// Mã của game viết cho Vite: import không đuôi, đọc thẳng .json, và hỏi trình duyệt ngay lúc nạp
registerHooks({
  resolve(path, context, next) {
    try {
      return next(path, context)
    } catch (error) {
      if (!path.startsWith('.')) throw error
      return next(`${path}.ts`, context)
    }
  },
  load: (url, context, next) => next(url, url.endsWith('.json') ? { ...context, importAttributes: { type: 'json' } } : context),
})
Object.assign(globalThis, { window: globalThis, matchMedia: () => ({ matches: false }), location: { hash: '', search: '' } })
