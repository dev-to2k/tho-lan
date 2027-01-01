use super::*;

const DT: f64 = 1.0 / 60.0;

/// Dòng chảy và mặt sóng giả, cùng công thức với rust/tests/bubbles-reference.ts
fn flow(x: f32, y: f32, z: f32, time: f64) -> [f32; 3] {
    let [x, y, z] = [x, y, z].map(f64::from);
    [0.2 + 0.1 * (z + time).sin(), 0.05 * (x * 2.0 - time).cos(), 0.1 * (y * 3.0 + time).sin()].map(|n| n as f32)
}

fn surface(x: f32, z: f32, time: f64) -> f32 {
    (0.08 * (x as f64 + 0.5 * z as f64 + time).sin()) as f32
}

fn check(name: &str, actual: &[[f32; 4]], line: &str) {
    let expected: Vec<f32> = line.split_whitespace().map(|n| n.parse().unwrap()).collect();
    assert_eq!(actual.len() * 4, expected.len(), "{name}: số bong bóng");
    let gap = actual.iter().flatten().zip(&expected).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
    println!("{name}: {} con, lệch nhiều nhất {gap}", actual.len());
    assert!(gap < 1e-5, "{name}: lệch {gap}");
}

#[test]
fn matches_javascript() {
    let mut bubbles = BubblePhysics::new(80, 31);
    let mut expected = include_str!("../tests/bubbles-reference.txt").lines();
    let mut pops = Vec::new();
    for frame in 0..=420 {
        match frame {
            0 => bubbles.emit([0.5, -1.0, 2.0], 40, 0.05, 0.0035),
            60 => bubbles.emit([-3.0, -6.0, 1.0], 30, 0.2, 0.006),
            // quá sức chứa: phần thừa bị bỏ
            90 => bubbles.emit([0.0, -0.4, 0.0], 60, 0.1, 0.002),
            _ => {}
        }
        let time = frame as f64 * DT;
        bubbles.update(DT, |x, y, z| flow(x, y, z, time), |x, z| surface(x, z, time));
        pops.extend_from_slice(&bubbles.pops);
        if [0, 90, 200, 420].contains(&frame) {
            check(&format!("khung {frame}"), &bubbles.data, expected.next().unwrap());
        }
    }
    check("các con đã vỡ", &pops, expected.next().unwrap());
}

#[test]
fn viscous_matches_its_formula() {
    let exact = NU.powf(4.0 / 3.0) / (0.14425 * 0.14425 * G.powf(5.0 / 3.0));
    assert!((VISCOUS / exact - 1.0).abs() < 1e-12);
}
