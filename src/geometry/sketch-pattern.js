const isFiniteNumber = value => typeof value === 'number' && Number.isFinite(value);

function profileBounds(profile) {
  const points = profile?.points || [];
  if (profile?.type === 'circle' && points.length >= 2) {
    const [center, edge] = points;
    const radius = Math.hypot(edge.x - center.x, edge.z - center.z);
    return { minX: center.x - radius, maxX: center.x + radius, minZ: center.z - radius, maxZ: center.z + radius };
  }
  if (points.length < 3) throw new Error('A patterned profile needs at least three outline points.');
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

/**
 * Creates a one-direction sketch pattern. Quantity includes the source profiles.
 * Coordinates are in the board-local X/Z sketch plane.
 */
export function previewSketchPattern({
  profiles,
  axis,
  direction = 1,
  quantity,
  spacing,
  bounds,
  idFactory
} = {}) {
  if (!Array.isArray(profiles) || profiles.length === 0) throw new Error('Select at least one sketch profile.');
  if (!['x', 'z'].includes(axis)) throw new Error('Choose a valid pattern direction.');
  if (![1, -1].includes(direction)) throw new Error('Pattern direction must be forward or reversed.');
  if (!Number.isInteger(quantity) || quantity < 2 || quantity > 50) throw new Error('Quantity must be between 2 and 50.');
  if (!isFiniteNumber(spacing) || spacing <= 0) throw new Error('Spacing must be a positive number.');
  if (!bounds || !isFiniteNumber(bounds.length) || !isFiniteNumber(bounds.width) ||
      bounds.length <= 0 || bounds.width <= 0) throw new Error('Valid board dimensions are required.');
  if (typeof idFactory !== 'function') throw new Error('An ID factory is required for patterned profiles.');

  const sourceBounds = profiles.map(profileBounds);
  const halfLength = bounds.length / 2;
  const halfWidth = bounds.width / 2;
  const copies = [];

  for (let index = 1; index < quantity; index += 1) {
    const offset = direction * spacing * index;
    const dx = axis === 'x' ? offset : 0;
    const dz = axis === 'z' ? offset : 0;
    for (let profileIndex = 0; profileIndex < profiles.length; profileIndex += 1) {
      const source = profiles[profileIndex];
      const translatedBounds = {
        minX: sourceBounds[profileIndex].minX + dx,
        maxX: sourceBounds[profileIndex].maxX + dx,
        minZ: sourceBounds[profileIndex].minZ + dz,
        maxZ: sourceBounds[profileIndex].maxZ + dz
      };
      if (translatedBounds.minX < -halfLength + 0.015 || translatedBounds.maxX > halfLength - 0.015 ||
          translatedBounds.minZ < -halfWidth + 0.015 || translatedBounds.maxZ > halfWidth - 0.015) {
        throw new Error('Instance ' + (index + 1) + ' extends beyond the board edge.');
      }
      for (const existing of [...sourceBounds, ...copies.map(copy => copy.bounds)]) {
        if (overlaps(translatedBounds, existing)) {
          throw new Error('Pattern instances overlap. Increase spacing or choose another direction.');
        }
      }
      copies.push({
        bounds: translatedBounds,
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
  return copies.map(({ profile, instance, sourceIndex }) => ({ profile, instance, sourceIndex }));
}

  const sourceBounds = profiles.map(profileBounds);
  const halfLength = bounds.length / 2;
  const halfWidth = bounds.width / 2;
  const copies = [];
  let error = null;

  for (let index = 1; index < quantity; index += 1) {
    const offset = direction * spacing * index;
    const dx = axis === 'x' ? offset : 0;
    const dz = axis === 'z' ? offset : 0;
    for (let profileIndex = 0; profileIndex < profiles.length; profileIndex += 1) {
      const source = profiles[profileIndex];
      const translatedBounds = {
        minX: sourceBounds[profileIndex].minX + dx,
        maxX: sourceBounds[profileIndex].maxX + dx,
        minZ: sourceBounds[profileIndex].minZ + dz,
        maxZ: sourceBounds[profileIndex].maxZ + dz
      };
      if (!error && (translatedBounds.minX < -halfLength + 0.015 || translatedBounds.maxX > halfLength - 0.015 ||
          translatedBounds.minZ < -halfWidth + 0.015 || translatedBounds.maxZ > halfWidth - 0.015)) {
        error = 'Instance ' + (index + 1) + ' extends beyond the board edge.';
      }
      const previousCopies = copies.map(copy => copy.bounds);
      for (const existing of [...sourceBounds, ...previousCopies]) {
        if (!error && overlaps(translatedBounds, existing)) {
          error = 'Pattern instances overlap. Increase spacing or choose another direction.';
          break;
        }
      }
      copies.push({
        bounds: translatedBounds,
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
  return { copies: copies.map(({ profile, instance, sourceIndex }) => ({ profile, instance, sourceIndex, bounds: copies.find(copy => copy.profile.id === profile.id).bounds })), error };
}

export function createSketchPattern(options = {}) {
  const preview = previewSketchPattern(options);
  if (preview.error) throw new Error(preview.error);
  return preview.copies;
}
