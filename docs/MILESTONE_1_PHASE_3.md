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
