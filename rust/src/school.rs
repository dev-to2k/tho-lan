//! Đưa đàn cá thành ma trận để vẽ, theo School.update trong src/world/fish.ts.

use crate::flock::Flock;
use crate::cull::{inside, Planes, ShadowBox};
use crate::frame::{DrawList, Pass};
use crate::flow::Flow;
use crate::ground::Ground;
use crate::school_forces::{self, Rock};

/// sin 25 độ: cá đi lên xuống vẫn giữ thân gần ngang
const MAX_RISE: f32 = 0.422_618_26;

pub struct School {
    pub flock: Flock,
    pub levels: usize,
    pub casts_shadow: bool,
    /// Xa hơn thì dùng lưới nhẹ
    pub detail: f64,
    /// Xa hơn thì không vẽ
    pub reach: f64,
    /// Vị trí của đàn trong danh sách các lô
    pub batch: u32,
    /// Đá trong tầm bơi của đàn
    pub rocks: Vec<Rock>,
}

/// Mọi thứ quanh đàn cá trong khung này
pub struct Water<'a> {
    pub time: f64,
    pub dt: f64,
    pub ground: &'a Ground,
    pub diver: [f64; 3],
    pub flow: Option<&'a Flow>,
    /// Khung nhìn đã nới thêm `margin` mét
    pub planes: &'a Planes,
    pub margin: f32,
}

impl School {
    pub fn update(&mut self, water: &Water, shadow: &ShadowBox, out: &mut DrawList) {
        let &Water { time, dt, ground, diver, flow, planes, margin } = water;
        let spec = self.flock.spec;
        let away = ((spec.center[0] - diver[0]).powi(2) + (spec.center[2] - diver[2]).powi(2)).sqrt();
        if away > self.reach + spec.roam * 1.3 + spec.spread {
            return;
        }
        self.flock.update(time, dt, ground, diver);
        if !self.rocks.is_empty() || flow.is_some() {
            school_forces::apply(&mut self.flock, &self.rocks, flow, time, dt);
        }
        self.list(Pass::Image, diver, |at, radius| inside(planes, at, radius + margin), out);
        if self.casts_shadow {
            self.list(Pass::Shadow, diver, |at, radius| shadow.touches(at, radius), out);
        }
    }

    fn list(&self, pass: Pass, diver: [f64; 3], seen: impl Fn([f32; 3], f32) -> bool, out: &mut DrawList) {
        let radius = self.flock.spec.length as f32;
        for level in 0..self.levels {
            let first = out.begin();
            for (i, position) in self.flock.position.iter().enumerate() {
                let p = position.map(f64::from);
                let distance = ((p[0] - diver[0]).powi(2) + (p[1] - diver[1]).powi(2) + (p[2] - diver[2]).powi(2)).sqrt();
                let wanted = if distance > self.detail { self.levels - 1 } else { 0 };
                if distance <= self.reach && wanted == level && seen(*position, radius) {
                    out.push(self.matrix(i), [self.flock.beat[i], self.flock.bend[i], 0.0, 0.0]);
                }
            }
            out.end(pass, self.batch, level as u32, first);
        }
    }

    /// Mũi theo hướng bơi, nghiêng mình vào phía trong khi quay đầu (thứ tự xoay YXZ).
    /// sin, cos lấy thẳng từ vận tốc nên không cần đổi qua góc rồi đổi lại.
    fn matrix(&self, i: usize) -> [f32; 16] {
        let [vx, vy, vz] = self.flock.velocity[i];
        let flat = (vx * vx + vz * vz).sqrt().max(1e-6);
        let speed = (flat * flat + vy * vy).sqrt();
        let (sy, cy) = (vx / flat, vz / flat);
        let sx = (-vy / speed).max(-MAX_RISE).min(MAX_RISE);
        let cx = (1.0 - sx * sx).sqrt();
        let (sz, cz) = (-self.flock.bend[i] * 0.35).sin_cos();
        let s = self.flock.spec.length as f32 * self.flock.size[i];
        let [x, y, z] = self.flock.position[i];
        [
            (cy * cz + sy * sx * sz) * s, (cx * sz) * s, (cy * sx * sz - sy * cz) * s, 0.0,
            (sy * sx * cz - cy * sz) * s, (cx * cz) * s, (sy * sz + cy * sx * cz) * s, 0.0,
            (sy * cx) * s, -sx * s, (cy * cx) * s, 0.0,
            x, y, z, 1.0,
        ]
    }
}
