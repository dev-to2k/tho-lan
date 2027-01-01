// Gom bàn phím, chuột và cảm ứng thành một trạng thái chung. Gọi endFrame() cuối mỗi khung hình.
//   move    [phải, lên, lùi] trong -1..1, cùng trục với camera: W cho z = -1
//   look    [dx, dy] radian trong khung này; dx > 0 là quay phải, dy > 0 là cúi xuống
//   use     đang giữ nút bắt;  lamp: chỉ true đúng khung vừa bấm đèn
//   down(tên), pressed(tên): hỏi mọi hành động: up down sprint sneak use lamp lure view pause...
// Muốn tạm dừng khi mất khóa chuột: đọc `paused` hoặc đặt `onPause = (paused) => {}`.

const KEYS = {
  KeyW: 'forward', KeyS: 'back', KeyA: 'left', KeyD: 'right', Space: 'up', KeyC: 'down',
  ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyE: 'use', KeyF: 'lamp', KeyQ: 'lure', KeyV: 'view', KeyP: 'pause',
};
const MOUSE = { 0: 'use', 2: 'sneak' };

// Nút cảm ứng: [hành động, chữ, cạnh dọc, cách mép phải, cách mép dọc, cỡ] (px)
const BUTTONS = [
  ['up', 'Nổi', 'bottom', 12, 156, 64],
  ['down', 'Lặn', 'bottom', 12, 84, 64],
  ['sprint', 'Nhanh', 'bottom', 12, 12, 64],
  ['use', 'Bắt', 'bottom', 92, 24, 84],
  ['lamp', 'Đèn', 'top', 12, 12, 52],
  ['view', 'Góc nhìn', 'top', 76, 12, 52],
];
const STICK = 56; // bán kính cần ảo
const DEAD = 0.15; // vùng chết giữa cần
const SNEAK_BELOW = 0.5; // đẩy cần dưới nửa là bơi nhẹ
const MAX_JUMP = 300; // trình duyệt đôi khi báo chuột nhảy vọt, cắt bớt

const isTyping = (t) => t?.closest?.('input, textarea, select, [contenteditable]');

export class Input {
  constructor(canvas, { mouseSpeed = 0.0022, touchSpeed = 0.006, autoLock = true, touch = 'auto' } = {}) {
    this.canvas = canvas;
    this.mouseSpeed = mouseSpeed; // radian mỗi px
    this.touchSpeed = touchSpeed;
    this.autoLock = autoLock; // bấm vào canvas thì khóa chuột
    this.onPause = null;
    this._paused = false;
    this._held = new Map(); // nguồn (phím, nút chuột, ngón tay) -> hành động
    this._pressed = new Set();
    this._move = [0, 0, 0];
    this._look = [0, 0];
    this._stick = { id: null, x0: 0, y0: 0, x: 0, y: 0 };
    this._lookFingers = new Map(); // ngón -> [x, y] lần trước
    this._dragLook = false; // không khóa được chuột (ví dụ nằm trong iframe) thì kéo để nhìn
    this._off = new AbortController();
    this._buildTouchUI();
    this._listen();
    if (touch === true || (touch === 'auto' && matchMedia('(pointer: coarse)').matches)) this.showTouch(true);
  }

  // ---- Đọc trạng thái ----
  down(action) {
    for (const a of this._held.values()) if (a === action) return true;
    return false;
  }

  pressed(action) { return this._pressed.has(action); }

  get move() {
    const s = this._stick, m = this._move, on = this._stickSize() > 0;
    const axis = (plus, minus) => (this.down(plus) ? 1 : 0) - (this.down(minus) ? 1 : 0);
    const clamp1 = (v) => Math.max(-1, Math.min(1, v));
    const l = Math.hypot(s.x, s.y) || 1;
    m[0] = clamp1(axis('right', 'left') + (on ? s.x / l : 0));
    m[1] = axis('up', 'down');
    m[2] = clamp1(axis('back', 'forward') + (on ? s.y / l : 0));
    return m;
  }

  get look() { return this._look; }
  get sprint() { return this.down('sprint'); }
  get sneak() {
    const s = this._stickSize();
    return this.down('sneak') || (s > 0 && s < SNEAK_BELOW && !this.sprint);
  }
  get use() { return this.down('use') || this.pressed('use'); } // chạm nhanh gọn trong một khung vẫn tính
  get lamp() { return this.pressed('lamp'); }
  get locked() { return document.pointerLockElement === this.canvas; }
  get paused() { return this._paused; }

