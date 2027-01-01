//! Con vật có xương: mỗi khung JavaScript ghi một hàng số cho mỗi con, `frame` đọc cả bảng trong một lần gọi.

use crate::models::Models;
use crate::scene::{Path, Scene};
use crate::skeleton::Skeletons;

/// Như fadeIn, fadeOut trong creatures.ts, giây
const FADE: f64 = 0.2;

/// JavaScript ghi, bố cục ở src/rust/core.ts
#[repr(C)]
#[derive(Clone, Copy, Default)]
pub struct ActorRow {
    pub position: [f32; 3],
    pub rotation: [f32; 4],
    pub scale: [f32; 3],
    /// Nhịp phát, như mixer.timeScale
    pub speed: f32,
    /// Số thứ tự clip trong bộ
    pub clip: f32,
    /// Bit thứ k là lưới thứ k của con vật có hiện không; 0 thì cả con nghỉ
    pub shown: f32,
}

struct Actor {
    animator: usize,
    root: u32,
    first_part: u32,
    parts: u32,
    clip: usize,
}

#[derive(Default)]
pub struct Actors {
    actors: Vec<Actor>,
    pub rows: Vec<ActorRow>,
}

impl Actors {
    pub fn add(&mut self, animator: usize, root: u32, first_part: u32, parts: u32, clip: usize) {
        self.actors.push(Actor { animator, root, first_part, parts, clip });
        self.rows.push(ActorRow::default());
    }

    pub fn apply(&mut self, scene: &mut Scene, skeletons: &mut Skeletons, models: &mut Models) {
        for (actor, row) in self.actors.iter_mut().zip(&self.rows) {
            let shown = row.shown as u32;
            for k in 0..actor.parts {
                models.set_visible(actor.first_part + k, shown >> k & 1 == 1);
            }
            skeletons.set_awake(actor.animator, shown != 0);
            if shown == 0 {
                continue;
            }
            let clip = row.clip as usize;
            if clip != actor.clip {
                actor.clip = clip;
                skeletons.play(actor.animator, scene, clip, FADE, true, f64::from(row.speed));
            }
            skeletons.set_speed(actor.animator, f64::from(row.speed));
            let ([x, y, z], [sx, sy, sz]) = (row.position, row.scale);
            scene.set(actor.root, Path::Position, [x, y, z, 0.0]);
            scene.set(actor.root, Path::Rotation, row.rotation);
            scene.set(actor.root, Path::Scale, [sx, sy, sz, 0.0]);
        }
    }
}
