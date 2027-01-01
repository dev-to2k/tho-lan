// Âm thanh dưới nước, tổng hợp hết bằng code. Tiếng ngắn được dựng sẵn thành mẫu lúc khởi tạo nên khi chơi gần như không tốn CPU.
//   nguồn (nền, rạn, hơi thở, hiệu ứng) -> lọc trầm theo độ sâu -> âm lượng -> nén -> chặn đỉnh -> loa
import { clamp, lerp, makeRandom, smoothstep } from './math.js';

const RATE = 32000; // đủ tới 16 kHz, nhẹ bộ nhớ
const TAU = Math.PI * 2;

// ---------- Dựng mẫu âm (chỉ là toán trên mảng số) ----------
const samples = (seconds) => new Float32Array(Math.round(seconds * RATE));

function normalize(a, peak = 0.9) {
  let m = 0;
  for (const x of a) m = Math.max(m, Math.abs(x));
  if (m > 0) for (let i = 0; i < a.length; i++) a[i] *= peak / m;
  return a;
}

/** Cho đầu và cuối về 0 để không có tiếng "tạch". */
function fadeEnds(a, seconds = 0.004) {
  const n = Math.round(seconds * RATE);
  for (let i = 0; i < n; i++) { a[i] *= i / n; a[a.length - 1 - i] *= i / n; }
  return a;
}

/** Lọc hai cực (trạng thái biến thiên), tần số đổi được theo thời gian. mode: 'low' | 'band' | 'high' */
function filter(a, mode, freq, q = 0.7) {
  const out = new Float32Array(a.length), k = 1 / q, moving = typeof freq === 'function';
  let low = 0, band = 0, g = 0, norm = 0;
  for (let i = 0; i < a.length; i++) {
    if (i === 0 || (moving && i % 32 === 0)) {
      g = Math.tan(Math.PI * Math.min(moving ? freq(i / RATE) : freq, RATE * 0.45) / RATE);
      norm = 1 / (1 + g * (g + k));
    }
    const h = (a[i] - low - (g + k) * band) * norm;
    const b = band + g * h, l = low + g * b;
    band = b + g * h;
    low = l + g * b;
    out[i] = mode === 'low' ? l : mode === 'band' ? b * k : h;
  }
  return out;
}

function noise(seconds, rand) {
  const a = samples(seconds);
  for (let i = 0; i < a.length; i++) a[i] = rand() * 2 - 1;
  return a;
}

function mix(out, a, gain = 1, at = 0) {
  const s = Math.round(at * RATE);
  for (let i = 0; i < a.length && s + i < out.length; i++) out[s + i] += a[i] * gain;
  return out;
}

/** Một bọt khí kêu: bọt bán kính r mét ngân ở 3,26 / r Hz rồi tắt, cao độ nhích lên khi nó tách ra. */
function addBlub(out, at, r, gain) {
  const f0 = 3.26 / r, decay = 5 + f0 * 0.018, n = Math.min(out.length - Math.round(at * RATE), Math.round(RATE * 7 / decay));
  const s = Math.round(at * RATE);
  const step = TAU * f0 / RATE, fall = Math.exp(-decay * 0.5 / RATE);
  let phase = 0, e = 1; // e*e là độ to đang tắt dần
  for (let i = 0; i < n; i++) {
    phase += step * (1.35 - 0.35 * e);
    out[s + i] += Math.sin(phase) * e * e * Math.min(1, i * 400 / RATE) * gain;
    e *= fall;
  }
}

/** Nối đuôi vào đầu cho mẫu lặp không lộ mối nối. */
function loopable(a, seconds) {
  const n = Math.round(seconds * RATE), len = a.length - n, out = a.slice(0, len);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    out[i] = a[i] * Math.sqrt(t) + a[len + i] * Math.sqrt(1 - t);
  }
  return out;
}

