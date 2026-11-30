export function createBoardRecords({
  idFactory,
  name,
  presetKey,
  nominal,
  dimensions,
  position,
  species,
  density,
  color = 0xb9824e
} = {}) {
  if (typeof idFactory !== 'function') throw new TypeError('createBoardRecords requires an idFactory.');
  const requiredNumbers = [
    dimensions?.length, dimensions?.thickness, dimensions?.width,
    ...(position || []), density, color
  ];
  if (!Array.isArray(position) || position.length !== 3 ||
      requiredNumbers.some(value => !Number.isFinite(value)) ||
      [dimensions?.length, dimensions?.thickness, dimensions?.width].some(value => value <= 0) ||
      density <= 0 || !Number.isInteger(color) || color < 0 || color > 0xffffff) {
    throw new Error('Board dimensions, placement, material density, or color are invalid.');
  }
  if (typeof species !== 'string' || !species.trim() ||
      typeof presetKey !== 'string' || !presetKey.trim() ||
      typeof nominal !== 'string' || !nominal.trim()) {
    throw new Error('Board stock and material names are required.');
  }

  const materialId = idFactory();
  const component = {
    id: idFactory(),
    type: 'board',
    name: String(name || nominal).trim() || nominal,
    stock: { presetKey, nominal },
    dimensions: {
      length: dimensions.length,
      thickness: dimensions.thickness,
      width: dimensions.width
    },
    transform: {
      position: [...position],
      quaternion: [0, 0, 0, 1]
    },
    materialId,
    geometry: {
      endCuts: { left: 0, right: 0 },
      throughCuts: [],
      sketchProfiles: [],
      features: []
    },
    layout: {
      marks: [],
      face: null,
      measuringFrom: 'left'
    },
    groupId: null
  };
  const material = {
    id: materialId,
    name: species.trim(),
    density: { value: density, unit: 'lb/ft3' },
    appearance: { color }
  };
  return { component, material };
}

export function projectComponentToLegacyItem(component, material) {
  if (!component || component.type !== 'board' || !material ||
      material.id !== component.materialId) {
    throw new Error('A board component and its matching material are required.');
  }
  const dimensions = component.dimensions;
  const cuts = component.geometry?.endCuts || {};
  const layout = component.layout || {};
  return {
    id: component.id,
    name: component.name,
    key: component.stock.presetKey,
    nominal: component.stock.nominal,
    len: dimensions.length,
    thick: dimensions.thickness,
    width: dimensions.width,
    species: material.name,
    density: material.density.value,
    color: material.appearance.color,
    cuts: { left: cuts.left || 0, right: cuts.right || 0 },
    sketchCuts: (component.geometry?.throughCuts || []).map(cut => ({
      type: cut.type,
      points: cut.points.map(point => ({ x: point.x, z: point.z }))
    })),
    sketchProfiles: structuredClone(component.geometry?.sketchProfiles || []),
    features: structuredClone(component.geometry?.features || []),
    guides: structuredClone(component.geometry?.guides || []),
    position: [...component.transform.position],
    quaternion: [...component.transform.quaternion],
    layoutMarks: (layout.marks || []).map(mark => ({
      ...(mark.extensions || {}),
      id: mark.id,
      distance: mark.distance,
      from: mark.from
    })),
    layoutFace: layout.face ? { ...layout.face } : null,
    layoutFrom: layout.measuringFrom || 'left',
    groupId: component.groupId || null
  };
}
