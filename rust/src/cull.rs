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
    pub casts_shadow: bool,
    /// Nhỏ hơn 1 là đổi sang bản nhẹ và ẩn sớm hơn, dành cho máy vẽ chậm
    pub detail_scale: f32,
    pub items: Vec<Item>,
    bounds: Vec<Bound>,
    /// Mức của từng vật ở khung này, HIDDEN là không vẽ
    pub marks: Vec<u8>,
    /// Như marks, cho lượt vẽ bóng đổ
    pub shadow_marks: Vec<u8>,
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

/// Cầu có chạm vào trong khung nhìn không
pub fn inside(planes: &Planes, [x, y, z]: [f32; 3], radius: f32) -> bool {
    planes.iter().all(|p| p[0] * x + p[1] * y + p[2] * z + p[3] >= -radius)
}

/// Vùng được vẽ bóng đổ: ma trận nhìn từ mặt trời và nửa bề rộng vùng đó, mét. half_width = 0 là tắt bóng.
pub struct ShadowBox<'a> {
    pub matrix: &'a [f32; 16],
    pub half_width: f32,
}

impl ShadowBox<'_> {
    /// Bỏ qua chiều sâu vì vùng bóng rất dày
    pub fn touches(&self, [x, y, z]: [f32; 3], radius: f32) -> bool {
        if self.half_width <= 0.0 {
            return false;
        }
        let m = self.matrix;
        let limit = 1.0 + radius / self.half_width;
        (m[0] * x + m[4] * y + m[8] * z + m[12]).abs() < limit && (m[1] * x + m[5] * y + m[9] * z + m[13]).abs() < limit
    }
}

impl Batch {
    pub fn new(levels: usize, casts_shadow: bool, items: Vec<Item>) -> Self {
        let bounds = items
            .iter()
            .map(|item| Bound {
                center: item.center,
                radius: item.radius,
                near: item.near.max(0.0).powi(2), // âm nghĩa là không bao giờ dùng mức 0
                middle: item.middle * item.middle,
                reach: item.reach * item.reach,
            })
            .collect();
        let marks = vec![HIDDEN; items.len()];
        let shadow_marks = marks.clone();
        Self { levels, casts_shadow, detail_scale: 1.0, items, bounds, marks, shadow_marks }
    }

    /// margin: nới cầu bao, bù cho góc nhìn trễ một khung và bóng đổ của vật ngoài mép
    pub fn mark(&mut self, planes: &Planes, shadow: &ShadowBox, eye: [f32; 3], margin: f32) {
        let last = (self.levels - 1) as u8;
        let farther = 1.0 / (self.detail_scale * self.detail_scale);
        for ((mark, shadow_mark), bound) in self.marks.iter_mut().zip(&mut self.shadow_marks).zip(&self.bounds) {
            let [x, y, z] = bound.center;
            let (dx, dy, dz) = (x - eye[0], y - eye[1], z - eye[2]);
            let distance = (dx * dx + dy * dy + dz * dz) * farther;
            *mark = HIDDEN;
            *shadow_mark = HIDDEN;
            if distance > bound.reach {
                continue;
            }
            let level = (u8::from(distance >= bound.near) + u8::from(distance >= bound.near && distance >= bound.middle)).min(last);
            if inside(planes, bound.center, bound.radius + margin) {
                *mark = level;
            }
            if self.casts_shadow && shadow.touches(bound.center, bound.radius) {
                *shadow_mark = level;
            }
        }
    }
}
