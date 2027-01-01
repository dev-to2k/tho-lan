//! Lực lên thân thợ lặn: lực nổi theo độ sâu, lực cản bình phương, lực đạp, dòng nước, sức nặng túi hàng.
//! Viết một lần cho cả bản three.js lẫn bản Rust. Đơn vị: mét, giây, kg, Newton, trục y hướng lên.

const WATER_DENSITY: f64 = 1025.0;
const GRAVITY: f64 = 9.81;
const AIR_PRESSURE: f64 = 101_325.0;

/// JavaScript ghi thẳng vào theo đúng thứ tự này, mỗi ô một số f64
#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct Body {
    /// Khối lượng người và đồ, cộng phần nước bị kéo theo
    pub mass: f64,
    /// Thể tích khí bị áp suất nén được (phổi khi nín thở, bọt khí trong đồ lặn), lít ở mặt nước
    pub gas: f64,
    /// Độ sâu không nổi không chìm, do số chì đeo quyết định
    pub neutral_depth: f64,
    /// Hệ số cản nhân diện tích, mét vuông
    pub drag_area: f64,

    // Phần chất game. Giống đời thật hoàn toàn là 1, 1, 1, 0.
    /// Người chơi chịu bao nhiêu phần lực nổi
    pub buoyancy_felt: f64,
    /// Lực đạp lúc tăng tốc gấp mấy lần lúc bơi đều
    pub push_boost: f64,
    pub current_felt: f64,
    /// Thả phím thì tự quạt tay giữ chỗ: phần tốc độ ngang mất đi mỗi giây
    pub settle: f64,

    pub velocity: [f64; 3],
    /// Hướng muốn bơi nhân tốc độ bơi đều, so với nước quanh người
    pub wish: [f64; 3],
    pub current: [f64; 3],
    pub depth: f64,
    /// Sức nặng dưới nước của túi hàng, Newton
    pub load: f64,
    pub dt: f64,
}

/// Thể tích còn lại của một lít khí khi xuống sâu (định luật Boyle)
pub fn squeeze(depth: f64) -> f64 {
    AIR_PRESSURE / (AIR_PRESSURE + WATER_DENSITY * GRAVITY * depth.max(0.0))
}

fn length(v: [f64; 3]) -> f64 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}

impl Body {
    /// Lực nổi trừ trọng lượng, Newton, dương là nổi
    pub fn lift(&self) -> f64 {
        let litres = self.gas * (squeeze(self.depth) - squeeze(self.neutral_depth));
        WATER_DENSITY * GRAVITY * litres / 1000.0
    }

    /// Lực cản ở tốc độ 1 m/s, Newton
    fn drag(&self) -> f64 {
        0.5 * WATER_DENSITY * self.drag_area
    }

    /// Đạp vừa đủ để tới tốc độ muốn bơi, nhưng không quá sức
    fn push(&self, through_water: [f64; 3]) -> [f64; 3] {
        let cruise = length(self.wish);
        let needed = std::array::from_fn(|k| {
            self.mass * (self.wish[k] - through_water[k]) / self.dt + self.drag() * cruise * self.wish[k]
        });
        let strength = self.push_boost * self.drag() * cruise * cruise;
        let scale = (strength / length(needed).max(1e-9)).min(1.0);
        needed.map(|n| n * scale)
    }

    pub fn step(&mut self) {
        if self.dt <= 0.0 {
            return;
        }
        let current = self.current.map(|n| n * self.current_felt);
        let mut speed: [f64; 3] = std::array::from_fn(|k| self.velocity[k] - current[k]);
        let resting = length(self.wish) < 1e-3;
        let mut force = if resting { [0.0; 3] } else { self.push(speed) };
        force[1] += self.lift() * self.buoyancy_felt - self.load;
        for k in 0..3 {
            speed[k] += force[k] / self.mass * self.dt;
        }
        // nghiệm đúng của riêng lực cản bình phương, nên khung hình dài cũng không vọt số
        let slowed = 1.0 / (1.0 + self.drag() * length(speed) * self.dt / self.mass);
        speed = speed.map(|n| n * slowed);
        if resting {
            let kept = 1.0 / (1.0 + self.settle * self.dt);
            speed[0] *= kept;
            speed[2] *= kept;
        }
        self.velocity = std::array::from_fn(|k| speed[k] + current[k]);
    }
}

/// JavaScript giữ con trỏ trả về, ghi số vào đó rồi gọi `body_step` mỗi khung
#[unsafe(no_mangle)]
pub extern "C" fn body_create() -> Box<Body> {
    Box::default()
}

#[unsafe(no_mangle)]
pub extern "C" fn body_step(body: &mut Body) {
    body.step();
}

#[cfg(test)]
#[path = "lib_test.rs"]
mod tests;
