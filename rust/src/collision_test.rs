use super::*;

fn numbers<T: std::str::FromStr<Err: std::fmt::Debug>>(line: &str) -> Vec<T> {
    line.split(' ').map(|n| n.parse().unwrap()).collect()
}

#[test]
fn hits_like_the_javascript_world() {
    let lines: Vec<&str> = include_str!("../tests/collision-reference.txt").lines().collect();
    let (meshes, queries) = lines.split_at(6);
    let mut world = CollisionWorld::new();
    for mesh in meshes.chunks_exact(3) {
        // qua f32 như Float32Array của bản JavaScript
        let matrices: Vec<f64> = numbers::<f32>(mesh[2]).into_iter().map(f64::from).collect();
        world.add_mesh(&numbers::<f32>(mesh[0]), &numbers::<u32>(mesh[1]), matrices.as_chunks().0);
    }

    let (mut rays, mut sweeps, mut pushes, mut worst) = (0, 0, 0, 0.0f64);
    for line in queries {
        let n: Vec<f64> = numbers(line);
        let (origin, direction, max, radius) = ([n[0], n[1], n[2]], [n[3], n[4], n[5]], n[6], n[7]);
        let ray = world.raycast(origin, direction, max);
        let sweep = world.sphere_cast(origin, direction, radius, max);
        let mut center = [n[8], n[9], n[10]];
        let touched = world.resolve_sphere(&mut center, radius);
        rays += usize::from(ray.is_some());
        sweeps += usize::from(sweep.is_some_and(|distance| distance > 0.0));
        pushes += usize::from(touched);
        let actual = [ray.unwrap_or(-1.0), sweep.unwrap_or(-1.0), f64::from(u8::from(touched)), center[0], center[1], center[2]];
        let gap = actual.iter().zip(&n[11..]).map(|(a, b)| (a - b).abs()).fold(0.0, f64::max);
        assert!(gap < 1e-9, "lệch {gap}: {actual:?} thay vì {:?}", &n[11..]);
        worst = worst.max(gap);
    }
    println!("trúng: {rays} tia, {sweeps} quét, {pushes} đẩy; lệch lớn nhất {worst:e}");
    assert!(rays > 50 && sweeps > 50 && pushes > 50);
}

#[test]
fn empty_world_hits_nothing() {
    let mut world = CollisionWorld::new();
    world.add_mesh(&[0.0; 9], &[0, 1, 2], &[[0.0; 16]]);
    assert_eq!(world.raycast([0.0; 3], [0.0, 0.0, -1.0], f64::INFINITY), None);
    assert!(!world.resolve_sphere(&mut [0.0; 3], 1.0));
}

#[test]
fn many_identical_triangles_do_not_overflow_the_stack() {
    let mut world = CollisionWorld::new();
    let triangle = [0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0];
    world.add_mesh(&triangle, &[0, 1, 2].repeat(5000), &[invert(&identity()).unwrap()]);
    let hit = world.raycast([0.2, 5.0, 0.2], [0.0, -1.0, 0.0], 10.0).unwrap();
    assert!((hit - 5.0).abs() < 1e-9);
}

fn identity() -> [f64; 16] {
    std::array::from_fn(|i| f64::from(u8::from(i % 5 == 0)))
}
