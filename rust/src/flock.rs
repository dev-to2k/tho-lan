//! Đàn cá, chuyển nguyên luật từ src/world/flock.ts. Tính bằng f64, lưu bằng f32 như bản gốc
//! để hai bản ra cùng quỹ đạo.

use crate::ground::Ground;
use crate::random::Random;

const FLOOR_GAP: f64 = 0.45;
const SURFACE_GAP: f64 = 0.6;
/// Mặc định bên JavaScript truyền sang
#[cfg(test)]
pub const FEAR_RADIUS: f64 = 2.5;
const BURST: f64 = 3.2;
const MAX_PITCH: f64 = 0.45;
const NEIGHBOURS: usize = 7;
const GROUND_EVERY: usize = 6;

#[derive(Clone, Copy)]
pub struct Spec {
    pub count: usize,
    pub length: f64,
    pub center: [f64; 3],
    pub roam: f64,
    pub spread: f64,
    pub speed: f64,
    pub align: f64,
    /// Thợ lặn vào trong khoảng này thì cá né, mét
    pub shy: f64,
}

pub struct Flock {
    pub spec: Spec,
    pub position: Vec<[f32; 3]>,
    pub velocity: Vec<[f32; 3]>,
    pub beat: Vec<f32>,
    pub bend: Vec<f32>,
    pub size: Vec<f32>,
    fear: Vec<f32>,
    wander: Vec<f32>,
    floor: Vec<f32>,
    step: usize,
}

fn length3(x: f64, y: f64, z: f64) -> f64 {
    at_least((x * x + y * y + z * z).sqrt())
}

fn length2(x: f64, z: f64) -> f64 {
    at_least((x * x + z * z).sqrt())
}

/// Tránh chia cho 0
fn at_least(length: f64) -> f64 {
    if length == 0.0 { 1e-3 } else { length }
}

impl Flock {
    pub fn new(spec: Spec, seed: u32) -> Self {
        let mut random = Random::new(seed);
        let count = spec.count;
        let beat = (0..count).map(|_| (random.next() * 6.28) as f32).collect();
        let size = (0..count).map(|_| (0.82 + random.next() * 0.36) as f32).collect();
        let wander = (0..count).map(|_| (random.next() * 6.28) as f32).collect();
        let mut flock = Self {
            spec,
            position: vec![[0.0; 3]; count],
            velocity: vec![[0.0; 3]; count],
            beat,
            bend: vec![0.0; count],
            size,
            fear: vec![0.0; count],
            wander,
            floor: vec![f32::NEG_INFINITY; count],
            step: 0,
        };
        let target = flock.leader(0.0);
        let heading = random.next() * 6.28;
        for i in 0..count {
            let angle = if spec.align > 0.5 { heading } else { random.next() * 6.28 };
            let mut around = |middle: f64, reach: f64| (middle + (random.next() + random.next() - 1.0) * reach) as f32;
            flock.position[i] = [
                around(target[0], spec.spread),
                around(spec.center[1], spec.spread * 0.45),
                around(target[2], spec.spread),
            ];
            flock.velocity[i] = [(angle.sin() * spec.speed) as f32, 0.0, (angle.cos() * spec.speed) as f32];
        }
        flock
    }

    /// Điểm cả đàn đuổi theo: vòng lượn méo, không lặp rõ
    fn leader(&self, time: f64) -> [f64; 3] {
        let Spec { center, roam, speed, .. } = self.spec;
        if roam == 0.0 {
            return center;
        }
        let angle = (time * speed * 0.8) / roam;
        let radius = roam * (1.0 + 0.3 * (angle * 2.3 + 1.0).sin());
        [center[0] + angle.cos() * radius, center[1] + (angle * 1.7).sin() * 0.6, center[2] + angle.sin() * radius]
    }

    pub fn update(&mut self, time: f64, dt: f64, ground: &Ground, diver: [f64; 3]) {
        if dt <= 0.0 {
            return;
        }
        let delta = dt.min(0.05);
        let goal = self.leader(time);
        self.step += 1;
        for i in 0..self.spec.count {
            self.update_fish(i, delta, goal, ground, diver);
        }
    }

