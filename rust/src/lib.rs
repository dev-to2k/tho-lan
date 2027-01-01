//! Lõi tính toán của game. JavaScript nạp cảnh một lần, rồi mỗi khung ghi `Input`, gọi `frame`, đọc `Frame`.

// Đã chuyển sang Rust, chờ nối vào frame()
#[allow(dead_code)]
mod bubbles;
mod particles;
mod motion;
mod prey;
mod prey_row;
#[allow(dead_code)]
mod swimmer;

mod actors;
mod cull;
mod flock;
mod flow;
mod frame;
mod ground;
mod math;
mod models;
mod noise;
mod random;
mod scene;
mod school;
mod school_forces;
mod site;
mod skeleton;
mod solids;
mod switch;

use actors::{ActorRow, Actors};
use cull::{Batch, Item, ShadowBox};
use flock::{Flock, Spec};
use flow::{Flow, Zone};
use frame::{DrawList, Frame, Input, LAYOUT, Pass};
use ground::Ground;
use models::{Model, Models, Part, Skin};
use motion::{Motion, SAND_LIMIT};
use particles::{Bubbles, ParticleList, SandPuff};
use prey_row::{Mover, PreyRow};
use scene::{Path, Scene};
use school::{School, Water};
use school_forces::Rock;
use site::{Site, Wall};
use skeleton::{Channel, ClipData, Interpolation, Skeletons};
use solids::Solids;
use switch::{FADE_CAPACITY, Smooth};

const BUBBLE_SEED: u32 = 21;
const SAND_SEED: u32 = 22;

