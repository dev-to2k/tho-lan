use super::*;

/// Số đúng của ma trận world được so với bản JavaScript trong skeleton_test.rs, ở đây chỉ thử phần bỏ qua nhánh.
#[test]
fn recomputes_only_the_changed_branch() {
    let mut scene = Scene::default();
    let root = scene.add(NO_PARENT, REST);
    let left = scene.add(root, REST);
    let right = scene.add(root, REST);
    let leaf = scene.add(left, REST);
    let moved = |scene: &Scene| [root, left, right, leaf].map(|node| scene.moved(node));

    scene.update();
    assert_eq!(moved(&scene), [true; 4]);
    scene.set(left, Path::Position, [0.0; 4]);
    scene.update();
    assert_eq!(moved(&scene), [false; 4]);

    scene.set(left, Path::Position, [1.0, 2.0, 3.0, 0.0]);
    scene.update();
    assert_eq!(moved(&scene), [false, true, false, true]);
    assert_eq!(scene.worlds[leaf as usize][12..15], [1.0, 2.0, 3.0]);
    assert_eq!(scene.worlds[right as usize], IDENTITY);
}
