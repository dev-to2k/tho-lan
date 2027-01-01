// Lớp mỏng trên WebGL2: shader, texture, framebuffer.

// Nạp texture ở một unit riêng để không đè lên texture đang gắn cho shader khác
const UPLOAD_UNIT = 8;

const numbered = (src) => src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n');

const prepared = new WeakMap(); // gl -> Map(nguồn -> program nạp sẵn cho pass tự vẽ)

/** Bắt đầu compile, chưa hỏi kết quả nên không chặn luồng chính. Dùng được sau finishProgram. */
export function startProgram(gl, vertSrc, fragSrc, defines = {}) {
  const head = Object.entries(defines).map(([k, v]) => `#define ${k} ${v}\n`).join('');
  const program = gl.createProgram();
  const shaders = [[gl.VERTEX_SHADER, vertSrc], [gl.FRAGMENT_SHADER, fragSrc]].map(([type, src]) => {
    const text = src.trimStart().replace(/^#version 300 es\s*\n/, `#version 300 es\n${head}`);
    const shader = gl.createShader(type);
    gl.shaderSource(shader, text);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return { shader, text };
  });
  gl.linkProgram(program);
  return { program, shaders, uniforms: null };
}

/** true khi trình duyệt compile xong ở luồng phụ. Máy không có extension thì luôn true. */
export function programReady(gl, p) {
  const ext = gl.getExtension('KHR_parallel_shader_compile');
  return !!p.uniforms || !ext || gl.isContextLost() || gl.getProgramParameter(p.program, ext.COMPLETION_STATUS_KHR);
}

/** Chờ xong, báo lỗi nếu có, lấy vị trí uniform. */
export function finishProgram(gl, p) {
  if (p.uniforms) return p;
  const { program, shaders } = p;
  if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) {
    const bad = shaders.find((s) => !gl.getShaderParameter(s.shader, gl.COMPILE_STATUS));
    if (bad) throw new Error(`Shader lỗi:\n${gl.getShaderInfoLog(bad.shader)}\n${numbered(bad.text)}`);
    throw new Error(`Không link được shader: ${gl.getProgramInfoLog(program)}`);
  }
  for (const s of shaders) gl.deleteShader(s.shader);
  p.shaders = null;
  p.uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) ?? 0;
  for (let i = 0; i < count; i++) {
    const name = gl.getActiveUniform(program, i)?.name;
    if (name) p.uniforms[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name);
  }
  return p;
}

/** Nạp sẵn để lần createProgram sau với đúng nguồn này trả về ngay. */
export function prepareProgram(gl, vertSrc, fragSrc) {
  if (!prepared.has(gl)) prepared.set(gl, new Map());
  const map = prepared.get(gl), key = vertSrc + fragSrc;
  if (!map.has(key)) map.set(key, startProgram(gl, vertSrc, fragSrc));
  return map.get(key);
}

/** Context mất thì program nạp sẵn cũng mất. */
export const forgetPrepared = (gl) => prepared.delete(gl);

/** defines: { TEN: giá trị }, chèn ngay sau dòng #version. */
export function createProgram(gl, vertSrc, fragSrc, defines = {}) {
  const map = prepared.get(gl), key = vertSrc + fragSrc;
  const ready = Object.keys(defines).length ? null : map?.get(key);
  if (ready) map.delete(key); // mỗi bản nạp sẵn chỉ giao cho một nơi, nơi đó tự xóa
  return finishProgram(gl, ready ?? startProgram(gl, vertSrc, fragSrc, defines));
}

// ---------- Uniform có nhớ ----------
// Giá trị nằm lại trong program, nên nhớ ngay trên vị trí của nó: trùng thì khỏi gọi card, shader không có uniform đó thì bỏ qua.
// Một uniform đã gán bằng các hàm này thì đừng gán thẳng qua gl nữa, kẻo số nhớ bị sai.
function changed(location, x, y = 0, z = 0, w = 0) {
  if (!location) return false;
  const last = (location.last ??= [NaN, NaN, NaN, NaN]);
  if (last[0] === x && last[1] === y && last[2] === z && last[3] === w) return false;
  last[0] = x; last[1] = y; last[2] = z; last[3] = w;
  return true;
}

function changedArray(location, values) {
  if (!location) return false;
  const { last } = location, n = values.length;
  if (last?.length !== n) { location.last = Array.from(values); return true; }
  let i = 0;
  while (i < n && last[i] === values[i]) i++;
  if (i === n) return false;
  for (; i < n; i++) last[i] = values[i];
  return true;
}

export const uniform1i = (gl, location, x) => { if (changed(location, x)) gl.uniform1i(location, x); };
export const uniform1f = (gl, location, x) => { if (changed(location, x)) gl.uniform1f(location, x); };
export const uniform2f = (gl, location, x, y) => { if (changed(location, x, y)) gl.uniform2f(location, x, y); };
export const uniform3f = (gl, location, x, y, z) => { if (changed(location, x, y, z)) gl.uniform3f(location, x, y, z); };
export const uniform4f = (gl, location, x, y, z, w) => { if (changed(location, x, y, z, w)) gl.uniform4f(location, x, y, z, w); };
export const uniform1fv = (gl, location, v) => { if (changedArray(location, v)) gl.uniform1fv(location, v); };
export const uniform3fv = (gl, location, v) => { if (changedArray(location, v)) gl.uniform3fv(location, v); };
export const uniform4fv = (gl, location, v) => { if (changedArray(location, v)) gl.uniform4fv(location, v); };
export const uniformMatrix3fv = (gl, location, v) => { if (changedArray(location, v)) gl.uniformMatrix3fv(location, false, v); };
export const uniformMatrix4fv = (gl, location, v) => { if (changedArray(location, v)) gl.uniformMatrix4fv(location, false, v); };

/** Texture trống để vẽ vào. */
export function createTargetTexture(gl, internalFormat, width, height, filter = gl.LINEAR) {
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + UPLOAD_UNIT);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, internalFormat, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

export function createFramebuffer(gl, { color, depth }) {
  const fb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  if (color) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, color, 0);
  else { gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); }
  if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  checkFramebuffer(gl);
  return fb;
}

export function checkFramebuffer(gl) {
  const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (s !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error(`Framebuffer lỗi 0x${s.toString(16)}`);
}

export function bindTexture(gl, unit, tex, location) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (!location || location.unit === unit) return; // số unit nằm lại trong program, chỉ gán lần đầu
  gl.uniform1i(location, unit);
  location.unit = unit;
}

/** Đưa Texture của cảnh lên card đồ họa, kèm mipmap. */
export function uploadTexture(gl, texture, maxAnisotropy) {
  const handle = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + UPLOAD_UNIT);
  const { source, srgb, repeat } = texture;
  gl.bindTexture(gl.TEXTURE_2D, handle);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  const format = srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8;
  if (source.data) {
    const data = new Uint8Array(source.data.buffer, source.data.byteOffset, source.data.byteLength);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, source.width, source.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  } else {
    gl.texImage2D(gl.TEXTURE_2D, 0, format, gl.RGBA, gl.UNSIGNED_BYTE, source);
  }
  gl.generateMipmap(gl.TEXTURE_2D);
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  if (aniso && maxAnisotropy > 1) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, maxAnisotropy);
  return handle;
}
