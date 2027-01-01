import { BufferAttribute, BufferGeometry } from '../geometry.js';

/** Gộp nhiều lưới thành một. Mọi lưới phải cùng bộ thuộc tính và cùng có (hoặc cùng không có) index. */
export function mergeGeometries(geometries, useGroups = false) {
  if (useGroups) throw new Error('three-compat: mergeGeometries chưa hỗ trợ useGroups');
  const [first] = geometries, names = Object.keys(first.attributes);
  for (const g of geometries) {
    if (Object.keys(g.attributes).length !== names.length || !names.every((n) => g.hasAttribute(n)) || !g.index !== !first.index) {
      throw new Error('three-compat: mergeGeometries cần các lưới có cùng thuộc tính và cùng kiểu index');
    }
  }
  const merged = new BufferGeometry();
  if (first.index) {
    const indices = [];
    let base = 0;
    for (const g of geometries) {
      for (const i of g.index.array) indices.push(i + base);
      base += g.attributes.position.count;
    }
    merged.setIndex(indices);
  }
  for (const name of names) {
    const { itemSize, normalized, array } = first.attributes[name];
    const parts = geometries.map((g) => g.attributes[name]);
    if (parts.some((p) => p.itemSize !== itemSize || p.normalized !== normalized || p.array.constructor !== array.constructor)) {
      throw new Error(`three-compat: mergeGeometries gặp thuộc tính "${name}" khác kiểu nhau`);
    }
    const out = new array.constructor(parts.reduce((sum, p) => sum + p.array.length, 0));
    let at = 0;
    for (const p of parts) { out.set(p.array, at); at += p.array.length; }
    merged.setAttribute(name, new BufferAttribute(out, itemSize, normalized));
  }
  return merged;
}
