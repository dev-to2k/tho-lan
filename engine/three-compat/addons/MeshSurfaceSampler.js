// Lấy điểm ngẫu nhiên rải đều trên mặt lưới. Gọi random đúng thứ tự của three (chọn mặt, u, v) nên cùng nguồn ra cùng điểm.
import { Vector3 } from '../math.js';

const _a = new Vector3(), _b = new Vector3(), _c = new Vector3();

export class MeshSurfaceSampler {
  constructor(mesh) {
    this.geometry = mesh.geometry;
    this.random = Math.random;
    this.distribution = null;
  }
  setRandomGenerator(random) { this.random = random; return this; }
  setWeightAttribute() { throw new Error('three-compat: MeshSurfaceSampler chưa hỗ trợ setWeightAttribute'); }

  /** Cộng dồn diện tích các mặt. Dùng Float32 như three để chọn trúng cùng mặt. */
  build() {
    const { index, attributes: { position } } = this.geometry;
    const areas = new Float32Array((index ?? position).count / 3);
    this.distribution = new Float32Array(areas.length);
    let total = 0;
    for (let face = 0; face < areas.length; face++) {
      this._corners(face, position);
      areas[face] = _c.sub(_b).cross(_a.sub(_b)).length() * 0.5;
      total += areas[face];
      this.distribution[face] = total;
    }
    return this;
  }

  sample(position, normal, color, uv) {
    if (color || uv) throw new Error('three-compat: MeshSurfaceSampler chỉ lấy được vị trí và pháp tuyến');
    if (!this.distribution) throw new Error('three-compat: gọi build() trước khi sample()');
    const { attributes } = this.geometry;
    if (normal && !attributes.normal) throw new Error('three-compat: MeshSurfaceSampler cần lưới có pháp tuyến');
    const face = this._pickFace();
    let u = this.random(), v = this.random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    this._mix(face, attributes.position, u, v, position);
    if (normal) this._mix(face, attributes.normal, u, v, normal).normalize();
    return this;
  }

  /** Mặt đầu tiên có tổng diện tích vượt số vừa bốc. */
  _pickFace() {
    const sums = this.distribution, x = this.random() * sums[sums.length - 1];
    let low = 0, high = sums.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (sums[middle] > x) high = middle;
      else low = middle + 1;
    }
    return low;
  }
  _corners(face, attribute) {
    const { index } = this.geometry;
    [_a, _b, _c].forEach((corner, k) => corner.fromBufferAttribute(attribute, index ? index.getX(face * 3 + k) : face * 3 + k));
  }
  _mix(face, attribute, u, v, out) {
    this._corners(face, attribute);
    return out.set(0, 0, 0).addScaledVector(_a, u).addScaledVector(_b, v).addScaledVector(_c, 1 - (u + v));
  }
}
