//! Cây vật thể xếp phẳng, cha luôn đứng trước con nên một lượt duyệt thẳng là đủ.

use crate::math::{IDENTITY, Mat4, compose, multiply};

pub const NO_PARENT: u32 = u32::MAX;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Path {
    Position,
    Rotation,
    Scale,
}

/// Vị trí, góc xoay, độ phóng, lấy theo thứ tự của `Path`. Vị trí và độ phóng để ô thứ tư bằng 0.
pub type Pose = [[f32; 4]; 3];

#[cfg(test)]
pub const REST: Pose = [[0.0; 4], [0.0, 0.0, 0.0, 1.0], [1.0, 1.0, 1.0, 0.0]];

#[derive(Default)]
pub struct Scene {
    parents: Vec<u32>,
    poses: Vec<Pose>,
    /// Tư thế đã đổi từ lần update trước
    stale: Vec<bool>,
    /// Ma trận world đã đổi trong lần update vừa rồi
    moved: Vec<bool>,
    pub worlds: Vec<Mat4>,
}

impl Scene {
    pub fn add(&mut self, parent: u32, pose: Pose) -> u32 {
        let id = self.parents.len() as u32;
        assert!(parent == NO_PARENT || parent < id, "cha phải thêm trước con");
        self.parents.push(parent);
        self.poses.push(pose);
        self.stale.push(true);
        self.moved.push(false);
        self.worlds.push(IDENTITY);
        id
    }

    pub fn get(&self, node: u32, path: Path) -> [f32; 4] {
        self.poses[node as usize][path as usize]
    }

    /// Ghi lại đúng giá trị cũ thì nhánh này vẫn được bỏ qua
    pub fn set(&mut self, node: u32, path: Path, value: [f32; 4]) {
        let node = node as usize;
        let old = &mut self.poses[node][path as usize];
        if *old != value {
            *old = value;
            self.stale[node] = true;
        }
    }

    pub fn moved(&self, node: u32) -> bool {
        self.moved[node as usize]
    }

    pub fn update(&mut self) {
        let Self { parents, poses, stale, moved, worlds } = self;
        for (i, ((&parent, pose), stale)) in parents.iter().zip(poses).zip(stale).enumerate() {
            let has_parent = parent != NO_PARENT;
            let changed = *stale || (has_parent && moved[parent as usize]);
            moved[i] = changed;
            if !changed {
                continue;
            }
            *stale = false;
            let local = compose(&pose[0], &pose[1], &pose[2]);
            worlds[i] = if has_parent { multiply(&worlds[parent as usize], &local) } else { local };
        }
    }
}

#[cfg(test)]
#[path = "scene_test.rs"]
mod tests;
