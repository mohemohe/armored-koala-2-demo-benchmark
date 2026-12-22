import type { MeshBuilder, P3, Surface } from './mesh';

/** 箱の面番号: [-x, +x, -y, +y, -z, +z] */
export type FaceId = 0 | 1 | 2 | 3 | 4 | 5;

/**
 * 箱の1面を (u=右, v=上, d=奥行) の局所座標で扱う作図器。
 * 凹み・突起・枠はすべて外形より内側 (d>=0) に作るため、衝突形状からはみ出さない。
 */
export class Face {
  readonly w: number;
  readonly h: number;
  private readonly o: P3; private readonly u: P3; private readonly v: P3; private readonly n: P3;

  constructor(readonly b: MeshBuilder, min: P3, max: P3, readonly id: FaceId) {
    const [x0, y0, z0] = min, [x1, y1, z1] = max;
    switch (id) {
      case 0: this.o = [x0, y0, z0]; this.u = [0, 0, 1]; this.v = [0, 1, 0]; this.n = [-1, 0, 0]; break;
      case 1: this.o = [x1, y0, z1]; this.u = [0, 0, -1]; this.v = [0, 1, 0]; this.n = [1, 0, 0]; break;
      case 2: this.o = [x0, y0, z0]; this.u = [1, 0, 0]; this.v = [0, 0, 1]; this.n = [0, -1, 0]; break;
      case 3: this.o = [x0, y1, z1]; this.u = [1, 0, 0]; this.v = [0, 0, -1]; this.n = [0, 1, 0]; break;
      case 4: this.o = [x1, y0, z0]; this.u = [-1, 0, 0]; this.v = [0, 1, 0]; this.n = [0, 0, -1]; break;
      case 5: this.o = [x0, y0, z1]; this.u = [1, 0, 0]; this.v = [0, 1, 0]; this.n = [0, 0, 1]; break;
    }
    this.w = id < 2 ? z1 - z0 : x1 - x0;
    this.h = id === 2 || id === 3 ? z1 - z0 : y1 - y0;
  }

  at(u: number, v: number, d: number): P3 {
    const { o, n } = this;
    return [o[0] + this.u[0] * u + this.v[0] * v - n[0] * d, o[1] + this.u[1] * u + this.v[1] * v - n[1] * d, o[2] + this.u[2] * u + this.v[2] * v - n[2] * d];
  }

  /** 奥行 d の平板。ao は [左下,右下,右上,左上] */
  plate(u0: number, v0: number, u1: number, v1: number, d: number, s: Surface, ao?: readonly number[], uv?: readonly [number, number][]): void {
    if (u1 - u0 < 1e-3 || v1 - v0 < 1e-3) return;
    this.b.quad(this.at(u0, v0, d), this.at(u1, v0, d), this.at(u1, v1, d), this.at(u0, v1, d), s, ao, uv);
  }

  /** 奥行 d0(手前)..d1(奥) の凹みの側面 */
  reveal(u0: number, v0: number, u1: number, v1: number, d0: number, d1: number, s: Surface): void {
    const { b } = this, q: Surface = { ...s, shade: (s.shade ?? 1) * 0.86 };
    b.quad(this.at(u0, v0, d0), this.at(u0, v0, d1), this.at(u0, v1, d1), this.at(u0, v1, d0), q);
    b.quad(this.at(u1, v0, d1), this.at(u1, v0, d0), this.at(u1, v1, d0), this.at(u1, v1, d1), q);
    b.quad(this.at(u0, v0, d0), this.at(u1, v0, d0), this.at(u1, v0, d1), this.at(u0, v0, d1), q);
    b.quad(this.at(u0, v1, d1), this.at(u1, v1, d1), this.at(u1, v1, d0), this.at(u0, v1, d0), q);
  }

  /** 手前 d0 から奥 d1 まで突き出た箱（背面なし） */
  block(u0: number, v0: number, u1: number, v1: number, d0: number, d1: number, s: Surface): void {
    const { b } = this;
    this.plate(u0, v0, u1, v1, d0, s);
    b.quad(this.at(u0, v0, d1), this.at(u0, v0, d0), this.at(u0, v1, d0), this.at(u0, v1, d1), s);
    b.quad(this.at(u1, v0, d0), this.at(u1, v0, d1), this.at(u1, v1, d1), this.at(u1, v1, d0), s);
    b.quad(this.at(u0, v0, d1), this.at(u1, v0, d1), this.at(u1, v0, d0), this.at(u0, v0, d0), s);
    b.quad(this.at(u0, v1, d0), this.at(u1, v1, d0), this.at(u1, v1, d1), this.at(u0, v1, d1), s);
  }

  /** 枠 (幅 bw) と、奥行 d の沈んだ鏡板 */
  inset(u0: number, v0: number, u1: number, v1: number, bw: number, d: number, frame: Surface, inner: Surface): void {
    const w = Math.min(bw, (u1 - u0) * 0.3, (v1 - v0) * 0.3), a = u0 + w, c = u1 - w, e = v0 + w, g = v1 - w;
    this.ring(u0, v0, u1, v1, a, e, c, g, 0, frame);
    this.reveal(a, e, c, g, 0, d, frame);
    this.plate(a, e, c, g, d, inner);
  }

  /** 外矩形から内矩形を抜いた枠板 */
  ring(u0: number, v0: number, u1: number, v1: number, a: number, e: number, c: number, g: number, d: number, s: Surface): void {
    this.plate(u0, v0, u1, e, d, s); this.plate(u0, g, u1, v1, d, s);
    this.plate(u0, e, a, g, d, s); this.plate(c, e, u1, g, d, s);
  }

  /** 面に垂直な円筒（手前 d0、奥 d1） */
  boss(u: number, v: number, r: number, d0: number, d1: number, seg: number, s: Surface, cap: Surface = s): void {
    const axis = (this.id >> 1) as 0 | 1 | 2, plus = (this.id & 1) === 1, near = this.at(u, v, d0), far = this.at(u, v, d1);
    this.b.tube(axis, plus ? far : near, d1 - d0, r, r, seg, s, { caps: plus ? [false, true] : [true, false], capSurface: cap });
  }

  /** 面に沿った管。horizontal なら u 方向 */
  pipe(horizontal: boolean, a: number, b: number, c: number, d: number, r: number, seg: number, s: Surface): void {
    const p = horizontal ? this.at(a, c, d) : this.at(c, a, d), q = horizontal ? this.at(b, c, d) : this.at(c, b, d);
    const k = Math.abs(p[0] - q[0]) > 1e-6 ? 0 : Math.abs(p[1] - q[1]) > 1e-6 ? 1 : 2;
    this.b.tube(k, p[k] < q[k] ? p : q, Math.abs(p[k] - q[k]), r, r, seg, s, { caps: [true, true] });
  }
}
