//! So với công thức trong sách và với bảng số của phòng thiết kế, không so với bản JavaScript.

use super::*;

/// Quần đùi, nín thở, hoàn toàn như đời thật, chưa có phần chất game
fn real() -> Body {
    Body {
        mass: 82.5, gas: 6.5, dead_weight: 3.3525, drag_swim: 0.05, drag_rest: 0.05,
        buoyancy_share: 1.0, start_push: 1.0, current_share: 1.0,
        effort: 1.4, dt: 1.0 / 60.0, ..Body::default()
    }
}

/// Cũng người đó với mục game20
fn game() -> Body {
    Body { drag_rest: 0.12, buoyancy_share: 0.5, start_push: 3.0, current_share: 0.4, hold: 11.0, ..real() }
}

fn run(body: &mut Body, seconds: f64) -> [f64; 3] {
    let mut travelled = [0.0; 3];
    for _ in 0..(seconds / body.dt).round() as usize {
        body.advance();
        body.depth -= body.moved[1];
        for (to, moved) in travelled.iter_mut().zip(body.moved) {
            *to += moved;
        }
    }
    travelled
}

fn near(value: f64, expected: f64, part: f64) {
    assert!((value - expected).abs() <= expected.abs() * part, "{value}, công thức cho {expected}");
}

const DRAG: f64 = 0.5 * 1025.0 * 0.05;

#[test]
fn floats_by_the_kilograms_in_the_table() {
    let kilograms = |depth| real().lift(depth) / 9.81;
    assert!((kilograms(0.0) - 3.3).abs() < 0.05);
    assert!((kilograms(5.0) - 1.1).abs() < 0.05);
    assert!(kilograms(10.0).abs() < 0.05);
    assert!(kilograms(20.0) < -1.0);
}

#[test]
fn a_weight_sinks_at_terminal_speed() {
    let mut body = Body { gas: 0.0, dead_weight: 2.0, ..real() };
    run(&mut body, 60.0);
    near(body.velocity[1], -(2.0 * 9.81 / DRAG).sqrt(), 0.005);
}

#[test]
fn glides_like_quadratic_drag() {
    let mut body = Body { gas: 0.0, dead_weight: 0.0, velocity: [1.5, 0.0, 0.0], ..real() };
    let travelled = run(&mut body, 3.0);
    near(body.velocity[0], 1.5 / (1.0 + DRAG * 1.5 * 3.0 / 82.5), 1e-9);
    near(travelled[0], 82.5 / DRAG * (1.0 + DRAG * 1.5 * 3.0 / 82.5).ln(), 0.003);
}

#[test]
fn speeds_up_like_a_constant_push_against_drag() {
    let mut body = Body { gas: 0.0, dead_weight: 0.0, wish: [1.4, 0.0, 0.0], ..real() };
    run(&mut body, 1.5);
    near(body.velocity[0], 1.4 * (DRAG * 1.4 * 1.5 / 82.5).tanh(), 0.005);
    run(&mut body, 30.0);
    near(body.velocity[0], 1.4, 0.002);
}

#[test]
fn current_carries_a_resting_diver_and_slows_an_upstream_one() {
    let mut body = Body { gas: 0.0, dead_weight: 0.0, current: [0.5, 0.0, 0.0], ..real() };
    run(&mut body, 200.0);
    near(body.velocity[0], 0.5, 0.05);
    body.wish = [-1.4, 0.0, 0.0];
    run(&mut body, 60.0);
    near(body.velocity[0], -0.9, 0.005);
}

#[test]
fn jacket_keeps_a_scuba_diver_level_but_lags_on_a_fast_ascent() {
    let mut body = Body { depth: 15.0, gas: 8.0, dead_weight: 9.0, jacket_lag: 4.0, ..real() };
    assert!(run(&mut body, 20.0)[1].abs() < 0.01);
    body.wish = [0.0, 1.4, 0.0];
    run(&mut body, 5.0);
    body.wish = [0.0; 3];
    body.velocity = [0.0; 3];
    body.advance();
    assert!(body.velocity[1] > 0.0, "khí nở phải kéo lên thêm");
}

/// Điều kiện của trưởng nhóm kỹ thuật: người mới buông phím thì không trôi khỏi con tôm
#[test]
fn a_beginner_stays_put_for_ten_seconds() {
    for depth in [2.0, 3.0, 5.0, 7.0, 10.0] {
        let drift = run(&mut Body { depth, ..game() }, 10.0);
        assert!(length(drift) < 0.5, "{depth} m: {drift:?}");
    }
}

#[test]
fn near_the_surface_full_lungs_still_lift_you() {
    assert!(run(&mut Body { depth: 1.0, ..game() }, 5.0)[1] > 0.3);
}

#[test]
fn handles_as_the_design_table_promises() {
    let level = Body { depth: 10.0, ..game() };
    let mut body = Body { wish: [1.4, 0.0, 0.0], ..level };
    run(&mut body, 1.0);
    assert!(body.velocity[0] > 0.9 * 1.4, "tăng tốc ì: {}", body.velocity[0]);
    let mut body = Body { velocity: [1.4, 0.0, 0.0], ..level };
    let mut glide = 0.0;
    while body.velocity[0] > 0.15 {
        body.advance();
        glide += body.moved[0];
    }
    near(glide, 3.0, 0.05);
    let vertical = |direction: f64| {
        let mut body = Body { depth: 1.0, wish: [0.0, 1.4 * direction, 0.0], ..game() };
        for _ in 0..600 {
            body.advance(); // giữ nguyên độ sâu để so tốc độ
        }
        body.velocity[1].abs()
    };
    assert!(vertical(1.0) > 1.4 && vertical(-1.0) < 1.3 && vertical(-1.0) > 1.15);
}

/// Đẩy nhẹ cần trên điện thoại ngay dưới mặt nước, chỗ lực nổi mạnh nhất
#[test]
fn a_gentle_push_still_dives() {
    let mut body = Body { depth: 0.2, wish: [0.0, -0.27, 0.0], ..game() };
    assert!(run(&mut body, 5.0)[1] < -1.2);
}

#[test]
fn same_swim_at_every_frame_rate() {
    let swim = |rate: f64| {
        let mut body = Body { dt: 1.0 / rate, depth: 4.0, wish: [1.0, 0.3, -1.0], effort: 1.45, ..game() };
        let out = run(&mut body, 3.0);
        body.wish = [0.0; 3];
        let rest = run(&mut body, 3.0);
        [out[0] + rest[0], out[1] + rest[1], out[2] + rest[2]]
    };
    let exact = swim(960.0);
    for rate in [24.0, 30.0, 60.0, 144.0] {
        let other = swim(rate);
        for k in 0..3 {
            assert!((other[k] - exact[k]).abs() < 0.02, "{rate}: {other:?} {exact:?}");
        }
    }
}

#[test]
fn survives_a_frozen_page() {
    let mut body = Body { dt: 5.0, depth: 30.0, wish: [2.4, 0.0, 0.0], effort: 2.4, ..game() };
    for _ in 0..20 {
        body.advance();
    }
    assert!(length(body.velocity) < 3.0);
    let before = body.velocity;
    body.dt = 0.0;
    body.advance();
    assert_eq!((body.velocity, body.moved), (before, [0.0; 3]));
}
