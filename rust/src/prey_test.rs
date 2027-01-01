use super::*;
use crate::motion::Motion;

const DT: f64 = 1.0 / 30.0;
const TOLERANCE: f64 = 1e-9;

fn numbers(line: &str) -> Vec<f64> {
    line.split(' ').map(|n| n.parse().unwrap()).collect()
}

/// Như Hunt.finishGrab và Hunt.poke
fn perform(act: &str, prey: &mut Prey, hunter: [f64; 3]) {
    match (act, prey.grab(hunter)) {
        ("poke", _) => prey.poke(),
        ("bag", _) => prey.state = State::Caught,
        ("grab", Grab::TooLow | Grab::Pinched) => prey.scare(),
        ("grab", Grab::Ok | Grab::Damaged) => prey.state = State::Grabbed,
        _ => {}
    }
}

/// Chạy lại một kịch bản, trả về độ lệch lớn nhất
fn replay(scene: &str) -> f64 {
    let mut lines = scene.lines();
    let name = lines.next().unwrap();
    let params: [f64; Params::NUMBERS] = numbers(lines.next().unwrap().strip_prefix("params ").unwrap()).try_into().unwrap();
    let start: [f64; 9] = numbers(lines.next().unwrap().strip_prefix("start ").unwrap()).try_into().unwrap();
    let [hx, hy, hz, yaw, x, y, z, sand_min, sand_side] = start;
    let is_sand = |x: f64, z: f64| z - hz > sand_min && (x - hx).abs() < sand_side;
    let mut prey = Prey::new(Params::from_numbers(&params), [hx, hy, hz], yaw);
    let code = match (prey.params.dashes, prey.params.flip_sec > 0.0) {
        (true, _) => 3,
        (_, true) => 1,
        _ => 2,
    };
    let mut motion = Motion::new(code, 0.07);
    let mut position = [x, y, z];

    let rows: Vec<Vec<f64>> = scene.lines().filter_map(|line| line.strip_prefix("at ")).map(numbers).collect();
    let mut rows = rows.iter().peekable();
    let (mut frame, mut exact, mut worst) = (0, &[][..], 0.0f64);
    for step in lines.filter_map(|line| line.strip_prefix("step ")) {
        let (moves, act) = step.rsplit_once(' ').unwrap();
        let moves: [f64; 6] = numbers(moves).try_into().unwrap();
        let [count, vx, vy, vz, speed, lamp] = moves;
        for i in 1..=count as usize {
            for (at, velocity) in position.iter_mut().zip([vx, vy, vz]) {
                *at += velocity * DT;
            }
            let fled = prey.update(&Hunter { position, speed, lamp_on_prey: lamp != 0.0 }, DT);
            if i == count as usize {
                perform(act, &mut prey, position);
            }
            let pose = motion.update(&mut prey, position, is_sand, DT);

            let row = rows.next_if(|row| row[0] as usize == frame);
            exact = row.map_or(exact, |row| &row[1..6]);
            let now = [prey.state as u8, prey.grab(position) as u8, prey.pokes as u8, fled as u8, pose.mirror as u8].map(f64::from);
            assert_eq!(now, exact, "{name}, khung {frame}: trạng thái, kết quả bắt, số lần chọc, vừa chạy, lật");
            if let Some(row) = row {
                let [x, y, z] = prey.position;
                let gaps = [prey.timer, prey.alert, x, y, z, prey.yaw].into_iter().zip(&row[6..]).map(|(a, b)| (a - b).abs());
                worst = gaps.fold(worst, f64::max);
                assert!(worst < TOLERANCE, "{name}, khung {frame}: lệch {worst}");
            }
            frame += 1;
        }
    }
    assert!(rows.next().is_none(), "{name}: còn đáp án chưa so");
    worst
}

#[test]
fn reacts_like_the_javascript_prey() {
    let scenes: Vec<&str> = include_str!("../tests/prey-reference.txt").split("scene ").skip(1).collect();
    assert_eq!(scenes.len(), 20);
    let worst = scenes.into_iter().map(replay).fold(0.0, f64::max);
    println!("lệch lớn nhất: {worst:e}");
}
