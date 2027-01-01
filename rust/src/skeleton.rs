//! Phát clip chuyển động và tính ma trận khớp cho mọi con vật.
//! Mỗi khung: `Skeletons::update`, `Scene::update`, rồi `Skeletons::update_joints`.

use crate::math::{Mat4, lerp, multiply, normalize, slerp, smoothstep};
use crate::scene::{Path, Scene};

#[derive(Clone, Copy, PartialEq)]
pub enum Interpolation {
    Linear,
    Step,
    /// Mỗi khóa: tiếp tuyến vào, giá trị, tiếp tuyến ra
    Cubic,
}

/// Dữ liệu một rãnh như trong file GLB
pub struct Channel {
    /// Tính từ node gốc của con vật
    pub node: u32,
    pub path: Path,
    pub interpolation: Interpolation,
    pub times: Vec<f32>,
    pub values: Vec<f32>,
}

pub struct ClipData {
    pub duration: f64,
    pub channels: Vec<Channel>,
}

#[derive(Clone, Copy)]
struct Track {
    interpolation: Interpolation,
    first_time: usize,
    keys: usize,
    first_value: usize,
}

struct Clip {
    duration: f64,
    times: Vec<f32>,
    /// Mọi giá trị đều đủ 4 số để lấy mẫu khỏi rẽ nhánh theo độ dài
    values: Vec<[f32; 4]>,
    /// Theo thứ tự `Rig::props`, None nếu clip không động tới
    tracks: Vec<Option<Track>>,
}

/// Bộ clip dùng chung cho mọi con cùng loài
struct Rig {
    props: Vec<(u32, Path)>,
    clips: Vec<Clip>,
}

impl Rig {
    fn new(clips: Vec<ClipData>) -> Self {
        let mut props = Vec::new();
        for channel in clips.iter().flat_map(|clip| &clip.channels) {
            if !props.contains(&(channel.node, channel.path)) {
                props.push((channel.node, channel.path));
            }
        }
        let clips = clips.into_iter().map(|clip| Clip::new(clip, &props)).collect();
        Self { props, clips }
    }
}

impl Clip {
    fn new(data: ClipData, props: &[(u32, Path)]) -> Self {
        let mut clip = Self { duration: data.duration, times: Vec::new(), values: Vec::new(), tracks: vec![None; props.len()] };
        for channel in data.channels {
            let prop = props.iter().position(|prop| *prop == (channel.node, channel.path)).unwrap();
            clip.tracks[prop] = Some(clip.add(channel));
        }
        clip
    }

    fn add(&mut self, channel: Channel) -> Track {
        let Channel { path, interpolation, times, values, .. } = channel;
        let size = if path == Path::Rotation { 4 } else { 3 };
        let per_key = if interpolation == Interpolation::Cubic { 3 } else { 1 };
        assert!(!times.is_empty() && values.len() == times.len() * size * per_key, "rãnh chuyển động hỏng");

        let first_value = self.values.len();
        self.values.extend(values.chunks_exact(size).map(|v| std::array::from_fn(|i| v.get(i).copied().unwrap_or(0.0))));
        let added = &self.values[first_value..];
        if interpolation != Interpolation::Cubic && added.iter().all(|value| *value == added[0]) {
            // đứng yên suốt clip thì một khóa là đủ
            self.values.truncate(first_value + 1);
            return Track { interpolation, first_time: 0, keys: 1, first_value };
        }

        // Các rãnh trong một clip thường chung mốc thời gian: giữ một bản để chỉ phải tìm khóa một lần
        let same = self.tracks.iter().flatten().find(|track| {
            self.times.get(track.first_time..track.first_time + track.keys) == Some(&times[..])
        });
        let first_time = same.map_or(self.times.len(), |track| track.first_time);
        if same.is_none() {
            self.times.extend(&times);
        }
        Track { interpolation, first_time, keys: times.len(), first_value }
    }

