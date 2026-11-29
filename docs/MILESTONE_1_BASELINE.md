# Milestone 1 — Baseline Inspection

## Baseline reference

- Repository: `moosegoose746/Workshop-3d`
- Original branch: `main`
- Baseline commit: `6d7cfeb5da72f6a80bba6f97e2259bc5aeb9fad4`
- Baseline commit message: `Add Workshop 3D development roadmap`
- Baseline backup branch: `milestone-1-baseline`
- Working branch: `milestone-1-foundation`
- Inspected application file: `index.html`
- Inspected application file blob SHA: `6d9eba251aa95dbdaf383f9c2736a28fa5201332`

The baseline branch points to the original commit. Work for Milestone 1 is being kept on `milestone-1-foundation`; the original `main` branch is not being used for these preparatory changes.

## Current v1 persistence behavior

The current application uses a JSON project file with:

- `format: "Workshop3D"`
- `version: 1`
- `name`
- `components: []`

The v1 component properties emitted by `projectData()` are:

| Property | Current meaning |
|---|---|
| `key` | Lumber preset key; not a unique object ID |
| `nominal` | Display designation |
| `len`, `thick`, `width` | Actual dimensions in inches |
| `species`, `density` | Material description and density |
| `color` | Three.js material color as a hexadecimal integer |
| `cuts` | Left and right angled end-cut values |
| `sketchCuts` | Array of cut records containing a type and 2D points |
| `position` | Three-element position array |
| `quaternion` | Four-element rotation quaternion |
| `layoutMarks` | Mixed legacy numeric marks and object marks |
| `layoutFace` | Optional face axis and sign |
| `layoutFrom` | Measurement origin, left or right |
| `groupId` | Legacy group label such as `G1`, or null |

The project name is stored at the project level. Dimensions and transforms are read from Three.js mesh data when saving. The mesh material supplies the saved color.

The following are not persisted by the current v1 serializer: stable project/component IDs, camera state, current selection, transient previews, and derived values such as calculated component weight.

## Current save/load and history behavior

- Saving serializes `projectData()` to a downloadable JSON Blob.
- Opening parses the selected file and calls `loadProjectData()`.
- The loader accepts only the v1 format and requires a components array.
- The loader validates basic positive dimensions, density, finite position/quaternion values, and end-cut angles between 0 and 60 degrees.
- Sketch-cut point structures and layout-mark object contents are not comprehensively validated by the current loader.
- The loader confirms before replacing a dirty project.
- Loading reconstructs Three.js board meshes from dimensions, end cuts, and sketch cuts.
- Undo/redo stores serialized project snapshots, capped at 60 entries, and restores them through the project loader.

## Migration-sensitive details

1. `key` must remain a lumber preset designation; it must never be repurposed as an ID.
2. `layoutMarks` can contain both numbers and objects. Both forms must be preserved or explicitly normalized without changing their meaning.
3. Layout mark objects can include `distance`, `from`, and `groupId`.
4. `layoutFace.axis` is currently constrained to `y` or `z`; sign is normalized to -1 or 1 when loading.
5. Legacy group identifiers match `G\d+`. They are labels, not stable entity IDs.
6. Sketch cuts contain a `type` and points with `x` and `z` coordinates.
7. The saved position and quaternion are independent of the dimension values and must both survive migration.
8. The serializer stores material properties per component. Migration must not silently merge components into shared editable materials.

## Preparatory test fixtures

- `tests/fixtures/v1-basic.json`: one ordinary board, suitable for baseline parsing and round-trip tests.
- `tests/fixtures/v1-featured.json`: multiple boards, a legacy group, angled end cuts, sketch cuts, mixed layout-mark forms, and different material values.

These fixtures are representative test inputs based on the inspected v1 serializer and loader. They are not claimed to be exported from a user's actual project.

## Current repository observations

At the baseline commit, the repository contains `index.html` and the three approved documents in `docs/`. There is no `package.json` or existing automated test harness.

## Automated baseline checks

A lightweight Node.js test harness has been added using the built-in `node:test` runner; no third-party test dependencies are required.

- `npm run check` checks test-file syntax.
- `npm test` runs six baseline tests.
- GitHub Actions runs both commands on pushes to the working branch and pull requests targeting `main`.
- Current CI result: 6 tests passed, 0 failed.

The tests validate fixture envelopes and representative v1 values, cover mixed layout-mark forms and layout-face variants, and check that the existing inline serializer and loader still contain the captured v1 persistence contract and validation gates.

These are baseline/contract tests, not full browser integration tests. They do not execute Three.js modeling tools or prove that projects can be opened and edited in a real browser.

## Scope and status

This document records inspection findings and the non-invasive test harness. The application implementation and v1 behavior remain unchanged. The next work is to use this captured contract to design and test the v2 project model and migration before integrating them into the browser application.
