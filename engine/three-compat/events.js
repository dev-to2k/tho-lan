// Nghe và phát sự kiện ('dispose'...), để phần vẽ biết lúc nào giải phóng bộ nhớ card đồ họa.
export class EventDispatcher {
  addEventListener(type, listener) {
    this._listeners ??= new Map();
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(listener);
  }

  hasEventListener(type, listener) { return this._listeners?.get(type)?.has(listener) ?? false; }

  removeEventListener(type, listener) { this._listeners?.get(type)?.delete(listener); }

  dispatchEvent(event) {
    const listeners = this._listeners?.get(event.type);
    if (!listeners?.size) return;
    event.target = this;
    for (const listener of [...listeners]) listener.call(this, event);
    event.target = null;
  }
}
