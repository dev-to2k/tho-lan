//! Bong bóng thở và bụi cát của game, chuyển nguyên từ src/world/particles.ts. Tính bằng f64, lưu f32
//! đúng chỗ bản gốc lưu. Tuyết biển không có ở đây vì chạy trọn trong shader.

use crate::random::Random;
use std::f64::consts::TAU;

const MAX_BUBBLES: usize = 260;
const BUBBLE_LIFE: f32 = 14.0;
const MAX_PUFFS: usize = 64;
const PUFF_LIFE: f64 = 3.2;

/// Chỗ đọc các hạt còn sống: hai mảng vec4 cùng số phần tử
#[repr(C)]
pub struct ParticleList {
    place: *const [f32; 4],
    look: *const [f32; 4],
    live: usize,
}

impl ParticleList {
    pub fn of(place: &[[f32; 4]], look: &[[f32; 4]]) -> Self {
        Self { place: place.as_ptr(), look: look.as_ptr(), live: place.len() }
    }
}

/// Bán kính nở mấy lần khi áp suất đổi (mét nước): thể tích tỉ lệ nghịch áp suất. Như src/world/bubble.ts
fn swell(from: f64, to: f64) -> f64 {
    (from / to).cbrt()
}

/// Tốc độ nổi (m/s) theo bán kính (m)
fn rise(radius: f64) -> f64 {
    (0.71 * (9.81 * 2.0 * radius).sqrt()).clamp(0.22, 0.7)
}

#[derive(Clone, Copy, Default)]
struct Bubble {
    life: f32,
    size: f32,
    /// Áp suất lúc sinh ra, mét nước
    pressure: f32,
    position: [f64; 3],
}

pub struct Bubbles {
    /// x, y, z, bán kính. Chỉ gồm các hạt còn sống, cùng thứ tự với `look`.
    pub place: Vec<[f32; 4]>,
    /// mầm, độ đậm, 0, 0
    pub look: Vec<[f32; 4]>,
    bubbles: [Bubble; MAX_BUBBLES],
    next: usize,
    random: Random,
}

impl Bubbles {
    pub fn new(seed: u32) -> Self {
        Self {
            place: Vec::with_capacity(MAX_BUBBLES),
            look: Vec::with_capacity(MAX_BUBBLES),
            bubbles: [Bubble::default(); MAX_BUBBLES],
            next: 0,
            random: Random::new(seed),
        }
    }

    pub fn emit(&mut self, origin: [f64; 3], count: usize, spread: f64) {
        for _ in 0..count {
            let size = 0.0014 + self.random.next().powi(3) * 0.0286;
            self.bubbles[self.next] = Bubble {
                life: BUBBLE_LIFE,
                size: size as f32,
                pressure: (10.0 + (-origin[1]).max(0.0)) as f32,
                position: origin.map(|n| n + (self.random.next() - 0.5) * spread),
            };
            self.next = (self.next + 1) % MAX_BUBBLES;
        }
    }

    pub fn update(&mut self, dt: f64, time: f64) {
        self.place.clear();
        self.look.clear();
        for (k, bubble) in self.bubbles.iter_mut().enumerate() {
            if bubble.life <= 0.0 {
                continue;
            }
            bubble.life = (bubble.life as f64 - dt) as f32;
            let k = k as f64;
            let [x, y, z] = &mut bubble.position;
            let size = bubble.size as f64 * swell(bubble.pressure as f64, 10.0 + (-*y).max(0.0));
            *y += rise(size) * dt;
            // bọt vừa đi ngoằn ngoèo, bọt li ti đi thẳng
            let sway = (size * 20.0).min(0.13) * dt;
            *x += (time * 6.0 + k * 1.7).sin() * sway;
            *z += (time * 5.0 + k * 2.3).cos() * sway;
            if *y > -0.05 {
                bubble.life = 0.0;
            }
            if bubble.life <= 0.0 {
                continue;
            }
            self.place.push([*x as f32, *y as f32, *z as f32, size as f32]);
            self.look.push([(k * 2.4) as f32, bubble.life.min(1.0), 0.0, 0.0]);
        }
    }
}

#[derive(Clone, Copy, Default)]
struct Puff {
    life: f32,
    size: f32,
    ground: f32,
    position: [f64; 3],
    velocity: [f64; 3],
}

pub struct SandPuff {
    /// x, y, z, cỡ. Chỉ gồm các đám còn sống, cùng thứ tự với `look`.
    pub place: Vec<[f32; 4]>,
    /// mầm, tuổi 0..1, độ cao mặt cát, 0
    pub look: Vec<[f32; 4]>,
    puffs: [Puff; MAX_PUFFS],
    next: usize,
    random: Random,
}

impl SandPuff {
    pub fn new(seed: u32) -> Self {
        Self {
            place: Vec::with_capacity(MAX_PUFFS),
            look: Vec::with_capacity(MAX_PUFFS),
            puffs: [Puff::default(); MAX_PUFFS],
            next: 0,
            random: Random::new(seed),
        }
    }

    /// `origin` nằm ngay trên mặt cát, `spread` là bề rộng đám bụi tính bằng mét
    pub fn emit(&mut self, origin: [f64; 3], count: usize, spread: f64) {
        for _ in 0..count {
            // Thứ tự gọi random phải giữ đúng như bản gốc
            let (sin, cos) = (self.random.next() * TAU).sin_cos();
            let reach = self.random.next().sqrt();
            let push = spread * (0.5 + reach * 1.5);
            let life = PUFF_LIFE * (0.75 + self.random.next() * 0.25);
            let size = spread * (0.5 + self.random.next() * 0.5);
            let lift = 0.02 + self.random.next() * spread * 0.15;
            let aside = reach * spread * 0.3;
            self.puffs[self.next] = Puff {
                life: life as f32,
                size: size as f32,
                ground: (origin[1] - 0.03) as f32,
                position: [origin[0] + cos * aside, origin[1] + lift, origin[2] + sin * aside],
                velocity: [cos * push, spread * (0.9 + (1.0 - reach) * 2.6), sin * push],
            };
            self.next = (self.next + 1) % MAX_PUFFS;
        }
    }

    pub fn update(&mut self, dt: f64) {
        self.place.clear();
        self.look.clear();
        let drag = (-2.6 * dt).exp();
        for (k, puff) in self.puffs.iter_mut().enumerate() {
            if puff.life <= 0.0 {
                continue;
            }
            puff.life = (puff.life as f64 - dt) as f32;
            if puff.life <= 0.0 {
                continue;
            }
            let age = 1.0 - puff.life as f64 / PUFF_LIFE;
            // bung nhanh, bị nước hãm lại, rồi lắng xuống
            for (p, v) in puff.position.iter_mut().zip(&mut puff.velocity) {
                *v *= drag;
                *p += *v * dt;
            }
            puff.position[1] -= 0.035 * dt;
            let [x, y, z] = puff.position.map(|n| n as f32);
            self.place.push([x, y, z, (puff.size as f64 * (0.45 + 1.5 * age.sqrt())) as f32]);
            self.look.push([(k + 1) as f32, age as f32, puff.ground, 0.0]);
        }
    }
}

#[cfg(test)]
#[path = "particles_test.rs"]
mod tests;