  set paused(value) {
    if (value === this._paused) return;
    this._paused = value;
    this.releaseAll();
    this.onPause?.(value);
  }

  endFrame() {
    this._look[0] = this._look[1] = 0;
    this._pressed.clear();
  }

  // ---- Điều khiển ----
  /** Xin khóa chuột. Phải gọi trong lúc người chơi bấm. Không khóa được thì chuyển sang kéo chuột để nhìn. */
  lock() {
    const failed = () => { this._dragLook = true; this.paused = false; };
    if (!this.canvas.requestPointerLock) return failed();
    try { this.canvas.requestPointerLock()?.catch?.(failed); } catch { failed(); }
  }

  releaseAll() {
    this._held.clear();
    this._pressed.clear();
    this._lookFingers.clear();
    this._look[0] = this._look[1] = 0;
    this._releaseStick();
    for (const b of Object.values(this.buttons)) b.style.background = '';
  }

  showTouch(on) { this.touchUI.hidden = !on; }

  /** Đổi chữ hoặc ẩn hiện nút theo ngữ cảnh, ví dụ setButton('use', { label: 'Chọc que' }). */
  setButton(action, { label, visible }) {
    const b = this.buttons[action];
    if (label !== undefined) b.textContent = label;
    if (visible !== undefined) b.hidden = !visible;
  }

  dispose() {
    this._off.abort();
    this.releaseAll();
    this.touchUI.remove();
    if (this.locked) document.exitPointerLock();
  }

  // ---- Nội bộ ----
  _press(source, action) {
    if (this._paused || !action) return;
    this._held.set(source, action);
    this._pressed.add(action);
  }

  _stickSize() {
    const size = Math.hypot(this._stick.x, this._stick.y);
    return size < DEAD ? 0 : size;
  }

  _releaseStick() {
    Object.assign(this._stick, { id: null, x: 0, y: 0 });
    this._drawStick(null);
  }

  _listen() {
    const on = (target, type, fn, options) =>
      target.addEventListener(type, fn, { signal: this._off.signal, ...options });
    const { canvas } = this;

    on(window, 'keydown', (e) => {
      if (e.code.startsWith('Meta')) return this.releaseAll(); // macOS nuốt keyup khi giữ Cmd
      const action = KEYS[e.code];
      if (!action || e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target)) return;
      if (action === 'pause') {
        if (e.repeat) return;
        if (this.locked) document.exitPointerLock(); // pointerlockchange sẽ tạm dừng
        else this.paused = !this._paused;
        return;
      }
      if (this._paused) return;
      e.preventDefault(); // Space không cuộn trang
      if (!e.repeat) this._press(e.code, action);
    });
    on(window, 'keyup', (e) => this._held.delete(e.code));
    on(window, 'blur', () => this.releaseAll());
    on(document, 'visibilitychange', () => { if (document.hidden) this.paused = true; });

    on(document, 'pointerlockchange', () => {
      if (this.locked) {
        this._dragLook = false;
        this.showTouch(false);
        this.paused = false;
      } else this.paused = true;
    });
    on(document, 'mousemove', (e) => {
      if (!this.locked && !(this._dragLook && (e.buttons & 1))) return;
      this._addLook(e.movementX, e.movementY, this.mouseSpeed);
    });
    on(canvas, 'mousedown', (e) => {
      if (this.locked) this._press(`Mouse${e.button}`, MOUSE[e.button]);
      else if (e.button === 2) this._press('Mouse2', MOUSE[2]);
    });
    on(canvas, 'click', (e) => {
      if (e.pointerType !== 'touch' && !this.locked && this.autoLock) this.lock();
    });
    on(window, 'mouseup', (e) => this._held.delete(`Mouse${e.button}`));
    on(canvas, 'contextmenu', (e) => e.preventDefault());

