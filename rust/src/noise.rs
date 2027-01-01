//! Nhiễu simplex hai chiều, ra đúng số của `noise2` và `fbm` trong src/world/noise.ts.

use crate::random::Random;

const SEED: u32 = 11;

const GRADIENTS: [[f64; 2]; 12] = [
    [1.0, 1.0], [-1.0, 1.0], [1.0, -1.0], [-1.0, -1.0],
    [1.0, 0.0], [-1.0, 0.0], [1.0, 0.0], [-1.0, 0.0],
    [0.0, 1.0], [0.0, -1.0], [0.0, 1.0], [0.0, -1.0],
];

pub struct Noise {
    /// Bảng hoán vị lặp đôi để khỏi quay vòng chỉ số
    order: [u8; 512],
}

impl Noise {
    pub fn new() -> Self {
        let mut random = Random::new(SEED);
        let once: [u8; 256] = std::array::from_fn(|_| (random.next() * 256.0) as u8);
        Self { order: std::array::from_fn(|i| once[i & 255]) }
    }

    pub fn at(&self, x: f64, z: f64) -> f64 {
        let skew = 0.5 * (3f64.sqrt() - 1.0);
        let unskew = (3.0 - 3f64.sqrt()) / 6.0;
        let s = (x + z) * skew;
        let (i, j) = ((x + s).floor(), (z + s).floor());
        let t = (i + j) * unskew;
        let (x0, z0) = (x - (i - t), z - (j - t));
        // tam giác dưới đi qua (1, 0), tam giác trên đi qua (0, 1)
        let (i1, j1) = if x0 > z0 { (1, 0) } else { (0, 1) };
        let (ii, jj) = (i as i64 as usize & 255, j as i64 as usize & 255);
        let corner = |x: f64, z: f64, i: usize, j: usize| {
            let near = 0.5 - x * x - z * z;
            if near < 0.0 {
                return 0.0;
            }
            let turn = self.order[ii + i + usize::from(self.order[jj + j])] % 12;
            let [gx, gz] = GRADIENTS[usize::from(turn)];
            let fade = near * near;
            fade * fade * (gx * x + gz * z)
        };
        let middle = corner(x0 - i1 as f64 + unskew, z0 - j1 as f64 + unskew, i1, j1);
        let last = corner(x0 - 1.0 + 2.0 * unskew, z0 - 1.0 + 2.0 * unskew, 1, 1);
        70.0 * (corner(x0, z0, 0, 0) + middle + last)
    }

    /// Nhiều lớp nhiễu chồng lên nhau, lớp sau nhỏ và dày hơn
    pub fn layered(&self, x: f64, z: f64, octaves: u32) -> f64 {
        let (mut sum, mut amplitude, mut frequency) = (0.0, 0.5, 1.0);
        for _ in 0..octaves {
            sum += amplitude * self.at(x * frequency, z * frequency);
            amplitude *= 0.5;
            frequency *= 2.03;
        }
        sum
    }
}
