# Vendored libraries

Pinned copies of browser ES-module sources, served from this repository instead of a CDN.

- `three-bvh-csg` 0.0.18 (MIT) — boolean operations for Push/Pull cuts and joins.
- `three-mesh-bvh` 0.9.9 (MIT) — required by three-bvh-csg. Version 0.10 breaks repeated
  boolean operations on one board (the second cut silently does nothing), so do not upgrade
  without re-running the browser tests, which include a recess-then-cut regression test.

Both import `three` through the page's import map. Sources were copied unmodified from the npm
packages (`src/` only; the unused WebGPU folder was removed).
