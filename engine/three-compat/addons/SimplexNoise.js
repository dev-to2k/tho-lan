// Nhiễu simplex 2D theo bài "Simplex noise demystified" của Stefan Gustavson (2005).
// Thứ tự phép tính và cách lấy số ngẫu nhiên phải giữ y như three để địa hình hai bản trùng từng con số.
const GRADIENTS = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0, 1], [0, -1]];
const SKEW = 0.5 * (Math.sqrt(3) - 1), UNSKEW = (3 - Math.sqrt(3)) / 6;

export class SimplexNoise {
  constructor(source = Math) {
    const table = Array.from({ length: 256 }, () => Math.floor(source.random() * 256));
    this.perm = [...table, ...table];
  }

  /** Giá trị trong khoảng -1..1. */
  noise(x, y) {
    const s = (x + y) * SKEW;
    const i = Math.floor(x + s), j = Math.floor(y + s);
    const t = (i + j) * UNSKEW;
    const x0 = x - (i - t), y0 = y - (j - t); // so với góc đầu của ô
    const di = x0 > y0 ? 1 : 0, dj = 1 - di; // tam giác dưới hay trên
    const ii = i & 255, jj = j & 255;
    return 70 * (this.#corner(ii, jj, x0, y0)
      + this.#corner(ii + di, jj + dj, x0 - di + UNSKEW, y0 - dj + UNSKEW)
      + this.#corner(ii + 1, jj + 1, x0 - 1 + 2 * UNSKEW, y0 - 1 + 2 * UNSKEW));
  }

  #corner(i, j, x, y) {
    let t = 0.5 - x * x - y * y;
    if (t < 0) return 0;
    const [gx, gy] = GRADIENTS[this.perm[i + this.perm[j]] % 12];
    t *= t;
    return t * t * (gx * x + gy * y);
  }
}
