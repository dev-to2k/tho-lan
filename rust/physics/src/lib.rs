//! Lực lên thân thợ lặn: lực nổi theo độ sâu, lực cản bình phương, lực đạp, dòng nước, áo phao.
//! Viết một lần cho cả bản three.js lẫn bản Rust. Đơn vị: mét, giây, kg, lít, Newton, trục y hướng lên.
//! Công thức và số: bảng vật lý của phòng thiết kế (src/game/data/physics.json).

const WATER_DENSITY: f64 = 1025.0;
const GRAVITY: f64 = 9.81;
/// Khung hình dài thì chia nhỏ, để máy 30 và 144 hình mỗi giây bơi giống nhau
const LONGEST_STEP: f64 = 1.0 / 120.0;
/// Trang treo lâu hơn mức này thì bỏ phần thừa
const LONGEST_FRAME: f64 = 0.25;
/// Đổi độ sâu hơn chừng này trong một khung là vừa được đặt sang chỗ khác, áo phao cân lại ngay
const TELEPORT: f64 = 1.0;

/// JavaScript ghi thẳng vào theo đúng thứ tự này, mỗi ô một số f64
#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct Body {
    /// Khối lượng người và đồ, cộng phần nước bị kéo theo
    pub mass: f64,
    /// Khí bị áp suất nén được (phổi khi nín thở, bọt khí trong đồ lặn), lít ở mặt nước
    pub gas: f64,
    /// Cân dưới nước của mọi thứ trừ phần khí kể trên, kg
    pub dead_weight: f64,
    /// Hệ số cản nhân diện tích, mét vuông, lúc bơi và lúc buông phím
    pub drag_swim: f64,
    pub drag_rest: f64,
    /// Áo phao tự cân về đứng yên, trễ chừng này giây; 0 là không mặc
    pub jacket_lag: f64,

    // Phần chất game. Giống đời thật hoàn toàn là 1, 1, 1, 0.
    /// Người chơi chịu bao nhiêu phần lực nổi
    pub buoyancy_share: f64,
    /// Lực đạp lúc tăng tốc gấp mấy lần lúc bơi đều
    pub start_push: f64,
    pub current_share: f64,
    /// Buông phím thì tự quạt tay giữ độ sâu, thắng được chừng này Newton
    pub hold: f64,

    /// Hướng muốn bơi nhân tốc độ bơi đều, so với nước quanh người
    pub wish: [f64; 3],
    /// Đạp hết sức thì bơi được nhanh chừng này; bơi chậm vẫn còn đủ sức thắng lực nổi
    pub effort: f64,
    pub current: [f64; 3],
    pub depth: f64,
    pub dt: f64,

    /// Đọc và ghi
    pub velocity: [f64; 3],
    /// Kết quả: quãng đường đi được trong khung này
    pub moved: [f64; 3],
    /// Lực nổi của áo phao, Newton
    jacket: f64,
    last_depth: f64,
}

/// Thể tích còn lại của một lít khí khi xuống sâu: cứ 10 mét thêm một lần áp suất khí quyển
pub fn squeeze(depth: f64) -> f64 {
    1.0 / (1.0 + depth.max(0.0) / 10.0)
}

fn length(v: [f64; 3]) -> f64 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}

impl Body {
    /// Lực nổi trừ trọng lượng, Newton, dương là nổi; chưa tính áo phao
    pub fn lift(&self, depth: f64) -> f64 {
        GRAVITY * (WATER_DENSITY / 1000.0 * self.gas * squeeze(depth) - self.dead_weight)
    }

    pub fn advance(&mut self) {
        let frame = self.dt.clamp(0.0, LONGEST_FRAME);
        let steps = (frame / LONGEST_STEP).ceil();
        self.moved = [0.0; 3];
        if (self.depth - self.last_depth).abs() > TELEPORT {
            self.jacket = -self.lift(self.depth);
        }
        for _ in 0..steps as usize {
            self.step(frame / steps);
        }
        self.last_depth = self.depth;
    }

    fn step(&mut self, dt: f64) {
        let resting = length(self.wish) < 1e-3;
        let drag = 0.5 * WATER_DENSITY * if resting { self.drag_rest } else { self.drag_swim };
        let current = self.current.map(|n| n * self.current_share);
        let mut speed: [f64; 3] = std::array::from_fn(|k| self.velocity[k] - current[k]);

        let mut force = if resting { [0.0; 3] } else { self.push(speed, drag, dt) };
        let lift = self.lift_with_jacket(self.depth - self.moved[1], dt) * self.buoyancy_share;
        force[1] += if resting { lift - lift.max(-self.hold).min(self.hold) } else { lift };
        for k in 0..3 {
            speed[k] += force[k] / self.mass * dt;
        }
        // nghiệm đúng của riêng lực cản bình phương, nên không bao giờ vọt số
        let slowed = 1.0 / (1.0 + drag * length(speed) * dt / self.mass);
        for k in 0..3 {
            self.velocity[k] = speed[k] * slowed + current[k];
            self.moved[k] += self.velocity[k] * dt;
        }
    }

    /// Đạp vừa đủ để tới tốc độ muốn bơi. Hết sức là cân đúng lực cản ở tốc độ `effort`,
    /// lúc chưa tới 80% tốc độ thì mạnh gấp `start_push` lần, tới 90% thì về bình thường.
    fn push(&self, speed: [f64; 3], drag: f64, dt: f64) -> [f64; 3] {
        let cruise = length(self.wish);
        let needed = std::array::from_fn(|k| self.mass * (self.wish[k] - speed[k]) / dt + drag * cruise * self.wish[k]);
        let along: f64 = (0..3).map(|k| speed[k] * self.wish[k]).sum();
        let progress = along / (cruise * cruise);
        let boost = ((0.9 - progress) / 0.1).clamp(0.0, 1.0);
        let strength = drag * self.effort * self.effort * (1.0 + (self.start_push - 1.0) * boost);
        let scale = (strength / length(needed).max(1e-9)).min(1.0);
        needed.map(|n| n * scale)
    }

    fn lift_with_jacket(&mut self, depth: f64, dt: f64) -> f64 {
        let lift = self.lift(depth);
        if self.jacket_lag <= 0.0 {
            return lift;
        }
        self.jacket += (-lift - self.jacket) * (1.0 - (-dt / self.jacket_lag).exp());
        lift + self.jacket
    }
}

/// JavaScript giữ con trỏ trả về, ghi số vào đó rồi gọi `body_advance` mỗi khung
#[unsafe(no_mangle)]
pub extern "C" fn body_create() -> Box<Body> {
    Box::default()
}

#[unsafe(no_mangle)]
pub extern "C" fn body_advance(body: &mut Body) {
    body.advance();
}

#[cfg(test)]
#[path = "lib_test.rs"]
mod tests;