pub struct Core {
    input: Input,
    frame: Frame,
    out: DrawList,
    ground: Ground,
    batches: Vec<(u32, Batch)>,
    schools: Vec<School>,
    next_batch: u32,
    rocks: Vec<Rock>,
    flow: Option<Flow>,
    scene: Scene,
    skeletons: Skeletons,
    models: Models,
    actors: Actors,
    prey_row: PreyRow,
    prey_kinds: Vec<prey::Params>,
    movers: Vec<Mover>,
    site: Site,
    bubbles: Bubbles,
    sand: SandPuff,
    particles: ParticleList,
    solids: Solids,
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
        rocks: Vec::new(),
        flow: None,
        scene: Scene::default(),
        skeletons: Skeletons::default(),
        models: Models::default(),
        actors: Actors::default(),
        prey_row: PreyRow::default(),
        prey_kinds: Vec::new(),
        movers: Vec::new(),
        site: Site::fjord(),
        bubbles: Bubbles::new(BUBBLE_SEED),
        sand: SandPuff::new(SAND_SEED),
        particles: ParticleList::of(&[], &[]),
        solids: Solids::default(),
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

/// Mảng f64 đi nhờ vùng nhớ f32: mỗi số nằm trong hai ô liền nhau
fn doubles(floats: &[f32]) -> Vec<f64> {
    let number = |pair: &[f32; 2]| f64::from_bits(u64::from(pair[0].to_bits()) | u64::from(pair[1].to_bits()) << 32);
    floats.as_chunks::<2>().0.iter().map(number).collect()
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

/// Chọn vùng lặn. `zone`: 0 rạn, 1 vịnh sâu, 2 vách.
/// Rạn nhận x, z, góc của từng hang; vách nhận mép, chân, x của khe nứt rồi từng cặp z, độ cao; vịnh không cần số nào.
/// # Safety
/// `data` lấy từ `alloc(count * 2)`, chứa `count` số f64
#[unsafe(no_mangle)]
pub unsafe extern "C" fn set_site(core: &mut Core, zone: u32, count: usize, data: *mut f32) {
    let numbers = doubles(&unsafe { take(data, count * 2) });
    core.site = match (zone, numbers.as_slice()) {
        (0, dens) => Site::reef(dens.as_chunks::<3>().0),
        (2, &[lip_z, foot_z, crack_x, ref profile @ ..]) => {
            Site::wall(Wall { lip_z, foot_z, crack_x, profile: profile.as_chunks::<2>().0.to_vec() })
        }
        _ => Site::fjord(),
    };
}

#[unsafe(no_mangle)]
pub extern "C" fn site_height(core: &Core, x: f64, z: f64) -> f64 {
    core.site.height(x, z)
}

#[unsafe(no_mangle)]
pub extern "C" fn site_mask(core: &Core, x: f64, z: f64) -> f64 {
    core.site.mask(x, z)
}

#[unsafe(no_mangle)]
pub extern "C" fn emit_bubbles(core: &mut Core, x: f64, y: f64, z: f64, count: usize, spread: f64) {
    core.bubbles.emit([x, y, z], count, spread);
}

#[unsafe(no_mangle)]
pub extern "C" fn emit_sand(core: &mut Core, x: f64, y: f64, z: f64, count: usize, spread: f64) {
    core.sand.emit([x, y, z], count, spread);
}

/// Trả về danh sách hạt còn sống trong `core.particles`
#[unsafe(no_mangle)]
pub extern "C" fn update_bubbles(core: &mut Core, dt: f64, time: f64) -> *const ParticleList {
    core.bubbles.update(dt, time);
    core.particles = ParticleList::of(&core.bubbles.place, &core.bubbles.look);
    &core.particles
}

#[unsafe(no_mangle)]
pub extern "C" fn update_sand(core: &mut Core, dt: f64) -> *const ParticleList {
    core.sand.update(dt);
    core.particles = ParticleList::of(&core.sand.place, &core.sand.look);
    &core.particles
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

/// Co ngưỡng đổi mức của một lô `add_batch`: 1 là như lúc nạp
#[unsafe(no_mangle)]
pub extern "C" fn set_detail_scale(core: &mut Core, batch: u32, scale: f32) {
    if let Some((_, batch)) = core.batches.iter_mut().find(|(id, _)| *id == batch) {
        batch.detail_scale = scale;
    }
}

/// Số tam giác mỗi mức của một lô `add_batch`, để gộp mức xa chỉ còn vài vật vào bản nét hơn
#[unsafe(no_mangle)]
pub extern "C" fn set_triangles(core: &mut Core, batch: u32, a: f32, b: f32, c: f32, d: f32) {
    if let Some((_, batch)) = core.batches.iter_mut().find(|(id, _)| *id == batch) {
        batch.triangles = Some([a, b, c, d]);
    }
}

/// Cho một lô `add_batch` đổi mức êm. margin: nới cầu bao của lượt hình, mét.
/// fades khác 0 thì trả về mã lô vẽ các vật đang tan, số phụ thứ tư là độ tan; không thì trả về chính lô đó.
#[unsafe(no_mangle)]
pub extern "C" fn smooth_batch(core: &mut Core, batch: u32, margin: f32, fades: u32) -> u32 {
    let at = core.batches.iter().position(|(id, _)| *id == batch).expect("chưa có lô này");
    let levels = core.batches[at].1.levels;
    let fade_batch = (fades != 0).then(|| core.take_batch(levels, levels * FADE_CAPACITY));
    let still = &mut core.batches[at].1;
    still.smooth = Some(Smooth::new(margin, fade_batch, still.items.len()));
    fade_batch.unwrap_or(batch)
}

/// Lưới va chạm của một loại vật, 9 số mỗi tam giác. Trả về mã hình.
/// # Safety
/// `data` lấy từ `alloc(floats)`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn add_solid_shape(core: &mut Core, floats: usize, data: *mut f32) -> u32 {
    core.solids.add_shape(&unsafe { take(data, floats) })
}

/// Đặt các vật cùng hình, 16 số f64 mỗi ma trận. group 0 luôn có mặt, nhóm khác bật tắt bằng `set_solids_here`.
/// # Safety
/// `data` lấy từ `alloc(count * 32)`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn add_solids(core: &mut Core, shape: u32, group: u32, count: usize, data: *mut f32) {
    for matrix in doubles(&unsafe { take(data, count * 32) }).as_chunks::<16>().0 {
        core.solids.add(shape, group, *matrix);
    }
}

#[unsafe(no_mangle)]
pub extern "C" fn set_solids_here(core: &mut Core, group: u32, is_here: u32) {
    core.solids.set_here(group, is_here != 0);
}

/// 6 số f64: chỗ đứng rồi vận tốc
#[unsafe(no_mangle)]
pub extern "C" fn solid_body(core: &mut Core) -> *mut f64 {
    core.solids.body.as_mut_ptr()
}

/// Đẩy quả cầu ghi ở `solid_body` ra khỏi vật cứng
#[unsafe(no_mangle)]
pub extern "C" fn push_solids(core: &mut Core, radius: f64) {
    core.solids.push(radius);
}

/// Nhớ các vật quanh một chỗ cho `solid_clearance` với only_near
#[unsafe(no_mangle)]
pub extern "C" fn gather_solids(core: &mut Core, x: f64, y: f64, z: f64, reach: f64) {
    core.solids.gather([x, y, z], reach);
}

#[unsafe(no_mangle)]
pub extern "C" fn solid_clearance(core: &Core, x: f64, y: f64, z: f64, limit: f64, only_near: u32) -> f64 {
    core.solids.clearance([x, y, z], limit, only_near != 0)
}

/// Một đàn cá. Trả về mã lô.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn add_school(
    core: &mut Core, seed: u32, levels: usize, casts_shadow: u32, detail: f64, reach: f64, count: usize, length: f64,
    x: f64, y: f64, z: f64, roam: f64, spread: f64, speed: f64, align: f64, shy: f64,
) -> u32 {
    let batch = core.take_batch(levels, count);
    let spec = Spec { count, length, center: [x, y, z], roam, spread, speed, align, shy };
    let rocks = school_forces::rocks_near(&spec, &core.rocks);
    core.schools.push(School { flock: Flock::new(spec, seed), levels, casts_shadow: casts_shadow != 0, detail, reach, batch, rocks });
    batch
}

