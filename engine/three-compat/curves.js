// Đường cong kiểu three.js: t là vị trí theo tham số, u là vị trí theo chiều dài, đều từ 0 tới 1.
import { MathUtils, Matrix4, Vector2, Vector3 } from './math.js';

const { clamp } = MathUtils;
const steps = (count, fn) => Array.from({ length: count + 1 }, (_, i) => fn(i / count));

/** Lớp con chỉ cần viết getPoint(t, out). */
export class Curve {
  constructor() {
    this.type = 'Curve';
    this.arcLengthDivisions = 200; // chia càng nhỏ thì đo chiều dài càng đúng
    this.needsUpdate = false;
    this.cacheArcLengths = null;
  }
  getPoint() { throw new Error('three-compat: lớp đường cong này chưa viết getPoint'); }
  getPointAt(u, out) { return this.getPoint(this.getUtoTmapping(u), out); }
  getPoints(divisions = 5) { return steps(divisions, (t) => this.getPoint(t)); }
  /** Các điểm cách đều nhau theo chiều dài. */
  getSpacedPoints(divisions = 5) { return steps(divisions, (u) => this.getPointAt(u)); }
  getLength() { return this.getLengths().at(-1); }
  /** Chiều dài cộng dồn tới từng mốc. */
  getLengths(divisions = this.arcLengthDivisions) {
    if (this.cacheArcLengths?.length === divisions + 1 && !this.needsUpdate) return this.cacheArcLengths;
    this.needsUpdate = false;
    let last = this.getPoint(0), sum = 0;
    this.cacheArcLengths = steps(divisions, (t) => {
      const point = this.getPoint(t);
      sum += point.distanceTo(last);
      last = point;
      return sum;
    });
    return this.cacheArcLengths;
  }
  updateArcLengths() { this.needsUpdate = true; this.getLengths(); }
  /** Đổi vị trí theo chiều dài ra t. Có distance thì tính theo quãng đường thật thay vì u. */
  getUtoTmapping(u, distance) {
    const lengths = this.getLengths(), last = lengths.length - 1, goal = distance || u * lengths[last];
    let low = 0, high = last;
    while (low < high) { // tìm mốc cuối cùng chưa vượt goal
      const middle = Math.ceil((low + high) / 2);
      if (lengths[middle] <= goal) low = middle; else high = middle - 1;
    }
    const part = low < last ? (goal - lengths[low]) / (lengths[low + 1] - lengths[low]) : 0;
    return (low + part) / last;
  }
  /** Hướng đi tại t, dài 1. */
  getTangent(t, out) {
    const from = this.getPoint(Math.max(0, t - 0.0001)), to = this.getPoint(Math.min(1, t + 0.0001));
    return (out ?? (from.isVector2 ? new Vector2() : new Vector3())).copy(to).sub(from).normalize();
  }
  getTangentAt(u, out) { return this.getTangent(this.getUtoTmapping(u), out); }
  /** Ba trục vuông góc tại mỗi mốc, xoay êm dọc đường cong. closed: mốc đầu và cuối khớp nhau. */
  computeFrenetFrames(segments, closed = false) {
    const tangents = steps(segments, (u) => this.getTangentAt(u, new Vector3())), turn = new Matrix4(), axis = new Vector3();
    const { x, y, z } = tangents[0], [ax, ay, az] = [x, y, z].map(Math.abs);
    // lấy trục ít trùng hướng nhất để dựng pháp tuyến đầu tiên
    if (az <= Math.min(ax, ay)) axis.set(0, 0, 1); else if (ay <= ax) axis.set(0, 1, 0); else axis.set(1, 0, 0);
    const side = new Vector3().crossVectors(tangents[0], axis).normalize();
    const normals = [new Vector3().crossVectors(tangents[0], side)];
    for (let i = 1; i <= segments; i++) {
      const normal = normals[i - 1].clone();
      axis.crossVectors(tangents[i - 1], tangents[i]);
      if (axis.length() > Number.EPSILON) {
        normal.applyMatrix4(turn.makeRotationAxis(axis.normalize(), Math.acos(clamp(tangents[i - 1].dot(tangents[i]), -1, 1))));
      }
      normals.push(normal);
    }
    if (closed) {
      const off = Math.acos(clamp(normals[0].dot(normals[segments]), -1, 1)) / segments;
      const way = tangents[0].dot(axis.crossVectors(normals[0], normals[segments])) > 0 ? -1 : 1;
      for (let i = 1; i <= segments; i++) normals[i].applyMatrix4(turn.makeRotationAxis(tangents[i], way * off * i));
    }
    return { tangents, normals, binormals: normals.map((normal, i) => new Vector3().crossVectors(tangents[i], normal)) };
  }
  clone() { return new this.constructor().copy(this); }
  copy(source) {
    this.arcLengthDivisions = source.arcLengthDivisions;
    this.cacheArcLengths = null;
    return this;
  }
}

