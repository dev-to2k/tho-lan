// Vòng lặp chính, đổi kích thước, tự điều chỉnh độ phân giải theo tốc độ máy.
import { Node, Camera } from './scene.js';
import { Renderer } from './renderer.js';

const LEVELS = ['low', 'medium', 'high'];

export class Engine {
  constructor(canvas, { quality = 'auto', targetFps, autoScale = true, pixelRatio, compress } = {}) {
    const touch = matchMedia('(pointer: coarse)').matches;
    this.canvas = canvas;
    this.auto = quality === 'auto';
    this.targetFps = targetFps ?? (touch ? 30 : 60);
    this.renderer = new Renderer(canvas, { quality: this.auto ? (touch ? 'low' : 'high') : quality, compress });
    this.scene = new Node('scene');
    this.camera = new Camera();
    this.callbacks = [];
    this.time = 0;
    this.scale = 1;
    this.autoScale = autoScale;
    this.pixelRatio = pixelRatio;
    this.stats = { fps: 0, cpuMs: 0, drawCalls: 0, triangles: 0, width: 0, height: 0, gpu: null };
    this.running = false;
    this.window = { time: 0, frames: 0, slow: 0 };
    this.tick = this.tick.bind(this);
    document.addEventListener('visibilitychange', () => { this.last = null; });
  }

  get ready() { return this.renderer.ready; }

  /**
   * Gọi sau khi dựng xong cảnh, trước start(): nạp sẵn shader, texture, lưới để không khựng khi xoay người lần đầu.
   * Gọi lại khi thêm loại vật mới vào cảnh.
   */
  warmup(scene = this.scene) {
    this.resize();
    return this.renderer.warmup(scene, this.camera);
  }

  /** Bật tắt đo thời gian card đồ họa từng chặng, đọc ở stats.gpu (ms). Máy không hỗ trợ thì stats.gpu là null. */
  setProfiling(on) { this.renderer.setProfiling(on); }

  onUpdate(fn) {
    this.callbacks.push(fn);
    return () => this.callbacks.splice(this.callbacks.indexOf(fn), 1);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = null;
    requestAnimationFrame(this.tick);
  }

  stop() { this.running = false; }

  setQuality(name) {
    this.auto = name === 'auto';
    if (!this.auto) this.renderer.setQuality(name);
    this.scale = 1;
  }

  tick(now) {
    if (!this.running) return;
    requestAnimationFrame(this.tick);
    const real = this.last === null ? 0 : (now - this.last) / 1000;
    this.last = now;
    this.step(Math.min(real, 0.05));
    if (real) this.measure(real);
  }

  /** Chạy đúng một khung hình. Dùng trực tiếp khi chụp ảnh hoặc kiểm thử. */
  step(dt) {
    const t0 = performance.now();
    this.time += dt;
    for (const fn of this.callbacks) fn(dt, this.time);
    this.resize();
    const r = this.renderer, stats = this.stats;
    r.render(this.scene, this.camera, this.time, dt);
    stats.drawCalls = r.stats.drawCalls;
    stats.triangles = r.stats.triangles;
    stats.width = this.canvas.width;
    stats.height = this.canvas.height;
    stats.gpu = r.profiler?.supported ? r.profiler.ms : null;
    stats.cpuMs = performance.now() - t0;
  }

  resize() {
    const r = this.renderer, max = this.pixelRatio ?? Math.min(devicePixelRatio, r.quality.maxPixelRatio);
    const w = Math.max(1, Math.round(this.canvas.clientWidth * max));
    const h = Math.max(1, Math.round(this.canvas.clientHeight * max));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    r.resize(w, h, this.scale);
  }

  /** Nạp shader của mức thấp hơn ở nền rồi mới chuyển, để lúc hạ mức không khựng thêm. */
  async lowerQuality() {
    const from = this.renderer.qualityName, next = LEVELS[LEVELS.indexOf(from) - 1];
    this.lowering = true;
    try {
      await this.renderer.warmup(this.scene, this.camera, next);
    } finally {
      this.lowering = false;
    }
    if (!this.auto || this.renderer.qualityName !== from) return;
    this.renderer.setQuality(next);
    this.scale = 1;
    this.window.slow = 0;
  }

  /** Mỗi nửa giây xem lại tốc độ. Chậm thì giảm độ phân giải, chạm đáy mà vẫn chậm thì hạ mức đồ họa. */
  measure(real) {
    const w = this.window;
    w.time += real;
    w.frames++;
    if (w.time < 0.5) return;
    const fps = w.frames / w.time;
    this.stats.fps = Math.round(fps);
    w.time = 0;
    w.frames = 0;
    if (!this.autoScale) return;
    if (fps < this.targetFps * 0.9) w.slow++;
    else w.slow = Math.min(w.slow, 0) - 1;
    if (w.slow >= 2) {
      w.slow = 0;
      if (this.scale > 0.65) this.scale = Math.max(0.6, this.scale * 0.88);
      else if (this.auto && !this.lowering && this.renderer.qualityName !== 'low') this.lowerQuality();
    } else if (w.slow <= -20 && this.scale < 1) {
      w.slow = 0;
      this.scale = Math.min(1, this.scale * 1.08);
    }
  }
}
