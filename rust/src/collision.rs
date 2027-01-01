//! Va chạm với lưới tĩnh, chuyển từ mau/src/collision.js. Mỗi lưới có một cây hộp bao (BVH) trong không gian
//! của nó, một cây nữa xếp các bản đặt trong cảnh. Tam giác được đổi sang world trước khi đo khoảng cách,
//! nên scale lệch hay âm đều đúng. Truy vấn không cấp phát.

const LEAF: usize = 8;
const BINS: usize = 12;
/// Chia theo giá tối đa 48 tầng rồi chia đôi, nên không cây nào sâu quá 48 + 32
const STACK: usize = 96;
const SPLIT_DEPTH: u32 = 48;
const MAX_ITERATIONS: usize = 8;
const SLOP: f64 = 1e-6;

type Vec3 = [f64; 3];
type Triangle = [Vec3; 3];

fn sub(a: Vec3, b: Vec3) -> Vec3 {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

/// a + b * s
fn along(a: Vec3, b: Vec3, s: f64) -> Vec3 {
    [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s]
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: Vec3, b: Vec3) -> Vec3 {
    [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
}

/// Ma trận 4x4 xếp theo cột, hàng cuối là 0 0 0 1
fn rotate(m: &[f64; 16], v: Vec3) -> Vec3 {
    std::array::from_fn(|k| m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2])
}

fn transform(m: &[f64; 16], v: Vec3) -> Vec3 {
    std::array::from_fn(|k| m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k])
}

/// None khi scale bằng 0
fn invert(m: &[f64; 16]) -> Option<[f64; 16]> {
    let column = |c: usize| [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]];
    let (x, y, z) = (column(0), column(1), column(2));
    let rows = [cross(y, z), cross(z, x), cross(x, y)];
    let det = dot(x, rows[0]);
    if det == 0.0 {
        return None;
    }
    let rows = rows.map(|row| row.map(|n| n / det));
    let mut out = [0.0; 16];
    for (k, row) in rows.iter().enumerate() {
        out[k] = row[0];
        out[4 + k] = row[1];
        out[8 + k] = row[2];
        out[12 + k] = -dot(*row, column(3));
    }
    out[15] = 1.0;
    Some(out)
}

#[derive(Clone, Copy)]
struct Bounds {
    low: [f32; 3],
    high: [f32; 3],
}

impl Bounds {
    const EMPTY: Self = Self { low: [f32::INFINITY; 3], high: [f32::NEG_INFINITY; 3] };

    fn union(self, other: &Self) -> Self {
        Self {
            low: std::array::from_fn(|k| self.low[k].min(other.low[k])),
            high: std::array::from_fn(|k| self.high[k].max(other.high[k])),
        }
    }

    fn area(&self) -> f64 {
        let [x, y, z] = std::array::from_fn(|k| f64::from(self.high[k]) - f64::from(self.low[k]));
        if x < 0.0 { 0.0 } else { x * y + y * z + z * x }
    }

    /// Gấp đôi tâm theo một trục, khỏi chia
    fn middle(&self, axis: usize) -> f64 {
        f64::from(self.low[axis]) + f64::from(self.high[axis])
    }

    fn overlaps(&self, low: Vec3, high: Vec3) -> bool {
        (0..3).all(|k| f64::from(self.low[k]) <= high[k] && f64::from(self.high[k]) >= low[k])
    }
}

struct Ray {
    origin: Vec3,
    direction: Vec3,
    inverse: Vec3,
    /// Nới hộp thêm chừng này, cho quả cầu quét
    grow: Vec3,
}

impl Ray {
    fn new(origin: Vec3, direction: Vec3, grow: Vec3) -> Self {
        let inverse = direction.map(|d| 1.0 / if d.abs() < 1e-30 { 1e-30 } else { d });
        Self { origin, direction, inverse, grow }
    }

    /// Quãng đường tới hộp đã nới, vô cực nếu trượt hay xa hơn `best`
    fn enter(&self, bounds: &Bounds, best: f64) -> f64 {
        let (mut near, mut far) = (0.0f64, f64::INFINITY);
        for k in 0..3 {
            let a = (f64::from(bounds.low[k]) - self.grow[k] - self.origin[k]) * self.inverse[k];
            let b = (f64::from(bounds.high[k]) + self.grow[k] - self.origin[k]) * self.inverse[k];
            near = near.max(a.min(b));
            far = far.min(a.max(b));
        }
        if near <= far && near <= best { near } else { f64::INFINITY }
    }
}

