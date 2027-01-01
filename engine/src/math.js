// Toán 3D. Ma trận 4x4 xếp theo cột như WebGL. Quaternion là [x, y, z, w].
// Quy ước: hàm ghi kết quả vào `out` rồi trả lại `out`; `out` được phép trùng với tham số vào.

export const DEG = Math.PI / 180;
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Tiến dần tới đích, không phụ thuộc số khung hình mỗi giây. rate càng lớn càng nhanh. */
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));

/** Bộ số ngẫu nhiên có hạt giống, để cảnh sinh ra lần nào cũng giống nhau. */
export function makeRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const vec3 = {
  create: (x = 0, y = 0, z = 0) => new Float32Array([x, y, z]),
  set(out, x, y, z) { out[0] = x; out[1] = y; out[2] = z; return out; },
  copy(out, a) { out[0] = a[0]; out[1] = a[1]; out[2] = a[2]; return out; },
  add(out, a, b) { out[0] = a[0] + b[0]; out[1] = a[1] + b[1]; out[2] = a[2] + b[2]; return out; },
  sub(out, a, b) { out[0] = a[0] - b[0]; out[1] = a[1] - b[1]; out[2] = a[2] - b[2]; return out; },
  scale(out, a, s) { out[0] = a[0] * s; out[1] = a[1] * s; out[2] = a[2] * s; return out; },
  addScaled(out, a, b, s) {
    out[0] = a[0] + b[0] * s; out[1] = a[1] + b[1] * s; out[2] = a[2] + b[2] * s;
    return out;
  },
  lerp(out, a, b, t) {
    out[0] = lerp(a[0], b[0], t); out[1] = lerp(a[1], b[1], t); out[2] = lerp(a[2], b[2], t);
    return out;
  },
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross(out, a, b) {
    const x = a[1] * b[2] - a[2] * b[1];
    const y = a[2] * b[0] - a[0] * b[2];
    const z = a[0] * b[1] - a[1] * b[0];
    return vec3.set(out, x, y, z);
  },
  length: (a) => Math.hypot(a[0], a[1], a[2]),
  distance: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  normalize(out, a) {
    const l = vec3.length(a);
    return vec3.scale(out, a, l > 0 ? 1 / l : 0);
  },
  /** Nhân điểm với ma trận (có tịnh tiến). */
  transformMat4(out, a, m) {
    const x = a[0], y = a[1], z = a[2];
    out[0] = m[0] * x + m[4] * y + m[8] * z + m[12];
    out[1] = m[1] * x + m[5] * y + m[9] * z + m[13];
    out[2] = m[2] * x + m[6] * y + m[10] * z + m[14];
    return out;
  },
  /** Nhân hướng với ma trận (không tịnh tiến). */
  transformDir(out, a, m) {
    const x = a[0], y = a[1], z = a[2];
    out[0] = m[0] * x + m[4] * y + m[8] * z;
    out[1] = m[1] * x + m[5] * y + m[9] * z;
    out[2] = m[2] * x + m[6] * y + m[10] * z;
    return out;
  },
  transformQuat(out, a, q) {
    const x = a[0], y = a[1], z = a[2];
    const tx = 2 * (q[1] * z - q[2] * y);
    const ty = 2 * (q[2] * x - q[0] * z);
    const tz = 2 * (q[0] * y - q[1] * x);
    out[0] = x + q[3] * tx + q[1] * tz - q[2] * ty;
    out[1] = y + q[3] * ty + q[2] * tx - q[0] * tz;
    out[2] = z + q[3] * tz + q[0] * ty - q[1] * tx;
    return out;
  },
};