/// Đá cho cá lượn tránh.
/// # Safety
/// `data` lấy từ `alloc(count * 4)`: tâm x, y, z và bán kính
#[unsafe(no_mangle)]
pub unsafe extern "C" fn set_rocks(core: &mut Core, count: usize, data: *mut f32) {
    core.rocks = unsafe { take(data, count * 4) }.as_chunks::<4>().0.to_vec();
    for school in &mut core.schools {
        school.rocks = school_forces::rocks_near(&school.flock.spec, &core.rocks);
    }
}

/// Dòng chảy của vùng lặn, `modes` là bảng sóng của `Flow` bên JavaScript.
/// # Safety
/// `data` lấy từ `alloc(count * 16)`, chứa count * 8 số f64
#[unsafe(no_mangle)]
pub unsafe extern "C" fn set_flow(core: &mut Core, depth: f64, current_x: f64, current_z: f64, eddies: usize, count: usize, data: *mut f32) {
    let numbers = doubles(&unsafe { take(data, count * 16) });
    let modes = numbers.as_chunks::<8>().0.to_vec();
    core.flow = Some(Flow::new(&Zone { depth, current: [current_x, current_z], eddies, modes }));
}

const NODE_FLOATS: usize = 11;

/// Một nhánh vật thể, cha đứng trước con. Trả về mã node đầu, các node sau đánh số liền theo.
/// # Safety
/// `data` lấy từ `alloc(count * 11)`: cha (số thứ tự trong nhánh, -1 là gắn vào `parent`), vị trí 3, góc xoay 4, độ phóng 3
#[unsafe(no_mangle)]
pub unsafe extern "C" fn add_nodes(core: &mut Core, parent: u32, count: usize, data: *mut f32) -> u32 {
    let first = core.scene.worlds.len() as u32;
    for at in unsafe { take(data, count * NODE_FLOATS) }.as_chunks::<NODE_FLOATS>().0 {
        let [inner, x, y, z, qx, qy, qz, qw, sx, sy, sz] = *at;
        let parent = if inner < 0.0 { parent } else { first + inner as u32 };
        core.scene.add(parent, [[x, y, z, 0.0], [qx, qy, qz, qw], [sx, sy, sz, 0.0]]);
    }
    first
}

/// path: 0 vị trí, 1 góc xoay, 2 độ phóng
#[unsafe(no_mangle)]
pub extern "C" fn set_node(core: &mut Core, node: u32, path: u32, x: f32, y: f32, z: f32, w: f32) {
    core.scene.set(node, path_of(path), [x, y, z, w]);
}

fn path_of(code: u32) -> Path {
    match code {
        0 => Path::Position,
        1 => Path::Rotation,
        _ => Path::Scale,
    }
}

