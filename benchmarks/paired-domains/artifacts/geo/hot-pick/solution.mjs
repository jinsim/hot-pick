import { readFileSync } from 'node:fs';
import classifyPoint from 'robust-point-in-polygon';

const pair = p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
const nonempty = a => Array.isArray(a) && a.length > 0;

function validatePolygon(rings) {
  if (!nonempty(rings)) throw Error('Expected a polygon with an exterior ring');
  for (const ring of rings) {
    if (!Array.isArray(ring) || ring.length < 4 || !ring.every(pair) ||
        !same(ring[0], ring.at(-1))) throw Error('Expected a closed ring of at least four positions');
  }
}

// Convert binary64 to integer multiples of the smallest positive subnormal.
const bits = new DataView(new ArrayBuffer(8));
function exactInteger(value) {
  bits.setFloat64(0, value);
  const raw = bits.getBigUint64(0);
  const exponent = Number((raw >> 52n) & 2047n);
  const fraction = raw & ((1n << 52n) - 1n);
  const magnitude = exponent ? ((1n << 52n) + fraction) << BigInt(exponent - 1) : fraction;
  return value < 0 ? -magnitude : magnitude;
}

function exactClassify(ring, point) {
  const [x, y] = point.map(exactInteger);
  let inside = false;
  let [ax, ay] = ring[0].map(exactInteger);
  for (let i = 1; i < ring.length; i++) {
    const [bx, by] = ring[i].map(exactInteger);
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (cross === 0n && (x - ax) * (x - bx) <= 0n && (y - ay) * (y - by) <= 0n) return 0;
    if ((ay > y) !== (by > y) && (cross > 0n) === (by > ay)) inside = !inside;
    ax = bx;
    ay = by;
  }
  return inside ? -1 : 1;
}

function extreme(value) {
  const magnitude = Math.abs(value);
  return magnitude > 2 ** 450 || (magnitude > 0 && magnitude < 2 ** -450);
}

function classify(ring, point) {
  // Handle vertices at local y extrema before the library's crossing test.
  if (ring.some(vertex => same(vertex, point))) return 0;
  // Keep orientation products clear of floating-point overflow and underflow.
  if (point.some(extreme) || ring.some(vertex => vertex.some(extreme))) return exactClassify(ring, point);
  return classifyPoint(ring.slice(0, -1), point);
}

function contains({point, geometry, outerBoundary = 'include', holeBoundary = 'include'}) {
  if (!pair(point)) throw Error('Expected a finite [x,y] point');
  for (const policy of [outerBoundary, holeBoundary]) {
    if (!['include', 'exclude'].includes(policy)) throw Error('Expected include or exclude');
  }
  if (geometry?.type === 'Feature') geometry = geometry.geometry;
  let polygons;
  if (geometry?.type === 'Polygon') polygons = [geometry.coordinates];
  else if (geometry?.type === 'MultiPolygon') polygons = geometry.coordinates;
  else throw Error('Expected Polygon or MultiPolygon');
  if (!nonempty(polygons)) throw Error('Expected at least one polygon');
  polygons.forEach(validatePolygon);
  return polygons.some(([outer, ...holes]) => {
    const shell = classify(outer, point);
    if (shell > 0 || (shell === 0 && outerBoundary === 'exclude')) return false;
    return holes.every(hole => {
      const location = classify(hole, point);
      return location > 0 || (location === 0 && holeBoundary === 'include');
    });
  });
}

try {
  const inside = contains(JSON.parse(readFileSync(0, 'utf8')));
  console.log(JSON.stringify({inside}));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
