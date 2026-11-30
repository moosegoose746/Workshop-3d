# Milestone 1 — Phase 3: Remaining modeling-state synchronization

## Scope

Phase 3 extends the compatibility bridge so persistent edits made through the existing Three.js application are copied into matching v2 Project Store records. The current v1 project-file lifecycle and legacy snapshot undo/redo remain unchanged in this phase.

## What changed

- Extended `src/app/project-sync.js` to synchronize:
  - Board dimensions and transforms.
  - End cuts and through-cut sketch geometry.
  - Material name, density, and appearance color.
  - Layout marks, stable mark IDs, face selection, and measuring direction.
  - Group membership, translating legacy labels such as `G1` into stable v2 group IDs.
  - Component deletion, including cleanup of orphaned materials and unused groups when the complete live item list is supplied.
- Connected the relevant existing UI operations in `index.html`: sketch push/pull, repeated cut copies, layout marking workflows, material application, grouping, ungrouping, and deletion.
- Preserved stable layout mark IDs through `projectComponentToLegacyItem`.
- Corrected dimension editing so object-based layout marks are filtered by their distance rather than being discarded by a numeric comparison.
- Kept layout mark ID assignment atomic: failed project synchronization does not partially mutate the legacy item.

## Compatibility boundary

- Existing legacy v1 imports and custom solids without v2 component IDs continue to use their existing renderer paths and are not fabricated into v2 records by synchronization.
- Existing v1 JSON save/open and legacy snapshot undo/redo remain the current UI's persistence/history paths.
- The v2 Project Store now receives the covered persistent modeling edits, but it is not yet the sole source of truth. Project load/save replacement and history unification remain separate work.

## Verification

Automated tests cover geometry, material, layout, group identity mapping, deletion cleanup, and failure atomicity in addition to the earlier Phase 1 and Phase 2 coverage. Browser interaction testing is required before this phase is considered complete.

## Follow-up: store rebuild on open and undo/redo

The legacy loader rebuilds renderer items from v1 JSON without any v2 identity. Before this change the Project Store therefore kept describing the project as it was before an open or an undo/redo restore, and later edits to the reloaded boards were silently skipped by synchronization.

- `src/app/project-rebuild.js` builds a fresh v2 project from the loaded legacy data through the v1-to-v2 migration, and returns a stable identity (ID, name, normalized layout marks with IDs) for each renderer item, matched by index.
- `loadProjectData()` now calls it after the items are rebuilt, replaces the store contents, clears the store's own history, and assigns the identities to the items. If migration rejects the data, the store is reset to an empty project and the items stay unregistered (a console warning is logged), which matches the previous legacy-item behavior.
- Known limitation: component and mark IDs are regenerated on every open and every undo/redo restore, because the snapshot history stores v1 JSON that has no component IDs. Sketch profile and feature IDs are preserved. Persistent IDs across undo require replacing the snapshot history with the Project Store's history, which remains separate work.
- Custom solids drawn on the ground now receive a v2 board record when a project is opened or restored.
- Browser interaction testing is still required.