const SOUNDS = {
  // Nền biển sâu: ồn nâu rất trầm, dâng lên hạ xuống chậm
  deep(rand) {
    return [0, 1].map(() => {
      const a = noise(13, rand);
      let b = 0;
      for (let i = 0; i < a.length; i++) { b = b * 0.997 + a[i] * 0.05; a[i] = b; }
      const rumble = normalize(filter(filter(a, 'low', 230), 'high', 45), 0.8);
      const wash = normalize(filter(noise(13, rand), 'band', (t) => 320 + 120 * Math.sin(t * TAU / 12), 0.8), 0.10);
      const swell = rand() * TAU;
      for (let i = 0; i < wash.length; i++) wash[i] *= 0.6 + 0.4 * Math.sin(i / RATE * TAU / 6 + swell);
      return normalize(loopable(mix(rumble, wash), 1), 0.85);
    });
  },
  // Tôm búng: hàng nghìn tiếng tách cực ngắn, đa số xa và nhỏ, lâu lâu một tiếng ngay gần
  reef(rand) {
    const L = samples(9), R = samples(9);
    for (let n = 0; n < 1900; n++) {
      const at = Math.floor(rand() * (L.length - 400)), loud = 0.03 / Math.pow(0.03 + rand(), 0.75), pan = rand();
      const f = 2500 + 7000 * rand(), d = 900 + 2600 * rand(), len = Math.min(400, Math.round(RATE * 6 / d)), ph = rand() * TAU;
      for (let i = 0; i < len; i++) {
        const t = i / RATE, x = (Math.sin(TAU * f * t + ph) * 0.6 + (rand() - 0.5)) * Math.exp(-t * d) * loud;
        L[at + i] += x * Math.sqrt(1 - pan);
        R[at + i] += x * Math.sqrt(pan);
      }
    }
    return [L, R].map((a) => normalize(loopable(filter(a, 'high', 1500), 0.5), 0.8));
  },
  // Trên mặt nước: sóng vỗ và gió
  surface(rand) {
    return [0, 1].map(() => {
      const a = filter(filter(noise(11, rand), 'low', 2600), 'high', 160), p = rand();
      for (let i = 0; i < a.length; i++) {
        const t = i / RATE;
        a[i] *= 0.25 + 0.5 * Math.pow(0.5 + 0.5 * Math.sin(TAU * (t / 5 + p * 0.2)), 2) + 0.25 * Math.pow(0.5 + 0.5 * Math.sin(TAU * (t / 3.33 + p)), 3);
      }
      return normalize(loopable(a, 1), 0.7);
    });
  },
  // Hít qua regulator: van bật, rồi khí rít qua ống
  inhale(rand) {
    const T = 1.5, src = noise(T, rand), out = samples(T);
    mix(out, filter(src, 'band', (t) => 620 + 260 * Math.sin(Math.PI * t / T), 2.2), 1);
    mix(out, filter(src, 'band', (t) => 1650 + 500 * Math.sin(Math.PI * t / T), 3.5), 0.75);
    mix(out, filter(src, 'band', 3600, 1.5), 0.22);
    for (let i = 0; i < out.length; i++) {
      const t = i / RATE;
      out[i] *= smoothstep(0, 0.14, t) * (1 - smoothstep(T - 0.45, T, t)) * (0.9 + 0.1 * Math.sin(TAU * 27 * t)); // màng van rung
    }
    normalize(out, 0.8);
    for (const [at, gain] of [[0.012, 0.22], [T - 0.2, 0.12]]) {
      mix(out, filter(noise(0.02, rand).map((x, i) => x * Math.exp(-i / 90)), 'band', 1900, 3), gain, at);
    }
    return [fadeEnds(normalize(out, 0.8))];
  },
  // Thở ra: khí trào qua van, rồi cả chùm bọt lục bục chạy ngang tai
  exhale(rand) {
    const T = 2.4, out = [samples(T), samples(T)];
    const air = filter(noise(T, rand), 'low', (t) => 620 - 150 * t, 1);
    for (let i = 0; i < air.length; i++) {
      const t = i / RATE;
      air[i] *= smoothstep(0, 0.1, t) * (1 - smoothstep(1.0, 1.9, t)) * (0.65 + 0.35 * Math.sin(TAU * (11 + 3 * Math.sin(t * 5)) * t));
    }
    normalize(air, 0.22);
    for (const a of out) mix(a, air);
    for (let t = 0.03; t < T - 0.25; t += 0.006 + 0.022 * rand() * (1 + t * 1.3)) {
      const r = 0.0035 + 0.013 * Math.pow(rand(), 1.4), pan = 0.15 + 0.7 * rand();
      const gain = Math.pow(r / 0.012, 0.8) * (0.3 + 0.7 * rand()) * (1 - smoothstep(0.9, T - 0.25, t)) * smoothstep(0, 0.15, t);
      addBlub(out[0], t, r, gain * Math.sqrt(1 - pan));
      addBlub(out[1], t, r, gain * Math.sqrt(pan));
    }
    return out.map((a) => fadeEnds(normalize(a, 0.8), 0.02));
  },
  bubble(rand) {
    const out = samples(0.5);
    for (let t = 0.002; t < 0.22; t += 0.03 + 0.06 * rand()) addBlub(out, t, 0.0035 + 0.005 * rand(), 0.4 + 0.6 * rand());
    return [fadeEnds(normalize(out, 0.7), 0.002)];
  },
  // Chộp được: nước bị găng tay khuấy, rồi một tiếng "cộp" mềm
  grab(rand) {
    const out = samples(0.45);
    const swish = filter(noise(0.3, rand), 'band', (t) => 500 + 2600 * t, 1.2);
    for (let i = 0; i < swish.length; i++) swish[i] *= Math.pow(Math.sin(Math.PI * i / swish.length), 2);
    mix(out, normalize(swish, 0.35));
    let ph = 0;
    for (let i = Math.round(0.11 * RATE); i < out.length; i++) {
      const t = i / RATE - 0.11;
      ph += TAU * (120 + 210 * Math.exp(-t * 38)) / RATE;
      out[i] += Math.sin(ph) * Math.exp(-t * 17) * Math.min(1, t * 700) * 0.8;
    }
    addBlub(out, 0.2, 0.0045, 0.22);
    addBlub(out, 0.25, 0.0036, 0.18);
    return [fadeEnds(normalize(out, 0.8))];
  },
  // Đồng xu: hai tiếng chuông kim loại, họa âm lệch như kim loại thật
  coin() {
    const out = samples(1.1);
    for (const [at, f, g] of [[0.002, 1318.5, 0.7], [0.085, 1975.5, 1]]) {
      for (const [k, a, d] of [[1, 1, 5], [2.76, 0.35, 9], [5.4, 0.14, 16], [1.003, 0.5, 5.5]]) {
        for (let i = Math.round(at * RATE); i < out.length; i++) {
          const t = i / RATE - at;
          out[i] += Math.sin(TAU * f * k * t) * Math.exp(-t * d) * Math.min(1, t * 900) * a * g;
        }
      }
    }
    return [fadeEnds(normalize(out, 0.6), 0.02)];
  },
  // Máy tính lặn báo: hai tiếng bíp tròn, nghe rõ nhưng không chói
  warn() {
    const out = samples(0.5);
    for (const at of [0.005, 0.2]) {
      for (let i = 0; i < 0.14 * RATE; i++) {
        const t = i / RATE, env = smoothstep(0, 0.006, t) * (1 - smoothstep(0.1, 0.14, t));
        out[Math.round(at * RATE) + i] += (Math.sin(TAU * 1180 * t) + 0.28 * Math.sin(TAU * 3540 * t) + 0.1 * Math.sin(TAU * 5900 * t)) * env;
      }
    }
    return [normalize(out, 0.6)];
  },
  // Nhảy xuống nước: cú đập, nước tóe, rồi bọt sủi
  splash(rand) {
    const T = 1.9, out = [samples(T), samples(T)];
    for (const a of out) {
      const spray = filter(noise(T, rand), 'low', (t) => 350 + 6500 * Math.exp(-t * 3.2), 0.8);
      for (let i = 0; i < spray.length; i++) { const t = i / RATE; spray[i] *= smoothstep(0, 0.012, t) * (Math.exp(-t * 4.5) + 0.25 * Math.exp(-t * 1.9)); }
      mix(a, normalize(spray, 0.75));
      for (let t = 0.15; t < 1.5; t += 0.008 + 0.035 * rand()) addBlub(a, t, 0.003 + 0.009 * rand() ** 2, 0.2 * (1 - t / 1.6) * rand());
    }
    let ph = 0;
    for (let i = 0; i < 0.5 * RATE; i++) {
      const t = i / RATE;
      ph += TAU * (48 + 90 * Math.exp(-t * 22)) / RATE;
      const x = Math.sin(ph) * Math.exp(-t * 9) * Math.min(1, t * 300) * 0.7;
      out[0][i] += x; out[1][i] += x;
    }
    return out.map((a) => fadeEnds(normalize(a, 0.85)));
  },
};
// Số bản khác nhau của mỗi tiếng, để nghe lặp không chán
const VARIANTS = { inhale: 2, exhale: 2, bubble: 4, grab: 2 };
// gain: độ to khi phát. near: âm trong tai người lặn, không bị nước lọc bớt. jitter: lệch cao độ ngẫu nhiên.
const EFFECTS = {
  bubble: { gain: 0.35, jitter: 0.18 },
  grab: { gain: 0.55, jitter: 0.06 },
  coin: { gain: 0.34, jitter: 0, near: true },
  warn: { gain: 0.38, jitter: 0, near: true },
  splash: { gain: 0.85, jitter: 0.06 },
};

