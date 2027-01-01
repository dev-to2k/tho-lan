// AnimationMixer kiểu three.js, lấy mẫu track bằng engine. Hòa clip theo trọng số giống three:
// nhiều clip cùng động một xương thì trộn theo tỉ lệ, tổng chưa đủ 1 thì pha thêm tư thế gốc.
import { quat } from '../src/math.js';
import { sampleTrack } from '../src/animation.js';
import { EventDispatcher } from './events.js';

export const LoopOnce = 2200, LoopRepeat = 2201;

/** tracks: [{ name: 'tên node.position|quaternion|scale', times, values, interpolation, path }], path theo sampleTrack. */
export class AnimationClip {
  constructor(name = '', duration = -1, tracks = []) {
    this.uuid = crypto.randomUUID();
    this.name = name;
    this.tracks = tracks;
    this.duration = duration >= 0 ? duration : Math.max(0, ...tracks.map((t) => t.times[t.times.length - 1]));
  }
  static findByName(clips, name) { return clips.find((clip) => clip.name === name) ?? null; }
}

const sample = new Float64Array(4);

/** Một thuộc tính (vị trí, xoay, tỉ lệ) của một node đang được clip điều khiển. */
class Binding {
  constructor(target, size) {
    this.target = target;
    this.size = size;
    this.users = 0; // số action đang chạy động tới nó
    this.value = new Float64Array(size);
    this.weight = 0;
  }
  saveRest() {
    this.rest = Float64Array.from(this.target.toArray());
    this.applied = this.rest.slice();
  }
  mix(from, t) {
    const { value, size } = this;
    if (size === 4) quat.slerp(value, value, from, t);
    else for (let i = 0; i < size; i++) value[i] = value[i] * (1 - t) + from[i] * t;
  }
  add(weight) {
    if (this.weight === 0) for (let i = 0; i < this.size; i++) this.value[i] = sample[i];
    this.weight += weight;
    if (this.weight !== weight) this.mix(sample, weight / this.weight);
  }
  apply() {
    if (this.weight === 0) this.value.set(this.rest);
    else if (this.weight < 1) this.mix(this.rest, 1 - this.weight);
    this.weight = 0;
    // Không đổi thì không ghi, để game tự đặt giá trị khi clip đứng yên.
    if (this.value.every((v, i) => v === this.applied[i])) return;
    this.applied.set(this.value);
    this.target.fromArray(this.value);
  }
}

/** Một clip đang phát: thời gian, lặp, mờ dần vào ra. Tạo bằng mixer.clipAction(clip). */
export class AnimationAction {
  constructor(mixer, clip, bindings) {
    this._mixer = mixer;
    this._clip = clip;
    this._bindings = bindings; // cùng thứ tự clip.tracks, null nếu không tìm thấy node
    this._fade = null; // { start, end, from, to } theo giờ của mixer
    this._loopCount = -1;
    this.loop = LoopRepeat;
    this.repetitions = Infinity;
    this.time = 0;
    this.timeScale = 1;
    this.weight = 1;
    this.enabled = true;
    this.paused = false;
    this.clampWhenFinished = false;
  }
  getClip() { return this._clip; }
  getMixer() { return this._mixer; }
  isRunning() { return this.enabled && !this.paused && this.timeScale !== 0 && this._mixer._active.includes(this); }

  play() { this._mixer._activate(this); return this; }
  stop() { this._mixer._deactivate(this); return this.reset(); }
  reset() {
    this.paused = false;
    this.enabled = true;
    this.time = 0;
    this._loopCount = -1;
    return this.stopFading();
  }
  setLoop(loop, repetitions) {
    if (loop !== LoopOnce && loop !== LoopRepeat) throw new Error('three-compat: chỉ hỗ trợ LoopOnce và LoopRepeat');
    this.loop = loop;
    this.repetitions = repetitions;
    return this;
  }
  fadeIn(duration) { return this._startFade(duration, 0, 1); }
  fadeOut(duration) { return this._startFade(duration, 1, 0); }
  crossFadeTo(next, duration) { this.fadeOut(duration); next.fadeIn(duration); return this; }
  stopFading() { this._fade = null; return this; }
  setEffectiveWeight(weight) { this.weight = weight; return this.stopFading(); }
  _startFade(duration, from, to) {
    const now = this._mixer.time;
    this._fade = { start: Math.fround(now), end: Math.fround(now + duration), from, to }; // three giữ float32
    return this;
  }

