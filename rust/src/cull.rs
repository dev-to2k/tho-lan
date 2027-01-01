//! Lọc vật ngoài tầm nhìn và chọn mức chi tiết cho vật đứng yên.

/// Một vật: ma trận world, số liệu phụ cho shader (màu nhuộm), cầu bao và ba khoảng cách đổi mức.
/// 28 số f32, JavaScript ghi thẳng vào theo đúng thứ tự này.
#[repr(C)]
#[derive(Clone, Copy)]
pub struct Item {
    pub matrix: [f32; 16],
    pub extra: [f32; 4],
    pub center: [f32; 3],
    pub radius: f32,
    /// Tới tâm vật: dưới near dùng mức 0, dưới middle dùng mức 1, quá reach thì ẩn
    pub near: f32,
    pub middle: f32,
    pub reach: f32,
    pub spare: f32,
}

/// Các vật cùng loại. Cầu bao tách riêng từng mảng để duyệt nhanh, khỏi kéo cả ma trận vào bộ đệm của CPU.
pub struct Batch {
    pub levels: usize,
    pub items: Vec<Item>,
    bounds: Vec<Bound>,
    /// Mức của từng vật ở khung này, HIDDEN là không vẽ
    pub marks: Vec<u8>,
}

#[derive(Clone, Copy)]
struct Bound {
    center: [f32; 3],
    radius: f32,
    /// near, middle, reach bình phương, để khỏi tính căn
    near: f32,
    middle: f32,
    reach: f32,
}

pub const HIDDEN: u8 = 255;

/// Sáu mặt của khung nhìn, pháp tuyến đơn vị hướng vào trong
pub type Planes = [[f32; 4]; 6];

/// Từ ma trận projection * view xếp theo cột
pub fn frustum(m: &[f32; 16]) -> Planes {
    std::array::from_fn(|i| {
        let axis = i / 2;
        let sign = if i % 2 == 0 { 1.0 } else { -1.0 };
        let plane: [f32; 4] = std::array::from_fn(|k| m[k * 4 + 3] + sign * m[k * 4 + axis]);
        let length = (plane[0] * plane[0] + plane[1] * plane[1] + plane[2] * plane[2]).sqrt();
        plane.map(|n| n / length)
    })
}

impl Batch {
    pub fn new(levels: usize, items: Vec<Item>) -> Self {
        let bounds = items
            .iter()
            .map(|item| Bound {
                center: item.center,
                radius: item.radius,
                near: item.near * item.near,
                middle: item.middle * item.middle,
                reach: item.reach * item.reach,
            })
            .collect();
        let marks = vec![HIDDEN; items.len()];
        Self { levels, items, bounds, marks }
    }

    /// margin: nới cầu bao, bù cho góc nhìn trễ một khung và bóng đổ của vật ngoài mép
    pub fn mark(&mut self, planes: &Planes, eye: [f32; 3], margin: f32) {
        let last = (self.levels - 1) as u8;
        for (mark, bound) in self.marks.iter_mut().zip(&self.bounds) {
            let [x, y, z] = bound.center;
            let (dx, dy, dz) = (x - eye[0], y - eye[1], z - eye[2]);
            let distance = dx * dx + dy * dy + dz * dz;
            let outside = -(bound.radius + margin);
            let seen = distance <= bound.reach && planes.iter().all(|p| p[0] * x + p[1] * y + p[2] * z + p[3] >= outside);
            *mark = if !seen {
                HIDDEN
            } else {
                (u8::from(distance >= bound.near) + u8::from(distance >= bound.near && distance >= bound.middle)).min(last)
            };
        }
    }
}
