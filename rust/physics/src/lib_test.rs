//! So với công thức trong sách, không so với bản JavaScript.

use super::*;

/// Hoàn toàn như đời thật, chưa có phần chất game
fn real() -> Body {
    Body {
        mass: 80.0, gas: 6.0, neutral_depth: 10.0, drag_area: 0.06,
        buoyancy_felt: 1.0, push_boost: 1.0, current_felt: 1.0, settle: 0.0,
        dt: 1.0 / 60.0, ..Body::default()
    }
}

fn run(body: &mut Body, seconds: f64) {
    for _ in 0..(seconds / body.dt).round() as usize {
        body.step();
    }
}

fn near(value: f64, expected: f64, part: f64) {
    assert!((value - expected).abs() <= expected.abs() * part, "{value}, công thức cho {expected}");
}

const DRAG: f64 = 0.5 * 1025.0 * 0.06;

#[test]
fn air_halves_at_ten_metres() {
    near(squeeze(10.0), 0.5, 0.01);
    near(squeeze(30.0), 0.25, 0.02);
    assert_eq!(squeeze(-1.0), 1.0);
}

#[test]
fn floats_above_the_neutral_depth_and_sinks_below() {
    let lift = |depth| Body { depth, ..real() }.lift();
    assert!(lift(2.0) > 0.0 && lift(20.0) < 0.0);
    assert_eq!(lift(10.0), 0.0);
    // 6 lít phổi, ở mặt nước nổi bằng sức nặng của phần khí mất đi ở 10 mét
    near(lift(0.0), 1025.0 * 9.81 * 0.006 * (1.0 - squeeze(10.0)), 1e-9);
}

#[test]
fn sinks_at_terminal_speed() {
    let mut body = Body { depth: 30.0, ..real() };
    run(&mut body, 60.0);
    near(body.velocity[1], -(-body.lift() / DRAG).sqrt(), 0.005);
}

#[test]
fn glides_like_quadratic_drag() {
    let mut body = Body { depth: 10.0, velocity: [1.5, 0.0, 0.0], ..real() };
    run(&mut body, 3.0);
    near(body.velocity[0], 1.5 / (1.0 + DRAG * 1.5 * 3.0 / 80.0), 1e-9);
}

#[test]
fn speeds_up_like_a_constant_push_against_drag() {
    let mut body = Body { depth: 10.0, wish: [1.4, 0.0, 0.0], ..real() };
    run(&mut body, 1.5);
    near(body.velocity[0], 1.4 * (DRAG * 1.4 * 1.5 / 80.0).tanh(), 0.01);
    run(&mut body, 30.0);
    near(body.velocity[0], 1.4, 0.005);
}

#[test]
fn current_carries_a_resting_diver() {
    let mut body = Body { depth: 10.0, current: [0.5, 0.0, 0.0], ..real() };
    run(&mut body, 120.0);
    near(body.velocity[0], 0.5, 0.05);
    // bơi ngược dòng thì chậm đi đúng bằng dòng nước
    body.wish = [-1.4, 0.0, 0.0];
    run(&mut body, 60.0);
    near(body.velocity[0], -0.9, 0.01);
}

#[test]
fn heavy_bag_pulls_down() {
    let mut body = Body { depth: 10.0, load: 20.0, ..real() };
    run(&mut body, 60.0);
    near(body.velocity[1], -(20.0 / DRAG).sqrt(), 0.005);
}

#[test]
fn same_swim_at_every_frame_rate() {
    let travelled = |rate: f64| {
        let mut body = Body { dt: 1.0 / rate, depth: 4.0, wish: [1.0, 0.0, -1.0], push_boost: 3.0, settle: 0.8, ..real() };
        let mut travelled = [0.0; 3];
        for frame in 0..(rate * 6.0) as usize {
            if frame == (rate * 3.0) as usize {
                body.wish = [0.0; 3];
            }
            body.step();
            for (to, speed) in travelled.iter_mut().zip(body.velocity) {
                *to += speed * body.dt;
            }
        }
        travelled
    };
    let (slow, fast) = (travelled(30.0), travelled(144.0));
    for k in 0..3 {
        assert!((slow[k] - fast[k]).abs() < 0.08, "{slow:?} {fast:?}");
    }
}

#[test]
fn survives_a_frozen_page() {
    let mut body = Body { dt: 5.0, depth: 30.0, wish: [2.4, 0.0, 0.0], push_boost: 3.0, ..real() };
    run(&mut body, 50.0);
    assert!(length(body.velocity) < 3.0, "{:?}", body.velocity);
    let before = body.velocity;
    body.dt = 0.0;
    body.step();
    assert_eq!(body.velocity, before);
}
