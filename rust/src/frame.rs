//! Hai vùng nhớ nối với JavaScript. Bố cục FRAME theo studio/engine/RUST.md; đổi ô nào phải báo đội engine.

pub const LAYOUT: u32 = 1;
const NO_SKIN: u32 = u32::MAX;

/// JavaScript ghi trước mỗi lần gọi `frame`
#[repr(C)]
#[derive(Default)]
pub struct Input {
    pub time: f64,
    pub dt: f64,
    pub eye: [f64; 3],
    pub view_projection: [f32; 16],
    pub margin: f32,
    pub spare: f32,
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

/// Một lệnh vẽ, 8 số u32
#[repr(C)]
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

#[derive(Default)]
pub struct DrawList {
    pub draws: Vec<Draw>,
    pub instances: Vec<[f32; 16]>,
    pub extras: Vec<[f32; 4]>,
}

impl DrawList {
    /// Cấp phát đủ lúc nạp để trong khung hình bộ nhớ không nở ra
    pub fn reserve(&mut self, draws: usize, instances: usize) {
        self.draws.reserve(draws);
        self.instances.reserve(instances);
        self.extras.reserve(instances);
    }

    pub fn clear(&mut self) {
        self.draws.clear();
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
    pub fn end(&mut self, batch: u32, level: u32, first: u32) {
        let count = self.begin() - first;
        if count > 0 {
            self.draws.push(Draw { mesh: batch * 4 + level, material: batch, world: 0, skin: NO_SKIN, first, count, flags: 0, spare: 0 });
        }
    }
}
