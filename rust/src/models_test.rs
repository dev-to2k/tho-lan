use super::*;
use crate::cull::frustum;
use crate::math::IDENTITY;
use crate::scene::{NO_PARENT, Path, REST};

fn model(id: u32, transparent: bool) -> Model {
    Model { id, levels: 3, transparent, casts_shadow: true, center: [0.0; 3], radius: 0.05, near: 0.3, middle: 0.6, reach: 0.95 }
}

fn place(scene: &mut Scene, models: &mut Models, model: u32, x: f32) -> u32 {
    let node = scene.add(NO_PARENT, REST);
    scene.set(node, Path::Position, [x, 0.0, 0.0, 0.0]);
    models.add_part(Part { model, node, skin: None, visible: true })
}

fn meshes(models: &mut Models, scene: &Scene, skeletons: &Skeletons) -> (Vec<(u32, u32)>, usize) {
    let shadow = ShadowBox { matrix: &IDENTITY, half_width: 1.0 };
    models.collect(scene, skeletons, &frustum(&IDENTITY), &shadow, [0.0; 3], 0.0);
    let mut out = DrawList::default();
    models.write_solid(&mut out);
    models.write_glass(&mut out);
    (out.draws.iter().map(|draw| (draw.mesh, draw.world)).collect(), out.shadow_draws.len())
}

#[test]
fn sorts_solid_near_first_and_glass_far_first_after_it() {
    let (mut scene, mut models) = (Scene::default(), Models::default());
    models.models = vec![model(5, true), model(7, false)];
    place(&mut scene, &mut models, 0, 0.1); // node 0
    place(&mut scene, &mut models, 1, 0.25); // node 1
    place(&mut scene, &mut models, 0, 0.2); // node 2
    place(&mut scene, &mut models, 1, -0.15); // node 3
    let hidden = place(&mut scene, &mut models, 1, 0.05);
    place(&mut scene, &mut models, 1, 0.97); // quá xa
    place(&mut scene, &mut models, 1, 0.5); // mức 1
    place(&mut scene, &mut models, 1, 0.7); // mức 2
    models.set_visible(hidden, false);
    scene.update();
    let (draws, shadows) = meshes(&mut models, &scene, &Skeletons::default());
    assert_eq!(draws, [(28, 3), (28, 1), (29, 6), (30, 7), (20, 2), (20, 0)]);
    assert_eq!(shadows, 4);
}

#[test]
fn a_skinned_mesh_follows_its_joints_and_reports_mirroring() {
    let (mut scene, mut models, mut skeletons) = (Scene::default(), Models::default(), Skeletons::default());
    models.models = vec![model(0, false)];
    let body = scene.add(NO_PARENT, REST);
    let joint = scene.add(NO_PARENT, REST);
    scene.set(joint, Path::Position, [3.0, 0.0, 0.0, 0.0]);
    let first = skeletons.add_skin(&[joint], &[IDENTITY], &scene);
    models.add_part(Part { model: 0, node: body, skin: Some(Skin { first, count: 1 }), visible: true });
    let mut flags = |scene: &mut Scene| {
        scene.update();
        skeletons.update_joints(scene);
        let shadow = ShadowBox { matrix: &IDENTITY, half_width: 0.0 };
        models.collect(scene, &skeletons, &frustum(&IDENTITY), &shadow, [0.0; 3], 0.0);
        models.solid.iter().map(|seen| seen.draw.flags).collect::<Vec<_>>()
    };
    // node của lưới nằm giữa khung nhìn nhưng xương ở ngoài
    assert!(flags(&mut scene).is_empty());
    scene.set(joint, Path::Position, [0.2, 0.0, 0.0, 0.0]);
    assert_eq!(flags(&mut scene), [0]);
    scene.set(joint, Path::Scale, [1.0, -1.0, 1.0, 0.0]);
    assert_eq!(flags(&mut scene), [MIRRORED]);
}

#[test]
fn mirrored_parts_are_flagged() {
    let (mut scene, mut models) = (Scene::default(), Models::default());
    models.models = vec![model(0, false)];
    place(&mut scene, &mut models, 0, 0.1);
    scene.set(0, Path::Scale, [-1.0, 1.0, 1.0, 0.0]);
    scene.update();
    let shadow = ShadowBox { matrix: &IDENTITY, half_width: 0.0 };
    models.collect(&scene, &Skeletons::default(), &frustum(&IDENTITY), &shadow, [0.0; 3], 0.0);
    assert_eq!(models.solid[0].draw.flags, MIRRORED);
}
