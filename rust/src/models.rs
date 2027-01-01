//! Lệnh vẽ cho vật gắn vào cây vật thể: lọc, chọn mức chi tiết, sắp thứ tự.

use crate::cull::{Planes, ShadowBox, inside};
use crate::frame::{Draw, DrawList, MIRRORED, NO_SKIN};
use crate::math::{Mat4, determinant, largest_scale, transform};
use crate::scene::Scene;
use crate::skeleton::Skeletons;

/// Một lưới cùng vật liệu, nhiều vật dùng chung được
pub struct Model {
    /// Mã lô, chung dãy số với đàn cá và vật đứng yên
    pub id: u32,
    pub levels: u32,
    pub transparent: bool,
    pub casts_shadow: bool,
    /// Cầu bao trong hệ của lưới
    pub center: [f32; 3],
    pub radius: f32,
    /// Như near, middle, reach của `cull::Item`
    pub near: f32,
    pub middle: f32,
    pub reach: f32,
}

/// Các khớp của một lưới có xương trong `Skeletons::joints`
#[derive(Clone, Copy)]
pub struct Skin {
    pub first: u32,
    pub count: u32,
}

pub struct Part {
    pub model: u32,
    pub node: u32,
    pub skin: Option<Skin>,
    pub visible: bool,
}

struct Seen {
    distance: f32,
    draw: Draw,
}

#[derive(Default)]
pub struct Models {
    pub models: Vec<Model>,
    parts: Vec<Part>,
    solid: Vec<Seen>,
    glass: Vec<Seen>,
    shadow: Vec<Seen>,
}

impl Models {
    /// Trả về mã vật
    pub fn add_part(&mut self, part: Part) -> u32 {
        self.parts.push(part);
        for list in [&mut self.solid, &mut self.glass, &mut self.shadow] {
            list.reserve(self.parts.len());
        }
        self.parts.len() as u32 - 1
    }

    pub fn len(&self) -> usize {
        self.parts.len()
    }

    pub fn set_visible(&mut self, part: u32, visible: bool) {
        self.parts[part as usize].visible = visible;
    }

    pub fn collect(&mut self, scene: &Scene, skeletons: &Skeletons, planes: &Planes, shadow: &ShadowBox, eye: [f32; 3], margin: f32) {
        self.solid.clear();
        self.glass.clear();
        self.shadow.clear();
        for part in self.parts.iter().filter(|part| part.visible) {
            let model = &self.models[part.model as usize];
            let world = &scene.worlds[part.node as usize];
            let (center, radius) = match part.skin {
                Some(skin) => skeletons.bounds(skin.first, skin.count, scene),
                None => (transform(world, model.center), model.radius * largest_scale(world)),
            };
            let away: [f32; 3] = std::array::from_fn(|k| center[k] - eye[k]);
            let distance = (away[0] * away[0] + away[1] * away[1] + away[2] * away[2]).sqrt();
            if distance > model.reach {
                continue;
            }
            let seen = Seen { distance, draw: draw(part, model, world, skeletons, distance) };
            if model.casts_shadow && !model.transparent && shadow.touches(center, radius) {
                self.shadow.push(Seen { draw: seen.draw, ..seen });
            }
            if inside(planes, center, radius + margin) {
                let list = if model.transparent { &mut self.glass } else { &mut self.solid };
                list.push(seen);
            }
        }
        for list in [&mut self.solid, &mut self.shadow] {
            // ít lần đổi vật liệu, lưới trước; rồi gần tới xa để card bỏ sớm điểm ảnh bị che
            list.sort_unstable_by(|a, b| a.draw.mesh.cmp(&b.draw.mesh).then(a.distance.total_cmp(&b.distance)));
        }
        self.glass.sort_unstable_by(|a, b| b.distance.total_cmp(&a.distance));
    }

    pub fn write_solid(&self, out: &mut DrawList) {
        out.draws.extend(self.solid.iter().map(|seen| seen.draw));
        out.shadow_draws.extend(self.shadow.iter().map(|seen| seen.draw));
    }

    /// Gọi sau mọi vật đục, kể cả đàn cá
    pub fn write_glass(&self, out: &mut DrawList) {
        out.draws.extend(self.glass.iter().map(|seen| seen.draw));
    }
}

fn draw(part: &Part, model: &Model, world: &Mat4, skeletons: &Skeletons, distance: f32) -> Draw {
    let mut level = 0;
    if distance >= model.near {
        level = if distance >= model.middle { 2 } else { 1 };
    }
    // khớp đã nhân ma trận gốc nên chiều lật của lưới có xương lấy theo khớp
    let turned = part.skin.map_or(world, |skin| &skeletons.joints[skin.first as usize]);
    Draw {
        mesh: model.id * 4 + level.min(model.levels - 1),
        material: model.id,
        world: part.node,
        skin: part.skin.map_or(NO_SKIN, |skin| skin.first),
        first: 0,
        count: 0,
        flags: if determinant(turned) < 0.0 { MIRRORED } else { 0 },
        spare: 0,
    }
}

#[cfg(test)]
#[path = "models_test.rs"]
mod tests;