    /// Ngoài khoảng khóa thì giữ khóa đầu hoặc cuối
    fn sample(&self, track: &Track, path: Path, time: f64, spot: &mut Spot) -> [f32; 4] {
        if track.keys == 1 && track.interpolation != Interpolation::Cubic {
            return self.values[track.first_value];
        }
        if spot.first_time != track.first_time {
            *spot = Spot::find(&self.times[track.first_time..][..track.keys], track.first_time, time);
        }
        let Spot { key, t, span, .. } = *spot;
        let cubic = track.interpolation == Interpolation::Cubic;
        let at = track.first_value + if cubic { key * 3 + 1 } else { key };
        if t == 0.0 || track.interpolation == Interpolation::Step {
            return self.values[at];
        }
        if cubic {
            let [from, leave, arrive, to] = [0, 1, 2, 3].map(|k| self.values[at + k]);
            let (t2, t3) = (t * t, t * t * t);
            let (h0, h1) = (2.0 * t3 - 3.0 * t2 + 1.0, (t3 - 2.0 * t2 + t) * span);
            let (h2, h3) = (3.0 * t2 - 2.0 * t3, (t3 - t2) * span);
            let out = std::array::from_fn(|i| h0 * from[i] + h1 * leave[i] + h2 * to[i] + h3 * arrive[i]);
            return if path == Path::Rotation { normalize(out) } else { out };
        }
        blend(path, &self.values[at], &self.values[at + 1], t)
    }
}

fn blend(path: Path, from: &[f32; 4], to: &[f32; 4], t: f32) -> [f32; 4] {
    if path == Path::Rotation { slerp(from, to, t) } else { lerp(from, to, t) }
}

/// Chỗ đang phát giữa hai khóa, dùng lại cho các rãnh chung mốc thời gian
struct Spot {
    first_time: usize,
    key: usize,
    t: f32,
    span: f32,
}

impl Spot {
    const NONE: Self = Self { first_time: usize::MAX, key: 0, t: 0.0, span: 0.0 };

    fn find(times: &[f32], first_time: usize, time: f64) -> Self {
        let key = times.partition_point(|at| f64::from(*at) <= time).saturating_sub(1);
        let start = f64::from(times[key]);
        if key + 1 == times.len() || time <= start {
            return Self { first_time, key, t: 0.0, span: 0.0 };
        }
        let span = f64::from(times[key + 1]) - start;
        Self { first_time, key, t: ((time - start) / span) as f32, span: span as f32 }
    }
}

#[derive(Default)]
struct Playback {
    clip: Option<usize>,
    time: f64,
    speed: f64,
    looping: bool,
    ended: bool,
}

impl Playback {
    fn advance(&mut self, dt: f64, clips: &[Clip]) {
        let Some(clip) = self.clip else { return };
        if self.ended {
            return;
        }
        let duration = clips[clip].duration;
        self.time += dt * self.speed;
        if self.looping {
            self.time = if duration > 0.0 { self.time % duration } else { 0.0 };
            if self.time < 0.0 {
                self.time += duration;
            }
            return;
        }
        self.ended = if self.speed < 0.0 { self.time <= 0.0 } else { self.time >= duration };
        self.time = self.time.max(0.0).min(duration);
    }
}

/// Một con vật đang chuyển động
struct Animator {
    rig: usize,
    root: u32,
    /// Con ở xa thì cho nghỉ, giữ nguyên tư thế
    awake: bool,
    started: bool,
    current: Playback,
    previous: Playback,
    blending: bool,
    /// Hòa từ tư thế chụp lại thay vì từ clip cũ đang chạy
    from_snapshot: bool,
    fade: f64,
    fade_time: f64,
    rest: Vec<[f32; 4]>,
    snapshot: Vec<[f32; 4]>,
}

impl Animator {
    fn play(&mut self, rig: &Rig, scene: &Scene, clip: usize, fade: f64, looping: bool, speed: f64) {
        if self.current.clip != Some(clip) || self.current.ended {
            // lần đầu vào thẳng clip, khỏi lộ tư thế dang tay
            self.begin(rig, scene, if self.started { fade } else { 0.0 });
            self.started = true;
            self.current.clip = Some(clip);
            self.current.time = if speed < 0.0 { rig.clips[clip].duration } else { 0.0 };
        }
        self.current.looping = looping;
        self.current.speed = speed;
    }