export const quat = {
  create: () => new Float32Array([0, 0, 0, 1]),
  copy(out, a) { out[0] = a[0]; out[1] = a[1]; out[2] = a[2]; out[3] = a[3]; return out; },
  fromAxisAngle(out, axis, rad) {
    const s = Math.sin(rad / 2);
    out[0] = axis[0] * s; out[1] = axis[1] * s; out[2] = axis[2] * s; out[3] = Math.cos(rad / 2);
    return out;
  },
  /** Ngẩng/cúi (pitch, trục X) sau khi quay trái/phải (yaw, trục Y), rồi nghiêng (roll, trục Z). */
  fromYawPitchRoll(out, yaw, pitch, roll = 0) {
    const sy = Math.sin(yaw / 2), cy = Math.cos(yaw / 2);
    const sx = Math.sin(pitch / 2), cx = Math.cos(pitch / 2);
    const sz = Math.sin(roll / 2), cz = Math.cos(roll / 2);
    out[0] = cy * sx * cz + sy * cx * sz;
    out[1] = sy * cx * cz - cy * sx * sz;
    out[2] = cy * cx * sz - sy * sx * cz;
    out[3] = cy * cx * cz + sy * sx * sz;
    return out;
  },
  multiply(out, a, b) {
    const ax = a[0], ay = a[1], az = a[2], aw = a[3];
    const bx = b[0], by = b[1], bz = b[2], bw = b[3];
    out[0] = ax * bw + aw * bx + ay * bz - az * by;
    out[1] = ay * bw + aw * by + az * bx - ax * bz;
    out[2] = az * bw + aw * bz + ax * by - ay * bx;
    out[3] = aw * bw - ax * bx - ay * by - az * bz;
    return out;
  },
  normalize(out, a) {
    const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1;
    out[0] = a[0] / l; out[1] = a[1] / l; out[2] = a[2] / l; out[3] = a[3] / l;
    return out;
  },
  slerp(out, a, b, t) {
    let bx = b[0], by = b[1], bz = b[2], bw = b[3];
    let c = a[0] * bx + a[1] * by + a[2] * bz + a[3] * bw;
    if (c < 0) { c = -c; bx = -bx; by = -by; bz = -bz; bw = -bw; }
    let s0 = 1 - t, s1 = t;
    if (c < 0.9995) {
      const th = Math.acos(c), s = Math.sin(th);
      s0 = Math.sin((1 - t) * th) / s;
      s1 = Math.sin(t * th) / s;
    }
    out[0] = a[0] * s0 + bx * s1; out[1] = a[1] * s0 + by * s1;
    out[2] = a[2] * s0 + bz * s1; out[3] = a[3] * s0 + bw * s1;
    return quat.normalize(out, out);
  },
  /** Xoay ngắn nhất đưa hướng đơn vị a về hướng đơn vị b. */
  fromTo(out, a, b) {
    const d = vec3.dot(a, b);
    if (d < -0.99999) {
      const axis = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      const p = vec3.normalize([0, 0, 0], vec3.cross([0, 0, 0], axis, a));
      return quat.fromAxisAngle(out, p, Math.PI);
    }
    const c = vec3.cross([0, 0, 0], a, b);
    out[0] = c[0]; out[1] = c[1]; out[2] = c[2]; out[3] = 1 + d;
    return quat.normalize(out, out);
  },
};