/// Bộ clip của một loài. Trả về mã bộ.
/// # Safety
/// `data` lấy từ `alloc(floats)`. Mỗi clip: thời lượng, số rãnh. Mỗi rãnh: node, path, kiểu nội suy
/// (0 thẳng, 1 bậc, 2 cong), số khóa, các mốc thời gian, các giá trị.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn add_rig(core: &mut Core, floats: usize, data: *mut f32) -> usize {
    let mut rest = unsafe { take(data, floats) }.into_iter();
    let mut clips = Vec::new();
    while let Some(duration) = rest.next() {
        let mut next = || rest.next().expect("bộ clip thiếu số");
        let channels = (0..next() as usize).map(|_| channel(&mut next)).collect();
        clips.push(ClipData { duration: f64::from(duration), channels });
    }
    core.skeletons.add_rig(clips)
}

fn channel(next: &mut impl FnMut() -> f32) -> Channel {
    let node = next() as u32;
    let path = path_of(next() as u32);
    let interpolation = match next() as u32 {
        0 => Interpolation::Linear,
        1 => Interpolation::Step,
        _ => Interpolation::Cubic,
    };
    let keys = next() as usize;
    let size = if path == Path::Rotation { 4 } else { 3 };
    let per_key = if interpolation == Interpolation::Cubic { 3 } else { 1 };
    let times = (0..keys).map(|_| next()).collect();
    let values = (0..keys * size * per_key).map(|_| next()).collect();
    Channel { node, path, interpolation, times, values }
}

/// Cho nhánh gốc `root` chuyển động theo bộ clip. Trả về mã con vật.
#[unsafe(no_mangle)]
pub extern "C" fn add_animator(core: &mut Core, rig: usize, root: u32) -> usize {
    core.skeletons.add_animator(rig, root, &core.scene)
}

#[unsafe(no_mangle)]
pub extern "C" fn play(core: &mut Core, animator: usize, clip: usize, fade: f64, looping: u32, speed: f64) {
    core.skeletons.play(animator, &core.scene, clip, fade, looping != 0, speed);
}

#[unsafe(no_mangle)]
pub extern "C" fn set_speed(core: &mut Core, animator: usize, speed: f64) {
    core.skeletons.set_speed(animator, speed);
}

#[unsafe(no_mangle)]
pub extern "C" fn set_time(core: &mut Core, animator: usize, time: f64) {
    core.skeletons.set_time(animator, time);
}

#[unsafe(no_mangle)]
pub extern "C" fn stop(core: &mut Core, animator: usize, fade: f64) {
    core.skeletons.stop(animator, &mut core.scene, fade);
}

#[unsafe(no_mangle)]
pub extern "C" fn set_awake(core: &mut Core, animator: usize, awake: u32) {
    core.skeletons.set_awake(animator, awake != 0);
}

#[unsafe(no_mangle)]
pub extern "C" fn ended(core: &Core, animator: usize) -> u32 {
    u32::from(core.skeletons.ended(animator))
}

/// Một lưới cùng vật liệu. Trả về mã lô, chung dãy số với `add_batch` và `add_school`.
#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn add_model(
    core: &mut Core, levels: u32, transparent: u32, casts_shadow: u32, x: f32, y: f32, z: f32, radius: f32,
    near: f32, middle: f32, reach: f32,
) -> u32 {
    let id = core.take_batch(levels as usize, 0);
    let center = [x, y, z];
    core.models.models.push(Model {
        id, levels, transparent: transparent != 0, casts_shadow: casts_shadow != 0, center, radius, near, middle, reach,
    });
    id
}

/// Đặt một lưới vào node. Trả về mã vật, dùng cho `set_visible`.
/// # Safety
/// `data` lấy từ `alloc(joints * 17)`: mỗi khớp là node và ma trận inverse bind; joints = 0 là lưới không xương
#[unsafe(no_mangle)]
pub unsafe extern "C" fn add_part(core: &mut Core, model: u32, node: u32, joints: usize, data: *mut f32) -> u32 {
    let floats = unsafe { take(data, joints * 17) };
    let rows = floats.as_chunks::<17>().0;
    let nodes: Vec<u32> = rows.iter().map(|row| row[0] as u32).collect();
    let inverse: Vec<math::Mat4> = rows.iter().map(|row| std::array::from_fn(|k| row[k + 1])).collect();
    let skin = (joints > 0).then(|| Skin { first: core.skeletons.add_skin(&nodes, &inverse, &core.scene), count: joints as u32 });
    let model = core.models.models.iter().position(|known| known.id == model).expect("chưa có lưới này") as u32;
    let part = core.models.add_part(Part { model, node, skin, visible: true });
    core.out.reserve(core.next_batch as usize * 4 + core.models.len(), 0);
    part
}

