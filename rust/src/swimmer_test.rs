use super::*;

fn numbers(line: &str) -> Vec<f64> {
    line.split(' ').map(|n| n.parse().unwrap()).collect()
}

/// Số khung chạm đá, chạm đáy, chạm mặt nước, và số lần ở ngoài mép vùng
#[derive(Default)]
struct Touches {
    rock: usize,
    floor: usize,
    surface: usize,
    edges: [usize; 4],
}

impl Touches {
    fn count(&mut self, p: Vec3, ground: &Ground, obstacles: &[Obstacle], water_top: f64) {
        let on_rock = |rock: &Obstacle| {
            let away: Vec3 = std::array::from_fn(|k| p[k] - rock.center[k]);
            (dot(away, away).sqrt() - rock.radius - 0.3).abs() < 1e-9
        };
        self.rock += usize::from(obstacles.iter().any(on_rock));
        self.floor += usize::from(p[1] == ground.height(p[0], p[2]) + BODY_CLEARANCE);
        self.surface += usize::from(p[1] == water_top + SURFACE_Y);
        for (edge, out) in self.edges.iter_mut().zip([p[0] > 13.0, p[0] < -13.0, p[2] > 15.0, p[2] < -7.0]) {
            *edge += usize::from(out);
        }
    }
}

#[test]
fn swims_like_player_ts() {
    let stats = SwimStats { swim_speed: 1.4, sprint_mult: 1.6, sneak_speed: 0.6 };
    let mut lines = include_str!("../tests/swimmer-reference.txt").lines();
    let heights = numbers(lines.next().unwrap()).iter().map(|n| *n as f32).collect();
    let ground = Ground { x: -20.0, z: -20.0, step: 5.0, columns: 9, rows: 9, heights };
    let obstacles: Vec<Obstacle> =
        numbers(lines.next().unwrap()).chunks_exact(4).map(|n| Obstacle { center: [n[0], n[1], n[2]], radius: n[3] }).collect();

    let (mut swimmer, mut touches, mut worst) = (Swimmer::new(), Touches::default(), 0.0f64);
    for (n, line) in lines.enumerate() {
        if let Some(start) = line.strip_prefix("start ") {
            let n = numbers(start);
            swimmer = Swimmer { position: [n[0], n[1], n[2]], yaw: n[3], pitch: n[4], ..Swimmer::new() };
            continue;
        }
        let n_line = numbers(line);
        let (input, expected) = n_line.split_at(10);
        let (dt, wave) = (input[1], input[9]);
        let controls = Controls {
            move_x: input[2],
            move_y: input[3],
            vertical: input[4],
            sprint: input[5] != 0.0,
            sneak: input[6] != 0.0,
            look_dx: input[7],
            look_dy: input[8],
        };
        for _ in 0..input[0] as usize {
            swimmer.look(&controls);
            swimmer.move_by(&controls, &stats, dt);
            swimmer.keep_inside(18.0, 20.0, dt);
            swimmer.float(wave, dt);
            swimmer.collide(&ground, &obstacles, wave);
            touches.count(swimmer.position, &ground, &obstacles, wave);
        }
        let (eye, rotation) = swimmer.camera((n + 2) as f64, 0.02);
        let look = [swimmer.yaw, swimmer.pitch, eye[1]];
        let actual = swimmer.position.iter().chain(&swimmer.velocity).chain(&look).chain(&rotation);
        assert_eq!(expected.len(), 12);
        let gap = actual.zip(expected).map(|(a, b)| (a - b).abs()).fold(0.0, f64::max);
        assert!(gap < 1e-9, "dòng {}: lệch {gap}", n + 3);
        worst = worst.max(gap);
    }
    println!("lệch lớn nhất: {worst:e}");
    let Touches { rock, floor, surface, edges } = touches;
    println!("khung chạm đá {rock}, đáy {floor}, mặt nước {surface}, mép {edges:?}");
    assert!(rock > 20 && floor > 20 && surface > 20 && edges.iter().all(|n| *n > 20));
}
