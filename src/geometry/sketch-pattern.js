const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value);

function profileBounds(profile) {
  const points = profile?.points || [];
  if (profile?.type === 'circle' && points.length >= 2) {
    const [center, edge] = points;
    const radius = Math.hypot(edge.x - center.x, edge.z - center.z);
    return { minX: center.x - radius, maxX: center.x + radius, minZ: center.z - radius, maxZ: center.z + radius };
  }
  if (points.length < 3 || points.some(point => !isFiniteNumber(point.x) || !isFiniteNumber(point.z))) {
    throw new Error('A patterned profile needs at least three valid outline points.');
  }
  return {
    minX: Math.min(...points.map(point => point.x)),
    maxX: Math.max(...points.map(point => point.x)),
    minZ: Math.min(...points.map(point => point.z)),
    maxZ: Math.max(...points.map(point => point.z))
  };
}

function overlaps(a, b, tolerance = 0.01) {
  return a.minX < b.maxX - tolerance && a.maxX > b.minX + tolerance &&
    a.minZ < b.maxZ - tolerance && a.maxZ > b.minZ + tolerance;
}

function validateOptions({ profiles, axis, direction, quantity, spacing, bounds, idFactory }) {
  if (!Array.isArray(profiles) || profiles.length === 0) throw new Error('Select at least one sketch profile.');
  if (!['x', 'z'].includes(axis)) throw new Error('Choose a valid pattern direction.');
  if (![1, -1].includes(direction)) throw new Error('Pattern direction must be forward or reversed.');
  if (!Number.isInteger(quantity) || quantity < 2 || quantity > 50) throw new Error('Quantity must be between 2 and 50.');
  if (!isFiniteNumber(spacing) || spacing <= 0) throw new Error('Spacing must be a positive number.');
  if (!bounds || !isFiniteNumber(bounds.length) || !isFiniteNumber(bounds.width) ||
      bounds.length <= 0 || bounds.width <= 0) throw new Error('Valid board dimensions are required.');
  if (typeof idFactory !== 'function') throw new Error('An ID factory is required for patterned profiles.');
}

export function previewSketchPattern(options = {}) {
  const { profiles, axis, direction = 1, quantity, spacing, spacingMode = 'center', bounds, idFactory } = options;
  validateOptions({ profiles, axis, direction, quantity, spacing, bounds, idFactory });
  if (!['center', 'edge'].includes(spacingMode)) throw new Error('Choose center-to-center or edge-to-edge spacing.');
  const sourceBounds = profiles.map(profileBounds);
  const groupBounds = sourceBounds.reduce((group, box) => ({
    minX: Math.min(group.minX, box.minX), maxX: Math.max(group.maxX, box.maxX),
    minZ: Math.min(group.minZ, box.minZ), maxZ: Math.max(group.maxZ, box.maxZ)
  }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
  const groupSpan = axis === 'x' ? groupBounds.maxX - groupBounds.minX : groupBounds.maxZ - groupBounds.minZ;
  const step = spacingMode === 'edge' ? groupSpan + spacing : spacing;
  const halfLength = bounds.length / 2;
  const halfWidth = bounds.width / 2;
  const copies = [];
  let error = null;

  for (let index = 1; index < quantity; index += 1) {
    const offset = direction * step * index;
    const dx = axis === 'x' ? offset : 0;
    const dz = axis === 'z' ? offset : 0;
    for (let profileIndex = 0; profileIndex < profiles.length; profileIndex += 1) {
      const source = profiles[profileIndex];
      const box = {
        minX: sourceBounds[profileIndex].minX + dx,
        maxX: sourceBounds[profileIndex].maxX + dx,
        minZ: sourceBounds[profileIndex].minZ + dz,
        maxZ: sourceBounds[profileIndex].maxZ + dz
      };
      if (!error && (box.minX < -halfLength + 0.015 || box.maxX > halfLength - 0.015 ||
          box.minZ < -halfWidth + 0.015 || box.maxZ > halfWidth - 0.015)) {
        error = 'Instance ' + (index + 1) + ' extends beyond the board edge.';
      }
      for (const existing of [...sourceBounds, ...copies.map(copy => copy.bounds)]) {
        if (!error && overlaps(box, existing)) {
          error = 'Pattern instances overlap. Increase spacing or choose another direction.';
          break;
        }
      }
      copies.push({
        bounds: box,
        profile: {
          ...structuredClone(source),
          id: idFactory(),
          points: source.points.map(point => ({ x: point.x + dx, z: point.z + dz }))
        },
        instance: index + 1,
        sourceIndex: profileIndex
      });
    }
  }
  return { copies, error };
}

export function createSketchPattern(options = {}) {
  const preview = previewSketchPattern(options);
  if (preview.error) throw new Error(preview.error);
  return preview.copies.map(({ profile, instance, sourceIndex }) => ({ profile, instance, sourceIndex }));
}