struct Node {
    bounds: Bounds,
    /// Con trái (con phải nằm ngay sau), hoặc phần tử đầu nếu là lá
    first: u32,
    /// 0 là nút trong
    count: u32,
}

struct Tree {
    nodes: Vec<Node>,
    /// Chỉ số gốc của từng phần tử theo thứ tự lá
    order: Vec<u32>,
}

impl Tree {
    fn new(boxes: impl Iterator<Item = Bounds>) -> Self {
        let mut items: Vec<(Bounds, u32)> = boxes.zip(0..).collect();
        let mut nodes = Vec::with_capacity(items.len());
        let mut todo = Vec::new();
        if !items.is_empty() {
            nodes.push(Node { bounds: Bounds::EMPTY, first: 0, count: 0 });
            todo.push((0, 0, items.len(), 0));
        }
        while let Some((node, start, end, depth)) = todo.pop() {
            let part = &mut items[start..end];
            let bounds = part.iter().fold(Bounds::EMPTY, |sum, (one, _)| sum.union(one));
            if part.len() <= LEAF {
                nodes[node] = Node { bounds, first: start as u32, count: part.len() as u32 };
                continue;
            }
            let split = start + split(part, depth);
            let left = nodes.len();
            nodes[node] = Node { bounds, first: left as u32, count: 0 };
            nodes.extend([0, 1].map(|_| Node { bounds, first: 0, count: 0 }));
            todo.extend([(left, start, split, depth + 1), (left + 1, split, end, depth + 1)]);
        }
        Self { nodes, order: items.iter().map(|(_, index)| *index).collect() }
    }

    /// Đi từ gần ra xa. `leaf` nhận phần tử và `best`, trả `best` mới.
    fn walk_ray(&self, ray: &Ray, mut best: f64, mut leaf: impl FnMut(usize, f64) -> f64) -> f64 {
        let Some(root) = self.nodes.first() else { return best };
        let (mut stack, mut top) = ([(0u32, 0.0f64); STACK], 0);
        let (mut node, mut distance) = (root, ray.enter(&root.bounds, best));
        loop {
            if distance <= best && distance < f64::INFINITY {
                let first = node.first as usize;
                if node.count > 0 {
                    best = (first..first + node.count as usize).fold(best, |best, i| leaf(i, best));
                } else {
                    let (left, right) = (&self.nodes[first], &self.nodes[first + 1]);
                    let (to_left, to_right) = (ray.enter(&left.bounds, best), ray.enter(&right.bounds, best));
                    let (near, far) = if to_right < to_left {
                        ((right, to_right), (node.first, to_left))
                    } else {
                        ((left, to_left), (node.first + 1, to_right))
                    };
                    if far.1 < f64::INFINITY {
                        stack[top] = far;
                        top += 1;
                    }
                    (node, distance) = near;
                    continue;
                }
            }
            if top == 0 {
                return best;
            }
            top -= 1;
            node = &self.nodes[stack[top].0 as usize];
            distance = stack[top].1;
        }
    }

    fn walk_box(&self, low: Vec3, high: Vec3, mut leaf: impl FnMut(usize)) {
        let (mut stack, mut top) = ([0u32; STACK], usize::from(!self.nodes.is_empty()));
        while top > 0 {
            top -= 1;
            let node = &self.nodes[stack[top] as usize];
            if !node.bounds.overlaps(low, high) {
                continue;
            }
            if node.count > 0 {
                (node.first..node.first + node.count).for_each(|i| leaf(i as usize));
            } else {
                stack[top] = node.first;
                stack[top + 1] = node.first + 1;
                top += 2;
            }
        }
    }
}

