// Đo thời gian card đồ họa cho từng chặng vẽ. Kết quả về trễ vài khung hình nên không làm chậm game.
// Máy không có EXT_disjoint_timer_query_webgl2 (Safari, một số Android) thì supported = false.
export class GpuProfiler {
  constructor(gl) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.supported = !!this.ext;
    this.ms = {}; // tên chặng -> mili giây, đã làm mượt
    this.waiting = [];
    this.free = [];
    this.open = false;
  }

  /** Kết thúc chặng trước, mở chặng mới. */
  begin(name) {
    if (!this.ext) return;
    this.end();
    if (this.waiting.length > 200) return; // card trả kết quả quá chậm thì bỏ bớt
    const gl = this.gl, query = this.free.pop() ?? gl.createQuery();
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    this.waiting.push({ name, query });
    this.open = true;
  }

  end() {
    if (!this.open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.open = false;
  }

  /** Gọi cuối khung hình: nhận những kết quả đã có. */
  collect() {
    if (!this.ext) return;
    this.end();
    const gl = this.gl, disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT);
    while (this.waiting.length && gl.getQueryParameter(this.waiting[0].query, gl.QUERY_RESULT_AVAILABLE)) {
      const { name, query } = this.waiting.shift();
      if (!disjoint) {
        const ms = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        this.ms[name] = name in this.ms ? this.ms[name] * 0.9 + ms * 0.1 : ms;
      }
      this.free.push(query);
    }
  }

  dispose() {
    this.end();
    for (const { query } of this.waiting) this.gl.deleteQuery(query);
    for (const query of this.free) this.gl.deleteQuery(query);
    this.waiting = [];
    this.free = [];
  }
}
