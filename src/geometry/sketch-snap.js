/**
 * Sketch inference ("snapping") for a board face. Pure 2D geometry in board-local {x, z} inches.
 *
 * References come from the board outline plus every sketch profile on the board, including
 * profiles already consumed by Push/Pull features (their outlines are the recesses and cuts
 * you can still see on the board). Snapping works in three tiers, like SketchUp's inference:
 *   1. points   - corners, endpoints, midpoints, circle centers and quadrants
 *   2. edges    - on-edge snapping along any reference outline
 *   3. alignment - lock X or Z to a reference point, reported with guide lines to draw
 */

const CIRCLE_SEGMENTS = 32;

/** Outline vertices and edge segments for a circle or polygon shape ({type, points}). */
function outlineOf(shape) {
  const pts = shape?.points;
  if (!Array.isArray(pts)) return null;
  if (shape.type === 'circle') {
    if (pts.length < 2) return null;
    const c = pts[0], r = Math.hypot(pts[1].x - c.x, pts[1].z - c.z);
    if (!(r > 0)) return null;
    const ring = Array.from({ length: CIRCLE_SEGMENTS }, (_, i) => {
      const a = i / CIRCLE_SEGMENTS * Math.PI * 2;
      return { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
    });
    const quadrants = [0, 1, 2, 3].map(q => ({ x: c.x + Math.cos(q * Math.PI / 2) * r, z: c.z + Math.sin(q * Math.PI / 2) * r }));
    return { ring, center: c, vertices: quadrants, midpoints: [] };
  }
  if (pts.length < 2) return null;
  const midpoints = [];
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    if (pts.length > 2 || i === 0) midpoints.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
  }
  return { ring: pts, center: null, vertices: pts, midpoints };
}

/**
 * @param {object} options
 * @param {{x:number,z:number}} options.dims Board length (x) and width (z).
 * @param {Array} [options.shapes] Sketch profiles / legacy cuts ({type, points, holes?}).
 * @param {string[]} [options.excludeIds] Profile ids to leave out (e.g. the one being moved).
 * @param {Array} [options.inProgress] Points of the line/arc currently being drawn.
 * @param {Array} [options.guides] Persistent guides (see guides.js): points and unbounded lines.
 */
export function buildReferences({ dims, shapes = [], excludeIds = [], inProgress = [], guides = [] }) {
  const hx = dims.x / 2, hz = dims.z / 2, points = [], segments = [], lines = [];
  const addPoint = (x, z, kind, priority = 1) => points.push({ x, z, kind, priority });
  addPoint(-hx, -hz, 'corner', 0); addPoint(hx, -hz, 'corner', 0);
  addPoint(hx, hz, 'corner', 0); addPoint(-hx, hz, 'corner', 0);
  addPoint(0, -hz, 'midpoint'); addPoint(hx, 0, 'midpoint'); addPoint(0, hz, 'midpoint'); addPoint(-hx, 0, 'midpoint');
  addPoint(0, 0, 'center', 2);
  const board = [{ x: -hx, z: -hz }, { x: hx, z: -hz }, { x: hx, z: hz }, { x: -hx, z: hz }];
  for (let i = 0; i < 4; i += 1) segments.push({ a: board[i], b: board[(i + 1) % 4] });

  const skip = new Set(excludeIds);
  for (const shape of shapes) {
    if (shape?.id && skip.has(shape.id)) continue;
    const outline = outlineOf(shape);
    if (!outline) continue;
    if (outline.center) addPoint(outline.center.x, outline.center.z, 'center', 2);
    outline.vertices.forEach(v => addPoint(v.x, v.z, 'endpoint', 0));
    outline.midpoints.forEach(m => addPoint(m.x, m.z, 'midpoint'));
    const ring = outline.ring;
    for (let i = 0; i < ring.length; i += 1) {
      if (shape.type !== 'circle' && ring.length === 2 && i === 1) break;
      segments.push({ a: ring[i], b: ring[(i + 1) % ring.length] });
    }
    for (const hole of shape.holes || []) {
      hole.forEach(v => addPoint(v.x, v.z, 'endpoint', 0));
      for (let i = 0; i < hole.length; i += 1) segments.push({ a: hole[i], b: hole[(i + 1) % hole.length] });
    }
  }
  inProgress.forEach(p => addPoint(p.x, p.z, 'endpoint', 0));
  for (let i = 1; i < inProgress.length; i += 1) {
    const a = inProgress[i - 1], b = inProgress[i];
    addPoint((a.x + b.x) / 2, (a.z + b.z) / 2, 'midpoint');
    segments.push({ a, b });
  }
  const unitLines = [];
  for (const guide of guides) {
    if (guide?.type === 'point') addPoint(guide.point.x, guide.point.z, 'guide', 0);
    else if (guide?.type === 'line') {
      const length = Math.hypot(guide.direction.x, guide.direction.z);
      if (length > 1e-9) unitLines.push({ point: guide.point, direction: { x: guide.direction.x / length, z: guide.direction.z / length } });
    }
  }
  lines.push(...unitLines);
  // Where guide lines cross outlines (or each other) is a point you can snap to.
  for (const line of unitLines) {
    for (const seg of segments) {
      const hit = intersectLineSegment(line, seg);
      if (hit) addPoint(hit.x, hit.z, 'intersection', 0);
    }
  }
  for (let i = 0; i < unitLines.length; i += 1) {
    for (let j = i + 1; j < unitLines.length; j += 1) {
      const hit = intersectLines(unitLines[i], unitLines[j]);
      if (hit) addPoint(hit.x, hit.z, 'intersection', 0);
    }
  }
  return { points, segments, lines };
}

