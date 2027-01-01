use super::*;

const REFERENCE: &str = include_str!("../tests/flow-reference.txt");

pub fn numbers(line: &str) -> Vec<f64> {
    line.split(' ').map(|n| n.parse().unwrap()).collect()
}

pub fn read_zone(line: &str) -> Zone {
    let all = numbers(line);
    let (modes, _) = all[4..].as_chunks();
    Zone { depth: all[0], current: [all[1], all[2]], eddies: all[3] as usize, modes: modes.to_vec() }
}

pub fn reef() -> Zone {
    read_zone(REFERENCE.lines().next().unwrap())
}

#[test]
fn matches_javascript_everywhere() {
    let lines: Vec<&str> = REFERENCE.lines().collect();
    assert_eq!(lines.len(), 4);
    for pair in lines.chunks(2) {
        let mut flow = Flow::new(&read_zone(pair[0]));
        let mut worst: f64 = 0.0;
        for (n, sample) in numbers(pair[1]).chunks(7).enumerate() {
            let step = n as f64;
            flow.set_diver([(n / 50) as f64 * 20.0 + step * 0.03, -3.0 - step * 0.01, step * 0.02], 1.0 / 60.0);
            let water = flow.flow_at([sample[0], sample[1], sample[2]], sample[3]);
            for (a, b) in water.iter().zip(&sample[4..]) {
                worst = worst.max((a - b).abs());
            }
        }
        println!("lệch nhiều nhất {worst:e} m/s");
        assert!(worst < 1e-10, "{worst:e}");
    }
}

#[test]
fn water_is_neither_created_nor_lost() {
    let flow = Flow::new(&reef());
    let e = 0.01;
    for i in 0..400 {
        let n = f64::from(i);
        let at = [n * 0.37 - 60.0, -1.0 - f64::from(i % 10), n * 0.53 - 90.0];
        let spread: f64 = (0..3)
            .map(|axis| {
                let (mut more, mut less) = (at, at);
                more[axis] += e;
                less[axis] -= e;
                (flow.flow_at(more, n * 0.71)[axis] - flow.flow_at(less, n * 0.71)[axis]) / (2.0 * e)
            })
            .sum();
        assert!(spread.abs() < 1e-4, "phân kỳ {spread}");
    }
}

#[test]
fn calms_with_depth() {
    let flow = Flow::new(&reef());
    let swing = |y: f64| (0..600).map(|i| flow.flow_at([3.0, y, 5.0], f64::from(i) * 0.1)[1].abs()).fold(0.0, f64::max);
    assert!(swing(-1.0) > swing(-5.0) && swing(-5.0) > swing(-11.0));
    assert!(swing(-12.0) < 1e-9);
}

#[test]
fn diver_drags_water_but_teleport_does_not() {
    let still = Flow::new(&reef());
    let mut flow = Flow::new(&reef());
    let here = [0.0, -3.0, 0.0];
    for i in 0..=60 {
        flow.set_diver([f64::from(i) / 60.0 - 1.0, -3.0, 0.0], 1.0 / 60.0);
    }
    assert!(flow.flow_at(here, 5.0)[0] - still.flow_at(here, 5.0)[0] > 0.3);
    let far = [6.0, -3.0, 0.0];
    assert_eq!(flow.flow_at(far, 5.0), still.flow_at(far, 5.0));
    let there = [40.0, -3.0, 0.0];
    flow.set_diver(there, 1.0 / 60.0);
    assert_eq!(flow.flow_at(there, 5.0), still.flow_at(there, 5.0));
}
