# Milestone 1 — Phase 1: Project Store connection

## Scope

Phase 1 establishes a narrow, tested connection between the v2 Project Store and the existing Three.js application. It deliberately does not replace the existing project lifecycle, v1 save/load, or JSON snapshot undo/redo.

## What changed

- The browser application initializes a v2 project and Project Store.
- Adding a board creates a component record and its own material record in one atomic store transaction.
- A small adapter translates the v2 board/material records into the legacy renderer's current item shape.
- The existing renderer then builds the Three.js mesh from that translated data.
- Adapter tests cover record creation, material separation, and conversion of dimensions, transforms, cuts, layout marks, and group IDs.

## Temporary compatibility boundary

The rest of the application still edits legacy item/mesh objects. Those edits are not yet synchronized back into the v2 store. Existing v1 file loading, saving, and snapshot history remain unchanged in this phase. Do not treat the store as a complete representation of an in-progress project until later phases connect every persistent edit path and project open/save.

## Verification

The Node test suite and syntax checks cover the new adapter and existing project modules. This phase does not claim browser-level or visual Three.js testing.
