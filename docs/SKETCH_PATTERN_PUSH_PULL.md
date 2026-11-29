# Sketch Pattern and Push/Pull

**Branch:** `milestone-1-foundation`  
**Status:** Initial implementation; browser smoke testing still required.

## Intended workflow

1. Draw one or more closed sketch profiles on a board's broad face.
2. Keep the profiles as editable sketch geometry.
3. Use Rectangular Pattern before creating a feature.
4. Set direction (along board length or across board width), quantity, spacing, and reverse direction with the arrow control.
5. Preview instances live. Valid instances are green; invalid instances are red and cannot be applied.
6. Use Push/Pull to create a cut or join feature from the unconsumed sketch profiles.

## Pattern behavior

- Quantity includes the original profile.
- The first implementation patterns all unconsumed sketch profiles on the selected board together.
- Only one direction is supported per pattern operation.
- Copies receive new stable profile IDs and preserve the sketch face.
- The original profiles remain in the sketch collection.
- Pattern geometry is checked against board edges and overlapping profiles before it can be applied.

## Push/Pull behavior

- **Cut** removes material.
- **Join** adds material to the board.
- **Distance** uses a positive distance in inches.
- **Through All** is available for cuts only.
- The default is a 1/4-inch cut, not a through-hole.
- Direction is reversible between the two broad board faces.
- A live geometry preview is shown before Apply.
- Features retain profile references and are regenerated from the board dimensions, profiles, and ordered feature list.

## Data and compatibility

- `geometry.sketchProfiles` stores editable profile definitions.
- `geometry.features` stores ordered cut/join operations and their parameters.
- Existing `geometry.throughCuts` remains supported for projects created before this redesign.
- Older v2 project documents may omit the new arrays.
- The v1 project file loader/saver now preserves optional `sketchProfiles` and `features` fields.
- The v1-to-v2 migration preserves those fields when present; old v1 projects receive empty arrays.

## Geometry display and boolean robustness

- The CSG evaluator uses its experimental constrained-Delaunay clipping mode to improve triangulation around intersecting faces, and disables material groups because the model uses one material per board.
- Board meshes display crease/boundary edge overlays generated from the current geometry. The overlays are refreshed when dimensions or Push/Pull preview/committed geometry changes, and are non-selectable so they do not interfere with picking.
- Edge overlays use a 20-degree crease threshold to show board corners and cut boundaries without outlining most coplanar triangulation diagonals.
- The CSG library still documents triangle-splitting and numerical corner cases; this change is a robustness improvement, not a guarantee that every boolean case is flawless.

## Current limitations

- Pattern selection is currently all unconsumed profiles on the selected board; individual profile selection is not implemented yet.
- Only one pattern direction is supported per operation; a second direction can be added later.
- Join and Cut are supported; New Body, symmetric extrusion, feature editing, and more advanced extents are not part of this first pass.
- Boolean geometry is generated with a Three.js CSG dependency. CSG results can have edge cases with complex or coplanar geometry; this implementation uses a small geometric tolerance around board faces.
- Automated tests cover pattern calculations, validation, migration, persistence, and synchronization. They do not exercise the browser's boolean geometry engine or replace manual viewport testing.

## Verification checklist

- [x] Project schema and adapter support editable sketch profiles and feature records.
- [x] v1 migration preserves old through-cuts and new optional sketch/feature data.
- [x] Sketch pattern calculations cover length/width directions, reversal, quantity, spacing, overlap, and board-edge validation.
- [x] CI project-data suite passes.
- [x] Inline application module syntax passes.
- [ ] Browser smoke test: draw a rectangle, pattern it before any cut, and confirm all profiles remain visible.
- [ ] Browser smoke test: verify board edges and pocket/cut edges are visible without outlining coplanar triangle diagonals.
- [ ] Browser smoke test: apply a shallow cut, verify it is a pocket rather than a through-hole.
- [ ] Browser smoke test: apply Through All explicitly and verify a hole.
- [ ] Browser smoke test: apply Join and verify material is added.
- [ ] Browser smoke test: save and reopen a project containing sketch profiles and features.
