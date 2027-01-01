//! Con vật: luật từ src/world/prey.ts và đường di chuyển từ src/world/motion.ts.
//! Loài mới chỉ thêm một bộ số `Params`. Mỗi khung gọi `update`, rồi chọc/bắt, rồi `travel`.

use std::f64::consts::{FRAC_PI_2, PI};

const LAMP_ALERT: f64 = 0.05;
/// Bơi chậm hơn mức này thì con vật không để ý
const QUIET_SPEED: f64 = 0.15;
const RETREAT_SEC: f64 = 1.0;

/// Xoay tối đa khi vọt đi, để hông hướng ra xa người chơi
const MAX_TURN: f64 = 1.1;
const TURN_SEC: f64 = 0.25;
/// Lệch hướng chạy thử lần lượt khi bị đá chặn
const DETOURS: [f64; 6] = [0.5, -0.5, 1.0, -1.0, 1.5, -1.5];
const PROBE: f64 = 0.25;

/// Phần quãng đường đi được trong nhát gập đuôi, còn lại là trôi
const POWER_SHARE: f64 = 0.62;
const POWER_TIME: f64 = 0.3;

/// Thứ tự các trạng thái là mã số đưa sang JavaScript
#[repr(u8)]
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum State {
    Idle,
    Lured,
    Retreat,
    Flee,
    Hidden,
    Grabbed,
    Caught,
}

#[repr(u8)]
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Grab {
    Ok,
    Damaged,
    TooLow,
    Pinched,
    Unavailable,
}

#[derive(Clone, Copy, PartialEq)]
pub enum Catch {
    Pickup,
    Lure,
    BackGrab,
}

#[derive(Clone, Copy)]
pub struct Params {
    pub catch: Catch,
    pub sense_radius: f64,
    pub alert_rate: f64,
    pub alert_decay: f64,
    pub facing_front: f64,
    pub facing_back: f64,
    pub lure_pokes: f64,
    pub lured_out_sec: f64,
    pub lured_crawl_m: f64,
    pub lured_crawl_sec: f64,
    pub grab_min_height: f64,
    pub flee_speed: f64,
    pub flee_sec: f64,
    pub hide_sec: f64,
    pub back_angle_deg: f64,
    /// Tự tìm hướng cát trống xa người chơi và ở lại chỗ mới; không thì chạy theo `escape_angle` rồi về hang
    pub dashes: bool,
    /// Hướng chạy so với mặt, radian: PI là lùi, PI/2 là ngang
    pub escape_angle: f64,
    pub escape_scale: f64,
    /// 1 là chạy đều, lớn hơn là vọt mạnh rồi hãm
    pub escape_power: f64,
    /// Độ dài một cú búng đuôi; 0 là không búng
    pub flip_sec: f64,
}

/// Số JavaScript dùng khi loài không ghi
const DEFAULTS: [f64; Params::NUMBERS] =
    [0.0, 0.0, 0.0, 0.2, 1.5, 1.1, 2.0, 4.0, 0.8, 1.0, 0.0, 1.0, 1.0, 12.0, 110.0, 0.0, PI, 1.0, 1.0, 0.0];

impl Params {
    pub const NUMBERS: usize = 20;

    /// Theo thứ tự các trường ở trên, NaN là không ghi. `catch`: 0 nhặt, 1 dụ, 2 bắt từ sau.
    pub fn from_numbers(numbers: &[f64; Self::NUMBERS]) -> Self {
        let n: [f64; Self::NUMBERS] = std::array::from_fn(|i| if numbers[i].is_nan() { DEFAULTS[i] } else { numbers[i] });
        Self {
            catch: match n[0] {
                1.0 => Catch::Lure,
                2.0 => Catch::BackGrab,
                _ => Catch::Pickup,
            },
            sense_radius: n[1],
            alert_rate: n[2],
            alert_decay: n[3],
            facing_front: n[4],
            facing_back: n[5],
            lure_pokes: n[6],
            lured_out_sec: n[7],
            lured_crawl_m: n[8],
            lured_crawl_sec: n[9],
            grab_min_height: n[10],
            flee_speed: n[11],
            flee_sec: n[12],
            hide_sec: n[13],
            back_angle_deg: n[14],
            dashes: n[15] != 0.0,
            escape_angle: n[16],
            escape_scale: n[17],
            escape_power: n[18],
            flip_sec: n[19],
        }
    }
}

/// Người chơi nhìn từ phía con mồi
#[derive(Clone, Copy)]
pub struct Hunter {
    pub position: [f64; 3],
    pub speed: f64,
    pub lamp_on_prey: bool,
}

#[derive(Clone, Copy)]
pub struct Dash {
    from: [f64; 3],
    angle: f64,
    length: f64,
    yaw_from: f64,
    yaw_turn: f64,
}

