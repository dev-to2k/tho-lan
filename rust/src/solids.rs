//! Va chạm với đúng lưới đang thấy, cùng luật với src/engine/solids.ts: mỗi loại vật có một cây hộp chia tam giác,
//! mỗi lần hỏi chỉ xét vài vật quanh người. Sửa luật ở một bên thì sửa cả bên kia.

const LEAF_SIZE: usize = 6;
/// Hai tảng kề nhau đẩy qua đẩy lại: vài lượt là đủ nằm yên
const PASSES: usize = 4;
/// Số cạnh hở trên số tam giác, từ mức này coi là tấm mỏng
const SHEET_SHARE: f64 = 0.2;
/// Điểm gần nhất trên hai tam giác chung cạnh coi là bằng nhau trong khoảng này, mét
const TIE: f64 = 1e-5;

pub type Vec3 = [f64; 3];
type Corners = [[f32; 3]; 3];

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

fn length(a: Vec3) -> f64 {
    dot(a, a).sqrt()
}

fn unit(a: Vec3) -> Vec3 {
    let size = length(a);
    if size > 0.0 { a.map(|n| n / size) } else { a }
}

/// Ma trận 4x4 xếp theo cột, hàng cuối là 0 0 0 1
fn transform(m: &[f64; 16], v: Vec3) -> Vec3 {
    std::array::from_fn(|k| m[k] * v[0] + m[4 + k] * v[1] + m[8 + k] * v[2] + m[12 + k])
}

/// Điểm của tam giác nằm gần p nhất
fn closest_on([a, b, c]: [Vec3; 3], p: Vec3) -> Vec3 {
    let (ab, ac, ap) = (sub(b, a), sub(c, a), sub(p, a));
    let (d1, d2) = (dot(ab, ap), dot(ac, ap));
    if d1 <= 0.0 && d2 <= 0.0 {
        return a;
    }
    let bp = sub(p, b);
    let (d3, d4) = (dot(ab, bp), dot(ac, bp));
    if d3 >= 0.0 && d4 <= d3 {
        return b;
    }
    let vc = d1 * d4 - d3 * d2;
    if vc <= 0.0 && d1 >= 0.0 && d3 <= 0.0 {
        return along(a, ab, d1 / (d1 - d3));
    }
    let cp = sub(p, c);
    let (d5, d6) = (dot(ab, cp), dot(ac, cp));
    if d6 >= 0.0 && d5 <= d6 {
        return c;
    }
    let vb = d5 * d2 - d1 * d6;
    if vb <= 0.0 && d2 >= 0.0 && d6 <= 0.0 {
        return along(a, ac, d2 / (d2 - d6));
    }
    let va = d3 * d6 - d5 * d4;
    if va <= 0.0 && d4 - d3 >= 0.0 && d5 - d6 >= 0.0 {
        return along(b, sub(c, b), (d4 - d3) / (d4 - d3 + d5 - d6));
    }
    let whole = 1.0 / (va + vb + vc);
    along(along(a, ab, vb * whole), ac, vc * whole)
}

struct Branch {
    low: [f32; 3],
    high: [f32; 3],
    /// Lá: tam giác đầu. Nút trong: nhánh thứ hai, nhánh thứ nhất nằm ngay sau nó
    first: u32,
    /// Số tam giác, 0 là nút trong
    count: u32,
}

impl Branch {
    fn gap(&self, [x, y, z]: Vec3) -> f64 {
        let off = |n: f64, k: usize| n - n.clamp(f64::from(self.low[k]), f64::from(self.high[k]));
        length([off(x, 0), off(y, 1), off(z, 2)])
    }
}

struct Shape {
    /// Tọa độ trong model, xếp theo thứ tự lá
    faces: Vec<Corners>,
    branches: Vec<Branch>,
    /// San hô phiến, san hô sừng là tấm mỏng hở mép: không có trong ngoài
    is_sheet: bool,
}

fn grow(faces: &mut [Corners], start: usize, branches: &mut Vec<Branch>) {
    let (mut low, mut high) = ([f32::INFINITY; 3], [f32::NEG_INFINITY; 3]);
    for corner in faces.iter().flatten() {
        for k in 0..3 {
            low[k] = low[k].min(corner[k]);
            high[k] = high[k].max(corner[k]);
        }
    }
    let at = branches.len();
    branches.push(Branch { low, high, first: start as u32, count: faces.len() as u32 });
    if faces.len() <= LEAF_SIZE {
        return;
    }
    let size: Vec3 = std::array::from_fn(|k| f64::from(high[k]) - f64::from(low[k]));
    let longest = size[0].max(size[1]).max(size[2]);
    let axis = size.iter().position(|n| *n == longest).unwrap_or(0);
    let middle = |face: &Corners| face.iter().map(|corner| f64::from(corner[axis])).sum::<f64>();
    faces.sort_by(|a, b| middle(a).total_cmp(&middle(b)));
    let half = faces.len() / 2;
    let (left, right) = faces.split_at_mut(half);
    grow(left, start, branches);
    branches[at].count = 0;
    branches[at].first = branches.len() as u32;
    grow(right, start + half, branches);
}

