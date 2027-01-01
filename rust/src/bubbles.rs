//! Bong bóng vật lý, chuyển nguyên từ BubblePhysics của engine (bubbles.js): nổi theo cỡ, nở ra khi
//! lên cao, lượn xoắn, trôi theo dòng, vỡ ở mặt sóng.

use crate::random::Random;

const G: f64 = 9.81;
/// Độ nhớt nước biển
const NU: f64 = 1.05e-6;
/// Sức căng bề mặt chia khối lượng riêng
const SIGMA_RHO: f64 = 0.073 / 1025.0;
/// Áp suất khí quyển tính bằng mét nước biển
const AIR: f64 = 10.06;
/// NU^(4/3) / (0.14425^2 * G^(5/3)), tính sẵn vì powf không dùng được trong hằng số
const VISCOUS: f64 = 1.1408776600635346e-8;

struct State {
    /// r^3 x áp suất, không đổi suốt đời bong bóng
    gas: f32,
    phase: f32,
    beat: f32,
    age: f32,
}

pub struct BubblePhysics {
    /// x, y, z, bán kính của các bong bóng còn sống
    pub data: Vec<[f32; 4]>,
    /// Bong bóng vỡ trong lần `update` vừa rồi: x, mặt nước, z, bán kính
    pub pops: Vec<[f32; 4]>,
    state: Vec<State>,
    max: usize,
    random: Random,
}

/// Tốc độ nổi (m/s) theo bán kính (m). Công thức gộp của Park và cộng sự (2017).
pub fn rise_speed(radius: f64) -> f64 {
    let d = 2.0 * radius;
    let small = 144.0 * NU * NU / (G * G * d.powi(4));
    let middle = VISCOUS / d.powi(3);
    let large = 1.0 / (2.14 * SIGMA_RHO / d + 0.505 * G * d);
    1.0 / (small + middle + large).sqrt()
}

impl BubblePhysics {
    pub fn new(max: usize, seed: u32) -> Self {
        Self {
            data: Vec::with_capacity(max),
            pops: Vec::with_capacity(max),
            state: Vec::with_capacity(max),
            max,
            random: Random::new(seed),
        }
    }

    /// Trả về false khi đã đầy
    pub fn add(&mut self, [x, y, z]: [f64; 3], radius: f64) -> bool {
        if self.data.len() >= self.max {
            return false;
        }
        self.data.push([x as f32, y as f32, z as f32, radius as f32]);
        self.state.push(State {
            gas: (radius.powi(3) * (AIR - y)) as f32,
            phase: (self.random.next() * 6.283) as f32,
            beat: (25.0 + 12.0 * self.random.next()) as f32,
            age: 0.0,
        });
        true
    }

    fn normal(&mut self) -> f64 {
        let far = (-2.0 * (1.0 - self.random.next()).ln()).sqrt();
        far * (6.283 * self.random.next()).cos()
    }

    /// Một hơi thở: rất nhiều bọt nhỏ, vài bong bóng to. `size` là bán kính giữa (m); bản gốc mặc định
    /// `spread` 0.05, `size` 0.0035.
    pub fn emit(&mut self, [x, y, z]: [f64; 3], count: usize, spread: f64, size: f64) {
        for _ in 0..count {
            let radius = (size * (self.normal() * 0.75).exp()).min(0.03);
            let at = [x + self.normal() * spread, y + self.normal() * spread * 0.6, z + self.normal() * spread];
            if !self.add(at, radius) {
                return;
            }
        }
    }

    /// `flow(x, y, z)`: vận tốc nước. `surface(x, z)`: độ cao mặt nước. Cả hai tính ở thời điểm của khung này.
    pub fn update(&mut self, dt: f64, flow: impl Fn(f32, f32, f32) -> [f32; 3], surface: impl Fn(f32, f32) -> f32) {
        self.pops.clear();
        // Đi lùi để con cuối lấp vào chỗ trống luôn là con đã tính rồi
        for n in (0..self.data.len()).rev() {
            let bubble = &mut self.data[n];
            let state = &mut self.state[n];
            let [x, y, z, r] = bubble.map(f64::from);
            let water = flow(bubble[0], bubble[1], bubble[2]).map(f64::from);

            // Từ cỡ 1 mm trở lên bong bóng lượn xoắn; càng to càng chậm nhịp, chỏm cầu lớn thì đi thẳng
            let swirl = if r > 0.0007 { (r * 1.5).min(0.006) } else { 0.0 };
            let a = state.phase as f64;
            let b = a + state.beat as f64 * (0.003 / r).sqrt().min(1.0) * dt;
            let start = 1.0 - (-12.0 * (state.age as f64 + dt / 2.0)).exp();
            bubble[0] = (x + (water[0] * dt + swirl * (b.cos() - a.cos()))) as f32;
            bubble[1] = (y + (rise_speed(r) * start + water[1]) * dt) as f32;
            bubble[2] = (z + (water[2] * dt + swirl * (b.sin() - a.sin()))) as f32;
            bubble[3] = (state.gas as f64 / (AIR - (bubble[1] as f64).min(0.0))).cbrt() as f32;
            state.phase = (b % 6.283185307) as f32;
            state.age = (state.age as f64 + dt) as f32;

            let top = surface(bubble[0], bubble[2]);
            if bubble[1] >= top {
                self.pops.push([bubble[0], top, bubble[2], bubble[3]]);
                self.data.swap_remove(n);
                self.state.swap_remove(n);
            }
        }
    }
}

#[cfg(test)]
#[path = "bubbles_test.rs"]
mod tests;