#[unsafe(no_mangle)]
pub extern "C" fn set_visible(core: &mut Core, part: u32, visible: u32) {
    core.models.set_visible(part, visible != 0);
}

/// Giao một con vật cho bảng `actor_rows`: nhánh `root`, các lưới đánh số liền từ `first_part`, `clip` đang phát
#[unsafe(no_mangle)]
pub extern "C" fn add_actor(core: &mut Core, animator: usize, root: u32, first_part: u32, parts: u32, clip: usize) {
    core.actors.add(animator, root, first_part, parts, clip);
}

/// Mỗi con một hàng theo thứ tự `add_actor`, JavaScript ghi trước khi gọi `frame`
#[unsafe(no_mangle)]
pub extern "C" fn actor_rows(core: &mut Core) -> *mut ActorRow {
    core.actors.rows.as_mut_ptr()
}

/// Bỏ cây vật thể và mọi con vật để rải đàn mới. Bộ clip của từng loài còn nguyên, mã lô dùng lại từ con đầu.
#[unsafe(no_mangle)]
pub extern "C" fn forget_actors(core: &mut Core) {
    if let Some(model) = core.models.models.first() {
        core.next_batch = model.id;
    }
    core.scene = Scene::default();
    core.models = Models::default();
    core.actors = Actors::default();
    core.skeletons.forget_animators();
}

/// Chỗ JavaScript đặt con vật trước khi gọi các hàm `prey_*`
#[unsafe(no_mangle)]
pub extern "C" fn prey_row(core: &mut Core) -> *mut PreyRow {
    &mut core.prey_row
}

/// Bộ số của một loài, theo thứ tự ở `Params::from_numbers`. Trả về mã loài.
/// # Safety
/// `data` lấy từ `alloc(40)`, chứa 20 số f64
#[unsafe(no_mangle)]
pub unsafe extern "C" fn add_prey_kind(core: &mut Core, data: *mut f32) -> usize {
    let numbers = doubles(&unsafe { take(data, prey::Params::NUMBERS * 2) });
    core.prey_kinds.push(prey::Params::from_numbers(&std::array::from_fn(|i| numbers[i])));
    core.prey_kinds.len() - 1
}

/// Trả về 1 đúng lúc con vật bỏ chạy
#[unsafe(no_mangle)]
pub extern "C" fn prey_update(core: &mut Core, kind: usize, dt: f64) -> u32 {
    let hunter = core.prey_row.hunter();
    u32::from(core.with_prey(kind, |prey| prey.update(&hunter, dt)))
}

#[unsafe(no_mangle)]
pub extern "C" fn prey_poke(core: &mut Core, kind: usize) {
    core.with_prey(kind, prey::Prey::poke);
}

#[unsafe(no_mangle)]
pub extern "C" fn prey_scare(core: &mut Core, kind: usize) {
    core.with_prey(kind, prey::Prey::scare);
}

/// Một con vật có cử động. `motion`: xem `Motion::new`. Trả về mã con vật.
#[unsafe(no_mangle)]
pub extern "C" fn add_mover(core: &mut Core, kind: usize, motion: u32, walk_speed: f64) -> usize {
    let (params, motion) = (core.prey_kinds[kind], Motion::new(motion, walk_speed));
    core.movers.push(Mover { params, motion, dash: None, dash_mirror: false });
    core.movers.len() - 1
}

/// Dời con vật đang nằm trong `prey_row` và ghi tư thế của nó vào cùng chỗ
#[unsafe(no_mangle)]
pub extern "C" fn mover_update(core: &mut Core, mover: usize, dt: f64) {
    let Core { movers, prey_row, site, .. } = core;
    let mover = &mut movers[mover];
    let mut prey = prey_row.read(mover.params);
    (prey.dash, prey.mirror) = (mover.dash, mover.dash_mirror);
    let pose = mover.motion.update(&mut prey, prey_row.hunter, |x, z| site.mask(x, z) < SAND_LIMIT, dt);
    (mover.dash, mover.dash_mirror) = (prey.dash, prey.mirror);
    prey_row.write(&prey);
    prey_row.write_pose(pose);
}