export class DiveAudio {
  /** context: chỉ truyền khi kiểm thử (OfflineAudioContext). hrtf: nghe rõ trước sau hơn khi đeo tai nghe, tốn CPU hơn. */
  constructor({ context, volume = 0.8, hrtf = false, seed = 11 } = {}) {
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    this.context = context ?? new Context({ latencyHint: 'interactive' });
    this.random = makeRandom(seed);
    this.hrtf = hrtf;
    this.onExhale = null; // (giây) => void, gọi đúng lúc thở ra để thả bong bóng cho khớp tiếng
    this.depth = 5;
    this.reef = 1; // 0..1, mức náo nhiệt của rạn san hô quanh đây
    this._volume = volume;
    this._muted = false;
    this.started = false; // đã có lần resume() nào chưa
    this.breath = { rate: 0, next: 0 };
    this.buffers = {};
    for (const name in SOUNDS) {
      this.buffers[name] = Array.from({ length: VARIANTS[name] ?? 1 }, () => this._buffer(SOUNDS[name](this.random)));
    }
    this._buildGraph();
    this.setDepth(this.depth, 0);
    this._onVisibility = () => {
      if (!this.started) return;
      if (document.hidden) this.context.suspend(); else if (!this.paused) this.context.resume();
    };
    if (!context) {
      document.addEventListener('visibilitychange', this._onVisibility);
      this.timer = setInterval(() => this._schedule(this.context.currentTime + 0.4), 150);
    }
  }

