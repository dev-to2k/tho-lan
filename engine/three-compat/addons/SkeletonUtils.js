/** Nhân bản model có khung xương: bản sao dùng xương của chính nó, chung geometry và vật liệu. */
export function clone(source) {
  const copy = source.clone();
  const copies = new Map();
  const pair = (a, b) => {
    copies.set(a, b);
    a.children.forEach((child, i) => pair(child, b.children[i]));
  };
  pair(source, copy);
  for (const [from, to] of copies) {
    if (!from.isSkinnedMesh) continue;
    const skeleton = from.skeleton.clone();
    skeleton.bones = from.skeleton.bones.map((bone) => copies.get(bone));
    to.bind(skeleton, from.bindMatrix);
  }
  return copy;
}
