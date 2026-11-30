import polygonClipping from 'polygon-clipping';

/**
 * Sketch regions: closed sketch profiles (and the board face itself) divide a board face
 * into independent regions. Where profiles overlap, every distinct overlap is its own
 * region, and a profile drawn inside another leaves a region with a hole.
 *
 * All coordinates are the board-local {x, z} inches used by sketch profiles. This module
 * is pure geometry: no Three.js, no DOM, no project state.
 */

const MIN_AREA = 1e-6;
const CIRCLE_SEGMENTS = 64;

const toRing = points => {
  const ring = points.map(point => [point.x, point.z]);
  const first = ring[0], last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) ring.push([first[0], first[1]]);
  return ring;
};

/** Closed [[x, z], ...] outline of a circle or polygon sketch profile. */
export function profileToRing(profile, circleSegments = CIRCLE_SEGMENTS) {
  const points = profile?.points;
  if (!Array.isArray(points)) throw new Error('A sketch profile needs points.');
  if (profile.type === 'circle') {
    if (points.length < 2) throw new Error('A circle profile needs a center and an edge point.');
    const radius = Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z);
    if (!(radius > 0)) throw new Error('A circle profile needs a positive radius.');
    return toRing(Array.from({ length: circleSegments }, (_, i) => {
      const angle = i / circleSegments * Math.PI * 2;
      return { x: points[0].x + Math.cos(angle) * radius, z: points[0].z + Math.sin(angle) * radius };
    }));
  }
  if (points.length < 3) throw new Error('A closed sketch profile needs at least three points.');
  return toRing(points);
}

/** Closed rings for a profile: its outline first, then any holes (polygon profiles only). */
export function profileToRings(profile, circleSegments = CIRCLE_SEGMENTS) {
  const rings = [profileToRing(profile, circleSegments)];
  if (profile.type !== 'circle') {
    for (const hole of profile.holes || []) if (Array.isArray(hole) && hole.length >= 3) rings.push(toRing(hole));
  }
  return rings;
}

function ringArea(ring) {
  let twice = 0;
  for (let i = 0; i < ring.length - 1; i += 1) twice += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(twice) / 2;
}

const polygonArea = polygon => polygon.reduce((sum, ring, index) => sum + (index === 0 ? 1 : -1) * ringArea(ring), 0);
const geometryArea = geometry => geometry.reduce((sum, polygon) => sum + polygonArea(polygon), 0);

const toPoints = ring => ring.slice(0, -1).map(([x, z]) => ({ x, z }));

function boundsOf(ring) {
  const xs = ring.map(point => point[0]), zs = ring.map(point => point[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) };
}

function pointInRing(point, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > point.z) !== (zj > point.z) && point.x < (xj - xi) * (point.z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Splits a board face into regions.
 *
 * @param {object} options
 * @param {number} options.length  Board length (local X), inches.
 * @param {number} options.width   Board width (local Z), inches.
 * @param {Array}  options.profiles Closed sketch profiles ({id, type, points}) on this face.
 * @returns {Array<{key: string, profileIds: string[], outer: object[], holes: object[][],
 *   area: number, bounds: object}>} Regions in a deterministic order. A region lists the
 *   profiles that contain it (empty for the plain remaining face).
 */
export function computeFaceRegions({ length, width, profiles = [] } = {}) {
  if (!(length > 0) || !(width > 0)) throw new Error('Valid board face dimensions are required.');
  const halfX = length / 2, halfZ = width / 2;
  const face = [[[[-halfX, -halfZ], [halfX, -halfZ], [halfX, halfZ], [-halfX, halfZ], [-halfX, -halfZ]]]];
  let cells = [{ geometry: face, ids: [] }];

  for (const profile of profiles) {
    const shape = [profileToRings(profile)];
    const next = [];
    for (const cell of cells) {
      const inside = polygonClipping.intersection(cell.geometry, shape);
      const outside = polygonClipping.difference(cell.geometry, shape);
      if (geometryArea(inside) > MIN_AREA) next.push({ geometry: inside, ids: [...cell.ids, profile.id] });
      if (geometryArea(outside) > MIN_AREA) next.push({ geometry: outside, ids: cell.ids });
    }
    cells = next;
  }

  const found = [];
  for (const cell of cells) {
    for (const polygon of cell.geometry) {
      const area = polygonArea(polygon);
      if (area <= MIN_AREA) continue;
      const bounds = boundsOf(polygon[0]);
      found.push({
        signature: cell.ids.join('+'),
        profileIds: cell.ids,
        outer: toPoints(polygon[0]),
        holes: polygon.slice(1).map(toPoints),
        area,
        bounds
      });
    }
  }
  found.sort((a, b) => a.signature.localeCompare(b.signature) ||
    (a.bounds.minX + a.bounds.maxX) - (b.bounds.minX + b.bounds.maxX) ||
    (a.bounds.minZ + a.bounds.maxZ) - (b.bounds.minZ + b.bounds.maxZ));

  const counts = new Map();
  return found.map(({ signature, ...region }) => {
    const index = counts.get(signature) || 0;
    counts.set(signature, index + 1);
    return { key: `${signature || 'face'}#${index}`, ...region };
  });
}

/** The region containing a board-local point, or null when the point is outside every region. */
export function findRegionAt(regions, point) {
  for (const region of regions) {
    const outer = region.outer.map(({ x, z }) => [x, z]);
    if (!pointInRing(point, outer)) continue;
    if (region.holes.some(hole => pointInRing(point, hole.map(({ x, z }) => [x, z])))) continue;
    return region;
  }
  return null;
}

/**
 * Replaces the given profiles on one board face with one polygon profile per region
 * (regions covered by at least one profile; the bare face is not a profile). This is what
 * lets Push/Pull act on a single region while the other regions stay as sketch profiles.
 *
 * @returns {{ profiles: object[], targetId: string|null }} The new profiles (new ids from
 *   idFactory) and the id of the profile for the region with `targetKey`.
 */
export function splitProfilesIntoRegions({ length, width, profiles, faceSign, targetKey, idFactory }) {
  const regions = computeFaceRegions({ length, width, profiles });
  let targetId = null;
  const split = [];
  for (const region of regions) {
    if (!region.profileIds.length) continue;
    const id = idFactory();
    if (region.key === targetKey) targetId = id;
    split.push({
      id, type: 'polygon', faceSign,
      points: region.outer.map(({ x, z }) => ({ x, z })),
      ...(region.holes.length ? { holes: region.holes.map(hole => hole.map(({ x, z }) => ({ x, z }))) } : {})
    });
  }
  return { profiles: split, targetId };
}
