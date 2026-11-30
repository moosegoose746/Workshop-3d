const finite = value => typeof value === 'number' && Number.isFinite(value);

/**
 * Area (square inches) of a circle or polygon sketch shape. Circle shapes use
 * [center, edgePoint]; polygon shapes use their outline points (x/z in inches).
 * Anything malformed contributes zero area rather than throwing, because this is
 * used for approximate estimates.
 */
const polygonAreaOf = points => {
  if (!Array.isArray(points) || points.length < 3) return 0;
  let twice = 0;
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length];
    twice += points[i].x * next.z - next.x * points[i].z;
  }
  return finite(twice) ? Math.abs(twice) / 2 : 0;
};

export function shapeArea(shape) {
  const points = shape?.points;
  if (!Array.isArray(points)) return 0;
  if (shape.type !== 'circle' && Array.isArray(shape.holes) && shape.holes.length) {
    const holes = shape.holes.reduce((sum, hole) => sum + polygonAreaOf(hole), 0);
    return Math.max(0, polygonAreaOf(points) - holes);
  }
  if (shape.type === 'circle') {
    if (points.length < 2) return 0;
    const radius = Math.hypot(points[1].x - points[0].x, points[1].z - points[0].z);
    return finite(radius) ? Math.PI * radius * radius : 0;
  }
  if (points.length < 3) return 0;
  let twice = 0;
  for (let i = 0; i < points.length; i += 1) {
    const next = points[(i + 1) % points.length];
    twice += points[i].x * next.z - next.x * points[i].z;
  }
  return finite(twice) ? Math.abs(twice) / 2 : 0;
}

/**
 * Net volume (cubic inches) added by ordered Push/Pull features: joins add
 * material, cuts remove it. A distance cut cannot remove more than the board
 * thickness. Overlap between features is not resolved, so this is approximate,
 * like the rest of the project summary.
 */
export function featureVolumeDelta({ thickness, sketchProfiles = [], features = [] }) {
  const profiles = new Map((sketchProfiles || []).map(profile => [profile.id, profile]));
  let delta = 0;
  for (const feature of features || []) {
    if (feature.box) {
      const { min, max } = feature.box;
      const volume = (max.x - min.x) * (max.y - min.y) * (max.z - min.z);
      if (finite(volume) && volume > 0) delta += feature.operation === 'join' ? volume : -volume;
      continue;
    }
    const area = (feature.profileIds || [])
      .reduce((sum, id) => sum + shapeArea(profiles.get(id)), 0);
    const requested = feature.extent === 'through-all' ? thickness : Number(feature.distance);
    if (!finite(requested) || requested <= 0) continue;
    if (feature.operation === 'join') delta += area * requested;
    else delta -= area * Math.min(requested, thickness);
  }
  return delta;
}
