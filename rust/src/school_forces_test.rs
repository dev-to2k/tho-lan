use super::*;
use crate::flow::tests::{numbers, read_zone, reef};
use crate::flock::FEAR_RADIUS;
use crate::ground::Ground;

const REFERENCE: &str = include_str!("../tests/school-forces-reference.txt");
const DT: f64 = 1.0 / 60.0;
const NOBODY: [f64; 3] = [0.0, -3.0, 500.0];
const SHOAL: Spec = Spec { count: 40, length: 0.24, center: [0.0, -4.0, 0.0], roam: 6.0, spread: 1.8, speed: 0.8, align: 0.9, shy: FEAR_RADIUS };
const LAZY: Spec = Spec { count: 40, length: 0.085, center: [4.0, -3.0, 0.0], roam: 0.0, spread: 0.9, speed: 0.22, align: 0.15, shy: FEAR_RADIUS };

fn rocks() -> Vec<Rock> {
    let all: Vec<f32> = numbers(REFERENCE.lines().nth(2).unwrap()).iter().map(|n| *n as f32).collect();
    all.as_chunks().0.to_vec()
}

fn bottom() -> Ground {
    Ground { x: -50.0, z: -50.0, step: 100.0, columns: 2, rows: 2, heights: vec![-8.0; 4] }
}

fn gap(at: &[f32; 3], [x, y, z, radius]: &Rock) -> f32 {
    ((at[0] - x).powi(2) + (at[1] - y).powi(2) + (at[2] - z).powi(2)).sqrt() - radius
}

/// Số lượt cá cách mặt đá dưới `pad` mét
fn touching(flock: &Flock, rocks: &[Rock], pad: f32) -> usize {
    flock.position.iter().map(|at| rocks.iter().filter(|rock| gap(at, rock) < pad).count()).sum()
}

#[test]
fn swims_like_javascript_among_rocks_and_current() {
    let lines: Vec<&str> = REFERENCE.lines().collect();
    for (spec, zone, lines) in [(SHOAL, lines[0], &lines[3..6]), (LAZY, lines[1], &lines[6..9])] {
        let (mut flock, mut flow) = (Flock::new(spec, 3), Flow::new(&read_zone(zone)));
        let (ground, rocks) = (bottom(), rocks());
        let mut frame = 0;
        for (stop, line) in [1, 60, 300].into_iter().zip(lines) {
            while frame < stop {
                let n = f64::from(frame);
                let diver = [8.0 - n * 0.02, -3.5, 0.5];
                flow.set_diver(diver, DT);
                flock.update(n / 60.0, DT, &ground, diver);
                apply(&mut flock, &rocks, Some(&flow), n / 60.0, DT);
                frame += 1;
            }
            let actual = flock.position.iter().chain(&flock.velocity).flatten().chain(&flock.beat).chain(&flock.bend);
            let expected = numbers(line);
            assert_eq!(expected.len(), spec.count * 8);
            let worst = actual.zip(expected).map(|(a, b)| (f64::from(*a) - b).abs()).fold(0.0, f64::max);
            println!("lệch sau {stop} khung: {worst:e}");
            assert!(worst < 1e-3, "khung {stop}: {worst}");
        }
    }
}

#[test]
fn a_minute_without_entering_rocks_or_straying() {
    let spec = Spec { count: 64, ..SHOAL };
    let (ground, rocks, flow) = (bottom(), rocks(), Flow::new(&reef()));
    let (mut plain, mut flock) = (Flock::new(spec, 3), Flock::new(spec, 3));
    let (mut without, mut inside, mut close, mut sharpest) = (0, 0, 0, 0.0_f32);
    for frame in 0..3600 {
        let time = f64::from(frame) / 60.0;
        let before = flock.velocity.clone();
        plain.update(time, DT, &ground, NOBODY);
        flock.update(time, DT, &ground, NOBODY);
        apply(&mut flock, &rocks, Some(&flow), time, DT);
        // hai giây đầu cho con sinh ra sẵn trong đá kịp thoát
        if frame < 120 {
            continue;
        }
        without += touching(&plain, &rocks, 0.0);
        inside += touching(&flock, &rocks, 0.0);
        close += touching(&flock, &rocks, 0.2);
        for ([x, _, z], [old_x, _, old_z]) in flock.velocity.iter().zip(&before) {
            sharpest = sharpest.max((x * old_z - z * old_x).atan2(x * old_x + z * old_z).abs());
        }
    }
    println!("trong đá {inside} (không tránh: {without}), sát đá {close} lượt, quay gắt nhất {} độ", sharpest.to_degrees());
    assert!(without > 100);
    assert_eq!(inside, 0);
    assert!(close * 50 < 3480 * spec.count);
    assert!(sharpest.to_degrees() < 12.0);

    let count = spec.count as f32;
    let middle = [0, 2].map(|axis| flock.position.iter().map(|at| at[axis]).sum::<f32>() / count);
    let stray = flock.position.iter().filter(|at| (at[0] - middle[0]).hypot(at[2] - middle[1]) > 6.0).count();
    assert!(stray <= 2, "{stray} con lạc");
}

#[test]
fn lazy_fish_hold_their_place_facing_upstream() {
    let zone = read_zone(REFERENCE.lines().nth(1).unwrap());
    let (ground, flow) = (bottom(), Flow::new(&zone));
    let mut flock = Flock::new(Spec { center: [0.0, -3.0, 0.0], ..LAZY }, 5);
    let (mut away, mut facing) = (0.0_f32, 0);
    for frame in 0..3600 {
        let time = f64::from(frame) / 60.0;
        flock.update(time, DT, &ground, NOBODY);
        apply(&mut flock, &[], Some(&flow), time, DT);
        if frame >= 1200 {
            away = flock.position.iter().map(|at| at[0].hypot(at[2])).fold(away, f32::max);
            facing += flock.velocity.iter().filter(|v| v[0] < 0.0).count();
        }
    }
    println!("xa nhất {away} m, {facing} lượt ngược dòng");
    assert!(away < 3.0);
    assert!(facing * 4 > 2400 * LAZY.count * 3);
}

#[test]
fn a_diver_cannot_push_fish_into_a_rock() {
    let rocks = [[2.5, -4.0, 0.0, 1.5]];
    let (ground, mut flock) = (bottom(), Flock::new(Spec { roam: 0.0, ..SHOAL }, 3));
    for frame in 0..420 {
        let time = f64::from(frame) / 60.0;
        let diver = if frame < 120 { NOBODY } else { [-2.0 + f64::from(frame - 120) / 100.0, -4.0, 0.0] };
        flock.update(time, DT, &ground, diver);
        apply(&mut flock, &rocks, None, time, DT);
        assert!(frame < 120 || touching(&flock, &rocks, 0.0) == 0, "khung {frame}");
    }
}