function intersectLines(l1, l2) {
  const cross = l1.direction.x * l2.direction.z - l1.direction.z * l2.direction.x;
  if (Math.abs(cross) < 1e-9) return null;
  const dx = l2.point.x - l1.point.x, dz = l2.point.z - l1.point.z;
  const t = (dx * l2.direction.z - dz * l2.direction.x) / cross;
  return { x: l1.point.x + l1.direction.x * t, z: l1.point.z + l1.direction.z * t };
}

function intersectLineSegment(line, seg) {
  const sx = seg.b.x - seg.a.x, sz = seg.b.z - seg.a.z;
  const cross = line.direction.x * sz - line.direction.z * sx;
  if (Math.abs(cross) < 1e-9) return null;
  const dx = seg.a.x - line.point.x, dz = seg.a.z - line.point.z;
  const u = (dx * line.direction.z - dz * line.direction.x) / cross;
  if (u < -1e-9 || u > 1 + 1e-9) return null;
  return { x: seg.a.x + sx * u, z: seg.a.z + sz * u };
}

function nearestOnLine(p, line) {
  const t = (p.x - line.point.x) * line.direction.x + (p.z - line.point.z) * line.direction.z;
  const x = line.point.x + line.direction.x * t, z = line.point.z + line.direction.z * t;
  return { x, z, dist: Math.hypot(p.x - x, p.z - z) };
}

function nearestOnSegment(p, seg) {
  const dx = seg.b.x - seg.a.x, dz = seg.b.z - seg.a.z, len2 = dx * dx + dz * dz;
  if (!len2) return null;
  const t = Math.max(0, Math.min(1, ((p.x - seg.a.x) * dx + (p.z - seg.a.z) * dz) / len2));
  const x = seg.a.x + t * dx, z = seg.a.z + t * dz;
  return { x, z, dist: Math.hypot(p.x - x, p.z - z) };
}

const DEFAULT_LIMITS = { point: 0.22, edge: 0.12, align: 0.12 };

function bestPoint(p, refs, limit) {
  let best = null;
  for (const ref of refs.points) {
    const dist = Math.hypot(p.x - ref.x, p.z - ref.z);
    if (dist < limit && (!best || ref.priority < best.priority || (ref.priority === best.priority && dist < best.dist))) best = { ...ref, dist };
  }
  return best;
}

/** Nearest outline edge or guide line within limit. Guide lines win ties. The segment is reported
 *  so tools can build parallel guides from it. */
function bestEdge(p, refs, limit) {
  let best = null, bestDist = limit;
  for (const seg of refs.segments) {
    const hit = nearestOnSegment(p, seg);
    if (hit && hit.dist < bestDist) { bestDist = hit.dist; best = { ...hit, kind: 'edge', segment: { a: seg.a, b: seg.b } }; }
  }
  for (const line of refs.lines || []) {
    const hit = nearestOnLine(p, line);
    if (hit.dist <= bestDist) {
      bestDist = hit.dist;
      best = { ...hit, kind: 'guide', segment: { a: line.point, b: { x: line.point.x + line.direction.x, z: line.point.z + line.direction.z } } };
    }
  }
  return best;
}

/** Guide lines are drawn from the reference point to the snapped point. */
const guide = (axis, from, to) => ({ axis, from: { x: from.x, z: from.z }, to: { x: to.x, z: to.z } });

/**
 * Snaps one cursor point.
 * @returns {{point:{x:number,z:number}, kind:string|null, guides:object[]}}
 *   kind is 'corner' | 'endpoint' | 'midpoint' | 'center' | 'edge' | 'align' | null.
 */
