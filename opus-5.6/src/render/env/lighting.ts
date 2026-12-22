/** 反射用環境マップと、自機周辺だけを覆う主光源の影。 */
import * as THREE from 'three';

/** 灯具列と天窓を持つ仮想の工場内部を描き、反射用の PMREM へ畳み込む */
export function bakeEnvironmentMap(renderer: THREE.WebGLRenderer, size: number): { texture: THREE.Texture; maxLod: number } {
  const scene = new THREE.Scene(), box = new THREE.BoxGeometry(1, 1, 1), mats: THREE.Material[] = [];
  const put = (r: number, g: number, b: number, p: [number, number, number], s: [number, number, number], side: THREE.Side = THREE.FrontSide): void => {
    const m = new THREE.MeshBasicMaterial({ side }); m.color.setRGB(r, g, b); mats.push(m);
    const mesh = new THREE.Mesh(box, m); mesh.position.set(...p); mesh.scale.set(...s); scene.add(mesh);
  };
  put(0.34, 0.42, 0.42, [0, 7, 0], [60, 20, 80], THREE.BackSide);
  put(0.2, 0.22, 0.21, [0, -2.9, 0], [59, 0.2, 79]);
  put(0.26, 0.3, 0.3, [0, 16.8, 0], [59, 0.2, 79]);
  for (let i = -3; i <= 3; i++) {
    put(13, 9.2, 5.6, [-11, 14, i * 10], [1.1, 0.3, 5]);
    put(13, 9.2, 5.6, [11, 14, i * 10 + 4], [1.1, 0.3, 5]);
    put(0.12, 0.13, 0.13, [0, 15.6, i * 10 + 5], [58, 1.4, 0.7]);
    put(0.1, 0.11, 0.11, [-28, 7, i * 11], [2, 19, 1.4]); put(0.1, 0.11, 0.11, [28, 7, i * 11 + 3], [2, 19, 1.4]);
  }
  for (const z of [-22, 4, 28]) put(2.6, 4.6, 5.4, [0, 16.5, z], [7, 0.3, 11]);
  for (const [x, z] of [[-18, 12], [16, -16], [20, 22], [-22, -20]]) put(0.13, 0.15, 0.16, [x, 1.5, z], [8, 9, 6]);
  put(3.2, 0.5, 0.3, [-29.4, 5, -8], [0.3, 1.2, 1.2]); put(0.5, 2.6, 2.2, [29.4, 5, 9], [0.3, 1.2, 2.4]);
  const pm = new THREE.PMREMGenerator(renderer);
  const target = pm.fromScene(scene, 0, 0.1, 120, { size });
  pm.dispose(); box.dispose(); for (const m of mats) m.dispose();
  return { texture: target.texture, maxLod: target.texture.mipmaps.length - 1 };
}

const LIGHT_DIR = new THREE.Vector3(0.34, -1, 0.21).normalize();

/**
 * 主光源の影。斜めの光を、水平な上端・下端を持つ箱へせん断投影することで、
 * いる部屋の天井高で上端を切り、上階や天井が余計な影を落とさないようにする。
 */
export class KeyLight {
  readonly light = new THREE.DirectionalLight(0xffffff, 1);
  private readonly center = new THREE.Vector2();
  private top = 20;
  private bottom = -2;
  private half = 36;

  constructor() {
    const { light } = this, shadow = light.shadow, cam = shadow.camera;
    light.position.copy(LIGHT_DIR).multiplyScalar(-1);
    light.name = 'key';
    shadow.bias = -0.0012; shadow.normalBias = 0.05; shadow.radius = 1.6; shadow.intensity = 0.92;
    // 影専用の簡易形状（レイヤー1）と、機体・敵（レイヤー0）の両方を写す
    cam.layers.enable(1);
    const toTex = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    shadow.updateMatrices = () => {
      const h = 1 / this.half, sx = -LIGHT_DIR.x / LIGHT_DIR.y, sz = -LIGHT_DIR.z / LIGHT_DIR.y, d = 2 / (this.top - this.bottom);
      cam.projectionMatrix.set(
        h, sx * h, 0, -this.center.x * h,
        0, -sz * h, -h, this.center.y * h,
        0, -d, 0, this.top * d - 1,
        0, 0, 0, 1,
      );
      cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
      cam.matrixWorld.identity(); cam.matrixWorldInverse.identity();
      shadow.matrix.multiplyMatrices(toTex, cam.projectionMatrix);
      shadow.getFrustum().setFromProjectionMatrix(cam.projectionMatrix);
    };
  }

  configure(enabled: boolean, mapSize: number): void {
    const { shadow } = this.light;
    this.light.castShadow = enabled;
    this.half = mapSize <= 1024 ? 30 : 38;
    if (shadow.mapSize.x !== mapSize) { shadow.mapSize.set(mapSize, mapSize); shadow.map?.dispose(); shadow.map = null; }
  }

  /** 注視点 (x,y,z) と、いる部屋の床・天井高に合わせる。画素単位で吸着させ影の縁の泳ぎを防ぐ */
  follow(x: number, y: number, z: number, floor: number, ceiling: number): void {
    this.top = Math.min(ceiling, y + 30); this.bottom = Math.max(floor - 1.5, y - 34);
    const texel = (this.half * 2) / this.light.shadow.mapSize.x, k = y / LIGHT_DIR.y;
    this.center.set(Math.round((x - LIGHT_DIR.x * k) / texel) * texel, Math.round((z - LIGHT_DIR.z * k) / texel) * texel);
  }
}
