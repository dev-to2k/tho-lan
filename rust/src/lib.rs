//! Lõi tính toán của game. JavaScript nạp cảnh một lần, rồi mỗi khung ghi `Input`, gọi `frame`, đọc `Frame`.

// Đã chuyển sang Rust, chờ nối vào frame()
#[allow(dead_code)]
mod bubbles;
#[allow(dead_code)]
mod collision;
#[allow(dead_code)]
mod flow;
#[allow(dead_code)]
mod math;
#[allow(dead_code)]
mod particles;
#[allow(dead_code)]
mod prey;
#[allow(dead_code)]
mod scene;
#[allow(dead_code)]
mod school_forces;
#[allow(dead_code)]
mod skeleton;
#[allow(dead_code)]
mod swimmer;

mod cull;
mod flock;
mod frame;
mod ground;
mod random;
mod school;

use cull::{Batch, HIDDEN, Item, ShadowBox};
use flock::{Flock, Spec};
use frame::{DrawList, Frame, Input, LAYOUT, Pass};
use ground::Ground;
use school::School;

pub struct Core {
    input: Input,
    frame: Frame,
    out: DrawList,
    ground: Ground,
    batches: Vec<(u32, Batch)>,
    schools: Vec<School>,
    next_batch: u32,
}

/// JavaScript giữ con trỏ trả về và đưa lại ở mọi hàm sau
#[unsafe(no_mangle)]
pub extern "C" fn create() -> Box<Core> {
    Box::new(Core {
        input: Input::default(),
        frame: Frame::default(),
        out: DrawList::default(),
        // đáy phẳng rất sâu cho tới khi có lưới thật
        ground: Ground { x: 0.0, z: 0.0, step: 1.0, columns: 2, rows: 2, heights: vec![-1e6; 4] },
        batches: Vec::new(),
        schools: Vec::new(),
        next_batch: 0,
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn destroy(_core: Box<Core>) {}

/// Vùng nhớ tạm, tính bằng số f32, để JavaScript ghi dữ liệu lúc nạp. Hàm `add_*` nhận lại và trả bộ nhớ.
#[unsafe(no_mangle)]
pub extern "C" fn alloc(floats: usize) -> *mut f32 {
    Box::leak(vec![0.0f32; floats].into_boxed_slice()).as_mut_ptr()
}

/// # Safety
/// `data` phải là con trỏ do `alloc(floats)` trả về và chưa dùng lần nào.
unsafe fn take(data: *mut f32, floats: usize) -> Vec<f32> {
    unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(data, floats)) }.into_vec()
}

#[unsafe(no_mangle)]
pub extern "C" fn input(core: &mut Core) -> *mut Input {
    &mut core.input
}

/// # Safety
/// `data` lấy từ `alloc(columns * rows)`
#[unsafe(no_mangle)]
pub unsafe extern "C" fn set_ground(core: &mut Core, x: f64, z: f64, step: f64, columns: usize, rows: usize, data: *mut f32) {
    core.ground = Ground { x, z, step, columns, rows, heights: unsafe { take(data, columns * rows) } };
}

const ITEM_FLOATS: usize = size_of::<Item>() / 4;

/// Một loại vật đứng yên. Trả về mã lô.
/// # Safety
/// `data` lấy từ `alloc(count * 28)`
#[unsafe(no_mangle)]
pub unsafe extern "C" fn add_batch(core: &mut Core, levels: usize, casts_shadow: u32, count: usize, data: *mut f32) -> u32 {
    let floats = unsafe { take(data, count * ITEM_FLOATS) };
    let read = |at: &[f32]| Item {
        matrix: std::array::from_fn(|k| at[k]),
        extra: std::array::from_fn(|k| at[16 + k]),
        center: std::array::from_fn(|k| at[20 + k]),
        radius: at[23],
        near: at[24],
        middle: at[25],
        reach: at[26],
        spare: at[27],
    };
    let items = floats.chunks_exact(ITEM_FLOATS).map(read).collect();
    let id = core.take_batch(levels, count);
    core.batches.push((id, Batch::new(levels, casts_shadow != 0, items)));
    id
}

/// Một đàn cá. Trả về mã lô.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn add_school(
    core: &mut Core, seed: u32, levels: usize, casts_shadow: u32, detail: f64, reach: f64, count: usize, length: f64,
    x: f64, y: f64, z: f64, roam: f64, spread: f64, speed: f64, align: f64,
) -> u32 {
    let batch = core.take_batch(levels, count);
    let spec = Spec { count, length, center: [x, y, z], roam, spread, speed, align };
    core.schools.push(School { flock: Flock::new(spec, seed), levels, casts_shadow: casts_shadow != 0, detail, reach, batch });
    batch
}

/// Cả khung hình trong một lần gọi
#[unsafe(no_mangle)]
pub extern "C" fn frame(core: &mut Core) -> *const Frame {
    core.out.clear();
    core.cull();
    let Core { input, ground, schools, out, .. } = core;
    let shadow = ShadowBox { matrix: &input.shadow_matrix, half_width: input.shadow_half_width };
    for school in schools {
        school.update(input.time, input.dt, ground, input.eye, &shadow, out);
    }
    core.publish();
    &core.frame
}

impl Core {
    fn take_batch(&mut self, levels: usize, count: usize) -> u32 {
        let id = self.next_batch;
        self.next_batch += 1;
        // mỗi vật có thể có mặt ở cả lượt hình lẫn lượt bóng
        self.out.reserve((id as usize + 1) * 4, 2 * (self.capacity() + count));
        debug_assert!(levels <= 4);
        id
    }

    /// Nhiều nhất có bấy nhiêu vật hiện cùng lúc
    fn capacity(&self) -> usize {
        let still: usize = self.batches.iter().map(|(_, batch)| batch.items.len()).sum();
        let fish: usize = self.schools.iter().map(|school| school.flock.spec.count).sum();
        still + fish
    }

    fn cull(&mut self) {
        let planes = cull::frustum(&self.input.view_projection);
        let eye = self.input.eye.map(|n| n as f32);
        let shadow = ShadowBox { matrix: &self.input.shadow_matrix, half_width: self.input.shadow_half_width };
        for (id, batch) in &mut self.batches {
            batch.mark(&planes, &shadow, eye, self.input.margin);
            for (pass, marks) in [(Pass::Image, &batch.marks), (Pass::Shadow, &batch.shadow_marks)] {
                for level in 0..batch.levels {
                    let first = self.out.begin();
                    for (item, mark) in batch.items.iter().zip(marks) {
                        if *mark != HIDDEN && *mark as usize == level {
                            self.out.push(item.matrix, item.extra);
                        }
                    }
                    self.out.end(pass, *id, level as u32, first);
                }
            }
        }
    }

    fn publish(&mut self) {
        let DrawList { draws, shadow_draws, instances, extras } = &self.out;
        self.frame.shadow_draws = [shadow_draws.as_ptr() as u32, shadow_draws.len() as u32];
        self.frame.draws = [draws.as_ptr() as u32, draws.len() as u32];
        self.frame.instances = [instances.as_ptr() as u32, instances.len() as u32];
        self.frame.extras = extras.as_ptr() as u32;
        self.frame.layout = LAYOUT;
    }
}