export function findSnap(point, refs, limits = {}) {
  const lim = { ...DEFAULT_LIMITS, ...limits };
  const hit = bestPoint(point, refs, lim.point);
  if (hit) return { point: { x: hit.x, z: hit.z }, kind: hit.kind, guides: [] };
  const edge = bestEdge(point, refs, lim.edge);
  if (edge) return { point: { x: edge.x, z: edge.z }, kind: edge.kind, guides: [], segment: edge.segment };

  let alignX = null, alignZ = null;
  for (const ref of refs.points) {
    const dx = Math.abs(point.x - ref.x), dz = Math.abs(point.z - ref.z);
    if (dx < lim.align && (!alignX || dx < alignX.d)) alignX = { d: dx, ref };
    if (dz < lim.align && (!alignZ || dz < alignZ.d)) alignZ = { d: dz, ref };
  }
  if (!alignX && !alignZ) return { point, kind: null, guides: [] };
  const snapped = { x: alignX ? alignX.ref.x : point.x, z: alignZ ? alignZ.ref.z : point.z };
  const guides = [];
  if (alignX) guides.push(guide('x', alignX.ref, snapped));
  if (alignZ) guides.push(guide('z', alignZ.ref, snapped));
  return { point: snapped, kind: 'align', guides };
}

/**
 * Snaps a moving shape (its outline points). Returns the offset to apply, or null.
 * Tiers: point-to-point, then X/Z alignment of any moving point to a reference point, then edges.
 * @returns {{dx:number, dz:number, target:{x:number,z:number,kind:string,guides:object[]}}|null}
 */
/** A moving outline's own snap handles: its corners, the midpoint of each side, and its center. */
function snapHandles(points) {
  if (points.length < 3) return points;
  const handles = [...points];
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i], b = points[(i + 1) % points.length];
    handles.push({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 });
  }
  const xs = points.map(p => p.x), zs = points.map(p => p.z);
  handles.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2 });
  return handles;
}

export function findMovingSnap(movingPoints, refs, limits = {}) {
  const lim = { ...DEFAULT_LIMITS, point: 0.24, edge: 0.14, ...limits };
  const handles = snapHandles(movingPoints);
  let best = null, bestDist = lim.point;
  for (const p of handles) for (const ref of refs.points) {
    const dist = Math.hypot(ref.x - p.x, ref.z - p.z);
    if (dist < bestDist) { bestDist = dist; best = { dx: ref.x - p.x, dz: ref.z - p.z, target: { x: ref.x, z: ref.z, kind: ref.kind, guides: [] } }; }
  }
  if (best) return best;

  let alignX = null, alignZ = null;
  for (const p of handles) for (const ref of refs.points) {
    const dx = ref.x - p.x, dz = ref.z - p.z;
    if (Math.abs(dx) < lim.align && (!alignX || Math.abs(dx) < Math.abs(alignX.d))) alignX = { d: dx, ref, p };
    if (Math.abs(dz) < lim.align && (!alignZ || Math.abs(dz) < Math.abs(alignZ.d))) alignZ = { d: dz, ref, p };
  }
  if (alignX || alignZ) {
    const dx = alignX ? alignX.d : 0, dz = alignZ ? alignZ.d : 0, guides = [];
    if (alignX) guides.push(guide('x', alignX.ref, { x: alignX.p.x + dx, z: alignX.p.z + dz }));
    if (alignZ) guides.push(guide('z', alignZ.ref, { x: alignZ.p.x + dx, z: alignZ.p.z + dz }));
    const anchor = alignX || alignZ;
    return { dx, dz, target: { x: anchor.ref.x, z: anchor.ref.z, kind: 'align', guides } };
  }

  let edge = null, edgeDist = lim.edge;
  for (const p of movingPoints) {
    for (const seg of refs.segments) {
      const hit = nearestOnSegment(p, seg);
      if (hit && hit.dist < edgeDist) { edgeDist = hit.dist; edge = { dx: hit.x - p.x, dz: hit.z - p.z, target: { x: hit.x, z: hit.z, kind: 'edge', guides: [] } }; }
    }
    for (const line of refs.lines || []) {
      const hit = nearestOnLine(p, line);
      if (hit.dist <= edgeDist) { edgeDist = hit.dist; edge = { dx: hit.x - p.x, dz: hit.z - p.z, target: { x: hit.x, z: hit.z, kind: 'guide', guides: [] } }; }
    }
  }
  return edge;
}

/**
 * Distance from a shape's bounding box to each board edge, as seen from above in the app's
 * Top view: left/right are the board's A/B ends (-x/+x), top/bottom are -z/+z.
 */
export function edgeDistances(points, dims) {
  if (!points?.length) return null;
  const xs = points.map(p => p.x), zs = points.map(p => p.z);
  return {
    left: Math.min(...xs) + dims.x / 2,
    right: dims.x / 2 - Math.max(...xs),
    top: Math.min(...zs) + dims.z / 2,
    bottom: dims.z / 2 - Math.max(...zs)
  };
}

/** Straight-line measurement between two board-local points. */
export function measureBetween(a, b) {
  const dx = b.x - a.x, dz = b.z - a.z;
  return { dx, dz, distance: Math.hypot(dx, dz) };
}
