//! Hai vùng nhớ nối với JavaScript. Bố cục FRAME theo studio/engine/RUST.md; đổi ô nào phải báo đội engine.

pub const LAYOUT: u32 = 1;
pub const NO_SKIN: u32 = u32::MAX;
/// Cờ của lệnh vẽ: ma trận lật gương, phải đổi mặt trước sau
pub const MIRRORED: u32 = 1;

/// JavaScript ghi trước mỗi lần gọi `frame`
#[repr(C)]
#[derive(Default)]
pub struct Input {
    pub time: f64,
    pub dt: f64,
    pub eye: [f64; 3],
    pub view_projection: [f32; 16],
    pub margin: f32,
    /// Nửa bề rộng vùng bóng đổ, mét; 0 là tắt bóng
    pub shadow_half_width: f32,
    pub shadow_matrix: [f32; 16],
}

/// Rust ghi, JavaScript đọc. Con trỏ tính theo byte trong bộ nhớ chung.
#[repr(C)]
#[derive(Default)]
pub struct Frame {
    pub draws: [u32; 2],
    pub shadow_draws: [u32; 2],
    pub worlds: [u32; 2],
    pub joints: [u32; 2],
    pub instances: [u32; 2],
    pub camera: u32,
    pub lights: u32,
    pub particles: [u32; 2],
    pub layout: u32,
    pub extras: u32,
}

/// Một lệnh vẽ, 8 số u32. count = 0 là vẽ đơn bằng ma trận `world`, khác 0 là vẽ theo mảng instance.
#[repr(C)]
#[derive(Clone, Copy)]
pub struct Draw {
    pub mesh: u32,
    pub material: u32,
    pub world: u32,
    pub skin: u32,
    pub first: u32,
    pub count: u32,
    pub flags: u32,
    pub spare: u32,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Pass {
    Image,
    Shadow,
}

#[derive(Default)]
pub struct DrawList {
    pub draws: Vec<Draw>,
    pub shadow_draws: Vec<Draw>,
    pub instances: Vec<[f32; 16]>,
    pub extras: Vec<[f32; 4]>,
}

impl DrawList {
    /// Cấp phát đủ lúc nạp để trong khung hình bộ nhớ không nở ra
    pub fn reserve(&mut self, draws: usize, instances: usize) {
        self.draws.reserve(draws);
        self.shadow_draws.reserve(draws);
        self.instances.reserve(instances);
        self.extras.reserve(instances);
    }

    pub fn clear(&mut self) {
        self.draws.clear();
        self.shadow_draws.clear();
        self.instances.clear();
        self.extras.clear();
    }

    pub fn begin(&self) -> u32 {
        self.instances.len() as u32
    }

    pub fn push(&mut self, matrix: [f32; 16], extra: [f32; 4]) {
        self.instances.push(matrix);
        self.extras.push(extra);
    }

    /// mesh là mã lưới: số thứ tự lô * 4 + mức chi tiết
    pub fn end(&mut self, pass: Pass, batch: u32, level: u32, first: u32) {
        let count = self.begin() - first;
        let list = match pass {
            Pass::Image => &mut self.draws,
            Pass::Shadow => &mut self.shadow_draws,
        };
        if count > 0 {
            list.push(Draw { mesh: batch * 4 + level, material: batch, world: 0, skin: NO_SKIN, first, count, flags: 0, spare: 0 });
        }
    }
}
