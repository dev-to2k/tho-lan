//! Thân người chơi: vị trí, vận tốc, hướng nhìn, chuyển nguyên luật từ src/engine/player.ts.
//! Thứ tự mỗi khung như game.ts: look, move_by, keep_inside, lấy độ cao sóng tại chỗ mới, float, collide.

use crate::ground::Ground;

const LOOK_SPEED: f64 = 0.0022;
const SURFACE_Y: f64 = 0.17; // mắt khi nổi
const BODY_CLEARANCE: f64 = 0.45;
const MAX_PITCH: f64 = 1.45;
const SWAY: f64 = 0.006;

type Vec3 = [f64; 3];

pub struct Controls {
    /// -1..1 trái/phải
    pub move_x: f64,
    /// -1..1 lùi/tiến
    pub move_y: f64,
    /// -1..1 chìm/nổi
    pub vertical: f64,
    /// Pixel tích lũy từ khung trước, bên gọi tự đặt lại về 0
    pub look_dx: f64,
    pub look_dy: f64,
    pub sprint: bool,
    pub sneak: bool,
}

pub struct SwimStats {
    pub swim_speed: f64,
    pub sprint_mult: f64,
    pub sneak_speed: f64,
}

#[derive(Clone, Copy)]
pub struct Obstacle {
    pub center: Vec3,
    pub radius: f64,
}

pub struct Swimmer {
    pub position: Vec3,
    pub velocity: Vec3,
    pub yaw: f64,
    pub pitch: f64,
    wish: Vec3,
    right: Vec3,
}

fn dot(a: Vec3, b: Vec3) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

impl Swimmer {
    pub fn new() -> Self {
        Self {
            position: [0.8, SURFACE_Y, 2.2],
            velocity: [0.0; 3],
            yaw: std::f64::consts::PI,
            pitch: -0.25,
            wish: [0.0; 3],
            right: [0.0; 3],
        }
    }

    pub fn speed(&self) -> f64 {
        dot(self.velocity, self.velocity).sqrt()
    }

    pub fn at_surface(&self) -> bool {
        self.position[1] > -0.12
    }

    pub fn look(&mut self, controls: &Controls) {
        self.yaw -= controls.look_dx * LOOK_SPEED;
        self.pitch = (self.pitch - controls.look_dy * LOOK_SPEED).clamp(-MAX_PITCH, MAX_PITCH);
    }

    pub fn move_by(&mut self, controls: &Controls, stats: &SwimStats, dt: f64) {
        let (sin_yaw, cos_yaw) = self.yaw.sin_cos();
        let (sin_pitch, cos_pitch) = self.pitch.sin_cos();
        let forward = [-sin_yaw * cos_pitch, sin_pitch, -cos_yaw * cos_pitch];
        self.right = [cos_yaw, 0.0, -sin_yaw];
        let mut wish: Vec3 = std::array::from_fn(|k| forward[k] * controls.move_y + self.right[k] * controls.move_x);
        wish[1] += controls.vertical;
        let length = dot(wish, wish);
        if length > 1.0 {
            wish = wish.map(|n| n * (1.0 / length.sqrt()));
        }
        let top = top_speed(controls, stats);
        self.wish = wish.map(|n| n * top);
        // nước cản: tăng tốc vừa, trôi thêm một đoạn khi thả phím
        let response = if dot(self.wish, self.wish) > 0.001 { 2.6 } else { 1.5 };
        let blend = 1.0 - (-response * dt).exp();
        for k in 0..3 {
            self.velocity[k] += (self.wish[k] - self.velocity[k]) * blend;
            self.position[k] += self.velocity[k] * dt;
        }
    }

    /// Vùng rộng width x length, thuyền ở giữa cạnh nông
    pub fn keep_inside(&mut self, half_width: f64, length: f64, dt: f64) {
        let push = |over: f64| over.min(5.0) * 0.9 * dt;
        let [x, _, z] = &mut self.position;
        if *x > half_width - 5.0 {
            *x -= push(*x - half_width + 5.0);
        }
        if *x < -half_width + 5.0 {
            *x += push(-half_width + 5.0 - *x);
        }
        if *z > length - 5.0 {
            *z -= push(*z - length + 5.0);
        }
        if *z < -7.0 {
            *z += push(-7.0 - *z);
        }
    }

    /// Ở sát mặt nước mà không chủ động lặn thì phổi đầy hơi tự đẩy lên
    pub fn float(&mut self, water_top: f64, dt: f64) {
        if self.position[1] < water_top - 0.45 || self.wish[1] < -0.25 {
            return;
        }
        self.position[1] += (water_top + SURFACE_Y - self.position[1]) * (dt * 5.0).min(1.0);
    }

    pub fn collide(&mut self, ground: &Ground, obstacles: &[Obstacle], water_top: f64) {
        let rocks = obstacles.iter().map(|rock| (rock.center, rock.radius));
        push_out(&mut self.position, &mut self.velocity, rocks, |x, z| ground.height(x, z), water_top);
    }

    /// Vị trí mắt và góc xoay x, y, z theo thứ tự YXZ
    pub fn camera(&self, time: f64, bobbing: f64) -> (Vec3, Vec3) {
        let [x, y, z] = self.position;
        let rotation = [
            self.pitch + (time * 0.9).sin() * SWAY,
            self.yaw + (time * 0.63).sin() * SWAY,
            -dot(self.velocity, self.right) * 0.035 + (time * 0.5).sin() * SWAY,
        ];
        ([x, y + bobbing, z], rotation)
    }
}

/// Đẩy thân người ra khỏi đá, đáy và mặt nước
pub fn push_out(p: &mut Vec3, velocity: &mut Vec3, rocks: impl Iterator<Item = (Vec3, f64)>, height: impl Fn(f64, f64) -> f64, water_top: f64) {
    for (center, radius) in rocks {
        let reach = radius + 0.3;
        let away: Vec3 = std::array::from_fn(|k| p[k] - center[k]);
        let distance = dot(away, away).sqrt();
        if distance < reach && distance > 0.001 {
            *p = std::array::from_fn(|k| away[k] * (reach / distance) + center[k]);
        }
    }
    let floor = height(p[0], p[2]) + BODY_CLEARANCE;
    if p[1] < floor {
        p[1] = floor;
        velocity[1] = velocity[1].max(0.0);
    }
    let top = water_top + SURFACE_Y;
    if p[1] > top {
        p[1] = top;
        velocity[1] = velocity[1].min(0.0);
    }
}

fn top_speed(controls: &Controls, stats: &SwimStats) -> f64 {
    if controls.sneak {
        stats.sneak_speed
    } else if controls.sprint {
        stats.swim_speed * stats.sprint_mult
    } else {
        stats.swim_speed
    }
}

#[cfg(test)]
#[path = "swimmer_test.rs"]
mod tests;
