/**
 * Joinery presets: each joint is expressed as ordinary sketch profiles plus cut features, so it
 * is saved, undone, previewed and rendered exactly like hand-drawn work.
 *
 * Board-local coordinates in inches: x is the length, z the width, y the thickness. A cut with
 * direction +1 starts at the top face and one with -1 starts at the bottom face.
 *
 * Pure geometry: no DOM, no Three.js.
 */

export const JOINT_TYPES = ['dado', 'groove', 'rabbet', 'mortise', 'tenon'];
export const RABBET_SIDES = ['left', 'right', 'top', 'bottom'];
export const TENON_ENDS = ['left', 'right'];

const EPS = 1e-6;
const positive = v => Number.isFinite(v) && v > EPS;

const rect = (x0, z0, x1, z1) => [{ x: x0, z: z0 }, { x: x1, z: z0 }, { x: x1, z: z1 }, { x: x0, z: z1 }];

function fail(message) {
  throw new Error(message);
}

function checkWithin(points, dims, what) {
  for (const p of points) {
    if (Math.abs(p.x) > dims.x / 2 + 1e-4 || Math.abs(p.z) > dims.z / 2 + 1e-4) fail(`${what} does not fit on this board.`);
  }
}

/**
 * @param {string} type One of JOINT_TYPES.
 * @param {object} p Parameters: faceSign (+1 top / -1 bottom), width, depth, length, thickness,
 *   left / top (distance from the left end / top edge to the joint's near edge, or to the center
 *   of a mortise), side ('left' | 'right' | 'top' | 'bottom').
 * @param {{x:number,y:number,z:number}} dims Board length, thickness and width.
 * @param {() => string} idFactory
 * @returns {{profiles: object[], features: object[], preview: object[], summary: string}}
 */
export function buildJoint(type, p, dims, idFactory) {
  if (!JOINT_TYPES.includes(type)) fail('Unknown joint type.');
  const faceSign = p.faceSign === -1 ? -1 : 1;
  const hx = dims.x / 2, hz = dims.z / 2;
  const profile = points => ({ id: idFactory(), type: 'polygon', faceSign, points });
  const depthFeature = (profileIds, depth, direction = faceSign) => {
    const through = depth >= dims.y - EPS;
    return {
      id: idFactory(), operation: 'cut', direction, profileIds: [...profileIds],
      ...(through ? { extent: 'through-all' } : { extent: 'distance', distance: depth })
    };
  };
  const needDepth = () => {
    if (!positive(p.depth)) fail('Enter a positive depth.');
    if (p.depth > dims.y + EPS) fail('The depth is more than the board thickness.');
  };
  const needWidth = () => { if (!positive(p.width)) fail('Enter a positive width.'); };

  if (type === 'dado') {
    needWidth(); needDepth();
    if (!Number.isFinite(p.left) || p.left < -EPS) fail('The dado position must be zero or more.');
    const x0 = -hx + p.left, pts = rect(x0, -hz, x0 + p.width, hz);
    checkWithin(pts, dims, 'The dado');
    const prof = profile(pts);
    return { profiles: [prof], features: [depthFeature([prof.id], p.depth)], preview: [pts], summary: `Dado ${p.width}″ wide, ${p.depth}″ deep` };
  }
  if (type === 'groove') {
    needWidth(); needDepth();
    if (!Number.isFinite(p.top) || p.top < -EPS) fail('The groove position must be zero or more.');
    const z0 = -hz + p.top, pts = rect(-hx, z0, hx, z0 + p.width);
    checkWithin(pts, dims, 'The groove');
    const prof = profile(pts);
    return { profiles: [prof], features: [depthFeature([prof.id], p.depth)], preview: [pts], summary: `Groove ${p.width}″ wide, ${p.depth}″ deep` };
  }
  if (type === 'rabbet') {
    needWidth(); needDepth();
    if (!RABBET_SIDES.includes(p.side)) fail('Choose which side the rabbet is on.');
    const limit = p.side === 'left' || p.side === 'right' ? dims.x : dims.z;
    if (p.width >= limit) fail('The rabbet is wider than the board.');
    const pts = p.side === 'left' ? rect(-hx, -hz, -hx + p.width, hz)
      : p.side === 'right' ? rect(hx - p.width, -hz, hx, hz)
        : p.side === 'top' ? rect(-hx, -hz, hx, -hz + p.width)
          : rect(-hx, hz - p.width, hx, hz);
    const prof = profile(pts);
    return { profiles: [prof], features: [depthFeature([prof.id], p.depth)], preview: [pts], summary: `Rabbet ${p.width}″ × ${p.depth}″ on the ${p.side}` };
  }
  if (type === 'mortise') {
    needDepth();
    if (!positive(p.width) || !positive(p.length)) fail('Enter a positive mortise width and length.');
    if (!Number.isFinite(p.left) || !Number.isFinite(p.top)) fail('Enter where the mortise goes.');
    const cx = -hx + p.left, cz = -hz + p.top, pts = rect(cx - p.length / 2, cz - p.width / 2, cx + p.length / 2, cz + p.width / 2);
    checkWithin(pts, dims, 'The mortise');
    const prof = profile(pts);
    return { profiles: [prof], features: [depthFeature([prof.id], p.depth)], preview: [pts], summary: `Mortise ${p.length}″ × ${p.width}″, ${p.depth}″ deep` };
  }

  // tenon: remove both cheeks (top and bottom), and the side shoulders when the tenon is narrower than the board
  if (!TENON_ENDS.includes(p.side)) fail('Choose which end gets the tenon.');
  if (!positive(p.thickness) || p.thickness >= dims.y - EPS) fail('The tenon must be thinner than the board.');
  if (!positive(p.length) || p.length >= dims.x / 2) fail('Enter a tenon length shorter than half the board.');
  const tenonWidth = positive(p.width) ? p.width : dims.z;
  if (tenonWidth > dims.z + EPS) fail('The tenon is wider than the board.');
  const x0 = p.side === 'left' ? -hx : hx - p.length, x1 = x0 + p.length;
  const cheekDepth = (dims.y - p.thickness) / 2;
  const cheek = profile(rect(x0, -hz, x1, hz));
  const profiles = [cheek], features = [depthFeature([cheek.id], cheekDepth, 1), depthFeature([cheek.id], cheekDepth, -1)];
  const preview = [cheek.points];
  if (tenonWidth < dims.z - EPS) {
    const half = tenonWidth / 2;
    const a = profile(rect(x0, -hz, x1, -half)), b = profile(rect(x0, half, x1, hz));
    profiles.push(a, b);
    features.push(depthFeature([a.id, b.id], dims.y, 1));
    preview.push(a.points, b.points);
  }
  return { profiles, features, preview, summary: `Tenon ${p.length}″ long, ${p.thickness}″ thick` };
}