/// Mã kết quả theo thứ tự của `Grab`, không đổi trạng thái con vật
#[unsafe(no_mangle)]
pub extern "C" fn prey_grab(core: &mut Core, kind: usize) -> u32 {
    core.prey_row.read(core.prey_kinds[kind]).grab(core.prey_row.hunter) as u32
}

/// Cả khung hình trong một lần gọi
#[unsafe(no_mangle)]
pub extern "C" fn frame(core: &mut Core) -> *const Frame {
    core.out.clear();
    core.pose();
    core.cull();
    core.swim();
    core.models.write_glass(&mut core.out);
    core.publish();
    &core.frame
}

impl Core {
    fn with_prey<T>(&mut self, kind: usize, rule: impl FnOnce(&mut prey::Prey) -> T) -> T {
        let mut prey = self.prey_row.read(self.prey_kinds[kind]);
        let result = rule(&mut prey);
        self.prey_row.write(&prey);
        result
    }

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

    /// Xương trước, rồi cây vật thể, rồi ma trận khớp
    fn pose(&mut self) {
        self.actors.apply(&mut self.scene, &mut self.skeletons, &mut self.models);
        self.skeletons.update(self.input.dt, &mut self.scene);
        self.scene.update();
        self.skeletons.update_joints(&self.scene);
    }

    fn swim(&mut self) {
        let Input { time, dt, eye: diver, .. } = self.input;
        if let Some(flow) = &mut self.flow {
            flow.set_diver(diver, dt);
        }
        let shadow = ShadowBox { matrix: &self.input.shadow_matrix, half_width: self.input.shadow_half_width };
        let planes = cull::frustum(&self.input.view_projection);
        let water = Water { time, dt, ground: &self.ground, diver, flow: self.flow.as_ref(), planes: &planes, margin: self.input.margin };
        for school in &mut self.schools {
            school.update(&water, &shadow, &mut self.out);
        }
    }

    fn cull(&mut self) {
        let planes = cull::frustum(&self.input.view_projection);
        let eye = self.input.eye.map(|n| n as f32);
        let shadow = ShadowBox { matrix: &self.input.shadow_matrix, half_width: self.input.shadow_half_width };
        for (id, batch) in &mut self.batches {
            batch.mark(&planes, &shadow, eye, self.input.margin, self.input.time);
            for level in 0..batch.levels {
                let first = self.out.begin();
                for &(_, i) in batch.seen.iter().filter(|(_, i)| batch.marks[*i as usize] as usize == level) {
                    let Item { matrix, extra, .. } = batch.items[i as usize];
                    self.out.push(matrix, extra);
                }
                self.out.end(Pass::Image, *id, level as u32, first);
            }
            let shadow_levels = if batch.casts_shadow { batch.levels } else { 0 };
            for level in 0..shadow_levels {
                let first = self.out.begin();
                for (item, _) in batch.items.iter().zip(&batch.shadow_marks).filter(|(_, mark)| **mark as usize == level) {
                    self.out.push(item.matrix, item.extra);
                }
                self.out.end(Pass::Shadow, *id, level as u32, first);
            }
            let Some(Smooth { fade_batch: Some(fade_batch), fading, .. }) = &batch.smooth else { continue };
            for level in 0..batch.levels {
                let first = self.out.begin();
                for one in fading.iter().filter(|one| one.level as usize == level) {
                    let Item { matrix, extra: [r, g, b, _], .. } = batch.items[one.item];
                    self.out.push(matrix, [r, g, b, one.amount]);
                }
                self.out.end(Pass::Image, *fade_batch, level as u32, first);
            }
        }
        self.models.collect(&self.scene, &self.skeletons, &planes, &shadow, eye, self.input.margin);
        self.models.write_solid(&mut self.out);
    }

    fn publish(&mut self) {
        let DrawList { draws, shadow_draws, instances, extras } = &self.out;
        self.frame.shadow_draws = [shadow_draws.as_ptr() as u32, shadow_draws.len() as u32];
        self.frame.draws = [draws.as_ptr() as u32, draws.len() as u32];
        self.frame.instances = [instances.as_ptr() as u32, instances.len() as u32];
        let (worlds, joints) = (&self.scene.worlds, &self.skeletons.joints);
        self.frame.worlds = [worlds.as_ptr() as u32, worlds.len() as u32];
        self.frame.joints = [joints.as_ptr() as u32, joints.len() as u32];
        self.frame.extras = extras.as_ptr() as u32;
        self.frame.layout = LAYOUT;
    }
}
