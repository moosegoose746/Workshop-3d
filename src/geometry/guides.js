/**
 * Guides are persistent reference marks on a board face, in board-local {x, z} inches:
 *   { id, type: 'line',  point: {x, z}, direction: {x, z} }   an unbounded line
 *   { id, type: 'point', point: {x, z} }                       a marker point
 *   { id, type: 'dimension', point: a, b, offset, faceSign }   a pinned measurement from a to b,
 *                                                              drawn `offset` inches to the side
 * They never change the board's geometry; they only help position other work.
 */

const finite = v => typeof v === 'number' && Number.isFinite(v);
const isPoint = p => p && typeof p === 'object' && finite(p.x) && finite(p.z);

export function isValidGuide(guide) {
  if (!guide || typeof guide !== 'object' || typeof guide.id !== 'string' || !guide.id) return false;
  if (!isPoint(guide.point)) return false;
  if (guide.type === 'point') return true;
  if (guide.type === 'dimension') {
    return isPoint(guide.b) && finite(guide.offset) && [-1, 1].includes(guide.faceSign) &&
      Math.hypot(guide.b.x - guide.point.x, guide.b.z - guide.point.z) > 1e-9;
  }
  return guide.type === 'line' && isPoint(guide.direction) &&
    Math.hypot(guide.direction.x, guide.direction.z) > 1e-9;
}

/** Copies a guide with plain numbers and a unit-length direction. */
export function normalizeGuide(guide) {
  const point = { x: Number(guide.point.x), z: Number(guide.point.z) };
  if (guide.type === 'point') return { id: guide.id, type: 'point', point };
  if (guide.type === 'dimension') {
    return { id: guide.id, type: 'dimension', point, b: { x: Number(guide.b.x), z: Number(guide.b.z) }, offset: Number(guide.offset), faceSign: guide.faceSign };
  }
  const length = Math.hypot(guide.direction.x, guide.direction.z);
  return { id: guide.id, type: 'line', point, direction: { x: guide.direction.x / length, z: guide.direction.z / length } };
}

/** Unit normal of a segment, rotated a quarter turn from its direction (x, z) -> (-z, x). */
export function segmentNormal(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz) || 1;
  return { x: -dz / length, z: dx / length };
}

/** Signed distance of point p from the line through segment a-b (positive on the normal side). */
export function signedOffset(a, b, p) {
  const n = segmentNormal(a, b);
  return (p.x - a.x) * n.x + (p.z - a.z) * n.z;
}

/** The guide line parallel to segment a-b at a signed offset. */
export function parallelGuideLine(a, b, offset) {
  const n = segmentNormal(a, b), length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return {
    type: 'line',
    point: { x: a.x + n.x * offset, z: a.z + n.z * offset },
    direction: { x: (b.x - a.x) / length, z: (b.z - a.z) / length }
  };
}

/** Clips an unbounded line to the board face rectangle (+-hx, +-hz); returns [p, q] or null. */
export function clipLineToRect(point, direction, hx, hz) {
  let t0 = -Infinity, t1 = Infinity;
  for (const [origin, dir, half] of [[point.x, direction.x, hx], [point.z, direction.z, hz]]) {
    if (Math.abs(dir) < 1e-12) {
      if (Math.abs(origin) > half) return null;
    } else {
      const a = (-half - origin) / dir, b = (half - origin) / dir;
      t0 = Math.max(t0, Math.min(a, b));
      t1 = Math.min(t1, Math.max(a, b));
    }
  }
  if (!(t1 - t0 > 1e-9)) return null;
  return [
    { x: point.x + direction.x * t0, z: point.z + direction.z * t0 },
    { x: point.x + direction.x * t1, z: point.z + direction.z * t1 }
  ];
}
