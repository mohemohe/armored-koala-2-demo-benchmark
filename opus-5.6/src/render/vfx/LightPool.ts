import * as THREE from 'three';

/** シーンに置く灯の数。画質で変えると全材質が再コンパイルになるため常に一定にする */
const LIGHTS = 4;

interface Slot { light: THREE.PointLight; age: number; life: number; peak: number }

/**
 * 動的点光源のプール。灯の数は固定で、消灯は強さ 0 で表す。
 * 画質が変わったときは「使ってよい灯の数」だけを変えるので、戦闘中に材質の再コンパイルが起きない。
 */
export class LightPool {
  readonly root = new THREE.Group();
  private readonly slots: Slot[] = [];
  private held: Slot | null = null;

  /** limit: 今使ってよい灯の数（画質設定の現在値） */
  constructor(private readonly limit: () => number) {
    for (let i = 0; i < LIGHTS; i++) {
      const light = new THREE.PointLight(0xffffff, 0, 10, 2);
      light.castShadow = false;
      this.root.add(light);
      this.slots.push({ light, age: 1, life: 1, peak: 0 });
    }
  }

  private weakest(): Slot | null {
    const n = Math.min(LIGHTS, this.limit());
    let best: Slot | null = null;
    for (let i = 0; i < n; i++) if (!best || this.slots[i].light.intensity < best.light.intensity) best = this.slots[i];
    return best;
  }

  private place(s: Slot, x: number, y: number, z: number, r: number, g: number, b: number, intensity: number, range: number): void {
    s.light.position.set(x, y, z);
    s.light.color.setRGB(r, g, b);
    s.light.distance = range;
    s.light.intensity = intensity;
  }

  /** 最も弱い灯を置き換える。今光っている灯の方が強ければ何もしない。 */
  flash(x: number, y: number, z: number, r: number, g: number, b: number, intensity: number, range: number, life: number): void {
    const s = this.weakest();
    if (!s || s.light.intensity > intensity) return;
    this.place(s, x, y, z, r, g, b, intensity, range);
    s.peak = intensity; s.age = 0; s.life = life;
  }

  /** このフレームだけ点く灯。閃光に使った残りの灯へ置くので、閃光を妨げない。 */
  hold(x: number, y: number, z: number, r: number, g: number, b: number, intensity: number, range: number): void {
    const s = this.weakest();
    if (!s || s.light.intensity > intensity) return;
    this.place(s, x, y, z, r, g, b, intensity, range);
    s.peak = 0;
    this.held = s;
  }

  update(dt: number): void {
    // 時間が止まっている間は、点いている灯もそのまま保つ
    if (this.held && dt > 0) { this.held.light.intensity = 0; this.held = null; }
    const n = this.limit();
    for (let i = 0; i < LIGHTS; i++) {
      const s = this.slots[i];
      if (i >= n) { s.peak = 0; s.light.intensity = 0; continue; }
      if (s.peak === 0) continue;
      s.age += dt;
      const k = Math.max(0, 1 - s.age / s.life);
      s.light.intensity = s.peak * k * k;
      if (k === 0) s.peak = 0;
    }
  }

  reset(): void { this.held = null; for (const s of this.slots) { s.peak = 0; s.light.intensity = 0; } }
}
