//! Cử động từng loài, chuyển từ src/world/motion.ts: từ trạng thái của con vật suy ra clip, nhịp và chỗ đứng.
//! Đường chạy nằm ở `Prey::travel`.

use crate::prey::{Prey, State};

/// Đáy thuộc rạn đá nhiều hơn ngần này thì không vùi cát được, như SAND_LIMIT trong src/world/creatures.ts
pub const SAND_LIMIT: f64 = 0.35;

/// Ngóc khỏi cát khi bị chú ý, chui lại khi yên đủ lâu
const RISE_ALERT: f64 = 0.2;
const CALM_SEC: f64 = 6.0;
const DIG_SEC: f64 = 0.9;
/// Chân quạt nhanh hơn mức này thì nhìn như tua phim
const MAX_STRIDE: f64 = 4.0;
/// Mét mỗi giây mà clip flee của cua hoàng đế bước khi chạy đúng nhịp
const KING_CRAB_STEP: f64 = 0.5;
/// Tôm trốn xong thì bò về chỗ cũ trong ngần này giây
const RETURN_SEC: f64 = 4.0;

/// Thứ tự là mã số đưa sang JavaScript
#[repr(u8)]
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Clip {
    Idle,
    Walk,
    Alert,
    Threat,
    Flee,
    Buried,
    Grabbed,
}

#[derive(Clone, Copy)]
pub struct Pose {
    pub clip: Clip,
    pub time_scale: f64,
    /// Lật trái phải: ghẹ chỉ có clip lướt sang một bên
    pub mirror: bool,
    pub kicks_sand: bool,
}

impl Pose {
    fn of(clip: Clip, time_scale: f64) -> Self {
        Self { clip, time_scale, mirror: false, kicks_sand: false }
    }
}

pub enum Motion {
    /// Ốc nằm yên
    Still,
    /// walk_speed: mét mỗi giây mà clip walk bước khi chạy đúng nhịp
    Lobster { walk_speed: f64 },
    KingCrab,
    Crab { buried: bool, calm: f64, digging: f64 },
}

impl Motion {
    /// 0 ốc, 1 tôm hùm, 2 cua hoàng đế, 3 ghẹ xanh
    pub fn new(code: u32, walk_speed: f64) -> Self {
        match code {
            1 => Self::Lobster { walk_speed },
            2 => Self::KingCrab,
            3 => Self::Crab { buried: true, calm: 0.0, digging: 0.0 },
            _ => Self::Still,
        }
    }

    /// Dời con vật rồi chọn tư thế
    pub fn update(&mut self, prey: &mut Prey, hunter: [f64; 3], is_sand: impl Fn(f64, f64) -> bool, dt: f64) -> Pose {
        let settled = prey.travel(hunter, is_sand);
        if let Self::Crab { digging, .. } = self {
            *digging = (*digging - dt).max(0.0);
        }
        let held = matches!(prey.state, State::Grabbed | State::Caught);
        if held && !matches!(self, Self::Still) {
            return Pose::of(Clip::Grabbed, 1.0);
        }
        match self {
            Self::Still => Pose::of(Clip::Idle, 1.0),
            Self::Lobster { walk_speed } => lobster(prey, *walk_speed),
            Self::KingCrab if prey.state == State::Flee => Pose::of(Clip::Flee, prey.params.flee_speed / KING_CRAB_STEP),
            Self::KingCrab => Pose::of(Clip::Idle, 1.0 + prey.alert * 2.5),
            Self::Crab { buried, calm, digging } => crab(prey, settled, buried, calm, digging, dt),
        }
    }
}

fn lobster(prey: &mut Prey, walk_speed: f64) -> Pose {
    let params = prey.params;
    let stride = |speed: f64| (speed / walk_speed).min(MAX_STRIDE);
    match prey.state {
        State::Lured if prey.timer < params.lured_crawl_sec => Pose::of(Clip::Walk, stride(params.lured_crawl_m / params.lured_crawl_sec)),
        State::Lured => Pose::of(Clip::Idle, 1.4),
        State::Retreat => Pose::of(Clip::Walk, -stride(params.lured_crawl_m)),
        State::Flee => {
            let flips = (params.flee_sec / params.flip_sec).round().max(1.0);
            Pose { kicks_sand: prey.timer < 0.15, ..Pose::of(Clip::Flee, flips * params.flip_sec / params.flee_sec) }
        }
        // con ở ngoài hang không biến mất: dựng râu canh chừng rồi bò về, tới nơi thì luật coi là hết trốn
        State::Hidden => {
            let left = params.hide_sec - prey.timer;
            prey.place_along_escape((left / RETURN_SEC).clamp(0.0, 1.0));
            if left > RETURN_SEC { Pose::of(Clip::Alert, 1.2) } else { Pose::of(Clip::Walk, stride(prey.escape_length() / RETURN_SEC)) }
        }
        _ if prey.alert >= 0.5 => Pose::of(Clip::Alert, 0.6 + prey.alert),
        _ => Pose::of(Clip::Idle, 1.0 + prey.alert),
    }
}

/// Ghẹ xanh: vùi cát, giơ càng, lướt ngang rồi vùi lại ở chỗ mới
fn crab(prey: &Prey, settled: bool, buried: &mut bool, calm: &mut f64, digging: &mut f64, dt: f64) -> Pose {
    match prey.state {
        State::Flee => {
            let t = (prey.timer / prey.params.flee_sec).clamp(0.0, 1.0);
            return Pose { mirror: prey.mirror, kicks_sand: prey.timer < 0.2, ..Pose::of(Clip::Flee, 1.25 - 0.5 * t) };
        }
        State::Hidden => {
            if settled {
                (*buried, *digging) = (true, DIG_SEC);
            }
            return Pose { kicks_sand: *digging > 0.0, ..Pose::of(Clip::Buried, 1.0) };
        }
        _ => {}
    }
    *calm = if prey.alert > 0.0 { 0.0 } else { *calm + dt };
    if *buried && prey.alert > RISE_ALERT {
        *buried = false;
    } else if !*buried && *calm > CALM_SEC {
        (*buried, *digging) = (true, DIG_SEC);
    }
    if *buried {
        return Pose { kicks_sand: *digging > 0.0, ..Pose::of(Clip::Buried, 1.0) };
    }
    if prey.alert >= 0.5 { Pose::of(Clip::Threat, 0.8 + prey.alert) } else { Pose::of(Clip::Idle, 1.0 + prey.alert) }
}