    fn update_fish(&mut self, i: usize, dt: f64, goal: [f64; 3], ground: &Ground, diver: [f64; 3]) {
        let spec = self.spec;
        let gap = spec.length * 1.5;
        let p = self.position[i].map(f64::from);
        let v = self.velocity[i].map(f64::from);
        let phase = i as f64;

        let (mut push, mut along_x, mut along_z) = ([0.0; 3], 0.0, 0.0);
        let stride = 1 + ((self.step >> 3) % 5);
        for k in 1..=NEIGHBOURS {
            // đổi hàng xóm dần theo khung hình để ai cũng được xét tới
            let b = (i + k * stride) % spec.count;
            if b == i {
                continue;
            }
            let other = self.position[b].map(f64::from);
            let [dx, dy, dz] = [p[0] - other[0], p[1] - other[1], p[2] - other[2]];
            let near = length3(dx, dy, dz);
            if near < gap {
                let force = (1.0 - near / gap) / near;
                push[0] += dx * force;
                push[1] += dy * force;
                push[2] += dz * force;
            }
            along_x += f64::from(self.velocity[b][0]);
            along_z += f64::from(self.velocity[b][2]);
        }

        let home = [goal[0] - p[0], goal[1] - p[1], goal[2] - p[2]];
        let away = length2(home[0], home[2]);
        // trong vòng tản thì thong thả, ra ngoài mới bị kéo về
        let pull = ((away / spec.spread).powi(2) * 0.6).min(1.5) / away;
        let mut wander = f64::from(self.wander[i]);
        wander += ((wander * 3.1 + self.step as f64 * 0.013 + phase).sin() * 0.9 + 0.15) * dt;
        self.wander[i] = wander as f32;
        wander = f64::from(self.wander[i]);
        let loose = 1.0 - spec.align * 0.75;
        let roam_x = (wander + phase).sin() * loose;
        let roam_z = (wander + phase).cos() * loose;

        let scare = [p[0] - diver[0], p[1] - diver[1], p[2] - diver[2]];
        let distance = length3(scare[0], scare[1], scare[2]);
        let danger = (1.0 - distance / spec.shy).max(0.0);
        // giật mình tức thì, nguôi từ từ
        self.fear[i] = danger.max(f64::from(self.fear[i]) - dt * 0.5) as f32;
        let fear = f64::from(self.fear[i]);

        let along = length2(along_x, along_z);
        let wish_x = home[0] * pull + roam_x * 0.5 + push[0] * 1.4 + (along_x / along) * spec.align + (scare[0] / distance) * danger * 6.0;
        let wish_z = home[2] * pull + roam_z * 0.5 + push[2] * 1.4 + (along_z / along) * spec.align + (scare[2] / distance) * danger * 6.0;
        let mut wish_y = home[1] * 0.35 + push[1] * 0.8 + (scare[1] / distance) * danger * 1.5 + (wander * 0.7 + phase * 2.4).sin() * 0.12 * spec.spread;

        let speed = length2(v[0], v[2]);
        // nhìn trước một thân rưỡi để ngóc lên trước khi chạm đá
        let look = (0.6 + spec.length) / speed;
        if self.floor[i] == f32::NEG_INFINITY || (self.step + i) % GROUND_EVERY == 0 {
            self.floor[i] = ground.height(p[0], p[2]).max(ground.height(p[0] + v[0] * look, p[2] + v[2] * look)) as f32;
        }
        let bottom = f64::from(self.floor[i]);
        let floor = bottom + FLOOR_GAP;
        if p[1] < floor {
            wish_y += (floor - p[1]) * 5.0;
        }
        if p[1] > -SURFACE_GAP {
            wish_y -= 2.0;
        }

        let cruise = spec.speed * (0.75 + 0.25 * (wander * 2.0 + phase).sin()) * (1.0 + fear * BURST);

        // quay đầu có giới hạn, sợ thì quay gắt
        let before = v[0].atan2(v[2]);
        let off = wish_x.atan2(wish_z) - before;
        let turn = off.sin().atan2(off.cos());
        let max_turn = (1.6 + fear * 9.0) * dt;
        let turned = (turn * (dt * 4.0).min(1.0)).max(-max_turn).min(max_turn);
        let heading = before + turned;
        let now = speed + (cruise - speed) * (dt * (1.2 + fear * 8.0)).min(1.0);
        let climb = (wish_y * 0.5).max(-now * MAX_PITCH).min(now * MAX_PITCH);
        let velocity = [heading.sin() * now, v[1] + (climb - v[1]) * (dt * 2.5).min(1.0), heading.cos() * now].map(|n| n as f32);
        self.velocity[i] = velocity;

        let moved = velocity.map(f64::from);
        self.position[i] = [
            (p[0] + moved[0] * dt) as f32,
            (p[1] + moved[1] * dt).max(bottom + FLOOR_GAP * 0.5).min(-SURFACE_GAP * 0.5) as f32,
            (p[2] + moved[2] * dt) as f32,
        ];
        // cá nhỏ quẫy nhanh, bơi nhanh quẫy nhanh
        self.beat[i] = (f64::from(self.beat[i]) + (2.2 + (now / spec.length) * 1.5) * dt * 2.0) as f32;
        let bend = f64::from(self.bend[i]);
        self.bend[i] = (bend + ((turned / dt / 3.0).clamp(-1.0, 1.0) - bend) * (dt * 6.0).min(1.0)) as f32;
    }
}

#[cfg(test)]
#[path = "flock_test.rs"]
mod tests;
