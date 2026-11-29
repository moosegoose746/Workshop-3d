# Workshop 3D Project Format v2 — Design

Status: initial v2 implementation contract. The v1 application remains the compatibility interface while v2 integration proceeds incrementally.

## Design principles

1. The project document is the source of truth. Three.js meshes are derived render objects, never the authoritative storage model.
2. Every persistent entity has a stable ID. Lumber preset keys and legacy labels are not IDs.
3. Physical dimensions and sketch coordinates use inches. Material density uses pounds per cubic foot (`lb/ft3`).
4. Materials are separate entities, but v1 migration creates a distinct material for each component. This preserves today's per-component editing behavior and avoids silently linking boards that previously had independent material settings.
5. Geometry, transforms, layout information, and stock designation are separate concerns.
6. Groups organize existing components. Component definitions represent reusable templates; assemblies represent placed instances/collections. They are not interchangeable.
7. Unknown legacy layout-mark properties are retained under `extensions` rather than discarded.
8. The v2 format leaves room for future joints, constraints, machining operations, and parametric dependencies without requiring them in the first implementation.

## Top-level document

```json
{
  "format": "Workshop3D",
  "schemaVersion": 2,
  "metadata": {
    "id": "project UUID",
    "name": "Workbench",
    "createdAt": "ISO-8601 timestamp",
    "updatedAt": "ISO-8601 timestamp"
  },
  "settings": {
    "units": {
      "length": "in",
      "materialDensity": "lb/ft3"
    }
  },
  "materials": [],
  "components": [],
  "groups": [],
  "componentDefinitions": [],
  "assemblies": []
}
```

The v2 discriminator is `schemaVersion`; v1 continues to use `version: 1`. A loader must recognize the pair `format + schemaVersion` and must not guess a version from missing fields.

## Component record

```json
{
  "id": "component UUID",
  "type": "board",
  "name": "Workbench leg",
  "stock": {
    "presetKey": "2x4",
    "nominal": "2×4"
  },
  "dimensions": {
    "length": 36,
    "thickness": 1.5,
    "width": 3.5
  },
  "transform": {
    "position": [0, 0.75, 0],
    "quaternion": [0, 0, 0, 1]
  },
  "materialId": "material UUID",
  "geometry": {
    "endCuts": {
      "left": 0,
      "right": 15
    },
    "throughCuts": [
      {
        "type": "circle",
        "points": [
          {"x": 0, "z": 0},
          {"x": 0.5, "z": 0}
        ]
      }
    ],
    "sketchProfiles": [
      {
        "id": "profile UUID",
        "type": "polygon",
        "faceSign": 1,
        "points": [
          {"x": -1, "z": -0.5},
          {"x": 1, "z": -0.5},
          {"x": 1, "z": 0.5},
          {"x": -1, "z": 0.5}
        ]
      }
    ],
    "features": [
      {
        "id": "feature UUID",
        "operation": "cut",
        "extent": "distance",
        "distance": 0.25,
        "direction": 1,
        "profileIds": ["profile UUID"]
      }
    ]
  },
  "layout": {
    "marks": [
      {"id": "mark UUID", "distance": 12, "from": "left"}
    ],
    "face": {"axis": "y", "sign": 1},
    "measuringFrom": "left"
  },
  "groupId": null
}
```

- `id` is a stable component identity, independent of stock preset.
- `type` starts with `board`; other component types can be introduced later.
- `name` is a user-facing instance name, not a lumber designation.
- `stock.presetKey` and `stock.nominal` preserve v1 `key` and `nominal`.
- `dimensions` hold actual surfaced dimensions, not nominal dimensions.
- `transform.position` is [x,y,z] in inches. `quaternion` is [x,y,z,w].
- `geometry.throughCuts` contains v1 sketch cuts. Circle records use center and radius-point coordinates; polygon records contain their outline points. Coordinates are in the board's local X/Z plane, in inches.
- `geometry.sketchProfiles` contains editable closed profiles before or after an operation. Each profile has a stable ID, a circle or polygon type, local X/Z points in inches, and an optional `faceSign` (-1 or 1) identifying the broad face it was sketched on.
- `geometry.features` contains ordered modeling operations. A feature is a `cut` or `join`, has a `distance` or `through-all` extent, a positive distance when extent is `distance`, a direction sign identifying the broad face, and one or more profile IDs. The profile records remain available so patterns and feature edits can refer to their source sketch.
- `sketchProfiles` and `features` are optional when reading earlier v2 documents; new documents write both arrays. This keeps existing v2 project files readable.
- `layout.marks` are normalized objects. Numeric v1 marks become objects with `from: "left"`, matching v1 display behavior. Existing object marks retain `distance` and `from`; unknown additional keys are retained in `extensions`.
- `layout.face` is either null or a face descriptor. Valid axes remain `y` and `z`; sign is -1 or 1.
- `groupId` is null or references a group record's stable `id`.

## Material record

```json
{
  "id": "material UUID",
  "name": "Douglas fir",
  "density": {
    "value": 33,
    "unit": "lb/ft3"
  },
  "appearance": {
    "color": 12091470
  }
}
```

V1 stores species, density, and color on each component. Migration creates one material record per v1 component and points that component to it. This deliberately avoids deduplication in the first migration. A later explicit material-linking feature can allow users to share materials intentionally.

## Group record

```json
{
  "id": "group UUID",
  "name": "Group 1",
  "parentId": null,
  "legacyId": "G1"
}
```

V1 components with the same valid `groupId` label become members of one v2 group. The label is retained as `legacyId` for traceability. Components without a valid v1 group label have `groupId: null`. The initial UI can continue to expose flat groups; `parentId` reserves support for nested groups without requiring nested-group behavior now.

