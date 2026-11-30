# Workshop 3D — Development Roadmap

**Status:** Planning baseline  
**Product specification:** [PRODUCT_SPEC.md](PRODUCT_SPEC.md)  
**Architecture direction:** [ARCHITECTURE.md](ARCHITECTURE.md)

This roadmap describes the intended sequence of work. A milestone should be considered complete only when its acceptance criteria are met; writing code or adding a visible control alone is not sufficient.

## Guiding rules

- Preserve existing working functionality unless a change is deliberate and verified.
- Keep the application local-first.
- Protect existing user projects through versioning and migration.
- Prefer incremental refactoring over a wholesale rewrite.
- Separate project data from rendering and UI code.
- Test core behavior before building more advanced features.
- Update this document as scope, dependencies, and completion status change.

## Milestone 1 — Foundation and architecture

**Status: Next**

Goals:
- Establish a baseline of current behavior and known limitations.
- Identify and document the current version 1 project file format.
- Introduce a centralized project data model with stable IDs.
- Separate persistent project data from Three.js runtime objects.
- Establish versioned serialization and a migration path from version 1.
- Define how project operations and undo/redo interact with the data model.
- Add automated checks for the project model and persistence.

Acceptance criteria:
- Existing version 1 projects can be opened through the migration path.
- Saving and reopening a migrated project preserves its modeled content and key properties.
- Persistent entities have stable IDs.
- Rendering can be rebuilt from project data.
- Core operations do not rely on Three.js mesh objects as the only source of truth.
- Existing core features remain available.
- Syntax and automated tests pass; browser smoke testing is recorded separately and only claimed if actually performed.

## Milestone 2 — Code organization

**Status: In progress (started early on `milestone-1-foundation`)**

Done so far:
- Styles moved to `styles/main.css`.
- Extracted from the inline script into `src/geometry/`: `units.js` (inch parsing/formatting), `sketch-math.js` (arc math), `board-geometry.js` (board mesh and Push/Pull boolean builder), `board-volume.js` (feature-aware volume estimate).
- Still inline in `index.html`: project save/load/history, selection, transforms and snapping, sketch tools, layout marks, pattern and Push/Pull panels, and UI wiring. `projectData()` and `loadProjectData()` stay inline for now because two tests inspect them in place.
- Verification so far is automated tests, syntax checks, and an undefined-name lint. Browser smoke testing is recorded separately.

Goals:
- Split application code into focused ES modules.
- Separate styles from markup and application logic.
- Establish clear module boundaries for project state, geometry, rendering, tools, and UI.
- Keep deployment compatible with the existing GitHub Pages workflow.

Acceptance criteria:
- The application loads from the deployed site.
- Module responsibilities and dependencies are documented.
- No regression in save/open, undo/redo, drawing, transforms, or grouping.

## Milestone 3 — Workspace redesign

**Status: Planned**

Goals:
- Move toward the clean, SketchUp-inspired workspace in the product specification.
- Keep the viewport central and prominent.
- Replace always-visible, crowded controls with a compact toolbar and contextual panels.
- Add an Outliner with nested hierarchy.
- Add visibility, lock, and isolate controls.
- Make the interface practical on desktop and tablet.

Acceptance criteria:
- Common modeling operations are easy to find without navigating long scrolling sidebars.
- Selection and active-tool state are clear.
- Outliner operations reflect the project hierarchy.
- Touch and stylus workflows remain usable.

## Milestone 4 — Drawing, precision, and editing

**Status: Planned**

Goals:
- Improve drawing tools and live dimension entry, including exact circle diameter entry.
- Improve snapping and inference.
- Refine selection, move, rotate, duplicate, mirror, and alignment.
- Add camera-aware Smart Duplicate behavior.
- Add general-purpose arrays with multiple spacing/distribution modes.
- Support direct board-end resizing as well as numeric dimensions.

Acceptance criteria:
- Users can create and place common geometry precisely using fractional inches.
- Snapping behavior is predictable and visibly communicated.
- Arrays account for part dimensions and requested spacing.
- Transform and duplication operations preserve object attributes and hierarchy.

