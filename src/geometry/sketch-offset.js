/**
 * Offsetting a sketch outline by a distance (positive = outward, negative = inward), as used for
 * margins, rabbets and dado walls. Polygons use mitered corners; circles just change radius.
 * Pure geometry in board-local {x, z} inches.
 */

const EPS = 1e-9;

export function signedArea(points) {
  let twice = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i], b = points[(i + 1) % points.length];
    twice += a.x * b.z - b.x * a.z;
  }
  return twice / 2;
}

function segmentsCross(p1, p2, p3, p4) {
  const d = (a, b, c) => (b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}

export function selfIntersects(points) {
  const n = points.length;
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsCross(points[i], points[(i + 1) % n], points[j], points[(j + 1) % n])) return true;
    }
  }
  return false;
}

/**
 * @returns {{type:'circle'|'polygon', points:object[]}|null} The offset outline, or null when the
 *   distance collapses or tangles the shape (or the profile has holes, which are not offset).
 */
export function offsetProfile(profile, distance) {
  if (!Number.isFinite(distance) || Math.abs(distance) < EPS) return null;
  if (profile.type === 'circle') {
    const c = profile.points[0], r = Math.hypot(profile.points[1].x - c.x, profile.points[1].z - c.z) + distance;
    if (r < 0.025) return null;
    return { type: 'circle', points: [{ x: c.x, z: c.z }, { x: c.x + r, z: c.z }] };
  }
  if (profile.holes?.length) return null;
  const pts = profile.points, n = pts.length;
  if (n < 3) return null;
  const area = signedArea(pts), orientation = area >= 0 ? 1 : -1;
  const normals = pts.map((a, i) => {
    const b = pts[(i + 1) % n], dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    if (len < EPS) return null;
    return orientation > 0 ? { x: dz / len, z: -dx / len } : { x: -dz / len, z: dx / len };
  });
  if (normals.some(v => !v)) return null;
  const result = pts.map((p, i) => {
    const n1 = normals[(i + n - 1) % n], n2 = normals[i], denom = 1 + n1.x * n2.x + n1.z * n2.z;
    if (denom < 0.05) return null;
    return { x: p.x + (n1.x + n2.x) / denom * distance, z: p.z + (n1.z + n2.z) / denom * distance };
  });
  if (result.some(v => !v)) return null;
  // Every side must keep pointing the same way; a side that flipped means the shape collapsed past itself.
  for (let i = 0; i < n; i += 1) {
    const j = (i + 1) % n;
    const ox = pts[j].x - pts[i].x, oz = pts[j].z - pts[i].z, nx = result[j].x - result[i].x, nz = result[j].z - result[i].z;
    if (ox * nx + oz * nz <= 0) return null;
  }
  const next = signedArea(result);
  if (Math.sign(next) !== Math.sign(area) || Math.abs(next) < 1e-4 || selfIntersects(result)) return null;
  return { type: 'polygon', points: result };
}

/** Signed distance from a point to a profile's outline: negative inside, positive outside. */
export function signedDistanceToProfile(profile, point) {
  if (profile.type === 'circle') {
    const c = profile.points[0], r = Math.hypot(profile.points[1].x - c.x, profile.points[1].z - c.z);
    return Math.hypot(point.x - c.x, point.z - c.z) - r;
  }
  const pts = profile.points, n = pts.length;
  let best = Infinity, inside = false;
  for (let i = 0, j = n - 1; i < n; j = i, i += 1) {
    const a = pts[j], b = pts[i], dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / len2));
    best = Math.min(best, Math.hypot(point.x - (a.x + dx * t), point.z - (a.z + dz * t)));
    if ((b.z > point.z) !== (a.z > point.z) && point.x < (a.x - b.x) * (point.z - b.z) / (a.z - b.z) + b.x) inside = !inside;
  }
  return inside ? -best : best;
}