    // Ngón tay đặt lên canvas: nửa trái là cần ảo, nửa phải là nhìn.
    canvas.style.touchAction = 'none';
    on(canvas, 'touchstart', (e) => e.preventDefault(), { passive: false });
    on(canvas, 'pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      this.showTouch(true);
      if (this.autoLock) this.paused = false;
      if (this._paused) return;
      const r = canvas.getBoundingClientRect();
      if (e.clientX < r.left + r.width / 2 && this._stick.id === null) {
        Object.assign(this._stick, { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0 });
        this._drawStick(this._stick);
      } else this._lookFingers.set(e.pointerId, [e.clientX, e.clientY]);
    });
    // Nghe trên window: ngón trượt ra ngoài vẫn theo được, kể cả khi trình duyệt không giữ pointer capture.
    on(window, 'pointermove', (e) => {
      const s = this._stick;
      if (e.pointerId === s.id) {
        const x = (e.clientX - s.x0) / STICK, y = (e.clientY - s.y0) / STICK, k = Math.max(1, Math.hypot(x, y));
        s.x = x / k; s.y = y / k;
        this._drawStick(s);
        return;
      }
      const last = this._lookFingers.get(e.pointerId);
      if (!last) return;
      this._addLook(e.clientX - last[0], e.clientY - last[1], this.touchSpeed);
      last[0] = e.clientX; last[1] = e.clientY;
    });
    const lift = (e) => {
      if (e.pointerId === this._stick.id) this._releaseStick();
      this._lookFingers.delete(e.pointerId);
      const source = `Touch${e.pointerId}`, action = this._held.get(source);
      if (!action) return;
      this._held.delete(source);
      if (!this.down(action)) this.buttons[action].style.background = '';
    };
    on(window, 'pointerup', lift);
    on(window, 'pointercancel', lift);
  }

  _addLook(dx, dy, speed) {
    if (this._paused) return;
    const cut = (v) => Math.max(-MAX_JUMP, Math.min(MAX_JUMP, v));
    this._look[0] += cut(dx) * speed;
    this._look[1] += cut(dy) * speed;
  }

  _buildTouchUI() {
    const layer = document.createElement('div');
    layer.className = 'engine-touch';
    layer.hidden = true;
    layer.innerHTML = `<style>
      .engine-touch { position: fixed; z-index: 10; pointer-events: none;
        inset: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
      .engine-touch[hidden], .engine-touch [hidden] { display: none; }
      .engine-touch button { position: absolute; padding: 0; pointer-events: auto; touch-action: none;
        border: 2px solid #ffffff99; border-radius: 50%; background: #06283aa0; color: #fff;
        font: 600 13px/1.1 system-ui, sans-serif;
        user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
      .engine-touch i { position: absolute; box-sizing: border-box; border-radius: 50%; }
    </style>`;
    this.buttons = {};
    for (const [action, label, edge, right, offset, size] of BUTTONS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.tabIndex = -1;
      b.textContent = label;
      b.dataset.action = action;
      Object.assign(b.style, { right: `${right}px`, [edge]: `${offset}px`, width: `${size}px`, height: `${size}px` });
      const options = { signal: this._off.signal };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (this._paused) return;
        this._press(`Touch${e.pointerId}`, action);
        this._lookFingers.set(e.pointerId, [e.clientX, e.clientY]); // giữ nút mà kéo thì vẫn xoay nhìn được
        b.style.background = '#2aa7c8d0';
      }, options);
      b.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false, ...options });
      b.addEventListener('contextmenu', (e) => e.preventDefault(), options);
      layer.append(b);
      this.buttons[action] = b;
    }
    this._ring = document.createElement('i');
    this._knob = document.createElement('i');
    Object.assign(this._ring.style, { width: `${STICK * 2}px`, height: `${STICK * 2}px`, border: '2px solid #ffffff66' });
    Object.assign(this._knob.style, { width: '48px', height: '48px', background: '#ffffff88' });
    layer.append(this._ring, this._knob);
    this.touchUI = layer;
    this._drawStick(null);
    document.body.append(layer);
  }

  /** Vẽ cần ảo ngay dưới ngón tay; thả ra thì về góc trái dưới, mờ đi để gợi ý chỗ đặt ngón. */
  _drawStick(s) {
    const active = s && s.id !== null;
    const box = active ? this.touchUI.getBoundingClientRect() : null;
    const put = (el, half, dx, dy) => Object.assign(el.style, active
      ? { left: `${s.x0 - box.left + dx - half}px`, top: `${s.y0 - box.top + dy - half}px`, bottom: '', opacity: 1 }
      : { left: `${24 + STICK - half}px`, top: '', bottom: `${24 + STICK - half}px`, opacity: 0.45 });
    put(this._ring, STICK, 0, 0);
    put(this._knob, 24, active ? s.x * STICK : 0, active ? s.y * STICK : 0);
  }
}
