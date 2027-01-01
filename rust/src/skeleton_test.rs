use super::*;
use crate::scene::{NO_PARENT, REST};

const PATHS: [Path; 3] = [Path::Position, Path::Rotation, Path::Scale];
const KINDS: [Interpolation; 3] = [Interpolation::Linear, Interpolation::Step, Interpolation::Cubic];

fn four(n: &[f64]) -> [f32; 4] {
    std::array::from_fn(|i| n.get(i).map_or(0.0, |n| *n as f32))
}

fn floats(n: &[f64]) -> Vec<f32> {
    n.iter().map(|n| *n as f32).collect()
}

fn gap(actual: &[Mat4], expected: &[f64]) -> f64 {
    assert_eq!(actual.len() * 16, expected.len());
    actual.iter().flatten().zip(expected).map(|(a, b)| (f64::from(*a) - b).abs()).fold(0.0, f64::max)
}

/// Làm lại kịch bản do tests/skeleton-reference.ts ghi ra
#[test]
fn moves_like_the_javascript_skeleton() {
    let mut scene = Scene::default();
    let mut skeletons = Skeletons::default();
    let mut clips: Vec<ClipData> = Vec::new();
    let (mut worst, mut checks) = (0.0f64, 0);

    for line in include_str!("../tests/skeleton-reference.txt").lines() {
        let mut words = line.split(' ');
        let name = words.next().unwrap();
        let n: Vec<f64> = words.map(|word| word.parse().unwrap()).collect();
        match name {
            "node" => {
                let parent = if n[0] < 0.0 { NO_PARENT } else { n[0] as u32 };
                scene.add(parent, [four(&n[1..4]), four(&n[4..8]), four(&n[8..])]);
            }
            "clip" => clips.push(ClipData { duration: n[0], channels: Vec::new() }),
            "channel" => {
                let (times, values) = n[4..].split_at(n[3] as usize);
                clips.last_mut().unwrap().channels.push(Channel {
                    node: n[0] as u32,
                    path: PATHS[n[1] as usize],
                    interpolation: KINDS[n[2] as usize],
                    times: floats(times),
                    values: floats(values),
                });
            }
            "bind" => {
                if !clips.is_empty() {
                    let rig = skeletons.add_rig(std::mem::take(&mut clips));
                    skeletons.add_animator(rig, 0, &scene);
                }
                let inverse = std::array::from_fn(|i| n[i + 1] as f32);
                skeletons.add_skin(&[n[0] as u32], &[inverse], &scene);
            }
            "play" => skeletons.play(0, &scene, n[0] as usize, n[1], n[2] == 1.0, n[3]),
            "stop" => skeletons.stop(0, &mut scene, n[0]),
            "set" => scene.set(n[0] as u32, PATHS[n[1] as usize], four(&n[2..])),
            "run" => {
                for _ in 0..n[0] as usize {
                    skeletons.update(n[1], &mut scene);
                    scene.update();
                    skeletons.update_joints(&scene);
                }
            }
            "ended" => assert_eq!(skeletons.ended(0), n[0] == 1.0),
            "worlds" | "joints" => {
                let actual = if name == "worlds" { &scene.worlds } else { &skeletons.joints };
                let gap = gap(actual, &n);
                assert!(gap < 1e-5, "{name} lần {checks}: lệch {gap}");
                worst = worst.max(gap);
                checks += 1;
            }
            _ => panic!("lệnh lạ {name}"),
        }
    }
    println!("{checks} lần so, lệch lớn nhất {worst}");
    assert!(checks > 0);
}

fn slide(node: u32, to: f32) -> ClipData {
    let values = vec![0.0, 0.0, 0.0, to, 0.0, 0.0];
    ClipData { duration: 1.0, channels: vec![Channel { node, path: Path::Position, interpolation: Interpolation::Linear, times: vec![0.0, 1.0], values }] }
}

#[test]
fn animals_of_one_species_move_on_their_own() {
    let mut scene = Scene::default();
    let mut skeletons = Skeletons::default();
    let roots = [0, 1].map(|_| {
        let root = scene.add(NO_PARENT, REST);
        scene.add(root, REST);
        root
    });
    let rig = skeletons.add_rig(vec![slide(1, 4.0)]);
    for root in roots {
        let animal = skeletons.add_animator(rig, root, &scene);
        skeletons.play(animal, &scene, 0, 0.0, true, 1.0);
    }
    skeletons.set_awake(1, false);
    skeletons.update(0.5, &mut scene);
    let x = |scene: &Scene| roots.map(|root| scene.get(root + 1, Path::Position)[0]);
    assert_eq!(x(&scene), [2.0, 0.0]);
    skeletons.set_awake(1, true);
    skeletons.update(0.25, &mut scene);
    assert_eq!(x(&scene), [3.0, 1.0]);
}

#[test]
fn starts_part_way_and_changes_pace_while_playing() {
    let mut scene = Scene::default();
    let mut skeletons = Skeletons::default();
    let root = scene.add(NO_PARENT, REST);
    let rig = skeletons.add_rig(vec![slide(0, 4.0)]);
    skeletons.add_animator(rig, root, &scene);
    skeletons.play(0, &scene, 0, 0.0, true, 1.0);
    skeletons.set_time(0, 2.25);
    skeletons.update(0.0, &mut scene);
    assert_eq!(scene.get(root, Path::Position)[0], 1.0);
    skeletons.set_speed(0, 2.0);
    skeletons.update(0.25, &mut scene);
    assert_eq!(scene.get(root, Path::Position)[0], 3.0);
}

#[test]
fn leaves_properties_alone_once_the_old_clip_has_faded() {
    let mut scene = Scene::default();
    let mut skeletons = Skeletons::default();
    let root = scene.add(NO_PARENT, REST);
    scene.add(root, REST);
    let rig = skeletons.add_rig(vec![slide(0, 5.0), slide(1, 5.0)]);
    skeletons.add_animator(rig, root, &scene);
    skeletons.play(0, &scene, 0, 0.0, true, 1.0);
    skeletons.update(0.5, &mut scene);
    skeletons.play(0, &scene, 1, 0.25, true, 1.0);
    skeletons.update(0.25, &mut scene);
    assert_eq!(scene.get(root, Path::Position), [0.0; 4]);

    let placed = [42.0, 0.0, 0.0, 0.0];
    scene.set(root, Path::Position, placed);
    skeletons.update(0.25, &mut scene);
    assert_eq!(scene.get(root, Path::Position), placed);
}
