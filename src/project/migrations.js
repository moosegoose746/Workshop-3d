import { assertValidProject } from './project-model.js';
import { isValidGuide, normalizeGuide } from '../geometry/guides.js';

const FORMAT = 'Workshop3D';
const DEFAULT_COLOR = 0xb9824e;
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const finiteNumber = value => Number.isFinite(Number(value));

export function migrateV1ToV2(source, { idFactory, now = () => new Date().toISOString() } = {}) {
  if (!isRecord(source) || source.format !== FORMAT || source.version !== 1 ||
      !Array.isArray(source.components)) {
    throw new Error('Expected a Workshop 3D version 1 project.');
  }
  if (typeof idFactory !== 'function') throw new TypeError('migrateV1ToV2 requires an injected idFactory.');
  const timestamp = now();
  const projectId = idFactory();
  const groupIds = new Map();
  const groups = [];
  const projectMaterials = [];

  const components = source.components.map((legacy, index) => {
    validateV1Component(legacy, index);
    const componentId = idFactory();
    const materialId = idFactory();
    const presetKey = legacy.key || 'custom';
    const nominal = legacy.nominal || 'Custom';
    const species = legacy.species || 'Custom';
    const density = Number(legacy.density) || 30;
    const color = Number.isFinite(Number(legacy.color)) ? Number(legacy.color) : DEFAULT_COLOR;
    const legacyGroup = typeof legacy.groupId === 'string' && /^G\d+$/.test(legacy.groupId)
      ? legacy.groupId
      : null;

    let groupId = null;
    if (legacyGroup) {
      if (!groupIds.has(legacyGroup)) {
        const id = idFactory();
        groupIds.set(legacyGroup, id);
        groups.push({
          id,
          name: `Group ${Number(legacyGroup.slice(1))}`,
          parentId: null,
          legacyId: legacyGroup
        });
      }
      groupId = groupIds.get(legacyGroup);
    }

    const marks = (Array.isArray(legacy.layoutMarks) ? legacy.layoutMarks : []).map(mark => {
      if (typeof mark === 'number') {
        return { id: idFactory(), distance: mark, from: 'left' };
      }
      const record = isRecord(mark) ? mark : {};
      const { distance, from, ...extensions } = record;
      return {
        id: idFactory(),
        distance: Number(distance),
        from: from === 'right' ? 'right' : 'left',
        ...(Object.keys(extensions).length ? { extensions: structuredClone(extensions) } : {})
      };
    });

    const cuts = legacy.cuts || {};
    const layoutFace = legacy.layoutFace && ['y', 'z'].includes(legacy.layoutFace.axis)
      ? { axis: legacy.layoutFace.axis, sign: legacy.layoutFace.sign === -1 ? -1 : 1 }
      : null;
    const component = {
      id: componentId,
      type: 'board',
      name: `${nominal} ${index + 1}`,
      stock: { presetKey, nominal },
      dimensions: {
        length: Number(legacy.len),
        thickness: Number(legacy.thick),
        width: Number(legacy.width)
      },
      transform: {
        position: legacy.position.map(Number),
        quaternion: legacy.quaternion.map(Number)
      },
      materialId,
      geometry: {
        endCuts: {
          left: Number(cuts.left) || 0,
          right: Number(cuts.right) || 0
        },
        throughCuts: (Array.isArray(legacy.sketchCuts) ? legacy.sketchCuts : []).map(cut => ({
          type: cut.type,
          points: (Array.isArray(cut.points) ? cut.points : []).map(point => ({
            x: Number(point.x),
            z: Number(point.z)
          }))
        })),
        sketchProfiles: (Array.isArray(legacy.sketchProfiles) ? legacy.sketchProfiles : []).map(profile => ({
          id: profile.id,
          type: profile.type,
          ...(profile.faceSign === undefined ? {} : { faceSign: profile.faceSign }),
          points: profile.points.map(point => ({ x: Number(point.x), z: Number(point.z) })),
          ...(Array.isArray(profile.holes) && profile.holes.length
            ? { holes: profile.holes.map(hole => hole.map(point => ({ x: Number(point.x), z: Number(point.z) }))) }
            : {})
        })),
        features: structuredClone(Array.isArray(legacy.features) ? legacy.features : []),
        ...(Array.isArray(legacy.guides) && legacy.guides.length ? { guides: legacy.guides.map(normalizeGuide) } : {})
      },
      layout: {
        marks,
        face: layoutFace,
        measuringFrom: legacy.layoutFrom === 'right' ? 'right' : 'left'
      },
      groupId
    };

    projectMaterials.push({
      id: materialId,
      name: species,
      density: { value: density, unit: 'lb/ft3' },
      appearance: { color }
    });
    return component;
  });

  return finalizeMigration(source, {
    projectId, timestamp, components, groups, materials: projectMaterials
  });
}