  _fadedWeight(now) {
    if (!this.enabled) return 0;
    if (!this._fade) return this.weight;
    const { start, end, from, to } = this._fade;
    const k = now < start ? from : now >= end ? to : from + (to - from) * (now - start) / (end - start);
    if (now > end) {
      this.stopFading();
      if (k === 0) this.enabled = false;
    }
    return this.weight * k;
  }

  _advance(dt) {
    const { duration } = this._clip;
    let time = this.time + dt;
    if (dt === 0 || duration === 0) return;
    if (this._loopCount === -1 && (dt > 0 || this.loop === LoopOnce)) this._loopCount = 0;
    if (time >= 0 && time < duration) { this.time = time; return; }

    const turns = Math.floor(time / duration);
    this._loopCount += Math.abs(turns);
    if (this.loop === LoopRepeat && this.repetitions > this._loopCount) {
      this.time = time - duration * turns;
      this._mixer.dispatchEvent({ type: 'loop', action: this, loopDelta: turns });
      return;
    }
    this.time = dt > 0 ? duration : 0;
    if (this.clampWhenFinished) this.paused = true; else this.enabled = false;
    this._mixer.dispatchEvent({ type: 'finished', action: this, direction: Math.sign(dt) });
  }

  _update(now, dt) {
    if (this.enabled) this._advance(this.paused ? 0 : dt * this.timeScale);
    const weight = this._fadedWeight(now);
    if (!(weight > 0)) return;
    this._clip.tracks.forEach((track, i) => {
      if (!this._bindings[i]) return;
      sampleTrack(sample, track, this.time);
      this._bindings[i].add(weight);
    });
  }
}

/** Phát clip cho cây node `root`, tìm node theo tên. Gọi update(dt) trước khi cập nhật matrixWorld. */
export class AnimationMixer extends EventDispatcher {
  constructor(root) {
    super();
    this._root = root;
    this._actions = new Map(); // clip -> action
    this._bindings = new Map(); // tên track -> Binding
    this._active = [];
    this.time = 0;
    this.timeScale = 1;
  }
  getRoot() { return this._root; }

  clipAction(clip, root = this._root) {
    if (root !== this._root || !clip?.tracks) throw new Error('three-compat: clipAction chỉ nhận AnimationClip, không đổi root');
    if (!this._actions.has(clip)) {
      this._actions.set(clip, new AnimationAction(this, clip, clip.tracks.map((track) => this._bind(track))));
    }
    return this._actions.get(clip);
  }
  _bind({ name }) {
    if (!this._bindings.has(name)) {
      const dot = name.lastIndexOf('.'), key = name.slice(dot + 1);
      const node = this._root.getObjectByName(name.slice(0, dot));
      if (!node) console.warn(`three-compat: clip động tới "${name}" nhưng model không có node này`);
      this._bindings.set(name, node ? new Binding(node[key], key === 'quaternion' ? 4 : 3) : null);
    }
    return this._bindings.get(name);
  }
  _activate(action) {
    if (this._active.includes(action)) return;
    for (const binding of action._bindings) if (binding && binding.users++ === 0) binding.saveRest();
    this._active.push(action);
  }
  _deactivate(action) {
    const i = this._active.indexOf(action);
    if (i < 0) return;
    this._active.splice(i, 1);
    for (const binding of action._bindings) if (binding && --binding.users === 0) binding.target.fromArray(binding.rest);
  }
  stopAllAction() { for (const action of [...this._active]) action.stop(); return this; }

  update(dt) {
    dt *= this.timeScale;
    this.time += dt;
    for (const action of [...this._active]) action._update(this.time, dt);
    for (const binding of this._bindings.values()) if (binding?.users) binding.apply();
    return this;
  }
  setTime(time) {
    this.time = 0;
    for (const action of this._actions.values()) { action.time = 0; action._loopCount = -1; }
    return this.update(time);
  }
}