/// Xếp lại `items` thành hai phần theo giá SAH xấp xỉ, trả về chỗ cắt
fn split(items: &mut [(Bounds, u32)], depth: u32) -> usize {
    let count = items.len();
    let half = count / 2;
    let range = |axis: usize| {
        let middles = items.iter().map(|(one, _)| one.middle(axis));
        middles.fold((f64::INFINITY, f64::NEG_INFINITY), |(low, high), n| (low.min(n), high.max(n)))
    };
    let ranges = [range(0), range(1), range(2)];
    let [x, y, z] = ranges.map(|(low, high)| high - low);
    let axis = if x >= y && x >= z { 0 } else if y >= z { 1 } else { 2 };
    let low = ranges[axis].0;
    let extent = ranges[axis].1 - low;
    if extent <= 0.0 || depth >= SPLIT_DEPTH {
        return half;
    }

    // nhóm nhỏ thì chia thô cho nhanh
    let used = if count < 64 { 5 } else { BINS };
    let scale = used as f64 / extent;
    let bin_of = |one: &Bounds| (((one.middle(axis) - low) * scale) as usize).min(used - 1);
    let mut bins = [(Bounds::EMPTY, 0usize); BINS];
    for (one, _) in items.iter() {
        let bin = &mut bins[bin_of(one)];
        *bin = (bin.0.union(one), bin.1 + 1);
    }
    let cost = |bins: &[(Bounds, usize)]| {
        let (bounds, count) = bins.iter().fold((Bounds::EMPTY, 0), |sum, bin| (sum.0.union(&bin.0), sum.1 + bin.1));
        (bounds.area() * count as f64, count)
    };
    let (mut best, mut cut) = (f64::INFINITY, 1);
    for b in 1..used {
        let ((left, before), (right, _)) = (cost(&bins[..b]), cost(&bins[b..used]));
        if before > 0 && before < count && left + right < best {
            (best, cut) = (left + right, b);
        }
    }

    let (mut middle, mut end) = (0, count);
    while middle < end {
        if bin_of(&items[middle].0) < cut {
            middle += 1;
        } else {
            end -= 1;
            items.swap(middle, end);
        }
    }
    if middle == 0 || middle == count { half } else { middle }
}

struct Mesh {
    tree: Tree,
    /// Đã xếp theo thứ tự lá
    triangles: Vec<[[f32; 3]; 3]>,
}

struct Instance {
    mesh: usize,
    matrix: [f64; 16],
    inverse: [f64; 16],
    /// Cầu bán kính r trong world nằm gọn trong hộp nửa cạnh r * reach ở không gian riêng
    reach: Vec3,
}

pub struct CollisionWorld {
    meshes: Vec<Mesh>,
    instances: Vec<Instance>,
    placed: Tree,
}

impl CollisionWorld {
    pub fn new() -> Self {
        Self { meshes: Vec::new(), instances: Vec::new(), placed: Tree::new(std::iter::empty()) }
    }

    /// Thêm một lưới tĩnh với mọi chỗ đặt của nó (ma trận world xếp theo cột)
    pub fn add_mesh(&mut self, positions: &[f32], indices: &[u32], matrices: &[[f64; 16]]) {
        let corner = |i: u32| std::array::from_fn(|k| positions[i as usize * 3 + k]);
        // tam giác dẹt thành đường thì bỏ
        let has_area = |t: &[[f32; 3]; 3]| {
            let [a, b, c] = t.map(|p| p.map(f64::from));
            let normal = cross(sub(b, a), sub(c, a));
            dot(normal, normal) > 0.0
        };
        let raw: Vec<[[f32; 3]; 3]> =
            indices.chunks_exact(3).map(|t| [corner(t[0]), corner(t[1]), corner(t[2])]).filter(has_area).collect();
        if raw.is_empty() {
            return;
        }
        let tree = Tree::new(raw.iter().map(triangle_bounds));
        let triangles = tree.order.iter().map(|i| raw[*i as usize]).collect();
        let mesh = self.meshes.len();
        self.meshes.push(Mesh { tree, triangles });
        self.instances.extend(matrices.iter().filter_map(|matrix| {
            let inverse = invert(matrix)?;
            let row = |k: usize| (inverse[k] * inverse[k] + inverse[4 + k] * inverse[4 + k] + inverse[8 + k] * inverse[8 + k]).sqrt();
            Some(Instance { mesh, matrix: *matrix, inverse, reach: [row(0), row(1), row(2)] })
        }));
        self.placed = Tree::new(self.instances.iter().map(|one| world_bounds(&self.meshes[one.mesh].tree.nodes[0].bounds, &one.matrix)));
    }

    /// Bắn tia, trả quãng đường tới mặt đá đầu tiên
    pub fn raycast(&self, origin: Vec3, direction: Vec3, max: f64) -> Option<f64> {
        self.cast(origin, direction, 0.0, max)
    }

