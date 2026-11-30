import { isValidGuide } from '../geometry/guides.js';

const FORMAT = 'Workshop3D';
const SCHEMA_VERSION = 2;
const DEFAULT_COLOR = 0xb9824e;

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const finite = value => typeof value === 'number' && Number.isFinite(value);
const nonEmpty = value => typeof value === 'string' && value.trim().length > 0;

export function createProject({ idFactory, now = () => new Date().toISOString(), name = 'Untitled project' } = {}) {
  const makeId = requireIdFactory(idFactory);
  const timestamp = now();
  return {
    format: FORMAT,
    schemaVersion: SCHEMA_VERSION,
    metadata: {
      id: makeId(),
      name: String(name).trim() || 'Untitled project',
      createdAt: timestamp,
      updatedAt: timestamp
    },
    settings: {
      units: {
        length: 'in',
        materialDensity: 'lb/ft3'
      }
    },
    materials: [],
    components: [],
    groups: [],
    componentDefinitions: [],
    assemblies: []
  };
}

const isValidBox = box => isRecord(box) && ['min', 'max'].every(k => isRecord(box[k]) && ['x', 'y', 'z'].every(a => finite(box[k][a]))) && ['x', 'y', 'z'].every(a => box.max[a] > box.min[a]);

export function validateProject(project) {
  const errors = [];
  if (!isRecord(project) || project.format !== FORMAT || project.schemaVersion !== SCHEMA_VERSION) {
    return ['Unsupported or malformed Workshop 3D project document.'];
  }
  if (!isRecord(project.metadata) || !nonEmpty(project.metadata.id) ||
      !nonEmpty(project.metadata.name) || !validTimestamp(project.metadata.createdAt) ||
      !validTimestamp(project.metadata.updatedAt)) errors.push('Invalid project metadata.');
  if (!isRecord(project.settings) || !isRecord(project.settings.units) ||
      project.settings.units.length !== 'in' || project.settings.units.materialDensity !== 'lb/ft3') {
    errors.push('Unsupported or invalid project units.');
  }
  for (const field of ['materials', 'components', 'groups', 'componentDefinitions', 'assemblies']) {
    if (!Array.isArray(project[field])) errors.push(`Project ${field} must be an array.`);
  }
  if (errors.length) return errors;

  const ids = new Set();
  const addId = (id, label) => {
    if (!nonEmpty(id)) errors.push(`${label} is missing an ID.`);
    else if (ids.has(id)) errors.push(`Duplicate entity ID: ${id}`);
    else ids.add(id);
  };

  addId(project.metadata.id, 'Project');
  for (const material of project.materials) {
    if (!isRecord(material)) { errors.push('Invalid material record.'); continue; }
    addId(material.id, 'Material');
    if (!nonEmpty(material.name) || !isRecord(material.density) ||
        !finite(material.density.value) || material.density.value <= 0 ||
        material.density.unit !== 'lb/ft3' || !isRecord(material.appearance) ||
        !Number.isInteger(material.appearance.color) || material.appearance.color < 0 ||
        material.appearance.color > 0xffffff) errors.push(`Invalid material data: ${material.id || '(unknown)'}`);
  }

  for (const group of project.groups) {
    if (!isRecord(group)) { errors.push('Invalid group record.'); continue; }
    addId(group.id, 'Group');
    if (!nonEmpty(group.name) || (group.parentId !== null && typeof group.parentId !== 'string')) {
      errors.push(`Invalid group data: ${group.id || '(unknown)'}`);
    }
  }

  const materialIds = new Set(project.materials.map(x => x?.id).filter(nonEmpty));
  const groupIds = new Set(project.groups.map(x => x?.id).filter(nonEmpty));
  for (const group of project.groups) {
    if (group?.parentId && !groupIds.has(group.parentId)) errors.push(`Group parent not found: ${group.parentId}`);
    if (group?.parentId === group?.id) errors.push(`Group cannot parent itself: ${group.id}`);
    const visited = new Set([group?.id]);
    let parentId = group?.parentId;
    while (parentId && groupIds.has(parentId)) {
      if (visited.has(parentId)) {
        errors.push(`Group hierarchy contains a cycle: ${group.id}`);
        break;
      }
      visited.add(parentId);
      parentId = project.groups.find(item => item.id === parentId)?.parentId;
    }
  }

  for (const component of project.components) {
    if (!isRecord(component)) { errors.push('Invalid component record.'); continue; }
    addId(component.id, 'Component');
    if (component.type !== 'board' || !nonEmpty(component.name) ||
        !isRecord(component.stock) || !nonEmpty(component.stock.presetKey) ||
        !nonEmpty(component.stock.nominal)) errors.push(`Invalid component identity or stock: ${component.id || '(unknown)'}`);
    const d = component.dimensions;
    if (!isRecord(d) || !['length', 'thickness', 'width'].every(k => finite(d[k]) && d[k] > 0)) {
      errors.push(`Invalid component dimensions: ${component.id || '(unknown)'}`);
    }
    const t = component.transform;
    if (!isRecord(t) || !Array.isArray(t.position) || t.position.length !== 3 ||
        !Array.isArray(t.quaternion) || t.quaternion.length !== 4 ||
        ![...t.position, ...t.quaternion].every(finite)) {
      errors.push(`Invalid component transform: ${component.id || '(unknown)'}`);
    }
    if (!materialIds.has(component.materialId)) errors.push(`Component material not found: ${component.materialId}`);
    if (component.groupId !== null && !groupIds.has(component.groupId)) errors.push(`Component group not found: ${component.groupId}`);

    const geometry = component.geometry;
    if (!isRecord(geometry) || !isRecord(geometry.endCuts) ||
        !['left', 'right'].every(k => finite(geometry.endCuts[k]) && geometry.endCuts[k] >= 0 && geometry.endCuts[k] <= 60) ||
        !Array.isArray(geometry.throughCuts) ||
        (geometry.sketchProfiles !== undefined && !Array.isArray(geometry.sketchProfiles)) ||
        (geometry.features !== undefined && !Array.isArray(geometry.features)) ||
        (geometry.guides !== undefined && !Array.isArray(geometry.guides))) {
      errors.push(`Invalid component geometry: ${component.id || '(unknown)'}`);
    } else {
      for (const profile of geometry.sketchProfiles || []) {
        if (!isRecord(profile) || !nonEmpty(profile.id) || !['circle', 'polygon'].includes(profile.type) ||
            (profile.faceSign !== undefined && ![-1, 1].includes(profile.faceSign)) || !Array.isArray(profile.points)) {
          errors.push(`Invalid sketch profile on component: ${component.id}`);
          continue;
        }
        addId(profile.id, 'Sketch profile');
        const minPoints = profile.type === 'circle' ? 2 : 3;
        if (profile.points.length < minPoints || profile.points.some(p => !isRecord(p) || !finite(p.x) || !finite(p.z))) {
          errors.push(`Invalid sketch profile points on component: ${component.id}`);
        }
        if (profile.holes !== undefined && (!Array.isArray(profile.holes) || profile.holes.some(hole =>
          !Array.isArray(hole) || hole.length < 3 || hole.some(p => !isRecord(p) || !finite(p.x) || !finite(p.z))))) {
          errors.push(`Invalid sketch profile holes on component: ${component.id}`);
        }
      }
      for (const guide of geometry.guides || []) {
        if (!isValidGuide(guide)) {
          errors.push(`Invalid guide on component: ${component.id}`);
          continue;
        }
        addId(guide.id, 'Guide');
      }
      for (const feature of geometry.features || []) {
        if (!isRecord(feature) || !nonEmpty(feature.id) ||
            !['cut', 'join'].includes(feature.operation) ||
            !['distance', 'through-all'].includes(feature.extent) ||
            ![-1, 1].includes(feature.direction) ||
            !Array.isArray(feature.profileIds) || (feature.profileIds.length === 0 && !isValidBox(feature.box)) ||
            (feature.extent === 'distance' && (!finite(feature.distance) || feature.distance <= 0))) {
          errors.push(`Invalid modeling feature on component: ${component.id}`);
          continue;
        }
        addId(feature.id, 'Modeling feature');
        if (feature.profileIds.some(id => !(geometry.sketchProfiles || []).some(profile => profile?.id === id))) {
          errors.push(`Modeling feature references a missing sketch profile on component: ${component.id}`);
        }
      }
      for (const cut of geometry.throughCuts) {
        if (!isRecord(cut) || !['circle', 'polygon'].includes(cut.type) || !Array.isArray(cut.points)) {
          errors.push(`Invalid through-cut on component: ${component.id}`);
          continue;
        }
        const minPoints = cut.type === 'circle' ? 2 : 3;
        if (cut.points.length < minPoints || cut.points.some(p => !isRecord(p) || !finite(p.x) || !finite(p.z))) {
          errors.push(`Invalid through-cut points on component: ${component.id}`);
        }
      }
    }
    const layout = component.layout;
    if (!isRecord(layout) || !Array.isArray(layout.marks) ||
        !['left', 'right'].includes(layout.measuringFrom)) {
      errors.push(`Invalid component layout: ${component.id || '(unknown)'}`);
    } else {
      for (const mark of layout.marks) {
        if (!isRecord(mark) || !nonEmpty(mark.id) || !finite(mark.distance) ||
            !['left', 'right'].includes(mark.from)) errors.push(`Invalid layout mark on component: ${component.id}`);
        else addId(mark.id, 'Layout mark');
      }
      if (layout.face !== null && (!isRecord(layout.face) ||
          !['y', 'z'].includes(layout.face.axis) || ![-1, 1].includes(layout.face.sign))) {
        errors.push(`Invalid layout face on component: ${component.id}`);
      }
    }
  }

  for (const [field, label] of [['componentDefinitions', 'component definition'], ['assemblies', 'assembly']]) {
    for (const entry of project[field]) {
      if (!isRecord(entry)) errors.push(`Invalid ${label} record.`);
      else addId(entry.id, label);
    }
  }
  return errors;
}

export function assertValidProject(project) {
  const errors = validateProject(project);
  if (errors.length) throw new Error(errors.join(' '));
  return project;
}

export function serializeProject(project, space = 2) {
  assertValidProject(project);
  return JSON.stringify(project, null, space);
}

export function parseProject(jsonText) {
  const parsed = JSON.parse(jsonText);
  assertValidProject(parsed);
  return parsed;
}

export function createIdFactory() {
  return requireIdFactory();
}

function requireIdFactory(idFactory) {
  const factory = idFactory || (() => {
    if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
    throw new Error('A UUID-capable environment or injected ID factory is required.');
  });
  if (typeof factory !== 'function') throw new TypeError('idFactory must be a function.');
  return factory;
}

function validTimestamp(value) {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}
