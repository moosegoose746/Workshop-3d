/**
 * Editing finished sketch profiles: handles to drag, and the exact numbers (distance from the
 * board's left end and top edge, width, height, diameter) a person can type instead.
 *
 * All coordinates are board-local {x, z} inches (x along the length, z across the width).
 * Pure geometry: no DOM, no Three.js.
 */

const EPS = 1e-6;
const MIN_SIZE = 0.05;
const near = (a, b) => Math.abs(a - b) < EPS;

/** True for a four-point, axis-aligned rectangle in either winding. */
export function isAxisRect(points) {
  if (!Array.isArray(points) || points.length !== 4) return false;
  const [a, b, c, d] = points;
  const horizontalFirst = near(a.z, b.z) && near(b.x, c.x) && near(c.z, d.z) && near(d.x, a.x);
  const verticalFirst = near(a.x, b.x) && near(b.z, c.z) && near(c.x, d.x) && near(d.z, a.z);
  return horizontalFirst || verticalFirst;
}

export function profileKind(profile) {
  if (profile.type === 'circle') return 'circle';
  return isAxisRect(profile.points) ? 'rect' : 'polygon';
}

/** The draggable handles of a profile: [{ id, kind, x, z }]. */
export function profileHandles(profile) {
  const pts = profile.points;
  const kind = profileKind(profile);
  if (kind === 'circle') {
    return [{ id: 'center', kind: 'center', x: pts[0].x, z: pts[0].z }, { id: 'radius', kind: 'radius', x: pts[1].x, z: pts[1].z }];
  }
  const handles = pts.slice(0, 64).map((p, i) => ({ id: `v${i}`, kind: kind === 'rect' ? 'corner' : 'vertex', x: p.x, z: p.z }));
  if (kind === 'rect') {
    for (let i = 0; i < 4; i += 1) {
      const a = pts[i], b = pts[(i + 1) % 4];
      handles.push({ id: `e${i}`, kind: 'edge', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
    }
  }
  return handles;
}

/** New outline points after dragging one handle to `point`, or null when the result is degenerate. */
export function dragHandle(profile, handleId, point) {
  const pts = profile.points.map(p => ({ x: p.x, z: p.z }));
  const kind = profileKind(profile);
  if (kind === 'circle') {
    if (handleId === 'center') {
      const dx = point.x - pts[0].x, dz = point.z - pts[0].z;
      return pts.map(p => ({ x: p.x + dx, z: p.z + dz }));
    }
    if (Math.hypot(point.x - pts[0].x, point.z - pts[0].z) < MIN_SIZE / 2) return null;
    return [pts[0], { x: point.x, z: point.z }];
  }
  const index = Number(handleId.slice(1));
  if (!Number.isInteger(index) || index < 0 || index >= pts.length) return null;
  if (kind === 'polygon') {
    pts[index] = { x: point.x, z: point.z };
    return pts;
  }
  const old = profile.points;
  if (handleId[0] === 'v') {
    const opp = old[(index + 2) % 4], next = (index + 1) % 4, prev = (index + 3) % 4;
    const result = pts.map(p => ({ ...p }));
    result[index] = { x: point.x, z: point.z };
    result[next] = near(old[next].z, old[index].z) ? { x: opp.x, z: point.z } : { x: point.x, z: opp.z };
    result[prev] = near(old[prev].z, old[index].z) ? { x: opp.x, z: point.z } : { x: point.x, z: opp.z };
    return rectSizeOk(result) ? result : null;
  }
  const next = (index + 1) % 4;
  const horizontal = near(old[index].z, old[next].z);
  const result = pts.map(p => ({ ...p }));
  if (horizontal) { result[index].z = point.z; result[next].z = point.z; }
  else { result[index].x = point.x; result[next].x = point.x; }
  return rectSizeOk(result) ? result : null;
}

function rectSizeOk(points) {
  const xs = points.map(p => p.x), zs = points.map(p => p.z);
  return Math.max(...xs) - Math.min(...xs) >= MIN_SIZE && Math.max(...zs) - Math.min(...zs) >= MIN_SIZE;
}

/** Typed-value view of a rectangle: distance from the left end and top edge, width and height. */
export function rectFields(points, dims) {
  const xs = points.map(p => p.x), zs = points.map(p => p.z);
  const left = Math.min(...xs), top = Math.min(...zs);
  return { left: left + dims.x / 2, top: top + dims.z / 2, width: Math.max(...xs) - left, height: Math.max(...zs) - top };
}

/** Rebuilds a rectangle from typed fields, keeping the original corner order; null if it does not fit. */
export function applyRectFields(points, dims, fields) {
  const { left, top, width, height } = fields;
  if (![left, top, width, height].every(Number.isFinite) || width < MIN_SIZE || height < MIN_SIZE) return null;
  const minX = left - dims.x / 2, maxX = minX + width, minZ = top - dims.z / 2, maxZ = minZ + height;
  if (minX < -dims.x / 2 - EPS || maxX > dims.x / 2 + EPS || minZ < -dims.z / 2 - EPS || maxZ > dims.z / 2 + EPS) return null;
  const xs = points.map(p => p.x), zs = points.map(p => p.z), oMinX = Math.min(...xs), oMinZ = Math.min(...zs);
  return points.map(p => ({ x: near(p.x, oMinX) ? minX : maxX, z: near(p.z, oMinZ) ? minZ : maxZ }));
}

export function circleFields(profile, dims) {
  const c = profile.points[0], r = Math.hypot(profile.points[1].x - c.x, profile.points[1].z - c.z);
  return { left: c.x + dims.x / 2, top: c.z + dims.z / 2, diameter: r * 2 };
}

export function applyCircleFields(profile, dims, { left, top, diameter }) {
  if (![left, top, diameter].every(Number.isFinite) || diameter < MIN_SIZE) return null;
  const r = diameter / 2, cx = left - dims.x / 2, cz = top - dims.z / 2;
  if (cx - r < -dims.x / 2 - EPS || cx + r > dims.x / 2 + EPS || cz - r < -dims.z / 2 - EPS || cz + r > dims.z / 2 + EPS) return null;
  return [{ x: cx, z: cz }, { x: cx + r, z: cz }];
}
