//! Một con vật trong vùng nhớ chung. JavaScript vẫn giữ con vật: chép vào đây, gọi một luật, chép ra.

use crate::motion::{Motion, Pose};
use crate::prey::{Dash, Hunter, Params, Prey, State};

#[repr(C)]
#[derive(Default)]
pub struct PreyRow {
    pub state: f64,
    pub timer: f64,
    pub alert: f64,
    pub pokes: f64,
    pub yaw: f64,
    pub home: [f64; 3],
    pub position: [f64; 3],
    pub hunter: [f64; 3],
    pub hunter_speed: f64,
    pub lamp_on_prey: f64,
    /// Bốn ô tư thế, chỉ `mover_update` ghi
    pub clip: f64,
    pub time_scale: f64,
    pub mirror: f64,
    pub kicks_sand: f64,
}

/// Phần cử động Rust phải nhớ giữa hai khung của một con vật
pub struct Mover {
    pub params: Params,
    pub motion: Motion,
    pub dash: Option<Dash>,
    pub dash_mirror: bool,
}

const STATES: [State; 7] =
    [State::Idle, State::Lured, State::Retreat, State::Flee, State::Hidden, State::Grabbed, State::Caught];

impl PreyRow {
    pub fn read(&self, params: Params) -> Prey {
        let mut prey = Prey::new(params, self.home, self.yaw);
        prey.state = STATES[self.state as usize % STATES.len()];
        prey.timer = self.timer;
        prey.alert = self.alert;
        prey.pokes = self.pokes as u32;
        prey.position = self.position;
        prey
    }

    pub fn write(&mut self, prey: &Prey) {
        self.state = f64::from(prey.state as u8);
        self.timer = prey.timer;
        self.alert = prey.alert;
        self.pokes = f64::from(prey.pokes);
        self.yaw = prey.yaw;
        self.home = prey.home;
        self.position = prey.position;
    }

    pub fn write_pose(&mut self, pose: Pose) {
        self.clip = f64::from(pose.clip as u8);
        self.time_scale = pose.time_scale;
        self.mirror = f64::from(u8::from(pose.mirror));
        self.kicks_sand = f64::from(u8::from(pose.kicks_sand));
    }

    pub fn hunter(&self) -> Hunter {
        Hunter { position: self.hunter, speed: self.hunter_speed, lamp_on_prey: self.lamp_on_prey != 0.0 }
    }
}
