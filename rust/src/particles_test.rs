use super::*;

const DT: f64 = 1.0 / 60.0;

/// Mỗi dòng đáp án: place rồi look của mọi hạt còn sống
fn check(name: &str, place: &[[f32; 4]], look: &[[f32; 4]], line: &str) {
    let expected: Vec<f32> = line.split_whitespace().map(|n| n.parse().unwrap()).collect();
    assert_eq!(place.len() * 8, expected.len(), "{name}: số hạt còn sống");
    let actual = place.iter().chain(look).flatten();
    let gap = actual.zip(&expected).map(|(a, b)| (a - b).abs()).fold(0.0, f32::max);
    println!("{name}: {} hạt, lệch nhiều nhất {gap}", place.len());
    assert!(gap < 1e-5, "{name}: lệch {gap}");
}

fn lines() -> impl Iterator<Item = &'static str> {
    include_str!("../tests/particles-reference.txt").lines()
}

#[test]
fn bubbles_match_javascript() {
    let mut bubbles = Bubbles::new(21);
    let mut expected = lines();
    for frame in 0..=900 {
        match frame {
            0 => bubbles.emit([0.3, -20.0, 1.2], 34, 0.16),
            // gần mặt nước: vỡ dần
            90 => bubbles.emit([-2.0, -0.6, 4.0], 60, 0.7),
            // đầy vòng, đè lên các hạt đầu còn sống
            200 => bubbles.emit([5.0, -9.0, 0.0], 190, 0.5),
            _ => {}
        }
        bubbles.update(DT, frame as f64 * DT);
        if [0, 120, 300, 850].contains(&frame) {
            check(&format!("bong bóng khung {frame}"), &bubbles.place, &bubbles.look, expected.next().unwrap());
        }
    }
}

#[test]
fn sand_matches_javascript() {
    let mut sand = SandPuff::new(22);
    let mut expected = lines().skip(4);
    for frame in 0..=320 {
        match frame {
            0 => sand.emit([1.0, -6.0, 2.0], 11, 0.3),
            60 => sand.emit([-3.0, -7.5, 0.5], 14, 0.5),
            120 => sand.emit([0.0, -5.0, 9.0], 50, 0.3),
            _ => {}
        }
        sand.update(DT);
        if [0, 100, 180, 270, 320].contains(&frame) {
            check(&format!("bụi cát khung {frame}"), &sand.place, &sand.look, expected.next().unwrap());
        }
    }
}
