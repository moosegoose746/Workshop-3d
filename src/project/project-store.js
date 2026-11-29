import { assertValidProject } from './project-model.js';

const clone = value => structuredClone(value);
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function createProjectStore({
  project,
  idFactory,
  now = () => new Date().toISOString(),
  historyLimit = 60,
  onChange = null
} = {}) {
  if (typeof idFactory !== 'function') throw new TypeError('createProjectStore requires an idFactory.');
  if (!Number.isInteger(historyLimit) || historyLimit < 1) throw new RangeError('historyLimit must be a positive integer.');
  let current = clone(assertValidProject(project));
  let undoStack = [];
  let redoStack = [];
  const listeners = new Set();
  if (typeof onChange === 'function') listeners.add(onChange);

  const notify = (reason) => {
    const snapshot = getProject();
    for (const listener of listeners) listener(snapshot, { reason, canUndo: canUndo(), canRedo: canRedo() });
  };
  const timestamp = () => {
    const value = now();
    if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) {
      throw new Error('now() must return a valid ISO-8601 timestamp.');
    }
    return value;
  };
  const record = (next, reason) => {
    assertValidProject(next);
    const updatedAt = timestamp();
    undoStack.push(clone(current));
    if (undoStack.length > historyLimit) undoStack.shift();
    current = next;
    redoStack = [];
    current.metadata.updatedAt = updatedAt;
    notify(reason);
    return getProject();
  };
  const mutate = (reason, operation) => {
    const draft = clone(current);
    const result = operation(draft);
    if (result === false) return false;
    record(draft, reason);
    return result === undefined ? getProject() : result;
  };
  const findComponent = (draft, id) => {
    const item = draft.components.find(component => component.id === id);
    if (!item) throw new Error(`Component not found: ${id}`);
    return item;
  };
  const findMaterial = (draft, id) => {
    const item = draft.materials.find(material => material.id === id);
    if (!item) throw new Error(`Material not found: ${id}`);
    return item;
  };
  const canUndo = () => undoStack.length > 0;
  const canRedo = () => redoStack.length > 0;

  return Object.freeze({
    getProject,
    subscribe,
    addComponent,
    updateComponent,
    removeComponent,
    duplicateComponent,
    addMaterial,
    updateMaterial,
    removeMaterial,
    createGroup,
    groupComponents,
    ungroupComponents,
    renameGroup,
    removeGroup,
    replaceProject,
    transact,
    undo,
    redo,
    canUndo,
    canRedo,
    clearHistory
  });

  function getProject() {
    return clone(current);
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('Listener must be a function.');
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  function addComponent(component) {
    if (!isRecord(component)) throw new TypeError('Component data must be an object.');
    const value = clone(component);
    value.id ||= idFactory();
    return mutate('component:add', draft => {
      if (draft.components.some(item => item.id === value.id)) throw new Error(`Component ID already exists: ${value.id}`);
      draft.components.push(value);
      return value.id;
    });
  }

  function updateComponent(id, patch) {
    if (!isRecord(patch)) throw new TypeError('Component patch must be an object.');
    return mutate('component:update', draft => {
      const item = findComponent(draft, id);
      const next = mergeRecords(item, patch);
      Object.assign(item, next, { id: item.id });
    });
  }

  function removeComponent(id) {
    return mutate('component:remove', draft => {
      const index = draft.components.findIndex(item => item.id === id);
      if (index < 0) return false;
      draft.components.splice(index, 1);
      removeEmptyGroups(draft);
    });
  }

  function duplicateComponent(id, { offset = [2, 0, 2], name } = {}) {
    if (!Array.isArray(offset) || offset.length !== 3 || offset.some(value => !Number.isFinite(value))) {
      throw new TypeError('Duplicate offset must contain three finite numbers.');
    }
    return mutate('component:duplicate', draft => {
      const source = findComponent(draft, id);
      const copy = clone(source);
      copy.id = idFactory();
      copy.name = name || `${source.name} copy`;
      copy.transform.position = copy.transform.position.map((value, index) => value + offset[index]);
      draft.components.push(copy);
      return copy.id;
    });
  }

  function addMaterial(material) {
    if (!isRecord(material)) throw new TypeError('Material data must be an object.');
    const value = clone(material);
    value.id ||= idFactory();
    return mutate('material:add', draft => {
      if (draft.materials.some(item => item.id === value.id)) throw new Error(`Material ID already exists: ${value.id}`);
      draft.materials.push(value);
      return value.id;
    });
  }

  function updateMaterial(id, patch) {
    if (!isRecord(patch)) throw new TypeError('Material patch must be an object.');
    return mutate('material:update', draft => {
      const item = findMaterial(draft, id);
      Object.assign(item, mergeRecords(item, patch), { id: item.id });
    });
  }

  function removeMaterial(id) {
    return mutate('material:remove', draft => {
      if (draft.components.some(component => component.materialId === id)) {
        throw new Error('Cannot remove a material while components still reference it.');
      }
      const index = draft.materials.findIndex(material => material.id === id);
      if (index < 0) return false;
      draft.materials.splice(index, 1);
    });
  }

  function createGroup({ name = 'Group', parentId = null } = {}) {
    return mutate('group:create', draft => {
      if (parentId !== null && !draft.groups.some(group => group.id === parentId)) {
        throw new Error(`Parent group not found: ${parentId}`);
      }
      const id = idFactory();
      draft.groups.push({ id, name: String(name).trim() || 'Group', parentId, legacyId: null });
      return id;
    });
  }

  function groupComponents(componentIds, { name = 'Group', parentId = null } = {}) {
    const uniqueIds = [...new Set(componentIds || [])];
    if (uniqueIds.length === 0) throw new Error('Select at least one component to group.');
    return mutate('components:group', draft => {
      if (parentId !== null && !draft.groups.some(group => group.id === parentId)) {
        throw new Error(`Parent group not found: ${parentId}`);
      }
      for (const id of uniqueIds) findComponent(draft, id);
      const id = idFactory();
      draft.groups.push({ id, name: String(name).trim() || 'Group', parentId, legacyId: null });
      for (const componentId of uniqueIds) findComponent(draft, componentId).groupId = id;
      removeEmptyGroups(draft);
      return id;
    });
  }

  function ungroupComponents(componentIds) {
    const ids = new Set(componentIds || []);
    if (ids.size === 0) return false;
    return mutate('components:ungroup', draft => {
      let changed = false;
      for (const component of draft.components) {
        if (ids.has(component.id) && component.groupId !== null) {
          component.groupId = null;
          changed = true;
        }
      }
      if (!changed) return false;
      removeEmptyGroups(draft);
    });
  }

  function renameGroup(id, name) {
    return mutate('group:rename', draft => {
      const group = draft.groups.find(item => item.id === id);
      if (!group) throw new Error(`Group not found: ${id}`);
      group.name = String(name).trim();
      if (!group.name) throw new Error('Group name cannot be empty.');
    });
  }

  function removeGroup(id, { ungroupMembers = true } = {}) {
    return mutate('group:remove', draft => {
      const index = draft.groups.findIndex(group => group.id === id);
      if (index < 0) return false;
      if (!ungroupMembers && draft.components.some(component => component.groupId === id)) {
        throw new Error('Cannot remove a group that still contains components.');
      }
      draft.groups.splice(index, 1);
      for (const component of draft.components) if (component.groupId === id) component.groupId = null;
      for (const group of draft.groups) if (group.parentId === id) group.parentId = null;
    });
  }

  function replaceProject(nextProject) {
    const next = clone(assertValidProject(nextProject));
    const updatedAt = timestamp();
    undoStack.push(clone(current));
    if (undoStack.length > historyLimit) undoStack.shift();
    current = next;
    redoStack = [];
    current.metadata.updatedAt = updatedAt;
    notify('project:replace');
    return getProject();
  }

  function transact(reason, operation) {
    if (typeof operation !== 'function') throw new TypeError('Transaction requires a function.');
    const draft = clone(current);
    const result = operation(draft);
    assertValidProject(draft);
    if (JSON.stringify(draft) === JSON.stringify(current)) return result;
    record(draft, reason || 'project:transaction');
    return result !== null && typeof result === 'object' ? clone(result) : result;
  }

  function undo() {
    if (!canUndo()) return false;
    const updatedAt = timestamp();
    redoStack.push(clone(current));
    current = undoStack.pop();
    current.metadata.updatedAt = updatedAt;
    notify('history:undo');
    return getProject();
  }

  function redo() {
    if (!canRedo()) return false;
    const updatedAt = timestamp();
    undoStack.push(clone(current));
    if (undoStack.length > historyLimit) undoStack.shift();
    current = redoStack.pop();
    current.metadata.updatedAt = updatedAt;
    notify('history:redo');
    return getProject();
  }

  function clearHistory() {
    undoStack = [];
    redoStack = [];
    notify('history:clear');
  }
}

function mergeRecords(original, patch) {
  const result = clone(original);
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'id') continue;
    result[key] = isRecord(value) && isRecord(result[key])
      ? mergeRecords(result[key], value)
      : clone(value);
  }
  return result;
}

function removeEmptyGroups(project) {
  const used = new Set(project.components.map(component => component.groupId).filter(Boolean));
  let changed = true;
  while (changed) {
    changed = false;
    for (const group of [...project.groups]) {
      if (!used.has(group.id) && !project.groups.some(child => child.parentId === group.id)) {
        project.groups.splice(project.groups.indexOf(group), 1);
        changed = true;
      }
    }
  }
}
