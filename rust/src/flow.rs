//! Vận tốc nước, theo `Flow.flowAt` của engine. Bảng sóng do JavaScript tính và shader dùng chung,
//! nên lúc nạp truyền sang đây, không chép số vào Rust.

/// Khớp DIVER_* và TELEPORT trong flow.js
const DIVER_REACH: f64 = 0.9;
const DIVER_PULL: f64 = 0.8;
const TELEPORT: f64 = 6.0;
/// Xa hơn mức này thì vệt nước dưới 1e-16 lần vận tốc thợ lặn
const WAKE_END: f64 = 37.0;

/// Một sóng của `Flow.modes`: `wave` [kx, kz, nhịp, pha] rồi `speed` [vx, vz, vy, k]
pub type Mode = [f64; 8];

/// Chép từ đối tượng `Flow` bên JavaScript; `eddies` là số sóng đầu bảng thuộc loại xoáy
pub struct Zone {
    pub depth: f64,
    pub current: [f64; 2],
    pub eddies: usize,
    pub modes: Vec<Mode>,
}

struct Sea {
    mode: Mode,
    /// e^(-2kH)
    floor: f64,
    /// 1 / (1 - e^(-2kH))
    scale: f64,
}

pub struct Flow {
    pub current: [f64; 2],
    depth: f64,
    eddies: Vec<Mode>,
    seas: Vec<Sea>,
    diver: [f64; 3],
    wake: [f64; 3],
    seen: bool,
}

impl Flow {
    pub fn new(zone: &Zone) -> Self {
        let (eddies, seas) = zone.modes.split_at(zone.eddies);
        let sea = |mode: &Mode| {
            let floor = (-2.0 * mode[7] * zone.depth).exp();
            Sea { mode: *mode, floor, scale: 1.0 / (1.0 - floor) }
        };
        Self {
            current: zone.current,
            depth: zone.depth,
            eddies: eddies.to_vec(),
            seas: seas.iter().map(sea).collect(),
            diver: [0.0; 3],
            wake: [0.0; 3],
            seen: false,
        }
    }

    /// Vận tốc nước (m/s) tại một điểm
    pub fn flow_at(&self, [x, y, z]: [f64; 3], time: f64) -> [f64; 3] {
        let h = y.max(-self.depth).min(0.0);
        let [mut vx, mut vz] = self.current;
        let mut vy = 0.0;
        for [kx, kz, rate, phase, along_x, along_z, ..] in &self.eddies {
            let across = (kx * x + kz * z - rate * time + phase).sin();
            vx += along_x * across;
            vz += along_z * across;
        }
        // nước đi vòng, càng sâu vòng càng dẹt và nhỏ
        for Sea { mode: [kx, kz, rate, phase, along_x, along_z, lift, k], floor, scale } in &self.seas {
            let (sin, cos) = (kx * x + kz * z - rate * time + phase).sin_cos();
            let down = (k * h).exp();
            let back = floor / down; // phần dội từ đáy, e^(-k(h + 2H))
            let across = sin * (down + back) * scale;
            vx += along_x * across;
            vz += along_z * across;
            vy -= lift * (down - back) * scale * cos;
        }
        let [dx, dy, dz] = [x - self.diver[0], y - self.diver[1], z - self.diver[2]];
        let far = (dx * dx + dy * dy + dz * dz) / (DIVER_REACH * DIVER_REACH);
        if far > WAKE_END {
            return [vx, vy, vz];
        }
        let near = (-far).exp();
        [vx + self.wake[0] * near, vy + self.wake[1] * near, vz + self.wake[2] * near]
    }

    /// Gọi mỗi khung với chỗ thợ lặn: nước quanh người bị kéo theo
    pub fn set_diver(&mut self, diver: [f64; 3], dt: f64) {
        let moved: [f64; 3] = std::array::from_fn(|i| diver[i] - self.diver[i]);
        let distance = moved.iter().map(|d| d * d).sum::<f64>().sqrt();
        let jump = !self.seen || distance > TELEPORT * dt.max(1.0 / 60.0);
        let follow = 1.0 - (-4.0 * dt).exp();
        for (wake, moved) in self.wake.iter_mut().zip(moved) {
            let now = if dt <= 0.0 { 0.0 } else { moved / dt * DIVER_PULL };
            *wake = if jump { 0.0 } else { *wake + (now - *wake) * follow };
        }
        self.diver = diver;
        self.seen = true;
    }
}

#[cfg(test)]
#[path = "flow_test.rs"]
pub mod tests;