## Reserved collections

- `componentDefinitions: []` — reusable parametric or non-parametric templates. A definition is not itself a placed component.
- `assemblies: []` — future assembly instances and relationships. A group is a selection/organization construct, not an assembly with joinery or constraints.

No joint, constraint, machining dependency, or assembly semantics are introduced merely by reserving these collections.

## Identity and timestamps

- IDs are UUID strings generated at creation/migration time.
- ID generation is injected into migration/model functions so tests can supply deterministic IDs.
- `createdAt` and `updatedAt` are ISO-8601 UTC timestamps.
- Migration must not rely on timestamps for identity or ordering.
- Migration preserves a valid legacy group label in `legacyId`; it does not reuse that label as the new group ID.

## V1-to-v2 mapping

| v1 source | v2 destination | Rule |
|---|---|---|
| `name` | `metadata.name` | Preserve; use "Untitled project" fallback as v1 loader does |
| (none) | `metadata.id` | Generate UUID |
| (none) | `metadata.createdAt/updatedAt` | Generate migration timestamp |
| (none) | `settings.units` | Set inches and lb/ft3 |
| component record | `components[].id` | Generate UUID |
| `key`, `nominal` | `stock.presetKey`, `stock.nominal` | Preserve; retain v1 fallbacks |
| `len/thick/width` | `dimensions.length/thickness/width` | Preserve numeric values |
| `position/quaternion` | `transform.position/quaternion` | Preserve numeric arrays |
| `species/density/color` | new material + `materialId` | One material per component; preserve values and units |
| `cuts` | `geometry.endCuts` | Preserve left/right, default missing angles to zero |
| `sketchCuts` | `geometry.throughCuts` | Preserve type and every point |
| `layoutMarks` | `layout.marks` | Normalize numeric marks to left-origin objects; preserve extra object keys in extensions |
| `layoutFace` | `layout.face` | Preserve valid y/z axis; normalize sign to -1 or 1; otherwise null |
| `layoutFrom` | `layout.measuringFrom` | "right" stays right; all other/missing values become left |
| `groupId` | `groups[]` + component `groupId` | One stable group per distinct valid G-number label |

## Migration and loading safety requirements

1. Migration is a pure transformation: it must not mutate the supplied v1 object.
2. The original v1 file is never rewritten in place. A migrated project is only saved as v2 after an explicit save action.
3. IDs are generated through an injected ID factory, allowing deterministic tests.
4. Every component material reference and group reference must resolve.
5. Unsupported future schema versions are rejected with a clear error.
6. Invalid input must be rejected before replacing the currently open project.
7. Missing optional v1 values use only the same documented defaults the v1 loader already applies.
8. V1 sketch cuts are validated and preserved without inventing new cut types.
9. All v1 fields emitted by `projectData()` must have a documented mapping.
10. The v2 serializer and parser must round-trip every v2 persistent field without relying on Three.js.

## Open implementation detail

The existing v1 loader is permissive about sketch-cut point validation and extra properties on layout-mark objects. The v2 parser should validate required shape and numeric fields while retaining layout-mark extensions. Any stricter validation must be covered by tests and must not silently discard data. The migration implementation will be written only after the tests specify these cases.

## Initial implementation status

The first standalone implementation now exists in:

- `src/project/project-model.js` — v2 project creation, structural validation, serialization, and parsing.
- `src/project/migrations.js` — pure v1-to-v2 migration with injected ID and timestamp providers.
- `tests/project-model.test.js` — v2 model, round-trip, validation, and migration tests.

The project model and migration remain independent of Three.js. Phase 1 now connects the store to `index.html` through `src/app/project-adapter.js`: newly added boards are recorded as v2 component/material records, then translated into the existing renderer's item shape.

Current automated result: the complete project-data test workflow passes in GitHub Actions, including the store and renderer-adapter tests. The test suite covers the two v1 fixtures, the existing v1 serializer/loader contract, v2 creation and round-trip, references and unique IDs, source immutability, legacy group conversion, material independence, cuts/transforms/layout preservation, extension preservation, malformed input rejection, and injected ID generation.

This is an initial implementation contract. Browser integration, real-world project files, and broader malformed-file compatibility still require separate testing.

## Project store

`src/project/project-store.js` is the first standalone state-management layer. It has no Three.js or browser UI dependency. It accepts a validated project and exposes controlled operations:

- Component create, update, delete, and duplicate.
- Material create, update, and guarded delete.
- Group create, rename, delete, assign, and ungroup.
- Atomic transactions for multi-entity operations.
- Validated project replacement.
- Snapshot undo/redo, with a configurable history limit (default 60).
- Defensive project copies and change subscriptions.

Every committed operation validates the resulting project before replacing the current state. Failed operations leave the current project and history unchanged. New edits clear the redo stack. Undo and redo update the project's `updatedAt` timestamp. Removing a material still referenced by a component is rejected. Deleting the last member of a group removes that now-empty group; deleting a parent group leaves its child groups in place and reparents them to the root.

Phase 1 connection: the application initializes a v2 store, and the add-board operation creates a component and its independent material in one transaction. `src/app/project-adapter.js` converts that record into the legacy item shape consumed by the current Three.js renderer. This is a deliberately narrow bridge, not a completed migration: subsequent edits to dimensions, transforms, cuts, materials, groups, and deletion still operate on legacy item/mesh state; v1 file loading/saving and JSON snapshot undo/redo also remain in place. Those paths must be synchronized before the v2 store can become the sole source of truth.