## Milestone 5 — Board modeling and structured machining

**Status: Planned**

Goals:
- Establish a robust board and panel representation.
- Add sketch-region detection so closed sketch boundaries divide a face into independently selectable regions; support hover highlighting and region-based Push/Pull.
- Store machining as structured operations.
- Support through-cuts, partial-depth pockets, offsets, and relevant face operations.
- Establish topology-aware edge selection so model edges can be highlighted and selected as editable entities, rather than only displayed as render overlays.
- Evaluate and integrate a suitable solid-modeling kernel for reliable edge chamfers and fillets; preserve these as editable project features.
- Ensure geometry regenerates when dimensions or machining parameters change.
- Add initial joinery: dado, rabbet, miter, and half-lap.

Acceptance criteria:
- Closed sketch regions can be identified and selected independently, including triangular regions formed by intersecting line segments.
- Region-based Push/Pull creates persistent cuts or additions with selectable resulting faces.
- Machining definitions survive save/open.
- Editing source dimensions regenerates the intended geometry.
- Initial joints can be applied between selected boards outside an assembly.
- Geometry and material calculations account for removed material where supported.

## Milestone 6 — Parametric assemblies

**Status: Planned**

Goals:
- Introduce distinct assembly entities and parameters.
- Build initial wall, floor, deck, roof, furniture, cabinetry, and drawer workflows.
- Generate and maintain related parts from assembly parameters.
- Support detach/manual override behavior for generated parts where specified.

Acceptance criteria:
- Assembly parameters regenerate dependent parts predictably.
- Wall openings update related framing.
- Resizing an assembly preserves intended openings and relationships.
- Assembly structure remains editable after saving and reopening.

## Milestone 7 — Automatic construction and placement

**Status: Planned**

Goals:
- Add automatic placement of sheathing, siding, cabinet backs, drawer bottoms, roof sheathing, deck boards, and flooring.
- Support sheet dimensions, orientation, staggering, and gaps.
- Account for support beneath panel seams.
- Keep generated panels individually editable.

Acceptance criteria:
- Placement responds correctly to changes in the supporting assembly.
- Individual panel cuts and quantities are available.
- Generated elements retain meaningful relationships to their parent assembly.

## Milestone 8 — Advanced joinery and project intelligence

**Status: Planned**

Goals:
- Expand joinery to mortise/tenon, box joints, dovetails, dowels, biscuits, pocket holes, and loose tenons.
- Add joint parameters and linked-part regeneration.
- Add interference detection and hardware-aware modeling.
- Add cut optimization for lumber stock lengths and kerf.
- Add sheet-good layout optimization.
- Add project-wide changes with preview.

Acceptance criteria:
- Advanced joints are represented as editable data.
- Optimization outputs are traceable to project parts, stock assumptions, and kerf settings.
- Potential conflicts and project-wide changes are previewed before commitment.

## Milestone 9 — Documentation and build outputs

**Status: Planned**

Goals:
- Add live cut lists and component lists.
- Add material quantities, volume, weight, and estimated cost.
- Generate dimensions, drawings, exploded views, and assembly/build sequences.
- Improve project templates and material definitions.

Acceptance criteria:
- Outputs update when the project changes.
- Users can distinguish calculated estimates from verified specifications.
- Documentation is clear enough to support planning and fabrication.

## Current status summary

| Area | Status |
|---|---|
| Existing browser-based prototype | In progress |
| Local project save/open | Prototype capability present |
| Undo/redo | Prototype capability present |
| Grouping and basic transforms | Prototype capability present |
| Centralized domain model | Not yet implemented |
| Versioned migration to new schema | Not yet implemented |
| Modular codebase | Not yet implemented |
| Redesigned workspace and Outliner | Planned |
| Structured machining and parametric assemblies | Planned |
| Cut optimization and build documentation | Planned |

## Change management

When a milestone is started, add a short implementation checklist and identify the files or modules affected. When it is completed, record:
- What changed.
- What behavior was verified.
- Any known limitations.
- Any migration or compatibility considerations.
- The commit or pull request containing the work.

Do not mark a milestone complete based only on implementation; record the verification performed.
