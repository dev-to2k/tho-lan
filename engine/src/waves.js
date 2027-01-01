// Sóng biển: một bảng số dùng chung cho JS (thuyền nổi) và shader (lưới, ánh sáng).
// Mỗi sóng: cao = A * (e^(sin(k.p - w*t + pha) - 1) - trung bình). Dạng mũ cho đỉnh nhọn, bụng phẳng như biển thật.
const MEAN = 0.465760; // trung bình của e^(sin - 1), để mực nước giữ ở y = 0
const TAU = Math.PI * 2;

// bước sóng (m), độ cao A (m), hướng chạy (radian), pha
export const WAVES = [
  [14, 0.078, 0.35, 0.4],
  [8.6, 0.066, -0.3, 2.1],
  [5.3, 0.052, 0.95, 4.4],
  [3.5, 0.038, -0.85, 1.3],
  [2.3, 0.025, 0.2, 5.2],
].map(([length, height, angle, phase]) => {
  const k = TAU / length;
  return { kx: Math.cos(angle) * k, kz: Math.sin(angle) * k, height, speed: Math.sqrt(9.81 * k), phase };
});

/** Độ cao mặt nước (m, quanh 0) tại x, z ở thời điểm time (giây, cùng đồng hồ với renderer). */
export function waveHeight(x, z, time) {
  let y = 0;
  for (const w of WAVES) y += w.height * (Math.exp(Math.sin(w.kx * x + w.kz * z - w.speed * time + w.phase) - 1) - MEAN);
  return y;
}

const f = (x) => x.toFixed(7);
const COUNT = WAVES.length;
export const WAVES_GLSL = /* glsl */ `
const vec4 WAVES[${COUNT}] = vec4[${COUNT}](${WAVES.map((w) => `vec4(${f(w.kx)}, ${f(w.kz)}, ${f(w.height)}, ${f(w.speed)})`).join(', ')});
const float WAVE_PHASE[${COUNT}] = float[${COUNT}](${WAVES.map((w) => f(w.phase)).join(', ')});
// x, y: độ dốc theo x, z. z: độ cao. cell: cỡ ô lưới, sóng ngắn so với ô thì bỏ dần
vec3 waveAt(vec2 p, float t, float cell) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${COUNT}; i++) {
    vec4 w = WAVES[i];
    float a = dot(w.xy, p) - w.w * t + WAVE_PHASE[i];
    float e = exp(sin(a) - 1.0) * w.z;
    float keep = 1.0 - smoothstep(1.2, 2.6, cell * length(w.xy));
    s += vec3(w.xy * e * cos(a), e - ${f(MEAN)} * w.z) * keep;
  }
  return s;
}`;
