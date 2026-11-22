import { readFileSync } from 'node:fs';
import classify from 'robust-point-in-polygon';

function position(p) {
  if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)) {
    throw new Error('Expected a finite planar coordinate pair');
  }
}

function nonempty(list, description) {
  if (!Array.isArray(list) || list.length === 0) throw new Error(description);
}

function polygonRings(rings) {
  nonempty(rings, 'Polygon needs an exterior ring');
  return rings.map(ring => {
    if (!Array.isArray(ring) || ring.length < 4) throw new Error('Ring needs four positions');
    ring.forEach(position);
    if (!ring[0].every((v, i) => v === ring.at(-1)[i])) throw new Error('Unclosed ring');
    return ring.slice(0, -1);
  });
}

// Beyond the safe exponent range for orientation products, express each
// binary64 coordinate exactly as an integer multiple of Number.MIN_VALUE.
const bits = new DataView(new ArrayBuffer(8));
function exactInteger(v) {
  bits.setFloat64(0, Math.abs(v));
  const raw = bits.getBigUint64(0);
  const exponent = Number(raw >> 52n);
  const fraction = raw & ((1n << 52n) - 1n);
  const magnitude = exponent ? ((1n << 52n) + fraction) << BigInt(exponent - 1) : fraction;
  return v < 0 ? -magnitude : magnitude;
}

function exactClassify(ring, point) {
  const [x, y] = point.map(exactInteger);
  let [ax, ay] = ring.at(-1).map(exactInteger);
  let inside = false;
  for (const vertex of ring) {
    const [bx, by] = vertex.map(exactInteger);
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (cross === 0n && (x - ax) * (x - bx) <= 0n && (y - ay) * (y - by) <= 0n) return 0;
    if ((ay > y) !== (by > y) && (cross > 0n) === (by > ay)) inside = !inside;
    [ax, ay] = [bx, by];
  }
  return inside ? -1 : 1;
}

function extreme(v) {
  return v !== 0 && (Math.abs(v) < 2 ** -400 || Math.abs(v) > 2 ** 400);
}

function classifyRing(ring, point) {
  if (ring.some(([x, y]) => x === point[0] && y === point[1])) return 0;
  if (point.some(extreme) || ring.some(p => p.some(extreme))) return exactClassify(ring, point);
  return classify(ring, point);
}

function contains({ point, geometry, outerBoundary = 'include', holeBoundary = 'include' }) {
  position(point);
  for (const policy of [outerBoundary, holeBoundary]) {
    if (policy !== 'include' && policy !== 'exclude') throw new Error('Invalid boundary policy');
  }
  if (geometry?.type === 'Feature') geometry = geometry.geometry;
  let polygons;
  if (geometry?.type === 'Polygon') polygons = [geometry.coordinates];
  else if (geometry?.type === 'MultiPolygon') polygons = geometry.coordinates;
  else throw new Error('Expected Polygon or MultiPolygon');

  nonempty(polygons, 'Empty geometry');
  // Validate every component before a successful match can short-circuit.
  return polygons.map(polygonRings).some(([shell, ...holes]) => {
    const outer = classifyRing(shell, point);
    if (outer === 1 || (outer === 0 && outerBoundary === 'exclude')) return false;
    return holes.every(hole => {
      const result = classifyRing(hole, point);
      return result === 1 || (result === 0 && holeBoundary === 'include');
    });
  });
}

try {
  const inside = contains(JSON.parse(readFileSync(0, 'utf8')));
  console.log(JSON.stringify({ inside }));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
