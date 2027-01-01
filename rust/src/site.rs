//! Hình đáy biển ba vùng lặn, chuyển từ src/world/terrain.ts và src/world/wall/site.ts.
//! Rạn có lối cát trước cửa hang, vịnh sâu dùng chung công thức với số khác, vách đi theo bảng độ sâu.

use crate::noise::Noise;

const LANE_LENGTH: f64 = 5.0;
const CRACK_HALF_WIDTH: f64 = 1.4;
const CRACK_DEPTH: f64 = 3.2;

/// Hang tôm: trước cửa là nền cát thấp để nhìn thấy tôm từ xa
struct Lane {
    x: f64,
    z: f64,
    sin: f64,
    cos: f64,
    level: f64,
}

impl Lane {
    /// Khoảng cách tới lối nhìn thẳng chạy ra từ cửa hang
    fn distance(&self, x: f64, z: f64) -> f64 {
        let (dx, dz) = (x - self.x, z - self.z);
        let ahead = dx * self.sin + dz * self.cos;
        let aside = dx * self.cos - dz * self.sin;
        length(ahead - ahead.clamp(0.0, LANE_LENGTH), aside)
    }
}

pub struct Wall {
    /// (z, độ cao) từ bờ ra khơi
    pub profile: Vec<[f64; 2]>,
    pub lip_z: f64,
    pub foot_z: f64,
    pub crack_x: f64,
}

enum Shape {
    Reef(Vec<Lane>),
    Fjord,
    Wall(Wall),
}

pub struct Site {
    noise: Noise,
    shape: Shape,
}

/// `hypot` của thư viện chậm hơn nhiều vì phòng tràn số
fn length(x: f64, z: f64) -> f64 {
    (x * x + z * z).sqrt()
}

