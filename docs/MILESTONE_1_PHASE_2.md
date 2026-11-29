# Milestone 1 — Phase 2: Dimension and transform synchronization

## Scope

Phase 2 synchronizes persistent board dimensions and transforms from the existing Three.js application into matching v2 Project Store component records. The legacy renderer and v1 project file format remain in place.

## What changed

- Added `src/app/project-sync.js` to copy board dimensions, position, and quaternion into matching v2 component records in one Project Store transaction.
- Connected dimension editing, numeric position/rotation controls, TransformControls drag completion, and attachment placement.
- Group transforms synchronize every registered member together when the interaction finishes, rather than writing to the store on every pointer movement.
- Duplicating a registered board or assembly now creates distinct v2 component and material identities. Duplicated assemblies receive a v2 group record.
- Legacy v1-loaded components and custom solids without v2 identities remain outside this synchronization boundary; they continue to work through the existing application paths.

## History and compatibility

The existing application snapshot undo/redo and v1 save/open behavior remain authoritative for the current UI. The Project Store receives the resulting edits, but this phase does not yet replace the legacy history or file lifecycle. Deletion, material edits, geometry cuts, layout marks, grouping operations, and all remaining persistent edits still need their own synchronization work.

## Verification

Automated tests cover dimension/transform synchronization, multi-component updates, unchanged values, unregistered legacy items, and invalid data rejection. Browser-level visual and interaction testing is still required after the automated checks pass.
