import { Vec3, add, clamp, clone, dot, len, scale, sub, v3 } from './math';

export interface AABB {
  id: string;
  min: Vec3;
  max: Vec3;
  kind: string;
  sectorId?: string;
  barrierId?: string;
  visual?: boolean;
}

export interface RayHit {
  box: AABB;
  distance: number;
  point: Vec3;
  normal: Vec3;
}

const EPS = 1e-7;

export function makeBox(id: string, x1: number, y1: number, z1: number, x2: number, y2: number, z2: number, kind = 'structure', sectorId?: string): AABB {
  return {
    id,
    min: v3(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2)),
    max: v3(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2)),
    kind,
    sectorId,
  };
}

export function boxesOverlapPoint(box: AABB, point: Vec3, padding = 0): boolean {
  return point.x > box.min.x - padding && point.x < box.max.x + padding
    && point.y > box.min.y - padding && point.y < box.max.y + padding
    && point.z > box.min.z - padding && point.z < box.max.z + padding;
}

export function aabbOverlaps(center: Vec3, half: Vec3, box: AABB): boolean {
  return center.x + half.x > box.min.x && center.x - half.x < box.max.x
    && center.y + half.y > box.min.y && center.y - half.y < box.max.y
    && center.z + half.z > box.min.z && center.z - half.z < box.max.z;
}

export function raycastBox(origin: Vec3, dir: Vec3, maxDistance: number, box: AABB): RayHit | null {
  let tmin = 0;
  let tmax = maxDistance;
  let normal = v3();
  const axes: Array<'x' | 'y' | 'z'> = ['x', 'y', 'z'];
  for (const axis of axes) {
    const o = origin[axis];
    const d = dir[axis];
    const mn = box.min[axis];
    const mx = box.max[axis];
    if (Math.abs(d) < 1e-12) {
      if (o < mn || o > mx) return null;
      continue;
    }
    const inv = 1 / d;
    let t1 = (mn - o) * inv;
    let t2 = (mx - o) * inv;
    let sign = -Math.sign(d);
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) {
      tmin = t1;
      normal = v3();
      normal[axis] = sign;
    }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  if (tmin < EPS || tmin > maxDistance) return null;
  return { box, distance: tmin, point: add(origin, scale(dir, tmin)), normal };
}

export function raycastBoxes(origin: Vec3, dir: Vec3, maxDistance: number, boxes: Iterable<AABB>): RayHit | null {
  let best: RayHit | null = null;
  const l = len(dir);
  if (l <= 1e-12 || maxDistance <= 0) return null;
  const nd = scale(dir, 1 / l);
  const md = maxDistance;
  for (const box of boxes) {
    const hit = raycastBox(origin, nd, md, box);
    if (hit && (!best || hit.distance < best.distance)) best = hit;
  }
  return best;
}

export function segmentBlocked(start: Vec3, end: Vec3, boxes: Iterable<AABB>, padding = 0): boolean {
  const delta = sub(end, start);
  const distance = len(delta);
  if (distance <= 1e-9) return false;
  if (padding === 0) return raycastBoxes(start, delta, distance, boxes) !== null;
  // Conservative padding test: shrink the segment very slightly and test expanded boxes.
  const expanded: AABB[] = [];
  for (const b of boxes) {
    expanded.push({
      ...b,
      min: v3(b.min.x - padding, b.min.y - padding, b.min.z - padding),
      max: v3(b.max.x + padding, b.max.y + padding, b.max.z + padding),
    });
  }
  return raycastBoxes(start, delta, distance, expanded) !== null;
}

export interface MoveResult {
  position: Vec3;
  hitX: boolean;
  hitY: boolean;
  hitZ: boolean;
  hitCeiling: boolean;
  hitFloor: boolean;
  hitWall: boolean;
  hitBoxes: AABB[];
}

function overlapsOtherAxes(pos: Vec3, half: Vec3, box: AABB, axis: 'x' | 'y' | 'z'): boolean {
  const axes: Array<'x' | 'y' | 'z'> = ['x', 'y', 'z'];
  for (const a of axes) {
    if (a === axis) continue;
    if (pos[a] + half[a] <= box.min[a] + 1e-8 || pos[a] - half[a] >= box.max[a] - 1e-8) return false;
  }
  return true;
}

