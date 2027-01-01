//! Toán cho cây vật thể và khung xương. Ma trận xếp theo cột, hàng cuối luôn là 0 0 0 1. Quaternion là [x, y, z, w].

pub type Mat4 = [f32; 16];

pub const IDENTITY: Mat4 = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0];

/// a * b, bỏ các phép nhân với hàng cuối vì đã biết trước kết quả
pub fn multiply(a: &Mat4, b: &Mat4) -> Mat4 {
    let mut out = [0.0; 16];
    for (column, to) in b.as_chunks::<4>().0.iter().zip(out.as_chunks_mut::<4>().0) {
        for r in 0..4 {
            to[r] = a[r] * column[0] + a[r + 4] * column[1] + a[r + 8] * column[2];
        }
    }
    for r in 0..4 {
        out[r + 12] += a[r + 12];
    }
    out
}

pub fn compose(position: &[f32; 4], rotation: &[f32; 4], scale: &[f32; 4]) -> Mat4 {
    let [x, y, z, w] = *rotation;
    let [sx, sy, sz, _] = *scale;
    let (xx, yy, zz) = (2.0 * x * x, 2.0 * y * y, 2.0 * z * z);
    let (xy, xz, yz) = (2.0 * x * y, 2.0 * x * z, 2.0 * y * z);
    let (wx, wy, wz) = (2.0 * w * x, 2.0 * w * y, 2.0 * w * z);
    [
        (1.0 - yy - zz) * sx, (xy + wz) * sx, (xz - wy) * sx, 0.0,
        (xy - wz) * sy, (1.0 - xx - zz) * sy, (yz + wx) * sy, 0.0,
        (xz + wy) * sz, (yz - wx) * sz, (1.0 - xx - yy) * sz, 0.0,
        position[0], position[1], position[2], 1.0,
    ]
}

pub fn lerp(a: &[f32; 4], b: &[f32; 4], t: f32) -> [f32; 4] {
    std::array::from_fn(|i| a[i] + (b[i] - a[i]) * t)
}

pub fn normalize(q: [f32; 4]) -> [f32; 4] {
    let length = q.iter().map(|n| n * n).sum::<f32>().sqrt();
    if length > 0.0 { q.map(|n| n / length) } else { q }
}

pub fn slerp(a: &[f32; 4], b: &[f32; 4], t: f32) -> [f32; 4] {
    let dot: f32 = a.iter().zip(b).map(|(a, b)| a * b).sum();
    // đi đường ngắn
    let (cos, sign) = if dot < 0.0 { (-dot, -1.0) } else { (dot, 1.0) };
    let (from, to) = if cos < 0.9995 {
        let angle = cos.acos();
        let sin = angle.sin();
        (((1.0 - t) * angle).sin() / sin, (t * angle).sin() / sin)
    } else {
        (1.0 - t, t)
    };
    normalize(std::array::from_fn(|i| a[i] * from + b[i] * to * sign))
}

pub fn smoothstep(from: f64, to: f64, x: f64) -> f64 {
    let t = ((x - from) / (to - from)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

pub fn transform(m: &Mat4, [x, y, z]: [f32; 3]) -> [f32; 3] {
    std::array::from_fn(|r| m[r] * x + m[r + 4] * y + m[r + 8] * z + m[r + 12])
}

/// Trục bị phóng to nhất
pub fn largest_scale(m: &Mat4) -> f32 {
    let squared = |c: usize| m[c] * m[c] + m[c + 1] * m[c + 1] + m[c + 2] * m[c + 2];
    squared(0).max(squared(4)).max(squared(8)).sqrt()
}

/// Của phần 3x3; âm là hình bị lật gương
pub fn determinant(m: &Mat4) -> f32 {
    m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5])
}