    /// Quét quả cầu, trả quãng tâm cầu đi được; 0 nếu đã chạm sẵn
    pub fn sphere_cast(&self, origin: Vec3, direction: Vec3, radius: f64, max: f64) -> Option<f64> {
        self.cast(origin, direction, radius, max)
    }

    fn cast(&self, origin: Vec3, direction: Vec3, radius: f64, max: f64) -> Option<f64> {
        let length = dot(direction, direction).sqrt();
        if length == 0.0 || length.is_nan() {
            return None;
        }
        let ray = Ray::new(origin, direction.map(|n| n / length), [radius; 3]);
        let mut hit = false;
        let distance = self.placed.walk_ray(&ray, max, |i, best| {
            let (instance, mesh) = self.placed_at(i);
            // không chuẩn hóa hướng, nhờ vậy quãng đường vẫn là mét trong world
            let local = Ray::new(
                transform(&instance.inverse, ray.origin),
                rotate(&instance.inverse, ray.direction),
                instance.reach.map(|n| n * radius),
            );
            mesh.tree.walk_ray(&local, best, |t, best| {
                let found = if radius > 0.0 {
                    sweep_triangle(&ray, radius, &instance.triangle(mesh, t), best)
                } else {
                    ray_triangle(&local, &mesh.triangles[t].map(|p| p.map(f64::from)), best)
                };
                hit |= found.is_some();
                found.unwrap_or(best)
            })
        });
        hit.then_some(distance)
    }

    /// Đẩy tâm cầu ra khỏi lưới, sửa `center` tại chỗ. Trả true nếu có chạm.
    pub fn resolve_sphere(&self, center: &mut Vec3, radius: f64) -> bool {
        for step in 0..MAX_ITERATIONS {
            let (mut depth, mut normal) = (SLOP, [0.0; 3]);
            self.placed.walk_box(center.map(|n| n - radius), center.map(|n| n + radius), |i| {
                let (instance, mesh) = self.placed_at(i);
                let local = transform(&instance.inverse, *center);
                let reach = instance.reach.map(|n| n * radius);
                mesh.tree.walk_box(sub(local, reach), along(local, reach, 1.0), |t| {
                    let triangle = instance.triangle(mesh, t);
                    let away = sub(*center, closest_on_triangle(&triangle, *center));
                    let distance = dot(away, away).sqrt();
                    if radius - distance > depth {
                        depth = radius - distance;
                        normal = if distance > 1e-9 { away.map(|n| n / distance) } else { face_normal(&triangle) };
                    }
                });
            });
            if depth <= SLOP {
                return step > 0;
            }
            *center = along(*center, normal, depth);
        }
        true
    }

    fn placed_at(&self, i: usize) -> (&Instance, &Mesh) {
        let instance = &self.instances[self.placed.order[i] as usize];
        (instance, &self.meshes[instance.mesh])
    }
}

impl Instance {
    fn triangle(&self, mesh: &Mesh, t: usize) -> Triangle {
        mesh.triangles[t].map(|p| transform(&self.matrix, p.map(f64::from)))
    }
}

fn triangle_bounds(t: &[[f32; 3]; 3]) -> Bounds {
    t.iter().fold(Bounds::EMPTY, |sum, p| sum.union(&Bounds { low: *p, high: *p }))
}

fn world_bounds(local: &Bounds, m: &[f64; 16]) -> Bounds {
    let mut out = Bounds::EMPTY;
    for k in 0..3 {
        let (mut low, mut high) = (m[12 + k], m[12 + k]);
        for c in 0..3 {
            let (a, b) = (m[c * 4 + k] * f64::from(local.low[c]), m[c * 4 + k] * f64::from(local.high[c]));
            low += a.min(b);
            high += a.max(b);
        }
        // bù sai số khi làm tròn xuống f32
        let pad = 1e-5 + 1e-6 * low.abs().max(high.abs());
        out.low[k] = (low - pad) as f32;
        out.high[k] = (high + pad) as f32;
    }
    out
}

fn face_normal(t: &Triangle) -> Vec3 {
    let normal = cross(sub(t[1], t[0]), sub(t[2], t[0]));
    let length = dot(normal, normal).sqrt();
    if length == 0.0 { normal } else { normal.map(|n| n / length) }
}

