function vectorArray(value, size, label) {
  let result;
  if (Array.isArray(value)) result = value;
  else if (value && typeof value.toArray === 'function') result = value.toArray();
  else if (value && typeof value === 'object') {
    result = size === 4
      ? [value.x, value.y, value.z, value.w]
      : [value.x, value.y, value.z];
  }
  if (!Array.isArray(result) || result.length !== size ||
      result.some(number => typeof number !== 'number' || !Number.isFinite(number))) {
    throw new Error(`Cannot synchronize invalid ${label} values.`);
  }
  return [...result];
}

/**
 * Copies persistent dimensions and transforms from legacy renderer items into
 * their matching v2 Project Store components. Items without a registered v2
 * component ID are intentionally ignored (for example, legacy v1 imports).
 */
export function syncLegacyItemsToProject(store, items, reason = 'component:sync') {
  if (!store || typeof store.transact !== 'function') {
    throw new TypeError('A Project Store is required.');
  }
  if (!Array.isArray(items)) throw new TypeError('Items must be an array.');

  return store.transact(reason, project => {
    let synced = 0;
    for (const item of items) {
      if (!item || typeof item.id !== 'string' || !item.mesh) continue;
      const component = project.components.find(entry => entry.id === item.id);
      if (!component) continue;

      const dimensions = item.mesh.userData?.dims;
      if (!dimensions ||
          ![dimensions.x, dimensions.y, dimensions.z].every(value =>
            typeof value === 'number' && Number.isFinite(value) && value > 0)) {
        throw new Error(`Component ${item.id} has invalid dimensions.`);
      }

      component.dimensions = {
        length: dimensions.x,
        thickness: dimensions.y,
        width: dimensions.z
      };
      component.transform = {
        ...component.transform,
        position: vectorArray(item.mesh.position, 3, 'position'),
        quaternion: vectorArray(item.mesh.quaternion, 4, 'rotation')
      };
      synced += 1;
    }
    return synced;
  });
}