    fn stop(&mut self, rig: &Rig, scene: &mut Scene, fade: f64) {
        if self.current.clip.is_none() {
            return;
        }
        self.begin(rig, scene, fade);
        self.current.clip = None;
        if fade <= 0.0 {
            self.apply(rig, scene);
        }
    }

    fn begin(&mut self, rig: &Rig, scene: &Scene, fade: f64) {
        self.from_snapshot = self.blending;
        if self.blending {
            // ngắt giữa lúc đang hòa: hòa tiếp từ đúng tư thế đang thấy để khỏi giật
            for (to, (node, path)) in self.snapshot.iter_mut().zip(&rig.props) {
                *to = scene.get(self.root + node, *path);
            }
        } else {
            std::mem::swap(&mut self.previous, &mut self.current);
        }
        self.blending = true;
        self.fade = fade;
        self.fade_time = 0.0;
        self.current.ended = false;
    }

    fn update(&mut self, rig: &Rig, scene: &mut Scene, dt: f64) {
        if !self.awake || (self.current.clip.is_none() && !self.blending) {
            return;
        }
        self.current.advance(dt, &rig.clips);
        if self.blending {
            self.fade_time += dt;
            if !self.from_snapshot {
                self.previous.advance(dt, &rig.clips);
            }
        }
        self.apply(rig, scene);
    }

    fn apply(&mut self, rig: &Rig, scene: &mut Scene) {
        let t = if self.blending && self.fade > 0.0 { smoothstep(0.0, self.fade, self.fade_time) as f32 } else { 1.0 };
        let current = self.current.clip.map(|clip| &rig.clips[clip]);
        let leaving = self.blending && !self.from_snapshot;
        let previous = self.previous.clip.filter(|_| leaving).map(|clip| &rig.clips[clip]);
        let frozen = self.blending && self.from_snapshot;
        let (mut spot, mut old_spot) = (Spot::NONE, Spot::NONE);

        for (i, &(node, path)) in rig.props.iter().enumerate() {
            let track = current.and_then(|clip| Some((clip, clip.tracks[i].as_ref()?)));
            let old = previous.and_then(|clip| Some((clip, clip.tracks[i].as_ref()?)));
            // clip không động tới thì để yên cho game
            if track.is_none() && old.is_none() && !frozen {
                continue;
            }
            let mut value = track.map_or(self.rest[i], |(clip, track)| clip.sample(track, path, self.current.time, &mut spot));
            if t < 1.0 {
                let from = if frozen {
                    self.snapshot[i]
                } else {
                    old.map_or(self.rest[i], |(clip, track)| clip.sample(track, path, self.previous.time, &mut old_spot))
                };
                value = blend(path, &from, &value, t);
            }
            scene.set(self.root + node, path, value);
        }
        if t >= 1.0 {
            self.blending = false;
        }
    }
}

struct Bind {
    node: u32,
    inverse: Mat4,
}

#[derive(Default)]
pub struct Skeletons {
    rigs: Vec<Rig>,
    animators: Vec<Animator>,
    binds: Vec<Bind>,
    /// world * inverse bind của mọi con vật, nằm liền nhau cho ô `joints` của FRAME. Đã ở hệ world:
    /// shader không nhân thêm ma trận world của lưới.
    pub joints: Vec<Mat4>,
}

impl Skeletons {
    /// Trả về mã bộ clip
    pub fn add_rig(&mut self, clips: Vec<ClipData>) -> usize {
        self.rigs.push(Rig::new(clips));
        self.rigs.len() - 1
    }

    /// Bỏ mọi con vật, giữ các bộ clip
    pub fn forget_animators(&mut self) {
        *self = Self { rigs: std::mem::take(&mut self.rigs), ..Self::default() };
    }

