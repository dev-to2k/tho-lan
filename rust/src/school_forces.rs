//! Cá lượn tránh đá và trôi theo dòng chảy, theo `SchoolForces` trong school.js của engine.
//! Gọi ngay sau `Flock::update`. Tính f64, lưu f32 sau từng bước như bản gốc.

use crate::flock::{Flock, Spec};
use crate::flow::Flow;
use std::f64::consts::FRAC_PI_2;

/// Quay gắt nhất khi tránh đá, radian/s
const TURN: f64 = 6.0;
const UPSTREAM_TURN: f64 = 2.5;
const UPSTREAM_EASE: f64 = 4.0;

/// Tâm x, y, z và bán kính
pub type Rock = [f32; 4];

pub fn apply(flock: &mut Flock, rocks: &[Rock], flow: Option<&Flow>, time: f64, dt: f64) {
    if dt <= 0.0 {
        return;
    }
    let step = dt.min(0.05); // cùng giới hạn với Flock
    let spec = flock.spec;
    let upstream = flow.and_then(|flow| Upstream::new(flow.current, &spec, step));
    let fish = flock.position.iter_mut().zip(&mut flock.velocity).zip(&mut flock.beat).zip(&mut flock.bend);
    for (((p, v), beat), bend) in fish {
        if let Some(flow) = flow {
            let water = flow.flow_at(p.map(f64::from), time);
            for (at, water) in p.iter_mut().zip(water) {
                add(at, water * step);
            }
        }
        if let Some(upstream) = &upstream {
            upstream.hold(p, v, beat, bend, &spec, step);
        }
        avoid(p, v, bend, rocks, &spec, step);
    }
}

/// Những tảng đá đàn này có thể bơi tới
pub fn rocks_near(spec: &Spec, rocks: &[Rock]) -> Vec<Rock> {
    let reach = spec.roam * 1.3 + spec.spread * 2.0 + 2.0;
    let near = |[x, _, z, radius]: &&Rock| flat(f64::from(*x) - spec.center[0], f64::from(*z) - spec.center[2]) < reach + f64::from(*radius);
    rocks.iter().filter(near).copied().collect()
}

/// Cá ở yên một chỗ thì quay đầu ngược dòng và bơi vừa đủ để không bị cuốn
struct Upstream {
    current: [f64; 2],
    /// Góc quay lớn nhất trong khung này
    most: f64,
    /// tan của góc lệch mà từ đó trở lên là quay hết cỡ
    full: f64,
}

impl Upstream {
    fn new(current: [f64; 2], spec: &Spec, dt: f64) -> Option<Self> {
        let strength = flat(current[0], current[1]);
        let hold = (strength / spec.speed).min(1.0) * (1.0 - spec.align);
        let rate = UPSTREAM_TURN * hold;
        (strength >= 1e-3).then(|| Self { current, most: rate * dt, full: (rate / UPSTREAM_EASE).tan() })
    }

    fn hold(&self, p: &mut [f32; 3], v: &mut [f32; 3], beat: &mut f32, bend: &mut f32, spec: &Spec, dt: f64) {
        let [cx, cz] = self.current;
        let [vx, _, vz] = v.map(f64::from);
        let speed = flat(vx, vz);
        if speed < 1e-4 {
            return;
        }
        // góc lệch so với hướng ngược dòng là atan2(cross, dot), chỉ tính khi chưa phải quay hết cỡ
        let (cross, dot) = (vx * cz - vz * cx, -(vx * cx + vz * cz));
        let angle = if dot <= 0.0 || cross.abs() >= dot * self.full {
            self.most.copysign(cross)
        } else {
            cross.atan2(dot) * dt * UPSTREAM_EASE
        };
        turn(v, bend, angle, dt);
        let [vx, _, vz] = v.map(f64::from);
        let against = -(vx * cx + vz * cz) / speed;
        let extra = (against - speed * 0.7).max(0.0);
        add(&mut p[0], vx / speed * extra * dt);
        add(&mut p[2], vz / speed * extra * dt);
        add(beat, extra / spec.length * 3.0 * dt); // gắng sức thì quẫy nhanh, cùng tỉ lệ với Flock
    }
}