/// Nhiều cạnh chỉ thuộc một tam giác thì là tấm hở
fn has_open_edges(faces: &[Corners]) -> bool {
    let name = |corner: [f32; 3]| corner.map(|n| (f64::from(n) * 2000.0 + 0.5).floor() as i32);
    let mut edges: Vec<[[i32; 3]; 2]> = faces
        .iter()
        .flat_map(|face| (0..3).map(move |k| [name(face[k]), name(face[(k + 1) % 3])]))
        .map(|[a, b]| if a <= b { [a, b] } else { [b, a] })
        .collect();
    edges.sort_unstable();
    let open = edges.chunk_by(|a, b| a == b).filter(|uses| uses.len() == 1).count();
    open as f64 > faces.len() as f64 * SHEET_SHARE
}

struct Solid {
    shape: u32,
    group: u32,
    matrix: [f64; 16],
    inverse: [f64; 16],
    center: Vec3,
    radius: f64,
    /// Tỉ lệ nhỏ nhất, để đổi tầm với sang tọa độ model
    scale: f64,
    /// -1 khi vật bị lật gương: mặt tam giác quay ngược
    flip: f64,
}

struct Contact {
    point: Vec3,
    normal: Vec3,
    distance: f64,
    facing: f64,
}

#[derive(Default)]
pub struct Solids {
    shapes: Vec<Shape>,
    list: Vec<Solid>,
    /// Nhóm có lúc không có mặt, như ghe trong ngày lội bãi. Nhóm 0 luôn có
    away: Vec<bool>,
    /// Các vật quanh lần gọi gather gần nhất
    near: Vec<u32>,
    touching: Vec<u32>,
    /// JavaScript ghi chỗ đứng và vận tốc vào đây rồi đọc kết quả của push
    pub body: [f64; 6],
}

impl Solids {
    pub fn add_shape(&mut self, corners: &[f32]) -> u32 {
        let mut faces: Vec<Corners> = corners.chunks_exact(9).map(|f| std::array::from_fn(|i| std::array::from_fn(|k| f[i * 3 + k]))).collect();
        let is_sheet = has_open_edges(&faces);
        let mut branches = Vec::new();
        grow(&mut faces, 0, &mut branches);
        self.shapes.push(Shape { faces, branches, is_sheet });
        self.shapes.len() as u32 - 1
    }

    pub fn add(&mut self, shape: u32, group: u32, matrix: [f64; 16]) {
        let m = &matrix;
        let [x, y, z]: [Vec3; 3] = std::array::from_fn(|c| [m[c * 4], m[c * 4 + 1], m[c * 4 + 2]]);
        let rows = [cross(y, z), cross(z, x), cross(x, y)];
        let volume = dot(x, rows[0]);
        if volume == 0.0 {
            return;
        }
        let mut inverse = [0.0; 16];
        for (k, row) in rows.iter().enumerate() {
            for c in 0..3 {
                inverse[c * 4 + k] = row[c] / volume;
            }
            inverse[12 + k] = -dot(*row, [m[12], m[13], m[14]]) / volume;
        }
        inverse[15] = 1.0;
        let Branch { low, high, .. } = self.shapes[shape as usize].branches[0];
        let (low, high) = (low.map(f64::from), high.map(f64::from));
        let sizes = [length(x), length(y), length(z)];
        self.list.push(Solid {
            shape,
            group,
            matrix,
            inverse,
            center: transform(m, along(low, sub(high, low), 0.5)),
            radius: length(sub(high, low)) / 2.0 * sizes[0].max(sizes[1]).max(sizes[2]),
            scale: sizes[0].min(sizes[1]).min(sizes[2]),
            flip: volume.signum(),
        });
        self.near.reserve(self.list.len());
        self.touching.reserve(self.list.len());
    }

    pub fn set_here(&mut self, group: u32, is_here: bool) {
        let group = group as usize;
        if self.away.len() <= group {
            self.away.resize(group + 1, false);
        }
        self.away[group] = !is_here;
    }

    fn collect(&self, position: Vec3, reach: f64, into: &mut Vec<u32>) {
        into.clear();
        for (i, solid) in self.list.iter().enumerate() {
            if length(sub(solid.center, position)) < solid.radius + reach && !self.away.get(solid.group as usize).is_some_and(|away| *away) {
                into.push(i as u32);
            }
        }
    }

