// Plugin Vite: game viết `import ... from 'three'` nhưng chạy bằng engine riêng. Trong vite.config:
//   plugins: [react(), process.env.ENGINE === 'rieng' && threeCompat()]
import { fileURLToPath } from 'node:url';

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

/** compress (hoặc biến môi trường NEN=1): nén hình trên card, đỡ bộ nhớ 4 đến 8 lần, hình lệch rất nhẹ. */
export function threeCompat({ compress = process.env.NEN === '1' } = {}) {
  let names, rendererNames, root, isBuild; // mọi tên engine có; mọi thuộc tính và hàm của WebGLRenderer
  return {
    name: 'three-compat',
    enforce: 'post', // đọc code sau khi bỏ kiểu TypeScript, tên chỉ dùng làm kiểu thì không tính
    config: () => ({
      define: { 'globalThis.ENGINE_COMPRESS': JSON.stringify(compress) },
      resolve: {
        alias: [
          { find: /^three$/, replacement: here('./index.js') },
          { find: /^three\/addons\/(?:.+\/)?([^/]+)$/, replacement: `${here('./addons')}/$1` },
        ],
      },
    }),
    configResolved(config) { ({ root } = config); isBuild = config.command === 'build'; },
    async buildStart() {
      if (isBuild) await checkClasses(root, (text) => this.error(text));
      const engine = await import('./index.js'), { WebGLRenderer } = engine;
      names = new Set(Object.keys(engine));
      const fields = [...WebGLRenderer.toString().matchAll(/\bthis\.(\w+) = /g)].map((m) => m[1]);
      rendererNames = new Set([...Object.getOwnPropertyNames(WebGLRenderer.prototype), ...fields]);
    },
    /** THREE.Tên hay renderer.hàm chưa có thì dừng ngay, kẻo tới lúc chạy mới lộ. */
    transform(code, id) {
      if (id.includes('node_modules') || id.includes('three-compat') || id.startsWith(here('../src/'))) return; // chỉ soi mã game
      const stop = (missing) => { if (missing.length) this.error(`Engine riêng chưa có: ${missing.join(', ')} (trong ${id})`); };
      stop(rendererUses(code).filter((name) => !rendererNames.has(name)).map((name) => `renderer.${name}`));
      const space = /import\s*\*\s*as\s+(\w+)\s+from\s*["'][^"']*\bthree\b[^"']*["']/.exec(code)?.[1];
      if (!space) return;
      const used = [...code.matchAll(new RegExp(`\\b${space}\\.(\\w+)`, 'g'))].map((m) => m[1]);
      stop([...new Set(used)].filter((name) => !names.has(name)));
    },
  };
}

/** Soát cả hàm nằm trong lớp bằng TypeScript của game, khoảng một giây. Game không có TypeScript 7 thì chỉ còn phép soi tên ở dưới. */
async function checkClasses(root, stop) {
  let result;
  try { result = await (await import('./check.mjs')).check(root); } catch (error) { console.warn(`three-compat: không soát được hàm trong lớp (${error.message})`); return; }
  if (result.missing.length) stop(`Engine riêng chưa có:\n${result.missing.map(({ name, at }) => `  ${name}  ${at.join('  ')}`).join('\n')}`);
}

/** Những gì mã game lấy từ renderer: renderer.x, renderer?.x, { x } = renderer, và biến gán từ new WebGLRenderer. */
export function rendererUses(code) {
  const variables = [...code.matchAll(/(\w+)\s*=\s*new\s+(?:\w+\.)?WebGLRenderer\b/g)].map((m) => m[1]);
  const any = [...new Set(['renderer', ...variables])].join('|');
  const direct = [...code.matchAll(new RegExp(`\\b(?:${any})\\s*\\??\\.\\s*(\\w+)`, 'g'))].map((m) => m[1]);
  const picked = [...code.matchAll(new RegExp(`\\{([^{}]*)\\}\\s*=\\s*(?:\\w+\\.)*(?:${any})\\s*[;,\\n]`, 'g'))]
    .flatMap((m) => m[1].split(',').map((part) => part.trim().split(/[\s:=]/)[0]).filter(Boolean));
  return [...new Set([...direct, ...picked])];
}
