import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const { argv: [command, ...args] } = JSON.parse(readFileSync('runner.json'));
let valid = 0, invalid = 0;
function check(input, expected) {
  const result = spawnSync(command, args, { input: typeof input === 'string' ? input : JSON.stringify(input), encoding: 'utf8' });
  assert.ifError(result.error);
  if (expected === undefined) {
    assert.ok(Number.isInteger(result.status) && result.status !== 0, JSON.stringify(input));
    assert.equal(result.stdout, '');
    invalid++;
  } else {
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), { inside: expected }, JSON.stringify(input));
    valid++;
  }
}

const polygon = (...coordinates) => ({ type: 'Polygon', coordinates });
const multi = (...geometries) => ({ type: 'MultiPolygon', coordinates: geometries.map(g => g.coordinates) });
const feature = geometry => ({ type: 'Feature', properties: {}, geometry });
const box = (a, b) => [[a,a],[b,a],[b,b],[a,b],[a,a]];
const donut = polygon(box(0,10), box(2,4), box(6,8).reverse());
for (const [point, expected] of [
  [[1,1], true], [[-1,5], false], [[3,3], false], [[7,7], false],
  [[5,5], true], [[0,4], true], [[10,10], true], [[2,3], true], [[6,6], true],
]) check({ geometry: donut, point }, expected);

for (const outerBoundary of ['include','exclude']) {
  for (const holeBoundary of ['include','exclude']) {
    for (const [point, expected] of [
      [[5,0], outerBoundary === 'include'], [[0,0], outerBoundary === 'include'],
      [[3,4], holeBoundary === 'include'], [[2,2], holeBoundary === 'include'],
      [[3,3], false], [[1,1], true],
    ]) check({ geometry: feature(donut), point, outerBoundary, holeBoundary }, expected);
  }
}

const islands = multi(donut, polygon(box(20,30)));
for (const geometry of [islands, feature(islands)]) {
  for (const [point, expected] of [[[25,25],true], [[15,15],false], [[3,3],false], [[1,1],true]]) {
    check({ geometry, point }, expected);
  }
}
const concave = polygon([[0,0],[4,0],[4,4],[2,2],[0,4],[0,0]]);
for (const [point, expected] of [[[2,3],false],[[2,1],true],[[3,3],false],[[2,2],false]]) {
  check({ geometry: concave, point, outerBoundary: 'exclude' }, expected);
}
for (const scale of [1, 1e300, 1e-300, Number.MIN_VALUE]) {
  const diamond = polygon([[0,2],[2,0],[0,-2],[-2,0],[0,2]].map(p => p.map(v => v*scale)));
  for (const [x,y,expected] of [[0,0,true],[0,2,false],[1,1,false],[2,2,false],[-1,0,true]]) {
    check({geometry: diamond, point: [x*scale,y*scale], outerBoundary: 'exclude'}, expected);
  }
}
for (const point of [null,[0],[1,2,3],['3',4],[true,2],{}]) check({point, geometry:donut});
for (const geometry of [null,feature(null),{type:'Point',coordinates:[0,0]},polygon(),multi(),
  multi(donut,polygon()),polygon([]),polygon([[0,0],[1,0],[0,0]]),
  polygon([[0,0],[1,0],[0,1],[0,2]]),polygon(box(0,10),[[0,0],['x',2],[4,1],[0,0]])]) {
  check({geometry,point:[1,1]});
}
for (const key of ['outerBoundary','holeBoundary']) {
  for (const policy of [null,true,'invalid']) check({geometry:donut,point:[1,1],[key]:policy});
}
check('{"point":[1e999,2],"geometry":' + JSON.stringify(donut) + '}');
check('{');
console.log(`Passed ${valid} containment cases and ${invalid} rejection cases via runner.json`);
