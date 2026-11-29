# Workshop 3D — Architecture

**Status:** Target architecture and refactoring plan  
**Architecture decision:** Local-first, client-side application

This document describes the intended architecture. It distinguishes the direction we are moving toward from capabilities already present in the prototype.

## 1. Architectural goals

- Normal modeling works without an account, server, or network connection.
- Project data is independent of Three.js and the user interface.
- The renderer can be rebuilt from project data.
- Modeling operations update structured state rather than treating meshes as the source of truth.
- Project files are versioned and migratable.
- Undo/redo applies to meaningful project operations.
- Assemblies, components, joints, and machining can express design intent and dependencies.
- The codebase is divided into modules with clear responsibilities.
- Optional future cloud storage or synchronization can be added without making it a requirement for local use.

## 2. Local-first decision

Workshop 3D is a client-side application. The local project file is the durable user-owned artifact.

Normal operation should not depend on:
- User accounts or authentication.
- A hosted project database.
- A continuously available backend.
- Network access after the application and required libraries are available.

The project format should be portable and self-contained where practical. If optional cloud sync is introduced in the future, it should synchronize project files or structured project data; it must not become a prerequisite for opening or editing a local project.

External library delivery (for example, a CDN) is a deployment concern and should not be confused with a backend dependency. A later reliability improvement may bundle dependencies or provide an offline-capable distribution.

## 3. Architectural layers

### 3.1 Project domain model

The domain model is the source of truth. It contains plain structured data describing:

- Project settings and metadata.
- Materials and their physical properties.
- Components and dimensions.
- Transforms.
- Groups and hierarchy.
- Component definitions and instances.
- Assemblies and their parameters.
- Machining operations.
- Joints and relationships.
- Visibility and organizational state.

The domain layer should not import Three.js or manipulate DOM elements.

### 3.2 Project store and operations

A centralized project store owns the current project state. Changes should be made through explicit operations or commands rather than scattered direct mutations.

Responsibilities:
- Create, read, update, and delete project entities.
- Maintain stable IDs and validate relationships.
- Apply modeling and organizational operations.
- Notify the renderer and interface when relevant state changes.
- Support undo/redo through reversible commands or well-defined snapshots.
- Keep derived values (such as cut lists) recalculable from source data.

### 3.3 Geometry and machining

Geometry modules convert domain data into renderable geometry and perform geometric calculations.

Responsibilities:
- Generate board and panel geometry.
- Apply machining operations such as through-cuts and pockets.
- Calculate intersections and interference.
- Rebuild geometry when source parameters change.
- Keep machining definitions separate from generated mesh results.

Three.js objects are presentation/runtime objects. They must not become the only persistent representation of a component.

### 3.4 Rendering and viewport

The rendering layer owns the Three.js scene, camera, lights, controls, selection highlighting, and visual previews.

It reads project state and creates or updates render objects. It should not own the authoritative dimensions, material definitions, or assembly rules.

### 3.5 Tools and interaction

Tool modules manage user interactions such as:

- Selection.
- Drawing and sketching.
- Snapping and inference.
- Move and rotate.
- Duplicate and arrays.
- Push/Pull and machining.
- Measurement and dimension entry.

Tools should translate user gestures and typed input into domain operations. They should not independently maintain competing copies of project state.

### 3.6 User interface

UI modules render the toolbar, contextual properties, Outliner, visibility controls, dialogs, and measurement input.

The UI should read from the project store and dispatch actions. It should not directly edit Three.js geometry as a substitute for changing project data.

### 3.7 Persistence and serialization

Serialization converts the domain project to and from a versioned local file format.

Responsibilities:
- Validate imported project data.
- Preserve stable IDs and relationships.
- Apply migrations from older supported versions.
- Save and open files using browser-supported local file workflows.
- Handle malformed or unsupported files without silently destroying user work.

## 4. Proposed project data model

The following is conceptual. Exact schemas and field names will be settled during Milestone 1.