/** Đường cong đi qua mọi điểm. curveType: 'centripetal' (không thắt nút), 'chordal', 'catmullrom' (dùng tension). */
export class CatmullRomCurve3 extends Curve {
  constructor(points = [], closed = false, curveType = 'centripetal', tension = 0.5) {
    super();
    this.isCatmullRomCurve3 = true;
    this.type = 'CatmullRomCurve3';
    Object.assign(this, { points, closed, curveType, tension });
  }
  getPoint(t, out = new Vector3()) {
    const { points, closed, tension } = this, count = points.length, last = count - 1;
    const place = (closed ? count : last) * t;
    let i = Math.floor(place), part = place - i;
    if (closed) i = MathUtils.euclideanModulo(i, count);
    else if (place === last) { i = last - 1; part = 1; } // điểm cuối thuộc khúc cuối
    const at = (k) => points[k % count];
    // hai đầu hở: kéo dài thêm một điểm đối xứng
    const beyond = (end, inner) => new Vector3().subVectors(points[end], points[inner]).add(points[end]);
    const p0 = closed || i > 0 ? at(i + count - 1) : beyond(0, 1), p1 = at(i), p2 = at(i + 1);
    const p3 = closed || i + 2 < count ? at(i + 2) : beyond(last, last - 1);
    let slope = (a, b, c) => tension * (c - a);
    if (this.curveType !== 'catmullrom') {
      const power = this.curveType === 'chordal' ? 0.5 : 0.25, gap = (a, b) => a.distanceToSquared(b) ** power;
      let d1 = gap(p1, p2), d0 = gap(p0, p1), d2 = gap(p2, p3);
      if (d1 < 1e-4) d1 = 1; // hai điểm trùng nhau
      if (d0 < 1e-4) d0 = d1;
      if (d2 < 1e-4) d2 = d1;
      slope = (a, b, c, start) => {
        const [before, after] = start ? [d0, d1] : [d1, d2];
        return ((b - a) / before - (c - a) / (before + after) + (c - b) / after) * d1;
      };
    }
    const blend = (k) => {
      const a = p1[k], b = p2[k], s1 = slope(p0[k], a, b, true), s2 = slope(a, b, p3[k], false);
      return a + part * (s1 + part * (3 * (b - a) - 2 * s1 - s2 + part * (2 * (a - b) + s1 + s2)));
    };
    return out.set(blend('x'), blend('y'), blend('z'));
  }
  copy(source) {
    super.copy(source);
    this.points = source.points.map((p) => p.clone());
    this.closed = source.closed;
    this.curveType = source.curveType;
    this.tension = source.tension;
    return this;
  }
}

/** Đường cong có số điểm điều khiển cố định: names là tên các điểm, chỗ nào không cho thì là gốc tọa độ. */
class ControlCurve extends Curve {
  constructor(type, Vector, names, points) {
    super();
    this['is' + type] = true;
    this.type = type;
    names.forEach((name, i) => { this[name] = points[i] ?? new Vector(); });
  }
  /** Cộng các điểm theo phần của từng điểm. */
  _mix(names, weights, out) {
    const sum = this.v1.clone().setScalar(0);
    names.forEach((name, i) => sum.addScaledVector(this[name], weights[i]));
    return out.copy(sum);
  }
  copy(source) {
    super.copy(source);
    for (const name of ['v0', 'v1', 'v2', 'v3']) this[name]?.copy(source[name]);
    return this;
  }
}