export const REPEAT_MODES = ['center', 'gap', 'spread'];
export const REPEATABLE = ['dado', 'groove', 'mortise'];

/**
 * Repeat a dado, groove or mortise along the board.
 * rep = { count, mode: 'center' | 'gap' | 'spread', spacing }
 *  - center: spacing is centre-to-centre, starting at the first position
 *  - gap: spacing is the clear space between neighbouring cuts
 *  - spread: cuts are spaced evenly with equal gaps at both ends (ignores the first position)
 * Dados and mortises step along the board length, grooves across its width.
 */
export function buildRepeatedJoint(type, p, dims, idFactory, rep = {}) {
  const count = Math.round(Number(rep.count) || 1);
  if (count <= 1) return buildJoint(type, p, dims, idFactory);
  if (!REPEATABLE.includes(type)) fail('Only dados, grooves and mortises can be repeated.');
  if (count > 50) fail('Repeat up to 50 cuts at a time.');
  if (!REPEAT_MODES.includes(rep.mode)) fail('Choose how the cuts are spaced.');
  const alongX = type !== 'groove';
  const size = type === 'mortise' ? p.length : p.width;
  const span = alongX ? dims.x : dims.z;
  if (!positive(size)) return buildJoint(type, p, dims, idFactory);
  let step, start;
  if (rep.mode === 'spread') {
    const gap = (span - count * size) / (count + 1);
    if (gap < -EPS) fail('The cuts do not fit across the board.');
    step = size + gap;
    start = gap + (type === 'mortise' ? size / 2 : 0);
  } else {
    if (!Number.isFinite(rep.spacing) || rep.spacing <= 0) fail('Enter a positive spacing.');
    step = rep.mode === 'center' ? rep.spacing : size + rep.spacing;
    if (step < size - EPS) fail('The cuts would overlap. Use a larger spacing.');
    start = alongX ? p.left : p.top;
  }
  const out = { profiles: [], features: [], preview: [], summary: '' };
  for (let k = 0; k < count; k++) {
    const q = { ...p };
    if (alongX) q.left = start + k * step; else q.top = start + k * step;
    if (type === 'mortise' && rep.mode === 'spread') q.top = p.top;
    let one;
    try { one = buildJoint(type, q, dims, idFactory); } catch (err) {
      throw new Error(`Cut ${k + 1} of ${count}: ${err.message}`);
    }
    out.profiles.push(...one.profiles); out.features.push(...one.features); out.preview.push(...one.preview);
    if (!out.summary) out.summary = one.summary;
  }
  out.summary = `${count} × ${out.summary}`;
  return out;
}
