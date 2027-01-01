// Soát trước những gì game gọi ở three.js mà cầu nối chưa có, kể cả hàm nằm trong lớp (mesh.raycast, box.distanceToPoint...).
//   node engine/three-compat/check.mjs [thư-mục-game]
// Kiểu lấy từ TypeScript và @types/three có sẵn của game, nên biết đúng biến nào thuộc lớp nào. Thiếu thì in file:dòng và thoát mã 1.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const LOOSE = /\b(\w+)\b/g;

/** Mọi tên một lớp của cầu nối có: hàm, getter, trường. Dựng thử được thì soi vật thật, không thì đọc mã constructor. */
function namesOf(type) {
  const names = new Set();
  for (let k = type; typeof k === 'function' && k !== Function.prototype; k = Object.getPrototypeOf(k)) {
    Object.getOwnPropertyNames(k.prototype ?? {}).forEach((name) => names.add(name));
    for (const name of Object.getOwnPropertyNames(k)) if (!['length', 'name', 'prototype'].includes(name)) names.add(name); // hàm gọi thẳng từ lớp
    const source = k.toString();
    for (const [, name] of source.matchAll(/\bthis\.(\w+)\s*(?:\?\?)?=(?!=)/g)) names.add(name);
    for (const [, name] of source.matchAll(/^ {2}(\w+)\s*=(?!=)/gm)) names.add(name);
    for (const [, fields] of source.matchAll(/Object\.assign\(this,\s*\{([^}]*)\}/g)) for (const [, name] of fields.matchAll(LOOSE)) names.add(name);
  }
  try { for (const name in new type()) names.add(name); } catch { /* lớp cần tham số: đã đọc mã ở trên */ }
  return names;
}

/** Trả { files, uses, missing: [{ name, at }] }. */
export async function check(game) {
  const need = createRequire(path.join(game, 'package.json')), load = (name) => import(pathToFileURL(need.resolve(name)));
  const [{ API }, { SyntaxKind }, { readFileSync, readdirSync }] = await Promise.all([load('typescript/sync'), load('typescript/ast'), import('node:fs')]);
  const fakeDocument = !globalThis.document;
  if (fakeDocument) globalThis.document = { createElement: () => ({ getContext: () => null }) };
  const here = path.dirname(fileURLToPath(import.meta.url)), compat = await import('./index.js');
  const text = readdirSync(here, { recursive: true }).filter((f) => f.endsWith('.js') && f !== 'vite.js').map((f) => readFileSync(path.join(here, f), 'utf8')).join('\n') + readFileSync(path.join(here, '../src/shaders/mesh.js'), 'utf8');
  const words = new Set(text.match(/\b\w+\b/g)), known = new Map();
  const has = (owner, name) => {
    const type = compat[owner];
    if (type === undefined) return words.has(name); // kiểu chỉ có trên giấy (GLTF, Intersection): chỉ biết cầu nối có nhắc tới tên đó không
    if (typeof type !== 'function') return name in type;
    if (!known.has(owner)) known.set(owner, namesOf(type));
    return known.get(owner).has(name);
  };

  const api = new API({ cwd: game }), missing = new Map();
  let files = 0, uses = 0;
  try {
    const config = path.join(game, 'tsconfig.app.json'), snapshot = api.createSnapshot({ openProjects: [config] });
    const { program, checker } = snapshot.getConfiguredProject(config);
    for (const file of program.getRootFileNames().filter((f) => /\.tsx?$/.test(f) && !/\.(test|d)\.ts$/.test(f))) {
      files++;
      const source = program.getSourceFile(file), found = [], picked = [];
      const visit = (node) => {
        if (node.kind === SyntaxKind.PropertyAccessExpression) found.push(node.name);
        else if (node.kind === SyntaxKind.ObjectBindingPattern) picked.push(node);
        node.forEachChild(visit);
      };
      visit(source);
      const add = (key, node) => {
        const line = source.text.slice(0, typeof node === 'number' ? node : node.getStart(source)).split('\n').length;
        missing.set(key, [...(missing.get(key) ?? []), `${path.relative(game, file)}:${line}`]);
      };
      // mã shader chèn vào mốc không có thì String.replace bỏ qua mà không báo gì
      for (const { 1: mark, index } of source.text.matchAll(/#include <(\w+)>/g)) if (!words.has(mark)) add(`mốc shader ${mark}`, index);
      const report = (symbol, name, node, type) => {
        const declaration = symbol?.declarations[0];
        if (!declaration?.path.includes('@types/three/')) return;
        const parent = symbol.getParent();
        // hàm gom trong một object như MathUtils được khai lẻ ở tầng tệp, tên nhóm đọc từ chính mã game
        const group = /^THREE\.(\w+)$/.exec(node.parent.expression?.getText(source) ?? '')?.[1];
        const owner = group && typeof compat[group] === 'object' ? group : parent?.name;
        if (!owner || /^["']|^__|[\\/]/.test(owner)) return;
        uses++;
        if (has(owner, name)) return;
        // kiểu khai ở lớp cha nhưng vật thật là lớp con có sẵn, như count của InstancedMesh
        const target = (type ?? checker.getTypeAtLocation(node.parent.expression)).getSymbol?.()?.name;
        if (target && target !== owner && typeof compat[target] === 'function' && has(target, name)) return;
        add(`${owner}.${name}`, node);
      };
      if (found.length) checker.getSymbolAtLocation(found).forEach((symbol, i) => report(symbol, found[i].text, found[i]));
      // const { position, scale } = mesh
      if (picked.length) checker.getTypeAtLocation(picked).forEach((type, i) => {
        for (const element of picked[i].elements) {
          const name = (element.propertyName ?? element.name).text;
          if (name && !element.dotDotDotToken) report(checker.getPropertyOfType(type, name), name, element, type);
        }
      });
    }
  } finally {
    api.close();
    if (fakeDocument) delete globalThis.document;
  }
  return { files, uses, missing: [...missing].map(([name, at]) => ({ name, at })) };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const started = Date.now(), { files, uses, missing } = await check(path.resolve(process.argv[2] ?? '.'));
  for (const { name, at } of missing) console.log(`thiếu ${name}  ${at.join('  ')}`);
  console.log(`${files} tệp, ${uses} chỗ gọi three.js, thiếu ${missing.length} (${Date.now() - started} ms)`);
  process.exitCode = missing.length ? 1 : 0;
}
