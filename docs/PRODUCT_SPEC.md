# Workshop 3D — Product Specification

**Document status:** Approved product direction, v1.0  
**Product:** Workshop 3D  
**Repository:** [moosegoose746/Workshop-3d](https://github.com/moosegoose746/Workshop-3d)

## 1. Product vision

Workshop 3D is a free, accessible, browser-based 3D CAD application for people who design and build things—especially hobbyist woodworkers and people planning construction projects.

It should be useful for both small practical projects (boxes, shelves, tables, drawers, cabinets, and workbenches) and larger structures (framed walls, floors, decks, sheds, and roofs). Neither woodworking nor construction should feel like a secondary use case.

The central product principle is:

> Workshop 3D should understand not only what users draw, but what they are trying to build.

The application should help users move from an idea to a clear, editable model and useful build information without requiring professional CAD experience.

## 2. Product principles

1. **Local-first:** Normal modeling and project work must not require an account, server, or internet connection. Projects are stored as files on the user's device.
2. **Free and accessible:** The core application is free and runs in a modern browser on desktop and tablet.
3. **Beginner-friendly, not beginner-limited:** Common tasks should be approachable, while the underlying model supports increasingly advanced work.
4. **Build-oriented:** Tools and outputs should reflect real materials, dimensions, construction methods, and fabrication workflows.
5. **Precise without being cumbersome:** Numeric input, snapping, inference, and direct manipulation should work together.
6. **Responsive input:** Support mouse, touch, and stylus input, including Apple Pencil.
7. **Preserve user work:** Saving, reopening, undoing, and migrating projects must be dependable.
8. **Structured data:** Important design intent—such as dimensions, materials, machining, joints, and assembly relationships—must not exist only as rendered mesh geometry.

## 3. Platform and interaction

- Browser-based application for desktop and tablet.
- Local project files; no account required for normal use.
- Mouse, touchscreen, and stylus support.
- Inches and fractional inches are the default measurement system.
- Support feet-and-inches presentation for larger projects.
- Display nominal lumber sizes while retaining actual dimensions (for example, a nominal 2×4 is represented by its actual dimensions).
- Keep the workspace visually clear and avoid requiring users to scroll through long sidebars for common operations.

## 4. Workspace and interface

The intended workspace takes inspiration from the clarity of SketchUp:

- A large, central 3D viewport.
- A compact primary toolbar for frequently used tools.
- Context-sensitive properties and operation controls.
- A visible measurement/input area for precise values.
- A project hierarchy (Outliner) that is useful without dominating the screen.
- Panels that can adapt to desktop and tablet layouts.
- Clear selection, hover, snapping, preview, and operation feedback.

The interface should prioritize the model. Detailed settings should appear when relevant rather than being permanently exposed.

## 5. Core modeling

### 5.1 Geometry creation

Support creation and editing of:

- Boards and rectangular solids.
- Sheet goods and panels.
- Lines, rectangles, circles, and arcs.
- Sketches on selected faces and reference planes.
- Dimensioned geometry with live measurements.
- Snapping and inference to endpoints, midpoints, edges, faces, axes, centers, and other useful references.

### 5.2 Solid editing

Support:

- Push/Pull and extrusion.
- Through-cuts.
- Partial-depth pockets and recesses.
- Offset operations.
- Numeric resizing and direct manipulation of board ends.
- Move, rotate, duplicate, mirror, and align.
- Face- and edge-aware editing where practical.

### 5.3 Precision and placement

- Measurements should accept fractional inches.
- Users should be able to type dimensions while drawing or editing.
- Snapping should make alignment and placement predictable.
- Smart Duplicate should consider the camera view, prefer a visible nearby placement, avoid overlap where possible, and preserve the duplicated object's attributes.
- Array tools should support on-center spacing, clear spacing, fixed spacing, equal distribution, and filling a specified span.
- Array calculations should account for the dimensions of the repeated part.

## 6. Organization and visibility

Groups, Components, and Assemblies are distinct concepts:

- **Groups** organize selected objects together.
- **Components** are reusable definitions whose instances can share a definition.
- **Assemblies** represent rule-based constructions with meaningful relationships and parameters.

The Outliner should support:

- Nested hierarchy.
- Rename, select, hide/show, lock/unlock.
- Expand/collapse.
- Group and assembly organization.
- Visibility controls for individual parts and larger collections.

Visibility tools should include isolate selection, restore visibility, and useful presets such as framing only, exterior, interior, hardware, and everything.

## 7. Parametric assemblies

Assembly tools should generate useful, editable construction from a small set of meaningful inputs. Initial dedicated setup panels are acceptable; later, manually modeled geometry should be convertible into assemblies where feasible.

Planned assembly categories include:

- Walls and framed openings.
- Floors and floor framing.
- Roofs.
- Decks.
- Furniture.
- Cabinetry and drawers.
- Tables and other common woodworking constructions.

### 7.1 Wall framing

A wall assembly should be able to generate:

- Top and bottom plates.
- Common studs.
- King and jack studs.
- Headers.
- Sills.
- Cripple studs.

Openings should update related framing automatically. Resizing a wall should recalculate plates, stud locations, and stud counts while preserving opening definitions. Users should be able to detach individual generated parts when they need manual control.

### 7.2 Floors and sheathing

Floor framing should support automatic sheathing placement. Users should be able to choose sheet material (such as ¾-inch plywood or OSB), sheet dimensions, orientation, staggering, and gaps.

The system should place individual panels, calculate edge cuts, account for support beneath seams, and update material and cut information.

### 7.3 Other automatic placement

Where appropriate, assemblies should support automatic placement of:

- Wall sheathing and siding.
- Cabinet backs.
- Drawer bottoms.
- Roof sheathing.
- Deck boards.
- Flooring.

## 8. Joinery and machining

Joinery is a major feature category. Initial joint operations should work between two selected boards even when those boards are not part of a parametric assembly.

Initial joint types:

- Dado.
- Rabbet.
- Miter.
- Half-lap.

Later joint types:

- Mortise and tenon.
- Box/finger joints.
- Through, half-blind, and sliding dovetails.
- Dowels.
- Biscuits.
- Pocket holes.
- Loose tenons.

Joint definitions should store parameters and relationships between the affected parts so geometry can be regenerated when dimensions or positions change.

Longer-term joinery support should include tool-aware machining, joint suggestions, assembly order, and an exploded view of the joint.

Machining operations should be represented as structured project data, not merely baked into an uneditable mesh.

## 9. Project intelligence

As the model becomes more complete, Workshop 3D should help users understand and prepare the build.

Planned capabilities:

- Blocking and support suggestions.
- Lumber cut optimization based on available stock lengths and saw kerf.
- Sheet-good layout optimization.
- Interference and collision detection.
- Hardware-aware modeling and hardware lists.
- Project-wide changes with a preview before applying them.
- Live component and cut lists.
- Material quantities, volume, weight, and estimated costs.
- Dimensions and drawings.
- Exploded assemblies and build sequence documentation.

Calculated outputs should be derived from the structured project model and update when the design changes.

## 10. Materials

Initial and planned material categories include:

- SPF.
- Douglas fir.
- Southern yellow pine.
- Cedar.
- Pine.
- Oak.
- Maple.
- Walnut.
- Cherry.
- Plywood.
- MDF.
- Sheet metal.
- Aluminum.
- Custom materials.

Appearance and physical properties must be separate. A material should be able to carry relevant properties such as density without requiring its visual appearance to determine those properties.

## 11. Templates

Provide starting templates for:

- Blank projects.
- General woodworking.
- Furniture.
- Cabinetry.
- Building and framing.
- Decks and outdoor projects.

Templates should provide useful defaults and starting content, not lock users into a particular workflow.

## 12. Project files and data integrity

- Projects must be saveable and reopenable as local files.
- The project format must be versioned.
- New versions of the application should include migrations for supported older project formats.
- Existing user projects must not be casually invalidated by internal refactors.
- Undo and redo should cover meaningful modeling and organization operations.
- Stable IDs should identify project objects and relationships.
- Rendering data should be rebuildable from the project model.

## 13. Development roadmap

The intended feature progression is:

1. Core workspace and application foundation.
2. Drawing and precision tools.
3. Editing, organization, and visibility.
4. Board modeling and machining.
5. Parametric assemblies.
6. Automatic construction and material placement.
7. Advanced joinery.
8. Cut and material optimization.
9. Documentation and build outputs.

The implementation roadmap and current milestone status are maintained in [ROADMAP.md](ROADMAP.md). The intended technical direction is documented in [ARCHITECTURE.md](ARCHITECTURE.md).

## 14. Scope discipline

This specification describes the intended product, not a claim that every listed feature currently exists. Features should be implemented incrementally, with working behavior preserved and tested as the application evolves.

When implementation tradeoffs arise, prioritize reliable project data, core modeling usability, and the ability to build both ordinary woodworking projects and larger construction projects.