  _buffer(channels) {
    const b = this.context.createBuffer(channels.length, channels[0].length, RATE);
    channels.forEach((a, i) => b.getChannelData(i).set(a));
    return b;
  }

  _gain(value, to) {
    const g = this.context.createGain();
    g.gain.value = value;
    g.connect(to);
    return g;
  }

  _filter(type, frequency, to) {
    const f = this.context.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.connect(to);
    return f;
  }

  _loop(name, to, rate = 1) {
    const s = this.context.createBufferSource();
    s.buffer = this.buffers[name][0];
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(to);
    s.start(0, this.random() * s.buffer.duration);
    return s;
  }

  _buildGraph() {
    const c = this.context;
    const limit = c.createWaveShaper(); // chốt chặn cuối: thẳng tới 0,7 rồi cong dần, không bao giờ vượt 0,96
    limit.curve = new Float32Array(2049).map((_, i) => {
      const x = (i / 1024 - 1) * 2, a = Math.abs(x);
      return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.26 * Math.tanh((a - 0.7) / 0.26));
    });
    limit.connect(c.destination);
    this.half = this._gain(0.5, limit); // đường cong phủ tới mức 2
    const squash = c.createDynamicsCompressor();
    squash.threshold.value = -10; squash.ratio.value = 4; squash.attack.value = 0.004; squash.release.value = 0.2;
    squash.connect(this.half);
    this.master = this._gain(this._volume, squash);
    this.near = this._gain(1, this.master); // trong mũ lặn: hơi thở, máy đo
    this.water = this._filter('lowpass', 6000, this.master); // ngoài nước: càng sâu càng đục
    this.water.Q.value = 0.4;
    this.levels = {
      deep: this._gain(0, this.master),
      reef: this._gain(0, this.water),
      surface: this._gain(0, this.master),
    };
    this.loops = [
      this._loop('deep', this.levels.deep), this._loop('deep', this._gain(0.5, this.levels.deep), 0.61),
      this._loop('reef', this.levels.reef), this._loop('reef', this._gain(0.6, this.levels.reef), 0.79),
      this._loop('surface', this.levels.surface),
    ];
    this.breathOut = this._gain(0.5, this._filter('lowpass', 5200, this.near));
  }

  /** Phải gọi ngay trong lúc người dùng chạm hoặc bấm phím (Safari iPhone bắt buộc). */
  resume() {
    this.started = true;
    this.paused = false;
    const s = this.context.createBufferSource(); // mẫu câm: mở khóa loa trên iPhone đời cũ
    s.buffer = this.context.createBuffer(1, 1, RATE);
    s.connect(this.context.destination);
    s.start();
    return this.context.resume();
  }

  /** Dừng hẳn, ví dụ khi mở bảng tạm dừng. */
  pause() {
    this.paused = true;
    return this.context.suspend();
  }

  _ramp(param, value, seconds) {
    const t = this.context.currentTime;
    if (seconds > 0) param.setTargetAtTime(value, t, seconds / 3);
    else param.value = value;
  }

  get volume() { return this._volume; }
  set volume(v) { this._volume = clamp(v, 0, 1); this._ramp(this.master.gain, this._muted ? 0 : this._volume, 0.05); }
  get muted() { return this._muted; }
  set muted(m) { this._muted = !!m; this.volume = this._volume; }

  /** Độ sâu của tai (m), âm là đang ở trên mặt nước. Gọi mỗi khung hình cũng được. */
  setDepth(m, seconds = 0.35) {
    const under = m > 0;
    if (seconds > 0 && Math.abs(m - this.depth) < 0.05 && under === this.depth > 0 && this.reef === this._lastReef) return;
    this.depth = m;
    this._lastReef = this.reef;
    const fast = Math.min(seconds, 0.35);
    this._ramp(this.water.frequency, under ? 900 + 8100 * Math.exp(-m / 16) : 15000, fast);
    this._ramp(this.levels.surface.gain, under ? 0.12 * Math.exp(-m / 1.5) : 0.42, fast);
    this._ramp(this.levels.deep.gain, under ? lerp(0.16, 0.42, smoothstep(0, 35, m)) : 0, fast);
    this._ramp(this.levels.reef.gain, under ? 0.20 * this.reef * smoothstep(0, 1.5, m) * (1 - 0.94 * smoothstep(12, 32, m)) : 0, fast);
  }

  /** rate: nhịp thở mỗi phút (bình thường 10, mệt 20). 0 là nín thở. */
  breathe(rate) {
    if (rate > 0 && !(this.breath.rate > 0)) this.breath.next = this.context.currentTime + 0.1;
    this.breath.rate = Math.min(rate, 40);
  }

  /** Xếp lịch hơi thở tới thời điểm `until`. */
  _schedule(until) {
    const b = this.breath;
    while (b.rate > 0 && b.next < until) {
      const period = 60 / b.rate, effort = clamp((b.rate - 8) / 16, 0, 1);
      const at = Math.max(b.next, this.context.currentTime);
      const inhale = clamp(period * 0.32, 0.55, 1.7), exhale = clamp(period * 0.42, 0.75, 2.6);
      this._breathPart('inhale', at, inhale, lerp(0.34, 0.6, effort));
      const out = at + inhale + period * 0.05;
      this._breathPart('exhale', out, exhale, lerp(0.55, 0.8, effort));
      if (this.timer) setTimeout(() => { if (this.breath.rate > 0) this.onExhale?.(exhale); }, (out - this.context.currentTime) * 1000);
      b.next = at + period * (0.96 + 0.08 * this.random());
    }
  }

  _breathPart(name, at, seconds, gain) {
    const c = this.context, s = c.createBufferSource(), list = this.buffers[name];
    s.buffer = list[Math.floor(this.random() * list.length)];
    s.playbackRate.value = clamp(s.buffer.duration / seconds, 0.85, 1.35) * (0.97 + 0.06 * this.random());
    const g = this._gain(gain, this.breathOut);
    const length = s.buffer.duration / s.playbackRate.value;
    if (seconds < length) { // thở gấp thì cắt ngắn cho êm
      g.gain.setValueAtTime(gain, at + seconds * 0.7);
      g.gain.linearRampToValueAtTime(0, at + seconds);
    }
    s.connect(g);
    s.start(at);
    s.stop(at + Math.min(seconds, length) + 0.02);
    s.onended = () => g.disconnect();
  }

  /** Phát một tiếng. position: [x, y, z] trong cảnh; bỏ trống thì nghe ở giữa. */
  play(name, { position, gain = 1, rate = 1, delay = 0 } = {}) {
    const e = EFFECTS[name];
    if (!e) throw new Error(`Không có tiếng "${name}". Có: ${Object.keys(EFFECTS).join(', ')}`);
    const c = this.context;
    if (this.timer && c.state !== 'running') return; // đang tắt thì bỏ qua, kẻo lúc mở lại nổ ra một loạt
    const s = c.createBufferSource(), list = this.buffers[name];
    s.buffer = list[Math.floor(this.random() * list.length)];
    s.playbackRate.value = rate * (1 + (this.random() * 2 - 1) * e.jitter);
    const g = this._gain(e.gain * gain, e.near ? this.near : this.water);
    let from = g;
    if (position) {
      from = c.createPanner();
      from.panningModel = this.hrtf ? 'HRTF' : 'equalpower';
      from.distanceModel = 'inverse';
      from.refDistance = 1.5;
      from.rolloffFactor = 1;
      from.maxDistance = 60;
      if (from.positionX) ['positionX', 'positionY', 'positionZ'].forEach((k, i) => { from[k].value = position[i]; });
      else from.setPosition(...position);
      from.connect(g);
      const both = this._gain(0.45, g); // dưới nước khó định hướng: luôn lọt một phần sang tai kia
      both.channelCount = 1;
      both.channelCountMode = 'explicit';
      from.connect(both);
    }
    s.connect(from);
    s.start(c.currentTime + delay);
    s.onended = () => { g.disconnect(); if (from !== g) from.disconnect(); };
  }

  /** Đặt tai người nghe theo camera. Gọi mỗi khung hình. */
  setListener(camera) {
    const m = camera.world, l = this.context.listener;
    const v = [m[12], m[13], m[14], -m[8], -m[9], -m[10], m[4], m[5], m[6]];
    if (!l.positionX) { // Firefox
      l.setPosition(v[0], v[1], v[2]);
      l.setOrientation(v[3], v[4], v[5], v[6], v[7], v[8]);
      return;
    }
    ['positionX', 'positionY', 'positionZ', 'forwardX', 'forwardY', 'forwardZ', 'upX', 'upY', 'upZ']
      .forEach((k, i) => { l[k].value = v[i]; });
  }

  dispose() {
    clearInterval(this.timer);
    document.removeEventListener('visibilitychange', this._onVisibility);
    return this.context.close();
  }
}
