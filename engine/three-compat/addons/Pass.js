// Một lượt vẽ phủ kín khung đích, dùng cho hậu kỳ.
export class FullScreenQuad {
  constructor(material) { this.material = material; }
  render(renderer) { renderer.drawQuad(this.material); }
  dispose() {}
}
