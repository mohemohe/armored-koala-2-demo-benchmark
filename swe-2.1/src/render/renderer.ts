import * as THREE from 'three';
import { Game } from '../core/game';
import { EnemyState, ProjectileState } from '../core/types';
import { Vec3 } from '../core/math';
import { AABB } from '../core/physics';
import { BarrierDef, Stage } from '../stage/stage';

const tmpVec = new THREE.Vector3();
const tmpVec2 = new THREE.Vector3();
const zAxis = new THREE.Vector3(0, 0, 1);

function three(v: Vec3): THREE.Vector3 {
  return new THREE.Vector3(v.x, v.y, v.z);
}

function makeMat(color: number, options: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.35, ...options });
}

interface EnemyVisual {
  root: THREE.Group;
  barrel?: THREE.Group;
  telegraphMaterial: THREE.MeshStandardMaterial;
  controlRing?: THREE.Mesh;
  wasAlive: boolean;
  lastHp: number;
}

interface EffectVisual {
  mesh: THREE.Object3D;
  age: number;
  life: number;
  kind: 'explosion' | 'spark' | 'smoke';
}

export class GameRenderer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly stage: Stage;
  private playerRoot: THREE.Group;
  private playerLegsBiped: THREE.Group;
  private playerLegsQuadruped: THREE.Group;
  private playerLegPivots: THREE.Group[] = [];
  private thrusters: THREE.Mesh[] = [];
  private rightArmPivot: THREE.Group;
  private leftArmPivot: THREE.Group;
  private enemyVisuals = new Map<string, EnemyVisual>();
  private projectileVisuals = new Map<number, THREE.Object3D>();
  private beamVisuals = new Map<number, THREE.Line>();
  private barrierVisuals = new Map<string, { mesh: THREE.Mesh; baseY: number; height: number; openAmount: number }>();
  private effects: EffectVisual[] = [];
  private walkPhase = 0;
  private garageTime = 0;

  private materials = {
    wall: makeMat(0x4d555c, { roughness: 0.86, metalness: 0.12 }),
    floor: makeMat(0x343a40, { roughness: 0.9, metalness: 0.18 }),
    ceiling: makeMat(0x30363b, { roughness: 0.88, metalness: 0.16 }),
    machinery: makeMat(0x56636b, { roughness: 0.7, metalness: 0.55 }),
    crate: makeMat(0x6a5738, { roughness: 0.82, metalness: 0.2 }),
    pipes: makeMat(0x58666b, { roughness: 0.55, metalness: 0.72 }),
    platform: makeMat(0x4e5960, { roughness: 0.78, metalness: 0.42 }),
    divider: makeMat(0x535047, { roughness: 0.78, metalness: 0.38 }),
    barrier: makeMat(0x7c2d26, { roughness: 0.55, metalness: 0.55, emissive: 0x260000 }),
    finalGate: makeMat(0x8a5a20, { roughness: 0.52, metalness: 0.62, emissive: 0x211000 }),
    armor: makeMat(0x6f7d82, { roughness: 0.5, metalness: 0.72 }),
    armorDark: makeMat(0x30383d, { roughness: 0.62, metalness: 0.68 }),
    koalaFur: makeMat(0x909a9c, { roughness: 0.88, metalness: 0.08 }),
    koalaEar: makeMat(0x747f82, { roughness: 0.9, metalness: 0.05 }),
    black: makeMat(0x050607, { roughness: 0.4, metalness: 0.15 }),
    enemy: makeMat(0x5d3131, { roughness: 0.58, metalness: 0.65 }),
    enemyDark: makeMat(0x282528, { roughness: 0.68, metalness: 0.55 }),
    warning: makeMat(0xff5a1f, { emissive: 0xff2500, emissiveIntensity: 1.4, roughness: 0.35, metalness: 0.2 }),
    control: makeMat(0xffa21f, { emissive: 0xff6a00, emissiveIntensity: 1.2, roughness: 0.4, metalness: 0.35 }),
    mg: new THREE.MeshBasicMaterial({ color: 0xffe59a }),
    enemyBullet: new THREE.MeshBasicMaterial({ color: 0xff5533 }),
    missile: makeMat(0xc8d0d2, { roughness: 0.42, metalness: 0.65 }),
    beam: new THREE.LineBasicMaterial({ color: 0x64f4ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending }),
    explosion: new THREE.MeshBasicMaterial({ color: 0xff8b28, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }),
    spark: new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }),
  };

  constructor(container: HTMLElement, stage: Stage) {
    this.stage = stage;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x11161a);
    this.scene.fog = new THREE.FogExp2(0x11161a, 0.0065);
    this.camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.08, 500);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    this.scene.add(new THREE.HemisphereLight(0xbdd5e8, 0x1c1712, 1.7));
    const directional = new THREE.DirectionalLight(0xffffff, 1.2);
    directional.position.set(80, 120, 40);
    directional.castShadow = true;
    directional.shadow.mapSize.set(2048, 2048);
    directional.shadow.camera.left = -260;
    directional.shadow.camera.right = 260;
    directional.shadow.camera.top = 460;
    directional.shadow.camera.bottom = -80;
    this.scene.add(directional);

    this.buildStage(stage);
    const playerParts = this.createPlayerModel();
    this.playerRoot = playerParts.root;
    this.playerLegsBiped = playerParts.biped;
    this.playerLegsQuadruped = playerParts.quadruped;
    this.playerLegPivots = playerParts.legPivots;
    this.thrusters = playerParts.thrusters;
    this.rightArmPivot = playerParts.rightArmPivot;
    this.leftArmPivot = playerParts.leftArmPivot;
    this.scene.add(this.playerRoot);
  }

  private boxMesh(box: AABB, material: THREE.Material): THREE.Mesh {
    const sx = box.max.x - box.min.x;
    const sy = box.max.y - box.min.y;
    const sz = box.max.z - box.min.z;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
    mesh.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2);
    mesh.castShadow = sy < 12;
    mesh.receiveShadow = true;
    return mesh;
  }

  private buildStage(stage: Stage): void {
    const staticGroup = new THREE.Group();
    for (const box of stage.boxes) {
      let mat = this.materials.wall;
      if (box.kind === 'floor') mat = this.materials.floor;
      else if (box.kind === 'ceiling') mat = this.materials.ceiling;
      else if (box.kind === 'machinery') mat = this.materials.machinery;
      else if (box.kind === 'crate') mat = this.materials.crate;
      else if (box.kind === 'pipes') mat = this.materials.pipes;
      else if (box.kind === 'platform') mat = this.materials.platform;
      else if (box.kind === 'flight-divider' || box.kind === 'branch-divider') mat = this.materials.divider;
      staticGroup.add(this.boxMesh(box, mat));
    }
    this.scene.add(staticGroup);

    for (const barrier of [...stage.barriers, stage.finalGate]) this.addBarrierMesh(barrier);

    // Sector lighting, ceiling strip lamps, pipes and warning paint.  These small visual
    // elements do not alter the collision shape of passages.
    const pipeMat = this.materials.pipes;
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xffd58a });
    const redLampMat = new THREE.MeshBasicMaterial({ color: 0xff321f });
    const stripeMat = new THREE.MeshBasicMaterial({ color: 0xc79b28 });
    for (const sector of stage.sectors) {
      const y = sector.min.y + sector.size.y - 1.1;
      const light = new THREE.PointLight(0xffddb0, 55, Math.max(sector.size.x, sector.size.z) * 0.9, 1.8);
      light.position.set(sector.center.x, y, sector.center.z);
      this.scene.add(light);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(Math.min(16, sector.size.x * 0.3), 0.12, 0.45), lampMat);
      lamp.position.set(sector.center.x, y + 0.1, sector.center.z);
      this.scene.add(lamp);

      for (const side of [-1, 1]) {
        const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, sector.size.x * 0.78, 8), pipeMat);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(sector.center.x, sector.min.y + sector.size.y - 2.1 - (side + 1) * 0.25, sector.center.z + side * sector.size.z * 0.31);
        this.scene.add(pipe);
      }
      for (let i = 0; i < 3; i++) {
        const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.025, 0.22), i === 1 ? redLampMat : stripeMat);
        stripe.position.set(sector.min.x + 4 + i * 2.3, sector.min.y + 0.025, sector.min.z + 2.0);
        this.scene.add(stripe);
      }
    }
  }

  private addBarrierMesh(barrier: BarrierDef): void {
    const mesh = this.boxMesh(barrier.box, barrier.id === 'final-gate' ? this.materials.finalGate : this.materials.barrier);
    const height = barrier.box.max.y - barrier.box.min.y;
    // Hazard stripes and a control lamp make progression doors readable.
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(
      barrier.axis === 'x' ? 0.08 : Math.max(1, barrier.box.max.x - barrier.box.min.x - 0.3),
      0.28,
      barrier.axis === 'x' ? Math.max(1, barrier.box.max.z - barrier.box.min.z - 0.3) : 0.08,
    ), new THREE.MeshBasicMaterial({ color: 0xffc229 }));
    stripe.position.y = height * 0.24;
    mesh.add(stripe);
    this.scene.add(mesh);
    this.barrierVisuals.set(barrier.id, { mesh, baseY: mesh.position.y, height, openAmount: 0 });
  }

  private createPlayerModel(): {
    root: THREE.Group; biped: THREE.Group; quadruped: THREE.Group; legPivots: THREE.Group[];
    thrusters: THREE.Mesh[]; rightArmPivot: THREE.Group; leftArmPivot: THREE.Group;
  } {
    const root = new THREE.Group();
    const armor = this.materials.armor;
    const dark = this.materials.armorDark;
    const fur = this.materials.koalaFur;
    const earMat = this.materials.koalaEar;
    const black = this.materials.black;

    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.05, 0.78), armor);
    torso.position.y = -0.05;
    torso.castShadow = true;
    root.add(torso);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.56, 0.12), dark);
    chest.position.set(0, 0.08, 0.44);
    root.add(chest);
    const reactor = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.09, 16), new THREE.MeshBasicMaterial({ color: 0x50d8ff }));
    reactor.rotation.x = Math.PI / 2;
    reactor.position.set(0, 0.1, 0.51);
    root.add(reactor);

    // Koala head: armored skull plus rounded fur-covered ears, brow, eyes and a black nose.
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.49, 28, 20), fur);
    head.scale.set(1.0, 1.05, 0.92);
    head.position.set(0, 0.86, 0.08);
    head.castShadow = true;
    root.add(head);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 16), earMat);
      ear.scale.set(0.82, 1.05, 0.34);
      ear.position.set(side * 0.48, 1.10, 0.02);
      ear.rotation.z = side * 0.18;
      root.add(ear);
      const inner = new THREE.Mesh(new THREE.SphereGeometry(0.22, 18, 12), makeMat(0x596367, { roughness: 0.92, metalness: 0.03 }));
      inner.scale.set(0.72, 0.9, 0.14);
      inner.position.set(side * 0.49, 1.10, 0.20);
      root.add(inner);
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 8), black);
      eye.position.set(side * 0.17, 0.94, 0.51);
      root.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.16, 18, 12), black);
    nose.scale.set(0.82, 1.12, 0.72);
    nose.position.set(0, 0.78, 0.54);
    root.add(nose);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.12, 0.16), dark);
    jaw.position.set(0, 0.59, 0.42);
    root.add(jaw);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(-0.73, 0.22, 0.05);
    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(0.73, 0.22, 0.05);
    for (const [pivot, side] of [[rightArmPivot, -1], [leftArmPivot, 1]] as Array<[THREE.Group, number]>) {
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.58, 0.32), armor);
      upper.position.y = -0.18;
      pivot.add(upper);
      const fore = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.48, 0.28), dark);
      fore.position.set(0, -0.58, 0.12);
      pivot.add(fore);
      const weapon = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.86), armor);
      weapon.position.set(0, -0.60, 0.48);
      pivot.add(weapon);
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.5, 10), dark);
      barrel.rotation.x = Math.PI / 2;
      barrel.position.set(0, -0.60, 0.98);
      pivot.add(barrel);
      root.add(pivot);
    }

    const biped = new THREE.Group();
    const quadruped = new THREE.Group();
    const legPivots: THREE.Group[] = [];
    const makeLeg = (parent: THREE.Group, x: number, z: number, index: number) => {
      const hip = new THREE.Group();
      hip.position.set(x, -0.55, z);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.58, 0.28), armor);
      upper.position.y = -0.27;
      hip.add(upper);
      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.52, 0.23), dark);
      lower.position.y = -0.75;
      hip.add(lower);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.52), armor);
      foot.position.set(0, -1.03, 0.10);
      hip.add(foot);
      parent.add(hip);
      legPivots[index] = hip;
    };
    makeLeg(biped, -0.34, 0, 0);
    makeLeg(biped, 0.34, 0, 1);
    for (const [x, z, i] of [[-0.42, 0.28, 0], [0.42, 0.28, 1], [-0.42, -0.28, 2], [0.42, -0.28, 3]] as Array<[number, number, number]>) makeLeg(quadruped, x, z, i);
    root.add(biped, quadruped);

    const thrusters: THREE.Mesh[] = [];
    for (const x of [-0.34, 0.34]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.19, 0.34, 12), dark);
      nozzle.rotation.x = Math.PI / 2;
      nozzle.position.set(x, -0.04, -0.53);
      root.add(nozzle);
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65, 12), new THREE.MeshBasicMaterial({ color: 0x4bd8ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending }));
      flame.rotation.x = -Math.PI / 2;
      flame.position.set(x, -0.04, -0.93);
      root.add(flame);
      thrusters.push(flame);
    }
    return { root, biped, quadruped, legPivots, thrusters, rightArmPivot, leftArmPivot };
  }

  private createGuardVisual(enemy: EnemyState): EnemyVisual {
    const root = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.9, 0.55), this.materials.enemy);
    body.position.y = 0.15;
    root.add(body);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.32, 0.42), this.materials.enemyDark);
    head.position.set(0, 0.78, 0.04);
    root.add(head);
    const eyeMat = makeMat(0xff2b1f, { emissive: 0xff1200, emissiveIntensity: 1.5 });
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.055, 0.04), eyeMat);
    eye.position.set(0, 0.80, 0.27);
    root.add(eye);
    for (const x of [-0.25, 0.25]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.8, 0.24), this.materials.enemyDark);
      leg.position.set(x, -0.65, 0);
      root.add(leg);
    }
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.82), this.materials.enemyDark);
    gun.position.set(-0.52, 0.15, 0.34);
    root.add(gun);
    root.position.copy(three(enemy.position));
    this.scene.add(root);
    return { root, telegraphMaterial: eyeMat, wasAlive: enemy.alive, lastHp: enemy.hp };
  }

  private createTurretVisual(enemy: EnemyState): EnemyVisual {
    const root = new THREE.Group();
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.95, 0.75, 18), this.materials.enemyDark);
    base.position.y = -0.92;
    root.add(base);
    const pivot = new THREE.Group();
    pivot.position.y = -0.25;
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.55, 0.72), this.materials.enemy);
    pivot.add(yoke);
    const barrelGroup = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 1.7, 12), this.materials.enemyDark);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.86;
    barrelGroup.add(barrel);
    const telegraphMaterial = enemy.isGateControl ? this.materials.control.clone() : this.materials.warning.clone();
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), telegraphMaterial);
    lamp.position.z = 1.72;
    barrelGroup.add(lamp);
    pivot.add(barrelGroup);
    root.add(pivot);
    let controlRing: THREE.Mesh | undefined;
    if (enemy.isGateControl) {
      controlRing = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.055, 8, 32), this.materials.control);
      controlRing.rotation.x = Math.PI / 2;
      controlRing.position.y = -1.25;
      root.add(controlRing);
    }
    root.position.copy(three(enemy.position));
    this.scene.add(root);
    return { root, barrel: pivot, telegraphMaterial, controlRing, wasAlive: enemy.alive, lastHp: enemy.hp };
  }

  private projectileMesh(projectile: ProjectileState): THREE.Object3D {
    if (projectile.kind === 'machinegun') {
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.25, 6), this.materials.mg);
      mesh.rotation.x = Math.PI / 2;
      return mesh;
    }
    if (projectile.kind === 'enemyBullet') return new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), this.materials.enemyBullet);
    const group = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.55, 10), this.materials.missile);
    body.rotation.x = Math.PI / 2;
    group.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.10, 0.22, 10), this.materials.warning);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 0.39;
    group.add(nose);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.48, 10), new THREE.MeshBasicMaterial({ color: 0x61cfff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending }));
    flame.rotation.x = -Math.PI / 2;
    flame.position.z = -0.47;
    group.add(flame);
    return group;
  }

  private spawnEffect(position: Vec3, kind: EffectVisual['kind'], scale0 = 1): void {
    let mesh: THREE.Object3D;
    if (kind === 'explosion') {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.65 * scale0, 18, 12), this.materials.explosion.clone());
    } else if (kind === 'spark') {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.16 * scale0, 8, 6), this.materials.spark.clone());
    } else {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(0.28 * scale0, 10, 8), new THREE.MeshBasicMaterial({ color: 0x777777, transparent: true, opacity: 0.28, depthWrite: false }));
    }
    mesh.position.copy(three(position));
    this.scene.add(mesh);
    this.effects.push({ mesh, age: 0, life: kind === 'explosion' ? 0.65 : 0.32, kind });
  }

  private updateBarrierVisuals(game: Game, dt: number): void {
    for (const barrier of this.stage.barriers) {
      const visual = this.barrierVisuals.get(barrier.id);
      if (!visual) continue;
      const open = game.openBarrierIds.has(barrier.id);
      visual.openAmount = Math.min(1, visual.openAmount + (open ? dt * 1.6 : 0));
      visual.mesh.position.y = visual.baseY + visual.openAmount * (visual.height + 0.35);
    }
    const visual = this.barrierVisuals.get(this.stage.finalGate.id);
    if (visual) {
      visual.openAmount = Math.min(1, visual.openAmount + (game.finalGateOpen ? dt * 1.2 : 0));
      visual.mesh.position.y = visual.baseY + visual.openAmount * (visual.height + 0.35);
    }
  }

  private updatePlayer(game: Game, yaw: number, dt: number, garageMode = false): void {
    const p = game.player;
    this.playerRoot.position.copy(three(p.position));
    this.playerRoot.rotation.y = garageMode ? 0 : yaw;
    this.playerLegsBiped.visible = game.loadout.legs === 'biped';
    this.playerLegsQuadruped.visible = game.loadout.legs === 'quadruped';
    const horizontalSpeed = Math.hypot(p.velocity.x, p.velocity.z);
    this.walkPhase += horizontalSpeed * dt * (game.loadout.legs === 'biped' ? 1.25 : 1.6);
    const amp = Math.min(0.42, horizontalSpeed / 40);
    for (let i = 0; i < this.playerLegPivots.length; i++) {
      const pivot = this.playerLegPivots[i];
      if (!pivot) continue;
      const phase = this.walkPhase + (i % 2 === 0 ? 0 : Math.PI) + (i >= 2 ? Math.PI * 0.5 : 0);
      pivot.rotation.x = Math.sin(phase) * amp;
    }
    const boosting = p.movement.horizontalMode === 'quickboost' || p.movement.verticalMode === 'flying';
    const gliding = p.movement.horizontalMode === 'glide' && horizontalSpeed > 8;
    for (const flame of this.thrusters) {
      const mat = flame.material as THREE.MeshBasicMaterial;
      mat.opacity = boosting ? 0.9 : gliding ? 0.34 : 0.0;
      flame.scale.setScalar(boosting ? 1.45 : gliding ? 0.8 : 0.4);
    }

    const fc = game.fireControl;
    if (fc.launchDirection) {
      const horizontal = Math.hypot(fc.launchDirection.x, fc.launchDirection.z);
      const worldYaw = Math.atan2(fc.launchDirection.x, fc.launchDirection.z);
      this.rightArmPivot.rotation.y = worldYaw - yaw;
      this.rightArmPivot.rotation.x = -Math.atan2(fc.launchDirection.y, horizontal);
    } else {
      this.rightArmPivot.rotation.y = 0;
      this.rightArmPivot.rotation.x = 0;
    }
  }

  private updateEnemies(game: Game, dt: number): void {
    for (const enemy of game.enemies) {
      let visual = this.enemyVisuals.get(enemy.id);
      if (!visual) {
        visual = enemy.kind === 'guard' ? this.createGuardVisual(enemy) : this.createTurretVisual(enemy);
        this.enemyVisuals.set(enemy.id, visual);
      }
      visual.root.position.copy(three(enemy.position));
      if (enemy.alive) {
        const toPlayer = tmpVec.copy(three(game.player.position)).sub(visual.root.position);
        if (toPlayer.lengthSq() > 0.01) visual.root.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
        if (visual.barrel) {
          const horizontal = Math.hypot(toPlayer.x, toPlayer.z);
          visual.barrel.rotation.x = -Math.atan2(toPlayer.y, horizontal);
        }
      } else {
        visual.root.rotation.z = Math.min(1.25, visual.root.rotation.z + dt * 1.8);
      }
      const telegraphing = enemy.telegraphing && enemy.alive;
      visual.telegraphMaterial.emissiveIntensity = telegraphing ? 4.5 + Math.sin(performance.now() * 0.035) * 1.5 : enemy.isGateControl ? 1.25 : 0.8;
      if (visual.controlRing) visual.controlRing.rotation.z += dt * 1.5;
      if (visual.wasAlive && !enemy.alive) this.spawnEffect(enemy.position, 'explosion', enemy.kind === 'turret' ? 1.5 : 1.0);
      if (visual.lastHp > enemy.hp && enemy.alive) this.spawnEffect(enemy.position, 'spark', 0.9);
      visual.wasAlive = enemy.alive;
      visual.lastHp = enemy.hp;
    }
  }

  private updateProjectiles(game: Game): void {
    const live = new Set<number>();
    for (const projectile of game.projectiles) {
      live.add(projectile.id);
      let mesh = this.projectileVisuals.get(projectile.id);
      if (!mesh) {
        mesh = this.projectileMesh(projectile);
        this.projectileVisuals.set(projectile.id, mesh);
        this.scene.add(mesh);
      }
      mesh.position.copy(three(projectile.position));
      const velocity = three(projectile.velocity);
      if (velocity.lengthSq() > 0.001) {
        velocity.normalize();
        mesh.quaternion.setFromUnitVectors(zAxis, velocity);
      }
    }
    for (const [id, mesh] of this.projectileVisuals) {
      if (!live.has(id)) {
        // A vanishing missile or bullet produces a compact impact flash; the small scale
        // keeps the sight line usable in dense fights.
        this.spawnEffect({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z }, 'spark', 0.65);
        this.scene.remove(mesh);
        this.projectileVisuals.delete(id);
      }
    }
  }

  private updateBeams(game: Game): void {
    const live = new Set<number>();
    for (const beam of game.beamEffects) {
      live.add(beam.id);
      if (!this.beamVisuals.has(beam.id)) {
        const geometry = new THREE.BufferGeometry().setFromPoints([three(beam.start), three(beam.end)]);
        const line = new THREE.Line(geometry, this.materials.beam.clone());
        this.beamVisuals.set(beam.id, line);
        this.scene.add(line);
        this.spawnEffect(beam.end, 'spark', 0.85);
      }
    }
    for (const [id, line] of this.beamVisuals) {
      if (!live.has(id)) {
        this.scene.remove(line);
        line.geometry.dispose();
        this.beamVisuals.delete(id);
      }
    }
  }

  private updateEffects(dt: number): void {
    const survivors: EffectVisual[] = [];
    for (const effect of this.effects) {
      effect.age += dt;
      const t = effect.age / effect.life;
      if (t < 1) {
        effect.mesh.scale.setScalar(1 + t * (effect.kind === 'explosion' ? 3.2 : 1.1));
        const material = (effect.mesh as THREE.Mesh).material as THREE.MeshBasicMaterial;
        if (material && 'opacity' in material) material.opacity = (1 - t) * (effect.kind === 'explosion' ? 0.72 : 0.85);
        survivors.push(effect);
      } else {
        this.scene.remove(effect.mesh);
      }
    }
    this.effects = survivors;
  }

  render(game: Game, yaw: number, pitch: number, dt: number, garageMode: boolean): void {
    if (garageMode) {
      this.garageTime += dt;
      const focus = three(game.player.position);
      const angle = Math.sin(this.garageTime * 0.25) * 0.12;
      this.camera.position.set(focus.x + Math.sin(angle) * 0.8, focus.y + 0.65, focus.z + 4.8);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(focus.x - 3.05, focus.y + 0.55, focus.z);
    } else {
      const pose = game.computeCameraPose(yaw, pitch);
      this.camera.position.copy(three(pose.position));
      this.camera.up.copy(three(pose.up));
      tmpVec.copy(three(pose.position)).add(three(pose.forward));
      this.camera.lookAt(tmpVec);
    }
    this.updateBarrierVisuals(game, dt);
    this.updatePlayer(game, yaw, dt, garageMode);
    this.updateEnemies(game, dt);
    this.updateProjectiles(game);
    this.updateBeams(game);
    this.updateEffects(dt);
    this.renderer.render(this.scene, this.camera);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }
}
