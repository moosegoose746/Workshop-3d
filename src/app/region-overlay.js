/**
 * Builds a translucent highlight mesh for a sketch region (outer outline plus holes).
 * Uses the same convention as the sketch fill preview: a ShapeGeometry in (x, -z) rotated
 * flat, so board-local sketch coordinates line up with the board face.
 */
export function buildRegionMesh(THREE, region, { color, opacity }) {
  const shape = new THREE.Shape(region.outer.map(point => new THREE.Vector2(point.x, -point.z)));
  for (const hole of region.holes) {
    shape.holes.push(new THREE.Path(hole.map(point => new THREE.Vector2(point.x, -point.z))));
  }
  const material = new THREE.MeshBasicMaterial({
    color, opacity, transparent: true, side: THREE.DoubleSide, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
  });
  const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 15;
  mesh.raycast = () => {};
  return mesh;
}

export const sameRegion = (a, b) => Boolean(a && b && a.item === b.item &&
  a.faceSign === b.faceSign && a.region.key === b.region.key);
