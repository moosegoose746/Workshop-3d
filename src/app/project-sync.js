function vectorArray(value, size, label) {
  let result;
  if (Array.isArray(value)) result = value;
  else if (value && typeof value.toArray === 'function') result = value.toArray();
  else if (value && typeof value === 'object') {
    result = size === 4 ? [value.x, value.y, value.z, value.w] : [value.x, value.y, value.z];
  }
  if (!Array.isArray(result) || result.length !== size ||
      result.some(number => typeof number !== 'number' || !Number.isFinite(number))) {
    throw new Error(`Cannot synchronize invalid ${label} values.`);
  }
  return [...result];
}

function normalizeLayoutMarks(item, idFactory) {
  const marks = Array.isArray(item.layoutMarks) ? item.layoutMarks : [];
  const normalized = marks.map((source, index) => {
    const mark = typeof source === 'number' ? { distance: source, from: 'left' } : { ...source };
    if (!Number.isFinite(mark.distance) || mark.distance <= 0 ||
        !['left', 'right'].includes(mark.from || 'left')) {
      throw new Error(`Component ${item.id} has an invalid layout mark at index ${index}.`);
    }
    if (!mark.id) {
      if (typeof idFactory !== 'function') throw new Error('An idFactory is required when synchronizing new layout marks.');
      mark.id = idFactory();
    }
    const { id, distance, from = 'left', ...extensions } = mark;
    return {
      legacy: { ...mark, id, distance, from },
      record: { id, distance, from, ...(Object.keys(extensions).length ? { extensions } : {}) }
    };
  });
  return { legacy: normalized.map(entry => entry.legacy), records: normalized.map(entry => entry.record) };
}

/**
 * Synchronizes persistent legacy renderer state into matching v2 records.
 * Set removeMissing only when items is the complete live renderer item list.
 */
export function syncLegacyItemsToProject(
  store, items, reason = 'component:sync', { idFactory, removeMissing = false } = {}
) {
  if (!store || typeof store.transact !== 'function') throw new TypeError('A Project Store is required.');
  if (!Array.isArray(items)) throw new TypeError('Items must be an array.');

  const markUpdates = [];
  const result = store.transact(reason, project => {
    const groupIds = new Map();
    let synced = 0;

    for (const item of items) {
      if (!item || typeof item.id !== 'string' || !item.mesh) continue;
      const component = project.components.find(entry => entry.id === item.id);
      if (!component) continue;
      const dimensions = item.mesh.userData?.dims;
      if (!dimensions || ![dimensions.x, dimensions.y, dimensions.z].every(value =>
        typeof value === 'number' && Number.isFinite(value) && value > 0)) {
        throw new Error(`Component ${item.id} has invalid dimensions.`);
      }

      const material = project.materials.find(entry => entry.id === component.materialId);
      if (!material) throw new Error(`Component ${item.id} has no matching material.`);
      const color = item.mesh.material?.color?.getHex?.() ?? item.color ?? material.appearance.color;
      const density = Number(item.density ?? material.density.value);
      const species = String(item.species || material.name).trim();
      if (!Number.isFinite(density) || density <= 0 || !Number.isInteger(color) ||
          color < 0 || color > 0xffffff || !species) {
        throw new Error(`Component ${item.id} has invalid material data.`);
      }

      const cuts = item.cuts || {};
      const endCuts = { left: Number(cuts.left) || 0, right: Number(cuts.right) || 0 };
      const throughCuts = (item.sketchCuts || []).map(cut => ({
        type: cut.type, points: (cut.points || []).map(point => ({ x: point.x, z: point.z }))
      }));
      const sketchProfiles = item.sketchProfiles === undefined
        ? structuredClone(component.geometry.sketchProfiles || [])
        : structuredClone(item.sketchProfiles);
      const guides = item.guides === undefined
        ? structuredClone(component.geometry.guides || [])
        : structuredClone(item.guides);
      const features = item.features === undefined
        ? structuredClone(component.geometry.features || [])
        : structuredClone(item.features);
      const normalizedMarks = normalizeLayoutMarks(item, idFactory);
      const layoutMarks = normalizedMarks.records;
      markUpdates.push([item, normalizedMarks.legacy]);
      const face = item.layoutFace ? { axis: item.layoutFace.axis, sign: item.layoutFace.sign } : null;

      component.dimensions = { length: dimensions.x, thickness: dimensions.y, width: dimensions.z };
      component.transform = {
        ...component.transform,
        position: vectorArray(item.mesh.position, 3, 'position'),
        quaternion: vectorArray(item.mesh.quaternion, 4, 'rotation')
      };
      component.geometry = {
        endCuts, throughCuts,
        ...(item.sketchProfiles !== undefined || component.geometry.sketchProfiles !== undefined ? { sketchProfiles } : {}),
        ...(item.features !== undefined || component.geometry.features !== undefined ? { features } : {}),
        ...(item.guides !== undefined || component.geometry.guides !== undefined ? { guides } : {})
      };
      component.layout = {
        marks: layoutMarks, face, measuringFrom: item.layoutFrom === 'right' ? 'right' : 'left'
      };
      material.name = species;
      material.density = { value: density, unit: 'lb/ft3' };
      material.appearance = { color };

      const legacyGroupId = typeof item.groupId === 'string' && item.groupId ? item.groupId : null;
      if (!legacyGroupId) component.groupId = null;
      else {
        let groupId = groupIds.get(legacyGroupId);
        if (!groupId) {
          let group = project.groups.find(entry => entry.legacyId === legacyGroupId);
          if (!group) {
            if (typeof idFactory !== 'function') throw new Error('An idFactory is required when synchronizing new groups.');
            group = {
              id: idFactory(),
              name: /^G\d+$/.test(legacyGroupId) ? `Group ${legacyGroupId.slice(1)}` : legacyGroupId,
              parentId: null,
              legacyId: legacyGroupId
            };
            project.groups.push(group);
          }
          groupId = group.id;
          groupIds.set(legacyGroupId, groupId);
        }
        component.groupId = groupId;
      }
      synced += 1;
    }

    if (removeMissing) {
      const live = new Set(items.filter(item => typeof item?.id === 'string').map(item => item.id));
      project.components = project.components.filter(component => live.has(component.id));
      const usedMaterials = new Set(project.components.map(component => component.materialId));
      project.materials = project.materials.filter(material => usedMaterials.has(material.id));
    }
    const usedGroups = new Set(project.components.map(component => component.groupId).filter(Boolean));
    project.groups = project.groups.filter(group => usedGroups.has(group.id));
    return synced;
  });
  for (const [item, marks] of markUpdates) item.layoutMarks = marks;
  return result;
}