fn avoid(p: &mut [f32; 3], v: &mut [f32; 3], bend: &mut f32, rocks: &[Rock], spec: &Spec, dt: f64) {
    let [x, y, z] = p.map(f64::from);
    let [vx, _, vz] = v.map(f64::from);
    let speed = match flat(vx, vz) {
        0.0 => 1e-4,
        speed => speed,
    };
    let (hx, hz) = (vx / speed, vz / speed);
    let body = spec.length * 0.5;
    let clear = body + 0.25;
    let look = 0.5 + speed * 1.3;
    let (mut urgent, mut angle, mut inside) = (0.0, 0.0, false);
    for rock in rocks {
        let [rx, ry, rz, radius] = rock.map(f64::from);
        let (dx, dy, dz, reach) = (rx - x, ry - y, rz - z, radius + clear);
        let away2 = dx * dx + dz * dz;
        // loại phần lớn đá trước khi phải khai căn
        if away2 > (reach + look) * (reach + look) {
            continue;
        }
        let wide = reach * reach - dy * dy; // lát cắt của tảng đá ở đúng độ sâu con cá
        if wide <= 0.0 {
            continue;
        }
        inside |= away2 + dy * dy < reach * reach;
        let (ring, away) = (wide.sqrt(), away2.sqrt());
        let near = 1.0 - (away - ring).max(0.0) / look;
        if near <= urgent {
            continue; // gồm cả đá xa quá tầm nhìn
        }
        let (ahead, side) = (dx * hx + dz * hz, dx * hz - dz * hx); // side > 0: đá nằm phía góc tăng
        let edge = if away <= ring {
            FRAC_PI_2 + 0.3
        } else if ahead > 0.0 && side.abs() < ring {
            (ring / away).asin()
        } else {
            continue; // đường bơi không cắt tảng đá
        };
        let need = edge - side.abs().atan2(ahead); // quay bao nhiêu thì vừa lướt qua mép
        if need > 0.0 {
            urgent = near;
            angle = if side > 0.0 { -need } else { need };
        }
    }
    if urgent > 0.0 {
        let most = TURN * (0.25 + 0.75 * urgent) * dt;
        turn(v, bend, angle.max(-most).min(most), dt);
    }
    // Chốt chặn cuối: bị dồn hay bị nước đẩy vào thì đặt lại ở mặt đá. Hai lượt cho khe giữa hai tảng.
    if inside && push_out(p, rocks, body) {
        push_out(p, rocks, body);
    }
}

/// Trả về true nếu có dời cá
fn push_out(p: &mut [f32; 3], rocks: &[Rock], body: f64) -> bool {
    let mut moved = false;
    for rock in rocks {
        let [rx, ry, rz, radius] = rock.map(f64::from);
        let [x, y, z] = p.map(f64::from);
        let (dx, dy, dz, reach) = (x - rx, y - ry, z - rz, radius + body);
        let d2 = dx * dx + dy * dy + dz * dz;
        if d2 >= reach * reach || d2 == 0.0 {
            continue;
        }
        let out = reach / d2.sqrt();
        *p = [rx + dx * out, ry + dy * out, rz + dz * out].map(|n| n as f32);
        moved = true;
    }
    moved
}

/// Quay hướng bơi quanh trục đứng (góc tính bằng atan2(vx, vz) như Flock), thân uốn theo
fn turn(v: &mut [f32; 3], bend: &mut f32, angle: f64, dt: f64) {
    let (sin, cos) = angle.sin_cos();
    let [x, _, z] = v.map(f64::from);
    v[0] = (x * cos + z * sin) as f32;
    v[2] = (z * cos - x * sin) as f32;
    add(bend, (angle / dt / 3.0).clamp(-1.0, 1.0) * (dt * 6.0).min(1.0));
}

fn add(value: &mut f32, more: f64) {
    *value = (f64::from(*value) + more) as f32;
}

fn flat(x: f64, z: f64) -> f64 {
    (x * x + z * z).sqrt()
}

#[cfg(test)]
#[path = "school_forces_test.rs"]
mod tests;