pub struct Prey {
    pub state: State,
    pub timer: f64,
    pub alert: f64,
    pub pokes: u32,
    pub home: [f64; 3],
    pub yaw: f64,
    pub position: [f64; 3],
    /// Lật trái phải: clip lướt chỉ có một bên. Chỉ có nghĩa khi đang chạy.
    pub mirror: bool,
    pub params: Params,
    pub dash: Option<Dash>,
}

fn smooth(t: f64) -> f64 {
    t * t * (3.0 - 2.0 * t)
}

/// Góc về khoảng -PI..PI
fn wrap(angle: f64) -> f64 {
    angle.sin().atan2(angle.cos())
}

/// Quãng đường (0..1) khi đã qua phần `t` của cú chạy: mỗi cú búng vọt nhanh rồi trôi chậm
fn flip_progress(t: f64, flips: f64) -> f64 {
    let at = t * flips;
    let done = at.floor().min(flips - 1.0);
    let phase = at - done;
    let within = if phase < POWER_TIME {
        POWER_SHARE * smooth(phase / POWER_TIME)
    } else {
        POWER_SHARE + (1.0 - POWER_SHARE) * (1.0 - (1.0 - (phase - POWER_TIME) / (1.0 - POWER_TIME)).powi(2))
    };
    (done + within) / flips
}

impl Prey {
    pub fn new(params: Params, home: [f64; 3], yaw: f64) -> Self {
        Self { state: State::Idle, timer: 0.0, alert: 0.0, pokes: 0, home, yaw, position: home, mirror: false, params, dash: None }
    }

    pub fn distance_to(&self, point: [f64; 3]) -> f64 {
        let [x, y, z] = std::array::from_fn(|k| point[k] - self.position[k]);
        (x * x + y * y + z * z).sqrt()
    }

    /// Góc (độ) giữa hướng mặt con vật và người chơi
    pub fn angle_from_face(&self, point: [f64; 3]) -> f64 {
        let (dx, dz) = (point[0] - self.position[0], point[2] - self.position[2]);
        let length = (dx * dx + dz * dz).sqrt();
        let dot = dx * self.yaw.sin() + dz * self.yaw.cos();
        let cosine = if length == 0.0 { 0.0 } else { dot / length };
        cosine.clamp(-1.0, 1.0).acos().to_degrees()
    }

    fn enter(&mut self, state: State) {
        self.state = state;
        self.timer = 0.0;
    }

    /// Dời ngang theo góc `angle` một đoạn tính từ `from`, giữ nguyên độ sâu
    fn place(&mut self, from: [f64; 3], angle: f64, distance: f64) {
        self.position[0] = from[0] + angle.sin() * distance;
        self.position[2] = from[2] + angle.cos() * distance;
    }

    fn update_alert(&mut self, hunter: &Hunter, dt: f64) {
        let Params { sense_radius, alert_rate, alert_decay, facing_front, facing_back, .. } = self.params;
        if sense_radius == 0.0 {
            return;
        }
        let near = self.distance_to(hunter.position) < sense_radius;
        let in_front = self.angle_from_face(hunter.position) <= 90.0;
        // đèn chỉ làm nó chói khi rọi vào mặt, rình từ sau lưng thì không sao
        if near && hunter.lamp_on_prey && in_front {
            self.alert += LAMP_ALERT * dt;
        }
        if near && hunter.speed >= QUIET_SPEED {
            let facing = if in_front { facing_front } else { facing_back };
            self.alert += alert_rate * (hunter.speed / 2.0).powi(2) * facing * dt;
        } else {
            self.alert -= alert_decay * dt;
        }
        self.alert = self.alert.clamp(0.0, 1.0);
    }

    /// Trả về true đúng lúc con vật bỏ chạy
    pub fn update(&mut self, hunter: &Hunter, dt: f64) -> bool {
        let params = self.params;
        self.timer += dt;
        match self.state {
            State::Idle => {
                self.update_alert(hunter, dt);
                if self.alert >= 1.0 {
                    self.enter(State::Flee);
                    return true;
                }
            }
            State::Lured => {
                let crawled = (self.timer / params.lured_crawl_sec).min(1.0) * params.lured_crawl_m;
                self.place(self.home, self.yaw, crawled);
                if self.timer > params.lured_crawl_sec + params.lured_out_sec {
                    self.enter(State::Retreat);
                }
            }
            State::Retreat => {
                let left = (1.0 - self.timer / RETREAT_SEC).max(0.0) * params.lured_crawl_m;
                self.place(self.home, self.yaw, left);
                if self.timer > RETREAT_SEC {
                    self.pokes = 0;
                    self.enter(State::Idle);
                }
            }
            State::Flee => {
                if self.timer > params.flee_sec {
                    self.enter(State::Hidden);
                }
            }
            State::Hidden => {
                if self.timer > params.hide_sec {
                    self.position = self.home;
                    self.alert = 0.0;
                    self.pokes = 0;
                    self.enter(State::Idle);
                }
            }
            State::Grabbed | State::Caught => {}
        }
        false
    }