/// Ericson, Real-Time Collision Detection 5.1.5
fn closest_on_triangle(t: &Triangle, p: Vec3) -> Vec3 {
    let (u, v) = (sub(t[1], t[0]), sub(t[2], t[0]));
    let from = |corner: Vec3| (dot(u, sub(p, corner)), dot(v, sub(p, corner)));
    let (d1, d2) = from(t[0]);
    if d1 <= 0.0 && d2 <= 0.0 {
        return t[0];
    }
    let (d3, d4) = from(t[1]);
    let (d5, d6) = from(t[2]);
    let (va, vb, vc) = (d3 * d6 - d5 * d4, d5 * d2 - d1 * d6, d1 * d4 - d3 * d2);
    let (a, b) = if d3 >= 0.0 && d4 <= d3 {
        (1.0, 0.0)
    } else if d6 >= 0.0 && d5 <= d6 {
        (0.0, 1.0)
    } else if vc <= 0.0 && d1 >= 0.0 && d3 <= 0.0 {
        (d1 / (d1 - d3), 0.0)
    } else if vb <= 0.0 && d2 >= 0.0 && d6 <= 0.0 {
        (0.0, d2 / (d2 - d6))
    } else if va <= 0.0 && d4 - d3 >= 0.0 && d5 - d6 >= 0.0 {
        let w = (d4 - d3) / (d4 - d3 + (d5 - d6));
        (1.0 - w, w)
    } else {
        let scale = 1.0 / (va + vb + vc);
        (vb * scale, vc * scale)
    };
    along(along(t[0], u, a), v, b)
}

/// Möller-Trumbore, nhận cả hai mặt
fn ray_triangle(ray: &Ray, t: &Triangle, best: f64) -> Option<f64> {
    let (u, v) = (sub(t[1], t[0]), sub(t[2], t[0]));
    let h = cross(ray.direction, v);
    let det = dot(u, h);
    if det == 0.0 {
        return None;
    }
    let scale = 1.0 / det;
    let from = sub(ray.origin, t[0]);
    let g = cross(from, u);
    let (a, b) = (scale * dot(from, h), scale * dot(ray.direction, g));
    let distance = scale * dot(v, g);
    let inside = a.min(b) >= -1e-9 && a.max(a + b) <= 1.0 + 1e-9;
    (inside && distance >= 0.0 && distance <= best).then_some(distance)
}

fn sweep_triangle(ray: &Ray, radius: f64, t: &Triangle, best: f64) -> Option<f64> {
    let Ray { origin, direction, .. } = *ray;
    let gap = |p: Vec3| {
        let away = sub(p, closest_on_triangle(t, p));
        dot(away, away)
    };
    if gap(origin) <= radius * radius {
        return Some(0.0);
    }
    // mặt phẳng
    let normal = face_normal(t);
    let height = dot(sub(origin, t[0]), normal);
    let (height, normal) = if height < 0.0 { (-height, normal.map(|n| -n)) } else { (height, normal) };
    if height > radius {
        let toward = dot(direction, normal);
        if toward >= 0.0 {
            return None;
        }
        let distance = (radius - height) / toward;
        if distance > best {
            return None;
        }
        if gap(along(along(origin, direction, distance), normal, -radius)) < 1e-12 {
            return Some(distance);
        }
    }
    // ba cạnh (hình trụ) và ba đỉnh (hình cầu)
    let mut found = None;
    let mut keep = |distance: f64| {
        if distance >= 0.0 && distance <= found.unwrap_or(best) {
            found = Some(distance);
        }
    };
    for k in 0..3 {
        let (edge, from) = (sub(t[(k + 1) % 3], t[k]), sub(origin, t[k]));
        let (ee, md, mm) = (dot(edge, edge), dot(from, direction), dot(from, from));
        let (ed, em) = (dot(edge, direction), dot(edge, from));
        let (a, b) = (ee - ed * ed, ee * md - ed * em);
        let c = ee * (mm - radius * radius) - em * em;
        let inside = b * b - a * c;
        if a > 1e-12 * ee && inside >= 0.0 {
            let distance = (-b - inside.sqrt()) / a;
            let at = (em + distance * ed) / ee;
            if (0.0..=1.0).contains(&at) {
                keep(distance);
            }
        }
        let inside = md * md - (mm - radius * radius);
        if inside >= 0.0 {
            keep(-md - inside.sqrt());
        }
    }
    found
}

#[cfg(test)]
#[path = "collision_test.rs"]
mod tests;