```js
Project {
  id,
  schemaVersion,
  name,
  settings,
  materials,
  components,
  groups,
  componentDefinitions,
  assemblies,
  joints
}

Component {
  id,
  type,
  dimensions,
  transform,
  materialId,
  machiningOperations,
  parentId,
  assemblyId,
  componentDefinitionId
}

Assembly {
  id,
  type,
  parameters,
  componentIds,
  relationships
}

MachiningOperation {
  id,
  type,
  parameters,
  affectedComponentId
}

Joint {
  id,
  type,
  componentIds,
  parameters
}
```

Important modeling decisions:

- Every persistent entity has a stable ID.
- Dimensions and transforms are stored in a documented canonical unit system; display units are a project/user presentation preference.
- Nominal lumber designation and actual physical dimensions are not conflated.
- Material appearance is separate from physical properties.
- Parent/child hierarchy supports nested organization.
- Generated assembly parts remain identifiable and can be detached where the product specification calls for it.
- Derived lists and rendered meshes can be regenerated from source data.

## 5. Persistence and project versioning

The project file is a versioned serialization of the domain model.

Requirements:
- Include a schema version.
- Validate data before loading it into the active project.
- Migrate supported earlier versions through explicit migration functions.
- Keep migrations deterministic and testable.
- Never overwrite the user's only copy of a project during a failed migration.
- Maintain fixtures representing real older project files for regression tests.

The existing prototype uses a version 1 JSON project format. Milestone 1 must inspect and document its exact shape, then provide a migration path before changing the canonical model. Existing saved projects are a compatibility requirement.

## 6. Undo and redo

Undo/redo must cover all meaningful project changes, including geometry, transforms, hierarchy, materials, machining, and assembly parameters.

The history implementation should be owned by the project layer. It must not depend on renderer object identity. The initial implementation may retain snapshots if that is the safest way to preserve behavior, but the design should allow more efficient command-based history as the model grows.

## 7. Proposed code organization

The repository currently has a single-page prototype in `index.html`. The following is a target structure, not a statement that these files already exist:

```text
Workshop-3d/
├── index.html
├── styles/
│   ├── main.css
│   ├── workspace.css
│   └── panels.css
├── docs/
│   ├── PRODUCT_SPEC.md
│   ├── ARCHITECTURE.md
│   └── ROADMAP.md
└── src/
    ├── app.js
    ├── project/
    │   ├── project-store.js
    │   ├── serialization.js
    │   └── history.js
    ├── geometry/
    │   ├── board-geometry.js
    │   ├── machining.js
    │   └── intersections.js
    ├── tools/
    │   ├── selection.js
    │   ├── drawing.js
    │   ├── transforms.js
    │   ├── snapping.js
    │   └── arrays.js
    ├── rendering/
    │   └── viewport.js
    └── ui/
        ├── toolbar.js
        ├── properties.js
        ├── outliner.js
        └── visibility.js
```

Modules should be introduced incrementally. Avoid a large rewrite that changes application behavior and internal architecture all at once.

## 8. Current prototype considerations

The current prototype has useful working behavior that should be preserved during refactoring, including board creation, drawing and cut tools, transforms, grouping, save/open, and undo/redo.

Known architectural limitations to address:
- Most application code is currently concentrated in one HTML file.
- Project objects and Three.js meshes are coupled.
- Grouping is currently flatter than the intended nested hierarchy.
- The current project format does not yet represent the full planned domain model.
- Machining and geometry are more limited than the planned structured operation system.
- Parametric assemblies, reusable component definitions, and a full Outliner/visibility system are not yet implemented.

These are refactoring and product gaps, not reasons to discard the working prototype.

## 9. Testing and quality gates

Before and during the refactor:
- Keep a known-good copy of the current application and representative version 1 project files.
- Check JavaScript module syntax and imports.
- Add tests for serialization, validation, migration, stable IDs, and project operations.
- Add geometry tests for dimensions and machining where practical.
- Verify save/open round trips.
- Verify undo/redo for representative operations.
- Run browser-level smoke tests for viewport initialization and core interactions when a browser test environment is available.
- Do not describe syntax checks as browser runtime tests.

A milestone is not complete merely because the code compiles. Its acceptance criteria must include preservation of existing behavior and project data.

## 10. Future extensibility

The architecture should leave room for optional capabilities such as cloud synchronization, collaboration, or external integrations. Those capabilities must remain optional and must not compromise the local-first project workflow.