    /// Một con vật có node gốc là `root`, tư thế hiện tại trong `scene` là tư thế gốc. Trả về mã con vật.
    pub fn add_animator(&mut self, rig: usize, root: u32, scene: &Scene) -> usize {
        let rest: Vec<_> = self.rigs[rig].props.iter().map(|(node, path)| scene.get(root + node, *path)).collect();
        self.animators.push(Animator {
            rig,
            root,
            awake: true,
            started: false,
            current: Playback::default(),
            previous: Playback::default(),
            blending: false,
            from_snapshot: false,
            fade: 0.0,
            fade_time: 0.0,
            snapshot: rest.clone(),
            rest,
        });
        self.animators.len() - 1
    }

    /// Một lưới có xương. Trả về vị trí khớp đầu trong `joints`, chính là ô `skin` của lệnh vẽ.
    pub fn add_skin(&mut self, nodes: &[u32], inverse_bind: &[Mat4], scene: &Scene) -> u32 {
        assert!(nodes.len() == inverse_bind.len());
        let first = self.joints.len() as u32;
        for (&node, &inverse) in nodes.iter().zip(inverse_bind) {
            self.joints.push(multiply(&scene.worlds[node as usize], &inverse));
            self.binds.push(Bind { node, inverse });
        }
        first
    }

    /// Cầu bao theo vị trí các khớp, nới thêm cho phần thịt ngoài xương
    pub fn bounds(&self, first: u32, count: u32, scene: &Scene) -> ([f32; 3], f32) {
        let (mut low, mut high) = ([f32::INFINITY; 3], [f32::NEG_INFINITY; 3]);
        for bind in &self.binds[first as usize..(first + count) as usize] {
            let world = &scene.worlds[bind.node as usize];
            for k in 0..3 {
                low[k] = low[k].min(world[12 + k]);
                high[k] = high[k].max(world[12 + k]);
            }
        }
        let size: [f32; 3] = std::array::from_fn(|k| high[k] - low[k]);
        let diagonal = (size[0] * size[0] + size[1] * size[1] + size[2] * size[2]).sqrt();
        (std::array::from_fn(|k| (low[k] + high[k]) / 2.0), diagonal * 0.8 + 0.1)
    }

    /// Hòa từ tư thế hiện tại trong `fade` giây, speed âm thì phát ngược.
    /// Gọi lại với clip đang chạy thì chỉ đổi looping và speed.
    pub fn play(&mut self, animator: usize, scene: &Scene, clip: usize, fade: f64, looping: bool, speed: f64) {
        let animator = &mut self.animators[animator];
        animator.play(&self.rigs[animator.rig], scene, clip, fade, looping, speed);
    }

    /// Nhịp chung của con vật như `mixer.timeScale`: clip đang phát và clip đang tắt dần cùng đổi
    pub fn set_speed(&mut self, animator: usize, speed: f64) {
        let animator = &mut self.animators[animator];
        animator.current.speed = speed;
        animator.previous.speed = speed;
    }

    /// Đặt giờ của clip đang phát, để mỗi con bắt đầu lệch nhau. Thấy được từ khung kế tiếp.
    pub fn set_time(&mut self, animator: usize, time: f64) {
        self.animators[animator].current.time = time;
    }

    /// Về tư thế gốc trong `fade` giây
    pub fn stop(&mut self, animator: usize, scene: &mut Scene, fade: f64) {
        let animator = &mut self.animators[animator];
        animator.stop(&self.rigs[animator.rig], scene, fade);
    }

    pub fn set_awake(&mut self, animator: usize, awake: bool) {
        self.animators[animator].awake = awake;
    }

    /// Clip không lặp đã chạy hết
    pub fn ended(&self, animator: usize) -> bool {
        self.animators[animator].current.ended
    }

    pub fn update(&mut self, dt: f64, scene: &mut Scene) {
        for animator in &mut self.animators {
            animator.update(&self.rigs[animator.rig], scene, dt);
        }
    }

    /// Gọi sau mỗi lần `Scene::update`, bỏ lần nào thì khớp đổi trong lần đó bị sót
    pub fn update_joints(&mut self, scene: &Scene) {
        for (joint, bind) in self.joints.iter_mut().zip(&self.binds) {
            if scene.moved(bind.node) {
                *joint = multiply(&scene.worlds[bind.node as usize], &bind.inverse);
            }
        }
    }
}

#[cfg(test)]
#[path = "skeleton_test.rs"]
mod tests;