function sweepAxis(pos: Vec3, half: Vec3, boxes: AABB[], axis: 'x' | 'y' | 'z', amount: number): { pos: Vec3; hit: boolean; box?: AABB; negative: boolean } {
  const out = clone(pos);
  if (Math.abs(amount) < 1e-12) return { pos: out, hit: false, negative: false };
  const dir = Math.sign(amount);
  let allowed = Math.abs(amount);
  let hitBox: AABB | undefined;
  for (const box of boxes) {
    if (!overlapsOtherAxes(out, half, box, axis)) continue;
    let distanceToBoundary: number;
    if (dir > 0) distanceToBoundary = box.min[axis] - (out[axis] + half[axis]);
    else distanceToBoundary = out[axis] - half[axis] - box.max[axis];
    // A tiny negative value means a contact/rounding overlap, not a collision deeper into the solid.
    if (distanceToBoundary < -0.002) continue;
    const needed = Math.max(0, distanceToBoundary);
    if (needed < allowed) {
      allowed = needed;
      hitBox = box;
    }
  }
  out[axis] += dir * Math.max(0, allowed - (hitBox ? 0.0005 : 0));
  return { pos: out, hit: hitBox !== undefined, box: hitBox, negative: dir < 0 };
}

export function moveAABB(position: Vec3, half: Vec3, delta: Vec3, boxes: AABB[]): MoveResult {
  let pos = clone(position);
  const hitBoxes: AABB[] = [];
  let hitX = false;
  let hitY = false;
  let hitZ = false;
  let hitFloor = false;
  let hitCeiling = false;
  let hitWall = false;
  // Horizontal axes first, then vertical.  This preserves sliding along walls and
  // produces a reliable ground contact at the end of the step.
  const order: Array<'x' | 'z' | 'y'> = ['x', 'z', 'y'];
  for (const axis of order) {
    const res = sweepAxis(pos, half, boxes, axis, delta[axis]);
    pos = res.pos;
    if (res.hit) {
      if (axis === 'x') hitX = true;
      if (axis === 'y') hitY = true;
      if (axis === 'z') hitZ = true;
      if (axis === 'y') {
        if (res.negative) hitFloor = true;
        else hitCeiling = true;
      } else {
        hitWall = true;
      }
      if (res.box && !hitBoxes.includes(res.box)) hitBoxes.push(res.box);
    }
  }
  return { position: pos, hitX, hitY, hitZ, hitCeiling, hitFloor, hitWall, hitBoxes };
}

export function groundProbe(position: Vec3, half: Vec3, boxes: AABB[], distance = 0.08): boolean {
  const probe = clone(position);
  probe.y -= distance;
  for (const box of boxes) {
    if (aabbOverlaps(probe, half, box)) return true;
  }
  // Exact contact also counts as grounded.
  const bottom = position.y - half.y;
  for (const box of boxes) {
    const horizontal = position.x + half.x > box.min.x && position.x - half.x < box.max.x
      && position.z + half.z > box.min.z && position.z - half.z < box.max.z;
    if (horizontal && Math.abs(bottom - box.max.y) <= 0.015) return true;
  }
  return false;
}

/** Earliest intersection of a moving point/segment with a moving sphere over the same interval. */
export function sweptMovingSphereHit(
  pointStart: Vec3,
  pointEnd: Vec3,
  sphereCenterStart: Vec3,
  sphereVelocity: Vec3,
  radius: number,
): number | null {
  const dtVec = sub(pointEnd, pointStart);
  // The segment is parameterized over [0,1]; the target center moves by sphereVelocity*interval.
  // The caller encodes the interval by scaling sphereVelocity before calling this function.
  const rel0 = sub(pointStart, sphereCenterStart);
  const relV = sub(dtVec, sphereVelocity);
  const a = dot(relV, relV);
  const b = 2 * dot(rel0, relV);
  const c = dot(rel0, rel0) - radius * radius;
  if (c <= 0) return 0;
  if (Math.abs(a) < 1e-12) return null;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const q = Math.sqrt(disc);
  const roots = [(-b - q) / (2 * a), (-b + q) / (2 * a)].sort((x, y) => x - y);
  for (const t of roots) if (t >= 0 && t <= 1) return t;
  return null;
}

export function clampVecInsideBox(point: Vec3, box: AABB): Vec3 {
  return v3(
    clamp(point.x, box.min.x, box.max.x),
    clamp(point.y, box.min.y, box.max.y),
    clamp(point.z, box.min.z, box.max.z),
  );
}