class Line extends ControlCurve {
  constructor(type, Vector, points) { super(type, Vector, ['v1', 'v2'], points); }
  getPoint(t, out = this.v1.clone()) { return t === 1 ? out.copy(this.v2) : out.lerpVectors(this.v1, this.v2, t); }
  getPointAt(u, out) { return this.getPoint(u, out); }
  getTangent(t, out = this.v1.clone()) { return out.subVectors(this.v2, this.v1).normalize(); }
  getTangentAt(u, out) { return this.getTangent(u, out); }
}
export class LineCurve extends Line { constructor(...points) { super('LineCurve', Vector2, points); } }
export class LineCurve3 extends Line { constructor(...points) { super('LineCurve3', Vector3, points); } }

class Quadratic extends ControlCurve {
  constructor(type, Vector, points) { super(type, Vector, ['v0', 'v1', 'v2'], points); }
  getPoint(t, out = this.v0.clone()) { const k = 1 - t; return this._mix(['v0', 'v1', 'v2'], [k * k, 2 * k * t, t * t], out); }
}
export class QuadraticBezierCurve extends Quadratic { constructor(...points) { super('QuadraticBezierCurve', Vector2, points); } }
export class QuadraticBezierCurve3 extends Quadratic { constructor(...points) { super('QuadraticBezierCurve3', Vector3, points); } }

class Cubic extends ControlCurve {
  constructor(type, Vector, points) { super(type, Vector, ['v0', 'v1', 'v2', 'v3'], points); }
  getPoint(t, out = this.v0.clone()) {
    const k = 1 - t;
    return this._mix(['v0', 'v1', 'v2', 'v3'], [k * k * k, 3 * k * k * t, 3 * k * t * t, t * t * t], out);
  }
}
export class CubicBezierCurve extends Cubic { constructor(...points) { super('CubicBezierCurve', Vector2, points); } }
export class CubicBezierCurve3 extends Cubic { constructor(...points) { super('CubicBezierCurve3', Vector3, points); } }

/** Nhiều đường cong nối đuôi nhau thành một. */
export class CurvePath extends Curve {
  constructor() {
    super();
    this.type = 'CurvePath';
    this.curves = [];
    this.autoClose = false;
    this.cacheLengths = null;
  }
  add(curve) { this.curves.push(curve); }
  /** Thêm đoạn thẳng từ cuối về đầu nếu đang hở. */
  closePath() {
    const start = this.curves[0].getPoint(0), end = this.curves.at(-1).getPoint(1);
    if (!start.equals(end)) this.add(new (start.isVector2 ? LineCurve : LineCurve3)(end, start));
    return this;
  }
  getPoint(t, out) {
    const ends = this.getCurveLengths(), goal = t * this.getLength(), i = ends.findIndex((end) => end >= goal);
    if (i < 0) return null;
    const long = this.curves[i].getLength();
    return this.curves[i].getPointAt(long === 0 ? 0 : 1 - (ends[i] - goal) / long, out);
  }
  getLength() { return this.getCurveLengths().at(-1); }
  updateArcLengths() { this.needsUpdate = true; this.cacheLengths = null; this.getCurveLengths(); }
  /** Chiều dài cộng dồn tới cuối mỗi đường cong. */
  getCurveLengths() {
    if (this.cacheLengths?.length === this.curves.length) return this.cacheLengths;
    let sum = 0;
    this.cacheLengths = this.curves.map((curve) => (sum += curve.getLength()));
    return this.cacheLengths;
  }
  getSpacedPoints(divisions = 40) {
    const points = steps(divisions, (t) => this.getPoint(t));
    if (this.autoClose) points.push(points[0]);
    return points;
  }
  getPoints(divisions = 12) {
    const points = [];
    for (const curve of this.curves) {
      for (const point of curve.getPoints(curve.isLineCurve || curve.isLineCurve3 ? 1 : divisions)) {
        if (!points.at(-1)?.equals(point)) points.push(point); // chỗ nối bị trùng điểm
      }
    }
    if (this.autoClose && points.length > 1 && !points.at(-1).equals(points[0])) points.push(points[0]);
    return points;
  }
  copy(source) {
    super.copy(source);
    this.curves = source.curves.map((curve) => curve.clone());
    this.autoClose = source.autoClose;
    this.cacheLengths = null;
    return this;
  }
}