fn smooth(x: f64, min: f64, max: f64) -> f64 {
    let t = ((x - min) / (max - min)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn lerp(a: f64, b: f64, t: f64) -> f64 {
    (1.0 - t) * a + t * b
}

impl Site {
    /// `dens`: x, z và góc của từng cửa hang
    pub fn reef(dens: &[[f64; 3]]) -> Self {
        let lanes = dens.iter().map(|&[x, z, yaw]| Lane { x, z, sin: yaw.sin(), cos: yaw.cos(), level: 0.0 }).collect();
        let mut site = Self { noise: Noise::new(), shape: Shape::Reef(lanes) };
        let levels: Vec<f64> = dens.iter().map(|&[x, z, _]| site.open_height(x, z)).collect();
        if let Shape::Reef(lanes) = &mut site.shape {
            lanes.iter_mut().zip(levels).for_each(|(lane, level)| lane.level = level);
        }
        site
    }

    pub fn fjord() -> Self {
        Self { noise: Noise::new(), shape: Shape::Fjord }
    }

    pub fn wall(wall: Wall) -> Self {
        Self { noise: Noise::new(), shape: Shape::Wall(wall) }
    }

    /// Độ nhô của dải đá, 0 là lạch cát
    pub fn mask(&self, x: f64, z: f64) -> f64 {
        let noise = &self.noise;
        let sand_at_dens = match &self.shape {
            Shape::Wall(wall) => {
                let patches = smooth(noise.layered(x * 0.06 + 3.0, z * 0.06, 3) + 0.15, 0.1, 0.5);
                return (patches * smooth(length(x, z), 3.0, 8.0)).max(self.steep(wall, x, z));
            }
            Shape::Reef(lanes) => {
                let nearest = lanes.iter().map(|lane| lane.distance(x, z)).fold(f64::INFINITY, f64::min);
                smooth(nearest, 1.0, 3.0)
            }
            Shape::Fjord => 1.0,
        };
        // bãi cát thoáng dưới thuyền
        let open = smooth(length(x, z - 3.0), 2.0, 9.0) * sand_at_dens;
        if open == 0.0 {
            return 0.0;
        }
        let warped = x + noise.layered(x * 0.03, z * 0.03, 2) * 16.0;
        let ridge = 1.0 - noise.at(warped * 0.045, z * 0.02 + 3.1).powi(2) * 3.4;
        smooth(ridge + noise.layered(x * 0.07 + 9.0, z * 0.07, 3) * 0.5, 0.25, 0.75) * open
    }

    pub fn height(&self, x: f64, z: f64) -> f64 {
        match &self.shape {
            Shape::Wall(wall) => self.wall_height(wall, x, z),
            Shape::Fjord => self.open_height(x, z),
            // gò cát chắn trước cửa hang được hạ xuống ngang nền hang
            Shape::Reef(lanes) => lanes.iter().fold(self.open_height(x, z), |y, lane| {
                let open = 1.0 - smooth(lane.distance(x, z), 1.3, 4.0);
                lerp(y, y.min(lane.level), open)
            }),
        }
    }

    fn open_height(&self, x: f64, z: f64) -> f64 {
        let noise = &self.noise;
        let m = self.mask(x, z);
        let (base, relief, rough, octaves, ceiling) = if let Shape::Fjord = self.shape {
            (-17.0 - smooth(z, 0.0, 60.0) * 4.0 + smooth(length(x, z), 30.0, 90.0) * 6.0, 0.75, 0.6, 4, -12.0)
        } else {
            let slope = -3.5 - smooth(z, 0.0, 50.0) * 5.5 - smooth(z, 55.0, 90.0) * 9.0 - smooth(x.abs(), 34.0, 80.0) * 4.0;
            let base = slope + smooth(-z, 4.0, 60.0) * 0.6 + noise.layered(x * 0.07, z * 0.07, 2) * 0.5;
            (base, 0.35, 0.16, 2, -1.6)
        };
        let ridge = m * (0.7 + 0.9 * (noise.at(x * 0.08, z * 0.08 + 40.0) * 0.5 + 0.5)) * relief;
        let bumps = noise.layered(x * 0.3, z * 0.3, octaves) * (0.1 + m * rough);
        (base + ridge + bumps + self.ripples(x, z, m)).min(ceiling)
    }

    fn ripples(&self, x: f64, z: f64, mask: f64) -> f64 {
        (x * 0.5 + self.noise.layered(x * 0.05, z * 0.05, 2) * 9.0 + z * 0.25).sin() * 0.05 * (1.0 - mask)
    }

    fn wall_height(&self, wall: &Wall, x: f64, z: f64) -> f64 {
        let m = self.mask(x, z);
        let bumps = self.noise.layered(x * 0.3, z * 0.3, 4) * (0.1 + m * 0.5);
        // chỉ bẻ đường mép quanh vách, xa vách thì độ sâu đúng bảng thiết kế
        let near = smooth(z, wall.lip_z - 8.0, wall.lip_z - 3.0) * (1.0 - smooth(z, wall.foot_z + 3.0, wall.foot_z + 8.0));
        wall.depth(z + self.lip_shift(wall, x) * near) + m * 0.35 + bumps + self.ripples(x, z, m)
    }

    /// Mép vách lượn vào ra theo x, riêng khe nứt thì khoét sâu vào bờ
    fn lip_shift(&self, wall: &Wall, x: f64) -> f64 {
        let crack = (-((x - wall.crack_x) / CRACK_HALF_WIDTH).powi(2)).exp() * CRACK_DEPTH;
        self.noise.at(x * 0.06, 7.3) * 1.1 + crack
    }

    /// 1 ngay trên mặt vách, 0 ở hai thềm
    fn steep(&self, wall: &Wall, x: f64, z: f64) -> f64 {
        let at = z + self.lip_shift(wall, x);
        smooth(at, wall.lip_z - 1.5, wall.lip_z) * (1.0 - smooth(at, wall.foot_z, wall.foot_z + 2.5))
    }
}

impl Wall {
    fn depth(&self, z: f64) -> f64 {
        let next = self.profile.iter().position(|[at, _]| *at > z).unwrap_or(self.profile.len());
        if next == 0 || next == self.profile.len() {
            return self.profile[next.saturating_sub(1)][1];
        }
        let ([za, ya], [zb, yb]) = (self.profile[next - 1], self.profile[next]);
        lerp(ya, yb, (z - za) / (zb - za))
    }
}