    /// Nhớ các vật cách chỗ này không quá reach, để hỏi nhiều lần quanh một chỗ mà không phải duyệt cả vùng
    pub fn gather(&mut self, position: Vec3, reach: f64) {
        let mut near = std::mem::take(&mut self.near);
        self.collect(position, reach, &mut near);
        self.near = near;
    }

    /// Cách mặt đá gần nhất bao xa, không xét quá limit
    pub fn clearance(&self, position: Vec3, limit: f64, only_near: bool) -> f64 {
        let mut contact = Contact { point: position, normal: [0.0; 3], distance: limit, facing: 0.0 };
        let mut visit = |solid: &Solid| {
            if contact.distance >= 1e-3 && length(sub(solid.center, position)) < solid.radius + contact.distance {
                self.touch(solid, position, &mut contact);
            }
        };
        if only_near {
            self.near.iter().for_each(|i| visit(&self.list[*i as usize]));
        } else {
            self.list.iter().for_each(visit);
        }
        contact.distance
    }

    /// Đẩy quả cầu ra khỏi mọi vật, và bỏ phần vận tốc đang lao vào đá để người trượt dọc theo mặt đá
    pub fn push(&mut self, radius: f64) {
        let [x, y, z, vx, vy, vz] = self.body;
        let (mut position, mut velocity) = ([x, y, z], [vx, vy, vz]);
        // mỗi lượt đẩy dời tối đa hai lần bán kính
        let mut touching = std::mem::take(&mut self.touching);
        self.collect(position, radius * 3.0, &mut touching);
        for _ in 0..PASSES {
            let mut contact = Contact { point: position, normal: [0.0; 3], distance: radius, facing: -2.0 };
            for i in &touching {
                self.touch(&self.list[*i as usize], position, &mut contact);
            }
            if contact.distance >= radius {
                break;
            }
            // mắt đã lọt vào sau mặt đá thì kéo ra phía trước, không đẩy sâu thêm
            let is_inside = contact.facing < 0.0 || contact.distance < 1e-4;
            let away = if is_inside { contact.normal } else { unit(sub(position, contact.point)) };
            position = along(contact.point, away, radius + 1e-3);
            velocity = along(velocity, away, -dot(velocity, away).min(0.0));
        }
        self.touching = touching;
        self.body = [position[0], position[1], position[2], velocity[0], velocity[1], velocity[2]];
    }

    /// Ghi vào contact điểm gần nhất nếu nó gần hơn điểm đang giữ
    fn touch(&self, solid: &Solid, position: Vec3, contact: &mut Contact) {
        let shape = &self.shapes[solid.shape as usize];
        let local = transform(&solid.inverse, position);
        let gap = shape.branches[0].gap(local) * solid.scale;
        search(shape, solid, (position, local), 0, gap, contact);
    }
}

fn search(shape: &Shape, solid: &Solid, at: (Vec3, Vec3), branch: usize, gap: f64, contact: &mut Contact) {
    if gap > contact.distance {
        return;
    }
    let (position, local) = at;
    let Branch { first, count, .. } = shape.branches[branch];
    if count == 0 {
        // nhánh gần trước: tìm ra mặt gần sớm thì bỏ được gần hết nhánh còn lại
        let [left, right] = [branch + 1, first as usize].map(|side| (side, shape.branches[side].gap(local) * solid.scale));
        let (sooner, later) = if left.1 <= right.1 { (left, right) } else { (right, left) };
        search(shape, solid, at, sooner.0, sooner.1, contact);
        search(shape, solid, at, later.0, later.1, contact);
        return;
    }
    for face in &shape.faces[first as usize..(first + count) as usize] {
        let corners = face.map(|corner| transform(&solid.matrix, corner.map(f64::from)));
        let point = closest_on(corners, position);
        let apart = sub(position, point);
        let distance = length(apart);
        if distance > contact.distance + TIE {
            continue;
        }
        let [a, b, c] = corners;
        let normal = unit(cross(sub(c, b), sub(a, b))).map(|n| n * solid.flip);
        let side = dot(normal, unit(apart));
        let facing = if shape.is_sheet { side.abs() } else { side };
        // điểm gần nhất nằm trên cạnh chung: có một mặt hướng về phía người là người đang ở ngoài
        if distance > contact.distance - TIE && facing <= contact.facing {
            continue;
        }
        let normal = if shape.is_sheet && side < 0.0 { normal.map(|n| -n) } else { normal };
        *contact = Contact { point, normal, distance, facing };
    }
}
