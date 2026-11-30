import { migrateV1ToV2 } from '../project/migrations.js';
import { projectComponentToLegacyItem } from './project-adapter.js';

const withoutMarkId = mark => {
  if (typeof mark === 'number' || mark === null || typeof mark !== 'object') return mark;
  const { id, ...rest } = mark;
  return rest;
};

/**
 * Builds a fresh v2 project from legacy (v1-shaped) project data, and the stable
 * identities the live renderer items need so later edits keep synchronizing.
 *
 * The legacy loader rebuilds renderer items without any v2 identity, so after an
 * open or an undo/redo restore the Project Store would otherwise keep describing the
 * project as it was before. Items and components correspond by index.
 *
 * Layout-mark IDs found in the legacy data are dropped first: v1 has no mark IDs,
 * and migration would otherwise preserve them as unrelated "extension" data.
 *
 * @returns {{ project: object, identities: Array<{id: string, name: string, layoutMarks: object[]}> }}
 */
export function rebuildProjectFromLegacyData(source, { idFactory, now } = {}) {
  if (!source || !Array.isArray(source.components)) {
    throw new Error('Legacy project data with a components array is required.');
  }
  const cleaned = {
    ...source,
    components: source.components.map(component => ({
      ...component,
      layoutMarks: (Array.isArray(component?.layoutMarks) ? component.layoutMarks : []).map(withoutMarkId)
    }))
  };
  const project = migrateV1ToV2(cleaned, { idFactory, now });
  const identities = project.components.map(component => {
    const material = project.materials.find(entry => entry.id === component.materialId);
    const legacy = projectComponentToLegacyItem(component, material);
    return { id: component.id, name: component.name, layoutMarks: legacy.layoutMarks };
  });
  return { project, identities };
}
