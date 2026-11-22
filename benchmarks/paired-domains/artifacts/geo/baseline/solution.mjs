import { readFileSync } from 'node:fs';
import classify from 'robust-point-in-polygon';

function requireValid(condition, message) {
  if (!condition) throw new Error(message);
}

function isPoint(value) {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite);
}

function validatePolygon(rings) {
  requireValid(Array.isArray(rings) && rings.length, 'Expected nonempty polygon');
  for (const ring of rings) {
    requireValid(Array.isArray(ring) && ring.length >= 4 && ring.every(isPoint),
      'Expected a ring of at least four planar positions');
    const last = ring.at(-1);
    requireValid(last[0] === ring[0][0] && last[1] === ring[0][1], 'Unclosed ring');
  }
}

// Map a binary64 coordinate exactly to integer units of Number.MIN_VALUE.
const bits = new DataView(new ArrayBuffer(8));
function integerUnits(value) {
  bits.setFloat64(0, value);
  const word = bits.getBigUint64(0);
  const exponent = (word >> 52n) & 2047n;
  const fraction = word & ((1n << 52n) - 1n);
  const magnitude = exponent ? ((1n << 52n) + fraction) << (exponent - 1n) : fraction;
  return word >> 63n ? -magnitude : magnitude;
}

function exactClassify(ring, point) {
  const [x, y] = point.map(integerUnits);
  let [ax, ay] = ring[0].map(integerUnits);
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [bx, by] = ring[i].map(integerUnits);
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (cross === 0n && (x - ax) * (x - bx) <= 0n && (y - ay) * (y - by) <= 0n) return 0;
    if ((ay > y) !== (by > y) && (cross > 0n) === (by > ay)) inside = !inside;
    ax = bx;
    ay = by;
  }
  return inside ? -1 : 1;
}

// Keep floating-point expansion products away from overflow and underflow.
function safeForExpansion(point) {
  return point.every(v => v === 0 || (Math.abs(v) >= 2 ** -400 && Math.abs(v) <= 2 ** 400));
}

function classifyRing(ring, point) {
  if (safeForExpansion(point) && ring.every(safeForExpansion)) {
    return classify(ring.slice(0, -1), point);
  }
  return exactClassify(ring, point);
}

function contains({point, geometry, outerBoundary = 'include', holeBoundary = 'include'}) {
  requireValid(isPoint(point), 'Expected a finite planar point');
  for (const mode of [outerBoundary, holeBoundary]) {
    requireValid(mode === 'include' || mode === 'exclude', 'Invalid boundary option');
  }
  if (geometry?.type === 'Feature') geometry = geometry.geometry;
  requireValid(['Polygon', 'MultiPolygon'].includes(geometry?.type), 'Unsupported geometry');
  const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
  requireValid(Array.isArray(polygons) && polygons.length, 'Expected nonempty geometry');
  polygons.forEach(validatePolygon);
  return polygons.some(([outer, ...holes]) => {
    const location = classifyRing(outer, point);
    if (location === 1 || (location === 0 && outerBoundary === 'exclude')) return false;
    return holes.every(hole => {
      const position = classifyRing(hole, point);
      return position === 1 || (position === 0 && holeBoundary === 'include');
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