    pub fn poke(&mut self) {
        if self.state != State::Idle || self.params.catch != Catch::Lure {
            return;
        }
        self.pokes += 1;
        if f64::from(self.pokes) >= self.params.lure_pokes {
            self.enter(State::Lured);
        }
    }

    pub fn scare(&mut self) {
        self.enter(State::Flee);
    }

    /// Chỉ xét kết quả, không đổi trạng thái
    pub fn grab(&self, hunter: [f64; 3]) -> Grab {
        let params = &self.params;
        if self.state != State::Idle && self.state != State::Lured {
            return Grab::Unavailable;
        }
        if params.catch == Catch::BackGrab && self.angle_from_face(hunter) < params.back_angle_deg {
            return Grab::Pinched;
        }
        if self.state == State::Lured && hunter[1] - self.position[1] < params.grab_min_height {
            return Grab::TooLow;
        }
        if params.catch == Catch::Lure && self.state == State::Idle { Grab::Damaged } else { Grab::Ok }
    }

    /// Dời con vật khi bỏ chạy. `is_sand`: chỗ này chạy qua và vùi xuống được không.
    /// Trả về true đúng lúc con vật dừng lại ở nhà mới.
    pub fn travel(&mut self, hunter: [f64; 3], is_sand: impl Fn(f64, f64) -> bool) -> bool {
        match self.state {
            State::Flee if self.params.dashes => self.dash(hunter, is_sand),
            State::Flee => {
                self.place_along_escape(self.escape_progress());
            }
            // dừng đâu thì vùi ở đó, và từ nay coi chỗ đó là nhà
            State::Hidden if self.dash.take().is_some() => {
                self.home = self.position;
                return true;
            }
            _ => {}
        }
        false
    }

    /// Quãng bỏ chạy, mét
    pub fn escape_length(&self) -> f64 {
        self.params.flee_speed * self.params.flee_sec * self.params.escape_scale
    }

    /// `share`: phần quãng bỏ chạy tính từ nhà, 0 là đang ở nhà
    pub fn place_along_escape(&mut self, share: f64) {
        self.place(self.home, self.yaw + self.params.escape_angle, self.escape_length() * share);
    }

    fn escape_progress(&self) -> f64 {
        let Params { flee_sec, flip_sec, escape_power, .. } = self.params;
        let t = (self.timer / flee_sec).clamp(0.0, 1.0);
        if flip_sec > 0.0 {
            flip_progress(t, (flee_sec / flip_sec).round().max(1.0))
        } else {
            1.0 - (1.0 - t).powf(escape_power)
        }
    }

    fn dash(&mut self, hunter: [f64; 3], is_sand: impl Fn(f64, f64) -> bool) {
        let dash = match self.dash {
            Some(dash) => dash,
            None => self.plan_dash(hunter, is_sand),
        };
        self.place(dash.from, dash.angle, dash.length * self.escape_progress());
        self.yaw = dash.yaw_from + dash.yaw_turn * smooth((self.timer / TURN_SEC).clamp(0.0, 1.0));
    }

    /// Chọn hướng xa người chơi nhất mà không đâm vào đá
    fn plan_dash(&mut self, hunter: [f64; 3], is_sand: impl Fn(f64, f64) -> bool) -> Dash {
        let from = self.position;
        let full = self.escape_length();
        let clear_length = |angle: f64| {
            let (sin, cos) = angle.sin_cos();
            let mut length = 0.0;
            while length < full && is_sand(from[0] + sin * (length + PROBE), from[2] + cos * (length + PROBE)) {
                length += PROBE;
            }
            length.min(full)
        };
        let away = (from[0] - hunter[0]).atan2(from[2] - hunter[2]);
        let (mut angle, mut length) = (away, clear_length(away));
        for detour in DETOURS {
            let option = clear_length(away + detour);
            // lệch hướng phải dài hơn hẳn mới đáng
            if option > length + 0.5 {
                (angle, length) = (away + detour, option);
            }
        }
        // +X cục bộ của con vật chỉ về góc yaw + 90 độ
        let right = wrap(angle - FRAC_PI_2 - self.yaw);
        let left = wrap(angle + FRAC_PI_2 - self.yaw);
        self.mirror = left.abs() < right.abs();
        let turn = if self.mirror { left } else { right };
        let dash = Dash { from, angle, length, yaw_from: self.yaw, yaw_turn: turn.clamp(-MAX_TURN, MAX_TURN) };
        self.dash = Some(dash);
        dash
    }
}

#[cfg(test)]
#[path = "prey_test.rs"]
mod tests;
