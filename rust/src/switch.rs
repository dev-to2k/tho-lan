//! Đổi mức chi tiết êm như chooseLevel và addFading trong scatter.ts: có khoảng chừa, hai bản tan vào nhau.

use crate::cull::HIDDEN;

const FADE_SEC: f64 = 0.4;
/// Nhiều hơn số này cùng đổi một lúc trên một mức thì phần dư nhảy thẳng
pub const FADE_CAPACITY: usize = 24;
const FADE_RADIUS: f32 = 0.5;
/// Vật nhỏ chỉ tan dần khi đổi từ hoặc sang bản đẹp nhất
const CLOSE_FADE_RADIUS: f32 = 0.2;
/// Ra xa hơn ngưỡng 6% mới đổi sang bản nhẹ. Khoảng cách ở đây đã bình phương
const SWITCH_SLACK: f32 = 1.0 / (1.06 * 1.06);
/// Camera nhảy xa hơn chừng này trong một khung là sang chỗ khác, mét
const JUMP: f32 = 1.5;
/// Mức đầu của vật chưa từng thấy
const UNKNOWN: u8 = 254;

#[derive(Clone, Copy)]
struct Choice {
    level: u8,
    before: u8,
    changed_at: f64,
}

/// Một vật đang tan: dương là bản đang hiện ra, âm là bản đang tan đi
pub struct Fading {
    pub item: usize,
    pub level: u8,
    pub amount: f32,
}

pub struct Smooth {
    /// Nới cầu bao khi lọc lượt hình, mét
    pub margin: f32,
    /// Lô vẽ các vật đang tan, cùng số mức
    pub fade_batch: Option<u32>,
    pub fading: Vec<Fading>,
    choices: Vec<Choice>,
    used: [usize; 4],
    seen_from: Option<[f32; 3]>,
    is_jump: bool,
    time: f64,
}

impl Smooth {
    pub fn new(margin: f32, fade_batch: Option<u32>, count: usize) -> Self {
        Self {
            margin,
            fade_batch,
            fading: Vec::with_capacity(FADE_CAPACITY * 4),
            choices: vec![Choice { level: UNKNOWN, before: HIDDEN, changed_at: f64::NEG_INFINITY }; count],
            used: [0; 4],
            seen_from: None,
            is_jump: true,
            time: 0.0,
        }
    }

    pub fn begin(&mut self, eye: [f32; 3], time: f64) {
        let moved = |from: [f32; 3]| (0..3).map(|k| (eye[k] - from[k]).powi(2)).sum::<f32>();
        self.is_jump = self.seen_from.is_none_or(|from| moved(from) > JUMP * JUMP);
        self.seen_from = Some(eye);
        self.time = time;
        self.fading.clear();
        self.used = [0; 4];
    }

    /// level_at nhận hệ số nhân vào khoảng cách bình phương
    pub fn choose(&mut self, item: usize, level_at: impl Fn(f32) -> u8) -> u8 {
        let choice = &mut self.choices[item];
        let wanted = level_at(1.0);
        if self.is_jump || choice.level == UNKNOWN {
            *choice = Choice { level: wanted, before: HIDDEN, changed_at: f64::NEG_INFINITY };
            return wanted;
        }
        // HIDDEN là số lớn nhất nên "nhẹ hơn" chỉ là so lớn nhỏ
        let is_coarser = wanted > choice.level;
        if wanted == choice.level || (is_coarser && level_at(SWITCH_SLACK) == choice.level) {
            return choice.level;
        }
        *choice = Choice { level: wanted, before: choice.level, changed_at: self.time };
        wanted
    }

    /// true: vật này vẽ ở lô đang tan, không vẽ ở lô thường
    pub fn fade(&mut self, item: usize, radius: f32) -> bool {
        let Choice { level, before, changed_at } = self.choices[item];
        let progress = (self.time - changed_at) / FADE_SEC;
        let is_worth = radius > FADE_RADIUS || (radius > CLOSE_FADE_RADIUS && (level == 0 || before == 0));
        if self.fade_batch.is_none() || !is_worth || !(0.0..1.0).contains(&progress) {
            return false;
        }
        let pair = [(level, progress.max(0.001) as f32), (before, -progress as f32)];
        let shown = pair.iter().filter(|(level, _)| *level != HIDDEN);
        if shown.clone().any(|(level, _)| self.used[*level as usize] >= FADE_CAPACITY) {
            return false;
        }
        for &(level, amount) in shown {
            self.used[level as usize] += 1;
            self.fading.push(Fading { item, level, amount });
        }
        true
    }
}
