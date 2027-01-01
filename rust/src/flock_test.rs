use super::*;

const FRAMES: [usize; 4] = [1, 60, 300, 600];

fn flat(depth: f32) -> Ground {
    Ground { x: -50.0, z: -50.0, step: 100.0, columns: 2, rows: 2, heights: vec![depth; 4] }
}

/// Lệch lớn nhất so với bản JavaScript ở từng mốc khung hình
fn worst_gaps(spec: Spec, lines: &[&str]) -> Vec<f32> {
    let mut flock = Flock::new(spec, 100);
    let ground = flat(-6.0);
    let diver = [spec.center[0] + 1.0, -3.0, spec.center[2]];
    let mut frame = 0;
    let mut gap_at = |(stop, line): (&usize, &&str)| {
        while frame < *stop {
            flock.update(frame as f64 / 60.0, 1.0 / 60.0, &ground, diver);
            frame += 1;
        }
        let expected = line.split(' ').map(|n| n.parse::<f32>().unwrap());
        let actual = flock.position.iter().flatten().chain(&flock.beat).chain(&flock.bend);
        actual.zip(expected).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max)
    };
    FRAMES.iter().zip(lines).map(&mut gap_at).collect()
}

#[test]
fn swims_like_the_javascript_flock() {
    let lines: Vec<&str> = include_str!("../tests/flock-reference.txt").lines().collect();
    let shoal = Spec { count: 60, length: 0.24, center: [0.0, -3.0, 0.0], roam: 7.0, spread: 1.6, speed: 0.8, align: 0.9, shy: FEAR_RADIUS };
    let lazy = Spec { count: 40, length: 0.085, center: [5.5, -3.0, 10.0], roam: 0.0, spread: 0.9, speed: 0.22, align: 0.15, shy: FEAR_RADIUS };
    for (spec, lines) in [(shoal, &lines[..4]), (lazy, &lines[4..])] {
        let gaps = worst_gaps(spec, lines);
        println!("lệch sau {FRAMES:?} khung: {gaps:?}");
        assert!(gaps.iter().all(|gap| *gap < 1e-3), "{gaps:?}");
    }
}
