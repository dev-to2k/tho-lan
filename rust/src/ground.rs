//! Độ cao đáy lấy mẫu sẵn theo lưới, để mỗi con cá khỏi phải hỏi ngược lại JavaScript.

pub struct Ground {
    pub x: f64,
    pub z: f64,
    pub step: f64,
    pub columns: usize,
    pub rows: usize,
    pub heights: Vec<f32>,
}

impl Ground {
    /// Nội suy giữa bốn điểm lưới; ra ngoài lưới thì lấy mép
    pub fn height(&self, x: f64, z: f64) -> f64 {
        let u = ((x - self.x) / self.step).clamp(0.0, (self.columns - 1) as f64);
        let v = ((z - self.z) / self.step).clamp(0.0, (self.rows - 1) as f64);
        let column = (u as usize).min(self.columns - 2);
        let row = (v as usize).min(self.rows - 2);
        let (fx, fz) = (u - column as f64, v - row as f64);
        let at = |c: usize, r: usize| self.heights[r * self.columns + c] as f64;
        let near = at(column, row) * (1.0 - fx) + at(column + 1, row) * fx;
        let far = at(column, row + 1) * (1.0 - fx) + at(column + 1, row + 1) * fx;
        near * (1.0 - fz) + far * fz
    }
}