export const mat4 = {
  create: () => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
  copy(out, a) { out.set(a); return out; },
  multiply(out, a, b) {
    const a0 = a[0], a1 = a[1], a2 = a[2], a3 = a[3], a4 = a[4], a5 = a[5], a6 = a[6], a7 = a[7];
    const a8 = a[8], a9 = a[9], a10 = a[10], a11 = a[11], a12 = a[12], a13 = a[13], a14 = a[14], a15 = a[15];
    for (let i = 0; i < 16; i += 4) {
      const x = b[i], y = b[i + 1], z = b[i + 2], w = b[i + 3];
      out[i] = a0 * x + a4 * y + a8 * z + a12 * w;
      out[i + 1] = a1 * x + a5 * y + a9 * z + a13 * w;
      out[i + 2] = a2 * x + a6 * y + a10 * z + a14 * w;
      out[i + 3] = a3 * x + a7 * y + a11 * z + a15 * w;
    }
    return out;
  },
  compose(out, p, q, s) {
    const x = q[0], y = q[1], z = q[2], w = q[3];
    const xx = 2 * x * x, yy = 2 * y * y, zz = 2 * z * z;
    const xy = 2 * x * y, xz = 2 * x * z, yz = 2 * y * z;
    const wx = 2 * w * x, wy = 2 * w * y, wz = 2 * w * z;
    out[0] = (1 - yy - zz) * s[0]; out[1] = (xy + wz) * s[0]; out[2] = (xz - wy) * s[0]; out[3] = 0;
    out[4] = (xy - wz) * s[1]; out[5] = (1 - xx - zz) * s[1]; out[6] = (yz + wx) * s[1]; out[7] = 0;
    out[8] = (xz + wy) * s[2]; out[9] = (yz - wx) * s[2]; out[10] = (1 - xx - yy) * s[2]; out[11] = 0;
    out[12] = p[0]; out[13] = p[1]; out[14] = p[2]; out[15] = 1;
    return out;
  },
  decompose(m, p, q, s) {
    vec3.set(p, m[12], m[13], m[14]);
    let sx = Math.hypot(m[0], m[1], m[2]);
    const sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
    const det = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9])
      + m[8] * (m[1] * m[6] - m[2] * m[5]);
    if (det < 0) sx = -sx;
    vec3.set(s, sx, sy, sz);
    const m00 = m[0] / sx, m01 = m[1] / sx, m02 = m[2] / sx;
    const m10 = m[4] / sy, m11 = m[5] / sy, m12 = m[6] / sy;
    const m20 = m[8] / sz, m21 = m[9] / sz, m22 = m[10] / sz;
    const tr = m00 + m11 + m22;
    let k;
    if (tr > 0) {
      k = Math.sqrt(tr + 1) * 2;
      q[3] = k / 4; q[0] = (m12 - m21) / k; q[1] = (m20 - m02) / k; q[2] = (m01 - m10) / k;
    } else if (m00 > m11 && m00 > m22) {
      k = Math.sqrt(1 + m00 - m11 - m22) * 2;
      q[3] = (m12 - m21) / k; q[0] = k / 4; q[1] = (m10 + m01) / k; q[2] = (m20 + m02) / k;
    } else if (m11 > m22) {
      k = Math.sqrt(1 + m11 - m00 - m22) * 2;
      q[3] = (m20 - m02) / k; q[0] = (m10 + m01) / k; q[1] = k / 4; q[2] = (m21 + m12) / k;
    } else {
      k = Math.sqrt(1 + m22 - m00 - m11) * 2;
      q[3] = (m01 - m10) / k; q[0] = (m20 + m02) / k; q[1] = (m21 + m12) / k; q[2] = k / 4;
    }
  },
  /** Nghịch đảo. Trả null nếu ma trận suy biến. */
  invert(out, a) {
    const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
    const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
    const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    let d = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
    if (!d) return null;
    d = 1 / d;
    out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * d; out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * d;
    out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * d; out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * d;
    out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * d; out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * d;
    out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * d; out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * d;
    out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * d; out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * d;
    out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * d; out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * d;
    out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * d; out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * d;
    out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * d; out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * d;
    return out;
  },
  perspective(out, fovYRad, aspect, near, far) {
    const f = 1 / Math.tan(fovYRad / 2);
    out.fill(0);
    out[0] = f / aspect; out[5] = f; out[10] = (far + near) / (near - far); out[11] = -1;
    out[14] = 2 * far * near / (near - far);
    return out;
  },
  ortho(out, l, r, b, t, n, f) {
    out.fill(0);
    out[0] = 2 / (r - l); out[5] = 2 / (t - b); out[10] = -2 / (f - n);
    out[12] = -(r + l) / (r - l); out[13] = -(t + b) / (t - b); out[14] = -(f + n) / (f - n); out[15] = 1;
    return out;
  },
  /** Ma trận view: mắt ở `eye`, nhìn về `target`. */
  lookAt(out, eye, target, up) {
    const z = vec3.normalize([0, 0, 0], vec3.sub([0, 0, 0], eye, target));
    const x = vec3.normalize([0, 0, 0], vec3.cross([0, 0, 0], up, z));
    const y = vec3.cross([0, 0, 0], z, x);
    out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
    out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
    out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
    out[12] = -vec3.dot(x, eye); out[13] = -vec3.dot(y, eye); out[14] = -vec3.dot(z, eye); out[15] = 1;
    return out;
  },
};