function finalizeMigration(source, { projectId, timestamp, components, groups, materials }) {
  const project = {
    format: FORMAT,
    schemaVersion: 2,
    metadata: {
      id: projectId,
      name: String(source.name || 'Untitled project').slice(0, 80),
      createdAt: timestamp,
      updatedAt: timestamp
    },
    settings: {
      units: { length: 'in', materialDensity: 'lb/ft3' }
    },
    materials,
    components,
    groups,
    componentDefinitions: [],
    assemblies: []
  };
  assertValidProject(project);
  return project;
}

function validateV1Component(component, index) {
  if (!isRecord(component) ||
      !Array.isArray(component.position) || component.position.length !== 3 ||
      !Array.isArray(component.quaternion) || component.quaternion.length !== 4 ||
      ![component.len, component.thick, component.width, component.density]
        .every(value => finiteNumber(value) && Number(value) > 0) ||
      ![...component.position, ...component.quaternion].every(finiteNumber)) {
    throw new Error(`Version 1 component ${index + 1} has invalid dimensions or placement.`);
  }
  const cuts = component.cuts || {};
  if (![cuts.left ?? 0, cuts.right ?? 0]
    .every(value => finiteNumber(value) && Number(value) >= 0 && Number(value) <= 60)) {
    throw new Error(`Version 1 component ${index + 1} has an invalid end-cut angle.`);
  }
  const sketchCuts = component.sketchCuts ?? [];
  if (!Array.isArray(sketchCuts) || sketchCuts.some(cut =>
    !isRecord(cut) || !['circle', 'polygon'].includes(cut.type) || !Array.isArray(cut.points) ||
    cut.points.some(point => !isRecord(point) || !finiteNumber(point.x) || !finiteNumber(point.z)) ||
    cut.points.length < (cut.type === 'circle' ? 2 : 3))) {
    throw new Error(`Version 1 component ${index + 1} has invalid sketch cuts.`);
  }
  const profiles = component.sketchProfiles ?? [];
  if (!Array.isArray(profiles) || profiles.some(profile =>
    !isRecord(profile) || typeof profile.id !== 'string' || !profile.id ||
    !['circle', 'polygon'].includes(profile.type) ||
    (profile.faceSign !== undefined && ![-1, 1].includes(profile.faceSign)) ||
    !Array.isArray(profile.points) || profile.points.length < (profile.type === 'circle' ? 2 : 3) ||
    profile.points.some(point => !isRecord(point) || !finiteNumber(point.x) || !finiteNumber(point.z)) ||
    (profile.holes !== undefined && (!Array.isArray(profile.holes) || profile.holes.some(hole =>
      !Array.isArray(hole) || hole.length < 3 ||
      hole.some(point => !isRecord(point) || !finiteNumber(point.x) || !finiteNumber(point.z))))))) {
    throw new Error(`Version 1 component ${index + 1} has invalid sketch profiles.`);
  }
  if (component.guides !== undefined && (!Array.isArray(component.guides) || component.guides.some(guide => !isValidGuide(guide)))) {
    throw new Error(`Version 1 component ${index + 1} has invalid guides.`);
  }
  const features = component.features ?? [];
  if (!Array.isArray(features) || features.some(feature =>
    !isRecord(feature) || typeof feature.id !== 'string' || !feature.id ||
    !['cut', 'join'].includes(feature.operation) || !['distance', 'through-all'].includes(feature.extent) ||
    ![-1, 1].includes(feature.direction) || !Array.isArray(feature.profileIds) || !feature.profileIds.length ||
    feature.profileIds.some(id => !profiles.some(profile => profile.id === id)) ||
    (feature.extent === 'distance' && (!finiteNumber(feature.distance) || Number(feature.distance) <= 0)))) {
    throw new Error(`Version 1 component ${index + 1} has invalid Push/Pull features.`);
  }
  const marks = component.layoutMarks ?? [];
  if (!Array.isArray(marks) || marks.some(mark =>
    typeof mark !== 'number' && (!isRecord(mark) || !finiteNumber(mark.distance)))) {
    throw new Error(`Version 1 component ${index + 1} has invalid layout marks.`);
  }
}
